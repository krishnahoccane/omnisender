<?php

namespace App\Http\Controllers;

use App\Models\Contact;
use App\Models\ContactList;
use App\Services\ActivityLogger;
use Illuminate\Http\Request;

class ContactController extends Controller
{
    public function index(Request $request)
    {
        $lists = ContactList::withCount('contacts')->orderBy('name')->get();
        $activeId = (int) $request->query('list', $lists->first()?->id ?? 0);
        $activeList = $lists->firstWhere('id', $activeId) ?? $lists->first();
        $contacts = $activeList
            ? Contact::where('contact_list_id', $activeList->id)->latest()->paginate(25)->withQueryString()
            : collect();

        return view('contacts.index', compact('lists', 'activeList', 'contacts'));
    }

    public function storeList(Request $request)
    {
        $data = $request->validate([
            'name' => 'required|string|max:160',
            'description' => 'nullable|string|max:500',
        ]);
        $list = ContactList::create([
            'name' => $data['name'],
            'description' => $data['description'] ?? '',
            'columns' => ['Name', 'Phone', 'Email', 'Company', 'City'],
        ]);
        ActivityLogger::log('contact_list_created', 'contacts', "Created contact list \"{$list->name}\".", $request->user(), $request, ['list_id' => $list->id]);
        return redirect()->route('contacts.index', ['list' => $list->id])->with('success', "Created list \"{$list->name}\".");
    }

    public function destroyList(Request $request, ContactList $list)
    {
        $name = $list->name;
        $list->delete();
        ActivityLogger::log('contact_list_deleted', 'contacts', "Deleted contact list \"{$name}\".", $request->user(), $request);
        return redirect()->route('contacts.index')->with('success', "Deleted list \"{$name}\".");
    }

    public function storeContact(Request $request, ContactList $list)
    {
        $data = $request->validate([
            'name' => 'nullable|string|max:160',
            'phone' => 'nullable|string|max:60',
            'email' => 'nullable|string|max:200',
            'company' => 'nullable|string|max:160',
            'city' => 'nullable|string|max:120',
        ]);
        Contact::create([
            'contact_list_id' => $list->id,
            'name' => (string) ($data['name'] ?? ''),
            'phone' => (string) ($data['phone'] ?? ''),
            'email' => (string) ($data['email'] ?? ''),
            'company' => (string) ($data['company'] ?? ''),
            'city' => (string) ($data['city'] ?? ''),
            'custom_fields' => [],
        ]);
        return redirect()->route('contacts.index', ['list' => $list->id])->with('success', 'Contact added.');
    }

    public function destroyContact(Contact $contact)
    {
        $listId = $contact->contact_list_id;
        $contact->delete();
        return redirect()->route('contacts.index', ['list' => $listId])->with('success', 'Contact deleted.');
    }

    public function importCsv(Request $request, ContactList $list)
    {
        try {
            $rawCsv = '';
            if ($request->hasFile('csv_file')) {
                $file = $request->file('csv_file');
                if (! $file || ! $file->isValid()) {
                    return back()->with('error', 'Uploaded CSV file failed to transfer. Check server upload_max_filesize / post_max_size limits.');
                }
                $ext = strtolower($file->getClientOriginalExtension());
                if (! in_array($ext, ['csv', 'txt'], true)) {
                    return back()->with('error', 'Only .csv or .txt files are accepted.');
                }
                if (($file->getSize() ?? 0) > 10 * 1024 * 1024) {
                    return back()->with('error', 'CSV file must be 10 MB or smaller.');
                }
                $realPath = $file->getRealPath();
                if (! is_string($realPath) || ! is_file($realPath)) {
                    return back()->with('error', 'Could not read the uploaded CSV temporary file.');
                }
                $rawCsv = (string) file_get_contents($realPath);
            } else {
                $rawCsv = (string) $request->input('csv_text', '');
            }

            if (trim($rawCsv) === '') {
                return back()->with('error', 'Upload a CSV file or paste CSV rows.');
            }

            // Convert UTF-16 (Excel Unicode Text) or strip UTF-8 BOM, then ensure valid UTF-8 for JSON & MySQL utf8mb4.
            if (str_starts_with($rawCsv, "\xFF\xFE") && function_exists('mb_convert_encoding')) {
                $rawCsv = (string) mb_convert_encoding(substr($rawCsv, 2), 'UTF-8', 'UTF-16LE');
            } elseif (str_starts_with($rawCsv, "\xFE\xFF") && function_exists('mb_convert_encoding')) {
                $rawCsv = (string) mb_convert_encoding(substr($rawCsv, 2), 'UTF-8', 'UTF-16BE');
            } else {
                $rawCsv = (string) preg_replace('/^\xEF\xBB\xBF/', '', $rawCsv);
            }

            if (str_contains($rawCsv, "\0")) {
                return back()->with('error', 'File appears to be binary rather than a plain-text CSV.');
            }

            if (function_exists('mb_check_encoding') && ! mb_check_encoding($rawCsv, 'UTF-8')) {
                if (function_exists('mb_convert_encoding')) {
                    $rawCsv = (string) mb_convert_encoding($rawCsv, 'UTF-8', 'Windows-1252');
                } elseif (function_exists('iconv')) {
                    $converted = @iconv('Windows-1252', 'UTF-8//IGNORE', $rawCsv);
                    if ($converted !== false) {
                        $rawCsv = $converted;
                    }
                }
            }

            $rawCsv = trim((string) str_replace(["\r\n", "\r"], "\n", $rawCsv));
            if ($rawCsv === '') {
                return back()->with('error', 'CSV content is empty.');
            }

            // Auto-detect delimiter from header line (comma, semicolon, or tab).
            $firstLine = strtok($rawCsv, "\n") ?: '';
            $counts = [
                ',' => substr_count($firstLine, ','),
                ';' => substr_count($firstLine, ';'),
                "\t" => substr_count($firstLine, "\t"),
            ];
            arsort($counts);
            $delimiter = (reset($counts) > 0) ? (string) key($counts) : ',';

            $stream = fopen('php://temp', 'r+');
            if ($stream === false) {
                return back()->with('error', 'Unable to open temporary stream to parse CSV.');
            }
            fwrite($stream, $rawCsv);
            rewind($stream);

            $headers = fgetcsv($stream, 0, $delimiter, '"', '\\');
            if (! is_array($headers) || count($headers) === 0) {
                fclose($stream);
                return back()->with('error', 'CSV header row is missing.');
            }

            $headers = array_map(static function ($h) {
                $clean = trim((string) preg_replace('/^\xEF\xBB\xBF/', '', (string) $h));
                return mb_substr($clean, 0, 80);
            }, $headers);
            $nonEmptyHeaders = array_values(array_filter($headers, static fn ($h) => $h !== ''));
            if (empty($nonEmptyHeaders)) {
                fclose($stream);
                return back()->with('error', 'CSV header row contains no column names.');
            }

            $existingCols = is_array($list->columns) ? array_map('strval', $list->columns) : [];
            $columns = array_values(array_unique(array_merge($existingCols, $nonEmptyHeaders)));

            $imported = 0;
            $now = now()->toDateTimeString();
            $batch = [];

            \Illuminate\Support\Facades\DB::transaction(function () use ($stream, $headers, $delimiter, $list, $now, &$batch, &$imported) {
                while (($row = fgetcsv($stream, 0, $delimiter, '"', '\\')) !== false) {
                    if (! is_array($row) || (count($row) === 1 && trim((string) ($row[0] ?? '')) === '')) {
                        continue;
                    }
                    $name = $phone = $email = $company = $city = '';
                    $custom = [];
                    foreach ($headers as $idx => $header) {
                        if ($header === '') {
                            continue;
                        }
                        $val = trim((string) ($row[$idx] ?? ''));
                        $low = strtolower($header);
                        if (in_array($low, ['name', 'full name', 'fullname'], true)) $name = mb_substr($val, 0, 160);
                        elseif (in_array($low, ['phone', 'mobile', 'whatsapp', 'number'], true)) $phone = mb_substr($val, 0, 60);
                        elseif (in_array($low, ['email', 'email address'], true)) $email = mb_substr($val, 0, 200);
                        elseif (in_array($low, ['company', 'organization'], true)) $company = mb_substr($val, 0, 160);
                        elseif (in_array($low, ['city', 'location'], true)) $city = mb_substr($val, 0, 120);
                        else $custom[$header] = $val;
                    }
                    if ($name === '' && $phone === '' && $email === '') {
                        continue;
                    }
                    $batch[] = [
                        'contact_list_id' => $list->id,
                        'name' => $name,
                        'phone' => $phone,
                        'email' => $email,
                        'company' => $company,
                        'city' => $city,
                        'custom_fields' => empty($custom) ? '{}' : (json_encode($custom, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE) ?: '{}'),
                        'created_at' => $now,
                        'updated_at' => $now,
                    ];
                    $imported++;
                    if (count($batch) >= 200) {
                        Contact::insert($batch);
                        $batch = [];
                    }
                }
                if (! empty($batch)) {
                    Contact::insert($batch);
                    $batch = [];
                }
            });
            fclose($stream);

            $list->update(['columns' => $columns]);
            ActivityLogger::log('contacts_imported', 'contacts', "Imported {$imported} contact(s) into \"{$list->name}\".", $request->user(), $request, ['count' => $imported]);

            if ($imported === 0) {
                return redirect()->route('contacts.index', ['list' => $list->id])->with('error', 'No valid contact rows were found (each row needs a Name, Phone, or Email).');
            }

            return redirect()->route('contacts.index', ['list' => $list->id])->with('success', "Imported {$imported} contact(s).");
        } catch (\Throwable $e) {
            \Illuminate\Support\Facades\Log::error('Contact CSV import failed', [
                'list_id' => $list->id,
                'error' => $e->getMessage(),
                'file' => basename($e->getFile()).':'.$e->getLine(),
            ]);
            return back()->with('error', 'Import failed: '.$e->getMessage());
        }
    }
}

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
        $rawCsv = '';
        if ($request->hasFile('csv_file')) {
            $request->validate(['csv_file' => 'file|mimes:csv,txt|max:10240']);
            $rawCsv = (string) file_get_contents($request->file('csv_file')->getRealPath());
        } else {
            $rawCsv = (string) $request->input('csv_text', '');
        }
        $rawCsv = trim($rawCsv);
        if ($rawCsv === '') {
            return back()->with('error', 'Upload a CSV file or paste CSV rows.');
        }

        $stream = fopen('php://temp', 'r+');
        fwrite($stream, $rawCsv);
        rewind($stream);

        $headers = fgetcsv($stream);
        if (! $headers || count($headers) === 0) {
            fclose($stream);
            return back()->with('error', 'CSV header row is missing.');
        }
        $headers = array_map(fn ($h) => trim((string) preg_replace('/^\xEF\xBB\xBF/', '', (string) $h)), $headers);
        $columns = array_values(array_unique(array_merge($list->columns ?? [], array_filter($headers))));

        $imported = 0;
        \Illuminate\Support\Facades\DB::transaction(function () use ($stream, $headers, $list, &$imported) {
            while (($row = fgetcsv($stream)) !== false) {
                $name = $phone = $email = $company = $city = '';
                $custom = [];
                foreach ($headers as $idx => $header) {
                    $val = trim((string) ($row[$idx] ?? ''));
                    $low = strtolower($header);
                    if (in_array($low, ['name', 'full name', 'fullname'], true)) $name = $val;
                    elseif (in_array($low, ['phone', 'mobile', 'whatsapp', 'number'], true)) $phone = $val;
                    elseif (in_array($low, ['email', 'email address'], true)) $email = $val;
                    elseif (in_array($low, ['company', 'organization'], true)) $company = $val;
                    elseif (in_array($low, ['city', 'location'], true)) $city = $val;
                    elseif ($header !== '') $custom[$header] = $val;
                }
                if ($name === '' && $phone === '' && $email === '') {
                    continue;
                }
                Contact::create([
                    'contact_list_id' => $list->id,
                    'name' => $name,
                    'phone' => $phone,
                    'email' => $email,
                    'company' => $company,
                    'city' => $city,
                    'custom_fields' => $custom,
                ]);
                $imported++;
            }
        });
        fclose($stream);

        $list->update(['columns' => $columns]);
        ActivityLogger::log('contacts_imported', 'contacts', "Imported {$imported} contact(s) into \"{$list->name}\".", $request->user(), $request, ['count' => $imported]);

        return redirect()->route('contacts.index', ['list' => $list->id])->with('success', "Imported {$imported} contact(s).");
    }
}

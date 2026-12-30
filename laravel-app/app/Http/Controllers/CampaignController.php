<?php

namespace App\Http\Controllers;

use App\Jobs\SendCampaignRecipientJob;
use App\Models\Campaign;
use App\Models\CampaignRecipient;
use App\Models\Contact;
use App\Models\ContactList;
use App\Models\EmailProvider;
use App\Models\Setting;
use App\Models\WhatsAppProvider;
use App\Services\ActivityLogger;
use App\Services\CsvExporter;
use App\Services\EmailDispatcher;
use App\Services\MergeTagService;
use App\Services\WhatsAppDispatcher;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class CampaignController extends Controller
{
    public function index()
    {
        $campaigns = Campaign::withCount([
            'recipients as total_count',
            'recipients as sent_count' => fn ($q) => $q->where('status', 'sent'),
            'recipients as failed_count' => fn ($q) => $q->where('status', 'failed'),
        ])->latest()->paginate(20);

        return view('campaigns.index', compact('campaigns'));
    }

    public function create(Request $request)
    {
        $channel = $request->query('channel') === 'email' ? 'email' : 'whatsapp';
        $lists = ContactList::withCount('contacts')->orderBy('name')->get();
        $company = Setting::getValue('company', ['company_name' => 'RelayDesk']);
        $sampleContacts = [];
        $listColumns = [];
        foreach ($lists as $list) {
            $cols = is_array($list->columns) && count($list->columns) > 0
                ? array_values(array_map('strval', $list->columns))
                : ['Name', 'Phone', 'Email', 'Company', 'City'];
            $listColumns[$list->id] = $cols;
            $first = Contact::where('contact_list_id', $list->id)->orderBy('id')->first();
            if ($first) {
                $sampleContacts[$list->id] = [
                    'name' => (string) $first->name,
                    'phone' => (string) $first->phone,
                    'email' => (string) $first->email,
                    'company' => (string) $first->company,
                    'city' => (string) $first->city,
                    'custom_fields' => is_array($first->custom_fields) ? $first->custom_fields : [],
                ];
            }
        }
        return view('campaigns.create', compact('channel', 'lists', 'company', 'sampleContacts', 'listColumns'));
    }

    public function store(Request $request)
    {
        $data = $request->validate([
            'name' => 'required|string|max:200',
            'channel' => 'required|in:whatsapp,email',
            'contact_list_id' => 'required|exists:contact_lists,id',
            'recipient_field' => 'nullable|string|max:80',
            'sender_name' => 'nullable|string|max:120',
            'subject' => 'nullable|string|max:300',
            'body' => 'required|string',
            'interval_count' => 'nullable|integer|min:0',
            'interval_break_minutes' => 'nullable|integer|min:0',
            'min_delay_seconds' => 'nullable|integer|min:1',
            'max_delay_seconds' => 'nullable|integer|min:1',
            'scheduled_at' => 'nullable|date',
            'launch_mode' => 'required|in:now,draft,schedule',
            'merge_tag_map' => 'nullable|array',
            'custom_map_tags' => 'nullable|array',
            'custom_map_cols' => 'nullable|array',
            'attachment' => 'nullable|file|mimes:jpg,jpeg,png,gif,webp,pdf,doc,docx,txt,csv,xlsx|max:8192',
        ]);

        if ($data['channel'] === 'email' && trim((string) ($data['subject'] ?? '')) === '') {
            return back()->withInput()->with('error', 'Email subject is required for email campaigns.');
        }

        $list = ContactList::findOrFail($data['contact_list_id']);
        $contacts = Contact::where('contact_list_id', $list->id)->get();
        if ($contacts->isEmpty()) {
            return back()->withInput()->with('error', 'Selected contact list has no contacts.');
        }

        $recipientField = trim((string) ($data['recipient_field'] ?? '')) ?: ($data['channel'] === 'whatsapp' ? 'Phone' : 'Email');
        $preparedRows = [];
        foreach ($contacts as $contact) {
            $target = trim(MergeTagService::getFieldValue($contact, $recipientField));
            if ($target === '') {
                continue;
            }
            $preparedRows[] = [
                'contact' => $contact,
                'target' => $target,
            ];
        }
        if (empty($preparedRows)) {
            return back()->withInput()->with('error', "No contacts in \"{$list->name}\" had a value in column \"{$recipientField}\".");
        }

        $attachments = [];
        if ($request->hasFile('attachment')) {
            $file = $request->file('attachment');
            $allowedExts = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'pdf', 'doc', 'docx', 'txt', 'csv', 'xlsx'];
            $ext = strtolower($file->getClientOriginalExtension());
            if (! in_array($ext, $allowedExts, true)) {
                return back()->withInput()->with('error', 'Attachment file extension is not allowed.');
            }
            $stored = 'att-'.bin2hex(random_bytes(6)).'.'.$ext;
            $dir = storage_path('app/uploads');
            if (! is_dir($dir)) {
                mkdir($dir, 0775, true);
            }
            try {
                $serverMime = $file->getMimeType() ?: 'application/octet-stream';
                $file->move($dir, $stored);
                $attachments[] = [
                    'original_name' => mb_substr(basename($file->getClientOriginalName()), 0, 200),
                    'stored_name' => $stored,
                    'mime_type' => $serverMime,
                    'size_bytes' => (int) (@filesize($dir.DIRECTORY_SEPARATOR.$stored) ?: 0),
                    'public_url' => '/uploads/'.$stored,
                ];
            } catch (\Throwable $e) {
                return back()->withInput()->with('error', 'Failed to save attachment: '.$e->getMessage());
            }
        }

        $status = match ($data['launch_mode']) {
            'draft' => 'draft',
            'schedule' => ! empty($data['scheduled_at']) ? 'scheduled' : 'running',
            default => 'running',
        };

        $defaultSender = Setting::getValue('company', ['company_name' => 'RelayDesk'])['company_name'] ?? 'RelayDesk';

        $scheduledAt = ($status === 'scheduled' && ! empty($data['scheduled_at']))
            ? \Illuminate\Support\Carbon::parse($data['scheduled_at'])
            : null;
        $minDelay = max(1, (int) ($data['min_delay_seconds'] ?? 5));
        $maxDelay = max($minDelay, (int) ($data['max_delay_seconds'] ?? 30));
        $senderName = mb_substr(trim((string) ($data['sender_name'] ?? '')) ?: $defaultSender, 0, 120);
        $subject = mb_substr((string) ($data['subject'] ?? ''), 0, 300);

        $mergeTagMap = [];
        foreach (($data['merge_tag_map'] ?? []) as $tagKey => $colVal) {
            $t = trim((string) $tagKey);
            $c = trim((string) $colVal);
            if ($t !== '' && $c !== '') {
                $mergeTagMap[mb_substr($t, 0, 80)] = mb_substr($c, 0, 80);
            }
        }
        $customTags = $data['custom_map_tags'] ?? [];
        $customCols = $data['custom_map_cols'] ?? [];
        if (is_array($customTags) && is_array($customCols)) {
            foreach ($customTags as $i => $rawTag) {
                $t = trim((string) $rawTag);
                $c = trim((string) ($customCols[$i] ?? ''));
                if ($t !== '' && $c !== '') {
                    $mergeTagMap[mb_substr($t, 0, 80)] = mb_substr($c, 0, 80);
                }
            }
        }

        [$campaign, $createdIds] = DB::transaction(function () use ($data, $list, $recipientField, $senderName, $subject, $mergeTagMap, $attachments, $status, $scheduledAt, $minDelay, $maxDelay, $preparedRows, $request) {
            $campaign = Campaign::create([
                'name' => mb_substr((string) $data['name'], 0, 200),
                'channel' => $data['channel'],
                'contact_list_id' => $list->id,
                'contact_list_name' => mb_substr((string) $list->name, 0, 160),
                'recipient_field' => mb_substr($recipientField, 0, 80),
                'sender_name' => $senderName,
                'subject' => $subject,
                'body' => (string) $data['body'],
                'merge_tag_map' => $mergeTagMap,
                'attachments_json' => $attachments,
                'interval_count' => (int) ($data['interval_count'] ?? 0),
                'interval_break_minutes' => (int) ($data['interval_break_minutes'] ?? 0),
                'min_delay_seconds' => $data['channel'] === 'whatsapp' ? $minDelay : 0,
                'max_delay_seconds' => $data['channel'] === 'whatsapp' ? $maxDelay : 0,
                'scheduled_at' => $scheduledAt,
                'status' => $status,
                'started_at' => $status === 'running' ? now() : null,
                'next_resume_at' => $scheduledAt,
                'created_by' => $request->user()->id,
            ]);

            $ids = [];
            foreach ($preparedRows as $idx => $entry) {
                $contact = $entry['contact'];
                $row = CampaignRecipient::create([
                    'campaign_id' => $campaign->id,
                    'row_number' => $idx + 1,
                    'contact_id' => $contact->id,
                    'recipient' => mb_substr((string) $entry['target'], 0, 250),
                    'contact_name' => mb_substr((string) ($contact->name ?: 'Row '.($idx + 1)), 0, 160),
                    'rendered_subject' => mb_substr(MergeTagService::render((string) $campaign->subject, $contact, $mergeTagMap), 0, 300),
                    'rendered_body' => MergeTagService::render((string) $campaign->body, $contact, $mergeTagMap),
                    'attachments_json' => $attachments,
                    'status' => 'queued',
                ]);
                $ids[] = $row->id;
            }
            return [$campaign, $ids];
        });

        $queueWarning = '';
        if ($status === 'running') {
            $queueWarning = $this->dispatchBatchJobs($campaign, $createdIds);
        }

        $queuedCount = count($createdIds);
        ActivityLogger::log('campaign_created', 'campaigns', "Created {$campaign->channel} campaign \"{$campaign->name}\" ({$queuedCount} rows).", $request->user(), $request, ['campaign_id' => $campaign->id]);

        $msg = "Campaign created with {$queuedCount} queued recipients.";
        if ($queueWarning !== '') {
            $msg .= ' '.$queueWarning;
        }
        return redirect()->route('campaigns.show', $campaign)->with('success', $msg);
    }

    private function dispatchBatchJobs(Campaign $campaign, array $recipientIds): string
    {
        // Only push queue jobs when a non-sync driver is configured; never crash HTTP 500 if Redis is offline.
        if (config('queue.default') === 'sync') {
            return '';
        }
        try {
            $cumulativeDelay = 0;
            $batch = 0;
            foreach ($recipientIds as $id) {
                if ($campaign->channel === 'whatsapp') {
                    $minD = max(1, (int) $campaign->min_delay_seconds);
                    $maxD = max($minD, (int) $campaign->max_delay_seconds);
                    $cumulativeDelay += random_int($minD, $maxD);
                }
                $batch++;
                if ($campaign->interval_count > 0 && $campaign->interval_break_minutes > 0 && $batch >= $campaign->interval_count) {
                    $cumulativeDelay += $campaign->interval_break_minutes * 60;
                    $batch = 0;
                }
                SendCampaignRecipientJob::dispatch($id)->delay(now()->addSeconds($cumulativeDelay));
            }
            return '';
        } catch (\Throwable) {
            return 'Background queue driver unavailable — delivery will proceed live via the browser tracker.';
        }
    }

    public function tick(Campaign $campaign, WhatsAppDispatcher $wa, EmailDispatcher $email)
    {
        $result = $this->processBatchNow($campaign, $wa, $email, 5);
        return response()->json($result);
    }

    public function cronProcess(Request $request, WhatsAppDispatcher $wa, EmailDispatcher $email)
    {
        $stored = (string) (Setting::getValue('cron', ['token' => ''])['token'] ?? '');
        $provided = (string) ($request->query('token') ?: $request->header('X-Cron-Token', ''));
        if ($stored === '' || $provided === '' || ! hash_equals($stored, $provided)) {
            return response()->json(['error' => 'Unauthorized cron token.'], 403);
        }

        // Promote scheduled campaigns due right now
        Campaign::where('status', 'scheduled')
            ->whereNotNull('scheduled_at')
            ->where('scheduled_at', '<=', now())
            ->update(['status' => 'running', 'started_at' => now(), 'next_resume_at' => null]);

        $summary = [];
        $running = Campaign::where('status', 'running')->orderBy('id')->take(10)->get();
        foreach ($running as $campaign) {
            $summary[$campaign->id] = $this->processBatchNow($campaign, $wa, $email, 10);
        }
        return response()->json(['ok' => true, 'campaigns' => $summary, 'timestamp' => now()->toIso8601String()]);
    }

    private function processBatchNow(Campaign $campaign, WhatsAppDispatcher $wa, EmailDispatcher $email, int $limit = 5): array
    {
        if ($campaign->status !== 'running') {
            return [
                'processed' => 0,
                'status' => $campaign->status,
                'remaining' => $campaign->recipients()->whereIn('status', ['queued', 'retrying'])->count(),
            ];
        }

        $safeLimit = max(1, min(20, $limit));
        $rows = $campaign->recipients()
            ->whereIn('status', ['queued', 'retrying'])
            ->orderBy('row_number')
            ->take($safeLimit)
            ->get();

        $processed = 0;
        foreach ($rows as $row) {
            $freshStatus = Campaign::whereKey($campaign->id)->value('status');
            if ($freshStatus !== 'running') {
                break;
            }

            // Atomic claim to prevent double-sending if both cron & browser tick overlap
            $claimed = CampaignRecipient::where('id', $row->id)
                ->whereIn('status', ['queued', 'retrying'])
                ->update(['status' => 'processing', 'attempts' => $row->attempts + 1]);
            if ($claimed === 0) {
                continue;
            }

            if ($campaign->channel === 'whatsapp') {
                $provider = WhatsAppProvider::where('is_active', true)->first();
                $res = $provider
                    ? $wa->send($provider, $row->recipient, $row->rendered_body, $row->attachments_json ?? [])
                    : ['ok' => false, 'http_code' => 500, 'api_response' => '', 'error_message' => 'No active WhatsApp provider configured.', 'retryable' => false];
            } else {
                $provider = EmailProvider::where('is_active', true)->first();
                $res = $provider
                    ? $email->send($provider, $row->recipient, $row->rendered_subject, $row->rendered_body, $campaign->sender_name, $row->attachments_json ?? [])
                    : ['ok' => false, 'http_code' => 500, 'api_response' => '', 'error_message' => 'No active Email provider configured.', 'retryable' => false];
            }

            $attempts = $row->attempts + 1;
            if ($res['ok']) {
                $row->update([
                    'status' => 'sent',
                    'http_code' => $res['http_code'],
                    'api_response' => $res['api_response'],
                    'error_message' => '',
                    'sent_at' => now(),
                ]);
            } elseif (! empty($res['retryable']) && $attempts < 3) {
                $row->update([
                    'status' => 'retrying',
                    'http_code' => $res['http_code'],
                    'api_response' => $res['api_response'],
                    'error_message' => $res['error_message'],
                ]);
            } else {
                $row->update([
                    'status' => 'failed',
                    'http_code' => $res['http_code'],
                    'api_response' => $res['api_response'],
                    'error_message' => $res['error_message'],
                ]);
            }
            $processed++;
        }

        $remaining = $campaign->recipients()->whereIn('status', ['queued', 'processing', 'retrying'])->count();
        if ($remaining === 0 && $campaign->status === 'running') {
            $campaign->update(['status' => 'completed', 'completed_at' => now(), 'next_resume_at' => null]);
        }

        return [
            'processed' => $processed,
            'status' => $campaign->fresh()->status,
            'remaining' => $remaining,
        ];
    }

    public function show(Request $request, Campaign $campaign)
    {
        $statusFilter = (string) $request->query('status', 'all');
        $search = trim((string) $request->query('search', ''));

        $counts = [
            'total' => $campaign->recipients()->count(),
            'queued' => $campaign->recipients()->whereIn('status', ['queued', 'processing', 'retrying'])->count(),
            'sent' => $campaign->recipients()->where('status', 'sent')->count(),
            'failed' => $campaign->recipients()->where('status', 'failed')->count(),
        ];

        $query = $campaign->recipients()->orderBy('row_number');
        if ($statusFilter !== 'all') {
            $query->where('status', $statusFilter);
        }
        if ($search !== '') {
            $query->where(fn ($q) => $q->where('contact_name', 'like', "%{$search}%")
                ->orWhere('recipient', 'like', "%{$search}%")
                ->orWhere('error_message', 'like', "%{$search}%"));
        }
        $recipients = $query->paginate(25)->withQueryString();

        return view('campaigns.show', compact('campaign', 'counts', 'recipients', 'statusFilter', 'search'));
    }

    public function destroy(Request $request, Campaign $campaign)
    {
        $name = $campaign->name;
        $campaign->delete();
        ActivityLogger::log('campaign_deleted', 'campaigns', "Deleted campaign \"{$name}\".", $request->user(), $request);
        return redirect()->route('campaigns.index')->with('success', "Deleted campaign \"{$name}\".");
    }

    public function exportCsv(Campaign $campaign)
    {
        $rows = $campaign->recipients()->orderBy('row_number')->get()->map(fn ($r) => [
            $r->row_number,
            $r->contact_name,
            $r->recipient,
            $r->status,
            $r->http_code ?? '',
            $r->attempts,
            $r->sent_at?->toIso8601String() ?? '',
            $r->error_message,
            $r->api_response,
        ])->all();

        $csv = CsvExporter::toCsv(['Row', 'Contact', 'Recipient', 'Status', 'HTTP Code', 'Attempts', 'Sent At', 'Error', 'API Response'], $rows);
        $slug = preg_replace('/[^a-z0-9]+/i', '-', strtolower($campaign->name)) ?: 'campaign-'.$campaign->id;

        return response($csv, 200, [
            'Content-Type' => 'text/csv; charset=UTF-8',
            'Content-Disposition' => "attachment; filename=\"{$slug}-delivery-report.csv\"",
        ]);
    }

    public function start(Request $request, Campaign $campaign)
    {
        $campaign->update(['status' => 'running', 'started_at' => $campaign->started_at ?? now()]);
        $ids = $campaign->recipients()->where('status', 'queued')->orderBy('row_number')->pluck('id')->all();
        $this->dispatchBatchJobs($campaign, $ids);
        ActivityLogger::log('campaign_started', 'campaigns', "Started campaign \"{$campaign->name}\".", $request->user(), $request);
        return back()->with('success', 'Campaign started.');
    }

    public function pause(Request $request, Campaign $campaign)
    {
        $campaign->update(['status' => 'paused']);
        ActivityLogger::log('campaign_paused', 'campaigns', "Paused campaign \"{$campaign->name}\".", $request->user(), $request);
        return back()->with('success', 'Campaign paused.');
    }

    public function resume(Request $request, Campaign $campaign)
    {
        $campaign->update(['status' => 'running', 'next_resume_at' => null]);
        $ids = $campaign->recipients()->whereIn('status', ['queued', 'retrying'])->orderBy('row_number')->pluck('id')->all();
        $this->dispatchBatchJobs($campaign, $ids);
        ActivityLogger::log('campaign_resumed', 'campaigns', "Resumed campaign \"{$campaign->name}\".", $request->user(), $request);
        return back()->with('success', 'Campaign resumed.');
    }

    public function stop(Request $request, Campaign $campaign)
    {
        $campaign->update(['status' => 'stopped']);
        ActivityLogger::log('campaign_stopped', 'campaigns', "Stopped campaign \"{$campaign->name}\".", $request->user(), $request);
        return back()->with('success', 'Campaign stopped.');
    }

    public function retryFailed(Request $request, Campaign $campaign)
    {
        $failedIds = $campaign->recipients()->where('status', 'failed')->pluck('id')->all();
        if (empty($failedIds)) {
            return back()->with('error', 'No failed rows to retry.');
        }
        CampaignRecipient::whereIn('id', $failedIds)->update(['status' => 'queued', 'error_message' => '']);
        $campaign->update(['status' => 'running']);
        $this->dispatchBatchJobs($campaign, $failedIds);
        ActivityLogger::log('retry_all_failed', 'campaigns', 'Re-queued '.count($failedIds)." failed row(s) in \"{$campaign->name}\".", $request->user(), $request);
        return back()->with('success', 'Re-queued '.count($failedIds).' failed row(s).');
    }

    public function resendRow(Request $request, CampaignRecipient $recipient, WhatsAppDispatcher $wa, EmailDispatcher $email)
    {
        $campaign = $recipient->campaign;
        $recipient->update(['status' => 'processing', 'attempts' => $recipient->attempts + 1]);

        if ($campaign->channel === 'whatsapp') {
            $provider = WhatsAppProvider::where('is_active', true)->first();
            $res = $provider
                ? $wa->send($provider, $recipient->recipient, $recipient->rendered_body, $recipient->attachments_json ?? [])
                : ['ok' => false, 'http_code' => 500, 'api_response' => '', 'error_message' => 'No active WhatsApp provider.'];
        } else {
            $provider = EmailProvider::where('is_active', true)->first();
            $res = $provider
                ? $email->send($provider, $recipient->recipient, $recipient->rendered_subject, $recipient->rendered_body, $campaign->sender_name, $recipient->attachments_json ?? [])
                : ['ok' => false, 'http_code' => 500, 'api_response' => '', 'error_message' => 'No active Email provider.'];
        }

        $recipient->update([
            'status' => $res['ok'] ? 'sent' : 'failed',
            'http_code' => $res['http_code'],
            'api_response' => $res['api_response'],
            'error_message' => $res['error_message'],
            'sent_at' => $res['ok'] ? now() : $recipient->sent_at,
        ]);

        ActivityLogger::log('manual_resend', 'campaigns', "Resent row #{$recipient->row_number} ({$recipient->recipient}).", $request->user(), $request);
        return back()->with($res['ok'] ? 'success' : 'error', "Row #{$recipient->row_number}: ".($res['ok'] ? 'Sent' : $res['error_message']));
    }
}

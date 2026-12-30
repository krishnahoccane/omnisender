<?php

namespace App\Jobs;

use App\Models\Campaign;
use App\Models\CampaignRecipient;
use App\Models\EmailProvider;
use App\Models\WhatsAppProvider;
use App\Services\EmailDispatcher;
use App\Services\WhatsAppDispatcher;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;

class SendCampaignRecipientJob implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public int $tries = 3;
    public array $backoff = [15, 45];
    public int $timeout = 90;

    public function __construct(public int $recipientId) {}

    public function handle(WhatsAppDispatcher $waDispatcher, EmailDispatcher $emailDispatcher): void
    {
        $row = CampaignRecipient::find($this->recipientId);
        if (! $row || $row->status === 'sent') {
            return;
        }

        $campaign = Campaign::find($row->campaign_id);
        if (! $campaign || in_array($campaign->status, ['paused', 'stopped', 'draft'], true)) {
            return;
        }

        $claimed = CampaignRecipient::where('id', $row->id)
            ->whereIn('status', ['queued', 'retrying'])
            ->update([
                'status' => 'processing',
                'attempts' => $row->attempts + 1,
            ]);
        if ($claimed === 0) {
            return;
        }

        if ($campaign->channel === 'whatsapp') {
            $provider = WhatsAppProvider::where('is_active', true)->first();
            $result = $provider
                ? $waDispatcher->send($provider, $row->recipient, $row->rendered_body, $row->attachments_json ?? [])
                : ['ok' => false, 'http_code' => 500, 'api_response' => '', 'error_message' => 'No active WhatsApp provider configured.', 'retryable' => false];
        } else {
            $provider = EmailProvider::where('is_active', true)->first();
            $result = $provider
                ? $emailDispatcher->send($provider, $row->recipient, $row->rendered_subject, $row->rendered_body, $campaign->sender_name, $row->attachments_json ?? [])
                : ['ok' => false, 'http_code' => 500, 'api_response' => '', 'error_message' => 'No active Email provider configured.', 'retryable' => false];
        }

        if ($result['ok']) {
            $row->update([
                'status' => 'sent',
                'http_code' => $result['http_code'],
                'api_response' => $result['api_response'],
                'error_message' => '',
                'sent_at' => now(),
            ]);
        } elseif (! empty($result['retryable']) && $this->attempts() < $this->tries) {
            $row->update([
                'status' => 'retrying',
                'http_code' => $result['http_code'],
                'api_response' => $result['api_response'],
                'error_message' => $result['error_message'],
            ]);
            $this->release($this->backoff[$this->attempts() - 1] ?? 45);
            return;
        } else {
            $row->update([
                'status' => 'failed',
                'http_code' => $result['http_code'],
                'api_response' => $result['api_response'],
                'error_message' => $result['error_message'],
            ]);
        }

        $pending = CampaignRecipient::where('campaign_id', $campaign->id)
            ->whereIn('status', ['queued', 'processing', 'retrying'])
            ->count();

        if ($pending === 0 && $campaign->status === 'running') {
            $campaign->update([
                'status' => 'completed',
                'completed_at' => now(),
                'next_resume_at' => null,
            ]);
        }
    }
}

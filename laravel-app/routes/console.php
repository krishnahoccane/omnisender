<?php

use App\Jobs\SendCampaignRecipientJob;
use App\Models\Campaign;
use App\Models\CampaignRecipient;
use Illuminate\Support\Facades\Schedule;

// Shared hosting friendly scheduler: run `* * * * * php /path/artisan schedule:run >> /dev/null 2>&1`
Schedule::call(function () {
    // Promote due scheduled campaigns
    $due = Campaign::where('status', 'scheduled')
        ->whereNotNull('scheduled_at')
        ->where('scheduled_at', '<=', now())
        ->get();

    foreach ($due as $campaign) {
        $campaign->update([
            'status' => 'running',
            'started_at' => $campaign->started_at ?? now(),
            'next_resume_at' => null,
        ]);

        $queued = CampaignRecipient::where('campaign_id', $campaign->id)
            ->where('status', 'queued')
            ->orderBy('row_number')
            ->get();

        $cumulativeDelay = 0;
        $sentInBatch = 0;
        foreach ($queued as $row) {
            if ($campaign->channel === 'whatsapp') {
                $cumulativeDelay += random_int(max(1, $campaign->min_delay_seconds), max(1, $campaign->max_delay_seconds));
            }
            $sentInBatch++;
            if ($campaign->interval_count > 0 && $campaign->interval_break_minutes > 0 && $sentInBatch >= $campaign->interval_count) {
                $cumulativeDelay += $campaign->interval_break_minutes * 60;
                $sentInBatch = 0;
            }
            SendCampaignRecipientJob::dispatch($row->id)->delay(now()->addSeconds($cumulativeDelay));
        }
    }
})->everyMinute()->name('promote-scheduled-campaigns')->withoutOverlapping();

Schedule::command('queue:work --stop-when-empty --tries=3 --timeout=90')
    ->everyMinute()
    ->withoutOverlapping()
    ->runInBackground();

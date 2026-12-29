<?php
declare(strict_types=1);

namespace RelayDesk\Services;

use RelayDesk\Core\ActivityLogger;
use RelayDesk\Core\Database;

final class CampaignWorker
{
    public static function promoteScheduled(): void
    {
        $now = gmdate('Y-m-d H:i:s');
        $due = Database::fetchAll(
            "SELECT id, name FROM campaigns WHERE status = 'scheduled' AND scheduled_at IS NOT NULL AND scheduled_at <= ?",
            [$now]
        );
        foreach ($due as $c) {
            Database::query("UPDATE campaigns SET status = 'running', started_at = ?, updated_at = ? WHERE id = ?", [$now, $now, (int) $c['id']]);
            ActivityLogger::log('campaign_started', 'campaigns', "Scheduled campaign \"{$c['name']}\" started automatically.");
        }
    }

    public static function refreshCounters(int $campaignId): array
    {
        $row = Database::fetchOne(
            "SELECT
                COUNT(*) AS total,
                SUM(CASE WHEN status = 'sent' THEN 1 ELSE 0 END) AS sent_cnt,
                SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS fail_cnt,
                SUM(CASE WHEN status IN ('pending','queued') THEN 1 ELSE 0 END) AS pending_cnt
             FROM campaign_recipients WHERE campaign_id = ?",
            [$campaignId]
        ) ?: ['total' => 0, 'sent_cnt' => 0, 'fail_cnt' => 0, 'pending_cnt' => 0];

        $total = (int) ($row['total'] ?? 0);
        $sent = (int) ($row['sent_cnt'] ?? 0);
        $failed = (int) ($row['fail_cnt'] ?? 0);
        $pending = (int) ($row['pending_cnt'] ?? 0);
        $now = gmdate('Y-m-d H:i:s');

        Database::query(
            'UPDATE campaigns SET total_count = ?, sent_count = ?, failed_count = ?, updated_at = ? WHERE id = ?',
            [$total, $sent, $failed, $now, $campaignId]
        );

        $campaign = Database::fetchOne('SELECT status, name FROM campaigns WHERE id = ?', [$campaignId]);
        if ($campaign && $campaign['status'] === 'running' && $pending === 0 && $total > 0) {
            Database::query(
                "UPDATE campaigns SET status = 'completed', completed_at = ?, updated_at = ? WHERE id = ?",
                [$now, $now, $campaignId]
            );
            ActivityLogger::log('campaign_completed', 'campaigns', "Campaign \"{$campaign['name']}\" completed ({$sent} sent, {$failed} failed).");
        }

        return ['total' => $total, 'sent' => $sent, 'failed' => $failed, 'pending' => $pending];
    }

    public static function processCampaignBatch(int $campaignId, int $limit = 5): array
    {
        $campaign = Database::fetchOne('SELECT * FROM campaigns WHERE id = ?', [$campaignId]);
        if (!$campaign) {
            return ['processed' => 0, 'status' => 'not_found', 'remaining' => 0];
        }
        if ($campaign['status'] !== 'running') {
            $counts = self::refreshCounters($campaignId);
            return ['processed' => 0, 'status' => (string) $campaign['status'], 'remaining' => $counts['pending']];
        }

        $safeLimit = max(1, min(20, $limit));
        $now = gmdate('Y-m-d H:i:s');
        $staleCutoff = gmdate('Y-m-d H:i:s', time() - 120);

        // Pick queued/pending recipients not currently locked
        $recipients = Database::fetchAll(
            "SELECT * FROM campaign_recipients
             WHERE campaign_id = ?
               AND status IN ('pending','queued')
               AND (locked_at IS NULL OR locked_at < ?)
             ORDER BY id ASC
             LIMIT {$safeLimit}",
            [$campaignId, $staleCutoff]
        );

        if (empty($recipients)) {
            $counts = self::refreshCounters($campaignId);
            $updated = Database::fetchOne('SELECT status FROM campaigns WHERE id = ?', [$campaignId]);
            return ['processed' => 0, 'status' => (string) ($updated['status'] ?? 'completed'), 'remaining' => $counts['pending']];
        }

        $attachments = json_decode((string) ($campaign['attachments_json'] ?? '[]'), true) ?: [];
        $channel = (string) $campaign['channel'];
        $provider = $channel === 'whatsapp'
            ? Database::fetchOne('SELECT * FROM whatsapp_providers WHERE is_active = 1 ORDER BY id ASC LIMIT 1')
            : Database::fetchOne('SELECT * FROM email_providers WHERE is_active = 1 ORDER BY id ASC LIMIT 1');

        $processed = 0;
        foreach ($recipients as $r) {
            $rid = (int) $r['id'];
            // Re-check campaign status in case paused/stopped mid-batch
            $live = Database::fetchOne('SELECT status FROM campaigns WHERE id = ?', [$campaignId]);
            if (!$live || $live['status'] !== 'running') {
                break;
            }

            // Lock row optimistically
            Database::query("UPDATE campaign_recipients SET locked_at = ?, updated_at = ? WHERE id = ?", [$now, $now, $rid]);

            if (!$provider) {
                $res = ['ok' => false, 'http_code' => 400, 'api_response' => '', 'error_message' => "No active {$channel} provider configured.", 'retryable' => false];
            } elseif ($channel === 'whatsapp') {
                $res = WhatsAppDispatcher::send($provider, (string) $r['target'], (string) $r['rendered_body'], $attachments, $campaign['file_url'] ?: null);
            } else {
                $res = EmailDispatcher::send($provider, (string) $r['target'], (string) $r['rendered_subject'], (string) $r['rendered_body'], $attachments);
            }

            $attempts = (int) $r['attempts'] + 1;
            $finishNow = gmdate('Y-m-d H:i:s');
            if ($res['ok']) {
                Database::query(
                    "UPDATE campaign_recipients SET status = 'sent', attempts = ?, http_code = ?, api_response = ?, error_message = NULL, locked_at = NULL, sent_at = ?, updated_at = ? WHERE id = ?",
                    [$attempts, (int) $res['http_code'], (string) $res['api_response'], $finishNow, $finishNow, $rid]
                );
            } else {
                $newStatus = (!empty($res['retryable']) && $attempts < 3) ? 'queued' : 'failed';
                Database::query(
                    "UPDATE campaign_recipients SET status = ?, attempts = ?, http_code = ?, api_response = ?, error_message = ?, locked_at = NULL, updated_at = ? WHERE id = ?",
                    [$newStatus, $attempts, (int) $res['http_code'], (string) $res['api_response'], substr((string) $res['error_message'], 0, 580), $finishNow, $rid]
                );
            }
            $processed++;
        }

        $counts = self::refreshCounters($campaignId);
        $updated = Database::fetchOne('SELECT status FROM campaigns WHERE id = ?', [$campaignId]);
        return [
            'processed' => $processed,
            'status' => (string) ($updated['status'] ?? 'completed'),
            'remaining' => $counts['pending'],
            'sent' => $counts['sent'],
            'failed' => $counts['failed'],
            'total' => $counts['total'],
        ];
    }

    public static function processAllRunning(int $limitPerCampaign = 5): array
    {
        self::promoteScheduled();
        $running = Database::fetchAll("SELECT id FROM campaigns WHERE status = 'running' ORDER BY id ASC LIMIT 10");
        $summary = [];
        foreach ($running as $c) {
            $cid = (int) $c['id'];
            $summary[$cid] = self::processCampaignBatch($cid, $limitPerCampaign);
        }
        return $summary;
    }
}

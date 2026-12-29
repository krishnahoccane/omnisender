<?php
declare(strict_types=1);

namespace RelayDesk\Controllers;

use RelayDesk\Core\ActivityLogger;
use RelayDesk\Core\Config;
use RelayDesk\Core\Database;
use RelayDesk\Core\MergeTags;
use RelayDesk\Core\Router;
use RelayDesk\Core\Security;
use RelayDesk\Services\CampaignWorker;

final class CampaignController
{
    public static function index(): void
    {
        Security::requireAuth();
        CampaignWorker::promoteScheduled();
        $campaigns = Database::fetchAll(
            'SELECT c.*, l.name AS list_name
             FROM campaigns c
             LEFT JOIN contact_lists l ON l.id = c.contact_list_id
             ORDER BY c.id DESC'
        );
        Router::render('campaigns_index', ['campaigns' => $campaigns]);
    }

    public static function create(): void
    {
        Security::requireAuth();
        $lists = Database::fetchAll(
            'SELECT l.*, (SELECT COUNT(*) FROM contacts c WHERE c.contact_list_id = l.id) AS contacts_count
             FROM contact_lists l ORDER BY l.id DESC'
        );
        $activeEmail = Database::fetchOne('SELECT name, delivery_mode FROM email_providers WHERE is_active = 1 LIMIT 1');
        $activeWa = Database::fetchOne('SELECT name, delivery_mode FROM whatsapp_providers WHERE is_active = 1 LIMIT 1');
        Router::render('campaigns_create', [
            'lists' => $lists,
            'activeEmail' => $activeEmail,
            'activeWa' => $activeWa,
        ]);
    }

    public static function store(): void
    {
        $user = Security::requireAuth();
        $name = trim((string) ($_POST['name'] ?? ''));
        $channel = ($_POST['channel'] ?? 'email') === 'whatsapp' ? 'whatsapp' : 'email';
        $listId = (int) ($_POST['contact_list_id'] ?? 0);
        $subject = trim((string) ($_POST['subject'] ?? ''));
        $body = (string) ($_POST['body'] ?? '');
        $fileUrl = trim((string) ($_POST['file_url'] ?? ''));
        $batchSize = max(1, min(20, (int) ($_POST['batch_size'] ?? 5)));
        $launch = (string) ($_POST['launch_mode'] ?? 'start_now');
        $scheduledRaw = trim((string) ($_POST['scheduled_at'] ?? ''));

        if ($name === '' || trim($body) === '' || $listId <= 0) {
            Router::flash('error', 'Campaign name, contact list, and message body are required.');
            Router::redirect('/campaigns/create');
        }
        if ($channel === 'email' && $subject === '') {
            Router::flash('error', 'Email campaigns require a subject line.');
            Router::redirect('/campaigns/create');
        }
        if ($fileUrl !== '') {
            try {
                $fileUrl = Security::validateExternalHttpUrl($fileUrl);
            } catch (\Throwable $e) {
                Router::flash('error', 'File URL rejected: ' . $e->getMessage());
                Router::redirect('/campaigns/create');
            }
        }

        $contacts = Database::fetchAll('SELECT * FROM contacts WHERE contact_list_id = ? ORDER BY id ASC', [$listId]);
        if (empty($contacts)) {
            Router::flash('error', 'Selected contact list has no contacts.');
            Router::redirect('/campaigns/create');
        }

        // Handle optional attachment upload
        $attachments = [];
        if (!empty($_FILES['attachment']['tmp_name']) && is_uploaded_file($_FILES['attachment']['tmp_name'])) {
            $orig = basename((string) ($_FILES['attachment']['name'] ?? 'file'));
            $ext = strtolower(pathinfo($orig, PATHINFO_EXTENSION));
            $allowed = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'pdf', 'csv', 'txt', 'doc', 'docx', 'xls', 'xlsx'];
            $size = (int) ($_FILES['attachment']['size'] ?? 0);
            if (in_array($ext, $allowed, true) && $size > 0 && $size <= 10 * 1024 * 1024) {
                $finfo = finfo_open(FILEINFO_MIME_TYPE);
                $mime = $finfo ? (string) finfo_file($finfo, $_FILES['attachment']['tmp_name']) : 'application/octet-stream';
                if ($finfo) {
                    finfo_close($finfo);
                }
                $stored = 'att-' . bin2hex(random_bytes(8)) . '.' . $ext;
                if (@move_uploaded_file($_FILES['attachment']['tmp_name'], Config::uploadsPath($stored))) {
                    $attachments[] = [
                        'stored_name' => $stored,
                        'original_name' => $orig,
                        'mime_type' => $mime,
                        'size' => $size,
                    ];
                }
            } else {
                Router::flash('error', 'Attachment type not allowed or file exceeds 10 MB.');
                Router::redirect('/campaigns/create');
            }
        }

        $providerRow = $channel === 'whatsapp'
            ? Database::fetchOne('SELECT name, delivery_mode FROM whatsapp_providers WHERE is_active = 1 LIMIT 1')
            : Database::fetchOne('SELECT name, delivery_mode FROM email_providers WHERE is_active = 1 LIMIT 1');
        $providerLabel = $providerRow ? "{$providerRow['name']} ({$providerRow['delivery_mode']})" : 'Unconfigured';

        $status = 'draft';
        $scheduledAt = null;
        $startedAt = null;
        $now = gmdate('Y-m-d H:i:s');
        if ($launch === 'start_now') {
            $status = 'running';
            $startedAt = $now;
        } elseif ($launch === 'schedule' && $scheduledRaw !== '') {
            $ts = strtotime($scheduledRaw);
            if ($ts !== false) {
                $status = 'scheduled';
                $scheduledAt = gmdate('Y-m-d H:i:s', $ts);
            }
        }

        Database::query(
            'INSERT INTO campaigns (name, channel, contact_list_id, provider_label, subject, body, attachments_json, file_url, status, batch_size, total_count, sent_count, failed_count, scheduled_at, started_at, created_by_id, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, ?, ?, ?, ?, ?)',
            [
                substr($name, 0, 180),
                $channel,
                $listId,
                $providerLabel,
                substr($subject, 0, 255),
                $body,
                json_encode($attachments),
                $fileUrl !== '' ? $fileUrl : null,
                $status,
                $batchSize,
                $scheduledAt,
                $startedAt,
                (int) $user['id'],
                $now,
                $now,
            ]
        );
        $campaignId = Database::lastInsertId();

        $queuedCount = 0;
        foreach ($contacts as $c) {
            $target = trim((string) ($channel === 'whatsapp' ? $c['phone'] : $c['email']));
            if ($target === '') {
                continue;
            }
            $custom = json_decode((string) ($c['custom_json'] ?? '{}'), true) ?: [];
            $vars = array_merge([
                'name' => $c['name'],
                'phone' => $c['phone'],
                'email' => $c['email'],
                'company' => $c['company'],
                'city' => $c['city'],
            ], $custom);

            $rSubj = $channel === 'email' ? MergeTags::render($subject, $vars) : '';
            $rBody = MergeTags::render($body, $vars);
            Database::query(
                'INSERT INTO campaign_recipients (campaign_id, contact_name, target, rendered_subject, rendered_body, status, attempts, created_at, updated_at)
                 VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)',
                [$campaignId, (string) $c['name'], substr($target, 0, 190), substr($rSubj, 0, 255), $rBody, 'queued', $now, $now]
            );
            $queuedCount++;
        }

        if ($queuedCount === 0) {
            Database::query('DELETE FROM campaigns WHERE id = ?', [$campaignId]);
            Router::flash('error', 'No contacts in this list had a valid ' . ($channel === 'whatsapp' ? 'phone number' : 'email address') . '.');
            Router::redirect('/campaigns/create');
        }

        Database::query('UPDATE campaigns SET total_count = ? WHERE id = ?', [$queuedCount, $campaignId]);
        ActivityLogger::log('campaign_created', 'campaigns', "Created {$channel} campaign \"{$name}\" with {$queuedCount} recipients ({$status}).");

        Router::flash('success', $status === 'running'
            ? "Campaign started! Sending {$queuedCount} recipients live below."
            : "Campaign \"{$name}\" created with {$queuedCount} queued recipients.");
        Router::redirect('/campaigns/' . $campaignId);
    }

    public static function show(int $id): void
    {
        Security::requireAuth();
        CampaignWorker::promoteScheduled();
        $campaign = Database::fetchOne(
            'SELECT c.*, l.name AS list_name
             FROM campaigns c LEFT JOIN contact_lists l ON l.id = c.contact_list_id
             WHERE c.id = ?',
            [$id]
        );
        if (!$campaign) {
            Router::flash('error', 'Campaign not found.');
            Router::redirect('/campaigns');
        }

        $filter = (string) ($_GET['status'] ?? '');
        if (in_array($filter, ['queued', 'pending', 'sent', 'failed'], true)) {
            $recipients = Database::fetchAll('SELECT * FROM campaign_recipients WHERE campaign_id = ? AND status = ? ORDER BY id ASC LIMIT 500', [$id, $filter]);
        } else {
            $recipients = Database::fetchAll('SELECT * FROM campaign_recipients WHERE campaign_id = ? ORDER BY id ASC LIMIT 500', [$id]);
        }

        $counts = CampaignWorker::refreshCounters($id);
        $campaign = Database::fetchOne('SELECT c.*, l.name AS list_name FROM campaigns c LEFT JOIN contact_lists l ON l.id = c.contact_list_id WHERE c.id = ?', [$id]) ?? $campaign;

        Router::render('campaigns_show', [
            'campaign' => $campaign,
            'recipients' => $recipients,
            'counts' => $counts,
            'filter' => $filter,
        ]);
    }

    /**
     * Zero-CLI browser-driven batch worker endpoint (called automatically while tracking page is open).
     */
    public static function tick(int $id): void
    {
        Security::requireAuth();
        $campaign = Database::fetchOne('SELECT id, batch_size FROM campaigns WHERE id = ?', [$id]);
        if (!$campaign) {
            Router::json(['error' => 'Campaign not found'], 404);
        }
        $res = CampaignWorker::processCampaignBatch($id, (int) ($campaign['batch_size'] ?? 5));
        Router::json($res);
    }

    /**
     * Optional unattended URL cron webhook (no SSH/CLI required — call via cPanel URL cron or cron-job.org).
     */
    public static function cronProcess(): void
    {
        $expected = (string) Config::get('cron_token', '');
        $provided = (string) ($_GET['token'] ?? $_SERVER['HTTP_X_CRON_TOKEN'] ?? '');
        if ($expected === '' || $provided === '' || !hash_equals($expected, $provided)) {
            Router::json(['error' => 'Unauthorized cron token'], 403);
        }
        $summary = CampaignWorker::processAllRunning(10);
        Router::json(['ok' => true, 'campaigns' => $summary, 'timestamp' => gmdate('c')]);
    }

    public static function control(int $id, string $action): void
    {
        Security::requireAuth();
        $campaign = Database::fetchOne('SELECT * FROM campaigns WHERE id = ?', [$id]);
        if (!$campaign) {
            Router::redirect('/campaigns');
        }
        $now = gmdate('Y-m-d H:i:s');
        switch ($action) {
            case 'start':
            case 'resume':
                Database::query("UPDATE campaigns SET status = 'running', started_at = COALESCE(started_at, ?), updated_at = ? WHERE id = ?", [$now, $now, $id]);
                ActivityLogger::log('campaign_started', 'campaigns', "Started/resumed campaign \"{$campaign['name']}\".");
                Router::flash('success', 'Campaign is running.');
                break;
            case 'pause':
                Database::query("UPDATE campaigns SET status = 'paused', updated_at = ? WHERE id = ?", [$now, $id]);
                ActivityLogger::log('campaign_paused', 'campaigns', "Paused campaign \"{$campaign['name']}\".");
                Router::flash('success', 'Campaign paused.');
                break;
            case 'stop':
                Database::query("UPDATE campaigns SET status = 'stopped', updated_at = ? WHERE id = ?", [$now, $id]);
                ActivityLogger::log('campaign_stopped', 'campaigns', "Stopped campaign \"{$campaign['name']}\".");
                Router::flash('success', 'Campaign stopped.');
                break;
            case 'retry':
                Database::query("UPDATE campaign_recipients SET status = 'queued', attempts = 0, error_message = NULL, locked_at = NULL, updated_at = ? WHERE campaign_id = ? AND status = 'failed'", [$now, $id]);
                Database::query("UPDATE campaigns SET status = 'running', updated_at = ? WHERE id = ?", [$now, $id]);
                ActivityLogger::log('campaign_retried', 'campaigns', "Re-queued failed recipients for \"{$campaign['name']}\".");
                Router::flash('success', 'Failed recipients re-queued.');
                break;
        }
        Router::redirect('/campaigns/' . $id);
    }

    public static function resendRow(int $recipientId): void
    {
        Security::requireAuth();
        $r = Database::fetchOne('SELECT * FROM campaign_recipients WHERE id = ?', [$recipientId]);
        if (!$r) {
            Router::redirect('/campaigns');
        }
        $cid = (int) $r['campaign_id'];
        $now = gmdate('Y-m-d H:i:s');
        Database::query(
            "UPDATE campaign_recipients SET status = 'queued', attempts = 0, error_message = NULL, locked_at = NULL, updated_at = ? WHERE id = ?",
            [$now, $recipientId]
        );
        Database::query("UPDATE campaigns SET status = 'running', updated_at = ? WHERE id = ?", [$now, $cid]);
        ActivityLogger::log('recipient_resent', 'campaigns', "Re-queued recipient {$r['target']} in campaign #{$cid}.");
        Router::flash('success', "Re-queued {$r['target']} for delivery.");
        Router::redirect('/campaigns/' . $cid);
    }

    public static function destroy(int $id): void
    {
        Security::requireAuth();
        $c = Database::fetchOne('SELECT id, name FROM campaigns WHERE id = ?', [$id]);
        if ($c) {
            Database::query('DELETE FROM campaigns WHERE id = ?', [$id]);
            ActivityLogger::log('campaign_deleted', 'campaigns', "Deleted campaign \"{$c['name']}\".");
            Router::flash('success', "Deleted campaign \"{$c['name']}\".");
        }
        Router::redirect('/campaigns');
    }

    public static function exportCsv(int $id): void
    {
        Security::requireAuth();
        $campaign = Database::fetchOne('SELECT id, name FROM campaigns WHERE id = ?', [$id]);
        if (!$campaign) {
            Router::redirect('/campaigns');
        }
        $rows = Database::fetchAll('SELECT contact_name, target, status, attempts, http_code, error_message, sent_at FROM campaign_recipients WHERE campaign_id = ? ORDER BY id ASC', [$id]);
        $csvRows = array_map(static fn ($r) => [
            $r['contact_name'],
            $r['target'],
            $r['status'],
            $r['attempts'],
            $r['http_code'],
            $r['error_message'],
            $r['sent_at'],
        ], $rows);
        MergeTags::exportCsv("campaign-{$id}-results.csv", ['Name', 'Target', 'Status', 'Attempts', 'HTTP Code', 'Error', 'Sent At'], $csvRows);
    }
}

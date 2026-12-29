<?php
declare(strict_types=1);

namespace RelayDesk\Controllers;

use RelayDesk\Core\Database;
use RelayDesk\Core\MergeTags;
use RelayDesk\Core\Router;
use RelayDesk\Core\Security;

final class ActivityLogController
{
    public static function index(): void
    {
        Security::requireAuth();
        $module = trim((string) ($_GET['module'] ?? ''));
        if ($module !== '') {
            $logs = Database::fetchAll('SELECT * FROM activity_logs WHERE module = ? ORDER BY id DESC LIMIT 250', [$module]);
        } else {
            $logs = Database::fetchAll('SELECT * FROM activity_logs ORDER BY id DESC LIMIT 250');
        }
        Router::render('activity_logs', ['logs' => $logs, 'module' => $module]);
    }

    public static function exportCsv(): void
    {
        Security::requireAuth();
        $rows = Database::fetchAll('SELECT created_at, user_name, action, module, description, ip_address FROM activity_logs ORDER BY id DESC LIMIT 1000');
        $csvRows = array_map(static fn ($r) => [
            $r['created_at'],
            $r['user_name'],
            $r['action'],
            $r['module'],
            $r['description'],
            $r['ip_address'],
        ], $rows);
        MergeTags::exportCsv('activity-logs.csv', ['Timestamp', 'User', 'Action', 'Module', 'Description', 'IP'], $csvRows);
    }
}

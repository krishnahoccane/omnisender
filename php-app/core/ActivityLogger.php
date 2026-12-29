<?php
declare(strict_types=1);

namespace RelayDesk\Core;

final class ActivityLogger
{
    public static function log(string $action, string $module, string $description, ?array $user = null): void
    {
        try {
            $actor = $user ?? Security::currentUser();
            Database::query(
                'INSERT INTO activity_logs (user_id, user_name, action, module, description, ip_address, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
                [
                    $actor ? (int) $actor['id'] : null,
                    $actor ? (string) $actor['name'] : 'System',
                    substr($action, 0, 80),
                    substr($module, 0, 48),
                    substr($description, 0, 600),
                    Security::clientIp(),
                    gmdate('Y-m-d H:i:s'),
                ]
            );
        } catch (\Throwable) {
            // Never crash primary action due to audit log write
        }
    }
}

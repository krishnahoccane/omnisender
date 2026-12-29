<?php
declare(strict_types=1);

namespace RelayDesk\Controllers;

use RelayDesk\Core\Database;
use RelayDesk\Core\Router;
use RelayDesk\Core\Security;
use RelayDesk\Services\CampaignWorker;

final class DashboardController
{
    public static function index(): void
    {
        Security::requireAuth();
        CampaignWorker::promoteScheduled();

        $totalContacts = (int) (Database::fetchOne('SELECT COUNT(*) AS c FROM contacts')['c'] ?? 0);
        $totalLists = (int) (Database::fetchOne('SELECT COUNT(*) AS c FROM contact_lists')['c'] ?? 0);
        $totalCampaigns = (int) (Database::fetchOne('SELECT COUNT(*) AS c FROM campaigns')['c'] ?? 0);
        $agg = Database::fetchOne('SELECT COALESCE(SUM(sent_count),0) AS s, COALESCE(SUM(failed_count),0) AS f FROM campaigns') ?: ['s' => 0, 'f' => 0];
        $activeEmail = Database::fetchOne('SELECT name, delivery_mode FROM email_providers WHERE is_active = 1 LIMIT 1');
        $activeWa = Database::fetchOne('SELECT name, delivery_mode FROM whatsapp_providers WHERE is_active = 1 LIMIT 1');
        $recentCampaigns = Database::fetchAll('SELECT * FROM campaigns ORDER BY id DESC LIMIT 6');
        $recentLogs = Database::fetchAll('SELECT * FROM activity_logs ORDER BY id DESC LIMIT 8');

        Router::render('dashboard', [
            'stats' => [
                'contacts' => $totalContacts,
                'lists' => $totalLists,
                'campaigns' => $totalCampaigns,
                'sent' => (int) $agg['s'],
                'failed' => (int) $agg['f'],
            ],
            'activeEmail' => $activeEmail,
            'activeWa' => $activeWa,
            'recentCampaigns' => $recentCampaigns,
            'recentLogs' => $recentLogs,
        ]);
    }
}

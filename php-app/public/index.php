<?php
declare(strict_types=1);

require_once dirname(__DIR__) . '/core/Bootstrap.php';

use RelayDesk\Controllers\ActivityLogController;
use RelayDesk\Controllers\AuthController;
use RelayDesk\Controllers\CampaignController;
use RelayDesk\Controllers\ContactController;
use RelayDesk\Controllers\DashboardController;
use RelayDesk\Controllers\InstallController;
use RelayDesk\Controllers\SettingsController;
use RelayDesk\Controllers\UploadController;
use RelayDesk\Core\Config;
use RelayDesk\Core\Router;
use RelayDesk\Core\Security;

$method = strtoupper((string) ($_SERVER['REQUEST_METHOD'] ?? 'GET'));
$path = Router::currentPath();

// Serve stylesheet reliably even when docroot/rewrite setup routes assets through PHP
if ($method === 'GET' && ($path === '/assets/app.css' || $path === '/public/assets/app.css')) {
    $cssFile = dirname(__DIR__) . '/public/assets/app.css';
    if (is_file($cssFile)) {
        header('Content-Type: text/css; charset=UTF-8');
        header('Cache-Control: public, max-age=86400');
        readfile($cssFile);
        exit;
    }
}

// Public safe media serving
if ($method === 'GET' && preg_match('#^/uploads/([A-Za-z0-9._-]+)$#', $path, $m)) {
    UploadController::show($m[1]);
}

// Optional unattended URL cron trigger (secret token auth, no session/CSRF needed)
if ($path === '/cron/process' && ($method === 'GET' || $method === 'POST')) {
    if (!Config::isInstalled()) {
        Router::json(['error' => 'Not installed'], 503);
    }
    CampaignController::cronProcess();
}

// Verify CSRF on all browser POST mutations
if ($method === 'POST') {
    Security::verifyCsrf();
}

$installed = Config::isInstalled();

// --- Installer Routes (locked once installed.lock exists) ---
if (str_starts_with($path, '/install')) {
    if ($installed) {
        Router::redirect('/login');
    }
    if ($path === '/install' && $method === 'GET') {
        InstallController::index();
        exit;
    }
    if ($path === '/install/database' && $method === 'POST') {
        InstallController::saveDatabase();
    }
    if ($path === '/install/queue' && $method === 'POST') {
        InstallController::saveQueueMode();
    }
    if ($path === '/install/smtp' && $method === 'POST') {
        InstallController::saveSmtp();
    }
    if ($path === '/install/admin' && $method === 'POST') {
        InstallController::saveAdmin();
    }
    if ($path === '/install/finish' && $method === 'POST') {
        InstallController::finish();
    }
    Router::redirect('/install');
}

// Gate all app routes until zero-CLI installation finishes
if (!$installed) {
    Router::redirect('/install');
}

// --- Auth Routes ---
if ($path === '/login' && $method === 'GET') {
    AuthController::showLogin();
    exit;
}
if ($path === '/login' && $method === 'POST') {
    AuthController::login();
}
if ($path === '/logout' && $method === 'POST') {
    AuthController::logout();
}

// --- Dashboard ---
if ($path === '/' && $method === 'GET') {
    DashboardController::index();
    exit;
}

// --- Contacts & Lists ---
if ($path === '/contacts' && $method === 'GET') {
    ContactController::index();
    exit;
}
if ($path === '/contact-lists' && $method === 'POST') {
    ContactController::storeList();
}
if ($method === 'POST' && preg_match('#^/contact-lists/(\d+)/delete$#', $path, $m)) {
    ContactController::destroyList((int) $m[1]);
}
if ($method === 'POST' && preg_match('#^/contact-lists/(\d+)/contacts$#', $path, $m)) {
    ContactController::storeContact((int) $m[1]);
}
if ($method === 'POST' && preg_match('#^/contact-lists/(\d+)/import$#', $path, $m)) {
    ContactController::importCsv((int) $m[1]);
}
if ($method === 'POST' && preg_match('#^/contacts/(\d+)/delete$#', $path, $m)) {
    ContactController::destroyContact((int) $m[1]);
}

// --- Campaigns & Zero-CLI Live Batch Worker ---
if ($path === '/campaigns' && $method === 'GET') {
    CampaignController::index();
    exit;
}
if ($path === '/campaigns/create' && $method === 'GET') {
    CampaignController::create();
    exit;
}
if ($path === '/campaigns' && $method === 'POST') {
    CampaignController::store();
}
if ($method === 'GET' && preg_match('#^/campaigns/(\d+)$#', $path, $m)) {
    CampaignController::show((int) $m[1]);
    exit;
}
if ($method === 'POST' && preg_match('#^/campaigns/(\d+)/tick$#', $path, $m)) {
    CampaignController::tick((int) $m[1]);
}
if ($method === 'POST' && preg_match('#^/campaigns/(\d+)/(start|pause|resume|stop|retry)$#', $path, $m)) {
    CampaignController::control((int) $m[1], $m[2]);
}
if ($method === 'POST' && preg_match('#^/campaigns/(\d+)/delete$#', $path, $m)) {
    CampaignController::destroy((int) $m[1]);
}
if ($method === 'GET' && preg_match('#^/campaigns/(\d+)/export$#', $path, $m)) {
    CampaignController::exportCsv((int) $m[1]);
}
if ($method === 'POST' && preg_match('#^/campaign-recipients/(\d+)/resend$#', $path, $m)) {
    CampaignController::resendRow((int) $m[1]);
}

// --- Activity Logs ---
if ($path === '/activity-logs' && $method === 'GET') {
    ActivityLogController::index();
    exit;
}
if ($path === '/activity-logs/export' && $method === 'GET') {
    ActivityLogController::exportCsv();
}

// --- Settings, Providers, Team, System ---
if ($path === '/settings' && $method === 'GET') {
    SettingsController::index();
    exit;
}
if ($path === '/settings/appearance' && $method === 'POST') {
    SettingsController::updateAppearance();
}
if ($method === 'POST' && preg_match('#^/settings/whatsapp/(\d+)$#', $path, $m)) {
    SettingsController::updateWhatsApp((int) $m[1]);
}
if ($method === 'POST' && preg_match('#^/settings/whatsapp/(\d+)/test$#', $path, $m)) {
    SettingsController::testWhatsApp((int) $m[1]);
}
if ($method === 'POST' && preg_match('#^/settings/email/(\d+)$#', $path, $m)) {
    SettingsController::updateEmail((int) $m[1]);
}
if ($method === 'POST' && preg_match('#^/settings/email/(\d+)/activate$#', $path, $m)) {
    SettingsController::activateEmail((int) $m[1]);
}
if ($method === 'POST' && preg_match('#^/settings/email/(\d+)/test$#', $path, $m)) {
    SettingsController::testEmail((int) $m[1]);
}
if ($path === '/settings/users' && $method === 'POST') {
    SettingsController::storeUser();
}
if ($method === 'POST' && preg_match('#^/settings/users/(\d+)/delete$#', $path, $m)) {
    SettingsController::destroyUser((int) $m[1]);
}
if ($path === '/settings/cron/rotate' && $method === 'POST') {
    SettingsController::rotateCronToken();
}

http_response_code(404);
echo '<!doctype html><html><body style="font-family:sans-serif;padding:40px;background:#0b0f17;color:#f1f5f9"><h1>404 Not Found</h1><p><a style="color:#818cf8" href="' . Security::e(Router::url('/')) . '">Return to Dashboard</a></p></body></html>';

<?php
declare(strict_types=1);

namespace RelayDesk\Controllers;

use RelayDesk\Core\ActivityLogger;
use RelayDesk\Core\Config;
use RelayDesk\Core\Database;
use RelayDesk\Core\Router;
use RelayDesk\Core\Security;
use RelayDesk\Services\EmailDispatcher;
use RelayDesk\Services\WhatsAppDispatcher;

final class SettingsController
{
    public static function index(): void
    {
        Security::requireAuth();
        $tab = (string) ($_GET['tab'] ?? 'appearance');
        $company = Database::getSetting('company', ['company_name' => 'RelayDesk', 'logo_url' => '', 'tagline' => '', 'support_email' => '', 'website_url' => '', 'timezone' => 'UTC']);
        $appearance = Database::getSetting('appearance', ['theme' => 'midnight-dark', 'login_style' => 'split-screen', 'nav_style' => 'left-collapsible']);
        $wa = Database::fetchOne('SELECT * FROM whatsapp_providers ORDER BY id ASC LIMIT 1');
        $emailProviders = Database::fetchAll('SELECT * FROM email_providers ORDER BY id ASC');
        foreach ($emailProviders as &$ep) {
            $cfg = EmailDispatcher::decodeConfig($ep);
            $ep['_cfg'] = $cfg;
        }
        unset($ep);
        $users = Database::fetchAll('SELECT id, name, email, role, created_at FROM users ORDER BY id ASC');
        $cronUrl = Router::fullOrigin() . '/cron/process?token=' . urlencode((string) Config::get('cron_token', ''));

        Router::render('settings', [
            'tab' => $tab,
            'company' => $company,
            'appearance' => $appearance,
            'wa' => $wa,
            'emailProviders' => $emailProviders,
            'users' => $users,
            'cronUrl' => $cronUrl,
        ]);
    }

    public static function updateAppearance(): void
    {
        Security::requireSuperAdmin();
        $companyName = trim((string) ($_POST['company_name'] ?? 'RelayDesk'));
        $tagline = trim((string) ($_POST['tagline'] ?? ''));
        $supportEmail = trim((string) ($_POST['support_email'] ?? ''));
        $websiteUrl = Security::safeUrl((string) ($_POST['website_url'] ?? ''));
        $timezone = trim((string) ($_POST['timezone'] ?? 'UTC')) ?: 'UTC';
        if (!in_array($timezone, timezone_identifiers_list(), true)) {
            $timezone = 'UTC';
        }
        $existing = Database::getSetting('company', ['logo_url' => '']);
        $logoUrl = (string) ($existing['logo_url'] ?? '');

        if (!empty($_FILES['logo']['tmp_name']) && is_uploaded_file($_FILES['logo']['tmp_name'])) {
            $ext = strtolower(pathinfo((string) ($_FILES['logo']['name'] ?? ''), PATHINFO_EXTENSION));
            $allowed = ['png', 'jpg', 'jpeg', 'gif', 'webp'];
            $finfo = finfo_open(FILEINFO_MIME_TYPE);
            $mime = $finfo ? (string) finfo_file($finfo, $_FILES['logo']['tmp_name']) : '';
            if ($finfo) {
                finfo_close($finfo);
            }
            if (in_array($ext, $allowed, true) && (int) ($_FILES['logo']['size'] ?? 0) <= 2 * 1024 * 1024 && str_starts_with($mime, 'image/')) {
                $stored = 'logo-' . bin2hex(random_bytes(6)) . '.' . $ext;
                if (@move_uploaded_file($_FILES['logo']['tmp_name'], Config::uploadsPath($stored))) {
                    $logoUrl = Router::url('/uploads/' . $stored);
                }
            }
        }

        $theme = in_array($_POST['theme'] ?? '', ['midnight-dark', 'royal-indigo', 'emerald-slate', 'classic-light'], true) ? (string) $_POST['theme'] : 'midnight-dark';
        $loginStyle = in_array($_POST['login_style'] ?? '', ['split-screen', 'glassmorphism', 'minimal-clean', 'full-bleed-gradient'], true) ? (string) $_POST['login_style'] : 'split-screen';
        $navStyle = in_array($_POST['nav_style'] ?? '', ['left-collapsible', 'top-horizontal', 'compact-rail'], true) ? (string) $_POST['nav_style'] : 'left-collapsible';

        Database::putSetting('company', [
            'company_name' => $companyName !== '' ? $companyName : 'RelayDesk',
            'logo_url' => $logoUrl,
            'tagline' => $tagline,
            'support_email' => filter_var($supportEmail, FILTER_VALIDATE_EMAIL) ? $supportEmail : '',
            'website_url' => $websiteUrl,
            'timezone' => $timezone,
        ]);
        Database::putSetting('appearance', [
            'theme' => $theme,
            'login_style' => $loginStyle,
            'nav_style' => $navStyle,
        ]);
        Config::set(['app_name' => $companyName, 'timezone' => $timezone]);
        ActivityLogger::log('appearance_updated', 'settings', "Updated branding & theme ({$theme}, {$loginStyle}, {$navStyle}).");
        Router::flash('success', 'Branding and appearance saved.');
        Router::redirect('/settings?tab=appearance');
    }

    public static function updateWhatsApp(int $id): void
    {
        Security::requireSuperAdmin();
        $wa = Database::fetchOne('SELECT * FROM whatsapp_providers WHERE id = ?', [$id]);
        if (!$wa) {
            Router::redirect('/settings?tab=whatsapp');
        }
        $endpoint = trim((string) ($_POST['endpoint_url'] ?? 'https://api.webglit.com/api/create-message'));
        $mode = ($_POST['delivery_mode'] ?? 'sandbox') === 'live' ? 'live' : 'sandbox';
        $appKey = trim((string) ($_POST['app_key'] ?? ''));
        $authKey = trim((string) ($_POST['auth_key'] ?? ''));

        $appEnc = $appKey !== '' ? Config::encrypt($appKey) : $wa['app_key_enc'];
        $authEnc = $authKey !== '' ? Config::encrypt($authKey) : $wa['auth_key_enc'];

        Database::query(
            'UPDATE whatsapp_providers SET endpoint_url = ?, delivery_mode = ?, app_key_enc = ?, auth_key_enc = ?, updated_at = ? WHERE id = ?',
            [$endpoint, $mode, $appEnc, $authEnc, gmdate('Y-m-d H:i:s'), $id]
        );
        ActivityLogger::log('whatsapp_updated', 'settings', "Updated Webglit WhatsApp settings (mode: {$mode}).");
        Router::flash('success', 'WhatsApp provider settings saved.');
        Router::redirect('/settings?tab=whatsapp');
    }

    public static function testWhatsApp(int $id): void
    {
        Security::requireSuperAdmin();
        $wa = Database::fetchOne('SELECT * FROM whatsapp_providers WHERE id = ?', [$id]);
        $phone = trim((string) ($_POST['test_phone'] ?? ''));
        if (!$wa || $phone === '') {
            Router::flash('error', 'Enter a valid test phone number.');
            Router::redirect('/settings?tab=whatsapp');
        }
        $res = WhatsAppDispatcher::send($wa, $phone, 'RelayDesk test message via Webglit WhatsApp API.');
        if ($res['ok']) {
            Router::flash('success', "Test WhatsApp accepted ({$wa['delivery_mode']} mode, HTTP {$res['http_code']}).");
        } else {
            Router::flash('error', "WhatsApp test failed: {$res['error_message']}");
        }
        Router::redirect('/settings?tab=whatsapp');
    }

    public static function updateEmail(int $id): void
    {
        Security::requireSuperAdmin();
        $ep = Database::fetchOne('SELECT * FROM email_providers WHERE id = ?', [$id]);
        if (!$ep) {
            Router::redirect('/settings?tab=email');
        }
        $existingCfg = EmailDispatcher::decodeConfig($ep);
        $incomingCfg = is_array($_POST['config'] ?? null) ? $_POST['config'] : [];
        foreach ($incomingCfg as $k => $v) {
            $clean = trim((string) $v);
            // Keep existing secret if blank placeholder left empty
            if ($clean === '' && preg_match('/key|secret|password|token/i', (string) $k)) {
                continue;
            }
            $existingCfg[(string) $k] = $clean;
        }

        $fromAddr = trim((string) ($_POST['from_address'] ?? ''));
        $fromName = trim((string) ($_POST['from_name'] ?? ''));
        $mode = ($_POST['delivery_mode'] ?? 'sandbox') === 'live' ? 'live' : 'sandbox';

        Database::query(
            'UPDATE email_providers SET from_address = ?, from_name = ?, delivery_mode = ?, config_enc = ?, updated_at = ? WHERE id = ?',
            [$fromAddr, $fromName, $mode, Config::encrypt((string) json_encode($existingCfg)), gmdate('Y-m-d H:i:s'), $id]
        );
        ActivityLogger::log('email_provider_updated', 'settings', "Updated {$ep['name']} (mode: {$mode}).");
        Router::flash('success', "{$ep['name']} saved.");
        Router::redirect('/settings?tab=email');
    }

    public static function activateEmail(int $id): void
    {
        Security::requireSuperAdmin();
        $ep = Database::fetchOne('SELECT id, name FROM email_providers WHERE id = ?', [$id]);
        if ($ep) {
            Database::query('UPDATE email_providers SET is_active = 0');
            Database::query('UPDATE email_providers SET is_active = 1, updated_at = ? WHERE id = ?', [gmdate('Y-m-d H:i:s'), $id]);
            ActivityLogger::log('email_provider_activated', 'settings', "Set active email provider to {$ep['name']}.");
            Router::flash('success', "{$ep['name']} is now the active email provider.");
        }
        Router::redirect('/settings?tab=email');
    }

    public static function testEmail(int $id): void
    {
        Security::requireSuperAdmin();
        $ep = Database::fetchOne('SELECT * FROM email_providers WHERE id = ?', [$id]);
        $to = trim((string) ($_POST['test_email'] ?? ''));
        if (!$ep || !filter_var($to, FILTER_VALIDATE_EMAIL)) {
            Router::flash('error', 'Enter a valid test recipient email.');
            Router::redirect('/settings?tab=email');
        }
        $res = EmailDispatcher::send($ep, $to, 'RelayDesk Provider Test', "<p>Test email dispatched via <strong>" . Security::e($ep['name']) . '</strong>.</p>');
        if ($res['ok']) {
            Router::flash('success', "Test email accepted via {$ep['name']} ({$ep['delivery_mode']} mode, HTTP {$res['http_code']}).");
        } else {
            Router::flash('error', "Test failed: {$res['error_message']}");
        }
        Router::redirect('/settings?tab=email');
    }

    public static function storeUser(): void
    {
        Security::requireSuperAdmin();
        $name = trim((string) ($_POST['name'] ?? ''));
        $email = strtolower(trim((string) ($_POST['email'] ?? '')));
        $pw = (string) ($_POST['password'] ?? '');
        $role = ($_POST['role'] ?? 'operator') === 'super_admin' ? 'super_admin' : 'operator';

        if (strlen($name) < 2 || !filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($pw) < 8) {
            Router::flash('error', 'Provide a name, valid email, and password (8+ chars).');
            Router::redirect('/settings?tab=team');
        }
        if (Database::fetchOne('SELECT id FROM users WHERE email = ?', [$email])) {
            Router::flash('error', 'A user with that email already exists.');
            Router::redirect('/settings?tab=team');
        }
        $now = gmdate('Y-m-d H:i:s');
        Database::query(
            'INSERT INTO users (name, email, password_hash, role, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
            [$name, $email, password_hash($pw, PASSWORD_BCRYPT), $role, $now, $now]
        );
        ActivityLogger::log('user_created', 'settings', "Created {$role} user {$email}.");
        Router::flash('success', "Team member {$email} added.");
        Router::redirect('/settings?tab=team');
    }

    public static function destroyUser(int $id): void
    {
        $actor = Security::requireSuperAdmin();
        if ((int) $actor['id'] === $id) {
            Router::flash('error', 'You cannot delete your own account.');
            Router::redirect('/settings?tab=team');
        }
        $u = Database::fetchOne('SELECT id, email FROM users WHERE id = ?', [$id]);
        if ($u) {
            Database::query('DELETE FROM users WHERE id = ?', [$id]);
            ActivityLogger::log('user_deleted', 'settings', "Deleted user {$u['email']}.");
            Router::flash('success', "Deleted user {$u['email']}.");
        }
        Router::redirect('/settings?tab=team');
    }

    public static function rotateCronToken(): void
    {
        Security::requireSuperAdmin();
        Config::set(['cron_token' => bin2hex(random_bytes(24))]);
        ActivityLogger::log('cron_token_rotated', 'settings', 'Rotated unattended URL cron token.');
        Router::flash('success', 'Cron webhook URL token rotated.');
        Router::redirect('/settings?tab=system');
    }
}

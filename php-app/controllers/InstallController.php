<?php
declare(strict_types=1);

namespace RelayDesk\Controllers;

use PDO;
use RelayDesk\Core\ActivityLogger;
use RelayDesk\Core\Config;
use RelayDesk\Core\Database;
use RelayDesk\Core\Router;
use RelayDesk\Core\Security;
use RelayDesk\Services\EmailDispatcher;

final class InstallController
{
    public static function index(): void
    {
        $step = max(1, min(6, (int) ($_GET['step'] ?? $_SESSION['install_step'] ?? 1)));
        $checks = self::runChecks();
        $allPassed = true;
        foreach ($checks as $c) {
            if (!$c['passed']) {
                $allPassed = false;
                break;
            }
        }
        Router::render('install', [
            'step' => $step,
            'checks' => $checks,
            'allPassed' => $allPassed,
            'dbConfig' => (array) Config::get('db', []),
        ], false);
    }

    private static function runChecks(): array
    {
        $exts = ['pdo', 'openssl', 'curl', 'mbstring', 'json', 'fileinfo'];
        $checks = [
            [
                'label' => 'PHP Version >= 8.1',
                'detail' => 'Detected PHP ' . PHP_VERSION,
                'passed' => version_compare(PHP_VERSION, '8.1.0', '>='),
            ],
        ];
        foreach ($exts as $ext) {
            $checks[] = [
                'label' => "Extension: {$ext}",
                'detail' => extension_loaded($ext) ? 'Loaded' : 'Missing',
                'passed' => extension_loaded($ext),
            ];
        }
        $hasDbDriver = extension_loaded('pdo_mysql') || extension_loaded('pdo_sqlite');
        $checks[] = [
            'label' => 'Database Driver (MySQL or SQLite)',
            'detail' => implode(', ', array_filter([
                extension_loaded('pdo_mysql') ? 'pdo_mysql' : null,
                extension_loaded('pdo_sqlite') ? 'pdo_sqlite' : null,
            ])) ?: 'None loaded',
            'passed' => $hasDbDriver,
        ];
        $checks[] = [
            'label' => 'Writable storage/ directory',
            'detail' => Config::storagePath(),
            'passed' => is_dir(Config::storagePath()) && is_writable(Config::storagePath()),
        ];
        $checks[] = [
            'label' => 'Writable storage/uploads/ directory',
            'detail' => Config::uploadsPath(),
            'passed' => is_dir(Config::uploadsPath()) && is_writable(Config::uploadsPath()),
        ];
        return $checks;
    }

    public static function saveDatabase(): void
    {
        $driver = ($_POST['driver'] ?? 'mysql') === 'sqlite' ? 'sqlite' : 'mysql';
        Router::setOld($_POST);

        $action = (string) ($_POST['action'] ?? 'save');

        if ($driver === 'sqlite') {
            if (!extension_loaded('pdo_sqlite')) {
                Router::flash('error', 'The pdo_sqlite PHP extension is not enabled on this server. Choose MySQL instead.');
                Router::redirect('/install?step=2');
            }
            $sqlitePath = Config::storagePath('relaydesk.sqlite');
            $dbCfg = [
                'driver' => 'sqlite',
                'host' => '127.0.0.1',
                'port' => 3306,
                'database' => '',
                'username' => '',
                'password' => '',
                'sqlite_path' => $sqlitePath,
            ];
        } else {
            $host = trim((string) ($_POST['host'] ?? '127.0.0.1'));
            $port = max(1, min(65535, (int) ($_POST['port'] ?? 3306)));
            $database = trim((string) ($_POST['database'] ?? ''));
            $username = trim((string) ($_POST['username'] ?? ''));
            $password = (string) ($_POST['password'] ?? '');
            if ($host === '' || $database === '' || $username === '') {
                Router::flash('error', 'Host, Database Name, and Username are required for MySQL.');
                Router::redirect('/install?step=2');
            }
            $dbCfg = [
                'driver' => 'mysql',
                'host' => $host,
                'port' => $port,
                'database' => $database,
                'username' => $username,
                'password' => $password,
                'sqlite_path' => '',
            ];
        }

        try {
            $pdo = Database::connect($dbCfg);
            if ($action === 'test') {
                Router::flash('success', $driver === 'sqlite' ? 'SQLite database file is writable and ready.' : 'MySQL connection succeeded.');
                Router::redirect('/install?step=2');
            }

            Config::set(['db' => $dbCfg, 'app_url' => Router::fullOrigin()]);
            Database::migrateAndSeed($pdo, $driver);
            $_SESSION['install_step'] = 3;
            Router::flash('success', 'Database tables created and default providers seeded.');
            Router::redirect('/install?step=3');
        } catch (\Throwable $e) {
            Router::flash('error', 'Database error: ' . $e->getMessage());
            Router::redirect('/install?step=2');
        }
    }

    public static function saveQueueMode(): void
    {
        $batch = max(1, min(20, (int) ($_POST['batch_size'] ?? 5)));
        $_SESSION['install_batch_size'] = $batch;
        $_SESSION['install_step'] = 4;
        Router::flash('success', "Zero-CLI batch worker configured ({$batch} recipients per cycle).");
        Router::redirect('/install?step=4');
    }

    public static function saveSmtp(): void
    {
        Router::setOld($_POST);
        if (!empty($_POST['skip_smtp'])) {
            $_SESSION['install_step'] = 5;
            Router::flash('success', 'SMTP skipped — you can configure any of the 8 email providers later in Settings.');
            Router::redirect('/install?step=5');
        }

        $host = trim((string) ($_POST['host'] ?? ''));
        $port = max(1, min(65535, (int) ($_POST['port'] ?? 587)));
        $enc = in_array($_POST['encryption'] ?? 'tls', ['tls', 'ssl', 'none'], true) ? (string) $_POST['encryption'] : 'tls';
        $username = trim((string) ($_POST['username'] ?? ''));
        $password = (string) ($_POST['password'] ?? '');
        $fromAddr = trim((string) ($_POST['from_address'] ?? ''));
        $fromName = trim((string) ($_POST['from_name'] ?? 'RelayDesk'));
        $action = (string) ($_POST['action'] ?? 'save');

        if ($action === 'test') {
            $testEmail = trim((string) ($_POST['test_email'] ?? ''));
            if (!filter_var($fromAddr, FILTER_VALIDATE_EMAIL) || !filter_var($testEmail, FILTER_VALIDATE_EMAIL)) {
                Router::flash('error', 'Enter valid From Email and Test Recipient Email addresses.');
                Router::redirect('/install?step=4');
            }
            try {
                EmailDispatcher::sendSmtp(
                    ['host' => $host, 'port' => $port, 'encryption' => $enc, 'username' => $username, 'password' => $password],
                    $fromAddr,
                    $fromName,
                    $testEmail,
                    'RelayDesk SMTP Test',
                    '<p>Your SMTP configuration succeeded during zero-CLI installation.</p>'
                );
                Router::flash('success', "Test email sent to {$testEmail}.");
            } catch (\Throwable $e) {
                Router::flash('error', 'SMTP test failed: ' . $e->getMessage());
            }
            Router::redirect('/install?step=4');
        }

        try {
            $cfg = ['host' => $host, 'port' => (string) $port, 'encryption' => $enc, 'username' => $username, 'password' => $password];
            $mode = $host !== '' ? 'live' : 'sandbox';
            Database::query(
                'UPDATE email_providers SET from_address = ?, from_name = ?, delivery_mode = ?, config_enc = ?, updated_at = ? WHERE slug = ?',
                [$fromAddr, $fromName, $mode, Config::encrypt((string) json_encode($cfg)), gmdate('Y-m-d H:i:s'), 'smtp']
            );
            $_SESSION['install_step'] = 5;
            Router::flash('success', 'SMTP configuration saved.');
            Router::redirect('/install?step=5');
        } catch (\Throwable $e) {
            Router::flash('error', 'Failed to save SMTP: ' . $e->getMessage());
            Router::redirect('/install?step=4');
        }
    }

    public static function saveAdmin(): void
    {
        Router::setOld($_POST);
        $name = trim((string) ($_POST['name'] ?? ''));
        $email = strtolower(trim((string) ($_POST['email'] ?? '')));
        $pw = (string) ($_POST['password'] ?? '');
        $confirm = (string) ($_POST['password_confirmation'] ?? '');

        if (strlen($name) < 2) {
            Router::flash('error', 'Admin name must be at least 2 characters.');
            Router::redirect('/install?step=5');
        }
        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
            Router::flash('error', 'Enter a valid admin email address.');
            Router::redirect('/install?step=5');
        }
        if (strlen($pw) < 8 || $pw !== $confirm) {
            Router::flash('error', 'Password must be at least 8 characters and match confirmation.');
            Router::redirect('/install?step=5');
        }

        try {
            $now = gmdate('Y-m-d H:i:s');
            $hash = password_hash($pw, PASSWORD_BCRYPT);
            $existing = Database::fetchOne("SELECT id FROM users WHERE role = 'super_admin' LIMIT 1");
            if ($existing) {
                Database::query(
                    'UPDATE users SET name = ?, email = ?, password_hash = ?, updated_at = ? WHERE id = ?',
                    [$name, $email, $hash, $now, (int) $existing['id']]
                );
            } else {
                Database::query(
                    "INSERT INTO users (name, email, password_hash, role, created_at, updated_at) VALUES (?, ?, ?, 'super_admin', ?, ?)",
                    [$name, $email, $hash, $now, $now]
                );
            }
            $_SESSION['install_step'] = 6;
            Router::flash('success', 'Super Admin account created.');
            Router::redirect('/install?step=6');
        } catch (\Throwable $e) {
            Router::flash('error', 'Could not create admin account: ' . $e->getMessage());
            Router::redirect('/install?step=5');
        }
    }

    public static function finish(): void
    {
        $companyName = trim((string) ($_POST['company_name'] ?? 'RelayDesk'));
        $tagline = trim((string) ($_POST['tagline'] ?? ''));
        $supportEmail = trim((string) ($_POST['support_email'] ?? ''));
        $websiteUrl = Security::safeUrl((string) ($_POST['website_url'] ?? ''));
        $timezone = trim((string) ($_POST['timezone'] ?? 'UTC')) ?: 'UTC';
        if (!in_array($timezone, timezone_identifiers_list(), true)) {
            $timezone = 'UTC';
        }

        $theme = in_array($_POST['theme'] ?? '', ['midnight-dark', 'royal-indigo', 'emerald-slate', 'classic-light'], true)
            ? (string) $_POST['theme']
            : 'midnight-dark';
        $loginStyle = in_array($_POST['login_style'] ?? '', ['split-screen', 'glassmorphism', 'minimal-clean', 'full-bleed-gradient'], true)
            ? (string) $_POST['login_style']
            : 'split-screen';
        $navStyle = in_array($_POST['nav_style'] ?? '', ['left-collapsible', 'top-horizontal', 'compact-rail'], true)
            ? (string) $_POST['nav_style']
            : 'left-collapsible';

        $logoUrl = '';
        if (!empty($_FILES['logo']['tmp_name']) && is_uploaded_file($_FILES['logo']['tmp_name'])) {
            $ext = strtolower(pathinfo((string) ($_FILES['logo']['name'] ?? ''), PATHINFO_EXTENSION));
            $allowed = ['png', 'jpg', 'jpeg', 'gif', 'webp'];
            $size = (int) ($_FILES['logo']['size'] ?? 0);
            $finfo = finfo_open(FILEINFO_MIME_TYPE);
            $mime = $finfo ? (string) finfo_file($finfo, $_FILES['logo']['tmp_name']) : '';
            if ($finfo) {
                finfo_close($finfo);
            }
            if (in_array($ext, $allowed, true) && $size > 0 && $size <= 2 * 1024 * 1024 && str_starts_with($mime, 'image/')) {
                $name = 'logo-' . bin2hex(random_bytes(6)) . '.' . $ext;
                if (@move_uploaded_file($_FILES['logo']['tmp_name'], Config::uploadsPath($name))) {
                    $logoUrl = Router::url('/uploads/' . $name);
                }
            }
        }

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

        Config::set([
            'installed' => true,
            'app_name' => $companyName !== '' ? $companyName : 'RelayDesk',
            'app_url' => Router::fullOrigin(),
            'timezone' => $timezone,
        ]);
        @file_put_contents(Config::storagePath('installed.lock'), gmdate('c'), LOCK_EX);

        $admin = Database::fetchOne("SELECT id, name, email, role FROM users WHERE role = 'super_admin' LIMIT 1");
        ActivityLogger::log('installer_completed', 'installer', "Zero-CLI installation completed for \"{$companyName}\".", $admin);

        unset($_SESSION['install_step'], $_SESSION['install_batch_size']);
        Router::flash('success', 'Installation complete! Sign in with your Super Admin account.');
        Router::redirect('/login');
    }
}

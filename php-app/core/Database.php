<?php
declare(strict_types=1);

namespace RelayDesk\Core;

use PDO;
use PDOException;

final class Database
{
    private static ?PDO $pdo = null;
    private static string $driver = 'mysql';

    public static function driver(): string
    {
        return self::$driver;
    }

    public static function connect(?array $override = null): PDO
    {
        if ($override === null && self::$pdo !== null) {
            return self::$pdo;
        }

        $cfg = $override ?? (array) Config::get('db', []);
        $driver = ($cfg['driver'] ?? 'mysql') === 'sqlite' ? 'sqlite' : 'mysql';

        $options = [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
            PDO::ATTR_TIMEOUT => 8,
        ];

        if ($driver === 'sqlite') {
            $path = (string) ($cfg['sqlite_path'] ?? '');
            if ($path === '') {
                $path = Config::storagePath('relaydesk.sqlite');
            }
            $dir = dirname($path);
            if (!is_dir($dir)) {
                @mkdir($dir, 0775, true);
            }
            $pdo = new PDO('sqlite:' . $path, null, null, $options);
            $pdo->exec('PRAGMA journal_mode = WAL;');
            $pdo->exec('PRAGMA foreign_keys = ON;');
            $pdo->exec('PRAGMA busy_timeout = 5000;');
        } else {
            $host = (string) ($cfg['host'] ?? '127.0.0.1');
            $port = (int) ($cfg['port'] ?? 3306);
            $dbName = (string) ($cfg['database'] ?? '');
            $user = (string) ($cfg['username'] ?? '');
            $pass = (string) ($cfg['password'] ?? '');
            $dsn = "mysql:host={$host};port={$port};dbname={$dbName};charset=utf8mb4";
            $pdo = new PDO($dsn, $user, $pass, $options);
        }

        if ($override === null) {
            self::$pdo = $pdo;
            self::$driver = $driver;
        }
        return $pdo;
    }

    public static function pdo(): PDO
    {
        if (self::$pdo === null) {
            return self::connect();
        }
        return self::$pdo;
    }

    public static function query(string $sql, array $params = []): \PDOStatement
    {
        $stmt = self::pdo()->prepare($sql);
        $stmt->execute($params);
        return $stmt;
    }

    public static function fetchOne(string $sql, array $params = []): ?array
    {
        $row = self::query($sql, $params)->fetch();
        return $row === false ? null : $row;
    }

    public static function fetchAll(string $sql, array $params = []): array
    {
        return self::query($sql, $params)->fetchAll();
    }

    public static function lastInsertId(): int
    {
        return (int) self::pdo()->lastInsertId();
    }

    public static function getSetting(string $key, array $default = []): array
    {
        try {
            $row = self::fetchOne('SELECT value_json FROM settings WHERE setting_key = ?', [$key]);
            if (!$row) {
                return $default;
            }
            $decoded = json_decode((string) $row['value_json'], true);
            return is_array($decoded) ? array_merge($default, $decoded) : $default;
        } catch (PDOException) {
            return $default;
        }
    }

    public static function putSetting(string $key, array $value): void
    {
        $json = json_encode($value, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
        $now = gmdate('Y-m-d H:i:s');
        $existing = self::fetchOne('SELECT setting_key FROM settings WHERE setting_key = ?', [$key]);
        if ($existing) {
            self::query('UPDATE settings SET value_json = ?, updated_at = ? WHERE setting_key = ?', [$json, $now, $key]);
        } else {
            self::query('INSERT INTO settings (setting_key, value_json, updated_at) VALUES (?, ?, ?)', [$key, $json, $now]);
        }
    }

    public static function migrateAndSeed(PDO $pdo, string $driver): void
    {
        $isSqlite = $driver === 'sqlite';
        $pk = $isSqlite
            ? 'id INTEGER PRIMARY KEY AUTOINCREMENT'
            : 'id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY';
        $engine = $isSqlite ? '' : ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci';
        $dt = $isSqlite ? 'TEXT' : 'DATETIME';
        $longText = $isSqlite ? 'TEXT' : 'LONGTEXT';

        $statements = [
            "CREATE TABLE IF NOT EXISTS settings (
                setting_key VARCHAR(80) NOT NULL PRIMARY KEY,
                value_json {$longText} NOT NULL,
                updated_at {$dt} NOT NULL
            ){$engine}",

            "CREATE TABLE IF NOT EXISTS users (
                {$pk},
                name VARCHAR(120) NOT NULL,
                email VARCHAR(190) NOT NULL UNIQUE,
                password_hash VARCHAR(255) NOT NULL,
                role VARCHAR(32) NOT NULL DEFAULT 'operator',
                created_at {$dt} NOT NULL,
                updated_at {$dt} NOT NULL
            ){$engine}",

            "CREATE TABLE IF NOT EXISTS login_attempts (
                {$pk},
                rate_key VARCHAR(190) NOT NULL,
                attempted_at INTEGER NOT NULL
            ){$engine}",

            "CREATE TABLE IF NOT EXISTS whatsapp_providers (
                {$pk},
                name VARCHAR(120) NOT NULL,
                endpoint_url VARCHAR(500) NOT NULL,
                app_key_enc TEXT NULL,
                auth_key_enc TEXT NULL,
                delivery_mode VARCHAR(16) NOT NULL DEFAULT 'sandbox',
                is_active TINYINT(1) NOT NULL DEFAULT 1,
                created_at {$dt} NOT NULL,
                updated_at {$dt} NOT NULL
            ){$engine}",

            "CREATE TABLE IF NOT EXISTS email_providers (
                {$pk},
                slug VARCHAR(48) NOT NULL UNIQUE,
                name VARCHAR(120) NOT NULL,
                description VARCHAR(300) NOT NULL,
                from_address VARCHAR(190) NOT NULL DEFAULT '',
                from_name VARCHAR(120) NOT NULL DEFAULT '',
                delivery_mode VARCHAR(16) NOT NULL DEFAULT 'sandbox',
                is_active TINYINT(1) NOT NULL DEFAULT 0,
                config_enc {$longText} NULL,
                created_at {$dt} NOT NULL,
                updated_at {$dt} NOT NULL
            ){$engine}",

            "CREATE TABLE IF NOT EXISTS contact_lists (
                {$pk},
                name VARCHAR(150) NOT NULL,
                description VARCHAR(400) NOT NULL DEFAULT '',
                columns_json TEXT NOT NULL,
                created_at {$dt} NOT NULL,
                updated_at {$dt} NOT NULL
            ){$engine}",

            "CREATE TABLE IF NOT EXISTS contacts (
                {$pk},
                contact_list_id " . ($isSqlite ? 'INTEGER' : 'BIGINT UNSIGNED') . " NOT NULL,
                name VARCHAR(150) NOT NULL DEFAULT '',
                phone VARCHAR(64) NOT NULL DEFAULT '',
                email VARCHAR(190) NOT NULL DEFAULT '',
                company VARCHAR(150) NOT NULL DEFAULT '',
                city VARCHAR(120) NOT NULL DEFAULT '',
                custom_json TEXT NOT NULL,
                created_at {$dt} NOT NULL,
                FOREIGN KEY (contact_list_id) REFERENCES contact_lists(id) ON DELETE CASCADE
            ){$engine}",

            "CREATE TABLE IF NOT EXISTS campaigns (
                {$pk},
                name VARCHAR(180) NOT NULL,
                channel VARCHAR(20) NOT NULL,
                contact_list_id " . ($isSqlite ? 'INTEGER' : 'BIGINT UNSIGNED') . " NULL,
                provider_label VARCHAR(120) NOT NULL DEFAULT '',
                subject VARCHAR(255) NOT NULL DEFAULT '',
                body {$longText} NOT NULL,
                attachments_json {$longText} NOT NULL,
                file_url VARCHAR(500) NULL,
                status VARCHAR(24) NOT NULL DEFAULT 'draft',
                batch_size INTEGER NOT NULL DEFAULT 5,
                total_count INTEGER NOT NULL DEFAULT 0,
                sent_count INTEGER NOT NULL DEFAULT 0,
                failed_count INTEGER NOT NULL DEFAULT 0,
                scheduled_at {$dt} NULL,
                started_at {$dt} NULL,
                completed_at {$dt} NULL,
                created_by_id " . ($isSqlite ? 'INTEGER' : 'BIGINT UNSIGNED') . " NULL,
                created_at {$dt} NOT NULL,
                updated_at {$dt} NOT NULL,
                FOREIGN KEY (contact_list_id) REFERENCES contact_lists(id) ON DELETE SET NULL
            ){$engine}",

            "CREATE TABLE IF NOT EXISTS campaign_recipients (
                {$pk},
                campaign_id " . ($isSqlite ? 'INTEGER' : 'BIGINT UNSIGNED') . " NOT NULL,
                contact_name VARCHAR(150) NOT NULL DEFAULT '',
                target VARCHAR(190) NOT NULL,
                rendered_subject VARCHAR(255) NOT NULL DEFAULT '',
                rendered_body {$longText} NOT NULL,
                status VARCHAR(24) NOT NULL DEFAULT 'pending',
                attempts INTEGER NOT NULL DEFAULT 0,
                http_code INTEGER NULL,
                api_response TEXT NULL,
                error_message VARCHAR(600) NULL,
                locked_at {$dt} NULL,
                sent_at {$dt} NULL,
                created_at {$dt} NOT NULL,
                updated_at {$dt} NOT NULL,
                FOREIGN KEY (campaign_id) REFERENCES campaigns(id) ON DELETE CASCADE
            ){$engine}",

            "CREATE TABLE IF NOT EXISTS activity_logs (
                {$pk},
                user_id " . ($isSqlite ? 'INTEGER' : 'BIGINT UNSIGNED') . " NULL,
                user_name VARCHAR(120) NOT NULL DEFAULT 'System',
                action VARCHAR(80) NOT NULL,
                module VARCHAR(48) NOT NULL,
                description VARCHAR(600) NOT NULL,
                ip_address VARCHAR(64) NOT NULL DEFAULT '',
                created_at {$dt} NOT NULL
            ){$engine}",
        ];

        foreach ($statements as $sql) {
            $pdo->exec($sql);
        }

        // Useful indexes (ignore if already created on repeat install attempts).
        $indexes = [
            'CREATE INDEX idx_login_attempts_key ON login_attempts (rate_key, attempted_at)',
            'CREATE INDEX idx_contacts_list ON contacts (contact_list_id)',
            'CREATE INDEX idx_recipients_campaign_status ON campaign_recipients (campaign_id, status)',
            'CREATE INDEX idx_activity_created ON activity_logs (created_at)',
        ];
        foreach ($indexes as $idxSql) {
            try {
                $pdo->exec($idxSql);
            } catch (PDOException) {
                // Index already exists
            }
        }

        $now = gmdate('Y-m-d H:i:s');

        // Seed default settings if absent
        $upsertSetting = function (string $key, array $val) use ($pdo, $now): void {
            $stmt = $pdo->prepare('SELECT setting_key FROM settings WHERE setting_key = ?');
            $stmt->execute([$key]);
            if (!$stmt->fetch()) {
                $ins = $pdo->prepare('INSERT INTO settings (setting_key, value_json, updated_at) VALUES (?, ?, ?)');
                $ins->execute([$key, json_encode($val, JSON_UNESCAPED_SLASHES), $now]);
            }
        };

        $upsertSetting('company', [
            'company_name' => 'RelayDesk',
            'logo_url' => '',
            'tagline' => 'Bulk WhatsApp & Email Campaign Platform',
            'support_email' => '',
            'website_url' => '',
            'timezone' => 'UTC',
        ]);
        $upsertSetting('appearance', [
            'theme' => 'midnight-dark',
            'login_style' => 'split-screen',
            'nav_style' => 'left-collapsible',
        ]);

        // Seed Webglit WhatsApp provider
        $waCount = (int) $pdo->query('SELECT COUNT(*) FROM whatsapp_providers')->fetchColumn();
        if ($waCount === 0) {
            $stmt = $pdo->prepare('INSERT INTO whatsapp_providers (name, endpoint_url, app_key_enc, auth_key_enc, delivery_mode, is_active, created_at, updated_at) VALUES (?, ?, NULL, NULL, ?, 1, ?, ?)');
            $stmt->execute(['Webglit WhatsApp API', 'https://api.webglit.com/api/create-message', 'sandbox', $now, $now]);
        }

        // Seed 8 Email providers
        $emailProviders = [
            ['smtp', 'SMTP (Custom / Generic)', 'Connect any standard SMTP server with TLS, SSL, or plain auth.', 1, 'campaigns@example.com', 'Campaign Desk', ['host' => '', 'port' => '587', 'encryption' => 'tls', 'username' => '', 'password' => '']],
            ['microsoft_graph', 'Microsoft Outlook / Office 365', 'Microsoft Graph API with OAuth2 client credentials and inline CID images.', 0, '', '', ['tenant_id' => '', 'client_id' => '', 'client_secret' => '', 'sender_email' => '']],
            ['mailgun', 'Mailgun', 'High-volume transactional and marketing API with US / EU regions.', 0, '', '', ['domain' => '', 'api_key' => '', 'region' => 'us']],
            ['amazon_ses', 'Amazon SES', 'AWS Simple Email Service v2 via native PHP SigV4 signing (no SDK required).', 0, '', '', ['key' => '', 'secret' => '', 'region' => 'us-east-1']],
            ['postmark', 'Postmark', 'Fast deliverability-focused email API via Server Token.', 0, '', '', ['server_token' => '']],
            ['brevo', 'Brevo (Sendinblue)', 'Send transactional and bulk campaigns through Brevo SMTP API v3.', 0, '', '', ['api_key' => '']],
            ['resend', 'Resend', 'Modern developer-first email delivery API.', 0, '', '', ['api_key' => '']],
            ['sendgrid', 'SendGrid', 'Twilio SendGrid v3 Mail Send API for bulk email campaigns.', 0, '', '', ['api_key' => '']],
        ];

        $checkEp = $pdo->prepare('SELECT id FROM email_providers WHERE slug = ?');
        $insEp = $pdo->prepare('INSERT INTO email_providers (slug, name, description, from_address, from_name, delivery_mode, is_active, config_enc, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
        foreach ($emailProviders as [$slug, $name, $desc, $active, $fromAddr, $fromName, $cfg]) {
            $checkEp->execute([$slug]);
            if (!$checkEp->fetch()) {
                $enc = Config::encrypt((string) json_encode($cfg));
                $insEp->execute([$slug, $name, $desc, $fromAddr, $fromName, 'sandbox', $active, $enc, $now, $now]);
            }
        }

        // Seed sample contact list
        $listCount = (int) $pdo->query('SELECT COUNT(*) FROM contact_lists')->fetchColumn();
        if ($listCount === 0) {
            $insList = $pdo->prepare('INSERT INTO contact_lists (name, description, columns_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?)');
            $insList->execute([
                'Q1 Customer Outreach',
                'Sample contact list ready for WhatsApp & Email merge-tag previews.',
                json_encode(['Name', 'Phone', 'Email', 'Company', 'City', 'Plan']),
                $now,
                $now,
            ]);
            $listId = (int) $pdo->lastInsertId();

            $samples = [
                ['Aarav Sharma', '+919820100101', 'aarav@example.com', 'Skyline Interiors', 'Mumbai', 'Enterprise'],
                ['Meera Nair', '+919820100102', 'meera@example.com', 'Studio Form', 'Bengaluru', 'Growth'],
                ['Rohan Kulkarni', '+919820100103', 'rohan@example.com', 'Crafted Spaces', 'Pune', 'Starter'],
                ['Priya Iyer', '+919820100104', 'priya@example.com', 'Urban Habitat', 'Chennai', 'Enterprise'],
                ['Vikram Desai', '+919820100105', 'vikram@example.com', 'Loom & Stone', 'Ahmedabad', 'Growth'],
            ];
            $insContact = $pdo->prepare('INSERT INTO contacts (contact_list_id, name, phone, email, company, city, custom_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
            foreach ($samples as [$name, $phone, $email, $company, $city, $plan]) {
                $insContact->execute([$listId, $name, $phone, $email, $company, $city, json_encode(['Plan' => $plan]), $now]);
            }
        }
    }
}

<?php
declare(strict_types=1);

namespace RelayDesk\Core;

final class Config
{
    private static ?array $data = null;
    private static string $basePath = '';

    public static function init(string $basePath): void
    {
        self::$basePath = rtrim($basePath, '/\\');
        self::load();
    }

    public static function basePath(string $sub = ''): string
    {
        return $sub === '' ? self::$basePath : self::$basePath . DIRECTORY_SEPARATOR . ltrim($sub, '/\\');
    }

    public static function storagePath(string $sub = ''): string
    {
        $dir = self::basePath('storage');
        if (!is_dir($dir)) {
            @mkdir($dir, 0775, true);
        }
        return $sub === '' ? $dir : $dir . DIRECTORY_SEPARATOR . ltrim($sub, '/\\');
    }

    public static function uploadsPath(string $sub = ''): string
    {
        $dir = self::storagePath('uploads');
        if (!is_dir($dir)) {
            @mkdir($dir, 0775, true);
        }
        return $sub === '' ? $dir : $dir . DIRECTORY_SEPARATOR . ltrim($sub, '/\\');
    }

    private static function configFile(): string
    {
        return self::storagePath('config.php');
    }

    public static function load(): array
    {
        $file = self::configFile();
        $defaults = require self::basePath('core/config.default.php');

        if (is_file($file)) {
            $loaded = require $file;
            if (is_array($loaded)) {
                self::$data = array_replace_recursive($defaults, $loaded);
            } else {
                self::$data = $defaults;
            }
        } else {
            self::$data = $defaults;
        }

        // Auto-generate persistent encryption key & cron token on first visit (zero CLI).
        $dirty = false;
        if (empty(self::$data['app_key']) || strlen((string) self::$data['app_key']) < 32) {
            self::$data['app_key'] = base64_encode(random_bytes(32));
            $dirty = true;
        }
        if (empty(self::$data['cron_token'])) {
            self::$data['cron_token'] = bin2hex(random_bytes(24));
            $dirty = true;
        }
        if ($dirty && is_writable(self::storagePath())) {
            self::save(self::$data);
        }

        return self::$data;
    }

    public static function get(string $dotKey, mixed $default = null): mixed
    {
        if (self::$data === null) {
            self::load();
        }
        $segments = explode('.', $dotKey);
        $cursor = self::$data;
        foreach ($segments as $seg) {
            if (!is_array($cursor) || !array_key_exists($seg, $cursor)) {
                return $default;
            }
            $cursor = $cursor[$seg];
        }
        return $cursor;
    }

    public static function all(): array
    {
        if (self::$data === null) {
            self::load();
        }
        return self::$data;
    }

    public static function save(array $newData): bool
    {
        self::$data = $newData;
        $dir = self::storagePath();
        if (!is_dir($dir)) {
            @mkdir($dir, 0775, true);
        }
        $file = self::configFile();
        $export = "<?php\ndeclare(strict_types=1);\n\nreturn " . var_export($newData, true) . ";\n";
        $tmp = $file . '.tmp.' . bin2hex(random_bytes(4));
        if (@file_put_contents($tmp, $export, LOCK_EX) === false) {
            return false;
        }
        @chmod($tmp, 0640);
        return @rename($tmp, $file);
    }

    public static function set(array $patch): bool
    {
        $current = self::all();
        $merged = array_replace_recursive($current, $patch);
        return self::save($merged);
    }

    public static function isInstalled(): bool
    {
        return self::get('installed') === true && is_file(self::storagePath('installed.lock'));
    }

    private static function binaryKey(): string
    {
        $raw = base64_decode((string) self::get('app_key', ''), true);
        if ($raw === false || strlen($raw) !== 32) {
            return hash('sha256', (string) self::get('app_key', ''), true);
        }
        return $raw;
    }

    public static function encrypt(string $plaintext): string
    {
        if ($plaintext === '') {
            return '';
        }
        $iv = random_bytes(12);
        $tag = '';
        $cipher = openssl_encrypt($plaintext, 'aes-256-gcm', self::binaryKey(), OPENSSL_RAW_DATA, $iv, $tag, '', 16);
        if ($cipher === false) {
            throw new \RuntimeException('Encryption failed.');
        }
        return 'v1:' . base64_encode($iv . $tag . $cipher);
    }

    public static function decrypt(?string $payload): string
    {
        if ($payload === null || $payload === '') {
            return '';
        }
        if (!str_starts_with($payload, 'v1:')) {
            return '';
        }
        $raw = base64_decode(substr($payload, 3), true);
        if ($raw === false || strlen($raw) < 29) {
            return '';
        }
        $iv = substr($raw, 0, 12);
        $tag = substr($raw, 12, 16);
        $cipher = substr($raw, 28);
        $plain = openssl_decrypt($cipher, 'aes-256-gcm', self::binaryKey(), OPENSSL_RAW_DATA, $iv, $tag);
        return $plain === false ? '' : $plain;
    }
}

<?php
declare(strict_types=1);

namespace RelayDesk\Core;

final class Security
{
    public static function sendHeaders(): void
    {
        header('X-Content-Type-Options: nosniff');
        header('X-Frame-Options: SAMEORIGIN');
        header('Referrer-Policy: strict-origin-when-cross-origin');
        header('Permissions-Policy: camera=(), microphone=(), geolocation=()');
        header("Content-Security-Policy: default-src 'self'; img-src 'self' data: https:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; frame-src 'self' blob:; frame-ancestors 'self'; base-uri 'self'; form-action 'self'");
    }

    public static function isHttps(): bool
    {
        if (!empty($_SERVER['HTTPS']) && strtolower((string) $_SERVER['HTTPS']) !== 'off') {
            return true;
        }
        if (isset($_SERVER['SERVER_PORT']) && (int) $_SERVER['SERVER_PORT'] === 443) {
            return true;
        }
        if (strtolower((string) ($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '')) === 'https') {
            return true;
        }
        return false;
    }

    public static function startSession(): void
    {
        if (session_status() === PHP_SESSION_ACTIVE) {
            return;
        }
        ini_set('session.use_strict_mode', '1');
        ini_set('session.use_only_cookies', '1');
        session_name('relaydesk_sid');
        session_set_cookie_params([
            'lifetime' => 7200,
            'path' => '/',
            'secure' => self::isHttps(),
            'httponly' => true,
            'samesite' => 'Lax',
        ]);
        session_start();
    }

    public static function csrfToken(): string
    {
        if (empty($_SESSION['_csrf']) || !is_string($_SESSION['_csrf'])) {
            $_SESSION['_csrf'] = bin2hex(random_bytes(32));
        }
        return $_SESSION['_csrf'];
    }

    public static function csrfField(): string
    {
        return '<input type="hidden" name="_csrf" value="' . self::e(self::csrfToken()) . '">';
    }

    public static function verifyCsrf(): void
    {
        $sent = (string) ($_POST['_csrf'] ?? $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '');
        $expected = (string) ($_SESSION['_csrf'] ?? '');
        if ($expected === '' || $sent === '' || !hash_equals($expected, $sent)) {
            http_response_code(419);
            exit('Session expired or invalid security token. Please go back, refresh, and try again.');
        }

        // Verify Origin header matches Host when present
        $origin = (string) ($_SERVER['HTTP_ORIGIN'] ?? '');
        if ($origin !== '') {
            $originHost = (string) (parse_url($origin, PHP_URL_HOST) ?? '');
            $reqHost = (string) explode(':', (string) ($_SERVER['HTTP_HOST'] ?? ''))[0];
            if ($originHost !== '' && $reqHost !== '' && strcasecmp($originHost, $reqHost) !== 0) {
                http_response_code(403);
                exit('Cross-origin request blocked.');
            }
        }
    }

    public static function e(mixed $value): string
    {
        return htmlspecialchars((string) ($value ?? ''), ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
    }

    public static function safeUrl(string $url): string
    {
        $trimmed = trim($url);
        if ($trimmed === '') {
            return '';
        }
        if (str_starts_with($trimmed, '/')) {
            return $trimmed;
        }
        $scheme = strtolower((string) (parse_url($trimmed, PHP_URL_SCHEME) ?? ''));
        return in_array($scheme, ['http', 'https'], true) ? $trimmed : '';
    }

    public static function clientIp(): string
    {
        $ip = (string) ($_SERVER['REMOTE_ADDR'] ?? '0.0.0.0');
        return filter_var($ip, FILTER_VALIDATE_IP) ? $ip : '0.0.0.0';
    }

    public static function currentUser(): ?array
    {
        $userId = (int) ($_SESSION['user_id'] ?? 0);
        if ($userId <= 0 || !Config::isInstalled()) {
            return null;
        }
        static $cached = null;
        static $cachedId = 0;
        if ($cached !== null && $cachedId === $userId) {
            return $cached;
        }
        try {
            $user = Database::fetchOne('SELECT id, name, email, role, created_at FROM users WHERE id = ?', [$userId]);
            if (!$user) {
                unset($_SESSION['user_id']);
                return null;
            }
            $cached = $user;
            $cachedId = $userId;
            return $user;
        } catch (\Throwable) {
            return null;
        }
    }

    public static function requireAuth(): array
    {
        $user = self::currentUser();
        if (!$user) {
            Router::redirect('/login');
        }
        return $user;
    }

    public static function requireSuperAdmin(): array
    {
        $user = self::requireAuth();
        if (($user['role'] ?? '') !== 'super_admin') {
            http_response_code(403);
            Router::flash('error', 'Only Super Admins can modify system settings or providers.');
            Router::redirect('/settings');
        }
        return $user;
    }

    public static function validateExternalHttpUrl(string $url): string
    {
        $trimmed = trim($url);
        if ($trimmed === '' || !filter_var($trimmed, FILTER_VALIDATE_URL)) {
            throw new \InvalidArgumentException('Invalid external URL.');
        }
        $parts = parse_url($trimmed);
        $scheme = strtolower((string) ($parts['scheme'] ?? ''));
        $host = strtolower((string) ($parts['host'] ?? ''));

        if (!in_array($scheme, ['http', 'https'], true)) {
            throw new \InvalidArgumentException('Only HTTP and HTTPS URLs are permitted.');
        }
        if ($host === '' || in_array($host, ['localhost', '127.0.0.1', '::1', '0.0.0.0'], true) || str_ends_with($host, '.local') || str_ends_with($host, '.internal')) {
            throw new \InvalidArgumentException('Local or internal hostnames are not allowed.');
        }

        $ips = filter_var($host, FILTER_VALIDATE_IP) ? [$host] : (@gethostbynamel($host) ?: []);
        foreach ($ips as $ip) {
            if (!filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE)) {
                throw new \InvalidArgumentException('Private or reserved network addresses are not allowed.');
            }
        }
        return $trimmed;
    }

    public static function csvCell(mixed $value): string
    {
        $s = (string) ($value ?? '');
        if ($s !== '' && preg_match('/^[=+\-@\t\r]/', $s) === 1) {
            return "'" . $s;
        }
        return $s;
    }

    public static function resolveUploadPath(string $filename): ?string
    {
        $clean = basename($filename);
        if ($clean === '' || !preg_match('/^[A-Za-z0-9._-]+$/', $clean)) {
            return null;
        }
        $base = realpath(Config::uploadsPath());
        if ($base === false) {
            return null;
        }
        $full = realpath($base . DIRECTORY_SEPARATOR . $clean);
        if ($full === false || !str_starts_with($full, $base . DIRECTORY_SEPARATOR) || !is_file($full)) {
            return null;
        }
        return $full;
    }
}

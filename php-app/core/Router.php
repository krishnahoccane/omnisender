<?php
declare(strict_types=1);

namespace RelayDesk\Core;

final class Router
{
    private static string $baseUrl = '';

    public static function detectBaseUrl(): string
    {
        if (self::$baseUrl !== '') {
            return self::$baseUrl;
        }
        $scriptName = str_replace('\\', '/', (string) ($_SERVER['SCRIPT_NAME'] ?? '/index.php'));
        $dir = rtrim(dirname($scriptName), '/');
        if (str_ends_with($dir, '/public')) {
            $dir = rtrim(substr($dir, 0, -7), '/');
        }
        self::$baseUrl = $dir === '' ? '' : $dir;
        return self::$baseUrl;
    }

    public static function url(string $path = '/'): string
    {
        $clean = '/' . ltrim($path, '/');
        return self::detectBaseUrl() . $clean;
    }

    public static function fullOrigin(): string
    {
        $scheme = Security::isHttps() ? 'https' : 'http';
        $host = (string) ($_SERVER['HTTP_HOST'] ?? 'localhost');
        return $scheme . '://' . $host . self::detectBaseUrl();
    }

    public static function currentPath(): string
    {
        $raw = (string) parse_url((string) ($_SERVER['REQUEST_URI'] ?? '/'), PHP_URL_PATH);
        $base = self::detectBaseUrl();
        if ($base !== '' && str_starts_with($raw, $base)) {
            $raw = substr($raw, strlen($base));
        }
        if (str_starts_with($raw, '/public')) {
            $raw = substr($raw, 7);
        }
        $normalized = '/' . trim($raw, '/');
        return $normalized === '/' ? '/' : rtrim($normalized, '/');
    }

    public static function redirect(string $path): never
    {
        $target = (str_starts_with($path, 'http://') || str_starts_with($path, 'https://'))
            ? $path
            : self::url($path);
        header('Location: ' . $target, true, 302);
        exit;
    }

    public static function flash(string $type, string $message): void
    {
        $_SESSION['_flash'][$type] = $message;
    }

    public static function pullFlash(string $type): ?string
    {
        $msg = $_SESSION['_flash'][$type] ?? null;
        unset($_SESSION['_flash'][$type]);
        return is_string($msg) ? $msg : null;
    }

    public static function setOld(array $input): void
    {
        $safe = $input;
        unset($safe['password'], $safe['password_confirmation'], $safe['_csrf']);
        $_SESSION['_old'] = $safe;
    }

    public static function old(string $key, string $default = ''): string
    {
        $val = $_SESSION['_old'][$key] ?? $default;
        return is_scalar($val) ? (string) $val : $default;
    }

    public static function clearOld(): void
    {
        unset($_SESSION['_old']);
    }

    public static function render(string $view, array $data = [], bool $useLayout = true): void
    {
        $company = Config::isInstalled()
            ? Database::getSetting('company', ['company_name' => 'RelayDesk', 'logo_url' => '', 'tagline' => '', 'timezone' => 'UTC'])
            : ['company_name' => (string) Config::get('app_name', 'RelayDesk'), 'logo_url' => '', 'tagline' => 'Zero-CLI Bulk Messaging Platform', 'timezone' => 'UTC'];

        $appearance = Config::isInstalled()
            ? Database::getSetting('appearance', ['theme' => 'midnight-dark', 'login_style' => 'split-screen', 'nav_style' => 'left-collapsible'])
            : ['theme' => 'midnight-dark', 'login_style' => 'split-screen', 'nav_style' => 'left-collapsible'];

        $currentUser = Security::currentUser();
        $flashSuccess = self::pullFlash('success');
        $flashError = self::pullFlash('error');

        $viewFile = Config::basePath('views/' . $view . '.php');
        if (!is_file($viewFile)) {
            http_response_code(500);
            exit('View not found.');
        }

        extract($data, EXTR_SKIP);

        ob_start();
        require $viewFile;
        $content = (string) ob_get_clean();

        if ($useLayout) {
            require Config::basePath('views/layout.php');
        } else {
            echo $content;
        }
        self::clearOld();
    }

    public static function json(array $payload, int $status = 200): never
    {
        http_response_code($status);
        header('Content-Type: application/json; charset=UTF-8');
        echo json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
        exit;
    }
}

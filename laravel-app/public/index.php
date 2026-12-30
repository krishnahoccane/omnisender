<?php

use Illuminate\Http\Request;

define('LARAVEL_START', microtime(true));

$basePath = dirname(__DIR__);

// Ensure all required writable Laravel runtime directories exist (zip extractors often skip empty folders).
foreach ([
    '/storage/app/uploads',
    '/storage/framework/cache/data',
    '/storage/framework/sessions',
    '/storage/framework/views',
    '/storage/logs',
    '/bootstrap/cache',
] as $relDir) {
    $dir = $basePath.$relDir;
    if (! is_dir($dir)) {
        @mkdir($dir, 0775, true);
    }
}

$isInstalled = file_exists($basePath.'/storage/installed');

// Zero-CLI bootstrap: auto-create .env and generate cryptographically secure APP_KEY if missing.
$envPath = $basePath.'/.env';
$examplePath = $basePath.'/.env.example';
if (! file_exists($envPath) && file_exists($examplePath)) {
    @copy($examplePath, $envPath);
}
if (file_exists($envPath) && is_writable($envPath)) {
    $envContents = file_get_contents($envPath);
    if ($envContents !== false) {
        $dirty = false;
        if (! preg_match('/^APP_KEY=base64:[A-Za-z0-9+\/=]+$/m', $envContents)) {
            $generatedKey = 'base64:'.base64_encode(random_bytes(32));
            if (preg_match('/^APP_KEY=.*$/m', $envContents)) {
                $envContents = (string) preg_replace_callback('/^APP_KEY=.*$/m', static fn () => 'APP_KEY='.$generatedKey, $envContents);
            } else {
                $envContents .= "\nAPP_KEY=".$generatedKey."\n";
            }
            $dirty = true;
        }
        // Prevent 500 on /install before MySQL tables exist (upgrades older .env copied from earlier .env.example).
        if (! $isInstalled) {
            if (preg_match('/^SESSION_DRIVER=database\s*$/m', $envContents)) {
                $envContents = (string) preg_replace('/^SESSION_DRIVER=database\s*$/m', 'SESSION_DRIVER=file', $envContents);
                $dirty = true;
            }
            if (preg_match('/^CACHE_STORE=database\s*$/m', $envContents)) {
                $envContents = (string) preg_replace('/^CACHE_STORE=database\s*$/m', 'CACHE_STORE=file', $envContents);
                $dirty = true;
            }
        }
        if ($dirty) {
            file_put_contents($envPath, $envContents, LOCK_EX);
        }
    }
}

if (file_exists($maintenance = $basePath.'/storage/framework/maintenance.php')) {
    require $maintenance;
}

$autoloadPath = $basePath.'/vendor/autoload.php';
if (! file_exists($autoloadPath)) {
    require __DIR__.'/bootstrap-composer.php';
    exit;
}

require $autoloadPath;

try {
    (require_once $basePath.'/bootstrap/app.php')
        ->handleRequest(Request::capture());
} catch (Throwable $e) {
    $logLine = '['.gmdate('c').'] '.get_class($e).': '.$e->getMessage().' in '.$e->getFile().':'.$e->getLine()."\n";
    @file_put_contents($basePath.'/storage/logs/boot-error.log', $logLine, FILE_APPEND | LOCK_EX);

    if (! $isInstalled) {
        http_response_code(500);
        header('Content-Type: text/html; charset=UTF-8');
        $safeMsg = htmlspecialchars(get_class($e).': '.$e->getMessage(), ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
        $safeLoc = htmlspecialchars(basename($e->getFile()).':'.$e->getLine(), ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
        exit('<!doctype html><html><body style="font-family:sans-serif;max-width:720px;margin:50px auto;padding:24px;background:#0b0f17;color:#f1f5f9"><h1>Setup Boot Error (HTTP 500)</h1><p style="color:#ef4444;font-family:monospace;background:#111827;padding:14px;border-radius:8px;border:1px solid #3f1d1d">'.$safeMsg.'<br><small style="color:#94a3b8">Location: '.$safeLoc.'</small></p><p style="color:#94a3b8">Full details logged to <code>storage/logs/boot-error.log</code>. This diagnostic screen disables itself automatically once installation completes.</p></body></html>');
    }
    throw $e;
}

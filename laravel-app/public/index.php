<?php

use Illuminate\Http\Request;

define('LARAVEL_START', microtime(true));

$basePath = dirname(__DIR__);

// Zero-CLI bootstrap: auto-create .env and generate cryptographically secure APP_KEY if missing.
$envPath = $basePath.'/.env';
$examplePath = $basePath.'/.env.example';
if (! file_exists($envPath) && file_exists($examplePath)) {
    @copy($examplePath, $envPath);
}
if (file_exists($envPath) && is_writable($envPath)) {
    $envContents = file_get_contents($envPath);
    if ($envContents !== false && ! preg_match('/^APP_KEY=base64:[A-Za-z0-9+\/=]+$/m', $envContents)) {
        $generatedKey = 'base64:'.base64_encode(random_bytes(32));
        if (preg_match('/^APP_KEY=.*$/m', $envContents)) {
            $updated = preg_replace('/^APP_KEY=.*$/m', 'APP_KEY='.$generatedKey, $envContents);
        } else {
            $updated = $envContents."\nAPP_KEY=".$generatedKey."\n";
        }
        if ($updated !== null) {
            file_put_contents($envPath, $updated, LOCK_EX);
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

(require_once $basePath.'/bootstrap/app.php')
    ->handleRequest(Request::capture());

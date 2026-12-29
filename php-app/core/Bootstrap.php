<?php
declare(strict_types=1);

$basePath = dirname(__DIR__);

spl_autoload_register(static function (string $class) use ($basePath): void {
    $map = [
        'RelayDesk\\Core\\' => 'core/',
        'RelayDesk\\Services\\' => 'services/',
        'RelayDesk\\Controllers\\' => 'controllers/',
    ];
    foreach ($map as $prefix => $dir) {
        if (str_starts_with($class, $prefix)) {
            $rel = substr($class, strlen($prefix));
            $file = $basePath . '/' . $dir . str_replace('\\', '/', $rel) . '.php';
            if (is_file($file)) {
                require_once $file;
            }
            return;
        }
    }
});

use RelayDesk\Core\Config;
use RelayDesk\Core\Security;

Config::init($basePath);
date_default_timezone_set((string) Config::get('timezone', 'UTC') ?: 'UTC');
ini_set('display_errors', '0');
error_reporting(E_ALL);

Security::sendHeaders();
Security::startSession();

<?php
declare(strict_types=1);

namespace RelayDesk\Controllers;

use RelayDesk\Core\ActivityLogger;
use RelayDesk\Core\Database;
use RelayDesk\Core\Router;
use RelayDesk\Core\Security;

final class AuthController
{
    public static function showLogin(): void
    {
        if (Security::currentUser()) {
            Router::redirect('/');
        }
        Router::render('login', [], false);
    }

    public static function login(): void
    {
        $email = strtolower(trim((string) ($_POST['email'] ?? '')));
        $password = (string) ($_POST['password'] ?? '');
        $rateKey = Security::clientIp() . '|' . $email;
        $now = time();

        // Purge old login attempts (> 15 minutes)
        Database::query('DELETE FROM login_attempts WHERE attempted_at < ?', [$now - 900]);
        $recent = (int) (Database::fetchOne('SELECT COUNT(*) AS cnt FROM login_attempts WHERE rate_key = ?', [$rateKey])['cnt'] ?? 0);
        if ($recent >= 8) {
            Router::flash('error', 'Too many failed attempts. Please wait 15 minutes before trying again.');
            Router::redirect('/login');
        }

        if ($email === '' || $password === '') {
            Router::flash('error', 'Email and password are required.');
            Router::redirect('/login');
        }

        $user = Database::fetchOne('SELECT * FROM users WHERE email = ? LIMIT 1', [$email]);
        if (!$user || !password_verify($password, (string) $user['password_hash'])) {
            Database::query('INSERT INTO login_attempts (rate_key, attempted_at) VALUES (?, ?)', [$rateKey, $now]);
            ActivityLogger::log('login_failed', 'auth', "Failed login attempt for {$email}.");
            Router::flash('error', 'Invalid email or password.');
            Router::redirect('/login');
        }

        Database::query('DELETE FROM login_attempts WHERE rate_key = ?', [$rateKey]);
        session_regenerate_id(true);
        $_SESSION['user_id'] = (int) $user['id'];
        $_SESSION['_csrf'] = bin2hex(random_bytes(32));

        ActivityLogger::log('login_success', 'auth', "Signed in as {$user['email']}.", $user);
        Router::redirect('/');
    }

    public static function logout(): void
    {
        $user = Security::currentUser();
        if ($user) {
            ActivityLogger::log('logout', 'auth', "Signed out from {$user['email']}.", $user);
        }
        $_SESSION = [];
        if (ini_get('session.use_cookies')) {
            $p = session_get_cookie_params();
            setcookie(session_name(), '', time() - 42000, $p['path'], $p['domain'], $p['secure'], $p['httponly']);
        }
        session_destroy();
        Router::redirect('/login');
    }
}

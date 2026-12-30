<?php

namespace App\Http\Controllers;

use App\Models\EmailProvider;
use App\Models\Setting;
use App\Models\User;
use App\Services\ActivityLogger;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Config;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;

class InstallController extends Controller
{
    public function index(Request $request)
    {
        $step = max(1, min(6, (int) $request->query('step', session('install_step', 1))));
        $checks = $this->runPrerequisites();
        $allPassed = collect($checks)->every(fn ($c) => $c['passed']);

        return view('install.wizard', compact('step', 'checks', 'allPassed'));
    }

    private function runPrerequisites(): array
    {
        $requiredExts = ['pdo', 'pdo_mysql', 'mbstring', 'openssl', 'tokenizer', 'xml', 'ctype', 'json', 'curl', 'fileinfo', 'zip'];
        $checks = [
            [
                'label' => 'PHP Version >= 8.3',
                'detail' => 'Detected PHP '.PHP_VERSION,
                'passed' => version_compare(PHP_VERSION, '8.3.0', '>='),
            ],
        ];
        foreach ($requiredExts as $ext) {
            $checks[] = [
                'label' => "Extension: {$ext}",
                'detail' => extension_loaded($ext) ? 'Loaded' : 'Missing',
                'passed' => extension_loaded($ext),
            ];
        }
        $checks[] = [
            'label' => 'Writable storage/',
            'detail' => storage_path(),
            'passed' => is_writable(storage_path()),
        ];
        $checks[] = [
            'label' => 'Writable bootstrap/cache/',
            'detail' => base_path('bootstrap/cache'),
            'passed' => is_writable(base_path('bootstrap/cache')),
        ];
        return $checks;
    }

    private function writeEnvValues(array $pairs): void
    {
        $envPath = base_path('.env');
        if (! file_exists($envPath) && file_exists(base_path('.env.example'))) {
            copy(base_path('.env.example'), $envPath);
        }
        $content = file_exists($envPath) ? (string) file_get_contents($envPath) : '';
        foreach ($pairs as $key => $val) {
            $raw = (string) $val;
            $needsQuotes = preg_match('/[\s#"\'=$\\\\]/', $raw) === 1;
            $escaped = $needsQuotes
                ? '"'.str_replace(['\\', '"', '$'], ['\\\\', '\\"', '\\$'], $raw).'"'
                : $raw;
            $line = "{$key}={$escaped}";
            $pattern = "/^{$key}=.*$/m";
            if (preg_match($pattern, $content)) {
                $content = (string) preg_replace_callback($pattern, static fn () => $line, $content);
            } else {
                $content .= "\n{$line}";
            }
        }
        file_put_contents($envPath, trim($content)."\n", LOCK_EX);
    }

    public function testDatabase(Request $request)
    {
        $data = $request->validate([
            'host' => 'required|string',
            'port' => 'required|integer|min:1|max:65535',
            'database' => 'required|string',
            'username' => 'required|string',
            'password' => 'nullable|string',
        ]);
        try {
            $dsn = "mysql:host={$data['host']};port={$data['port']};dbname={$data['database']};charset=utf8mb4";
            new \PDO($dsn, $data['username'], $data['password'] ?? '', [\PDO::ATTR_TIMEOUT => 5, \PDO::ATTR_ERRMODE => \PDO::ERRMODE_EXCEPTION]);
            return back()->withInput()->with('success', 'MySQL connection succeeded.');
        } catch (\Throwable $e) {
            return back()->withInput()->with('error', 'Database connection failed: '.$e->getMessage());
        }
    }

    public function saveDatabase(Request $request)
    {
        $data = $request->validate([
            'host' => 'required|string',
            'port' => 'required|integer|min:1|max:65535',
            'database' => 'required|string',
            'username' => 'required|string',
            'password' => 'nullable|string',
        ]);
        try {
            $this->writeEnvValues([
                'DB_CONNECTION' => 'mysql',
                'DB_HOST' => $data['host'],
                'DB_PORT' => $data['port'],
                'DB_DATABASE' => $data['database'],
                'DB_USERNAME' => $data['username'],
                'DB_PASSWORD' => $data['password'] ?? '',
            ]);

            Config::set('database.default', 'mysql');
            Config::set('database.connections.mysql.host', $data['host']);
            Config::set('database.connections.mysql.port', $data['port']);
            Config::set('database.connections.mysql.database', $data['database']);
            Config::set('database.connections.mysql.username', $data['username']);
            Config::set('database.connections.mysql.password', $data['password'] ?? '');
            DB::purge('mysql');
            DB::reconnect('mysql');

            Artisan::call('migrate', ['--force' => true]);
            Artisan::call('db:seed', ['--force' => true]);

            session(['install_step' => 3]);
            return redirect()->route('install.index', ['step' => 3])->with('success', 'Database migrated and default providers seeded.');
        } catch (\Throwable $e) {
            return back()->withInput()->with('error', 'Migration failed: '.$e->getMessage());
        }
    }

    public function testRedis(Request $request)
    {
        $host = $request->input('host', '127.0.0.1');
        $port = (int) $request->input('port', 6379);
        $sock = @fsockopen($host, $port, $errno, $errstr, 2);
        if ($sock) {
            fclose($sock);
            return back()->withInput()->with('success', "Redis reachable at {$host}:{$port}.");
        }
        return back()->withInput()->with('error', "Unable to reach Redis at {$host}:{$port}. Click Skip Redis to use Database queue/cache.");
    }

    public function saveRedis(Request $request)
    {
        if ($request->boolean('skip_redis')) {
            $this->writeEnvValues(['QUEUE_CONNECTION' => 'database', 'CACHE_STORE' => 'database']);
        } else {
            $this->writeEnvValues([
                'QUEUE_CONNECTION' => 'redis',
                'CACHE_STORE' => 'redis',
                'REDIS_HOST' => $request->input('host', '127.0.0.1'),
                'REDIS_PORT' => $request->input('port', '6379'),
                'REDIS_PASSWORD' => $request->input('password', 'null') ?: 'null',
                'REDIS_DB' => $request->input('database', '0'),
            ]);
        }
        session(['install_step' => 4]);
        return redirect()->route('install.index', ['step' => 4])->with('success', 'Queue & cache drivers saved.');
    }

    public function testSmtp(Request $request)
    {
        $data = $request->validate([
            'host' => 'required|string',
            'port' => 'required|integer',
            'encryption' => 'nullable|string',
            'username' => 'nullable|string',
            'password' => 'nullable|string',
            'from_address' => 'required|email',
            'from_name' => 'nullable|string',
            'test_email' => 'required|email',
        ]);
        try {
            $enc = strtolower((string) ($data['encryption'] ?? 'tls'));
            Config::set('mail.mailers.install_test', [
                'transport' => 'smtp',
                'scheme' => $enc === 'ssl' ? 'smtps' : 'smtp',
                'host' => $data['host'],
                'port' => (int) $data['port'],
                'username' => ($data['username'] ?? '') !== '' ? $data['username'] : null,
                'password' => ($data['password'] ?? '') !== '' ? $data['password'] : null,
                'timeout' => 10,
            ]);
            Mail::purge('install_test');
            Mail::mailer('install_test')->raw('SMTP verification succeeded during RelayDesk installation.', function ($m) use ($data) {
                $m->from($data['from_address'], $data['from_name'] ?? 'RelayDesk')->to($data['test_email'])->subject('SMTP Verification Test');
            });
            return back()->withInput()->with('success', "Test email sent to {$data['test_email']}.");
        } catch (\Throwable $e) {
            return back()->withInput()->with('error', 'SMTP test failed: '.$e->getMessage());
        }
    }

    public function saveSmtp(Request $request)
    {
        if (! $request->boolean('skip_smtp')) {
            $host = trim((string) $request->input('host', ''));
            $port = (string) $request->input('port', '587');
            $enc = (string) $request->input('encryption', 'tls');
            $user = (string) $request->input('username', '');
            $pass = (string) $request->input('password', '');
            $fromAddr = (string) $request->input('from_address', '');
            $fromName = (string) $request->input('from_name', 'RelayDesk');

            $this->writeEnvValues([
                'MAIL_HOST' => $host,
                'MAIL_PORT' => $port,
                'MAIL_ENCRYPTION' => $enc,
                'MAIL_USERNAME' => $user ?: 'null',
                'MAIL_PASSWORD' => $pass ?: 'null',
                'MAIL_FROM_ADDRESS' => $fromAddr,
                'MAIL_FROM_NAME' => $fromName,
            ]);

            $smtp = EmailProvider::where('slug', 'smtp')->first();
            if ($smtp) {
                $smtp->from_address = $fromAddr ?: $smtp->from_address;
                $smtp->from_name = $fromName ?: $smtp->from_name;
                $smtp->delivery_mode = $host !== '' ? 'live' : 'sandbox';
                $smtp->setConfigArray(['host' => $host, 'port' => $port, 'encryption' => $enc, 'username' => $user, 'password' => $pass]);
                $smtp->save();
            }
        }
        session(['install_step' => 5]);
        return redirect()->route('install.index', ['step' => 5])->with('success', 'SMTP configuration saved.');
    }

    public function saveAdmin(Request $request)
    {
        $data = $request->validate([
            'name' => 'required|string|min:2|max:120',
            'email' => 'required|email|max:200',
            'password' => 'required|string|min:8|confirmed',
        ]);

        User::updateOrCreate(
            ['role' => 'super_admin'],
            [
                'name' => $data['name'],
                'email' => strtolower($data['email']),
                'password' => Hash::make($data['password']),
            ]
        );

        session(['install_step' => 6]);
        return redirect()->route('install.index', ['step' => 6])->with('success', 'Super Admin account created.');
    }

    public function finish(Request $request)
    {
        $data = $request->validate([
            'company_name' => 'required|string|max:120',
            'tagline' => 'nullable|string|max:240',
            'support_email' => 'nullable|email|max:200',
            'website_url' => 'nullable|url|max:300',
            'timezone' => 'required|string|max:80',
            'theme' => 'required|in:midnight-dark,royal-indigo,emerald-slate,classic-light',
            'login_style' => 'required|in:split-screen,glassmorphism,minimal-clean,full-bleed-gradient',
            'nav_style' => 'required|in:left-collapsible,top-horizontal,compact-rail',
            'logo' => 'nullable|image|mimes:png,jpg,jpeg,gif,webp|max:2048',
        ]);

        $logoUrl = '';
        if ($request->hasFile('logo')) {
            $file = $request->file('logo');
            $ext = strtolower($file->getClientOriginalExtension());
            $name = 'logo-'.bin2hex(random_bytes(6)).'.'.$ext;
            $dir = storage_path('app/uploads');
            if (! is_dir($dir)) {
                mkdir($dir, 0775, true);
            }
            $file->move($dir, $name);
            $logoUrl = '/uploads/'.$name;
        }

        Setting::putValue('company', [
            'company_name' => $data['company_name'],
            'logo_url' => $logoUrl,
            'tagline' => $data['tagline'] ?? '',
            'support_email' => $data['support_email'] ?? '',
            'website_url' => $data['website_url'] ?? '',
            'timezone' => $data['timezone'],
        ]);

        Setting::putValue('appearance', [
            'theme' => $data['theme'],
            'login_style' => $data['login_style'],
            'nav_style' => $data['nav_style'],
        ]);

        $this->writeEnvValues([
            'APP_NAME' => $data['company_name'],
            'APP_TIMEZONE' => $data['timezone'],
        ]);

        file_put_contents(storage_path('installed'), now()->toIso8601String(), LOCK_EX);
        $admin = User::where('role', 'super_admin')->first();
        ActivityLogger::log('installer_completed', 'installer', "Completed installation for \"{$data['company_name']}\".", $admin, $request);
        session()->forget('install_step');

        return redirect()->route('login')->with('success', 'Installation complete! Sign in with your Super Admin account.');
    }
}

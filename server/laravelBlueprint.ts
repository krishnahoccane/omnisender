import type { LaravelSourceFile } from '../src/shared/types.ts';

export function buildLaravelBlueprint(companyName = 'RelayDesk'): LaravelSourceFile[] {
  return [
    {
      path: 'README.md',
      category: 'Architecture',
      language: 'markdown',
      description: 'Complete folder structure and step-by-step zero-CLI installation & deployment guide.',
      content: `# ${companyName} — Laravel 11+ Bulk WhatsApp & Email Campaign Platform

## Server Requirements
- **PHP** 8.2+
- Required extensions: \`pdo\`, \`pdo_mysql\`, \`mbstring\`, \`openssl\`, \`tokenizer\`, \`xml\`, \`ctype\`, \`json\`, \`curl\`, \`fileinfo\`, \`zip\`
- **MySQL 8.0+** or **MariaDB 10.6+**
- **Redis** (optional — can be skipped in Step 3 to use Database queue/cache drivers)

## Zero-CLI Installation (Shared Hosting / cPanel / VPS)

1. **Pull repository from Git**  
   Commit/pre-bundle the \`vendor/\` directory and compiled \`public/build/\` assets (Tailwind CSS + Alpine.js/Livewire) so neither \`composer install\` nor \`npm run build\` is needed on the server.
2. **Point your domain document root to \`public/\`**
   - **cPanel:** Domains → set Document Root to \`/home/<user>/<app-folder>/public\`.
   - **Nginx:** \`root /var/www/<app-folder>/public;\` with \`try_files $uri $uri/ /index.php?$query_string;\`.
   - **Apache:** Enable \`mod_rewrite\` and keep \`public/.htaccess\`.
3. **Set writable directory permissions**
   \`\`\`bash
   chmod -R 775 storage bootstrap/cache
   chown -R www-data:www-data storage bootstrap/cache   # VPS only
   \`\`\`
4. **Create an empty MySQL database & user** with full privileges.
5. **Open \`https://your-domain.com/install\` in a browser**
   - \`public/index.php\` automatically copies \`.env.example\` → \`.env\` if missing.
   - Generates a cryptographically secure \`APP_KEY\` via \`random_bytes(32)\`.
   - \`EnsureInstalled\` redirects all traffic to \`/install\` until \`storage/installed\` is written at Step 6.
6. **Complete the 6-Step Wizard**
   1. **Prerequisites:** Verifies PHP >= 8.2, required extensions, and writable folders.
   2. **Database:** Tests connection, writes \`.env\`, runs \`migrate --force\`, and seeds settings + 8 email providers.
   3. **Redis (Optional):** Tests Redis or click **Skip Redis (Use Database Queue/Cache)**.
   4. **SMTP:** Configures outbound mail and sends a test email.
   5. **Super Admin:** Creates Full Name, Email, and Password *(no Company Name field here)*.
   6. **Company Info & Appearance:** Sets Company Name, Logo, Tagline, Support Email, Website URL, Timezone, Theme, Login Layout, and Navigation Style, then writes \`storage/installed\` and redirects to \`/login\`.

## Queue Worker & Cron Setup

- **Shared Hosting (cPanel Cron — no Supervisor required):**
  \`\`\`cron
  * * * * * php /home/<user>/<app-folder>/artisan schedule:run >> /dev/null 2>&1
  \`\`\`
- **VPS (Supervisor — high volume):**
  \`\`\`ini
  [program:campaign-worker]
  command=php /var/www/<app-folder>/artisan queue:work --sleep=3 --tries=3 --timeout=90
  autostart=true
  autorestart=true
  numprocs=2
  user=www-data
  redirect_stderr=true
  stdout_logfile=/var/www/<app-folder>/storage/logs/worker.log
  \`\`\`

## Provider Setup (Settings)
- **WhatsApp (Webglit API):** Set endpoint \`https://api.webglit.com/api/create-message\`, \`appkey\`, and \`authkey\`. Multipart \`form-data\` sends \`appkey\`, \`authkey\`, \`to\`, \`message\`, and optional \`file\` with preserved extension.
- **Email (8 Pre-Seeded Providers, Single Active):** SMTP, Microsoft Graph (OAuth2 + inline CID images), Mailgun, Amazon SES, Postmark, Brevo, Resend, and SendGrid. Activating one automatically deactivates all others inside a DB transaction.

## Troubleshooting
- **Stuck on \`/install\`:** Verify \`storage/installed\` exists and \`storage/\` is writable.
- **Campaigns stay \`queued\`:** Ensure the cron job or Supervisor worker is running.
- **Re-run installer:** Delete \`storage/installed\` (development/staging only).
- **Reset forgotten permissions:** Re-run \`chmod -R 775 storage bootstrap/cache\`.

## Folder Structure
\`\`\`text
├── public/
│   ├── index.php                       # Zero-CLI bootstrap (.env + APP_KEY auto-generator)
│   └── build/                          # Pre-compiled Tailwind CSS + Alpine.js bundle
├── bootstrap/
│   └── app.php                         # Registers EnsureInstalled middleware
├── app/
│   ├── Http/
│   │   ├── Middleware/
│   │   │   └── EnsureInstalled.php     # Locks /install once installed, redirects otherwise
│   │   └── Controllers/
│   │       ├── InstallController.php   # 6-step visual wizard (prereqs, DB, Redis, SMTP, admin, appearance)
│   │       ├── AuthController.php      # Dynamic 4-layout login + activity logging
│   │       ├── SettingsController.php  # Appearance, Webglit WA, 8 Email providers (single active)
│   │       ├── ContactController.php   # CSV/XLSX import + custom JSON fields
│   │       ├── CampaignController.php  # Composers, merge tags, tracker, resend/retry/pause/resume/stop
│   │       └── ActivityLogController.php
│   ├── Services/
│   │   ├── WebglitWhatsAppService.php  # Multipart form-data sender matching Webglit API
│   │   ├── EmailDispatcherService.php  # 8-provider router (SMTP, MS Graph, Mailgun, SES, Postmark, Brevo, Resend, SendGrid)
│   │   ├── InlineImageHelper.php       # Converts inline base64 images to CID attachments
│   │   └── ActivityLogger.php          # Immutable audit trail recorder
│   ├── Jobs/
│   │   ├── ProcessCampaignBatchJob.php # Orchestrates batching & interval breaks
│   │   ├── SendWhatsAppMessageJob.php  # rand(5,30) anti-ban delay + Webglit dispatch
│   │   └── SendEmailMessageJob.php     # Zero random gap + active provider dispatch
│   └── Models/
│       ├── User.php
│       ├── Setting.php
│       ├── WhatsAppProvider.php
│       ├── EmailProvider.php
│       ├── ContactList.php
│       ├── Contact.php
│       ├── Campaign.php
│       ├── CampaignRecipient.php
│       └── ActivityLog.php
├── database/
│   ├── migrations/                     # All schema tables including jobs & cache
│   └── seeders/
│       ├── DatabaseSeeder.php
│       ├── EmailProvidersSeeder.php    # Pre-seeds all 8 providers
│       └── SettingsSeeder.php          # Default company & appearance settings
├── resources/views/
│   ├── install/                        # step1..step6.blade.php
│   ├── layouts/                        # app.blade.php + dynamic themes & 3 menu styles
│   ├── auth/                           # 4 login page style partials
│   ├── settings/                       # Appearance, WhatsApp API, Email multi-provider tabs
│   ├── campaigns/                      # WhatsApp/Email composers + line-by-line tracker
│   └── activity-logs/
└── routes/
    ├── web.php
    └── console.php                     # Shared hosting schedule:run fallback
\`\`\`
`,
    },
    {
      path: 'public/index.php',
      category: 'Bootstrap',
      language: 'php',
      description: 'Auto-creates .env from .env.example and generates APP_KEY using random_bytes(32) with zero CLI.',
      content: `<?php

use Illuminate\\Http\\Request;

define('LARAVEL_START', microtime(true));

$basePath = dirname(__DIR__);
$envPath = $basePath . '/.env';
$examplePath = $basePath . '/.env.example';

// Zero-CLI Bootstrap: create .env and generate APP_KEY automatically
if (!file_exists($envPath) && file_exists($examplePath)) {
    @copy($examplePath, $envPath);
}

if (file_exists($envPath) && is_writable($envPath)) {
    $envContent = file_get_contents($envPath);
    if ($envContent !== false && !preg_match('/^APP_KEY=base64:.+$/m', $envContent)) {
        $generatedKey = 'base64:' . base64_encode(random_bytes(32));
        if (preg_match('/^APP_KEY=.*$/m', $envContent)) {
            $envContent = preg_replace('/^APP_KEY=.*$/m', 'APP_KEY=' . $generatedKey, $envContent);
        } else {
            $envContent .= PHP_EOL . 'APP_KEY=' . $generatedKey . PHP_EOL;
        }
        file_put_contents($envPath, $envContent, LOCK_EX);
    }
}

if (file_exists($maintenance = $basePath . '/storage/framework/maintenance.php')) {
    require $maintenance;
}

// Pre-bundled vendor/ means no composer install is needed after git pull
require $basePath . '/vendor/autoload.php';

/** @var \\Illuminate\\Foundation\\Application $app */
$app = require_once $basePath . '/bootstrap/app.php';

$app->handleRequest(Request::capture());
`,
    },
    {
      path: 'app/Http/Middleware/EnsureInstalled.php',
      category: 'Bootstrap',
      language: 'php',
      description: 'Redirects all traffic to /install until storage/installed exists; locks /install afterwards.',
      content: `<?php

namespace App\\Http\\Middleware;

use Closure;
use Illuminate\\Http\\Request;
use Symfony\\Component\\HttpFoundation\\Response;

class EnsureInstalled
{
    public function handle(Request $request, Closure $next): Response
    {
        $installed = file_exists(storage_path('installed'));
        $isInstallRoute = $request->is('install') || $request->is('install/*');

        if (!$installed && !$isInstallRoute) {
            return redirect('/install');
        }

        if ($installed && $isInstallRoute) {
            return redirect('/login')->with('status', 'Application is already installed.');
        }

        return $next($request);
    }
}
`,
    },
    {
      path: 'database/migrations/2026_01_01_000001_create_platform_tables.php',
      category: 'Database',
      language: 'php',
      description: 'Complete Laravel 11 migrations for users, settings, providers, lists, contacts, campaigns, recipients, and activity logs.',
      content: `<?php

use Illuminate\\Database\\Migrations\\Migration;
use Illuminate\\Database\\Schema\\Blueprint;
use Illuminate\\Support\\Facades\\Schema;

return new class extends Migration {
    public function up(): void
    {
        Schema::create('settings', function (Blueprint $table) {
            $table->id();
            $table->string('key')->unique();
            $table->json('value')->nullable();
            $table->timestamps();
        });

        Schema::create('whatsapp_providers', function (Blueprint $table) {
            $table->id();
            $table->string('name');
            $table->string('endpoint_url')->default('https://api.webglit.com/api/create-message');
            $table->text('appkey')->nullable();
            $table->text('authkey')->nullable();
            $table->boolean('is_active')->default(true);
            $table->timestamps();
        });

        Schema::create('email_providers', function (Blueprint $table) {
            $table->id();
            $table->string('slug')->unique();
            $table->string('name');
            $table->string('description')->nullable();
            $table->string('from_address')->nullable();
            $table->string('from_name')->nullable();
            $table->json('credentials')->nullable(); // encrypted cast on model
            $table->boolean('is_active')->default(false);
            $table->timestamps();
        });

        Schema::create('contact_lists', function (Blueprint $table) {
            $table->id();
            $table->string('name');
            $table->text('description')->nullable();
            $table->json('columns')->nullable();
            $table->timestamps();
        });

        Schema::create('contacts', function (Blueprint $table) {
            $table->id();
            $table->foreignId('contact_list_id')->constrained()->cascadeOnDelete();
            $table->string('name')->nullable();
            $table->string('phone')->nullable();
            $table->string('email')->nullable();
            $table->string('company')->nullable();
            $table->string('city')->nullable();
            $table->json('custom_fields')->nullable();
            $table->timestamps();
        });

        Schema::create('campaigns', function (Blueprint $table) {
            $table->id();
            $table->string('name');
            $table->enum('channel', ['whatsapp', 'email']);
            $table->foreignId('contact_list_id')->constrained()->cascadeOnDelete();
            $table->string('recipient_field');
            $table->string('sender_name')->nullable();
            $table->string('subject')->nullable();
            $table->longText('body');
            $table->json('attachments_json')->nullable();
            $table->json('merge_tag_mappings')->nullable();
            $table->unsignedInteger('interval_count')->default(0);
            $table->unsignedInteger('interval_break_minutes')->default(0);
            $table->unsignedInteger('min_delay_seconds')->default(5);
            $table->unsignedInteger('max_delay_seconds')->default(30);
            $table->timestamp('scheduled_at')->nullable();
            $table->enum('status', ['draft', 'scheduled', 'running', 'paused', 'completed', 'stopped'])->default('draft');
            $table->timestamp('started_at')->nullable();
            $table->timestamp('next_resume_at')->nullable();
            $table->timestamp('completed_at')->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
        });

        Schema::create('campaign_recipients', function (Blueprint $table) {
            $table->id();
            $table->foreignId('campaign_id')->constrained()->cascadeOnDelete();
            $table->foreignId('contact_id')->nullable()->constrained()->nullOnDelete();
            $table->unsignedInteger('row_number');
            $table->string('recipient');
            $table->string('rendered_subject')->nullable();
            $table->longText('rendered_body');
            $table->json('attachments_json')->nullable();
            $table->enum('status', ['queued', 'processing', 'sent', 'failed', 'retrying'])->default('queued')->index();
            $table->unsignedSmallInteger('http_code')->nullable();
            $table->longText('api_response')->nullable();
            $table->text('error_message')->nullable();
            $table->unsignedInteger('attempts')->default(0);
            $table->timestamp('sent_at')->nullable();
            $table->timestamps();
        });

        Schema::create('activity_logs', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->string('action')->index();
            $table->string('module')->index();
            $table->text('description');
            $table->string('ip_address', 45)->nullable();
            $table->text('user_agent')->nullable();
            $table->json('metadata_json')->nullable();
            $table->timestamp('created_at')->useCurrent();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('activity_logs');
        Schema::dropIfExists('campaign_recipients');
        Schema::dropIfExists('campaigns');
        Schema::dropIfExists('contacts');
        Schema::dropIfExists('contact_lists');
        Schema::dropIfExists('email_providers');
        Schema::dropIfExists('whatsapp_providers');
        Schema::dropIfExists('settings');
    }
};
`,
    },
    {
      path: 'database/seeders/EmailProvidersSeeder.php',
      category: 'Database',
      language: 'php',
      description: 'Pre-seeds all 8 email providers with SMTP active by default.',
      content: `<?php

namespace Database\\Seeders;

use App\\Models\\EmailProvider;
use Illuminate\\Database\\Seeder;

class EmailProvidersSeeder extends Seeder
{
    public function run(): void
    {
        $providers = [
            ['slug' => 'smtp', 'name' => 'SMTP (Custom / Generic)', 'is_active' => true, 'credentials' => ['host' => '', 'port' => '587', 'encryption' => 'tls', 'username' => '', 'password' => '']],
            ['slug' => 'microsoft_graph', 'name' => 'Microsoft Outlook / Office 365', 'is_active' => false, 'credentials' => ['tenant_id' => '', 'client_id' => '', 'client_secret' => '', 'sender_email' => '']],
            ['slug' => 'mailgun', 'name' => 'Mailgun', 'is_active' => false, 'credentials' => ['domain' => '', 'api_key' => '', 'region' => 'us']],
            ['slug' => 'amazon_ses', 'name' => 'Amazon SES', 'is_active' => false, 'credentials' => ['key' => '', 'secret' => '', 'region' => 'us-east-1']],
            ['slug' => 'postmark', 'name' => 'Postmark', 'is_active' => false, 'credentials' => ['server_token' => '']],
            ['slug' => 'brevo', 'name' => 'Brevo (Sendinblue)', 'is_active' => false, 'credentials' => ['api_key' => '']],
            ['slug' => 'resend', 'name' => 'Resend', 'is_active' => false, 'credentials' => ['api_key' => '']],
            ['slug' => 'sendgrid', 'name' => 'SendGrid', 'is_active' => false, 'credentials' => ['api_key' => '']],
        ];

        foreach ($providers as $provider) {
            EmailProvider::updateOrCreate(['slug' => $provider['slug']], $provider);
        }
    }
}
`,
    },
    {
      path: 'database/seeders/SettingsSeeder.php',
      category: 'Database',
      language: 'php',
      description: 'Seeds default company branding, appearance options, and Webglit WhatsApp provider.',
      content: `<?php

namespace Database\\Seeders;

use App\\Models\\Setting;
use App\\Models\\WhatsAppProvider;
use Illuminate\\Database\\Seeder;

class SettingsSeeder extends Seeder
{
    public function run(): void
    {
        Setting::set('company', [
            'name' => '${companyName}',
            'logo_url' => null,
            'tagline' => 'Bulk WhatsApp & Email Campaigns',
            'support_email' => 'support@example.com',
            'website_url' => '',
            'timezone' => 'UTC',
        ]);

        Setting::set('appearance', [
            'theme' => 'midnight-dark',
            'login_style' => 'split-screen',
            'nav_style' => 'left-collapsible',
        ]);

        WhatsAppProvider::firstOrCreate(
            ['endpoint_url' => 'https://api.webglit.com/api/create-message'],
            ['name' => 'Webglit API', 'is_active' => true]
        );
    }
}
`,
    },
    {
      path: 'app/Http/Controllers/InstallController.php',
      category: 'Installer',
      language: 'php',
      description: '6-step installer controller with prerequisite checks, DB migration, Redis skip, SMTP test, Super Admin, and appearance lock.',
      content: `<?php

namespace App\\Http\\Controllers;

use App\\Models\\Setting;
use App\\Models\\User;
use App\\Services\\ActivityLogger;
use Illuminate\\Http\\Request;
use Illuminate\\Support\\Facades\\Artisan;
use Illuminate\\Support\\Facades\\DB;
use Illuminate\\Support\\Facades\\Hash;
use Illuminate\\Support\\Facades\\Mail;

class InstallController extends Controller
{
    public function prerequisites()
    {
        $extensions = ['pdo', 'pdo_mysql', 'mbstring', 'openssl', 'tokenizer', 'xml', 'ctype', 'json', 'curl', 'fileinfo', 'zip'];
        $checks = [
            'php_version' => version_compare(PHP_VERSION, '8.2.0', '>='),
            'extensions' => collect($extensions)->mapWithKeys(fn ($ext) => [$ext => extension_loaded($ext)]),
            'writable_storage' => is_writable(storage_path()),
            'writable_cache' => is_writable(base_path('bootstrap/cache')),
        ];
        $passed = $checks['php_version']
            && $checks['writable_storage']
            && $checks['writable_cache']
            && $checks['extensions']->every(fn ($ok) => $ok);

        return view('install.step1', compact('checks', 'passed'));
    }

    public function saveDatabase(Request $request)
    {
        $data = $request->validate([
            'host' => 'required|string',
            'port' => 'required|numeric',
            'database' => 'required|string',
            'username' => 'required|string',
            'password' => 'nullable|string',
        ]);

        $this->writeEnv([
            'DB_CONNECTION' => 'mysql',
            'DB_HOST' => $data['host'],
            'DB_PORT' => $data['port'],
            'DB_DATABASE' => $data['database'],
            'DB_USERNAME' => $data['username'],
            'DB_PASSWORD' => $data['password'] ?? '',
        ]);

        Artisan::call('config:clear');
        Artisan::call('migrate', ['--force' => true]);
        Artisan::call('db:seed', ['--force' => true]);

        return redirect('/install/redis');
    }

    public function saveRedis(Request $request)
    {
        if ($request->boolean('skip_redis')) {
            $this->writeEnv([
                'QUEUE_CONNECTION' => 'database',
                'CACHE_STORE' => 'database',
            ]);
            return redirect('/install/smtp');
        }

        $data = $request->validate([
            'host' => 'required|string',
            'port' => 'required|numeric',
            'password' => 'nullable|string',
            'database' => 'required|numeric',
        ]);

        $this->writeEnv([
            'QUEUE_CONNECTION' => 'redis',
            'CACHE_STORE' => 'redis',
            'REDIS_HOST' => $data['host'],
            'REDIS_PORT' => $data['port'],
            'REDIS_PASSWORD' => $data['password'] ?? 'null',
            'REDIS_DB' => $data['database'],
        ]);

        return redirect('/install/smtp');
    }

    public function createAdmin(Request $request)
    {
        $data = $request->validate([
            'name' => 'required|string|max:120',
            'email' => 'required|email|unique:users,email',
            'password' => 'required|string|min:8|confirmed',
        ]);

        $admin = User::create([
            'name' => $data['name'],
            'email' => $data['email'],
            'password' => Hash::make($data['password']),
            'role' => 'super_admin',
        ]);

        session(['installer_admin_id' => $admin->id]);
        return redirect('/install/appearance');
    }

    public function finish(Request $request)
    {
        $data = $request->validate([
            'company_name' => 'required|string|max:120',
            'tagline' => 'nullable|string|max:200',
            'support_email' => 'nullable|email',
            'website_url' => 'nullable|url',
            'timezone' => 'required|string',
            'theme' => 'required|in:midnight-dark,royal-indigo,emerald-slate,classic-light',
            'login_style' => 'required|in:split-screen,glassmorphism,minimal-clean,full-bleed-gradient',
            'nav_style' => 'required|in:left-collapsible,top-horizontal,compact-rail',
            'logo' => 'nullable|image|max:2048',
        ]);

        $logoUrl = $request->hasFile('logo')
            ? '/storage/' . $request->file('logo')->store('branding', 'public')
            : null;

        Setting::set('company', [
            'name' => $data['company_name'],
            'logo_url' => $logoUrl,
            'tagline' => $data['tagline'] ?? '',
            'support_email' => $data['support_email'] ?? '',
            'website_url' => $data['website_url'] ?? '',
            'timezone' => $data['timezone'],
        ]);

        Setting::set('appearance', [
            'theme' => $data['theme'],
            'login_style' => $data['login_style'],
            'nav_style' => $data['nav_style'],
        ]);

        file_put_contents(storage_path('installed'), now()->toIso8601String());

        ActivityLogger::log('installer_completed', 'system', 'Completed zero-CLI web installation.', [
            'company_name' => $data['company_name'],
            'theme' => $data['theme'],
        ], session('installer_admin_id'));

        return redirect('/login')->with('status', 'Installation complete. Please sign in.');
    }

    protected function writeEnv(array $pairs): void
    {
        $path = base_path('.env');
        $content = file_get_contents($path) ?: '';
        foreach ($pairs as $key => $value) {
            $escaped = str_contains((string) $value, ' ') ? '"' . addslashes($value) . '"' : $value;
            if (preg_match("/^{$key}=.*/m", $content)) {
                $content = preg_replace("/^{$key}=.*/m", "{$key}={$escaped}", $content);
            } else {
                $content .= PHP_EOL . "{$key}={$escaped}";
            }
        }
        file_put_contents($path, $content, LOCK_EX);
    }
}
`,
    },
    {
      path: 'app/Services/WebglitWhatsAppService.php',
      category: 'Services',
      language: 'php',
      description: 'Multipart form-data client strictly matching the Webglit API format for text-only and file attachments.',
      content: `<?php

namespace App\\Services;

use App\\Models\\WhatsAppProvider;
use Illuminate\\Support\\Facades\\Http;

class WebglitWhatsAppService
{
    public function send(WhatsAppProvider $provider, string $to, string $message, ?string $publicFileUrl = null): array
    {
        $multipart = [
            ['name' => 'appkey', 'contents' => $provider->appkey],
            ['name' => 'authkey', 'contents' => $provider->authkey],
            ['name' => 'to', 'contents' => preg_replace('/[^0-9]/', '', $to)],
            ['name' => 'message', 'contents' => $message],
        ];

        // Preserve original file extension (e.g. .pdf, .jpg, .png, .docx) so Webglit validates file type
        if (!empty($publicFileUrl)) {
            $multipart[] = ['name' => 'file', 'contents' => $publicFileUrl];
        }

        $response = Http::timeout(25)
            ->asMultipart()
            ->post($provider->endpoint_url, $multipart);

        return [
            'ok' => $response->successful(),
            'http_code' => $response->status(),
            'body' => $response->body(),
        ];
    }
}
`,
    },
    {
      path: 'app/Services/InlineImageHelper.php',
      category: 'Services',
      language: 'php',
      description: 'Extracts inline base64 images from HTML body and replaces them with cid: references for Outlook/Gmail reliability.',
      content: `<?php

namespace App\\Services;

class InlineImageHelper
{
    /**
     * @return array{html: string, attachments: array<int, array{cid: string, mime: string, content: string, name: string}>}
     */
    public static function extractCidImages(string $html): array
    {
        $attachments = [];
        $index = 0;

        $processed = preg_replace_callback(
            '/(<img\\b[^>]*\\bsrc=["\'])(data:image\\/(png|jpeg|jpg|gif|webp);base64,([A-Za-z0-9+\\/=]+))(["\'][^>]*>)/i',
            function (array $m) use (&$attachments, &$index): string {
                $ext = strtolower($m[3]) === 'jpeg' ? 'jpg' : strtolower($m[3]);
                $cid = 'inline_' . substr(sha1($m[4] . $index++), 0, 12);
                $attachments[] = [
                    'cid' => $cid,
                    'mime' => 'image/' . ($ext === 'jpg' ? 'jpeg' : $ext),
                    'content' => $m[4],
                    'name' => "{$cid}.{$ext}",
                ];
                return $m[1] . 'cid:' . $cid . $m[5];
            },
            $html
        );

        return [
            'html' => $processed ?? $html,
            'attachments' => $attachments,
        ];
    }
}
`,
    },
    {
      path: 'app/Services/EmailDispatcherService.php',
      category: 'Services',
      language: 'php',
      description: 'Multi-provider dispatcher for all 8 email services with transactional single-active enforcement.',
      content: `<?php

namespace App\\Services;

use App\\Models\\EmailProvider;
use Illuminate\\Support\\Facades\\DB;
use Illuminate\\Support\\Facades\\Http;

class EmailDispatcherService
{
    public function activateProvider(int $providerId): EmailProvider
    {
        return DB::transaction(function () use ($providerId) {
            EmailProvider::query()->update(['is_active' => false]);
            $provider = EmailProvider::findOrFail($providerId);
            $provider->update(['is_active' => true]);
            return $provider;
        });
    }

    public function send(string $to, string $subject, string $html, ?string $senderName = null, array $files = []): array
    {
        $provider = EmailProvider::where('is_active', true)->firstOrFail();
        $cidData = InlineImageHelper::extractCidImages($html);
        $creds = $provider->credentials ?? [];
        $fromEmail = $provider->from_address;
        $fromName = $senderName ?: $provider->from_name;

        return match ($provider->slug) {
            'microsoft_graph' => $this->sendViaMicrosoftGraph($creds, $to, $subject, $cidData, $fromName, $files),
            'mailgun' => $this->sendViaMailgun($creds, $fromEmail, $fromName, $to, $subject, $cidData['html']),
            'postmark' => $this->sendViaPostmark($creds, $fromEmail, $fromName, $to, $subject, $cidData['html']),
            'brevo' => $this->sendViaBrevo($creds, $fromEmail, $fromName, $to, $subject, $cidData['html']),
            'resend' => $this->sendViaResend($creds, $fromEmail, $fromName, $to, $subject, $cidData['html']),
            'sendgrid' => $this->sendViaSendGrid($creds, $fromEmail, $fromName, $to, $subject, $cidData['html']),
            'amazon_ses' => $this->sendViaSes($creds, $fromEmail, $fromName, $to, $subject, $cidData['html']),
            default => $this->sendViaSmtp($creds, $fromEmail, $fromName, $to, $subject, $cidData, $files),
        };
    }

    protected function sendViaMicrosoftGraph(array $creds, string $to, string $subject, array $cidData, string $fromName, array $files): array
    {
        $tokenResp = Http::asForm()->post(
            "https://login.microsoftonline.com/{$creds['tenant_id']}/oauth2/v2.0/token",
            [
                'client_id' => $creds['client_id'],
                'client_secret' => $creds['client_secret'],
                'scope' => 'https://graph.microsoft.com/.default',
                'grant_type' => 'client_credentials',
            ]
        );
        if (!$tokenResp->successful()) {
            return ['ok' => false, 'http_code' => $tokenResp->status(), 'body' => $tokenResp->body()];
        }

        $attachments = collect($cidData['attachments'])->map(fn ($img) => [
            '@odata.type' => '#microsoft.graph.fileAttachment',
            'name' => $img['name'],
            'contentType' => $img['mime'],
            'contentBytes' => $img['content'],
            'contentId' => $img['cid'],
            'isInline' => true,
        ])->values()->all();

        $resp = Http::withToken($tokenResp->json('access_token'))
            ->post("https://graph.microsoft.com/v1.0/users/{$creds['sender_email']}/sendMail", [
                'message' => [
                    'subject' => $subject,
                    'body' => ['contentType' => 'HTML', 'content' => $cidData['html']],
                    'toRecipients' => [['emailAddress' => ['address' => $to]]],
                    'attachments' => $attachments,
                ],
                'saveToSentItems' => true,
            ]);

        return ['ok' => $resp->successful(), 'http_code' => $resp->status(), 'body' => $resp->body()];
    }

    protected function sendViaResend(array $creds, string $fromEmail, string $fromName, string $to, string $subject, string $html): array
    {
        $resp = Http::withToken($creds['api_key'])->post('https://api.resend.com/emails', [
            'from' => "{$fromName} <{$fromEmail}>",
            'to' => [$to],
            'subject' => $subject,
            'html' => $html,
        ]);
        return ['ok' => $resp->successful(), 'http_code' => $resp->status(), 'body' => $resp->body()];
    }

    protected function sendViaSendGrid(array $creds, string $fromEmail, string $fromName, string $to, string $subject, string $html): array
    {
        $resp = Http::withToken($creds['api_key'])->post('https://api.sendgrid.com/v3/mail/send', [
            'personalizations' => [['to' => [['email' => $to]]]],
            'from' => ['email' => $fromEmail, 'name' => $fromName],
            'subject' => $subject,
            'content' => [['type' => 'text/html', 'value' => $html]],
        ]);
        return ['ok' => $resp->successful(), 'http_code' => $resp->status(), 'body' => $resp->body()];
    }

    protected function sendViaPostmark(array $creds, string $fromEmail, string $fromName, string $to, string $subject, string $html): array
    {
        $resp = Http::withHeaders(['X-Postmark-Server-Token' => $creds['server_token']])
            ->post('https://api.postmarkapp.com/email', [
                'From' => "{$fromName} <{$fromEmail}>",
                'To' => $to,
                'Subject' => $subject,
                'HtmlBody' => $html,
            ]);
        return ['ok' => $resp->successful(), 'http_code' => $resp->status(), 'body' => $resp->body()];
    }

    protected function sendViaBrevo(array $creds, string $fromEmail, string $fromName, string $to, string $subject, string $html): array
    {
        $resp = Http::withHeaders(['api-key' => $creds['api_key']])
            ->post('https://api.brevo.com/v3/smtp/email', [
                'sender' => ['name' => $fromName, 'email' => $fromEmail],
                'to' => [['email' => $to]],
                'subject' => $subject,
                'htmlContent' => $html,
            ]);
        return ['ok' => $resp->successful(), 'http_code' => $resp->status(), 'body' => $resp->body()];
    }

    protected function sendViaMailgun(array $creds, string $fromEmail, string $fromName, string $to, string $subject, string $html): array
    {
        $base = ($creds['region'] ?? 'us') === 'eu' ? 'https://api.eu.mailgun.net/v3' : 'https://api.mailgun.net/v3';
        $resp = Http::withBasicAuth('api', $creds['api_key'])
            ->asForm()
            ->post("{$base}/{$creds['domain']}/messages", [
                'from' => "{$fromName} <{$fromEmail}>",
                'to' => $to,
                'subject' => $subject,
                'html' => $html,
            ]);
        return ['ok' => $resp->successful(), 'http_code' => $resp->status(), 'body' => $resp->body()];
    }

    protected function sendViaSes(array $creds, string $fromEmail, string $fromName, string $to, string $subject, string $html): array
    {
        // Configure Laravel's native ses mailer dynamically using AWS IAM keys & region
        config([
            'services.ses.key' => $creds['key'],
            'services.ses.secret' => $creds['secret'],
            'services.ses.region' => $creds['region'] ?? 'us-east-1',
        ]);
        \\Illuminate\\Support\\Facades\\Mail::mailer('ses')->html($html, function ($m) use ($to, $subject, $fromEmail, $fromName) {
            $m->from($fromEmail, $fromName)->to($to)->subject($subject);
        });
        return ['ok' => true, 'http_code' => 200, 'body' => 'Accepted by Amazon SES'];
    }

    protected function sendViaSmtp(array $creds, string $fromEmail, string $fromName, string $to, string $subject, array $cidData, array $files): array
    {
        config([
            'mail.mailers.dynamic_smtp' => [
                'transport' => 'smtp',
                'host' => $creds['host'],
                'port' => $creds['port'],
                'encryption' => $creds['encryption'] === 'none' ? null : $creds['encryption'],
                'username' => $creds['username'],
                'password' => $creds['password'],
            ],
        ]);
        \\Illuminate\\Support\\Facades\\Mail::mailer('dynamic_smtp')->send([], [], function ($m) use ($to, $subject, $fromEmail, $fromName, $cidData) {
            $m->from($fromEmail, $fromName)->to($to)->subject($subject);
            $html = $cidData['html'];
            foreach ($cidData['attachments'] as $img) {
                $embeddedCid = $m->embedData(base64_decode($img['content']), $img['name'], $img['mime']);
                $html = str_replace('cid:' . $img['cid'], $embeddedCid, $html);
            }
            $m->html($html);
        });
        return ['ok' => true, 'http_code' => 250, 'body' => 'Accepted by SMTP'];
    }
}
`,
    },
    {
      path: 'app/Jobs/SendWhatsAppMessageJob.php',
      category: 'Queue Jobs',
      language: 'php',
      description: 'Queued WhatsApp job using Webglit multipart API with random 5–30s anti-ban delay and interval breaks.',
      content: `<?php

namespace App\\Jobs;

use App\\Models\\CampaignRecipient;
use App\\Models\\WhatsAppProvider;
use App\\Services\\ActivityLogger;
use App\\Services\\WebglitWhatsAppService;
use Illuminate\\Bus\\Queueable;
use Illuminate\\Contracts\\Queue\\ShouldQueue;
use Illuminate\\Foundation\\Bus\\Dispatchable;
use Illuminate\\Queue\\InteractsWithQueue;
use Illuminate\\Queue\\SerializesModels;

class SendWhatsAppMessageJob implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public int $tries = 3;

    public function __construct(public int $recipientId) {}

    public function handle(WebglitWhatsAppService $service): void
    {
        $recipient = CampaignRecipient::with('campaign')->find($this->recipientId);
        if (!$recipient || !in_array($recipient->campaign->status, ['running'], true)) {
            return;
        }

        $recipient->update(['status' => 'processing', 'attempts' => $recipient->attempts + 1]);
        $provider = WhatsAppProvider::where('is_active', true)->firstOrFail();
        $firstFile = collect($recipient->attachments_json)->first()['public_url'] ?? null;

        $result = $service->send($provider, $recipient->recipient, $recipient->rendered_body, $firstFile);

        $recipient->update([
            'status' => $result['ok'] ? 'sent' : 'failed',
            'http_code' => $result['http_code'],
            'api_response' => $result['body'],
            'error_message' => $result['ok'] ? null : 'Webglit HTTP ' . $result['http_code'],
            'sent_at' => $result['ok'] ? now() : null,
        ]);

        if (!$result['ok']) {
            ActivityLogger::log('send_failed', 'campaigns', "WhatsApp row #{$recipient->row_number} failed.", [
                'campaign_id' => $recipient->campaign_id,
                'http_code' => $result['http_code'],
            ]);
        }
    }
}
`,
    },
    {
      path: 'app/Jobs/ProcessCampaignBatchJob.php',
      category: 'Queue Jobs',
      language: 'php',
      description: 'Schedules queued WhatsApp jobs with rand(5,30)s gap + interval breaks and Email jobs with zero random gap.',
      content: `<?php

namespace App\\Jobs;

use App\\Models\\Campaign;
use Illuminate\\Bus\\Queueable;
use Illuminate\\Contracts\\Queue\\ShouldQueue;
use Illuminate\\Foundation\\Bus\\Dispatchable;
use Illuminate\\Queue\\InteractsWithQueue;
use Illuminate\\Queue\\SerializesModels;

class ProcessCampaignBatchJob implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public function __construct(public int $campaignId) {}

    public function handle(): void
    {
        $campaign = Campaign::with(['recipients' => fn ($q) => $q->whereIn('status', ['queued', 'retrying'])->orderBy('row_number')])
            ->find($this->campaignId);

        if (!$campaign || $campaign->status !== 'running') {
            return;
        }

        $offsetSeconds = 0;
        $batchCounter = 0;

        foreach ($campaign->recipients as $recipient) {
            if ($campaign->channel === 'whatsapp') {
                SendWhatsAppMessageJob::dispatch($recipient->id)->delay(now()->addSeconds($offsetSeconds));
                $offsetSeconds += rand($campaign->min_delay_seconds ?: 5, $campaign->max_delay_seconds ?: 30);
            } else {
                SendEmailMessageJob::dispatch($recipient->id)->delay(now()->addSeconds($offsetSeconds));
            }

            $batchCounter++;
            if ($campaign->interval_count > 0 && $campaign->interval_break_minutes > 0 && $batchCounter % $campaign->interval_count === 0) {
                $offsetSeconds += $campaign->interval_break_minutes * 60;
            }
        }

        $campaign->update(['started_at' => $campaign->started_at ?? now()]);
    }
}
`,
    },
    {
      path: 'app/Jobs/SendEmailMessageJob.php',
      category: 'Queue Jobs',
      language: 'php',
      description: 'Queued Email job routing through the single active EmailProvider with zero random gap.',
      content: `<?php

namespace App\\Jobs;

use App\\Models\\CampaignRecipient;
use App\\Services\\EmailDispatcherService;
use Illuminate\\Bus\\Queueable;
use Illuminate\\Contracts\\Queue\\ShouldQueue;
use Illuminate\\Foundation\\Bus\\Dispatchable;
use Illuminate\\Queue\\InteractsWithQueue;
use Illuminate\\Queue\\SerializesModels;

class SendEmailMessageJob implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public int $tries = 3;

    public function __construct(public int $recipientId) {}

    public function handle(EmailDispatcherService $dispatcher): void
    {
        $recipient = CampaignRecipient::with('campaign')->find($this->recipientId);
        if (!$recipient || $recipient->campaign->status !== 'running') {
            return;
        }

        $recipient->update(['status' => 'processing', 'attempts' => $recipient->attempts + 1]);
        $result = $dispatcher->send(
            $recipient->recipient,
            $recipient->rendered_subject ?? '',
            $recipient->rendered_body,
            $recipient->campaign->sender_name,
            $recipient->attachments_json ?? []
        );

        $recipient->update([
            'status' => $result['ok'] ? 'sent' : 'failed',
            'http_code' => $result['http_code'],
            'api_response' => $result['body'],
            'error_message' => $result['ok'] ? null : 'HTTP ' . $result['http_code'],
            'sent_at' => $result['ok'] ? now() : null,
        ]);
    }
}
`,
    },
    {
      path: 'app/Services/ActivityLogger.php',
      category: 'Services',
      language: 'php',
      description: 'Immutable audit trail helper recording user, action, module, IP, user agent, and JSON payload.',
      content: `<?php

namespace App\\Services;

use App\\Models\\ActivityLog;
use Illuminate\\Support\\Facades\\Auth;

class ActivityLogger
{
    public static function log(string $action, string $module, string $description, array $metadata = [], ?int $userId = null): ActivityLog
    {
        return ActivityLog::create([
            'user_id' => $userId ?? Auth::id(),
            'action' => $action,
            'module' => $module,
            'description' => $description,
            'ip_address' => request()->ip(),
            'user_agent' => request()->userAgent(),
            'metadata_json' => $metadata,
            'created_at' => now(),
        ]);
    }
}
`,
    },
    {
      path: 'routes/web.php',
      category: 'Routes',
      language: 'php',
      description: 'Web routes for installer, auth, dynamic dashboard, settings, campaigns, tracker resend/retry, and activity logs.',
      content: `<?php

use App\\Http\\Controllers\\ActivityLogController;
use App\\Http\\Controllers\\AuthController;
use App\\Http\\Controllers\\CampaignController;
use App\\Http\\Controllers\\ContactController;
use App\\Http\\Controllers\\DashboardController;
use App\\Http\\Controllers\\InstallController;
use App\\Http\\Controllers\\SettingsController;
use Illuminate\\Support\\Facades\\Route;

// Zero-CLI Installer Routes (locked once storage/installed exists)
Route::prefix('install')->group(function () {
    Route::get('/', [InstallController::class, 'prerequisites'])->name('install.step1');
    Route::get('/database', [InstallController::class, 'databaseForm'])->name('install.step2');
    Route::post('/database', [InstallController::class, 'saveDatabase']);
    Route::get('/redis', [InstallController::class, 'redisForm'])->name('install.step3');
    Route::post('/redis', [InstallController::class, 'saveRedis']);
    Route::get('/smtp', [InstallController::class, 'smtpForm'])->name('install.step4');
    Route::post('/smtp', [InstallController::class, 'saveSmtp']);
    Route::get('/admin', [InstallController::class, 'adminForm'])->name('install.step5');
    Route::post('/admin', [InstallController::class, 'createAdmin']);
    Route::get('/appearance', [InstallController::class, 'appearanceForm'])->name('install.step6');
    Route::post('/finish', [InstallController::class, 'finish']);
});

Route::get('/login', [AuthController::class, 'showLogin'])->name('login');
Route::post('/login', [AuthController::class, 'login']);
Route::post('/logout', [AuthController::class, 'logout'])->name('logout');

Route::middleware('auth')->group(function () {
    Route::get('/', [DashboardController::class, 'index'])->name('dashboard');
    Route::resource('contacts', ContactController::class);
    Route::post('/contacts/import', [ContactController::class, 'import']);
    Route::resource('campaigns', CampaignController::class);
    Route::post('/campaigns/{campaign}/pause', [CampaignController::class, 'pause']);
    Route::post('/campaigns/{campaign}/resume', [CampaignController::class, 'resume']);
    Route::post('/campaigns/{campaign}/stop', [CampaignController::class, 'stop']);
    Route::post('/campaigns/{campaign}/retry-failed', [CampaignController::class, 'retryFailed']);
    Route::post('/campaign-recipients/{recipient}/resend', [CampaignController::class, 'resendRow']);
    Route::get('/settings', [SettingsController::class, 'index'])->name('settings');
    Route::post('/settings/appearance', [SettingsController::class, 'updateAppearance']);
    Route::post('/settings/whatsapp', [SettingsController::class, 'updateWhatsApp']);
    Route::post('/settings/email/{provider}/activate', [SettingsController::class, 'activateEmailProvider']);
    Route::get('/activity-logs', [ActivityLogController::class, 'index'])->name('activity-logs');
});
`,
    },
    {
      path: 'routes/console.php',
      category: 'Routes',
      language: 'php',
      description: 'Shared hosting cron fallback using schedule:run to process queued jobs every minute.',
      content: `<?php

use Illuminate\\Support\\Facades\\Schedule;

// Shared hosting fallback when Supervisor is unavailable:
// Cron: * * * * * php /path/to/artisan schedule:run >> /dev/null 2>&1
Schedule::command('queue:work --stop-when-empty --tries=3 --timeout=90')
    ->everyMinute()
    ->withoutOverlapping();
`,
    },
  ];
}

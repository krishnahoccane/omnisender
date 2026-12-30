<?php

namespace App\Http\Controllers;

use App\Models\CampaignRecipient;
use App\Models\EmailProvider;
use App\Models\Setting;
use App\Models\User;
use App\Models\WhatsAppProvider;
use App\Services\ActivityLogger;
use App\Services\EmailDispatcher;
use App\Services\UrlSafetyGuard;
use App\Services\WhatsAppDispatcher;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;

class SettingsController extends Controller
{
    public function index(Request $request)
    {
        $tab = (string) $request->query('tab', 'appearance');
        $company = Setting::getValue('company', ['company_name' => 'RelayDesk', 'logo_url' => '', 'tagline' => '', 'support_email' => '', 'website_url' => '', 'timezone' => 'UTC']);
        $appearance = Setting::getValue('appearance', ['theme' => 'midnight-dark', 'login_style' => 'split-screen', 'nav_style' => 'left-collapsible']);
        $waProvider = WhatsAppProvider::first();
        $emailProviders = EmailProvider::orderBy('id')->get();
        $users = User::orderBy('id')->get();
        $queueStats = [
            'queued' => CampaignRecipient::where('status', 'queued')->count(),
            'retrying' => CampaignRecipient::where('status', 'retrying')->count(),
            'processing' => CampaignRecipient::where('status', 'processing')->count(),
            'sent' => CampaignRecipient::where('status', 'sent')->count(),
            'failed' => CampaignRecipient::where('status', 'failed')->count(),
        ];

        $cronCfg = Setting::getValue('cron', ['token' => '']);
        if (empty($cronCfg['token'])) {
            $cronCfg['token'] = bin2hex(random_bytes(24));
            Setting::putValue('cron', $cronCfg);
        }
        $cronUrl = route('cron.process', ['token' => $cronCfg['token']]);

        return view('settings.index', compact('tab', 'company', 'appearance', 'waProvider', 'emailProviders', 'users', 'queueStats', 'cronUrl'));
    }

    public function updateAppearance(Request $request)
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

        $current = Setting::getValue('company', ['logo_url' => '']);
        $logoUrl = $current['logo_url'] ?? '';
        if ($request->hasFile('logo')) {
            $file = $request->file('logo');
            $ext = strtolower($file->getClientOriginalExtension());
            $name = 'logo-'.bin2hex(random_bytes(6)).'.'.$ext;
            $dir = storage_path('app/uploads');
            if (! is_dir($dir)) mkdir($dir, 0775, true);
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

        ActivityLogger::log('appearance_updated', 'settings', "Updated branding & appearance ({$data['company_name']}, {$data['theme']}).", $request->user(), $request);
        return redirect()->route('settings.index', ['tab' => 'appearance'])->with('success', 'Appearance & company settings saved.');
    }

    public function updateWhatsApp(Request $request, WhatsAppProvider $provider)
    {
        $data = $request->validate([
            'endpoint_url' => 'required|url|max:500',
            'delivery_mode' => 'required|in:sandbox,live',
            'app_key' => 'nullable|string|max:500',
            'auth_key' => 'nullable|string|max:500',
        ]);
        try {
            UrlSafetyGuard::validateExternalHttpUrl($data['endpoint_url']);
        } catch (\Throwable $e) {
            return back()->with('error', $e->getMessage());
        }

        $provider->endpoint_url = $data['endpoint_url'];
        $provider->delivery_mode = $data['delivery_mode'];
        if (! empty($data['app_key']) && ! str_starts_with($data['app_key'], '••••')) {
            $provider->app_key_enc = \Illuminate\Support\Facades\Crypt::encryptString($data['app_key']);
        }
        if (! empty($data['auth_key']) && ! str_starts_with($data['auth_key'], '••••')) {
            $provider->auth_key_enc = \Illuminate\Support\Facades\Crypt::encryptString($data['auth_key']);
        }
        $provider->save();

        ActivityLogger::log('whatsapp_credentials_updated', 'settings', "Updated Webglit WhatsApp settings ({$provider->delivery_mode}).", $request->user(), $request);
        return redirect()->route('settings.index', ['tab' => 'whatsapp'])->with('success', 'Webglit WhatsApp settings saved.');
    }

    public function testWhatsApp(Request $request, WhatsAppProvider $provider, WhatsAppDispatcher $wa)
    {
        $data = $request->validate([
            'to' => 'required|string|max:40',
            'message' => 'nullable|string|max:1000',
            'file_url' => 'nullable|url|max:500',
        ]);
        $res = $wa->send($provider, $data['to'], ($data['message'] ?? '') ?: 'Test message from RelayDesk', [], $data['file_url'] ?? null);
        ActivityLogger::log('whatsapp_test_sent', 'settings', "Sent WhatsApp test to {$data['to']} (".($res['ok'] ? 'OK' : 'Failed').').', $request->user(), $request);
        return redirect()->route('settings.index', ['tab' => 'whatsapp'])->with($res['ok'] ? 'success' : 'error', $res['ok'] ? 'Test sent: '.$res['api_response'] : $res['error_message']);
    }

    public function updateEmail(Request $request, EmailProvider $provider)
    {
        $data = $request->validate([
            'from_address' => 'nullable|string|max:200',
            'from_name' => 'nullable|string|max:120',
            'delivery_mode' => 'required|in:sandbox,live',
            'config' => 'array',
        ]);
        $existing = $provider->getConfigArray();
        $incoming = $data['config'] ?? [];
        foreach ($incoming as $k => $v) {
            if (in_array($k, EmailProvider::SECRET_KEYS, true) && ($v === '' || str_starts_with((string) $v, '••••'))) {
                continue; // preserve existing encrypted secret
            }
            $existing[$k] = (string) $v;
        }
        $provider->from_address = trim(str_replace(["\r", "\n"], '', (string) ($data['from_address'] ?? '')));
        $provider->from_name = trim(str_replace(["\r", "\n"], '', (string) ($data['from_name'] ?? '')));
        $provider->delivery_mode = $data['delivery_mode'];
        $provider->setConfigArray($existing);
        $provider->save();

        ActivityLogger::log('email_credentials_updated', 'settings', "Updated credentials for {$provider->name}.", $request->user(), $request);
        return redirect()->route('settings.index', ['tab' => 'email'])->with('success', "{$provider->name} credentials saved.");
    }

    public function activateEmail(Request $request, EmailProvider $provider)
    {
        DB::transaction(function () use ($provider) {
            EmailProvider::query()->update(['is_active' => false]);
            $provider->update(['is_active' => true]);
        });
        ActivityLogger::log('email_provider_switched', 'settings', "Activated email provider {$provider->name}.", $request->user(), $request);
        return redirect()->route('settings.index', ['tab' => 'email'])->with('success', "{$provider->name} is now the active email provider.");
    }

    public function testEmail(Request $request, EmailProvider $provider, EmailDispatcher $email)
    {
        $data = $request->validate(['to' => 'required|email']);
        $safeName = e($provider->name);
        $res = $email->send($provider, $data['to'], "Test Email ({$provider->name})", "<p>Verification email routed via <strong>{$safeName}</strong>.</p>");
        ActivityLogger::log('email_test_sent', 'settings', "Sent test email via {$provider->name} to {$data['to']}.", $request->user(), $request);
        return redirect()->route('settings.index', ['tab' => 'email'])->with($res['ok'] ? 'success' : 'error', $res['ok'] ? 'Test email accepted.' : $res['error_message']);
    }

    public function storeUser(Request $request)
    {
        $data = $request->validate([
            'name' => 'required|string|min:2|max:120',
            'email' => 'required|email|max:200|unique:users,email',
            'password' => 'required|string|min:8',
            'role' => 'required|in:super_admin,staff',
        ]);
        $user = User::create([
            'name' => $data['name'],
            'email' => strtolower($data['email']),
            'password' => Hash::make($data['password']),
            'role' => $data['role'],
        ]);
        ActivityLogger::log('user_created', 'users', "Created {$user->role} account \"{$user->email}\".", $request->user(), $request);
        return redirect()->route('settings.index', ['tab' => 'team'])->with('success', "Created user {$user->email}.");
    }

    public function destroyUser(Request $request, User $user)
    {
        if ($user->id === $request->user()->id) {
            return redirect()->route('settings.index', ['tab' => 'team'])->with('error', 'You cannot delete your own active account.');
        }
        $email = $user->email;
        $user->delete();
        ActivityLogger::log('user_deleted', 'users', "Deleted user \"{$email}\".", $request->user(), $request);
        return redirect()->route('settings.index', ['tab' => 'team'])->with('success', "Removed {$email}.");
    }

    public function rotateCronToken(Request $request)
    {
        Setting::putValue('cron', ['token' => bin2hex(random_bytes(24))]);
        ActivityLogger::log('cron_token_rotated', 'settings', 'Rotated secret URL cron webhook token.', $request->user(), $request);
        return redirect()->route('settings.index', ['tab' => 'system'])->with('success', 'Cron webhook URL token rotated.');
    }
}

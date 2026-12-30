@extends('layouts.app')
@section('title', 'Settings')
@section('content')
<div class="page-head">
    <div>
        <h1>Settings</h1>
        <p>Manage company branding, themes, WhatsApp &amp; Email API providers, team accounts, and system status.</p>
    </div>
</div>

<div class="tabs">
    <a href="{{ route('settings.index', ['tab' => 'appearance']) }}" class="{{ $tab === 'appearance' ? 'active' : '' }}">Appearance</a>
    <a href="{{ route('settings.index', ['tab' => 'whatsapp']) }}" class="{{ $tab === 'whatsapp' ? 'active' : '' }}">API · WhatsApp</a>
    <a href="{{ route('settings.index', ['tab' => 'email']) }}" class="{{ $tab === 'email' ? 'active' : '' }}">API · Email</a>
    @if(auth()->user()->isSuperAdmin())
        <a href="{{ route('settings.index', ['tab' => 'team']) }}" class="{{ $tab === 'team' ? 'active' : '' }}">Team</a>
        <a href="{{ route('settings.index', ['tab' => 'system']) }}" class="{{ $tab === 'system' ? 'active' : '' }}">System</a>
    @endif
</div>

@if($tab === 'appearance')
    <div class="panel">
        <form method="POST" action="{{ route('settings.appearance') }}" enctype="multipart/form-data" class="stack">
            @csrf @method('PUT')
            <div class="grid grid-2">
                <div class="field"><label>Company Name</label><input type="text" name="company_name" value="{{ $company['company_name'] ?? 'RelayDesk' }}" required></div>
                <div class="field"><label>Replace Logo (PNG/JPG/WebP)</label><input type="file" name="logo" accept="image/*"></div>
                <div class="field"><label>Tagline</label><input type="text" name="tagline" value="{{ $company['tagline'] ?? '' }}"></div>
                <div class="field"><label>Support Email</label><input type="email" name="support_email" value="{{ $company['support_email'] ?? '' }}"></div>
                <div class="field"><label>Website URL</label><input type="url" name="website_url" value="{{ $company['website_url'] ?? '' }}"></div>
                <div class="field"><label>Timezone</label><input type="text" name="timezone" value="{{ $company['timezone'] ?? 'UTC' }}" required></div>
            </div>
            <div class="grid grid-3">
                <div class="field">
                    <label>Color Theme</label>
                    <select name="theme">
                        @foreach(['midnight-dark' => 'Midnight Dark', 'royal-indigo' => 'Royal Indigo', 'emerald-slate' => 'Emerald Slate', 'classic-light' => 'Classic Light'] as $k => $v)
                            <option value="{{ $k }}" {{ ($appearance['theme'] ?? '') === $k ? 'selected' : '' }}>{{ $v }}</option>
                        @endforeach
                    </select>
                </div>
                <div class="field">
                    <label>Login Page Style</label>
                    <select name="login_style">
                        @foreach(['split-screen' => 'Split Screen', 'glassmorphism' => 'Glassmorphism', 'minimal-clean' => 'Minimal Clean', 'full-bleed-gradient' => 'Full-Bleed Gradient'] as $k => $v)
                            <option value="{{ $k }}" {{ ($appearance['login_style'] ?? '') === $k ? 'selected' : '' }}>{{ $v }}</option>
                        @endforeach
                    </select>
                </div>
                <div class="field">
                    <label>Navigation Style</label>
                    <select name="nav_style">
                        @foreach(['left-collapsible' => 'Left Sidebar', 'top-horizontal' => 'Top Horizontal Navbar', 'compact-rail' => 'Compact Icon Rail'] as $k => $v)
                            <option value="{{ $k }}" {{ ($appearance['nav_style'] ?? '') === $k ? 'selected' : '' }}>{{ $v }}</option>
                        @endforeach
                    </select>
                </div>
            </div>
            @if(auth()->user()->isSuperAdmin())
                <div><button type="submit" class="btn btn-primary">Save Appearance</button></div>
            @endif
        </form>
    </div>
@elseif($tab === 'whatsapp' && $waProvider)
    <div class="stack">
        <div class="panel">
            <h2 style="margin:0 0 12px;font-size:16px;">{{ $waProvider->name }}</h2>
            <form method="POST" action="{{ route('settings.whatsapp.update', $waProvider) }}" class="stack">
                @csrf @method('PUT')
                <div class="grid grid-2">
                    <div class="field"><label>Endpoint URL</label><input type="url" name="endpoint_url" value="{{ $waProvider->endpoint_url }}" required></div>
                    <div class="field">
                        <label>Delivery Mode</label>
                        <select name="delivery_mode">
                            <option value="sandbox" {{ $waProvider->delivery_mode === 'sandbox' ? 'selected' : '' }}>Sandbox Mode</option>
                            <option value="live" {{ $waProvider->delivery_mode === 'live' ? 'selected' : '' }}>Live Webglit API</option>
                        </select>
                    </div>
                    <div class="field"><label>appkey (leave blank to preserve)</label><input type="password" name="app_key" placeholder="{{ $waProvider->app_key_enc ? '•••• saved' : 'Enter appkey' }}"></div>
                    <div class="field"><label>authkey (leave blank to preserve)</label><input type="password" name="auth_key" placeholder="{{ $waProvider->auth_key_enc ? '•••• saved' : 'Enter authkey' }}"></div>
                </div>
                @if(auth()->user()->isSuperAdmin())
                    <div><button type="submit" class="btn btn-primary">Save Webglit Credentials</button></div>
                @endif
            </form>
        </div>

        @if(auth()->user()->isSuperAdmin())
            <div class="panel">
                <h3 style="margin:0 0 10px;font-size:14px;">Send Test Message</h3>
                <form method="POST" action="{{ route('settings.whatsapp.test', $waProvider) }}" class="grid grid-3">
                    @csrf
                    <input type="text" name="to" placeholder="+919820001234" required>
                    <input type="text" name="message" placeholder="Test message">
                    <button type="submit" class="btn btn-secondary">Send Test</button>
                </form>
            </div>
        @endif
    </div>
@elseif($tab === 'email')
    <div class="stack">
        @foreach($emailProviders as $p)
            @php $cfg = $p->getConfigArray(); @endphp
            <div class="panel">
                <div class="row-between" style="margin-bottom:12px;">
                    <div>
                        <strong style="font-size:15px;">{{ $p->name }}</strong>
                        <div class="muted" style="font-size:12px;">{{ $p->description }}</div>
                    </div>
                    @if($p->is_active)
                        <span class="ok" style="font-weight:600;font-size:12px;">ACTIVE PROVIDER</span>
                    @elseif(auth()->user()->isSuperAdmin())
                        <form method="POST" action="{{ route('settings.email.activate', $p) }}">
                            @csrf
                            <button type="submit" class="btn btn-primary btn-sm">Activate</button>
                        </form>
                    @endif
                </div>
                <form method="POST" action="{{ route('settings.email.update', $p) }}" class="stack">
                    @csrf @method('PUT')
                    <div class="grid grid-3">
                        <div class="field"><label>From Email</label><input type="text" name="from_address" value="{{ $p->from_address }}"></div>
                        <div class="field"><label>From Name</label><input type="text" name="from_name" value="{{ $p->from_name }}"></div>
                        <div class="field">
                            <label>Delivery Mode</label>
                            <select name="delivery_mode">
                                <option value="sandbox" {{ $p->delivery_mode === 'sandbox' ? 'selected' : '' }}>Sandbox</option>
                                <option value="live" {{ $p->delivery_mode === 'live' ? 'selected' : '' }}>Live</option>
                            </select>
                        </div>
                        @foreach($cfg as $k => $v)
                            @php $isSecret = in_array($k, \App\Models\EmailProvider::SECRET_KEYS, true); @endphp
                            <div class="field">
                                <label>{{ ucwords(str_replace('_', ' ', $k)) }}</label>
                                <input type="{{ $isSecret ? 'password' : 'text' }}" name="config[{{ $k }}]" value="{{ $isSecret ? '' : $v }}" placeholder="{{ $isSecret && $v ? '•••• saved' : '' }}">
                            </div>
                        @endforeach
                    </div>
                    <div class="row-between">
                        @if(auth()->user()->isSuperAdmin())
                            <button type="submit" class="btn btn-secondary btn-sm">Save {{ $p->name }}</button>
                        @endif
                    </div>
                </form>
                @if(auth()->user()->isSuperAdmin())
                    <form method="POST" action="{{ route('settings.email.test', $p) }}" class="row" style="margin-top:10px;padding-top:10px;border-top:1px solid var(--border-hairline);">
                        @csrf
                        <input type="email" name="to" placeholder="Test recipient email" required style="max-width:280px;">
                        <button type="submit" class="btn btn-secondary btn-sm">Send Test Email</button>
                    </form>
                @endif
            </div>
        @endforeach
    </div>
@elseif($tab === 'team' && auth()->user()->isSuperAdmin())
    <div class="stack">
        <div class="panel">
            <h2 style="margin:0 0 12px;font-size:15px;">Add Team Member</h2>
            <form method="POST" action="{{ route('settings.users.store') }}" class="grid grid-4">
                @csrf
                <input type="text" name="name" placeholder="Full Name" required>
                <input type="email" name="email" placeholder="Email" required>
                <input type="password" name="password" placeholder="Password (min 8)" required>
                <div class="row">
                    <select name="role" style="flex:1;"><option value="staff">Staff</option><option value="super_admin">Super Admin</option></select>
                    <button type="submit" class="btn btn-primary btn-sm">Add</button>
                </div>
            </form>
        </div>
        <div class="panel panel-flush">
            <table>
                <thead><tr><th>Name</th><th>Email</th><th>Role</th><th class="text-right">Action</th></tr></thead>
                <tbody>
                @foreach($users as $u)
                    <tr>
                        <td>{{ $u->name }}</td>
                        <td class="secondary">{{ $u->email }}</td>
                        <td>{{ $u->role }}</td>
                        <td class="text-right">
                            @if($u->id !== auth()->id())
                                <form method="POST" action="{{ route('settings.users.destroy', $u) }}">
                                    @csrf @method('DELETE')
                                    <button type="submit" class="btn btn-danger btn-sm">Remove</button>
                                </form>
                            @else
                                <span class="muted" style="font-size:12px;">You</span>
                            @endif
                        </td>
                    </tr>
                @endforeach
                </tbody>
            </table>
        </div>
    </div>
@elseif($tab === 'system' && auth()->user()->isSuperAdmin())
    <div class="stack">
        <div class="grid grid-4">
            <div class="panel"><p class="kpi-label">PHP Runtime</p><p class="kpi-val" style="font-size:18px;">{{ PHP_VERSION }}</p></div>
            <div class="panel"><p class="kpi-label">Laravel</p><p class="kpi-val" style="font-size:18px;">{{ app()->version() }}</p></div>
            <div class="panel"><p class="kpi-label">Queue Connection</p><p class="kpi-val" style="font-size:18px;">{{ config('queue.default') }}</p></div>
            <div class="panel"><p class="kpi-label">Sent / Failed</p><p class="kpi-val" style="font-size:18px;">{{ $queueStats['sent'] }} / {{ $queueStats['failed'] }}</p></div>
        </div>
        <div class="panel stack">
            <div>
                <h2 style="margin:0 0 6px;font-size:16px;">Zero-CLI Unattended Sending (URL Cron)</h2>
                <p class="secondary" style="margin:0;font-size:13px;">Running campaigns automatically process in the browser while you keep the campaign tracker tab open. For unattended or scheduled campaigns without SSH/CLI, point Hostinger Cron Jobs (or any uptime/URL cron service) to hit this secret URL every 1–5 minutes:</p>
            </div>
            <div class="row">
                <input type="text" id="cron-url-input" class="mono" value="{{ $cronUrl }}" readonly style="flex:1;min-width:260px;">
                <button type="button" class="btn btn-secondary btn-sm" onclick="const el=document.getElementById('cron-url-input');el.select();navigator.clipboard?.writeText(el.value);this.textContent='Copied';setTimeout(()=>this.textContent='Copy URL',1800);">Copy URL</button>
            </div>
            <div>
                <form method="POST" action="{{ route('settings.cron.rotate') }}" onsubmit="return confirm('Rotate the cron secret token? Existing cron jobs using the old URL will stop working.')">
                    @csrf
                    <button type="submit" class="btn btn-danger btn-sm">Rotate Secret Token</button>
                </form>
            </div>
        </div>
    </div>
@endif
@endsection

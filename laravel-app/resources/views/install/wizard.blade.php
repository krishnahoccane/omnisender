<!doctype html>
<html lang="en" data-theme="midnight-dark">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Setup Wizard (Step {{ $step }} of 6) — RelayDesk</title>
    <link rel="stylesheet" href="{{ asset('assets/app.css') }}">
</head>
<body>
<div class="main" style="max-width:860px;padding-top:42px;">
    <div style="margin-bottom:20px;">
        <h1 style="margin:0;font-size:24px;">Zero-CLI Installation Wizard</h1>
        <p class="secondary" style="margin:4px 0 0;">Configure database, queue, SMTP, Super Admin, and branding to launch.</p>
    </div>

    <div class="steps">
        @foreach([1 => '1. Checks', 2 => '2. Database', 3 => '3. Redis', 4 => '4. SMTP', 5 => '5. Admin', 6 => '6. Brand'] as $n => $lbl)
            <div class="step-item {{ $step === $n ? 'active' : ($step > $n ? 'done' : '') }}">{{ $lbl }}</div>
        @endforeach
    </div>

    <div class="panel">
        @include('layouts.alerts')

        @if($step === 1)
            <h2 style="margin:0 0 12px;font-size:17px;">Step 1 — System Prerequisites</h2>
            <div class="table-wrap">
                <table>
                    <thead><tr><th>Check</th><th>Details</th><th class="text-right">Status</th></tr></thead>
                    <tbody>
                    @foreach($checks as $c)
                        <tr>
                            <td>{{ $c['label'] }}</td>
                            <td class="mono secondary" style="font-size:12px;">{{ $c['detail'] }}</td>
                            <td class="text-right {{ $c['passed'] ? 'ok' : 'err' }}" style="font-weight:600;">{{ $c['passed'] ? 'PASS' : 'FAIL' }}</td>
                        </tr>
                    @endforeach
                    </tbody>
                </table>
            </div>
            <div class="row-between" style="margin-top:20px;">
                <span class="muted" style="font-size:12px;">.env and APP_KEY are generated automatically by public/index.php</span>
                @if($allPassed)
                    <a href="{{ route('install.index', ['step' => 2]) }}" class="btn btn-primary">Continue to Database →</a>
                @else
                    <a href="{{ route('install.index', ['step' => 1]) }}" class="btn btn-secondary">Re-run Checks</a>
                @endif
            </div>
        @elseif($step === 2)
            <h2 style="margin:0 0 12px;font-size:17px;">Step 2 — MySQL Database Connection</h2>
            <form method="POST" action="{{ route('install.database.save') }}" class="stack">
                @csrf
                <div class="grid grid-2">
                    <div class="field"><label>DB Host</label><input type="text" name="host" value="{{ old('host', '127.0.0.1') }}" required></div>
                    <div class="field"><label>DB Port</label><input type="number" name="port" value="{{ old('port', 3306) }}" required></div>
                    <div class="field"><label>Database Name</label><input type="text" name="database" value="{{ old('database', 'relaydesk') }}" required></div>
                    <div class="field"><label>Username</label><input type="text" name="username" value="{{ old('username', 'root') }}" required></div>
                    <div class="field" style="grid-column:1 / -1;"><label>Password</label><input type="password" name="password" value="{{ old('password') }}"></div>
                </div>
                <div class="row-between">
                    <a href="{{ route('install.index', ['step' => 1]) }}" class="btn btn-secondary">← Back</a>
                    <div class="row">
                        <button type="submit" formaction="{{ route('install.database.test') }}" class="btn btn-secondary">Test Connection</button>
                        <button type="submit" class="btn btn-primary">Save, Migrate &amp; Seed →</button>
                    </div>
                </div>
            </form>
        @elseif($step === 3)
            <h2 style="margin:0 0 12px;font-size:17px;">Step 3 — Redis Configuration (Optional)</h2>
            <form method="POST" action="{{ route('install.redis.save') }}" class="stack">
                @csrf
                <div class="grid grid-2">
                    <div class="field"><label>Redis Host</label><input type="text" name="host" value="{{ old('host', '127.0.0.1') }}"></div>
                    <div class="field"><label>Redis Port</label><input type="number" name="port" value="{{ old('port', 6379) }}"></div>
                    <div class="field"><label>Password (optional)</label><input type="password" name="password" value="{{ old('password') }}"></div>
                    <div class="field"><label>Database Index</label><input type="number" name="database" value="{{ old('database', 0) }}"></div>
                </div>
                <div class="row-between">
                    <a href="{{ route('install.index', ['step' => 2]) }}" class="btn btn-secondary">← Back</a>
                    <div class="row">
                        <button type="submit" formaction="{{ route('install.redis.test') }}" class="btn btn-secondary">Test Redis</button>
                        <button type="submit" name="skip_redis" value="1" class="btn btn-secondary">Skip Redis (Use Database Queue)</button>
                        <button type="submit" class="btn btn-primary">Save Redis →</button>
                    </div>
                </div>
            </form>
        @elseif($step === 4)
            <h2 style="margin:0 0 12px;font-size:17px;">Step 4 — SMTP Credentials</h2>
            <form method="POST" action="{{ route('install.smtp.save') }}" class="stack">
                @csrf
                <div class="grid grid-2">
                    <div class="field"><label>Mail Host</label><input type="text" name="host" value="{{ old('host') }}" placeholder="smtp.gmail.com"></div>
                    <div class="field"><label>Port</label><input type="number" name="port" value="{{ old('port', 587) }}"></div>
                    <div class="field">
                        <label>Encryption</label>
                        <select name="encryption">
                            <option value="tls">TLS</option>
                            <option value="ssl">SSL</option>
                            <option value="none">None</option>
                        </select>
                    </div>
                    <div class="field"><label>Username</label><input type="text" name="username" value="{{ old('username') }}"></div>
                    <div class="field"><label>Password</label><input type="password" name="password"></div>
                    <div class="field"><label>From Address</label><input type="email" name="from_address" value="{{ old('from_address') }}"></div>
                    <div class="field"><label>From Name</label><input type="text" name="from_name" value="{{ old('from_name', 'RelayDesk') }}"></div>
                    <div class="field"><label>Send Test Email To (optional)</label><input type="email" name="test_email" value="{{ old('test_email') }}"></div>
                </div>
                <div class="row-between">
                    <a href="{{ route('install.index', ['step' => 3]) }}" class="btn btn-secondary">← Back</a>
                    <div class="row">
                        <button type="submit" formaction="{{ route('install.smtp.test') }}" class="btn btn-secondary">Send Test Email</button>
                        <button type="submit" name="skip_smtp" value="1" class="btn btn-secondary">Configure Later</button>
                        <button type="submit" class="btn btn-primary">Save SMTP →</button>
                    </div>
                </div>
            </form>
        @elseif($step === 5)
            <h2 style="margin:0 0 12px;font-size:17px;">Step 5 — Create Super Admin Account</h2>
            <form method="POST" action="{{ route('install.admin.save') }}" class="stack">
                @csrf
                <div class="field"><label>Full Name</label><input type="text" name="name" value="{{ old('name') }}" required></div>
                <div class="field"><label>Email Address</label><input type="email" name="email" value="{{ old('email') }}" required></div>
                <div class="grid grid-2">
                    <div class="field"><label>Password (min 8 chars)</label><input type="password" name="password" required></div>
                    <div class="field"><label>Confirm Password</label><input type="password" name="password_confirmation" required></div>
                </div>
                <div class="row-between">
                    <a href="{{ route('install.index', ['step' => 4]) }}" class="btn btn-secondary">← Back</a>
                    <button type="submit" class="btn btn-primary">Create Super Admin →</button>
                </div>
            </form>
        @elseif($step === 6)
            <h2 style="margin:0 0 12px;font-size:17px;">Step 6 — Company Information &amp; Appearance</h2>
            <form method="POST" action="{{ route('install.finish') }}" enctype="multipart/form-data" class="stack">
                @csrf
                <div class="grid grid-2">
                    <div class="field"><label>Company Name</label><input type="text" name="company_name" value="{{ old('company_name', 'RelayDesk') }}" required></div>
                    <div class="field"><label>Company Logo (PNG/JPG/WebP, optional)</label><input type="file" name="logo" accept="image/*"></div>
                    <div class="field"><label>Tagline</label><input type="text" name="tagline" value="{{ old('tagline', 'Bulk WhatsApp & Email Campaign Platform') }}"></div>
                    <div class="field"><label>Support Email</label><input type="email" name="support_email" value="{{ old('support_email') }}"></div>
                    <div class="field"><label>Website URL</label><input type="url" name="website_url" value="{{ old('website_url') }}"></div>
                    <div class="field"><label>Timezone</label><input type="text" name="timezone" value="{{ old('timezone', 'UTC') }}" required></div>
                </div>

                <div>
                    <div class="secondary" style="font-size:12px;font-weight:500;margin-bottom:8px;">Color Theme</div>
                    <div class="grid grid-4">
                        @foreach([
                            ['midnight-dark', 'Midnight Dark', '#0b0f17', '#111827', '#6366f1'],
                            ['royal-indigo', 'Royal Indigo', '#0e1021', '#151833', '#8b5cf6'],
                            ['emerald-slate', 'Emerald Slate', '#091413', '#0f1f1d', '#10b981'],
                            ['classic-light', 'Classic Light', '#f8fafc', '#ffffff', '#4f46e5'],
                        ] as [$val, $label, $c1, $c2, $c3])
                            <label class="choice-card">
                                <input type="radio" name="theme" value="{{ $val }}" {{ $val === 'midnight-dark' ? 'checked' : '' }}>{{ $label }}
                                <div class="swatch-row">
                                    <span class="swatch" style="background:{{ $c1 }};"></span>
                                    <span class="swatch" style="background:{{ $c2 }};"></span>
                                    <span class="swatch" style="background:{{ $c3 }};"></span>
                                </div>
                            </label>
                        @endforeach
                    </div>
                </div>

                <div class="grid grid-2">
                    <div class="field">
                        <label>Login Page Style</label>
                        <select name="login_style">
                            <option value="split-screen">Split Screen with Brand Panel</option>
                            <option value="glassmorphism">Centered Glassmorphism Card</option>
                            <option value="minimal-clean">Minimal Clean</option>
                            <option value="full-bleed-gradient">Full-Bleed Gradient</option>
                        </select>
                    </div>
                    <div class="field">
                        <label>Navigation Style</label>
                        <select name="nav_style">
                            <option value="left-collapsible">Left Sidebar</option>
                            <option value="top-horizontal">Top Horizontal Navbar</option>
                            <option value="compact-rail">Compact Icon Rail Sidebar</option>
                        </select>
                    </div>
                </div>

                <div class="row-between">
                    <a href="{{ route('install.index', ['step' => 5]) }}" class="btn btn-secondary">← Back</a>
                    <button type="submit" class="btn btn-primary">Finish Installation &amp; Lock Installer</button>
                </div>
            </form>
        @endif
    </div>
</div>
</body>
</html>

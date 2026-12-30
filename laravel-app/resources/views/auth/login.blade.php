@php
    $company = \App\Models\Setting::getValue('company', ['company_name' => 'RelayDesk', 'logo_url' => '', 'tagline' => 'Bulk WhatsApp & Email Campaign Platform']);
    $appearance = \App\Models\Setting::getValue('appearance', ['theme' => 'midnight-dark', 'login_style' => 'split-screen']);
    $theme = $appearance['theme'] ?? 'midnight-dark';
    $loginStyle = $appearance['login_style'] ?? 'split-screen';
    $name = $company['company_name'] ?? 'RelayDesk';
    $tagline = $company['tagline'] ?? 'Bulk WhatsApp & Email Campaign Platform';
    $rawLogo = trim((string) ($company['logo_url'] ?? ''));
    $logoUrl = ($rawLogo !== '' && ((str_starts_with($rawLogo, '/') && ! str_starts_with($rawLogo, '//')) || preg_match('#^https?://#i', $rawLogo))) ? $rawLogo : '';
    $initials = strtoupper(substr(preg_replace('/[^A-Za-z0-9]/', '', $name) ?: 'RD', 0, 2));
@endphp
<!doctype html>
<html lang="en" data-theme="{{ $theme }}">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Sign In — {{ $name }}</title>
    <link rel="stylesheet" href="{{ asset('assets/app.css') }}">
</head>
<body>
@if($loginStyle === 'split-screen')
    <div class="auth-wrap auth-split">
        <div class="auth-brand-panel">
            <div class="brand" style="color:#fff;">
                <span class="brand-mark">@if($logoUrl)<img src="{{ $logoUrl }}" alt="{{ $name }}">@else{{ $initials }}@endif</span>
                <span>{{ $name }}</span>
            </div>
            <div>
                <h1 style="font-size:32px;margin:0 0 12px;line-height:1.15;">{{ $tagline ?: 'Reach every customer cleanly across WhatsApp & Email.' }}</h1>
                <p style="opacity:0.82;margin:0;">Multi-provider routing, queue-based line-by-line tracking, merge tags, and immutable audit logs.</p>
            </div>
            <div style="font-size:12px;opacity:0.7;">© {{ date('Y') }} {{ $name }}</div>
        </div>
        <div style="display:flex;align-items:center;justify-content:center;padding:32px;">
            <div class="auth-card">
                <h2 style="margin:0 0 6px;font-size:20px;">Sign in to {{ $name }}</h2>
                <p class="secondary" style="margin:0 0 20px;font-size:13px;">Enter your administrator or staff credentials.</p>
                @include('layouts.alerts')
                <form method="POST" action="{{ route('login.submit') }}" class="stack">
                    @csrf
                    <div class="field">
                        <label>Email Address</label>
                        <input type="email" name="email" value="{{ old('email') }}" required autofocus>
                    </div>
                    <div class="field">
                        <label>Password</label>
                        <input type="password" name="password" required>
                    </div>
                    <label class="row secondary" style="font-size:12px;cursor:pointer;">
                        <input type="checkbox" name="remember" style="width:auto;"> Keep me signed in
                    </label>
                    <button type="submit" class="btn btn-primary" style="width:100%;">Sign In</button>
                </form>
            </div>
        </div>
    </div>
@else
    <div class="auth-wrap {{ $loginStyle === 'full-bleed-gradient' || $loginStyle === 'glassmorphism' ? 'auth-gradient-bg' : '' }}">
        <div class="auth-card {{ $loginStyle === 'glassmorphism' ? 'auth-glass' : '' }}">
            <div class="brand" style="margin-bottom:20px;">
                <span class="brand-mark">@if($logoUrl)<img src="{{ $logoUrl }}" alt="{{ $name }}">@else{{ $initials }}@endif</span>
                <span>{{ $name }}</span>
            </div>
            <h2 style="margin:0 0 6px;font-size:20px;">Sign In</h2>
            <p class="secondary" style="margin:0 0 20px;font-size:13px;">{{ $tagline }}</p>
            @include('layouts.alerts')
            <form method="POST" action="{{ route('login.submit') }}" class="stack">
                @csrf
                <div class="field">
                    <label>Email Address</label>
                    <input type="email" name="email" value="{{ old('email') }}" required autofocus>
                </div>
                <div class="field">
                    <label>Password</label>
                    <input type="password" name="password" required>
                </div>
                <button type="submit" class="btn btn-primary" style="width:100%;">Sign In</button>
            </form>
        </div>
    </div>
@endif
</body>
</html>

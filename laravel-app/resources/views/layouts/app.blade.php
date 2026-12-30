@php
    $company = \App\Models\Setting::getValue('company', ['company_name' => 'RelayDesk', 'logo_url' => '', 'tagline' => '']);
    $appearance = \App\Models\Setting::getValue('appearance', ['theme' => 'midnight-dark', 'login_style' => 'split-screen', 'nav_style' => 'left-collapsible']);
    $theme = $appearance['theme'] ?? 'midnight-dark';
    $navStyle = $appearance['nav_style'] ?? 'left-collapsible';
    $companyName = $company['company_name'] ?? 'RelayDesk';
    $rawLogo = trim((string) ($company['logo_url'] ?? ''));
    $logoUrl = ($rawLogo !== '' && ((str_starts_with($rawLogo, '/') && ! str_starts_with($rawLogo, '//')) || preg_match('#^https?://#i', $rawLogo))) ? $rawLogo : '';
    $initials = strtoupper(substr(preg_replace('/[^A-Za-z0-9]/', '', $companyName) ?: 'RD', 0, 2));
@endphp
<!doctype html>
<html lang="en" data-theme="{{ $theme }}">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>@yield('title', $companyName) — {{ $companyName }}</title>
    <link rel="stylesheet" href="{{ asset('assets/app.css') }}">
</head>
<body>
@if($navStyle === 'top-horizontal')
    <div class="shell shell-top">
        <header class="topbar">
            <a href="{{ route('dashboard') }}" class="brand">
                <span class="brand-mark">@if($logoUrl)<img src="{{ $logoUrl }}" alt="{{ $companyName }}">@else{{ $initials }}@endif</span>
                <span>{{ $companyName }}</span>
            </a>
            <nav class="nav nav-horizontal">
                <a href="{{ route('dashboard') }}" class="{{ request()->routeIs('dashboard') ? 'active' : '' }}">Overview</a>
                <a href="{{ route('campaigns.index') }}" class="{{ request()->routeIs('campaigns.*') ? 'active' : '' }}">Campaigns</a>
                <a href="{{ route('contacts.index') }}" class="{{ request()->routeIs('contacts.*') ? 'active' : '' }}">Contacts</a>
                <a href="{{ route('settings.index') }}" class="{{ request()->routeIs('settings.*') ? 'active' : '' }}">Settings</a>
                <a href="{{ route('activity.index') }}" class="{{ request()->routeIs('activity.*') ? 'active' : '' }}">Activity Log</a>
            </nav>
            <div class="row">
                <span class="secondary" style="font-size:12px;">{{ auth()->user()->name }}</span>
                <form method="POST" action="{{ route('logout') }}">
                    @csrf
                    <button type="submit" class="btn btn-secondary btn-sm">Sign Out</button>
                </form>
            </div>
        </header>
        <main class="main">
            @include('layouts.alerts')
            @yield('content')
        </main>
    </div>
@else
    <div class="shell">
        <aside class="sidebar {{ $navStyle === 'compact-rail' ? 'sidebar-rail' : '' }}">
            <a href="{{ route('dashboard') }}" class="brand">
                <span class="brand-mark">@if($logoUrl)<img src="{{ $logoUrl }}" alt="{{ $companyName }}">@else{{ $initials }}@endif</span>
                <span class="brand-text">{{ $companyName }}</span>
            </a>
            <nav class="nav">
                <a href="{{ route('dashboard') }}" class="{{ request()->routeIs('dashboard') ? 'active' : '' }}" title="Overview">
                    <span>◉</span><span class="nav-label">Overview</span>
                </a>
                <a href="{{ route('campaigns.index') }}" class="{{ request()->routeIs('campaigns.*') ? 'active' : '' }}" title="Campaigns">
                    <span>➤</span><span class="nav-label">Campaigns</span>
                </a>
                <a href="{{ route('contacts.index') }}" class="{{ request()->routeIs('contacts.*') ? 'active' : '' }}" title="Contacts">
                    <span>◎</span><span class="nav-label">Contacts</span>
                </a>
                <a href="{{ route('settings.index') }}" class="{{ request()->routeIs('settings.*') ? 'active' : '' }}" title="Settings">
                    <span>⚙</span><span class="nav-label">Settings</span>
                </a>
                <a href="{{ route('activity.index') }}" class="{{ request()->routeIs('activity.*') ? 'active' : '' }}" title="Activity Log">
                    <span>≡</span><span class="nav-label">Activity Log</span>
                </a>
            </nav>
            <div class="sidebar-foot">
                <div class="user-meta">
                    <div style="font-size:13px;font-weight:500;">{{ auth()->user()->name }}</div>
                    <div class="muted" style="font-size:11px;">{{ auth()->user()->role }}</div>
                </div>
                <form method="POST" action="{{ route('logout') }}">
                    @csrf
                    <button type="submit" class="btn btn-secondary btn-sm" style="width:100%;">Out</button>
                </form>
            </div>
        </aside>
        <main class="main">
            @include('layouts.alerts')
            @yield('content')
        </main>
    </div>
@endif
</body>
</html>

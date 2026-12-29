@extends('layouts.app')
@section('title', 'Overview')
@section('content')
<div class="page-head">
    <div>
        <h1>Overview</h1>
        <p>Live campaign delivery metrics, active providers, and recent audit activity.</p>
    </div>
    <div class="row">
        <a href="{{ route('campaigns.create', ['channel' => 'whatsapp']) }}" class="btn btn-secondary">New WhatsApp</a>
        <a href="{{ route('campaigns.create', ['channel' => 'email']) }}" class="btn btn-primary">New Email Campaign</a>
    </div>
</div>

<div class="grid grid-4" style="margin-bottom:20px;">
    <div class="panel"><p class="kpi-label">Messages Sent</p><p class="kpi-val ok">{{ number_format($stats['sent']) }}</p></div>
    <div class="panel"><p class="kpi-label">Queued / Retrying</p><p class="kpi-val info">{{ number_format($stats['queued']) }}</p></div>
    <div class="panel"><p class="kpi-label">Failed Deliveries</p><p class="kpi-val err">{{ number_format($stats['failed']) }}</p></div>
    <div class="panel"><p class="kpi-label">Total Contacts</p><p class="kpi-val">{{ number_format($stats['contacts']) }}</p></div>
</div>

<div class="grid grid-2" style="margin-bottom:20px;">
    <div class="panel">
        <div class="row-between">
            <div>
                <div class="secondary" style="font-size:12px;">Active WhatsApp Provider</div>
                <div style="font-weight:600;margin-top:4px;">{{ $activeWa?->name ?? 'Not configured' }}</div>
                <div class="mono muted" style="font-size:11px;margin-top:2px;">Mode: {{ $activeWa?->delivery_mode ?? 'sandbox' }}</div>
            </div>
            <a href="{{ route('settings.index', ['tab' => 'whatsapp']) }}" class="btn btn-secondary btn-sm">Configure</a>
        </div>
    </div>
    <div class="panel">
        <div class="row-between">
            <div>
                <div class="secondary" style="font-size:12px;">Active Email Provider</div>
                <div style="font-weight:600;margin-top:4px;">{{ $activeEmail?->name ?? 'Not configured' }}</div>
                <div class="mono muted" style="font-size:11px;margin-top:2px;">Mode: {{ $activeEmail?->delivery_mode ?? 'sandbox' }}</div>
            </div>
            <a href="{{ route('settings.index', ['tab' => 'email']) }}" class="btn btn-secondary btn-sm">Switch Provider</a>
        </div>
    </div>
</div>

<div class="grid grid-2">
    <div class="panel panel-flush">
        <div class="panel-head">
            <h2>Recent Campaigns</h2>
            <a href="{{ route('campaigns.index') }}" style="font-size:12px;">View all</a>
        </div>
        <div class="table-wrap">
            <table>
                <thead><tr><th>Campaign</th><th>Channel</th><th>Status</th><th class="text-right">Sent</th></tr></thead>
                <tbody>
                @forelse($recentCampaigns as $c)
                    <tr>
                        <td><a href="{{ route('campaigns.show', $c) }}">{{ $c->name }}</a></td>
                        <td style="text-transform:capitalize;">{{ $c->channel }}</td>
                        <td style="text-transform:capitalize;">{{ $c->status }}</td>
                        <td class="text-right mono">{{ $c->sent_count }}/{{ $c->total_count }}</td>
                    </tr>
                @empty
                    <tr><td colspan="4" class="muted" style="text-align:center;padding:24px;">No campaigns yet.</td></tr>
                @endforelse
                </tbody>
            </table>
        </div>
    </div>

    <div class="panel panel-flush">
        <div class="panel-head">
            <h2>Recent Activity</h2>
            <a href="{{ route('activity.index') }}" style="font-size:12px;">Full log</a>
        </div>
        <div class="table-wrap">
            <table>
                <thead><tr><th>Action</th><th>User</th><th class="text-right">Time</th></tr></thead>
                <tbody>
                @forelse($recentLogs as $l)
                    <tr>
                        <td>{{ $l->description }}</td>
                        <td class="secondary">{{ $l->user_name }}</td>
                        <td class="text-right mono muted" style="font-size:11px;">{{ $l->created_at?->diffForHumans() }}</td>
                    </tr>
                @empty
                    <tr><td colspan="3" class="muted" style="text-align:center;padding:24px;">No activity yet.</td></tr>
                @endforelse
                </tbody>
            </table>
        </div>
    </div>
</div>
@endsection

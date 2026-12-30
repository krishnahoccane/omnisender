@extends('layouts.app')
@section('title', $campaign->name)
@section('content')
<div class="page-head">
    <div>
        <h1>{{ $campaign->name }}</h1>
        <p style="text-transform:capitalize;">{{ $campaign->channel }} · {{ $campaign->contact_list_name }} · Status: <strong>{{ $campaign->status }}</strong></p>
    </div>
    <div class="row">
        @if($campaign->status === 'draft')
            <form method="POST" action="{{ route('campaigns.start', $campaign) }}">@csrf<button class="btn btn-primary btn-sm">Start</button></form>
        @endif
        @if(in_array($campaign->status, ['running', 'scheduled']))
            <form method="POST" action="{{ route('campaigns.pause', $campaign) }}">@csrf<button class="btn btn-secondary btn-sm">Pause</button></form>
        @endif
        @if(in_array($campaign->status, ['paused', 'stopped']))
            <form method="POST" action="{{ route('campaigns.resume', $campaign) }}">@csrf<button class="btn btn-primary btn-sm">Resume</button></form>
        @endif
        @if(in_array($campaign->status, ['running', 'paused', 'scheduled']))
            <form method="POST" action="{{ route('campaigns.stop', $campaign) }}">@csrf<button class="btn btn-danger btn-sm">Stop</button></form>
        @endif
        @if($counts['failed'] > 0)
            <form method="POST" action="{{ route('campaigns.retry', $campaign) }}">@csrf<button class="btn btn-secondary btn-sm">Retry Failed ({{ $counts['failed'] }})</button></form>
        @endif
        <a href="{{ route('campaigns.export', $campaign) }}" class="btn btn-secondary btn-sm">Export CSV</a>
    </div>
</div>

@php $pct = $counts['total'] > 0 ? round((($counts['sent'] + $counts['failed']) / $counts['total']) * 100) : 0; @endphp
<div class="grid grid-4" style="margin-bottom:18px;">
    <div class="panel"><p class="kpi-label">Total Rows</p><p class="kpi-val">{{ $counts['total'] }}</p></div>
    <div class="panel"><p class="kpi-label">Queued / Retrying</p><p class="kpi-val info">{{ $counts['queued'] }}</p></div>
    <div class="panel"><p class="kpi-label">Sent</p><p class="kpi-val ok">{{ $counts['sent'] }}</p></div>
    <div class="panel"><p class="kpi-label">Failed ({{ $pct }}% done)</p><p class="kpi-val err">{{ $counts['failed'] }}</p></div>
</div>

<div class="panel" style="margin-bottom:18px;">
    <div class="row-between" style="margin-bottom:8px;">
        <span class="secondary" style="font-size:12.5px;">
            @if($campaign->status === 'running')
                <strong id="runner-status">Processing live batch… keep this tab open (or configure the URL Cron in Settings → System).</strong>
            @else
                Delivery progress: <strong>{{ $counts['sent'] + $counts['failed'] }} / {{ $counts['total'] }}</strong> rows processed ({{ $pct }}%)
            @endif
        </span>
        <span class="mono muted" style="font-size:12px;">{{ $pct }}%</span>
    </div>
    <div class="progress-track">
        <div class="progress-fill" style="width:{{ $pct }}%;"></div>
    </div>
</div>

<form method="GET" class="panel row" style="margin-bottom:18px;">
    <select name="status" style="width:160px;">
        @foreach(['all' => 'All Statuses', 'queued' => 'Queued', 'processing' => 'Processing', 'retrying' => 'Retrying', 'sent' => 'Sent', 'failed' => 'Failed'] as $val => $lbl)
            <option value="{{ $val }}" {{ $statusFilter === $val ? 'selected' : '' }}>{{ $lbl }}</option>
        @endforeach
    </select>
    <input type="text" name="search" value="{{ $search }}" placeholder="Search name, recipient, or error..." style="flex:1;min-width:200px;">
    <button type="submit" class="btn btn-secondary btn-sm">Filter</button>
    <a href="{{ route('campaigns.show', $campaign) }}" class="btn btn-secondary btn-sm">Refresh</a>
</form>

<div class="panel panel-flush">
    <div class="table-wrap">
        <table>
            <thead><tr><th>#</th><th>Contact</th><th>Recipient</th><th>Status</th><th>HTTP</th><th>Attempts</th><th>Response / Error</th><th class="text-right">Action</th></tr></thead>
            <tbody>
            @forelse($recipients as $r)
                <tr>
                    <td class="mono">{{ $r->row_number }}</td>
                    <td>{{ $r->contact_name }}</td>
                    <td class="mono secondary">{{ $r->recipient }}</td>
                    <td style="text-transform:capitalize;font-weight:500;" class="{{ $r->status === 'sent' ? 'ok' : ($r->status === 'failed' ? 'err' : 'info') }}">{{ $r->status }}</td>
                    <td class="mono">{{ $r->http_code ?? '—' }}</td>
                    <td class="mono">{{ $r->attempts }}</td>
                    <td style="max-width:300px;font-size:12px;" class="secondary">{{ \Illuminate\Support\Str::limit((string) ($r->error_message ?: ($r->api_response ?? '')), 120) ?: '—' }}</td>
                    <td class="text-right">
                        <form method="POST" action="{{ route('campaigns.resend', $r) }}">
                            @csrf
                            <button type="submit" class="btn btn-secondary btn-sm">Resend</button>
                        </form>
                    </td>
                </tr>
            @empty
                <tr><td colspan="8" class="muted" style="text-align:center;padding:24px;">No rows match the filter.</td></tr>
            @endforelse
            </tbody>
        </table>
    </div>
    <div style="padding:12px 16px;">{{ $recipients->links('layouts.pagination') }}</div>
</div>

@if($campaign->status === 'running')
<script>
(function () {
    const tickUrl = @json(route('campaigns.tick', $campaign));
    const csrfToken = @json(csrf_token());
    const statusEl = document.getElementById('runner-status');
    let stopped = false;

    async function runTick() {
        if (stopped) return;
        try {
            const res = await fetch(tickUrl, {
                method: 'POST',
                headers: {
                    'X-CSRF-TOKEN': csrfToken,
                    'Accept': 'application/json',
                    'X-Requested-With': 'XMLHttpRequest'
                }
            });
            if (!res.ok) {
                if (statusEl) statusEl.textContent = 'Batch request paused (HTTP ' + res.status + '). Refresh to retry.';
                return;
            }
            const data = await res.json();
            if (data.status !== 'running' || data.remaining === 0 || data.processed > 0) {
                window.location.reload();
                return;
            }
            setTimeout(runTick, 1200);
        } catch (err) {
            if (statusEl) statusEl.textContent = 'Connection interrupted. Retrying…';
            setTimeout(runTick, 3000);
        }
    }

    window.addEventListener('beforeunload', function () { stopped = true; });
    setTimeout(runTick, 900);
})();
</script>
@endif
@endsection

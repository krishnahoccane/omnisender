@extends('layouts.app')
@section('title', 'Activity Log')
@section('content')
<div class="page-head">
    <div>
        <h1>Activity Log</h1>
        <p>Immutable audit trail of logins, provider updates, imports, and campaign actions.</p>
    </div>
    <a href="{{ route('activity.export', request()->query()) }}" class="btn btn-secondary btn-sm">Export CSV</a>
</div>

<form method="GET" class="panel row" style="margin-bottom:18px;">
    <input type="text" name="user" value="{{ request('user') }}" placeholder="User name or email..." style="max-width:200px;">
    <select name="module" style="max-width:150px;">
        <option value="all">All Modules</option>
        @foreach($modules as $m)
            <option value="{{ $m }}" {{ request('module') === $m ? 'selected' : '' }}>{{ $m }}</option>
        @endforeach
    </select>
    <select name="action" style="max-width:180px;">
        <option value="all">All Actions</option>
        @foreach($actions as $a)
            <option value="{{ $a }}" {{ request('action') === $a ? 'selected' : '' }}>{{ $a }}</option>
        @endforeach
    </select>
    <input type="date" name="date_from" value="{{ request('date_from') }}" style="max-width:150px;">
    <input type="date" name="date_to" value="{{ request('date_to') }}" style="max-width:150px;">
    <button type="submit" class="btn btn-primary btn-sm">Apply</button>
</form>

<div class="panel panel-flush">
    <div class="table-wrap">
        <table>
            <thead><tr><th>Timestamp</th><th>User</th><th>Module</th><th>Action</th><th>Description</th><th>IP</th></tr></thead>
            <tbody>
            @forelse($logs as $l)
                <tr>
                    <td class="mono muted" style="font-size:11.5px;white-space:nowrap;">{{ $l->created_at?->toDateTimeString() }}</td>
                    <td>{{ $l->user_name }}<div class="muted" style="font-size:11px;">{{ $l->user_email }}</div></td>
                    <td>{{ $l->module }}</td>
                    <td class="mono" style="font-size:12px;">{{ $l->action }}</td>
                    <td>{{ $l->description }}</td>
                    <td class="mono muted" style="font-size:11.5px;">{{ $l->ip_address }}</td>
                </tr>
            @empty
                <tr><td colspan="6" class="muted" style="text-align:center;padding:24px;">No activity logs recorded.</td></tr>
            @endforelse
            </tbody>
        </table>
    </div>
    <div style="padding:12px 16px;">{{ $logs->links('layouts.pagination') }}</div>
</div>
@endsection

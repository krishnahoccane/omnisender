@extends('layouts.app')
@section('title', 'Campaigns')
@section('content')
<div class="page-head">
    <div>
        <h1>Campaigns</h1>
        <p>Launch bulk WhatsApp and Email broadcasts with merge tags, scheduling, and queue tracking.</p>
    </div>
    <div class="row">
        <a href="{{ route('campaigns.create', ['channel' => 'whatsapp']) }}" class="btn btn-secondary">New WhatsApp</a>
        <a href="{{ route('campaigns.create', ['channel' => 'email']) }}" class="btn btn-primary">New Email Campaign</a>
    </div>
</div>

<div class="panel panel-flush">
    <div class="table-wrap">
        <table>
            <thead><tr><th>Campaign</th><th>Channel</th><th>List</th><th>Status</th><th class="text-right">Progress</th><th class="text-right">Actions</th></tr></thead>
            <tbody>
            @forelse($campaigns as $c)
                @php $pct = $c->total_count > 0 ? round((($c->sent_count + $c->failed_count) / $c->total_count) * 100) : 0; @endphp
                <tr>
                    <td><strong>{{ $c->name }}</strong></td>
                    <td style="text-transform:capitalize;">{{ $c->channel }}</td>
                    <td class="secondary">{{ $c->contact_list_name }}</td>
                    <td style="text-transform:capitalize;font-weight:500;">{{ $c->status }}</td>
                    <td class="text-right mono">{{ $c->sent_count }} sent · {{ $c->failed_count }} failed ({{ $pct }}%)</td>
                    <td class="text-right">
                        <div class="row" style="justify-content:flex-end;">
                            <a href="{{ route('campaigns.show', $c) }}" class="btn btn-secondary btn-sm">Track Rows</a>
                            <form method="POST" action="{{ route('campaigns.destroy', $c) }}" onsubmit="return confirm('Delete this campaign and its logs?')">
                                @csrf @method('DELETE')
                                <button type="submit" class="btn btn-danger btn-sm">Delete</button>
                            </form>
                        </div>
                    </td>
                </tr>
            @empty
                <tr><td colspan="6" class="muted" style="text-align:center;padding:30px;">No campaigns created yet.</td></tr>
            @endforelse
            </tbody>
        </table>
    </div>
    <div style="padding:12px 16px;">{{ $campaigns->links('layouts.pagination') }}</div>
</div>
@endsection

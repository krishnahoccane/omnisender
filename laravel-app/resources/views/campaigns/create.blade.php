@extends('layouts.app')
@section('title', 'Compose Campaign')
@section('content')
<div class="page-head">
    <div>
        <h1>Compose {{ $channel === 'email' ? 'Email' : 'WhatsApp' }} Campaign</h1>
        <p>Use merge tags like <span class="mono">@{{Name}}</span>, <span class="mono">@{{Company}}</span>, <span class="mono">@{{City}}</span> matching your CSV headers.</p>
    </div>
    <div class="row">
        <a href="{{ route('campaigns.create', ['channel' => 'whatsapp']) }}" class="btn {{ $channel === 'whatsapp' ? 'btn-primary' : 'btn-secondary' }} btn-sm">WhatsApp</a>
        <a href="{{ route('campaigns.create', ['channel' => 'email']) }}" class="btn {{ $channel === 'email' ? 'btn-primary' : 'btn-secondary' }} btn-sm">Email</a>
        <a href="{{ route('campaigns.index') }}" class="btn btn-secondary btn-sm">← Back</a>
    </div>
</div>

<div class="panel">
    <form method="POST" action="{{ route('campaigns.store') }}" enctype="multipart/form-data" class="stack">
        @csrf
        <input type="hidden" name="channel" value="{{ $channel }}">

        <div class="grid grid-3">
            <div class="field">
                <label>Campaign Name</label>
                <input type="text" name="name" value="{{ old('name') }}" placeholder="Q2 Promo Broadcast" required>
            </div>
            <div class="field">
                <label>Contact List</label>
                <select name="contact_list_id" required>
                    @foreach($lists as $list)
                        <option value="{{ $list->id }}" {{ (string) old('contact_list_id') === (string) $list->id ? 'selected' : '' }}>{{ $list->name }} ({{ $list->contacts_count }})</option>
                    @endforeach
                </select>
                @if($lists->isEmpty())
                    <small class="muted" style="font-size:12px;">No lists yet — <a href="{{ route('contacts.index') }}">create a contact list first</a>.</small>
                @endif
            </div>
            <div class="field">
                <label>Recipient Column</label>
                <input type="text" name="recipient_field" value="{{ old('recipient_field', $channel === 'email' ? 'Email' : 'Phone') }}">
            </div>
        </div>

        @if($channel === 'email')
            @php
                $defaultSubject = 'Hello {{Name}}, update from {{Company}}';
            @endphp
            <div class="grid grid-2">
                <div class="field"><label>Sender Name</label><input type="text" name="sender_name" value="{{ old('sender_name', $company['company_name'] ?? 'RelayDesk') }}"></div>
                <div class="field"><label>Email Subject</label><input type="text" name="subject" value="{{ old('subject', $defaultSubject) }}" required></div>
            </div>
        @endif

        <div class="field">
            <label>{{ $channel === 'email' ? 'Email HTML Body' : 'WhatsApp Message Body' }}</label>
            <textarea name="body" rows="8" required placeholder="Hi @{{Name}}, we have an exciting update for @{{Company}}!">{{ old('body') }}</textarea>
        </div>

        <div class="grid grid-4">
            <div class="field"><label>Attachment (optional, max 8 MB)</label><input type="file" name="attachment"></div>
            <div class="field"><label>Batch Interval Count (0 = off)</label><input type="number" name="interval_count" value="{{ old('interval_count', 0) }}" min="0"></div>
            <div class="field"><label>Break Minutes Between Batches</label><input type="number" name="interval_break_minutes" value="{{ old('interval_break_minutes', 0) }}" min="0"></div>
            @if($channel === 'whatsapp')
                <div class="field"><label>Random Gap Min / Max (sec)</label>
                    <div class="row">
                        <input type="number" name="min_delay_seconds" value="{{ old('min_delay_seconds', 5) }}" min="1" style="width:45%;">
                        <input type="number" name="max_delay_seconds" value="{{ old('max_delay_seconds', 30) }}" min="1" style="width:45%;">
                    </div>
                </div>
            @endif
        </div>

        <div class="grid grid-2">
            <div class="field">
                <label>Launch Mode</label>
                <select name="launch_mode">
                    <option value="now" {{ old('launch_mode', 'now') === 'now' ? 'selected' : '' }}>Launch Immediately (Queue)</option>
                    <option value="schedule" {{ old('launch_mode') === 'schedule' ? 'selected' : '' }}>Schedule For Later</option>
                    <option value="draft" {{ old('launch_mode') === 'draft' ? 'selected' : '' }}>Save as Draft</option>
                </select>
            </div>
            <div class="field">
                <label>Scheduled Start Time (optional)</label>
                <input type="datetime-local" name="scheduled_at" value="{{ old('scheduled_at') }}">
            </div>
        </div>

        <div><button type="submit" class="btn btn-primary">Create &amp; Queue Campaign</button></div>
    </form>
</div>
@endsection

@extends('layouts.app')
@section('title', 'Contacts')
@section('content')
<div class="page-head">
    <div>
        <h1>Contacts &amp; Lists</h1>
        <p>Import CSV files or add recipients manually. Extra columns become merge tags automatically.</p>
    </div>
</div>

<div class="grid grid-sidebar">
    <div class="stack">
        <div class="panel panel-flush">
            <div class="panel-head"><h2>Contact Lists ({{ $lists->count() }})</h2></div>
            <div>
                @foreach($lists as $list)
                    <a href="{{ route('contacts.index', ['list' => $list->id]) }}" style="display:flex;justify-content:space-between;padding:11px 16px;border-bottom:1px solid var(--border-hairline);color:var(--text-primary);background:{{ $activeList?->id === $list->id ? 'var(--accent-soft)' : 'transparent' }};">
                        <span>{{ $list->name }}</span>
                        <span class="mono muted">{{ $list->contacts_count }}</span>
                    </a>
                @endforeach
            </div>
        </div>

        <div class="panel">
            <h3 style="margin:0 0 10px;font-size:13.5px;">Create New List</h3>
            <form method="POST" action="{{ route('contacts.lists.store') }}" class="stack">
                @csrf
                <div class="field"><label>List Name</label><input type="text" name="name" required></div>
                <div class="field"><label>Description</label><input type="text" name="description"></div>
                <button type="submit" class="btn btn-primary btn-sm">Create List</button>
            </form>
        </div>
    </div>

    <div class="stack">
        @if($activeList)
            <div class="panel">
                <div class="row-between" style="margin-bottom:14px;">
                    <div>
                        <h2 style="margin:0;font-size:16px;">{{ $activeList->name }}</h2>
                        <p class="muted" style="margin:2px 0 0;font-size:12px;">Columns: {{ implode(' · ', $activeList->columns ?? []) }}</p>
                    </div>
                    <form method="POST" action="{{ route('contacts.lists.destroy', $activeList) }}" onsubmit="return confirm('Delete this list and all its contacts?')">
                        @csrf @method('DELETE')
                        <button type="submit" class="btn btn-danger btn-sm">Delete List</button>
                    </form>
                </div>

                <form method="POST" action="{{ route('contacts.import', $activeList) }}" enctype="multipart/form-data" class="stack" style="padding-top:12px;border-top:1px solid var(--border-hairline);">
                    @csrf
                    <div class="grid grid-2">
                        <div class="field">
                            <label>Upload CSV File</label>
                            <input type="file" name="csv_file" accept=".csv,.txt,text/csv,text/plain">
                        </div>
                        <div class="field">
                            <label>Or Paste CSV Text</label>
                            <textarea name="csv_text" rows="2" placeholder="Name,Phone,Email,Company,City"></textarea>
                        </div>
                    </div>
                    <div><button type="submit" class="btn btn-secondary btn-sm">Import CSV</button></div>
                </form>

                <form method="POST" action="{{ route('contacts.store', $activeList) }}" style="margin-top:14px;padding-top:14px;border-top:1px solid var(--border-hairline);">
                    @csrf
                    <div class="grid grid-3" style="margin-bottom:10px;">
                        <input type="text" name="name" placeholder="Full Name">
                        <input type="text" name="phone" placeholder="+919820001234">
                        <input type="email" name="email" placeholder="email@domain.com">
                        <input type="text" name="company" placeholder="Company">
                        <input type="text" name="city" placeholder="City">
                        <button type="submit" class="btn btn-primary btn-sm">Add Contact</button>
                    </div>
                </form>
            </div>

            <div class="panel panel-flush">
                <div class="table-wrap">
                    <table>
                        <thead><tr><th>Name</th><th>Phone</th><th>Email</th><th>Company</th><th>City</th><th>Custom</th><th class="text-right">Action</th></tr></thead>
                        <tbody>
                        @forelse($contacts as $c)
                            <tr>
                                <td>{{ $c->name ?: '—' }}</td>
                                <td class="mono secondary">{{ $c->phone ?: '—' }}</td>
                                <td class="secondary">{{ $c->email ?: '—' }}</td>
                                <td class="secondary">{{ $c->company ?: '—' }}</td>
                                <td class="secondary">{{ $c->city ?: '—' }}</td>
                                <td class="muted" style="font-size:12px;">
                                    @foreach(($c->custom_fields ?? []) as $k => $v)
                                        {{ $k }}: {{ $v }}@if(!$loop->last) · @endif
                                    @endforeach
                                </td>
                                <td class="text-right">
                                    <form method="POST" action="{{ route('contacts.destroy', $c) }}">
                                        @csrf @method('DELETE')
                                        <button type="submit" class="btn btn-danger btn-sm">Delete</button>
                                    </form>
                                </td>
                            </tr>
                        @empty
                            <tr><td colspan="7" class="muted" style="text-align:center;padding:24px;">No contacts yet.</td></tr>
                        @endforelse
                        </tbody>
                    </table>
                </div>
                @if(method_exists($contacts, 'links'))
                    <div style="padding:12px 16px;">{{ $contacts->links('layouts.pagination') }}</div>
                @endif
            </div>
        @else
            <div class="panel"><p class="muted">Create your first contact list on the left.</p></div>
        @endif
    </div>
</div>
@endsection

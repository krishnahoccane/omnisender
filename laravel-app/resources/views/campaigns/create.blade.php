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

<div class="grid grid-composer">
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
            <label>@if($channel === 'email')Rich Text Email Body @else WhatsApp Message Template (use <span class="mono">@{{Name}}</span> or <span class="mono">{City}</span>)@endif</label>
            @if($channel === 'email')
                <div class="rte-wrap">
                    <div class="rte-toolbar">
                        <button type="button" class="rte-btn" data-cmd="bold" title="Bold"><strong>B</strong></button>
                        <button type="button" class="rte-btn" data-cmd="italic" title="Italic"><em>I</em></button>
                        <button type="button" class="rte-btn" data-cmd="underline" title="Underline"><u>U</u></button>
                        <button type="button" class="rte-btn" data-cmd="insertUnorderedList" title="Bullet List">• List</button>
                        <button type="button" class="rte-btn" id="rte-link-toggle" title="Insert Link">Link</button>
                        <input type="color" id="rte-color-picker" aria-label="Text color" title="Text color" class="rte-color">
                        <label class="rte-btn rte-file-btn" style="margin-left:auto;">
                            Inline Image (CID)
                            <input type="file" id="rte-inline-image" accept="image/*" style="display:none;">
                        </label>
                    </div>
                    <div id="rte-link-bar" class="rte-link-bar" style="display:none;">
                        <input type="url" id="rte-link-url" placeholder="https://example.com">
                        <button type="button" class="btn btn-primary btn-sm" id="rte-link-insert">Insert</button>
                        <button type="button" class="btn btn-secondary btn-sm" id="rte-link-cancel">Cancel</button>
                    </div>
                    <div id="rte-editor" class="rte-editor" contenteditable="true"></div>
                </div>
                <textarea name="body" id="campaign-body-input" style="display:none;">{{ old('body') }}</textarea>
            @else
                <textarea name="body" id="campaign-body-input" rows="7" required placeholder="Hi @{{Name}}, we have an exciting update for @{{Company}}!">{{ old('body') }}</textarea>
            @endif
        </div>

        <div class="stack" style="gap:10px;padding-top:12px;border-top:1px solid var(--border-hairline);">
            <div class="row-between">
                <strong id="merge-tag-heading" style="font-size:12.5px;">Merge Tag Mapping (0 detected)</strong>
                <button type="button" id="add-mapping-btn" class="btn btn-secondary btn-sm">+ Add Mapping</button>
            </div>
            <div id="auto-tag-rows" class="stack" style="gap:8px;"></div>
            <div id="custom-tag-rows" class="stack" style="gap:8px;"></div>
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

<div class="panel stack" style="position:sticky;top:20px;">
    <div class="row-between">
        <strong style="font-size:14px;">Live Preview (Row 1)</strong>
        <span id="preview-contact-label" class="mono muted" style="font-size:11.5px;">No sample row</span>
    </div>

    @if($channel === 'whatsapp')
        <div style="background:#0b141a;border:1px solid #1f2a40;border-radius:10px;padding:14px;">
            <div class="row-between" style="font-size:11px;color:#94a3b8;padding-bottom:8px;margin-bottom:10px;border-bottom:1px solid #1e293b;">
                <span id="preview-wa-phone" class="mono">+919820001234</span>
                <span>Webglit Preview</span>
            </div>
            <div id="preview-wa-body" class="wa-bubble" style="margin-left:auto;">Your WhatsApp message will appear here…</div>
        </div>
    @else
        <div style="border:1px solid var(--border-hairline);border-radius:10px;overflow:hidden;background:#ffffff;color:#0f172a;">
            <div style="padding:10px 14px;background:#f8fafc;border-bottom:1px solid #e2e8f0;font-size:12px;line-height:1.5;">
                <div><span style="color:#64748b;">From:</span> <strong id="preview-email-from">{{ $company['company_name'] ?? 'RelayDesk' }}</strong></div>
                <div><span style="color:#64748b;">To:</span> <span id="preview-email-to" class="mono">recipient@example.com</span></div>
                <div><span style="color:#64748b;">Subject:</span> <strong id="preview-email-subject">—</strong></div>
            </div>
            <iframe id="preview-email-frame" title="Email Row 1 Preview" sandbox="" class="preview-frame" style="border:0;border-radius:0;display:block;height:280px;"></iframe>
        </div>
    @endif
</div>
</div>

<script>
(function () {
    const channel = @json($channel);
    const samples = @json($sampleContacts ?? []);
    const listColumns = @json($listColumns ?? []);
    const defaultCompany = @json($company['company_name'] ?? 'RelayDesk');
    const form = document.querySelector('form[action*="campaigns"]');
    const listSelect = document.querySelector('select[name="contact_list_id"]');
    const bodyInput = document.getElementById('campaign-body-input');
    const subjectInput = document.querySelector('input[name="subject"]');
    const senderInput = document.querySelector('input[name="sender_name"]');
    const labelEl = document.getElementById('preview-contact-label');
    const rteEditor = document.getElementById('rte-editor');
    const headingEl = document.getElementById('merge-tag-heading');
    const autoRowsEl = document.getElementById('auto-tag-rows');
    const customRowsEl = document.getElementById('custom-tag-rows');
    const addMapBtn = document.getElementById('add-mapping-btn');
    const savedTagMap = {};

    function getColumns() {
        const cols = listSelect ? (listColumns[listSelect.value] || null) : null;
        return (Array.isArray(cols) && cols.length > 0) ? cols : ['Name', 'Phone', 'Email', 'Company', 'City'];
    }

    function extractTags(text) {
        const found = [];
        const seen = new Set();
        const re = /\{\{\s*([a-zA-Z0-9_ -]+?)\s*\}\}|\{\s*([a-zA-Z0-9_ -]+?)\s*\}/g;
        let m;
        while ((m = re.exec(String(text || ''))) !== null) {
            const tok = (m[1] || m[2] || '').trim();
            if (tok && !seen.has(tok)) {
                seen.add(tok);
                found.push(tok);
            }
        }
        return found;
    }

    function getEffectiveMap() {
        const map = Object.assign({}, savedTagMap);
        if (customRowsEl) {
            customRowsEl.querySelectorAll('.map-row-custom').forEach(function (row) {
                const t = (row.querySelector('input[name="custom_map_tags[]"]')?.value || '').trim();
                const c = (row.querySelector('select[name="custom_map_cols[]"]')?.value || '').trim();
                if (t && c) map[t] = c;
            });
        }
        return map;
    }

    function renderAutoMappings() {
        if (!autoRowsEl || !headingEl) return;
        const source = channel === 'email'
            ? ((subjectInput ? subjectInput.value : '') + ' ' + (bodyInput ? bodyInput.value : ''))
            : (bodyInput ? bodyInput.value : '');
        const tags = extractTags(source);
        const cols = getColumns();
        headingEl.textContent = 'Merge Tag Mapping (' + tags.length + ' detected)';

        // Remember current selections
        autoRowsEl.querySelectorAll('select[data-tag]').forEach(function (sel) {
            savedTagMap[sel.dataset.tag] = sel.value;
        });

        autoRowsEl.innerHTML = '';
        tags.forEach(function (tag) {
            if (!savedTagMap[tag]) {
                const match = cols.find(function (c) { return c.toLowerCase() === tag.toLowerCase(); });
                savedTagMap[tag] = match || cols[0] || tag;
            }
            const row = document.createElement('div');
            row.className = 'map-row';

            const chip = document.createElement('span');
            chip.className = 'tag-chip mono';
            chip.textContent = '{' + '{' + tag + '}' + '}';

            const sel = document.createElement('select');
            sel.name = 'merge_tag_map[' + tag + ']';
            sel.dataset.tag = tag;
            cols.forEach(function (col) {
                const opt = document.createElement('option');
                opt.value = col;
                opt.textContent = col;
                if (savedTagMap[tag] === col) opt.selected = true;
                sel.appendChild(opt);
            });
            sel.addEventListener('change', function () {
                savedTagMap[tag] = sel.value;
                updatePreview();
            });

            row.appendChild(chip);
            row.appendChild(sel);
            autoRowsEl.appendChild(row);
        });
    }

    function addCustomMappingRow() {
        if (!customRowsEl) return;
        const cols = getColumns();
        const row = document.createElement('div');
        row.className = 'map-row map-row-custom';

        const inp = document.createElement('input');
        inp.type = 'text';
        inp.name = 'custom_map_tags[]';
        inp.className = 'mono';
        inp.placeholder = 'CustomTag';
        inp.addEventListener('input', updatePreview);

        const sel = document.createElement('select');
        sel.name = 'custom_map_cols[]';
        cols.forEach(function (col) {
            const opt = document.createElement('option');
            opt.value = col;
            opt.textContent = col;
            sel.appendChild(opt);
        });
        sel.addEventListener('change', updatePreview);

        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'btn btn-danger btn-sm';
        del.textContent = '×';
        del.title = 'Remove mapping';
        del.addEventListener('click', function () {
            row.remove();
            updatePreview();
        });

        row.appendChild(inp);
        row.appendChild(sel);
        row.appendChild(del);
        customRowsEl.appendChild(row);
    }

    function refreshCustomSelectOptions() {
        if (!customRowsEl) return;
        const cols = getColumns();
        customRowsEl.querySelectorAll('select[name="custom_map_cols[]"]').forEach(function (sel) {
            const prev = sel.value;
            sel.innerHTML = '';
            cols.forEach(function (col) {
                const opt = document.createElement('option');
                opt.value = col;
                opt.textContent = col;
                if (col === prev) opt.selected = true;
                sel.appendChild(opt);
            });
        });
    }

    function lookupField(contact, key) {
        if (!contact) return '';
        const low = String(key || '').trim().toLowerCase();
        if (['name', 'full name', 'fullname'].includes(low)) return contact.name || '';
        if (['phone', 'mobile', 'whatsapp', 'number'].includes(low)) return contact.phone || '';
        if (['email', 'email address'].includes(low)) return contact.email || '';
        if (['company', 'organization'].includes(low)) return contact.company || '';
        if (['city', 'location'].includes(low)) return contact.city || '';
        const custom = contact.custom_fields || {};
        for (const k of Object.keys(custom)) {
            if (k.trim().toLowerCase() === low) return String(custom[k] ?? '');
        }
        return '';
    }

    function renderTags(template, contact, map) {
        return String(template || '').replace(/\{\{\s*([a-zA-Z0-9_ -]+?)\s*\}\}|\{\s*([a-zA-Z0-9_ -]+?)\s*\}/g, function (full, dbl, sgl) {
            const tag = (dbl || sgl || '').trim();
            const mapped = map[tag] || tag;
            const val = lookupField(contact, mapped);
            return val !== '' ? val : full;
        });
    }

    function sanitizeHtml(raw) {
        return String(raw || '')
            .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
            .replace(/<iframe[\s\S]*?>[\s\S]*?<\/iframe>/gi, '')
            .replace(/<object[\s\S]*?>[\s\S]*?<\/object>/gi, '')
            .replace(/<embed[\s\S]*?>/gi, '')
            .replace(/\bon[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
            .replace(/\b(href|src)\s*=\s*["']\s*javascript:[^"']*["']/gi, '$1="#"');
    }

    function updatePreview() {
        const contact = listSelect ? (samples[listSelect.value] || null) : null;
        const map = getEffectiveMap();
        if (labelEl) {
            labelEl.textContent = contact ? (contact.name || contact.email || contact.phone || 'Row 1') : 'No sample row';
        }
        const renderedBody = renderTags(bodyInput ? bodyInput.value : '', contact, map);

        if (channel === 'whatsapp') {
            const phoneEl = document.getElementById('preview-wa-phone');
            const waBodyEl = document.getElementById('preview-wa-body');
            if (phoneEl) phoneEl.textContent = (contact && contact.phone) ? contact.phone : '+919820001234';
            if (waBodyEl) waBodyEl.textContent = renderedBody || 'Your WhatsApp message will appear here…';
        } else {
            const fromEl = document.getElementById('preview-email-from');
            const toEl = document.getElementById('preview-email-to');
            const subjEl = document.getElementById('preview-email-subject');
            const frameEl = document.getElementById('preview-email-frame');
            if (fromEl) fromEl.textContent = (senderInput && senderInput.value.trim()) ? senderInput.value.trim() : defaultCompany;
            if (toEl) toEl.textContent = (contact && contact.email) ? contact.email : 'recipient@example.com';
            if (subjEl) subjEl.textContent = renderTags(subjectInput ? subjectInput.value : '', contact, map) || '—';
            if (frameEl) {
                const safeHtml = sanitizeHtml(renderedBody) || '<p style="color:#64748b;">Your email message preview will appear here…</p>';
                frameEl.srcdoc = '<!doctype html><html><body style="font-family:system-ui,-apple-system,sans-serif;font-size:13px;line-height:1.55;color:#1e293b;margin:16px;">' + safeHtml + '</body></html>';
            }
        }
    }

    // Rich Text HTML Editor wiring (Email channel)
    if (rteEditor && bodyInput) {
        const starter = bodyInput.value.trim() || ('<p>Hi <strong>{' + '{Name}' + '}</strong>,</p><p>Here is your update for <strong>{' + '{Company}' + '}</strong> in {City}.</p><p>Warm regards,<br>' + defaultCompany + '</p>');
        rteEditor.innerHTML = sanitizeHtml(starter);
        bodyInput.value = rteEditor.innerHTML;

        const syncEditor = function () {
            bodyInput.value = rteEditor.innerHTML;
            renderAutoMappings();
            updatePreview();
        };
        rteEditor.addEventListener('input', syncEditor);

        document.querySelectorAll('.rte-btn[data-cmd]').forEach(function (btn) {
            btn.addEventListener('click', function () {
                rteEditor.focus();
                document.execCommand(btn.dataset.cmd, false, null);
                syncEditor();
            });
        });

        const colorPicker = document.getElementById('rte-color-picker');
        if (colorPicker) {
            colorPicker.addEventListener('input', function () {
                rteEditor.focus();
                document.execCommand('foreColor', false, colorPicker.value);
                syncEditor();
            });
        }

        const linkBar = document.getElementById('rte-link-bar');
        const linkUrl = document.getElementById('rte-link-url');
        const linkToggle = document.getElementById('rte-link-toggle');
        const linkInsert = document.getElementById('rte-link-insert');
        const linkCancel = document.getElementById('rte-link-cancel');
        if (linkToggle && linkBar) {
            linkToggle.addEventListener('click', function () {
                linkBar.style.display = linkBar.style.display === 'none' ? 'flex' : 'none';
            });
        }
        if (linkInsert && linkUrl && linkBar) {
            linkInsert.addEventListener('click', function () {
                const u = linkUrl.value.trim();
                if (/^https?:\/\//i.test(u)) {
                    rteEditor.focus();
                    document.execCommand('createLink', false, u);
                    syncEditor();
                }
                linkBar.style.display = 'none';
                linkUrl.value = '';
            });
        }
        if (linkCancel && linkBar) {
            linkCancel.addEventListener('click', function () { linkBar.style.display = 'none'; });
        }

        const imgInput = document.getElementById('rte-inline-image');
        if (imgInput) {
            imgInput.addEventListener('change', function () {
                const file = imgInput.files && imgInput.files[0];
                if (!file) return;
                const reader = new FileReader();
                reader.onload = function () {
                    rteEditor.focus();
                    document.execCommand('insertImage', false, String(reader.result || ''));
                    syncEditor();
                };
                reader.readAsDataURL(file);
                imgInput.value = '';
            });
        }

        if (form) {
            form.addEventListener('submit', function (e) {
                bodyInput.value = rteEditor.innerHTML.trim();
                if (!bodyInput.value || rteEditor.textContent.trim() === '' && !/<img/i.test(bodyInput.value)) {
                    e.preventDefault();
                    rteEditor.focus();
                }
            });
        }
    }

    if (addMapBtn) addMapBtn.addEventListener('click', addCustomMappingRow);
    if (listSelect) {
        listSelect.addEventListener('change', function () {
            refreshCustomSelectOptions();
            renderAutoMappings();
            updatePreview();
        });
    }
    if (bodyInput && !rteEditor) {
        bodyInput.addEventListener('input', function () {
            renderAutoMappings();
            updatePreview();
        });
    }
    if (subjectInput) {
        subjectInput.addEventListener('input', function () {
            renderAutoMappings();
            updatePreview();
        });
    }
    if (senderInput) senderInput.addEventListener('input', updatePreview);

    renderAutoMappings();
    updatePreview();
})();
</script>
@endsection

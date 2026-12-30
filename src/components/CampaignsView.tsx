import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bold,
  Download,
  ImagePlus,
  Italic,
  Link2,
  List,
  Loader2,
  Mail,
  MessageSquare,
  Paperclip,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Square,
  Trash2,
  Underline,
  Upload,
  X,
} from 'lucide-react';
import { apiDownloadFile, apiRequest } from '../lib/api.ts';
import {
  extractMergeTags,
  fileToBase64,
  formatBytes,
  formatDateTime,
  renderPreviewText,
  sanitizePreviewHtml,
} from '../lib/mergeTags.ts';
import type {
  Campaign,
  CampaignAttachment,
  CampaignRecipient,
  ChannelType,
  Contact,
  ContactList,
} from '../shared/types.ts';

interface CampaignsViewProps {
  companyName: string;
  initialCampaignId: number | null;
  initialComposeChannel: ChannelType | null;
  onClearInitial: () => void;
}

type ViewMode = 'list' | 'compose' | 'detail';

export function CampaignsView({
  companyName,
  initialCampaignId,
  initialComposeChannel,
  onClearInitial,
}: CampaignsViewProps) {
  const [mode, setMode] = useState<ViewMode>('list');
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [lists, setLists] = useState<ContactList[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [selectedCampaignId, setSelectedCampaignId] = useState<number | null>(null);

  // Composer state
  const [channel, setChannel] = useState<ChannelType>('whatsapp');
  const [name, setName] = useState('');
  const [contactListId, setContactListId] = useState<number>(0);
  const [recipientField, setRecipientField] = useState('Phone');
  const [senderName, setSenderName] = useState(companyName);
  const [subject, setSubject] = useState('Hello {{Name}}, quick update from {{Company}}');
  const [body, setBody] = useState('');
  const [listContacts, setListContacts] = useState<Contact[]>([]);
  const [mergeTagMap, setMergeTagMap] = useState<Record<string, string>>({});
  const [customMapPairs, setCustomMapPairs] = useState<Array<{ tag: string; column: string }>>([]);
  const [attachments, setAttachments] = useState<CampaignAttachment[]>([]);
  const [intervalCount, setIntervalCount] = useState(0);
  const [intervalBreakMinutes, setIntervalBreakMinutes] = useState(0);
  const [minDelaySeconds, setMinDelaySeconds] = useState(5);
  const [maxDelaySeconds, setMaxDelaySeconds] = useState(30);
  const [scheduledAt, setScheduledAt] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Detail tracker state
  const [detailCampaign, setDetailCampaign] = useState<Campaign | null>(null);
  const [recipients, setRecipients] = useState<CampaignRecipient[]>([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [searchFilter, setSearchFilter] = useState('');
  const [page, setPage] = useState(1);
  const [modalRow, setModalRow] = useState<CampaignRecipient | null>(null);
  const [actionBusyId, setActionBusyId] = useState<number | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [showLinkInput, setShowLinkInput] = useState(false);
  const [linkUrl, setLinkUrl] = useState('https://');

  const editorRef = useRef<HTMLDivElement | null>(null);

  const loadBase = async () => {
    const [campRes, listRes] = await Promise.all([
      apiRequest<{ campaigns: Campaign[] }>('/api/campaigns'),
      apiRequest<{ lists: ContactList[] }>('/api/contact-lists'),
    ]);
    setCampaigns(campRes.campaigns);
    setLists(listRes.lists);
    if (listRes.lists[0] && contactListId === 0) {
      setContactListId(listRes.lists[0].id);
    }
  };

  useEffect(() => {
    setLoading(true);
    loadBase()
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load campaigns.'))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Honor initial navigation triggers from Overview
  useEffect(() => {
    if (initialCampaignId) {
      setSelectedCampaignId(initialCampaignId);
      setMode('detail');
      onClearInitial();
    } else if (initialComposeChannel) {
      openComposer(initialComposeChannel);
      onClearInitial();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialCampaignId, initialComposeChannel]);

  // Load contacts for selected list in composer (Row 1 live preview)
  useEffect(() => {
    if (!contactListId || mode !== 'compose') return;
    apiRequest<{ list: ContactList; contacts: Contact[] }>(
      `/api/contact-lists/${contactListId}/contacts`,
    )
      .then((res) => setListContacts(res.contacts))
      .catch(() => setListContacts([]));
  }, [contactListId, mode]);

  // Poll detail tracker every 2s while active
  useEffect(() => {
    if (mode !== 'detail' || !selectedCampaignId) return;
    let active = true;
    const fetchDetail = () => {
      const qs = new URLSearchParams({ status: statusFilter, search: searchFilter }).toString();
      apiRequest<{ campaign: Campaign; recipients: CampaignRecipient[] }>(
        `/api/campaigns/${selectedCampaignId}?${qs}`,
      )
        .then((res) => {
          if (!active) return;
          setDetailCampaign(res.campaign);
          setRecipients(res.recipients);
        })
        .catch((err) => {
          if (active) setError(err instanceof Error ? err.message : 'Failed to load campaign.');
        });
    };
    fetchDetail();
    const timer = setInterval(fetchDetail, 2000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [mode, selectedCampaignId, statusFilter, searchFilter]);

  const activeList = lists.find((l) => l.id === contactListId);
  const availableColumns = activeList?.columns ?? ['Name', 'Phone', 'Email', 'Company', 'City'];
  const row1 = listContacts[0];

  const detectedTags = useMemo(() => {
    const source = channel === 'email' ? `${subject} ${body}` : body;
    return extractMergeTags(source);
  }, [channel, subject, body]);

  // Auto-match merge tags case-insensitively
  useEffect(() => {
    if (detectedTags.length === 0) return;
    setMergeTagMap((prev) => {
      const next = { ...prev };
      let changed = false;
      for (const tag of detectedTags) {
        if (!next[tag]) {
          const match = availableColumns.find((col) => col.toLowerCase() === tag.toLowerCase());
          next[tag] = match || availableColumns[0] || tag;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [detectedTags, availableColumns]);

  const effectiveTagMap = useMemo(() => {
    const map: Record<string, string> = { ...mergeTagMap };
    for (const pair of customMapPairs) {
      if (pair.tag.trim() && pair.column.trim()) {
        map[pair.tag.trim()] = pair.column.trim();
      }
    }
    return map;
  }, [mergeTagMap, customMapPairs]);

  const openComposer = (ch: ChannelType) => {
    setChannel(ch);
    setError('');
    setNotice('');
    setAttachments([]);
    setScheduledAt('');
    setIntervalCount(0);
    setIntervalBreakMinutes(0);
    setCustomMapPairs([]);
    setName(ch === 'whatsapp' ? 'Q1 WhatsApp Broadcast' : 'Q1 Email Announcement');
    setRecipientField(ch === 'whatsapp' ? 'Phone' : 'Email');
    setSenderName(companyName);
    if (ch === 'whatsapp') {
      setBody(
        `Hi {{Name}}, greetings from ${companyName}! Your {{Plan}} account update for {City} is ready. Reply anytime if you need assistance.`,
      );
      setMinDelaySeconds(5);
      setMaxDelaySeconds(30);
    } else {
      setSubject('{{Name}}, your {{Plan}} update from {{Company}}');
      const starterHtml = `<p>Hi <strong>{{Name}}</strong>,</p><p>Here is your scheduled update for <strong>{{Company}}</strong> in {City}. All campaign workflows are ready for review inside your dashboard.</p><p>Warm regards,<br>${companyName}</p>`;
      setBody(starterHtml);
      setTimeout(() => {
        if (editorRef.current) editorRef.current.innerHTML = starterHtml;
      }, 0);
      setMinDelaySeconds(0);
      setMaxDelaySeconds(0);
    }
    setMode('compose');
  };

  const handleUploadAttachments = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setError('');
    try {
      for (const file of Array.from(files)) {
        const base64Data = await fileToBase64(file);
        const res = await apiRequest<{ attachment: CampaignAttachment }>('/api/uploads', {
          method: 'POST',
          body: JSON.stringify({
            filename: file.name,
            mimeType: file.type,
            base64Data,
          }),
        });
        setAttachments((prev) => [...prev, res.attachment]);
      }
      setNotice('File(s) uploaded with original extensions preserved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'File upload failed.');
    }
  };

  const execEditorCmd = (cmd: string, value?: string) => {
    if (!editorRef.current) return;
    editorRef.current.focus();
    document.execCommand(cmd, false, value);
    setBody(editorRef.current.innerHTML);
  };

  const handleInsertInlineImage = async (file: File | undefined) => {
    if (!file || !editorRef.current) return;
    const dataUrl = await fileToBase64(file);
    editorRef.current.focus();
    document.execCommand('insertImage', false, dataUrl);
    setBody(editorRef.current.innerHTML);
    setNotice('Inline image inserted — converted to CID attachment automatically on Microsoft Graph / SMTP sends.');
  };

  const handleLaunchCampaign = async (launchNow: boolean) => {
    setError('');
    setNotice('');
    setSubmitting(true);
    try {
      const payload = {
        name,
        channel,
        contactListId,
        recipientField,
        senderName,
        subject,
        body: channel === 'email' && editorRef.current ? editorRef.current.innerHTML : body,
        mergeTagMap: effectiveTagMap,
        attachments,
        intervalCount,
        intervalBreakMinutes,
        minDelaySeconds,
        maxDelaySeconds,
        scheduledAt: scheduledAt || null,
        launchNow,
      };
      const res = await apiRequest<{ campaign: Campaign }>('/api/campaigns', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      await loadBase();
      setSelectedCampaignId(res.campaign.id);
      setStatusFilter('all');
      setSearchFilter('');
      setPage(1);
      setMode('detail');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create campaign.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleControl = async (action: 'start' | 'pause' | 'resume' | 'stop' | 'retry-failed') => {
    if (!selectedCampaignId) return;
    setError('');
    try {
      const res = await apiRequest<{ campaign: Campaign; requeued?: number }>(
        `/api/campaigns/${selectedCampaignId}/${action}`,
        { method: 'POST' },
      );
      setDetailCampaign(res.campaign);
      if (action === 'retry-failed') {
        setNotice(`Re-queued ${res.requeued ?? 0} failed recipient(s).`);
      }
      await loadBase();
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to ${action} campaign.`);
    }
  };

  const handleResendRow = async (rowId: number) => {
    setActionBusyId(rowId);
    setError('');
    try {
      const res = await apiRequest<{ recipient: CampaignRecipient; campaign: Campaign }>(
        `/api/campaign-recipients/${rowId}/resend`,
        { method: 'POST' },
      );
      setRecipients((prev) => prev.map((r) => (r.id === rowId ? res.recipient : r)));
      setDetailCampaign(res.campaign);
      setNotice(`Row #${res.recipient.rowNumber} resent (${res.recipient.status}).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Manual resend failed.');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleDeleteCampaign = async (id: number, label: string) => {
    setActionBusyId(id);
    setError('');
    setNotice('');
    try {
      await apiRequest(`/api/campaigns/${id}`, { method: 'DELETE' });
      setConfirmDeleteId(null);
      setNotice(`Deleted campaign "${label}".`);
      await loadBase();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete campaign.');
    } finally {
      setActionBusyId(null);
    }
  };

  const pageSize = 15;
  const totalPages = Math.max(1, Math.ceil(recipients.length / pageSize));
  const paginatedRows = recipients.slice((page - 1) * pageSize, page * pageSize);

  const previewBody = renderPreviewText(body, row1, effectiveTagMap);
  const previewSubject = renderPreviewText(subject, row1, effectiveTagMap);

  // --- VIEW 1: CAMPAIGN LIST ---
  if (mode === 'list') {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-semibold tracking-tight" style={{ color: 'var(--text-primary)' }}>
              Campaigns
            </h1>
            <p className="text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
              Launch bulk WhatsApp and Email broadcasts with merge tags, scheduling, and line-by-line delivery tracking.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => openComposer('whatsapp')} className="btn-secondary rounded-lg px-3.5 py-2 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer">
              <MessageSquare className="w-3.5 h-3.5" />
              New WhatsApp
            </button>
            <button type="button" onClick={() => openComposer('email')} className="btn-primary rounded-lg px-3.5 py-2 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer">
              <Mail className="w-3.5 h-3.5" />
              New Email Campaign
            </button>
          </div>
        </div>

        {error && (
          <div className="text-sm px-4 py-3 rounded-lg border" style={{ backgroundColor: 'rgba(239,68,68,0.1)', borderColor: 'rgba(239,68,68,0.35)', color: 'var(--status-err)' }}>
            {error}
          </div>
        )}
        {notice && (
          <div className="text-sm px-4 py-3 rounded-lg border" style={{ backgroundColor: 'rgba(34,197,94,0.1)', borderColor: 'rgba(34,197,94,0.35)', color: 'var(--status-ok)' }}>
            {notice}
          </div>
        )}

        {loading ? (
          <div className="py-12 flex items-center justify-center gap-2 text-sm" style={{ color: 'var(--text-secondary)' }}>
            <Loader2 className="w-4 h-4 animate-spin" />
            Loading campaigns...
          </div>
        ) : campaigns.length === 0 ? (
          <div className="surface-panel rounded-xl p-12 text-center">
            <h2 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
              No campaigns created yet
            </h2>
            <p className="text-sm mt-1.5 max-w-md mx-auto mb-5" style={{ color: 'var(--text-secondary)' }}>
              Start a WhatsApp broadcast using Webglit multipart API or a rich-text Email campaign with inline CID images.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <button type="button" onClick={() => openComposer('whatsapp')} className="btn-secondary rounded-lg px-4 py-2 text-xs font-medium cursor-pointer">
                Compose WhatsApp
              </button>
              <button type="button" onClick={() => openComposer('email')} className="btn-primary rounded-lg px-4 py-2 text-xs font-medium cursor-pointer">
                Compose Email
              </button>
            </div>
          </div>
        ) : (
          <div className="surface-panel rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-xs text-left" style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-muted)' }}>
                    <th className="px-5 py-3 font-medium">Campaign</th>
                    <th className="px-4 py-3 font-medium">Channel</th>
                    <th className="px-4 py-3 font-medium">List</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium text-right">Progress</th>
                    <th className="px-4 py-3 font-medium text-right">Created</th>
                    <th className="px-4 py-3 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y" style={{ borderColor: 'var(--border-hairline)' }}>
                  {campaigns.map((c) => {
                    const pct = c.totalCount > 0 ? Math.round(((c.sentCount + c.failedCount) / c.totalCount) * 100) : 0;
                    return (
                      <tr key={c.id}>
                        <td className="px-5 py-3 font-medium" style={{ color: 'var(--text-primary)' }}>
                          {c.name}
                        </td>
                        <td className="px-4 py-3 capitalize" style={{ color: 'var(--text-secondary)' }}>
                          {c.channel}
                        </td>
                        <td className="px-4 py-3 text-xs" style={{ color: 'var(--text-secondary)' }}>
                          {c.contactListName}
                        </td>
                        <td className="px-4 py-3 capitalize font-medium text-xs" style={{ color: campaignStatusTone(c.status) }}>
                          {c.status}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-xs" style={{ color: 'var(--text-primary)' }}>
                          {c.sentCount} sent · {c.failedCount} failed ({pct}%)
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-xs whitespace-nowrap" style={{ color: 'var(--text-muted)' }}>
                          {formatDateTime(c.createdAt)}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedCampaignId(c.id);
                                setStatusFilter('all');
                                setPage(1);
                                setMode('detail');
                              }}
                              className="btn-secondary rounded-md px-3 py-1 text-xs font-medium cursor-pointer"
                            >
                              Track Rows
                            </button>
                            {confirmDeleteId === c.id ? (
                              <>
                                <button
                                  type="button"
                                  disabled={actionBusyId === c.id}
                                  onClick={() => handleDeleteCampaign(c.id, c.name)}
                                  className="rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer border"
                                  style={{
                                    color: 'var(--status-err)',
                                    borderColor: 'rgba(239,68,68,0.45)',
                                    backgroundColor: 'rgba(239,68,68,0.1)',
                                  }}
                                >
                                  Confirm
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="btn-secondary rounded-md px-2 py-1 text-xs cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(c.id)}
                                aria-label={`Delete campaign ${c.name}`}
                                className="p-1.5 rounded-md cursor-pointer hover:opacity-80"
                                style={{ color: 'var(--status-err)' }}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    );
  }

  // --- VIEW 2: WHATSAPP / EMAIL COMPOSER ---
  if (mode === 'compose') {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMode('list')}
              className="btn-secondary rounded-lg p-2 cursor-pointer"
              aria-label="Back to campaigns"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div>
              <h1 className="font-display text-xl font-semibold" style={{ color: 'var(--text-primary)' }}>
                {channel === 'whatsapp' ? 'WhatsApp Campaign Composer' : 'Email Campaign Composer'}
              </h1>
              <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                {channel === 'whatsapp'
                  ? 'Webglit multipart form-data · Random anti-ban delay · Row 1 live bubble preview'
                  : 'Rich text HTML editor · Inline CID image conversion · Sandboxed Row 1 email preview'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => openComposer('whatsapp')} className={channel === 'whatsapp' ? 'btn-primary rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer' : 'btn-secondary rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer'}>
              WhatsApp
            </button>
            <button type="button" onClick={() => openComposer('email')} className={channel === 'email' ? 'btn-primary rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer' : 'btn-secondary rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer'}>
              Email
            </button>
          </div>
        </div>

        {error && (
          <div className="text-sm px-4 py-3 rounded-lg border" style={{ backgroundColor: 'rgba(239,68,68,0.1)', borderColor: 'rgba(239,68,68,0.35)', color: 'var(--status-err)' }}>
            {error}
          </div>
        )}
        {notice && (
          <div className="text-sm px-4 py-3 rounded-lg border" style={{ backgroundColor: 'rgba(34,197,94,0.1)', borderColor: 'rgba(34,197,94,0.35)', color: 'var(--status-ok)' }}>
            {notice}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Form */}
          <div className="lg:col-span-7 surface-panel rounded-xl p-6 space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>Campaign Name</label>
                <input className="input-field w-full rounded-lg px-3 py-2 text-sm" value={name} onChange={(e) => setName(e.target.value)} />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>Contact List</label>
                <select className="input-field w-full rounded-lg px-3 py-2 text-sm" value={contactListId} onChange={(e) => setContactListId(Number(e.target.value))}>
                  {lists.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name} ({l.contactCount})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
                  {channel === 'whatsapp' ? 'Phone / Number Field' : 'Email Field'}
                </label>
                <select className="input-field w-full rounded-lg px-3 py-2 text-sm" value={recipientField} onChange={(e) => setRecipientField(e.target.value)}>
                  {availableColumns.map((col) => (
                    <option key={col} value={col}>{col}</option>
                  ))}
                </select>
              </div>
              {channel === 'email' && (
                <div>
                  <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>Sender Name (Optional)</label>
                  <input className="input-field w-full rounded-lg px-3 py-2 text-sm" value={senderName} onChange={(e) => setSenderName(e.target.value)} />
                </div>
              )}
              {channel === 'whatsapp' && (
                <div>
                  <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>Schedule Start (Optional)</label>
                  <input type="datetime-local" className="input-field w-full rounded-lg px-3 py-2 text-sm" value={scheduledAt} onChange={(e) => setScheduledAt(e.target.value)} />
                </div>
              )}
            </div>

            {channel === 'email' && (
              <div>
                <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>Email Subject (supports merge tags)</label>
                <input className="input-field w-full rounded-lg px-3 py-2 text-sm" value={subject} onChange={(e) => setSubject(e.target.value)} />
              </div>
            )}

            {/* Message Body / Rich Text HTML Editor */}
            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
                {channel === 'whatsapp' ? 'Message Template (use {{Name}} or {City})' : 'Rich Text Email Body'}
              </label>

              {channel === 'whatsapp' ? (
                <textarea
                  rows={6}
                  className="input-field w-full rounded-lg p-3 text-sm leading-relaxed"
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder="Hi {{Name}}, welcome to..."
                />
              ) : (
                <div className="rounded-lg border overflow-hidden" style={{ borderColor: 'var(--border-strong)' }}>
                  <div className="px-2 py-1.5 border-b flex flex-wrap items-center gap-1" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-hairline)' }}>
                    <button type="button" onClick={() => execEditorCmd('bold')} title="Bold" className="p-1.5 rounded hover:opacity-80 cursor-pointer" style={{ color: 'var(--text-primary)' }}><Bold className="w-3.5 h-3.5" /></button>
                    <button type="button" onClick={() => execEditorCmd('italic')} title="Italic" className="p-1.5 rounded hover:opacity-80 cursor-pointer" style={{ color: 'var(--text-primary)' }}><Italic className="w-3.5 h-3.5" /></button>
                    <button type="button" onClick={() => execEditorCmd('underline')} title="Underline" className="p-1.5 rounded hover:opacity-80 cursor-pointer" style={{ color: 'var(--text-primary)' }}><Underline className="w-3.5 h-3.5" /></button>
                    <button type="button" onClick={() => execEditorCmd('insertUnorderedList')} title="Bullet List" className="p-1.5 rounded hover:opacity-80 cursor-pointer" style={{ color: 'var(--text-primary)' }}><List className="w-3.5 h-3.5" /></button>
                    <button
                      type="button"
                      onClick={() => setShowLinkInput((v) => !v)}
                      title="Insert Link"
                      className="p-1.5 rounded hover:opacity-80 cursor-pointer"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      <Link2 className="w-3.5 h-3.5" />
                    </button>
                    <input
                      type="color"
                      aria-label="Text color"
                      onChange={(e) => execEditorCmd('foreColor', e.target.value)}
                      className="w-6 h-6 rounded border-0 bg-transparent cursor-pointer"
                    />
                    <label className="px-2 py-1 text-xs font-medium inline-flex items-center gap-1 rounded cursor-pointer ml-auto" style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-primary)' }}>
                      <ImagePlus className="w-3.5 h-3.5" />
                      Inline Image (CID)
                      <input type="file" accept="image/*" className="hidden" onChange={(e) => handleInsertInlineImage(e.target.files?.[0])} />
                    </label>
                  </div>
                  {showLinkInput && (
                    <div className="px-3 py-2 border-b flex items-center gap-2" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-hairline)' }}>
                      <input
                        type="url"
                        value={linkUrl}
                        onChange={(e) => setLinkUrl(e.target.value)}
                        placeholder="https://example.com"
                        className="input-field flex-1 rounded px-2.5 py-1 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (/^https?:\/\//i.test(linkUrl.trim())) {
                            execEditorCmd('createLink', linkUrl.trim());
                          }
                          setShowLinkInput(false);
                        }}
                        className="btn-primary rounded px-2.5 py-1 text-xs font-medium cursor-pointer"
                      >
                        Insert
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowLinkInput(false)}
                        className="btn-secondary rounded px-2 py-1 text-xs cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                  <div
                    ref={editorRef}
                    contentEditable
                    suppressContentEditableWarning
                    onInput={(e) => setBody((e.target as HTMLDivElement).innerHTML)}
                    className="min-h-[190px] p-4 text-sm focus:outline-none leading-relaxed"
                    style={{ backgroundColor: 'var(--bg-canvas)', color: 'var(--text-primary)' }}
                  />
                </div>
              )}
            </div>

            {/* Merge Tag 2-column Auto-Mapping UI */}
            <div className="pt-3 border-t space-y-3" style={{ borderColor: 'var(--border-hairline)' }}>
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                  Merge Tag Mapping ({detectedTags.length} detected)
                </h3>
                <button
                  type="button"
                  onClick={() =>
                    setCustomMapPairs((prev) => [
                      ...prev,
                      { tag: '', column: availableColumns[0] || '' },
                    ])
                  }
                  className="text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                  style={{ color: 'var(--accent)' }}
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Mapping
                </button>
              </div>
              <div className="space-y-2">
                {detectedTags.map((tag) => (
                  <div key={tag} className="grid grid-cols-2 gap-3 items-center">
                    <span className="font-mono text-xs px-3 py-2 rounded-lg border" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-hairline)', color: 'var(--text-primary)' }}>
                      {`{{${tag}}}`}
                    </span>
                    <select
                      className="input-field rounded-lg px-3 py-2 text-xs"
                      value={mergeTagMap[tag] || ''}
                      onChange={(e) => setMergeTagMap((prev) => ({ ...prev, [tag]: e.target.value }))}
                    >
                      {availableColumns.map((col) => (
                        <option key={col} value={col}>{col}</option>
                      ))}
                    </select>
                  </div>
                ))}
                {customMapPairs.map((pair, idx) => (
                  <div key={idx} className="grid grid-cols-[1fr_1fr_auto] gap-2 items-center">
                    <input
                      className="input-field rounded-lg px-3 py-2 text-xs font-mono"
                      placeholder="CustomTag"
                      value={pair.tag}
                      onChange={(e) =>
                        setCustomMapPairs((prev) =>
                          prev.map((p, i) => (i === idx ? { ...p, tag: e.target.value } : p)),
                        )
                      }
                    />
                    <select
                      className="input-field rounded-lg px-3 py-2 text-xs"
                      value={pair.column}
                      onChange={(e) =>
                        setCustomMapPairs((prev) =>
                          prev.map((p, i) => (i === idx ? { ...p, column: e.target.value } : p)),
                        )
                      }
                    >
                      {availableColumns.map((col) => (
                        <option key={col} value={col}>{col}</option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => setCustomMapPairs((prev) => prev.filter((_, i) => i !== idx))}
                      className="p-1.5 cursor-pointer"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* File Attachments */}
            <div className="pt-3 border-t space-y-2.5" style={{ borderColor: 'var(--border-hairline)' }}>
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                  Attachments (original extension preserved)
                </span>
                <label className="btn-secondary rounded-lg px-3 py-1.5 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  Upload Files
                  <input type="file" multiple className="hidden" onChange={(e) => handleUploadAttachments(e.target.files)} />
                </label>
              </div>
              {attachments.length > 0 && (
                <div className="space-y-1.5">
                  {attachments.map((att) => (
                    <div key={att.id} className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs border" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-hairline)' }}>
                      <span className="inline-flex items-center gap-2 truncate" style={{ color: 'var(--text-primary)' }}>
                        <Paperclip className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{att.originalName}</span>
                        <span className="font-mono" style={{ color: 'var(--text-muted)' }}>({formatBytes(att.sizeBytes)})</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => setAttachments((prev) => prev.filter((a) => a.id !== att.id))}
                        className="p-1 cursor-pointer"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Interval Break & Delay Controls */}
            <div className="pt-3 border-t grid grid-cols-2 sm:grid-cols-4 gap-3" style={{ borderColor: 'var(--border-hairline)' }}>
              <div>
                <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>Pause After (msgs)</label>
                <input type="number" min={0} className="input-field w-full rounded-lg px-3 py-2 text-xs font-mono tabular-nums" value={intervalCount} onChange={(e) => setIntervalCount(Number(e.target.value))} />
              </div>
              <div>
                <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>Break (minutes)</label>
                <input type="number" min={0} className="input-field w-full rounded-lg px-3 py-2 text-xs font-mono tabular-nums" value={intervalBreakMinutes} onChange={(e) => setIntervalBreakMinutes(Number(e.target.value))} />
              </div>
              {channel === 'whatsapp' ? (
                <>
                  <div>
                    <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>Min Gap (sec)</label>
                    <input type="number" min={1} className="input-field w-full rounded-lg px-3 py-2 text-xs font-mono tabular-nums" value={minDelaySeconds} onChange={(e) => setMinDelaySeconds(Number(e.target.value))} />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>Max Gap (sec)</label>
                    <input type="number" min={minDelaySeconds} className="input-field w-full rounded-lg px-3 py-2 text-xs font-mono tabular-nums" value={maxDelaySeconds} onChange={(e) => setMaxDelaySeconds(Number(e.target.value))} />
                  </div>
                </>
              ) : (
                <div className="col-span-2">
                  <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>Schedule Start (Optional)</label>
                  <input type="datetime-local" className="input-field w-full rounded-lg px-3 py-2 text-xs" value={scheduledAt} onChange={(e) => setScheduledAt(e.target.value)} />
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t" style={{ borderColor: 'var(--border-hairline)' }}>
              <button type="button" disabled={submitting} onClick={() => handleLaunchCampaign(false)} className="btn-secondary rounded-lg px-4 py-2 text-xs font-medium cursor-pointer">
                Save as Draft
              </button>
              <button type="button" disabled={submitting} onClick={() => handleLaunchCampaign(true)} className="btn-primary rounded-lg px-5 py-2 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer">
                {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {scheduledAt ? 'Schedule Campaign' : 'Queue & Launch Now'}
              </button>
            </div>
          </div>

          {/* Live Row 1 Preview */}
          <div className="lg:col-span-5 surface-panel rounded-xl p-5 lg:sticky lg:top-6 space-y-3 min-w-0">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                Live Preview (Row 1)
              </h3>
              <span className="text-xs font-mono" style={{ color: 'var(--text-muted)' }}>
                {row1 ? row1.name || row1.email || row1.phone : 'No sample row'}
              </span>
            </div>

            {channel === 'whatsapp' ? (
              <div className="rounded-xl p-4 bg-[#0b141a] border border-slate-800 space-y-2">
                <div className="text-[11px] text-slate-400 flex items-center justify-between pb-2 border-b border-slate-800/80">
                  <span>{row1?.phone || '+919820112201'}</span>
                  <span>Webglit Preview</span>
                </div>
                <div className="bg-[#005c4b] text-[#e9edef] rounded-lg rounded-tr-none p-3 max-w-[92%] ml-auto space-y-2 shadow-sm">
                  {attachments.map((att) =>
                    ['.jpg', '.jpeg', '.png', '.gif', '.webp'].includes(att.extension) ? (
                      <img
                        key={att.id}
                        src={att.publicUrl}
                        alt={att.originalName}
                        referrerPolicy="no-referrer"
                        className="w-full h-36 object-cover rounded-md"
                      />
                    ) : (
                      <div key={att.id} className="bg-black/20 rounded-md px-2.5 py-2 text-xs flex items-center gap-2">
                        <Paperclip className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{att.originalName}</span>
                      </div>
                    ),
                  )}
                  <p className="text-xs whitespace-pre-wrap leading-relaxed">
                    {previewBody || 'Your WhatsApp message will appear here...'}
                  </p>
                  <p className="text-[10px] text-emerald-100/70 text-right font-mono">12:00</p>
                </div>
              </div>
            ) : (
              <div className="rounded-xl border overflow-hidden bg-white text-slate-900" style={{ borderColor: 'var(--border-strong)' }}>
                <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 space-y-1 text-xs">
                  <div><span className="text-slate-500">From:</span> <span className="font-medium">{senderName || companyName}</span></div>
                  <div><span className="text-slate-500">To:</span> <span className="font-mono">{row1?.email || 'recipient@example.com'}</span></div>
                  <div><span className="text-slate-500">Subject:</span> <span className="font-semibold">{previewSubject}</span></div>
                </div>
                <iframe
                  title="Email Row 1 Preview"
                  sandbox=""
                  srcDoc={`<!doctype html><html><body style="font-family:system-ui,-apple-system,sans-serif;font-size:13px;line-height:1.55;color:#1e293b;margin:16px;">${sanitizePreviewHtml(previewBody) || '<p style="color:#64748b;">Your email message preview will appear here...</p>'}</body></html>`}
                  className="block w-full h-72 min-h-[280px] border-0 bg-white"
                />
                {attachments.length > 0 && (
                  <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 text-xs text-slate-600 flex flex-wrap gap-3">
                    {attachments.map((att) => (
                      <span key={att.id} className="inline-flex items-center gap-1">
                        <Paperclip className="w-3 h-3" />
                        {att.originalName}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // --- VIEW 3: LINE-BY-LINE QUEUE TRACKER ---
  const c = detailCampaign;
  const pct = c && c.totalCount > 0 ? Math.round(((c.sentCount + c.failedCount) / c.totalCount) * 100) : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => {
              setMode('list');
              loadBase().catch(() => {});
            }}
            className="btn-secondary rounded-lg p-2 cursor-pointer"
            aria-label="Back to campaigns"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <h1 className="font-display text-xl font-semibold" style={{ color: 'var(--text-primary)' }}>
              {c?.name || 'Loading campaign...'}
            </h1>
            {c && (
              <p className="text-xs mt-0.5 capitalize" style={{ color: 'var(--text-secondary)' }}>
                {c.channel} · {c.contactListName} · Status:{' '}
                <strong style={{ color: campaignStatusTone(c.status) }}>{c.status}</strong>
              </p>
            )}
          </div>
        </div>

        {c && (
          <div className="flex flex-wrap items-center gap-2">
            {c.status === 'draft' && (
              <button type="button" onClick={() => handleControl('start')} className="btn-primary rounded-lg px-3.5 py-2 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer">
                <Play className="w-3.5 h-3.5" />
                Start Campaign
              </button>
            )}
            {(c.status === 'running' || c.status === 'scheduled') && (
              <button type="button" onClick={() => handleControl('pause')} className="btn-secondary rounded-lg px-3.5 py-2 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer">
                <Pause className="w-3.5 h-3.5" />
                Pause
              </button>
            )}
            {(c.status === 'paused' || c.status === 'stopped') && (
              <button type="button" onClick={() => handleControl('resume')} className="btn-primary rounded-lg px-3.5 py-2 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer">
                <Play className="w-3.5 h-3.5" />
                Resume
              </button>
            )}
            {(c.status === 'running' || c.status === 'paused' || c.status === 'scheduled') && (
              <button type="button" onClick={() => handleControl('stop')} className="btn-secondary rounded-lg px-3.5 py-2 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer" style={{ color: 'var(--status-err)' }}>
                <Square className="w-3.5 h-3.5" />
                Stop
              </button>
            )}
            <button
              type="button"
              disabled={c.failedCount === 0}
              onClick={() => handleControl('retry-failed')}
              className="btn-secondary rounded-lg px-3.5 py-2 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Retry All Failed ({c.failedCount})
            </button>
            <button
              type="button"
              onClick={() => {
                const slug = c.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || `campaign-${c.id}`;
                apiDownloadFile(`/api/campaigns/${c.id}/export-csv`, `${slug}-delivery-report.csv`).catch(
                  (err) => setError(err instanceof Error ? err.message : 'Export failed.'),
                );
              }}
              className="btn-secondary rounded-lg px-3.5 py-2 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
          </div>
        )}
      </div>

      {error && (
        <div className="text-sm px-4 py-3 rounded-lg border" style={{ backgroundColor: 'rgba(239,68,68,0.1)', borderColor: 'rgba(239,68,68,0.35)', color: 'var(--status-err)' }}>
          {error}
        </div>
      )}
      {notice && (
        <div className="text-sm px-4 py-3 rounded-lg border" style={{ backgroundColor: 'rgba(34,197,94,0.1)', borderColor: 'rgba(34,197,94,0.35)', color: 'var(--status-ok)' }}>
          {notice}
        </div>
      )}

      {c && (
        <>
          {/* Summary Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
            {[
              { label: 'Total', val: c.totalCount, tone: 'var(--text-primary)' },
              { label: 'Queued', val: c.queuedCount + c.retryingCount + c.processingCount, tone: 'var(--status-info)' },
              { label: 'Sent', val: c.sentCount, tone: 'var(--status-ok)' },
              { label: 'Failed', val: c.failedCount, tone: 'var(--status-err)' },
              { label: 'Progress', val: `${pct}%`, tone: 'var(--accent)' },
              { label: 'Started At', val: formatDateTime(c.startedAt), tone: 'var(--text-secondary)', small: true },
              { label: 'Next Resume', val: formatDateTime(c.nextResumeAt), tone: 'var(--text-secondary)', small: true },
            ].map((card) => (
              <div key={card.label} className="surface-panel rounded-xl p-4">
                <p className="text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
                  {card.label}
                </p>
                <p
                  className={`font-mono font-semibold tabular-nums mt-1 ${card.small ? 'text-xs' : 'text-xl'}`}
                  style={{ color: card.tone }}
                >
                  {card.val}
                </p>
              </div>
            ))}
          </div>

          <div className="h-2 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--bg-subtle)' }}>
            <div className="h-full transition-all duration-300" style={{ width: `${pct}%`, backgroundColor: 'var(--accent)' }} />
          </div>
        </>
      )}

      {/* Filter Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg border" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}>
          {['all', 'queued', 'processing', 'sent', 'failed', 'retrying'].map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => {
                setStatusFilter(st);
                setPage(1);
              }}
              className="px-3 py-1 text-xs font-medium capitalize rounded-md cursor-pointer"
              style={{
                backgroundColor: statusFilter === st ? 'var(--accent)' : 'transparent',
                color: statusFilter === st ? 'var(--accent-fg)' : 'var(--text-secondary)',
              }}
            >
              {st}
            </button>
          ))}
        </div>
        <input
          type="search"
          placeholder="Filter recipient or error..."
          className="input-field rounded-lg px-3 py-1.5 text-xs w-60"
          value={searchFilter}
          onChange={(e) => {
            setSearchFilter(e.target.value);
            setPage(1);
          }}
        />
      </div>

      {/* Line-by-line Recipients Table */}
      <div className="surface-panel rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b text-left" style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-muted)' }}>
                <th className="px-4 py-3 font-medium">Row</th>
                <th className="px-4 py-3 font-medium">Recipient</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">HTTP</th>
                <th className="px-4 py-3 font-medium">Response / Error</th>
                <th className="px-4 py-3 font-medium text-right">Attempts</th>
                <th className="px-4 py-3 font-medium text-right">Sent At</th>
                <th className="px-4 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y" style={{ borderColor: 'var(--border-hairline)' }}>
              {paginatedRows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center" style={{ color: 'var(--text-muted)' }}>
                    No matching recipient rows.
                  </td>
                </tr>
              ) : (
                paginatedRows.map((row) => (
                  <tr key={row.id}>
                    <td className="px-4 py-2.5 font-mono tabular-nums" style={{ color: 'var(--text-muted)' }}>
                      #{row.rowNumber}
                    </td>
                    <td className="px-4 py-2.5">
                      <p className="font-mono font-medium" style={{ color: 'var(--text-primary)' }}>
                        {row.recipient || '—'}
                      </p>
                      <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                        {row.contactName}
                      </p>
                    </td>
                    <td className="px-4 py-2.5 capitalize font-medium" style={{ color: recipientStatusTone(row.status) }}>
                      {row.status}
                    </td>
                    <td className="px-4 py-2.5 font-mono tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                      {row.httpCode ?? '—'}
                    </td>
                    <td className="px-4 py-2.5 max-w-[260px]">
                      <button
                        type="button"
                        onClick={() => setModalRow(row)}
                        className="text-left truncate block max-w-full cursor-pointer hover:underline font-mono"
                        style={{ color: row.errorMessage ? 'var(--status-err)' : 'var(--text-secondary)' }}
                      >
                        {row.errorMessage || row.apiResponse || 'Pending dispatch'}
                      </button>
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                      {row.attempts}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono whitespace-nowrap" style={{ color: 'var(--text-muted)' }}>
                      {formatDateTime(row.sentAt)}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <button
                        type="button"
                        disabled={actionBusyId === row.id}
                        onClick={() => handleResendRow(row.id)}
                        className="btn-secondary rounded-md px-2.5 py-1 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                      >
                        {actionBusyId === row.id ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <RefreshCw className="w-3 h-3" />
                        )}
                        Resend
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {totalPages > 1 && (
          <div className="px-4 py-3 border-t flex items-center justify-between text-xs" style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-secondary)' }}>
            <span className="font-mono tabular-nums">
              Page {page} of {totalPages} ({recipients.length} rows)
            </span>
            <div className="flex items-center gap-2">
              <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="btn-secondary rounded px-2.5 py-1 cursor-pointer disabled:opacity-40">
                Previous
              </button>
              <button type="button" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)} className="btn-secondary rounded px-2.5 py-1 cursor-pointer disabled:opacity-40">
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Response Payload Modal */}
      {modalRow && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4" onClick={() => setModalRow(null)}>
          <div className="surface-panel rounded-xl max-w-2xl w-full p-6 space-y-4 max-h-[85vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                Row #{modalRow.rowNumber} Payload · {modalRow.recipient}
              </h3>
              <button type="button" onClick={() => setModalRow(null)} className="p-1 cursor-pointer" style={{ color: 'var(--text-muted)' }}>
                <X className="w-4 h-4" />
              </button>
            </div>
            {modalRow.errorMessage && (
              <div className="text-xs p-3 rounded-lg border" style={{ backgroundColor: 'rgba(239,68,68,0.1)', borderColor: 'rgba(239,68,68,0.3)', color: 'var(--status-err)' }}>
                {modalRow.errorMessage}
              </div>
            )}
            <div>
              <p className="text-[11px] font-medium mb-1" style={{ color: 'var(--text-muted)' }}>API Response</p>
              <pre className="p-3 rounded-lg text-xs overflow-x-auto border" style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)', color: 'var(--text-primary)' }}>
                {modalRow.apiResponse || 'No response recorded yet.'}
              </pre>
            </div>
            <div>
              <p className="text-[11px] font-medium mb-1" style={{ color: 'var(--text-muted)' }}>Rendered Message</p>
              <pre className="p-3 rounded-lg text-xs whitespace-pre-wrap border" style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)', color: 'var(--text-secondary)' }}>
                {modalRow.renderedBody}
              </pre>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function campaignStatusTone(status: Campaign['status']): string {
  if (status === 'completed') return 'var(--status-ok)';
  if (status === 'running') return 'var(--status-info)';
  if (status === 'paused' || status === 'scheduled') return 'var(--status-warn)';
  if (status === 'stopped') return 'var(--status-err)';
  return 'var(--text-secondary)';
}

function recipientStatusTone(status: CampaignRecipient['status']): string {
  if (status === 'sent') return 'var(--status-ok)';
  if (status === 'failed') return 'var(--status-err)';
  if (status === 'processing' || status === 'retrying') return 'var(--status-warn)';
  return 'var(--status-info)';
}

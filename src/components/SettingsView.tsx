import { useEffect, useState } from 'react';
import { CheckCircle2, Download, Loader2, Send, ShieldCheck, Trash2, Upload, UserPlus, Users } from 'lucide-react';
import { apiDownloadFile, apiRequest } from '../lib/api.ts';
import { fileToBase64 } from '../lib/mergeTags.ts';
import { TIMEZONES } from '../lib/themes.ts';
import type {
  AppearanceSettings,
  CompanySettings,
  EmailProviderPublic,
  LoginStyleId,
  NavStyleId,
  SystemConfigPublic,
  SystemHealthInfo,
  ThemeId,
  UserProfile,
  UserRole,
  WhatsAppProviderPublic,
} from '../shared/types.ts';
import { LoginStylePicker, NavStylePicker, ThemePicker } from './AppearancePickers.tsx';

interface SettingsViewProps {
  user: UserProfile;
  onSettingsUpdated: (company: CompanySettings, appearance: AppearanceSettings) => void;
}

type SettingsTab = 'appearance' | 'whatsapp' | 'email' | 'team' | 'system';

export function SettingsView({ user, onSettingsUpdated }: SettingsViewProps) {
  const [tab, setTab] = useState<SettingsTab>('appearance');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  // Appearance
  const [company, setCompany] = useState<CompanySettings>({
    companyName: '',
    logoUrl: '',
    tagline: '',
    supportEmail: '',
    websiteUrl: '',
    timezone: 'UTC',
  });
  const [appearance, setAppearance] = useState<AppearanceSettings>({
    theme: 'midnight-dark',
    loginStyle: 'split-screen',
    navStyle: 'left-collapsible',
  });
  const [system, setSystem] = useState<SystemConfigPublic | null>(null);

  // WhatsApp (Webglit)
  const [waProvider, setWaProvider] = useState<WhatsAppProviderPublic | null>(null);
  const [waEndpoint, setWaEndpoint] = useState('https://api.webglit.com/api/create-message');
  const [waAppKey, setWaAppKey] = useState('');
  const [waAuthKey, setWaAuthKey] = useState('');
  const [waMode, setWaMode] = useState<'live' | 'sandbox'>('sandbox');
  const [waTestTo, setWaTestTo] = useState('');
  const [waTestMsg, setWaTestMsg] = useState('');
  const [waTestFile, setWaTestFile] = useState('');

  // Email Providers (8 pre-seeded, single active)
  const [emailProviders, setEmailProviders] = useState<EmailProviderPublic[]>([]);
  const [editingProviderId, setEditingProviderId] = useState<number | null>(null);
  const [draftConfig, setDraftConfig] = useState<Record<string, string>>({});
  const [draftFromAddr, setDraftFromAddr] = useState('');
  const [draftFromName, setDraftFromName] = useState('');
  const [draftMode, setDraftMode] = useState<'live' | 'sandbox'>('sandbox');
  const [testEmailAddr, setTestEmailAddr] = useState('');

  // Team & System Health (Super Admin)
  const [teamUsers, setTeamUsers] = useState<UserProfile[]>([]);
  const [health, setHealth] = useState<SystemHealthInfo | null>(null);
  const [newUserName, setNewUserName] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserPassword, setNewUserPassword] = useState('');
  const [newUserRole, setNewUserRole] = useState<UserRole>('staff');

  const isAdmin = user.role === 'super_admin';

  const loadAdminExtras = async () => {
    if (!isAdmin) return;
    const [uRes, hRes] = await Promise.all([
      apiRequest<{ users: UserProfile[] }>('/api/users'),
      apiRequest<SystemHealthInfo>('/api/system/health'),
    ]);
    setTeamUsers(uRes.users);
    setHealth(hRes);
  };

  const loadSettings = async () => {
    const res = await apiRequest<{
      company: CompanySettings;
      appearance: AppearanceSettings;
      system: SystemConfigPublic;
      whatsappProviders: WhatsAppProviderPublic[];
      emailProviders: EmailProviderPublic[];
    }>('/api/settings');

    setCompany(res.company);
    setAppearance(res.appearance);
    setSystem(res.system);
    const wa = res.whatsappProviders[0] ?? null;
    setWaProvider(wa);
    if (wa) {
      setWaEndpoint(wa.endpointUrl);
      setWaAppKey(wa.appKeyMasked);
      setWaAuthKey(wa.authKeyMasked);
      setWaMode(wa.deliveryMode);
    }
    setEmailProviders(res.emailProviders);
    const activeEp = res.emailProviders.find((p) => p.isActive) ?? res.emailProviders[0];
    if (activeEp && editingProviderId === null) {
      selectEmailProvider(activeEp);
    }
    await loadAdminExtras();
  };

  const selectEmailProvider = (p: EmailProviderPublic) => {
    setEditingProviderId(p.id);
    setDraftConfig({ ...p.config });
    setDraftFromAddr(p.fromAddress);
    setDraftFromName(p.fromName);
    setDraftMode(p.deliveryMode);
  };

  useEffect(() => {
    setLoading(true);
    loadSettings()
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load settings.'))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const flash = (msg: string, isErr = false) => {
    if (isErr) {
      setError(msg);
      setNotice('');
    } else {
      setNotice(msg);
      setError('');
    }
  };

  const handleSaveAppearance = async () => {
    setSaving(true);
    try {
      const res = await apiRequest<{
        company: CompanySettings;
        appearance: AppearanceSettings;
      }>('/api/settings/appearance', {
        method: 'PUT',
        body: JSON.stringify({ ...company, ...appearance }),
      });
      setCompany(res.company);
      setAppearance(res.appearance);
      onSettingsUpdated(res.company, res.appearance);
      flash('Appearance and company branding saved and applied globally.');
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Failed to save appearance.', true);
    } finally {
      setSaving(false);
    }
  };

  const handleLogoUpload = async (file: File | undefined) => {
    if (!file) return;
    try {
      const base64Data = await fileToBase64(file);
      const res = await apiRequest<{ logoUrl: string }>('/api/branding/logo', {
        method: 'POST',
        body: JSON.stringify({ filename: file.name, base64Data }),
      });
      setCompany((prev) => ({ ...prev, logoUrl: res.logoUrl }));
      flash('Logo uploaded. Click Save Appearance to apply.');
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Logo upload failed.', true);
    }
  };

  const handleSaveWa = async () => {
    if (!waProvider) return;
    setSaving(true);
    try {
      const res = await apiRequest<{ provider: WhatsAppProviderPublic }>(
        `/api/settings/whatsapp/${waProvider.id}`,
        {
          method: 'PUT',
          body: JSON.stringify({
            endpointUrl: waEndpoint,
            appKey: waAppKey,
            authKey: waAuthKey,
            deliveryMode: waMode,
          }),
        },
      );
      setWaProvider(res.provider);
      setWaAppKey(res.provider.appKeyMasked);
      setWaAuthKey(res.provider.authKeyMasked);
      flash('Webglit WhatsApp API settings saved.');
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Failed to update WhatsApp settings.', true);
    } finally {
      setSaving(false);
    }
  };

  const handleTestWa = async () => {
    if (!waProvider) return;
    setSaving(true);
    try {
      const res = await apiRequest<{
        ok: boolean;
        httpCode: number;
        apiResponse: string;
        errorMessage: string;
        mode: string;
      }>(`/api/settings/whatsapp/${waProvider.id}/test`, {
        method: 'POST',
        body: JSON.stringify({ to: waTestTo, message: waTestMsg, fileUrl: waTestFile }),
      });
      if (res.ok) {
        flash(`WhatsApp test succeeded (HTTP ${res.httpCode} · ${res.mode}).`);
      } else {
        flash(`WhatsApp test failed (HTTP ${res.httpCode}): ${res.errorMessage}`, true);
      }
    } catch (err) {
      flash(err instanceof Error ? err.message : 'WhatsApp test failed.', true);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveEmailProvider = async (p: EmailProviderPublic) => {
    setSaving(true);
    try {
      const res = await apiRequest<{ provider: EmailProviderPublic }>(
        `/api/settings/email/${p.id}`,
        {
          method: 'PUT',
          body: JSON.stringify({
            fromAddress: draftFromAddr,
            fromName: draftFromName,
            deliveryMode: draftMode,
            config: draftConfig,
          }),
        },
      );
      setEmailProviders((prev) => prev.map((item) => (item.id === p.id ? res.provider : item)));
      selectEmailProvider(res.provider);
      flash(`${res.provider.name} credentials saved.`);
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Could not save provider credentials.', true);
    } finally {
      setSaving(false);
    }
  };

  const handleActivateProvider = async (id: number) => {
    setSaving(true);
    try {
      const res = await apiRequest<{ emailProviders: EmailProviderPublic[] }>(
        `/api/settings/email/${id}/activate`,
        { method: 'POST' },
      );
      setEmailProviders(res.emailProviders);
      const activated = res.emailProviders.find((p) => p.id === id);
      if (activated) selectEmailProvider(activated);
      flash(`Activated ${activated?.name || 'provider'}. All other email providers deactivated.`);
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Could not switch active provider.', true);
    } finally {
      setSaving(false);
    }
  };

  const handleTestEmailProvider = async (p: EmailProviderPublic) => {
    if (!testEmailAddr.trim()) {
      flash('Enter a destination email address first.', true);
      return;
    }
    setSaving(true);
    try {
      const res = await apiRequest<{
        ok: boolean;
        httpCode: number;
        errorMessage: string;
        mode: string;
      }>(`/api/settings/email/${p.id}/test`, {
        method: 'POST',
        body: JSON.stringify({ to: testEmailAddr }),
      });
      if (res.ok) {
        flash(`Test email accepted via ${p.name} (HTTP ${res.httpCode} · ${res.mode}).`);
      } else {
        flash(`Test email failed (${p.name}): ${res.errorMessage}`, true);
      }
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Email test failed.', true);
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="py-16 flex items-center justify-center gap-2 text-sm" style={{ color: 'var(--text-secondary)' }}>
        <Loader2 className="w-4 h-4 animate-spin" />
        Loading settings...
      </div>
    );
  }

  const editingProvider = emailProviders.find((p) => p.id === editingProviderId) ?? emailProviders[0];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight" style={{ color: 'var(--text-primary)' }}>
          Settings
        </h1>
        <p className="text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
          Manage branding, layout themes, Webglit WhatsApp credentials, and multi-provider email routing.
        </p>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg border w-fit" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}>
        {(
          [
            { id: 'appearance', label: 'Appearance' },
            { id: 'whatsapp', label: 'API · WhatsApp (Webglit)' },
            { id: 'email', label: 'API · Email (8 Providers)' },
            ...(isAdmin
              ? [
                  { id: 'team' as SettingsTab, label: 'Team' },
                  { id: 'system' as SettingsTab, label: 'System & Security' },
                ]
              : []),
          ] as Array<{ id: SettingsTab; label: string }>
        ).map((item) => {
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id);
                setError('');
                setNotice('');
                if (item.id === 'team' || item.id === 'system') {
                  loadAdminExtras().catch(() => {});
                }
              }}
              className="px-3.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer transition-colors"
              style={{
                backgroundColor: active ? 'var(--accent)' : 'transparent',
                color: active ? 'var(--accent-fg)' : 'var(--text-secondary)',
              }}
            >
              {item.label}
            </button>
          );
        })}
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

      {/* TAB 1: Appearance */}
      {tab === 'appearance' && (
        <div className="surface-panel rounded-xl p-6 space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>Company Name</label>
              <input
                disabled={!isAdmin}
                className="input-field w-full rounded-lg px-3.5 py-2 text-sm"
                value={company.companyName}
                onChange={(e) => setCompany((p) => ({ ...p, companyName: e.target.value }))}
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>Timezone</label>
              <select
                disabled={!isAdmin}
                className="input-field w-full rounded-lg px-3 py-2 text-sm"
                value={company.timezone}
                onChange={(e) => setCompany((p) => ({ ...p, timezone: e.target.value }))}
              >
                {TIMEZONES.map((tz) => (
                  <option key={tz} value={tz}>{tz}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>Tagline</label>
              <input
                disabled={!isAdmin}
                className="input-field w-full rounded-lg px-3.5 py-2 text-sm"
                value={company.tagline}
                onChange={(e) => setCompany((p) => ({ ...p, tagline: e.target.value }))}
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>Support Email</label>
              <input
                disabled={!isAdmin}
                className="input-field w-full rounded-lg px-3.5 py-2 text-sm"
                value={company.supportEmail}
                onChange={(e) => setCompany((p) => ({ ...p, supportEmail: e.target.value }))}
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>Website URL</label>
              <input
                disabled={!isAdmin}
                className="input-field w-full rounded-lg px-3.5 py-2 text-sm"
                value={company.websiteUrl}
                onChange={(e) => setCompany((p) => ({ ...p, websiteUrl: e.target.value }))}
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>Company Logo</label>
              <div className="flex items-center gap-3">
                {company.logoUrl && (
                  <img src={company.logoUrl} alt="Logo" referrerPolicy="no-referrer" className="w-9 h-9 rounded-lg object-cover border" />
                )}
                {isAdmin && (
                  <label className="btn-secondary rounded-lg px-3 py-2 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    Replace Logo
                    <input type="file" accept="image/*" className="hidden" onChange={(e) => handleLogoUpload(e.target.files?.[0])} />
                  </label>
                )}
              </div>
            </div>
          </div>

          <div className="pt-4 border-t space-y-5" style={{ borderColor: 'var(--border-hairline)' }}>
            <div>
              <h3 className="text-sm font-medium mb-2.5" style={{ color: 'var(--text-primary)' }}>Color Theme</h3>
              <ThemePicker
                value={appearance.theme}
                onChange={(t: ThemeId) => {
                  const next = { ...appearance, theme: t };
                  setAppearance(next);
                  document.documentElement.setAttribute('data-theme', t);
                }}
              />
            </div>
            <div>
              <h3 className="text-sm font-medium mb-2.5" style={{ color: 'var(--text-primary)' }}>Login Page Style</h3>
              <LoginStylePicker
                value={appearance.loginStyle}
                onChange={(l: LoginStyleId) => setAppearance((p) => ({ ...p, loginStyle: l }))}
              />
            </div>
            <div>
              <h3 className="text-sm font-medium mb-2.5" style={{ color: 'var(--text-primary)' }}>Menu / Navigation Style</h3>
              <NavStylePicker
                value={appearance.navStyle}
                onChange={(n: NavStyleId) => setAppearance((p) => ({ ...p, navStyle: n }))}
              />
            </div>
          </div>

          {system && (
            <div className="pt-4 border-t text-xs flex flex-wrap gap-x-5 gap-y-2" style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-muted)' }}>
              <span>Database driver: <strong style={{ color: 'var(--text-secondary)' }}>{system.dbDriver}</strong></span>
              <span>Queue driver: <strong style={{ color: 'var(--text-secondary)' }}>{system.queueDriver}</strong></span>
              <span>Cache driver: <strong style={{ color: 'var(--text-secondary)' }}>{system.cacheDriver}</strong></span>
            </div>
          )}

          {isAdmin && (
            <div className="flex justify-end">
              <button type="button" disabled={saving} onClick={handleSaveAppearance} className="btn-primary rounded-lg px-5 py-2.5 text-sm font-medium inline-flex items-center gap-2 cursor-pointer">
                {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                Save Appearance Globally
              </button>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: WhatsApp Webglit API */}
      {tab === 'whatsapp' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 surface-panel rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
                  Webglit WhatsApp API Configuration
                </h2>
                <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                  Sends multipart form-data POST with appkey, authkey, to, message, and optional file URL preserving extension.
                </p>
              </div>
              <select
                value={waMode}
                onChange={(e) => setWaMode(e.target.value === 'live' ? 'live' : 'sandbox')}
                className="input-field rounded-lg px-3 py-1.5 text-xs font-medium"
              >
                <option value="sandbox">Sandbox Mode (Safe Preview)</option>
                <option value="live">Live Webglit API</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>API Endpoint URL</label>
              <input className="input-field w-full rounded-lg px-3.5 py-2 text-sm font-mono" value={waEndpoint} onChange={(e) => setWaEndpoint(e.target.value)} />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
                  appkey {waProvider?.hasAppKey ? '· saved' : ''}
                </label>
                <input type="password" className="input-field w-full rounded-lg px-3.5 py-2 text-sm font-mono" value={waAppKey} onChange={(e) => setWaAppKey(e.target.value)} placeholder="Enter Webglit appkey" />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
                  authkey {waProvider?.hasAuthKey ? '· saved' : ''}
                </label>
                <input type="password" className="input-field w-full rounded-lg px-3.5 py-2 text-sm font-mono" value={waAuthKey} onChange={(e) => setWaAuthKey(e.target.value)} placeholder="Enter Webglit authkey" />
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <button type="button" disabled={saving || !isAdmin} onClick={handleSaveWa} className="btn-primary rounded-lg px-5 py-2 text-sm font-medium inline-flex items-center gap-2 cursor-pointer">
                {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                Save Webglit Credentials
              </button>
            </div>
          </div>

          <div className="surface-panel rounded-xl p-6 space-y-3">
            <h3 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
              Send Test Message
            </h3>
            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>Recipient Phone</label>
              <input className="input-field w-full rounded-lg px-3 py-2 text-sm font-mono" placeholder="+919820112201" value={waTestTo} onChange={(e) => setWaTestTo(e.target.value)} />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>Message</label>
              <textarea rows={3} className="input-field w-full rounded-lg px-3 py-2 text-sm" placeholder={`Hello from ${company.companyName}`} value={waTestMsg} onChange={(e) => setWaTestMsg(e.target.value)} />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>Public File URL (Optional)</label>
              <input className="input-field w-full rounded-lg px-3 py-2 text-xs font-mono" placeholder="https://example.com/brochure.pdf" value={waTestFile} onChange={(e) => setWaTestFile(e.target.value)} />
            </div>
            <button type="button" disabled={saving || !waTestTo} onClick={handleTestWa} className="btn-secondary w-full rounded-lg py-2 text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer">
              <Send className="w-3.5 h-3.5" />
              Send Test Message
            </button>
          </div>
        </div>
      )}

      {/* TAB 3: Email Multi-Provider (Strictly Single Active) */}
      {tab === 'email' && (
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
          <div className="lg:col-span-2 surface-panel rounded-xl overflow-hidden self-start">
            <div className="px-4 py-3 border-b text-xs font-medium" style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-muted)' }}>
              Pre-Seeded Providers · Single Active Rule
            </div>
            <div className="divide-y" style={{ borderColor: 'var(--border-hairline)' }}>
              {emailProviders.map((p) => {
                const selected = editingProvider?.id === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => selectEmailProvider(p)}
                    className="w-full text-left px-4 py-3 transition-colors cursor-pointer"
                    style={{
                      backgroundColor: selected ? 'var(--accent-soft)' : 'transparent',
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium truncate" style={{ color: 'var(--text-primary)' }}>
                        {p.name}
                      </span>
                      {p.isActive && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium shrink-0" style={{ color: 'var(--status-ok)' }}>
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Active
                        </span>
                      )}
                    </div>
                    <p className="text-xs mt-0.5 line-clamp-1" style={{ color: 'var(--text-muted)' }}>
                      {p.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {editingProvider && (
            <div className="lg:col-span-3 surface-panel rounded-xl p-6 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
                    {editingProvider.name}
                  </h2>
                  <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                    {editingProvider.description}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {editingProvider.isActive ? (
                    <span className="text-xs font-medium inline-flex items-center gap-1.5" style={{ color: 'var(--status-ok)' }}>
                      <CheckCircle2 className="w-4 h-4" />
                      Active Provider
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={saving || !isAdmin}
                      onClick={() => handleActivateProvider(editingProvider.id)}
                      className="btn-primary rounded-lg px-3.5 py-1.5 text-xs font-medium cursor-pointer"
                    >
                      Activate Provider
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>From Email</label>
                  <input className="input-field w-full rounded-lg px-3 py-2 text-sm" value={draftFromAddr} onChange={(e) => setDraftFromAddr(e.target.value)} />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>From Name</label>
                  <input className="input-field w-full rounded-lg px-3 py-2 text-sm" value={draftFromName} onChange={(e) => setDraftFromName(e.target.value)} />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>Delivery Mode</label>
                  <select
                    className="input-field w-full rounded-lg px-3 py-2 text-sm"
                    value={draftMode}
                    onChange={(e) => setDraftMode(e.target.value === 'live' ? 'live' : 'sandbox')}
                  >
                    <option value="sandbox">Sandbox Preview</option>
                    <option value="live">Live API / SMTP</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t" style={{ borderColor: 'var(--border-hairline)' }}>
                {Object.keys(draftConfig).map((fieldKey) => {
                  const isSecret = Boolean(editingProvider.secretFlags[fieldKey] !== undefined);
                  const label = fieldKey.replace(/_/g, ' ');
                  return (
                    <div key={fieldKey}>
                      <label className="block text-xs font-medium capitalize mb-1.5" style={{ color: 'var(--text-secondary)' }}>
                        {label} {editingProvider.secretFlags[fieldKey] ? '· saved' : ''}
                      </label>
                      {fieldKey === 'region' && editingProvider.slug === 'mailgun' ? (
                        <select
                          className="input-field w-full rounded-lg px-3 py-2 text-sm"
                          value={draftConfig[fieldKey] || 'us'}
                          onChange={(e) => setDraftConfig((prev) => ({ ...prev, [fieldKey]: e.target.value }))}
                        >
                          <option value="us">US Region</option>
                          <option value="eu">EU Region</option>
                        </select>
                      ) : fieldKey === 'encryption' ? (
                        <select
                          className="input-field w-full rounded-lg px-3 py-2 text-sm"
                          value={draftConfig[fieldKey] || 'tls'}
                          onChange={(e) => setDraftConfig((prev) => ({ ...prev, [fieldKey]: e.target.value }))}
                        >
                          <option value="tls">TLS</option>
                          <option value="ssl">SSL</option>
                          <option value="none">None</option>
                        </select>
                      ) : (
                        <input
                          type={isSecret ? 'password' : 'text'}
                          className="input-field w-full rounded-lg px-3 py-2 text-sm font-mono"
                          value={draftConfig[fieldKey] || ''}
                          onChange={(e) => setDraftConfig((prev) => ({ ...prev, [fieldKey]: e.target.value }))}
                          placeholder={`Enter ${label}`}
                        />
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t" style={{ borderColor: 'var(--border-hairline)' }}>
                <div className="flex items-center gap-2 flex-1 min-w-[240px]">
                  <input
                    type="email"
                    className="input-field flex-1 rounded-lg px-3 py-2 text-xs"
                    placeholder="Test recipient email"
                    value={testEmailAddr}
                    onChange={(e) => setTestEmailAddr(e.target.value)}
                  />
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleTestEmailProvider(editingProvider)}
                    className="btn-secondary rounded-lg px-3 py-2 text-xs font-medium whitespace-nowrap cursor-pointer"
                  >
                    Send Test Email
                  </button>
                </div>
                <button
                  type="button"
                  disabled={saving || !isAdmin}
                  onClick={() => handleSaveEmailProvider(editingProvider)}
                  className="btn-primary rounded-lg px-4 py-2 text-xs font-medium whitespace-nowrap cursor-pointer"
                >
                  Save Credentials
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: Team Management (Super Admin) */}
      {tab === 'team' && isAdmin && (
        <div className="space-y-6">
          <div className="surface-panel rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2">
              <UserPlus className="w-4 h-4" style={{ color: 'var(--accent)' }} />
              <h2 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                Add Team Member
              </h2>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <input
                className="input-field rounded-lg px-3 py-2 text-sm"
                placeholder="Full Name"
                value={newUserName}
                onChange={(e) => setNewUserName(e.target.value)}
              />
              <input
                type="email"
                className="input-field rounded-lg px-3 py-2 text-sm"
                placeholder="Email address"
                value={newUserEmail}
                onChange={(e) => setNewUserEmail(e.target.value)}
              />
              <input
                type="password"
                className="input-field rounded-lg px-3 py-2 text-sm"
                placeholder="Password (min 8 chars)"
                value={newUserPassword}
                onChange={(e) => setNewUserPassword(e.target.value)}
              />
              <div className="flex items-center gap-2">
                <select
                  className="input-field flex-1 rounded-lg px-3 py-2 text-sm"
                  value={newUserRole}
                  onChange={(e) => setNewUserRole(e.target.value as UserRole)}
                >
                  <option value="staff">Staff</option>
                  <option value="super_admin">Super Admin</option>
                </select>
                <button
                  type="button"
                  disabled={saving || !newUserName || !newUserEmail || newUserPassword.length < 8}
                  onClick={async () => {
                    setSaving(true);
                    try {
                      await apiRequest('/api/users', {
                        method: 'POST',
                        body: JSON.stringify({
                          name: newUserName,
                          email: newUserEmail,
                          password: newUserPassword,
                          role: newUserRole,
                        }),
                      });
                      setNewUserName('');
                      setNewUserEmail('');
                      setNewUserPassword('');
                      await loadAdminExtras();
                      flash('Team member created.');
                    } catch (err) {
                      flash(err instanceof Error ? err.message : 'Failed to create user.', true);
                    } finally {
                      setSaving(false);
                    }
                  }}
                  className="btn-primary rounded-lg px-4 py-2 text-xs font-medium whitespace-nowrap cursor-pointer"
                >
                  Add
                </button>
              </div>
            </div>
          </div>

          <div className="surface-panel rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b flex items-center gap-2 text-sm font-semibold" style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-primary)' }}>
              <Users className="w-4 h-4" />
              Team Accounts ({teamUsers.length})
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-xs text-left" style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-muted)' }}>
                    <th className="px-5 py-3 font-medium">Name</th>
                    <th className="px-4 py-3 font-medium">Email</th>
                    <th className="px-4 py-3 font-medium">Role</th>
                    <th className="px-4 py-3 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y" style={{ borderColor: 'var(--border-hairline)' }}>
                  {teamUsers.map((member) => (
                    <tr key={member.id}>
                      <td className="px-5 py-3 font-medium" style={{ color: 'var(--text-primary)' }}>
                        {member.name}
                        {member.id === user.id ? ' (you)' : ''}
                      </td>
                      <td className="px-4 py-3 text-xs font-mono" style={{ color: 'var(--text-secondary)' }}>
                        {member.email}
                      </td>
                      <td className="px-4 py-3 text-xs" style={{ color: 'var(--text-secondary)' }}>
                        {member.role === 'super_admin' ? 'Super Admin' : 'Staff'}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {member.id !== user.id && (
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await apiRequest(`/api/users/${member.id}`, { method: 'DELETE' });
                                await loadAdminExtras();
                                flash(`Removed ${member.email}.`);
                              } catch (err) {
                                flash(err instanceof Error ? err.message : 'Delete failed.', true);
                              }
                            }}
                            className="p-1.5 rounded cursor-pointer"
                            style={{ color: 'var(--status-err)' }}
                            aria-label={`Remove ${member.email}`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: System & Security Health */}
      {tab === 'system' && isAdmin && health && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="surface-panel rounded-xl p-5">
              <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>Database Engine</p>
              <p className="font-mono text-sm font-semibold mt-2" style={{ color: 'var(--text-primary)' }}>
                {health.databaseEngine}
              </p>
              <p className="text-[11px] font-mono mt-1" style={{ color: 'var(--text-muted)' }}>
                Schema v{health.schemaVersion}
              </p>
            </div>
            <div className="surface-panel rounded-xl p-5">
              <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>Secrets Encryption</p>
              <p
                className="font-mono text-sm font-semibold mt-2"
                style={{ color: health.encryptionKeyConfigured ? 'var(--status-ok)' : 'var(--status-warn)' }}
              >
                {health.encryptionKeyConfigured ? 'ENCRYPTION_KEY set' : 'Env key recommended'}
              </p>
              <p className="text-[11px] mt-1" style={{ color: 'var(--text-muted)' }}>
                AES-256-GCM at rest
              </p>
            </div>
            <div className="surface-panel rounded-xl p-5">
              <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>Active Sessions</p>
              <p className="font-mono text-xl font-semibold tabular-nums mt-2" style={{ color: 'var(--text-primary)' }}>
                {health.activeSessions}
              </p>
              <p className="text-[11px] mt-1" style={{ color: 'var(--text-muted)' }}>
                SHA-256 stored in SQLite
              </p>
            </div>
            <div className="surface-panel rounded-xl p-5">
              <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>Runtime Uptime</p>
              <p className="font-mono text-xl font-semibold tabular-nums mt-2" style={{ color: 'var(--text-primary)' }}>
                {health.uptimeSeconds}s
              </p>
              <p className="text-[11px] font-mono mt-1" style={{ color: 'var(--text-muted)' }}>
                {health.nodeVersion} · {health.memoryMb.rss} MB RSS
              </p>
            </div>
          </div>

          <div className="surface-panel rounded-xl p-6 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <ShieldCheck className="w-5 h-5 shrink-0 mt-0.5" style={{ color: 'var(--accent)' }} />
              <div>
                <h3 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                  Audit Export & Queue Snapshot
                </h3>
                <p className="text-xs mt-1 font-mono tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                  Sent: {health.queueStats.sent} · Queued: {health.queueStats.queued} · Retrying: {health.queueStats.retrying} · Failed: {health.queueStats.failed}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <a
                href="/api/docs"
                target="_blank"
                rel="noreferrer"
                className="btn-primary rounded-lg px-4 py-2 text-xs font-medium inline-flex items-center gap-1.5"
              >
                Open API Docs (/api/docs)
              </a>
              <button
                type="button"
                onClick={() => apiDownloadFile('/api/activity-logs/export-csv', 'activity-logs.csv')}
                className="btn-secondary rounded-lg px-4 py-2 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Export Activity Log CSV
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

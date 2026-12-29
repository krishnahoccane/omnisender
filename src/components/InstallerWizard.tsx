import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Loader2,
  Upload,
  XCircle,
} from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import { fileToBase64 } from '../lib/mergeTags.ts';
import { TIMEZONES } from '../lib/themes.ts';
import type {
  AppearanceSettings,
  CompanySettings,
  LoginStyleId,
  NavStyleId,
  ThemeId,
} from '../shared/types.ts';
import { LoginStylePicker, NavStylePicker, ThemePicker } from './AppearancePickers.tsx';

interface PrereqItem {
  id: string;
  label: string;
  detail: string;
  passed: boolean;
}

interface InstallerWizardProps {
  initialCompany: CompanySettings;
  initialAppearance: AppearanceSettings;
  onLiveThemeChange: (theme: ThemeId) => void;
  onComplete: (company: CompanySettings, appearance: AppearanceSettings) => void;
}

const STEPS = [
  'Prerequisites',
  'Database',
  'Redis Queue',
  'SMTP Mail',
  'Super Admin',
  'Company & Theme',
];

export function InstallerWizard({
  initialCompany,
  initialAppearance,
  onLiveThemeChange,
  onComplete,
}: InstallerWizardProps) {
  const [step, setStep] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Step 1
  const [prereqs, setPrereqs] = useState<PrereqItem[]>([]);
  const [allPassed, setAllPassed] = useState(false);
  const [loadingPrereqs, setLoadingPrereqs] = useState(true);

  // Step 2: Database
  const [dbDriver, setDbDriver] = useState<'builtin' | 'mysql'>('builtin');
  const [dbHost, setDbHost] = useState('127.0.0.1');
  const [dbPort, setDbPort] = useState('3306');
  const [dbName, setDbName] = useState('relaydesk');
  const [dbUsername, setDbUsername] = useState('root');
  const [dbPassword, setDbPassword] = useState('');

  // Step 3: Redis
  const [redisHost, setRedisHost] = useState('127.0.0.1');
  const [redisPort, setRedisPort] = useState('6379');
  const [redisPassword, setRedisPassword] = useState('');
  const [redisDb, setRedisDb] = useState('0');

  // Step 4: SMTP
  const [mailHost, setMailHost] = useState('');
  const [mailPort, setMailPort] = useState('587');
  const [mailEncryption, setMailEncryption] = useState('tls');
  const [mailUsername, setMailUsername] = useState('');
  const [mailPassword, setMailPassword] = useState('');
  const [mailFromAddress, setMailFromAddress] = useState('noreply@example.com');
  const [mailFromName, setMailFromName] = useState('Campaign Desk');
  const [smtpTestTo, setSmtpTestTo] = useState('');

  // Step 5: Super Admin ONLY (NO Company Name field)
  const [adminName, setAdminName] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [adminConfirmPassword, setAdminConfirmPassword] = useState('');

  // Step 6: Company Info & Appearance
  const [companyName, setCompanyName] = useState(initialCompany.companyName || '');
  const [logoUrl, setLogoUrl] = useState(initialCompany.logoUrl || '');
  const [tagline, setTagline] = useState(initialCompany.tagline || '');
  const [supportEmail, setSupportEmail] = useState(initialCompany.supportEmail || '');
  const [websiteUrl, setWebsiteUrl] = useState(initialCompany.websiteUrl || '');
  const [timezone, setTimezone] = useState(initialCompany.timezone || 'UTC');
  const [theme, setTheme] = useState<ThemeId>(initialAppearance.theme);
  const [loginStyle, setLoginStyle] = useState<LoginStyleId>(initialAppearance.loginStyle);
  const [navStyle, setNavStyle] = useState<NavStyleId>(initialAppearance.navStyle);

  useEffect(() => {
    let active = true;
    setLoadingPrereqs(true);
    apiRequest<{ allPassed: boolean; checks: PrereqItem[] }>('/api/install/prerequisites')
      .then((res) => {
        if (!active) return;
        setPrereqs(res.checks);
        setAllPassed(res.allPassed);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to check prerequisites.');
      })
      .finally(() => {
        if (active) setLoadingPrereqs(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const clearFeedback = () => {
    setError('');
    setNotice('');
  };

  const handleTestDb = async () => {
    clearFeedback();
    setBusy(true);
    try {
      const res = await apiRequest<{ ok: boolean; message: string }>('/api/install/database/test', {
        method: 'POST',
        body: JSON.stringify({ driver: dbDriver, host: dbHost, port: dbPort }),
      });
      if (res.ok) setNotice(res.message);
      else setError(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Connection test failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveDb = async () => {
    clearFeedback();
    setBusy(true);
    try {
      const res = await apiRequest<{ ok: boolean; message: string }>('/api/install/database', {
        method: 'POST',
        body: JSON.stringify({
          driver: dbDriver,
          host: dbHost,
          port: dbPort,
          database: dbName,
          username: dbUsername,
          password: dbPassword,
        }),
      });
      setNotice(res.message);
      setStep(3);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save database config.');
    } finally {
      setBusy(false);
    }
  };

  const handleTestRedis = async () => {
    clearFeedback();
    setBusy(true);
    try {
      const res = await apiRequest<{ ok: boolean; message: string }>('/api/install/redis/test', {
        method: 'POST',
        body: JSON.stringify({ host: redisHost, port: redisPort }),
      });
      if (res.ok) setNotice(res.message);
      else setError(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Redis test failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveRedis = async (skipRedis: boolean) => {
    clearFeedback();
    setBusy(true);
    try {
      await apiRequest('/api/install/redis', {
        method: 'POST',
        body: JSON.stringify({
          skipRedis,
          host: redisHost,
          port: redisPort,
          password: redisPassword,
          database: redisDb,
        }),
      });
      setNotice(
        skipRedis
          ? 'Configured Database queue and cache drivers (zero Redis needed).'
          : 'Configured Redis queue and cache drivers.',
      );
      setStep(4);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save queue driver.');
    } finally {
      setBusy(false);
    }
  };

  const handleTestSmtp = async () => {
    clearFeedback();
    setBusy(true);
    try {
      const res = await apiRequest<{ ok: boolean; message: string }>('/api/install/smtp/test', {
        method: 'POST',
        body: JSON.stringify({
          host: mailHost,
          port: mailPort,
          encryption: mailEncryption,
          username: mailUsername,
          password: mailPassword,
          fromAddress: mailFromAddress,
          fromName: mailFromName,
          testEmail: smtpTestTo,
        }),
      });
      if (res.ok) setNotice(res.message);
      else setError(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'SMTP test failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveSmtp = async (skipSmtp: boolean) => {
    clearFeedback();
    setBusy(true);
    try {
      await apiRequest('/api/install/smtp', {
        method: 'POST',
        body: JSON.stringify({
          skipSmtp,
          host: mailHost,
          port: mailPort,
          encryption: mailEncryption,
          username: mailUsername,
          password: mailPassword,
          fromAddress: mailFromAddress,
          fromName: mailFromName,
        }),
      });
      setStep(5);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save SMTP settings.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateAdmin = async () => {
    clearFeedback();
    setBusy(true);
    try {
      await apiRequest('/api/install/admin', {
        method: 'POST',
        body: JSON.stringify({
          name: adminName,
          email: adminEmail,
          password: adminPassword,
          confirmPassword: adminConfirmPassword,
        }),
      });
      setStep(6);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create Super Admin account.');
    } finally {
      setBusy(false);
    }
  };

  const handleLogoUpload = async (file: File | undefined) => {
    if (!file) return;
    clearFeedback();
    try {
      const base64Data = await fileToBase64(file);
      const res = await apiRequest<{ logoUrl: string }>('/api/branding/logo', {
        method: 'POST',
        body: JSON.stringify({ filename: file.name, base64Data }),
      });
      setLogoUrl(res.logoUrl);
      setNotice('Company logo uploaded.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Logo upload failed.');
    }
  };

  const handleFinish = async () => {
    clearFeedback();
    setBusy(true);
    try {
      const res = await apiRequest<{
        ok: boolean;
        company: CompanySettings;
        appearance: AppearanceSettings;
      }>('/api/install/finish', {
        method: 'POST',
        body: JSON.stringify({
          companyName,
          logoUrl,
          tagline,
          supportEmail,
          websiteUrl,
          timezone,
          theme,
          loginStyle,
          navStyle,
        }),
      });
      onComplete(res.company, res.appearance);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to finish installation.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen py-8 px-4 sm:px-6" style={{ backgroundColor: 'var(--bg-canvas)' }}>
      <div className="max-w-5xl mx-auto">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-medium mb-1" style={{ color: 'var(--text-muted)' }}>
              Zero-CLI Setup · /install
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight" style={{ color: 'var(--text-primary)' }}>
              Platform Installation Wizard
            </h1>
            <p className="text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
              Complete the six steps below to initialize your database, queues, Super Admin, and branding.
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums" style={{ color: 'var(--text-muted)' }}>
            Step {step} of 6
          </span>
        </div>

        {/* Stepper Bar */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 mb-6">
          {STEPS.map((label, idx) => {
            const num = idx + 1;
            const active = num === step;
            const done = num < step;
            return (
              <div
                key={label}
                className="rounded-lg px-3 py-2.5 flex items-center gap-2 border"
                style={{
                  backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-surface)',
                  borderColor: active ? 'var(--accent)' : 'var(--border-hairline)',
                }}
              >
                <span
                  className="w-5 h-5 rounded text-[11px] font-mono tabular-nums font-medium flex items-center justify-center shrink-0"
                  style={{
                    backgroundColor: done || active ? 'var(--accent)' : 'var(--bg-subtle)',
                    color: done || active ? 'var(--accent-fg)' : 'var(--text-secondary)',
                  }}
                >
                  {done ? <Check className="w-3 h-3" /> : num}
                </span>
                <span
                  className="text-xs font-medium truncate"
                  style={{ color: active ? 'var(--text-primary)' : 'var(--text-secondary)' }}
                >
                  {label}
                </span>
              </div>
            );
          })}
        </div>

        {/* Main Card */}
        <div className="surface-panel rounded-xl p-6 sm:p-8">
          {error && (
            <div
              className="mb-5 text-sm px-4 py-3 rounded-lg border"
              style={{
                backgroundColor: 'rgba(239,68,68,0.1)',
                borderColor: 'rgba(239,68,68,0.35)',
                color: 'var(--status-err)',
              }}
            >
              {error}
            </div>
          )}
          {notice && (
            <div
              className="mb-5 text-sm px-4 py-3 rounded-lg border"
              style={{
                backgroundColor: 'rgba(34,197,94,0.1)',
                borderColor: 'rgba(34,197,94,0.35)',
                color: 'var(--status-ok)',
              }}
            >
              {notice}
            </div>
          )}

          {/* STEP 1: Prerequisites */}
          {step === 1 && (
            <div>
              <h2 className="font-display text-lg font-semibold" style={{ color: 'var(--text-primary)' }}>
                Step 1 — System Prerequisites Check
              </h2>
              <p className="text-sm mt-1 mb-5" style={{ color: 'var(--text-secondary)' }}>
                Automatically bootstrapped configuration keys and verified required runtime modules and writable directories.
              </p>

              {loadingPrereqs ? (
                <div className="py-12 flex items-center justify-center gap-2 text-sm" style={{ color: 'var(--text-secondary)' }}>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Checking environment...
                </div>
              ) : (
                <div className="divide-y rounded-lg border overflow-hidden" style={{ borderColor: 'var(--border-hairline)' }}>
                  {prereqs.map((item) => (
                    <div
                      key={item.id}
                      className="px-4 py-3 flex items-center justify-between gap-4"
                      style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-hairline)' }}
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
                          {item.label}
                        </p>
                        <p className="text-xs font-mono" style={{ color: 'var(--text-muted)' }}>
                          {item.detail}
                        </p>
                      </div>
                      {item.passed ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium shrink-0" style={{ color: 'var(--status-ok)' }}>
                          <CheckCircle2 className="w-4 h-4" />
                          Passed
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium shrink-0" style={{ color: 'var(--status-err)' }}>
                          <XCircle className="w-4 h-4" />
                          Required
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}

              <div className="mt-6 flex justify-end">
                <button
                  type="button"
                  disabled={!allPassed || loadingPrereqs}
                  onClick={() => {
                    clearFeedback();
                    setStep(2);
                  }}
                  className="btn-primary rounded-lg px-5 py-2.5 text-sm font-medium inline-flex items-center gap-2 cursor-pointer"
                >
                  Continue to Database
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* STEP 2: Database */}
          {step === 2 && (
            <div>
              <h2 className="font-display text-lg font-semibold" style={{ color: 'var(--text-primary)' }}>
                Step 2 — Database Connection
              </h2>
              <p className="text-sm mt-1 mb-5" style={{ color: 'var(--text-secondary)' }}>
                Use the embedded SQLite (WAL) database for self-contained production deployment or store MySQL credentials for the Laravel blueprint.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-5">
                <button
                  type="button"
                  onClick={() => setDbDriver('builtin')}
                  className="p-4 rounded-lg text-left cursor-pointer"
                  style={{
                    backgroundColor: 'var(--bg-elevated)',
                    border: dbDriver === 'builtin' ? '1.5px solid var(--accent)' : '1px solid var(--border-hairline)',
                  }}
                >
                  <p className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
                    SQLite (WAL Mode — Production Ready)
                  </p>
                  <p className="text-xs mt-1" style={{ color: 'var(--text-secondary)' }}>
                    ACID transactional SQL database with encrypted secrets, persistent sessions, and indexed queue polling.
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setDbDriver('mysql')}
                  className="p-4 rounded-lg text-left cursor-pointer"
                  style={{
                    backgroundColor: 'var(--bg-elevated)',
                    border: dbDriver === 'mysql' ? '1.5px solid var(--accent)' : '1px solid var(--border-hairline)',
                  }}
                >
                  <p className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
                    MySQL / MariaDB (Laravel Target)
                  </p>
                  <p className="text-xs mt-1" style={{ color: 'var(--text-secondary)' }}>
                    Stores host, port, database, and credentials to run migrations and seeders.
                  </p>
                </button>
              </div>

              {dbDriver === 'mysql' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-5">
                  <div>
                    <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>DB Host</label>
                    <input className="input-field w-full rounded-lg px-3.5 py-2 text-sm font-mono" value={dbHost} onChange={(e) => setDbHost(e.target.value)} />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>DB Port</label>
                    <input className="input-field w-full rounded-lg px-3.5 py-2 text-sm font-mono" value={dbPort} onChange={(e) => setDbPort(e.target.value)} />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>Database Name</label>
                    <input className="input-field w-full rounded-lg px-3.5 py-2 text-sm font-mono" value={dbName} onChange={(e) => setDbName(e.target.value)} />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>Username</label>
                    <input className="input-field w-full rounded-lg px-3.5 py-2 text-sm font-mono" value={dbUsername} onChange={(e) => setDbUsername(e.target.value)} />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>Password</label>
                    <input type="password" className="input-field w-full rounded-lg px-3.5 py-2 text-sm" value={dbPassword} onChange={(e) => setDbPassword(e.target.value)} placeholder="Leave empty if local root has no password" />
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <button type="button" onClick={() => setStep(1)} className="btn-secondary rounded-lg px-4 py-2 text-sm font-medium inline-flex items-center gap-2 cursor-pointer">
                  <ArrowLeft className="w-4 h-4" />
                  Back
                </button>
                <div className="flex flex-wrap items-center gap-2">
                  <button type="button" disabled={busy} onClick={handleTestDb} className="btn-secondary rounded-lg px-4 py-2 text-sm font-medium cursor-pointer">
                    Test Connection
                  </button>
                  <button type="button" disabled={busy} onClick={handleSaveDb} className="btn-primary rounded-lg px-5 py-2 text-sm font-medium inline-flex items-center gap-2 cursor-pointer">
                    {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                    Save & Migrate
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* STEP 3: Redis (Optional) */}
          {step === 3 && (
            <div>
              <h2 className="font-display text-lg font-semibold" style={{ color: 'var(--text-primary)' }}>
                Step 3 — Redis Configuration (Optional)
              </h2>
              <p className="text-sm mt-1 mb-5" style={{ color: 'var(--text-secondary)' }}>
                Connect Redis for high-throughput queues and caching, or skip Redis to run cleanly on Database queue/cache drivers.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-5">
                <div>
                  <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>Redis Host</label>
                  <input className="input-field w-full rounded-lg px-3.5 py-2 text-sm font-mono" value={redisHost} onChange={(e) => setRedisHost(e.target.value)} />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>Redis Port</label>
                  <input className="input-field w-full rounded-lg px-3.5 py-2 text-sm font-mono" value={redisPort} onChange={(e) => setRedisPort(e.target.value)} />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>Redis Password</label>
                  <input type="password" className="input-field w-full rounded-lg px-3.5 py-2 text-sm" value={redisPassword} onChange={(e) => setRedisPassword(e.target.value)} placeholder="Optional" />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>Database Index</label>
                  <input className="input-field w-full rounded-lg px-3.5 py-2 text-sm font-mono" value={redisDb} onChange={(e) => setRedisDb(e.target.value)} />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <button type="button" onClick={() => setStep(2)} className="btn-secondary rounded-lg px-4 py-2 text-sm font-medium inline-flex items-center gap-2 cursor-pointer">
                  <ArrowLeft className="w-4 h-4" />
                  Back
                </button>
                <div className="flex flex-wrap items-center gap-2">
                  <button type="button" disabled={busy} onClick={handleTestRedis} className="btn-secondary rounded-lg px-4 py-2 text-sm font-medium cursor-pointer">
                    Test Connection
                  </button>
                  <button type="button" disabled={busy} onClick={() => handleSaveRedis(true)} className="btn-primary rounded-lg px-4 py-2 text-sm font-medium cursor-pointer">
                    Skip Redis (Use Database Queue/Cache)
                  </button>
                  <button type="button" disabled={busy} onClick={() => handleSaveRedis(false)} className="btn-secondary rounded-lg px-4 py-2 text-sm font-medium cursor-pointer">
                    Use Redis
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* STEP 4: SMTP */}
          {step === 4 && (
            <div>
              <h2 className="font-display text-lg font-semibold" style={{ color: 'var(--text-primary)' }}>
                Step 4 — SMTP Credentials
              </h2>
              <p className="text-sm mt-1 mb-5" style={{ color: 'var(--text-secondary)' }}>
                Configure default outbound SMTP credentials. Additional API providers (Microsoft Graph, Mailgun, SES, Postmark, Brevo, Resend, SendGrid) can be configured in Settings.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>Mail Host</label>
                  <input className="input-field w-full rounded-lg px-3.5 py-2 text-sm font-mono" value={mailHost} onChange={(e) => setMailHost(e.target.value)} placeholder="smtp.mailserver.com" />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>Port</label>
                  <input className="input-field w-full rounded-lg px-3.5 py-2 text-sm font-mono" value={mailPort} onChange={(e) => setMailPort(e.target.value)} />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>Encryption</label>
                  <select className="input-field w-full rounded-lg px-3 py-2 text-sm" value={mailEncryption} onChange={(e) => setMailEncryption(e.target.value)}>
                    <option value="tls">TLS</option>
                    <option value="ssl">SSL</option>
                    <option value="none">None</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>Username</label>
                  <input className="input-field w-full rounded-lg px-3.5 py-2 text-sm" value={mailUsername} onChange={(e) => setMailUsername(e.target.value)} />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>Password</label>
                  <input type="password" className="input-field w-full rounded-lg px-3.5 py-2 text-sm" value={mailPassword} onChange={(e) => setMailPassword(e.target.value)} />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>From Address</label>
                  <input type="email" className="input-field w-full rounded-lg px-3.5 py-2 text-sm" value={mailFromAddress} onChange={(e) => setMailFromAddress(e.target.value)} />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>From Name</label>
                  <input className="input-field w-full rounded-lg px-3.5 py-2 text-sm" value={mailFromName} onChange={(e) => setMailFromName(e.target.value)} />
                </div>
              </div>

              <div className="pt-3 mb-5 border-t flex flex-wrap items-end gap-3" style={{ borderColor: 'var(--border-hairline)' }}>
                <div className="flex-1 min-w-[200px]">
                  <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>Send Test Email To</label>
                  <input type="email" className="input-field w-full rounded-lg px-3.5 py-2 text-sm" value={smtpTestTo} onChange={(e) => setSmtpTestTo(e.target.value)} placeholder="you@company.com" />
                </div>
                <button type="button" disabled={busy || !mailHost || !smtpTestTo} onClick={handleTestSmtp} className="btn-secondary rounded-lg px-4 py-2 text-sm font-medium cursor-pointer disabled:opacity-45">
                  Send Test Email
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <button type="button" onClick={() => setStep(3)} className="btn-secondary rounded-lg px-4 py-2 text-sm font-medium inline-flex items-center gap-2 cursor-pointer">
                  <ArrowLeft className="w-4 h-4" />
                  Back
                </button>
                <div className="flex items-center gap-2">
                  <button type="button" disabled={busy} onClick={() => handleSaveSmtp(true)} className="btn-secondary rounded-lg px-4 py-2 text-sm font-medium cursor-pointer">
                    Configure Later (Sandbox)
                  </button>
                  <button type="button" disabled={busy} onClick={() => handleSaveSmtp(false)} className="btn-primary rounded-lg px-5 py-2 text-sm font-medium inline-flex items-center gap-2 cursor-pointer">
                    Continue
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* STEP 5: Super Admin Account ONLY (NO Company Name) */}
          {step === 5 && (
            <div>
              <h2 className="font-display text-lg font-semibold" style={{ color: 'var(--text-primary)' }}>
                Step 5 — Create Super Admin Account
              </h2>
              <p className="text-sm mt-1 mb-5" style={{ color: 'var(--text-secondary)' }}>
                Set up your primary administrator credentials. Company information and appearance are configured in the next step.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-2xl mb-6">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>Full Name</label>
                  <input required className="input-field w-full rounded-lg px-3.5 py-2.5 text-sm" value={adminName} onChange={(e) => setAdminName(e.target.value)} placeholder="Alex Morgan" />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>Email Address</label>
                  <input type="email" required className="input-field w-full rounded-lg px-3.5 py-2.5 text-sm" value={adminEmail} onChange={(e) => setAdminEmail(e.target.value)} placeholder="admin@company.com" />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>Password</label>
                  <input type="password" required className="input-field w-full rounded-lg px-3.5 py-2.5 text-sm" value={adminPassword} onChange={(e) => setAdminPassword(e.target.value)} placeholder="Minimum 8 characters" />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>Confirm Password</label>
                  <input type="password" required className="input-field w-full rounded-lg px-3.5 py-2.5 text-sm" value={adminConfirmPassword} onChange={(e) => setAdminConfirmPassword(e.target.value)} placeholder="Repeat password" />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <button type="button" onClick={() => setStep(4)} className="btn-secondary rounded-lg px-4 py-2 text-sm font-medium inline-flex items-center gap-2 cursor-pointer">
                  <ArrowLeft className="w-4 h-4" />
                  Back
                </button>
                <button type="button" disabled={busy} onClick={handleCreateAdmin} className="btn-primary rounded-lg px-5 py-2 text-sm font-medium inline-flex items-center gap-2 cursor-pointer">
                  {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                  Continue to Company & Theme
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* STEP 6: Company Information & Appearance Selection */}
          {step === 6 && (
            <div className="space-y-6">
              <div>
                <h2 className="font-display text-lg font-semibold" style={{ color: 'var(--text-primary)' }}>
                  Step 6 — Company Information & Appearance
                </h2>
                <p className="text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
                  Your Company Name renders everywhere across the browser title, navigation, login screens, footer, and templates.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>Company Name *</label>
                  <input required className="input-field w-full rounded-lg px-3.5 py-2 text-sm" value={companyName} onChange={(e) => setCompanyName(e.target.value)} placeholder="Northstar Digital" />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>Timezone</label>
                  <select className="input-field w-full rounded-lg px-3 py-2 text-sm" value={timezone} onChange={(e) => setTimezone(e.target.value)}>
                    {TIMEZONES.map((tz) => (
                      <option key={tz} value={tz}>{tz}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>Tagline</label>
                  <input className="input-field w-full rounded-lg px-3.5 py-2 text-sm" value={tagline} onChange={(e) => setTagline(e.target.value)} placeholder="Enterprise Campaign Operations" />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>Support Email</label>
                  <input type="email" className="input-field w-full rounded-lg px-3.5 py-2 text-sm" value={supportEmail} onChange={(e) => setSupportEmail(e.target.value)} placeholder="support@company.com" />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>Website URL</label>
                  <input type="url" className="input-field w-full rounded-lg px-3.5 py-2 text-sm" value={websiteUrl} onChange={(e) => setWebsiteUrl(e.target.value)} placeholder="https://company.com" />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>Company Logo (Optional)</label>
                  <div className="flex items-center gap-3">
                    {logoUrl && (
                      <img src={logoUrl} alt="Logo preview" referrerPolicy="no-referrer" className="w-9 h-9 rounded-lg object-cover border" />
                    )}
                    <label className="btn-secondary rounded-lg px-3.5 py-2 text-xs font-medium inline-flex items-center gap-2 cursor-pointer">
                      <Upload className="w-3.5 h-3.5" />
                      Upload Logo
                      <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden" onChange={(e) => handleLogoUpload(e.target.files?.[0])} />
                    </label>
                  </div>
                </div>
              </div>

              <div className="pt-4 border-t space-y-5" style={{ borderColor: 'var(--border-hairline)' }}>
                <div>
                  <h3 className="text-sm font-medium mb-2.5" style={{ color: 'var(--text-primary)' }}>
                    Color Theme
                  </h3>
                  <ThemePicker
                    value={theme}
                    onChange={(next) => {
                      setTheme(next);
                      onLiveThemeChange(next);
                    }}
                  />
                </div>
                <div>
                  <h3 className="text-sm font-medium mb-2.5" style={{ color: 'var(--text-primary)' }}>
                    Login Page Style
                  </h3>
                  <LoginStylePicker value={loginStyle} onChange={setLoginStyle} />
                </div>
                <div>
                  <h3 className="text-sm font-medium mb-2.5" style={{ color: 'var(--text-primary)' }}>
                    Menu / Navigation Style
                  </h3>
                  <NavStylePicker value={navStyle} onChange={setNavStyle} />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t" style={{ borderColor: 'var(--border-hairline)' }}>
                <button type="button" onClick={() => setStep(5)} className="btn-secondary rounded-lg px-4 py-2 text-sm font-medium inline-flex items-center gap-2 cursor-pointer">
                  <ArrowLeft className="w-4 h-4" />
                  Back
                </button>
                <button type="button" disabled={busy || !companyName.trim()} onClick={handleFinish} className="btn-primary rounded-lg px-6 py-2.5 text-sm font-medium inline-flex items-center gap-2 cursor-pointer">
                  {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                  Finish Installation
                  <Check className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

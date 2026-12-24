import { useState, type FormEvent } from 'react';
import { Eye, EyeOff, Loader2 } from 'lucide-react';
import { apiRequest, setAuthToken } from '../lib/api.ts';
import type {
  AppearanceSettings,
  CompanySettings,
  UserProfile,
} from '../shared/types.ts';
import { AppLogo } from './AppLogo.tsx';

interface LoginViewProps {
  company: CompanySettings;
  appearance: AppearanceSettings;
  onSuccess: (user: UserProfile) => void;
}

export function LoginView({ company, appearance, onSuccess }: LoginViewProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiRequest<{ token: string; user: UserProfile }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      setAuthToken(res.token);
      onSuccess(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setLoading(false);
    }
  };

  const formContent = (
    <form onSubmit={handleSubmit} className="space-y-4 w-full">
      <div className="mb-6">
        <AppLogo company={company} />
        <h1 className="font-display text-2xl font-semibold tracking-tight mt-5" style={{ color: 'var(--text-primary)' }}>
          Sign in to {company.companyName}
        </h1>
        <p className="text-sm mt-1.5" style={{ color: 'var(--text-secondary)' }}>
          {company.tagline || 'Manage WhatsApp and Email campaigns with queue-level tracking.'}
        </p>
      </div>

      {error && (
        <div
          className="text-sm px-3.5 py-2.5 rounded-lg border"
          style={{
            backgroundColor: 'rgba(239, 68, 68, 0.1)',
            borderColor: 'rgba(239, 68, 68, 0.35)',
            color: 'var(--status-err)',
          }}
        >
          {error}
        </div>
      )}

      <div>
        <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
          Email Address
        </label>
        <input
          type="email"
          required
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="admin@company.com"
          className="input-field w-full rounded-lg px-3.5 py-2.5 text-sm"
        />
      </div>

      <div>
        <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
          Password
        </label>
        <div className="relative">
          <input
            type={showPassword ? 'text' : 'password'}
            required
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Enter your password"
            className="input-field w-full rounded-lg pl-3.5 pr-10 py-2.5 text-sm"
          />
          <button
            type="button"
            onClick={() => setShowPassword((s) => !s)}
            aria-label={showPassword ? 'Hide password' : 'Show password'}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded cursor-pointer"
            style={{ color: 'var(--text-muted)' }}
          >
            {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
        </div>
      </div>

      <button
        type="submit"
        disabled={loading}
        className="btn-primary w-full rounded-lg py-2.5 px-4 text-sm font-medium flex items-center justify-center gap-2 cursor-pointer"
      >
        {loading && <Loader2 className="w-4 h-4 animate-spin" />}
        Sign In
      </button>

      <div className="pt-4 text-xs flex items-center justify-between gap-2" style={{ color: 'var(--text-muted)' }}>
        <span>{company.companyName}</span>
        {company.supportEmail && <span className="truncate">{company.supportEmail}</span>}
      </div>
    </form>
  );

  // Layout 1: Split Screen Brand Panel
  if (appearance.loginStyle === 'split-screen') {
    return (
      <div className="min-h-screen grid grid-cols-1 lg:grid-cols-2" style={{ backgroundColor: 'var(--bg-canvas)' }}>
        <div className="relative hidden lg:flex flex-col justify-between p-12 overflow-hidden bg-slate-950">
          <img
            src="/src/assets/images/login_brand_panel_1798107469269.jpg"
            alt={company.companyName}
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover opacity-85"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/40 to-slate-950/50" />
          <div className="relative z-10 text-white">
            <span className="font-display text-lg font-semibold tracking-tight">{company.companyName}</span>
          </div>
          <div className="relative z-10 max-w-md text-white">
            <h2 className="font-display text-3xl font-semibold leading-tight tracking-tight">
              Bulk messaging with line-by-line delivery control.
            </h2>
            <p className="text-sm text-slate-300 mt-3 leading-relaxed">
              Route WhatsApp through Webglit and email across eight providers with merge tags, scheduled batches, resend controls, and an immutable audit trail.
            </p>
          </div>
        </div>
        <div className="flex items-center justify-center p-6 sm:p-12">
          <div className="w-full max-w-sm">{formContent}</div>
        </div>
      </div>
    );
  }

  // Layout 2: Centered Glassmorphism Card
  if (appearance.loginStyle === 'glassmorphism') {
    return (
      <div
        className="min-h-screen flex items-center justify-center p-6 relative overflow-hidden"
        style={{
          backgroundColor: 'var(--bg-canvas)',
          backgroundImage:
            'radial-gradient(circle at 18% 22%, var(--accent-soft), transparent 46%), radial-gradient(circle at 82% 76%, rgba(56,189,248,0.14), transparent 44%)',
        }}
      >
        <div
          className="w-full max-w-md rounded-2xl p-8 backdrop-blur-xl"
          style={{
            backgroundColor: 'color-mix(in srgb, var(--bg-surface) 78%, transparent)',
            border: '1px solid var(--border-strong)',
          }}
        >
          {formContent}
        </div>
      </div>
    );
  }

  // Layout 3: Minimal Clean
  if (appearance.loginStyle === 'minimal-clean') {
    return (
      <div
        className="min-h-screen flex items-center justify-center p-6"
        style={{ backgroundColor: 'var(--bg-canvas)' }}
      >
        <div className="w-full max-w-sm">{formContent}</div>
      </div>
    );
  }

  // Layout 4: Full-Bleed Gradient
  return (
    <div
      className="min-h-screen flex items-center justify-center p-6 relative overflow-hidden"
      style={{
        background: 'linear-gradient(135deg, var(--accent) 0%, #0f172a 55%, #060913 100%)',
      }}
    >
      <div
        className="w-full max-w-md rounded-2xl p-8"
        style={{
          backgroundColor: 'var(--bg-surface)',
          border: '1px solid var(--border-strong)',
        }}
      >
        {formContent}
      </div>
    </div>
  );
}

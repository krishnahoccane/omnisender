import { Check } from 'lucide-react';
import {
  LOGIN_STYLE_OPTIONS,
  NAV_STYLE_OPTIONS,
  THEME_OPTIONS,
} from '../lib/themes.ts';
import type { LoginStyleId, NavStyleId, ThemeId } from '../shared/types.ts';

interface ThemePickerProps {
  value: ThemeId;
  onChange: (value: ThemeId) => void;
}

export function ThemePicker({ value, onChange }: ThemePickerProps) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
      {THEME_OPTIONS.map((t) => {
        const selected = value === t.id;
        return (
          <button
            key={t.id}
            type="button"
            onClick={() => onChange(t.id)}
            className="text-left rounded-xl p-3 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              border: selected ? '1.5px solid var(--accent)' : '1px solid var(--border-hairline)',
            }}
          >
            <div
              className="h-16 rounded-lg mb-3 p-2.5 flex flex-col justify-between border"
              style={{
                backgroundColor: t.canvas,
                borderColor: 'rgba(148,163,184,0.2)',
              }}
            >
              <div className="flex items-center justify-between">
                <div className="h-2 w-12 rounded-sm" style={{ backgroundColor: t.text, opacity: 0.85 }} />
                <div className="h-3.5 w-7 rounded-sm" style={{ backgroundColor: t.accent }} />
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                <div className="h-5 rounded-sm" style={{ backgroundColor: t.surface }} />
                <div className="h-5 rounded-sm col-span-2" style={{ backgroundColor: t.surface }} />
              </div>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium truncate" style={{ color: 'var(--text-primary)' }}>
                {t.name}
              </span>
              {selected && <Check className="w-4 h-4 shrink-0" style={{ color: 'var(--accent)' }} />}
            </div>
            <p className="text-xs mt-1 leading-snug" style={{ color: 'var(--text-secondary)' }}>
              {t.description}
            </p>
          </button>
        );
      })}
    </div>
  );
}

interface LoginStylePickerProps {
  value: LoginStyleId;
  onChange: (value: LoginStyleId) => void;
}

export function LoginStylePicker({ value, onChange }: LoginStylePickerProps) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
      {LOGIN_STYLE_OPTIONS.map((opt) => {
        const selected = value === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            onClick={() => onChange(opt.id)}
            className="text-left rounded-xl p-3 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              border: selected ? '1.5px solid var(--accent)' : '1px solid var(--border-hairline)',
            }}
          >
            <div
              className="h-16 rounded-lg mb-3 overflow-hidden relative border"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-hairline)',
              }}
            >
              {opt.id === 'split-screen' && (
                <div className="grid grid-cols-2 h-full">
                  <div className="h-full" style={{ backgroundColor: 'var(--accent)', opacity: 0.78 }} />
                  <div className="flex flex-col items-center justify-center gap-1 p-2">
                    <div className="w-10 h-1.5 rounded-sm" style={{ backgroundColor: 'var(--text-muted)' }} />
                    <div className="w-12 h-2 rounded-sm" style={{ backgroundColor: 'var(--bg-subtle)' }} />
                    <div className="w-12 h-2 rounded-sm" style={{ backgroundColor: 'var(--accent)' }} />
                  </div>
                </div>
              )}
              {opt.id === 'glassmorphism' && (
                <div
                  className="h-full flex items-center justify-center"
                  style={{
                    background:
                      'radial-gradient(circle at 25% 25%, var(--accent-soft), transparent 60%), radial-gradient(circle at 80% 80%, rgba(56,189,248,0.18), transparent 55%)',
                  }}
                >
                  <div
                    className="w-14 h-10 rounded-md border flex flex-col justify-center gap-1 p-1.5 backdrop-blur-sm"
                    style={{
                      backgroundColor: 'rgba(255,255,255,0.08)',
                      borderColor: 'var(--border-strong)',
                    }}
                  >
                    <div className="h-1.5 w-8 rounded-sm" style={{ backgroundColor: 'var(--text-primary)' }} />
                    <div className="h-2 w-full rounded-sm" style={{ backgroundColor: 'var(--accent)' }} />
                  </div>
                </div>
              )}
              {opt.id === 'minimal-clean' && (
                <div className="h-full flex flex-col items-center justify-center gap-1.5">
                  <div className="h-1.5 w-8 rounded-sm" style={{ backgroundColor: 'var(--text-primary)' }} />
                  <div className="h-2 w-16 rounded-sm" style={{ backgroundColor: 'var(--bg-subtle)' }} />
                  <div className="h-2 w-16 rounded-sm" style={{ backgroundColor: 'var(--accent)' }} />
                </div>
              )}
              {opt.id === 'full-bleed-gradient' && (
                <div
                  className="h-full flex items-center justify-center"
                  style={{
                    background: 'linear-gradient(135deg, var(--accent) 0%, #0f172a 100%)',
                  }}
                >
                  <div
                    className="w-14 h-10 rounded-md flex flex-col justify-center gap-1 p-1.5"
                    style={{ backgroundColor: 'rgba(15,23,42,0.75)' }}
                  >
                    <div className="h-1.5 w-9 rounded-sm bg-white/80" />
                    <div className="h-2 w-full rounded-sm bg-white/30" />
                  </div>
                </div>
              )}
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium truncate" style={{ color: 'var(--text-primary)' }}>
                {opt.name}
              </span>
              {selected && <Check className="w-4 h-4 shrink-0" style={{ color: 'var(--accent)' }} />}
            </div>
            <p className="text-xs mt-1 leading-snug" style={{ color: 'var(--text-secondary)' }}>
              {opt.description}
            </p>
          </button>
        );
      })}
    </div>
  );
}

interface NavStylePickerProps {
  value: NavStyleId;
  onChange: (value: NavStyleId) => void;
}

export function NavStylePicker({ value, onChange }: NavStylePickerProps) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
      {NAV_STYLE_OPTIONS.map((opt) => {
        const selected = value === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            onClick={() => onChange(opt.id)}
            className="text-left rounded-xl p-3 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              border: selected ? '1.5px solid var(--accent)' : '1px solid var(--border-hairline)',
            }}
          >
            <div
              className="h-16 rounded-lg mb-3 overflow-hidden border flex"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-hairline)',
              }}
            >
              {opt.id === 'left-collapsible' && (
                <>
                  <div
                    className="w-1/3 h-full p-2 flex flex-col gap-1 border-r"
                    style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
                  >
                    <div className="h-1.5 w-8 rounded-sm" style={{ backgroundColor: 'var(--accent)' }} />
                    <div className="h-1.5 w-10 rounded-sm" style={{ backgroundColor: 'var(--bg-subtle)' }} />
                    <div className="h-1.5 w-7 rounded-sm" style={{ backgroundColor: 'var(--bg-subtle)' }} />
                  </div>
                  <div className="flex-1 p-2 flex flex-col gap-1.5">
                    <div className="h-2 w-12 rounded-sm" style={{ backgroundColor: 'var(--bg-subtle)' }} />
                    <div className="flex-1 rounded-sm" style={{ backgroundColor: 'var(--bg-surface)' }} />
                  </div>
                </>
              )}
              {opt.id === 'top-horizontal' && (
                <div className="w-full flex flex-col">
                  <div
                    className="h-5 px-2 flex items-center gap-2 border-b"
                    style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
                  >
                    <div className="h-1.5 w-6 rounded-sm" style={{ backgroundColor: 'var(--accent)' }} />
                    <div className="h-1.5 w-6 rounded-sm" style={{ backgroundColor: 'var(--bg-subtle)' }} />
                    <div className="h-1.5 w-6 rounded-sm" style={{ backgroundColor: 'var(--bg-subtle)' }} />
                  </div>
                  <div className="flex-1 p-2">
                    <div className="h-full rounded-sm" style={{ backgroundColor: 'var(--bg-surface)' }} />
                  </div>
                </div>
              )}
              {opt.id === 'compact-rail' && (
                <>
                  <div
                    className="w-6 h-full py-2 flex flex-col items-center gap-1.5 border-r"
                    style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
                  >
                    <div className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: 'var(--accent)' }} />
                    <div className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: 'var(--bg-subtle)' }} />
                    <div className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: 'var(--bg-subtle)' }} />
                  </div>
                  <div className="flex-1 p-2 flex flex-col gap-1.5">
                    <div className="h-2 w-14 rounded-sm" style={{ backgroundColor: 'var(--bg-subtle)' }} />
                    <div className="flex-1 rounded-sm" style={{ backgroundColor: 'var(--bg-surface)' }} />
                  </div>
                </>
              )}
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium truncate" style={{ color: 'var(--text-primary)' }}>
                {opt.name}
              </span>
              {selected && <Check className="w-4 h-4 shrink-0" style={{ color: 'var(--accent)' }} />}
            </div>
            <p className="text-xs mt-1 leading-snug" style={{ color: 'var(--text-secondary)' }}>
              {opt.description}
            </p>
          </button>
        );
      })}
    </div>
  );
}

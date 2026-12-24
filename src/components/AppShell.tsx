import { useState, type ReactNode } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Code2,
  LayoutDashboard,
  LogOut,
  Menu,
  ScrollText,
  Send,
  Settings,
  Users,
  X,
} from 'lucide-react';
import type {
  AppearanceSettings,
  CompanySettings,
  UserProfile,
} from '../shared/types.ts';
import { AppLogo } from './AppLogo.tsx';

export type AppRoute =
  | 'dashboard'
  | 'campaigns'
  | 'contacts'
  | 'settings'
  | 'activity-logs'
  | 'laravel-source';

interface AppShellProps {
  route: AppRoute;
  onNavigate: (route: AppRoute) => void;
  company: CompanySettings;
  appearance: AppearanceSettings;
  user: UserProfile;
  onLogout: () => void;
  children: ReactNode;
}

const NAV_ITEMS: Array<{ id: AppRoute; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'dashboard', label: 'Overview', icon: LayoutDashboard },
  { id: 'campaigns', label: 'Campaigns', icon: Send },
  { id: 'contacts', label: 'Contacts', icon: Users },
  { id: 'settings', label: 'Settings', icon: Settings },
  { id: 'activity-logs', label: 'Activity Log', icon: ScrollText },
  { id: 'laravel-source', label: 'Laravel Code', icon: Code2 },
];

export function AppShell({
  route,
  onNavigate,
  company,
  appearance,
  user,
  onLogout,
  children,
}: AppShellProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleNav = (id: AppRoute) => {
    onNavigate(id);
    setMobileOpen(false);
  };

  // Layout Style 2: Top Horizontal Navbar
  if (appearance.navStyle === 'top-horizontal') {
    return (
      <div className="min-h-screen flex flex-col" style={{ backgroundColor: 'var(--bg-canvas)' }}>
        <header
          className="sticky top-0 z-30 h-16 px-4 sm:px-6 flex items-center justify-between gap-6 border-b"
          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
        >
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setMobileOpen((v) => !v)}
              className="lg:hidden p-2 rounded-lg cursor-pointer"
              aria-label="Toggle menu"
              style={{ color: 'var(--text-secondary)' }}
            >
              {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
            <button type="button" onClick={() => handleNav('dashboard')} className="cursor-pointer shrink-0">
              <AppLogo company={company} />
            </button>
          </div>

          <nav className="hidden lg:flex items-center gap-1 overflow-x-auto">
            {NAV_ITEMS.map((item) => {
              const active = route === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNav(item.id)}
                  className="px-3 py-1.5 text-sm font-medium rounded-lg whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                  style={{
                    color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                    backgroundColor: active ? 'var(--accent-soft)' : 'transparent',
                  }}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <span className="hidden sm:inline text-xs truncate max-w-[140px]" style={{ color: 'var(--text-secondary)' }}>
              {user.name}
            </span>
            <button
              type="button"
              onClick={onLogout}
              className="btn-secondary px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div>
        </header>

        {mobileOpen && (
          <nav
            className="lg:hidden px-4 py-3 border-b flex flex-col gap-1"
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
          >
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = route === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNav(item.id)}
                  className="px-3 py-2 text-sm font-medium rounded-lg flex items-center gap-2.5 text-left cursor-pointer"
                  style={{
                    color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                    backgroundColor: active ? 'var(--accent-soft)' : 'transparent',
                  }}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  {item.label}
                </button>
              );
            })}
          </nav>
        )}

        <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-8 py-6">{children}</main>
        <footer
          className="px-4 sm:px-8 py-4 border-t text-xs flex flex-wrap items-center justify-between gap-2"
          style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-muted)' }}
        >
          <span>{company.companyName}</span>
          <span>
            {company.supportEmail || 'Self-hosted'}
            {company.timezone ? ` · ${company.timezone}` : ''}
          </span>
        </footer>
      </div>
    );
  }

  // Layout Styles 1 & 3: Left Collapsible Sidebar or Compact Icon Rail
  const isRail = appearance.navStyle === 'compact-rail';
  const effectiveCollapsed = isRail ? true : collapsed;

  return (
    <div className="min-h-screen flex" style={{ backgroundColor: 'var(--bg-canvas)' }}>
      {/* Mobile Backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      <aside
        className={`fixed lg:sticky top-0 left-0 z-50 h-screen flex flex-col border-r transition-all duration-200 shrink-0 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        } ${effectiveCollapsed ? 'w-[72px]' : 'w-[248px]'}`}
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-hairline)',
        }}
      >
        <div
          className={`h-16 px-4 flex items-center border-b shrink-0 ${
            effectiveCollapsed ? 'justify-center' : 'justify-between'
          }`}
          style={{ borderColor: 'var(--border-hairline)' }}
        >
          <button
            type="button"
            onClick={() => handleNav('dashboard')}
            className="cursor-pointer min-w-0"
            title={company.companyName}
          >
            <AppLogo company={company} compact={effectiveCollapsed} />
          </button>
          {!isRail && !effectiveCollapsed && (
            <button
              type="button"
              onClick={() => setCollapsed(true)}
              aria-label="Collapse sidebar"
              className="hidden lg:inline-flex p-1.5 rounded-lg cursor-pointer"
              style={{ color: 'var(--text-muted)' }}
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
          )}
        </div>

        <nav className="flex-1 p-3 flex flex-col gap-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = route === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item.id)}
                title={item.label}
                className={`h-10 rounded-lg text-sm font-medium flex items-center gap-3 transition-colors cursor-pointer whitespace-nowrap ${
                  effectiveCollapsed ? 'justify-center px-0' : 'px-3'
                }`}
                style={{
                  color: active ? 'var(--accent)' : 'var(--text-secondary)',
                  backgroundColor: active ? 'var(--accent-soft)' : 'transparent',
                }}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {!effectiveCollapsed && <span className="truncate">{item.label}</span>}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t shrink-0" style={{ borderColor: 'var(--border-hairline)' }}>
          {!isRail && effectiveCollapsed && (
            <button
              type="button"
              onClick={() => setCollapsed(false)}
              aria-label="Expand sidebar"
              className="hidden lg:flex w-full h-9 mb-2 rounded-lg items-center justify-center cursor-pointer"
              style={{ color: 'var(--text-muted)', backgroundColor: 'var(--bg-elevated)' }}
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          )}
          <div className={`flex items-center gap-2.5 ${effectiveCollapsed ? 'flex-col' : ''}`}>
            {!effectiveCollapsed && (
              <div className="min-w-0 flex-1">
                <p className="text-xs font-medium truncate" style={{ color: 'var(--text-primary)' }}>
                  {user.name}
                </p>
                <p className="text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
                  {user.role === 'super_admin' ? 'Super Admin' : 'Staff'}
                </p>
              </div>
            )}
            <button
              type="button"
              onClick={onLogout}
              title="Sign Out"
              className="p-2 rounded-lg cursor-pointer shrink-0"
              style={{ color: 'var(--text-secondary)', backgroundColor: 'var(--bg-elevated)' }}
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      <div className="flex-1 min-w-0 flex flex-col">
        <header
          className="h-16 px-4 sm:px-8 border-b flex items-center justify-between gap-4 shrink-0"
          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open menu"
              className="lg:hidden p-2 rounded-lg cursor-pointer"
              style={{ color: 'var(--text-secondary)' }}
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0 flex items-center gap-2 text-sm">
              <span className="hidden sm:inline" style={{ color: 'var(--text-muted)' }}>
                {company.companyName}
              </span>
              <span className="hidden sm:inline" style={{ color: 'var(--text-muted)' }}>
                /
              </span>
              <span className="font-medium truncate" style={{ color: 'var(--text-primary)' }}>
                {NAV_ITEMS.find((i) => i.id === route)?.label || 'Overview'}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-3 shrink-0 text-xs" style={{ color: 'var(--text-muted)' }}>
            <span className="hidden sm:inline whitespace-nowrap">{company.timezone}</span>
          </div>
        </header>

        <main className="flex-1 w-full max-w-[1440px] px-4 sm:px-8 py-6">{children}</main>

        <footer
          className="px-4 sm:px-8 py-3.5 border-t text-xs flex flex-wrap items-center justify-between gap-2"
          style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-muted)' }}
        >
          <span>{company.companyName}</span>
          <span>{company.supportEmail || company.tagline}</span>
        </footer>
      </div>
    </div>
  );
}

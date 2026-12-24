/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { ActivityLogsView } from './components/ActivityLogsView.tsx';
import { AppShell, type AppRoute } from './components/AppShell.tsx';
import { CampaignsView } from './components/CampaignsView.tsx';
import { ContactsView } from './components/ContactsView.tsx';
import { DashboardView } from './components/DashboardView.tsx';
import { InstallerWizard } from './components/InstallerWizard.tsx';
import { LaravelSourceView } from './components/LaravelSourceView.tsx';
import { LoginView } from './components/LoginView.tsx';
import { SettingsView } from './components/SettingsView.tsx';
import { apiRequest, setAuthToken } from './lib/api.ts';
import type {
  AppearanceSettings,
  ChannelType,
  CompanySettings,
  PublicBootstrapState,
  ThemeId,
  UserProfile,
} from './shared/types.ts';

function applyThemeToDocument(theme: ThemeId) {
  document.documentElement.setAttribute('data-theme', theme);
  if (theme === 'classic-light') {
    document.documentElement.classList.remove('dark');
  } else {
    document.documentElement.classList.add('dark');
  }
}

export default function App() {
  const [loading, setLoading] = useState(true);
  const [installed, setInstalled] = useState(false);
  const [company, setCompany] = useState<CompanySettings>({
    companyName: 'RelayDesk',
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
  const [user, setUser] = useState<UserProfile | null>(null);
  const [route, setRoute] = useState<AppRoute>('dashboard');

  // Navigation triggers into CampaignsView
  const [initialCampaignId, setInitialCampaignId] = useState<number | null>(null);
  const [initialComposeChannel, setInitialComposeChannel] = useState<ChannelType | null>(null);

  useEffect(() => {
    apiRequest<PublicBootstrapState>('/api/bootstrap')
      .then((res) => {
        setInstalled(res.installed);
        setCompany(res.company);
        setAppearance(res.appearance);
        applyThemeToDocument(res.appearance.theme);
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    applyThemeToDocument(appearance.theme);
  }, [appearance.theme]);

  useEffect(() => {
    document.title = company.companyName
      ? `${company.companyName} — Bulk WhatsApp & Email Campaigns`
      : 'RelayDesk';
  }, [company.companyName]);

  const handleLogout = async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore if session already expired
    }
    setAuthToken(null);
    setUser(null);
    setRoute('dashboard');
  };

  if (loading) {
    return (
      <div
        className="min-h-screen flex items-center justify-center gap-2 text-sm"
        style={{ backgroundColor: 'var(--bg-canvas)', color: 'var(--text-secondary)' }}
      >
        <Loader2 className="w-4 h-4 animate-spin" />
        Initializing workspace...
      </div>
    );
  }

  // Uninstalled state → Zero-CLI 6-step installer locked once finished
  if (!installed) {
    return (
      <InstallerWizard
        initialCompany={company}
        initialAppearance={appearance}
        onLiveThemeChange={(theme) => applyThemeToDocument(theme)}
        onComplete={(nextCompany, nextAppearance) => {
          setCompany(nextCompany);
          setAppearance(nextAppearance);
          applyThemeToDocument(nextAppearance.theme);
          setInstalled(true);
        }}
      />
    );
  }

  // Installed but unauthenticated → Styled Login Page
  if (!user) {
    return (
      <LoginView
        company={company}
        appearance={appearance}
        onSuccess={(authedUser) => {
          setUser(authedUser);
          setRoute('dashboard');
        }}
      />
    );
  }

  return (
    <AppShell
      route={route}
      onNavigate={setRoute}
      company={company}
      appearance={appearance}
      user={user}
      onLogout={handleLogout}
    >
      {route === 'dashboard' && (
        <DashboardView
          companyName={company.companyName}
          onNavigate={setRoute}
          onOpenCampaign={(id) => {
            setInitialCampaignId(id);
            setInitialComposeChannel(null);
            setRoute('campaigns');
          }}
          onNewCampaign={(ch) => {
            setInitialComposeChannel(ch);
            setInitialCampaignId(null);
            setRoute('campaigns');
          }}
        />
      )}

      {route === 'campaigns' && (
        <CampaignsView
          companyName={company.companyName}
          initialCampaignId={initialCampaignId}
          initialComposeChannel={initialComposeChannel}
          onClearInitial={() => {
            setInitialCampaignId(null);
            setInitialComposeChannel(null);
          }}
        />
      )}

      {route === 'contacts' && <ContactsView />}

      {route === 'settings' && (
        <SettingsView
          user={user}
          onSettingsUpdated={(nextCompany, nextAppearance) => {
            setCompany(nextCompany);
            setAppearance(nextAppearance);
            applyThemeToDocument(nextAppearance.theme);
          }}
        />
      )}

      {route === 'activity-logs' && <ActivityLogsView />}

      {route === 'laravel-source' && <LaravelSourceView companyName={company.companyName} />}
    </AppShell>
  );
}

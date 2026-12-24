import { useEffect, useState } from 'react';
import { ArrowRight, Loader2, Mail, MessageSquare, Plus, Users } from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import { formatDateTime } from '../lib/mergeTags.ts';
import type {
  ActivityLog,
  Campaign,
  EmailProviderPublic,
  WhatsAppProviderPublic,
} from '../shared/types.ts';
import type { AppRoute } from './AppShell.tsx';

interface DashboardData {
  stats: {
    totalCampaigns: number;
    activeCampaigns: number;
    totalContacts: number;
    totalLists: number;
    totalSent: number;
    totalFailed: number;
    totalQueued: number;
  };
  activeEmailProvider: EmailProviderPublic | null;
  activeWhatsAppProvider: WhatsAppProviderPublic | null;
  queueDriver: string;
  recentCampaigns: Campaign[];
  recentActivity: ActivityLog[];
}

interface DashboardViewProps {
  companyName: string;
  onNavigate: (route: AppRoute) => void;
  onOpenCampaign: (id: number) => void;
  onNewCampaign: (channel: 'whatsapp' | 'email') => void;
}

export function DashboardView({
  companyName,
  onNavigate,
  onOpenCampaign,
  onNewCampaign,
}: DashboardViewProps) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const load = () => {
      apiRequest<DashboardData>('/api/dashboard')
        .then((res) => {
          if (active) {
            setData(res);
            setError('');
          }
        })
        .catch((err) => {
          if (active) setError(err instanceof Error ? err.message : 'Failed to load dashboard.');
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    };
    load();
    const id = setInterval(load, 5000);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, []);

  if (loading && !data) {
    return (
      <div className="py-16 flex items-center justify-center gap-2 text-sm" style={{ color: 'var(--text-secondary)' }}>
        <Loader2 className="w-4 h-4 animate-spin" />
        Loading overview...
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="surface-panel rounded-xl p-6 text-sm" style={{ color: 'var(--status-err)' }}>
        {error}
      </div>
    );
  }

  if (!data) return null;

  const stats = [
    { label: 'Delivered Messages', value: data.stats.totalSent.toLocaleString(), tone: 'var(--status-ok)' },
    { label: 'Queued / Processing', value: data.stats.totalQueued.toLocaleString(), tone: 'var(--status-info)' },
    { label: 'Failed Rows', value: data.stats.totalFailed.toLocaleString(), tone: 'var(--status-err)' },
    { label: 'Total Contacts', value: data.stats.totalContacts.toLocaleString(), tone: 'var(--text-primary)' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight" style={{ color: 'var(--text-primary)' }}>
            {companyName} Campaign Hub
          </h1>
          <p className="text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
            Queue driver: <span className="font-mono">{data.queueDriver}</span>
            <span aria-hidden="true"> · </span>
            Active campaigns: <span className="font-mono tabular-nums">{data.stats.activeCampaigns}</span>
            <span aria-hidden="true"> · </span>
            Contact lists: <span className="font-mono tabular-nums">{data.stats.totalLists}</span>
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onNewCampaign('whatsapp')}
            className="btn-secondary rounded-lg px-3.5 py-2 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <MessageSquare className="w-3.5 h-3.5" />
            New WhatsApp
          </button>
          <button
            type="button"
            onClick={() => onNewCampaign('email')}
            className="btn-primary rounded-lg px-3.5 py-2 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            New Email Campaign
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {stats.map((s) => (
          <div key={s.label} className="surface-panel rounded-xl p-5">
            <p className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              {s.label}
            </p>
            <p
              className="font-mono text-2xl font-semibold tabular-nums mt-2"
              style={{ color: s.tone }}
            >
              {s.value}
            </p>
          </div>
        ))}
      </div>

      {/* Active Providers Strip */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="surface-panel rounded-xl p-5 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs" style={{ color: 'var(--text-muted)' }}>
              <MessageSquare className="w-3.5 h-3.5" />
              <span>WhatsApp Provider</span>
              <span>·</span>
              <span className="capitalize">{data.activeWhatsAppProvider?.deliveryMode || 'unconfigured'}</span>
            </div>
            <p className="text-sm font-semibold mt-1 truncate" style={{ color: 'var(--text-primary)' }}>
              {data.activeWhatsAppProvider?.name || 'Not configured'}
            </p>
            <p className="text-xs font-mono mt-0.5 truncate" style={{ color: 'var(--text-muted)' }}>
              {data.activeWhatsAppProvider?.endpointUrl}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className="btn-secondary rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
          >
            Configure
          </button>
        </div>

        <div className="surface-panel rounded-xl p-5 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs" style={{ color: 'var(--text-muted)' }}>
              <Mail className="w-3.5 h-3.5" />
              <span>Active Email Provider</span>
              <span>·</span>
              <span className="capitalize">{data.activeEmailProvider?.deliveryMode || 'sandbox'}</span>
            </div>
            <p className="text-sm font-semibold mt-1 truncate" style={{ color: 'var(--text-primary)' }}>
              {data.activeEmailProvider?.name || 'None active'}
            </p>
            <p className="text-xs font-mono mt-0.5 truncate" style={{ color: 'var(--text-muted)' }}>
              {data.activeEmailProvider?.fromAddress || 'Single-active routing enforced'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className="btn-secondary rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
          >
            Switch Provider
          </button>
        </div>
      </div>

      {/* Recent Campaigns & Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 surface-panel rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b flex items-center justify-between" style={{ borderColor: 'var(--border-hairline)' }}>
            <h2 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
              Recent Campaigns
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('campaigns')}
              className="text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
              style={{ color: 'var(--accent)' }}
            >
              View All
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {data.recentCampaigns.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
                No campaigns launched yet
              </p>
              <p className="text-xs mt-1 mb-4" style={{ color: 'var(--text-secondary)' }}>
                Create a WhatsApp or Email campaign to preview merge tags and track every recipient line by line.
              </p>
              <button
                type="button"
                onClick={() => onNewCampaign('whatsapp')}
                className="btn-primary rounded-lg px-4 py-2 text-xs font-medium cursor-pointer"
              >
                Create First Campaign
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-xs text-left" style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-muted)' }}>
                    <th className="px-5 py-3 font-medium">Campaign</th>
                    <th className="px-4 py-3 font-medium">Channel</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium text-right">Sent / Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y" style={{ borderColor: 'var(--border-hairline)' }}>
                  {data.recentCampaigns.map((c) => (
                    <tr
                      key={c.id}
                      onClick={() => onOpenCampaign(c.id)}
                      className="cursor-pointer transition-colors hover:opacity-90"
                    >
                      <td className="px-5 py-3 font-medium" style={{ color: 'var(--text-primary)' }}>
                        {c.name}
                      </td>
                      <td className="px-4 py-3 capitalize" style={{ color: 'var(--text-secondary)' }}>
                        {c.channel}
                      </td>
                      <td className="px-4 py-3 capitalize font-medium" style={{ color: statusColor(c.status) }}>
                        {c.status}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-xs" style={{ color: 'var(--text-primary)' }}>
                        {c.sentCount} / {c.totalCount}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="surface-panel rounded-xl overflow-hidden flex flex-col">
          <div className="px-5 py-4 border-b flex items-center justify-between" style={{ borderColor: 'var(--border-hairline)' }}>
            <h2 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
              Recent Activity
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('activity-logs')}
              className="text-xs font-medium cursor-pointer"
              style={{ color: 'var(--accent)' }}
            >
              Audit Log
            </button>
          </div>
          <div className="divide-y flex-1" style={{ borderColor: 'var(--border-hairline)' }}>
            {data.recentActivity.length === 0 ? (
              <div className="p-6 text-xs text-center" style={{ color: 'var(--text-muted)' }}>
                Events appear here as actions run.
              </div>
            ) : (
              data.recentActivity.map((log) => (
                <div key={log.id} className="px-5 py-3">
                  <p className="text-xs font-medium leading-snug" style={{ color: 'var(--text-primary)' }}>
                    {log.description}
                  </p>
                  <p className="text-[11px] font-mono mt-1" style={{ color: 'var(--text-muted)' }}>
                    {log.userName} · {formatDateTime(log.createdAt)}
                  </p>
                </div>
              ))
            )}
          </div>
          <div className="px-5 py-3 border-t" style={{ borderColor: 'var(--border-hairline)' }}>
            <button
              type="button"
              onClick={() => onNavigate('contacts')}
              className="text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              style={{ color: 'var(--text-secondary)' }}
            >
              <Users className="w-3.5 h-3.5" />
              Manage {data.stats.totalContacts} contacts across {data.stats.totalLists} list(s)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function statusColor(status: Campaign['status']): string {
  if (status === 'completed') return 'var(--status-ok)';
  if (status === 'running') return 'var(--status-info)';
  if (status === 'paused' || status === 'scheduled') return 'var(--status-warn)';
  if (status === 'stopped') return 'var(--status-err)';
  return 'var(--text-secondary)';
}

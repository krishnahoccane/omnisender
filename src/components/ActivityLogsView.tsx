import { useEffect, useState } from 'react';
import { Code, Download, Loader2, X } from 'lucide-react';
import { apiDownloadFile, apiRequest } from '../lib/api.ts';
import { formatDateTime } from '../lib/mergeTags.ts';
import type { ActivityLog } from '../shared/types.ts';

export function ActivityLogsView() {
  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [modules, setModules] = useState<string[]>([]);
  const [actions, setActions] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [userFilter, setUserFilter] = useState('');
  const [moduleFilter, setModuleFilter] = useState('all');
  const [actionFilter, setActionFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [selectedLog, setSelectedLog] = useState<ActivityLog | null>(null);

  const loadLogs = () => {
    setLoading(true);
    const qs = new URLSearchParams({
      user: userFilter,
      module: moduleFilter,
      action: actionFilter,
      dateFrom,
      dateTo,
    }).toString();

    apiRequest<{ logs: ActivityLog[]; modules: string[]; actions: string[] }>(
      `/api/activity-logs?${qs}`,
    )
      .then((res) => {
        setLogs(res.logs);
        setModules(res.modules);
        setActions(res.actions);
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadLogs();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moduleFilter, actionFilter, dateFrom, dateTo]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight" style={{ color: 'var(--text-primary)' }}>
            Activity Log
          </h1>
          <p className="text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
            Immutable audit trail capturing logins, theme updates, provider switches, imports, campaigns, resends, and failures.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            const qs = new URLSearchParams({
              user: userFilter,
              module: moduleFilter,
              action: actionFilter,
              dateFrom,
              dateTo,
            }).toString();
            void apiDownloadFile(`/api/activity-logs/export-csv?${qs}`, 'activity-logs.csv');
          }}
          className="btn-secondary rounded-lg px-3.5 py-2 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          Export CSV
        </button>
      </div>

      {/* Filters */}
      <div className="surface-panel rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
        <div>
          <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>User</label>
          <input
            className="input-field w-full rounded-lg px-3 py-1.5 text-xs"
            placeholder="Search name or email"
            value={userFilter}
            onChange={(e) => setUserFilter(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') loadLogs();
            }}
          />
        </div>
        <div>
          <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>Module</label>
          <select className="input-field w-full rounded-lg px-3 py-1.5 text-xs" value={moduleFilter} onChange={(e) => setModuleFilter(e.target.value)}>
            <option value="all">All Modules</option>
            {modules.map((m) => (
              <option key={m} value={m}>{m}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>Action</label>
          <select className="input-field w-full rounded-lg px-3 py-1.5 text-xs" value={actionFilter} onChange={(e) => setActionFilter(e.target.value)}>
            <option value="all">All Actions</option>
            {actions.map((a) => (
              <option key={a} value={a}>{a}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>From Date</label>
          <input type="date" className="input-field w-full rounded-lg px-3 py-1.5 text-xs" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
        </div>
        <div className="flex items-end gap-2">
          <div className="flex-1">
            <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>To Date</label>
            <input type="date" className="input-field w-full rounded-lg px-3 py-1.5 text-xs" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
          </div>
          <button type="button" onClick={loadLogs} className="btn-primary rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer shrink-0">
            Filter
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="surface-panel rounded-xl overflow-hidden">
        {loading ? (
          <div className="py-12 flex items-center justify-center gap-2 text-sm" style={{ color: 'var(--text-secondary)' }}>
            <Loader2 className="w-4 h-4 animate-spin" />
            Loading audit entries...
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b text-left" style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-muted)' }}>
                  <th className="px-4 py-3 font-medium">Timestamp</th>
                  <th className="px-4 py-3 font-medium">User</th>
                  <th className="px-4 py-3 font-medium">Module · Action</th>
                  <th className="px-4 py-3 font-medium">Description</th>
                  <th className="px-4 py-3 font-medium">IP</th>
                  <th className="px-4 py-3 font-medium text-right">Payload</th>
                </tr>
              </thead>
              <tbody className="divide-y" style={{ borderColor: 'var(--border-hairline)' }}>
                {logs.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center" style={{ color: 'var(--text-muted)' }}>
                      No activity logs match your filters.
                    </td>
                  </tr>
                ) : (
                  logs.map((log) => (
                    <tr key={log.id}>
                      <td className="px-4 py-2.5 font-mono whitespace-nowrap tabular-nums" style={{ color: 'var(--text-muted)' }}>
                        {formatDateTime(log.createdAt)}
                      </td>
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        <span className="font-medium" style={{ color: 'var(--text-primary)' }}>{log.userName}</span>
                      </td>
                      <td className="px-4 py-2.5 font-mono whitespace-nowrap" style={{ color: 'var(--text-secondary)' }}>
                        {log.module} · {log.action}
                      </td>
                      <td className="px-4 py-2.5" style={{ color: 'var(--text-primary)' }}>
                        {log.description}
                      </td>
                      <td className="px-4 py-2.5 font-mono whitespace-nowrap" style={{ color: 'var(--text-muted)' }}>
                        {log.ipAddress}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => setSelectedLog(log)}
                          className="btn-secondary rounded px-2.5 py-1 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Code className="w-3 h-3" />
                          JSON
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* JSON Payload Modal */}
      {selectedLog && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4" onClick={() => setSelectedLog(null)}>
          <div className="surface-panel rounded-xl max-w-2xl w-full p-6 space-y-4 max-h-[85vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                  Audit Entry #{selectedLog.id}
                </h3>
                <p className="text-xs font-mono" style={{ color: 'var(--text-muted)' }}>
                  {selectedLog.module} · {selectedLog.action} · {formatDateTime(selectedLog.createdAt)}
                </p>
              </div>
              <button type="button" onClick={() => setSelectedLog(null)} className="p-1 cursor-pointer" style={{ color: 'var(--text-muted)' }}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-sm" style={{ color: 'var(--text-primary)' }}>
              {selectedLog.description}
            </p>
            <div className="text-xs font-mono space-y-1" style={{ color: 'var(--text-secondary)' }}>
              <p>User: {selectedLog.userName} ({selectedLog.userEmail})</p>
              <p>IP: {selectedLog.ipAddress}</p>
              <p className="truncate">User-Agent: {selectedLog.userAgent}</p>
            </div>
            <pre className="p-4 rounded-lg text-xs overflow-x-auto border" style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-hairline)', color: 'var(--text-primary)' }}>
              {JSON.stringify(selectedLog.metadata, null, 2)}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}

import { useEffect, useState } from 'react';
import { Check, Copy, Download, FileCode2, Loader2 } from 'lucide-react';
import { apiDownloadFile, apiRequest } from '../lib/api.ts';
import type { LaravelSourceFile } from '../shared/types.ts';

interface LaravelSourceViewProps {
  companyName: string;
}

export function LaravelSourceView({ companyName }: LaravelSourceViewProps) {
  const [files, setFiles] = useState<LaravelSourceFile[]>([]);
  const [selectedPath, setSelectedPath] = useState('');
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    apiRequest<{ files: LaravelSourceFile[] }>('/api/laravel/files')
      .then((res) => {
        setFiles(res.files);
        if (res.files[0]) setSelectedPath(res.files[0].path);
      })
      .finally(() => setLoading(false));
  }, []);

  const selected = files.find((f) => f.path === selectedPath) ?? files[0];

  const handleCopy = async () => {
    if (!selected) return;
    await navigator.clipboard.writeText(selected.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownloadZip = async () => {
    setDownloading(true);
    try {
      const slug = companyName.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'relaydesk';
      await apiDownloadFile('/api/laravel/zip', `${slug}-laravel11-blueprint.zip`);
    } finally {
      setDownloading(false);
    }
  };

  if (loading) {
    return (
      <div className="py-16 flex items-center justify-center gap-2 text-sm" style={{ color: 'var(--text-secondary)' }}>
        <Loader2 className="w-4 h-4 animate-spin" />
        Loading Laravel 11+ blueprint files...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight" style={{ color: 'var(--text-primary)' }}>
            Laravel 11+ Source Blueprint
          </h1>
          <p className="text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
            Inspect or download the complete PHP 8.2+ self-hosted codebase tailored to {companyName} — migrations, seeders, zero-CLI bootstrap, services, jobs, and routes.
          </p>
        </div>
        <button
          type="button"
          disabled={downloading}
          onClick={handleDownloadZip}
          className="btn-primary rounded-lg px-4 py-2 text-xs font-medium inline-flex items-center gap-2 cursor-pointer"
        >
          {downloading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
          Download Complete ZIP
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-4 surface-panel rounded-xl overflow-hidden self-start max-h-[72vh] overflow-y-auto">
          <div className="px-4 py-3 border-b text-xs font-medium" style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-muted)' }}>
            Files ({files.length})
          </div>
          <div className="divide-y" style={{ borderColor: 'var(--border-hairline)' }}>
            {files.map((file) => {
              const active = selected?.path === file.path;
              return (
                <button
                  key={file.path}
                  type="button"
                  onClick={() => setSelectedPath(file.path)}
                  className="w-full text-left px-4 py-3 cursor-pointer transition-colors"
                  style={{ backgroundColor: active ? 'var(--accent-soft)' : 'transparent' }}
                >
                  <div className="flex items-center gap-2">
                    <FileCode2 className="w-3.5 h-3.5 shrink-0" style={{ color: active ? 'var(--accent)' : 'var(--text-muted)' }} />
                    <span className="font-mono text-xs truncate" style={{ color: 'var(--text-primary)' }}>
                      {file.path}
                    </span>
                  </div>
                  <p className="text-[11px] mt-1 line-clamp-1" style={{ color: 'var(--text-muted)' }}>
                    {file.category} · {file.description}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {selected && (
          <div className="lg:col-span-8 surface-panel rounded-xl overflow-hidden flex flex-col">
            <div className="px-4 py-3 border-b flex flex-wrap items-center justify-between gap-2" style={{ borderColor: 'var(--border-hairline)' }}>
              <div className="min-w-0">
                <p className="font-mono text-xs font-medium truncate" style={{ color: 'var(--text-primary)' }}>
                  {selected.path}
                </p>
                <p className="text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
                  {selected.description}
                </p>
              </div>
              <button
                type="button"
                onClick={handleCopy}
                className="btn-secondary rounded-md px-3 py-1.5 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                {copied ? <Check className="w-3.5 h-3.5" style={{ color: 'var(--status-ok)' }} /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Copied' : 'Copy Code'}
              </button>
            </div>
            <pre
              className="p-4 text-xs leading-relaxed overflow-auto max-h-[65vh]"
              style={{ backgroundColor: 'var(--bg-canvas)', color: 'var(--text-primary)' }}
            >
              <code>{selected.content}</code>
            </pre>
          </div>
        )}
      </div>
    </div>
  );
}

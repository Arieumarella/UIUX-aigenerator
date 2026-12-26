import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { X, Copy, Download, Palette, Loader2, Check } from 'lucide-react';
import { api, type DesignTokensExportResponse } from '../../lib/api';
import { toast } from '../../lib/toast';

interface Props {
  projectId: string;
  onClose: () => void;
}

type FormatKey = 'css' | 'tailwind-v4' | 'tailwind-v3' | 'json';

const FORMAT_TABS: { id: FormatKey; label: string; filename: string }[] = [
  { id: 'css', label: 'CSS Variables', filename: 'tokens.css' },
  { id: 'tailwind-v4', label: 'Tailwind v4 (@theme)', filename: 'theme.css' },
  { id: 'tailwind-v3', label: 'Tailwind v3 (config)', filename: 'tailwind.config.js' },
  { id: 'json', label: 'W3C JSON (Figma)', filename: 'tokens.json' },
];

export default function DesignTokensModal({ projectId, onClose }: Props) {
  const [fmt, setFmt] = useState<FormatKey>('css');
  const [copiedHex, setCopiedHex] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['tokens-export', projectId],
    queryFn: () => api.get<DesignTokensExportResponse>(`/api/projects/${projectId}/export/tokens`),
    enabled: !!projectId,
  });

  const code = (() => {
    if (!data) return '';
    if (fmt === 'css') return data.files.css;
    if (fmt === 'tailwind-v4') return data.files.tailwindV4;
    if (fmt === 'tailwind-v3') return data.files.tailwindV3;
    return data.files.w3cJson;
  })();

  const activeTab = FORMAT_TABS.find((t) => t.id === fmt)!;

  const copyCode = () => {
    if (!code) return;
    navigator.clipboard.writeText(code);
    toast.success(`${activeTab.filename} disalin ke clipboard`);
  };

  const downloadFile = () => {
    if (!code) return;
    const blob = new Blob([code], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = activeTab.filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast.success(`Mengunduh ${activeTab.filename}`);
  };

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4" onClick={onClose}>
      <div
        className="kf-panel w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden kf-scale-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-line bg-panel-subtle/40 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-primary-50 border border-primary-200 flex items-center justify-center text-primary-600 dark:text-primary-400 shrink-0">
              <Palette className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="font-bold text-base text-fg truncate">Export Design Tokens (0 Token)</h3>
              <p className="text-xs text-fg-muted mt-0.5 truncate">
                Ekstraksi otomatis warna, radius & font ke CSS Variables, Tailwind v4/v3, dan W3C Tokens JSON.
              </p>
            </div>
          </div>
          <button type="button" className="kf-btn-ghost !p-2" onClick={onClose}>
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {isLoading || !data ? (
            <div className="py-16 flex flex-col items-center justify-center gap-2 text-fg-muted text-sm">
              <Loader2 className="w-6 h-6 animate-spin text-primary-600" />
              <span>Menganalisis design tokens…</span>
            </div>
          ) : (
            <>
              {/* Swatches & Radii Summary */}
              <div className="space-y-3">
                <div>
                  <p className="kf-label">Palet Warna Terdeteksi ({data.summary.colors.length})</p>
                  <div className="flex flex-wrap gap-2">
                    {data.summary.colors.map((c) => (
                      <button
                        key={`${c.name}-${c.value}`}
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(c.value);
                          setCopiedHex(c.value);
                          toast.success(`Warna ${c.value} disalin`);
                          setTimeout(() => setCopiedHex(null), 1500);
                        }}
                        className="inline-flex items-center gap-2 rounded-xl border border-line bg-panel hover:border-primary-400 px-2.5 py-1.5 text-left transition cursor-pointer"
                      >
                        <span
                          className="w-4 h-4 rounded-md border border-black/15 shrink-0"
                          style={{ backgroundColor: c.value }}
                        />
                        <div>
                          <div className="text-[11px] font-semibold text-fg leading-tight">{c.name}</div>
                          <div className="text-[10px] font-mono text-fg-subtle flex items-center gap-1">
                            {c.value}
                            {copiedHex === c.value && <Check className="w-2.5 h-2.5 text-emerald-500" />}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap gap-4 pt-1">
                  <div>
                    <p className="kf-label">Radius</p>
                    <div className="flex flex-wrap gap-1.5">
                      {data.summary.radii.map((r) => (
                        <span key={r.name} className="kf-badge bg-panel-subtle border border-line font-mono text-[11px] text-fg-muted">
                          {r.name}: {r.value}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div>
                    <p className="kf-label">Typography</p>
                    <div className="flex flex-wrap gap-1.5">
                      {data.summary.fonts.map((f) => (
                        <span key={f} className="kf-badge bg-panel-subtle border border-line font-mono text-[11px] text-fg-muted">
                          {f}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* Format Tabs & Code */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="kf-seg">
                    {FORMAT_TABS.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setFmt(t.id)}
                        className={`kf-seg-item !text-xs ${fmt === t.id ? 'kf-seg-item-active' : ''}`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-2">
                    <button type="button" className="kf-btn-outline !py-1.5 !px-3 !text-xs" onClick={copyCode}>
                      <Copy className="w-3.5 h-3.5" /> Salin
                    </button>
                    <button type="button" className="kf-btn-primary !py-1.5 !px-3 !text-xs" onClick={downloadFile}>
                      <Download className="w-3.5 h-3.5" /> Download {activeTab.filename}
                    </button>
                  </div>
                </div>

                <pre className="rounded-2xl border border-line bg-panel-subtle/60 p-4 text-xs font-mono text-fg overflow-auto max-h-80 leading-relaxed">
                  {code}
                </pre>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

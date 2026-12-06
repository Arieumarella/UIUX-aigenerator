import { useState } from 'react';
import { Loader2, Plus, Sparkles, X } from 'lucide-react';
import type { ScreenRow } from '../../lib/api';
import type { ScreenPlanItem } from '../../../../shared/types';

interface Props {
  sitemap: ScreenPlanItem[];
  existing: ScreenRow[];
  onGenerate: (item: ScreenPlanItem) => void;
  onManual: (slug: string, title: string) => void;
  onOpenVision?: () => void;
  onOpenMultiGenerate?: () => void;
  onClose: () => void;
  busy: boolean;
}

export default function AddScreenModal({ sitemap, existing, onGenerate, onManual, onOpenVision, onOpenMultiGenerate, onClose, busy }: Props) {
  const [slug, setSlug] = useState('');
  const [title, setTitle] = useState('');
  const existingSlugs = new Set(existing.map((s) => s.slug));
  const remaining = sitemap.filter((s) => !existingSlugs.has(s.slug));

  const autoSlug = (val: string) => {
    setTitle(val);
    setSlug(
      val
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, ''),
    );
  };

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4" onClick={busy ? undefined : onClose}>
      <div
        className="kf-panel w-full max-w-md overflow-hidden kf-scale-in max-h-[85vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-line bg-panel-subtle/40 flex items-center justify-between">
          <h3 className="font-bold text-base text-fg">Tambah Screen</h3>
          <button type="button" className="kf-btn-ghost !p-1.5" onClick={onClose} disabled={busy}>
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-5">
          {busy ? (
            <div className="py-12 text-center space-y-3">
              <Loader2 className="w-7 h-7 animate-spin mx-auto text-primary-600" />
              <p className="text-sm font-medium text-fg">AI sedang merancang screen baru…</p>
              <p className="text-xs text-fg-muted">Mohon tunggu sebentar.</p>
            </div>
          ) : (
            <>
              {onOpenMultiGenerate && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenMultiGenerate();
                  }}
                  className="w-full rounded-xl border border-primary-300 bg-primary-50/70 hover:bg-primary-100/70 px-3.5 py-2.5 text-left flex items-center justify-between gap-2.5 transition cursor-pointer"
                >
                  <div>
                    <div className="text-xs font-bold text-primary-700 dark:text-primary-400">
                      Generate Banyak Screen dari Prompt AI
                    </div>
                    <div className="text-[11px] text-fg-muted mt-0.5">
                      Otomatis rancang 3–8 screen sekaligus sesuai prompt & konteks screen yang ada
                    </div>
                  </div>
                  <Sparkles className="w-4 h-4 text-primary-600 shrink-0" />
                </button>
              )}

              {onOpenVision && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenVision();
                  }}
                  className="w-full rounded-xl border border-primary-300 bg-primary-50/50 hover:bg-primary-50 px-3.5 py-2.5 text-left flex items-center justify-between gap-2.5 transition cursor-pointer"
                >
                  <div>
                    <div className="text-xs font-bold text-primary-700 dark:text-primary-400">
                      Buat dari Screenshot / Mockup (Vision AI)
                    </div>
                    <div className="text-[11px] text-fg-muted mt-0.5">
                      Upload atau paste Ctrl+V screenshot untuk dikonversi jadi screen
                    </div>
                  </div>
                  <Sparkles className="w-4 h-4 text-primary-600 shrink-0" />
                </button>
              )}

              {remaining.length > 0 && (
                <div>
                  <p className="kf-label">Dari Sitemap PRD ({remaining.length} tersisa)</p>
                  <div className="space-y-1.5">
                    {remaining.map((s) => (
                      <button
                        key={s.slug}
                        type="button"
                        onClick={() => onGenerate(s)}
                        className="w-full rounded-xl border border-line bg-panel hover:border-primary-500 hover:bg-primary-50/40 px-3 py-2.5 text-left flex items-start gap-2.5 transition cursor-pointer"
                      >
                        <Sparkles className="w-4 h-4 text-primary-500 shrink-0 mt-0.5" />
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-fg truncate">{s.title}</div>
                          {s.description && (
                            <div className="text-[11px] text-fg-muted line-clamp-2 mt-0.5">{s.description}</div>
                          )}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className={remaining.length > 0 ? 'pt-4 border-t border-line space-y-3' : 'space-y-3'}>
                <p className="kf-label">Screen Manual Kosong</p>
                <div>
                  <input
                    className="kf-input mb-2"
                    placeholder="Judul screen (misal: Detail Produk)"
                    value={title}
                    onChange={(e) => autoSlug(e.target.value)}
                  />
                  <input
                    className="kf-input font-mono text-xs"
                    placeholder="slug (kebab-case)"
                    value={slug}
                    onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-'))}
                  />
                </div>
                <button
                  type="button"
                  className="kf-btn-primary w-full"
                  disabled={!slug || !title}
                  onClick={() => onManual(slug, title)}
                >
                  <Plus className="w-4 h-4" /> Buat Screen Kosong
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

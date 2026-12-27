import { useEffect, useMemo, useState } from 'react';
import {
  Plus, Wand2, Loader2, AlertTriangle, Trash2, Sparkles, Search, FileText, X,
  Copy, Layers, List, RefreshCw, Unlink,
} from 'lucide-react';
import type { ScreenRow } from '../../lib/api';
import type { ScreenPlanItem } from '../../../../shared/types';

interface LayerNode {
  uid: string;
  tag: string;
  sharedPart: string | null;
  depth: number;
  snippet: string;
}

export interface MultiGenDraftScreen {
  slug: string;
  title: string;
  description: string;
  selected: boolean;
}

export interface MultiGenDraft {
  summary: string;
  sharedLayout: string;
  useSeparateLayout: boolean;
  screens: MultiGenDraftScreen[];
  referenceScreenIds: string[];
}

interface Props {
  screens: ScreenRow[];
  sitemap: ScreenPlanItem[];
  brokenNavSlugs: string[];
  activeScreenId?: string;
  activeLintCount?: number;
  hasPrd: boolean;
  canEdit?: boolean;
  mobileOpen: boolean;
  buildBusy: boolean;
  extractBusy: boolean;
  multiGenOpen: boolean;
  planBusy: boolean;
  plannedDraft: MultiGenDraft | null;
  runningSlugs?: Set<string>;
  onCloseMobile: () => void;
  onSelectScreen: (id: string) => void;
  onDuplicateScreen: (s: ScreenRow) => void;
  onDeleteScreen: (s: ScreenRow) => void;
  onOpenAddModal: () => void;
  onToggleMultiGen: (open: boolean) => void;
  onRunMultiGen: (opts: {
    prompt: string;
    referenceScreenIds: string[];
    requestedCount?: number;
    reviewFirst: boolean;
  }) => void;
  onCommitMultiGenDraft: (draft: {
    screens: { slug: string; title: string; description: string }[];
    sharedLayout: string;
    useSeparateLayout: boolean;
    referenceScreenIds: string[];
    summary: string;
  }) => void;
  onClearMultiGenDraft: () => void;
  onCancelMultiGenPlan: () => void;
  onGenerateFromSitemap: (item: ScreenPlanItem) => void;
  onCreateMissingSlug: (slug: string) => void;
  onSelectLayerUid: (uid: string, tag: string, snippet: string) => void;
  onExtractPlan: () => void;
  onBuildAll: () => void;
  onOpenPrd: () => void;
}

export default function ScreensSidebar({
  screens,
  sitemap,
  brokenNavSlugs,
  activeScreenId,
  activeLintCount,
  hasPrd,
  canEdit = true,
  mobileOpen,
  buildBusy,
  extractBusy,
  multiGenOpen,
  planBusy,
  plannedDraft,
  runningSlugs,
  onCloseMobile,
  onSelectScreen,
  onDuplicateScreen,
  onDeleteScreen,
  onOpenAddModal,
  onToggleMultiGen,
  onRunMultiGen,
  onCommitMultiGenDraft,
  onClearMultiGenDraft,
  onCancelMultiGenPlan,
  onGenerateFromSitemap,
  onCreateMissingSlug,
  onSelectLayerUid,
  onExtractPlan,
  onBuildAll,
  onOpenPrd,
}: Props) {
  const [view, setView] = useState<'screens' | 'layers'>('screens');
  const [search, setSearch] = useState('');
  const [layers, setLayers] = useState<LayerNode[]>([]);
  const [multiPrompt, setMultiPrompt] = useState('');
  const [requestedCount, setRequestedCount] = useState<string>('auto');
  const [reviewFirst, setReviewFirst] = useState(false);
  const [showRefPicker, setShowRefPicker] = useState(false);
  const [selectedRefIds, setSelectedRefIds] = useState<string[]>([]);
  const [draftItems, setDraftItems] = useState<MultiGenDraftScreen[]>([]);

  const screenIdsKey = useMemo(
    () => screens.map((s) => `${s.id}:${s.htmlContent?.trim() ? 1 : 0}`).join('|'),
    [screens],
  );

  useEffect(() => {
    const validIds = new Set(screens.map((s) => s.id));
    setSelectedRefIds((prev) => {
      const kept = prev.filter((id) => validIds.has(id));
      if (kept.length) return kept;
      const designed = screens.filter((s) => Boolean(s.htmlContent?.trim())).map((s) => s.id);
      return designed.length ? designed : screens.map((s) => s.id);
    });
  }, [screenIdsKey, screens]);

  useEffect(() => {
    if (plannedDraft) {
      setDraftItems(plannedDraft.screens.map((s) => ({ ...s })));
    } else {
      setDraftItems([]);
    }
  }, [plannedDraft]);

  const scanLayers = () => {
    try {
      const doc = (document.querySelector('iframe[title="canvas"]') as HTMLIFrameElement | null)?.contentDocument;
      if (!doc?.body) {
        setLayers([]);
        return;
      }
      const list: LayerNode[] = [];
      doc.body.querySelectorAll('[data-uid]').forEach((el) => {
        const uid = el.getAttribute('data-uid') || '';
        if (!uid) return;
        let depth = 0;
        let cur = el.parentElement;
        while (cur && cur !== doc.body) {
          if (cur.hasAttribute('data-uid')) depth++;
          cur = cur.parentElement;
        }
        list.push({
          uid,
          tag: el.tagName.toLowerCase(),
          sharedPart: el.getAttribute('data-shared-part'),
          depth: Math.min(5, depth),
          snippet: el.outerHTML.slice(0, 300),
        });
      });
      setLayers(list.slice(0, 120));
    } catch {
      setLayers([]);
    }
  };

  useEffect(() => {
    if (view !== 'layers') return;
    const t = setTimeout(scanLayers, 300);
    return () => clearTimeout(t);
  }, [view, activeScreenId]);

  const filteredScreens = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return screens;
    return screens.filter((s) => s.title.toLowerCase().includes(q) || s.slug.toLowerCase().includes(q));
  }, [screens, search]);

  const unbuiltSitemap = useMemo(() => {
    const existing = new Set(screens.map((s) => s.slug));
    return sitemap.filter((item) => !existing.has(item.slug));
  }, [screens, sitemap]);

  const content = (
    <div className="flex flex-col h-full bg-panel text-fg">
      <div className="px-3 py-2.5 border-b border-line flex items-center justify-between gap-2 shrink-0">
        <div className="kf-seg flex-1">
          <button
            type="button"
            onClick={() => setView('screens')}
            className={`flex-1 kf-seg-item !py-1 !text-xs ${view === 'screens' ? 'kf-seg-item-active' : ''}`}
          >
            <List className="w-3.5 h-3.5" /> Screens ({screens.length})
          </button>
          <button
            type="button"
            onClick={() => setView('layers')}
            className={`flex-1 kf-seg-item !py-1 !text-xs ${view === 'layers' ? 'kf-seg-item-active' : ''}`}
          >
            <Layers className="w-3.5 h-3.5" /> Layers
          </button>
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          {view === 'screens' && canEdit ? (
            <>
              <button
                type="button"
                className={`kf-btn-ghost !p-1.5 ${multiGenOpen ? 'text-primary-600 bg-primary-500/10' : ''}`}
                title="AI Generate Banyak Screen"
                onClick={() => onToggleMultiGen(!multiGenOpen)}
              >
                <Sparkles className="w-4 h-4" />
              </button>
              <button type="button" className="kf-btn-ghost !p-1.5" title="Tambah screen" onClick={onOpenAddModal}>
                <Plus className="w-4 h-4" />
              </button>
            </>
          ) : view === 'layers' ? (
            <button type="button" className="kf-btn-ghost !p-1.5" title="Refresh layer DOM" onClick={scanLayers}>
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          ) : null}
          {mobileOpen && (
            <button type="button" className="kf-btn-ghost !p-1.5 md:hidden" onClick={onCloseMobile}>
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {view === 'screens' ? (
        <>
          {screens.length > 5 && (
            <div className="px-3 pt-2.5 shrink-0">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-fg-subtle absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  className="kf-input !py-1.5 !pl-8 text-xs"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filter screen…"
                />
              </div>
            </div>
          )}

          <div className="flex-1 overflow-y-auto p-2.5 space-y-4">
            <div className="space-y-1">
              {filteredScreens.map((s) => {
                const active = s.id === activeScreenId;
                const hasHtml = !!s.htmlContent?.trim();
                let lintCount = 0;
                if (active && typeof activeLintCount === 'number') {
                  lintCount = activeLintCount;
                } else {
                  try {
                    const parsedLint = JSON.parse(s.lintReportJson || '[]');
                    lintCount = Array.isArray(parsedLint) ? parsedLint.length : 0;
                  } catch {
                    lintCount = 0;
                  }
                }

                return (
                  <div
                    key={s.id}
                    onClick={() => {
                      onSelectScreen(s.id);
                      onCloseMobile();
                    }}
                    className={`group relative flex items-center gap-2 px-2.5 py-2 rounded-xl cursor-pointer transition border ${
                      active
                        ? 'bg-primary-50 border-primary-200 text-fg'
                        : 'border-transparent hover:bg-panel-subtle text-fg-muted hover:text-fg'
                    }`}
                  >
                    {active && <span className="absolute left-0 top-2 bottom-2 w-1 rounded-r bg-primary-600" />}

                    {runningSlugs?.has(s.slug) ? (
                      <span title="AI sedang merancang screen ini…">
                        <Loader2 className="w-3 h-3 animate-spin text-primary-500 shrink-0" />
                      </span>
                    ) : (
                      <span
                        title={hasHtml ? 'Sudah didesain' : 'Belum ada HTML'}
                        className={`w-2 h-2 rounded-full shrink-0 ${hasHtml ? 'bg-emerald-500' : 'bg-amber-400'}`}
                      />
                    )}

                    <div className="min-w-0 flex-1">
                      <div className={`text-xs font-semibold truncate ${active ? 'text-primary-700 dark:text-primary-400' : 'text-fg'}`}>
                        {s.title}
                      </div>
                      <div className="text-[11px] font-mono text-fg-subtle truncate">/{s.slug}</div>
                    </div>

                    {lintCount > 0 && (
                      <span
                        title={`${lintCount} masalah lint`}
                        className="kf-badge bg-amber-500/15 text-amber-600 dark:text-amber-400 !px-1.5 !py-0 text-[10px]"
                      >
                        <AlertTriangle className="w-2.5 h-2.5" />
                        {lintCount}
                      </span>
                    )}

                    {canEdit && (
                      <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition shrink-0">
                        <button
                          type="button"
                          title="Duplikasi screen"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDuplicateScreen(s);
                          }}
                          className="p-1 rounded-md text-fg-subtle hover:text-primary-600 hover:bg-primary-500/10 cursor-pointer"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Hapus screen"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (confirm(`Hapus screen "${s.title}"?`)) onDeleteScreen(s);
                          }}
                          className="p-1 rounded-md text-fg-subtle hover:text-red-500 hover:bg-red-500/10 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}

              {!screens.length && (
                <div className="p-3 rounded-xl bg-panel-subtle/60 border border-line text-center space-y-2.5">
                  <p className="text-xs text-fg-muted">
                    Belum ada screen.{sitemap.length ? ` Sitemap PRD punya ${sitemap.length} rencana layar.` : ''}
                  </p>
                  {!sitemap.length && hasPrd && canEdit && (
                    <button
                      type="button"
                      className="kf-btn-outline w-full !py-1.5 !text-xs"
                      disabled={extractBusy}
                      onClick={onExtractPlan}
                    >
                      {extractBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wand2 className="w-3.5 h-3.5" />}
                      Extract Plan PRD
                    </button>
                  )}
                </div>
              )}
            </div>

            {canEdit && unbuiltSitemap.length > 0 && (
              <div className="pt-2 border-t border-line">
                <div className="px-1 mb-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-fg-subtle">
                    Dari Sitemap ({unbuiltSitemap.length})
                  </span>
                </div>
                <div className="space-y-1">
                  {unbuiltSitemap.map((item) => (
                    <button
                      key={item.slug}
                      type="button"
                      onClick={() => onGenerateFromSitemap(item)}
                      className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl border border-dashed border-line-strong hover:border-primary-500 hover:bg-primary-50/40 text-left transition cursor-pointer group"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-fg truncate">{item.title}</div>
                        <div className="text-[11px] font-mono text-fg-subtle truncate">/{item.slug}</div>
                      </div>
                      <Sparkles className="w-3.5 h-3.5 text-primary-500 shrink-0 opacity-70 group-hover:opacity-100" />
                    </button>
                  ))}
                </div>
              </div>
            )}

            {canEdit && brokenNavSlugs.length > 0 && (
              <div className="pt-2 border-t border-line">
                <div className="px-1 mb-2 flex items-center gap-1.5">
                  <Unlink className="w-3 h-3 text-amber-500" />
                  <span className="text-[11px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                    Link Belum Punya Layar ({brokenNavSlugs.length})
                  </span>
                </div>
                <div className="space-y-1">
                  {brokenNavSlugs.map((slug) => (
                    <button
                      key={slug}
                      type="button"
                      onClick={() => onCreateMissingSlug(slug)}
                      className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl border border-amber-500/30 bg-amber-500/10 hover:bg-amber-500/15 text-left transition cursor-pointer"
                    >
                      <span className="text-xs font-mono text-fg truncate">/{slug}</span>
                      <span className="text-[10px] font-semibold text-primary-600 dark:text-primary-400 shrink-0">
                        + Buat
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {canEdit && multiGenOpen && (
            <div className="border-t border-primary-300/70 bg-primary-50/40 dark:bg-primary-950/20 max-h-[58%] overflow-y-auto shrink-0 p-2.5 space-y-2.5 kf-fade-in">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <Sparkles className="w-3.5 h-3.5 text-primary-600 shrink-0" />
                  <span className="text-xs font-bold text-fg truncate">AI Generate Banyak Screen</span>
                </div>
                <button
                  type="button"
                  className="kf-btn-ghost !p-1"
                  title="Tutup panel AI Generate"
                  onClick={() => onToggleMultiGen(false)}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              {plannedDraft ? (
                <div className="space-y-2">
                  {plannedDraft.summary && (
                    <p className="text-[11px] text-fg-muted leading-snug bg-panel rounded-lg border border-line p-2">
                      {plannedDraft.summary}
                    </p>
                  )}
                  <div className="space-y-1.5 max-h-48 overflow-y-auto pr-0.5">
                    {draftItems.map((item, idx) => (
                      <div
                        key={`${item.slug}-${idx}`}
                        className={`rounded-lg border p-2 transition space-y-1 ${
                          item.selected ? 'border-primary-300 bg-panel' : 'border-line bg-panel-subtle/40 opacity-60'
                        }`}
                      >
                        <div className="flex items-center gap-1.5">
                          <input
                            type="checkbox"
                            className="accent-primary-600 shrink-0 cursor-pointer"
                            checked={item.selected}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setDraftItems((prev) =>
                                prev.map((it, i) => (i === idx ? { ...it, selected: checked } : it)),
                              );
                            }}
                          />
                          <input
                            className="kf-input !py-0.5 !px-1.5 text-xs font-semibold flex-1 min-w-0"
                            value={item.title}
                            onChange={(e) => {
                              const val = e.target.value;
                              setDraftItems((prev) =>
                                prev.map((it, i) => (i === idx ? { ...it, title: val } : it)),
                              );
                            }}
                          />
                        </div>
                        <div className="text-[10px] font-mono text-fg-subtle truncate pl-5">/{item.slug}</div>
                        {item.description && (
                          <p className="text-[10px] text-fg-muted line-clamp-2 pl-5 leading-snug">{item.description}</p>
                        )}
                      </div>
                    ))}
                  </div>
                  <div className="flex items-center gap-1.5 pt-1">
                    <button
                      type="button"
                      className="kf-btn-primary flex-1 !py-1.5 !text-xs"
                      disabled={planBusy || buildBusy || draftItems.filter((d) => d.selected).length === 0}
                      onClick={() => {
                        const selected = draftItems
                          .filter((d) => d.selected)
                          .map(({ slug, title, description }) => ({ slug, title: title.trim() || slug, description }));
                        if (!selected.length) return;
                        onCommitMultiGenDraft({
                          screens: selected,
                          sharedLayout: plannedDraft.sharedLayout,
                          useSeparateLayout: plannedDraft.useSeparateLayout,
                          referenceScreenIds: plannedDraft.referenceScreenIds,
                          summary: plannedDraft.summary,
                        });
                      }}
                    >
                      <Wand2 className="w-3.5 h-3.5" /> Desain {draftItems.filter((d) => d.selected).length} Screen
                    </button>
                    <button
                      type="button"
                      className="kf-btn-outline !py-1.5 !px-2.5 !text-xs shrink-0"
                      disabled={planBusy}
                      onClick={onClearMultiGenDraft}
                    >
                      Ulangi
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  <textarea
                    rows={3}
                    className="kf-input !text-xs !py-1.5 leading-snug resize-y min-h-[68px]"
                    value={multiPrompt}
                    onChange={(e) => setMultiPrompt(e.target.value)}
                    onKeyDown={(e) => {
                      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && multiPrompt.trim() && !planBusy && !buildBusy) {
                        e.preventDefault();
                        onRunMultiGen({
                          prompt: multiPrompt.trim(),
                          referenceScreenIds: selectedRefIds,
                          requestedCount: requestedCount === 'auto' ? undefined : Number(requestedCount),
                          reviewFirst,
                        });
                      }
                    }}
                    placeholder="Contoh: Buatkan beberapa halaman dashboard admin untuk manajemen konten halaman depan…"
                    disabled={planBusy}
                  />

                  <div className="flex flex-wrap gap-1">
                    {[
                      {
                        label: 'Admin CRUD Konten',
                        text: 'Buatkan beberapa halaman dashboard admin untuk manajemen konten, statistik, dan pengaturan data yang tampil di halaman depan.',
                      },
                      {
                        label: 'Alur Auth & Profil',
                        text: 'Buatkan alur halaman autentikasi lengkap (daftar, verifikasi, lupa password) dan halaman pengaturan profil akun pengguna.',
                      },
                      {
                        label: 'Detail & Form',
                        text: 'Buatkan halaman detail item dan form tambah/edit data yang terhubung langsung dengan screen yang sudah ada.',
                      },
                    ].map((chip) => (
                      <button
                        key={chip.label}
                        type="button"
                        disabled={planBusy}
                        onClick={() => setMultiPrompt(chip.text)}
                        className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-panel border border-line hover:border-primary-400 text-fg-muted hover:text-fg transition cursor-pointer"
                      >
                        {chip.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-1.5">
                    {screens.length > 0 && (
                      <button
                        type="button"
                        disabled={planBusy}
                        onClick={() => setShowRefPicker((v) => !v)}
                        className="flex-1 min-w-0 truncate text-left px-2 py-1 rounded-lg border border-line bg-panel text-[11px] font-medium text-fg-muted hover:text-fg hover:border-primary-400 transition cursor-pointer"
                        title="Pilih screen yang dijadikan acuan konteks"
                      >
                        {selectedRefIds.length === screens.length
                          ? `Ref: Semua (${screens.length})`
                          : `Ref: ${selectedRefIds.length}/${screens.length} screen`}
                      </button>
                    )}
                    <select
                      className="kf-input !w-auto !py-1 !px-2 text-[11px] shrink-0"
                      value={requestedCount}
                      disabled={planBusy}
                      onChange={(e) => setRequestedCount(e.target.value)}
                      title="Jumlah target screen"
                    >
                      <option value="auto">Auto</option>
                      <option value="3">3 screen</option>
                      <option value="5">5 screen</option>
                      <option value="7">7 screen</option>
                    </select>
                  </div>

                  {showRefPicker && screens.length > 0 && (
                    <div className="max-h-24 overflow-y-auto rounded-lg border border-line bg-panel p-1.5 space-y-1">
                      {screens.map((s) => {
                        const checked = selectedRefIds.includes(s.id);
                        return (
                          <label key={s.id} className="flex items-center gap-1.5 text-[11px] text-fg cursor-pointer">
                            <input
                              type="checkbox"
                              className="accent-primary-600 shrink-0"
                              checked={checked}
                              onChange={(e) => {
                                const on = e.target.checked;
                                setSelectedRefIds((prev) =>
                                  on ? [...prev, s.id] : prev.filter((id) => id !== s.id),
                                );
                              }}
                            />
                            <span className="truncate flex-1">{s.title}</span>
                            <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${s.htmlContent?.trim() ? 'bg-emerald-500' : 'bg-amber-400'}`} />
                          </label>
                        );
                      })}
                    </div>
                  )}

                  <label className="flex items-center gap-1.5 text-[11px] text-fg-muted cursor-pointer select-none">
                    <input
                      type="checkbox"
                      className="accent-primary-600"
                      checked={reviewFirst}
                      disabled={planBusy}
                      onChange={(e) => setReviewFirst(e.target.checked)}
                    />
                    <span>Tinjau daftar dulu</span>
                  </label>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      className="kf-btn-primary flex-1 !py-1.5 !text-xs"
                      disabled={planBusy || buildBusy || !multiPrompt.trim()}
                      onClick={() =>
                        onRunMultiGen({
                          prompt: multiPrompt.trim(),
                          referenceScreenIds: selectedRefIds,
                          requestedCount: requestedCount === 'auto' ? undefined : Number(requestedCount),
                          reviewFirst,
                        })
                      }
                    >
                      {planBusy ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" /> Merencanakan…
                        </>
                      ) : buildBusy ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" /> Batch berjalan…
                        </>
                      ) : (
                        <>
                          <Sparkles className="w-3.5 h-3.5" />{' '}
                          {reviewFirst ? 'Susun Daftar Screen' : 'Generate Otomatis'}
                        </>
                      )}
                    </button>
                    {planBusy && (
                      <button
                        type="button"
                        className="kf-btn-outline !py-1.5 !px-2.5 !text-xs shrink-0"
                        onClick={onCancelMultiGenPlan}
                      >
                        Batal
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      ) : (
        <div className="flex-1 overflow-y-auto p-2.5 space-y-1">
          {layers.map((layer, idx) => (
            <button
              key={`${layer.uid}-${idx}`}
              type="button"
              onClick={() => {
                onSelectLayerUid(layer.uid, layer.tag, layer.snippet);
                onCloseMobile();
              }}
              style={{ paddingLeft: `${8 + layer.depth * 12}px` }}
              className="w-full flex items-center justify-between gap-1.5 pr-2 py-1.5 rounded-lg text-left hover:bg-panel-subtle transition cursor-pointer group"
            >
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-[10px] font-mono text-primary-600 dark:text-primary-400 shrink-0">&lt;{layer.tag}&gt;</span>
                <span className="text-xs font-mono text-fg truncate">{layer.uid}</span>
              </div>
              {layer.sharedPart && (
                <span className="kf-badge bg-panel-subtle border border-line text-[9px] text-fg-subtle shrink-0">
                  {layer.sharedPart}
                </span>
              )}
            </button>
          ))}
          {!layers.length && (
            <p className="text-xs text-fg-subtle text-center py-8">
              Belum ada layer terdeteksi. Pastikan layar memiliki elemen HTML dengan atribut <code className="font-mono">data-uid</code>.
            </p>
          )}
        </div>
      )}

      {/* Bottom Sticky Actions */}
      {canEdit && (
        <div className="p-3 border-t border-line space-y-2 shrink-0 bg-panel-subtle/30">
          <button
            type="button"
            className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border border-primary-300 bg-primary-50/70 hover:bg-primary-100/70 text-primary-700 dark:text-primary-300 transition cursor-pointer"
            onClick={() => {
              setView('screens');
              onToggleMultiGen(!multiGenOpen);
            }}
          >
            <Sparkles className="w-3.5 h-3.5" /> AI Generate Banyak Screen
          </button>
          <button type="button" className="kf-btn-outline w-full !py-2 !text-xs" onClick={onOpenAddModal}>
            <Plus className="w-3.5 h-3.5" /> Tambah Screen
          </button>
          {hasPrd && (
            <button
              type="button"
              className="kf-btn-primary w-full !py-2 !text-xs"
              disabled={buildBusy}
              onClick={onBuildAll}
            >
              {buildBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wand2 className="w-3.5 h-3.5" />}
              {buildBusy ? 'Membangun…' : 'Desain Semua Halaman'}
            </button>
          )}
          <button type="button" className="kf-btn-ghost w-full !py-1.5 !text-xs" onClick={onOpenPrd}>
            <FileText className="w-3.5 h-3.5" /> PRD, Tokens & Skills
          </button>
        </div>
      )}
    </div>
  );

  return (
    <>
      <aside className="hidden md:flex w-64 shrink-0 border-r border-line flex-col overflow-hidden">
        {content}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div className="fixed inset-0 bg-black/50 backdrop-blur-xs" onClick={onCloseMobile} />
          <aside className="relative z-10 w-72 max-w-[85vw] h-full border-r border-line shadow-2xl kf-fade-in">
            {content}
          </aside>
        </div>
      )}
    </>
  );
}

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { GripVertical, ExternalLink, ArrowRight, Unlink, Layers } from 'lucide-react';
import type { ScreenRow } from '../../lib/api';
import { formatTokensCss, sanitizePreviewHtml } from '../../lib/sanitizeHtml';
import { buildFontsHeadTags } from '../../../../shared/fonts';

interface Props {
  screens: ScreenRow[];
  activeScreenId?: string;
  tokens: Record<string, string>;
  darkPreview: boolean;
  canEdit: boolean;
  onSelectScreen: (id: string) => void;
  onOpenCanvas: (id: string) => void;
  onReorder: (screenIds: string[]) => void;
}

interface Edge {
  fromId: string;
  toId: string;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
}

function extractNavSlugsFromHtml(html: string): string[] {
  if (!html) return [];
  const slugs = new Set<string>();
  for (const m of html.matchAll(/data-nav=["']([^"']+)["']/g)) {
    const s = m[1].trim();
    if (s) slugs.add(s);
  }
  return [...slugs];
}

function miniSrcdoc(html: string, tokens: Record<string, string>, darkPreview: boolean): string {
  const tokensCss = formatTokensCss(tokens);
  const safe = sanitizePreviewHtml(html);
  return `<!doctype html><html class="${darkPreview ? 'dark' : ''}"><head><meta charset="utf-8"><script src="https://cdn.tailwindcss.com"></script><script>try{tailwind.config={darkMode:'class'};}catch(e){}</script>${buildFontsHeadTags(tokens)}<style>:root{${tokensCss}}html,body{margin:0;padding:0;overflow:hidden;}</style></head><body>${safe}</body></html>`;
}

export default function FlowMapBoard({
  screens,
  activeScreenId,
  tokens,
  darkPreview,
  canEdit,
  onSelectScreen,
  onOpenCanvas,
  onReorder,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [edges, setEdges] = useState<Edge[]>([]);
  const [svgSize, setSvgSize] = useState({ w: 0, h: 0 });

  const slugMap = useMemo(() => new Map(screens.map((s) => [s.slug, s])), [screens]);

  const screenLinks = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const s of screens) {
      map.set(s.id, extractNavSlugsFromHtml(s.htmlContent));
    }
    return map;
  }, [screens]);

  const computeEdges = () => {
    const root = containerRef.current;
    if (!root) return;
    const rootRect = root.getBoundingClientRect();
    setSvgSize({ w: root.scrollWidth, h: root.scrollHeight });
    const next: Edge[] = [];
    for (const s of screens) {
      const fromEl = cardRefs.current.get(s.id);
      if (!fromEl) continue;
      const fr = fromEl.getBoundingClientRect();
      const fromCx = fr.left - rootRect.left + root.scrollLeft + fr.width / 2;
      const fromCy = fr.top - rootRect.top + root.scrollTop + fr.height / 2;
      const navs = screenLinks.get(s.id) || [];
      for (const slug of navs) {
        const target = slugMap.get(slug);
        if (!target || target.id === s.id) continue;
        const toEl = cardRefs.current.get(target.id);
        if (!toEl) continue;
        const tr = toEl.getBoundingClientRect();
        const toCx = tr.left - rootRect.left + root.scrollLeft + tr.width / 2;
        const toCy = tr.top - rootRect.top + root.scrollTop + tr.height / 2;
        const goRight = toCx >= fromCx;
        next.push({
          fromId: s.id,
          toId: target.id,
          fromX: goRight ? fr.right - rootRect.left + root.scrollLeft : fr.left - rootRect.left + root.scrollLeft,
          fromY: fromCy,
          toX: goRight ? tr.left - rootRect.left + root.scrollLeft : tr.right - rootRect.left + root.scrollLeft,
          toY: toCy,
        });
      }
    }
    setEdges(next);
  };

  useLayoutEffect(() => {
    computeEdges();
  }, [screens, screenLinks]);

  useEffect(() => {
    const root = containerRef.current;
    if (!root) return;
    const ro = new ResizeObserver(computeEdges);
    ro.observe(root);
    window.addEventListener('resize', computeEdges);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', computeEdges);
    };
  }, [screens]);

  const handleDrop = (targetId: string) => {
    if (!canEdit || !dragId || dragId === targetId) return;
    const list = screens.map((s) => s.id);
    const fromIdx = list.indexOf(dragId);
    const toIdx = list.indexOf(targetId);
    if (fromIdx === -1 || toIdx === -1) return;
    const [moved] = list.splice(fromIdx, 1);
    list.splice(toIdx, 0, moved);
    setDragId(null);
    onReorder(list);
  };

  if (!screens.length) {
    return (
      <div className="flex-1 kf-dot-grid flex items-center justify-center p-6">
        <div className="kf-panel p-8 max-w-md text-center space-y-2">
          <Layers className="w-8 h-8 text-primary-500 mx-auto" />
          <p className="font-bold text-sm">Belum ada screen untuk ditampilkan di Flow Map</p>
          <p className="text-xs text-fg-muted">Tambahkan atau generate minimal satu screen terlebih dahulu.</p>
        </div>
      </div>
    );
  }

  return (
    <div ref={containerRef} className="flex-1 overflow-auto kf-dot-grid relative p-6 sm:p-10">
      {/* SVG Arrow Layer */}
      {svgSize.w > 0 && (
        <svg
          width={svgSize.w}
          height={svgSize.h}
          className="pointer-events-none absolute inset-0 z-10 overflow-visible"
        >
          <defs>
            <marker id="kf-arrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
              <path d="M0,0 L8,4 L0,8 Z" fill="var(--color-primary-500)" />
            </marker>
            <marker id="kf-arrow-dim" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto">
              <path d="M0,0 L7,3.5 L0,7 Z" fill="var(--color-fg-subtle)" opacity="0.45" />
            </marker>
          </defs>
          {edges.map((e, i) => {
            const dx = Math.max(40, Math.abs(e.toX - e.fromX) * 0.45);
            const c1x = e.toX >= e.fromX ? e.fromX + dx : e.fromX - dx;
            const c2x = e.toX >= e.fromX ? e.toX - dx : e.toX + dx;
            const active = hoveredId === e.fromId || hoveredId === e.toId || activeScreenId === e.fromId;
            return (
              <path
                key={`${e.fromId}-${e.toId}-${i}`}
                d={`M ${e.fromX} ${e.fromY} C ${c1x} ${e.fromY}, ${c2x} ${e.toY}, ${e.toX} ${e.toY}`}
                fill="none"
                stroke={active ? 'var(--color-primary-500)' : 'var(--color-fg-subtle)'}
                strokeOpacity={active ? 0.9 : 0.35}
                strokeWidth={active ? 2.2 : 1.5}
                strokeDasharray={active ? undefined : '4 4'}
                markerEnd={active ? 'url(#kf-arrow)' : 'url(#kf-arrow-dim)'}
              />
            );
          })}
        </svg>
      )}

      <div className="relative z-20 max-w-6xl mx-auto">
        <div className="mb-5 flex items-center justify-between gap-2 flex-wrap">
          <div>
            <h2 className="text-sm font-bold text-fg">All-Screens Flow Map</h2>
            <p className="text-xs text-fg-muted">
              Garis menunjukkan navigasi antar-layar (<code className="font-mono">data-nav</code>).
              {canEdit ? ' Drag kartu untuk mengubah urutan screen.' : ''}
            </p>
          </div>
          <span className="kf-badge bg-panel border border-line text-fg-muted">
            {screens.length} layar · {edges.length} koneksi navigasi
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-7">
          {screens.map((s, idx) => {
            const navs = screenLinks.get(s.id) || [];
            const active = s.id === activeScreenId;
            return (
              <div
                key={s.id}
                ref={(el) => {
                  if (el) cardRefs.current.set(s.id, el);
                  else cardRefs.current.delete(s.id);
                }}
                draggable={canEdit}
                onDragStart={() => setDragId(s.id)}
                onDragEnd={() => setDragId(null)}
                onDragOver={(e) => {
                  if (canEdit) e.preventDefault();
                }}
                onDrop={() => handleDrop(s.id)}
                onMouseEnter={() => setHoveredId(s.id)}
                onMouseLeave={() => setHoveredId(null)}
                onClick={() => onSelectScreen(s.id)}
                onDoubleClick={() => onOpenCanvas(s.id)}
                className={`kf-panel overflow-hidden transition cursor-pointer flex flex-col ${
                  active ? 'ring-2 ring-primary-500 border-primary-500 shadow-lg' : 'hover:border-line-strong hover:shadow-md'
                } ${dragId === s.id ? 'opacity-50' : ''}`}
              >
                {/* Card Header */}
                <div className="px-3.5 py-2.5 border-b border-line bg-panel-subtle/50 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    {canEdit && <GripVertical className="w-4 h-4 text-fg-subtle cursor-grab shrink-0" />}
                    <span className="w-5 h-5 rounded-md bg-primary-600 text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-fg truncate">{s.title}</p>
                      <p className="text-[10px] font-mono text-fg-subtle truncate">/{s.slug}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenCanvas(s.id);
                    }}
                    className="kf-btn-outline !py-1 !px-2 !text-[11px] shrink-0"
                  >
                    Buka <ExternalLink className="w-3 h-3" />
                  </button>
                </div>

                {/* Miniature Preview */}
                <div className="relative h-44 bg-white dark:bg-zinc-950 overflow-hidden border-b border-line">
                  {s.htmlContent?.trim() ? (
                    <div
                      className="origin-top-left pointer-events-none"
                      style={{ width: 1280, height: 760, transform: 'scale(0.24)' }}
                    >
                      <iframe
                        title={`flow-${s.slug}`}
                        srcDoc={miniSrcdoc(s.htmlContent, tokens, darkPreview)}
                        sandbox="allow-scripts"
                        className="w-full h-full border-0"
                      />
                    </div>
                  ) : (
                    <div className="h-full flex items-center justify-center text-xs text-fg-subtle bg-panel-subtle/40">
                      Belum ada desain
                    </div>
                  )}
                </div>

                {/* Outgoing Links */}
                <div className="px-3.5 py-2.5 flex flex-wrap gap-1.5 items-center min-h-10 bg-panel">
                  {navs.length === 0 ? (
                    <span className="text-[11px] text-fg-subtle">Tidak ada tautan keluar</span>
                  ) : (
                    navs.map((slug) => {
                      const ok = slugMap.has(slug);
                      return (
                        <span
                          key={slug}
                          className={`kf-badge text-[10px] ${
                            ok
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                          }`}
                        >
                          {ok ? <ArrowRight className="w-2.5 h-2.5" /> : <Unlink className="w-2.5 h-2.5" />}
                          /{slug}
                        </span>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Pin as PinIcon, Eye, MousePointerClick, Hand, RefreshCw, CheckCircle2, AlertTriangle, ScanSearch,
} from 'lucide-react';
import { useCanvas, VIEWPORT_WIDTH, type CanvasMode } from '../lib/store';
import { CANVAS_BRIDGE } from '../canvas/bridgeScript';
import { formatTokensCss, sanitizePreviewHtml } from '../lib/sanitizeHtml';
import { buildFontsHeadTags } from '../../../shared/fonts';
import type { HostToBridge, BridgeToHost } from '../../../shared/types';

interface Props {
  html: string;
  screenTitle?: string;
  screenSlug?: string;
  tokens: Record<string, string>;
  pins?: { id: string; xPct: number; yPct: number; status: string; label: string; targetUid?: string }[];
  allowEdit?: boolean;
  allowAnnotate?: boolean;
  onPinClick?: (id: string) => void;
  onLintClick?: () => void;
  onBridge: (msg: BridgeToHost & { type: string }) => void;
}

const MODE_ITEMS: { id: CanvasMode; label: string; shortcut: string; icon: typeof Eye; title: string }[] = [
  { id: 'preview', label: 'Preview', shortcut: 'V', icon: Eye, title: 'Mode Preview — klik link navigasi antar layar (V)' },
  { id: 'annotate', label: 'Pin', shortcut: 'C', icon: PinIcon, title: 'Mode Annotate — klik elemen untuk pin komentar AI (C)' },
  { id: 'direct-edit', label: 'Edit', shortcut: 'E', icon: MousePointerClick, title: 'Mode Direct Edit — edit teks/style 0 token (E)' },
  { id: 'inspect', label: 'Dev', shortcut: 'I', icon: ScanSearch, title: 'Mode Dev Inspect — ukuran, jarak, padding & copy kode (I)' },
  { id: 'pan', label: 'Geser', shortcut: 'H', icon: Hand, title: 'Mode Geser — drag kanvas atau tahan Space (H)' },
];

export default function CanvasBoard({
  html,
  screenTitle,
  screenSlug,
  tokens,
  pins,
  allowEdit = true,
  allowAnnotate = true,
  onPinClick,
  onLintClick,
  onBridge,
}: Props) {
  const {
    zoom, setZoom, viewport, darkPreview, mode, setMode, autoFit, setAutoFit,
    fitMode, deviceChrome, highlightUid, lintIssues,
  } = useCanvas();

  const iframeRef = useRef<HTMLIFrameElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const [contentH, setContentH] = useState(720);
  const [boardSize, setBoardSize] = useState({ w: 0, h: 0 });
  const [spaceDown, setSpaceDown] = useState(false);
  const [dragging, setDragging] = useState(false);
  const dragOrigin = useRef<{ x: number; y: number; left: number; top: number } | null>(null);

  const frameW = VIEWPORT_WIDTH[viewport];
  const chromeTopH = !deviceChrome ? 0 : viewport === 'desktop' ? 36 : viewport === 'tablet' ? 22 : 28;
  const chromeBottomH = !deviceChrome ? 0 : viewport === 'mobile' ? 18 : 0;
  const totalH = Math.max(640, contentH) + chromeTopH + chromeBottomH;

  const initialTokensRef = useRef(tokens);
  initialTokensRef.current = tokens;
  const fontKey = `${tokens['--font-pair'] || ''}|${tokens['--font-heading'] || ''}|${tokens['--font-body'] || ''}`;
  const srcdoc = useMemo(() => {
    const tokensCss = formatTokensCss(initialTokensRef.current);
    const safeHtml = sanitizePreviewHtml(html);
    return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<script src="https://cdn.tailwindcss.com"></script>
<script>try{tailwind.config={darkMode:'class'};}catch(e){}</script>
${buildFontsHeadTags(initialTokensRef.current)}
<style>
:root { ${tokensCss} --kf-tap-hl: #4f46e5; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; min-height: 100%; }
body[data-kf-mode="annotate"] *, body[data-kf-mode="direct-edit"] * { cursor: crosshair !important; }
body[data-kf-mode="inspect"] * { cursor: default !important; }
body[data-kf-mode="annotate"] [data-uid]:hover, body[data-kf-mode="direct-edit"] [data-uid]:hover {
  outline: 2px dashed rgba(99,102,241,.8) !important; outline-offset: 2px;
}
</style>
</head><body>
${safeHtml}
${CANVAS_BRIDGE}
</body></html>`;
  }, [html, fontKey]);

  useEffect(() => {
    setReady(false);
  }, [srcdoc]);

  const post = (msg: HostToBridge) => iframeRef.current?.contentWindow?.postMessage(msg, '*');

  // Listen to messages from iframe bridge
  useEffect(() => {
    const handler = (ev: MessageEvent) => {
      if (ev.source !== iframeRef.current?.contentWindow) return;
      const msg = ev.data as BridgeToHost & { type: string };
      if (!msg || typeof msg.type !== 'string' || !msg.type.startsWith('KF_')) return;
      if (msg.type === 'KF_READY') setReady(true);
      onBridge(msg);
    };
    window.addEventListener('message', handler);
    return () => window.removeEventListener('message', handler);
  }, [onBridge]);

  // Push mode / tokens / highlight / readonly once ready
  useEffect(() => {
    if (!iframeRef.current?.contentWindow || !ready) return;
    post({ type: 'KF_SET_MODE', mode: mode === 'pan' ? 'preview' : mode });
  }, [mode, ready]);

  useEffect(() => {
    if (!iframeRef.current?.contentWindow || !ready) return;
    post({ type: 'KF_SET_READONLY', readOnly: !allowEdit });
  }, [allowEdit, ready]);

  useEffect(() => {
    if (!iframeRef.current?.contentWindow || !ready) return;
    post({ type: 'KF_UPDATE_TOKENS', cssVars: tokens, darkMode: darkPreview });
  }, [tokens, darkPreview, ready]);

  useEffect(() => {
    if (!iframeRef.current?.contentWindow || !ready) return;
    post({ type: 'KF_HIGHLIGHT_UID', uid: highlightUid });
  }, [highlightUid, ready]);

  // Measure board container size dynamically (reacts to sidebar open/close & window resize)
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const update = () => setBoardSize({ w: el.clientWidth, h: el.clientHeight });
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Measure iframe content height with two-point solve (prevents vh feedback loop)
  useEffect(() => {
    const frame = iframeRef.current;
    if (!frame) return;
    let cancelled = false;
    let last = -1;
    let stable = 0;
    let tries = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const readAt = (h: number) => {
      frame.style.height = `${h}px`;
      void frame.offsetHeight;
      const doc = frame.contentDocument;
      if (!doc?.body) return 0;
      return Math.max(doc.body.scrollHeight, doc.documentElement?.scrollHeight || 0);
    };

    const run = () => {
      if (cancelled) return;
      try {
        if (!frame.contentDocument?.body) {
          if (tries++ < 40) timer = setTimeout(run, 120);
          return;
        }
        const c1 = readAt(800);
        const c2 = readAt(1400);
        const k = (c2 - c1) / 600;
        let h: number;
        if (k > 0.95) {
          h = Math.max(c2, 640);
        } else {
          const base = c1 - k * 800;
          h = Math.round(base / Math.max(0.05, 1 - k));
        }
        h = Math.min(12000, Math.max(640, h));
        frame.style.height = `${h}px`;
        if (Math.abs(h - last) > 2) {
          last = h;
          stable = 0;
          setContentH(h);
        } else if (++stable >= 2) {
          return;
        }
      } catch {
        return;
      }
      if (tries++ < 30) timer = setTimeout(run, 320);
    };

    frame.addEventListener('load', run);
    run();
    return () => {
      cancelled = true;
      clearTimeout(timer);
      frame.removeEventListener('load', run);
    };
  }, [srcdoc]);

  // Smart Auto-Fit (Fit-Width by default so pages are sharp & readable, or Fit-Page for overview)
  useEffect(() => {
    if (!autoFit || !boardSize.w) return;
    const availW = Math.max(200, boardSize.w - 72);
    const availH = Math.max(200, boardSize.h - 140);
    if (fitMode === 'width') {
      setZoom(Math.min(1, Math.max(0.25, availW / frameW)));
    } else {
      setZoom(Math.min(1, Math.max(0.2, Math.min(availW / frameW, availH / totalH))));
    }
  }, [autoFit, fitMode, boardSize, frameW, totalH, setZoom]);

  // Spacebar temporary Pan support (ignores inputs/textareas)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        tag === 'BUTTON' ||
        tag === 'A' ||
        target?.getAttribute('role') === 'button' ||
        target?.isContentEditable
      ) {
        return;
      }
      e.preventDefault();
      setSpaceDown(true);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpaceDown(false);
    };
    const onBlur = () => setSpaceDown(false);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  const panActive = mode === 'pan' || spaceDown;

  const startDrag = (e: React.PointerEvent) => {
    if (!panActive && e.button !== 1) return;
    const wrap = wrapRef.current;
    if (!wrap) return;
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setDragging(true);
    dragOrigin.current = { x: e.clientX, y: e.clientY, left: wrap.scrollLeft, top: wrap.scrollTop };
  };

  const moveDrag = (e: React.PointerEvent) => {
    if (!dragging || !dragOrigin.current || !wrapRef.current) return;
    wrapRef.current.scrollLeft = dragOrigin.current.left - (e.clientX - dragOrigin.current.x);
    wrapRef.current.scrollTop = dragOrigin.current.top - (e.clientY - dragOrigin.current.y);
  };

  const endDrag = () => {
    setDragging(false);
    dragOrigin.current = null;
  };

  const scaledW = Math.round(frameW * zoom);
  const scaledH = Math.round(totalH * zoom);

  return (
    <div className="relative flex-1 flex min-h-0 overflow-hidden">
      <div
        ref={wrapRef}
        className={`flex-1 overflow-auto kf-dot-grid relative select-none ${
          panActive ? (dragging ? 'cursor-grabbing' : 'cursor-grab') : ''
        }`}
        onWheel={(e) => {
          if (e.ctrlKey || e.metaKey) {
            e.preventDefault();
            setAutoFit(false);
            setZoom(zoom - e.deltaY * 0.002);
          }
        }}
        onPointerDown={(e) => {
          if (e.button === 1 || (panActive && e.target === wrapRef.current)) startDrag(e);
        }}
        onPointerMove={moveDrag}
        onPointerUp={endDrag}
        onDoubleClick={(e) => {
          if (e.target === e.currentTarget) setAutoFit(true);
        }}
      >
        <div className="min-w-full min-h-full px-6 sm:px-10 pt-6 pb-28 flex flex-col items-center">
          {/* Artboard Header Info (unscaled, sharp) */}
          <div
            className="flex items-center justify-between gap-3 mb-2.5 text-xs text-fg-muted"
            style={{ width: Math.max(260, Math.min(scaledW, 1440)) }}
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-semibold text-fg truncate">{screenTitle || 'Preview'}</span>
              {screenSlug && (
                <span className="font-mono text-[11px] text-fg-subtle truncate hidden sm:inline">/{screenSlug}</span>
              )}
              {darkPreview && (
                <span className="kf-badge bg-zinc-800 text-zinc-200 dark:bg-zinc-700 text-[10px]">Dark Preview</span>
              )}
            </div>
            <span className="font-mono text-[11px] text-fg-subtle tabular-nums shrink-0">
              {frameW} × {contentH}px · {Math.round(zoom * 100)}%
            </span>
          </div>

          {/* Exact-size wrapper eliminating blank transform voids & scroll clipping */}
          <div className="relative shrink-0 mx-auto" style={{ width: scaledW, height: scaledH }}>
            <div
              style={{
                width: frameW,
                height: totalH,
                transform: `scale(${zoom})`,
                transformOrigin: 'top left',
              }}
              className={`bg-white dark:bg-zinc-950 overflow-hidden shadow-[0_24px_60px_-15px_rgba(15,23,42,0.22)] dark:shadow-[0_24px_60px_-15px_rgba(0,0,0,0.7)] ring-1 ring-black/10 dark:ring-white/10 transition-shadow ${
                deviceChrome ? (viewport === 'mobile' ? 'rounded-[32px]' : viewport === 'tablet' ? 'rounded-2xl' : 'rounded-xl') : 'rounded-lg'
              }`}
            >
              {/* Optional Realistic Device Chrome */}
              {deviceChrome && viewport === 'desktop' && (
                <div className="h-9 px-3.5 bg-slate-100 dark:bg-zinc-900 border-b border-slate-200 dark:border-zinc-800 flex items-center gap-3">
                  <div className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-rose-400" />
                    <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
                  </div>
                  <div className="flex-1 max-w-md mx-auto h-6 rounded-md bg-white dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 px-3 flex items-center justify-center text-[11px] font-mono text-slate-500 dark:text-zinc-400 truncate">
                    kanvasforge.app/{screenSlug || 'preview'}
                  </div>
                </div>
              )}

              {deviceChrome && viewport === 'tablet' && (
                <div className="h-[22px] bg-zinc-900 flex items-center justify-center">
                  <span className="w-2 h-2 rounded-full bg-zinc-700" />
                </div>
              )}

              {deviceChrome && viewport === 'mobile' && (
                <div className="h-7 bg-zinc-950 px-5 flex items-center justify-between text-[10px] font-semibold text-white">
                  <span>9:41</span>
                  <span className="w-16 h-3.5 rounded-full bg-zinc-800" />
                  <span>5G</span>
                </div>
              )}

              {/* Iframe + Pin Layer (1:1 coordinate match) */}
              <div className="relative" style={{ height: contentH }}>
                <iframe
                  ref={iframeRef}
                  title="canvas"
                  srcDoc={srcdoc}
                  sandbox="allow-scripts allow-same-origin"
                  className="w-full bg-white dark:bg-zinc-950 block"
                  style={{ border: 0, height: contentH }}
                />

                {/* Transparent pan shield over iframe when panning */}
                {panActive && (
                  <div
                    className={`absolute inset-0 z-20 ${dragging ? 'cursor-grabbing' : 'cursor-grab'}`}
                    onPointerDown={startDrag}
                    onPointerMove={moveDrag}
                    onPointerUp={endDrag}
                  />
                )}

                {/* Pin Overlays */}
                {pins?.map((p, idx) => {
                  const isHighlighted = !!p.targetUid && p.targetUid === highlightUid;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onPinClick?.(p.id);
                      }}
                      title={`#${idx + 1}: ${p.label}`}
                      className={`absolute z-10 w-7 h-7 -ml-3.5 -mt-7 rounded-full flex items-center justify-center text-white text-[11px] font-bold shadow-lg ring-2 ring-white transition-transform duration-150 hover:scale-110 cursor-pointer ${
                        p.status === 'resolved' ? 'bg-emerald-500' : 'bg-rose-500'
                      } ${isHighlighted ? 'scale-125 ring-4 ring-primary-400' : ''}`}
                      style={{ left: `${p.xPct}%`, top: `${p.yPct}%` }}
                    >
                      {idx + 1}
                    </button>
                  );
                })}
              </div>

              {deviceChrome && viewport === 'mobile' && (
                <div className="h-[18px] bg-zinc-950 flex items-center justify-center">
                  <span className="w-24 h-1 rounded-full bg-zinc-600" />
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Floating Studio Dock (never covers the top navbar of the generated UI!) */}
      <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20 max-w-[calc(100%-20px)] pointer-events-none">
        <div className="pointer-events-auto kf-glass rounded-2xl border px-2 py-1.5 flex items-center gap-1.5 flex-wrap justify-center">
          <div className="flex items-center gap-0.5">
            {MODE_ITEMS.filter(
              (item) => (allowEdit || item.id !== 'direct-edit') && (allowAnnotate || item.id !== 'annotate'),
            ).map((item) => {
              const Icon = item.icon;
              const active = mode === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  title={item.title}
                  onClick={() => setMode(item.id)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
                    active
                      ? 'bg-primary-600 text-white shadow-sm'
                      : 'text-fg-muted hover:text-fg hover:bg-panel-hover'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{item.label}</span>
                  <kbd
                    className={`hidden md:inline-flex items-center justify-center px-1 rounded text-[10px] font-mono ${
                      active ? 'bg-white/20 text-white' : 'bg-panel-subtle text-fg-subtle border border-line'
                    }`}
                  >
                    {item.shortcut}
                  </kbd>
                </button>
              );
            })}
          </div>

          {allowEdit && (
            <>
              <span className="w-px h-5 bg-line mx-0.5 hidden sm:block" />

              <button
                type="button"
                onClick={onLintClick}
                title="Lihat laporan linter halaman"
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
                  lintIssues.length
                    ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400 hover:bg-amber-500/25'
                    : 'text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10'
                }`}
              >
                {lintIssues.length ? (
                  <>
                    <AlertTriangle className="w-3.5 h-3.5" />
                    <span>{lintIssues.length} lint</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">0 issue</span>
                  </>
                )}
              </button>

              <button
                type="button"
                title="Jalankan ulang linter"
                onClick={() => post({ type: 'KF_RUN_LINT' })}
                className="kf-btn-ghost !p-1.5 !rounded-xl"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

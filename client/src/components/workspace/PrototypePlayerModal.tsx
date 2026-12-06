import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  X, ArrowLeft, ArrowRight, RotateCcw, Monitor, Tablet, Smartphone,
  Sun, Moon, Sparkles, Download, Loader2, Play,
} from 'lucide-react';
import { CANVAS_BRIDGE } from '../../canvas/bridgeScript';
import { sanitizePreviewHtml } from '../../lib/sanitizeHtml';
import { buildFontsHeadTags } from '../../../../shared/fonts';
import { VIEWPORT_WIDTH } from '../../lib/store';
import { toast } from '../../lib/toast';
import type { BridgeToHost, HostToBridge } from '../../../../shared/types';

export interface PrototypeScreenItem {
  id: string;
  slug: string;
  title: string;
  htmlContent?: string;
}

interface Props {
  projectId?: string;
  projectName: string;
  screens: PrototypeScreenItem[];
  initialScreenId?: string;
  tokens: Record<string, string>;
  initialDarkPreview?: boolean;
  fetchScreenHtml?: (screenId: string) => Promise<string>;
  allowDownloadZip?: boolean;
  onClose: () => void;
}

export default function PrototypePlayerModal({
  projectId,
  projectName,
  screens,
  initialScreenId,
  tokens,
  initialDarkPreview = false,
  fetchScreenHtml,
  allowDownloadZip = false,
  onClose,
}: Props) {
  const initialIndex = Math.max(
    0,
    screens.findIndex((s) => s.id === initialScreenId),
  );

  const [history, setHistory] = useState<number[]>([initialIndex]);
  const [hPtr, setHPtr] = useState(0);
  const [viewport, setViewport] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');
  const [darkPreview, setDarkPreview] = useState(initialDarkPreview);
  const [ready, setReady] = useState(false);
  const [contentH, setContentH] = useState(760);
  const [downloading, setDownloading] = useState(false);
  const [loadingHtml, setLoadingHtml] = useState(false);
  const [htmlCache, setHtmlCache] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    for (const s of screens) {
      if (s.htmlContent) map[s.id] = s.htmlContent;
    }
    return map;
  });

  const iframeRef = useRef<HTMLIFrameElement>(null);
  const activeIdx = history[hPtr] ?? 0;
  const activeScreen = screens[activeIdx] || screens[0];

  const post = useCallback((msg: HostToBridge) => {
    iframeRef.current?.contentWindow?.postMessage(msg, '*');
  }, []);

  // Lazily fetch screen HTML when opened from lightweight endpoints (e.g. SharePage)
  useEffect(() => {
    if (!activeScreen || !fetchScreenHtml) return;
    if (htmlCache[activeScreen.id] !== undefined) return;
    let cancelled = false;
    setLoadingHtml(true);
    fetchScreenHtml(activeScreen.id)
      .then((html) => {
        if (!cancelled) {
          setHtmlCache((prev) => ({ ...prev, [activeScreen.id]: html }));
        }
      })
      .catch(() => {
        if (!cancelled) toast.error('Gagal memuat konten layar');
      })
      .finally(() => {
        if (!cancelled) setLoadingHtml(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeScreen?.id, fetchScreenHtml, htmlCache]);

  const navigateToIndex = useCallback(
    (nextIdx: number) => {
      if (nextIdx < 0 || nextIdx >= screens.length || nextIdx === activeIdx) return;
      setHistory((prev) => [...prev.slice(0, hPtr + 1), nextIdx]);
      setHPtr((p) => p + 1);
    },
    [screens.length, activeIdx, hPtr],
  );

  const canBack = hPtr > 0;
  const canForward = hPtr < history.length - 1;
  const goBack = useCallback(() => {
    if (canBack) setHPtr((p) => p - 1);
  }, [canBack]);
  const goForward = useCallback(() => {
    if (canForward) setHPtr((p) => p + 1);
  }, [canForward]);
  const restart = () => {
    setHistory([initialIndex]);
    setHPtr(0);
  };

  const activeHtml = (activeScreen && (htmlCache[activeScreen.id] ?? activeScreen.htmlContent)) || '';

  const srcdoc = useMemo(() => {
    const tokensCss = Object.entries(tokens)
      .map(([k, v]) => `${k}: ${v};`)
      .join(' ');
    const safeHtml = activeHtml.trim()
      ? sanitizePreviewHtml(activeHtml)
      : '<div style="padding:48px;text-align:center;color:#64748b;font-family:sans-serif">Layar ini belum memiliki desain HTML.</div>';
    return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<script src="https://cdn.tailwindcss.com"></script>
<script>try{tailwind.config={darkMode:'class'};}catch(e){}</script>
${buildFontsHeadTags(tokens)}
<style>
:root { ${tokensCss} }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; min-height: 100%; }
[data-nav] { cursor: pointer !important; }
</style>
</head><body>
${safeHtml}
${CANVAS_BRIDGE}
</body></html>`;
  }, [activeHtml, tokens]);

  useEffect(() => {
    setReady(false);
    setContentH(760);
  }, [srcdoc]);

  useEffect(() => {
    if (!ready) return;
    post({ type: 'KF_SET_MODE', mode: 'preview' });
    post({ type: 'KF_SET_READONLY', readOnly: true });
    post({ type: 'KF_SET_PROTOTYPE', enabled: true });
    post({ type: 'KF_UPDATE_TOKENS', cssVars: tokens, darkMode: darkPreview });
  }, [ready, tokens, darkPreview, post]);

  useEffect(() => {
    const handler = (ev: MessageEvent) => {
      const msg = ev.data as BridgeToHost & { type: string };
      if (!msg || typeof msg.type !== 'string' || !msg.type.startsWith('KF_')) return;
      if (msg.type === 'KF_READY') setReady(true);
      if (msg.type === 'KF_NAVIGATE' && 'slug' in msg) {
        const targetIdx = screens.findIndex((s) => s.slug === msg.slug);
        if (targetIdx !== -1) {
          navigateToIndex(targetIdx);
        } else {
          toast.info(`Target "/${msg.slug}" belum dibuat`);
          post({ type: 'KF_FLASH_HOTSPOTS' });
        }
      }
    };
    window.addEventListener('message', handler);
    return () => window.removeEventListener('message', handler);
  }, [screens, navigateToIndex, post]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key.toLowerCase() === 'h') {
        e.preventDefault();
        post({ type: 'KF_FLASH_HOTSPOTS' });
      } else if (e.altKey && e.key === 'ArrowLeft') {
        e.preventDefault();
        goBack();
      } else if (e.altKey && e.key === 'ArrowRight') {
        e.preventDefault();
        goForward();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, post, goBack, goForward]);

  const measureFrame = () => {
    try {
      const doc = iframeRef.current?.contentDocument;
      if (!doc) return;
      const h = Math.max(760, doc.body?.scrollHeight || 0, doc.documentElement?.scrollHeight || 0);
      setContentH(Math.min(12000, h));
    } catch {
      // ignore
    }
  };

  const downloadPrototypeZip = async () => {
    if (!projectId) return;
    setDownloading(true);
    try {
      const res = await fetch(`/api/projects/${projectId}/export/prototype`);
      if (!res.ok) throw new Error('Gagal membuat Prototype ZIP');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${projectName.toLowerCase().replace(/[^a-z0-9_-]+/g, '-') || 'kanvasforge'}-prototype.zip`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success('Prototype interaktif offline (ZIP) berhasil diunduh');
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setDownloading(false);
    }
  };

  const frameWidth = VIEWPORT_WIDTH[viewport];

  return (
    <div className="fixed inset-0 z-50 bg-zinc-950 text-zinc-100 flex flex-col kf-fade-in">
      {/* Top Presentation Bar */}
      <header className="h-14 px-3 sm:px-5 bg-zinc-900/95 border-b border-zinc-800 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-primary-600 text-white flex items-center justify-center shrink-0">
            <Play className="w-3.5 h-3.5 fill-current" />
          </div>
          <span className="font-bold text-sm truncate max-w-36 hidden md:inline">{projectName}</span>

          <div className="flex items-center gap-1 ml-1">
            <button
              type="button"
              disabled={!canBack}
              onClick={goBack}
              title="Kembali (Alt+Left)"
              className="p-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 disabled:opacity-35 transition cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={!canForward}
              onClick={goForward}
              title="Maju (Alt+Right)"
              className="p-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 disabled:opacity-35 transition cursor-pointer"
            >
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={restart}
              title="Mulai ulang flow"
              className="p-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 transition cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          </div>

          <select
            aria-label="Pilih screen prototype"
            value={activeIdx}
            onChange={(e) => navigateToIndex(Number(e.target.value))}
            className="bg-zinc-800 border border-zinc-700 rounded-lg px-2.5 py-1 text-xs font-semibold text-zinc-100 max-w-48 truncate cursor-pointer focus:outline-none"
          >
            {screens.map((s, i) => (
              <option key={s.id} value={i}>
                {s.title} (/{s.slug})
              </option>
            ))}
          </select>

          <span className="text-[11px] font-mono text-zinc-400 tabular-nums hidden sm:inline">
            {activeIdx + 1} / {screens.length}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <div className="hidden sm:flex items-center bg-zinc-800 border border-zinc-700 rounded-xl p-0.5 gap-0.5">
            {([
              ['desktop', Monitor, 'Desktop (1440px)'],
              ['tablet', Tablet, 'Tablet (768px)'],
              ['mobile', Smartphone, 'Mobile (390px)'],
            ] as const).map(([v, Icon, tip]) => (
              <button
                key={v}
                type="button"
                title={tip}
                onClick={() => setViewport(v)}
                className={`p-1.5 rounded-lg transition cursor-pointer ${
                  viewport === v ? 'bg-primary-600 text-white' : 'text-zinc-400 hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setDarkPreview((d) => !d)}
            title="Toggle Dark / Light preview"
            className={`p-2 rounded-xl border text-xs transition cursor-pointer ${
              darkPreview
                ? 'bg-zinc-800 border-zinc-600 text-amber-300'
                : 'bg-zinc-800 border-zinc-700 text-zinc-300 hover:text-white'
            }`}
          >
            {darkPreview ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
          </button>

          <button
            type="button"
            onClick={() => post({ type: 'KF_FLASH_HOTSPOTS' })}
            title="Sorot semua area klik (Shortcut: H)"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/35 text-sky-300 text-xs font-semibold transition cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Hotspots</span>
          </button>

          {allowDownloadZip && projectId && (
            <button
              type="button"
              disabled={downloading}
              onClick={downloadPrototypeZip}
              title="Download Clickable Prototype HTML Offline (0 Token)"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-primary-600 hover:bg-primary-500 text-white text-xs font-semibold transition cursor-pointer disabled:opacity-60"
            >
              {downloading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
              <span className="hidden lg:inline">Export ZIP (0 Token)</span>
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            title="Tutup Presentasi (Esc)"
            className="p-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 hover:text-white transition cursor-pointer ml-1"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Presentation Stage */}
      <main className="flex-1 overflow-auto p-4 sm:p-8 flex justify-center items-start bg-[radial-gradient(rgba(255,255,255,0.08)_1px,transparent_1px)] [background-size:20px_20px]">
        <div
          style={{ width: frameWidth, maxWidth: '100%' }}
          className={`bg-white dark:bg-zinc-950 overflow-hidden shadow-2xl ring-1 ring-white/15 transition-all duration-200 ${
            viewport === 'mobile'
              ? 'rounded-[32px] border-[6px] border-zinc-800'
              : viewport === 'tablet'
                ? 'rounded-2xl border-4 border-zinc-800'
                : 'rounded-xl'
          }`}
        >
          {loadingHtml ? (
            <div className="h-[760px] flex items-center justify-center bg-zinc-900">
              <Loader2 className="w-6 h-6 animate-spin text-primary-500" />
            </div>
          ) : (
            <iframe
              ref={iframeRef}
              title="prototype-player"
              srcDoc={srcdoc}
              onLoad={measureFrame}
              sandbox="allow-scripts allow-same-origin"
              className="w-full block bg-white"
              style={{ border: 0, height: contentH }}
            />
          )}
        </div>
      </main>

      <div className="fixed bottom-3 left-1/2 -translate-x-1/2 px-3.5 py-1.5 rounded-full bg-zinc-900/90 border border-zinc-700/80 text-[11px] text-zinc-400 pointer-events-none hidden sm:block">
        Klik elemen ber-link untuk navigasi · Tekan <kbd className="text-zinc-200 font-mono">H</kbd> sorot hotspot ·{' '}
        <kbd className="text-zinc-200 font-mono">Esc</kbd> keluar
      </div>
    </div>
  );
}

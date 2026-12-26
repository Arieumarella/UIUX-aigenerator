import { useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, Sparkles, X } from 'lucide-react';
import { formatTokensCss, sanitizePreviewHtml } from '../../lib/sanitizeHtml';
import { VIEWPORT_WIDTH } from '../../lib/store';
import { buildFontsHeadTags } from '../../../../shared/fonts';

interface Props {
  screenTitle: string;
  rawStream: string;
  startedAt: number;
  tokens: Record<string, string>;
  darkPreview: boolean;
  viewport: 'desktop' | 'tablet' | 'mobile';
  onCancel: () => void;
}

function cleanStreamingFragment(raw: string): string {
  const noFence = raw
    .replace(/^```[a-zA-Z0-9]*[ \t]*\r?\n?/, '')
    .replace(/\r?\n?[ \t]*```\s*$/, '');
  const firstTag = noFence.indexOf('<');
  if (firstTag === -1) return '';
  let fragment = noFence.slice(firstTag);
  // Drop incomplete trailing partial tag (<div class="...) so raw attributes don't flash mid-token
  const lastOpen = fragment.lastIndexOf('<');
  const lastClose = fragment.lastIndexOf('>');
  if (lastOpen > lastClose) {
    fragment = fragment.slice(0, lastOpen);
  }
  return fragment.trim();
}

export default function StreamingPreviewBoard({
  screenTitle,
  rawStream,
  startedAt,
  tokens,
  darkPreview,
  viewport,
  onCancel,
}: Props) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const lastAppliedAtRef = useRef(0);
  const [boardWidth, setBoardWidth] = useState(900);
  const [contentH, setContentH] = useState(720);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [hasHtml, setHasHtml] = useState(false);

  const frameW = VIEWPORT_WIDTH[viewport];

  // Live elapsed timer
  useEffect(() => {
    setElapsedSec(0);
    const iv = setInterval(() => {
      setElapsedSec((Date.now() - startedAt) / 1000);
    }, 200);
    return () => clearInterval(iv);
  }, [startedAt]);

  // Measure outer board width for clean auto-fit
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const update = () => setBoardWidth(el.clientWidth);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Initialize ONE stable shell srcdoc so Tailwind CDN never reloads per token chunk
  const shellSrcdoc = useMemo(() => {
    const tokensCss = formatTokensCss(tokens);
    return `<!doctype html><html class="${darkPreview ? 'dark' : ''}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<script src="https://cdn.tailwindcss.com"></script>
<script>try{tailwind.config={darkMode:'class'};}catch(e){}</script>
<script src="https://unpkg.com/lucide@latest/dist/umd/lucide.min.js"></script>
${buildFontsHeadTags(tokens)}
<style>
:root { ${tokensCss} }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; min-height: 100%; }
</style>
</head><body class="${darkPreview ? 'bg-zinc-950 text-zinc-100' : 'bg-white text-slate-900'}">
<div id="kf-stream-root"></div>
<script>
window.addEventListener('message', function(ev) {
  if (ev.source !== window.parent || !ev.data) return;
  if (ev.data.type !== 'KF_STREAM_HTML') return;
  var root = document.getElementById('kf-stream-root');
  if (!root) return;
  root.innerHTML = ev.data.html || '';
  try { if (window.lucide) window.lucide.createIcons(); } catch(e) {}
  try { parent.postMessage({ type: 'KF_STREAM_HEIGHT', height: Math.min(10000, Math.max(680, document.body.scrollHeight || 720)) }, '*'); } catch(e) {}
});
</script>
</body></html>`;
  }, [tokens, darkPreview]);

  const [frameReady, setFrameReady] = useState(false);

  useEffect(() => {
    setFrameReady(false);
  }, [shellSrcdoc]);

  useEffect(() => {
    const onMsg = (ev: MessageEvent) => {
      if (ev.source !== iframeRef.current?.contentWindow) return;
      if (ev.data?.type === 'KF_STREAM_HEIGHT' && typeof ev.data.height === 'number') {
        setContentH(Math.min(10000, Math.max(680, ev.data.height)));
      }
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, []);

  // Throttled zero-flash DOM injection via postMessage (keeps iframe sandboxed without allow-same-origin)
  useEffect(() => {
    const inject = () => {
      const fragment = cleanStreamingFragment(rawStream);
      if (!fragment) {
        setHasHtml(false);
        return;
      }
      if (!frameReady || !iframeRef.current?.contentWindow) return;
      setHasHtml(true);
      lastAppliedAtRef.current = Date.now();
      iframeRef.current.contentWindow.postMessage(
        { type: 'KF_STREAM_HTML', html: sanitizePreviewHtml(fragment) },
        '*',
      );
    };

    const elapsed = Date.now() - lastAppliedAtRef.current;
    if (elapsed >= 350) {
      inject();
      return;
    }
    const t = setTimeout(inject, 350 - elapsed);
    return () => clearTimeout(t);
  }, [rawStream, frameReady]);

  const zoom = Math.min(1, Math.max(0.25, Math.max(200, boardWidth - 72) / frameW));
  const scaledW = Math.round(frameW * zoom);
  const scaledH = Math.round(contentH * zoom);
  const approxTokens = Math.max(0, Math.round(rawStream.length / 4));

  return (
    <div ref={wrapRef} className="flex-1 overflow-auto kf-dot-grid relative">
      {/* Live Streaming Telemetry Bar */}
      <div className="sticky top-3 z-20 flex justify-center px-4 pointer-events-none">
        <div className="pointer-events-auto kf-glass rounded-2xl border border-primary-300/60 px-3.5 py-2 shadow-lg flex items-center gap-3 text-xs kf-fade-in">
          <span className="inline-flex items-center gap-1.5 font-bold text-primary-600 dark:text-primary-400">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            Merancang &ldquo;{screenTitle}&rdquo; secara live
          </span>
          <span className="font-mono text-[11px] text-fg-muted tabular-nums">
            {elapsedSec.toFixed(1)}s · ~{approxTokens} tok
          </span>
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex items-center gap-1 rounded-lg bg-red-500/15 hover:bg-red-500/25 text-red-600 dark:text-red-400 px-2 py-0.5 font-semibold transition cursor-pointer"
          >
            <X className="w-3 h-3" /> Batalkan
          </button>
        </div>
      </div>

      <div className="min-w-full px-6 sm:px-10 pt-4 pb-16 flex flex-col items-center">
        <div className="relative shrink-0 mx-auto" style={{ width: scaledW, height: scaledH }}>
          <div
            style={{
              width: frameW,
              height: contentH,
              transform: `scale(${zoom})`,
              transformOrigin: 'top left',
            }}
            className="bg-white dark:bg-zinc-950 rounded-xl overflow-hidden shadow-2xl ring-2 ring-primary-500/40 relative"
          >
            <iframe
              ref={iframeRef}
              title="streaming-canvas"
              srcDoc={shellSrcdoc}
              onLoad={() => setFrameReady(true)}
              sandbox="allow-scripts"
              className="w-full block"
              style={{ border: 0, height: contentH }}
            />

            {!hasHtml && (
              <div className="absolute inset-0 bg-panel/90 backdrop-blur-xs flex flex-col items-center justify-center gap-3 p-8 text-center">
                <div className="w-12 h-12 rounded-2xl bg-primary-50 border border-primary-200 flex items-center justify-center text-primary-600 dark:text-primary-400">
                  <Sparkles className="w-6 h-6 animate-pulse" />
                </div>
                <p className="text-sm font-bold text-fg">Menunggu token pertama dari AI…</p>
                <p className="text-xs text-fg-muted max-w-sm">
                  Tampilan akan langsung dirender di layar ini secara progresif segera setelah HTML mulai mengalir.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

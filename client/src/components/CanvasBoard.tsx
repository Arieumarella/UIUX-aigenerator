import { useEffect, useMemo, useRef, useState } from 'react';
import { Pin as PinIcon } from 'lucide-react';
import { useCanvas, VIEWPORT_WIDTH } from '../lib/store';
import { CANVAS_BRIDGE } from '../canvas/bridgeScript';
import type { HostToBridge, BridgeToHost } from '../../../shared/types';

interface Props {
  html: string;
  tokens: Record<string, string>;
  pins?: { id: string; xPct: number; yPct: number; status: string; label: string }[];
  onPinClick?: (id: string) => void;
  onBridge: (msg: BridgeToHost & { type: string }) => void;
}

// Canvas board hosting the sandboxed srcdoc iframe with native scrolling.
export default function CanvasBoard({ html, tokens, pins, onPinClick, onBridge }: Props) {
  const { zoom, setZoom, viewport, darkPreview, mode, autoFit, setAutoFit, highlightUid, nativeScroll } = useCanvas();
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const [contentH, setContentH] = useState(0);

  const srcdoc = useMemo(() => {
    const tokensCss = Object.entries(tokens).map(([k, v]) => `${k}: ${v};`).join(' ');
    return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<script src="https://cdn.tailwindcss.com"></script>
<script>try{document.addEventListener('DOMContentLoaded',function(){})}catch(e){}</script>
<style>
:root { ${tokensCss} --kf-tap-hl: 3b63f0; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; min-height: 100%; }
body[data-kf-mode="annotate"] *, body[data-kf-mode="direct-edit"] * { cursor: crosshair !important; }
body[data-kf-mode="annotate"] [data-uid]:hover, body[data-kf-mode="direct-edit"] [data-uid]:hover {
  outline: 2px dashed rgba(99,102,241,.7) !important; outline-offset: 1px;
}
</style>
</head><body>
${html}
${CANVAS_BRIDGE}
</body></html>`;
  }, [html, tokens]);

  // postMessage in
  useEffect(() => {
    const handler = (ev: MessageEvent) => {
      const msg = ev.data as BridgeToHost & { type: string };
      if (!msg || typeof msg.type !== 'string' || !msg.type.startsWith('KF_')) return;
      if (msg.type === 'KF_READY') setReady(true);
      onBridge(msg);
    };
    window.addEventListener('message', handler);
    return () => window.removeEventListener('message', handler);
  }, [onBridge]);

  // push mode / tokens / highlight when changed
  useEffect(() => {
    if (!iframeRef.current?.contentWindow || !ready) return;
    post({ type: 'KF_SET_MODE', mode } as HostToBridge);
  }, [mode, ready]);
  useEffect(() => {
    if (!iframeRef.current?.contentWindow || !ready) return;
    post({ type: 'KF_UPDATE_TOKENS', cssVars: tokens, darkMode: darkPreview } as HostToBridge);
  }, [tokens, darkPreview, ready]);
  useEffect(() => {
    if (!iframeRef.current?.contentWindow || !ready) return;
    post({ type: 'KF_HIGHLIGHT_UID', uid: highlightUid } as HostToBridge);
  }, [highlightUid, ready]);

  const post = (msg: HostToBridge) => iframeRef.current?.contentWindow?.postMessage(msg, '*');

  const onWheel = (e: React.WheelEvent) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      setZoom(zoom - e.deltaY * 0.002);
    }
  };

  const width = VIEWPORT_WIDTH[viewport];

  // Measure the real design height, then size the iframe to it so nothing scrolls inside.
  // Two-point solve: pages using vh units (h-screen / min-h-screen) scale with the iframe height,
  // so a naive measure would grow forever. contentH(H) = base + k*H -> measure at 800 and 1400, then solve.
  useEffect(() => {
    const frame = iframeRef.current;
    if (!frame) return;
    let cancelled = false;
    let last = -1;
    let stable = 0;
    let tries = 0;

    const readAt = (h: number) => {
      frame.style.height = `${h}px`;
      void frame.offsetHeight; // force layout
      const doc = frame.contentDocument;
      if (!doc?.body) return 0;
      return Math.max(doc.body.scrollHeight, doc.documentElement?.scrollHeight || 0);
    };

    const run = () => {
      if (cancelled) return;
      try {
        if (!frame.contentDocument?.body) {
          if (tries++ < 40) setTimeout(run, 120);
          return;
        }
        const c1 = readAt(800);
        const c2 = readAt(1400);
        const k = (c2 - c1) / 600;
        let h: number;
        if (k > 0.95) {
          h = Math.max(c2, 640); // fully viewport-driven page: no meaningful fixed height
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
          return; // settled (fonts, CDN CSS, images all applied)
        }
      } catch { return; /* cross-origin guard */ }
      if (tries++ < 30) setTimeout(run, 350);
    };

    frame.addEventListener('load', run);
    run();
    return () => { cancelled = true; frame.removeEventListener('load', run); };
  }, [srcdoc]);

  // Auto-fit: scale so the entire page height lands inside the board.
  useEffect(() => {
    if (!autoFit || !contentH) return;
    const availH = (wrapRef.current?.clientHeight || 900) - 64;
    setZoom(Math.min(1, Math.max(0.2, availH / contentH)));
  }, [contentH, viewport, autoFit, setZoom]);

  return (
    <div
      ref={wrapRef}
      className="flex-1 overflow-auto bg-[radial-gradient(circle,#d4d4dc_1px,transparent_1px)] dark:bg-[radial-gradient(circle,#3a3a44_1px,transparent_1px)] [background-size:22px_22px] bg-surface-200 dark:bg-surface-100 relative"
      onWheel={(e) => {
        if (e.ctrlKey || e.metaKey) {
          e.preventDefault();
          setZoom(zoom - e.deltaY * 0.002);
        }
      }}
      onDoubleClick={() => setAutoFit(true)}
    >
      <div className="flex items-start justify-center p-8 min-h-full">
        <div
          style={{
            width, transform: `scale(${zoom})`, transformOrigin: 'top center',
          }}
          className="shrink-0 bg-white dark:bg-surface-100 rounded-2xl shadow-xl ring-1 ring-surface-300 dark:ring-surface-300 overflow-hidden"
        >
          <div className="relative">
            <iframe
              ref={iframeRef}
              title="canvas"
              srcDoc={srcdoc}
              sandbox="allow-scripts allow-same-origin"
              className="w-full bg-white dark:bg-surface-100"
              style={{ border: 0 }}
            />
            {pins?.map((p) => (
              <button
                key={p.id}
                onClick={(e) => { e.stopPropagation(); onPinClick?.(p.id); }}
                title={p.label}
                className={`absolute z-10 w-7 h-7 -ml-3.5 -mt-7 rounded-full flex items-center justify-center text-white shadow-lg ring-2 ring-white transition-transform duration-150 hover:scale-110 ${p.status === 'resolved' ? 'bg-emerald-500' : 'bg-rose-500'}`}
                style={{ left: `${p.xPct}%`, top: `${p.yPct}%` }}
              >
                <PinIcon className="w-4 h-4" />
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

import { useEffect, useMemo, useRef, useState } from 'react';
import { Monitor, Smartphone } from 'lucide-react';
import { sanitizePreviewHtml } from '../../lib/sanitizeHtml';
import { buildFontsHeadTags } from '../../../../shared/fonts';

interface Props {
  html: string;
  screenTitle?: string;
  screenSlug?: string;
  tokens: Record<string, string>;
  darkPreview: boolean;
}

export default function CompareBoard({ html, screenTitle, screenSlug, tokens, darkPreview }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [boardW, setBoardW] = useState(1100);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const update = () => setBoardW(el.clientWidth);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const srcdoc = useMemo(() => {
    const tokensCss = Object.entries(tokens)
      .map(([k, v]) => `${k}: ${v};`)
      .join(' ');
    const safe = sanitizePreviewHtml(html);
    return `<!doctype html><html class="${darkPreview ? 'dark' : ''}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><script src="https://cdn.tailwindcss.com"></script><script>try{tailwind.config={darkMode:'class'};}catch(e){}</script>${buildFontsHeadTags(tokens)}<style>:root{${tokensCss}}*{box-sizing:border-box;}html,body{margin:0;padding:0;min-height:100%;}</style></head><body>${safe}</body></html>`;
  }, [html, tokens, darkPreview]);

  const avail = Math.max(360, boardW - 96);
  const desktopScale = Math.min(0.62, Math.max(0.26, (avail * 0.64) / 1440));
  const mobileScale = Math.min(0.95, Math.max(0.45, (avail * 0.28) / 390));
  const frameH = 900;

  return (
    <div ref={wrapRef} className="flex-1 overflow-auto kf-dot-grid p-6 sm:p-10">
      <div className="max-w-7xl mx-auto">
        <div className="mb-5 flex items-center justify-between gap-2 flex-wrap">
          <div>
            <h2 className="text-sm font-bold text-fg">
              Side-by-Side Responsive Compare — {screenTitle || 'Preview'}
            </h2>
            <p className="text-xs text-fg-muted">
              Bandingkan tampilan Desktop (<code className="font-mono">1440px</code>) dan Mobile (<code className="font-mono">390px</code>) secara bersamaan.
            </p>
          </div>
          {screenSlug && <span className="kf-badge bg-panel border border-line font-mono text-fg-muted">/{screenSlug}</span>}
        </div>

        <div className="flex flex-col lg:flex-row items-start justify-center gap-8">
          {/* Desktop 1440px */}
          <div className="flex flex-col items-center">
            <div className="flex items-center gap-2 text-xs font-semibold text-fg-muted mb-2">
              <Monitor className="w-3.5 h-3.5" /> Desktop · 1440px ({Math.round(desktopScale * 100)}%)
            </div>
            <div
              className="relative shrink-0"
              style={{ width: Math.round(1440 * desktopScale), height: Math.round((frameH + 34) * desktopScale) }}
            >
              <div
                style={{ width: 1440, height: frameH + 34, transform: `scale(${desktopScale})`, transformOrigin: 'top left' }}
                className="rounded-xl overflow-hidden bg-white dark:bg-zinc-950 shadow-2xl ring-1 ring-black/10 dark:ring-white/10"
              >
                <div className="h-[34px] px-3.5 bg-slate-100 dark:bg-zinc-900 border-b border-slate-200 dark:border-zinc-800 flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-rose-400" />
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
                </div>
                <iframe title="compare-desktop" srcDoc={srcdoc} sandbox="allow-scripts" className="w-full border-0" style={{ height: frameH }} />
              </div>
            </div>
          </div>

          {/* Mobile 390px */}
          <div className="flex flex-col items-center">
            <div className="flex items-center gap-2 text-xs font-semibold text-fg-muted mb-2">
              <Smartphone className="w-3.5 h-3.5" /> Mobile · 390px ({Math.round(mobileScale * 100)}%)
            </div>
            <div
              className="relative shrink-0"
              style={{ width: Math.round(390 * mobileScale), height: Math.round((frameH + 44) * mobileScale) }}
            >
              <div
                style={{ width: 390, height: frameH + 44, transform: `scale(${mobileScale})`, transformOrigin: 'top left' }}
                className="rounded-[28px] overflow-hidden bg-white dark:bg-zinc-950 shadow-2xl ring-1 ring-black/10 dark:ring-white/10"
              >
                <div className="h-7 bg-zinc-950 px-5 flex items-center justify-between text-[10px] font-semibold text-white">
                  <span>9:41</span>
                  <span className="w-16 h-3.5 rounded-full bg-zinc-800" />
                  <span>5G</span>
                </div>
                <iframe title="compare-mobile" srcDoc={srcdoc} sandbox="allow-scripts" className="w-full border-0" style={{ height: frameH }} />
                <div className="h-4 bg-zinc-950 flex items-center justify-center">
                  <span className="w-20 h-1 rounded-full bg-zinc-600" />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

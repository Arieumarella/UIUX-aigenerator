import { useMemo, useState } from 'react';
import { X, History, SplitSquareHorizontal } from 'lucide-react';
import type { SnapshotRow } from '../../lib/api';
import { formatTokensCss, sanitizePreviewHtml } from '../../lib/sanitizeHtml';
import { buildFontsHeadTags } from '../../../../shared/fonts';

interface Props {
  snapshot: SnapshotRow;
  currentHtml: string;
  screenTitle: string;
  tokens: Record<string, string>;
  darkPreview: boolean;
  canEdit: boolean;
  onRestore: (snapId: string) => void;
  onClose: () => void;
}

function buildDoc(html: string, tokens: Record<string, string>, darkPreview: boolean): string {
  const tokensCss = formatTokensCss(tokens);
  const safe = sanitizePreviewHtml(html);
  return `<!doctype html><html class="${darkPreview ? 'dark' : ''}"><head><meta charset="utf-8"><script src="https://cdn.tailwindcss.com"></script><script>try{tailwind.config={darkMode:'class'};}catch(e){}</script>${buildFontsHeadTags(tokens)}<style>:root{${tokensCss}}html,body{margin:0;padding:0;}</style></head><body>${safe}</body></html>`;
}

export default function DiffCompareModal({
  snapshot,
  currentHtml,
  screenTitle,
  tokens,
  darkPreview,
  canEdit,
  onRestore,
  onClose,
}: Props) {
  const [split, setSplit] = useState(50);

  const beforeDoc = useMemo(() => buildDoc(snapshot.htmlContent, tokens, darkPreview), [snapshot.htmlContent, tokens, darkPreview]);
  const afterDoc = useMemo(() => buildDoc(currentHtml, tokens, darkPreview), [currentHtml, tokens, darkPreview]);

  return (
    <div className="fixed inset-0 bg-black/65 backdrop-blur-sm z-50 flex items-center justify-center p-4" onClick={onClose}>
      <div
        className="kf-panel w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden kf-scale-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-line bg-panel-subtle/40 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-primary-50 text-primary-600 dark:text-primary-400 flex items-center justify-center shrink-0">
              <SplitSquareHorizontal className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="font-bold text-sm text-fg truncate">Before / After Compare — {screenTitle}</h3>
              <p className="text-[11px] text-fg-muted">
                Kiri: <b>v{snapshot.versionNumber} ({snapshot.label})</b> · Kanan: <b>Versi Saat Ini</b>
              </p>
            </div>
          </div>
          <button type="button" className="kf-btn-ghost !p-1.5" onClick={onClose}>
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-auto p-5 kf-dot-grid flex flex-col items-center gap-4">
          <div className="flex items-center gap-3 w-full max-w-md bg-panel border border-line rounded-xl px-4 py-2">
            <span className="text-xs font-semibold text-fg-muted shrink-0">Before (v{snapshot.versionNumber})</span>
            <input
              type="range"
              min={0}
              max={100}
              value={split}
              onChange={(e) => setSplit(Number(e.target.value))}
              className="flex-1 accent-primary-600 cursor-pointer"
            />
            <span className="text-xs font-semibold text-fg-muted shrink-0">Sesudah</span>
          </div>

          <div className="relative w-full max-w-[900px] h-[520px] rounded-xl overflow-hidden border border-line-strong bg-white dark:bg-zinc-950 shadow-xl">
            {/* After layer (base) */}
            <div className="absolute inset-0 origin-top-left" style={{ width: 1280, height: 740, transform: 'scale(0.703)' }}>
              <iframe title="diff-after" srcDoc={afterDoc} sandbox="allow-scripts" className="w-full h-full border-0 pointer-events-none" />
            </div>

            {/* Before layer (clipped) */}
            <div
              className="absolute inset-0 pointer-events-none"
              style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }}
            >
              <div className="origin-top-left" style={{ width: 1280, height: 740, transform: 'scale(0.703)' }}>
                <iframe title="diff-before" srcDoc={beforeDoc} sandbox="allow-scripts" className="w-full h-full border-0 pointer-events-none" />
              </div>
            </div>

            {/* Divider line */}
            <div
              className="absolute top-0 bottom-0 w-0.5 bg-primary-500 shadow-[0_0_0_1px_rgba(255,255,255,0.6)] pointer-events-none z-20"
              style={{ left: `${split}%` }}
            >
              <span className="absolute top-3 -translate-x-1/2 px-2 py-0.5 rounded-full bg-primary-600 text-white text-[10px] font-mono font-bold shadow">
                {split}%
              </span>
            </div>
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-line bg-panel-subtle/40 flex items-center justify-end gap-2 shrink-0">
          <button type="button" className="kf-btn-ghost" onClick={onClose}>
            Tutup
          </button>
          {canEdit && (
            <button
              type="button"
              className="kf-btn-primary"
              onClick={async () => {
                try {
                  await onRestore(snapshot.id);
                  onClose();
                } catch {
                  /* error toasted by caller */
                }
              }}
            >
              <History className="w-4 h-4" /> Pulihkan Versi v{snapshot.versionNumber}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

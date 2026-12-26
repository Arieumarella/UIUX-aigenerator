import { useEffect, useRef, useState } from 'react';
import { X, Sparkles, Loader2, Check } from 'lucide-react';
import { api, type ScreenRow } from '../../lib/api';
import { parseAiJson, waitForJob } from '../../lib/jobs';
import { useApp } from '../../lib/store';
import { formatTokensCss, sanitizePreviewHtml } from '../../lib/sanitizeHtml';
import { toast } from '../../lib/toast';
import { buildFontsHeadTags } from '../../../../shared/fonts';

interface VariationItem {
  name: string;
  rationale: string;
  html: string;
}

interface Props {
  projectId: string;
  screen: ScreenRow;
  tokens: Record<string, string>;
  darkPreview: boolean;
  onApply: (html: string, name: string) => Promise<void>;
  onClose: () => void;
}

function previewDoc(html: string, tokens: Record<string, string>, darkPreview: boolean): string {
  const tokensCss = formatTokensCss(tokens);
  const safe = sanitizePreviewHtml(html);
  return `<!doctype html><html class="${darkPreview ? 'dark' : ''}"><head><meta charset="utf-8"><script src="https://cdn.tailwindcss.com"></script><script>try{tailwind.config={darkMode:'class'};}catch(e){}</script>${buildFontsHeadTags(tokens)}<style>:root{${tokensCss}}html,body{margin:0;padding:0;}</style></head><body>${safe}</body></html>`;
}

export default function VariationsModal({ projectId, screen, tokens, darkPreview, onApply, onClose }: Props) {
  const fastMode = useApp((s) => s.fastMode);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [streamTok, setStreamTok] = useState(0);
  const [applying, setApplying] = useState<string | null>(null);
  const [variations, setVariations] = useState<VariationItem[]>([]);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => () => {
    abortRef.current?.abort();
  }, []);

  const generate = async () => {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setBusy(true);
    setStreamTok(0);
    try {
      const res = await api.post<{ jobId: string }>('/api/ai/start', {
        jobType: 'generate_variations',
        projectId,
        screenId: screen.id,
        input: { notes: notes.trim() || undefined, fastMode },
      });
      if (ctrl.signal.aborted) return;
      const job = await waitForJob(res.jobId, {
        signal: ctrl.signal,
        onText: (txt) => setStreamTok(Math.round(txt.length / 4)),
      });
      if (ctrl.signal.aborted) return;
      if (job.status !== 'completed' || !job.resultJson) {
        throw new Error(job.errorMessage || 'Gagal membuat variasi');
      }
      const parsed = parseAiJson<{ variations?: VariationItem[] }>(job.resultJson);
      const list = (parsed.variations || []).filter((v) => v.name && v.html);
      if (!list.length) throw new Error('AI tidak menghasilkan variasi');
      setVariations(list);
      setBusy(false);
    } catch (e) {
      if ((e as Error).name !== 'AbortError') toast.error((e as Error).message);
      setBusy(false);
    }
  };

  const pick = async (v: VariationItem) => {
    setApplying(v.name);
    try {
      await onApply(sanitizePreviewHtml(v.html), v.name);
      onClose();
    } catch (e) {
      toast.error(`Gagal menerapkan variasi: ${(e as Error).message}`);
    } finally {
      setApplying(null);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/65 backdrop-blur-sm z-50 flex items-center justify-center p-4" onClick={busy ? undefined : onClose}>
      <div
        className="kf-panel w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden kf-scale-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-line bg-panel-subtle/40 flex items-center justify-between gap-3 shrink-0">
          <div>
            <h3 className="font-bold text-sm text-fg">A/B Design Variations — {screen.title}</h3>
            <p className="text-xs text-fg-muted">Buat 2 alternatif arah layout sekaligus, bandingkan, lalu pilih yang terbaik.</p>
          </div>
          <button type="button" className="kf-btn-ghost !p-1.5" disabled={busy} onClick={onClose}>
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 border-b border-line flex flex-col sm:flex-row gap-2.5 shrink-0">
          <input
            className="kf-input text-xs flex-1"
            value={notes}
            disabled={busy}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Arahan eksplorasi (opsional): misal bandingkan layout editorial lapang vs dashboard padat…"
          />
          <button type="button" className="kf-btn-primary shrink-0" disabled={busy} onClick={generate}>
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            {busy ? 'Merancang 2 Variasi…' : 'Generate 2 Variasi'}
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 kf-dot-grid">
          {busy ? (
            <div className="py-16 text-center space-y-3">
              <Loader2 className="w-8 h-8 animate-spin text-primary-600 mx-auto" />
              <p className="text-sm font-semibold text-fg">AI sedang membuat 2 variasi layout untuk "{screen.title}"…</p>
              <p className="text-xs text-fg-muted font-mono tabular-nums">
                {streamTok > 0 ? `Streaming output (~${streamTok} token diterima)…` : 'Menghubungkan ke AI Router…'}
              </p>
            </div>
          ) : variations.length > 0 ? (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {variations.map((v, idx) => (
                <div key={idx} className="kf-panel overflow-hidden flex flex-col">
                  <div className="p-4 border-b border-line bg-panel-subtle/40">
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="kf-badge bg-primary-600 text-white">Variasi {idx === 0 ? 'A' : 'B'}</span>
                      <button
                        type="button"
                        disabled={!!applying}
                        onClick={() => pick(v)}
                        className="kf-btn-primary !py-1.5 !px-3 !text-xs"
                      >
                        {applying === v.name ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                        Pilih Variasi Ini
                      </button>
                    </div>
                    <h4 className="font-bold text-sm text-fg">{v.name}</h4>
                    <p className="text-xs text-fg-muted mt-0.5 leading-relaxed">{v.rationale}</p>
                  </div>

                  <div className="relative h-80 bg-white dark:bg-zinc-950 overflow-hidden">
                    <div className="origin-top-left pointer-events-none" style={{ width: 1280, height: 960, transform: 'scale(0.35)' }}>
                      <iframe
                        title={`var-${idx}`}
                        srcDoc={previewDoc(v.html, tokens, darkPreview)}
                        sandbox="allow-scripts"
                        className="w-full h-full border-0"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="py-16 text-center text-xs text-fg-muted">
              Klik <b>Generate 2 Variasi</b> di atas untuk mengeksplorasi alternatif layout secara otomatis.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

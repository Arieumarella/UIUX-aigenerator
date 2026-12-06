import { useState } from 'react';
import { X, Save, Copy, Loader2, Code2, Wand2 } from 'lucide-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api, type ScreenRow } from '../../lib/api';
import { toast } from '../../lib/toast';

interface Props {
  projectId: string;
  screen: ScreenRow;
  onClose: () => void;
}

function quickFormatHtml(input: string): string {
  const tokens = input.replace(/>\s+</g, '>\n<').split('\n');
  let indent = 0;
  const voidTags = /^<(?:area|base|br|col|embed|hr|img|input|link|meta|param|source|track|wbr)\b/i;
  return tokens
    .map((raw) => {
      const line = raw.trim();
      if (!line) return '';
      if (/^<\/[^>]+>/.test(line)) indent = Math.max(0, indent - 1);
      const out = `${'  '.repeat(indent)}${line}`;
      if (/^<[a-zA-Z][^>]*[^/]>$/.test(line) && !/^<\//.test(line) && !voidTags.test(line) && !line.includes('</')) {
        indent++;
      }
      return out;
    })
    .filter(Boolean)
    .join('\n');
}

export default function CodeEditorModal({ projectId, screen, onClose }: Props) {
  const qc = useQueryClient();
  const [html, setHtml] = useState(screen.htmlContent || '');

  const save = useMutation({
    mutationFn: () =>
      api.put(`/api/projects/${projectId}/screens/${screen.id}`, {
        htmlContent: html,
        snapshotLabel: 'code edit',
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['screens', projectId] });
      qc.invalidateQueries({ queryKey: ['snaps', screen.id] });
      toast.success('HTML screen berhasil disimpan');
      onClose();
    },
    onError: (e: Error) => toast.error(e.message || 'Gagal menyimpan HTML'),
  });

  const lineCount = html ? html.split('\n').length : 0;

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4" onClick={onClose}>
      <div
        className="kf-panel w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden kf-scale-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-line bg-panel-subtle/40 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-primary-50 text-primary-600 dark:text-primary-400 flex items-center justify-center shrink-0">
              <Code2 className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="font-bold text-sm text-fg truncate">HTML Code Editor — {screen.title}</h3>
              <p className="text-[11px] font-mono text-fg-subtle">
                /{screen.slug} · {lineCount} baris · {html.length.toLocaleString('id-ID')} karakter
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              className="kf-btn-outline !py-1.5 !px-2.5 !text-xs"
              onClick={() => setHtml((h) => quickFormatHtml(h))}
              title="Rapikan indentasi HTML"
            >
              <Wand2 className="w-3.5 h-3.5" /> Format
            </button>
            <button
              type="button"
              className="kf-btn-outline !py-1.5 !px-2.5 !text-xs"
              onClick={() => {
                navigator.clipboard.writeText(html);
                toast.success('Kode HTML disalin');
              }}
            >
              <Copy className="w-3.5 h-3.5" /> Salin
            </button>
            <button type="button" className="kf-btn-ghost !p-1.5" onClick={onClose} aria-label="Tutup">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 p-4 overflow-hidden flex flex-col">
          <textarea
            value={html}
            onChange={(e) => setHtml(e.target.value)}
            spellCheck={false}
            className="kf-input flex-1 min-h-[58vh] font-mono text-xs leading-relaxed resize-none"
            placeholder="<div data-uid='main-wrapper'>...</div>"
          />
        </div>

        <div className="px-5 py-3.5 border-t border-line bg-panel-subtle/40 flex items-center justify-between gap-2 shrink-0">
          <span className="text-xs text-fg-muted">Perubahan otomatis membuat snapshot baru sebelum menimpa versi saat ini.</span>
          <div className="flex items-center gap-2">
            <button type="button" className="kf-btn-ghost" onClick={onClose}>
              Batal
            </button>
            <button type="button" className="kf-btn-primary" disabled={save.isPending} onClick={() => save.mutate()}>
              {save.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              Simpan ke Canvas
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

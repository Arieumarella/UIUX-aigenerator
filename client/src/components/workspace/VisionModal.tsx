import { useCallback, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { X, Upload, Image as ImageIcon, Sparkles, Loader2, Clipboard, Check } from 'lucide-react';
import { api, type AssetRow, type ScreenRow } from '../../lib/api';
import { waitForJob } from '../../lib/jobs';
import { useApp } from '../../lib/store';
import { toast } from '../../lib/toast';

interface Props {
  projectId: string;
  activeScreen?: ScreenRow;
  assets: AssetRow[];
  onSuccessScreen: (screenId: string) => void;
  onClose: () => void;
}

const RASTER_MIME = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);

async function compressImageToDataUrl(file: File): Promise<{ dataUrl: string; blob: Blob; filename: string }> {
  if (!RASTER_MIME.has(file.type)) {
    throw new Error('Gunakan gambar PNG, JPG, WebP, atau GIF');
  }
  const rawUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Gagal membaca file gambar'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('File bukan gambar valid'));
    el.src = rawUrl;
  });

  const maxSide = 1600;
  const needsResize = img.width > maxSide || img.height > maxSide || file.size > 1_400_000;
  if (!needsResize) {
    return { dataUrl: rawUrl, blob: file, filename: file.name || 'reference.png' };
  }

  const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(img.width * scale));
  canvas.height = Math.max(1, Math.round(img.height * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) return { dataUrl: rawUrl, blob: file, filename: file.name || 'reference.png' };
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

  const outMime = file.type === 'image/png' && file.size <= 1_800_000 ? 'image/png' : 'image/jpeg';
  const dataUrl = canvas.toDataURL(outMime, 0.86);
  const blob = await (await fetch(dataUrl)).blob();
  const ext = outMime === 'image/png' ? '.png' : '.jpg';
  const baseName = (file.name || 'reference').replace(/\.[^.]+$/, '');
  return { dataUrl, blob, filename: `${baseName}${ext}` };
}

export default function VisionModal({ projectId, activeScreen, assets, onSuccessScreen, onClose }: Props) {
  const qc = useQueryClient();
  const fastMode = useApp((s) => s.fastMode);
  const [sourceTab, setSourceTab] = useState<'upload' | 'assets'>('upload');
  const [previewUrl, setPreviewUrl] = useState('');
  const [imageDataUrl, setImageDataUrl] = useState('');
  const [uploadBlob, setUploadBlob] = useState<{ blob: Blob; filename: string } | null>(null);
  const [selectedAssetId, setSelectedAssetId] = useState<string>('');
  const [saveAsAsset, setSaveAsAsset] = useState(true);

  const [targetMode, setTargetMode] = useState<'new' | 'replace'>(activeScreen ? 'new' : 'new');
  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [fidelityMode, setFidelityMode] = useState<'adapt_brand' | 'faithful'>('adapt_brand');
  const [instructions, setInstructions] = useState('');
  const [busy, setBusy] = useState(false);
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [streamTok, setStreamTok] = useState(0);
  const [dragOver, setDragOver] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  useEffect(() => () => abortRef.current?.abort(), []);

  const rasterAssets = assets.filter((a) => RASTER_MIME.has(a.mimeType));

  const loadFile = useCallback(async (file: File) => {
    try {
      const processed = await compressImageToDataUrl(file);
      setImageDataUrl(processed.dataUrl);
      setPreviewUrl(processed.dataUrl);
      setUploadBlob({ blob: processed.blob, filename: processed.filename });
      setSelectedAssetId('');
      setSourceTab('upload');
      if (!title) {
        const cleanTitle = (file.name || 'Referensi UI').replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ');
        setTitle(cleanTitle);
        setSlug(
          cleanTitle
            .toLowerCase()
            .trim()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-+|-+$/g, '') || 'vision-screen',
        );
      }
      toast.success('Gambar referensi siap dianalisis AI');
    } catch (e) {
      toast.error((e as Error).message);
    }
  }, [title]);

  // Direct Ctrl+V clipboard image paste support while modal is open (ignored while busy)
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (busy) return;
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const f = item.getAsFile();
          if (f) {
            e.preventDefault();
            loadFile(f);
            break;
          }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [loadFile, busy]);

  const handleGenerate = async () => {
    if (!imageDataUrl && !selectedAssetId) {
      toast.error('Pilih atau tempel gambar referensi terlebih dahulu');
      return;
    }
    if (targetMode === 'new' && !title.trim()) {
      toast.error('Isi judul screen baru');
      return;
    }

    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setBusy(true);
    setStreamTok(0);
    try {
      const targetTitle = targetMode === 'replace' && activeScreen ? activeScreen.title : title.trim() || 'Vision Screen';
      const targetSlug =
        targetMode === 'replace' && activeScreen
          ? activeScreen.slug
          : slug.trim() ||
            targetTitle
              .toLowerCase()
              .replace(/[^a-z0-9-]+/g, '-')
              .replace(/^-+|-+$/g, '') ||
            `vision-${Date.now()}`;

      const startRes = await api.post<{ jobId: string }>('/api/ai/start', {
        jobType: 'vision_to_ui',
        projectId,
        screenId: targetMode === 'replace' ? activeScreen?.id : undefined,
        input: {
          imageDataUrl: imageDataUrl || undefined,
          assetId: !imageDataUrl ? selectedAssetId : undefined,
          title: targetTitle,
          slug: targetSlug,
          fidelityMode,
          instructions: instructions.trim(),
          fastMode,
        },
      });
      setActiveJobId(startRes.jobId);
      const doneJob = await waitForJob(startRes.jobId, {
        signal: ctrl.signal,
        onText: (txt) => setStreamTok(Math.round(txt.length / 4)),
      });
      if (doneJob.status !== 'completed' || !doneJob.resultJson) {
        throw new Error(doneJob.errorMessage || 'Vision AI gagal memproses gambar');
      }
      setActiveJobId(null);

      const generatedHtml = doneJob.resultJson!.trim();
      let finalScreenId = '';

      if (targetMode === 'replace' && activeScreen) {
        await api.put(`/api/projects/${projectId}/screens/${activeScreen.id}`, {
          htmlContent: generatedHtml,
          snapshotLabel: 'Vision Reference-to-UI',
        });
        finalScreenId = activeScreen.id;
      } else {
        const created = await api.post<{ id: string }>(`/api/projects/${projectId}/screens`, {
          slug: targetSlug,
          title: targetTitle,
          description: instructions.trim() || `Generated from UI screenshot reference`,
          htmlContent: generatedHtml,
        });
        finalScreenId = created.id;
      }

      if (imageDataUrl && saveAsAsset && uploadBlob) {
        const form = new FormData();
        form.append('file', uploadBlob.blob, uploadBlob.filename);
        form.append('asset_type', 'design_reference');
        form.append('label', `Ref: ${targetTitle}`);
        form.append('usage_note', `Screenshot reference untuk /${targetSlug}`);
        await api.upload(`/api/assets/${projectId}`, form).catch(() => {});
      }

      qc.invalidateQueries({ queryKey: ['screens', projectId] });
      qc.invalidateQueries({ queryKey: ['project', projectId] });
      qc.invalidateQueries({ queryKey: ['assets', projectId] });
      if (finalScreenId) qc.invalidateQueries({ queryKey: ['snaps', finalScreenId] });
      toast.success('Desain UI berhasil dibangun dari screenshot');
      onSuccessScreen(finalScreenId);
      onClose();
    } catch (e) {
      setActiveJobId(null);
      if ((e as Error).name !== 'AbortError') {
        toast.error((e as Error).message || 'Gagal konversi gambar ke UI');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleCancel = async () => {
    abortRef.current?.abort();
    if (activeJobId) {
      await api.post(`/api/jobs/${activeJobId}/cancel`).catch(() => {});
    }
    setActiveJobId(null);
    setBusy(false);
  };

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4" onClick={busy ? undefined : onClose}>
      <div
        className="kf-panel w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden kf-scale-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-line bg-panel-subtle/40 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-primary-50 border border-primary-200 flex items-center justify-center text-primary-600 dark:text-primary-400">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-base text-fg">Screenshot / Wireframe → UI (Vision AI)</h3>
              <p className="text-xs text-fg-muted mt-0.5">
                Upload, drag & drop, atau tekan <kbd className="font-mono">Ctrl+V</kbd> untuk menempel screenshot referensi.
              </p>
            </div>
          </div>
          <button type="button" className="kf-btn-ghost !p-2" disabled={busy} onClick={onClose}>
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* Source Selector Tabs */}
          <div className="kf-seg">
            <button
              type="button"
              onClick={() => setSourceTab('upload')}
              className={`kf-seg-item !text-xs ${sourceTab === 'upload' ? 'kf-seg-item-active' : ''}`}
            >
              <Upload className="w-3.5 h-3.5" /> Upload / Paste Gambar
            </button>
            <button
              type="button"
              onClick={() => setSourceTab('assets')}
              className={`kf-seg-item !text-xs ${sourceTab === 'assets' ? 'kf-seg-item-active' : ''}`}
            >
              <ImageIcon className="w-3.5 h-3.5" /> Dari Aset Project ({rasterAssets.length})
            </button>
          </div>

          {sourceTab === 'upload' ? (
            previewUrl ? (
              <div className="rounded-2xl border border-line bg-panel-subtle/50 p-3 space-y-2.5">
                <div className="relative rounded-xl overflow-hidden bg-zinc-900/10 max-h-60 flex items-center justify-center">
                  <img src={previewUrl} alt="Referensi UI" className="max-h-60 object-contain" />
                </div>
                <div className="flex items-center justify-between gap-2 text-xs">
                  <label className="flex items-center gap-2 text-fg-muted cursor-pointer">
                    <input type="checkbox" checked={saveAsAsset} onChange={(e) => setSaveAsAsset(e.target.checked)} />
                    Simpan gambar referensi ke Aset Project
                  </label>
                  <button
                    type="button"
                    className="kf-btn-ghost !py-1 !px-2 !text-xs text-red-500"
                    onClick={() => {
                      setPreviewUrl('');
                      setImageDataUrl('');
                      setUploadBlob(null);
                    }}
                  >
                    Ganti Gambar
                  </button>
                </div>
              </div>
            ) : (
              <label
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOver(true);
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOver(false);
                  const f = e.dataTransfer.files?.[0];
                  if (f) loadFile(f);
                }}
                className={`block rounded-2xl border-2 border-dashed p-8 text-center cursor-pointer transition ${
                  dragOver
                    ? 'border-primary-500 bg-primary-50/40'
                    : 'border-line-strong bg-panel-subtle/30 hover:border-primary-400'
                }`}
              >
                <div className="w-11 h-11 rounded-2xl bg-panel border border-line flex items-center justify-center mx-auto mb-3 text-primary-500">
                  <Clipboard className="w-5 h-5" />
                </div>
                <p className="text-sm font-semibold text-fg">Klik untuk pilih file, drag & drop, atau tekan Ctrl+V</p>
                <p className="text-xs text-fg-muted mt-1">Mendukung PNG, JPG, WebP, GIF (kompresi otomatis maks 1600px)</p>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) loadFile(f);
                    e.target.value = '';
                  }}
                />
              </label>
            )
          ) : rasterAssets.length ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 max-h-56 overflow-y-auto pr-1">
              {rasterAssets.map((a) => {
                const url = a.url || `/api/assets/${projectId}/${a.id}`;
                const selected = selectedAssetId === a.id && !imageDataUrl;
                return (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => {
                      setSelectedAssetId(a.id);
                      setImageDataUrl('');
                      setPreviewUrl('');
                    }}
                    className={`rounded-xl border overflow-hidden text-left transition cursor-pointer relative ${
                      selected ? 'border-primary-500 ring-2 ring-primary-500/30' : 'border-line hover:border-line-strong'
                    }`}
                  >
                    <img src={url} alt={a.label || a.originalName} className="w-full h-24 object-cover bg-panel-subtle" />
                    <div className="p-2 text-[11px] font-medium truncate text-fg">{a.label || a.originalName}</div>
                    {selected && (
                      <span className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-primary-600 text-white flex items-center justify-center">
                        <Check className="w-3 h-3" />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="text-xs text-fg-subtle text-center py-8">
              Belum ada aset gambar raster (PNG/JPG/WebP/GIF) di project ini.
            </p>
          )}

          {/* Target & Fidelity Options */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="kf-label">Target Screen</label>
              <div className="kf-seg w-full">
                <button
                  type="button"
                  onClick={() => setTargetMode('new')}
                  className={`flex-1 kf-seg-item !text-xs ${targetMode === 'new' ? 'kf-seg-item-active' : ''}`}
                >
                  Buat Screen Baru
                </button>
                <button
                  type="button"
                  disabled={!activeScreen}
                  onClick={() => setTargetMode('replace')}
                  className={`flex-1 kf-seg-item !text-xs disabled:opacity-40 ${
                    targetMode === 'replace' ? 'kf-seg-item-active' : ''
                  }`}
                >
                  Timpa Screen Aktif
                </button>
              </div>
            </div>

            <div>
              <label className="kf-label">Mode Fidelity</label>
              <div className="kf-seg w-full">
                <button
                  type="button"
                  onClick={() => setFidelityMode('adapt_brand')}
                  className={`flex-1 kf-seg-item !text-xs ${fidelityMode === 'adapt_brand' ? 'kf-seg-item-active' : ''}`}
                >
                  Adopsi Brand Kit
                </button>
                <button
                  type="button"
                  onClick={() => setFidelityMode('faithful')}
                  className={`flex-1 kf-seg-item !text-xs ${fidelityMode === 'faithful' ? 'kf-seg-item-active' : ''}`}
                >
                  Replikasi Ketat
                </button>
              </div>
            </div>
          </div>

          {targetMode === 'new' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="kf-label">Judul Screen</label>
                <input
                  className="kf-input text-xs"
                  placeholder="Contoh: Analytics Dashboard"
                  value={title}
                  onChange={(e) => {
                    const val = e.target.value;
                    setTitle(val);
                    setSlug(
                      val
                        .toLowerCase()
                        .trim()
                        .replace(/[^a-z0-9]+/g, '-')
                        .replace(/^-+|-+$/g, ''),
                    );
                  }}
                />
              </div>
              <div>
                <label className="kf-label">Slug URL</label>
                <input
                  className="kf-input font-mono text-xs"
                  placeholder="analytics-dashboard"
                  value={slug}
                  onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-'))}
                />
              </div>
            </div>
          ) : (
            activeScreen && (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-200">
                Akan mengganti desain screen <b>{activeScreen.title}</b> (<code className="font-mono">/{activeScreen.slug}</code>). Snapshot versi lama otomatis disimpan.
              </div>
            )
          )}

          <div>
            <label className="kf-label">Instruksi Tambahan (Opsional)</label>
            <textarea
              className="kf-input min-h-18 text-xs"
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              placeholder="Contoh: Gunakan bahasa Indonesia, ubah metrik kartu atas jadi statistik penjualan bulanan…"
            />
          </div>
        </div>

        <div className="px-6 py-4 border-t border-line bg-panel-subtle/40 flex items-center justify-between gap-2 shrink-0">
          <span className="text-[11px] text-fg-subtle">Menggunakan Vision Model / Designer Model dari Settings</span>
          <div className="flex items-center gap-2">
            {busy ? (
              <button type="button" className="kf-btn-outline text-red-500" onClick={handleCancel}>
                Batalkan
              </button>
            ) : (
              <button type="button" className="kf-btn-ghost" onClick={onClose}>
                Tutup
              </button>
            )}
            <button
              type="button"
              className="kf-btn-primary"
              disabled={busy || (!imageDataUrl && !selectedAssetId)}
              onClick={handleGenerate}
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              {busy ? (streamTok > 0 ? `Streaming (~${streamTok} tok)…` : 'Menganalisis Referensi…') : 'Bangun UI dari Gambar'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

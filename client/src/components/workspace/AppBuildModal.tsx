import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle, Boxes, CheckCircle2, Download, Loader2, RefreshCw, Rocket, X, XCircle,
} from 'lucide-react';
import { api, type AppPresetRow, type AppStateResponse } from '../../lib/api';
import { normalizeAppSpec } from '../../../../shared/appSpecNormalize';
import { waitForJob } from '../../lib/jobs';
import { toast } from '../../lib/toast';

interface Props {
  projectId: string;
  projectName: string;
  onClose: () => void;
}

function parseAiJson(raw: string): unknown {
  let text = raw.trim();
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fence) text = fence[1].trim();
  const start = text.search(/[[{]/);
  if (start > 0) text = text.slice(start);
  const last = Math.max(text.lastIndexOf('}'), text.lastIndexOf(']'));
  if (last !== -1) text = text.slice(0, last + 1);
  return JSON.parse(text);
}

export default function AppBuildModal({ projectId, projectName, onClose }: Props) {
  const qc = useQueryClient();
  const hydrated = useRef(false);

  const { data: presets } = useQuery({
    queryKey: ['app-presets'],
    queryFn: () => api.get<AppPresetRow[]>('/api/app/presets'),
    staleTime: 60_000,
  });

  const { data: appState, refetch } = useQuery({
    queryKey: ['app-state', projectId],
    queryFn: () => api.get<AppStateResponse>(`/api/app/${projectId}`),
    enabled: !!projectId,
    refetchInterval: (q) => (q.state.data?.state?.status === 'running' ? 2000 : false),
  });

  const [presetId, setPresetId] = useState('react-hono-pg');
  const [specText, setSpecText] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzeStatus, setAnalyzeStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    if (!appState || hydrated.current) return;
    hydrated.current = true;
    if (appState.presetId) setPresetId(appState.presetId);
    if (appState.spec) setSpecText(JSON.stringify(appState.spec, null, 2));
  }, [appState]);

  const buildState = appState?.state || null;
  const building = buildState?.status === 'running';

  const { parsedSpec, errors } = useMemo(() => {
    if (!specText.trim()) return { parsedSpec: null, errors: [] as string[] };
    try {
      const parsed = JSON.parse(specText);
      const res = normalizeAppSpec(parsed, { presetId, appName: projectName });
      return { parsedSpec: res.spec, errors: res.errors };
    } catch (e) {
      return { parsedSpec: null, errors: [`JSON tidak valid: ${(e as Error).message}`] };
    }
  }, [specText, presetId, projectName]);

  const analyze = async () => {
    setAnalyzing(true);
    setAnalyzeStatus('Menyiapkan…');
    try {
      const res = await api.post<{ jobId: string }>('/api/ai/start', {
        jobType: 'extract_app_spec',
        projectId,
        input: {},
      });
      const job = await waitForJob(res.jobId, {
        onText: (t) => setAnalyzeStatus(`Membaca desain… ${t.length.toLocaleString('id-ID')} karakter`),
      });
      if (job.status !== 'completed' || !job.resultJson) {
        throw new Error(job.errorMessage || 'Analisis aplikasi gagal');
      }
      const parsed = parseAiJson(job.resultJson);
      const normalized = normalizeAppSpec(parsed, { presetId, appName: projectName });
      if (!normalized.spec) throw new Error(normalized.errors.join('; ') || 'Spec tidak valid');
      setSpecText(JSON.stringify(normalized.spec, null, 2));
      qc.invalidateQueries({ queryKey: ['app-state', projectId] });
      toast.success(
        `${normalized.spec.entities.length} entitas · ${normalized.spec.endpoints.length} endpoint · ${normalized.spec.pages.length} halaman`,
      );
    } catch (e) {
      toast.error(`Analisis gagal: ${(e as Error).message}`);
    } finally {
      setAnalyzing(false);
      setAnalyzeStatus('');
    }
  };

  const startBuild = async () => {
    if (!parsedSpec) {
      toast.error('Spec belum valid. Perbaiki dulu sebelum build.');
      return;
    }
    setBusy(true);
    try {
      await api.post(`/api/app/${projectId}/build`, { presetId, spec: parsedSpec });
      await refetch();
      toast.info('Build aplikasi berjalan di server');
    } catch (e) {
      toast.error(`Gagal memulai build: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  const cancelBuild = async () => {
    await api.post(`/api/app/${projectId}/cancel`).catch(() => {});
    await refetch();
    toast.info('Permintaan pembatalan dikirim');
  };

  const downloadZip = async () => {
    if (!buildState?.jobId) return;
    setDownloading(true);
    try {
      const r = await api.post<{ ok: boolean; url: string; fileCount: number }>('/api/ai/export-zip', {
        jobId: buildState.jobId,
      });
      const a = document.createElement('a');
      a.href = r.url;
      a.download = '';
      a.click();
      toast.success(`Mengunduh ${r.fileCount} file aplikasi`);
    } catch (e) {
      toast.error(`Unduh gagal: ${(e as Error).message}`);
    } finally {
      setDownloading(false);
    }
  };

  const doneSteps = buildState?.steps.filter((s) => s.status === 'done').length || 0;
  const totalSteps = buildState?.steps.length || 4;

  return (
    <div
      className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4"
      onClick={building ? undefined : onClose}
    >
      <div
        className="kf-panel w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden kf-scale-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-line bg-panel-subtle/40 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-primary-50 border border-primary-200 flex items-center justify-center text-primary-600 dark:text-primary-400 shrink-0">
              <Rocket className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="font-bold text-base text-fg truncate">Build Aplikasi Full-Stack</h3>
              <p className="text-xs text-fg-muted mt-0.5 truncate">
                Output ZIP: frontend, backend, database & deployment siap jalan.
              </p>
            </div>
          </div>
          <button type="button" className="kf-btn-ghost !p-2" onClick={onClose}>
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* 1. Preset */}
          <section className="space-y-2.5">
            <p className="kf-label">1 · Pilih Preset Aplikasi</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {(presets || []).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  disabled={building || analyzing}
                  onClick={() => setPresetId(p.id)}
                  className={`text-left rounded-xl border px-3.5 py-2.5 transition cursor-pointer disabled:opacity-60 ${
                    presetId === p.id
                      ? 'border-primary-400 bg-primary-50/70 ring-1 ring-primary-300'
                      : 'border-line bg-panel hover:border-primary-300'
                  }`}
                >
                  <div className="text-xs font-bold text-fg flex items-center gap-1.5">
                    <Boxes className="w-3.5 h-3.5 text-primary-600" />
                    {p.name}
                  </div>
                  <div className="text-[11px] text-fg-muted mt-1 leading-relaxed">
                    {p.frontend} · {p.backend} · {p.database}
                  </div>
                </button>
              ))}
            </div>
          </section>

          {/* 2. Spec */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="kf-label">2 · Review Spec Aplikasi</p>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  className="kf-btn-outline !py-1 !px-2.5 !text-[11px]"
                  disabled={analyzing || building}
                  onClick={analyze}
                >
                  {analyzing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                  {specText ? 'Analisis Ulang' : 'Analisis dari Desain'}
                </button>
              </div>
            </div>

            {analyzing && (
              <p className="text-xs text-primary-600 dark:text-primary-400 font-medium">{analyzeStatus}</p>
            )}

            {!specText.trim() ? (
              <div className="rounded-xl border border-dashed border-line bg-panel-subtle/40 px-4 py-8 text-center space-y-2">
                <p className="text-sm font-semibold text-fg">Spec belum ada</p>
                <p className="text-xs text-fg-muted max-w-md mx-auto leading-relaxed">
                  AI akan membaca PRD dan seluruh desain layar (heading, tabel, form) untuk menyusun entitas,
                  endpoint, dan halaman aplikasi.
                </p>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap gap-1.5">
                  <span className="kf-badge bg-panel-subtle border border-line text-[11px]">
                    {parsedSpec?.entities.length || 0} entitas
                  </span>
                  <span className="kf-badge bg-panel-subtle border border-line text-[11px]">
                    {parsedSpec?.endpoints.length || 0} endpoint
                  </span>
                  <span className="kf-badge bg-panel-subtle border border-line text-[11px]">
                    {parsedSpec?.pages.length || 0} halaman
                  </span>
                  <span className="kf-badge bg-panel-subtle border border-line text-[11px] uppercase">
                    auth: {parsedSpec?.auth.strategy || '—'}
                  </span>
                </div>

                <textarea
                  aria-label="Spec aplikasi (JSON)"
                  spellCheck={false}
                  value={specText}
                  disabled={building}
                  onChange={(e) => setSpecText(e.target.value)}
                  className="w-full h-64 rounded-xl border border-line bg-panel-subtle/60 p-3 text-[11px] leading-relaxed font-mono text-fg focus:outline-none focus:ring-2 focus:ring-primary-500/30 resize-y"
                />

                {errors.length > 0 && (
                  <div className="rounded-xl border border-amber-300 bg-amber-50/70 px-3 py-2 space-y-1">
                    {errors.map((err) => (
                      <p key={err} className="text-[11px] text-amber-800 flex items-start gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        {err}
                      </p>
                    ))}
                  </div>
                )}
              </>
            )}
          </section>

          {/* 3. Build status */}
          {buildState && (
            <section className="space-y-2.5">
              <p className="kf-label">3 · Proses Build</p>

              <div className="rounded-xl border border-line bg-panel-subtle/40 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-fg truncate">{buildState.currentStep}</span>
                  <span className="font-mono text-fg-subtle tabular-nums">
                    {doneSteps}/{totalSteps} tahap
                  </span>
                </div>
                <div className="h-1.5 bg-panel rounded-full overflow-hidden">
                  <div
                    className="h-full bg-primary-600 transition-all duration-300"
                    style={{ width: `${Math.round((doneSteps / Math.max(1, totalSteps)) * 100)}%` }}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {buildState.steps.map((step) => (
                    <div key={step.key} className="flex items-center gap-1.5 text-[11px] text-fg-muted">
                      {step.status === 'done' ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                      ) : step.status === 'failed' ? (
                        <XCircle className="w-3.5 h-3.5 text-red-500 shrink-0" />
                      ) : step.status === 'running' ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-primary-600 shrink-0" />
                      ) : (
                        <span className="w-3.5 h-3.5 rounded-full border border-line shrink-0" />
                      )}
                      <span className="truncate">
                        {step.title}
                        {step.fileCount > 0 ? ` · ${step.fileCount} file` : ''}
                      </span>
                    </div>
                  ))}
                </div>

                {buildState.error && (
                  <p className="text-[11px] text-red-600 dark:text-red-400">{buildState.error}</p>
                )}

                {buildState.warnings.length > 0 && (
                  <div className="space-y-1 pt-1 border-t border-line/70">
                    {buildState.warnings.slice(0, 8).map((w) => (
                      <p key={w} className="text-[11px] text-amber-700 dark:text-amber-400 flex items-start gap-1.5">
                        <AlertTriangle className="w-3 h-3 shrink-0 mt-0.5" />
                        {w}
                      </p>
                    ))}
                  </div>
                )}

                {buildState.conflicts.length > 0 && (
                  <p className="text-[11px] text-fg-muted">
                    {buildState.conflicts.length} path ditulis ulang antar tahap (versi terakhir dipakai).
                  </p>
                )}
              </div>
            </section>
          )}
        </div>

        <div className="px-6 py-3.5 border-t border-line bg-panel-subtle/40 flex items-center justify-between gap-2 shrink-0">
          <p className="text-[11px] text-fg-subtle hidden sm:block">
            {buildState?.status === 'completed'
              ? `${buildState.fileCount} file siap diunduh`
              : 'Build berjalan di server — aman ditinggal, progress tersimpan selama server hidup.'}
          </p>
          <div className="flex items-center gap-2 ml-auto">
            {building && (
              <button type="button" className="kf-btn-outline !py-1.5 !px-3 !text-xs" onClick={cancelBuild}>
                <XCircle className="w-3.5 h-3.5" /> Batalkan
              </button>
            )}
            {buildState?.status === 'completed' && buildState.jobId && (
              <button
                type="button"
                className="kf-btn-outline !py-1.5 !px-3 !text-xs"
                disabled={downloading}
                onClick={downloadZip}
              >
                {downloading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                Unduh ZIP
              </button>
            )}
            <button
              type="button"
              className="kf-btn-primary !py-1.5 !px-3.5 !text-xs"
              disabled={!parsedSpec || busy || building || analyzing}
              onClick={startBuild}
            >
              {busy || building ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Rocket className="w-3.5 h-3.5" />}
              {building ? 'Membangun…' : buildState?.status === 'completed' ? 'Build Ulang' : 'Mulai Build'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle, CheckCircle2, Code2, Copy, Download, Eye, FileCode2, LayoutGrid, Loader2,
  Monitor, Moon, Pencil, RefreshCw, Rocket, RotateCcw, Save, Settings2, Smartphone, Sun, Tablet, Wand2, X, XCircle,
} from 'lucide-react';
import { api, type AppFilesResponse, type AppStateResponse, type AssetRow, type ScreenRow } from '../../lib/api';
import { normalizeAppSpec } from '../../../../shared/appSpecNormalize';
import { presetToFullstackConfig, resolveBestPresetId } from '../../../../shared/appPresets';
import type { FullstackStackConfig } from '../../../../shared/types';
import FullstackStackPicker from '../FullstackStackPicker';
import { buildAppPreviewPages, buildPreviewSrcDoc, extractSafeCssVarsFromFiles } from '../../lib/appPreview';
import { parseAiJson, waitForJob } from '../../lib/jobs';
import { toast } from '../../lib/toast';

type ModalTab = 'config' | 'files' | 'preview';
type PreviewViewport = 'desktop' | 'tablet' | 'mobile';
type PreviewSource = 'auto' | 'code' | 'canvas' | 'compare';

interface Props {
  projectId: string;
  projectName: string;
  screens?: ScreenRow[];
  assets?: AssetRow[];
  tokens?: Record<string, string>;
  onClose: () => void;
}

const VP_WIDTH: Record<PreviewViewport, number> = { desktop: 1280, tablet: 768, mobile: 390 };

export default function AppBuildModal({ projectId, projectName, screens = [], assets = [], tokens = {}, onClose }: Props) {
  const qc = useQueryClient();
  const hydrated = useRef(false);
  const analyzeAbortRef = useRef<AbortController | null>(null);
  const previewIframeRef = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    hydrated.current = false;
    return () => {
      analyzeAbortRef.current?.abort();
    };
  }, [projectId]);

  const { data: appState, refetch } = useQuery({
    queryKey: ['app-state', projectId],
    queryFn: () => api.get<AppStateResponse>(`/api/app/${projectId}`),
    enabled: !!projectId,
    refetchInterval: (q) => (q.state.data?.state?.status === 'running' ? 2000 : false),
  });

  const buildState = appState?.state || null;
  const building = buildState?.status === 'running';

  const { data: filesData, refetch: refetchFiles } = useQuery({
    queryKey: ['app-files', projectId, buildState?.jobId],
    queryFn: () => api.get<AppFilesResponse>(`/api/app/${projectId}/files`),
    enabled: !!projectId && buildState?.status === 'completed',
  });

  const [tab, setTab] = useState<ModalTab>('config');
  const [fsConfig, setFsConfig] = useState<FullstackStackConfig>(() => presetToFullstackConfig('react-hono-pg'));
  const [specText, setSpecText] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzeStatus, setAnalyzeStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [downloading, setDownloading] = useState(false);

  // File explorer state
  const [fileFilter, setFileFilter] = useState('');
  const [selectedFilePath, setSelectedFilePath] = useState('');
  const [editingFile, setEditingFile] = useState(false);
  const [editDraft, setEditDraft] = useState('');
  const [savingFile, setSavingFile] = useState(false);
  const [syncingScreens, setSyncingScreens] = useState(false);

  // Live preview state
  const [previewSlug, setPreviewSlug] = useState('');
  const [previewViewport, setPreviewViewport] = useState<PreviewViewport>('desktop');
  const [previewSource, setPreviewSource] = useState<PreviewSource>('auto');
  const [previewDark, setPreviewDark] = useState(false);

  const presetId = fsConfig.presetId || resolveBestPresetId(fsConfig);

  useEffect(() => {
    if (!appState || hydrated.current) return;
    hydrated.current = true;
    if (appState.appConfig && appState.appConfig.frontend && appState.appConfig.backend) {
      setFsConfig({
        ...presetToFullstackConfig(appState.presetId),
        ...appState.appConfig,
      });
    } else if (appState.presetId) {
      setFsConfig(presetToFullstackConfig(appState.presetId));
    }
    if (appState.spec) setSpecText(JSON.stringify(appState.spec, null, 2));
  }, [appState]);

  const prevBuildStatus = useRef<string | undefined>(undefined);
  useEffect(() => {
    const st = buildState?.status;
    if (prevBuildStatus.current === 'running' && st === 'completed') {
      refetchFiles();
      toast.success('Build selesai — klik tab Preview Website untuk melihat tampilan aplikasinya!');
    }
    prevBuildStatus.current = st;
  }, [buildState?.status, refetchFiles]);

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

  const generatedFiles = filesData?.files || [];
  const filteredFiles = useMemo(() => {
    const q = fileFilter.trim().toLowerCase();
    return q ? generatedFiles.filter((f) => f.path.toLowerCase().includes(q)) : generatedFiles;
  }, [generatedFiles, fileFilter]);

  useEffect(() => {
    if (!generatedFiles.length) return;
    if (!selectedFilePath || !generatedFiles.some((f) => f.path === selectedFilePath)) {
      setSelectedFilePath(generatedFiles[0].path);
    }
  }, [generatedFiles, selectedFilePath]);

  const activeFile = generatedFiles.find((f) => f.path === selectedFilePath) || generatedFiles[0];

  useEffect(() => {
    if (editingFile) return;
    setEditDraft(activeFile?.content || '');
  }, [activeFile?.path, activeFile?.content, editingFile]);

  useEffect(() => {
    setEditingFile(false);
  }, [activeFile?.path]);

  const previewPages = useMemo(
    () => (tab === 'preview' ? buildAppPreviewPages(generatedFiles, screens, parsedSpec || appState?.spec || null, assets) : []),
    [tab, generatedFiles, screens, parsedSpec, appState?.spec, assets],
  );

  const hasPreviewContent = useMemo(
    () => generatedFiles.length > 0 || screens.some((s) => Boolean(s.htmlContent?.trim())),
    [generatedFiles.length, screens],
  );

  const generatedRootCss = useMemo(
    () => (tab === 'preview' ? extractSafeCssVarsFromFiles(generatedFiles) : ''),
    [tab, generatedFiles],
  );

  useEffect(() => {
    if (!previewPages.length) return;
    if (!previewSlug || !previewPages.some((p) => p.slug === previewSlug)) {
      setPreviewSlug(previewPages[0].slug);
    }
  }, [previewPages, previewSlug]);

  const activePreviewPage = previewPages.find((p) => p.slug === previewSlug) || previewPages[0];

  // Handle clickable navigation inside the preview iframe
  useEffect(() => {
    const handler = (ev: MessageEvent) => {
      if (ev.source !== previewIframeRef.current?.contentWindow) return;
      const msg = ev.data as { type?: string; target?: string };
      if (!msg || msg.type !== 'KF_PREVIEW_NAV' || !msg.target) return;
      const clean = msg.target.replace(/^\/+/, '').split(/[?#]/)[0].toLowerCase();
      const match = previewPages.find(
        (p) => p.slug.toLowerCase() === clean || p.route.replace(/^\/+/, '').toLowerCase() === clean,
      );
      if (match) {
        setPreviewSlug(match.slug);
      } else {
        toast.info(`Navigasi ke "/${clean}"`);
      }
    };
    window.addEventListener('message', handler);
    return () => window.removeEventListener('message', handler);
  }, [previewPages]);

  const resolvedPreviewBody = useMemo(() => {
    if (!activePreviewPage) return '';
    if (previewSource === 'code') return activePreviewPage.codeHtml || '';
    if (previewSource === 'canvas') return activePreviewPage.canvasHtml || '';
    // auto: prefer codeHtml when available after build, fallback to canvasHtml
    return activePreviewPage.codeHtml || activePreviewPage.canvasHtml || '';
  }, [activePreviewPage, previewSource]);

  const activePreviewKind = useMemo<'code' | 'canvas-fallback' | 'canvas' | 'compare' | 'empty'>(() => {
    if (!activePreviewPage) return 'empty';
    if (previewSource === 'compare') return 'compare';
    if (previewSource === 'code') return activePreviewPage.codeHtml ? 'code' : 'empty';
    if (previewSource === 'canvas') return activePreviewPage.canvasHtml ? 'canvas' : 'empty';
    if (activePreviewPage.codeHtml) return 'code';
    if (activePreviewPage.canvasHtml) return 'canvas-fallback';
    return 'empty';
  }, [activePreviewPage, previewSource]);

  const previewSrcDoc = useMemo(
    () =>
      resolvedPreviewBody
        ? buildPreviewSrcDoc(
            resolvedPreviewBody,
            tokens,
            previewDark,
            activePreviewKind === 'code' ? generatedRootCss : '',
          )
        : '',
    [resolvedPreviewBody, tokens, previewDark, activePreviewKind, generatedRootCss],
  );

  const compareCanvasSrcDoc = useMemo(
    () =>
      previewSource === 'compare' && activePreviewPage?.canvasHtml
        ? buildPreviewSrcDoc(activePreviewPage.canvasHtml, tokens, previewDark)
        : '',
    [previewSource, activePreviewPage?.canvasHtml, tokens, previewDark],
  );

  const compareCodeSrcDoc = useMemo(
    () =>
      previewSource === 'compare' && activePreviewPage?.codeHtml
        ? buildPreviewSrcDoc(activePreviewPage.codeHtml, tokens, previewDark, generatedRootCss)
        : '',
    [previewSource, activePreviewPage?.codeHtml, tokens, previewDark, generatedRootCss],
  );

  const analyze = async () => {
    analyzeAbortRef.current?.abort();
    const ctrl = new AbortController();
    analyzeAbortRef.current = ctrl;
    setAnalyzing(true);
    setAnalyzeStatus('Menyimpan konfigurasi stack…');
    try {
      await api.put(`/api/projects/${projectId}`, {
        appStackPreset: presetId,
        appConfigJson: JSON.stringify(fsConfig),
      });
      if (ctrl.signal.aborted) return;
      setAnalyzeStatus('Menyiapkan analisis…');
      const res = await api.post<{ jobId: string }>('/api/ai/start', {
        jobType: 'extract_app_spec',
        projectId,
        input: {},
      });
      if (ctrl.signal.aborted) return;
      const job = await waitForJob(res.jobId, {
        signal: ctrl.signal,
        onText: (t) => setAnalyzeStatus(`Membaca desain… ${t.length.toLocaleString('id-ID')} karakter`),
      });
      if (ctrl.signal.aborted) return;
      if (job.status !== 'completed' || !job.resultJson) {
        throw new Error(job.errorMessage || 'Analisis aplikasi gagal');
      }
      const parsed = parseAiJson(job.resultJson);
      const normalized = normalizeAppSpec(parsed, { presetId, appName: projectName });
      if (!normalized.spec) throw new Error(normalized.errors.join('; ') || 'Spec tidak valid');
      setSpecText(JSON.stringify(normalized.spec, null, 2));
      // Persist analyzed spec so refresh/build uses the same spec
      await api.put(`/api/app/${projectId}/spec`, { spec: normalized.spec });
      qc.invalidateQueries({ queryKey: ['app-state', projectId] });
      qc.invalidateQueries({ queryKey: ['project', projectId] });
      qc.invalidateQueries({ queryKey: ['projects'] });
      toast.success(
        `${normalized.spec.entities.length} entitas · ${normalized.spec.endpoints.length} endpoint · ${normalized.spec.pages.length} halaman`,
      );
    } catch (e) {
      if ((e as Error).name !== 'AbortError') toast.error(`Analisis gagal: ${(e as Error).message}`);
    } finally {
      if (analyzeAbortRef.current === ctrl) {
        setAnalyzing(false);
        setAnalyzeStatus('');
      }
    }
  };

  const startBuild = async () => {
    if (!parsedSpec) {
      toast.error('Spec belum valid. Perbaiki dulu sebelum build.');
      return;
    }
    setBusy(true);
    try {
      await api.post(`/api/app/${projectId}/build`, { presetId, spec: parsedSpec, appConfig: fsConfig });
      await refetch();
      qc.invalidateQueries({ queryKey: ['project', projectId] });
      qc.invalidateQueries({ queryKey: ['projects'] });
      setTab('files');
      toast.info('Build aplikasi berjalan di server');
    } catch (e) {
      toast.error(`Gagal memulai build: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  const cancelBuild = async () => {
    try {
      await api.post(`/api/app/${projectId}/cancel`);
      await refetch();
      toast.info('Permintaan pembatalan dikirim');
    } catch (e) {
      toast.error(`Gagal membatalkan build: ${(e as Error).message}`);
    }
  };

  const resumeBuild = async () => {
    setBusy(true);
    try {
      await api.post(`/api/app/${projectId}/resume`);
      await refetch();
      setTab('files');
      toast.info('Melanjutkan build dari tahap yang gagal…');
    } catch (e) {
      toast.error(`Gagal melanjutkan build: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  const fixWarnings = async () => {
    setBusy(true);
    try {
      await api.post(`/api/app/${projectId}/fix-warnings`);
      await refetch();
      toast.info('AI sedang memperbaiki warning build…');
    } catch (e) {
      toast.error(`Gagal memulai perbaikan: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  const rebuildStep = async (stepKey: string) => {
    setBusy(true);
    try {
      await api.post(`/api/app/${projectId}/rebuild-step`, { step: stepKey });
      await refetch();
      setTab('files');
      toast.info(`Membangun ulang tahap "${stepKey}"`);
    } catch (e) {
      toast.error(`Gagal membangun ulang tahap: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  const saveFileEdit = async () => {
    if (!activeFile) return;
    setSavingFile(true);
    try {
      await api.put(`/api/app/${projectId}/files`, { path: activeFile.path, content: editDraft });
      await refetchFiles();
      setEditingFile(false);
      toast.success(`File "${activeFile.path}" tersimpan`);
    } catch (e) {
      toast.error(`Gagal menyimpan file: ${(e as Error).message}`);
    } finally {
      setSavingFile(false);
    }
  };

  const syncScreens = async () => {
    if (!parsedSpec?.pages?.length) {
      toast.error('Spec belum memiliki halaman untuk disinkronkan');
      return;
    }
    setSyncingScreens(true);
    try {
      const res = await api.post<{ ok: boolean; added: { slug: string; title: string }[]; totalScreens: number }>(
        `/api/app/${projectId}/sync-screens`,
        { spec: parsedSpec },
      );
      qc.invalidateQueries({ queryKey: ['project', projectId] });
      qc.invalidateQueries({ queryKey: ['screens', projectId] });
      toast.success(
        res.added.length
          ? `${res.added.length} halaman baru ditambahkan ke Kanvas (${res.totalScreens} total)`
          : `Semua ${res.totalScreens} halaman spec sudah ada di Kanvas`,
      );
    } catch (e) {
      toast.error(`Sinkronisasi gagal: ${(e as Error).message}`);
    } finally {
      setSyncingScreens(false);
    }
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

  const isLegacyBuild = buildState?.status === 'completed' && (buildState.builderVersion ?? 1) < 2;
  const isCanvasNewer =
    buildState?.status === 'completed' &&
    !isLegacyBuild &&
    screens.some((s) => Boolean(s.htmlContent?.trim()) && (s.updatedAt || 0) > buildState.updatedAt);

  return (
    <div
      className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-3 sm:p-4"
      onClick={building ? undefined : onClose}
    >
      <div
        className="kf-panel w-full max-w-6xl h-[92vh] flex flex-col overflow-hidden kf-scale-in"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header + Studio Tabs */}
        <div className="px-5 py-3.5 border-b border-line bg-panel-subtle/40 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-primary-50 border border-primary-200 flex items-center justify-center text-primary-600 dark:text-primary-400 shrink-0">
              <Rocket className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="font-bold text-sm sm:text-base text-fg truncate">Studio Aplikasi Full-Stack</h3>
              <p className="text-[11px] text-fg-muted truncate">
                {fsConfig.frontend} · {fsConfig.backend} · {fsConfig.database}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="kf-seg">
              <button
                type="button"
                onClick={() => setTab('config')}
                className={`kf-seg-item !px-3 !py-1.5 !text-xs ${tab === 'config' ? 'kf-seg-item-active' : ''}`}
              >
                <Settings2 className="w-3.5 h-3.5" /> Stack & Spec
              </button>
              <button
                type="button"
                onClick={() => setTab('files')}
                className={`kf-seg-item !px-3 !py-1.5 !text-xs ${tab === 'files' ? 'kf-seg-item-active' : ''}`}
              >
                <Code2 className="w-3.5 h-3.5" /> Build & File
                {generatedFiles.length > 0 && (
                  <span className="ml-1 px-1.5 py-0.2 rounded-full bg-primary-600 text-white text-[10px] font-bold">
                    {generatedFiles.length}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setTab('preview')}
                className={`kf-seg-item !px-3 !py-1.5 !text-xs ${tab === 'preview' ? 'kf-seg-item-active' : ''}`}
              >
                <Eye className="w-3.5 h-3.5" /> Preview Website
                {previewPages.length > 0 && (
                  <span className="ml-1 px-1.5 py-0.2 rounded-full bg-emerald-600 text-white text-[10px] font-bold">
                    {previewPages.length}
                  </span>
                )}
              </button>
            </div>

            <button type="button" className="kf-btn-ghost !p-2" onClick={onClose} aria-label="Tutup">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        {tab === 'config' && (
          <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-6">
            <section className="space-y-2.5">
              <p className="kf-label">1 · Konfigurasi Stack Aplikasi</p>
              <FullstackStackPicker value={fsConfig} disabled={building || analyzing} onChange={setFsConfig} />
            </section>

            <section className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="kf-label">2 · Review Spec Aplikasi (Entitas, Endpoint & Halaman)</p>
                <div className="flex items-center gap-2">
                  {parsedSpec && parsedSpec.pages.length > 0 && (
                    <button
                      type="button"
                      className="kf-btn-outline !py-1 !px-2.5 !text-[11px]"
                      disabled={syncingScreens || analyzing || building}
                      onClick={syncScreens}
                      title="Tambahkan halaman dari spec ke Kanvas & Sitemap project"
                    >
                      {syncingScreens ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <LayoutGrid className="w-3.5 h-3.5" />
                      )}
                      Sinkronkan ke Kanvas
                    </button>
                  )}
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
                    Klik <b>Analisis dari Desain</b> agar AI membaca PRD dan seluruh layar Anda untuk menyusun entitas,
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
                    className="w-full h-60 rounded-xl border border-line bg-panel-subtle/60 p-3 text-[11px] leading-relaxed font-mono text-fg focus:outline-none focus:ring-2 focus:ring-primary-500/30 resize-y"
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
          </div>
        )}

        {tab === 'files' && (
          <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
            {/* Build progress banner */}
            {buildState ? (
              <div className="px-5 py-3.5 border-b border-line bg-panel-subtle/30 space-y-2.5 shrink-0">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-fg">{buildState.currentStep}</span>
                  <div className="flex items-center gap-3">
                    {buildState.status === 'completed' && hasPreviewContent && (
                      <button
                        type="button"
                        onClick={() => setTab('preview')}
                        className="text-xs font-bold text-emerald-600 dark:text-emerald-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" /> Lihat Preview Website
                      </button>
                    )}
                    <span className="font-mono text-fg-subtle tabular-nums">
                      {doneSteps}/{totalSteps} tahap
                    </span>
                  </div>
                </div>
                <div className="h-1.5 bg-panel rounded-full overflow-hidden">
                  <div
                    className="h-full bg-primary-600 transition-all duration-300"
                    style={{ width: `${Math.round((doneSteps / Math.max(1, totalSteps)) * 100)}%` }}
                  />
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {buildState.steps.map((step) => (
                    <div
                      key={step.key}
                      className="flex items-center justify-between gap-1.5 text-[11px] text-fg-muted rounded-lg px-2 py-1 bg-panel/60 border border-line/60"
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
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
                          {step.fileCount > 0 ? ` · ${step.fileCount}f` : ''}
                        </span>
                      </div>
                      {!building && !busy && buildState.jobId && step.status !== 'pending' && (
                        <button
                          type="button"
                          onClick={() => rebuildStep(step.key)}
                          title={`Bangun ulang hanya tahap ${step.title}`}
                          className="p-1 rounded hover:bg-panel-hover text-fg-subtle hover:text-primary-600 shrink-0 cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
                {buildState.error && (
                  <p className="text-[11px] text-red-600 dark:text-red-400">{buildState.error}</p>
                )}
                {buildState.warnings.length > 0 && (
                  <details className="text-[11px] text-amber-700 dark:text-amber-400">
                    <summary className="cursor-pointer font-semibold flex items-center gap-2">
                      <span>
                        {buildState.warnings.length} catatan validasi statis
                      </span>
                      {buildState.status === 'completed' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            fixWarnings();
                          }}
                          className="kf-btn-outline !py-0.5 !px-2 !text-[10px] !text-amber-700 dark:!text-amber-400"
                        >
                          <Wand2 className="w-3 h-3" /> Perbaiki dengan AI
                        </button>
                      )}
                    </summary>
                    <ul className="mt-1 space-y-0.5 pl-4 list-disc">
                      {buildState.warnings.slice(0, 10).map((w) => (
                        <li key={w}>{w}</li>
                      ))}
                    </ul>
                  </details>
                )}
              </div>
            ) : (
              <div className="p-8 text-center text-xs text-fg-muted">
                Belum ada build. Buka tab <b>Stack & Spec</b> lalu klik <b>Mulai Build</b>.
              </div>
            )}

            {/* File Explorer */}
            {generatedFiles.length > 0 && (
              <div className="flex-1 flex min-h-0 overflow-hidden">
                <aside className="w-64 sm:w-72 border-r border-line bg-panel-subtle/30 flex flex-col min-h-0 shrink-0">
                  <div className="p-2.5 border-b border-line">
                    <input
                      className="kf-input !py-1.5 text-xs"
                      value={fileFilter}
                      onChange={(e) => setFileFilter(e.target.value)}
                      placeholder="Filter file (mis. controller, sql, tsx)…"
                    />
                  </div>
                  <div className="flex-1 overflow-y-auto p-1.5 space-y-0.5">
                    {filteredFiles.map((f) => {
                      const active = activeFile?.path === f.path;
                      return (
                        <button
                          key={f.path}
                          type="button"
                          onClick={() => setSelectedFilePath(f.path)}
                          className={`w-full text-left px-2.5 py-1.5 rounded-lg text-[11px] font-mono flex items-center gap-1.5 transition cursor-pointer ${
                            active
                              ? 'bg-primary-600 text-white'
                              : 'text-fg-muted hover:bg-panel-hover hover:text-fg'
                          }`}
                        >
                          <FileCode2 className="w-3.5 h-3.5 shrink-0 opacity-75" />
                          <span className="truncate">{f.path}</span>
                        </button>
                      );
                    })}
                  </div>
                </aside>

                <div className="flex-1 flex flex-col min-w-0 bg-canvas">
                  {activeFile ? (
                    <>
                      <div className="px-4 py-2 border-b border-line bg-panel flex items-center justify-between gap-2 shrink-0">
                        <span className="text-xs font-mono font-semibold text-fg truncate">{activeFile.path}</span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {editingFile ? (
                            <>
                              <button
                                type="button"
                                className="kf-btn-ghost !py-1 !px-2.5 !text-[11px]"
                                disabled={savingFile}
                                onClick={() => {
                                  setEditDraft(activeFile.content);
                                  setEditingFile(false);
                                }}
                              >
                                Batal
                              </button>
                              <button
                                type="button"
                                className="kf-btn-primary !py-1 !px-2.5 !text-[11px]"
                                disabled={savingFile}
                                onClick={saveFileEdit}
                              >
                                {savingFile ? <Loader2 className="w-3 h-3 animate-spin" /> : <Save className="w-3 h-3" />}
                                Simpan
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              className="kf-btn-outline !py-1 !px-2.5 !text-[11px]"
                              onClick={() => {
                                setEditDraft(activeFile.content);
                                setEditingFile(true);
                              }}
                            >
                              <Pencil className="w-3 h-3" /> Edit
                            </button>
                          )}
                          <button
                            type="button"
                            className="kf-btn-outline !py-1 !px-2.5 !text-[11px]"
                            onClick={() => {
                              navigator.clipboard.writeText(editingFile ? editDraft : activeFile.content);
                              toast.success('Isi file disalin');
                            }}
                          >
                            <Copy className="w-3 h-3" /> Salin
                          </button>
                        </div>
                      </div>
                      {editingFile ? (
                        <textarea
                          className="flex-1 w-full resize-none border-0 bg-canvas p-4 text-[11px] leading-relaxed font-mono text-fg focus:outline-none"
                          spellCheck={false}
                          value={editDraft}
                          onChange={(e) => setEditDraft(e.target.value)}
                        />
                      ) : (
                        <pre className="flex-1 overflow-auto p-4 text-[11px] leading-relaxed font-mono text-fg whitespace-pre">
                          {activeFile.content}
                        </pre>
                      )}
                    </>
                  ) : null}
                </div>
              </div>
            )}
          </div>
        )}

        {tab === 'preview' && (
          <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
            {/* Preview Toolbar */}
            <div className="px-4 py-2.5 border-b border-line bg-panel flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <select
                  aria-label="Pilih halaman preview"
                  value={activePreviewPage?.slug || ''}
                  onChange={(e) => setPreviewSlug(e.target.value)}
                  className="kf-select !py-1.5 text-xs max-w-60"
                >
                  {previewPages.map((p) => (
                    <option key={p.slug} value={p.slug}>
                      {p.title} ({p.route})
                    </option>
                  ))}
                </select>

                {activePreviewKind === 'code' && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300 shrink-0">
                    <CheckCircle2 className="w-3 h-3" /> Kode Build
                  </span>
                )}
                {activePreviewKind === 'canvas-fallback' && (
                  <span
                    title="Belum ada file halaman kode hasil build yang cocok dengan halaman ini — yang tampil adalah Desain Kanvas asli."
                    className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 border border-amber-500/40 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300 shrink-0"
                  >
                    <AlertTriangle className="w-3 h-3" /> Fallback Kanvas
                  </span>
                )}
                {activePreviewKind === 'canvas' && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-panel-subtle border border-line px-2 py-0.5 text-[10px] font-semibold text-fg-muted shrink-0">
                    Desain Kanvas
                  </span>
                )}

                {activePreviewPage?.sourcePath && activePreviewKind === 'code' && (
                  <span className="hidden md:inline-flex text-[11px] font-mono text-fg-subtle truncate max-w-64">
                    {activePreviewPage.sourcePath}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1.5 flex-wrap">
                {/* Source toggle: auto / rendered build code / high-fidelity canvas / side-by-side compare */}
                <div className="kf-seg">
                  {([
                    ['auto', 'Otomatis'],
                    ['code', 'Kode Build'],
                    ['canvas', 'Desain Kanvas'],
                    ['compare', 'Bandingkan'],
                  ] as const).map(([src, label]) => (
                    <button
                      key={src}
                      type="button"
                      onClick={() => setPreviewSource(src)}
                      className={`kf-seg-item !px-2 !py-1 !text-[11px] ${previewSource === src ? 'kf-seg-item-active' : ''}`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {/* Viewport switcher */}
                <div className="kf-seg">
                  {([
                    ['desktop', Monitor, 'Desktop'],
                    ['tablet', Tablet, 'Tablet'],
                    ['mobile', Smartphone, 'Mobile'],
                  ] as const).map(([vp, Icon, title]) => (
                    <button
                      key={vp}
                      type="button"
                      title={title}
                      onClick={() => setPreviewViewport(vp)}
                      className={`kf-seg-item !px-2 !py-1 ${previewViewport === vp ? 'kf-seg-item-active' : ''}`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => setPreviewDark((d) => !d)}
                  className="kf-btn-outline !py-1 !px-2 !text-xs"
                  title="Toggle Dark/Light preview"
                >
                  {previewDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>

            {/* Legacy or stale build warning banner */}
            {(isLegacyBuild || isCanvasNewer) && !building && (
              <div className="px-4 py-2.5 border-b border-amber-500/40 bg-amber-500/10 flex flex-wrap items-center justify-between gap-2 shrink-0">
                <p className="text-xs text-amber-800 dark:text-amber-300 flex items-center gap-2 min-w-0">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>
                    {isLegacyBuild ? (
                      <>
                        <b>Build lama terdeteksi:</b> kode frontend di project ini dibuat sebelum fitur port HTML Kanvas 1:1.
                      </>
                    ) : (
                      <>
                        <b>Kanvas lebih baru dari hasil build:</b> ada screen Kanvas yang diubah setelah build terakhir.
                      </>
                    )}{' '}
                    Klik <b>Bangun Ulang Frontend</b> supaya tampilan <b>Kode Build</b> &amp; <b>Bandingkan</b> mengikuti Desain Kanvas.
                  </span>
                </p>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => rebuildStep('client')}
                  className="kf-btn-primary !py-1 !px-3 !text-xs shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Bangun Ulang Frontend
                </button>
              </div>
            )}

            {/* Live Preview Iframe Stage */}
            <div className="flex-1 overflow-auto kf-dot-grid p-4 sm:p-6 flex justify-center items-start">
              {previewSource === 'compare' && activePreviewPage ? (
                <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 w-full">
                  <div className="bg-white dark:bg-zinc-950 rounded-xl border border-line-strong shadow-xl overflow-hidden min-w-0">
                    <div className="h-8 px-3 bg-panel-subtle border-b border-line flex items-center justify-between text-[11px] font-semibold text-fg-muted">
                      <span>Desain Kanvas (Asli)</span>
                      <span className="font-mono text-fg-subtle truncate">{activePreviewPage.slug}</span>
                    </div>
                    {compareCanvasSrcDoc ? (
                      <iframe
                        key={`cmp-canvas-${activePreviewPage.slug}-${previewDark}`}
                        title={`Canvas ${activePreviewPage.title}`}
                        sandbox="allow-scripts"
                        srcDoc={compareCanvasSrcDoc}
                        className="w-full h-[64vh] border-0 bg-white"
                      />
                    ) : (
                      <div className="h-[64vh] flex items-center justify-center p-6 text-xs text-fg-subtle text-center">
                        Halaman ini belum punya desain HTML di Kanvas.
                      </div>
                    )}
                  </div>
                  <div className="bg-white dark:bg-zinc-950 rounded-xl border border-line-strong shadow-xl overflow-hidden min-w-0">
                    <div className="h-8 px-3 bg-panel-subtle border-b border-line flex items-center justify-between text-[11px] font-semibold text-fg-muted">
                      <span>Kode Build (Export Preview)</span>
                      <span className="font-mono text-fg-subtle truncate">{activePreviewPage.sourcePath || '—'}</span>
                    </div>
                    {compareCodeSrcDoc ? (
                      <iframe
                        key={`cmp-code-${activePreviewPage.slug}-${previewDark}-${buildState?.jobId || ''}`}
                        title={`Build ${activePreviewPage.title}`}
                        sandbox="allow-scripts"
                        srcDoc={compareCodeSrcDoc}
                        className="w-full h-[64vh] border-0 bg-white"
                      />
                    ) : (
                      <div className="h-[64vh] flex items-center justify-center p-6 text-xs text-fg-subtle text-center">
                        Belum ada file kode hasil build yang cocok untuk halaman ini. Klik <b>Build Ulang</b> pada tahap <b>Frontend ter-wire</b>.
                      </div>
                    )}
                  </div>
                </div>
              ) : previewSrcDoc ? (
                <div
                  style={{ width: VP_WIDTH[previewViewport], maxWidth: '100%' }}
                  className="bg-white dark:bg-zinc-950 rounded-xl border border-line-strong shadow-2xl overflow-hidden transition-all duration-200"
                >
                  <div className="h-8 px-3 bg-panel-subtle border-b border-line flex items-center justify-between text-[11px] font-mono text-fg-subtle">
                    <div className="flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-full bg-rose-400" />
                      <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
                      <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
                    </div>
                    <span className="truncate">
                      {activePreviewPage?.route || '/'} · {fsConfig.frontend}
                    </span>
                    <span>{VP_WIDTH[previewViewport]}px</span>
                  </div>
                  <iframe
                    key={`${activePreviewPage?.slug}-${previewSource}-${previewDark}-${buildState?.jobId || ''}`}
                    ref={previewIframeRef}
                    title={`Preview ${activePreviewPage?.title || 'App'}`}
                    sandbox="allow-scripts"
                    srcDoc={previewSrcDoc}
                    className="w-full h-[68vh] border-0 bg-white"
                  />
                </div>
              ) : previewSource === 'code' && activePreviewPage ? (
                <div className="kf-panel p-8 max-w-md text-center space-y-2 my-auto">
                  <p className="text-sm font-bold text-fg">Tidak ada file kode yang cocok untuk “{activePreviewPage.title}”</p>
                  <p className="text-xs text-fg-muted leading-relaxed">
                    Halaman ini belum punya file frontend hasil build yang terdeteksi. Coba klik{' '}
                    <b>Bangun ulang tahap Frontend ter-wire</b> di tab <b>Build &amp; File</b> agar desain Kanvas
                    di-port 1:1 ke kode aplikasi.
                  </p>
                </div>
              ) : (
                <div className="kf-panel p-8 max-w-md text-center space-y-2 my-auto">
                  <p className="text-sm font-bold text-fg">Belum ada halaman untuk di-preview</p>
                  <p className="text-xs text-fg-muted leading-relaxed">
                    Desain minimal 1 screen di Kanvas atau jalankan <b>Mulai Build</b> pada tab <b>Stack & Spec</b>{' '}
                    terlebih dahulu agar tampilan frontend aplikasinya bisa langsung dilihat di sini.
                  </p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Footer */}
        <div className="px-5 py-3 border-t border-line bg-panel-subtle/40 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <p className="text-[11px] text-fg-subtle hidden sm:block">
            {buildState?.status === 'completed'
              ? `${buildState.fileCount} file siap dilihat & diunduh`
              : 'Build berjalan di server — hasil kode & tampilan web langsung bisa dilihat tanpa build lokal.'}
          </p>
          <div className="flex items-center gap-2 ml-auto">
            {building && (
              <button type="button" className="kf-btn-outline !py-1.5 !px-3 !text-xs" onClick={cancelBuild}>
                <XCircle className="w-3.5 h-3.5" /> Batalkan
              </button>
            )}
            {!building && (buildState?.status === 'failed' || buildState?.status === 'cancelled') && doneSteps > 0 && (
              <button
                type="button"
                className="kf-btn-outline !py-1.5 !px-3 !text-xs"
                disabled={busy}
                onClick={resumeBuild}
              >
                <RotateCcw className="w-3.5 h-3.5" /> Lanjutkan Build
              </button>
            )}
            {hasPreviewContent && tab !== 'preview' && (
              <button
                type="button"
                className="kf-btn-outline !py-1.5 !px-3 !text-xs"
                onClick={() => setTab('preview')}
              >
                <Eye className="w-3.5 h-3.5" /> Preview Website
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

import { useState, useCallback, useMemo, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import type { ProjectFull, ScreenRow, CommentRow, AssetRow, ShareLinkRow, JobRow } from '../lib/api';
import { useCanvas } from '../lib/store';
import { useJobPoll } from '../lib/jobs';
import CanvasBoard from '../components/CanvasBoard';
import { toast } from '../lib/toast';
import type { BridgeToHost, ScreenPlanItem, LintIssue } from '../../../shared/types';
import { ASSET_TYPES } from '../../../shared/constants';
import {
  Eye, MessageSquare, MousePointerClick, Monitor, Tablet, Smartphone, Sun, Moon,
  Sparkles, Plus, Send, Upload, Trash2, CheckCheck, History, Download, Link2, Wand2,
  Loader2, RefreshCw, AlertTriangle, PanelRightClose, PanelRightOpen, Save, X, Layers, ChevronLeft, Pin,
} from 'lucide-react';

type RightTab = 'comments' | 'ai' | 'assets' | 'edit' | 'history' | 'share';

export default function Workspace() {
  const { projectId } = useParams<{ projectId: string }>();
  const nav = useNavigate();
  const qc = useQueryClient();
  const canvas = useCanvas();
  const [rightOpen, setRightOpen] = useState(true);
  const [tab, setTab] = useState<RightTab>('comments');
  const [jobStream, setJobStream] = useState('');
  const [pendingPin, setPendingPin] = useState<{ uid: string; tag: string; snippet: string; xPct: number; yPct: number } | null>(null);
  const [directEdit, setDirectEdit] = useState<{ uid: string; tag: string; snippet: string } | null>(null);
  const [addScreenOpen, setAddScreenOpen] = useState(false);

  const { data: project } = useQuery({ queryKey: ['project', projectId], queryFn: () => api.get<ProjectFull>(`/api/projects/${projectId}`), enabled: !!projectId });
  const { data: screens } = useQuery({ queryKey: ['screens', projectId], queryFn: () => api.get<ScreenRow[]>(`/api/projects/${projectId}/screens`), enabled: !!projectId });
  const { data: comments } = useQuery({ queryKey: ['comments', projectId], queryFn: () => api.get<CommentRow[]>(`/api/projects/${projectId}/comments`).catch(() => []), enabled: !!projectId });
  const { data: assets } = useQuery({ queryKey: ['assets', projectId], queryFn: () => api.get<AssetRow[]>(`/api/assets/${projectId}`), enabled: !!projectId });
  const { data: shares } = useQuery({ queryKey: ['shares', projectId], queryFn: () => api.get<ShareLinkRow[]>(`/api/share/admin/project/${projectId}`), enabled: !!projectId });

  const activeScreen = screens?.find((s) => s.id === canvas.activeScreenId) || screens?.[0];
  useEffect(() => {
    if (!canvas.activeScreenId && screens?.length) canvas.setActiveScreen(screens[0].id);
  }, [screens]);

  const tokens = useMemo(() => {
    try { return JSON.parse(project?.designTokensJson || '{}') as Record<string, string>; } catch { return {}; }
  }, [project?.designTokensJson]);

  const sitemap = useMemo(() => {
    try { return JSON.parse(project?.sitemapJson || '[]') as ScreenPlanItem[]; } catch { return []; }
  }, [project?.sitemapJson]);

  // ---- bridge from iframe ----
  const onBridge = useCallback((msg: BridgeToHost & { type: string }) => {
    if (msg.type === 'KF_LINT_RESULT') {
      canvas.setLintIssues(msg.issues);
      // persist lint report for autofix
      if (activeScreen && JSON.stringify(msg.issues) !== activeScreen.lintReportJson) {
        api.put(`/api/projects/${projectId}/screens/${activeScreen.id}`, { lintReportJson: JSON.stringify(msg.issues) });
      }
    }
    if (msg.type === 'KF_PIN_ELEMENT' && 'uid' in msg) {
      setPendingPin({ uid: (msg as any).uid, tag: (msg as any).tag, snippet: (msg as any).snippet, xPct: (msg as any).xPct, yPct: (msg as any).yPct });
      setTab('comments');
    }
    if (msg.type === 'KF_SELECT_ELEMENT' && 'uid' in msg) {
      setDirectEdit({ uid: (msg as any).uid, tag: (msg as any).tag, snippet: (msg as any).snippet });
      setTab('edit');
    }
    if (msg.type === 'KF_NAVIGATE' && 'slug' in msg) {
      const target = screens?.find((s) => s.slug === (msg as any).slug);
      if (target) canvas.setActiveScreen(target.id);
    }
  }, [activeScreen, screens, projectId]);

  // ---- AI job handling ----
  const [activeJob, setActiveJob] = useState<string | null>(null);
  const [jobDone, setJobDone] = useState<JobRow | null>(null);
  useJobPoll(activeJob, (job) => {
    setJobDone(job);
    setActiveJob(null);
    qc.invalidateQueries({ queryKey: ['screens'] });
  });
  useEffect(() => {
    if (!activeJob) return;
    setJobStream('Menunggu AI…');
    const es = new EventSource(`/api/jobs/${activeJob}/stream`);
    es.onmessage = (ev) => {
      if (ev.data === '__DONE__') { es.close(); return; }
      setJobStream(ev.data === '' ? '' : JSON.parse(ev.data));
    };
    es.onerror = () => es.close();
    return () => es.close();
  }, [activeJob]);

  const startJob = async (jobType: string, input: Record<string, unknown>) => {
    setJobDone(null);
    setTab('ai');
    const res = await api.post<{ jobId: string }>('/api/ai/start', { jobType, projectId, screenId: canvas.activeScreenId, input });
    setActiveJob(res.jobId);
    return res.jobId;
  };

  // ---- mutations ----
  const saveHtml = useMutation({
    mutationFn: (p: { screenId: string; html: string; label: string }) =>
      api.put(`/api/projects/${projectId}/screens/${p.screenId}`, { htmlContent: p.html, snapshotLabel: p.label }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['screens'] }),
  });

  const extractPlan = useMutation({
    mutationFn: async () => {
      const jobId = await startJob('extract_plan', {});
      // poll inline for plan result
      for (let i = 0; i < 240; i++) {
        await new Promise((r) => setTimeout(r, 2000));
        const job = await api.get<JobRow>(`/api/jobs/${jobId}`);
        if (job.status === 'completed' && job.resultJson) {
          const plan = JSON.parse(job.resultJson) as { screens: ScreenPlanItem[]; shared_layout?: string };
          await api.put(`/api/projects/${projectId}`, { sitemapJson: JSON.stringify(plan.screens) });
          return plan;
        }
        if (job.status === 'failed') throw new Error(job.errorMessage || 'gagal');
      }
      throw new Error('timeout');
    },
    onSuccess: () => qc.invalidateQueries(),
    onError: (e) => toast(`Extract plan gagal: ${(e as Error).message}`,'err'),
  });

  const generateScreen = useMutation({
    mutationFn: async (item: ScreenPlanItem) => {
      setAddScreenOpen(false);
      setTab('ai');
      setJobDone(null);
      setJobStream('Merancang ' + item.title + '…');
      const res = await api.post<{ jobId: string }>('/api/ai/start', { jobType: 'generate_screen', projectId, input: { slug: item.slug, plan: sitemap, notes: item.description } });
      setActiveJob(res.jobId);
      for (let i = 0; i < 360; i++) {
        await new Promise((r) => setTimeout(r, 2000));
        const job = await api.get<JobRow>(`/api/jobs/${res.jobId}`);
        if (job.status === 'completed' && job.resultJson) {
          const created = await api.post<{ id: string }>(`/api/projects/${projectId}/screens`, {
            slug: item.slug, title: item.title, description: item.description, htmlContent: job.resultJson.trim(),
          });
          canvas.setActiveScreen(created.id);
          qc.invalidateQueries();
          return created;
        }
        if (job.status === 'failed') throw new Error(job.errorMessage || 'gagal');
      }
      throw new Error('timeout');
    },
    onError: (e) => toast(`Generate gagal: ${(e as Error).message}`,'err'),
  });

  const addManualScreen = useMutation({
    mutationFn: (p: { slug: string; title: string }) => api.post<{ id: string }>(`/api/projects/${projectId}/screens`, p),
    onSuccess: (r) => { setAddScreenOpen(false); canvas.setActiveScreen(r.id); qc.invalidateQueries(); },
  });

  const pollJob = async (jobId: string) => {
    for (let i = 0; i < 300; i++) {
      await new Promise((r) => setTimeout(r, 2000));
      const job = await api.get<JobRow>(`/api/jobs/${jobId}`);
      if (job.status === 'completed' && job.resultJson) return job;
      if (job.status === 'failed' || job.status === 'cancelled') throw new Error(job.errorMessage || 'AI gagal');
    }
    throw new Error('Timeout menunggu AI');
  };

  const designFor = async (slug: string, title: string, description: string, plan: ScreenPlanItem[]) => {
    setTab('ai');
    setJobStream(`Merancang ${title}…`);
    // target item must exist in the plan sent to the server, even if its slug differs from the sitemap
    const target = plan.find((p) => p.slug === slug) || { slug, title, description };
    const fullPlan = [target, ...plan.filter((p) => p.slug !== slug)];
    const res = await api.post<{ jobId: string }>('/api/ai/start', { jobType: 'generate_screen', projectId, input: { slug, plan: fullPlan, notes: description } });
    setActiveJob(res.jobId);
    const job = await pollJob(res.jobId);
    setActiveJob(null);
    return job.resultJson!.trim();
  };

  // fill an existing screen that has no HTML yet
  const fillScreen = useMutation({
    mutationFn: async (screen: ScreenRow) => {
      const item = sitemap.find((p) => p.slug === screen.slug) || { slug: screen.slug, title: screen.title, description: screen.description || '' };
      const html = await designFor(item.slug, item.title, item.description || '', sitemap.length ? sitemap : [item]);
      await api.put(`/api/projects/${projectId}/screens/${screen.id}`, { htmlContent: html, snapshotLabel: 'AI generate' });
    },
    onSuccess: () => qc.invalidateQueries(),
    onError: (e) => toast(`Generate gagal: ${(e as Error).message}`,'err'),
  });

  // PRD → sitemap (if missing) → design every page without HTML
  const buildAll = useMutation({
    mutationFn: async () => {
      let plan = sitemap;
      if (!plan.length) {
        setJobStream('Menyusun struktur halaman…');
        setTab('ai');
        const r = await api.post<{ jobId: string }>('/api/ai/start', { jobType: 'extract_plan', projectId, input: {} });
        setActiveJob(r.jobId);
        const job = await pollJob(r.jobId);
        setActiveJob(null);
        plan = (JSON.parse(job.resultJson!).screens || []).filter((s: ScreenPlanItem) => s.slug && s.title);
        if (!plan.length) throw new Error('Struktur halaman kosong');
        await api.put(`/api/projects/${projectId}`, { sitemapJson: JSON.stringify(plan) });
        qc.invalidateQueries();
      }
      const existing = new Map((screens || []).map((s) => [s.slug, s]));
      for (const [i, item] of plan.entries()) {
        const cur = existing.get(item.slug);
        if (cur?.htmlContent?.trim()) continue;
        setJobStream(`Halaman ${i + 1}/${plan.length}: ${item.title}…`);
        const html = await designFor(item.slug, item.title, item.description || '', plan);
        if (cur) await api.put(`/api/projects/${projectId}/screens/${cur.id}`, { htmlContent: html, snapshotLabel: 'AI generate' });
        else await api.post(`/api/projects/${projectId}/screens`, { slug: item.slug, title: item.title, description: item.description || '', htmlContent: html });
        qc.invalidateQueries();
      }
      setJobStream('');
    },
    onSuccess: () => qc.invalidateQueries(),
    onError: (e) => { setJobStream(''); toast(`Generate gagal: ${(e as Error).message}`,'err'); },
  });

  const applyPatches = useMutation({
    mutationFn: (jobId: string) => api.post<{ applied: string[]; skipped: string[] }>(`/api/ai/apply-patches`, { screenId: canvas.activeScreenId, jobId }),
    onSuccess: (r) => {
      qc.invalidateQueries();
      toast(`Patch diterapkan: ${r.applied.length}${r.skipped.length ? `, dilewati: ${r.skipped.length}` : ''}`);
    },
  });

  const commentsForScreen = (comments || []).filter((c) => c.screenId === activeScreen?.id);
  const mode = canvas.mode;

  if (!project) return <div className="flex flex-col items-center justify-center gap-2 h-full text-sm text-ink-500"><Loader2 className="w-6 h-6 animate-spin text-primary-600" />Memuat project…</div>;

  return (
    <div className="h-full flex flex-col">
      {/* Top bar */}
      <header className="h-14 border-b border-surface-200 bg-white flex items-center px-3 gap-2 shrink-0 relative">
        <button className="kf-btn-ghost !px-2" onClick={() => nav('/')} aria-label="Kembali"><ChevronLeft className="w-4 h-4" /></button>
        <div className="min-w-0">
          <p className="font-semibold text-sm truncate leading-tight">{project.name}</p>
          <p className="text-[11px] text-ink-400 truncate leading-tight">{activeScreen?.title || '—'}</p>
        </div>
        <span className="flex-1" />
        {!!activeJob && (
          <span className="hidden sm:inline-flex items-center gap-1.5 text-xs text-primary-700 bg-primary-50 border border-primary-200 rounded-full px-2.5 py-1">
            <Loader2 className="w-3.5 h-3.5 animate-spin" /> AI bekerja…
          </span>
        )}
        <button className="kf-btn-ghost !px-2" title="Toggle dark preview" onClick={() => canvas.setDark(!canvas.darkPreview)}>
          {canvas.darkPreview ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>
        <button className="kf-btn-ghost !px-2" aria-label="Panel alat" onClick={() => setRightOpen(!rightOpen)}>
          {rightOpen ? <PanelRightClose className="w-4 h-4" /> : <PanelRightOpen className="w-4 h-4" />}
        </button>
        {!!activeJob && <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-primary-100 overflow-hidden"><div className="kf-indeterminate h-full w-1/3 bg-primary-500" /></div>}
      </header>

      <div className="flex-1 flex min-h-0 flex-col md:flex-row">
        {/* Left: screens rail */}
        <aside className="hidden md:flex w-60 shrink-0 border-r border-surface-200 bg-white flex-col">
          <div className="flex-1 overflow-y-auto p-3">
            <div className="flex items-center justify-between mb-2 px-1">
              <span className="text-xs font-medium text-ink-400">Screens · {screens?.length || 0}</span>
              <button className="kf-btn-ghost !p-1" title="Generate dari PRD" onClick={() => setAddScreenOpen(true)}><Plus className="w-4 h-4" /></button>
            </div>
            <div className="flex flex-col gap-1">
              {screens?.map((s) => (
                <button key={s.id} onClick={() => canvas.setActiveScreen(s.id)}
                  className={`text-left px-2.5 py-2 rounded-lg transition-colors duration-150 ${s.id === activeScreen?.id ? 'bg-primary-50 ring-1 ring-inset ring-primary-200' : 'hover:bg-surface-200'}`}>
                  <span className={`block text-sm truncate ${s.id === activeScreen?.id ? 'text-primary-700 font-medium' : 'text-ink-800'}`}>{s.title}</span>
                  <span className="flex items-center gap-1 text-[11px] text-ink-400 truncate">
                    {s.slug}
                    {s.lintReportJson !== '[]' && <AlertTriangle className="w-3 h-3 text-amber-500 shrink-0" />}
                  </span>
                </button>
              ))}
              {!screens?.length && (
                <div className="text-xs text-ink-400 p-2">
                  Belum ada screen. {sitemap.length ? `Sitemap PRD punya ${sitemap.length} screen.` : ''}
                  <button className="kf-btn-outline w-full justify-center mt-2 text-xs" onClick={() => (sitemap.length ? setAddScreenOpen(true) : extractPlan.mutate())}>
                    {sitemap.length ? 'Generate screen' : extractPlan.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
                    {sitemap.length ? '' : ' Extract Plan dari PRD'}
                  </button>
                </div>
              )}
            </div>
          </div>
          <div className="border-t border-surface-200 p-3 space-y-2">
            <button className="kf-btn-outline w-full justify-center" onClick={() => setAddScreenOpen(true)}><Plus className="w-4 h-4" /> Tambah Screen</button>
            {!!project.prdMarkdown && (
              <button className="kf-btn-primary w-full justify-center" disabled={buildAll.isPending || fillScreen.isPending} onClick={() => buildAll.mutate()}>
                {buildAll.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
                {buildAll.isPending ? 'Membangun…' : 'Desain semua halaman'}
              </button>
            )}
          </div>
        </aside>

        {/* Mobile: screen chips */}
        {!!screens?.length && (
          <div className="md:hidden flex gap-1.5 overflow-x-auto px-3 py-2 bg-white border-b border-surface-200 shrink-0">
            {screens.map((s) => (
              <button key={s.id} onClick={() => canvas.setActiveScreen(s.id)}
                className={`shrink-0 px-2.5 py-1.5 rounded-full text-xs font-medium transition-colors ${s.id === activeScreen?.id ? 'bg-primary-600 text-white' : 'bg-surface-200 text-ink-600'}`}>
                {s.title}
                {s.lintReportJson !== '[]' && <AlertTriangle className="w-3 h-3 inline ml-1 text-amber-500" />}
              </button>
            ))}
          </div>
        )}

        {/* Center: canvas */}
        <div className="flex-1 flex flex-col min-w-0 relative">
          {activeScreen ? (
            <div className="relative flex-1 flex min-h-0">
              <CanvasBoard
                html={activeScreen.htmlContent || '<div style="height:100vh;background:#fff"></div>'}
                tokens={tokens}
                pins={commentsForScreen.map((c) => ({ id: c.id, xPct: c.pinXPct, yPct: c.pinYPct, status: c.status, label: c.instruction }))}
                onPinClick={(id) => { const c = commentsForScreen.find((x) => x.id === id); if (c) { canvas.setHighlight(c.targetUid); setTab('comments'); } }}
                onBridge={onBridge}
              />
              {/* floating toolbar */}
              <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 max-w-[calc(100%-16px)]">
                <div className="kf-panel rounded-full px-1.5 py-1 flex items-center gap-0.5 shadow-md flex-wrap justify-center">
                  <button title="Preview" className={`kf-seg-item !px-2.5 !py-1.5 ${mode === 'preview' ? 'kf-seg-item-active' : ''}`} onClick={() => canvas.setMode('preview')}><Eye className="w-4 h-4" /></button>
                  <button title="Annotate — klik elemen untuk pin" className={`kf-seg-item !px-2.5 !py-1.5 ${mode === 'annotate' ? 'kf-seg-item-active' : ''}`} onClick={() => canvas.setMode('annotate')}><Pin className="w-4 h-4" /></button>
                  <button title="Direct Edit (0 token)" className={`kf-seg-item !px-2.5 !py-1.5 ${mode === 'direct-edit' ? 'kf-seg-item-active' : ''}`} onClick={() => canvas.setMode('direct-edit')}><MousePointerClick className="w-4 h-4" /></button>
                  <span className="w-px h-5 bg-surface-200 mx-0.5" />
                  {([['desktop', Monitor], ['tablet', Tablet], ['mobile', Smartphone]] as const).map(([v, Icon]) => (
                    <button key={v} title={`Viewport ${v}`} className={`kf-seg-item !px-2 !py-1.5 ${canvas.viewport === v ? 'kf-seg-item-active' : ''}`} onClick={() => canvas.setViewport(v)}><Icon className="w-4 h-4" /></button>
                  ))}
                  <span className="w-px h-5 bg-surface-200 mx-0.5" />
                  <button title="Perkecil" className="kf-seg-item !px-2 !py-1.5 text-sm" onClick={() => { canvas.setAutoFit(false); canvas.setZoom(canvas.zoom - 0.1); }}>−</button>
                  <span className="w-11 text-center text-xs font-mono tabular-nums">{Math.round(canvas.zoom * 100)}%</span>
                  <button title="Perbesar" className="kf-seg-item !px-2 !py-1.5 text-sm" onClick={() => { canvas.setAutoFit(false); canvas.setZoom(canvas.zoom + 0.1); }}>+</button>
                  <span className="w-px h-5 bg-surface-200 mx-0.5" />
                  <button title="Tampilkan seluruh halaman" className={`kf-seg-item !px-2.5 !py-1.5 text-xs font-semibold ${canvas.autoFit ? 'text-primary-600' : ''}`}
                    onClick={() => { canvas.setAutoFit(true); canvas.setPan({ x: 0, y: 0 }); }}>Fit</button>
                </div>
              </div>
              {!activeScreen.htmlContent?.trim() && (
                <div className="absolute inset-0 flex items-center justify-center bg-surface-100/95 p-4">
                  <div className="kf-panel p-6 max-w-md text-center">
                    <div className="w-11 h-11 rounded-xl bg-surface-100 border border-surface-200 flex items-center justify-center mx-auto mb-3">
                      <Layers className="w-5 h-5 text-ink-400" />
                    </div>
                    <h3 className="font-semibold mb-1">Halaman ini belum punya desain</h3>
                    <p className="text-sm text-ink-600 mb-4">
                      {sitemap.length ? `PRD sudah punya ${sitemap.length} halaman.` : 'Belum ada struktur halaman dari PRD.'}
                    </p>
                    <div className="flex flex-col gap-2">
                      <button className="kf-btn-primary justify-center" disabled={fillScreen.isPending || buildAll.isPending}
                        onClick={() => fillScreen.mutate(activeScreen)}>
                        {(fillScreen.isPending || buildAll.isPending) ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                        Desain halaman ini
                      </button>
                      <button className="kf-btn-outline justify-center" disabled={fillScreen.isPending || buildAll.isPending}
                        onClick={() => buildAll.mutate()}>
                        <Wand2 className="w-4 h-4" /> Desain semua halaman dari PRD
                      </button>
                    </div>
                    {jobStream && <p className="text-xs text-primary-700 mt-3">{jobStream}</p>}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center gap-4 bg-surface-200 p-4">
              <div className="w-11 h-11 rounded-xl bg-white border border-surface-200 flex items-center justify-center">
                <Layers className="w-5 h-5 text-ink-400" />
              </div>
              <p className="text-sm text-ink-600">Belum ada screen di project ini</p>
              <div className="flex flex-col sm:flex-row gap-2">
                <button className="kf-btn-primary justify-center" disabled={buildAll.isPending || !project.prdMarkdown} onClick={() => buildAll.mutate()}>
                  {buildAll.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
                  {buildAll.isPending ? 'Membangun desain…' : 'Buat semua halaman dari PRD'}
                </button>
                <button className="kf-btn-outline justify-center" onClick={() => setAddScreenOpen(true)}><Plus className="w-4 h-4" /> Tambah manual</button>
              </div>
              {jobStream && <p className="text-xs text-primary-700">{jobStream}</p>}
              {!project.prdMarkdown && <p className="text-xs text-ink-400">Project ini belum punya PRD.</p>}
            </div>
          )}
        </div>

        {/* Right: tool panel */}
        {rightOpen && (
          <aside className="w-full md:w-80 shrink-0 border-t md:border-t-0 md:border-l border-surface-200 bg-white flex flex-col max-h-[50vh] md:max-h-none">
            <div className="grid grid-cols-6 p-1.5 border-b border-surface-200 shrink-0">
              {([['comments', 'Pin'], ['ai', 'AI'], ['assets', 'Aset'], ['edit', 'Edit'], ['history', 'Riwayat'], ['share', 'Share']] as const).map(([t, label]) => (
                <button key={t} className={tab === t ? 'kf-tab-active text-center !px-1' : 'kf-tab text-center !px-1'} onClick={() => setTab(t)}>{label}</button>
              ))}
            </div>
            <div className="flex-1 overflow-y-auto p-3">
              {tab === 'comments' && <CommentsTab projectId={projectId!} screen={activeScreen} comments={commentsForScreen} pendingPin={pendingPin} clearPin={() => setPendingPin(null)} highlight={canvas.setHighlight} />}
              {tab === 'ai' && <AiTab projectId={projectId!} screen={activeScreen} lintIssues={canvas.lintIssues} startJob={startJob} jobId={activeJob} stream={jobStream} done={jobDone} applyPatches={applyPatches} jobBusy={!!activeJob} />}
              {tab === 'assets' && <AssetsTab projectId={projectId!} assets={assets || []} />}
              {tab === 'edit' && <DirectEditTab selected={directEdit} screen={activeScreen} projectId={projectId!} />}
              {tab === 'history' && <HistoryTab screen={activeScreen} projectId={projectId!} onRestore={() => qc.invalidateQueries()} saveHtml={saveHtml.mutate} />}
              {tab === 'share' && <ShareTab projectId={projectId!} shares={shares || []} screens={screens || []} />}
            </div>
          </aside>
        )}
      </div>

      {/* Add screen modal */}
      {addScreenOpen && (
        <AddScreenModal sitemap={sitemap} existing={screens || []} onGenerate={(item) => generateScreen.mutate(item)} onManual={(slug, title) => addManualScreen.mutate({ slug, title })} onClose={() => setAddScreenOpen(false)} busy={generateScreen.isPending} />
      )}
    </div>
  );
}

// ---------- Tabs ----------
function CommentsTab({ projectId, screen, comments, pendingPin, clearPin, highlight }: {
  projectId: string; screen?: ScreenRow; comments: CommentRow[];
  pendingPin: { uid: string; tag: string; snippet: string; xPct: number; yPct: number } | null;
  clearPin: () => void; highlight: (uid: string | null) => void;
}) {
  const qc = useQueryClient();
  const { mode } = useCanvas();
  const [instruction, setInstruction] = useState('');
  const [author, setAuthor] = useState('Admin');
  const [applyGlobally, setApplyGlobally] = useState(false);
  const add = useMutation({
    mutationFn: () => api.post(`/api/projects/${projectId}/comments`, {
      screenId: screen?.id, targetUid: pendingPin!.uid, elementTag: pendingPin!.tag, elementSnippet: pendingPin!.snippet,
      pinXPct: pendingPin!.xPct, pinYPct: pendingPin!.yPct, authorName: author, instruction, applyGlobally,
    }),
    onSuccess: () => { clearPin(); setInstruction(''); qc.invalidateQueries(); },
  });
  const resolve = useMutation({
    mutationFn: (p: { id: string; status: string }) => api.post(`/api/share/admin/comments/${p.id}/${p.status}`),
    onSuccess: () => qc.invalidateQueries(),
  });

  return (
    <div className="space-y-3">
      {mode === 'annotate' ? (
        <p className="text-xs bg-primary-50 text-primary-700 border border-primary-200 rounded-lg px-3 py-2">Mode Annotate aktif — klik elemen di canvas untuk pin.</p>
      ) : (
        <p className="text-xs text-ink-400">Aktifkan mode <Pin className="w-3 h-3 inline" /> di toolbar lalu klik elemen untuk pin komentar.</p>
      )}

      {pendingPin && screen && (
        <div className="kf-panel p-3 border-primary-300 bg-primary-50/50 kf-fade-in">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-mono text-primary-700 truncate">{pendingPin.uid}</span>
            <button className="kf-btn-ghost !p-1" onClick={clearPin}><X className="w-3.5 h-3.5" /></button>
          </div>
          <input className="kf-input mb-2" placeholder="Nama reviewer" value={author} onChange={(e) => setAuthor(e.target.value)} />
          <textarea className="kf-input min-h-20 mb-2" placeholder="Instruksi revisi untuk AI…" value={instruction} onChange={(e) => setInstruction(e.target.value)} />
          <label className="flex items-center gap-2 text-xs text-ink-600 mb-2">
            <input type="checkbox" checked={applyGlobally} onChange={(e) => setApplyGlobally(e.target.checked)} />
            Terapkan ke semua screen (shared part)
          </label>
          <button className="kf-btn-primary w-full justify-center" disabled={!instruction.trim() || add.isPending} onClick={() => add.mutate()}>
            {add.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Pin className="w-4 h-4" />} Pin Komentar
          </button>
        </div>
      )}

      <div className="space-y-2">
        {comments.map((c) => (
          <div key={c.id} className={`kf-panel p-3 ${c.status === 'resolved' ? 'opacity-60' : ''} hover:border-primary-300 cursor-pointer`}
            onClick={() => highlight(c.targetUid)}>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-mono text-ink-600 truncate">{c.targetUid}</span>
              <div className="flex items-center gap-1 shrink-0">
                <span className={`kf-badge ${c.status === 'resolved' ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'}`}>{c.status}</span>
                <button className="kf-btn-ghost !p-1" title="Resolve/reopen"
                  onClick={(e) => { e.stopPropagation(); resolve.mutate({ id: c.id, status: c.status === 'open' ? 'resolved' : 'open' }); }}>
                  <CheckCheck className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
            <p className="text-sm mt-1">{c.instruction}</p>
            <p className="text-[11px] text-ink-400 mt-1">{c.authorName} · {new Date(c.createdAt).toLocaleString('id-ID')}</p>
          </div>
        ))}
        {!comments.length && !pendingPin && <p className="text-sm text-ink-400 text-center py-6">Belum ada pin di screen ini</p>}
      </div>
    </div>
  );
}

function AiTab({ projectId, screen, lintIssues, startJob, jobId, stream, done, applyPatches, jobBusy }: {
  projectId: string; screen?: ScreenRow; lintIssues: LintIssue[];
  startJob: (t: string, input: Record<string, unknown>) => Promise<string>;
  jobId: string | null; stream: string; done: JobRow | null;
  applyPatches: { mutate: (jobId: string) => void; isPending: boolean };
  jobBusy: boolean;
}) {
  const [generating, setGenerating] = useState(false);
  const doGenerate = async () => {
    setGenerating(true);
    await startJob('generate_screen', { slug: screen?.slug });
    setGenerating(false);
  };
  return (
    <div className="space-y-3">
      <div className="kf-panel p-3">
        <div className="flex items-center gap-2 mb-1">
          <Sparkles className="w-4 h-4 text-primary-600" />
          <p className="text-sm font-semibold">Regenerate halaman</p>
        </div>
        <p className="text-xs text-ink-500 mb-3">Buat ulang desain dari PRD + skill anti-slop. Menimpa HTML saat ini.</p>
        <button className="kf-btn-primary w-full justify-center" disabled={!screen || jobBusy || generating} onClick={doGenerate}>
          {(jobBusy || generating) ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
          {(jobBusy || generating) ? 'AI bekerja…' : 'Regenerate'}
        </button>
      </div>

      <div>
        <p className="kf-label mb-1.5">Tindakan lain</p>
        <div className="space-y-1.5">
          <button className="kf-btn-outline w-full justify-between !py-2 text-xs" disabled={!screen || !screen.htmlContent || jobBusy} onClick={() => startJob('apply_comments', {})}>
            <span className="flex items-center gap-2"><Pin className="w-4 h-4" /> Terapkan komentar terbuka</span>
          </button>
          <button className="kf-btn-outline w-full justify-between !py-2 text-xs" disabled={!screen || !lintIssues.length || jobBusy} onClick={() => startJob('autofix', { issues: lintIssues })}>
            <span className="flex items-center gap-2"><Wand2 className="w-4 h-4" /> Auto-Fix lint</span>
            {!!lintIssues.length && <span className="kf-badge bg-amber-100 text-amber-700">{lintIssues.length}</span>}
          </button>
          <button className="kf-btn-outline w-full justify-between !py-2 text-xs" disabled={!projectId || jobBusy} onClick={() => startJob('compile_code', {})}>
            <span className="flex items-center gap-2"><Download className="w-4 h-4" /> Compile ke framework</span>
          </button>
        </div>
      </div>

      {done && done.status === 'completed' && (
        <div className="text-xs bg-emerald-50 border border-emerald-200 text-emerald-700 rounded-lg px-3 py-2">
          <div className="flex items-center justify-between gap-2">
            <span>Selesai · {done.modelUsed}</span>
            <span className="tabular-nums">{done.promptTokens}+{done.completionTokens} tok</span>
          </div>
          {done.jobType === 'apply_comments' && (
            <button className="kf-btn-primary w-full justify-center mt-2 text-xs" disabled={applyPatches.isPending} onClick={() => applyPatches.mutate(done.id)}>
              {applyPatches.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCheck className="w-4 h-4" />} Terapkan Patch ke Screen
            </button>
          )}
          {done.jobType === 'compile_code' && (
            <ExportButton jobId={done.id} projectName={projectId} />
          )}
        </div>
      )}
      {done && done.status === 'failed' && (
        <div className="text-xs bg-red-50 border border-red-200 text-red-700 rounded-lg px-3 py-2 whitespace-pre-wrap">{done.errorMessage}</div>
      )}

      {(stream || jobBusy) && (
        <div>
          <p className="kf-label mt-4 mb-1.5">Log AI</p>
          <pre className="bg-surface-200 border border-surface-200 text-ink-600 text-[11px] leading-relaxed rounded-lg p-3 max-h-60 overflow-auto whitespace-pre-wrap font-mono">{stream.slice(-4000)}</pre>
        </div>
      )}

      {screen && screen.lintReportJson !== '[]' && (
        <div>
          <p className="kf-label mt-2 mb-1.5">Lint Issues ({lintIssues.length})</p>
          <div className="space-y-1.5">
            {lintIssues.map((i, idx) => (
              <div key={idx} className="text-xs bg-amber-50 border border-amber-200 text-amber-800 rounded-lg px-2.5 py-2 flex items-start gap-2">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                <div><span className="font-semibold">{i.kind}</span><span className="text-amber-700"> — {i.message}</span></div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function ExportButton({ jobId, projectName }: { jobId: string; projectName?: string }) {
  const [busy, setBusy] = useState(false);
  const download = async () => {
    setBusy(true);
    try {
      const res = await api.post<{ url: string }>(`/api/ai/export-zip`, { jobId });
      const a = document.createElement('a');
      a.href = res.url; a.download = `${projectName || 'kanvasforge'}-export.zip`; a.click();
    } catch (e) { toast('Export gagal: ' + (e as Error).message, 'err'); }
    setBusy(false);
  };
  return <button className="kf-btn-primary w-full justify-center mt-2 text-xs" disabled={busy} onClick={download}>
    {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />} Download ZIP
  </button>;
}

function AssetsTab({ projectId, assets }: { projectId: string; assets: AssetRow[] }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const upload = async (files: FileList | null, assetType: string, label: string, usage: string) => {
    if (!files?.length) return;
    setBusy(true);
    try {
      for (const f of Array.from(files)) {
        const form = new FormData();
        form.append('file', f);
        form.append('asset_type', assetType);
        form.append('label', label);
        form.append('usage_note', usage);
        await api.upload(`/api/assets/${projectId}`, form);
      }
      qc.invalidateQueries({ queryKey: ['assets', projectId] });
    } finally { setBusy(false); }
  };
  return (
    <div className="space-y-3">
      <UploadForm onUpload={upload} busy={busy} />
      <div className="space-y-2">
        {assets.map((a) => (
          <div key={a.id} className="kf-panel p-2.5 flex items-center gap-3">
            <img src={a.url || `/api/assets/${projectId}/${a.id}`} alt={a.label} className="w-10 h-10 rounded-lg object-cover bg-surface-100 shrink-0" />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium truncate">{a.label || a.originalName}</p>
              <p className="text-[11px] text-ink-400 truncate">{a.assetType} · {(a.sizeBytes / 1024).toFixed(0)} KB · {a.usageNote || 'tanpa note'}</p>
            </div>
            <button className="kf-btn-ghost !p-1.5 text-red-500" onClick={async () => { await api.del(`/api/assets/${projectId}/${a.id}`); qc.invalidateQueries(); }}>
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        ))}
        {!assets.length && <p className="text-sm text-ink-400 text-center py-6">Belum ada asset. Upload logo/foto agar AI memakai file asli.</p>}
      </div>
    </div>
  );
}

function UploadForm({ onUpload, busy }: { onUpload: (files: FileList | null, type: string, label: string, usage: string) => void; busy: boolean }) {
  const [type, setType] = useState('brand_logo');
  const [label, setLabel] = useState('');
  const [usage, setUsage] = useState('');
  return (
    <div className="kf-panel p-3 space-y-2">
      <div>
        <label className="kf-label">Tipe Asset</label>
        <select className="kf-input" value={type} onChange={(e) => setType(e.target.value)}>
          {ASSET_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
      </div>
      <div>
        <label className="kf-label">Label (untuk AI)</label>
        <input className="kf-input" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Logo utama warna putih" />
      </div>
      <div>
        <label className="kf-label">Usage note</label>
        <input className="kf-input" value={usage} onChange={(e) => setUsage(e.target.value)} placeholder="Taruh di navbar kiri, tinggi 32px" />
      </div>
      <label className="kf-btn-outline w-full justify-center cursor-pointer">
        {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />} Upload File
        <input type="file" multiple accept="image/*" className="hidden" onChange={(e) => { onUpload(e.target.files, type, label, usage); e.target.value = ''; }} />
      </label>
    </div>
  );
}

function DirectEditTab({ selected, screen, projectId }: { selected: { uid: string; tag: string; snippet: string } | null; screen?: ScreenRow; projectId: string }) {
  const [form, setForm] = useState({ text: '', classes: '', bg: '', textColor: '', src: '' });
  const [status, setStatus] = useState('');
  useEffect(() => { setStatus(''); }, [selected?.uid]);

  if (!screen?.htmlContent) return <p className="text-sm text-ink-400 text-center py-6">Belum ada HTML di screen ini</p>;

  const getEl = () => {
    try { return (document.querySelector('iframe[title="canvas"]') as HTMLIFrameElement | null)?.contentDocument?.querySelector(`[data-uid="${selected?.uid}"]`) as HTMLElement | null; } catch { return null; }
  };

  // 0-token: edit DOM iframe langsung
  const applyEdit = () => {
    const el = getEl();
    if (!el) { setStatus('Elemen tidak ditemukan di canvas'); return; }
    if (form.text) el.textContent = form.text;
    if (form.classes) el.setAttribute('class', form.classes);
    if (form.src) (el as HTMLElement).setAttribute('src', form.src);
    if (form.bg) el.style.backgroundColor = form.bg;
    if (form.textColor) el.style.color = form.textColor;
    setStatus('Diterapkan di canvas — klik Simpan untuk persist.');
  };

  const persist = async () => {
    const el = getEl();
    if (!el) { setStatus('Elemen tidak ditemukan'); return; }
    await api.post(`/api/projects/${projectId}/screens/${screen.id}/patch-element`, {
      targetUid: selected!.uid, newHtml: el.outerHTML,
    });
    setStatus('Tersimpan ke database ✓');
  };

  return (
    <div className="space-y-3">
      {selected ? (
        <>
          <div className="text-xs font-mono bg-surface-100 rounded-lg p-2 truncate">{selected.uid} &lt;{selected.tag}&gt;</div>
          <div>
            <label className="kf-label">Teks</label>
            <input className="kf-input" value={form.text} onChange={(e) => setForm({ ...form, text: e.target.value })} />
          </div>
          <div>
            <label className="kf-label">Classes (Tailwind)</label>
            <input className="kf-input font-mono text-xs" value={form.classes} onChange={(e) => setForm({ ...form, classes: e.target.value })} />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="kf-label">Background</label>
              <input type="color" className="kf-input h-10 p-1" value={form.bg || '#ffffff'} onChange={(e) => setForm({ ...form, bg: e.target.value })} />
            </div>
            <div>
              <label className="kf-label">Text color</label>
              <input type="color" className="kf-input h-10 p-1" value={form.textColor || '#000000'} onChange={(e) => setForm({ ...form, textColor: e.target.value })} />
            </div>
          </div>
          <div>
            <label className="kf-label">Image src (URL/asset)</label>
            <input className="kf-input font-mono text-xs" value={form.src} onChange={(e) => setForm({ ...form, src: e.target.value })} />
          </div>
          <div className="flex gap-2">
            <button className="kf-btn-primary flex-1 justify-center" onClick={applyEdit}>Terapkan (0 token)</button>
            <button className="kf-btn-outline flex-1 justify-center" onClick={persist}><Save className="w-4 h-4" /> Simpan</button>
          </div>
          {status && <p className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">{status}</p>}
        </>
      ) : (
        <p className="text-sm text-ink-400 text-center py-6">Aktifkan mode Direct Edit lalu klik elemen di canvas</p>
      )}
    </div>
  );
}

function HistoryTab({ screen, projectId, onRestore, saveHtml }: { screen?: ScreenRow; projectId: string; onRestore: () => void; saveHtml: (p: { screenId: string; html: string; label: string }) => void }) {
  const qc = useQueryClient();
  const { data: snaps } = useQuery({
    queryKey: ['snaps', screen?.id],
    queryFn: () => api.get<{ id: string; versionNumber: number; label: string; createdAt: number }[]>(`/api/projects/${projectId}/screens/${screen!.id}/snapshots`),
    enabled: !!screen,
  });
  const restore = useMutation({
    mutationFn: (id: string) => api.post(`/api/projects/${projectId}/screens/${screen!.id}/snapshots/${id}/restore`),
    onSuccess: () => { onRestore(); qc.invalidateQueries(); },
  });
  return (
    <div className="space-y-2">
      {screen && (
        <button className="kf-btn-outline w-full justify-center" onClick={() => saveHtml({ screenId: screen.id, html: screen.htmlContent, label: 'manual save' })}>
          <Save className="w-4 h-4" /> Snapshot Manual
        </button>
      )}
      {snaps?.map((s) => (
        <div key={s.id} className="kf-panel p-2.5 flex items-center justify-between">
          <div>
            <p className="text-sm">v{s.versionNumber} — {s.label}</p>
            <p className="text-[11px] text-ink-400">{new Date(s.createdAt).toLocaleString('id-ID')}</p>
          </div>
          <button className="kf-btn-ghost !px-2" onClick={() => restore.mutate(s.id)}><History className="w-4 h-4" /></button>
        </div>
      ))}
      {!snaps?.length && <p className="text-sm text-ink-400 text-center py-6">Belum ada snapshot</p>}
    </div>
  );
}

function ShareTab({ projectId, shares, screens }: { projectId: string; shares: ShareLinkRow[]; screens: ScreenRow[] }) {
  const qc = useQueryClient();
  const [pin, setPin] = useState('');
  const create = useMutation({
    mutationFn: () => api.post(`/api/share/admin/project/${projectId}`, { pin: pin || undefined }),
    onSuccess: () => { setPin(''); qc.invalidateQueries(); },
  });
  const origin = window.location.origin;
  return (
    <div className="space-y-3">
      <div className="kf-panel p-3 space-y-2">
        <label className="kf-label">PIN (opsional, 4-8 digit)</label>
        <input className="kf-input" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} placeholder="Tanpa PIN = publik" />
        <button className="kf-btn-primary w-full justify-center" disabled={create.isPending} onClick={() => create.mutate()}>
          <Link2 className="w-4 h-4" /> Buat Review Link
        </button>
      </div>
      {shares.map((s) => (
        <div key={s.id} className="kf-panel p-3">
          <div className="flex items-center gap-2">
            <code className="text-xs bg-surface-100 rounded px-2 py-1 flex-1 truncate">{origin}/share/{s.token}</code>
            <button className="kf-btn-ghost !p-1.5" onClick={() => navigator.clipboard.writeText(`${origin}/share/${s.token}`)}><Link2 className="w-3.5 h-3.5" /></button>
            <button className="kf-btn-ghost !p-1.5 text-red-500" onClick={async () => { await api.del(`/api/share/admin/link/${s.id}`); qc.invalidateQueries(); }}><Trash2 className="w-3.5 h-3.5" /></button>
          </div>
          <p className="text-[11px] text-ink-400 mt-1">{s.hasPin ? '🔐 PIN' : 'Publik'} · {screens.length} screen · <a className="text-primary-600 underline" href={`/share/${s.token}`} target="_blank">buka</a></p>
        </div>
      ))}
      {!shares.length && <p className="text-sm text-ink-400 text-center py-6">Belum ada share link</p>}
    </div>
  );
}

function AddScreenModal({ sitemap, existing, onGenerate, onManual, onClose, busy }: {
  sitemap: ScreenPlanItem[]; existing: ScreenRow[];
  onGenerate: (item: ScreenPlanItem) => void; onManual: (slug: string, title: string) => void;
  onClose: () => void; busy: boolean;
}) {
  const [slug, setSlug] = useState('');
  const [title, setTitle] = useState('');
  const existingSlugs = new Set(existing.map((s) => s.slug));
  const remaining = sitemap.filter((s) => !existingSlugs.has(s.slug));
  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4" onClick={onClose}>
      <div className="kf-panel w-full max-w-md p-5 kf-fade-in max-h-[80vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <h3 className="font-bold mb-4">Tambah Screen</h3>
        {busy ? (
          <div className="py-10 text-center"><Loader2 className="w-6 h-6 animate-spin mx-auto text-primary-600 mb-3" /><p className="text-sm text-ink-600">AI merancang screen…</p></div>
        ) : (
          <>
            {remaining.length > 0 && (
              <div className="mb-4">
                <p className="kf-label">Dari Sitemap PRD ({remaining.length} tersisa)</p>
                <div className="space-y-1.5">
                  {remaining.map((s) => (
                    <button key={s.slug} className="kf-btn-outline w-full !justify-start text-left" onClick={() => onGenerate(s)}>
                      <Sparkles className="w-4 h-4 text-primary-600 shrink-0" />
                      <span className="truncate"><b>{s.title}</b> <span className="text-ink-400 text-xs">— {s.description?.slice(0, 60)}</span></span>
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div className="border-t border-surface-200 pt-4 space-y-2">
              <p className="kf-label">Screen Manual Kosong</p>
              <input className="kf-input" placeholder="Judul" value={title} onChange={(e) => setTitle(e.target.value)} />
              <input className="kf-input font-mono" placeholder="slug (kebab-case)" value={slug} onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-'))} />
              <button className="kf-btn-outline w-full justify-center" disabled={!slug || !title} onClick={() => onManual(slug, title)}>
                <Plus className="w-4 h-4" /> Tambah
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

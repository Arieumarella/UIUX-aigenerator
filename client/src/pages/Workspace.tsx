import { Suspense, lazy, useState, useCallback, useMemo, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import type {
  ProjectFull, ScreenRow, CommentRow, AssetRow, ShareLinkRow, JobRow, BatchStateRow,
  SnapshotRow, ComponentItemRow,
} from '../lib/api';
import { useApp, useCanvas } from '../lib/store';
import { useJobPoll } from '../lib/jobs';
import CanvasBoard from '../components/CanvasBoard';
import WorkspaceHeader, { type WorkspaceViewMode } from '../components/workspace/WorkspaceHeader';
import ScreensSidebar from '../components/workspace/ScreensSidebar';
import InspectorPanel, { type RightTab } from '../components/workspace/InspectorPanel';
import AddScreenModal from '../components/workspace/AddScreenModal';
import { toast } from '../lib/toast';
import type { BridgeToHost, ScreenPlanItem } from '../../../shared/types';
import { Sparkles, Plus, Wand2, Loader2, Layers, ListFilter, X } from 'lucide-react';

const PrdDrawerModal = lazy(() => import('../components/workspace/PrdDrawerModal'));
const CodeEditorModal = lazy(() => import('../components/workspace/CodeEditorModal'));
const FlowMapBoard = lazy(() => import('../components/workspace/FlowMapBoard'));
const CompareBoard = lazy(() => import('../components/workspace/CompareBoard'));
const DiffCompareModal = lazy(() => import('../components/workspace/DiffCompareModal'));
const VariationsModal = lazy(() => import('../components/workspace/VariationsModal'));

export default function Workspace() {
  const { projectId } = useParams<{ projectId: string }>();
  const nav = useNavigate();
  const qc = useQueryClient();
  const user = useApp((s) => s.user);
  const canvas = useCanvas();

  const canEdit = !user || user.role === 'admin' || user.role === 'editor';

  const [viewMode, setViewMode] = useState<WorkspaceViewMode>('canvas');
  const [leftOpen, setLeftOpen] = useState(true);
  const [mobileScreensOpen, setMobileScreensOpen] = useState(false);
  const [rightOpen, setRightOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true,
  );
  const [tab, setTab] = useState<RightTab>('comments');
  const [jobStream, setJobStream] = useState('');
  const [pendingPin, setPendingPin] = useState<{
    uid: string;
    tag: string;
    snippet: string;
    xPct: number;
    yPct: number;
  } | null>(null);
  const [directEdit, setDirectEdit] = useState<{ uid: string; tag: string; snippet: string } | null>(null);
  const [addScreenOpen, setAddScreenOpen] = useState(false);
  const [prdOpen, setPrdOpen] = useState(false);
  const [codeOpen, setCodeOpen] = useState(false);
  const [variationsOpen, setVariationsOpen] = useState(false);
  const [diffSnapshot, setDiffSnapshot] = useState<SnapshotRow | null>(null);
  const [liveTokens, setLiveTokens] = useState<Record<string, string> | null>(null);
  const [navSlugs, setNavSlugs] = useState<string[]>([]);
  const [redoStack, setRedoStack] = useState<Record<string, { html: string; label: string }[]>>({});

  const { data: project } = useQuery({
    queryKey: ['project', projectId],
    queryFn: () => api.get<ProjectFull>(`/api/projects/${projectId}`),
    enabled: !!projectId,
  });
  const { data: screens } = useQuery({
    queryKey: ['screens', projectId],
    queryFn: () => api.get<ScreenRow[]>(`/api/projects/${projectId}/screens`),
    enabled: !!projectId,
  });
  const { data: comments } = useQuery({
    queryKey: ['comments', projectId],
    queryFn: () => api.get<CommentRow[]>(`/api/projects/${projectId}/comments`).catch(() => []),
    enabled: !!projectId,
  });
  const { data: assets } = useQuery({
    queryKey: ['assets', projectId],
    queryFn: () => api.get<AssetRow[]>(`/api/assets/${projectId}`),
    enabled: !!projectId,
  });
  const { data: shares } = useQuery({
    queryKey: ['shares', projectId],
    queryFn: () => api.get<ShareLinkRow[]>(`/api/share/admin/project/${projectId}`).catch(() => []),
    enabled: !!projectId,
  });

  const activeScreen = screens?.find((s) => s.id === canvas.activeScreenId) || screens?.[0];

  const { data: snapshots } = useQuery({
    queryKey: ['snaps', activeScreen?.id],
    queryFn: () => api.get<SnapshotRow[]>(`/api/projects/${projectId}/screens/${activeScreen!.id}/snapshots`),
    enabled: !!projectId && !!activeScreen?.id,
  });

  // Server-side batch build polling
  const { data: batchState, refetch: refetchBatch } = useQuery({
    queryKey: ['batch', projectId],
    queryFn: () => api.get<BatchStateRow>(`/api/ai/batch/${projectId}`),
    enabled: !!projectId,
    refetchInterval: (q) => (q.state.data?.status === 'running' ? 2000 : false),
  });

  const prevBatchStatus = useRef<string>('idle');
  const prevBatchCompleted = useRef<number>(0);

  useEffect(() => {
    if (!batchState) return;
    if (batchState.status === 'running' && batchState.completed !== prevBatchCompleted.current) {
      prevBatchCompleted.current = batchState.completed;
      qc.invalidateQueries({ queryKey: ['screens', projectId] });
      qc.invalidateQueries({ queryKey: ['project', projectId] });
    }
    if (prevBatchStatus.current === 'running' && batchState.status === 'completed') {
      qc.invalidateQueries({ queryKey: ['screens', projectId] });
      qc.invalidateQueries({ queryKey: ['project', projectId] });
      toast.success('Semua halaman dari PRD selesai dirancang');
    }
    if (prevBatchStatus.current === 'running' && batchState.status === 'failed') {
      qc.invalidateQueries({ queryKey: ['screens', projectId] });
      toast.error(batchState.error || 'Sebagian halaman gagal dibuat');
    }
    prevBatchStatus.current = batchState.status;
    prevBatchCompleted.current = batchState.completed;
  }, [batchState, projectId, qc]);

  useEffect(() => {
    if (!screens?.length) return;
    if (!canvas.activeScreenId || !screens.some((s) => s.id === canvas.activeScreenId)) {
      canvas.setActiveScreen(screens[0].id);
    }
  }, [screens, canvas.activeScreenId]);

  useEffect(() => {
    setNavSlugs([]);
  }, [activeScreen?.id]);

  const tokens = useMemo(() => {
    if (liveTokens) return liveTokens;
    try {
      return JSON.parse(project?.designTokensJson || '{}') as Record<string, string>;
    } catch {
      return {};
    }
  }, [project?.designTokensJson, liveTokens]);

  const sitemap = useMemo(() => {
    try {
      return JSON.parse(project?.sitemapJson || '[]') as ScreenPlanItem[];
    } catch {
      return [];
    }
  }, [project?.sitemapJson]);

  const brokenNavSlugs = useMemo(() => {
    const existing = new Set((screens || []).map((s) => s.slug));
    return navSlugs.filter((slug) => !existing.has(slug));
  }, [navSlugs, screens]);

  const activeStatesMap = useMemo(() => {
    try {
      return JSON.parse(activeScreen?.statesJson || '{}') as Record<string, string>;
    } catch {
      return {};
    }
  }, [activeScreen?.statesJson]);

  const activeHtml = useMemo(() => {
    if (!activeScreen) return '';
    if (canvas.activeStateName && activeStatesMap[canvas.activeStateName]) {
      return activeStatesMap[canvas.activeStateName];
    }
    return activeScreen.htmlContent || '';
  }, [activeScreen, canvas.activeStateName, activeStatesMap]);

  // ---- Bridge events from iframe ----
  const onBridge = useCallback(
    (msg: BridgeToHost & { type: string }) => {
      if (msg.type === 'KF_NAV_LINKS' && 'slugs' in msg) {
        setNavSlugs(msg.slugs);
      }
      if (msg.type === 'KF_LINT_RESULT' && 'issues' in msg) {
        canvas.setLintIssues(msg.issues);
        if (canEdit && activeScreen && JSON.stringify(msg.issues) !== activeScreen.lintReportJson) {
          api.put(`/api/projects/${projectId}/screens/${activeScreen.id}`, {
            lintReportJson: JSON.stringify(msg.issues),
          });
        }
      }
      if (msg.type === 'KF_PIN_ELEMENT' && 'uid' in msg) {
        setPendingPin({
          uid: msg.uid,
          tag: msg.tag,
          snippet: msg.snippet,
          xPct: msg.xPct,
          yPct: msg.yPct,
        });
        setTab('comments');
        setRightOpen(true);
      }
      if (msg.type === 'KF_SELECT_ELEMENT' && 'uid' in msg && canEdit) {
        setDirectEdit({ uid: msg.uid, tag: msg.tag, snippet: msg.snippet });
        setTab('edit');
        setRightOpen(true);
      }
      if (msg.type === 'KF_INLINE_TEXT_COMMIT' && 'uid' in msg && canEdit && activeScreen) {
        api
          .post(`/api/projects/${projectId}/screens/${activeScreen.id}/patch-element`, {
            targetUid: msg.uid,
            newHtml: msg.outerHtml,
          })
          .then(() => {
            qc.invalidateQueries({ queryKey: ['screens', projectId] });
            qc.invalidateQueries({ queryKey: ['snaps', activeScreen.id] });
            toast.success('Teks diperbarui (0 token)');
          })
          .catch((e: Error) => toast.error(e.message));
      }
      if (msg.type === 'KF_NAVIGATE' && 'slug' in msg) {
        const target = screens?.find((s) => s.slug === msg.slug);
        if (target) canvas.setActiveScreen(target.id);
        else toast.info(`Screen "/${msg.slug}" belum dibuat`);
      }
    },
    [activeScreen, screens, projectId, canEdit, qc],
  );

  // ---- AI job streaming & polling ----
  const [activeJob, setActiveJob] = useState<string | null>(null);
  const [jobDone, setJobDone] = useState<JobRow | null>(null);

  useJobPoll(activeJob, (job) => {
    setJobDone(job);
    setActiveJob(null);
    qc.invalidateQueries({ queryKey: ['screens', projectId] });
  });

  useEffect(() => {
    if (!activeJob) return;
    setJobStream('Menunggu AI…');
    const es = new EventSource(`/api/jobs/${activeJob}/stream`);
    es.onmessage = (ev) => {
      if (ev.data === '__DONE__') {
        es.close();
        return;
      }
      setJobStream(ev.data === '' ? '' : JSON.parse(ev.data));
    };
    es.onerror = () => es.close();
    return () => es.close();
  }, [activeJob]);

  const startJob = async (jobType: string, input: Record<string, unknown>) => {
    setJobDone(null);
    setTab('ai');
    setRightOpen(true);
    const res = await api.post<{ jobId: string }>('/api/ai/start', {
      jobType,
      projectId,
      screenId: activeScreen?.id,
      input,
    });
    setActiveJob(res.jobId);
    return res.jobId;
  };

  const cancelJob = async () => {
    if (!activeJob) return;
    await api.post(`/api/jobs/${activeJob}/cancel`);
    setActiveJob(null);
    toast.info('Permintaan pembatalan dikirim');
  };

  const pollJob = async (jobId: string) => {
    for (let i = 0; i < 300; i++) {
      await new Promise((r) => setTimeout(r, 2000));
      const job = await api.get<JobRow>(`/api/jobs/${jobId}`);
      if (job.status === 'completed' && job.resultJson) return job;
      if (job.status === 'failed' || job.status === 'cancelled') {
        throw new Error(job.errorMessage || 'AI gagal');
      }
    }
    throw new Error('Timeout menunggu AI');
  };

  const designFor = async (slug: string, title: string, description: string, plan: ScreenPlanItem[]) => {
    setTab('ai');
    setJobStream(`Merancang ${title}…`);
    const target = plan.find((p) => p.slug === slug) || { slug, title, description };
    const fullPlan = [target, ...plan.filter((p) => p.slug !== slug)];
    const res = await api.post<{ jobId: string }>('/api/ai/start', {
      jobType: 'generate_screen',
      projectId,
      input: { slug, plan: fullPlan, notes: description },
    });
    setActiveJob(res.jobId);
    const job = await pollJob(res.jobId);
    setActiveJob(null);
    return job.resultJson!.trim();
  };

  // ---- Screen & AI Mutations ----
  const saveHtml = useMutation({
    mutationFn: (p: { screenId: string; html: string; label: string }) =>
      api.put(`/api/projects/${projectId}/screens/${p.screenId}`, {
        htmlContent: p.html,
        snapshotLabel: p.label,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['screens', projectId] });
      qc.invalidateQueries({ queryKey: ['snaps', activeScreen?.id] });
      toast.success('Snapshot disimpan');
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const duplicateScreen = useMutation({
    mutationFn: (s: ScreenRow) =>
      api.post<{ ok: boolean; id: string }>(`/api/projects/${projectId}/screens/${s.id}/duplicate`),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ['screens', projectId] });
      canvas.setActiveScreen(r.id);
      toast.success('Screen berhasil diduplikasi');
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const deleteScreen = useMutation({
    mutationFn: (s: ScreenRow) => api.del(`/api/projects/${projectId}/screens/${s.id}`),
    onSuccess: (_res, s) => {
      if (canvas.activeScreenId === s.id) canvas.setActiveScreen(null);
      qc.invalidateQueries({ queryKey: ['screens', projectId] });
      toast.success(`Screen "${s.title}" dihapus`);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const reorderScreens = useMutation({
    mutationFn: (screenIds: string[]) => api.put(`/api/projects/${projectId}/screens/reorder`, { screenIds }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['screens', projectId] });
      toast.success('Urutan screen diperbarui');
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const extractPlan = useMutation({
    mutationFn: async () => {
      const jobId = await startJob('extract_plan', {});
      const job = await pollJob(jobId);
      const plan = JSON.parse(job.resultJson!) as { screens: ScreenPlanItem[]; shared_layout?: string };
      await api.put(`/api/projects/${projectId}`, {
        sitemapJson: JSON.stringify(plan.screens),
        sharedLayout: plan.shared_layout || '',
      });
      return plan;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['project', projectId] });
      toast.success('Sitemap berhasil diekstrak dari PRD');
    },
    onError: (e: Error) => toast.error(`Extract plan gagal: ${e.message}`),
  });

  const generateScreen = useMutation({
    mutationFn: async (item: ScreenPlanItem) => {
      setAddScreenOpen(false);
      const plan = sitemap.length ? sitemap : [item];
      const html = await designFor(item.slug, item.title, item.description || '', plan);
      const created = await api.post<{ id: string }>(`/api/projects/${projectId}/screens`, {
        slug: item.slug,
        title: item.title,
        description: item.description || '',
        htmlContent: html,
      });
      canvas.setActiveScreen(created.id);
      return created;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['screens', projectId] });
      qc.invalidateQueries({ queryKey: ['project', projectId] });
      toast.success('Screen baru berhasil dirancang');
    },
    onError: (e: Error) => toast.error(`Generate gagal: ${e.message}`),
  });

  const addManualScreen = useMutation({
    mutationFn: (p: { slug: string; title: string }) => api.post<{ id: string }>(`/api/projects/${projectId}/screens`, p),
    onSuccess: (r) => {
      setAddScreenOpen(false);
      canvas.setActiveScreen(r.id);
      qc.invalidateQueries({ queryKey: ['screens', projectId] });
      toast.success('Screen kosong ditambahkan');
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const fillScreen = useMutation({
    mutationFn: async (screen: ScreenRow) => {
      const item = sitemap.find((p) => p.slug === screen.slug) || {
        slug: screen.slug,
        title: screen.title,
        description: screen.description || '',
      };
      const html = await designFor(item.slug, item.title, item.description || '', sitemap.length ? sitemap : [item]);
      await api.put(`/api/projects/${projectId}/screens/${screen.id}`, {
        htmlContent: html,
        snapshotLabel: 'AI generate',
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['screens', projectId] });
      qc.invalidateQueries({ queryKey: ['project', projectId] });
      toast.success('Desain halaman selesai');
    },
    onError: (e: Error) => toast.error(`Generate gagal: ${e.message}`),
  });

  const regenerateScreen = async (notes?: string) => {
    if (!activeScreen) return;
    try {
      const base = sitemap.find((p) => p.slug === activeScreen.slug) || {
        slug: activeScreen.slug,
        title: activeScreen.title,
        description: activeScreen.description || '',
      };
      const desc = notes ? `${base.description || ''}\nRevisi user: ${notes}`.trim() : base.description || '';
      const html = await designFor(base.slug, base.title, desc, sitemap.length ? sitemap : [base]);
      await api.put(`/api/projects/${projectId}/screens/${activeScreen.id}`, {
        htmlContent: html,
        snapshotLabel: 'AI regenerate',
      });
      canvas.setActiveStateName(null);
      qc.invalidateQueries({ queryKey: ['screens', projectId] });
      qc.invalidateQueries({ queryKey: ['snaps', activeScreen.id] });
      toast.success('Halaman berhasil di-regenerate dan disimpan');
    } catch (e) {
      toast.error(`Regenerate gagal: ${(e as Error).message}`);
    }
  };

  const generateState = async (stateName: string, description: string) => {
    if (!activeScreen) return;
    try {
      setJobDone(null);
      setJobStream(`Membuat state ${stateName}…`);
      const res = await api.post<{ jobId: string }>('/api/ai/start', {
        jobType: 'generate_state',
        projectId,
        screenId: activeScreen.id,
        input: { stateName, description },
      });
      setActiveJob(res.jobId);
      const job = await pollJob(res.jobId);
      setActiveJob(null);
      const nextStates = { ...activeStatesMap, [stateName]: job.resultJson!.trim() };
      await api.put(`/api/projects/${projectId}/screens/${activeScreen.id}`, {
        statesJson: JSON.stringify(nextStates),
      });
      canvas.setActiveStateName(stateName);
      qc.invalidateQueries({ queryKey: ['screens', projectId] });
      toast.success(`State "${stateName}" berhasil dibuat`);
    } catch (e) {
      setActiveJob(null);
      toast.error(`Gagal membuat state: ${(e as Error).message}`);
    }
  };

  const sendChat = async (instruction: string) => {
    if (!activeScreen) return;
    try {
      setJobDone(null);
      setJobStream('AI Chat memproses instruksi…');
      const res = await api.post<{ jobId: string }>('/api/ai/start', {
        jobType: 'chat_edit',
        projectId,
        screenId: activeScreen.id,
        input: { instruction },
      });
      setActiveJob(res.jobId);
      const job = await pollJob(res.jobId);
      setActiveJob(null);
      const applied = await api.post<{ ok: boolean; reply: string }>('/api/ai/apply-chat', {
        projectId,
        screenId: activeScreen.id,
        jobId: job.id,
        userPrompt: instruction,
      });
      canvas.setActiveStateName(null);
      qc.invalidateQueries({ queryKey: ['screens', projectId] });
      qc.invalidateQueries({ queryKey: ['snaps', activeScreen.id] });
      qc.invalidateQueries({ queryKey: ['screen-messages', activeScreen.id] });
      qc.invalidateQueries({ queryKey: ['project', projectId] });
      toast.success(applied.reply || 'Desain diperbarui lewat AI Chat');
    } catch (e) {
      setActiveJob(null);
      toast.error(`Chat AI gagal: ${(e as Error).message}`);
      throw e;
    }
  };

  const insertComponent = async (comp: ComponentItemRow) => {
    if (!activeScreen) return;
    await api.post(`/api/projects/${projectId}/screens/${activeScreen.id}/insert-component`, {
      componentId: comp.id,
      position: directEdit?.uid ? 'after_uid' : 'append',
      targetUid: directEdit?.uid,
    });
    qc.invalidateQueries({ queryKey: ['screens', projectId] });
    qc.invalidateQueries({ queryKey: ['snaps', activeScreen.id] });
    toast.success(`"${comp.name}" disisipkan ke ${activeScreen.title}`);
  };

  const applyVariation = async (html: string, name: string) => {
    if (!activeScreen) return;
    await api.put(`/api/projects/${projectId}/screens/${activeScreen.id}`, {
      htmlContent: html,
      snapshotLabel: `A/B variation: ${name}`,
    });
    canvas.setActiveStateName(null);
    qc.invalidateQueries({ queryKey: ['screens', projectId] });
    qc.invalidateQueries({ queryKey: ['snaps', activeScreen.id] });
    toast.success(`Variasi "${name}" diterapkan`);
  };

  const restoreSnapshot = async (snapId: string) => {
    if (!activeScreen) return;
    await api.post(`/api/projects/${projectId}/screens/${activeScreen.id}/snapshots/${snapId}/restore`);
    qc.invalidateQueries({ queryKey: ['screens', projectId] });
    qc.invalidateQueries({ queryKey: ['snaps', activeScreen.id] });
    toast.success('Versi snapshot dipulihkan');
  };

  // ---- Undo / Redo ----
  const canUndo = canEdit && !!activeScreen && !!(snapshots && snapshots.length > 0);
  const canRedo = canEdit && !!activeScreen && (redoStack[activeScreen.id]?.length || 0) > 0;

  const handleUndo = useCallback(async () => {
    if (!canUndo || !activeScreen || !snapshots?.length) return;
    const latest = snapshots[0];
    setRedoStack((prev) => ({
      ...prev,
      [activeScreen.id]: [...(prev[activeScreen.id] || []), { html: activeScreen.htmlContent, label: latest.label }],
    }));
    await api.put(`/api/projects/${projectId}/screens/${activeScreen.id}`, { htmlContent: latest.htmlContent });
    await api.del(`/api/projects/${projectId}/screens/${activeScreen.id}/snapshots/${latest.id}`);
    qc.invalidateQueries({ queryKey: ['screens', projectId] });
    qc.invalidateQueries({ queryKey: ['snaps', activeScreen.id] });
    toast.info(`Undo: ${latest.label}`);
  }, [canUndo, activeScreen, snapshots, projectId, qc]);

  const handleRedo = useCallback(async () => {
    if (!canRedo || !activeScreen) return;
    const stack = redoStack[activeScreen.id] || [];
    const item = stack[stack.length - 1];
    if (!item) return;
    setRedoStack((prev) => ({
      ...prev,
      [activeScreen.id]: stack.slice(0, -1),
    }));
    await api.put(`/api/projects/${projectId}/screens/${activeScreen.id}`, {
      htmlContent: item.html,
      snapshotLabel: item.label || 'redo',
    });
    qc.invalidateQueries({ queryKey: ['screens', projectId] });
    qc.invalidateQueries({ queryKey: ['snaps', activeScreen.id] });
    toast.info('Redo diterapkan');
  }, [canRedo, activeScreen, redoStack, projectId, qc]);

  const startBatchBuild = async () => {
    try {
      await api.post(`/api/ai/batch/${projectId}/start`);
      await refetchBatch();
      toast.info('Desain semua halaman berjalan di server');
    } catch (e) {
      toast.error(`Gagal memulai batch: ${(e as Error).message}`);
    }
  };

  const cancelBatchBuild = async () => {
    await api.post(`/api/ai/batch/${projectId}/cancel`);
    await refetchBatch();
    toast.info('Proses batch dibatalkan');
  };

  const applyPatches = useMutation({
    mutationFn: (jobId: string) =>
      api.post<{ applied: string[]; skipped: string[]; syncedScreens?: number }>('/api/ai/apply-patches', {
        screenId: activeScreen?.id,
        jobId,
      }),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ['screens', projectId] });
      qc.invalidateQueries({ queryKey: ['comments', projectId] });
      qc.invalidateQueries({ queryKey: ['snaps', activeScreen?.id] });
      toast.success(
        `Patch diterapkan: ${r.applied.length}${r.skipped.length ? `, dilewati: ${r.skipped.length}` : ''}${
          r.syncedScreens ? ` · sinkron ke ${r.syncedScreens} screen lain` : ''
        }`,
      );
    },
    onError: (e: Error) => toast.error(`Gagal menerapkan patch: ${e.message}`),
  });

  const createMissingSlug = (slug: string) => {
    const title = slug
      .split('-')
      .filter(Boolean)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(' ');
    const fromPlan = sitemap.find((s) => s.slug === slug);
    generateScreen.mutate(
      fromPlan || {
        slug,
        title: title || slug,
        description: `Halaman ${title || slug} yang terhubung dari navigasi antar-layar`,
      },
    );
  };

  // ---- Studio Keyboard Shortcuts ----
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable || e.altKey) return;

      if (e.ctrlKey || e.metaKey) {
        const lower = e.key.toLowerCase();
        if (lower === 'z' && !e.shiftKey) {
          e.preventDefault();
          handleUndo();
          return;
        }
        if ((lower === 'z' && e.shiftKey) || lower === 'y') {
          e.preventDefault();
          handleRedo();
          return;
        }
        if (e.key === '=' || e.key === '+') {
          e.preventDefault();
          canvas.setAutoFit(false);
          canvas.setZoom(canvas.zoom + 0.1);
        } else if (e.key === '-') {
          e.preventDefault();
          canvas.setAutoFit(false);
          canvas.setZoom(canvas.zoom - 0.1);
        } else if (e.key === '0') {
          e.preventDefault();
          canvas.setAutoFit(true);
        }
        return;
      }

      const k = e.key.toLowerCase();
      if (k === 'v') canvas.setMode('preview');
      else if (k === 'c') canvas.setMode('annotate');
      else if (k === 'e' && canEdit) canvas.setMode('direct-edit');
      else if (k === 'h') canvas.setMode('pan');
      else if (k === '1') canvas.setViewport('desktop');
      else if (k === '2') canvas.setViewport('tablet');
      else if (k === '3') canvas.setViewport('mobile');
      else if (k === '0') canvas.setAutoFit(true);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [canvas.zoom, canEdit, handleUndo, handleRedo]);

  const commentsForScreen = (comments || []).filter((c) => c.screenId === activeScreen?.id);
  const batchBusy = batchState?.status === 'running';

  if (!project) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 h-full bg-canvas text-sm text-fg-muted">
        <Loader2 className="w-6 h-6 animate-spin text-primary-600" />
        <span>Memuat studio project…</span>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col bg-canvas text-fg overflow-hidden">
      <WorkspaceHeader
        project={project}
        screens={screens || []}
        activeScreen={activeScreen}
        leftOpen={leftOpen}
        rightOpen={rightOpen}
        activeJob={activeJob}
        viewMode={viewMode}
        canEdit={canEdit}
        canUndo={canUndo}
        canRedo={canRedo}
        canCompare={!!(snapshots && snapshots.length > 0)}
        onChangeViewMode={setViewMode}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onOpenCompare={() => snapshots?.[0] && setDiffSnapshot(snapshots[0])}
        onBack={() => nav('/dashboard')}
        onToggleLeft={() => {
          if (window.innerWidth < 768) setMobileScreensOpen((v) => !v);
          else setLeftOpen((v) => !v);
        }}
        onToggleRight={() => setRightOpen((v) => !v)}
        onOpenPrd={() => setPrdOpen(true)}
        onOpenCode={() => setCodeOpen(true)}
        onCancelJob={cancelJob}
      />

      {/* Mobile horizontal screen strip */}
      <div className="md:hidden flex items-center gap-1.5 overflow-x-auto px-3 py-2 bg-panel border-b border-line shrink-0">
        <button
          type="button"
          onClick={() => setMobileScreensOpen(true)}
          className="kf-btn-outline !px-2.5 !py-1 !text-xs shrink-0"
        >
          <ListFilter className="w-3.5 h-3.5" /> Screens
        </button>
        {screens?.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => canvas.setActiveScreen(s.id)}
            className={`shrink-0 px-3 py-1 rounded-full text-xs font-semibold transition cursor-pointer ${
              s.id === activeScreen?.id ? 'bg-primary-600 text-white' : 'bg-panel-subtle text-fg-muted border border-line'
            }`}
          >
            {s.title}
          </button>
        ))}
      </div>

      <div className="flex-1 flex min-h-0 overflow-hidden">
        {(leftOpen || mobileScreensOpen) && (
          <ScreensSidebar
            screens={screens || []}
            sitemap={sitemap}
            brokenNavSlugs={brokenNavSlugs}
            activeScreenId={activeScreen?.id}
            hasPrd={!!project.prdMarkdown}
            canEdit={canEdit}
            mobileOpen={mobileScreensOpen}
            buildBusy={batchBusy || fillScreen.isPending}
            extractBusy={extractPlan.isPending}
            onCloseMobile={() => setMobileScreensOpen(false)}
            onSelectScreen={(id) => canvas.setActiveScreen(id)}
            onDuplicateScreen={(s) => duplicateScreen.mutate(s)}
            onDeleteScreen={(s) => deleteScreen.mutate(s)}
            onOpenAddModal={() => setAddScreenOpen(true)}
            onGenerateFromSitemap={(item) => generateScreen.mutate(item)}
            onCreateMissingSlug={createMissingSlug}
            onSelectLayerUid={(uid, tag, snippet) => {
              canvas.setHighlight(uid);
              if (canEdit) {
                setDirectEdit({ uid, tag, snippet });
                setTab('edit');
                setRightOpen(true);
              }
            }}
            onExtractPlan={() => extractPlan.mutate()}
            onBuildAll={startBatchBuild}
            onOpenPrd={() => setPrdOpen(true)}
          />
        )}

        {/* Center Canvas / Compare / Flow Area */}
        <main className="flex-1 flex flex-col min-w-0 relative overflow-hidden">
          {canvas.activeStateName && (
            <div className="bg-primary-600 text-white px-4 py-1.5 text-xs font-semibold flex items-center justify-between gap-2 shrink-0 z-10">
              <span>
                Menampilkan state variant: <b className="capitalize">{canvas.activeStateName}</b>
              </span>
              <button
                type="button"
                onClick={() => canvas.setActiveStateName(null)}
                className="inline-flex items-center gap-1 rounded-md bg-white/20 hover:bg-white/30 px-2 py-0.5 text-[11px] cursor-pointer"
              >
                <X className="w-3 h-3" /> Kembali ke Default
              </button>
            </div>
          )}

          {batchState?.status === 'running' && (
            <div className="absolute top-3 right-3 z-20 w-72 kf-glass rounded-2xl border p-3.5 shadow-lg kf-fade-in">
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-fg">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-primary-500" />
                  Batch Desain Server
                </span>
                <button
                  type="button"
                  onClick={cancelBatchBuild}
                  className="text-[11px] font-semibold text-red-500 hover:underline cursor-pointer"
                >
                  Batalkan
                </button>
              </div>
              <p className="text-xs text-fg-muted truncate mb-2">{batchState.currentTitle}</p>
              <div className="h-1.5 bg-panel-subtle rounded-full overflow-hidden">
                <div
                  className="h-full bg-primary-600 transition-all duration-300"
                  style={{
                    width: `${batchState.total ? Math.round((batchState.completed / batchState.total) * 100) : 15}%`,
                  }}
                />
              </div>
              <p className="text-[10px] font-mono text-fg-subtle mt-1.5 tabular-nums">
                {batchState.completed}/{batchState.total || '?'} layar selesai
              </p>
            </div>
          )}

          {viewMode === 'flow' ? (
            <Suspense fallback={<div className="flex-1 flex items-center justify-center"><Loader2 className="w-6 h-6 animate-spin text-primary-600" /></div>}>
              <FlowMapBoard
                screens={screens || []}
                activeScreenId={activeScreen?.id}
                tokens={tokens}
                darkPreview={canvas.darkPreview}
                canEdit={canEdit}
                onSelectScreen={(id) => canvas.setActiveScreen(id)}
                onOpenCanvas={(id) => {
                  canvas.setActiveScreen(id);
                  setViewMode('canvas');
                }}
                onReorder={(ids) => reorderScreens.mutate(ids)}
              />
            </Suspense>
          ) : viewMode === 'compare' && activeScreen?.htmlContent?.trim() ? (
            <Suspense fallback={<div className="flex-1 flex items-center justify-center"><Loader2 className="w-6 h-6 animate-spin text-primary-600" /></div>}>
              <CompareBoard
                html={activeHtml}
                screenTitle={activeScreen.title}
                screenSlug={activeScreen.slug}
                tokens={tokens}
                darkPreview={canvas.darkPreview}
              />
            </Suspense>
          ) : activeScreen ? (
            activeHtml.trim() ? (
              <CanvasBoard
                html={activeHtml}
                screenTitle={activeScreen.title}
                screenSlug={activeScreen.slug}
                tokens={tokens}
                allowEdit={canEdit}
                allowAnnotate={true}
                pins={commentsForScreen.map((c) => ({
                  id: c.id,
                  xPct: c.pinXPct,
                  yPct: c.pinYPct,
                  status: c.status,
                  label: c.instruction,
                  targetUid: c.targetUid,
                }))}
                onPinClick={(id) => {
                  const cm = commentsForScreen.find((x) => x.id === id);
                  if (cm) {
                    canvas.setHighlight(cm.targetUid);
                    setTab('comments');
                    setRightOpen(true);
                  }
                }}
                onLintClick={() => {
                  setTab('ai');
                  setRightOpen(true);
                }}
                onBridge={onBridge}
              />
            ) : (
              <div className="flex-1 kf-dot-grid flex items-center justify-center p-6">
                <div className="kf-panel p-7 max-w-md w-full text-center space-y-4">
                  <div className="w-12 h-12 rounded-2xl bg-primary-50 border border-primary-200 flex items-center justify-center mx-auto">
                    <Layers className="w-6 h-6 text-primary-600 dark:text-primary-400" />
                  </div>
                  <div>
                    <h3 className="font-bold text-base text-fg">"{activeScreen.title}" belum punya desain</h3>
                    <p className="text-xs text-fg-muted mt-1 leading-relaxed">
                      {sitemap.length
                        ? `PRD project ini sudah memiliki ${sitemap.length} rencana halaman.`
                        : 'Generate UI layar ini menggunakan AI dari konteks PRD project.'}
                    </p>
                  </div>
                  {canEdit && (
                    <div className="flex flex-col gap-2">
                      <button
                        type="button"
                        className="kf-btn-primary w-full"
                        disabled={fillScreen.isPending || batchBusy}
                        onClick={() => fillScreen.mutate(activeScreen)}
                      >
                        {fillScreen.isPending || batchBusy ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Sparkles className="w-4 h-4" />
                        )}
                        Desain Halaman Ini
                      </button>
                      {!!project.prdMarkdown && (
                        <button
                          type="button"
                          className="kf-btn-outline w-full"
                          disabled={fillScreen.isPending || batchBusy}
                          onClick={startBatchBuild}
                        >
                          <Wand2 className="w-4 h-4" /> Desain Semua Halaman dari PRD
                        </button>
                      )}
                    </div>
                  )}
                  {jobStream && <p className="text-xs text-primary-600 dark:text-primary-400 font-medium">{jobStream}</p>}
                </div>
              </div>
            )
          ) : (
            <div className="flex-1 kf-dot-grid flex items-center justify-center p-6">
              <div className="kf-panel p-8 max-w-md w-full text-center space-y-4">
                <div className="w-12 h-12 rounded-2xl bg-primary-50 border border-primary-200 flex items-center justify-center mx-auto">
                  <Layers className="w-6 h-6 text-primary-600 dark:text-primary-400" />
                </div>
                <div>
                  <h3 className="font-bold text-base text-fg">Belum ada screen di project ini</h3>
                  <p className="text-xs text-fg-muted mt-1 leading-relaxed">
                    {project.prdMarkdown
                      ? 'Bangun semua layar otomatis dari PRD atau tambahkan layar manual.'
                      : 'Tambahkan screen manual atau lengkapi dokumen PRD terlebih dahulu.'}
                  </p>
                </div>
                {canEdit && (
                  <div className="flex flex-col sm:flex-row gap-2 justify-center">
                    {project.prdMarkdown && (
                      <button type="button" className="kf-btn-primary" disabled={batchBusy} onClick={startBatchBuild}>
                        {batchBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
                        Buat Semua dari PRD
                      </button>
                    )}
                    <button type="button" className="kf-btn-outline" onClick={() => setAddScreenOpen(true)}>
                      <Plus className="w-4 h-4" /> Tambah Manual
                    </button>
                  </div>
                )}
                {jobStream && <p className="text-xs text-primary-600 dark:text-primary-400 font-medium">{jobStream}</p>}
              </div>
            </div>
          )}
        </main>

        <InspectorPanel
          project={project}
          screen={activeScreen}
          screens={screens || []}
          comments={commentsForScreen}
          assets={assets || []}
          shares={shares || []}
          lintIssues={canvas.lintIssues}
          open={rightOpen}
          canEdit={canEdit}
          tab={tab}
          setTab={setTab}
          onCloseMobile={() => setRightOpen(false)}
          pendingPin={pendingPin}
          clearPin={() => setPendingPin(null)}
          directEdit={directEdit}
          startJob={startJob}
          regenerateScreen={regenerateScreen}
          generateState={generateState}
          onSendChat={sendChat}
          onOpenVariations={() => setVariationsOpen(true)}
          onOpenDiff={(snap) => setDiffSnapshot(snap)}
          onInsertComponent={insertComponent}
          activeJob={activeJob}
          cancelJob={cancelJob}
          jobStream={jobStream}
          jobDone={jobDone}
          applyPatches={applyPatches}
          saveHtml={saveHtml}
        />
      </div>

      {addScreenOpen && (
        <AddScreenModal
          sitemap={sitemap}
          existing={screens || []}
          onGenerate={(item) => generateScreen.mutate(item)}
          onManual={(slug, title) => addManualScreen.mutate({ slug, title })}
          onClose={() => setAddScreenOpen(false)}
          busy={generateScreen.isPending}
        />
      )}

      <Suspense fallback={null}>
        {prdOpen && <PrdDrawerModal project={project} onLiveTokens={setLiveTokens} onClose={() => setPrdOpen(false)} />}
        {codeOpen && activeScreen && (
          <CodeEditorModal projectId={project.id} screen={activeScreen} onClose={() => setCodeOpen(false)} />
        )}
        {variationsOpen && activeScreen && (
          <VariationsModal
            projectId={project.id}
            screen={activeScreen}
            tokens={tokens}
            darkPreview={canvas.darkPreview}
            onApply={applyVariation}
            onClose={() => setVariationsOpen(false)}
          />
        )}
        {diffSnapshot && activeScreen && (
          <DiffCompareModal
            snapshot={diffSnapshot}
            currentHtml={activeScreen.htmlContent}
            screenTitle={activeScreen.title}
            tokens={tokens}
            darkPreview={canvas.darkPreview}
            canEdit={canEdit}
            onRestore={restoreSnapshot}
            onClose={() => setDiffSnapshot(null)}
          />
        )}
      </Suspense>
    </div>
  );
}

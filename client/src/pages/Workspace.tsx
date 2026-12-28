import { Suspense, lazy, useState, useCallback, useMemo, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import type {
  ProjectFull, ScreenRow, CommentRow, AssetRow, ShareLinkRow, JobRow, BatchStateRow,
  SnapshotRow, ComponentItemRow,
} from '../lib/api';
import { useApp, useCanvas } from '../lib/store';
import { parseAiJson, useJobPoll, waitForJob } from '../lib/jobs';
import CanvasBoard from '../components/CanvasBoard';
import WorkspaceHeader, { type WorkspaceViewMode } from '../components/workspace/WorkspaceHeader';
import ScreensSidebar, { type MultiGenDraft } from '../components/workspace/ScreensSidebar';
import InspectorPanel, { type RightTab } from '../components/workspace/InspectorPanel';
import AddScreenModal from '../components/workspace/AddScreenModal';
import { toast } from '../lib/toast';
import type { BridgeToHost, InspectElementInfo, ScreenPlanItem } from '../../../shared/types';
import { Sparkles, Plus, Wand2, Loader2, Layers, ListFilter, X, Camera } from 'lucide-react';

const PrdDrawerModal = lazy(() => import('../components/workspace/PrdDrawerModal'));
const CodeEditorModal = lazy(() => import('../components/workspace/CodeEditorModal'));
const FlowMapBoard = lazy(() => import('../components/workspace/FlowMapBoard'));
const CompareBoard = lazy(() => import('../components/workspace/CompareBoard'));
const DiffCompareModal = lazy(() => import('../components/workspace/DiffCompareModal'));
const VariationsModal = lazy(() => import('../components/workspace/VariationsModal'));
const PrototypePlayerModal = lazy(() => import('../components/workspace/PrototypePlayerModal'));
const DesignTokensModal = lazy(() => import('../components/workspace/DesignTokensModal'));
const VisionModal = lazy(() => import('../components/workspace/VisionModal'));
const StreamingPreviewBoard = lazy(() => import('../components/workspace/StreamingPreviewBoard'));
const AppBuildModal = lazy(() => import('../components/workspace/AppBuildModal'));

const parseAiJsonClient = parseAiJson;

export default function Workspace() {
  const { projectId } = useParams<{ projectId: string }>();
  const nav = useNavigate();
  const qc = useQueryClient();
  const user = useApp((s) => s.user);
  const fastMode = useApp((s) => s.fastMode);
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
  const [inspectedEl, setInspectedEl] = useState<InspectElementInfo | null>(null);
  const [addScreenOpen, setAddScreenOpen] = useState(false);
  const [prdOpen, setPrdOpen] = useState(false);
  const [codeOpen, setCodeOpen] = useState(false);
  const [variationsOpen, setVariationsOpen] = useState(false);
  const [presentOpen, setPresentOpen] = useState(false);
  const [tokensOpen, setTokensOpen] = useState(false);
  const [visionOpen, setVisionOpen] = useState(false);
  const [appBuildOpen, setAppBuildOpen] = useState(false);
  const [diffSnapshot, setDiffSnapshot] = useState<SnapshotRow | null>(null);
  const [liveTokens, setLiveTokens] = useState<Record<string, string> | null>(null);
  const [navSlugs, setNavSlugs] = useState<string[]>([]);
  const [redoStack, setRedoStack] = useState<Record<string, { html: string; statesJson: string; label: string }[]>>({});
  const undoingRef = useRef(false);
  const activeScreenIdRef = useRef<string | undefined>(undefined);
  const activeProjectIdRef = useRef<string | undefined>(projectId);
  const [multiGenOpen, setMultiGenOpen] = useState(false);
  const [planBusy, setPlanBusy] = useState(false);
  const [plannedDraft, setPlannedDraft] = useState<MultiGenDraft | null>(null);
  const planAbortRef = useRef<AbortController | null>(null);

  const { data: project, isError: projectError, error: projectErrObj } = useQuery({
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
  activeScreenIdRef.current = activeScreen?.id;
  activeProjectIdRef.current = projectId;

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
      toast.success('Semua halaman selesai dirancang');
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
    setInspectedEl(null);
    setPendingPin(null);
    setDirectEdit(null);
    canvas.setLintIssues([]);
    canvas.setHighlight(null);
  }, [activeScreen?.id]);

  useEffect(() => {
    canvas.setMode('preview');
    canvas.setLintIssues([]);
    canvas.setHighlight(null);
    canvas.setActiveStateName(null);
    prevBatchStatus.current = 'idle';
    prevBatchCompleted.current = 0;
    setLiveTokens(null);
    setRedoStack({});
    setActiveJob(null);
    setPollOnlyJobId(null);
    setStreamingJob(null);
    setJobDone(null);
    setPlannedDraft(null);
    setMultiGenOpen(false);
    setAppBuildOpen(false);
    setPrdOpen(false);
    setCodeOpen(false);
    setVariationsOpen(false);
    setPresentOpen(false);
    setTokensOpen(false);
    setVisionOpen(false);
    setDiffSnapshot(null);
    setAddScreenOpen(false);
    return () => {
      planAbortRef.current?.abort();
      streamAbortRef.current?.abort();
    };
  }, [projectId]);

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
        const serialized = JSON.stringify(msg.issues);
        if (canEdit && activeScreen && serialized !== activeScreen.lintReportJson) {
          const targetScreenId = activeScreen.id;
          // Sync React Query cache immediately so ScreensSidebar badge matches the live right-panel count.
          qc.setQueryData<ScreenRow[]>(['screens', projectId], (old) =>
            old ? old.map((s) => (s.id === targetScreenId ? { ...s, lintReportJson: serialized } : s)) : old,
          );
          api
            .put(`/api/projects/${projectId}/screens/${targetScreenId}`, {
              lintReportJson: serialized,
            })
            .catch(() => {});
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
      if (msg.type === 'KF_INSPECT_ELEMENT' && 'info' in msg) {
        setInspectedEl(msg.info);
        setTab('inspect');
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

  // ---- AI job streaming & instant SSE wait ----
  const [activeJob, setActiveJob] = useState<string | null>(null);
  const [pollOnlyJobId, setPollOnlyJobId] = useState<string | null>(null);
  const [streamingJob, setStreamingJob] = useState<{
    id: string;
    jobType: string;
    title: string;
    startedAt: number;
  } | null>(null);
  const [jobDone, setJobDone] = useState<JobRow | null>(null);
  const streamAbortRef = useRef<AbortController | null>(null);

  useJobPoll(
    pollOnlyJobId,
    (job) => {
      setJobDone(job);
      setActiveJob(null);
      setPollOnlyJobId(null);
      setStreamingJob(null);
      qc.invalidateQueries({ queryKey: ['screens', projectId] });
    },
    setJobStream,
    (err) => {
      setActiveJob(null);
      setPollOnlyJobId(null);
      setStreamingJob(null);
      toast.error(`Koneksi job AI terputus: ${(err as Error)?.message || err}`);
    },
  );

  const runAndWait = async (
    jobType: string,
    title: string,
    input: Record<string, unknown>,
    screenIdOverride?: string,
  ): Promise<JobRow> => {
    streamAbortRef.current?.abort();
    const ctrl = new AbortController();
    streamAbortRef.current = ctrl;
    setJobDone(null);
    setJobStream('');
    setTab('ai');
    setRightOpen(true);

    const res = await api.post<{ jobId: string }>('/api/ai/start', {
      jobType,
      projectId,
      screenId: screenIdOverride,
      input: { ...input, fastMode },
    });
    setActiveJob(res.jobId);
    setStreamingJob({ id: res.jobId, jobType, title, startedAt: Date.now() });
    try {
      const job = await waitForJob(res.jobId, {
        signal: ctrl.signal,
        onText: setJobStream,
      });
      setJobDone(job);
      if (job.status === 'failed' || job.status === 'cancelled' || !job.resultJson) {
        throw new Error(job.errorMessage || 'AI gagal');
      }
      return job;
    } finally {
      if (streamAbortRef.current === ctrl) {
        setActiveJob(null);
        setStreamingJob(null);
      }
    }
  };

  const startJob = async (jobType: string, input: Record<string, unknown>) => {
    streamAbortRef.current?.abort();
    streamAbortRef.current = null;
    setJobDone(null);
    setJobStream('');
    setTab('ai');
    setRightOpen(true);
    const res = await api.post<{ jobId: string }>('/api/ai/start', {
      jobType,
      projectId,
      screenId: activeScreen?.id,
      input: { ...input, fastMode },
    });
    setActiveJob(res.jobId);
    setPollOnlyJobId(res.jobId);
    setStreamingJob({ id: res.jobId, jobType, title: activeScreen?.title || project?.name || 'AI Job', startedAt: Date.now() });
    return res.jobId;
  };

  const cancelJob = async () => {
    const id = activeJob || streamingJob?.id;
    if (!id) return;
    streamAbortRef.current?.abort();
    await api.post(`/api/jobs/${id}/cancel`).catch(() => {});
    setActiveJob(null);
    setPollOnlyJobId(null);
    setStreamingJob(null);
    toast.info('Permintaan pembatalan dikirim');
  };

  const designFor = async (slug: string, title: string, description: string, plan: ScreenPlanItem[]) => {
    const target = plan.find((p) => p.slug === slug) || { slug, title, description };
    const fullPlan = [target, ...plan.filter((p) => p.slug !== slug)];
    const job = await runAndWait('generate_screen', title, { slug, plan: fullPlan, notes: description });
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
      const job = await runAndWait('extract_plan', 'Sitemap PRD', {});
      const plan = parseAiJsonClient(job.resultJson || '') as {
        screens?: ScreenPlanItem[];
        shared_layout?: string;
      };
      if (!Array.isArray(plan?.screens) || !plan.screens.length) {
        throw new Error('AI tidak mengembalikan daftar screen yang valid');
      }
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
    onError: (e: Error) => {
      if (e.name !== 'AbortError') toast.error(`Extract plan gagal: ${e.message}`);
    },
  });

  const generateScreen = useMutation({
    mutationFn: async (item: ScreenPlanItem) => {
      if (screens?.some((s) => s.slug === item.slug)) {
        throw new Error(`Screen dengan slug "${item.slug}" sudah ada`);
      }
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
      const job = await runAndWait(
        'generate_state',
        `${activeScreen.title} (${stateName})`,
        { stateName, description },
        activeScreen.id,
      );
      const nextStates = { ...activeStatesMap, [stateName]: job.resultJson!.trim() };
      await api.put(`/api/projects/${projectId}/screens/${activeScreen.id}`, {
        statesJson: JSON.stringify(nextStates),
      });
      canvas.setActiveStateName(stateName);
      qc.invalidateQueries({ queryKey: ['screens', projectId] });
      toast.success(`State "${stateName}" berhasil dibuat`);
    } catch (e) {
      if ((e as Error).name !== 'AbortError') toast.error(`Gagal membuat state: ${(e as Error).message}`);
    }
  };

  const sendChat = async (instruction: string) => {
    if (!activeScreen) return;
    try {
      const job = await runAndWait('chat_edit', activeScreen.title, { instruction }, activeScreen.id);
      const applied = await api.post<{
        ok: boolean;
        reply: string;
        createdScreens?: { id: string; slug: string; title: string; hasHtml: boolean }[];
        batchStarted?: boolean;
      }>('/api/ai/apply-chat', {
        projectId,
        screenId: activeScreen.id,
        jobId: job.id,
        userPrompt: instruction,
        fastMode,
      });
      canvas.setActiveStateName(null);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['screens', projectId] }),
        qc.invalidateQueries({ queryKey: ['snaps', activeScreen.id] }),
        qc.invalidateQueries({ queryKey: ['screen-messages', activeScreen.id] }),
        qc.invalidateQueries({ queryKey: ['project', projectId] }),
      ]);
      if (applied.batchStarted) {
        if (activeProjectIdRef.current === projectId) await refetchBatch();
        toast.success(
          `${applied.createdScreens?.length || 1} screen baru ditambahkan ke daftar & sedang dirancang paralel…`,
        );
      } else if (applied.createdScreens?.length) {
        if (activeProjectIdRef.current === projectId) {
          canvas.setActiveScreen(applied.createdScreens[0].id);
        }
        toast.success(applied.reply || `${applied.createdScreens.length} screen baru berhasil ditambahkan`);
      } else {
        toast.success(applied.reply || 'Desain diperbarui lewat AI Chat');
      }
    } catch (e) {
      if ((e as Error).name !== 'AbortError') toast.error(`Chat AI gagal: ${(e as Error).message}`);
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
    try {
      await api.post(`/api/projects/${projectId}/screens/${activeScreen.id}/snapshots/${snapId}/restore`);
      qc.invalidateQueries({ queryKey: ['screens', projectId] });
      qc.invalidateQueries({ queryKey: ['snaps', activeScreen.id] });
      toast.success('Versi snapshot dipulihkan');
    } catch (e) {
      toast.error(`Gagal memulihkan snapshot: ${(e as Error).message}`);
      throw e;
    }
  };

  // ---- Undo / Redo ----
  const canUndo = canEdit && !!activeScreen && !!(snapshots && snapshots.length > 0);
  const canRedo = canEdit && !!activeScreen && (redoStack[activeScreen.id]?.length || 0) > 0;

  const handleUndo = useCallback(async () => {
    if (!canUndo || !activeScreen || !snapshots?.length || undoingRef.current) return;
    // Skip duplicate manual snapshots whose content matches the current screen so Undo never deadlocks.
    const target = snapshots.find(
      (s) => s.htmlContent !== activeScreen.htmlContent || s.statesJson !== activeScreen.statesJson,
    );
    if (!target) {
      toast.info('Semua snapshot sama dengan versi saat ini');
      return;
    }
    undoingRef.current = true;
    const prevHtml = activeScreen.htmlContent;
    const prevStatesJson = activeScreen.statesJson;
    const screenId = activeScreen.id;
    try {
      await api.put(`/api/projects/${projectId}/screens/${screenId}`, {
        htmlContent: target.htmlContent,
        statesJson: target.statesJson,
      });
      // Push redo entry before deleting snapshots so redo isn't lost if a snapshot DELETE fails.
      setRedoStack((prev) => ({
        ...prev,
        [screenId]: [...(prev[screenId] || []), { html: prevHtml, statesJson: prevStatesJson, label: target.label }],
      }));
      const targetIdx = snapshots.indexOf(target);
      for (const s of snapshots.slice(0, targetIdx + 1)) {
        await api.del(`/api/projects/${projectId}/screens/${screenId}/snapshots/${s.id}`).catch(() => {});
      }
      qc.invalidateQueries({ queryKey: ['screens', projectId] });
      qc.invalidateQueries({ queryKey: ['snaps', screenId] });
      toast.info(`Undo: ${target.label}`);
    } catch (e) {
      qc.invalidateQueries({ queryKey: ['screens', projectId] });
      qc.invalidateQueries({ queryKey: ['snaps', screenId] });
      toast.error(`Undo gagal: ${(e as Error).message}`);
    } finally {
      undoingRef.current = false;
    }
  }, [canUndo, activeScreen, snapshots, projectId, qc]);

  const handleRedo = useCallback(async () => {
    if (!canRedo || !activeScreen || undoingRef.current) return;
    const stack = redoStack[activeScreen.id] || [];
    const item = stack[stack.length - 1];
    if (!item) return;
    undoingRef.current = true;
    try {
      await api.put(`/api/projects/${projectId}/screens/${activeScreen.id}`, {
        htmlContent: item.html,
        statesJson: item.statesJson,
        snapshotLabel: item.label || 'redo',
      });
      setRedoStack((prev) => ({
        ...prev,
        [activeScreen.id]: (prev[activeScreen.id] || []).slice(0, -1),
      }));
      qc.invalidateQueries({ queryKey: ['screens', projectId] });
      qc.invalidateQueries({ queryKey: ['snaps', activeScreen.id] });
      toast.info('Redo diterapkan');
    } catch (e) {
      toast.error(`Redo gagal: ${(e as Error).message}`);
    } finally {
      undoingRef.current = false;
    }
  }, [canRedo, activeScreen, redoStack, projectId, qc]);

  const startBatchBuild = async () => {
    try {
      await api.post(`/api/ai/batch/${projectId}/start`, { fastMode });
      await refetchBatch();
      toast.info('Desain semua halaman berjalan paralel di server');
    } catch (e) {
      toast.error(`Gagal memulai batch: ${(e as Error).message}`);
    }
  };

  const cancelBatchBuild = async () => {
    await api.post(`/api/ai/batch/${projectId}/cancel`);
    await refetchBatch();
    toast.info('Proses batch dibatalkan');
  };

  const handleCancelMultiGenPlan = () => {
    planAbortRef.current?.abort();
    setPlanBusy(false);
    toast.info('Perencanaan screen dibatalkan');
  };

  const handleCommitMultiGenDraft = async (draft: {
    screens: { slug: string; title: string; description: string }[];
    sharedLayout: string;
    useSeparateLayout: boolean;
    referenceScreenIds: string[];
    summary: string;
  }) => {
    try {
      const resApply = await api.post<{
        ok: boolean;
        summary: string;
        createdScreens: { id: string; slug: string; title: string }[];
        batchStarted: boolean;
        batchBusy: boolean;
      }>('/api/ai/apply-screen-plan', {
        projectId,
        screens: draft.screens,
        sharedLayout: draft.sharedLayout,
        useSeparateLayout: draft.useSeparateLayout,
        summary: draft.summary,
        referenceScreenIds: draft.referenceScreenIds,
        fastMode,
        autoStartBatch: true,
      });
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['screens', projectId] }),
        qc.invalidateQueries({ queryKey: ['project', projectId] }),
      ]);
      await refetchBatch();
      setPlannedDraft(null);
      setMultiGenOpen(false);
      if (!activeScreen && resApply.createdScreens?.[0]?.id) {
        canvas.setActiveScreen(resApply.createdScreens[0].id);
      }
      if (resApply.batchStarted) {
        toast.success(`${resApply.createdScreens.length} screen ditambahkan & mulai dirancang paralel`);
      } else if (resApply.batchBusy) {
        toast.info(`${resApply.createdScreens.length} screen ditambahkan (tunggu batch aktif selesai)`);
      } else {
        toast.success(`${resApply.createdScreens.length} screen berhasil ditambahkan`);
      }
    } catch (e) {
      toast.error(`Gagal menambahkan screen: ${(e as Error).message}`);
    }
  };

  const handleRunMultiGen = async (opts: {
    prompt: string;
    referenceScreenIds: string[];
    requestedCount?: number;
    reviewFirst: boolean;
  }) => {
    if (!projectId) return;
    planAbortRef.current?.abort();
    const ctrl = new AbortController();
    planAbortRef.current = ctrl;
    setPlanBusy(true);
    let startedJobId = '';
    try {
      const startRes = await api.post<{ jobId: string }>('/api/ai/start', {
        jobType: 'plan_screens',
        projectId,
        input: {
          prompt: opts.prompt,
          referenceScreenIds: opts.referenceScreenIds,
          requestedCount: opts.requestedCount,
          fastMode,
        },
      });
      startedJobId = startRes.jobId;
      const job = await waitForJob(startRes.jobId, { signal: ctrl.signal });
      if (job.status === 'cancelled') return;
      if (job.status === 'failed' || !job.resultJson) {
        throw new Error(job.errorMessage || 'Gagal menyusun daftar screen');
      }

      if (opts.reviewFirst) {
        const parsed = parseAiJsonClient(job.resultJson) as Record<string, unknown>;
        const rawList = Array.isArray(parsed)
          ? parsed
          : Array.isArray(parsed?.screens)
            ? parsed.screens
            : Array.isArray(parsed?.new_screens)
              ? parsed.new_screens
              : Array.isArray(parsed?.pages)
                ? parsed.pages
                : [];
        const items = rawList
          .filter((entry): entry is Record<string, unknown> => Boolean(entry && typeof entry === 'object'))
          .map((entry, idx) => {
            const title = String(entry.title || entry.slug || `Screen ${idx + 1}`).trim();
            const slug =
              String(entry.slug || title)
                .toLowerCase()
                .replace(/[^a-z0-9-]+/g, '-')
                .replace(/^-+|-+$/g, '') || `screen-${idx + 1}`;
            return {
              slug,
              title,
              description: String(entry.description || '').trim(),
              selected: true,
            };
          });
        if (!items.length) {
          throw new Error('AI tidak menghasilkan daftar screen baru. Coba perjelas prompt Anda.');
        }
        setPlannedDraft({
          summary: typeof parsed?.summary === 'string' ? parsed.summary.trim() : '',
          sharedLayout:
            typeof parsed?.shared_layout === 'string'
              ? parsed.shared_layout.trim()
              : typeof parsed?.sharedLayout === 'string'
                ? parsed.sharedLayout.trim()
                : '',
          useSeparateLayout: Boolean(parsed?.use_separate_layout ?? parsed?.useSeparateLayout),
          screens: items,
          referenceScreenIds: opts.referenceScreenIds,
        });
        toast.info(`${items.length} rencana screen siap ditinjau`);
      } else {
        const resApply = await api.post<{
          ok: boolean;
          summary: string;
          createdScreens: { id: string; slug: string; title: string }[];
          batchStarted: boolean;
          batchBusy: boolean;
        }>('/api/ai/apply-screen-plan', {
          projectId,
          jobId: startRes.jobId,
          referenceScreenIds: opts.referenceScreenIds,
          fastMode,
          autoStartBatch: true,
        });
        await Promise.all([
          qc.invalidateQueries({ queryKey: ['screens', projectId] }),
          qc.invalidateQueries({ queryKey: ['project', projectId] }),
        ]);
        await refetchBatch();
        setPlannedDraft(null);
        setMultiGenOpen(false);
        if (!activeScreen && resApply.createdScreens?.[0]?.id) {
          canvas.setActiveScreen(resApply.createdScreens[0].id);
        }
        if (resApply.batchStarted) {
          toast.success(
            `${resApply.createdScreens.length} screen ditambahkan & mulai dirancang paralel${
              resApply.summary ? ` — ${resApply.summary}` : ''
            }`,
          );
        } else if (resApply.batchBusy) {
          toast.info(`${resApply.createdScreens.length} screen ditambahkan (tunggu batch aktif selesai lalu klik Desain Semua)`);
        } else {
          toast.success(`${resApply.createdScreens.length} screen berhasil ditambahkan`);
        }
      }
    } catch (e) {
      if ((e as Error).name === 'AbortError') {
        if (startedJobId) api.post(`/api/jobs/${startedJobId}/cancel`).catch(() => {});
        return;
      }
      toast.error(`Generate banyak screen gagal: ${(e as Error).message}`);
    } finally {
      setPlanBusy(false);
    }
  };

  const applyPatches = useMutation({
    mutationFn: (jobId: string) =>
      api.post<{ mode?: 'patches' | 'full_html'; applied: string[]; skipped: string[]; syncedScreens?: number }>('/api/ai/apply-patches', {
        screenId: activeScreen?.id,
        jobId,
      }),
    onSuccess: (r, jobId) => {
      canvas.setLintIssues([]);
      canvas.setHighlight(null);
      if (jobDone?.id === jobId) setJobDone(null);
      qc.invalidateQueries({ queryKey: ['screens', projectId] });
      qc.invalidateQueries({ queryKey: ['comments', projectId] });
      qc.invalidateQueries({ queryKey: ['snaps', activeScreen?.id] });
      if (r.mode === 'full_html') {
        toast.success('Auto-fix HTML penuh diterapkan — memeriksa ulang lint…');
      } else {
        toast.success(
          `Patch diterapkan: ${r.applied.length}${r.skipped.length ? `, dilewati: ${r.skipped.length}` : ''}${
            r.syncedScreens ? ` · sinkron ke ${r.syncedScreens} screen lain` : ''
          }`,
        );
      }
    },
    onError: (e: Error, jobId) => {
      if (jobDone?.id === jobId && jobDone.jobType === 'autofix') {
        setJobDone(null);
      }
      toast.error(`Gagal menerapkan patch: ${e.message}`);
    },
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
      if (addScreenOpen || prdOpen || codeOpen || variationsOpen || presentOpen || tokensOpen || visionOpen || appBuildOpen || diffSnapshot) return;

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
      else if (k === 'i') canvas.setMode('inspect');
      else if (k === 'h') canvas.setMode('pan');
      else if (k === 'p' && screens?.some((s) => s.htmlContent?.trim())) setPresentOpen(true);
      else if (k === '1') canvas.setViewport('desktop');
      else if (k === '2') canvas.setViewport('tablet');
      else if (k === '3') canvas.setViewport('mobile');
      else if (k === '0') canvas.setAutoFit(true);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    canvas.zoom,
    canEdit,
    handleUndo,
    handleRedo,
    screens,
    addScreenOpen,
    prdOpen,
    codeOpen,
    variationsOpen,
    presentOpen,
    tokensOpen,
    visionOpen,
    appBuildOpen,
    diffSnapshot,
  ]);

  const commentsForScreen = (comments || []).filter((c) => c.screenId === activeScreen?.id);
  const batchBusy = batchState?.status === 'running';
  const runningSlugs = useMemo(
    () =>
      new Set(
        batchState?.status === 'running'
          ? batchState.steps.filter((s) => s.status === 'running').map((s) => s.slug)
          : [],
      ),
    [batchState],
  );
  const canPresent = !!(screens && screens.some((s) => s.htmlContent?.trim()));

  if (projectError) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 h-full bg-canvas text-sm text-fg-muted p-6 text-center">
        <p className="font-semibold text-fg">Gagal memuat project</p>
        <p className="text-xs max-w-md">{(projectErrObj as Error)?.message || 'Project tidak ditemukan atau akses ditolak.'}</p>
        <button type="button" className="kf-btn-outline !text-xs" onClick={() => nav('/dashboard')}>
          Kembali ke Dashboard
        </button>
      </div>
    );
  }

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
        canPresent={canPresent}
        onChangeViewMode={setViewMode}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onOpenCompare={() => snapshots?.[0] && setDiffSnapshot(snapshots[0])}
        onOpenPresent={() => setPresentOpen(true)}
        onBack={() => nav('/dashboard')}
        onToggleLeft={() => {
          if (window.innerWidth < 768) setMobileScreensOpen((v) => !v);
          else setLeftOpen((v) => !v);
        }}
        onToggleRight={() => setRightOpen((v) => !v)}
        onOpenPrd={() => setPrdOpen(true)}
        onOpenCode={() => setCodeOpen(true)}
        onOpenApp={() => setAppBuildOpen(true)}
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
            activeLintCount={canvas.lintIssues.length}
            hasPrd={!!project.prdMarkdown}
            canEdit={canEdit}
            mobileOpen={mobileScreensOpen}
            buildBusy={batchBusy || fillScreen.isPending}
            extractBusy={extractPlan.isPending}
            multiGenOpen={multiGenOpen}
            planBusy={planBusy}
            plannedDraft={plannedDraft}
            runningSlugs={runningSlugs}
            onCloseMobile={() => setMobileScreensOpen(false)}
            onSelectScreen={(id) => canvas.setActiveScreen(id)}
            onDuplicateScreen={(s) => duplicateScreen.mutate(s)}
            onDeleteScreen={(s) => deleteScreen.mutate(s)}
            onOpenAddModal={() => setAddScreenOpen(true)}
            onToggleMultiGen={(open) => setMultiGenOpen(open)}
            onRunMultiGen={handleRunMultiGen}
            onCommitMultiGenDraft={handleCommitMultiGenDraft}
            onClearMultiGenDraft={() => setPlannedDraft(null)}
            onCancelMultiGenPlan={handleCancelMultiGenPlan}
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
                {(() => {
                  const runningCount = batchState.steps.filter((s) => s.status === 'running').length;
                  return runningCount > 1 ? ` · ${runningCount} paralel` : '';
                })()}
              </p>
            </div>
          )}

          {viewMode === 'canvas' &&
          streamingJob &&
          (streamingJob.jobType === 'generate_screen' || streamingJob.jobType === 'generate_state') ? (
            <Suspense
              fallback={
                <div className="flex-1 flex items-center justify-center">
                  <Loader2 className="w-6 h-6 animate-spin text-primary-600" />
                </div>
              }
            >
              <StreamingPreviewBoard
                screenTitle={streamingJob.title}
                rawStream={jobStream}
                startedAt={streamingJob.startedAt}
                tokens={tokens}
                darkPreview={canvas.darkPreview}
                viewport={canvas.viewport}
                onCancel={cancelJob}
              />
            </Suspense>
          ) : viewMode === 'flow' ? (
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
                      <button
                        type="button"
                        className="kf-btn-outline w-full"
                        disabled={fillScreen.isPending || batchBusy}
                        onClick={() => setVisionOpen(true)}
                      >
                        <Camera className="w-4 h-4" /> Dari Screenshot (Vision AI)
                      </button>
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
                    <button type="button" className="kf-btn-outline" onClick={() => setVisionOpen(true)}>
                      <Camera className="w-4 h-4" /> Screenshot → UI
                    </button>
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
          inspectedElement={inspectedEl}
          startJob={startJob}
          regenerateScreen={regenerateScreen}
          generateState={generateState}
          onSendChat={sendChat}
          onOpenVariations={() => setVariationsOpen(true)}
          onOpenVision={() => setVisionOpen(true)}
          onOpenTokensExport={() => setTokensOpen(true)}
          onOpenPresent={() => setPresentOpen(true)}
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
          onOpenVision={() => setVisionOpen(true)}
          onOpenMultiGenerate={() => {
            setLeftOpen(true);
            setMultiGenOpen(true);
          }}
          onClose={() => setAddScreenOpen(false)}
          busy={generateScreen.isPending}
        />
      )}

      <Suspense fallback={null}>
        {prdOpen && (
          <PrdDrawerModal
            project={project}
            onLiveTokens={setLiveTokens}
            onOpenTokensExport={() => setTokensOpen(true)}
            onClose={() => setPrdOpen(false)}
          />
        )}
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
        {presentOpen && screens && screens.length > 0 && (
          <PrototypePlayerModal
            projectId={project.id}
            projectName={project.name}
            screens={screens}
            initialScreenId={activeScreen?.id}
            tokens={tokens}
            initialDarkPreview={canvas.darkPreview}
            allowDownloadZip={true}
            onClose={() => setPresentOpen(false)}
          />
        )}
        {tokensOpen && <DesignTokensModal projectId={project.id} onClose={() => setTokensOpen(false)} />}
        {visionOpen && canEdit && (
          <VisionModal
            projectId={project.id}
            activeScreen={activeScreen}
            assets={assets || []}
            onSuccessScreen={(id) => canvas.setActiveScreen(id)}
            onClose={() => setVisionOpen(false)}
          />
        )}
        {appBuildOpen && canEdit && (
          <AppBuildModal
            projectId={project.id}
            projectName={project.name}
            screens={screens || []}
            assets={assets || []}
            tokens={tokens}
            onClose={() => setAppBuildOpen(false)}
          />
        )}
      </Suspense>
    </div>
  );
}

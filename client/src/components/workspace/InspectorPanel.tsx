import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Pin, Sparkles, MousePointerClick, Image as ImageIcon, History, Share2, X, CheckCheck,
  Loader2, Wand2, Download, AlertTriangle, Trash2, Upload, Copy, ExternalLink, Save,
  ChevronDown, ChevronUp, Link2, Layers, Send, MessageSquare, Eraser, BookmarkPlus,
  SplitSquareHorizontal, Plus, LayoutGrid, ScanSearch, Play, Palette, Zap,
} from 'lucide-react';
import {
  api,
  type AssetRow,
  type CommentRow,
  type ComponentItemRow,
  type JobRow,
  type ProjectFull,
  type ScreenMessageRow,
  type ScreenRow,
  type ShareLinkRow,
  type SnapshotRow,
} from '../../lib/api';
import { useApp, useCanvas } from '../../lib/store';
import { cleanHtmlForExport, htmlToJsx } from '../../lib/devInspect';
import { toast } from '../../lib/toast';
import { ASSET_TYPES, STACKS } from '../../../../shared/constants';
import type { InspectElementInfo, LintIssue } from '../../../../shared/types';

export type RightTab = 'comments' | 'ai' | 'edit' | 'inspect' | 'assets' | 'history' | 'share';

interface Props {
  project: ProjectFull;
  screen?: ScreenRow;
  screens: ScreenRow[];
  comments: CommentRow[];
  assets: AssetRow[];
  shares: ShareLinkRow[];
  lintIssues: LintIssue[];
  open: boolean;
  canEdit: boolean;
  tab: RightTab;
  setTab: (t: RightTab) => void;
  onCloseMobile: () => void;
  pendingPin: { uid: string; tag: string; snippet: string; xPct: number; yPct: number } | null;
  clearPin: () => void;
  directEdit: { uid: string; tag: string; snippet: string } | null;
  inspectedElement: InspectElementInfo | null;
  startJob: (jobType: string, input: Record<string, unknown>) => Promise<string>;
  regenerateScreen: (notes?: string) => Promise<void>;
  generateState: (stateName: string, description: string) => Promise<void>;
  onSendChat: (prompt: string) => Promise<void>;
  onOpenVariations: () => void;
  onOpenVision: () => void;
  onOpenTokensExport: () => void;
  onOpenPresent: () => void;
  onOpenDiff: (snap: SnapshotRow) => void;
  onInsertComponent: (comp: ComponentItemRow) => Promise<void>;
  activeJob: string | null;
  cancelJob: () => void;
  jobStream: string;
  jobDone: JobRow | null;
  applyPatches: { mutate: (jobId: string) => void; isPending: boolean };
  saveHtml: { mutate: (p: { screenId: string; html: string; label: string }) => void; isPending: boolean };
}

async function downloadPrototypeZipFile(projectId: string, projectName: string) {
  const res = await fetch(`/api/projects/${projectId}/export/prototype`);
  if (!res.ok) throw new Error('Gagal membuat Prototype ZIP');
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${projectName.toLowerCase().replace(/[^a-z0-9_-]+/g, '-') || 'kodingin'}-prototype.zip`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast.success('Prototype interaktif ZIP (0 token) diunduh');
}

function rgbToHex(rgb: string): string {
  const m = rgb.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/i);
  if (!m) return '';
  if (m[4] !== undefined && Number(m[4]) === 0) return '';
  const hex = (n: string) => Number(n).toString(16).padStart(2, '0');
  return `#${hex(m[1])}${hex(m[2])}${hex(m[3])}`;
}

export default function InspectorPanel(props: Props) {
  const {
    project,
    screen,
    screens,
    comments,
    assets,
    shares,
    lintIssues,
    open,
    canEdit,
    tab,
    setTab,
    onCloseMobile,
    pendingPin,
    clearPin,
    directEdit,
    inspectedElement,
    startJob,
    regenerateScreen,
    generateState,
    onSendChat,
    onOpenVariations,
    onOpenVision,
    onOpenTokensExport,
    onOpenPresent,
    onOpenDiff,
    onInsertComponent,
    activeJob,
    cancelJob,
    jobStream,
    jobDone,
    applyPatches,
    saveHtml,
  } = props;

  if (!open) return null;

  const openCommentsCount = comments.filter((c) => c.status === 'open').length;

  const tabs: { id: RightTab; label: string; icon: typeof Pin; badge?: number; badgeTone?: 'primary' | 'amber' }[] = [
    { id: 'comments', label: 'Pin', icon: Pin, badge: openCommentsCount || undefined, badgeTone: 'primary' },
    { id: 'ai', label: 'AI', icon: Sparkles, badge: lintIssues.length || undefined, badgeTone: 'amber' },
    { id: 'edit', label: 'Edit', icon: MousePointerClick },
    { id: 'inspect', label: 'Dev', icon: ScanSearch },
    { id: 'assets', label: 'Aset', icon: ImageIcon },
    { id: 'history', label: 'Riwayat', icon: History },
    { id: 'share', label: 'Share', icon: Share2 },
  ];

  const panelBody = (
    <div className="flex flex-col h-full bg-panel text-fg">
      <div className="p-2 border-b border-line bg-panel-subtle/40 shrink-0 flex items-center gap-1">
        <div className="grid grid-cols-7 gap-0.5 flex-1">
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`relative flex flex-col items-center justify-center gap-0.5 py-1.5 px-0.5 rounded-xl text-[10px] font-semibold transition cursor-pointer ${
                  active
                    ? 'bg-panel text-fg shadow-sm border border-line'
                    : 'text-fg-muted hover:text-fg hover:bg-panel-hover border border-transparent'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 ${active ? 'text-primary-600 dark:text-primary-400' : ''}`} />
                <span className="truncate max-w-full">{t.label}</span>
                {t.badge !== undefined && (
                  <span
                    className={`absolute top-1 right-1 min-w-4 h-4 px-1 rounded-full text-[9px] font-bold flex items-center justify-center ${
                      t.badgeTone === 'amber' ? 'bg-amber-500 text-white' : 'bg-primary-600 text-white'
                    }`}
                  >
                    {t.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <button type="button" className="kf-btn-ghost !p-1.5 md:hidden" onClick={onCloseMobile} aria-label="Tutup panel">
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-3.5">
        {tab === 'comments' && (
          <CommentsTab
            projectId={project.id}
            screen={screen}
            comments={comments}
            canEdit={canEdit}
            pendingPin={pendingPin}
            clearPin={clearPin}
            onRunAiComments={async () => {
              setTab('ai');
              try {
                await startJob('apply_comments', {});
              } catch (e) {
                toast.error(`Gagal menjalankan AI: ${(e as Error).message}`);
              }
            }}
          />
        )}
        {tab === 'ai' && (
          <AiTab
            project={project}
            screen={screen}
            screens={screens}
            lintIssues={lintIssues}
            openCommentsCount={openCommentsCount}
            canEdit={canEdit}
            startJob={startJob}
            regenerateScreen={regenerateScreen}
            generateState={generateState}
            onSendChat={onSendChat}
            onOpenVariations={onOpenVariations}
            onOpenVision={onOpenVision}
            onOpenTokensExport={onOpenTokensExport}
            activeJob={activeJob}
            cancelJob={cancelJob}
            stream={jobStream}
            done={jobDone}
            applyPatches={applyPatches}
          />
        )}
        {tab === 'edit' && (
          <DirectEditTab
            selected={directEdit}
            screen={screen}
            projectId={project.id}
            assets={assets}
            screens={screens}
            canEdit={canEdit}
          />
        )}
        {tab === 'inspect' && (
          <DevInspectTab info={inspectedElement} screen={screen} onOpenTokensExport={onOpenTokensExport} />
        )}
        {tab === 'assets' && (
          <AssetsTab
            projectId={project.id}
            screen={screen}
            assets={assets}
            canEdit={canEdit}
            onInsertComponent={onInsertComponent}
          />
        )}
        {tab === 'history' && (
          <HistoryTab
            screen={screen}
            projectId={project.id}
            canEdit={canEdit}
            saveHtml={saveHtml}
            onOpenDiff={onOpenDiff}
          />
        )}
        {tab === 'share' && (
          <ShareTab
            projectId={project.id}
            projectName={project.name}
            shares={shares}
            screens={screens}
            canEdit={canEdit}
            onOpenPresent={onOpenPresent}
            onOpenTokensExport={onOpenTokensExport}
          />
        )}
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden md:flex w-[356px] shrink-0 border-l border-line flex-col overflow-hidden">
        {panelBody}
      </aside>

      <div className="fixed inset-0 z-50 md:hidden flex justify-end">
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs" onClick={onCloseMobile} />
        <aside className="relative z-10 w-full max-w-sm h-full border-l border-line shadow-2xl kf-fade-in">
          {panelBody}
        </aside>
      </div>
    </>
  );
}

// ---------------- Comments Tab ----------------
function CommentsTab({
  projectId,
  screen,
  comments,
  canEdit,
  pendingPin,
  clearPin,
  onRunAiComments,
}: {
  projectId: string;
  screen?: ScreenRow;
  comments: CommentRow[];
  canEdit: boolean;
  pendingPin: { uid: string; tag: string; snippet: string; xPct: number; yPct: number } | null;
  clearPin: () => void;
  onRunAiComments: () => Promise<void>;
}) {
  const qc = useQueryClient();
  const { mode, setMode, setHighlight } = useCanvas();
  const [instruction, setInstruction] = useState('');
  const [author, setAuthor] = useState('Admin');
  const [applyGlobally, setApplyGlobally] = useState(false);
  const [filter, setFilter] = useState<'all' | 'open' | 'resolved'>('all');

  const add = useMutation({
    mutationFn: () =>
      api.post(`/api/projects/${projectId}/comments`, {
        screenId: screen?.id,
        targetUid: pendingPin!.uid,
        elementTag: pendingPin!.tag,
        elementSnippet: pendingPin!.snippet,
        pinXPct: pendingPin!.xPct,
        pinYPct: pendingPin!.yPct,
        authorName: author,
        instruction,
        applyGlobally,
      }),
    onSuccess: () => {
      clearPin();
      setInstruction('');
      qc.invalidateQueries({ queryKey: ['comments', projectId] });
      toast.success('Pin komentar ditambahkan');
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const resolve = useMutation({
    mutationFn: (p: { id: string; status: string }) => api.post(`/api/share/admin/comments/${p.id}/${p.status}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['comments', projectId] }),
  });

  const openCount = comments.filter((c) => c.status === 'open').length;
  const visible = comments.filter((c) => (filter === 'all' ? true : c.status === filter));

  return (
    <div className="space-y-3.5">
      {mode === 'annotate' ? (
        <div className="rounded-xl bg-primary-50 border border-primary-200 px-3 py-2.5 text-xs text-primary-700 dark:text-primary-400">
          Mode <b>Pin</b> aktif — klik elemen mana saja di kanvas untuk menandai revisi.
        </div>
      ) : (
        <div className="rounded-xl bg-panel-subtle border border-line px-3 py-2.5 flex items-center justify-between gap-2">
          <span className="text-xs text-fg-muted">Klik elemen di kanvas untuk memberi catatan revisi AI.</span>
          <button type="button" className="kf-btn-primary !px-2.5 !py-1.5 !text-xs shrink-0" onClick={() => setMode('annotate')}>
            <Pin className="w-3.5 h-3.5" /> Mode Pin
          </button>
        </div>
      )}

      {pendingPin && screen && (
        <div className="kf-panel p-3.5 border-primary-400 bg-primary-50/40 space-y-2.5 kf-fade-in">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-mono font-semibold text-primary-700 dark:text-primary-400 truncate">
              #{pendingPin.uid} &lt;{pendingPin.tag}&gt;
            </span>
            <button type="button" className="kf-btn-ghost !p-1" onClick={clearPin}>
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <input className="kf-input !py-1.5 text-xs" placeholder="Nama reviewer" value={author} onChange={(e) => setAuthor(e.target.value)} />
          <textarea
            className="kf-input min-h-20 text-xs"
            placeholder="Tulis instruksi revisi…"
            value={instruction}
            onChange={(e) => setInstruction(e.target.value)}
            autoFocus
          />
          {canEdit && (
            <label className="flex items-center gap-2 text-xs text-fg-muted cursor-pointer">
              <input type="checkbox" checked={applyGlobally} onChange={(e) => setApplyGlobally(e.target.checked)} />
              Terapkan ke semua screen (shared part)
            </label>
          )}
          <button
            type="button"
            className="kf-btn-primary w-full !py-2 !text-xs"
            disabled={!instruction.trim() || add.isPending}
            onClick={() => add.mutate()}
          >
            {add.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Pin className="w-3.5 h-3.5" />}
            Simpan Pin Komentar
          </button>
        </div>
      )}

      {canEdit && openCount > 0 && screen?.htmlContent && (
        <button type="button" className="kf-btn-primary w-full !py-2 !text-xs" onClick={onRunAiComments}>
          <Wand2 className="w-3.5 h-3.5" /> Terapkan {openCount} Komentar dengan AI
        </button>
      )}

      {comments.length > 0 && (
        <div className="kf-seg w-full">
          {([
            ['all', `Semua (${comments.length})`],
            ['open', `Terbuka (${openCount})`],
            ['resolved', `Selesai (${comments.length - openCount})`],
          ] as const).map(([f, label]) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={`flex-1 kf-seg-item !text-[11px] !py-1 ${filter === f ? 'kf-seg-item-active' : ''}`}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      <div className="space-y-2">
        {visible.map((c) => {
          const pinIdx = comments.findIndex((x) => x.id === c.id) + 1;
          return (
            <div
              key={c.id}
              onClick={() => setHighlight(c.targetUid)}
              className={`rounded-xl border p-3 transition cursor-pointer ${
                c.status === 'resolved'
                  ? 'border-line bg-panel-subtle/40 opacity-65'
                  : 'border-line bg-panel hover:border-primary-400'
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span
                    className={`w-5 h-5 rounded-full text-[10px] font-bold text-white flex items-center justify-center shrink-0 ${
                      c.status === 'resolved' ? 'bg-emerald-500' : 'bg-rose-500'
                    }`}
                  >
                    {pinIdx}
                  </span>
                  <span className="text-[11px] font-mono text-fg-muted truncate">{c.targetUid}</span>
                </div>
                {canEdit && (
                  <button
                    type="button"
                    title={c.status === 'open' ? 'Tandai selesai' : 'Buka lagi'}
                    onClick={(e) => {
                      e.stopPropagation();
                      resolve.mutate({ id: c.id, status: c.status === 'open' ? 'resolved' : 'open' });
                    }}
                    className={`kf-badge cursor-pointer transition ${
                      c.status === 'resolved'
                        ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                        : 'bg-panel-subtle text-fg-muted hover:text-fg border border-line'
                    }`}
                  >
                    <CheckCheck className="w-3 h-3" />
                    {c.status === 'resolved' ? 'Selesai' : 'Tandai'}
                  </button>
                )}
              </div>
              <p className="text-xs text-fg leading-relaxed">{c.instruction}</p>
              <p className="text-[10px] text-fg-subtle mt-1.5">
                {c.authorName} · {new Date(c.createdAt).toLocaleString('id-ID')}
              </p>
            </div>
          );
        })}

        {!visible.length && !pendingPin && (
          <p className="text-xs text-fg-subtle text-center py-8">Belum ada komentar di filter ini.</p>
        )}
      </div>
    </div>
  );
}

// ---------------- AI Tab ----------------
const CHAT_SUGGESTIONS = [
  'Tambah halaman admin/backend',
  'Audit & polish anti-slop',
  'Tambah section FAQ',
  'Perbaiki spacing & kontras',
];

function AiTab({
  project,
  screen,
  screens,
  lintIssues,
  openCommentsCount,
  canEdit,
  startJob,
  regenerateScreen,
  generateState,
  onSendChat,
  onOpenVariations,
  onOpenVision,
  onOpenTokensExport,
  activeJob,
  cancelJob,
  stream,
  done,
  applyPatches,
}: {
  project: ProjectFull;
  screen?: ScreenRow;
  screens: ScreenRow[];
  lintIssues: LintIssue[];
  openCommentsCount: number;
  canEdit: boolean;
  startJob: (t: string, input: Record<string, unknown>) => Promise<string>;
  regenerateScreen: (notes?: string) => Promise<void>;
  generateState: (stateName: string, description: string) => Promise<void>;
  onSendChat: (prompt: string) => Promise<void>;
  onOpenVariations: () => void;
  onOpenVision: () => void;
  onOpenTokensExport: () => void;
  activeJob: string | null;
  cancelJob: () => void;
  stream: string;
  done: JobRow | null;
  applyPatches: { mutate: (jobId: string) => void; isPending: boolean };
}) {
  const qc = useQueryClient();
  const fastMode = useApp((s) => s.fastMode);
  const setFastMode = useApp((s) => s.setFastMode);
  const { activeStateName, setActiveStateName, setHighlight } = useCanvas();
  const [notes, setNotes] = useState('');
  const [chatInput, setChatInput] = useState('');
  const [chatBusy, setChatBusy] = useState(false);
  const [regenBusy, setRegenBusy] = useState(false);
  const [stateBusy, setStateBusy] = useState(false);
  const [protoBusy, setProtoBusy] = useState(false);
  const [compileStack, setCompileStack] = useState(project.targetStack || 'html');
  const [showLog, setShowLog] = useState(false);

  const jobBusy = !!activeJob || regenBusy || stateBusy || chatBusy;

  const { data: messages } = useQuery({
    queryKey: ['screen-messages', screen?.id],
    queryFn: () => api.get<ScreenMessageRow[]>(`/api/projects/${project.id}/screens/${screen!.id}/messages`),
    enabled: !!screen,
  });

  const clearChat = useMutation({
    mutationFn: () => api.del(`/api/projects/${project.id}/screens/${screen!.id}/messages`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['screen-messages', screen?.id] });
      toast.info('Riwayat chat dihapus');
    },
  });

  const submitChat = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const text = chatInput.trim();
    if (!text || !screen || jobBusy || !canEdit) return;
    setChatBusy(true);
    try {
      await onSendChat(text);
      setChatInput('');
    } catch {
      /* toast handled by onSendChat */
    } finally {
      setChatBusy(false);
    }
  };

  const statesMap = (() => {
    try {
      return JSON.parse(screen?.statesJson || '{}') as Record<string, string>;
    } catch {
      return {};
    }
  })();
  const stateKeys = Object.keys(statesMap);

  const doRegenerate = async () => {
    if (!screen || !canEdit) return;
    setRegenBusy(true);
    try {
      await regenerateScreen(notes.trim() || undefined);
      setNotes('');
    } finally {
      setRegenBusy(false);
    }
  };

  const doState = async (stateName: string, desc: string) => {
    if (!screen || !canEdit) return;
    setStateBusy(true);
    try {
      await generateState(stateName, desc);
    } finally {
      setStateBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {!canEdit && (
        <div className="rounded-xl bg-amber-500/10 border border-amber-500/25 px-3 py-2.5 text-xs text-amber-700 dark:text-amber-300">
          Mode <b>Viewer</b> — aksi generasi AI hanya tersedia untuk Editor & Admin.
        </div>
      )}

      {canEdit && (
        <>
          {/* Fast Mode Toggle */}
          <div className="rounded-xl border border-line bg-panel-subtle/50 px-3 py-2.5 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs font-bold text-fg">
                <Zap className={`w-3.5 h-3.5 ${fastMode ? 'text-amber-500 fill-amber-500' : 'text-fg-muted'}`} />
                Mode Cepat (Ringkas)
              </div>
              <p className="text-[10px] text-fg-muted leading-snug mt-0.5">
                Hemat token konteks & percepat respons AI hingga ~2×.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={fastMode}
              onClick={() => setFastMode(!fastMode)}
              className={`w-9 h-5 rounded-full transition-colors p-0.5 cursor-pointer shrink-0 ${
                fastMode ? 'bg-amber-500' : 'bg-line-strong'
              }`}
            >
              <span
                className={`block w-4 h-4 rounded-full bg-white shadow transition-transform ${
                  fastMode ? 'translate-x-4' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {/* AI Chat Iterasi */}
          <div className="rounded-xl border border-line bg-panel-subtle/40 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-primary-500" />
                <p className="text-xs font-bold text-fg">AI Chat & Tambah Screen</p>
              </div>
              {!!messages?.length && (
                <button
                  type="button"
                  title="Bersihkan riwayat chat"
                  onClick={() => clearChat.mutate()}
                  className="kf-btn-ghost !p-1 text-fg-subtle hover:text-red-500"
                >
                  <Eraser className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {!!messages?.length && (
              <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                {messages.map((m) => (
                  <div
                    key={m.id}
                    className={`rounded-xl px-3 py-2 text-xs leading-relaxed ${
                      m.role === 'user' ? 'bg-primary-600 text-white ml-6' : 'bg-panel border border-line text-fg mr-4'
                    }`}
                  >
                    {m.content}
                  </div>
                ))}
              </div>
            )}

            <div className="flex flex-wrap gap-1">
              {CHAT_SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setChatInput(s)}
                  className="kf-badge bg-panel border border-line text-fg-muted hover:border-primary-400 hover:text-fg text-[10px] cursor-pointer transition"
                >
                  + {s}
                </button>
              ))}
            </div>

            <form onSubmit={submitChat} className="flex gap-1.5">
              <input
                className="kf-input !py-1.5 text-xs flex-1"
                value={chatInput}
                disabled={!screen || jobBusy}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder={screen ? 'Ubah layar ini atau minta tambah screen baru…' : 'Pilih atau buat screen dulu'}
              />
              <button
                type="submit"
                disabled={!screen || !chatInput.trim() || jobBusy}
                className="kf-btn-primary !px-3 !py-1.5 !text-xs shrink-0"
                title="Kirim instruksi"
              >
                {chatBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
              </button>
            </form>
          </div>

          {/* Regenerate, Vision & A/B Variations */}
          <div className="rounded-xl border border-line bg-panel-subtle/40 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-primary-500" />
                <p className="text-xs font-bold text-fg">Regenerate & Variasi</p>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={jobBusy}
                  onClick={onOpenVision}
                  title="Generate UI dari screenshot atau wireframe"
                  className="kf-btn-outline !py-1 !px-2 !text-[11px]"
                >
                  Screenshot→UI
                </button>
                <button
                  type="button"
                  disabled={!screen?.htmlContent || jobBusy}
                  onClick={onOpenVariations}
                  className="kf-btn-outline !py-1 !px-2 !text-[11px]"
                >
                  Variasi A/B
                </button>
              </div>
            </div>
            <textarea
              className="kf-input text-xs min-h-16"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Instruksi tambahan (opsional): misal buat layout lebih lapang, tambahkan tabel ringkasan…"
            />
            <button type="button" className="kf-btn-primary w-full !py-2 !text-xs" disabled={!screen || jobBusy} onClick={doRegenerate}>
              {regenBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
              {regenBusy ? 'Merancang Ulang…' : 'Regenerate & Simpan'}
            </button>
          </div>

          {/* Surgical Actions */}
          <div className="space-y-1.5">
            <p className="kf-label">Revisi & Perbaikan Cepat</p>
            <button
              type="button"
              className="kf-btn-outline w-full !justify-between !py-2 !text-xs"
              disabled={!screen?.htmlContent || !openCommentsCount || jobBusy}
              onClick={() => startJob('apply_comments', {}).catch((e: Error) => toast.error(e.message))}
            >
              <span className="flex items-center gap-2">
                <Pin className="w-3.5 h-3.5 text-primary-500" /> Terapkan Komentar Terbuka
              </span>
              {openCommentsCount > 0 && <span className="kf-badge bg-primary-600 text-white">{openCommentsCount}</span>}
            </button>

            <button
              type="button"
              className="kf-btn-outline w-full !justify-between !py-2 !text-xs"
              disabled={!screen?.htmlContent || !lintIssues.length || jobBusy}
              onClick={() => startJob('autofix', { issues: lintIssues }).catch((e: Error) => toast.error(e.message))}
            >
              <span className="flex items-center gap-2">
                <Wand2 className="w-3.5 h-3.5 text-amber-500" /> Auto-Fix Masalah Lint
              </span>
              {lintIssues.length > 0 && <span className="kf-badge bg-amber-500 text-white">{lintIssues.length}</span>}
            </button>
          </div>
        </>
      )}

      {/* State Variants */}
      <div className="space-y-2 pt-2 border-t border-line">
        <p className="kf-label">State Variant Halaman</p>
        {canEdit && (
          <div className="grid grid-cols-3 gap-1.5">
            {[
              ['loading', 'Loading', 'Tampilkan skeleton loading yang rapi'],
              ['empty', 'Empty', 'Tampilkan empty state dengan CTA yang jelas'],
              ['error', 'Error', 'Tampilkan pesan error & tombol coba lagi'],
            ].map(([key, label, desc]) => (
              <button
                key={key}
                type="button"
                disabled={!screen?.htmlContent || jobBusy}
                onClick={() => doState(key, desc)}
                className="kf-btn-outline !py-1.5 !px-2 !text-[11px]"
              >
                <Layers className="w-3 h-3" /> {label}
              </button>
            ))}
          </div>
        )}

        {stateKeys.length > 0 && (
          <div className="flex flex-wrap gap-1 pt-1">
            <button
              type="button"
              onClick={() => setActiveStateName(null)}
              className={`kf-badge border cursor-pointer ${
                !activeStateName ? 'bg-primary-600 text-white border-primary-600' : 'bg-panel-subtle text-fg-muted border-line'
              }`}
            >
              Default
            </button>
            {stateKeys.map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setActiveStateName(k)}
                className={`kf-badge border cursor-pointer capitalize ${
                  activeStateName === k ? 'bg-primary-600 text-white border-primary-600' : 'bg-panel-subtle text-fg-muted border-line'
                }`}
              >
                {k}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Compile & Export */}
      <div className="space-y-2 pt-2 border-t border-line">
        <p className="kf-label">Compile & Export Handoff</p>
        {canEdit && (
          <div className="flex gap-1.5">
            <select className="kf-select !py-1.5 text-xs flex-1" value={compileStack} onChange={(e) => setCompileStack(e.target.value)}>
              {STACKS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="kf-btn-outline !py-1.5 !px-3 !text-xs shrink-0"
              disabled={jobBusy}
              onClick={() => startJob('compile_code', { stack: compileStack }).catch((e: Error) => toast.error(e.message))}
            >
              <Download className="w-3.5 h-3.5" /> Compile
            </button>
          </div>
        )}
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            disabled={!screens.some((s) => s.htmlContent) || protoBusy}
            onClick={async () => {
              setProtoBusy(true);
              try {
                await downloadPrototypeZipFile(project.id, project.name);
              } catch (e) {
                toast.error((e as Error).message);
              } finally {
                setProtoBusy(false);
              }
            }}
            className="kf-btn-outline !py-1.5 !px-2 !text-[11px]"
          >
            {protoBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
            Prototype ZIP
          </button>
          <button type="button" onClick={onOpenTokensExport} className="kf-btn-outline !py-1.5 !px-2 !text-[11px]">
            <Palette className="w-3.5 h-3.5" /> Design Tokens
          </button>
        </div>
      </div>

      {activeJob && (
        <div className="rounded-xl border border-primary-300 bg-primary-50/60 p-3 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary-700 dark:text-primary-400">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              {stream ? `Streaming (~${Math.round(stream.length / 4)} tok)` : 'Menghubungkan AI…'}
            </span>
            <button type="button" className="kf-btn-ghost !px-2 !py-1 !text-xs text-red-500" onClick={cancelJob}>
              Batal
            </button>
          </div>
        </div>
      )}

      {done && done.status === 'completed' && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 space-y-2 text-xs">
          <div className="flex items-center justify-between gap-2 text-emerald-700 dark:text-emerald-300 font-semibold">
            <span className="truncate">Selesai · {done.modelUsed}</span>
            <span className="tabular-nums font-mono shrink-0">
              {done.promptTokens}+{done.completionTokens} tok
            </span>
          </div>

          {canEdit &&
            (done.jobType === 'apply_comments' || done.jobType === 'autofix') &&
            (!done.screenId || done.screenId === screen?.id) && (
            <button
              type="button"
              className="kf-btn-primary w-full !py-2 !text-xs"
              disabled={applyPatches.isPending}
              onClick={() => applyPatches.mutate(done.id)}
            >
              {applyPatches.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCheck className="w-3.5 h-3.5" />}
              Terapkan Patch ke Screen
            </button>
          )}

          {canEdit && done.jobType === 'compile_code' && <ExportButton jobId={done.id} projectName={project.name} />}
        </div>
      )}

      {done && (done.status === 'failed' || done.status === 'cancelled') && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-700 dark:text-red-300 whitespace-pre-wrap">
          {done.errorMessage || 'Job dibatalkan'}
        </div>
      )}

      {(stream || activeJob) && (
        <div className="pt-1">
          <button
            type="button"
            onClick={() => setShowLog((v) => !v)}
            className="flex items-center justify-between w-full text-xs font-semibold text-fg-muted hover:text-fg py-1 cursor-pointer"
          >
            <span>Log Stream AI</span>
            {showLog ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
          {showLog && (
            <pre className="mt-1.5 bg-panel-subtle border border-line text-fg-muted text-[11px] leading-relaxed rounded-xl p-3 max-h-56 overflow-auto whitespace-pre-wrap font-mono">
              {stream.slice(-4000)}
            </pre>
          )}
        </div>
      )}

      {lintIssues.length > 0 && (
        <div className="pt-2 border-t border-line space-y-2">
          <p className="kf-label">Lint Issues ({lintIssues.length})</p>
          <div className="space-y-1.5">
            {lintIssues.map((i, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => setHighlight(i.target_uid || null)}
                className="w-full text-left text-xs bg-amber-500/10 border border-amber-500/25 text-amber-700 dark:text-amber-300 rounded-xl px-3 py-2 flex items-start gap-2 hover:bg-amber-500/15 transition cursor-pointer"
              >
                <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <span className="font-bold uppercase text-[10px] tracking-wider">{i.kind}</span>
                  <p className="text-xs leading-snug mt-0.5">{i.message}</p>
                </div>
              </button>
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
      const res = await api.post<{ url: string }>('/api/ai/export-zip', { jobId });
      const a = document.createElement('a');
      a.href = res.url;
      a.download = `${projectName || 'kodingin'}-export.zip`;
      a.click();
      toast.success('ZIP kode berhasil diunduh');
    } catch (e) {
      toast.error('Export gagal: ' + (e as Error).message);
    }
    setBusy(false);
  };
  return (
    <button type="button" className="kf-btn-primary w-full !py-2 !text-xs" disabled={busy} onClick={download}>
      {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
      Download Project ZIP
    </button>
  );
}

// ---------------- Direct Edit Tab (0-Token) ----------------
function DirectEditTab({
  selected,
  screen,
  projectId,
  assets,
  screens,
  canEdit,
}: {
  selected: { uid: string; tag: string; snippet: string } | null;
  screen?: ScreenRow;
  projectId: string;
  assets: AssetRow[];
  screens: ScreenRow[];
  canEdit: boolean;
}) {
  const qc = useQueryClient();
  const { mode, setMode } = useCanvas();
  const [form, setForm] = useState({ text: '', classes: '', bg: '', textColor: '', src: '', alt: '', nav: '' });
  const [bgDirty, setBgDirty] = useState(false);
  const [textColorDirty, setTextColorDirty] = useState(false);
  const [hasChildren, setHasChildren] = useState(false);
  const [sharedPart, setSharedPart] = useState<string | null>(null);
  const [applyGlobally, setApplyGlobally] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveLibOpen, setSaveLibOpen] = useState(false);
  const [libForm, setLibForm] = useState({ name: '', category: 'section' });

  const getEl = (uid?: string) => {
    if (!uid) return null;
    try {
      const esc = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(uid) : uid.replace(/["\\]/g, '\\$&');
      return (document.querySelector('iframe[title="canvas"]') as HTMLIFrameElement | null)?.contentDocument?.querySelector(
        `[data-uid="${esc}"]`,
      ) as HTMLElement | null;
    } catch {
      return null;
    }
  };

  useEffect(() => {
    setSaveLibOpen(false);
    if (!selected?.uid) return;
    const el = getEl(selected.uid);
    if (!el) return;
    const cs = el.ownerDocument.defaultView?.getComputedStyle(el);
    const nested = el.children.length > 0;
    setHasChildren(nested);
    setSharedPart(el.getAttribute('data-shared-part'));
    setApplyGlobally(false);
    setBgDirty(false);
    setTextColorDirty(false);
    setLibForm({ name: selected.uid.replace(/-/g, ' '), category: el.getAttribute('data-shared-part') || 'section' });
    setForm({
      text: nested ? '' : el.textContent || '',
      classes: el.getAttribute('class') || '',
      src: el.getAttribute('src') || '',
      alt: el.getAttribute('alt') || '',
      nav: el.getAttribute('data-nav') || '',
      bg: cs ? rgbToHex(cs.backgroundColor) : '',
      textColor: cs ? rgbToHex(cs.color) : '',
    });
  }, [selected?.uid, screen?.id, screen?.htmlContent]);

  const cleanOuterHtml = (el: HTMLElement): string => {
    const clone = el.cloneNode(true) as HTMLElement;
    if (clone.hasAttribute('data-kf-hl')) {
      clone.removeAttribute('data-kf-hl');
      clone.style.outline = '';
      clone.style.outlineOffset = '';
      if (!clone.getAttribute('style')?.trim()) clone.removeAttribute('style');
    }
    return clone.outerHTML;
  };

  const saveToLibrary = useMutation({
    mutationFn: () => {
      const el = getEl(selected?.uid);
      if (!el) throw new Error('Elemen tidak ditemukan di canvas');
      return api.post('/api/components', {
        name: libForm.name.trim(),
        category: libForm.category,
        htmlContent: cleanOuterHtml(el),
        projectId,
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['components'] });
      setSaveLibOpen(false);
      toast.success('Komponen disimpan ke Library');
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (!canEdit) {
    return (
      <div className="rounded-xl bg-amber-500/10 border border-amber-500/25 px-3 py-2.5 text-xs text-amber-700 dark:text-amber-300">
        Mode <b>Viewer</b> — Direct Edit hanya tersedia untuk Editor & Admin.
      </div>
    );
  }

  if (!screen?.htmlContent) {
    return <p className="text-xs text-fg-subtle text-center py-8">Belum ada HTML di screen ini.</p>;
  }

  const applyEdit = () => {
    const el = getEl(selected?.uid);
    if (!el) {
      toast.error('Elemen tidak ditemukan di canvas');
      return;
    }
    if (form.text !== '' || !hasChildren) {
      if (!hasChildren || form.text.trim()) el.textContent = form.text;
    }
    el.setAttribute('class', form.classes);
    if (selected?.tag === 'img' || form.src) {
      const compactSrc = form.src.trim().replace(/[\x00-\x20\x7f]+/g, '').toLowerCase();
      const safeSrc =
        !compactSrc ||
        (!compactSrc.startsWith('javascript:') &&
          !compactSrc.startsWith('vbscript:') &&
          (!compactSrc.startsWith('data:') || /^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(compactSrc)));
      if (safeSrc) el.setAttribute('src', form.src);
      else toast.error('URL gambar tidak aman diblokir');
    }
    if (selected?.tag === 'img' || form.alt) el.setAttribute('alt', form.alt);
    if (form.nav) el.setAttribute('data-nav', form.nav);
    else el.removeAttribute('data-nav');
    if (bgDirty) el.style.backgroundColor = form.bg || '';
    if (textColorDirty) el.style.color = form.textColor || '';
    toast.info('Preview diterapkan di canvas — klik Simpan agar tersimpan');
  };

  const persist = async () => {
    const el = getEl(selected?.uid);
    if (!el || !selected) {
      toast.error('Elemen tidak ditemukan');
      return;
    }
    applyEdit();
    setSaving(true);
    try {
      const res = await api.post<{ ok: boolean; syncedScreens?: number }>(
        `/api/projects/${projectId}/screens/${screen.id}/patch-element`,
        {
          targetUid: selected.uid,
          newHtml: cleanOuterHtml(el),
          applyGlobally,
        },
      );
      qc.invalidateQueries({ queryKey: ['screens', projectId] });
      toast.success(
        res.syncedScreens
          ? `Disimpan & disinkronkan ke ${res.syncedScreens} screen lain`
          : 'Perubahan elemen disimpan ke database',
      );
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-3.5">
      {mode === 'direct-edit' ? (
        <div className="rounded-xl bg-primary-50 border border-primary-200 px-3 py-2 text-xs text-primary-700 dark:text-primary-400">
          Mode <b>Direct Edit</b> aktif — klik elemen untuk edit atau <b>double-click teks</b> langsung di kanvas.
        </div>
      ) : (
        <div className="rounded-xl bg-panel-subtle border border-line px-3 py-2.5 flex items-center justify-between gap-2">
          <span className="text-xs text-fg-muted">Edit teks, warna, gambar & kelas CSS tanpa token AI.</span>
          <button type="button" className="kf-btn-primary !px-2.5 !py-1.5 !text-xs shrink-0" onClick={() => setMode('direct-edit')}>
            <MousePointerClick className="w-3.5 h-3.5" /> Mode Edit
          </button>
        </div>
      )}

      {selected ? (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2 bg-panel-subtle border border-line rounded-xl px-3 py-2">
            <div className="text-xs font-mono truncate text-fg">
              {selected.uid} <span className="text-primary-500">&lt;{selected.tag}&gt;</span>
            </div>
            <button
              type="button"
              onClick={() => setSaveLibOpen((v) => !v)}
              title="Simpan section/komponen ini ke Library"
              className="kf-btn-outline !py-1 !px-2 !text-[11px] shrink-0"
            >
              <BookmarkPlus className="w-3.5 h-3.5" /> Library
            </button>
          </div>

          {saveLibOpen && (
            <div className="rounded-xl border border-primary-300 bg-primary-50/40 p-3 space-y-2 kf-fade-in">
              <p className="text-xs font-bold text-fg">Simpan ke Library Komponen</p>
              <input
                className="kf-input !py-1.5 text-xs"
                value={libForm.name}
                onChange={(e) => setLibForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="Nama komponen…"
              />
              <select
                className="kf-select !py-1.5 text-xs"
                value={libForm.category}
                onChange={(e) => setLibForm((f) => ({ ...f, category: e.target.value }))}
              >
                <option value="section">Section</option>
                <option value="navbar">Navbar</option>
                <option value="hero">Hero</option>
                <option value="card">Card / KPI</option>
                <option value="footer">Footer</option>
              </select>
              <div className="flex gap-1.5">
                <button type="button" className="kf-btn-ghost flex-1 !py-1.5 !text-xs" onClick={() => setSaveLibOpen(false)}>
                  Batal
                </button>
                <button
                  type="button"
                  className="kf-btn-primary flex-1 !py-1.5 !text-xs"
                  disabled={!libForm.name.trim() || saveToLibrary.isPending}
                  onClick={() => saveToLibrary.mutate()}
                >
                  Simpan
                </button>
              </div>
            </div>
          )}

          <div>
            <label className="kf-label">Teks Elemen</label>
            <input
              className="kf-input text-xs"
              value={form.text}
              placeholder={hasChildren ? 'Berisi sub-elemen (isi hanya jika ingin ganti semua)' : 'Teks konten…'}
              onChange={(e) => setForm({ ...form, text: e.target.value })}
            />
          </div>

          <div>
            <label className="kf-label">Tailwind Classes</label>
            <textarea
              className="kf-input font-mono text-xs min-h-18"
              value={form.classes}
              onChange={(e) => setForm({ ...form, classes: e.target.value })}
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="kf-label">Background</label>
              <div className="flex items-center gap-1.5">
                <input
                  type="color"
                  className="h-9 w-10 rounded-lg border border-line-strong bg-panel p-0.5 cursor-pointer"
                  value={form.bg || '#ffffff'}
                  onChange={(e) => {
                    setBgDirty(true);
                    setForm({ ...form, bg: e.target.value });
                  }}
                />
                <input
                  className="kf-input !py-1.5 !px-2 font-mono text-[11px]"
                  value={form.bg}
                  placeholder="auto"
                  onChange={(e) => {
                    setBgDirty(true);
                    setForm({ ...form, bg: e.target.value });
                  }}
                />
              </div>
            </div>
            <div>
              <label className="kf-label">Warna Teks</label>
              <div className="flex items-center gap-1.5">
                <input
                  type="color"
                  className="h-9 w-10 rounded-lg border border-line-strong bg-panel p-0.5 cursor-pointer"
                  value={form.textColor || '#0f172a'}
                  onChange={(e) => {
                    setTextColorDirty(true);
                    setForm({ ...form, textColor: e.target.value });
                  }}
                />
                <input
                  className="kf-input !py-1.5 !px-2 font-mono text-[11px]"
                  value={form.textColor}
                  placeholder="auto"
                  onChange={(e) => {
                    setTextColorDirty(true);
                    setForm({ ...form, textColor: e.target.value });
                  }}
                />
              </div>
            </div>
          </div>

          <div>
            <label className="kf-label">Navigasi Screen (data-nav)</label>
            <select className="kf-select text-xs" value={form.nav} onChange={(e) => setForm({ ...form, nav: e.target.value })}>
              <option value="">(Tidak ada)</option>
              {screens.map((s) => (
                <option key={s.id} value={s.slug}>
                  {s.title} (/{s.slug})
                </option>
              ))}
            </select>
          </div>

          {(selected.tag === 'img' || form.src) && (
            <div className="space-y-2">
              <div>
                <label className="kf-label">Image src</label>
                <input
                  className="kf-input font-mono text-xs"
                  value={form.src}
                  onChange={(e) => setForm({ ...form, src: e.target.value })}
                />
              </div>
              {assets.length > 0 && (
                <div>
                  <span className="text-[11px] font-medium text-fg-muted block mb-1.5">Pilih dari Aset Project:</span>
                  <div className="grid grid-cols-4 gap-1.5">
                    {assets.map((a) => {
                      const url = a.url || `/api/assets/${projectId}/${a.id}`;
                      return (
                        <button
                          key={a.id}
                          type="button"
                          title={a.label || a.originalName}
                          onClick={() => setForm((f) => ({ ...f, src: url, alt: a.label || f.alt }))}
                          className={`rounded-lg overflow-hidden border h-11 bg-panel-subtle cursor-pointer ${
                            form.src === url ? 'border-primary-500 ring-2 ring-primary-500/30' : 'border-line hover:border-line-strong'
                          }`}
                        >
                          <img src={url} alt={a.label} className="w-full h-full object-cover" />
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {sharedPart && (
            <label className="flex items-center gap-2 text-xs text-fg-muted cursor-pointer">
              <input type="checkbox" checked={applyGlobally} onChange={(e) => setApplyGlobally(e.target.checked)} />
              Terapkan ke semua screen (shared: <code className="font-mono">{sharedPart}</code>)
            </label>
          )}

          <div className="flex gap-2 pt-1">
            <button type="button" className="kf-btn-outline flex-1 !py-2 !text-xs" onClick={applyEdit}>
              Pratinjau
            </button>
            <button type="button" className="kf-btn-primary flex-1 !py-2 !text-xs" disabled={saving} onClick={persist}>
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              Simpan
            </button>
          </div>
        </div>
      ) : (
        <p className="text-xs text-fg-subtle text-center py-8">Belum ada elemen terpilih di canvas.</p>
      )}
    </div>
  );
}

// ---------------- Dev Inspect Tab (0-Token Figma Dev Mode) ----------------
function DevInspectTab({
  info,
  screen,
  onOpenTokensExport,
}: {
  info: InspectElementInfo | null;
  screen?: ScreenRow;
  onOpenTokensExport: () => void;
}) {
  const { mode, setMode } = useCanvas();
  const [codeTab, setCodeTab] = useState<'tailwind' | 'css' | 'jsx' | 'html'>('tailwind');

  const copyText = (txt: string, label: string) => {
    navigator.clipboard.writeText(txt);
    toast.success(`${label} disalin`);
  };

  if (!screen?.htmlContent) {
    return <p className="text-xs text-fg-subtle text-center py-8">Belum ada HTML di screen ini untuk diinspeksi.</p>;
  }

  const snippet = (() => {
    if (!info) return '';
    if (codeTab === 'tailwind') return info.classes || '(tidak ada class Tailwind)';
    if (codeTab === 'css') return info.cssSnippet;
    if (codeTab === 'jsx') return htmlToJsx(info.outerHtml);
    return cleanHtmlForExport(info.outerHtml);
  })();

  return (
    <div className="space-y-3.5">
      {mode === 'inspect' ? (
        <div className="rounded-xl bg-primary-50 border border-primary-200 px-3 py-2 text-xs text-primary-700 dark:text-primary-400">
          Mode <b>Dev Inspect</b> aktif — hover elemen untuk jarak/padding, klik untuk mengunci properti.
        </div>
      ) : (
        <div className="rounded-xl bg-panel-subtle border border-line px-3 py-2.5 flex items-center justify-between gap-2">
          <span className="text-xs text-fg-muted">Cek ukuran px, jarak antar elemen & copy CSS / React JSX.</span>
          <button type="button" className="kf-btn-primary !px-2.5 !py-1.5 !text-xs shrink-0" onClick={() => setMode('inspect')}>
            <ScanSearch className="w-3.5 h-3.5" /> Inspect
          </button>
        </div>
      )}

      {info ? (
        <div className="space-y-3.5 kf-fade-in">
          {/* Header & Rect */}
          <div className="rounded-xl border border-line bg-panel-subtle/60 px-3 py-2.5 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-mono font-bold text-fg truncate">
                &lt;{info.tag}&gt; <span className="font-normal text-primary-500">#{info.uid}</span>
              </div>
              {info.nav && (
                <span className="text-[10px] font-mono text-sky-600 dark:text-sky-400">data-nav=&quot;/{info.nav}&quot;</span>
              )}
            </div>
            <span className="kf-badge bg-panel border border-line font-mono text-[11px] tabular-nums shrink-0">
              {Math.round(info.rect.width)} × {Math.round(info.rect.height)}
            </span>
          </div>

          {/* Interactive Box Model */}
          <div>
            <p className="kf-label">Box Model (Margin · Border · Padding)</p>
            <div className="rounded-xl border border-dashed border-amber-500/50 bg-amber-500/10 p-2 text-[10px] font-mono text-center">
              <div className="text-amber-700 dark:text-amber-300 mb-1">
                margin {info.box.margin.top} / {info.box.margin.right} / {info.box.margin.bottom} / {info.box.margin.left}
              </div>
              <div className="rounded-lg border border-slate-400/50 bg-panel p-2">
                <div className="rounded-lg border border-dashed border-emerald-500/50 bg-emerald-500/10 p-2">
                  <div className="text-emerald-700 dark:text-emerald-300 mb-1">
                    padding {info.box.padding.top} / {info.box.padding.right} / {info.box.padding.bottom} / {info.box.padding.left}
                  </div>
                  <div className="rounded bg-primary-600/15 border border-primary-500/30 py-1.5 px-2 text-primary-700 dark:text-primary-300 font-bold tabular-nums">
                    {Math.round(info.rect.width)} × {Math.round(info.rect.height)} px
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Layout & Visual Properties */}
          <div className="rounded-xl border border-line bg-panel p-3 space-y-2 text-xs">
            <div className="grid grid-cols-2 gap-x-3 gap-y-1.5">
              <div>
                <span className="text-[10px] text-fg-subtle block">Display</span>
                <span className="font-mono text-[11px] text-fg">{info.styles.display}</span>
              </div>
              <div>
                <span className="text-[10px] text-fg-subtle block">Radius</span>
                <span className="font-mono text-[11px] text-fg">{info.styles.borderRadius}</span>
              </div>
              {(info.styles.display.includes('flex') || info.styles.display.includes('grid')) && (
                <>
                  <div>
                    <span className="text-[10px] text-fg-subtle block">Alignment</span>
                    <span className="font-mono text-[11px] text-fg truncate block">
                      {info.styles.justifyContent} / {info.styles.alignItems}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] text-fg-subtle block">Gap</span>
                    <span className="font-mono text-[11px] text-fg">{info.styles.gap}</span>
                  </div>
                </>
              )}
              <div>
                <span className="text-[10px] text-fg-subtle block">Background</span>
                {info.styles.backgroundHex ? (
                  <button
                    type="button"
                    onClick={() => copyText(info.styles.backgroundHex, 'Warna background')}
                    className="inline-flex items-center gap-1.5 font-mono text-[11px] text-fg hover:text-primary-500 cursor-pointer"
                  >
                    <span
                      className="w-3 h-3 rounded border border-black/15"
                      style={{ backgroundColor: info.styles.backgroundHex }}
                    />
                    {info.styles.backgroundHex}
                  </button>
                ) : (
                  <span className="font-mono text-[11px] text-fg-subtle">transparent</span>
                )}
              </div>
              <div>
                <span className="text-[10px] text-fg-subtle block">Text Color</span>
                <button
                  type="button"
                  onClick={() => copyText(info.typography.colorHex || info.typography.color, 'Warna teks')}
                  className="inline-flex items-center gap-1.5 font-mono text-[11px] text-fg hover:text-primary-500 cursor-pointer"
                >
                  <span
                    className="w-3 h-3 rounded border border-black/15"
                    style={{ backgroundColor: info.typography.colorHex || info.typography.color }}
                  />
                  {info.typography.colorHex || info.typography.color}
                </button>
              </div>
            </div>

            <div className="pt-2 border-t border-line">
              <span className="text-[10px] text-fg-subtle block">Typography</span>
              <p className="font-mono text-[11px] text-fg truncate" title={info.typography.fontFamily}>
                {info.typography.fontSize} · w{info.typography.fontWeight} · lh {info.typography.lineHeight}
              </p>
              <p className="font-mono text-[10px] text-fg-muted truncate">{info.typography.fontFamily}</p>
            </div>
          </div>

          {/* Code Handoff Snippet */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="kf-seg">
                {([
                  ['tailwind', 'TW'],
                  ['css', 'CSS'],
                  ['jsx', 'JSX'],
                  ['html', 'HTML'],
                ] as const).map(([t, lbl]) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setCodeTab(t)}
                    className={`kf-seg-item !px-2 !py-1 !text-[11px] ${codeTab === t ? 'kf-seg-item-active' : ''}`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => copyText(snippet, `Kode ${codeTab.toUpperCase()}`)}
                className="kf-btn-outline !py-1 !px-2.5 !text-[11px]"
              >
                <Copy className="w-3 h-3" /> Salin
              </button>
            </div>
            <pre className="rounded-xl border border-line bg-panel-subtle/70 p-3 text-[11px] font-mono text-fg max-h-48 overflow-auto whitespace-pre-wrap break-all leading-relaxed">
              {snippet}
            </pre>
          </div>
        </div>
      ) : (
        <p className="text-xs text-fg-subtle text-center py-6">
          Belum ada elemen yang diklik. Aktifkan mode <b>Dev</b> lalu klik komponen apa saja di kanvas.
        </p>
      )}

      <div className="pt-2 border-t border-line">
        <button type="button" onClick={onOpenTokensExport} className="kf-btn-outline w-full !py-2 !text-xs">
          <Palette className="w-3.5 h-3.5" /> Export Design Tokens (CSS / Tailwind / JSON)
        </button>
      </div>
    </div>
  );
}

// ---------------- Assets & Component Library Tab ----------------
function AssetsTab({
  projectId,
  screen,
  assets,
  canEdit,
  onInsertComponent,
}: {
  projectId: string;
  screen?: ScreenRow;
  assets: AssetRow[];
  canEdit: boolean;
  onInsertComponent: (comp: ComponentItemRow) => Promise<void>;
}) {
  const qc = useQueryClient();
  const [subTab, setSubTab] = useState<'media' | 'components'>('media');
  const [busy, setBusy] = useState(false);
  const [insertingId, setInsertingId] = useState<string | null>(null);
  const [type, setType] = useState('brand_logo');
  const [label, setLabel] = useState('');
  const [snapBusy, setSnapBusy] = useState(false);
  const [usage, setUsage] = useState('');

  const { data: componentList } = useQuery({
    queryKey: ['components'],
    queryFn: () => api.get<ComponentItemRow[]>('/api/components'),
    enabled: subTab === 'components',
  });

  const deleteComponent = useMutation({
    mutationFn: (id: string) => api.del(`/api/components/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['components'] });
      toast.success('Komponen dihapus dari library');
    },
  });

  const upload = async (files: FileList | null) => {
    if (!files?.length || !canEdit) return;
    setBusy(true);
    let uploadedAny = false;
    try {
      for (const f of Array.from(files)) {
        const form = new FormData();
        form.append('file', f);
        form.append('asset_type', type);
        form.append('label', label);
        form.append('usage_note', usage);
        await api.upload(`/api/assets/${projectId}`, form);
        uploadedAny = true;
      }
      setLabel('');
      setUsage('');
      toast.success('Asset berhasil diupload');
    } catch (e) {
      toast.error((e as Error).message || 'Gagal upload');
    } finally {
      if (uploadedAny) qc.invalidateQueries({ queryKey: ['assets', projectId] });
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="kf-seg w-full">
        <button
          type="button"
          onClick={() => setSubTab('media')}
          className={`flex-1 kf-seg-item !text-xs ${subTab === 'media' ? 'kf-seg-item-active' : ''}`}
        >
          <ImageIcon className="w-3.5 h-3.5" /> Media
        </button>
        <button
          type="button"
          onClick={() => setSubTab('components')}
          className={`flex-1 kf-seg-item !text-xs ${subTab === 'components' ? 'kf-seg-item-active' : ''}`}
        >
          <LayoutGrid className="w-3.5 h-3.5" /> Komponen
        </button>
      </div>

      {subTab === 'media' ? (
        <>
          {canEdit && (
            <div className="rounded-xl border border-line bg-panel-subtle/40 p-3.5 space-y-2.5">
              <div>
                <label className="kf-label">Tipe Asset</label>
                <select className="kf-select !py-1.5 text-xs" value={type} onChange={(e) => setType(e.target.value)}>
                  {ASSET_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="kf-label">Label (untuk AI)</label>
                <input
                  className="kf-input !py-1.5 text-xs"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder="Logo utama navbar"
                />
              </div>
              <div>
                <label className="kf-label">Catatan Pemakaian</label>
                <input
                  className="kf-input !py-1.5 text-xs"
                  value={usage}
                  onChange={(e) => setUsage(e.target.value)}
                  placeholder="Navbar kiri atas, tinggi 32px"
                />
              </div>
              <label className="kf-btn-primary w-full !py-2 !text-xs cursor-pointer">
                {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                Upload Gambar
                <input
                  type="file"
                  multiple
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    upload(e.target.files);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>
          )}

          {assets.length > 0 ? (
            <div className="grid grid-cols-2 gap-2.5">
              {assets.map((a) => {
                const url = a.url || `/api/assets/${projectId}/${a.id}`;
                return (
                  <div key={a.id} className="rounded-xl border border-line bg-panel overflow-hidden flex flex-col">
                    <div className="h-24 bg-panel-subtle relative group">
                      <img src={url} alt={a.label || a.originalName} className="w-full h-full object-cover" />
                      <div className="absolute top-1.5 right-1.5 flex gap-1 opacity-0 group-hover:opacity-100 transition">
                        <button
                          type="button"
                          title="Salin URL asset"
                          onClick={() => {
                            navigator.clipboard.writeText(url);
                            toast.success('URL asset disalin');
                          }}
                          className="p-1.5 rounded-lg bg-black/70 text-white hover:bg-black cursor-pointer"
                        >
                          <Copy className="w-3 h-3" />
                        </button>
                        {canEdit && (
                          <button
                            type="button"
                            title="Hapus asset"
                            onClick={async () => {
                              try {
                                await api.del(`/api/assets/${projectId}/${a.id}`);
                                qc.invalidateQueries({ queryKey: ['assets', projectId] });
                                toast.success('Asset dihapus');
                              } catch (e) {
                                toast.error(`Gagal menghapus asset: ${(e as Error).message}`);
                              }
                            }}
                            className="p-1.5 rounded-lg bg-red-600/90 text-white hover:bg-red-600 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="p-2 min-w-0">
                      <p className="text-xs font-semibold truncate text-fg">{a.label || a.originalName}</p>
                      <p className="text-[10px] text-fg-subtle truncate">
                        {a.assetType} · {(a.sizeBytes / 1024).toFixed(0)} KB
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-xs text-fg-subtle text-center py-6">
              Belum ada asset. Upload logo atau foto agar AI langsung memakainya.
            </p>
          )}
        </>
      ) : (
        <div className="space-y-2.5">
          {!componentList?.length ? (
            <p className="text-xs text-fg-subtle text-center py-8 leading-relaxed">
              Library komponen masih kosong. Pilih elemen di mode <b>Edit</b> lalu klik <b>Library</b> untuk menyimpannya di sini (0 token).
            </p>
          ) : (
            componentList.map((comp) => (
              <div key={comp.id} className="rounded-xl border border-line bg-panel p-3 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-fg truncate">{comp.name}</p>
                    <p className="text-[10px] text-fg-subtle">
                      <span className="capitalize">{comp.category}</span> · oleh {comp.createdBy}
                    </p>
                  </div>
                  {canEdit && (
                    <button
                      type="button"
                      className="p-1 rounded-md text-fg-subtle hover:text-red-500 hover:bg-red-500/10 cursor-pointer"
                      onClick={() => deleteComponent.mutate(comp.id)}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                {canEdit && (
                  <button
                    type="button"
                    disabled={!screen || insertingId === comp.id}
                    onClick={async () => {
                      setInsertingId(comp.id);
                      try {
                        await onInsertComponent(comp);
                      } catch (e) {
                        toast.error(`Gagal menyisipkan komponen: ${(e as Error).message}`);
                      } finally {
                        setInsertingId(null);
                      }
                    }}
                    className="kf-btn-outline w-full !py-1.5 !text-xs"
                  >
                    {insertingId === comp.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                    Sisipkan ke Layar
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}

// ---------------- History Tab ----------------
function HistoryTab({
  screen,
  projectId,
  canEdit,
  saveHtml,
  onOpenDiff,
}: {
  screen?: ScreenRow;
  projectId: string;
  canEdit: boolean;
  saveHtml: { mutate: (p: { screenId: string; html: string; label: string }) => void; isPending: boolean };
  onOpenDiff: (snap: SnapshotRow) => void;
}) {
  const qc = useQueryClient();
  const [label, setLabel] = useState('');
  const [snapBusy, setSnapBusy] = useState(false);

  const { data: snaps } = useQuery({
    queryKey: ['snaps', screen?.id],
    queryFn: () => api.get<SnapshotRow[]>(`/api/projects/${projectId}/screens/${screen!.id}/snapshots`),
    enabled: !!screen,
  });

  const restore = useMutation({
    mutationFn: (id: string) => api.post(`/api/projects/${projectId}/screens/${screen!.id}/snapshots/${id}/restore`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['screens', projectId] });
      qc.invalidateQueries({ queryKey: ['snaps', screen?.id] });
      toast.success('Versi snapshot dipulihkan');
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="space-y-3">
      {canEdit && screen && (
        <div className="rounded-xl border border-line bg-panel-subtle/40 p-3 space-y-2">
          <input
            className="kf-input !py-1.5 text-xs"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="Nama snapshot (opsional)…"
          />
          <button
            type="button"
            className="kf-btn-outline w-full !py-2 !text-xs"
            disabled={!screen.htmlContent || saveHtml.isPending || snapBusy}
            onClick={async () => {
              if (snapBusy) return;
              setSnapBusy(true);
              const snapLabel = label.trim() || 'manual save';
              try {
                await api.post(`/api/projects/${projectId}/screens/${screen.id}/snapshots`, { label: snapLabel });
                setLabel('');
                qc.invalidateQueries({ queryKey: ['snaps', screen.id] });
                toast.success('Snapshot versi tersimpan');
              } catch (e) {
                toast.error(`Gagal menyimpan snapshot: ${(e as Error).message}`);
              } finally {
                setSnapBusy(false);
              }
            }}
          >
            <Save className="w-3.5 h-3.5" /> Simpan Snapshot Versi
          </button>
        </div>
      )}

      <div className="space-y-2">
        {snaps?.map((s) => (
          <div key={s.id} className="rounded-xl border border-line bg-panel p-3 space-y-2">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-fg truncate">
                v{s.versionNumber} — {s.label}
              </p>
              <p className="text-[11px] text-fg-subtle">{new Date(s.createdAt).toLocaleString('id-ID')}</p>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                className="kf-btn-outline flex-1 !py-1 !px-2 !text-xs"
                onClick={() => onOpenDiff(s)}
              >
                <SplitSquareHorizontal className="w-3.5 h-3.5" /> Bandingkan
              </button>
              {canEdit && (
                <button
                  type="button"
                  className="kf-btn-outline flex-1 !py-1 !px-2 !text-xs"
                  disabled={restore.isPending}
                  onClick={() => restore.mutate(s.id)}
                >
                  <History className="w-3.5 h-3.5" /> Pulihkan
                </button>
              )}
            </div>
          </div>
        ))}
        {!snaps?.length && <p className="text-xs text-fg-subtle text-center py-6">Belum ada riwayat snapshot.</p>}
      </div>
    </div>
  );
}

// ---------------- Share Tab ----------------
function ShareTab({
  projectId,
  projectName,
  shares,
  screens,
  canEdit,
  onOpenPresent,
  onOpenTokensExport,
}: {
  projectId: string;
  projectName: string;
  shares: ShareLinkRow[];
  screens: ScreenRow[];
  canEdit: boolean;
  onOpenPresent: () => void;
  onOpenTokensExport: () => void;
}) {
  const qc = useQueryClient();
  const [pin, setPin] = useState('');
  const [protoBusy, setProtoBusy] = useState(false);

  const create = useMutation({
    mutationFn: () => api.post(`/api/share/admin/project/${projectId}`, { pin: pin || undefined }),
    onSuccess: () => {
      setPin('');
      qc.invalidateQueries({ queryKey: ['shares', projectId] });
      toast.success('Review link dibuat');
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const origin = window.location.origin;

  return (
    <div className="space-y-3.5">
      <div className="rounded-xl border border-line bg-panel-subtle/40 p-3.5 space-y-2">
        <p className="kf-label">Prototype & Handoff (0 Token)</p>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            disabled={!screens.some((s) => s.htmlContent)}
            onClick={onOpenPresent}
            className="kf-btn-primary !py-2 !px-2.5 !text-xs"
          >
            <Play className="w-3.5 h-3.5 fill-current" /> Present
          </button>
          <button
            type="button"
            disabled={!screens.some((s) => s.htmlContent) || protoBusy}
            onClick={async () => {
              setProtoBusy(true);
              try {
                await downloadPrototypeZipFile(projectId, projectName);
              } catch (e) {
                toast.error((e as Error).message);
              } finally {
                setProtoBusy(false);
              }
            }}
            className="kf-btn-outline !py-2 !px-2.5 !text-xs"
          >
            {protoBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
            Offline ZIP
          </button>
        </div>
        <button type="button" onClick={onOpenTokensExport} className="kf-btn-outline w-full !py-1.5 !text-xs">
          <Palette className="w-3.5 h-3.5" /> Export Design Tokens
        </button>
      </div>

      {canEdit && (
        <div className="rounded-xl border border-line bg-panel-subtle/40 p-3.5 space-y-2.5">
          <div>
            <label className="kf-label">PIN Proteksi (Opsional, 4–8 digit)</label>
            <input
              className="kf-input !py-1.5 text-xs font-mono"
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 8))}
              placeholder="Kosongkan untuk akses publik"
            />
          </div>
          <button type="button" className="kf-btn-primary w-full !py-2 !text-xs" disabled={create.isPending} onClick={() => create.mutate()}>
            {create.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Link2 className="w-3.5 h-3.5" />}
            Buat Review Link
          </button>
        </div>
      )}

      <div className="space-y-2">
        {shares.map((s) => {
          const shareUrl = `${origin}/share/${s.token}`;
          return (
            <div key={s.id} className="rounded-xl border border-line bg-panel p-3 space-y-2">
              <div className="flex items-center gap-1.5">
                <code className="text-[11px] font-mono bg-panel-subtle border border-line rounded-lg px-2 py-1 flex-1 truncate text-fg-muted">
                  /share/{s.token}
                </code>
                <button
                  type="button"
                  title="Salin link"
                  onClick={() => {
                    navigator.clipboard.writeText(shareUrl);
                    toast.success('Link review disalin');
                  }}
                  className="kf-btn-ghost !p-1.5"
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
                <a href={`/share/${s.token}`} target="_blank" rel="noreferrer" className="kf-btn-ghost !p-1.5" title="Buka di tab baru">
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
                {canEdit && (
                  <button
                    type="button"
                    title="Hapus link"
                    onClick={async () => {
                      try {
                        await api.del(`/api/share/admin/link/${s.id}`);
                        qc.invalidateQueries({ queryKey: ['shares', projectId] });
                        toast.success('Share link dihapus');
                      } catch (e) {
                        toast.error(`Gagal menghapus share link: ${(e as Error).message}`);
                      }
                    }}
                    className="kf-btn-ghost !p-1.5 text-red-500 hover:bg-red-500/10"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2 text-[11px] text-fg-subtle">
                <span className="kf-badge bg-panel-subtle border border-line text-[10px]">{s.hasPin ? '🔐 Ber-PIN' : '🌐 Publik'}</span>
                <span>{screens.length} screen</span>
              </div>
            </div>
          );
        })}
        {!shares.length && <p className="text-xs text-fg-subtle text-center py-6">Belum ada review link aktif.</p>}
      </div>
    </div>
  );
}

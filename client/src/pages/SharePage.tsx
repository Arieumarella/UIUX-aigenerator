import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError, type CommentRow } from '../lib/api';
import { useApp, useCanvas } from '../lib/store';
import CanvasBoard from '../components/CanvasBoard';
import { toast } from '../lib/toast';
import type { BridgeToHost } from '../../../shared/types';
import {
  Hammer, Lock, Loader2, Sun, Moon, Monitor, Tablet, Smartphone, Pin, MessageSquare, X,
  ZoomIn, ZoomOut, AlertCircle, Play,
} from 'lucide-react';

const PrototypePlayerModal = lazy(() => import('../components/workspace/PrototypePlayerModal'));

interface ShareOverview {
  project: {
    id: string;
    name: string;
    description: string | null;
    platform: string;
    targetStack: string;
    designTokensJson: string;
  };
  allowComments: boolean;
  screens: { id: string; slug: string; title: string; hasHtml: boolean }[];
  comments: CommentRow[];
}

interface ShareScreenDetail {
  id: string;
  slug: string;
  title: string;
  htmlContent: string;
}

export default function SharePage() {
  const { token } = useParams<{ token: string }>();
  return <SharePageInner key={token || 'empty'} token={token} />;
}

function SharePageInner({ token }: { token?: string }) {
  const qc = useQueryClient();
  const { theme, setTheme } = useApp();
  const canvas = useCanvas();

  const [pin, setPin] = useState(() => {
    try {
      return sessionStorage.getItem(`kf-share-pin-${token}`) || '';
    } catch {
      return '';
    }
  });
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');
  const [presentOpen, setPresentOpen] = useState(false);
  const [commentsOpen, setCommentsOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true,
  );
  const [pendingPin, setPendingPin] = useState<{
    uid: string;
    tag: string;
    snippet: string;
    xPct: number;
    yPct: number;
  } | null>(null);
  const [authorName, setAuthorName] = useState(() => {
    try {
      return localStorage.getItem('kf-reviewer-name') || 'Reviewer';
    } catch {
      return 'Reviewer';
    }
  });
  const [instruction, setInstruction] = useState('');

  useEffect(() => {
    try {
      setPin(sessionStorage.getItem(`kf-share-pin-${token}`) || '');
    } catch {
      setPin('');
    }
    setPinInput('');
    setPinError('');
    setPendingPin(null);
  }, [token]);

  useEffect(() => {
    canvas.setMode('preview');
    canvas.setHighlight(null);
    canvas.setLintIssues([]);
  }, [token]);

  const pinParam = pin ? `?pin=${encodeURIComponent(pin)}` : '';

  const overview = useQuery({
    queryKey: ['share', token, pin],
    queryFn: () =>
      api.get<ShareOverview>(`/api/share/${token}`, pin ? { headers: { 'X-Share-Pin': pin } } : undefined),
    enabled: !!token,
    retry: false,
  });

  useEffect(() => {
    const errObj = overview.error as ApiError | null;
    if (errObj?.status === 401 && pin && token) {
      try {
        sessionStorage.removeItem(`kf-share-pin-${token}`);
      } catch {
        // ignore
      }
    }
  }, [overview.error, pin, token]);

  useEffect(() => {
    if (!overview.data || !token || !pin) return;
    try {
      sessionStorage.setItem(`kf-share-pin-${token}`, pin);
    } catch {
      // ignore
    }
  }, [overview.data, token, pin]);

  useEffect(() => {
    const screens = overview.data?.screens;
    if (!screens?.length) return;
    if (!canvas.activeScreenId || !screens.some((s) => s.id === canvas.activeScreenId)) {
      const firstWithHtml = screens.find((s) => s.hasHtml) || screens[0];
      canvas.setActiveScreen(firstWithHtml.id);
    }
  }, [overview.data?.screens, canvas.activeScreenId]);

  const activeScreenId = canvas.activeScreenId || overview.data?.screens?.[0]?.id;

  useEffect(() => {
    setPendingPin(null);
  }, [activeScreenId]);

  const screenDetail = useQuery({
    queryKey: ['share-screen', token, activeScreenId, pin],
    queryFn: () =>
      api.get<ShareScreenDetail>(
        `/api/share/${token}/screens/${activeScreenId}`,
        pin ? { headers: { 'X-Share-Pin': pin } } : undefined,
      ),
    enabled: !!token && !!activeScreenId && !!overview.data,
  });

  const fetchShareScreenHtml = useCallback(
    (sid: string) =>
      api
        .get<ShareScreenDetail>(
          `/api/share/${token}/screens/${sid}`,
          pin ? { headers: { 'X-Share-Pin': pin } } : undefined,
        )
        .then((d) => d.htmlContent),
    [token, pin],
  );

  const tokens = useMemo(() => {
    try {
      return JSON.parse(overview.data?.project.designTokensJson || '{}') as Record<string, string>;
    } catch {
      return {};
    }
  }, [overview.data?.project.designTokensJson]);

  const onBridge = useCallback(
    (msg: BridgeToHost & { type: string }) => {
      if (msg.type === 'KF_NAVIGATE' && 'slug' in msg) {
        const target = overview.data?.screens.find((s) => s.slug === msg.slug);
        if (target) canvas.setActiveScreen(target.id);
      }
      if (msg.type === 'KF_PIN_ELEMENT' && 'uid' in msg && overview.data?.allowComments) {
        setPendingPin({
          uid: msg.uid,
          tag: msg.tag,
          snippet: msg.snippet,
          xPct: msg.xPct,
          yPct: msg.yPct,
        });
        setCommentsOpen(true);
      }
    },
    [overview.data, canvas],
  );

  const addComment = useMutation({
    mutationFn: () =>
      api.post(
        `/api/share/${token}/comments`,
        {
          screenId: activeScreenId,
          targetUid: pendingPin!.uid,
          elementTag: pendingPin!.tag,
          elementSnippet: pendingPin!.snippet,
          pinXPct: pendingPin!.xPct,
          pinYPct: pendingPin!.yPct,
          authorName,
          instruction,
        },
        pin ? { headers: { 'X-Share-Pin': pin } } : undefined,
      ),
    onSuccess: () => {
      try {
        localStorage.setItem('kf-reviewer-name', authorName);
      } catch {
        // ignore
      }
      setPendingPin(null);
      setInstruction('');
      qc.invalidateQueries({ queryKey: ['share', token, pin] });
      toast.success('Komentar review terkirim');
    },
    onError: (e: Error) => toast.error(e.message || 'Gagal mengirim komentar'),
  });

  const handleUnlock = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pinInput.trim()) return;
    setPinError('');
    setPin(pinInput.trim());
  };

  if (overview.isLoading) {
    return (
      <div className="min-h-full flex flex-col items-center justify-center gap-3 bg-canvas text-fg-muted">
        <Loader2 className="w-6 h-6 animate-spin text-primary-600" />
        <span className="text-sm">Memuat prototype review…</span>
      </div>
    );
  }

  const err = overview.error as ApiError | null;
  if (err?.status === 401) {
    return (
      <div className="min-h-full flex items-center justify-center bg-canvas kf-dot-grid p-4">
        <form onSubmit={handleUnlock} className="kf-glass rounded-3xl border w-full max-w-sm p-7 space-y-5 kf-fade-in">
          <div className="text-center space-y-2">
            <div className="w-12 h-12 rounded-2xl bg-primary-600 text-white flex items-center justify-center mx-auto shadow-md">
              <Lock className="w-5 h-5" />
            </div>
            <h1 className="text-lg font-bold text-fg">Prototype Terproteksi PIN</h1>
            <p className="text-xs text-fg-muted">Masukkan PIN 4–8 digit untuk membuka pratinjau desain.</p>
          </div>
          <div>
            <input
              type="password"
              inputMode="numeric"
              maxLength={8}
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value.replace(/\D/g, ''))}
              placeholder="Masukkan PIN…"
              className="kf-input text-center font-mono text-lg tracking-widest"
              autoFocus
            />
          </div>
          {(pin || pinError) && (
            <p className="text-xs text-red-600 dark:text-red-400 text-center">
              {pinError || 'PIN salah, silakan coba lagi.'}
            </p>
          )}
          <button type="submit" className="kf-btn-primary w-full" disabled={!pinInput.trim()}>
            Buka Prototype
          </button>
        </form>
      </div>
    );
  }

  if (err?.status === 429) {
    return (
      <div className="min-h-full flex items-center justify-center bg-canvas p-4">
        <div className="kf-panel p-8 max-w-md w-full text-center space-y-3">
          <AlertCircle className="w-8 h-8 text-amber-500 mx-auto" />
          <h1 className="text-base font-bold text-fg">Terlalu Banyak Percobaan PIN</h1>
          <p className="text-xs text-fg-muted">
            Demi keamanan, akses dikunci sementara selama 15 menit. Silakan coba lagi nanti.
          </p>
        </div>
      </div>
    );
  }

  if (err || !overview.data) {
    return (
      <div className="min-h-full flex items-center justify-center bg-canvas p-4">
        <div className="kf-panel p-8 max-w-md w-full text-center space-y-3">
          <AlertCircle className="w-8 h-8 text-red-500 mx-auto" />
          <h1 className="text-base font-bold text-fg">Link Review Tidak Tersedia</h1>
          <p className="text-xs text-fg-muted">{err?.message || 'Link mungkin sudah dinonaktifkan atau kedaluwarsa.'}</p>
        </div>
      </div>
    );
  }

  const data = overview.data;
  const screenComments = data.comments.filter((c) => c.screenId === activeScreenId);
  const currentMeta = data.screens.find((s) => s.id === activeScreenId);

  return (
    <div className="h-full flex flex-col bg-canvas text-fg overflow-hidden">
      {/* Header */}
      <header className="h-14 kf-glass border-b px-3 sm:px-4 flex items-center justify-between gap-2 shrink-0 z-30">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-primary-600 text-white flex items-center justify-center shrink-0">
            <Hammer className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-bold text-sm truncate max-w-40">{data.project.name}</span>
              <span className="hidden sm:inline-flex kf-badge bg-primary-50 text-primary-700 dark:text-primary-400 border border-primary-200 text-[10px]">
                Review Mode
              </span>
            </div>
          </div>

          {data.screens.length > 0 && (
            <select
              aria-label="Pilih screen"
              value={activeScreenId || ''}
              onChange={(e) => canvas.setActiveScreen(e.target.value)}
              className="ml-1 bg-panel-subtle border border-line rounded-lg px-2 py-1 text-xs font-semibold text-fg max-w-44 truncate cursor-pointer"
            >
              {data.screens.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="hidden md:flex items-center gap-1.5">
          <div className="kf-seg">
            {([
              ['desktop', Monitor],
              ['tablet', Tablet],
              ['mobile', Smartphone],
            ] as const).map(([v, Icon]) => (
              <button
                key={v}
                type="button"
                onClick={() => canvas.setViewport(v)}
                className={`kf-seg-item !px-2 !py-1 ${canvas.viewport === v ? 'kf-seg-item-active' : ''}`}
              >
                <Icon className="w-3.5 h-3.5" />
              </button>
            ))}
          </div>

          <div className="flex items-center bg-panel-subtle border border-line rounded-xl p-1 gap-0.5">
            <button
              type="button"
              className="kf-seg-item !px-1.5 !py-1"
              onClick={() => {
                canvas.setAutoFit(false);
                canvas.setZoom(canvas.zoom - 0.1);
              }}
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="text-xs font-mono px-1.5 tabular-nums">{Math.round(canvas.zoom * 100)}%</span>
            <button
              type="button"
              className="kf-seg-item !px-1.5 !py-1"
              onClick={() => {
                canvas.setAutoFit(false);
                canvas.setZoom(canvas.zoom + 0.1);
              }}
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {data.screens.some((s) => s.hasHtml) && (
            <button
              type="button"
              onClick={() => setPresentOpen(true)}
              className="kf-btn-primary !px-2.5 !py-1.5 !text-xs"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span className="hidden sm:inline">Present</span>
            </button>
          )}
          {data.allowComments && (
            <button
              type="button"
              onClick={() => setCommentsOpen((v) => !v)}
              className={`kf-btn-outline !px-2.5 !py-1.5 !text-xs ${commentsOpen ? '!border-primary-500' : ''}`}
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Komentar</span>
              {screenComments.length > 0 && (
                <span className="kf-badge bg-primary-600 text-white !px-1.5 !py-0 text-[10px]">
                  {screenComments.length}
                </span>
              )}
            </button>
          )}
          <button
            type="button"
            className="kf-btn-ghost !p-2"
            onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
            title="Toggle theme"
          >
            {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
          </button>
        </div>
      </header>

      <div className="flex-1 flex min-h-0 overflow-hidden">
        <main className="flex-1 flex flex-col min-w-0 relative overflow-hidden">
          {screenDetail.isLoading ? (
            <div className="flex-1 kf-dot-grid flex items-center justify-center">
              <Loader2 className="w-6 h-6 animate-spin text-primary-600" />
            </div>
          ) : (
            <CanvasBoard
              html={screenDetail.data?.htmlContent || '<div class="p-10 text-center text-slate-500">Screen masih kosong</div>'}
              screenTitle={currentMeta?.title}
              screenSlug={currentMeta?.slug}
              tokens={tokens}
              allowEdit={false}
              allowAnnotate={data.allowComments}
              pins={screenComments.map((c) => ({
                id: c.id,
                xPct: c.pinXPct,
                yPct: c.pinYPct,
                status: c.status,
                label: c.instruction,
                targetUid: c.targetUid,
              }))}
              onPinClick={(id) => {
                const cm = screenComments.find((x) => x.id === id);
                if (cm) {
                  canvas.setHighlight(cm.targetUid);
                  setCommentsOpen(true);
                }
              }}
              onBridge={onBridge}
            />
          )}
        </main>

        {data.allowComments && commentsOpen && (
          <aside className="w-full sm:w-80 shrink-0 border-l border-line bg-panel flex flex-col max-md:fixed max-md:inset-y-0 max-md:right-0 max-md:z-40 shadow-xl md:shadow-none">
            <div className="px-4 py-3 border-b border-line flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-fg-muted">Komentar Review</span>
              <button type="button" className="kf-btn-ghost !p-1 md:hidden" onClick={() => setCommentsOpen(false)}>
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
              {canvas.mode !== 'annotate' ? (
                <div className="rounded-xl bg-panel-subtle border border-line p-3 flex items-center justify-between gap-2">
                  <span className="text-xs text-fg-muted">Klik elemen desain untuk meninggalkan catatan.</span>
                  <button
                    type="button"
                    className="kf-btn-primary !px-2.5 !py-1.5 !text-xs shrink-0"
                    onClick={() => canvas.setMode('annotate')}
                  >
                    <Pin className="w-3.5 h-3.5" /> Pin
                  </button>
                </div>
              ) : (
                <div className="rounded-xl bg-primary-50 border border-primary-200 p-3 text-xs text-primary-700 dark:text-primary-400">
                  Mode <b>Pin</b> aktif — klik elemen di kanvas untuk menulis feedback.
                </div>
              )}

              {pendingPin && (
                <div className="kf-panel p-3 border-primary-400 bg-primary-50/40 space-y-2 kf-fade-in">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-mono text-primary-700 dark:text-primary-400 truncate">
                      {pendingPin.uid}
                    </span>
                    <button type="button" className="kf-btn-ghost !p-1" onClick={() => setPendingPin(null)}>
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <input
                    className="kf-input !py-1.5 text-xs"
                    placeholder="Nama Anda"
                    value={authorName}
                    onChange={(e) => setAuthorName(e.target.value)}
                  />
                  <textarea
                    className="kf-input min-h-20 text-xs"
                    placeholder="Tulis catatan revisi…"
                    value={instruction}
                    onChange={(e) => setInstruction(e.target.value)}
                    autoFocus
                  />
                  <button
                    type="button"
                    className="kf-btn-primary w-full !py-2 !text-xs"
                    disabled={!instruction.trim() || addComment.isPending}
                    onClick={() => addComment.mutate()}
                  >
                    {addComment.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Pin className="w-3.5 h-3.5" />}
                    Kirim Komentar
                  </button>
                </div>
              )}

              <div className="space-y-2">
                {screenComments.map((c, idx) => (
                  <div
                    key={c.id}
                    onClick={() => canvas.setHighlight(c.targetUid)}
                    className="rounded-xl border border-line bg-panel hover:border-primary-400 p-3 cursor-pointer transition"
                  >
                    <div className="flex items-center gap-2 mb-1">
                      <span className="w-5 h-5 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                        {idx + 1}
                      </span>
                      <span className="text-[11px] font-mono text-fg-muted truncate">{c.targetUid}</span>
                    </div>
                    <p className="text-xs text-fg leading-relaxed">{c.instruction}</p>
                    <p className="text-[10px] text-fg-subtle mt-1">
                      {c.authorName} · {new Date(c.createdAt).toLocaleString('id-ID')}
                    </p>
                  </div>
                ))}
                {!screenComments.length && !pendingPin && (
                  <p className="text-xs text-fg-subtle text-center py-8">Belum ada komentar di layar ini.</p>
                )}
              </div>
            </div>
          </aside>
        )}
      </div>

      <Suspense fallback={null}>
        {presentOpen && data.screens.length > 0 && (
          <PrototypePlayerModal
            projectName={data.project.name}
            screens={data.screens}
            initialScreenId={activeScreenId}
            tokens={tokens}
            initialDarkPreview={canvas.darkPreview}
            allowDownloadZip={false}
            fetchScreenHtml={fetchShareScreenHtml}
            onClose={() => setPresentOpen(false)}
          />
        )}
      </Suspense>
    </div>
  );
}

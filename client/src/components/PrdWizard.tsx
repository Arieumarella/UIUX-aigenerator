import { useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { PLATFORMS, STACKS, STYLE_PRESETS } from '../../../shared/constants';
import { X, Upload, FileText, ListChecks, Loader2, ArrowRight, ArrowLeft, Check, Sparkles } from 'lucide-react';

interface Question { id: string; question: string; hint?: string; suggestions?: string[]; multiline?: boolean }
interface PlanItem { slug: string; title: string; description?: string }
type Step = 'setup' | 'quiz' | 'review' | 'build';
type Stage = { key: string; label: string; status: 'wait' | 'run' | 'done' | 'fail' };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function waitJob(id: string): Promise<{ status: string; resultJson: string | null; errorMessage: string | null }> {
  for (let i = 0; i < 300; i++) {
    await sleep(2000);
    const job = await api.get<{ status: string; resultJson: string | null; errorMessage: string | null }>(`/api/jobs/${id}`);
    if (job.status === 'completed' || job.status === 'failed' || job.status === 'cancelled') return job;
  }
  throw new Error('Timeout menunggu AI');
}

// Staged PRD flow: setup (platform/stack) → one-question-at-a-time quiz → review PRD → auto design pipeline.
export default function PrdWizard({ onClose }: { onClose: () => void }) {
  const nav = useNavigate();
  const [step, setStep] = useState<Step>('setup');
  const [mode, setMode] = useState<'quiz' | 'paste'>('quiz');
  const [name, setName] = useState('');
  const [idea, setIdea] = useState('');
  const [platform, setPlatform] = useState('responsive');
  const [stack, setStack] = useState('html');
  const [stylePreset, setStylePreset] = useState('clean-saas');
  const [prdText, setPrdText] = useState('');
  const [questions, setQuestions] = useState<Question[]>([]);
  const [qi, setQi] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [stages, setStages] = useState<Stage[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const platformName = PLATFORMS.find((p) => p.id === platform)?.name || platform;
  const stackName = STACKS.find((s) => s.id === stack)?.name || stack;

  const markStage = (key: string, status: Stage['status']) =>
    setStages((s) => s.map((x) => (x.key === key ? { ...x, status } : x)));

  // ---- step 1 → questions ----
  const startQuiz = async () => {
    setError('');
    setBusy(true);
    try {
      const res = await api.post<{ jobId: string }>('/api/ai/start', {
        jobType: 'prd_questions',
        input: { initialContext: `Produk: ${name || '(tanpa nama)'}\nPlatform: ${platformName}\nTech stack: ${stackName}\nIde: ${idea}` },
      });
      const job = await waitJob(res.jobId);
      if (job.status !== 'completed' || !job.resultJson) throw new Error(job.errorMessage || 'AI gagal menyusun pertanyaan');
      const qs: Question[] = (JSON.parse(job.resultJson).questions || []).slice(0, 10);
      if (!qs.length) throw new Error('AI tidak menghasilkan pertanyaan');
      setQuestions(qs);
      setQi(0);
      setStep('quiz');
    } catch (e) { setError((e as Error).message); }
    setBusy(false);
  };

  // ---- answers → PRD markdown ----
  const generatePrd = async () => {
    setError('');
    setBusy(true);
    try {
      const answered = questions.map((q) => `Q: ${q.question}\nA: ${answers[q.id] || '(tidak dijawab)'}`).join('\n\n');
      const res = await api.post<{ jobId: string }>('/api/ai/start', {
        jobType: 'prd_generate',
        input: { answers: `Produk: ${name || '(tanpa nama)'}\nPlatform: ${platformName}\nStack: ${stackName}\n\n${answered}`, platform, stack },
      });
      const job = await waitJob(res.jobId);
      if (job.status !== 'completed' || !job.resultJson) throw new Error(job.errorMessage || 'AI gagal membuat PRD');
      const parsed = JSON.parse(job.resultJson);
      if (!parsed.prd_markdown) throw new Error('PRD kosong');
      setPrdText(parsed.prd_markdown);
      if (parsed.style_preset) setStylePreset(parsed.style_preset);
      setStep('review');
    } catch (e) { setError((e as Error).message); }
    setBusy(false);
  };

  // ---- PRD → project → sitemap → first screen design (no detours) ----
  const buildProject = async () => {
    if (!prdText.trim()) { setError('PRD masih kosong'); return; }
    setError('');
    setStep('build');
    setStages([
      { key: 'save', label: 'Menyimpan PRD & project', status: 'run' },
      { key: 'plan', label: 'Menyusun struktur halaman', status: 'wait' },
      { key: 'design', label: 'Mendesain halaman utama', status: 'wait' },
    ]);
    try {
      const title = name.trim() || prdText.match(/^#\s+(.+)$/m)?.[1]?.trim().slice(0, 60) || 'Project Baru';
      const project = await api.post<{ id: string }>('/api/projects', {
        name: title, description: idea.slice(0, 300), platform, targetStack: stack, stylePreset, prdMarkdown: prdText,
      });
      markStage('save', 'done');

      markStage('plan', 'run');
      const planJob = await api.post<{ jobId: string }>('/api/ai/start', { jobType: 'extract_plan', projectId: project.id, input: {} });
      const pj = await waitJob(planJob.jobId);
      if (pj.status !== 'completed' || !pj.resultJson) throw new Error(pj.errorMessage || 'Gagal menyusun struktur halaman');
      const plan = JSON.parse(pj.resultJson) as { screens?: PlanItem[] };
      const items = (plan.screens || []).filter((s) => s.slug && s.title);
      if (!items.length) throw new Error('AI tidak menghasilkan daftar halaman');
      await api.put(`/api/projects/${project.id}`, { sitemapJson: JSON.stringify(items) });
      markStage('plan', 'done');

      markStage('design', 'run');
      const first = items[0];
      const genJob = await api.post<{ jobId: string }>('/api/ai/start', {
        jobType: 'generate_screen', projectId: project.id, input: { slug: first.slug, plan: items, notes: first.description },
      });
      const gj = await waitJob(genJob.jobId);
      if (gj.status !== 'completed' || !gj.resultJson) throw new Error(gj.errorMessage || 'Gagal mendesain halaman utama');
      await api.post(`/api/projects/${project.id}/screens`, {
        slug: first.slug, title: first.title, description: first.description || '', htmlContent: gj.resultJson.trim(),
      });
      markStage('design', 'done');
      await sleep(600);
      nav(`/project/${project.id}`);
    } catch (e) {
      setStages((s) => s.map((x) => (x.status === 'run' ? { ...x, status: 'fail' } : x)));
      setError((e as Error).message);
    }
  };

  const q = questions[qi];
  const answeredCount = questions.filter((x) => (answers[x.id] || '').trim()).length;

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4" onClick={busy ? undefined : onClose}>
      <div className="kf-panel w-full max-w-2xl max-h-[92vh] overflow-y-auto p-6 kf-fade-in" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-1">
          <h2 className="text-lg font-bold">Project Baru</h2>
          <button className="kf-btn-ghost !p-1.5" onClick={onClose} disabled={busy}><X className="w-4 h-4" /></button>
        </div>
        <p className="text-xs text-ink-500 mb-4">
          {step === 'setup' && 'Langkah 1 dari 4 — tentukan platform & tech stack'}
          {step === 'quiz' && `Langkah 2 dari 4 — pertanyaan ${qi + 1}/${questions.length}`}
          {step === 'review' && 'Langkah 3 dari 4 — review PRD'}
          {step === 'build' && 'Langkah 4 dari 4 — membangun desain'}
        </p>

        {step === 'setup' && (
          <div className="space-y-4">
            <div className="flex gap-1 bg-surface-200 rounded-lg p-1">
              <button className={mode === 'quiz' ? 'kf-tab-active flex-1' : 'kf-tab flex-1'} onClick={() => setMode('quiz')}>
                <ListChecks className="w-4 h-4 inline mr-1.5" /> Kuesioner bertahap
              </button>
              <button className={mode === 'paste' ? 'kf-tab-active flex-1' : 'kf-tab flex-1'} onClick={() => setMode('paste')}>
                <FileText className="w-4 h-4 inline mr-1.5" /> PRD sudah ada
              </button>
            </div>

            <div>
              <label className="kf-label">Nama project</label>
              <input className="kf-input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Kasir Warung Kopi" />
            </div>

            <div>
              <label className="kf-label">Platform</label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {PLATFORMS.map((p) => (
                  <button key={p.id} onClick={() => setPlatform(p.id)}
                    className={`rounded-lg border px-2 py-2.5 text-xs font-medium transition-[border-color,background-color] duration-150 ${platform === p.id ? 'border-primary-500 bg-primary-50 text-primary-700' : 'border-surface-300 hover:border-primary-300'}`}>
                    {p.name}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="kf-label">Tech stack</label>
                <select className="kf-input" value={stack} onChange={(e) => setStack(e.target.value)}>
                  {STACKS.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
              <div>
                <label className="kf-label">Gaya visual</label>
                <select className="kf-input" value={stylePreset} onChange={(e) => setStylePreset(e.target.value)}>
                  {STYLE_PRESETS.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
            </div>

            {mode === 'quiz' ? (
              <div>
                <label className="kf-label">Ceritakan idenya singkat</label>
                <textarea className="kf-input min-h-24" value={idea} onChange={(e) => setIdea(e.target.value)} placeholder="Aplikasi kasir warung kopi, multi outlet, laporan harian, stok bahan…" />
              </div>
            ) : (
              <div className="space-y-2">
                <input ref={fileRef} type="file" accept=".md,.txt,.markdown" className="hidden"
                  onChange={async (e) => { const f = e.target.files?.[0]; if (f) setPrdText(await f.text()); }} />
                <button className="kf-btn-outline w-full justify-center" onClick={() => fileRef.current?.click()}>
                  <Upload className="w-4 h-4" /> Pilih file .md / .txt
                </button>
                <textarea className="kf-input font-mono text-xs min-h-40" value={prdText} onChange={(e) => setPrdText(e.target.value)} placeholder="# PRD …&#10;&#10;Paste isi PRD di sini" />
              </div>
            )}

            {error && <p className="text-sm text-red-600">{error}</p>}

            {mode === 'quiz' ? (
              <button className="kf-btn-primary w-full justify-center" disabled={busy} onClick={startQuiz}>
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowRight className="w-4 h-4" />}
                {busy ? 'Menyiapkan pertanyaan…' : 'Lanjut — buat pertanyaan PRD'}
              </button>
            ) : (
              <button className="kf-btn-primary w-full justify-center" disabled={!prdText.trim()} onClick={() => setStep('review')}>
                <ArrowRight className="w-4 h-4" /> Lanjut — review PRD
              </button>
            )}
          </div>
        )}

        {step === 'quiz' && q && (
          <div className="space-y-4">
            <div className="h-1.5 bg-surface-200 rounded-full overflow-hidden">
              <div className="h-full bg-primary-500 origin-left transition-transform duration-200 ease-out" style={{ transform: `scaleX(${(qi + 1) / questions.length})` }} />
            </div>
            <div>
              <p className="text-sm font-semibold mb-1">{qi + 1}. {q.question}</p>
              {q.hint && <p className="text-xs text-ink-600 mb-2">{q.hint}</p>}
              {q.suggestions?.length ? (
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {q.suggestions.map((s) => (
                    <button key={s} className="kf-badge bg-primary-100 text-primary-700 hover:bg-primary-200 cursor-pointer"
                      onClick={() => setAnswers((a) => ({ ...a, [q.id]: a[q.id] ? a[q.id] + ', ' + s : s }))}>+ {s}</button>
                  ))}
                </div>
              ) : null}
              {q.multiline ? (
                <textarea autoFocus className="kf-input min-h-24" value={answers[q.id] || ''} onChange={(e) => setAnswers((a) => ({ ...a, [q.id]: e.target.value }))} />
              ) : (
                <input autoFocus className="kf-input" value={answers[q.id] || ''} onChange={(e) => setAnswers((a) => ({ ...a, [q.id]: e.target.value }))} />
              )}
            </div>
            <p className="text-[11px] text-ink-400">{answeredCount}/{questions.length} terjawab — boleh dilewati</p>
            {error && <p className="text-sm text-red-600">{error}</p>}
            <div className="flex gap-2">
              <button className="kf-btn-outline" disabled={qi === 0} onClick={() => setQi(qi - 1)}><ArrowLeft className="w-4 h-4" /> Kembali</button>
              {qi < questions.length - 1 ? (
                <button className="kf-btn-primary flex-1 justify-center" onClick={() => setQi(qi + 1)}>Pertanyaan berikutnya <ArrowRight className="w-4 h-4" /></button>
              ) : (
                <button className="kf-btn-primary flex-1 justify-center" disabled={busy} onClick={generatePrd}>
                  {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                  {busy ? 'Menyusun PRD…' : 'Selesai — susun PRD'}
                </button>
              )}
            </div>
          </div>
        )}

        {step === 'review' && (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-1.5">
              <span className="kf-badge bg-surface-200 text-ink-600">{platformName}</span>
              <span className="kf-badge bg-surface-200 text-ink-600">{stackName}</span>
              <span className="kf-badge bg-surface-200 text-ink-600">{STYLE_PRESETS.find((s) => s.id === stylePreset)?.name || stylePreset}</span>
            </div>
            <textarea className="kf-input font-mono text-xs min-h-72" value={prdText} onChange={(e) => setPrdText(e.target.value)} />
            {error && <p className="text-sm text-red-600">{error}</p>}
            <div className="flex gap-2">
              <button className="kf-btn-outline" onClick={() => setStep(mode === 'quiz' ? 'quiz' : 'setup')}><ArrowLeft className="w-4 h-4" /> Kembali</button>
              <button className="kf-btn-primary flex-1 justify-center" onClick={buildProject}>
                <Sparkles className="w-4 h-4" /> Buat Desain Sekarang
              </button>
            </div>
            <p className="text-[11px] text-ink-400">PRD bisa diedit dulu. Setelah klik, struktur halaman dan desain halaman utama dibuat otomatis.</p>
          </div>
        )}

        {step === 'build' && (
          <div className="space-y-3 py-2">
            {stages.map((s) => (
              <div key={s.key} className="flex items-center gap-2.5 text-sm">
                {s.status === 'done' && <Check className="w-4 h-4 text-emerald-600" />}
                {s.status === 'run' && <Loader2 className="w-4 h-4 animate-spin text-primary-600" />}
                {s.status === 'wait' && <span className="w-4 h-4 rounded-full border border-surface-300" />}
                {s.status === 'fail' && <X className="w-4 h-4 text-red-600" />}
                <span className={s.status === 'wait' ? 'text-ink-400' : ''}>{s.label}</span>
              </div>
            ))}
            {error && (
              <div className="space-y-2">
                <p className="text-sm text-red-600">{error}</p>
                <button className="kf-btn-outline w-full justify-center" onClick={buildProject}>Coba lagi</button>
              </div>
            )}
            {!error && <p className="text-xs text-ink-400">Bisa 1–3 menit tergantung model. Jangan tutup jendela.</p>}
          </div>
        )}
      </div>
    </div>
  );
}

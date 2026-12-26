import { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { toast } from '../lib/toast';
import { parseAiJson, waitForJob } from '../lib/jobs';
import { useApp } from '../lib/store';
import { PLATFORMS, STACKS, STYLE_PRESETS } from '../../../shared/constants';
import {
  mapFrontendToTargetStack,
  presetToFullstackConfig,
  resolveBestPresetId,
} from '../../../shared/appPresets';
import type { FullstackStackConfig, ProjectType } from '../../../shared/types';
import { FONT_PAIRINGS } from '../../../shared/fonts';
import type { StarterTemplate } from '../lib/templates';
import FullstackStackPicker from './FullstackStackPicker';
import {
  X, Upload, FileText, ListChecks, Loader2, ArrowRight, ArrowLeft, Check, Sparkles,
  Globe, Smartphone, Laptop, Monitor, Palette, ChevronDown, ChevronUp, Image as ImageIcon,
  Layers, Rocket,
} from 'lucide-react';

interface Question {
  id: string;
  question: string;
  hint?: string;
  suggestions?: string[];
  multiline?: boolean;
}
interface PlanItem {
  slug: string;
  title: string;
  description?: string;
}
type Step = 'setup' | 'quiz' | 'review' | 'build';
type Stage = { key: string; label: string; status: 'wait' | 'run' | 'done' | 'fail' };

const STEP_LIST: { key: Step; label: string; num: number }[] = [
  { key: 'setup', label: 'Setup', num: 1 },
  { key: 'quiz', label: 'Kuesioner', num: 2 },
  { key: 'review', label: 'Review PRD', num: 3 },
  { key: 'build', label: 'Generate', num: 4 },
];

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function PlatformCardIcon({ id }: { id: string }) {
  if (id === 'mobile') return <Smartphone className="w-4 h-4" />;
  if (id === 'desktop') return <Laptop className="w-4 h-4" />;
  if (id === 'web') return <Monitor className="w-4 h-4" />;
  return <Globe className="w-4 h-4" />;
}

export default function PrdWizard({
  onClose,
  initialMode = 'quiz',
  initialTemplate = null,
}: {
  onClose: () => void;
  initialMode?: 'quiz' | 'paste';
  initialTemplate?: StarterTemplate | null;
}) {
  const nav = useNavigate();
  const fastMode = useApp((s) => s.fastMode);
  const [liveTokensCount, setLiveTokensCount] = useState(0);
  const [step, setStep] = useState<Step>(initialTemplate ? 'review' : 'setup');
  const [mode, setMode] = useState<'quiz' | 'paste'>(initialTemplate ? 'paste' : initialMode);
  const [name, setName] = useState(initialTemplate?.name || '');
  const [idea, setIdea] = useState(initialTemplate?.tagline || '');
  const [projectType, setProjectType] = useState<ProjectType>('uiux');
  const [platform, setPlatform] = useState<string>(initialTemplate?.platform || 'responsive');
  const [stack, setStack] = useState<string>(initialTemplate?.stack || 'html');
  const [fsConfig, setFsConfig] = useState<FullstackStackConfig>(() => presetToFullstackConfig('react-hono-pg'));
  const [stylePreset, setStylePreset] = useState(initialTemplate?.stylePreset || 'clean-saas');
  const [prdText, setPrdText] = useState(initialTemplate?.prdMarkdown || '');
  const [brandOpen, setBrandOpen] = useState(!!initialTemplate);
  const [brandColor, setBrandColor] = useState(initialTemplate?.primaryColor || '#4f46e5');
  const [fontPairId, setFontPairId] = useState(FONT_PAIRINGS[0].id);
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState('');

  const [questions, setQuestions] = useState<Question[]>([]);
  const [qi, setQi] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [stages, setStages] = useState<Stage[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const logoRef = useRef<HTMLInputElement>(null);
  const createdProjectIdRef = useRef<string | null>(null);
  const logoUploadedRef = useRef(false);

  useEffect(() => {
    if (!logoFile) {
      setLogoPreview('');
      return;
    }
    const url = URL.createObjectURL(logoFile);
    setLogoPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [logoFile]);

  const resolvedPresetId = resolveBestPresetId(fsConfig);
  const effectiveTargetStack = projectType === 'fullstack' ? mapFrontendToTargetStack(fsConfig.frontend) : stack;

  const platformName = PLATFORMS.find((p) => p.id === platform)?.name || platform;
  const stackName =
    projectType === 'fullstack'
      ? `${fsConfig.frontend} + ${fsConfig.backend} + ${fsConfig.database}`
      : STACKS.find((s) => s.id === stack)?.name || stack;
  const styleName = STYLE_PRESETS.find((s) => s.id === stylePreset)?.name || stylePreset;

  const buildStackContextLines = () => {
    if (projectType !== 'fullstack') {
      return `Tipe Project: Desain UI/UX\nPlatform: ${platformName}\nTech Stack UI/Export: ${stackName}\nGaya Visual: ${styleName}`;
    }
    return [
      'Tipe Project: Aplikasi Full-Stack (UI/UX + Database + Backend API + Auth)',
      `Platform: ${platformName}`,
      `Frontend Framework: ${fsConfig.frontend}`,
      `Backend / API Framework: ${fsConfig.backend}`,
      `Database & ORM: ${fsConfig.database} (${fsConfig.orm})`,
      `Strategi Autentikasi: ${fsConfig.authLabel}`,
      `Fitur Teknis Wajib: ${fsConfig.features.join(', ') || 'CRUD & Validasi Zod'}`,
      `Gaya Visual: ${styleName}`,
    ].join('\n');
  };

  const markStage = (key: string, status: Stage['status']) =>
    setStages((s) => s.map((x) => (x.key === key ? { ...x, status } : x)));

  const startQuiz = async () => {
    setError('');
    setBusy(true);
    try {
      const res = await api.post<{ jobId: string }>('/api/ai/start', {
        jobType: 'prd_questions',
        input: {
          initialContext: `Produk: ${name || '(tanpa nama)'}\n${buildStackContextLines()}\nIde: ${idea}`,
        },
      });
      const job = await waitForJob(res.jobId);
      if (job.status !== 'completed' || !job.resultJson) {
        throw new Error(job.errorMessage || 'AI gagal menyusun pertanyaan');
      }
      const qs: Question[] = (parseAiJson<{ questions?: Question[] }>(job.resultJson).questions || []).slice(0, 10);
      if (!qs.length) throw new Error('AI tidak menghasilkan pertanyaan');
      setQuestions(qs);
      setQi(0);
      setStep('quiz');
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  };

  const generatePrd = async () => {
    setError('');
    setBusy(true);
    try {
      const answered = questions.map((q) => `Q: ${q.question}\nA: ${answers[q.id] || '(tidak dijawab)'}`).join('\n\n');
      const res = await api.post<{ jobId: string }>('/api/ai/start', {
        jobType: 'prd_generate',
        input: {
          answers: `Produk: ${name || '(tanpa nama)'}\n${buildStackContextLines()}\n\n${answered}`,
          platform,
          stack: effectiveTargetStack,
        },
      });
      const job = await waitForJob(res.jobId);
      if (job.status !== 'completed' || !job.resultJson) {
        throw new Error(job.errorMessage || 'AI gagal membuat PRD');
      }
      const parsed = parseAiJson<{ prd_markdown?: string; style_preset?: string; primary_color?: string }>(job.resultJson);
      if (!parsed.prd_markdown) throw new Error('PRD kosong');
      setPrdText(parsed.prd_markdown);
      if (parsed.style_preset) setStylePreset(parsed.style_preset);
      if (parsed.primary_color && brandColor === '#4f46e5') setBrandColor(parsed.primary_color);
      setStep('review');
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  };

  const buildProject = async () => {
    if (!prdText.trim()) {
      setError('PRD masih kosong');
      return;
    }
    setError('');
    setStep('build');
    setStages([
      { key: 'save', label: 'Menyimpan project, brand tokens & logo', status: 'run' },
      { key: 'plan', label: 'Menyusun sitemap & struktur layar', status: 'wait' },
      { key: 'design', label: 'Mendesain halaman utama di live canvas', status: 'wait' },
    ]);
    try {
      const title = name.trim() || prdText.match(/^#\s+(.+)$/m)?.[1]?.trim().slice(0, 60) || 'Project Baru';
      const fontPair = FONT_PAIRINGS.find((f) => f.id === fontPairId) || FONT_PAIRINGS[0];
      const tokensPayload = JSON.stringify({
        '--color-primary': brandColor,
        '--font-pair': fontPair.id,
        '--font-heading': fontPair.heading,
        '--font-body': fontPair.body,
      });
      const fullstackPayload: FullstackStackConfig = { ...fsConfig, presetId: resolvedPresetId };
      let projectId = createdProjectIdRef.current;
      if (!projectId) {
        const project = await api.post<{ id: string }>('/api/projects', {
          name: title,
          description: idea.slice(0, 300),
          platform,
          targetStack: effectiveTargetStack,
          stylePreset,
          prdMarkdown: prdText,
          designTokensJson: tokensPayload,
          projectType,
          appStackPreset: resolvedPresetId,
          appConfigJson: projectType === 'fullstack' ? JSON.stringify(fullstackPayload) : '{}',
        });
        projectId = project.id;
        createdProjectIdRef.current = projectId;
      }
      if (logoFile && !logoUploadedRef.current) {
        const form = new FormData();
        form.append('file', logoFile);
        form.append('asset_type', 'brand_logo');
        form.append('label', 'Brand Logo');
        form.append('usage_note', 'Gunakan di navbar dan header utama');
        await api.upload(`/api/assets/${projectId}`, form);
        logoUploadedRef.current = true;
      }
      const project = { id: projectId };
      markStage('save', 'done');

      markStage('plan', 'run');
      setLiveTokensCount(0);
      const planJob = await api.post<{ jobId: string }>('/api/ai/start', {
        jobType: 'extract_plan',
        projectId: project.id,
        input: { fastMode },
      });
      const pj = await waitForJob(planJob.jobId, {
        onText: (txt) => setLiveTokensCount(Math.round(txt.length / 4)),
      });
      if (pj.status !== 'completed' || !pj.resultJson) {
        throw new Error(pj.errorMessage || 'Gagal menyusun struktur halaman');
      }
      const plan = parseAiJson<{ screens?: PlanItem[]; shared_layout?: string }>(pj.resultJson);
      const items = (plan.screens || []).filter((s) => s.slug && s.title);
      if (!items.length) throw new Error('AI tidak menghasilkan daftar halaman');
      await api.put(`/api/projects/${project.id}`, {
        sitemapJson: JSON.stringify(items),
        sharedLayout: plan.shared_layout || '',
      });
      markStage('plan', 'done');

      markStage('design', 'run');
      setLiveTokensCount(0);
      const first = items[0];
      const genJob = await api.post<{ jobId: string }>('/api/ai/start', {
        jobType: 'generate_screen',
        projectId: project.id,
        input: { slug: first.slug, plan: items, notes: first.description, fastMode },
      });
      const gj = await waitForJob(genJob.jobId, {
        onText: (txt) => setLiveTokensCount(Math.round(txt.length / 4)),
      });
      if (gj.status !== 'completed' || !gj.resultJson) {
        throw new Error(gj.errorMessage || 'Gagal mendesain halaman utama');
      }
      await api.post(`/api/projects/${project.id}/screens`, {
        slug: first.slug,
        title: first.title,
        description: first.description || '',
        htmlContent: gj.resultJson.trim(),
      });
      // Auto-generate sisa screen via batch (paralel) — user tidak perlu buka satu-satu
      await api
        .post(`/api/ai/batch/${project.id}/start`, { fastMode })
        .catch(() => toast.error('Gagal memulai pembuatan screen otomatis — buka screen lain secara manual'));
      markStage('design', 'done');
      await sleep(400);
      nav(`/project/${project.id}`);
    } catch (e) {
      setStages((s) => s.map((x) => (x.status === 'run' ? { ...x, status: 'fail' } : x)));
      setError((e as Error).message);
    }
  };

  const q = questions[qi];
  const answeredCount = questions.filter((x) => (answers[x.id] || '').trim()).length;
  const activeStepIdx = STEP_LIST.findIndex((s) => s.key === step);

  const buildRunning = step === 'build' && stages.some((s) => s.status === 'run');
  return (
    <div
      className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4"
      onClick={busy || buildRunning ? undefined : onClose}
    >
      <div
        className="kf-panel w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden kf-scale-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 pt-5 pb-4 border-b border-line bg-panel-subtle/40 shrink-0">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-lg font-bold text-fg">Buat Project Baru</h2>
              <p className="text-xs text-fg-muted mt-0.5">
                {step === 'setup' && 'Tentukan target platform, tech stack, brand kit, dan ide awal atau PRD.'}
                {step === 'quiz' && `Pertanyaan ${qi + 1} dari ${questions.length} untuk mempertajam kebutuhan`}
                {step === 'review' && 'Periksa dan sempurnakan dokumen PRD sebelum di-generate'}
                {step === 'build' && 'AI sedang menyusun sitemap dan halaman utama'}
              </p>
            </div>
            <button
              type="button"
              className="kf-btn-ghost !p-2"
              onClick={onClose}
              disabled={busy || buildRunning}
              aria-label="Tutup"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-4 gap-2">
            {STEP_LIST.map((s, idx) => {
              const skipped = mode === 'paste' && s.key === 'quiz';
              const done = idx < activeStepIdx && !skipped;
              const current = idx === activeStepIdx;
              return (
                <div key={s.key} className="flex items-center gap-2 min-w-0">
                  <span
                    className={`w-6 h-6 rounded-full text-[11px] font-bold flex items-center justify-center shrink-0 transition ${
                      done
                        ? 'bg-emerald-500 text-white'
                        : current
                          ? 'bg-primary-600 text-white ring-4 ring-primary-500/20'
                          : 'bg-panel-subtle border border-line text-fg-subtle'
                    }`}
                  >
                    {done ? <Check className="w-3.5 h-3.5" /> : s.num}
                  </span>
                  <span
                    className={`text-xs font-semibold truncate ${
                      current ? 'text-fg' : skipped ? 'text-fg-subtle line-through opacity-50' : 'text-fg-muted'
                    }`}
                  >
                    {s.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          {step === 'setup' && (
            <div className="space-y-5">
              <div className="kf-seg w-full">
                <button
                  type="button"
                  className={`flex-1 ${mode === 'quiz' ? 'kf-seg-item-active kf-seg-item' : 'kf-seg-item'}`}
                  onClick={() => setMode('quiz')}
                >
                  <ListChecks className="w-4 h-4" /> Kuesioner AI Bertahap
                </button>
                <button
                  type="button"
                  className={`flex-1 ${mode === 'paste' ? 'kf-seg-item-active kf-seg-item' : 'kf-seg-item'}`}
                  onClick={() => setMode('paste')}
                >
                  <FileText className="w-4 h-4" /> Paste / Upload PRD
                </button>
              </div>

              <div>
                <label className="kf-label">Jenis Project</label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setProjectType('uiux')}
                    className={`rounded-xl border p-3.5 text-left transition cursor-pointer flex items-start gap-3 ${
                      projectType === 'uiux'
                        ? 'border-primary-500 bg-primary-50/80 dark:bg-primary-500/10 ring-1 ring-primary-500/30'
                        : 'border-line bg-panel hover:border-line-strong'
                    }`}
                  >
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                        projectType === 'uiux'
                          ? 'bg-primary-600 text-white'
                          : 'bg-panel-subtle text-fg-muted border border-line'
                      }`}
                    >
                      <Layers className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-fg">Desain UI/UX Saja</div>
                      <p className="text-[11px] text-fg-muted mt-0.5 leading-relaxed">
                        Fokus wireframe, live canvas, prototype clickable, & export komponen UI.
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setProjectType('fullstack')}
                    className={`rounded-xl border p-3.5 text-left transition cursor-pointer flex items-start gap-3 ${
                      projectType === 'fullstack'
                        ? 'border-primary-500 bg-primary-50/80 dark:bg-primary-500/10 ring-1 ring-primary-500/30'
                        : 'border-line bg-panel hover:border-line-strong'
                    }`}
                  >
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                        projectType === 'fullstack'
                          ? 'bg-primary-600 text-white'
                          : 'bg-panel-subtle text-fg-muted border border-line'
                      }`}
                    >
                      <Rocket className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-fg">Aplikasi Full-Stack</div>
                      <p className="text-[11px] text-fg-muted mt-0.5 leading-relaxed">
                        UI/UX + arsitektur database, backend API, autentikasi, & export repo siap jalan.
                      </p>
                    </div>
                  </button>
                </div>
              </div>

              <div>
                <label className="kf-label">Nama Project</label>
                <input
                  className="kf-input"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Contoh: Kasir Warung Kopi, Portal Klinik Sehat"
                />
              </div>

              <div>
                <label className="kf-label">Platform Target</label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {PLATFORMS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setPlatform(p.id)}
                      className={`flex flex-col items-start gap-1.5 rounded-xl border p-3 text-left transition cursor-pointer ${
                        platform === p.id
                          ? 'border-primary-500 bg-primary-50 text-primary-700 dark:text-primary-400 ring-1 ring-primary-500/30'
                          : 'border-line bg-panel hover:border-line-strong text-fg-muted hover:text-fg'
                      }`}
                    >
                      <PlatformCardIcon id={p.id} />
                      <span className="text-xs font-semibold">{p.name}</span>
                    </button>
                  ))}
                </div>
              </div>

              {projectType === 'uiux' ? (
                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="kf-label">Tech Stack UI / Export</label>
                    <select className="kf-select" value={stack} onChange={(e) => setStack(e.target.value)}>
                      {STACKS.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="kf-label">Gaya Visual</label>
                    <select className="kf-select" value={stylePreset} onChange={(e) => setStylePreset(e.target.value)}>
                      {STYLE_PRESETS.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <FullstackStackPicker value={fsConfig} onChange={setFsConfig} />
                  <div>
                    <label className="kf-label">Gaya Visual UI</label>
                    <select className="kf-select text-xs" value={stylePreset} onChange={(e) => setStylePreset(e.target.value)}>
                      {STYLE_PRESETS.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              {/* Brand Kit Collapsible */}
              <div className="rounded-xl border border-line bg-panel-subtle/40 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setBrandOpen((v) => !v)}
                  className="w-full px-4 py-2.5 flex items-center justify-between text-xs font-bold text-fg hover:bg-panel-hover/50 transition cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2">
                    <Palette className="w-4 h-4 text-primary-500" />
                    Brand Kit (Opsional — Warna Utama & Logo)
                  </span>
                  {brandOpen ? <ChevronUp className="w-4 h-4 text-fg-muted" /> : <ChevronDown className="w-4 h-4 text-fg-muted" />}
                </button>
                {brandOpen && (
                  <div className="p-4 pt-2 border-t border-line grid sm:grid-cols-2 gap-4">
                    <div>
                      <label className="kf-label">Warna Brand (--color-primary)</label>
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          value={brandColor}
                          onChange={(e) => setBrandColor(e.target.value)}
                          className="h-9.5 w-11 rounded-xl border border-line-strong bg-panel p-1 cursor-pointer"
                        />
                        <input
                          className="kf-input font-mono text-xs"
                          value={brandColor}
                          onChange={(e) => setBrandColor(e.target.value)}
                        />
                      </div>
                    </div>
                    <div>
                      <label className="kf-label">Logo Brand</label>
                      <input
                        ref={logoRef}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => setLogoFile(e.target.files?.[0] || null)}
                      />
                      {logoPreview ? (
                        <div className="flex items-center gap-2 rounded-xl border border-line bg-panel px-2.5 py-1.5">
                          <img src={logoPreview} alt="Logo" className="w-7 h-7 rounded object-contain bg-panel-subtle" />
                          <span className="text-xs truncate flex-1">{logoFile?.name}</span>
                          <button type="button" className="p-1 text-fg-subtle hover:text-red-500" onClick={() => setLogoFile(null)}>
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => logoRef.current?.click()}
                          className="kf-btn-outline w-full !py-2 !text-xs"
                        >
                          <ImageIcon className="w-3.5 h-3.5" /> Pilih File Logo
                        </button>
                      )}
                    </div>
                    <div className="sm:col-span-2">
                      <label className="kf-label">Pasangan Font (Google Fonts)</label>
                      <select
                        className="kf-select text-xs"
                        value={fontPairId}
                        onChange={(e) => setFontPairId(e.target.value)}
                      >
                        {FONT_PAIRINGS.map((fp) => (
                          <option key={fp.id} value={fp.id}>
                            {fp.label} — {fp.vibe}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}
              </div>

              {mode === 'quiz' ? (
                <div>
                  <label className="kf-label">Ceritakan Ide Produk Anda</label>
                  <textarea
                    className="kf-input min-h-26 leading-relaxed"
                    value={idea}
                    onChange={(e) => setIdea(e.target.value)}
                    placeholder="Contoh: Aplikasi kasir warung kopi multi outlet dengan manajemen stok bahan baku, laporan penjualan harian, dan integrasi QRIS…"
                  />
                </div>
              ) : (
                <div className="space-y-2.5">
                  <input
                    ref={fileRef}
                    type="file"
                    accept=".md,.txt,.markdown"
                    className="hidden"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (f) {
                        try {
                          setPrdText(await f.text());
                        } catch (err) {
                          setError(`Gagal membaca file: ${(err as Error).message}`);
                        }
                      }
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => fileRef.current?.click()}
                    className="w-full rounded-xl border border-dashed border-line-strong bg-panel-subtle/50 hover:bg-panel-subtle hover:border-primary-500 py-4 px-4 flex flex-col items-center justify-center gap-1.5 text-center transition cursor-pointer"
                  >
                    <Upload className="w-5 h-5 text-primary-500" />
                    <span className="text-xs font-semibold text-fg">Pilih file .md atau .txt</span>
                    <span className="text-[11px] text-fg-subtle">Atau paste markdown PRD langsung di kolom bawah</span>
                  </button>
                  <textarea
                    className="kf-input font-mono text-xs min-h-40"
                    value={prdText}
                    onChange={(e) => setPrdText(e.target.value)}
                    placeholder="# Product Requirements Document&#10;&#10;Paste isi PRD Anda di sini..."
                  />
                </div>
              )}

              {error && (
                <div className="text-sm text-red-700 dark:text-red-300 bg-red-500/10 border border-red-500/25 rounded-xl px-3.5 py-2.5">
                  {error}
                </div>
              )}
            </div>
          )}

          {step === 'quiz' && q && (
            <div className="space-y-5">
              <div className="h-1.5 bg-panel-subtle rounded-full overflow-hidden">
                <div
                  className="h-full bg-primary-600 origin-left transition-transform duration-200"
                  style={{ transform: `scaleX(${(qi + 1) / questions.length})` }}
                />
              </div>

              <div>
                <p className="text-base font-bold text-fg mb-1.5">
                  {qi + 1}. {q.question}
                </p>
                {q.hint && <p className="text-xs text-fg-muted mb-3 leading-relaxed">{q.hint}</p>}

                {q.suggestions?.length ? (
                  <div className="flex flex-wrap gap-1.5 mb-3">
                    {q.suggestions.map((s) => {
                      const parts = (answers[q.id] || '')
                        .split(',')
                        .map((x) => x.trim())
                        .filter(Boolean);
                      const active = parts.includes(s);
                      return (
                        <button
                          key={s}
                          type="button"
                          onClick={() =>
                            setAnswers((a) => {
                              const curParts = (a[q.id] || '')
                                .split(',')
                                .map((x) => x.trim())
                                .filter(Boolean);
                              const next = curParts.includes(s)
                                ? curParts.filter((p) => p !== s)
                                : [...curParts, s];
                              return { ...a, [q.id]: next.join(', ') };
                            })
                          }
                          className={`kf-badge border transition cursor-pointer ${
                            active
                              ? 'bg-primary-600 text-white border-primary-600'
                              : 'bg-primary-50 text-primary-700 dark:text-primary-400 border-primary-200 hover:border-primary-400'
                          }`}
                        >
                          {active ? <Check className="w-3 h-3" /> : '+'} {s}
                        </button>
                      );
                    })}
                  </div>
                ) : null}

                {q.multiline ? (
                  <textarea
                    autoFocus
                    className="kf-input min-h-28"
                    value={answers[q.id] || ''}
                    onChange={(e) => setAnswers((a) => ({ ...a, [q.id]: e.target.value }))}
                    placeholder="Ketik jawaban Anda di sini..."
                  />
                ) : (
                  <input
                    autoFocus
                    className="kf-input"
                    value={answers[q.id] || ''}
                    onChange={(e) => setAnswers((a) => ({ ...a, [q.id]: e.target.value }))}
                    placeholder="Ketik jawaban Anda di sini..."
                  />
                )}
              </div>

              <div className="flex items-center justify-between text-xs text-fg-subtle">
                <span>
                  {answeredCount} dari {questions.length} terjawab — boleh dilewati jika opsional
                </span>
              </div>

              {error && (
                <div className="text-sm text-red-700 dark:text-red-300 bg-red-500/10 border border-red-500/25 rounded-xl px-3.5 py-2.5">
                  {error}
                </div>
              )}
            </div>
          )}

          {step === 'review' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={`kf-badge border ${
                      projectType === 'fullstack'
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                        : 'bg-panel-subtle text-fg-muted border-line'
                    }`}
                  >
                    {projectType === 'fullstack' ? 'Full-Stack App' : 'UI/UX Design'}
                  </span>
                  <span className="kf-badge bg-primary-50 text-primary-700 dark:text-primary-400 border border-primary-200">
                    {platformName}
                  </span>
                  <span className="kf-badge bg-panel-subtle text-fg-muted border border-line">{stackName}</span>
                  <span className="kf-badge bg-panel-subtle text-fg-muted border border-line">{styleName}</span>
                  <span className="kf-badge bg-panel-subtle text-fg-muted border border-line">
                    <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: brandColor }} />
                    {brandColor}
                  </span>
                  {logoFile && <span className="kf-badge bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">Logo: {logoFile.name}</span>}
                </div>
                <span className="text-[11px] font-mono text-fg-subtle tabular-nums">
                  {prdText.length.toLocaleString('id-ID')} karakter
                </span>
              </div>

              <textarea
                className="kf-input font-mono text-xs min-h-72 leading-relaxed"
                value={prdText}
                onChange={(e) => setPrdText(e.target.value)}
              />

              {error && (
                <div className="text-sm text-red-700 dark:text-red-300 bg-red-500/10 border border-red-500/25 rounded-xl px-3.5 py-2.5">
                  {error}
                </div>
              )}
              <p className="text-xs text-fg-muted">
                Anda dapat mengedit markdown PRD di atas. Setelah klik Generate, sitemap & layar utama langsung dibuat.
              </p>
            </div>
          )}

          {step === 'build' && (
            <div className="space-y-3 py-2">
              {stages.map((s) => (
                <div
                  key={s.key}
                  className={`flex items-center gap-3 rounded-xl border px-4 py-3 text-sm transition ${
                    s.status === 'run'
                      ? 'border-primary-400 bg-primary-50/70'
                      : s.status === 'done'
                        ? 'border-emerald-500/30 bg-emerald-500/10'
                        : s.status === 'fail'
                          ? 'border-red-500/30 bg-red-500/10'
                          : 'border-line bg-panel-subtle/40 opacity-60'
                  }`}
                >
                  {s.status === 'done' && <Check className="w-4 h-4 text-emerald-500 shrink-0" />}
                  {s.status === 'run' && <Loader2 className="w-4 h-4 animate-spin text-primary-600 shrink-0" />}
                  {s.status === 'wait' && <span className="w-4 h-4 rounded-full border-2 border-line-strong shrink-0" />}
                  {s.status === 'fail' && <X className="w-4 h-4 text-red-500 shrink-0" />}
                  <span className="font-medium text-fg flex-1">{s.label}</span>
                  {s.status === 'run' && liveTokensCount > 0 && (
                    <span className="text-xs font-mono text-primary-600 dark:text-primary-400 tabular-nums">
                      ~{liveTokensCount} tok
                    </span>
                  )}
                </div>
              ))}
              {error && (
                <div className="space-y-2 pt-2">
                  <div className="text-sm text-red-700 dark:text-red-300 bg-red-500/10 border border-red-500/25 rounded-xl px-3.5 py-2.5">
                    {error}
                  </div>
                  <button type="button" className="kf-btn-outline w-full" onClick={buildProject}>
                    Coba Lagi
                  </button>
                </div>
              )}
              {!error && (
                <p className="text-xs text-fg-muted text-center pt-2">
                  Proses ini biasanya memakan waktu 30–120 detik tergantung model AI. Mohon tetap di halaman ini.
                </p>
              )}
            </div>
          )}
        </div>

        {step !== 'build' && (
          <div className="px-6 py-4 border-t border-line bg-panel-subtle/40 flex items-center gap-2.5 shrink-0">
            {step === 'setup' && (
              mode === 'quiz' ? (
                <button type="button" className="kf-btn-primary w-full" disabled={busy} onClick={startQuiz}>
                  {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowRight className="w-4 h-4" />}
                  {busy ? 'Menyiapkan Pertanyaan AI…' : 'Lanjut — Buat Pertanyaan PRD'}
                </button>
              ) : (
                <button type="button" className="kf-btn-primary w-full" disabled={!prdText.trim()} onClick={() => setStep('review')}>
                  <ArrowRight className="w-4 h-4" /> Lanjut — Review PRD
                </button>
              )
            )}

            {step === 'quiz' && (
              <>
                <button
                  type="button"
                  className="kf-btn-outline"
                  disabled={qi === 0 || busy}
                  onClick={() => setQi(qi - 1)}
                >
                  <ArrowLeft className="w-4 h-4" /> Kembali
                </button>
                {qi < questions.length - 1 ? (
                  <button type="button" className="kf-btn-primary flex-1" onClick={() => setQi(qi + 1)}>
                    Pertanyaan Berikutnya <ArrowRight className="w-4 h-4" />
                  </button>
                ) : (
                  <button type="button" className="kf-btn-primary flex-1" disabled={busy} onClick={generatePrd}>
                    {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                    {busy ? 'Menyusun PRD…' : 'Selesai — Susun PRD'}
                  </button>
                )}
              </>
            )}

            {step === 'review' && (
              <>
                <button
                  type="button"
                  className="kf-btn-outline"
                  onClick={() => setStep(mode === 'quiz' ? 'quiz' : 'setup')}
                >
                  <ArrowLeft className="w-4 h-4" /> Kembali
                </button>
                <button type="button" className="kf-btn-primary flex-1" onClick={buildProject}>
                  <Sparkles className="w-4 h-4" /> Buat Project & Desain Sekarang
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

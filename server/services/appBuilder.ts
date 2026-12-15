import crypto from 'node:crypto';
import { eq } from 'drizzle-orm';
import { db, nowMs } from '../db/index.js';
import { aiJobs, projects } from '../db/schema.js';
import type { AppPresetId, AppSpec, CompiledFile, JobType } from '../../shared/types.js';
import { getAppPreset, isAppPresetId } from '../../shared/appPresets.js';
import { getRouterConfig } from './settingsService.js';
import { composeSystemPrompt, pickModelForJob } from './skillEngine.js';
import { runChatWithContinue } from './jobRunner.js';
import {
  APP_API_PROMPT,
  APP_CLIENT_PROMPT,
  APP_DB_PROMPT,
  APP_INFRA_PROMPT,
  extractJson,
} from './aiPrompts.js';
import { buildSpecContext, readProjectSpec, screensDigestForSpec, specDigest } from './appSpec.js';

const STEPS = ['db', 'api', 'client', 'infra'] as const;
type StepKey = (typeof STEPS)[number];

const STEP_TITLE: Record<StepKey, string> = {
  db: 'Skema database',
  api: 'Backend & API',
  client: 'Frontend ter-wire',
  infra: 'Manifest & deployment',
};

const JOB_FOR_STEP: Record<StepKey, JobType> = {
  db: 'gen_app_db',
  api: 'gen_app_api',
  client: 'gen_app_client',
  infra: 'gen_app_infra',
};

const MAX_FILES = 140;
const MAX_TOTAL_CHARS = 1_600_000;

export interface AppBuildStep {
  key: StepKey;
  title: string;
  status: 'pending' | 'running' | 'done' | 'failed';
  fileCount: number;
  error?: string;
}

export interface AppBuildState {
  projectId: string;
  presetId: AppPresetId;
  status: 'running' | 'completed' | 'failed' | 'cancelled';
  currentStep: string;
  steps: AppBuildStep[];
  fileCount: number;
  conflicts: string[];
  warnings: string[];
  jobId?: string;
  error?: string;
  updatedAt: number;
}

interface BuildRuntime {
  state: AppBuildState;
  files: Map<string, string>;
}

const builds = new Map<string, BuildRuntime>();
const controllers = new Map<string, AbortController>();

export function getAppBuild(projectId: string): AppBuildState | null {
  return builds.get(projectId)?.state || null;
}

export function cancelAppBuild(projectId: string): boolean {
  const ctrl = controllers.get(projectId);
  const runtime = builds.get(projectId);
  if (ctrl) {
    ctrl.abort();
    if (runtime) {
      runtime.state.status = 'cancelled';
      runtime.state.currentStep = 'Dibatalkan';
      runtime.state.updatedAt = nowMs();
    }
    return true;
  }
  return false;
}

export function startAppBuild(projectId: string, presetId?: string): AppBuildState {
  const existing = builds.get(projectId);
  if (existing?.state.status === 'running') return existing.state;

  const project = db.select().from(projects).where(eq(projects.id, projectId)).get();
  if (!project) throw new Error('Project tidak ditemukan');

  const preset: AppPresetId = isAppPresetId(presetId)
    ? (presetId as AppPresetId)
    : isAppPresetId(project.appStackPreset)
      ? (project.appStackPreset as AppPresetId)
      : 'react-hono-pg';

  const state: AppBuildState = {
    projectId,
    presetId: preset,
    status: 'running',
    currentStep: 'Menyiapkan…',
    steps: STEPS.map((key) => ({ key, title: STEP_TITLE[key], status: 'pending', fileCount: 0 })),
    fileCount: 0,
    conflicts: [],
    warnings: [],
    updatedAt: nowMs(),
  };
  const runtime: BuildRuntime = { state, files: new Map() };
  builds.set(projectId, runtime);

  const ctrl = new AbortController();
  controllers.set(projectId, ctrl);
  db.update(projects)
    .set({ appStackPreset: preset, updatedAt: nowMs() })
    .where(eq(projects.id, projectId))
    .run();

  queueMicrotask(() => runAppBuild(runtime, preset, ctrl.signal));
  return state;
}

function safePath(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\/+/, '');
  if (!cleaned || cleaned.length > 220) return null;
  if (cleaned.includes('..') || cleaned.includes('\0')) return null;
  if (!/^[a-zA-Z0-9._@/-]+$/.test(cleaned)) return null;
  return cleaned;
}

function parseFiles(raw: unknown): { files: CompiledFile[]; dropped: number } {
  const list = Array.isArray(raw) ? raw : [];
  const files: CompiledFile[] = [];
  let dropped = 0;
  for (const item of list) {
    if (!item || typeof item !== 'object') {
      dropped++;
      continue;
    }
    const entry = item as Record<string, unknown>;
    const filePath = safePath(entry.path ?? entry.file ?? entry.name);
    const content = typeof entry.content === 'string' ? entry.content : '';
    if (!filePath || !content.trim()) {
      dropped++;
      continue;
    }
    files.push({ path: filePath, content });
  }
  return { files, dropped };
}

function mergeFiles(runtime: BuildRuntime, files: CompiledFile[]): void {
  for (const file of files) {
    if (runtime.files.size >= MAX_FILES) {
      runtime.state.warnings.push(`Batas ${MAX_FILES} file tercapai, sisanya dilewati`);
      break;
    }
    if (runtime.files.has(file.path)) {
      runtime.state.conflicts.push(file.path);
    }
    runtime.files.set(file.path, file.content);
  }
}

const LOCKFILES = ['package-lock.json', 'pnpm-lock.yaml', 'yarn.lock', 'bun.lockb', 'Cargo.lock'];

function envVarsUsed(files: Iterable<[string, string]>): Set<string> {
  const used = new Set<string>();
  for (const [filePath, content] of files) {
    if (!/\.(ts|tsx|js|jsx|mjs|cjs)$/.test(filePath)) continue;
    for (const m of content.matchAll(/process\.env\.([A-Z][A-Z0-9_]+)/g)) used.add(m[1]);
  }
  return used;
}

function endpointCoverage(files: Map<string, string>, endpoints: AppSpec['endpoints']): string[] {
  const corpus = [...files.entries()]
    .filter(([p]) => /^(server|api|app\/api|supabase\/functions)\//.test(p))
    .map(([, c]) => c)
    .join('\n');
  if (!corpus) return [];
  const missing: string[] = [];
  for (const ep of endpoints) {
    const literal = ep.path.split(':')[0].replace(/\/$/, '');
    if (!literal) continue;
    if (!corpus.includes(literal)) missing.push(`${ep.method} ${ep.path}`);
  }
  return missing;
}

function validateFiles(runtime: BuildRuntime, presetId: AppPresetId, spec: AppSpec): void {
  const preset = getAppPreset(presetId);
  const paths = new Set(runtime.files.keys());
  const bodies = [...runtime.files.entries()];
  const warn = (msg: string) => {
    if (runtime.state.warnings.length < 60) runtime.state.warnings.push(msg);
  };

  const totalChars = bodies.reduce((sum, [, c]) => sum + c.length, 0);
  if (totalChars > MAX_TOTAL_CHARS) {
    warn(`Ukuran total ${totalChars} karakter melebihi batas aman ZIP`);
  }
  for (const required of preset.requiredFiles) {
    if (!paths.has(required)) warn(`File wajib belum ada: ${required}`);
  }
  const pkg = runtime.files.get('package.json');
  if (pkg) {
    try {
      const parsed = JSON.parse(pkg) as Record<string, unknown>;
      if (!parsed.dependencies && !parsed.devDependencies) {
        warn('package.json tanpa dependencies');
      }
    } catch {
      warn('package.json bukan JSON valid');
    }
  }

  // Env parity: every process.env.X read must be documented in .env.example.
  const envExample = runtime.files.get('.env.example');
  if (!envExample) {
    warn('.env.example belum ada');
  } else {
    const documented = new Set(
      [...envExample.matchAll(/^\s*([A-Z][A-Z0-9_]*)\s*=/gm)].map((m) => m[1]),
    );
    const undocumented = [...envVarsUsed(bodies)].filter((v) => !documented.has(v)).sort();
    if (undocumented.length) {
      warn(`Variabel dipakai kode tapi tidak ada di .env.example: ${undocumented.slice(0, 8).join(', ')}`);
    }
  }

  // Endpoint coverage: spec endpoints must appear in the API layer.
  const missingEndpoints = endpointCoverage(runtime.files, spec.endpoints);
  if (missingEndpoints.length) {
    warn(
      `${missingEndpoints.length} endpoint spec tidak ditemukan di kode API: ${missingEndpoints.slice(0, 5).join(', ')}`,
    );
  }

  // Output hygiene: lockfiles, placeholders, inlined binaries.
  for (const lock of LOCKFILES) {
    if (paths.has(lock)) warn(`Lockfile tidak boleh ikut di ZIP: ${lock}`);
  }
  const placeholders = bodies.filter(([p, c]) => /\.(ts|tsx|js|jsx|mjs|cjs)$/.test(p) && /\b(TODO|FIXME)\b/.test(c)).map(([p]) => p);
  if (placeholders.length) {
    warn(`File mengandung TODO/FIXME: ${placeholders.slice(0, 5).join(', ')}`);
  }
  const inlined = bodies.find(([, c]) => /data:[\w/+.-]+;base64,[A-Za-z0-9+/]{2000,}/.test(c));
  if (inlined) warn(`Data binary/base64 besar di ${inlined[0]}`);

  const secrets = bodies.find(([, content]) =>
    /(sk-[a-z0-9]{16,}|AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY-----)/i.test(content),
  );
  if (secrets) warn(`Kemungkinan kredensial ter-hardcode di ${secrets[0]}`);
}

async function runAppBuild(runtime: BuildRuntime, presetId: AppPresetId, signal: AbortSignal): Promise<void> {
  const { state } = runtime;
  const projectId = state.projectId;
  const preset = getAppPreset(presetId);
  const cfg = getRouterConfig();
  const maxTokens = Math.max(24576, cfg.maxTokens);
  let promptTokens = 0;
  let completionTokens = 0;

  try {
    const spec = readProjectSpec(projectId);
    if (!spec) throw new Error('Spec aplikasi belum ada. Jalankan analisis aplikasi (extract_app_spec) dulu.');

    const project = db.select().from(projects).where(eq(projects.id, projectId)).get();
    const ctx = buildSpecContext(projectId);
    const presetBlock = [
      `frontend: ${preset.frontend}`,
      `backend: ${preset.backend}`,
      `database: ${preset.database}`,
      `orm: ${preset.orm}`,
      `auth: ${preset.auth}`,
      `structure: ${preset.conventions}`,
    ].join('\n');

    for (const step of state.steps) {
      if (signal.aborted) break;
      step.status = 'running';
      state.currentStep = STEP_TITLE[step.key];
      state.updatedAt = nowMs();

      const jobType = JOB_FOR_STEP[step.key];
      const ownership = preset.ownership[step.key].join(', ');
      const existingPaths = [...runtime.files.keys()].sort().join('\n') || '(none yet)';

      let userPrompt = '';
      if (step.key === 'db') {
        userPrompt = APP_DB_PROMPT({
          presetId,
          presetBlock,
          ownership,
          spec: specDigest(spec, 6000),
          projectName: project?.name || spec.appName,
        });
      } else if (step.key === 'api') {
        const dbFiles = [...runtime.files.keys()].filter((p) => p.startsWith('db/')).join('\n') || '(none)';
        userPrompt = APP_API_PROMPT({
          presetId,
          presetBlock,
          ownership,
          spec: specDigest(spec, 6000),
          dbFiles,
          projectName: project?.name || spec.appName,
        });
      } else if (step.key === 'client') {
        userPrompt = APP_CLIENT_PROMPT({
          presetId,
          presetBlock,
          ownership,
          spec: specDigest(spec, 6000),
          screens: ctx ? screensDigestForSpec(ctx) : '(no screens)',
          tokensJson: project?.designTokensJson || '{}',
          projectName: project?.name || spec.appName,
        });
      } else {
        userPrompt = APP_INFRA_PROMPT({
          presetId,
          presetBlock,
          ownership,
          spec: specDigest(spec, 2600),
          fileList: existingPaths.slice(0, 5000),
          projectName: project?.name || spec.appName,
        });
      }

      const system = composeSystemPrompt(jobType, projectId);
      const { clean, result } = await runChatWithContinue(cfg, {
        model: pickModelForJob(jobType, cfg),
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: userPrompt },
        ],
        responseJson: true,
        maxTokens,
        signal,
      });
      promptTokens += result.promptTokens;
      completionTokens += result.completionTokens;

      let parsed: { files?: unknown } = {};
      try {
        parsed = extractJson<{ files?: unknown }>(clean);
      } catch {
        throw new Error(`Output ${STEP_TITLE[step.key]} bukan JSON valid (kemungkinan terpotong). Coba lagi.`);
      }
      const { files, dropped } = parseFiles(parsed.files);
      if (dropped > 0) state.warnings.push(`${STEP_TITLE[step.key]}: ${dropped} file tidak valid dilewati`);
      if (!files.length) throw new Error(`Tidak ada file yang dihasilkan untuk ${STEP_TITLE[step.key]}`);

      mergeFiles(runtime, files);
      step.fileCount = files.length;
      step.status = 'done';
      state.fileCount = runtime.files.size;
      state.updatedAt = nowMs();
    }

    if (signal.aborted) {
      state.status = 'cancelled';
      state.currentStep = 'Dibatalkan';
      state.updatedAt = nowMs();
      return;
    }

    validateFiles(runtime, presetId, spec);
    const compiled: CompiledFile[] = [...runtime.files.entries()].map(([filePath, content]) => ({
      path: filePath,
      content,
    }));

    const jobId = crypto.randomUUID();
    const payload = {
      preset: presetId,
      spec,
      files: compiled,
      conflicts: [...new Set(state.conflicts)],
      warnings: [...new Set(state.warnings)],
      fileCount: compiled.length,
    };
    db.insert(aiJobs)
      .values({
        id: jobId,
        projectId,
        jobType: 'build_app',
        status: 'completed',
        streamBuffer: '',
        resultJson: JSON.stringify(payload),
        promptTokens,
        completionTokens,
        modelUsed: 'app-builder',
        createdAt: nowMs(),
        updatedAt: nowMs(),
      })
      .run();

    state.jobId = jobId;
    state.conflicts = payload.conflicts;
    state.warnings = payload.warnings;
    state.status = 'completed';
    state.currentStep = `Selesai — ${compiled.length} file`;
    state.updatedAt = nowMs();
  } catch (err) {
    const running = state.steps.find((s) => s.status === 'running');
    if (running) {
      running.status = 'failed';
      running.error = String((err as Error)?.message || err).slice(0, 400);
    }
    state.status = signal.aborted ? 'cancelled' : 'failed';
    state.error = signal.aborted ? 'Dibatalkan' : String((err as Error)?.message || err).slice(0, 600);
    state.currentStep = state.status === 'cancelled' ? 'Dibatalkan' : 'Gagal';
    state.updatedAt = nowMs();
  } finally {
    controllers.delete(projectId);
  }
}

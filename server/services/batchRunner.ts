import crypto from 'node:crypto';
import { asc, eq } from 'drizzle-orm';
import { db, nowMs } from '../db/index.js';
import { projects, screens } from '../db/schema.js';
import type { ScreenPlanItem } from '../../shared/types.js';
import { getRouterConfig } from './settingsService.js';
import { composeSystemPrompt, ensureProjectDna, pickModelForJob } from './skillEngine.js';
import { runChatWithContinue } from './jobRunner.js';
import { sanitizeAiHtml } from './htmlDom.js';
import { assetManifestFor, EXTRACT_PLAN_PROMPT, extractJson, GENERATE_SCREEN_PROMPT } from './aiPrompts.js';

export interface BatchOptions {
  fastMode?: boolean;
  concurrency?: number;
}

export interface BatchStep {
  slug: string;
  title: string;
  status: 'pending' | 'running' | 'done' | 'failed';
  error?: string;
}

export interface BatchState {
  projectId: string;
  status: 'running' | 'completed' | 'failed' | 'cancelled';
  phase: 'plan' | 'design' | 'done';
  total: number;
  completed: number;
  currentTitle: string;
  error?: string;
  steps: BatchStep[];
  updatedAt: number;
}

const batches = new Map<string, BatchState>();
const controllers = new Map<string, AbortController>();

export function getBatch(projectId: string): BatchState | null {
  return batches.get(projectId) || null;
}

export function cancelBatch(projectId: string): boolean {
  const ctrl = controllers.get(projectId);
  const st = batches.get(projectId);
  if (ctrl) {
    ctrl.abort();
    if (st) {
      st.status = 'cancelled';
      st.currentTitle = 'Dibatalkan';
      st.updatedAt = nowMs();
    }
    return true;
  }
  return false;
}

export function startBatch(projectId: string, opts?: BatchOptions): BatchState {
  const existing = batches.get(projectId);
  if (existing && existing.status === 'running') return existing;

  const ctrl = new AbortController();
  controllers.set(projectId, ctrl);
  const fastMode = Boolean(opts?.fastMode);
  const concurrency = Math.max(1, Math.min(4, Math.floor(opts?.concurrency ?? 3)));

  const state: BatchState = {
    projectId,
    status: 'running',
    phase: 'plan',
    total: 0,
    completed: 0,
    currentTitle: 'Menyiapkan antrian…',
    steps: [],
    updatedAt: nowMs(),
  };
  batches.set(projectId, state);

  queueMicrotask(() => runBatch(projectId, state, ctrl.signal, fastMode, concurrency));
  return state;
}

async function runBatch(
  projectId: string,
  state: BatchState,
  signal: AbortSignal,
  fastMode: boolean,
  concurrency: number,
) {
  try {
    let project = db.select().from(projects).where(eq(projects.id, projectId)).get();
    if (!project) throw new Error('Project tidak ditemukan');

    const cfg = getRouterConfig();
    let plan: ScreenPlanItem[] = [];
    try {
      plan = JSON.parse(project.sitemapJson || '[]') as ScreenPlanItem[];
    } catch {
      plan = [];
    }

    if (!plan.length) {
      if (!project.prdMarkdown?.trim()) throw new Error('PRD masih kosong');
      state.phase = 'plan';
      state.currentTitle = 'Menyusun sitemap dari PRD…';
      state.updatedAt = nowMs();

      const sys = composeSystemPrompt('extract_plan', projectId);
      const { clean } = await runChatWithContinue(cfg, {
        model: pickModelForJob('extract_plan', cfg),
        messages: [
          { role: 'system', content: sys },
          { role: 'user', content: EXTRACT_PLAN_PROMPT(project.prdMarkdown, project.platform, project.targetStack) },
        ],
        responseJson: true,
        signal,
      });

      const parsed = extractJson<{ screens?: ScreenPlanItem[]; shared_layout?: string }>(clean);
      plan = (parsed.screens || []).filter((s) => s.slug && s.title);
      if (!plan.length) throw new Error('AI tidak menghasilkan daftar halaman');

      db.update(projects)
        .set({
          sitemapJson: JSON.stringify(plan),
          sharedLayout: parsed.shared_layout || project.sharedLayout,
          updatedAt: nowMs(),
        })
        .where(eq(projects.id, projectId))
        .run();
    }

    const existingRows = db
      .select()
      .from(screens)
      .where(eq(screens.projectId, projectId))
      .orderBy(asc(screens.orderIndex))
      .all();
    const bySlug = new Map(existingRows.map((s) => [s.slug, s]));

    state.phase = 'design';
    state.steps = plan.map((p) => {
      const cur = bySlug.get(p.slug);
      return {
        slug: p.slug,
        title: p.title,
        status: cur?.htmlContent?.trim() ? 'done' : 'pending',
      };
    });
    state.total = state.steps.length;
    state.completed = state.steps.filter((s) => s.status === 'done').length;
    state.updatedAt = nowMs();

    const manifest = assetManifestFor(projectId);
    const maxTokens = Math.max(12288, cfg.maxTokens);
    let anyFailed = false;

    const refreshCurrentTitle = () => {
      const running = state.steps.filter((s) => s.status === 'running').map((s) => s.title);
      if (running.length > 1) {
        state.currentTitle = `${running.slice(0, 3).join(', ')} (${running.length} paralel)`;
      } else if (running.length === 1) {
        state.currentTitle = `${state.completed + 1}/${plan.length}: ${running[0]}`;
      }
      state.updatedAt = nowMs();
    };

    const buildOneScreen = async (idx: number) => {
      if (signal.aborted) return;
      const item = plan[idx];
      const step = state.steps[idx];
      if (!item || !step || step.status === 'done') return;

      step.status = 'running';
      refreshCurrentTitle();

      try {
        const latestProj = db.select().from(projects).where(eq(projects.id, projectId)).get()!;
        const sys = composeSystemPrompt('generate_screen', projectId, undefined, {
          assetManifest: manifest,
          fastMode,
        });
        const prompt = GENERATE_SCREEN_PROMPT(
          latestProj.name,
          latestProj.description || '',
          latestProj.targetStack,
          latestProj.stylePreset,
          latestProj.prdMarkdown,
          plan,
          item,
          item.description,
          latestProj.sharedLayout,
          fastMode,
        );

        const { clean: rawHtml } = await runChatWithContinue(cfg, {
          model: pickModelForJob('generate_screen', cfg),
          messages: [
            { role: 'system', content: sys },
            { role: 'user', content: prompt },
          ],
          maxTokens,
          signal,
        });
        const clean = sanitizeAiHtml(rawHtml);

        const cur = db
          .select()
          .from(screens)
          .where(eq(screens.projectId, projectId))
          .all()
          .find((s) => s.slug === item.slug);

        if (cur) {
          db.update(screens)
            .set({ htmlContent: clean, updatedAt: nowMs() })
            .where(eq(screens.id, cur.id))
            .run();
        } else {
          db.insert(screens)
            .values({
              id: crypto.randomUUID(),
              projectId,
              slug: item.slug,
              title: item.title,
              description: item.description || null,
              orderIndex: idx,
              htmlContent: clean,
              createdAt: nowMs(),
              updatedAt: nowMs(),
            })
            .run();
        }

        ensureProjectDna(projectId);
        step.status = 'done';
        state.completed = state.steps.filter((s) => s.status === 'done').length;
      } catch (err) {
        if (signal.aborted) return;
        anyFailed = true;
        step.status = 'failed';
        step.error = String((err as Error)?.message || err).slice(0, 300);
        state.error = step.error;
      }
      refreshCurrentTitle();
    };

    const pendingIndices = state.steps
      .map((s, i) => (s.status === 'pending' ? i : -1))
      .filter((i) => i >= 0);

    // Stage 1: Build anchor screen sequentially when Project DNA is not yet extracted
    project = db.select().from(projects).where(eq(projects.id, projectId)).get()!;
    if (pendingIndices.length > 0 && !project.projectDnaHtml?.trim() && !signal.aborted) {
      const anchorIdx = pendingIndices.shift()!;
      await buildOneScreen(anchorIdx);
    }

    // Stage 2: Build remaining screens concurrently (worker pool)
    if (pendingIndices.length > 0 && !signal.aborted) {
      let cursor = 0;
      const workerCount = Math.min(concurrency, pendingIndices.length);
      const workers = Array.from({ length: workerCount }, async () => {
        while (!signal.aborted) {
          const pos = cursor++;
          if (pos >= pendingIndices.length) break;
          await buildOneScreen(pendingIndices[pos]);
        }
      });
      await Promise.all(workers);
    }

    if (signal.aborted) {
      state.status = 'cancelled';
      state.currentTitle = 'Dibatalkan';
    } else {
      state.phase = 'done';
      state.status = anyFailed ? 'failed' : 'completed';
      state.currentTitle = anyFailed ? 'Sebagian halaman gagal dibuat' : 'Semua halaman selesai';
    }
    state.updatedAt = nowMs();
  } catch (err) {
    state.status = signal.aborted ? 'cancelled' : 'failed';
    state.error = signal.aborted ? 'Cancelled' : String((err as Error)?.message || err).slice(0, 500);
    state.currentTitle = state.status === 'cancelled' ? 'Dibatalkan' : 'Gagal';
    state.updatedAt = nowMs();
  } finally {
    controllers.delete(projectId);
  }
}

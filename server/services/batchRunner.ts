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

export function startBatch(projectId: string): BatchState {
  const existing = batches.get(projectId);
  if (existing && existing.status === 'running') return existing;

  const ctrl = new AbortController();
  controllers.set(projectId, ctrl);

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

  queueMicrotask(() => runBatch(projectId, state, ctrl.signal));
  return state;
}

async function runBatch(projectId: string, state: BatchState, signal: AbortSignal) {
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
    const maxTokens = Math.max(32768, cfg.maxTokens);
    let anyFailed = false;

    for (let i = 0; i < plan.length; i++) {
      if (signal.aborted) break;
      const item = plan[i];
      const step = state.steps[i];
      if (step.status === 'done') continue;

      step.status = 'running';
      state.currentTitle = `${i + 1}/${plan.length}: ${item.title}`;
      state.updatedAt = nowMs();

      try {
        project = db.select().from(projects).where(eq(projects.id, projectId)).get()!;
        const sys = composeSystemPrompt('generate_screen', projectId, undefined, { assetManifest: manifest });
        const prompt = GENERATE_SCREEN_PROMPT(
          project.name,
          project.description || '',
          project.targetStack,
          project.stylePreset,
          project.prdMarkdown,
          plan,
          item,
          item.description,
          project.sharedLayout,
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
          const count = db.select().from(screens).where(eq(screens.projectId, projectId)).all().length;
          db.insert(screens)
            .values({
              id: crypto.randomUUID(),
              projectId,
              slug: item.slug,
              title: item.title,
              description: item.description || null,
              orderIndex: count,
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
        if (signal.aborted) break;
        anyFailed = true;
        step.status = 'failed';
        step.error = String((err as Error)?.message || err).slice(0, 300);
        state.error = step.error;
      }
      state.updatedAt = nowMs();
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

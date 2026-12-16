import { Hono } from 'hono';
import {
  getRouterConfig,
  saveRouterConfig,
  getPricingConfig,
  savePricingConfig,
  maskApiKey,
  getMcpTokenInfo,
  rotateMcpToken,
  revokeMcpToken,
  type ModelPricingConfig,
} from '../services/settingsService.js';
import { fetchModels, chatWithFallback, RouterError } from '../services/routerClient.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { db, sqlite } from '../db/index.js';
import { projects } from '../db/schema.js';
import type { RouterConfig } from '../../shared/types.js';
import { JOB_MODEL_ROLES } from '../../shared/constants.js';
import { getDbMaintenanceStats, pruneOldJobs } from '../services/bootstrap.js';

export const settingsRoutes = new Hono();
settingsRoutes.use('*', requireAuth);

settingsRoutes.get('/router', (c) => {
  const cfg = getRouterConfig();
  return c.json({ ...cfg, apiKey: maskApiKey(cfg.apiKey), hasApiKey: !!cfg.apiKey });
});

settingsRoutes.put('/router', requireRole('admin'), async (c) => {
  const body = await c.req.json<Partial<RouterConfig>>().catch(() => null);
  if (!body) return c.json({ error: 'Invalid body' }, 400);
  const current = getRouterConfig();
  if (!body.apiKey) body.apiKey = current.apiKey;
  for (const role of JOB_MODEL_ROLES) {
    if (typeof (body as Record<string, unknown>)[role] !== 'string') return c.json({ error: `Missing ${role}` }, 400);
  }
  if (typeof body.maxTokens !== 'number' || body.maxTokens < 256 || body.maxTokens > 65536) {
    return c.json({ error: 'maxTokens 256–65536' }, 400);
  }
  if (typeof body.temperature !== 'number' || body.temperature < 0 || body.temperature > 2) {
    return c.json({ error: 'temperature 0–2' }, 400);
  }
  try {
    new URL(body.baseUrl!);
  } catch {
    return c.json({ error: 'Invalid baseUrl' }, 400);
  }
  saveRouterConfig(body);
  return c.json({ ok: true });
});

settingsRoutes.post('/router/test', requireRole('admin'), async (c) => {
  const body = await c.req.json<{ model?: string }>().catch(() => ({ model: undefined }));
  const cfg = getRouterConfig();
  try {
    const models = await fetchModels(cfg);
    const model = body.model || cfg.designerModel || models[0];
    if (!model) return c.json({ ok: false, models, error: 'No models available on router' });
    const result = await chatWithFallback(cfg, {
      model,
      messages: [{ role: 'user', content: 'Reply with exactly: KANVASFORGE_OK' }],
      maxTokens: 20,
      temperature: 0,
    });
    return c.json({ ok: true, models, modelUsed: result.modelUsed, sample: result.content.slice(0, 100) });
  } catch (err) {
    const status = err instanceof RouterError ? err.status : 0;
    return c.json({ ok: false, error: String((err as Error).message || err) }, status === 0 ? 200 : 200);
  }
});

settingsRoutes.get('/pricing', (c) => {
  return c.json(getPricingConfig());
});

settingsRoutes.put('/pricing', requireRole('admin'), async (c) => {
  const body = await c.req.json<Partial<ModelPricingConfig>>().catch(() => null);
  if (!body?.default || typeof body.default.inputPer1M !== 'number' || typeof body.default.outputPer1M !== 'number') {
    return c.json({ error: 'Invalid pricing config' }, 400);
  }
  const next: ModelPricingConfig = {
    default: {
      inputPer1M: Math.max(0, body.default.inputPer1M),
      outputPer1M: Math.max(0, body.default.outputPer1M),
    },
    models: body.models && typeof body.models === 'object' ? body.models : {},
  };
  savePricingConfig(next);
  return c.json({ ok: true, pricing: next });
});

settingsRoutes.get('/usage', (c) => {
  const pricing = getPricingConfig();
  const calcCost = (model: string | null, pTok: number, cTok: number) => {
    const rate = (model && pricing.models[model]) || pricing.default;
    return (pTok / 1_000_000) * rate.inputPer1M + (cTok / 1_000_000) * rate.outputPer1M;
  };

  const modelRows = sqlite
    .prepare(
      `SELECT model_used as model, COUNT(*) as jobs,
              COALESCE(SUM(prompt_tokens), 0) as promptTokens,
              COALESCE(SUM(completion_tokens), 0) as completionTokens
       FROM ai_jobs WHERE status='completed' GROUP BY model_used ORDER BY jobs DESC`,
    )
    .all() as { model: string | null; jobs: number; promptTokens: number; completionTokens: number }[];

  const byModel = modelRows.map((r) => ({
    ...r,
    estimatedCostUsd: Number(calcCost(r.model, r.promptTokens, r.completionTokens).toFixed(4)),
  }));

  const projJobRows = sqlite
    .prepare(
      `SELECT project_id as projectId, model_used as model, COUNT(*) as jobs,
              COALESCE(SUM(prompt_tokens), 0) as promptTokens,
              COALESCE(SUM(completion_tokens), 0) as completionTokens
       FROM ai_jobs WHERE status='completed' AND project_id IS NOT NULL
       GROUP BY project_id, model_used`,
    )
    .all() as { projectId: string; model: string | null; jobs: number; promptTokens: number; completionTokens: number }[];

  const projectNames = new Map(db.select({ id: projects.id, name: projects.name }).from(projects).all().map((p) => [p.id, p.name]));
  const projectMap = new Map<
    string,
    { projectId: string; projectName: string; jobs: number; promptTokens: number; completionTokens: number; estimatedCostUsd: number }
  >();

  for (const r of projJobRows) {
    const cur = projectMap.get(r.projectId) || {
      projectId: r.projectId,
      projectName: projectNames.get(r.projectId) || 'Project Dihapus',
      jobs: 0,
      promptTokens: 0,
      completionTokens: 0,
      estimatedCostUsd: 0,
    };
    cur.jobs += r.jobs;
    cur.promptTokens += r.promptTokens;
    cur.completionTokens += r.completionTokens;
    cur.estimatedCostUsd += calcCost(r.model, r.promptTokens, r.completionTokens);
    projectMap.set(r.projectId, cur);
  }

  const byProject = [...projectMap.values()]
    .map((p) => ({ ...p, estimatedCostUsd: Number(p.estimatedCostUsd.toFixed(4)) }))
    .sort((a, b) => b.jobs - a.jobs);

  const totals = byModel.reduce(
    (acc, r) => ({
      jobs: acc.jobs + r.jobs,
      promptTokens: acc.promptTokens + r.promptTokens,
      completionTokens: acc.completionTokens + r.completionTokens,
      estimatedCostUsd: Number((acc.estimatedCostUsd + r.estimatedCostUsd).toFixed(4)),
    }),
    { jobs: 0, promptTokens: 0, completionTokens: 0, estimatedCostUsd: 0 },
  );

  return c.json({ byModel, byProject, totals, pricing });
});

settingsRoutes.get('/maintenance', requireRole('admin'), (c) => {
  const keepDays = Number(c.req.query('keepDays') ?? 30);
  return c.json(getDbMaintenanceStats(Number.isFinite(keepDays) ? keepDays : 30));
});

settingsRoutes.post('/maintenance/prune', requireRole('admin'), async (c) => {
  const body = await c.req
    .json<{ keepDays?: number; vacuum?: boolean; clearAllExports?: boolean }>()
    .catch(() => ({}) as { keepDays?: number; vacuum?: boolean; clearAllExports?: boolean });
  const keepDays = typeof body?.keepDays === 'number' ? body.keepDays : 30;
  const result = pruneOldJobs(keepDays, {
    vacuum: Boolean(body?.vacuum),
    clearAllExports: Boolean(body?.clearAllExports),
  });
  return c.json({
    ok: true,
    ...result,
    stats: getDbMaintenanceStats(30),
  });
});

settingsRoutes.get('/mcp-token', requireRole('admin'), (c) => {
  const reveal = c.req.query('reveal') === '1';
  const info = getMcpTokenInfo();
  return c.json({
    hasToken: info.hasToken,
    maskedToken: info.maskedToken,
    source: info.source,
    ...(reveal && info.rawToken ? { token: info.rawToken } : {}),
  });
});

settingsRoutes.post('/mcp-token', requireRole('admin'), (c) => {
  const token = rotateMcpToken();
  return c.json({ ok: true, token });
});

settingsRoutes.delete('/mcp-token', requireRole('admin'), (c) => {
  revokeMcpToken();
  return c.json({ ok: true });
});

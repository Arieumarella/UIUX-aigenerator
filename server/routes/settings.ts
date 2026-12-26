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
  const body = await c.req.json<Partial<Record<keyof RouterConfig, unknown>>>().catch(() => null);
  if (!body || typeof body !== 'object' || Array.isArray(body)) return c.json({ error: 'Invalid body' }, 400);
  const current = getRouterConfig();
  if (body.apiKey !== undefined && typeof body.apiKey !== 'string') {
    return c.json({ error: 'apiKey harus string' }, 400);
  }
  const apiKeyInput = typeof body.apiKey === 'string' ? body.apiKey : '';
  const hasNewApiKey = Boolean(apiKeyInput && apiKeyInput !== maskApiKey(current.apiKey));
  if (typeof body.baseUrl !== 'string') return c.json({ error: 'baseUrl required' }, 400);
  for (const role of JOB_MODEL_ROLES) {
    if (typeof body[role] !== 'string') return c.json({ error: `Missing ${role}` }, 400);
  }
  if (typeof body.maxTokens !== 'number' || !Number.isFinite(body.maxTokens) || body.maxTokens < 256 || body.maxTokens > 65536) {
    return c.json({ error: 'maxTokens 256–65536' }, 400);
  }
  if (typeof body.temperature !== 'number' || !Number.isFinite(body.temperature) || body.temperature < 0 || body.temperature > 2) {
    return c.json({ error: 'temperature 0–2' }, 400);
  }
  try {
    const parsedUrl = new URL(body.baseUrl);
    if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') return c.json({ error: 'Invalid baseUrl' }, 400);
  } catch {
    return c.json({ error: 'Invalid baseUrl' }, 400);
  }
  const next: Partial<RouterConfig> = {
    baseUrl: body.baseUrl,
    maxTokens: body.maxTokens,
    temperature: body.temperature,
  };
  // Omit apiKey unless caller supplied a new unmasked key so encrypted secret survives decrypt failures.
  if (hasNewApiKey) {
    next.apiKey = apiKeyInput;
  }
  for (const role of JOB_MODEL_ROLES) next[role] = body[role] as string;
  next.visionModel = typeof body.visionModel === 'string' ? body.visionModel : current.visionModel;
  saveRouterConfig(next);
  return c.json({ ok: true });
});

settingsRoutes.post('/router/test', requireRole('admin'), async (c) => {
  const body = await c.req.json<{ model?: unknown }>().catch(() => null);
  if (body !== null && body !== undefined && (typeof body !== 'object' || Array.isArray(body))) {
    return c.json({ error: 'Invalid body' }, 400);
  }
  const requestedModel = typeof body?.model === 'string' ? body.model.trim() : '';
  const cfg = getRouterConfig();
  try {
    const models = await fetchModels(cfg);
    const model = requestedModel || cfg.designerModel || models[0];
    if (!model) return c.json({ ok: false, models, error: 'No models available on router' });
    const result = await chatWithFallback(cfg, {
      model,
      messages: [{ role: 'user', content: 'Reply with exactly: KANVASFORGE_OK' }],
      maxTokens: 20,
      temperature: 0,
    });
    return c.json({ ok: true, models, modelUsed: result.modelUsed, sample: result.content.slice(0, 100) });
  } catch (err) {
    return c.json({ ok: false, error: String((err as Error).message || err) });
  }
});

settingsRoutes.get('/pricing', (c) => {
  return c.json(getPricingConfig());
});

settingsRoutes.put('/pricing', requireRole('admin'), async (c) => {
  const body = await c.req.json<{ default?: unknown; models?: unknown }>().catch(() => null);
  const def = body && typeof body.default === 'object' && body.default ? (body.default as Record<string, unknown>) : null;
  if (!def || typeof def.inputPer1M !== 'number' || !Number.isFinite(def.inputPer1M) || typeof def.outputPer1M !== 'number' || !Number.isFinite(def.outputPer1M)) {
    return c.json({ error: 'Invalid pricing config' }, 400);
  }
  const models: Record<string, { inputPer1M: number; outputPer1M: number }> = {};
  if (body?.models !== undefined) {
    if (!body.models || typeof body.models !== 'object' || Array.isArray(body.models)) {
      return c.json({ error: 'Invalid pricing models' }, 400);
    }
    for (const [name, entry] of Object.entries(body.models as Record<string, unknown>)) {
      const e = entry && typeof entry === 'object' ? (entry as Record<string, unknown>) : null;
      if (!e || typeof e.inputPer1M !== 'number' || !Number.isFinite(e.inputPer1M) || typeof e.outputPer1M !== 'number' || !Number.isFinite(e.outputPer1M)) {
        return c.json({ error: `Invalid pricing entry: ${name}` }, 400);
      }
      models[name] = {
        inputPer1M: Math.max(0, e.inputPer1M),
        outputPer1M: Math.max(0, e.outputPer1M),
      };
    }
  }
  const next: ModelPricingConfig = {
    default: {
      inputPer1M: Math.max(0, def.inputPer1M),
      outputPer1M: Math.max(0, def.outputPer1M),
    },
    models,
  };
  savePricingConfig(next);
  return c.json({ ok: true, pricing: next });
});

settingsRoutes.get('/usage', requireRole('admin'), (c) => {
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

function safeKeepDays(raw: unknown): number {
  const n = typeof raw === 'number' ? raw : typeof raw === 'string' && raw.trim() ? Number(raw) : 30;
  if (!Number.isFinite(n)) return 30;
  return Math.min(3650, Math.max(0, Math.floor(n)));
}

settingsRoutes.get('/maintenance', requireRole('admin'), (c) => {
  return c.json(getDbMaintenanceStats(safeKeepDays(c.req.query('keepDays'))));
});

settingsRoutes.post('/maintenance/prune', requireRole('admin'), async (c) => {
  const body = await c.req
    .json<{ keepDays?: unknown; vacuum?: unknown; clearAllExports?: unknown }>()
    .catch(() => null);
  if (body !== null && body !== undefined && (typeof body !== 'object' || Array.isArray(body))) {
    return c.json({ error: 'Invalid body' }, 400);
  }
  const keepDays = safeKeepDays(body?.keepDays);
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
  if (getMcpTokenInfo().source === 'env') {
    return c.json({ error: 'Token dikontrol lewat env KF_MCP_TOKEN; hapus env tersebut untuk mengelola token di database' }, 409);
  }
  const token = rotateMcpToken();
  return c.json({ ok: true, token });
});

settingsRoutes.delete('/mcp-token', requireRole('admin'), (c) => {
  if (getMcpTokenInfo().source === 'env') {
    return c.json({ error: 'Token dikontrol lewat env KF_MCP_TOKEN; hapus env tersebut untuk mencabut akses' }, 409);
  }
  revokeMcpToken();
  return c.json({ ok: true });
});

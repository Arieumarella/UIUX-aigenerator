import { Hono } from 'hono';
import { getRouterConfig, setSetting, getSetting, maskApiKey } from '../services/settingsService.js';
import { fetchModels, chatWithFallback, RouterError } from '../services/routerClient.js';
import { requireAuth } from '../middleware/auth.js';
import { sqlite } from '../db/index.js';
import type { RouterConfig } from '../../shared/types.js';
import { JOB_MODEL_ROLES } from '../../shared/constants.js';

export const settingsRoutes = new Hono();
settingsRoutes.use('*', requireAuth);

settingsRoutes.get('/router', (c) => {
  const cfg = getRouterConfig();
  return c.json({ ...cfg, apiKey: maskApiKey(cfg.apiKey), hasApiKey: !!cfg.apiKey });
});

settingsRoutes.put('/router', async (c) => {
  const body = await c.req.json<Partial<RouterConfig>>().catch(() => null);
  if (!body) return c.json({ error: 'Invalid body' }, 400);
  const current = getRouterConfig();
  // Empty apiKey means "keep existing"
  if (!body.apiKey) body.apiKey = current.apiKey;
  for (const role of JOB_MODEL_ROLES) {
    if (typeof (body as any)[role] !== 'string') return c.json({ error: `Missing ${role}` }, 400);
  }
  if (typeof body.maxTokens !== 'number' || body.maxTokens < 256 || body.maxTokens > 65536) return c.json({ error: 'maxTokens 256–65536' }, 400);
  if (typeof body.temperature !== 'number' || body.temperature < 0 || body.temperature > 2) return c.json({ error: 'temperature 0–2' }, 400);
  try { new URL(body.baseUrl!); } catch { return c.json({ error: 'Invalid baseUrl' }, 400); }
  setSetting('router_config', body);
  return c.json({ ok: true });
});

settingsRoutes.post('/router/test', async (c) => {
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

settingsRoutes.get('/usage', (c) => {
  // aggregate token usage per model
  const rows = sqlite.prepare(
    `SELECT model_used as model, COUNT(*) as jobs, SUM(prompt_tokens) as promptTokens, SUM(completion_tokens) as completionTokens
     FROM ai_jobs WHERE status='completed' GROUP BY model_used ORDER BY jobs DESC`
  ).all();
  return c.json(rows);
});

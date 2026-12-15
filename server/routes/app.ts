import { Hono } from 'hono';
import { eq } from 'drizzle-orm';
import { db, nowMs } from '../db/index.js';
import { projects } from '../db/schema.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { cancelAppBuild, getAppBuild, startAppBuild } from '../services/appBuilder.js';
import { normalizeAppSpec, readProjectSpec } from '../services/appSpec.js';
import { APP_PRESETS, isAppPresetId } from '../../shared/appPresets.js';

export const appRoutes = new Hono();
appRoutes.use('*', requireAuth);

appRoutes.get('/presets', (c) => {
  return c.json(
    APP_PRESETS.map(({ id, name, frontend, backend, database, orm, auth }) => ({
      id,
      name,
      frontend,
      backend,
      database,
      orm,
      auth,
    })),
  );
});

appRoutes.get('/:projectId', (c) => {
  const projectId = c.req.param('projectId')!;
  const project = db.select().from(projects).where(eq(projects.id, projectId)).get();
  if (!project) return c.json({ error: 'Not found' }, 404);
  return c.json({
    projectId,
    presetId: project.appStackPreset,
    spec: readProjectSpec(projectId),
    state: getAppBuild(projectId),
  });
});

appRoutes.put('/:projectId/spec', requireRole('admin', 'editor'), async (c) => {
  const projectId = c.req.param('projectId')!;
  const project = db.select().from(projects).where(eq(projects.id, projectId)).get();
  if (!project) return c.json({ error: 'Not found' }, 404);
  const body = await c.req.json<{ spec?: unknown; presetId?: string }>().catch(() => null);
  if (!body || !body.spec) return c.json({ error: 'spec required' }, 400);
  const presetId = isAppPresetId(body.presetId) ? body.presetId : project.appStackPreset;
  const { spec, errors } = normalizeAppSpec(body.spec, {
    presetId,
    appName: project.name,
    description: project.description || '',
  });
  if (!spec) return c.json({ error: errors.join('; ') || 'Spec tidak valid' }, 400);
  db.update(projects)
    .set({ appSpecJson: JSON.stringify(spec), appStackPreset: spec.preset, updatedAt: nowMs() })
    .where(eq(projects.id, projectId))
    .run();
  return c.json({ ok: true, spec });
});

appRoutes.post('/:projectId/build', requireRole('admin', 'editor'), async (c) => {
  const projectId = c.req.param('projectId')!;
  const project = db.select().from(projects).where(eq(projects.id, projectId)).get();
  if (!project) return c.json({ error: 'Not found' }, 404);

  const body = await c.req
    .json<{ presetId?: string; spec?: unknown }>()
    .catch(() => ({}) as { presetId?: string; spec?: unknown });
  const presetId = isAppPresetId(body?.presetId) ? body.presetId : project.appStackPreset;

  if (body?.spec) {
    const { spec, errors } = normalizeAppSpec(body.spec, {
      presetId,
      appName: project.name,
      description: project.description || '',
    });
    if (!spec) return c.json({ error: errors.join('; ') || 'Spec tidak valid' }, 400);
    db.update(projects)
      .set({ appSpecJson: JSON.stringify(spec), appStackPreset: spec.preset, updatedAt: nowMs() })
      .where(eq(projects.id, projectId))
      .run();
  } else if (!readProjectSpec(projectId)) {
    return c.json({ error: 'Spec aplikasi belum ada. Jalankan analisis aplikasi dulu.' }, 400);
  }

  if (getAppBuild(projectId)?.status === 'running') {
    return c.json({ error: 'Build aplikasi masih berjalan' }, 409);
  }

  try {
    const state = startAppBuild(projectId, presetId);
    return c.json({ ok: true, state });
  } catch (err) {
    return c.json({ error: String((err as Error)?.message || err) }, 400);
  }
});

appRoutes.post('/:projectId/cancel', requireRole('admin', 'editor'), (c) => {
  return c.json({ ok: cancelAppBuild(c.req.param('projectId')!) });
});

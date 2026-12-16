import { Hono } from 'hono';
import crypto from 'node:crypto';
import { asc, eq } from 'drizzle-orm';
import { db, nowMs } from '../db/index.js';
import { projects, screens } from '../db/schema.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import {
  APP_BUILD_STEPS,
  cancelAppBuild,
  getAppBuild,
  getAppBuildFiles,
  startAppBuild,
  startAppStepRebuild,
  updateAppBuildFile,
  type AppStepKey,
} from '../services/appBuilder.js';
import { normalizeAppSpec, readProjectSpec } from '../services/appSpec.js';
import { APP_PRESETS, isAppPresetId } from '../../shared/appPresets.js';
import type { ScreenPlanItem } from '../../shared/types.js';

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
  let appConfig: Record<string, unknown> | null = null;
  try {
    const parsed = JSON.parse(project.appConfigJson || '{}') as Record<string, unknown>;
    if (parsed && typeof parsed === 'object' && Object.keys(parsed).length) appConfig = parsed;
  } catch {
    appConfig = null;
  }
  return c.json({
    projectId,
    projectType: project.projectType,
    presetId: project.appStackPreset,
    appConfig,
    spec: readProjectSpec(projectId),
    state: getAppBuild(projectId),
  });
});

appRoutes.get('/:projectId/files', (c) => {
  const projectId = c.req.param('projectId')!;
  const project = db.select().from(projects).where(eq(projects.id, projectId)).get();
  if (!project) return c.json({ error: 'Not found' }, 404);
  const result = getAppBuildFiles(projectId);
  if (!result) return c.json({ jobId: null, preset: project.appStackPreset, files: [], conflicts: [], warnings: [] });
  return c.json(result);
});

appRoutes.put('/:projectId/spec', requireRole('admin', 'editor'), async (c) => {
  const projectId = c.req.param('projectId')!;
  const project = db.select().from(projects).where(eq(projects.id, projectId)).get();
  if (!project) return c.json({ error: 'Not found' }, 404);
  const body = await c.req
    .json<{ spec?: unknown; presetId?: string; appConfig?: Record<string, unknown> }>()
    .catch(() => null);
  if (!body || !body.spec) return c.json({ error: 'spec required' }, 400);
  const presetId = isAppPresetId(body.presetId) ? body.presetId : project.appStackPreset;
  const { spec, errors } = normalizeAppSpec(body.spec, {
    presetId,
    appName: project.name,
    description: project.description || '',
  });
  if (!spec) return c.json({ error: errors.join('; ') || 'Spec tidak valid' }, 400);
  db.update(projects)
    .set({
      appSpecJson: JSON.stringify(spec),
      appStackPreset: spec.preset,
      ...(body.appConfig && typeof body.appConfig === 'object'
        ? { appConfigJson: JSON.stringify(body.appConfig), projectType: 'fullstack' }
        : {}),
      updatedAt: nowMs(),
    })
    .where(eq(projects.id, projectId))
    .run();
  return c.json({ ok: true, spec });
});

appRoutes.post('/:projectId/build', requireRole('admin', 'editor'), async (c) => {
  const projectId = c.req.param('projectId')!;
  const project = db.select().from(projects).where(eq(projects.id, projectId)).get();
  if (!project) return c.json({ error: 'Not found' }, 404);

  const body = await c.req
    .json<{ presetId?: string; spec?: unknown; appConfig?: Record<string, unknown> }>()
    .catch(() => ({}) as { presetId?: string; spec?: unknown; appConfig?: Record<string, unknown> });
  const presetId = isAppPresetId(body?.presetId) ? body.presetId : project.appStackPreset;

  if (body?.appConfig && typeof body.appConfig === 'object') {
    db.update(projects)
      .set({
        appConfigJson: JSON.stringify(body.appConfig),
        appStackPreset: presetId,
        projectType: 'fullstack',
        updatedAt: nowMs(),
      })
      .where(eq(projects.id, projectId))
      .run();
  }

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

appRoutes.post('/:projectId/rebuild-step', requireRole('admin', 'editor'), async (c) => {
  const projectId = c.req.param('projectId')!;
  const body = await c.req.json<{ step?: string }>().catch(() => null);
  const step = body?.step as AppStepKey | undefined;
  if (!step || !APP_BUILD_STEPS.includes(step)) {
    return c.json({ error: 'step harus salah satu dari: db, api, client, infra' }, 400);
  }
  if (getAppBuild(projectId)?.status === 'running') {
    return c.json({ error: 'Build aplikasi masih berjalan' }, 409);
  }
  try {
    const state = startAppStepRebuild(projectId, step);
    return c.json({ ok: true, state });
  } catch (err) {
    return c.json({ error: String((err as Error)?.message || err) }, 400);
  }
});

appRoutes.put('/:projectId/files', requireRole('admin', 'editor'), async (c) => {
  const projectId = c.req.param('projectId')!;
  const body = await c.req.json<{ path?: string; content?: string }>().catch(() => null);
  if (!body?.path || typeof body.content !== 'string') {
    return c.json({ error: 'path dan content wajib diisi' }, 400);
  }
  try {
    return c.json(updateAppBuildFile(projectId, body.path, body.content));
  } catch (err) {
    return c.json({ error: String((err as Error)?.message || err) }, 400);
  }
});

appRoutes.post('/:projectId/sync-screens', requireRole('admin', 'editor'), async (c) => {
  const projectId = c.req.param('projectId')!;
  const project = db.select().from(projects).where(eq(projects.id, projectId)).get();
  if (!project) return c.json({ error: 'Not found' }, 404);

  const body = await c.req.json<{ spec?: unknown }>().catch(() => ({}) as { spec?: unknown });
  let spec = readProjectSpec(projectId);
  if (body?.spec) {
    const res = normalizeAppSpec(body.spec, {
      presetId: project.appStackPreset,
      appName: project.name,
      description: project.description || '',
    });
    if (res.spec) spec = res.spec;
  }
  if (!spec?.pages?.length) {
    return c.json({ error: 'Spec belum memiliki daftar halaman' }, 400);
  }

  const existing = db
    .select()
    .from(screens)
    .where(eq(screens.projectId, projectId))
    .orderBy(asc(screens.orderIndex))
    .all();
  const slugSet = new Set(existing.map((s) => s.slug));
  let order = existing.length;
  const added: { id: string; slug: string; title: string }[] = [];

  for (const page of spec.pages) {
    if (slugSet.has(page.slug)) continue;
    slugSet.add(page.slug);
    const id = crypto.randomUUID();
    const desc = `${page.type} page (${page.route})${page.entity ? ` — entity: ${page.entity}` : ''}`;
    db.insert(screens)
      .values({
        id,
        projectId,
        slug: page.slug,
        title: page.title,
        description: desc,
        orderIndex: order++,
        htmlContent: '',
        createdAt: nowMs(),
        updatedAt: nowMs(),
      })
      .run();
    added.push({ id, slug: page.slug, title: page.title });
  }

  if (added.length) {
    let sitemap: ScreenPlanItem[] = [];
    try {
      sitemap = JSON.parse(project.sitemapJson || '[]') as ScreenPlanItem[];
    } catch {
      sitemap = [];
    }
    const inSitemap = new Set(sitemap.map((s) => s.slug));
    for (const pg of spec.pages) {
      if (!inSitemap.has(pg.slug)) {
        sitemap.push({
          slug: pg.slug,
          title: pg.title,
          description: `${pg.type} (${pg.route})${pg.entity ? ` · ${pg.entity}` : ''}`,
        });
        inSitemap.add(pg.slug);
      }
    }
    db.update(projects)
      .set({ sitemapJson: JSON.stringify(sitemap), updatedAt: nowMs() })
      .where(eq(projects.id, projectId))
      .run();
  }

  return c.json({ ok: true, added, totalScreens: existing.length + added.length });
});

import { Hono } from 'hono';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { db, nextSnapshotVersion, sqlite, nowMs } from '../db/index.js';
import { projects, screens, screenSnapshots, comments, assets, screenMessages, components } from '../db/schema.js';
import { eq, asc, and } from 'drizzle-orm';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { ensureProjectDna, extractDna } from '../services/skillEngine.js';
import { insertComponentHtml, replaceElementByUid, replaceSharedPart, sanitizeAiHtml } from '../services/htmlDom.js';
import { buildPrototypeZip } from '../services/prototypeBuilder.js';
import { extractProjectDesignTokens } from '../services/designTokens.js';
import { normalizeAppSpec } from '../services/appSpec.js';
import { isAppPresetId } from '../../shared/appPresets.js';
import type { Platform, ProjectType, TargetStack } from '../../shared/types.js';

export const projectsRoutes = new Hono();
projectsRoutes.use('*', requireAuth);

const VALID_PLATFORMS: Platform[] = ['web', 'mobile', 'desktop', 'responsive'];
const VALID_STACKS: TargetStack[] = ['html', 'react', 'vue', 'svelte'];
const VALID_PROJECT_TYPES: ProjectType[] = ['uiux', 'fullstack'];
const UPLOADS_DIR = process.env.KF_UPLOADS_DIR || '/data/uploads';

// ---- Projects CRUD ----
projectsRoutes.get('/', (c) => {
  const rows = db
    .select({
      id: projects.id,
      name: projects.name,
      description: projects.description,
      platform: projects.platform,
      targetStack: projects.targetStack,
      stylePreset: projects.stylePreset,
      projectType: projects.projectType,
      appStackPreset: projects.appStackPreset,
      appConfigJson: projects.appConfigJson,
      createdAt: projects.createdAt,
      updatedAt: projects.updatedAt,
    })
    .from(projects)
    .orderBy(projects.updatedAt)
    .all();
  return c.json(rows.reverse());
});

projectsRoutes.get('/:id', (c) => {
  const project = db.select().from(projects).where(eq(projects.id, c.req.param('id'))).get();
  if (!project) return c.json({ error: 'Not found' }, 404);
  return c.json(project);
});

projectsRoutes.post('/', requireRole('admin', 'editor'), async (c) => {
  const body = await c.req
    .json<{
      name?: string;
      description?: string;
      platform?: Platform;
      targetStack?: TargetStack;
      stylePreset?: string;
      prdMarkdown?: string;
      designTokensJson?: string;
      projectType?: ProjectType;
      appStackPreset?: string;
      appConfigJson?: string;
    }>()
    .catch(() => null);
  const name = body?.name?.trim();
  if (!name) return c.json({ error: 'Name required' }, 400);
  if (!body?.platform || !VALID_PLATFORMS.includes(body.platform)) return c.json({ error: 'Invalid platform' }, 400);
  if (!body?.targetStack || !VALID_STACKS.includes(body.targetStack)) return c.json({ error: 'Invalid targetStack' }, 400);
  const projectType: ProjectType = body.projectType && VALID_PROJECT_TYPES.includes(body.projectType) ? body.projectType : 'uiux';
  const appStackPreset = body.appStackPreset && isAppPresetId(body.appStackPreset) ? body.appStackPreset : 'react-hono-pg';
  let appConfigJson = '{}';
  if (body.appConfigJson) {
    try {
      JSON.parse(body.appConfigJson);
      appConfigJson = body.appConfigJson;
    } catch {
      return c.json({ error: 'Invalid appConfigJson' }, 400);
    }
  }
  let tokens = '{}';
  if (body.designTokensJson) {
    try {
      JSON.parse(body.designTokensJson);
      tokens = body.designTokensJson;
    } catch {
      return c.json({ error: 'Invalid designTokensJson' }, 400);
    }
  }
  const id = crypto.randomUUID();
  db.insert(projects)
    .values({
      id,
      name,
      description: body.description?.trim() || null,
      platform: body.platform,
      targetStack: body.targetStack,
      stylePreset: body.stylePreset || 'clean-saas',
      prdMarkdown: body.prdMarkdown || '',
      designTokensJson: tokens,
      projectType,
      appStackPreset,
      appConfigJson,
      createdAt: nowMs(),
      updatedAt: nowMs(),
    })
    .run();
  return c.json({ ok: true, id });
});

projectsRoutes.put('/:id', requireRole('admin', 'editor'), async (c) => {
  const id = c.req.param('id')!;
  const project = db.select().from(projects).where(eq(projects.id, id)).get();
  if (!project) return c.json({ error: 'Not found' }, 404);
  const body = await c.req
    .json<{
      name?: string;
      description?: string;
      platform?: Platform;
      targetStack?: TargetStack;
      stylePreset?: string;
      prdMarkdown?: string;
      sharedLayout?: string;
      designTokensJson?: string;
      sitemapJson?: string;
      disabledSkillIdsJson?: string;
      projectType?: ProjectType;
      appStackPreset?: string;
      appConfigJson?: string;
      appSpecJson?: string;
    }>()
    .catch(() => null);
  if (!body) return c.json({ error: 'Invalid body' }, 400);
  const patch: Record<string, unknown> = { updatedAt: nowMs() };
  if (body.name?.trim()) patch.name = body.name.trim();
  if (body.description !== undefined) patch.description = body.description.trim() || null;
  if (body.platform !== undefined) {
    if (!VALID_PLATFORMS.includes(body.platform)) return c.json({ error: 'Invalid platform' }, 400);
    patch.platform = body.platform;
  }
  if (body.targetStack !== undefined) {
    if (!VALID_STACKS.includes(body.targetStack)) return c.json({ error: 'Invalid targetStack' }, 400);
    patch.targetStack = body.targetStack;
  }
  if (body.stylePreset) patch.stylePreset = body.stylePreset;
  if (body.prdMarkdown !== undefined) patch.prdMarkdown = body.prdMarkdown;
  if (body.sharedLayout !== undefined) patch.sharedLayout = body.sharedLayout;
  if (body.designTokensJson !== undefined) {
    try {
      JSON.parse(body.designTokensJson);
      patch.designTokensJson = body.designTokensJson;
    } catch {
      return c.json({ error: 'Invalid designTokensJson' }, 400);
    }
  }
  if (body.sitemapJson !== undefined) {
    try {
      JSON.parse(body.sitemapJson);
      patch.sitemapJson = body.sitemapJson;
    } catch {
      return c.json({ error: 'Invalid sitemapJson' }, 400);
    }
  }
  if (body.disabledSkillIdsJson !== undefined) {
    try {
      JSON.parse(body.disabledSkillIdsJson);
      patch.disabledSkillIdsJson = body.disabledSkillIdsJson;
    } catch {
      return c.json({ error: 'Invalid disabledSkillIdsJson' }, 400);
    }
  }
  if (body.projectType !== undefined) {
    if (!VALID_PROJECT_TYPES.includes(body.projectType)) return c.json({ error: 'Invalid projectType' }, 400);
    patch.projectType = body.projectType;
  }
  if (body.appStackPreset !== undefined) {
    if (!isAppPresetId(body.appStackPreset)) return c.json({ error: 'Invalid appStackPreset' }, 400);
    patch.appStackPreset = body.appStackPreset;
  }
  if (body.appConfigJson !== undefined) {
    try {
      JSON.parse(body.appConfigJson);
      patch.appConfigJson = body.appConfigJson;
    } catch {
      return c.json({ error: 'Invalid appConfigJson' }, 400);
    }
  }
  if (body.appSpecJson !== undefined) {
    if (!body.appSpecJson.trim()) {
      patch.appSpecJson = '';
    } else {
      try {
        const parsed = JSON.parse(body.appSpecJson);
        const { spec, errors } = normalizeAppSpec(parsed, {
          presetId: project.appStackPreset,
          appName: project.name,
          description: project.description || '',
        });
        if (!spec) return c.json({ error: errors.join('; ') || 'Invalid appSpecJson' }, 400);
        patch.appSpecJson = JSON.stringify(spec);
        patch.appStackPreset = spec.preset;
      } catch {
        return c.json({ error: 'Invalid appSpecJson' }, 400);
      }
    }
  }
  db.update(projects).set(patch).where(eq(projects.id, id)).run();
  return c.json({ ok: true });
});

projectsRoutes.delete('/:id', requireRole('admin', 'editor'), (c) => {
  const id = c.req.param('id')!;
  const project = db.select().from(projects).where(eq(projects.id, id)).get();
  if (!project) return c.json({ error: 'Not found' }, 404);
  db.delete(projects).where(eq(projects.id, id)).run();
  try {
    fs.rmSync(path.join(UPLOADS_DIR, id), { recursive: true, force: true });
  } catch {
    /* */
  }
  return c.json({ ok: true });
});

projectsRoutes.post('/:id/duplicate', requireRole('admin', 'editor'), (c) => {
  const sourceId = c.req.param('id')!;
  const project = db.select().from(projects).where(eq(projects.id, sourceId)).get();
  if (!project) return c.json({ error: 'Not found' }, 404);

  const newProjectId = crypto.randomUUID();
  const ts = nowMs();

  db.insert(projects)
    .values({
      id: newProjectId,
      name: `${project.name} (Copy)`,
      description: project.description,
      platform: project.platform,
      targetStack: project.targetStack,
      stylePreset: project.stylePreset,
      prdMarkdown: project.prdMarkdown,
      designTokensJson: project.designTokensJson,
      sitemapJson: project.sitemapJson,
      sharedLayout: project.sharedLayout,
      projectDnaHtml: project.projectDnaHtml,
      disabledSkillIdsJson: project.disabledSkillIdsJson,
      projectType: project.projectType,
      appStackPreset: project.appStackPreset,
      appConfigJson: project.appConfigJson,
      appSpecJson: project.appSpecJson,
      createdAt: ts,
      updatedAt: ts,
    })
    .run();

  const srcAssets = db.select().from(assets).where(eq(assets.projectId, sourceId)).all();
  const assetRewrites: [string, string][] = [];
  if (srcAssets.length) {
    const srcDir = path.join(UPLOADS_DIR, sourceId);
    const dstDir = path.join(UPLOADS_DIR, newProjectId);
    fs.mkdirSync(dstDir, { recursive: true });
    for (const a of srcAssets) {
      const newAssetId = crypto.randomUUID();
      const srcPath = path.join(srcDir, a.filename);
      const dstPath = path.join(dstDir, a.filename);
      if (fs.existsSync(srcPath)) {
        fs.copyFileSync(srcPath, dstPath);
      }
      db.insert(assets)
        .values({
          id: newAssetId,
          projectId: newProjectId,
          filename: a.filename,
          originalName: a.originalName,
          label: a.label,
          usageNote: a.usageNote,
          mimeType: a.mimeType,
          assetType: a.assetType,
          sizeBytes: a.sizeBytes,
          createdAt: ts,
        })
        .run();
      assetRewrites.push([`/api/assets/${sourceId}/${a.id}`, `/api/assets/${newProjectId}/${newAssetId}`]);
    }
  }

  const rewriteUrls = (input: string) => {
    let out = input;
    for (const [oldUrl, newUrl] of assetRewrites) {
      out = out.split(oldUrl).join(newUrl);
    }
    return out;
  };

  if (assetRewrites.length && project.projectDnaHtml) {
    db.update(projects)
      .set({ projectDnaHtml: rewriteUrls(project.projectDnaHtml) })
      .where(eq(projects.id, newProjectId))
      .run();
  }

  for (const s of listScreens(sourceId)) {
    db.insert(screens)
      .values({
        id: crypto.randomUUID(),
        projectId: newProjectId,
        slug: s.slug,
        title: s.title,
        description: s.description,
        orderIndex: s.orderIndex,
        htmlContent: rewriteUrls(s.htmlContent),
        statesJson: rewriteUrls(s.statesJson),
        isDnaSource: s.isDnaSource,
        lintReportJson: s.lintReportJson,
        createdAt: ts,
        updatedAt: ts,
      })
      .run();
  }

  return c.json({ ok: true, id: newProjectId });
});

// ---- Screens ----
function listScreens(projectId: string) {
  return db.select().from(screens).where(eq(screens.projectId, projectId)).orderBy(asc(screens.orderIndex)).all();
}

projectsRoutes.get('/:id/screens', (c) => {
  return c.json(listScreens(c.req.param('id')));
});

projectsRoutes.post('/:id/screens', requireRole('admin', 'editor'), async (c) => {
  const projectId = c.req.param('id')!;
  const project = db.select().from(projects).where(eq(projects.id, projectId)).get();
  if (!project) return c.json({ error: 'Not found' }, 404);
  const body = await c.req
    .json<{ slug?: string; title?: string; description?: string; htmlContent?: string }>()
    .catch(() => null);
  const slug = body?.slug?.trim().toLowerCase().replace(/[^a-z0-9-]/g, '-') || `screen-${Date.now()}`;
  const title = body?.title?.trim() || slug;
  if (!slug) return c.json({ error: 'Slug required' }, 400);
  const existing = db
    .select()
    .from(screens)
    .where(and(eq(screens.projectId, projectId), eq(screens.slug, slug)))
    .get();
  if (existing) return c.json({ error: 'Slug already exists' }, 409);
  const count = listScreens(projectId).length;
  const id = crypto.randomUUID();
  const safeHtml = body?.htmlContent ? sanitizeAiHtml(body.htmlContent) : '';
  db.insert(screens)
    .values({
      id,
      projectId,
      slug,
      title,
      description: body?.description || null,
      orderIndex: count,
      htmlContent: safeHtml,
      createdAt: nowMs(),
      updatedAt: nowMs(),
    })
    .run();
  if (safeHtml.trim()) ensureProjectDna(projectId);
  return c.json({ ok: true, id, slug });
});

// Reorder screens cleanly (MUST come before /:id/screens/:screenId)
projectsRoutes.put('/:id/screens/reorder', requireRole('admin', 'editor'), async (c) => {
  const projectId = c.req.param('id')!;
  const project = db.select().from(projects).where(eq(projects.id, projectId)).get();
  if (!project) return c.json({ error: 'Not found' }, 404);
  const body = await c.req.json<{ screenIds?: string[] }>().catch(() => null);
  if (!Array.isArray(body?.screenIds)) return c.json({ error: 'screenIds required' }, 400);

  const tx = sqlite.transaction((ids: string[]) => {
    ids.forEach((sid, idx) => {
      db.update(screens)
        .set({ orderIndex: idx, updatedAt: nowMs() })
        .where(and(eq(screens.id, sid), eq(screens.projectId, projectId)))
        .run();
    });
  });
  tx(body.screenIds);
  return c.json({ ok: true });
});

projectsRoutes.get('/:id/screens/:screenId', (c) => {
  const screen = db.select().from(screens).where(eq(screens.id, c.req.param('screenId'))).get();
  if (!screen || screen.projectId !== c.req.param('id')) return c.json({ error: 'Not found' }, 404);
  return c.json(screen);
});

projectsRoutes.put('/:id/screens/:screenId', requireRole('admin', 'editor'), async (c) => {
  const projectId = c.req.param('id')!;
  const screenId = c.req.param('screenId')!;
  const screen = db.select().from(screens).where(eq(screens.id, screenId)).get();
  if (!screen || screen.projectId !== projectId) return c.json({ error: 'Not found' }, 404);
  const body = await c.req
    .json<{
      title?: string;
      description?: string;
      htmlContent?: string;
      statesJson?: string;
      lintReportJson?: string;
      snapshotLabel?: string;
    }>()
    .catch(() => null);
  if (!body) return c.json({ error: 'Invalid body' }, 400);
  const patch: Record<string, unknown> = { updatedAt: nowMs() };
  if (body.title?.trim()) patch.title = body.title.trim();
  if (body.description !== undefined) patch.description = body.description;
  if (body.lintReportJson !== undefined) {
    try {
      JSON.parse(body.lintReportJson);
      patch.lintReportJson = body.lintReportJson;
    } catch {
      return c.json({ error: 'Invalid lintReportJson' }, 400);
    }
  }
  if (body.statesJson !== undefined) {
    try {
      JSON.parse(body.statesJson);
      patch.statesJson = body.statesJson;
    } catch {
      return c.json({ error: 'Invalid statesJson' }, 400);
    }
  }
  if (body.htmlContent !== undefined) {
    const safeHtml = sanitizeAiHtml(body.htmlContent);
    if (safeHtml !== screen.htmlContent) {
      patch.htmlContent = safeHtml;
      if (screen.htmlContent && body.snapshotLabel) {
        db.insert(screenSnapshots)
          .values({
            id: crypto.randomUUID(),
            screenId,
            versionNumber: nextSnapshotVersion(screenId),
            label: body.snapshotLabel,
            htmlContent: screen.htmlContent,
            statesJson: screen.statesJson,
            createdAt: nowMs(),
          })
          .run();
      }
    }
  }
  db.update(screens).set(patch).where(eq(screens.id, screenId)).run();
  if (typeof patch.htmlContent === 'string' && patch.htmlContent.trim()) {
    ensureProjectDna(projectId);
  }
  return c.json({ ok: true });
});

projectsRoutes.post('/:id/screens/:screenId/duplicate', requireRole('admin', 'editor'), (c) => {
  const projectId = c.req.param('id')!;
  const screenId = c.req.param('screenId')!;
  const screen = db.select().from(screens).where(eq(screens.id, screenId)).get();
  if (!screen || screen.projectId !== projectId) return c.json({ error: 'Not found' }, 404);

  const existing = listScreens(projectId);
  const slugSet = new Set(existing.map((s) => s.slug));
  let slug = `${screen.slug}-copy`;
  let n = 2;
  while (slugSet.has(slug)) {
    slug = `${screen.slug}-copy-${n++}`;
  }

  const newId = crypto.randomUUID();
  db.insert(screens)
    .values({
      id: newId,
      projectId,
      slug,
      title: `${screen.title} (Copy)`,
      description: screen.description,
      orderIndex: existing.length,
      htmlContent: screen.htmlContent,
      statesJson: screen.statesJson,
      lintReportJson: screen.lintReportJson,
      createdAt: nowMs(),
      updatedAt: nowMs(),
    })
    .run();
  return c.json({ ok: true, id: newId, slug });
});

projectsRoutes.delete('/:id/screens/:screenId', requireRole('admin', 'editor'), (c) => {
  const screenId = c.req.param('screenId')!;
  const screen = db.select().from(screens).where(eq(screens.id, screenId)).get();
  if (!screen || screen.projectId !== c.req.param('id')!) return c.json({ error: 'Not found' }, 404);
  db.delete(screens).where(eq(screens.id, screenId)).run();
  return c.json({ ok: true });
});

// ---- Chat history per screen ----
projectsRoutes.get('/:id/screens/:screenId/messages', (c) => {
  const projectId = c.req.param('id');
  const screenId = c.req.param('screenId');
  const screen = db.select().from(screens).where(eq(screens.id, screenId)).get();
  if (!screen || screen.projectId !== projectId) return c.json({ error: 'Not found' }, 404);
  const rows = db
    .select()
    .from(screenMessages)
    .where(eq(screenMessages.screenId, screenId))
    .orderBy(asc(screenMessages.createdAt))
    .all();
  return c.json(rows);
});

projectsRoutes.delete('/:id/screens/:screenId/messages', requireRole('admin', 'editor'), (c) => {
  const projectId = c.req.param('id')!;
  const screenId = c.req.param('screenId')!;
  const screen = db.select().from(screens).where(eq(screens.id, screenId)).get();
  if (!screen || screen.projectId !== projectId) return c.json({ error: 'Not found' }, 404);
  db.delete(screenMessages).where(eq(screenMessages.screenId, screenId)).run();
  return c.json({ ok: true });
});

// ---- Comments (pin — viewers can also post review pins!) ----
projectsRoutes.get('/:id/comments', (c) => {
  const rows = db.select().from(comments).where(eq(comments.projectId, c.req.param('id'))).all();
  return c.json(rows.reverse());
});

projectsRoutes.post('/:id/comments', async (c) => {
  const projectId = c.req.param('id');
  const body = await c.req
    .json<{
      screenId?: string;
      targetUid?: string;
      elementTag?: string;
      elementSnippet?: string;
      pinXPct?: number;
      pinYPct?: number;
      authorName?: string;
      instruction?: string;
      applyGlobally?: boolean;
    }>()
    .catch(() => null);
  if (!body?.screenId) return c.json({ error: 'screenId required' }, 400);
  const screen = db.select().from(screens).where(eq(screens.id, body.screenId)).get();
  if (!screen || screen.projectId !== projectId) return c.json({ error: 'Invalid screenId' }, 400);
  if (!body?.targetUid || !body.instruction?.trim()) return c.json({ error: 'targetUid & instruction required' }, 400);
  if (typeof body.pinXPct !== 'number' || typeof body.pinYPct !== 'number') return c.json({ error: 'pin coordinates required' }, 400);
  const id = crypto.randomUUID();
  db.insert(comments)
    .values({
      id,
      projectId,
      screenId: screen.id,
      targetUid: body.targetUid,
      elementTag: body.elementTag || null,
      elementSnippet: (body.elementSnippet || '').slice(0, 500),
      pinXPct: Math.max(0, Math.min(100, body.pinXPct)),
      pinYPct: Math.max(0, Math.min(100, body.pinYPct)),
      authorName: (body.authorName || c.get('user')?.username || 'Admin').slice(0, 60),
      instruction: body.instruction.trim().slice(0, 2000),
      applyGlobally: body.applyGlobally ? 1 : 0,
      status: 'open',
      createdAt: nowMs(),
    })
    .run();
  return c.json({ ok: true, id });
});

// Direct micro-edit persist (0 token) — replace single data-uid element safely via DOM parser
projectsRoutes.post('/:id/screens/:screenId/patch-element', requireRole('admin', 'editor'), async (c) => {
  const projectId = c.req.param('id')!;
  const screenId = c.req.param('screenId')!;
  const screen = db.select().from(screens).where(eq(screens.id, screenId)).get();
  if (!screen || screen.projectId !== projectId) return c.json({ error: 'Not found' }, 404);
  const body = await c.req.json<{ targetUid?: string; newHtml?: string; applyGlobally?: boolean }>().catch(() => null);
  if (!body?.targetUid || !body.newHtml) return c.json({ error: 'targetUid & newHtml required' }, 400);

  const safeElementHtml = sanitizeAiHtml(body.newHtml);
  const patched = replaceElementByUid(screen.htmlContent, body.targetUid, safeElementHtml);
  if (!patched.found) return c.json({ error: `Element data-uid="${body.targetUid}" not found` }, 404);

  db.insert(screenSnapshots)
    .values({
      id: crypto.randomUUID(),
      screenId,
      versionNumber: nextSnapshotVersion(screenId),
      label: `direct edit: ${body.targetUid}`,
      htmlContent: screen.htmlContent,
      statesJson: screen.statesJson,
      createdAt: nowMs(),
    })
    .run();
  db.update(screens).set({ htmlContent: patched.html, updatedAt: nowMs() }).where(eq(screens.id, screenId)).run();

  let syncedScreens = 0;
  if (body.applyGlobally && patched.sharedPart) {
    for (const sib of listScreens(projectId)) {
      if (sib.id === screenId || !sib.htmlContent.trim()) continue;
      const sibRes = replaceSharedPart(sib.htmlContent, patched.sharedPart, safeElementHtml);
      if (!sibRes.replaced) continue;
      db.insert(screenSnapshots)
        .values({
          id: crypto.randomUUID(),
          screenId: sib.id,
          versionNumber: nextSnapshotVersion(sib.id),
          label: `global direct edit: ${patched.sharedPart}`,
          htmlContent: sib.htmlContent,
          statesJson: sib.statesJson,
          createdAt: nowMs(),
        })
        .run();
      db.update(screens).set({ htmlContent: sibRes.html, updatedAt: nowMs() }).where(eq(screens.id, sib.id)).run();
      syncedScreens++;
    }
  }

  return c.json({ ok: true, syncedScreens });
});

// Insert reusable component snippet into a screen (0 token)
projectsRoutes.post('/:id/screens/:screenId/insert-component', requireRole('admin', 'editor'), async (c) => {
  const projectId = c.req.param('id')!;
  const screenId = c.req.param('screenId')!;
  const screen = db.select().from(screens).where(eq(screens.id, screenId)).get();
  if (!screen || screen.projectId !== projectId) return c.json({ error: 'Not found' }, 404);

  const body = await c.req
    .json<{
      componentId?: string;
      htmlContent?: string;
      position?: 'append' | 'prepend' | 'after_uid';
      targetUid?: string;
      label?: string;
    }>()
    .catch(() => null);

  let snippet = body?.htmlContent?.trim() || '';
  let compName = body?.label || 'component';
  if (body?.componentId) {
    const comp = db.select().from(components).where(eq(components.id, body.componentId)).get();
    if (!comp) return c.json({ error: 'Komponen tidak ditemukan' }, 404);
    snippet = comp.htmlContent;
    compName = comp.name;
  }
  if (!snippet) return c.json({ error: 'componentId atau htmlContent wajib diisi' }, 400);

  const safeSnippet = sanitizeAiHtml(snippet);
  const nextHtml = sanitizeAiHtml(insertComponentHtml(screen.htmlContent, safeSnippet, body?.position || 'append', body?.targetUid));

  if (screen.htmlContent) {
    db.insert(screenSnapshots)
      .values({
        id: crypto.randomUUID(),
        screenId,
        versionNumber: nextSnapshotVersion(screenId),
        label: `insert: ${compName}`,
        htmlContent: screen.htmlContent,
        statesJson: screen.statesJson,
        createdAt: nowMs(),
      })
      .run();
  }

  db.update(screens).set({ htmlContent: nextHtml, updatedAt: nowMs() }).where(eq(screens.id, screenId)).run();
  ensureProjectDna(projectId);
  return c.json({ ok: true });
});

// ---- DNA re-extract ----
projectsRoutes.post('/:id/dna/reextract', requireRole('admin', 'editor'), (c) => {
  const projectId = c.req.param('id')!;
  const project = db.select().from(projects).where(eq(projects.id, projectId)).get();
  if (!project) return c.json({ error: 'Not found' }, 404);
  const rows = listScreens(projectId).filter((s) => s.htmlContent);
  const dna = extractDna(rows.map((r) => r.htmlContent));
  db.update(projects).set({ projectDnaHtml: dna, updatedAt: nowMs() }).where(eq(projects.id, projectId)).run();
  return c.json({ ok: true, dna });
});

// ---- Snapshots & restore ----
projectsRoutes.get('/:id/screens/:screenId/snapshots', (c) => {
  const rows = db.select().from(screenSnapshots).where(eq(screenSnapshots.screenId, c.req.param('screenId'))).all();
  return c.json(rows.reverse());
});

projectsRoutes.post('/:id/screens/:screenId/snapshots/:snapId/restore', requireRole('admin', 'editor'), (c) => {
  const snap = db.select().from(screenSnapshots).where(eq(screenSnapshots.id, c.req.param('snapId')!)).get();
  const screen = db.select().from(screens).where(eq(screens.id, c.req.param('screenId')!)).get();
  if (!snap || !screen || snap.screenId !== screen.id || screen.projectId !== c.req.param('id')!) {
    return c.json({ error: 'Not found' }, 404);
  }
  db.insert(screenSnapshots)
    .values({
      id: crypto.randomUUID(),
      screenId: screen.id,
      versionNumber: nextSnapshotVersion(screen.id),
      label: 'before restore',
      htmlContent: screen.htmlContent,
      statesJson: screen.statesJson,
      createdAt: nowMs(),
    })
    .run();
  db.update(screens)
    .set({ htmlContent: snap.htmlContent, statesJson: snap.statesJson, updatedAt: nowMs() })
    .where(eq(screens.id, screen.id))
    .run();
  return c.json({ ok: true });
});

projectsRoutes.delete('/:id/screens/:screenId/snapshots/:snapId', requireRole('admin', 'editor'), (c) => {
  const snap = db.select().from(screenSnapshots).where(eq(screenSnapshots.id, c.req.param('snapId')!)).get();
  const screen = db.select().from(screens).where(eq(screens.id, c.req.param('screenId')!)).get();
  if (!snap || !screen || snap.screenId !== screen.id || screen.projectId !== c.req.param('id')!) {
    return c.json({ error: 'Not found' }, 404);
  }
  db.delete(screenSnapshots).where(eq(screenSnapshots.id, snap.id)).run();
  return c.json({ ok: true });
});

// ---- 0-Token Clickable Prototype ZIP & Design Tokens Export ----
projectsRoutes.get('/:id/export/prototype', async (c) => {
  const id = c.req.param('id');
  const project = db.select().from(projects).where(eq(projects.id, id)).get();
  if (!project) return c.json({ error: 'Not found' }, 404);

  const screenRows = listScreens(id);
  const assetRows = db.select().from(assets).where(eq(assets.projectId, id)).all();
  const buf = await buildPrototypeZip(project, screenRows, assetRows, UPLOADS_DIR);

  const safeName =
    project.name
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'kanvasforge';
  c.header('Content-Type', 'application/zip');
  c.header('Content-Disposition', `attachment; filename="${safeName}-prototype.zip"`);
  return c.body(new Uint8Array(buf));
});

projectsRoutes.get('/:id/export/tokens', (c) => {
  const id = c.req.param('id');
  const project = db.select().from(projects).where(eq(projects.id, id)).get();
  if (!project) return c.json({ error: 'Not found' }, 404);

  const result = extractProjectDesignTokens(project, listScreens(id));
  const format = c.req.query('format');
  const download = c.req.query('download') === '1';

  if (format === 'css' || format === 'tailwind-v4' || format === 'tailwind-v3' || format === 'json') {
    const fileMap = {
      css: { content: result.files.css, name: 'tokens.css', mime: 'text/css; charset=utf-8' },
      'tailwind-v4': { content: result.files.tailwindV4, name: 'theme.css', mime: 'text/css; charset=utf-8' },
      'tailwind-v3': {
        content: result.files.tailwindV3,
        name: 'tailwind.config.js',
        mime: 'application/javascript; charset=utf-8',
      },
      json: { content: result.files.w3cJson, name: 'tokens.json', mime: 'application/json; charset=utf-8' },
    } as const;
    const picked = fileMap[format];
    c.header('Content-Type', picked.mime);
    if (download) c.header('Content-Disposition', `attachment; filename="${picked.name}"`);
    return c.body(picked.content);
  }

  return c.json(result);
});

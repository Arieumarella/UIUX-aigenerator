import { Hono } from 'hono';
import crypto from 'node:crypto';
import { db, nowMs } from '../db/index.js';
import { projects, screens, screenSnapshots, comments } from '../db/schema.js';
import { eq, asc, and } from 'drizzle-orm';
import { requireAuth } from '../middleware/auth.js';
import { extractDna } from '../services/skillEngine.js';
import type { Platform, TargetStack } from '../../shared/types.js';

export const projectsRoutes = new Hono();
projectsRoutes.use('*', requireAuth);

const VALID_PLATFORMS: Platform[] = ['web', 'mobile', 'desktop', 'responsive'];
const VALID_STACKS: TargetStack[] = ['html', 'react', 'vue', 'svelte'];

// ---- Projects CRUD ----
projectsRoutes.get('/', (c) => {
  const rows = db.select({
    id: projects.id, name: projects.name, description: projects.description,
    platform: projects.platform, targetStack: projects.targetStack,
    stylePreset: projects.stylePreset, createdAt: projects.createdAt, updatedAt: projects.updatedAt,
  }).from(projects).orderBy(projects.updatedAt).all();
  return c.json(rows.reverse());
});

projectsRoutes.get('/:id', (c) => {
  const project = db.select().from(projects).where(eq(projects.id, c.req.param('id'))).get();
  if (!project) return c.json({ error: 'Not found' }, 404);
  return c.json(project);
});

projectsRoutes.post('/', async (c) => {
  const body = await c.req.json<{
    name?: string; description?: string; platform?: Platform; targetStack?: TargetStack;
    stylePreset?: string; prdMarkdown?: string;
  }>().catch(() => null);
  const name = body?.name?.trim();
  if (!name) return c.json({ error: 'Name required' }, 400);
  if (!body?.platform || !VALID_PLATFORMS.includes(body.platform)) return c.json({ error: 'Invalid platform' }, 400);
  if (!body?.targetStack || !VALID_STACKS.includes(body.targetStack)) return c.json({ error: 'Invalid targetStack' }, 400);
  const id = crypto.randomUUID();
  db.insert(projects).values({
    id, name, description: body.description?.trim() || null,
    platform: body.platform, targetStack: body.targetStack,
    stylePreset: body.stylePreset || 'clean-saas',
    prdMarkdown: body.prdMarkdown || '',
    createdAt: nowMs(), updatedAt: nowMs(),
  }).run();
  return c.json({ ok: true, id });
});

projectsRoutes.put('/:id', async (c) => {
  const id = c.req.param('id');
  const project = db.select().from(projects).where(eq(projects.id, id)).get();
  if (!project) return c.json({ error: 'Not found' }, 404);
  const body = await c.req.json<{
    name?: string; description?: string; stylePreset?: string; prdMarkdown?: string;
    designTokensJson?: string; sitemapJson?: string; disabledSkillIdsJson?: string;
  }>().catch(() => null);
  if (!body) return c.json({ error: 'Invalid body' }, 400);
  const patch: Record<string, unknown> = { updatedAt: nowMs() };
  if (body.name?.trim()) patch.name = body.name.trim();
  if (body.description !== undefined) patch.description = body.description;
  if (body.stylePreset) patch.stylePreset = body.stylePreset;
  if (body.prdMarkdown !== undefined) patch.prdMarkdown = body.prdMarkdown;
  if (body.designTokensJson !== undefined) { try { JSON.parse(body.designTokensJson); patch.designTokensJson = body.designTokensJson; } catch { return c.json({ error: 'Invalid designTokensJson' }, 400); } }
  if (body.sitemapJson !== undefined) { try { JSON.parse(body.sitemapJson); patch.sitemapJson = body.sitemapJson; } catch { return c.json({ error: 'Invalid sitemapJson' }, 400); } }
  if (body.disabledSkillIdsJson !== undefined) { try { JSON.parse(body.disabledSkillIdsJson); patch.disabledSkillIdsJson = body.disabledSkillIdsJson; } catch { return c.json({ error: 'Invalid disabledSkillIdsJson' }, 400); } }
  db.update(projects).set(patch).where(eq(projects.id, id)).run();
  return c.json({ ok: true });
});

projectsRoutes.delete('/:id', (c) => {
  const id = c.req.param('id');
  const project = db.select().from(projects).where(eq(projects.id, id)).get();
  if (!project) return c.json({ error: 'Not found' }, 404);
  db.delete(projects).where(eq(projects.id, id)).run();
  const dir = process.env.KF_UPLOADS_DIR || '/data/uploads';
  try { fs.rmSync(path.join(dir, id), { recursive: true, force: true }); } catch { /* */ }
  return c.json({ ok: true });
});

import fs from 'node:fs';
import path from 'node:path';

// ---- Screens ----
function listScreens(projectId: string) {
  return db.select().from(screens).where(eq(screens.projectId, projectId)).orderBy(asc(screens.orderIndex)).all();
}

projectsRoutes.get('/:id/screens', (c) => {
  return c.json(listScreens(c.req.param('id')));
});

projectsRoutes.post('/:id/screens', async (c) => {
  const projectId = c.req.param('id');
  const project = db.select().from(projects).where(eq(projects.id, projectId)).get();
  if (!project) return c.json({ error: 'Not found' }, 404);
  const body = await c.req.json<{ slug?: string; title?: string; description?: string; htmlContent?: string }>().catch(() => null);
  const slug = body?.slug?.trim().toLowerCase().replace(/[^a-z0-9-]/g, '-') || `screen-${Date.now()}`;
  const title = body?.title?.trim() || slug;
  if (!slug) return c.json({ error: 'Slug required' }, 400);
  const existing = db.select().from(screens).where(and(eq(screens.projectId, projectId), eq(screens.slug, slug))).get();
  if (existing) return c.json({ error: 'Slug already exists' }, 409);
  const count = listScreens(projectId).length;
  const id = crypto.randomUUID();
  db.insert(screens).values({
    id, projectId, slug, title, description: body?.description || null,
    orderIndex: count, htmlContent: body?.htmlContent || '',
    createdAt: nowMs(), updatedAt: nowMs(),
  }).run();
  return c.json({ ok: true, id, slug });
});

projectsRoutes.get('/:id/screens/:screenId', (c) => {
  const screen = db.select().from(screens).where(eq(screens.id, c.req.param('screenId'))).get();
  if (!screen || screen.projectId !== c.req.param('id')) return c.json({ error: 'Not found' }, 404);
  return c.json(screen);
});

projectsRoutes.put('/:id/screens/:screenId', async (c) => {
  const projectId = c.req.param('id');
  const screenId = c.req.param('screenId');
  const screen = db.select().from(screens).where(eq(screens.id, screenId)).get();
  if (!screen || screen.projectId !== projectId) return c.json({ error: 'Not found' }, 404);
  const body = await c.req.json<{
    title?: string; description?: string; htmlContent?: string; statesJson?: string;
    lintReportJson?: string; snapshotLabel?: string;
  }>().catch(() => null);
  if (!body) return c.json({ error: 'Invalid body' }, 400);
  const patch: Record<string, unknown> = { updatedAt: nowMs() };
  if (body.title?.trim()) patch.title = body.title.trim();
  if (body.description !== undefined) patch.description = body.description;
  if (body.lintReportJson !== undefined) { try { JSON.parse(body.lintReportJson); patch.lintReportJson = body.lintReportJson; } catch { return c.json({ error: 'Invalid lintReportJson' }, 400); } }
  if (body.statesJson !== undefined) { try { JSON.parse(body.statesJson); patch.statesJson = body.statesJson; } catch { return c.json({ error: 'Invalid statesJson' }, 400); } }
  if (body.htmlContent !== undefined && body.htmlContent !== screen.htmlContent) {
    patch.htmlContent = body.htmlContent;
    if (screen.htmlContent && body.snapshotLabel) {
      const last = db.select().from(screenSnapshots).where(eq(screenSnapshots.screenId, screenId)).all().length;
      db.insert(screenSnapshots).values({
        id: crypto.randomUUID(), screenId, versionNumber: last + 1, label: body.snapshotLabel,
        htmlContent: screen.htmlContent, statesJson: screen.statesJson, createdAt: nowMs(),
      }).run();
    }
  }
  db.update(screens).set(patch).where(eq(screens.id, screenId)).run();
  return c.json({ ok: true });
});

projectsRoutes.delete('/:id/screens/:screenId', (c) => {
  const screenId = c.req.param('screenId');
  const screen = db.select().from(screens).where(eq(screens.id, screenId)).get();
  if (!screen || screen.projectId !== c.req.param('id')) return c.json({ error: 'Not found' }, 404);
  db.delete(screens).where(eq(screens.id, screenId)).run();
  return c.json({ ok: true });
});

// ---- Comments (pin) ----
projectsRoutes.get('/:id/comments', (c) => {
  const rows = db.select().from(comments).where(eq(comments.projectId, c.req.param('id'))).all();
  return c.json(rows.reverse());
});

projectsRoutes.post('/:id/comments', async (c) => {
  const projectId = c.req.param('id');
  const body = await c.req.json<{
    screenId?: string; targetUid?: string; elementTag?: string; elementSnippet?: string;
    pinXPct?: number; pinYPct?: number; authorName?: string; instruction?: string; applyGlobally?: boolean;
  }>().catch(() => null);
  if (!body?.screenId) return c.json({ error: 'screenId required' }, 400);
  const screen = db.select().from(screens).where(eq(screens.id, body.screenId)).get();
  if (!screen || screen.projectId !== projectId) return c.json({ error: 'Invalid screenId' }, 400);
  if (!body?.targetUid || !body.instruction?.trim()) return c.json({ error: 'targetUid & instruction required' }, 400);
  if (typeof body.pinXPct !== 'number' || typeof body.pinYPct !== 'number') return c.json({ error: 'pin coordinates required' }, 400);
  const id = crypto.randomUUID();
  db.insert(comments).values({
    id, projectId, screenId: screen.id,
    targetUid: body.targetUid, elementTag: body.elementTag || null,
    elementSnippet: (body.elementSnippet || '').slice(0, 500),
    pinXPct: Math.max(0, Math.min(100, body.pinXPct)), pinYPct: Math.max(0, Math.min(100, body.pinYPct)),
    authorName: (body.authorName || 'Admin').slice(0, 60), instruction: body.instruction.trim().slice(0, 2000),
    applyGlobally: body.applyGlobally ? 1 : 0, status: 'open', createdAt: nowMs(),
  }).run();
  return c.json({ ok: true, id });
});

// Direct micro-edit persist (0 token) — replace single data-uid element
projectsRoutes.post('/:id/screens/:screenId/patch-element', async (c) => {
  const screenId = c.req.param('screenId');
  const screen = db.select().from(screens).where(eq(screens.id, screenId)).get();
  if (!screen || screen.projectId !== c.req.param('id')) return c.json({ error: 'Not found' }, 404);
  const body = await c.req.json<{ targetUid?: string; newHtml?: string }>().catch(() => null);
  if (!body?.targetUid || !body.newHtml) return c.json({ error: 'targetUid & newHtml required' }, 400);
  const escaped = body.targetUid.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`<([a-zA-Z][a-zA-Z0-9-]*)\\b[^>]*data-uid=["']${escaped}["'][^>]*>[\\s\\S]*?<\\/\\1>`);
  if (!re.test(screen.htmlContent)) return c.json({ error: `Element data-uid="${body.targetUid}" not found` }, 404);
  const last = db.select().from(screenSnapshots).where(eq(screenSnapshots.screenId, screenId)).all().length;
  db.insert(screenSnapshots).values({
    id: crypto.randomUUID(), screenId, versionNumber: last + 1, label: `direct edit: ${body.targetUid}`,
    htmlContent: screen.htmlContent, statesJson: screen.statesJson, createdAt: nowMs(),
  }).run();
  db.update(screens).set({ htmlContent: screen.htmlContent.replace(re, body.newHtml), updatedAt: nowMs() }).where(eq(screens.id, screenId)).run();
  return c.json({ ok: true });
});

// ---- DNA re-extract ----
projectsRoutes.post('/:id/dna/reextract', (c) => {
  const projectId = c.req.param('id');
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

projectsRoutes.post('/:id/screens/:screenId/snapshots/:snapId/restore', (c) => {
  const snap = db.select().from(screenSnapshots).where(eq(screenSnapshots.id, c.req.param('snapId'))).get();
  const screen = db.select().from(screens).where(eq(screens.id, c.req.param('screenId'))).get();
  if (!snap || !screen || snap.screenId !== screen.id || screen.projectId !== c.req.param('id')) return c.json({ error: 'Not found' }, 404);
  const last = db.select().from(screenSnapshots).where(eq(screenSnapshots.screenId, screen.id)).all().length;
  db.insert(screenSnapshots).values({
    id: crypto.randomUUID(), screenId: screen.id, versionNumber: last + 1, label: 'before restore',
    htmlContent: screen.htmlContent, statesJson: screen.statesJson, createdAt: nowMs(),
  }).run();
  db.update(screens).set({ htmlContent: snap.htmlContent, statesJson: snap.statesJson, updatedAt: nowMs() }).where(eq(screens.id, screen.id)).run();
  return c.json({ ok: true });
});

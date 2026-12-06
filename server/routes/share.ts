import { Hono } from 'hono';
import crypto from 'node:crypto';
import { db } from '../db/index.js';
import { assets, projects, screens, comments, aiJobs, shareLinks, skills, settings } from '../db/schema.js';
import { eq } from 'drizzle-orm';
import { requireAuth } from '../middleware/auth.js';
import { UPLOADS_DIR } from './assets.js';
import { getJob, createJob } from '../services/jobRunner.js';
import { composeSystemPrompt, pickModelForJob } from '../services/skillEngine.js';
import { getRouterConfig } from '../services/settingsService.js';
import type { JobType } from '../../shared/types.js';
import archiver from 'archiver';
import fs from 'node:fs';
import path from 'node:path';

export const shareRoutes = new Hono();

// ---- Admin endpoints (require auth) ----
shareRoutes.use('/admin/*', requireAuth);

shareRoutes.get('/admin/project/:projectId', (c) => {
  const rows = db.select().from(shareLinks).where(eq(shareLinks.projectId, c.req.param('projectId'))).all();
  return c.json(rows.map(({ pinHash, ...r }) => ({ ...r, hasPin: !!pinHash })));
});

shareRoutes.post('/admin/project/:projectId', async (c) => {
  const projectId = c.req.param('projectId');
  const project = db.select().from(projects).where(eq(projects.id, projectId)).get();
  if (!project) return c.json({ error: 'Not found' }, 404);
  const body = await c.req.json<{ pin?: string; allowComments?: boolean }>().catch(() => ({}) as { pin?: string; allowComments?: boolean });
  const pin = body?.pin?.trim();
  if (pin && !/^\d{4,8}$/.test(pin)) return c.json({ error: 'PIN must be 4-8 digits' }, 400);
  const token = crypto.randomBytes(16).toString('hex');
  const id = crypto.randomUUID();
  db.insert(shareLinks).values({
    id, projectId, token,
    pinHash: pin ? crypto.scryptSync(pin, token, 32).toString('hex') : null,
    allowComments: body?.allowComments !== false ? 1 : 0,
    isActive: 1, createdAt: Date.now(),
  }).run();
  return c.json({ ok: true, id, token });
});

shareRoutes.delete('/admin/link/:id', (c) => {
  const link = db.select().from(shareLinks).where(eq(shareLinks.id, c.req.param('id'))).get();
  if (!link) return c.json({ error: 'Not found' }, 404);
  db.delete(shareLinks).where(eq(shareLinks.id, link.id)).run();
  return c.json({ ok: true });
});

// ---- Public share access (PIN gate) ----
const attempts = new Map<string, number[]>();

shareRoutes.get('/:token', async (c) => {
  const link = db.select().from(shareLinks).where(eq(shareLinks.token, c.req.param('token'))).get();
  if (!link || !link.isActive) return c.json({ error: 'Invalid link' }, 404);
  const ip = c.req.header('CF-Connecting-IP') || 'unknown';
  const now = Date.now();
  const recent = (attempts.get(ip) || []).filter((t) => now - t < 15 * 60 * 1000);
  if (recent.length >= 5) return c.json({ error: 'Too many PIN attempts. Try again in 15 minutes.' }, 429);
  if (link.pinHash) {
    const body = await c.req.json<{ pin?: string }>().catch(() => ({ pin: c.req.query('pin') }));
    const pin = body?.pin || c.req.query('pin') || '';
    const hash = crypto.scryptSync(pin, link.token, 32).toString('hex');
    const ok = hash.length === link.pinHash.length &&
      crypto.timingSafeEqual(Buffer.from(hash), Buffer.from(link.pinHash));
    if (!ok) {
      recent.push(now); attempts.set(ip, recent);
      return c.json({ error: 'Invalid PIN', requiresPin: true }, 401);
    }
    attempts.delete(ip);
  }
  const project = db.select().from(projects).where(eq(projects.id, link.projectId)).get();
  if (!project) return c.json({ error: 'Not found' }, 404);
  const screenRows = db.select().from(screens).where(eq(screens.projectId, project.id)).all();
  const commentRows = db.select().from(comments).where(eq(comments.projectId, project.id)).all();
  return c.json({
    project: {
      id: project.id, name: project.name, description: project.description,
      platform: project.platform, targetStack: project.targetStack,
      designTokensJson: project.designTokensJson, sitemapJson: project.sitemapJson,
    },
    screens: screenRows.map(({ htmlContent, ...s }) => ({ ...s, hasHtml: !!htmlContent })),
    comments: link.allowComments ? commentRows.filter((cm) => cm.status !== 'resolved') : [],
  });
});

shareRoutes.get('/:token/screens/:screenId', (c) => {
  const link = db.select().from(shareLinks).where(eq(shareLinks.token, c.req.param('token'))).get();
  if (!link || !link.isActive) return c.json({ error: 'Invalid link' }, 404);
  const screen = db.select().from(screens).where(eq(screens.id, c.req.param('screenId'))).get();
  if (!screen || screen.projectId !== link.projectId) return c.json({ error: 'Not found' }, 404);
  return c.json({ id: screen.id, slug: screen.slug, title: screen.title, htmlContent: screen.htmlContent });
});

// Public asset serving through share token (used inside shared iframes)
shareRoutes.get('/:token/assets/:assetId', (c) => {
  const link = db.select().from(shareLinks).where(eq(shareLinks.token, c.req.param('token'))).get();
  if (!link || !link.isActive) return c.json({ error: 'Invalid link' }, 404);
  const asset = db.select().from(assets).where(eq(assets.id, c.req.param('assetId'))).get();
  if (!asset || asset.projectId !== link.projectId) return c.json({ error: 'Not found' }, 404);
  const fp = path.join(UPLOADS_DIR, asset.projectId, asset.filename);
  if (!fs.existsSync(fp)) return c.json({ error: 'File missing' }, 404);
  c.header('Content-Type', asset.mimeType);
  c.header('Cache-Control', 'public, max-age=86400');
  return c.body(fs.readFileSync(fp));
});

// Visitor comment via share link
shareRoutes.post('/:token/comments', async (c) => {
  const link = db.select().from(shareLinks).where(eq(shareLinks.token, c.req.param('token'))).get();
  if (!link || !link.isActive || !link.allowComments) return c.json({ error: 'Comments disabled' }, 403);
  if (link.pinHash) {
    // Require pin query param match
    const pin = c.req.query('pin') || '';
    const hash = crypto.scryptSync(pin, link.token, 32).toString('hex');
    if (hash !== link.pinHash) return c.json({ error: 'Invalid PIN' }, 401);
  }
  const body = await c.req.json<{
    screenId?: string; targetUid?: string; elementTag?: string; elementSnippet?: string;
    pinXPct?: number; pinYPct?: number; authorName?: string; instruction?: string;
  }>().catch(() => null);
  const screen = body?.screenId ? db.select().from(screens).where(eq(screens.id, body.screenId)).get() : null;
  if (!screen || screen.projectId !== link.projectId) return c.json({ error: 'Invalid screen' }, 400);
  if (!body?.targetUid || !body.instruction?.trim()) return c.json({ error: 'targetUid & instruction required' }, 400);
  if (typeof body.pinXPct !== 'number' || typeof body.pinYPct !== 'number') return c.json({ error: 'pin coordinates required' }, 400);
  const id = crypto.randomUUID();
  db.insert(comments).values({
    id, projectId: link.projectId, screenId: screen.id,
    targetUid: body.targetUid, elementTag: body.elementTag || null, elementSnippet: (body.elementSnippet || '').slice(0, 500),
    pinXPct: Math.max(0, Math.min(100, body.pinXPct)), pinYPct: Math.max(0, Math.min(100, body.pinYPct)),
    authorName: (body.authorName || 'Reviewer').slice(0, 60), instruction: body.instruction.trim().slice(0, 2000),
    status: 'open', createdAt: Date.now(),
  }).run();
  return c.json({ ok: true, id });
});

// Resolve / reopen comment
shareRoutes.post('/admin/comments/:commentId/:status', requireAuth, (c) => {
  const status = c.req.param('status')!;
  if (!['open', 'resolved'].includes(status)) return c.json({ error: 'Invalid status' }, 400);
  const comment = db.select().from(comments).where(eq(comments.id, c.req.param('commentId')!)).get();
  if (!comment) return c.json({ error: 'Not found' }, 404);
  db.update(comments).set({ status }).where(eq(comments.id, comment.id)).run();
  return c.json({ ok: true });
});

// ---- Backup / Restore (zip) ----
shareRoutes.get('/admin/backup/export', (c) => {
  const archive = archiver('zip', { zlib: { level: 9 } });
  c.header('Content-Type', 'application/zip');
  c.header('Content-Disposition', `attachment; filename="kanvasforge-backup-${new Date().toISOString().slice(0, 10)}.zip"`);
  // dump database
  const dump = {
    exportedAt: new Date().toISOString(),
    projects: db.select().from(projects).all(),
    screens: db.select().from(screens).all(),
    comments: db.select().from(comments).all(),
    assets: db.select().from(assets).all(),
    skills: db.select().from(skills).all(),
    settings: db.select().from(settings).all(),
  };
  archive.append(JSON.stringify(dump, null, 2), { name: 'kanvasforge-dump.json' });
  // uploads
  if (fs.existsSync(UPLOADS_DIR)) {
    archive.directory(UPLOADS_DIR, 'uploads');
  }
  archive.on('error', () => { /* client will see truncated zip */ });
  return new Response(archive as unknown as ReadableStream, {
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="kanvasforge-backup-${new Date().toISOString().slice(0, 10)}.zip"`,
    },
  });
});

shareRoutes.post('/admin/backup/restore', async (c) => {
  const form = await c.req.formData();
  const file = form.get('file') as File | null;
  if (!file) return c.json({ error: 'file required' }, 400);
  const AdmZip = null; // ponytail: gunakan unzip CLI via temp file
  const os = await import('node:os');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-restore-'));
  const zipPath = path.join(tmp, 'backup.zip');
  fs.writeFileSync(zipPath, Buffer.from(await file.arrayBuffer()));
  const { execSync } = await import('node:child_process');
  try {
    execSync(`unzip -o -q ${JSON.stringify(zipPath)} -d ${JSON.stringify(tmp)}`);
  } catch {
    fs.rmSync(tmp, { recursive: true, force: true });
    return c.json({ error: 'unzip failed (unzip binary not available or corrupt file)' }, 400);
  }
  const dumpPath = path.join(tmp, 'kanvasforge-dump.json');
  if (!fs.existsSync(dumpPath)) {
    fs.rmSync(tmp, { recursive: true, force: true });
    return c.json({ error: 'kanvasforge-dump.json not found in zip' }, 400);
  }
  try {
    const dump = JSON.parse(fs.readFileSync(dumpPath, 'utf-8'));
    for (const t of dump.projects || []) db.insert(projects).values(t).onConflictDoUpdate({ target: projects.id, set: t }).run();
    for (const t of dump.screens || []) db.insert(screens).values(t).onConflictDoUpdate({ target: screens.id, set: t }).run();
    for (const t of dump.comments || []) db.insert(comments).values(t).onConflictDoUpdate({ target: comments.id, set: t }).run();
    for (const t of dump.assets || []) db.insert(assets).values(t).onConflictDoUpdate({ target: assets.id, set: t }).run();
    for (const t of dump.skills || []) db.insert(skills).values(t).onConflictDoUpdate({ target: skills.id, set: t }).run();
    for (const t of dump.settings || []) db.insert(settings).values(t).onConflictDoUpdate({ target: settings.key, set: t }).run();
    const uploadsDir = path.join(tmp, 'uploads');
    if (fs.existsSync(uploadsDir)) fs.cpSync(uploadsDir, UPLOADS_DIR, { recursive: true });
    return c.json({ ok: true, projects: (dump.projects || []).length, screens: (dump.screens || []).length, assets: (dump.assets || []).length });
  } catch (err) {
    return c.json({ error: String((err as Error).message || err) }, 500);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

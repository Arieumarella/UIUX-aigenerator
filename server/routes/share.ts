import { Hono, type Context } from 'hono';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import archiver from 'archiver';
import AdmZip from 'adm-zip';
import { db, sqlite } from '../db/index.js';
import {
  assets,
  projects,
  screens,
  screenSnapshots,
  comments,
  shareLinks,
  skills,
  settings,
  screenMessages,
  components,
} from '../db/schema.js';
import { eq, asc } from 'drizzle-orm';
import { requireAuth, requireRole, clientIp } from '../middleware/auth.js';
import { UPLOADS_DIR, safeAssetPath } from './assets.js';
import { decryptSecret } from '../services/crypto.js';
import { getRouterConfig, saveRouterConfig } from '../services/settingsService.js';
import { isStr, str } from '../lib/validate.js';

export const shareRoutes = new Hono();

function verifySharePin(link: { pinHash: string | null; token: string }, pin: string): boolean {
  if (!link.pinHash) return true;
  const hash = crypto.scryptSync(pin, link.token, 32).toString('hex');
  return hash.length === link.pinHash.length && crypto.timingSafeEqual(Buffer.from(hash), Buffer.from(link.pinHash));
}

function escapeRegExp(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// ---- Admin endpoints (require auth + role) ----
shareRoutes.use('/admin/*', requireAuth);
shareRoutes.use('/admin/backup/*', requireRole('admin'));
shareRoutes.use('/admin/project/*', requireRole('admin', 'editor'));
shareRoutes.use('/admin/link/*', requireRole('admin', 'editor'));
shareRoutes.use('/admin/comments/*', requireRole('admin', 'editor'));

shareRoutes.get('/admin/project/:projectId', (c) => {
  const rows = db.select().from(shareLinks).where(eq(shareLinks.projectId, c.req.param('projectId'))).all();
  return c.json(rows.map(({ pinHash, ...r }) => ({ ...r, hasPin: !!pinHash })));
});

shareRoutes.post('/admin/project/:projectId', async (c) => {
  const projectId = c.req.param('projectId');
  const project = db.select().from(projects).where(eq(projects.id, projectId)).get();
  if (!project) return c.json({ error: 'Not found' }, 404);
  const body = await c.req.json<{ pin?: unknown; allowComments?: unknown }>().catch(() => null);
  const pin = str(body?.pin);
  if (pin && !/^\d{4,8}$/.test(pin)) return c.json({ error: 'PIN must be 4-8 digits' }, 400);
  const token = crypto.randomBytes(16).toString('hex');
  const id = crypto.randomUUID();
  db.insert(shareLinks)
    .values({
      id,
      projectId,
      token,
      pinHash: pin ? crypto.scryptSync(pin, token, 32).toString('hex') : null,
      allowComments: body?.allowComments !== false ? 1 : 0,
      isActive: 1,
      createdAt: Date.now(),
    })
    .run();
  return c.json({ ok: true, id, token });
});

shareRoutes.delete('/admin/link/:id', (c) => {
  const link = db.select().from(shareLinks).where(eq(shareLinks.id, c.req.param('id'))).get();
  if (!link) return c.json({ error: 'Not found' }, 404);
  db.delete(shareLinks).where(eq(shareLinks.id, link.id)).run();
  return c.json({ ok: true });
});

// Resolve / reopen comment
shareRoutes.post('/admin/comments/:commentId/:status', (c) => {
  const status = c.req.param('status')!;
  if (!['open', 'resolved'].includes(status)) return c.json({ error: 'Invalid status' }, 400);
  const comment = db.select().from(comments).where(eq(comments.id, c.req.param('commentId')!)).get();
  if (!comment) return c.json({ error: 'Not found' }, 404);
  db.update(comments).set({ status }).where(eq(comments.id, comment.id)).run();
  return c.json({ ok: true });
});

// ---- Backup / Restore (cross-platform ZIP) ----
shareRoutes.get('/admin/backup/export', async (c) => {
  const includeSecrets = c.req.query('includeSecrets') === '1';
  const archive = archiver('zip', { zlib: { level: 9 } });
  const chunks: Buffer[] = [];
  const done = new Promise<Buffer>((resolve, reject) => {
    archive.on('data', (chunk: Buffer) => chunks.push(chunk));
    archive.on('end', () => resolve(Buffer.concat(chunks)));
    archive.on('error', reject);
  });

  const safeSettings = db
    .select()
    .from(settings)
    .all()
    .map((row) => {
      if (row.key !== 'router_config') return row;
      try {
        const parsed = JSON.parse(row.valueJson) as { apiKey?: string; [k: string]: unknown };
        parsed.apiKey = includeSecrets ? decryptSecret(parsed.apiKey || '') : '';
        return { ...row, valueJson: JSON.stringify(parsed) };
      } catch {
        return row;
      }
    });

  const dump = {
    exportedAt: new Date().toISOString(),
    projects: db.select().from(projects).all(),
    screens: db.select().from(screens).all(),
    screenSnapshots: db.select().from(screenSnapshots).all(),
    comments: db.select().from(comments).all(),
    assets: db.select().from(assets).all(),
    skills: db.select().from(skills).all(),
    settings: safeSettings,
    screenMessages: db.select().from(screenMessages).all(),
    components: db.select().from(components).all(),
    shareLinks: db.select().from(shareLinks).all(),
  };

  archive.append(JSON.stringify(dump, null, 2), { name: 'kanvasforge-dump.json' });
  if (fs.existsSync(UPLOADS_DIR)) {
    archive.directory(UPLOADS_DIR, 'uploads');
  }
  await archive.finalize();
  const zipBuffer = await done;

  return new Response(new Uint8Array(zipBuffer), {
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="kanvasforge-backup-${new Date().toISOString().slice(0, 10)}.zip"`,
    },
  });
});

shareRoutes.post('/admin/backup/restore', async (c) => {
  const form = await c.req.formData().catch(() => null);
  if (!form) return c.json({ error: 'Multipart form-data required' }, 400);
  const file = form.get('file');
  if (!file || typeof file === 'string') return c.json({ error: 'file required' }, 400);

  let zip: AdmZip;
  try {
    zip = new AdmZip(Buffer.from(await file.arrayBuffer()));
  } catch {
    return c.json({ error: 'File ZIP tidak valid atau rusak' }, 400);
  }

  const dumpEntry = zip.getEntry('kanvasforge-dump.json');
  if (!dumpEntry) {
    return c.json({ error: 'kanvasforge-dump.json not found in zip' }, 400);
  }

  try {
    const dump = JSON.parse(dumpEntry.getData().toString('utf-8'));
    if (!dump || typeof dump !== 'object' || Array.isArray(dump)) {
      return c.json({ error: 'Format kanvasforge-dump.json tidak valid' }, 400);
    }
    const dumpKeys = [
      'projects', 'screens', 'screenSnapshots', 'comments', 'assets',
      'skills', 'settings', 'screenMessages', 'components', 'shareLinks',
    ];
    for (const key of dumpKeys) {
      if (dump[key] === undefined) continue;
      if (!Array.isArray(dump[key])) {
        return c.json({ error: `Field ${key} harus berupa array` }, 400);
      }
      if (dump[key].some((row: unknown) => !row || typeof row !== 'object' || Array.isArray(row))) {
        return c.json({ error: `Field ${key} berisi baris tidak valid` }, 400);
      }
    }
    const projectsRows = (dump.projects || []) as Record<string, unknown>[];
    const screensRows = (dump.screens || []) as Record<string, unknown>[];
    const commentsRows = (dump.comments || []) as Record<string, unknown>[];
    const assetsRows = (dump.assets || []) as Record<string, unknown>[];
    const settingsRows = (dump.settings || []) as Record<string, unknown>[];
    for (const r of [...projectsRows, ...screensRows, ...commentsRows, ...assetsRows]) {
      if (typeof r.id !== 'string' || !r.id) return c.json({ error: 'Baris dump tanpa id valid' }, 400);
    }
    for (const r of settingsRows) {
      if (typeof r.key !== 'string' || typeof r.valueJson !== 'string') {
        return c.json({ error: 'Baris settings dump tidak valid' }, 400);
      }
    }

    const restoreUploads = () => {
      const uploadsRoot = path.resolve(UPLOADS_DIR);
      for (const entry of zip.getEntries()) {
        if (entry.isDirectory) continue;
        const entryName = entry.entryName.replace(/\\/g, '/');
        if (!entryName.startsWith('uploads/')) continue;
        const rel = entryName.slice('uploads/'.length);
        if (!rel || rel.includes('..') || path.isAbsolute(rel)) continue;
        const dest = path.resolve(uploadsRoot, rel);
        if (!dest.startsWith(uploadsRoot + path.sep)) continue;
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.writeFileSync(dest, entry.getData());
      }
    };

    sqlite.transaction(() => {
      for (const t of projectsRows) {
        db.insert(projects).values(t as typeof projects.$inferInsert).onConflictDoUpdate({ target: projects.id, set: t }).run();
      }
      for (const t of dump.screens || []) {
        db.insert(screens).values(t).onConflictDoUpdate({ target: screens.id, set: t }).run();
      }
      for (const t of dump.screenSnapshots || []) {
        db.insert(screenSnapshots).values(t).onConflictDoUpdate({ target: screenSnapshots.id, set: t }).run();
      }
      for (const t of commentsRows) {
        db.insert(comments).values(t as typeof comments.$inferInsert).onConflictDoUpdate({ target: comments.id, set: t }).run();
      }
      for (const t of assetsRows) {
        db.insert(assets).values(t as typeof assets.$inferInsert).onConflictDoUpdate({ target: assets.id, set: t }).run();
      }
      for (const t of dump.skills || []) {
        db.insert(skills).values(t).onConflictDoUpdate({ target: skills.id, set: t }).run();
      }
      for (const raw of settingsRows) {
        const t = raw as { key: string; valueJson: string; [k: string]: unknown };
        if (t.key === 'router_config') {
          try {
            const parsed = JSON.parse(t.valueJson || '{}') as { apiKey?: string; [k: string]: unknown };
            if (!parsed.apiKey) {
              parsed.apiKey = getRouterConfig().apiKey;
            }
            saveRouterConfig(parsed);
            continue;
          } catch {
            // fallback to direct insert
          }
        }
        db.insert(settings).values(t as typeof settings.$inferInsert).onConflictDoUpdate({ target: settings.key, set: t }).run();
      }
      for (const t of dump.screenMessages || []) {
        db.insert(screenMessages).values(t).onConflictDoUpdate({ target: screenMessages.id, set: t }).run();
      }
      for (const t of dump.components || []) {
        db.insert(components).values(t).onConflictDoUpdate({ target: components.id, set: t }).run();
      }
      for (const t of dump.shareLinks || []) {
        db.insert(shareLinks).values(t).onConflictDoUpdate({ target: shareLinks.id, set: t }).run();
      }
    })();
    restoreUploads();

    return c.json({
      ok: true,
      projects: projectsRows.length,
      screens: screensRows.length,
      assets: assetsRows.length,
    });
  } catch (err) {
    return c.json({ error: `Gagal restore backup: ${String((err as Error).message || err)}` }, 400);
  }
});

// ---- Public share access (PIN gate with shared rate limiter) ----
const attempts = new Map<string, number[]>();
const PIN_WINDOW_MS = 15 * 60 * 1000;
const MAX_PIN_KEYS = 5000;

function checkSharePin(
  c: Context,
  link: { pinHash: string | null; token: string },
): { pin: string; blocked?: Response } {
  const pin = c.req.query('pin') || c.req.header('X-Share-Pin') || '';
  if (!link.pinHash) return { pin };

  const key = `${link.token}:${clientIp(c)}`;
  const now = Date.now();
  if (attempts.size > MAX_PIN_KEYS) {
    for (const [k, ts] of attempts) {
      if (ts.every((t) => now - t >= PIN_WINDOW_MS)) attempts.delete(k);
      if (attempts.size <= MAX_PIN_KEYS) break;
    }
    while (attempts.size > MAX_PIN_KEYS) {
      attempts.delete(attempts.keys().next().value as string);
    }
  }
  const recent = (attempts.get(key) || []).filter((t) => now - t < PIN_WINDOW_MS);
  if (recent.length >= 5) {
    const retryAfter = Math.ceil((recent[0] + PIN_WINDOW_MS - now) / 1000);
    return {
      pin,
      blocked: c.json({ error: 'Too many PIN attempts. Try again in 15 minutes.' }, 429, {
        'Retry-After': String(Math.max(1, retryAfter)),
      }),
    };
  }
  if (!verifySharePin(link, pin)) {
    recent.push(now);
    attempts.set(key, recent);
    return { pin, blocked: c.json({ error: 'Invalid PIN', requiresPin: true }, 401) };
  }
  attempts.delete(key);
  return { pin };
}

shareRoutes.get('/:token', async (c) => {
  const link = db.select().from(shareLinks).where(eq(shareLinks.token, c.req.param('token'))).get();
  if (!link || !link.isActive) return c.json({ error: 'Invalid link' }, 404);
  const { blocked } = checkSharePin(c, link);
  if (blocked) return blocked;

  const project = db.select().from(projects).where(eq(projects.id, link.projectId)).get();
  if (!project) return c.json({ error: 'Not found' }, 404);
  const screenRows = db
    .select()
    .from(screens)
    .where(eq(screens.projectId, project.id))
    .orderBy(asc(screens.orderIndex))
    .all();
  const commentRows = db.select().from(comments).where(eq(comments.projectId, project.id)).all();
  return c.json({
    project: {
      id: project.id,
      name: project.name,
      description: project.description,
      platform: project.platform,
      targetStack: project.targetStack,
      designTokensJson: project.designTokensJson,
      sitemapJson: project.sitemapJson,
    },
    allowComments: !!link.allowComments,
    screens: screenRows.map(({ htmlContent, ...s }) => ({ ...s, hasHtml: !!htmlContent })),
    comments: link.allowComments
      ? commentRows.filter((cm) => cm.status !== 'resolved' && cm.source === 'share')
      : [],
  });
});

shareRoutes.get('/:token/screens/:screenId', (c) => {
  const link = db.select().from(shareLinks).where(eq(shareLinks.token, c.req.param('token'))).get();
  if (!link || !link.isActive) return c.json({ error: 'Invalid link' }, 404);
  const { pin, blocked } = checkSharePin(c, link);
  if (blocked) return blocked;

  const screen = db.select().from(screens).where(eq(screens.id, c.req.param('screenId'))).get();
  if (!screen || screen.projectId !== link.projectId) return c.json({ error: 'Not found' }, 404);

  const pinQuery = link.pinHash && pin ? `?pin=${encodeURIComponent(pin)}` : '';
  const rewrittenHtml = screen.htmlContent.replace(
    new RegExp(`/api/assets/${escapeRegExp(link.projectId)}/([a-zA-Z0-9-]+)`, 'g'),
    (_m, assetId: string) => `/api/share/${link.token}/assets/${assetId}${pinQuery}`,
  );

  return c.json({ id: screen.id, slug: screen.slug, title: screen.title, htmlContent: rewrittenHtml });
});

// Public asset serving through share token (used inside shared iframes)
shareRoutes.get('/:token/assets/:assetId', (c) => {
  const link = db.select().from(shareLinks).where(eq(shareLinks.token, c.req.param('token'))).get();
  if (!link || !link.isActive) return c.json({ error: 'Invalid link' }, 404);
  const { blocked } = checkSharePin(c, link);
  if (blocked) return blocked;

  const asset = db.select().from(assets).where(eq(assets.id, c.req.param('assetId'))).get();
  if (!asset || asset.projectId !== link.projectId) return c.json({ error: 'Not found' }, 404);
  const fp = safeAssetPath(asset.projectId, asset.filename);
  if (!fp || !fs.existsSync(fp)) return c.json({ error: 'File missing' }, 404);
  c.header('Content-Type', asset.mimeType);
  c.header('Cache-Control', 'public, max-age=86400');
  if (asset.mimeType === 'image/svg+xml') c.header('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'");
  return c.body(fs.readFileSync(fp));
});

// Visitor comment via share link
shareRoutes.post('/:token/comments', async (c) => {
  const link = db.select().from(shareLinks).where(eq(shareLinks.token, c.req.param('token'))).get();
  if (!link || !link.isActive || !link.allowComments) return c.json({ error: 'Comments disabled' }, 403);
  const { blocked } = checkSharePin(c, link);
  if (blocked) return blocked;

  const body = await c.req
    .json<{
      screenId?: unknown;
      targetUid?: unknown;
      elementTag?: unknown;
      elementSnippet?: unknown;
      pinXPct?: unknown;
      pinYPct?: unknown;
      authorName?: unknown;
      instruction?: unknown;
    }>()
    .catch(() => null);
  if (!body || typeof body !== 'object' || Array.isArray(body)) return c.json({ error: 'Invalid body' }, 400);
  const screen = isStr(body.screenId) && body.screenId ? db.select().from(screens).where(eq(screens.id, body.screenId)).get() : null;
  if (!screen || screen.projectId !== link.projectId) return c.json({ error: 'Invalid screen' }, 400);
  const targetUid = isStr(body.targetUid) ? body.targetUid : '';
  const instruction = isStr(body.instruction) ? body.instruction.trim() : '';
  if (!targetUid || !instruction) return c.json({ error: 'targetUid & instruction required' }, 400);
  if (typeof body.pinXPct !== 'number' || typeof body.pinYPct !== 'number' || !Number.isFinite(body.pinXPct) || !Number.isFinite(body.pinYPct)) {
    return c.json({ error: 'pin coordinates required' }, 400);
  }

  const id = crypto.randomUUID();
  db.insert(comments)
    .values({
      id,
      projectId: link.projectId,
      screenId: screen.id,
      targetUid,
      elementTag: isStr(body.elementTag) && body.elementTag ? body.elementTag.slice(0, 40) : null,
      elementSnippet: (isStr(body.elementSnippet) ? body.elementSnippet : '').slice(0, 500),
      pinXPct: Math.max(0, Math.min(100, body.pinXPct)),
      pinYPct: Math.max(0, Math.min(100, body.pinYPct)),
      authorName: ((isStr(body.authorName) && body.authorName.trim()) || 'Reviewer').slice(0, 60),
      instruction: instruction.slice(0, 2000),
      status: 'open',
      source: 'share',
      createdAt: Date.now(),
    })
    .run();
  return c.json({ ok: true, id });
});

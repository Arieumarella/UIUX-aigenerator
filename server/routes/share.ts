import { Hono, type Context } from 'hono';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import archiver from 'archiver';
import AdmZip from 'adm-zip';
import { db } from '../db/index.js';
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
import { UPLOADS_DIR } from './assets.js';
import { decryptSecret } from '../services/crypto.js';
import { getRouterConfig, saveRouterConfig } from '../services/settingsService.js';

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
  const body = await c.req.json<{ pin?: string; allowComments?: boolean }>().catch(() => ({}) as { pin?: string; allowComments?: boolean });
  const pin = body?.pin?.trim();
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
  const form = await c.req.formData();
  const file = form.get('file') as File | null;
  if (!file) return c.json({ error: 'file required' }, 400);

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

    for (const t of dump.projects || []) {
      db.insert(projects).values(t).onConflictDoUpdate({ target: projects.id, set: t }).run();
    }
    for (const t of dump.screens || []) {
      db.insert(screens).values(t).onConflictDoUpdate({ target: screens.id, set: t }).run();
    }
    for (const t of dump.screenSnapshots || []) {
      db.insert(screenSnapshots).values(t).onConflictDoUpdate({ target: screenSnapshots.id, set: t }).run();
    }
    for (const t of dump.comments || []) {
      db.insert(comments).values(t).onConflictDoUpdate({ target: comments.id, set: t }).run();
    }
    for (const t of dump.assets || []) {
      db.insert(assets).values(t).onConflictDoUpdate({ target: assets.id, set: t }).run();
    }
    for (const t of dump.skills || []) {
      db.insert(skills).values(t).onConflictDoUpdate({ target: skills.id, set: t }).run();
    }
    for (const t of dump.settings || []) {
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
      db.insert(settings).values(t).onConflictDoUpdate({ target: settings.key, set: t }).run();
    }
    for (const t of dump.screenMessages || []) {
      db.insert(screenMessages).values(t).onConflictDoUpdate({ target: screenMessages.id, set: t }).run();
    }
    for (const t of dump.components || []) {
      db.insert(components).values(t).onConflictDoUpdate({ target: components.id, set: t }).run();
    }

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

    return c.json({
      ok: true,
      projects: (dump.projects || []).length,
      screens: (dump.screens || []).length,
      assets: (dump.assets || []).length,
    });
  } catch (err) {
    return c.json({ error: String((err as Error).message || err) }, 500);
  }
});

// ---- Public share access (PIN gate with shared rate limiter) ----
const attempts = new Map<string, number[]>();
const PIN_WINDOW_MS = 15 * 60 * 1000;

function checkSharePin(
  c: Context,
  link: { pinHash: string | null; token: string },
): { pin: string; blocked?: Response } {
  const pin = c.req.query('pin') || c.req.header('X-Share-Pin') || '';
  if (!link.pinHash) return { pin };

  const key = `${link.token}:${clientIp(c)}`;
  const now = Date.now();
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
    comments: link.allowComments ? commentRows.filter((cm) => cm.status !== 'resolved') : [],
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
  const { blocked } = checkSharePin(c, link);
  if (blocked) return blocked;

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
    }>()
    .catch(() => null);
  const screen = body?.screenId ? db.select().from(screens).where(eq(screens.id, body.screenId)).get() : null;
  if (!screen || screen.projectId !== link.projectId) return c.json({ error: 'Invalid screen' }, 400);
  if (!body?.targetUid || !body.instruction?.trim()) return c.json({ error: 'targetUid & instruction required' }, 400);
  if (typeof body.pinXPct !== 'number' || typeof body.pinYPct !== 'number') return c.json({ error: 'pin coordinates required' }, 400);

  const id = crypto.randomUUID();
  db.insert(comments)
    .values({
      id,
      projectId: link.projectId,
      screenId: screen.id,
      targetUid: body.targetUid,
      elementTag: body.elementTag || null,
      elementSnippet: (body.elementSnippet || '').slice(0, 500),
      pinXPct: Math.max(0, Math.min(100, body.pinXPct)),
      pinYPct: Math.max(0, Math.min(100, body.pinYPct)),
      authorName: (body.authorName || 'Reviewer').slice(0, 60),
      instruction: body.instruction.trim().slice(0, 2000),
      status: 'open',
      createdAt: Date.now(),
    })
    .run();
  return c.json({ ok: true, id });
});

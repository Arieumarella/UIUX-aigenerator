import { Hono } from 'hono';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import archiver from 'archiver';
import AdmZip from 'adm-zip';
import { db, sqlite } from '../db/index.js';
import { assets, projects, screens, screenSnapshots, comments, shareLinks, skills, settings, screenMessages, components, } from '../db/schema.js';
import { eq, asc } from 'drizzle-orm';
import { requireAuth, requireRole, clientIp, rateLimit } from '../middleware/auth.js';
import { UPLOADS_DIR, safeAssetPath } from './assets.js';
import { decryptSecret, encryptSecret } from '../services/crypto.js';
import { saveRouterConfig } from '../services/settingsService.js';
import { isStr, str } from '../lib/validate.js';
export const shareRoutes = new Hono();
function verifySharePin(link, pin) {
    if (!link.pinHash)
        return true;
    const hash = crypto.scryptSync(pin, link.token, 32).toString('hex');
    return hash.length === link.pinHash.length && crypto.timingSafeEqual(Buffer.from(hash), Buffer.from(link.pinHash));
}
function escapeRegExp(s) {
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
    if (!project)
        return c.json({ error: 'Not found' }, 404);
    const body = await c.req.json().catch(() => null);
    const pin = str(body?.pin);
    if (pin && !/^\d{4,8}$/.test(pin))
        return c.json({ error: 'PIN must be 4-8 digits' }, 400);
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
    if (!link)
        return c.json({ error: 'Not found' }, 404);
    db.delete(shareLinks).where(eq(shareLinks.id, link.id)).run();
    return c.json({ ok: true });
});
// Resolve / reopen comment
shareRoutes.post('/admin/comments/:commentId/:status', (c) => {
    const status = c.req.param('status');
    if (!['open', 'resolved'].includes(status))
        return c.json({ error: 'Invalid status' }, 400);
    const comment = db.select().from(comments).where(eq(comments.id, c.req.param('commentId'))).get();
    if (!comment)
        return c.json({ error: 'Not found' }, 404);
    db.update(comments).set({ status }).where(eq(comments.id, comment.id)).run();
    return c.json({ ok: true });
});
// ---- Backup / Restore (cross-platform ZIP) ----
shareRoutes.get('/admin/backup/export', async (c) => {
    const includeSecrets = c.req.query('includeSecrets') === '1';
    const archive = archiver('zip', { zlib: { level: 9 } });
    const chunks = [];
    const done = new Promise((resolve, reject) => {
        archive.on('data', (chunk) => chunks.push(chunk));
        archive.on('end', () => resolve(Buffer.concat(chunks)));
        archive.on('error', reject);
    });
    const safeSettings = db
        .select()
        .from(settings)
        .all()
        .flatMap((row) => {
        if (row.key === 'mcp_token_enc') {
            if (!includeSecrets)
                return [];
            try {
                const encVal = JSON.parse(row.valueJson);
                return [{ ...row, valueJson: JSON.stringify(decryptSecret(encVal || '')) }];
            }
            catch {
                return [];
            }
        }
        if (row.key !== 'router_config')
            return [row];
        try {
            const parsed = JSON.parse(row.valueJson);
            parsed.apiKey = includeSecrets ? decryptSecret(parsed.apiKey || '') : '';
            return [{ ...row, valueJson: JSON.stringify(parsed) }];
        }
        catch {
            return [row];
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
    if (!form)
        return c.json({ error: 'Multipart form-data required' }, 400);
    const file = form.get('file');
    if (!file || typeof file === 'string')
        return c.json({ error: 'file required' }, 400);
    const MAX_ZIP_BYTES = 120 * 1024 * 1024;
    if (file.size > MAX_ZIP_BYTES) {
        return c.json({ error: 'Ukuran file backup ZIP melebihi batas (120 MB)' }, 400);
    }
    let zip;
    try {
        zip = new AdmZip(Buffer.from(await file.arrayBuffer()));
    }
    catch {
        return c.json({ error: 'File ZIP tidak valid atau rusak' }, 400);
    }
    const dumpEntry = zip.getEntry('kanvasforge-dump.json');
    if (!dumpEntry) {
        return c.json({ error: 'kanvasforge-dump.json not found in zip' }, 400);
    }
    const readZipEntryLimited = (entry, maxBytes) => {
        if (entry.header.method === 0) {
            const raw = entry.getCompressedData();
            return raw.byteLength <= maxBytes ? raw : null;
        }
        if (entry.header.method === 8) {
            try {
                return zlib.inflateRawSync(entry.getCompressedData(), { maxOutputLength: maxBytes });
            }
            catch {
                return null;
            }
        }
        return null;
    };
    const MAX_DUMP_BYTES = 50 * 1024 * 1024;
    const MAX_UPLOAD_FILES = 500;
    const MAX_SINGLE_UPLOAD_BYTES = 20 * 1024 * 1024;
    const MAX_TOTAL_UPLOAD_BYTES = 100 * 1024 * 1024;
    if (dumpEntry.header.size > MAX_DUMP_BYTES) {
        return c.json({ error: 'Ukuran kanvasforge-dump.json melebihi batas (50 MB)' }, 400);
    }
    const dumpBuf = readZipEntryLimited(dumpEntry, MAX_DUMP_BYTES);
    if (!dumpBuf) {
        return c.json({ error: 'Ukuran kanvasforge-dump.json melebihi batas (50 MB) atau metode kompresi tidak didukung' }, 400);
    }
    try {
        const dump = JSON.parse(dumpBuf.toString('utf-8'));
        if (!dump || typeof dump !== 'object' || Array.isArray(dump)) {
            return c.json({ error: 'Format kanvasforge-dump.json tidak valid' }, 400);
        }
        const dumpKeys = [
            'projects', 'screens', 'screenSnapshots', 'comments', 'assets',
            'skills', 'settings', 'screenMessages', 'components', 'shareLinks',
        ];
        for (const key of dumpKeys) {
            if (dump[key] === undefined)
                continue;
            if (!Array.isArray(dump[key])) {
                return c.json({ error: `Field ${key} harus berupa array` }, 400);
            }
            if (dump[key].some((row) => !row || typeof row !== 'object' || Array.isArray(row))) {
                return c.json({ error: `Field ${key} berisi baris tidak valid` }, 400);
            }
        }
        const projectsRows = (dump.projects || []);
        const screensRows = (dump.screens || []);
        const snapshotsRows = (dump.screenSnapshots || []);
        const commentsRows = (dump.comments || []);
        const assetsRows = (dump.assets || []);
        const skillsRows = (dump.skills || []);
        const messagesRows = (dump.screenMessages || []);
        const componentsRows = (dump.components || []);
        const shareLinksRows = (dump.shareLinks || []);
        const settingsRows = (dump.settings || []);
        const SAFE_ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/;
        for (const r of [
            ...projectsRows,
            ...screensRows,
            ...snapshotsRows,
            ...commentsRows,
            ...assetsRows,
            ...skillsRows,
            ...messagesRows,
            ...componentsRows,
            ...shareLinksRows,
        ]) {
            if (typeof r.id !== 'string' || !SAFE_ID_RE.test(r.id)) {
                return c.json({ error: 'Baris dump tanpa id aman/valid' }, 400);
            }
        }
        for (const r of settingsRows) {
            if (typeof r.key !== 'string' || typeof r.valueJson !== 'string') {
                return c.json({ error: 'Baris settings dump tidak valid' }, 400);
            }
        }
        const restoreUploads = () => {
            const uploadsRoot = path.resolve(UPLOADS_DIR);
            let count = 0;
            let restoredUploads = 0;
            let skippedUploads = 0;
            let totalBytes = 0;
            for (const entry of zip.getEntries()) {
                if (entry.isDirectory)
                    continue;
                const entryName = entry.entryName.replace(/\\/g, '/');
                if (!entryName.startsWith('uploads/'))
                    continue;
                if (++count > MAX_UPLOAD_FILES) {
                    skippedUploads++;
                    continue;
                }
                if (entry.header.size > MAX_SINGLE_UPLOAD_BYTES) {
                    skippedUploads++;
                    continue;
                }
                const rel = entryName.slice('uploads/'.length);
                const relParts = rel.split('/');
                if (!rel || path.isAbsolute(rel) || relParts.some((seg) => !seg || seg === '.' || seg === '..')) {
                    skippedUploads++;
                    continue;
                }
                const dest = path.resolve(uploadsRoot, rel);
                if (!dest.startsWith(uploadsRoot + path.sep)) {
                    skippedUploads++;
                    continue;
                }
                const data = readZipEntryLimited(entry, MAX_SINGLE_UPLOAD_BYTES);
                if (!data || totalBytes + data.byteLength > MAX_TOTAL_UPLOAD_BYTES) {
                    skippedUploads++;
                    continue;
                }
                try {
                    if (fs.existsSync(dest) && fs.lstatSync(dest).isSymbolicLink()) {
                        skippedUploads++;
                        continue;
                    }
                    const parentDir = path.dirname(dest);
                    if (fs.existsSync(parentDir) && fs.lstatSync(parentDir).isSymbolicLink()) {
                        skippedUploads++;
                        continue;
                    }
                    fs.mkdirSync(parentDir, { recursive: true });
                    fs.writeFileSync(dest, data);
                    totalBytes += data.byteLength;
                    restoredUploads++;
                }
                catch {
                    skippedUploads++;
                }
            }
            return { restoredUploads, skippedUploads };
        };
        sqlite.transaction(() => {
            for (const t of projectsRows) {
                db.insert(projects).values(t).onConflictDoUpdate({ target: projects.id, set: t }).run();
            }
            for (const t of dump.screens || []) {
                db.insert(screens).values(t).onConflictDoUpdate({ target: screens.id, set: t }).run();
            }
            for (const t of dump.screenSnapshots || []) {
                db.insert(screenSnapshots).values(t).onConflictDoUpdate({ target: screenSnapshots.id, set: t }).run();
            }
            for (const t of commentsRows) {
                db.insert(comments).values(t).onConflictDoUpdate({ target: comments.id, set: t }).run();
            }
            for (const t of assetsRows) {
                db.insert(assets).values(t).onConflictDoUpdate({ target: assets.id, set: t }).run();
            }
            for (const t of dump.skills || []) {
                db.insert(skills).values(t).onConflictDoUpdate({ target: skills.id, set: t }).run();
            }
            for (const raw of settingsRows) {
                const t = raw;
                if (t.key === 'mcp_token_enc') {
                    try {
                        const val = JSON.parse(t.valueJson || '""');
                        if (typeof val === 'string' && val.trim()) {
                            t.valueJson = JSON.stringify(encryptSecret(val.trim()));
                        }
                        else {
                            continue;
                        }
                    }
                    catch {
                        continue;
                    }
                }
                if (t.key === 'router_config') {
                    try {
                        const parsed = JSON.parse(t.valueJson || '{}');
                        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
                            continue;
                        const cfgObj = parsed;
                        // Delete empty/non-string apiKey so saveRouterConfig preserves existing encrypted secret even if decrypt fails.
                        if (typeof cfgObj.apiKey !== 'string' || !cfgObj.apiKey.trim()) {
                            delete cfgObj.apiKey;
                        }
                        saveRouterConfig(cfgObj);
                    }
                    catch {
                        // Skip malformed router_config instead of overwriting DB with corrupt JSON.
                    }
                    continue;
                }
                db.insert(settings).values(t).onConflictDoUpdate({ target: settings.key, set: t }).run();
            }
            for (const t of dump.screenMessages || []) {
                db.insert(screenMessages).values(t).onConflictDoUpdate({ target: screenMessages.id, set: t }).run();
            }
            for (const t of dump.components || []) {
                db.insert(components).values(t).onConflictDoUpdate({ target: components.id, set: t }).run();
            }
            for (const t of shareLinksRows) {
                if (typeof t.token === 'string' && t.token) {
                    const existingByToken = db
                        .select({ id: shareLinks.id })
                        .from(shareLinks)
                        .where(eq(shareLinks.token, t.token))
                        .get();
                    if (existingByToken && existingByToken.id !== t.id)
                        continue;
                }
                db.insert(shareLinks).values(t).onConflictDoUpdate({ target: shareLinks.id, set: t }).run();
            }
        })();
        const uploadStats = restoreUploads();
        return c.json({
            ok: true,
            projects: projectsRows.length,
            screens: screensRows.length,
            assets: assetsRows.length,
            restoredUploads: uploadStats.restoredUploads,
            skippedUploads: uploadStats.skippedUploads,
        });
    }
    catch (err) {
        return c.json({ error: `Gagal restore backup: ${String(err.message || err)}` }, 400);
    }
});
// ---- Public share access (PIN gate with shared rate limiter) ----
const attempts = new Map();
const PIN_WINDOW_MS = 15 * 60 * 1000;
const MAX_PIN_KEYS = 5000;
function checkSharePin(c, link) {
    const pin = c.req.query('pin') || c.req.header('X-Share-Pin') || '';
    if (!link.pinHash)
        return { pin };
    const key = `${link.token}:${clientIp(c)}`;
    const now = Date.now();
    if (attempts.size > MAX_PIN_KEYS) {
        for (const [k, ts] of attempts) {
            if (ts.every((t) => now - t >= PIN_WINDOW_MS))
                attempts.delete(k);
            if (attempts.size <= MAX_PIN_KEYS)
                break;
        }
        while (attempts.size > MAX_PIN_KEYS) {
            attempts.delete(attempts.keys().next().value);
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
    if (!link || !link.isActive)
        return c.json({ error: 'Invalid link' }, 404);
    const { blocked } = checkSharePin(c, link);
    if (blocked)
        return blocked;
    const project = db.select().from(projects).where(eq(projects.id, link.projectId)).get();
    if (!project)
        return c.json({ error: 'Not found' }, 404);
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
    if (!link || !link.isActive)
        return c.json({ error: 'Invalid link' }, 404);
    const { pin, blocked } = checkSharePin(c, link);
    if (blocked)
        return blocked;
    const screen = db.select().from(screens).where(eq(screens.id, c.req.param('screenId'))).get();
    if (!screen || screen.projectId !== link.projectId)
        return c.json({ error: 'Not found' }, 404);
    const pinQuery = link.pinHash && pin ? `?pin=${encodeURIComponent(pin)}` : '';
    const rewrittenHtml = screen.htmlContent.replace(new RegExp(`/api/assets/${escapeRegExp(link.projectId)}/([a-zA-Z0-9-]+)`, 'g'), (_m, assetId) => `/api/share/${link.token}/assets/${assetId}${pinQuery}`);
    return c.json({ id: screen.id, slug: screen.slug, title: screen.title, htmlContent: rewrittenHtml });
});
// Public asset serving through share token (used inside shared iframes)
shareRoutes.get('/:token/assets/:assetId', (c) => {
    const link = db.select().from(shareLinks).where(eq(shareLinks.token, c.req.param('token'))).get();
    if (!link || !link.isActive)
        return c.json({ error: 'Invalid link' }, 404);
    const { blocked } = checkSharePin(c, link);
    if (blocked)
        return blocked;
    const asset = db.select().from(assets).where(eq(assets.id, c.req.param('assetId'))).get();
    if (!asset || asset.projectId !== link.projectId)
        return c.json({ error: 'Not found' }, 404);
    const fp = safeAssetPath(asset.projectId, asset.filename);
    if (!fp || !fs.existsSync(fp))
        return c.json({ error: 'File missing' }, 404);
    c.header('Content-Type', asset.mimeType);
    c.header('X-Content-Type-Options', 'nosniff');
    c.header('Cache-Control', 'private, max-age=86400');
    if (asset.mimeType === 'image/svg+xml')
        c.header('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'");
    return c.body(fs.readFileSync(fp));
});
const shareCommentLimiter = rateLimit('share-comment', { maxAttempts: 30 });
// Visitor comment via share link
shareRoutes.post('/:token/comments', async (c) => {
    const link = db.select().from(shareLinks).where(eq(shareLinks.token, c.req.param('token'))).get();
    if (!link || !link.isActive || !link.allowComments)
        return c.json({ error: 'Comments disabled' }, 403);
    const { blocked } = checkSharePin(c, link);
    if (blocked)
        return blocked;
    const commentBlocked = shareCommentLimiter.check(c);
    if (commentBlocked)
        return commentBlocked;
    shareCommentLimiter.fail(c);
    const body = await c.req
        .json()
        .catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body))
        return c.json({ error: 'Invalid body' }, 400);
    const screen = isStr(body.screenId) && body.screenId ? db.select().from(screens).where(eq(screens.id, body.screenId)).get() : null;
    if (!screen || screen.projectId !== link.projectId)
        return c.json({ error: 'Invalid screen' }, 400);
    const targetUid = isStr(body.targetUid) ? body.targetUid : '';
    const instruction = isStr(body.instruction) ? body.instruction.trim() : '';
    if (!targetUid || !instruction)
        return c.json({ error: 'targetUid & instruction required' }, 400);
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

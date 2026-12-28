import { Hono } from 'hono';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { db, nowMs } from '../db/index.js';
import { assets, projects } from '../db/schema.js';
import { eq } from 'drizzle-orm';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { ALLOWED_IMAGE_MIME, MAX_UPLOAD_BYTES, ASSET_TYPES } from '../../shared/constants.js';
import { isStr } from '../lib/validate.js';
export const assetsRoutes = new Hono();
assetsRoutes.use('*', requireAuth);
export const UPLOADS_DIR = process.env.KF_UPLOADS_DIR || path.join(process.env.KF_DATA_DIR || '/data', 'uploads');
// List project assets
assetsRoutes.get('/:projectId', (c) => {
    const rows = db.select().from(assets).where(eq(assets.projectId, c.req.param('projectId'))).all();
    return c.json(rows.map((r) => ({ ...r, url: `/api/assets/${r.projectId}/${r.id}` })).reverse());
});
// Upload (multipart)
assetsRoutes.post('/:projectId', requireRole('admin', 'editor'), async (c) => {
    const projectId = c.req.param('projectId');
    const project = db.select({ id: projects.id }).from(projects).where(eq(projects.id, projectId)).get();
    if (!project)
        return c.json({ error: 'Project not found' }, 404);
    const form = await c.req.formData().catch(() => null);
    if (!form)
        return c.json({ error: 'Multipart form-data required' }, 400);
    const file = form.get('file');
    if (!file || typeof file === 'string')
        return c.json({ error: 'file required' }, 400);
    if (!ALLOWED_IMAGE_MIME.includes(file.type)) {
        return c.json({ error: `Unsupported type: ${file.type}` }, 400);
    }
    if (file.size > MAX_UPLOAD_BYTES)
        return c.json({ error: 'Max 10MB' }, 400);
    const assetTypeRaw = String(form.get('asset_type') || 'other_static');
    if (!ASSET_TYPES.includes(assetTypeRaw))
        return c.json({ error: 'Invalid asset_type' }, 400);
    const label = String(form.get('label') || '').trim();
    const usageNote = String(form.get('usage_note') || '').trim();
    const id = crypto.randomUUID();
    const ext = mimeExt(file.type);
    const filename = `${id.slice(0, 8)}-${sanitize(file.name.replace(/\.[^.]*$/, ''))}${ext}`;
    const fp = safeAssetPath(projectId, filename);
    if (!fp)
        return c.json({ error: 'Invalid project or file path' }, 400);
    fs.mkdirSync(path.dirname(fp), { recursive: true });
    fs.writeFileSync(fp, Buffer.from(await file.arrayBuffer()));
    db.insert(assets).values({
        id, projectId, filename, originalName: file.name, label, usageNote,
        mimeType: file.type, assetType: assetTypeRaw, sizeBytes: file.size, createdAt: nowMs(),
    }).run();
    return c.json({ ok: true, id, url: `/api/assets/${projectId}/${id}` });
});
// Serve asset bytes
assetsRoutes.get('/:projectId/:id', (c) => {
    const asset = db.select().from(assets).where(eq(assets.id, c.req.param('id'))).get();
    if (!asset || asset.projectId !== c.req.param('projectId'))
        return c.json({ error: 'Not found' }, 404);
    const fp = safeAssetPath(asset.projectId, asset.filename);
    if (!fp || !fs.existsSync(fp))
        return c.json({ error: 'File missing' }, 404);
    const ext = path.extname(asset.filename).toLowerCase();
    const immutable = ext === '.svg' ? false : true; // svg may be edited? keep simple
    c.header('Content-Type', asset.mimeType);
    c.header('X-Content-Type-Options', 'nosniff');
    c.header('Cache-Control', immutable ? 'private, max-age=31536000, immutable' : 'private, max-age=300');
    if (asset.mimeType === 'image/svg+xml')
        c.header('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'");
    return c.body(fs.readFileSync(fp));
});
assetsRoutes.put('/:projectId/:id', requireRole('admin', 'editor'), async (c) => {
    const asset = db.select().from(assets).where(eq(assets.id, c.req.param('id'))).get();
    if (!asset || asset.projectId !== c.req.param('projectId'))
        return c.json({ error: 'Not found' }, 404);
    const body = await c.req.json().catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body))
        return c.json({ error: 'Invalid body' }, 400);
    const label = body.label !== undefined && body.label !== null && isStr(body.label) ? body.label.trim() : undefined;
    const usageNote = body.usageNote !== undefined && body.usageNote !== null && isStr(body.usageNote) ? body.usageNote.trim() : undefined;
    db.update(assets).set({
        label: label !== undefined ? label : asset.label,
        usageNote: usageNote !== undefined ? usageNote : asset.usageNote,
    }).where(eq(assets.id, asset.id)).run();
    return c.json({ ok: true });
});
assetsRoutes.delete('/:projectId/:id', requireRole('admin', 'editor'), (c) => {
    const asset = db.select().from(assets).where(eq(assets.id, c.req.param('id'))).get();
    if (!asset || asset.projectId !== c.req.param('projectId'))
        return c.json({ error: 'Not found' }, 404);
    db.delete(assets).where(eq(assets.id, asset.id)).run();
    try {
        const fp = safeAssetPath(asset.projectId, asset.filename);
        if (fp)
            fs.unlinkSync(fp);
    }
    catch { /* */ }
    return c.json({ ok: true });
});
/** Resolve an asset path and strictly confine it to `<uploadsDir>/<projectId>/<basename>`. */
export function safeAssetPath(projectId, filename) {
    if (!projectId || !filename)
        return null;
    const normProj = projectId.replace(/\\/g, '/');
    if (path.posix.basename(normProj) !== normProj || normProj === '.' || normProj === '..')
        return null;
    const normFile = filename.replace(/\\/g, '/');
    if (path.posix.basename(normFile) !== normFile || normFile === '.' || normFile === '..')
        return null;
    const root = path.resolve(UPLOADS_DIR);
    const projectDir = path.resolve(root, normProj);
    if (path.dirname(projectDir) !== root)
        return null;
    const fp = path.resolve(projectDir, normFile);
    return fp.startsWith(projectDir + path.sep) ? fp : null;
}
function sanitize(name) {
    return name.toLowerCase().replace(/[^a-z0-9-_]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'asset';
}
function mimeExt(mime) {
    const map = {
        'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp',
        'image/svg+xml': '.svg', 'image/gif': '.gif', 'image/x-icon': '.ico',
    };
    return map[mime] || '.bin';
}

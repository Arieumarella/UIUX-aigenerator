import { Hono } from 'hono';
import crypto from 'node:crypto';
import { eq, desc } from 'drizzle-orm';
import { db, nowMs } from '../db/index.js';
import { components, projects } from '../db/schema.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { sanitizeAiHtml } from '../services/htmlDom.js';
import { isStr, str } from '../lib/validate.js';
export const componentsRoutes = new Hono();
componentsRoutes.use('*', requireAuth);
componentsRoutes.get('/', (c) => {
    const rows = db.select().from(components).orderBy(desc(components.createdAt)).all();
    return c.json(rows);
});
componentsRoutes.post('/', requireRole('admin', 'editor'), async (c) => {
    const body = await c.req
        .json()
        .catch(() => null);
    const name = str(body?.name);
    const html = str(body?.htmlContent);
    if (!name)
        return c.json({ error: 'Nama komponen wajib diisi' }, 400);
    if (!html)
        return c.json({ error: 'HTML komponen kosong' }, 400);
    const projectId = isStr(body?.projectId) && body.projectId ? body.projectId : null;
    if (projectId && !db.select({ id: projects.id }).from(projects).where(eq(projects.id, projectId)).get()) {
        return c.json({ error: 'Project tidak ditemukan' }, 404);
    }
    const user = c.get('user');
    const id = crypto.randomUUID();
    db.insert(components)
        .values({
        id,
        projectId,
        name: name.slice(0, 80),
        category: (str(body?.category) || 'section').slice(0, 40),
        htmlContent: sanitizeAiHtml(html),
        createdBy: user.username,
        createdAt: nowMs(),
    })
        .run();
    return c.json({ ok: true, id });
});
componentsRoutes.delete('/:id', requireRole('admin', 'editor'), (c) => {
    const id = c.req.param('id');
    const row = db.select().from(components).where(eq(components.id, id)).get();
    if (!row)
        return c.json({ error: 'Not found' }, 404);
    db.delete(components).where(eq(components.id, id)).run();
    return c.json({ ok: true });
});

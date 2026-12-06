import { Hono } from 'hono';
import crypto from 'node:crypto';
import { eq, desc } from 'drizzle-orm';
import { db, nowMs } from '../db/index.js';
import { components } from '../db/schema.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { sanitizeAiHtml } from '../services/htmlDom.js';

export const componentsRoutes = new Hono();
componentsRoutes.use('*', requireAuth);

componentsRoutes.get('/', (c) => {
  const rows = db.select().from(components).orderBy(desc(components.createdAt)).all();
  return c.json(rows);
});

componentsRoutes.post('/', requireRole('admin', 'editor'), async (c) => {
  const body = await c.req
    .json<{ name?: string; category?: string; htmlContent?: string; projectId?: string }>()
    .catch(() => null);
  const name = body?.name?.trim();
  const html = body?.htmlContent?.trim();
  if (!name) return c.json({ error: 'Nama komponen wajib diisi' }, 400);
  if (!html) return c.json({ error: 'HTML komponen kosong' }, 400);

  const user = c.get('user');
  const id = crypto.randomUUID();
  db.insert(components)
    .values({
      id,
      projectId: body?.projectId || null,
      name: name.slice(0, 80),
      category: (body?.category || 'section').slice(0, 40),
      htmlContent: sanitizeAiHtml(html),
      createdBy: user.username,
      createdAt: nowMs(),
    })
    .run();
  return c.json({ ok: true, id });
});

componentsRoutes.delete('/:id', requireRole('admin', 'editor'), (c) => {
  const id = c.req.param('id')!;
  const row = db.select().from(components).where(eq(components.id, id)).get();
  if (!row) return c.json({ error: 'Not found' }, 404);
  db.delete(components).where(eq(components.id, id)).run();
  return c.json({ ok: true });
});

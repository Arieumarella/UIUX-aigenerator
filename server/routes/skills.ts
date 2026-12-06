import { Hono } from 'hono';
import { db, nowMs } from '../db/index.js';
import { skills } from '../db/schema.js';
import { eq } from 'drizzle-orm';
import { requireAuth } from '../middleware/auth.js';
import { DEFAULT_SKILLS } from '../seeds/defaultSkills.js';

export const skillsRoutes = new Hono();
skillsRoutes.use('*', requireAuth);

// Seed default skills on first call (idempotent)
let seeded = false;
function ensureSeeded() {
  if (seeded) return;
  for (const s of DEFAULT_SKILLS) {
    db.insert(skills).values({
      id: s.id, name: s.name, category: 'core', taskScopesJson: JSON.stringify(s.taskScopes),
      content: s.content, isEnabled: 1, isSystem: 1, sortOrder: s.sortOrder, updatedAt: nowMs(),
    }).onConflictDoNothing().run();
  }
  seeded = true;
}

skillsRoutes.get('/', (c) => {
  ensureSeeded();
  const rows = db.select().from(skills).orderBy(skills.sortOrder).all();
  return c.json(rows.map((r) => ({
    ...r, taskScopes: JSON.parse(r.taskScopesJson),
    taskScopesJson: undefined,
  })));
});

skillsRoutes.put('/:id/toggle', (c) => {
  ensureSeeded();
  const id = c.req.param('id');
  const row = db.select().from(skills).where(eq(skills.id, id)).get();
  if (!row) return c.json({ error: 'Not found' }, 404);
  db.update(skills).set({ isEnabled: row.isEnabled ? 0 : 1, updatedAt: nowMs() }).where(eq(skills.id, id)).run();
  return c.json({ ok: true, isEnabled: row.isEnabled ? 0 : 1 });
});

skillsRoutes.put('/:id', async (c) => {
  ensureSeeded();
  const id = c.req.param('id');
  const row = db.select().from(skills).where(eq(skills.id, id)).get();
  if (!row) return c.json({ error: 'Not found' }, 404);
  const body = await c.req.json<{ name?: string; content?: string; taskScopes?: string[] }>().catch(() => null);
  if (!body) return c.json({ error: 'Invalid body' }, 400);
  const content = body.content ?? row.content;
  if (content.trim().length < 20) return c.json({ error: 'Skill content too short (min 20 chars)' }, 400);
  db.update(skills).set({
    name: body.name?.trim() || row.name,
    content,
    taskScopesJson: body.taskScopes ? JSON.stringify(body.taskScopes) : row.taskScopesJson,
    updatedAt: nowMs(),
  }).where(eq(skills.id, id)).run();
  return c.json({ ok: true });
});

skillsRoutes.post('/', async (c) => {
  ensureSeeded();
  const body = await c.req.json<{ name?: string; content?: string; taskScopes?: string[] }>().catch(() => null);
  const name = body?.name?.trim();
  const content = body?.content?.trim() || '';
  if (!name) return c.json({ error: 'Name required' }, 400);
  if (content.length < 20) return c.json({ error: 'Skill content too short (min 20 chars)' }, 400);
  const id = `custom-${crypto.randomUUID().slice(0, 8)}`;
  db.insert(skills).values({
    id, name, category: 'custom', taskScopesJson: JSON.stringify(body?.taskScopes || ['generate']),
    content, isEnabled: 1, isSystem: 0, sortOrder: 100, updatedAt: nowMs(),
  }).run();
  return c.json({ ok: true, id });
});

skillsRoutes.delete('/:id', (c) => {
  const id = c.req.param('id');
  const row = db.select().from(skills).where(eq(skills.id, id)).get();
  if (!row) return c.json({ error: 'Not found' }, 404);
  if (row.isSystem) return c.json({ error: 'System skills cannot be deleted (disable instead)' }, 403);
  db.delete(skills).where(eq(skills.id, id)).run();
  return c.json({ ok: true });
});

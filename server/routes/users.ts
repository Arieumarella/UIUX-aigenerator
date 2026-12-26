import { Hono } from 'hono';
import crypto from 'node:crypto';
import { eq, asc } from 'drizzle-orm';
import { db, nowMs, sqlite } from '../db/index.js';
import { users } from '../db/schema.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { hashPassword, invalidateUserSessions } from '../services/authService.js';
import type { UserRole } from '../../shared/types.js';
import { isStr, str } from '../lib/validate.js';

export const usersRoutes = new Hono();
usersRoutes.use('*', requireAuth, requireRole('admin'));

const VALID_ROLES = new Set<UserRole>(['admin', 'editor', 'viewer']);
const MAX_PASSWORD_LEN = 256;

usersRoutes.get('/', (c) => {
  const rows = db
    .select({
      id: users.id,
      username: users.username,
      role: users.role,
      createdAt: users.createdAt,
    })
    .from(users)
    .orderBy(asc(users.createdAt))
    .all();
  return c.json(rows);
});

usersRoutes.post('/', async (c) => {
  const body = await c.req
    .json<{ username?: unknown; password?: unknown; role?: unknown }>()
    .catch(() => null);
  const username = str(body?.username);
  const password = typeof body?.password === 'string' ? body.password : '';
  const role: UserRole = isStr(body?.role) && VALID_ROLES.has(body.role as UserRole) ? (body.role as UserRole) : 'editor';

  if (!username || username.length < 3) return c.json({ error: 'Username minimal 3 karakter' }, 400);
  if (password.length < 8) return c.json({ error: 'Password minimal 8 karakter' }, 400);
  if (password.length > MAX_PASSWORD_LEN) return c.json({ error: 'Password maksimal 256 karakter' }, 400);
  const id = crypto.randomUUID();
  try {
    db.insert(users)
      .values({
        id,
        username,
        passwordHash: hashPassword(password),
        role,
        createdAt: nowMs(),
      })
      .run();
  } catch (err) {
    const code = (err as { code?: string })?.code || '';
    if (code === 'SQLITE_CONSTRAINT_UNIQUE' || /UNIQUE constraint/i.test(String(err))) {
      return c.json({ error: 'Username sudah dipakai' }, 409);
    }
    throw err;
  }
  return c.json({ ok: true, id, username, role });
});

usersRoutes.put('/:id/role', async (c) => {
  const id = c.req.param('id');
  const body = await c.req.json<{ role?: unknown }>().catch(() => null);
  if (!isStr(body?.role) || !VALID_ROLES.has(body.role as UserRole)) return c.json({ error: 'Role tidak valid' }, 400);
  const role = body.role as UserRole;

  let errRes: { status: 400 | 404; error: string } | null = null;
  sqlite.transaction(() => {
    const target = db.select().from(users).where(eq(users.id, id)).get();
    if (!target) {
      errRes = { status: 404, error: 'User tidak ditemukan' };
      return;
    }
    if (target.role === 'admin' && role !== 'admin') {
      const adminCount = db.select().from(users).where(eq(users.role, 'admin')).all().length;
      if (adminCount <= 1) {
        errRes = { status: 400, error: 'Tidak bisa menurunkan admin terakhir' };
        return;
      }
    }
    db.update(users).set({ role }).where(eq(users.id, id)).run();
  }).immediate();
  if (errRes) return c.json({ error: (errRes as { error: string }).error }, (errRes as { status: 400 | 404 }).status);
  return c.json({ ok: true });
});

usersRoutes.post('/:id/reset-password', async (c) => {
  const id = c.req.param('id');
  const body = await c.req.json<{ newPassword?: unknown }>().catch(() => null);
  const newPassword = typeof body?.newPassword === 'string' ? body.newPassword : '';
  if (newPassword.length < 8) return c.json({ error: 'Password baru minimal 8 karakter' }, 400);
  if (newPassword.length > MAX_PASSWORD_LEN) return c.json({ error: 'Password baru maksimal 256 karakter' }, 400);
  const target = db.select().from(users).where(eq(users.id, id)).get();
  if (!target) return c.json({ error: 'User tidak ditemukan' }, 404);

  db.update(users).set({ passwordHash: hashPassword(newPassword) }).where(eq(users.id, id)).run();
  invalidateUserSessions(id);
  return c.json({ ok: true });
});

usersRoutes.delete('/:id', (c) => {
  const id = c.req.param('id');
  const currentUser = c.get('user');
  if (currentUser.id === id) return c.json({ error: 'Tidak bisa menghapus akun sendiri' }, 400);

  let errRes: { status: 400 | 404; error: string } | null = null;
  sqlite.transaction(() => {
    const target = db.select().from(users).where(eq(users.id, id)).get();
    if (!target) {
      errRes = { status: 404, error: 'User tidak ditemukan' };
      return;
    }
    if (target.role === 'admin') {
      const adminCount = db.select().from(users).where(eq(users.role, 'admin')).all().length;
      if (adminCount <= 1) {
        errRes = { status: 400, error: 'Tidak bisa menghapus admin terakhir' };
        return;
      }
    }
    db.delete(users).where(eq(users.id, id)).run();
  }).immediate();
  if (errRes) return c.json({ error: (errRes as { error: string }).error }, (errRes as { status: 400 | 404 }).status);
  return c.json({ ok: true });
});

import { Hono } from 'hono';
import { setCookie, deleteCookie } from 'hono/cookie';
import crypto from 'node:crypto';
import { db, nowMs } from '../db/index.js';
import { users } from '../db/schema.js';
import { eq } from 'drizzle-orm';
import { hashPassword, verifyPassword, createSession, destroySession, invalidateUserSessions, userCount } from '../services/authService.js';
import { attachUser, requireAuth, rateLimit, clientIp } from '../middleware/auth.js';
import { SESSION_COOKIE } from '../../shared/constants.js';

export const authRoutes = new Hono();

authRoutes.use('*', attachUser);

const loginLimiter = rateLimit('login');

// Bootstrap status (public — tells client whether to show setup or login)
authRoutes.get('/status', (c) => {
  return c.json({
    initialized: userCount() > 0,
    user: c.get('user') ? { username: c.get('user').username, role: c.get('user').role } : null,
  });
});

// First-run admin creation (only when no user exists)
authRoutes.post('/setup', async (c) => {
  if (userCount() > 0) return c.json({ error: 'Already initialized' }, 409);
  const body = await c.req.json<{ username?: string; password?: string }>().catch(() => null);
  const username = body?.username?.trim();
  const password = body?.password || '';
  if (!username || username.length < 3) return c.json({ error: 'Username min 3 chars' }, 400);
  if (password.length < 8) return c.json({ error: 'Password min 8 chars' }, 400);
  const id = crypto.randomUUID();
  db.insert(users).values({ id, username, passwordHash: hashPassword(password), role: 'admin', createdAt: nowMs() }).run();
  const token = createSession(id, clientIp(c), c.req.header('User-Agent'));
  setSessionCookie(c, token);
  return c.json({ ok: true, username });
});

authRoutes.post('/login', async (c) => {
  const blocked = loginLimiter.check(c);
  if (blocked) return blocked;
  const body = await c.req.json<{ username?: string; password?: string }>().catch(() => null);
  const user = body?.username ? db.select().from(users).where(eq(users.username, body.username.trim())).get() : null;
  if (!user || !verifyPassword(body!.password || '', user.passwordHash)) {
    loginLimiter.fail(c);
    return c.json({ error: 'Invalid username or password' }, 401);
  }
  loginLimiter.reset(c);
  const token = createSession(user.id, clientIp(c), c.req.header('User-Agent'));
  setSessionCookie(c, token);
  return c.json({ ok: true, username: user.username });
});

authRoutes.post('/logout', (c) => {
  const token = c.get('sessionToken');
  if (token) destroySession(token);
  deleteCookie(c, SESSION_COOKIE, { path: '/' });
  return c.json({ ok: true });
});

authRoutes.get('/me', requireAuth, (c) => {
  return c.json({ user: c.get('user') });
});

authRoutes.post('/change-password', requireAuth, async (c) => {
  const user = c.get('user');
  const body = await c.req.json<{ currentPassword?: string; newPassword?: string }>().catch(() => null);
  if (!body?.currentPassword || !body?.newPassword) return c.json({ error: 'Missing fields' }, 400);
  if (body.newPassword.length < 8) return c.json({ error: 'Password min 8 chars' }, 400);
  
  const dbUser = db.select().from(users).where(eq(users.id, user.id)).get();
  if (!dbUser || !verifyPassword(body.currentPassword, dbUser.passwordHash)) {
    return c.json({ error: 'Current password salah' }, 401);
  }
  
  db.update(users).set({ passwordHash: hashPassword(body.newPassword) }).where(eq(users.id, user.id)).run();
  invalidateUserSessions(user.id, c.get('sessionToken'));
  return c.json({ ok: true });
});

function setSessionCookie(c: Parameters<typeof setCookie>[0], token: string) {
  setCookie(c, SESSION_COOKIE, token, {
    path: '/', httpOnly: true, sameSite: 'Lax', maxAge: 7 * 24 * 3600, secure: false,
  });
  // ponytail: secure:false karena Cloudflare Tunnel → HTTPS terminates di CF, origin HTTP; cookie Secure di-set CF otomatis tak bisa dari origin http.
}

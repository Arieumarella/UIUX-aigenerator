import { Hono } from 'hono';
import { setCookie, deleteCookie } from 'hono/cookie';
import crypto from 'node:crypto';
import { db, nowMs, sqlite } from '../db/index.js';
import { users } from '../db/schema.js';
import { eq } from 'drizzle-orm';
import { hashPassword, verifyPassword, createSession, destroySession, invalidateUserSessions, userCount } from '../services/authService.js';
import { attachUser, requireAuth, rateLimit, clientIp } from '../middleware/auth.js';
import { SESSION_COOKIE } from '../../shared/constants.js';
import { str } from '../lib/validate.js';
export const authRoutes = new Hono();
authRoutes.use('*', attachUser);
const loginLimiter = rateLimit('login');
const changePwLimiter = rateLimit('change-pw');
const MAX_PASSWORD_LEN = 256;
// Bootstrap status (public — tells client whether to show setup or login)
authRoutes.get('/status', (c) => {
    return c.json({
        initialized: userCount() > 0,
        user: c.get('user') ? { username: c.get('user').username, role: c.get('user').role } : null,
    });
});
// First-run admin creation (only when no user exists)
authRoutes.post('/setup', async (c) => {
    if (userCount() > 0)
        return c.json({ error: 'Already initialized' }, 409);
    const body = await c.req.json().catch(() => null);
    const username = str(body?.username);
    const password = typeof body?.password === 'string' ? body.password : '';
    if (!username || username.length < 3)
        return c.json({ error: 'Username min 3 chars' }, 400);
    if (password.length < 8)
        return c.json({ error: 'Password min 8 chars' }, 400);
    if (password.length > MAX_PASSWORD_LEN)
        return c.json({ error: 'Password terlalu panjang (maks 256 karakter)' }, 400);
    const id = crypto.randomUUID();
    const passwordHash = hashPassword(password);
    let created = false;
    try {
        sqlite.transaction(() => {
            if (userCount() > 0)
                return;
            db.insert(users).values({ id, username, passwordHash, role: 'admin', createdAt: nowMs() }).run();
            created = true;
        })();
    }
    catch {
        return c.json({ error: 'Already initialized' }, 409);
    }
    if (!created)
        return c.json({ error: 'Already initialized' }, 409);
    const token = createSession(id, clientIp(c), c.req.header('User-Agent'));
    setSessionCookie(c, token);
    return c.json({ ok: true, username });
});
authRoutes.post('/login', async (c) => {
    const blocked = loginLimiter.check(c);
    if (blocked)
        return blocked;
    const body = await c.req.json().catch(() => null);
    const username = str(body?.username);
    const password = typeof body?.password === 'string' ? body.password : '';
    const user = username ? db.select().from(users).where(eq(users.username, username)).get() : null;
    if (!user || password.length > MAX_PASSWORD_LEN || !verifyPassword(password, user.passwordHash)) {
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
    if (token)
        destroySession(token);
    deleteCookie(c, SESSION_COOKIE, { path: '/' });
    return c.json({ ok: true });
});
authRoutes.get('/me', requireAuth, (c) => {
    return c.json({ user: c.get('user') });
});
authRoutes.post('/change-password', requireAuth, async (c) => {
    const blocked = changePwLimiter.check(c);
    if (blocked)
        return blocked;
    const user = c.get('user');
    const body = await c.req.json().catch(() => null);
    const currentPassword = typeof body?.currentPassword === 'string' ? body.currentPassword : '';
    const newPassword = typeof body?.newPassword === 'string' ? body.newPassword : '';
    if (!currentPassword || !newPassword)
        return c.json({ error: 'Missing fields' }, 400);
    if (newPassword.length < 8)
        return c.json({ error: 'Password min 8 chars' }, 400);
    if (currentPassword.length > MAX_PASSWORD_LEN || newPassword.length > MAX_PASSWORD_LEN) {
        return c.json({ error: 'Password terlalu panjang (maks 256 karakter)' }, 400);
    }
    const dbUser = db.select().from(users).where(eq(users.id, user.id)).get();
    if (!dbUser || !verifyPassword(currentPassword, dbUser.passwordHash)) {
        changePwLimiter.fail(c);
        return c.json({ error: 'Current password salah' }, 401);
    }
    changePwLimiter.reset(c);
    db.update(users).set({ passwordHash: hashPassword(newPassword) }).where(eq(users.id, user.id)).run();
    invalidateUserSessions(user.id, c.get('sessionToken'));
    return c.json({ ok: true });
});
function setSessionCookie(c, token) {
    setCookie(c, SESSION_COOKIE, token, {
        path: '/', httpOnly: true, sameSite: 'Lax', maxAge: 7 * 24 * 3600, secure: false,
    });
    // ponytail: secure:false karena Cloudflare Tunnel → HTTPS terminates di CF, origin HTTP; cookie Secure di-set CF otomatis tak bisa dari origin http.
}

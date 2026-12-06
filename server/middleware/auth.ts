import type { Context, MiddlewareHandler, Next } from 'hono';
import { getCookie } from 'hono/cookie';
import { getSessionUser } from '../services/authService.js';
import { SESSION_COOKIE } from '../../shared/constants.js';
import type { UserRole } from '../../shared/types.js';

export function clientIp(c: Context): string {
  return (
    c.req.header('CF-Connecting-IP') ||
    c.req.header('X-Forwarded-For')?.split(',')[0]?.trim() ||
    'unknown'
  );
}

export interface AuthUser { id: string; username: string; role: UserRole }

declare module 'hono' {
  interface ContextVariableMap { user: AuthUser; sessionToken: string }
}

// Attaches user if session valid; does not block.
export async function attachUser(c: Context, next: Next) {
  const token = getCookie(c, SESSION_COOKIE);
  const user = getSessionUser(token);
  if (user) { c.set('user', user); c.set('sessionToken', token!); }
  await next();
}

export async function requireAuth(c: Context, next: Next) {
  if (!c.get('user')) return c.json({ error: 'Unauthorized' }, 401);
  await next();
}

export function requireRole<P extends string = any>(...allowed: UserRole[]): MiddlewareHandler<any, P> {
  return async (c, next) => {
    const user = c.get('user');
    if (!user) return c.json({ error: 'Unauthorized' }, 401);
    if (!allowed.includes(user.role)) {
      return c.json({ error: 'Akses ditolak untuk role Anda' }, 403);
    }
    await next();
  };
}

// Sliding-window brute-force limiter: 5 failures / 15 min / IP
const buckets = new Map<string, number[]>();
export function rateLimit(failKey: string) {
  return {
    check(c: Context): Response | null {
      const ip = clientIp(c);
      const now = Date.now();
      const arr = (buckets.get(`${failKey}:${ip}`) || []).filter((t) => now - t < 15 * 60 * 1000);
      if (arr.length >= 5) {
        const retryAfter = Math.ceil((arr[0] + 15 * 60 * 1000 - now) / 1000);
        return c.json({ error: 'Too Many Requests' }, 429, { 'Retry-After': String(retryAfter) });
      }
      return null;
    },
    fail(c: Context) {
      const ip = clientIp(c);
      const key = `${failKey}:${ip}`;
      const arr = (buckets.get(key) || []).filter((t) => Date.now() - t < 15 * 60 * 1000);
      arr.push(Date.now());
      buckets.set(key, arr);
    },
    reset(c: Context) {
      buckets.delete(`${failKey}:${clientIp(c)}`);
    },
  };
}

import crypto from 'node:crypto';
import type { Context, MiddlewareHandler, Next } from 'hono';
import { getCookie } from 'hono/cookie';
import { getConnInfo } from '@hono/node-server/conninfo';
import { asc, eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { users } from '../db/schema.js';
import { getSessionUser } from '../services/authService.js';
import { verifyMcpToken } from '../services/settingsService.js';
import { SESSION_COOKIE } from '../../shared/constants.js';
import type { UserRole } from '../../shared/types.js';

const INTERNAL_LOOPBACK_SECRET = crypto.randomBytes(32).toString('hex');
export const INTERNAL_LOOPBACK_HEADER = 'x-kf-internal-token';
export const INTERNAL_ACTOR_HEADER = 'x-kf-internal-user-id';

export function getInternalLoopbackSecret(): string {
  return INTERNAL_LOOPBACK_SECRET;
}

function verifyInternalSecret(candidate: string | undefined): boolean {
  if (!candidate) return false;
  const a = Buffer.from(candidate);
  const b = Buffer.from(INTERNAL_LOOPBACK_SECRET);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function resolveMcpActor(): AuthUser | null {
  const adminRow = db
    .select({ id: users.id, username: users.username, role: users.role })
    .from(users)
    .where(eq(users.role, 'admin'))
    .orderBy(asc(users.createdAt))
    .get();
  if (adminRow) return { id: adminRow.id, username: adminRow.username, role: adminRow.role as UserRole };
  const anyUser = db
    .select({ id: users.id, username: users.username, role: users.role })
    .from(users)
    .orderBy(asc(users.createdAt))
    .get();
  if (!anyUser) return null;
  const VALID_ROLES = new Set<UserRole>(['admin', 'editor', 'viewer']);
  const role: UserRole = VALID_ROLES.has(anyUser.role as UserRole) ? (anyUser.role as UserRole) : 'viewer';
  return { id: anyUser.id, username: anyUser.username, role };
}

export function extractBearerOrMcpToken(c: Context): string {
  const auth = c.req.header('Authorization') || '';
  if (auth.toLowerCase().startsWith('bearer ')) {
    return auth.slice(7).trim();
  }
  return (c.req.header('X-MCP-Token') || '').trim();
}

export function clientIp(c: Context): string {
  // Forwarding headers are spoofable unless explicitly enabled for a trusted proxy.
  if (process.env.KF_TRUST_CLOUDFLARE === '1') {
    const cf = c.req.header('CF-Connecting-IP')?.trim();
    if (cf && /^[0-9a-fA-F.:]+$/.test(cf)) return cf;
  }
  if (process.env.KF_TRUST_PROXY === '1') {
    const parts = (c.req.header('X-Forwarded-For') || '')
      .split(',')
      .map((s) => s.trim())
      .filter((s) => /^[0-9a-fA-F.:]+$/.test(s));
    if (parts.length) return parts[parts.length - 1];
  }
  try {
    const remote = getConnInfo(c).remote;
    if (remote?.address) return remote.address;
  } catch {
    /* not a Node server context (e.g. in-process tests) */
  }
  return 'unknown';
}

export interface AuthUser { id: string; username: string; role: UserRole }

declare module 'hono' {
  interface ContextVariableMap { user: AuthUser; sessionToken: string }
}

// Attaches user if session cookie, MCP token, or internal loopback token is valid; does not block.
export async function attachUser(c: Context, next: Next) {
  const token = getCookie(c, SESSION_COOKIE);
  const bearer = extractBearerOrMcpToken(c);
  if (verifyInternalSecret(c.req.header(INTERNAL_LOOPBACK_HEADER))) {
    const actorId = c.req.header(INTERNAL_ACTOR_HEADER)?.trim();
    if (actorId) {
      const explicit = db
        .select({ id: users.id, username: users.username, role: users.role })
        .from(users)
        .where(eq(users.id, actorId))
        .get();
      if (explicit) {
        const VALID_ROLES = new Set<UserRole>(['admin', 'editor', 'viewer']);
        const role: UserRole = VALID_ROLES.has(explicit.role as UserRole) ? (explicit.role as UserRole) : 'viewer';
        c.set('user', { id: explicit.id, username: explicit.username, role });
      }
      // Do NOT fall back to resolveMcpActor() when an explicit actorId was provided but no longer exists.
    } else {
      const actor = resolveMcpActor();
      if (actor) c.set('user', actor);
    }
  } else if (bearer && verifyMcpToken(bearer)) {
    const actor = resolveMcpActor();
    if (actor) c.set('user', actor);
  } else {
    const user = getSessionUser(token);
    if (user) {
      c.set('user', user);
      c.set('sessionToken', token!);
    }
  }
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
const buckets = new Map<string, { times: number[]; touched: number }>();
const MAX_LIMIT_KEYS = 5000;
let limitOps = 0;
function pruneBuckets(now: number) {
  if (++limitOps % 200 !== 0 && buckets.size <= MAX_LIMIT_KEYS) return;
  for (const [key, bucket] of buckets) {
    if (now - bucket.touched > 15 * 60 * 1000) buckets.delete(key);
  }
  while (buckets.size > MAX_LIMIT_KEYS) {
    const oldest = buckets.keys().next().value;
    if (oldest === undefined) break;
    buckets.delete(oldest);
  }
}

export function rateLimit(
  failKey: string,
  opts?: { maxAttempts?: number; windowMs?: number },
) {
  const maxAttempts = opts?.maxAttempts ?? 5;
  const windowMs = opts?.windowMs ?? 15 * 60 * 1000;
  return {
    check(c: Context): Response | null {
      const ip = clientIp(c);
      const now = Date.now();
      const key = `${failKey}:${ip}`;
      const arr = (buckets.get(key)?.times || []).filter((t) => now - t < windowMs);
      if (arr.length >= maxAttempts) {
        const retryAfter = Math.ceil((arr[0] + windowMs - now) / 1000);
        return c.json({ error: 'Too Many Requests' }, 429, { 'Retry-After': String(Math.max(1, retryAfter)) });
      }
      return null;
    },
    fail(c: Context) {
      const ip = clientIp(c);
      const now = Date.now();
      const key = `${failKey}:${ip}`;
      pruneBuckets(now);
      const arr = (buckets.get(key)?.times || []).filter((t) => now - t < windowMs);
      arr.push(now);
      // Re-insert so Map iteration order tracks LRU recency.
      buckets.delete(key);
      buckets.set(key, { times: arr, touched: now });
    },
    reset(c: Context) {
      buckets.delete(`${failKey}:${clientIp(c)}`);
    },
  };
}

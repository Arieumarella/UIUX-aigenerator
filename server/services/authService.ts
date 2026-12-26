import crypto from 'node:crypto';
import { db, nowMs } from '../db/index.js';
import { users, sessions } from '../db/schema.js';
import { eq, lt, and, ne } from 'drizzle-orm';
import { SESSION_TTL_MS } from '../../shared/constants.js';
import type { UserRole } from '../../shared/types.js';

const VALID_ROLES = new Set<UserRole>(['admin', 'editor', 'viewer']);
function normalizeRole(role: string): UserRole {
  return VALID_ROLES.has(role as UserRole) ? (role as UserRole) : 'viewer';
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [scheme, salt, hash] = stored.split('$');
  if (scheme !== 'scrypt' || !salt || !hash) return false;
  const candidate = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(hash, 'hex');
  return candidate.length === expected.length && crypto.timingSafeEqual(candidate, expected);
}

function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function createSession(userId: string, ip?: string, userAgent?: string): string {
  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashSessionToken(token);
  db.insert(sessions).values({
    id: tokenHash, userId, ipAddress: ip || null, userAgent: userAgent || null,
    expiresAt: nowMs() + SESSION_TTL_MS, createdAt: nowMs(),
  }).run();
  // purge expired occasionally
  if (Math.random() < 0.1) db.delete(sessions).where(lt(sessions.expiresAt, nowMs())).run();
  return token;
}

export function getSessionUser(token?: string) {
  if (!token) return null;
  const tokenHash = hashSessionToken(token);
  const row = db.select().from(sessions).where(eq(sessions.id, tokenHash)).get();
  if (!row) return null;
  if (row.expiresAt < nowMs()) { db.delete(sessions).where(eq(sessions.id, tokenHash)).run(); return null; }
  const user = db.select().from(users).where(eq(users.id, row.userId)).get();
  return user ? { id: user.id, username: user.username, role: normalizeRole(user.role) } : null;
}

export function destroySession(token: string) {
  db.delete(sessions).where(eq(sessions.id, hashSessionToken(token))).run();
}

export function invalidateUserSessions(userId: string, keepToken?: string) {
  if (keepToken) {
    db.delete(sessions).where(and(eq(sessions.userId, userId), ne(sessions.id, hashSessionToken(keepToken)))).run();
  } else {
    db.delete(sessions).where(eq(sessions.userId, userId)).run();
  }
}

export function userCount(): number {
  return (db.select({ c: users.id }).from(users).all() as unknown[]).length;
}

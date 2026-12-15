import { Hono } from 'hono';
import crypto from 'node:crypto';
import { db, nowMs } from '../db/index.js';
import { skills } from '../db/schema.js';
import { eq } from 'drizzle-orm';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { seedDefaultSkills } from '../services/bootstrap.js';
import { SKILL_CONTEXT_TAGS } from '../../shared/constants.js';

export const skillsRoutes = new Hono();
skillsRoutes.use('*', requireAuth);

const VALID_SCOPES = new Set(['generate', 'patch', 'autofix', 'compile', 'spec', 'db', 'api', 'client', 'infra']);
const VALID_CTX = new Set<string>(SKILL_CONTEXT_TAGS);
const ALLOWED_IMPORT_HOSTS = new Set(['raw.githubusercontent.com', 'github.com', 'gist.githubusercontent.com']);

let seeded = false;
function ensureSeeded() {
  if (seeded) return;
  seedDefaultSkills();
  seeded = true;
}

function normalizeScopes(raw?: unknown): string[] {
  if (!Array.isArray(raw)) return ['generate'];
  const filtered = raw.filter((s): s is string => typeof s === 'string' && VALID_SCOPES.has(s));
  return filtered.length ? [...new Set(filtered)] : ['generate'];
}

function normalizeContextTags(raw?: unknown): string[] {
  if (!Array.isArray(raw)) return ['always'];
  const filtered = raw.filter((t): t is string => typeof t === 'string' && VALID_CTX.has(t));
  return filtered.length ? [...new Set(filtered)] : ['always'];
}

function resolveGithubRawUrl(rawUrl: string): string {
  let u: URL;
  try {
    u = new URL(rawUrl.trim());
  } catch {
    throw new Error('URL tidak valid');
  }
  if (u.protocol !== 'https:' || !ALLOWED_IMPORT_HOSTS.has(u.hostname)) {
    throw new Error('Hanya URL HTTPS dari github.com, raw.githubusercontent.com, atau gist.githubusercontent.com yang diizinkan');
  }
  if (u.hostname === 'github.com') {
    const blobMatch = u.pathname.match(/^\/([^/]+)\/([^/]+)\/blob\/(.+)$/);
    if (blobMatch) {
      return `https://raw.githubusercontent.com/${blobMatch[1]}/${blobMatch[2]}/${blobMatch[3]}`;
    }
    const repoMatch = u.pathname.match(/^\/([^/]+)\/([^/]+)\/?$/);
    if (repoMatch) {
      return `https://raw.githubusercontent.com/${repoMatch[1]}/${repoMatch[2]}/main/SKILL.md`;
    }
  }
  return u.toString();
}

function parseSkillMarkdown(rawMd: string): { frontName?: string; body: string } {
  const text = rawMd.replace(/^\uFEFF/, '').trim();
  const fmMatch = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!fmMatch) {
    return { body: text };
  }
  const yaml = fmMatch[1];
  const body = fmMatch[2].trim();
  const nameMatch = yaml.match(/^name:\s*(.+)$/m);
  const frontName = nameMatch ? nameMatch[1].trim().replace(/^['"]|['"]$/g, '') : undefined;
  return { frontName, body };
}

skillsRoutes.get('/', (c) => {
  ensureSeeded();
  const rows = db.select().from(skills).orderBy(skills.sortOrder).all();
  return c.json(
    rows.map((r) => ({
      ...r,
      taskScopes: JSON.parse(r.taskScopesJson),
      contextTags: JSON.parse(r.contextTagsJson || '["always"]'),
      taskScopesJson: undefined,
      contextTagsJson: undefined,
    })),
  );
});

skillsRoutes.post('/import', requireRole('admin'), async (c) => {
  ensureSeeded();
  const body = await c.req
    .json<{
      markdown?: string;
      url?: string;
      name?: string;
      taskScopes?: string[];
      contextTags?: string[];
    }>()
    .catch(() => null);
  if (!body) return c.json({ error: 'Invalid JSON body' }, 400);

  let rawMd = typeof body.markdown === 'string' ? body.markdown : '';
  let fallbackName = '';

  if (typeof body.url === 'string' && body.url.trim()) {
    let targetUrl: string;
    try {
      targetUrl = resolveGithubRawUrl(body.url);
    } catch (e) {
      return c.json({ error: (e as Error).message }, 400);
    }

    try {
      const res = await fetch(targetUrl, { signal: AbortSignal.timeout(10000) });
      const finalHost = new URL(res.url || targetUrl).hostname;
      if (!ALLOWED_IMPORT_HOSTS.has(finalHost)) {
        return c.json({ error: 'Redirect ke host non-GitHub ditolak' }, 400);
      }
      if (!res.ok) {
        return c.json({ error: `Gagal mengunduh SKILL.md (HTTP ${res.status})` }, 400);
      }
      const txt = await res.text();
      if (txt.length > 102400) {
        return c.json({ error: 'File SKILL.md terlalu besar (maks 100 KB)' }, 400);
      }
      rawMd = txt;
      const segs = new URL(targetUrl).pathname.split('/').filter(Boolean);
      const last = segs[segs.length - 1] || '';
      fallbackName = last.toLowerCase() === 'skill.md' ? segs[segs.length - 2] || 'Imported Skill' : last.replace(/\.md$/i, '');
    } catch (e) {
      return c.json({ error: `Gagal mengambil URL: ${(e as Error).message}` }, 400);
    }
  }

  if (!rawMd.trim()) return c.json({ error: 'Isi markdown atau URL SKILL.md wajib diisi' }, 400);

  const parsed = parseSkillMarkdown(rawMd);
  const content = parsed.body.slice(0, 30000);
  if (content.trim().length < 20) {
    return c.json({ error: 'Konten skill terlalu pendek (minimal 20 karakter)' }, 400);
  }

  const h1Match = content.match(/^#\s+(.+)$/m)?.[1]?.replace(/^SKILL:\s*/i, '').trim();
  const finalName = (body.name?.trim() || parsed.frontName || h1Match || fallbackName || 'Imported Skill').slice(0, 120);
  const taskScopes = normalizeScopes(body.taskScopes);
  const contextTags = normalizeContextTags(body.contextTags);
  const id = `import-${crypto.randomUUID().slice(0, 8)}`;

  db.insert(skills)
    .values({
      id,
      name: finalName,
      category: 'custom',
      taskScopesJson: JSON.stringify(taskScopes),
      contextTagsJson: JSON.stringify(contextTags),
      content,
      isEnabled: 1,
      isSystem: 0,
      sortOrder: 100,
      updatedAt: nowMs(),
    })
    .run();

  return c.json({ ok: true, id, name: finalName, taskScopes, contextTags, length: content.length });
});

skillsRoutes.put('/:id/toggle', requireRole('admin'), (c) => {
  ensureSeeded();
  const id = c.req.param('id')!;
  const row = db.select().from(skills).where(eq(skills.id, id)).get();
  if (!row) return c.json({ error: 'Not found' }, 404);
  db.update(skills).set({ isEnabled: row.isEnabled ? 0 : 1, updatedAt: nowMs() }).where(eq(skills.id, id)).run();
  return c.json({ ok: true, isEnabled: row.isEnabled ? 0 : 1 });
});

skillsRoutes.put('/:id', requireRole('admin'), async (c) => {
  ensureSeeded();
  const id = c.req.param('id')!;
  const row = db.select().from(skills).where(eq(skills.id, id)).get();
  if (!row) return c.json({ error: 'Not found' }, 404);
  const body = await c.req
    .json<{ name?: string; content?: string; taskScopes?: string[]; contextTags?: string[] }>()
    .catch(() => null);
  if (!body) return c.json({ error: 'Invalid body' }, 400);
  const content = body.content ?? row.content;
  if (content.trim().length < 20) return c.json({ error: 'Skill content too short (min 20 chars)' }, 400);
  db.update(skills)
    .set({
      name: body.name?.trim() || row.name,
      content,
      taskScopesJson: body.taskScopes ? JSON.stringify(normalizeScopes(body.taskScopes)) : row.taskScopesJson,
      contextTagsJson: body.contextTags ? JSON.stringify(normalizeContextTags(body.contextTags)) : row.contextTagsJson,
      updatedAt: nowMs(),
    })
    .where(eq(skills.id, id))
    .run();
  return c.json({ ok: true });
});

skillsRoutes.post('/', requireRole('admin'), async (c) => {
  ensureSeeded();
  const body = await c.req
    .json<{ name?: string; content?: string; taskScopes?: string[]; contextTags?: string[] }>()
    .catch(() => null);
  const name = body?.name?.trim();
  const content = body?.content?.trim() || '';
  if (!name) return c.json({ error: 'Name required' }, 400);
  if (content.length < 20) return c.json({ error: 'Skill content too short (min 20 chars)' }, 400);
  const id = `custom-${crypto.randomUUID().slice(0, 8)}`;
  db.insert(skills)
    .values({
      id,
      name,
      category: 'custom',
      taskScopesJson: JSON.stringify(normalizeScopes(body?.taskScopes)),
      contextTagsJson: JSON.stringify(normalizeContextTags(body?.contextTags)),
      content,
      isEnabled: 1,
      isSystem: 0,
      sortOrder: 100,
      updatedAt: nowMs(),
    })
    .run();
  return c.json({ ok: true, id });
});

skillsRoutes.delete('/:id', requireRole('admin'), (c) => {
  const id = c.req.param('id')!;
  const row = db.select().from(skills).where(eq(skills.id, id)).get();
  if (!row) return c.json({ error: 'Not found' }, 404);
  if (row.isSystem) return c.json({ error: 'System skills cannot be deleted (disable instead)' }, 403);
  db.delete(skills).where(eq(skills.id, id)).run();
  return c.json({ ok: true });
});

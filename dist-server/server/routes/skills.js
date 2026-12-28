import { Hono } from 'hono';
import crypto from 'node:crypto';
import { db, nowMs } from '../db/index.js';
import { skills } from '../db/schema.js';
import { eq } from 'drizzle-orm';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { seedDefaultSkills } from '../services/bootstrap.js';
import { SKILL_CONTEXT_TAGS } from '../../shared/constants.js';
import { isStr, str } from '../lib/validate.js';
export const skillsRoutes = new Hono();
skillsRoutes.use('*', requireAuth);
const VALID_SCOPES = new Set(['generate', 'patch', 'autofix', 'compile', 'spec', 'db', 'api', 'client', 'infra']);
const VALID_CTX = new Set(SKILL_CONTEXT_TAGS);
const ALLOWED_IMPORT_HOSTS = new Set(['raw.githubusercontent.com', 'github.com', 'gist.githubusercontent.com']);
let seeded = false;
function ensureSeeded() {
    if (seeded)
        return;
    seedDefaultSkills();
    seeded = true;
}
function normalizeScopes(raw) {
    if (!Array.isArray(raw))
        return ['generate'];
    const filtered = raw.filter((s) => typeof s === 'string' && VALID_SCOPES.has(s));
    return filtered.length ? [...new Set(filtered)] : ['generate'];
}
function normalizeContextTags(raw) {
    if (!Array.isArray(raw))
        return ['always'];
    const filtered = raw.filter((t) => typeof t === 'string' && VALID_CTX.has(t));
    return filtered.length ? [...new Set(filtered)] : ['always'];
}
function resolveGithubRawUrl(rawUrl) {
    let u;
    try {
        u = new URL(rawUrl.trim());
    }
    catch {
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
// Fetch SKILL.md from an allowlisted GitHub host without following redirects off that allowlist.
async function fetchGitHubText(startUrl) {
    let url = startUrl;
    for (let hop = 0; hop < 4; hop++) {
        const res = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(10000) });
        if (res.status >= 300 && res.status < 400) {
            const loc = res.headers.get('location');
            if (!loc)
                throw new Error(`Gagal mengunduh SKILL.md (HTTP ${res.status})`);
            let next;
            try {
                next = new URL(loc, url);
            }
            catch {
                throw new Error('Redirect tidak valid');
            }
            if (next.protocol !== 'https:' || !ALLOWED_IMPORT_HOSTS.has(next.hostname)) {
                throw new Error('Redirect ke host non-GitHub ditolak');
            }
            url = next.toString();
            continue;
        }
        if (!res.ok)
            throw new Error(`Gagal mengunduh SKILL.md (HTTP ${res.status})`);
        const MAX_SKILL_BYTES = 102400;
        const cl = Number(res.headers.get('content-length') || '0');
        if (cl > MAX_SKILL_BYTES)
            throw new Error('File SKILL.md terlalu besar (maks 100 KB)');
        if (!res.body) {
            const txt = await res.text();
            if (Buffer.byteLength(txt, 'utf8') > MAX_SKILL_BYTES)
                throw new Error('File SKILL.md terlalu besar (maks 100 KB)');
            return txt;
        }
        const reader = res.body.getReader();
        const chunks = [];
        let total = 0;
        try {
            while (true) {
                const { done, value } = await reader.read();
                if (done)
                    break;
                total += value.byteLength;
                if (total > MAX_SKILL_BYTES) {
                    await reader.cancel().catch(() => { });
                    throw new Error('File SKILL.md terlalu besar (maks 100 KB)');
                }
                chunks.push(value);
            }
        }
        finally {
            reader.releaseLock();
        }
        return Buffer.concat(chunks).toString('utf8');
    }
    throw new Error('Terlalu banyak redirect');
}
function parseSkillMarkdown(rawMd) {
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
function safeParseStringList(raw, fallback) {
    try {
        const parsed = JSON.parse(raw || 'null');
        return Array.isArray(parsed) ? parsed.filter((v) => typeof v === 'string') : fallback;
    }
    catch {
        return fallback;
    }
}
skillsRoutes.get('/', (c) => {
    ensureSeeded();
    const rows = db.select().from(skills).orderBy(skills.sortOrder).all();
    return c.json(rows.map((r) => ({
        ...r,
        taskScopes: safeParseStringList(r.taskScopesJson, ['generate']),
        contextTags: safeParseStringList(r.contextTagsJson, ['always']),
        taskScopesJson: undefined,
        contextTagsJson: undefined,
    })));
});
skillsRoutes.post('/import', requireRole('admin'), async (c) => {
    ensureSeeded();
    const body = await c.req
        .json()
        .catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body))
        return c.json({ error: 'Invalid JSON body' }, 400);
    let rawMd = typeof body.markdown === 'string' ? body.markdown : '';
    let fallbackName = '';
    if (typeof body.url === 'string' && body.url.trim()) {
        let targetUrl;
        try {
            targetUrl = resolveGithubRawUrl(body.url);
        }
        catch (e) {
            return c.json({ error: e.message }, 400);
        }
        try {
            rawMd = await fetchGitHubText(targetUrl);
            const segs = new URL(targetUrl).pathname.split('/').filter(Boolean);
            const last = segs[segs.length - 1] || '';
            fallbackName = last.toLowerCase() === 'skill.md' ? segs[segs.length - 2] || 'Imported Skill' : last.replace(/\.md$/i, '');
        }
        catch (e) {
            return c.json({ error: `Gagal mengambil URL: ${e.message}` }, 400);
        }
    }
    if (!rawMd.trim())
        return c.json({ error: 'Isi markdown atau URL SKILL.md wajib diisi' }, 400);
    const parsed = parseSkillMarkdown(rawMd);
    const content = parsed.body.slice(0, 30000);
    if (content.trim().length < 20) {
        return c.json({ error: 'Konten skill terlalu pendek (minimal 20 karakter)' }, 400);
    }
    const h1Match = content.match(/^#\s+(.+)$/m)?.[1]?.replace(/^SKILL:\s*/i, '').trim();
    const finalName = (str(body.name) || parsed.frontName || h1Match || fallbackName || 'Imported Skill').slice(0, 120);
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
    const id = c.req.param('id');
    const row = db.select().from(skills).where(eq(skills.id, id)).get();
    if (!row)
        return c.json({ error: 'Not found' }, 404);
    db.update(skills).set({ isEnabled: row.isEnabled ? 0 : 1, updatedAt: nowMs() }).where(eq(skills.id, id)).run();
    return c.json({ ok: true, isEnabled: row.isEnabled ? 0 : 1 });
});
skillsRoutes.put('/:id', requireRole('admin'), async (c) => {
    ensureSeeded();
    const id = c.req.param('id');
    const row = db.select().from(skills).where(eq(skills.id, id)).get();
    if (!row)
        return c.json({ error: 'Not found' }, 404);
    const body = await c.req
        .json()
        .catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body))
        return c.json({ error: 'Invalid body' }, 400);
    const content = body.content === undefined || body.content === null ? row.content : isStr(body.content) ? body.content : null;
    if (content === null)
        return c.json({ error: 'content harus string' }, 400);
    if (content.trim().length < 20)
        return c.json({ error: 'Skill content too short (min 20 chars)' }, 400);
    if (body.name !== undefined && !isStr(body.name))
        return c.json({ error: 'name harus string' }, 400);
    if (body.taskScopes !== undefined && !Array.isArray(body.taskScopes))
        return c.json({ error: 'taskScopes harus array' }, 400);
    if (body.contextTags !== undefined && !Array.isArray(body.contextTags))
        return c.json({ error: 'contextTags harus array' }, 400);
    db.update(skills)
        .set({
        name: str(body.name).slice(0, 120) || row.name,
        content,
        taskScopesJson: body.taskScopes !== undefined ? JSON.stringify(normalizeScopes(body.taskScopes)) : row.taskScopesJson,
        contextTagsJson: body.contextTags !== undefined ? JSON.stringify(normalizeContextTags(body.contextTags)) : row.contextTagsJson,
        updatedAt: nowMs(),
    })
        .where(eq(skills.id, id))
        .run();
    return c.json({ ok: true });
});
skillsRoutes.post('/', requireRole('admin'), async (c) => {
    ensureSeeded();
    const body = await c.req
        .json()
        .catch(() => null);
    const name = str(body?.name);
    const content = str(body?.content);
    if (!name)
        return c.json({ error: 'Name required' }, 400);
    if (content.length < 20)
        return c.json({ error: 'Skill content too short (min 20 chars)' }, 400);
    const id = `custom-${crypto.randomUUID().slice(0, 8)}`;
    db.insert(skills)
        .values({
        id,
        name: name.slice(0, 120),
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
    const id = c.req.param('id');
    const row = db.select().from(skills).where(eq(skills.id, id)).get();
    if (!row)
        return c.json({ error: 'Not found' }, 404);
    if (row.isSystem)
        return c.json({ error: 'System skills cannot be deleted (disable instead)' }, 403);
    db.delete(skills).where(eq(skills.id, id)).run();
    return c.json({ ok: true });
});

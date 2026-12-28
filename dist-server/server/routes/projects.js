import { Hono } from 'hono';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { db, nextSnapshotVersion, sqlite, nowMs } from '../db/index.js';
import { projects, screens, screenSnapshots, comments, assets, screenMessages, components } from '../db/schema.js';
import { eq, asc, and } from 'drizzle-orm';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { ensureProjectDna, extractDna } from '../services/skillEngine.js';
import { insertComponentHtml, replaceElementByUid, replaceSharedPart, sanitizeAiHtml } from '../services/htmlDom.js';
import { buildPrototypeZip } from '../services/prototypeBuilder.js';
import { extractProjectDesignTokens } from '../services/designTokens.js';
import { normalizeAppSpec } from '../services/appSpec.js';
import { cancelRetheme, getRetheme, startRetheme } from '../services/rethemeRunner.js';
import { isAppPresetId } from '../../shared/appPresets.js';
import { isStr, isStrArray, jsonField, str } from '../lib/validate.js';
import { UPLOADS_DIR, safeAssetPath } from './assets.js';
export const projectsRoutes = new Hono();
projectsRoutes.use('*', requireAuth);
const VALID_PLATFORMS = ['web', 'mobile', 'desktop', 'responsive'];
const VALID_STACKS = ['html', 'react', 'vue', 'svelte'];
const VALID_PROJECT_TYPES = ['uiux', 'fullstack'];
// ---- Projects CRUD ----
projectsRoutes.get('/', (c) => {
    const rows = db
        .select({
        id: projects.id,
        name: projects.name,
        description: projects.description,
        platform: projects.platform,
        targetStack: projects.targetStack,
        stylePreset: projects.stylePreset,
        projectType: projects.projectType,
        appStackPreset: projects.appStackPreset,
        appConfigJson: projects.appConfigJson,
        createdAt: projects.createdAt,
        updatedAt: projects.updatedAt,
    })
        .from(projects)
        .orderBy(projects.updatedAt)
        .all();
    return c.json(rows.reverse());
});
projectsRoutes.get('/:id', (c) => {
    const project = db.select().from(projects).where(eq(projects.id, c.req.param('id'))).get();
    if (!project)
        return c.json({ error: 'Not found' }, 404);
    return c.json(project);
});
projectsRoutes.post('/', requireRole('admin', 'editor'), async (c) => {
    const body = await c.req
        .json()
        .catch(() => null);
    const name = str(body?.name);
    if (!name)
        return c.json({ error: 'Name required' }, 400);
    if (!isStr(body?.platform) || !VALID_PLATFORMS.includes(body.platform))
        return c.json({ error: 'Invalid platform' }, 400);
    if (!isStr(body?.targetStack) || !VALID_STACKS.includes(body.targetStack))
        return c.json({ error: 'Invalid targetStack' }, 400);
    const projectType = isStr(body.projectType) && VALID_PROJECT_TYPES.includes(body.projectType) ? body.projectType : 'uiux';
    const appStackPreset = isStr(body.appStackPreset) && isAppPresetId(body.appStackPreset) ? body.appStackPreset : 'react-hono-pg';
    let appConfigJson = '{}';
    if (body.appConfigJson !== undefined && body.appConfigJson !== null && body.appConfigJson !== '') {
        const parsed = jsonField(body.appConfigJson);
        if (!parsed.ok)
            return c.json({ error: 'Invalid appConfigJson' }, 400);
        appConfigJson = parsed.value;
    }
    let tokens = '{}';
    if (body.designTokensJson !== undefined && body.designTokensJson !== null && body.designTokensJson !== '') {
        const parsed = jsonField(body.designTokensJson);
        if (!parsed.ok)
            return c.json({ error: 'Invalid designTokensJson' }, 400);
        tokens = parsed.value;
    }
    const id = crypto.randomUUID();
    db.insert(projects)
        .values({
        id,
        name,
        description: str(body.description) || null,
        platform: body.platform,
        targetStack: body.targetStack,
        stylePreset: isStr(body.stylePreset) && body.stylePreset ? body.stylePreset : 'clean-saas',
        prdMarkdown: isStr(body.prdMarkdown) ? body.prdMarkdown : '',
        designTokensJson: tokens,
        projectType,
        appStackPreset,
        appConfigJson,
        createdAt: nowMs(),
        updatedAt: nowMs(),
    })
        .run();
    return c.json({ ok: true, id });
});
projectsRoutes.put('/:id', requireRole('admin', 'editor'), async (c) => {
    const id = c.req.param('id');
    const project = db.select().from(projects).where(eq(projects.id, id)).get();
    if (!project)
        return c.json({ error: 'Not found' }, 404);
    const body = await c.req
        .json()
        .catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body))
        return c.json({ error: 'Invalid body' }, 400);
    const patch = { updatedAt: nowMs() };
    if (body.name !== undefined && str(body.name))
        patch.name = str(body.name);
    if (body.description !== undefined) {
        if (body.description !== null && !isStr(body.description))
            return c.json({ error: 'Invalid description' }, 400);
        patch.description = str(body.description) || null;
    }
    if (body.platform !== undefined) {
        if (!isStr(body.platform) || !VALID_PLATFORMS.includes(body.platform))
            return c.json({ error: 'Invalid platform' }, 400);
        patch.platform = body.platform;
    }
    if (body.targetStack !== undefined) {
        if (!isStr(body.targetStack) || !VALID_STACKS.includes(body.targetStack))
            return c.json({ error: 'Invalid targetStack' }, 400);
        patch.targetStack = body.targetStack;
    }
    if (body.stylePreset !== undefined) {
        if (!isStr(body.stylePreset))
            return c.json({ error: 'Invalid stylePreset' }, 400);
        if (body.stylePreset)
            patch.stylePreset = body.stylePreset;
    }
    if (body.prdMarkdown !== undefined) {
        if (!isStr(body.prdMarkdown))
            return c.json({ error: 'Invalid prdMarkdown' }, 400);
        patch.prdMarkdown = body.prdMarkdown;
    }
    if (body.sharedLayout !== undefined) {
        if (!isStr(body.sharedLayout))
            return c.json({ error: 'Invalid sharedLayout' }, 400);
        patch.sharedLayout = body.sharedLayout;
    }
    if (body.designTokensJson !== undefined) {
        const parsed = jsonField(body.designTokensJson);
        if (!parsed.ok)
            return c.json({ error: 'Invalid designTokensJson' }, 400);
        patch.designTokensJson = parsed.value;
    }
    if (body.sitemapJson !== undefined) {
        const parsed = jsonField(body.sitemapJson);
        if (!parsed.ok)
            return c.json({ error: 'Invalid sitemapJson' }, 400);
        patch.sitemapJson = parsed.value;
    }
    if (body.disabledSkillIdsJson !== undefined) {
        const parsed = jsonField(body.disabledSkillIdsJson);
        if (!parsed.ok)
            return c.json({ error: 'Invalid disabledSkillIdsJson' }, 400);
        patch.disabledSkillIdsJson = parsed.value;
    }
    if (body.projectType !== undefined) {
        if (!isStr(body.projectType) || !VALID_PROJECT_TYPES.includes(body.projectType))
            return c.json({ error: 'Invalid projectType' }, 400);
        patch.projectType = body.projectType;
    }
    if (body.appStackPreset !== undefined) {
        if (!isStr(body.appStackPreset) || !isAppPresetId(body.appStackPreset))
            return c.json({ error: 'Invalid appStackPreset' }, 400);
        patch.appStackPreset = body.appStackPreset;
    }
    if (body.appConfigJson !== undefined) {
        const parsed = jsonField(body.appConfigJson);
        if (!parsed.ok)
            return c.json({ error: 'Invalid appConfigJson' }, 400);
        patch.appConfigJson = parsed.value;
    }
    if (body.appSpecJson !== undefined) {
        if (!isStr(body.appSpecJson))
            return c.json({ error: 'Invalid appSpecJson' }, 400);
        if (!body.appSpecJson.trim()) {
            patch.appSpecJson = '';
        }
        else {
            try {
                const parsed = JSON.parse(body.appSpecJson);
                const { spec, errors } = normalizeAppSpec(parsed, {
                    presetId: patch.appStackPreset || project.appStackPreset,
                    appName: patch.name || project.name,
                    description: patch.description !== undefined ? String(patch.description || '') : project.description || '',
                });
                if (!spec)
                    return c.json({ error: errors.join('; ') || 'Invalid appSpecJson' }, 400);
                patch.appSpecJson = JSON.stringify(spec);
                patch.appStackPreset = spec.preset;
            }
            catch {
                return c.json({ error: 'Invalid appSpecJson' }, 400);
            }
        }
    }
    db.update(projects).set(patch).where(eq(projects.id, id)).run();
    return c.json({ ok: true });
});
projectsRoutes.delete('/:id', requireRole('admin', 'editor'), (c) => {
    const id = c.req.param('id');
    const project = db.select().from(projects).where(eq(projects.id, id)).get();
    if (!project)
        return c.json({ error: 'Not found' }, 404);
    db.delete(projects).where(eq(projects.id, id)).run();
    try {
        const uploadsRoot = path.resolve(UPLOADS_DIR);
        const projectDir = path.resolve(uploadsRoot, id);
        if (path.dirname(projectDir) === uploadsRoot) {
            fs.rmSync(projectDir, { recursive: true, force: true });
        }
    }
    catch {
        /* */
    }
    return c.json({ ok: true });
});
projectsRoutes.post('/:id/duplicate', requireRole('admin', 'editor'), (c) => {
    const sourceId = c.req.param('id');
    const project = db.select().from(projects).where(eq(projects.id, sourceId)).get();
    if (!project)
        return c.json({ error: 'Not found' }, 404);
    const newProjectId = crypto.randomUUID();
    const ts = nowMs();
    const srcAssets = db.select().from(assets).where(eq(assets.projectId, sourceId)).all();
    const srcScreens = listScreens(sourceId);
    const dstDir = path.join(UPLOADS_DIR, newProjectId);
    let createdDstDir = false;
    try {
        const assetCopies = srcAssets.map((a) => ({
            a,
            newAssetId: crypto.randomUUID(),
        }));
        if (assetCopies.length) {
            fs.mkdirSync(dstDir, { recursive: true });
            createdDstDir = true;
            for (const { a } of assetCopies) {
                const srcPath = safeAssetPath(sourceId, a.filename);
                const dstPath = safeAssetPath(newProjectId, a.filename);
                if (srcPath && dstPath && fs.existsSync(srcPath)) {
                    fs.copyFileSync(srcPath, dstPath);
                }
            }
        }
        const assetRewrites = assetCopies.map(({ a, newAssetId }) => [
            `/api/assets/${sourceId}/${a.id}`,
            `/api/assets/${newProjectId}/${newAssetId}`,
        ]);
        const rewriteUrls = (input) => {
            let out = input;
            for (const [oldUrl, newUrl] of assetRewrites) {
                out = out.split(oldUrl).join(newUrl);
            }
            return out;
        };
        sqlite.transaction(() => {
            db.insert(projects)
                .values({
                id: newProjectId,
                name: `${project.name} (Copy)`,
                description: project.description,
                platform: project.platform,
                targetStack: project.targetStack,
                stylePreset: project.stylePreset,
                prdMarkdown: project.prdMarkdown,
                designTokensJson: project.designTokensJson,
                sitemapJson: project.sitemapJson,
                sharedLayout: project.sharedLayout,
                projectDnaHtml: assetRewrites.length && project.projectDnaHtml ? rewriteUrls(project.projectDnaHtml) : project.projectDnaHtml,
                disabledSkillIdsJson: project.disabledSkillIdsJson,
                projectType: project.projectType,
                appStackPreset: project.appStackPreset,
                appConfigJson: project.appConfigJson,
                appSpecJson: project.appSpecJson,
                createdAt: ts,
                updatedAt: ts,
            })
                .run();
            for (const { a, newAssetId } of assetCopies) {
                db.insert(assets)
                    .values({
                    id: newAssetId,
                    projectId: newProjectId,
                    filename: a.filename,
                    originalName: a.originalName,
                    label: a.label,
                    usageNote: a.usageNote,
                    mimeType: a.mimeType,
                    assetType: a.assetType,
                    sizeBytes: a.sizeBytes,
                    createdAt: ts,
                })
                    .run();
            }
            for (const s of srcScreens) {
                db.insert(screens)
                    .values({
                    id: crypto.randomUUID(),
                    projectId: newProjectId,
                    slug: s.slug,
                    title: s.title,
                    description: s.description,
                    orderIndex: s.orderIndex,
                    htmlContent: rewriteUrls(s.htmlContent),
                    statesJson: rewriteUrls(s.statesJson),
                    isDnaSource: s.isDnaSource,
                    lintReportJson: s.lintReportJson,
                    createdAt: ts,
                    updatedAt: ts,
                })
                    .run();
            }
        })();
    }
    catch (err) {
        if (createdDstDir) {
            try {
                fs.rmSync(dstDir, { recursive: true, force: true });
            }
            catch {
                /* ignore cleanup error */
            }
        }
        throw err;
    }
    return c.json({ ok: true, id: newProjectId });
});
// ---- Screens ----
function listScreens(projectId) {
    return db.select().from(screens).where(eq(screens.projectId, projectId)).orderBy(asc(screens.orderIndex)).all();
}
function nextScreenOrder(projectId) {
    const rows = db.select({ orderIndex: screens.orderIndex }).from(screens).where(eq(screens.projectId, projectId)).all();
    return rows.reduce((max, r) => Math.max(max, r.orderIndex ?? -1), -1) + 1;
}
projectsRoutes.get('/:id/screens', (c) => {
    return c.json(listScreens(c.req.param('id')));
});
projectsRoutes.post('/:id/screens', requireRole('admin', 'editor'), async (c) => {
    const projectId = c.req.param('id');
    const project = db.select().from(projects).where(eq(projects.id, projectId)).get();
    if (!project)
        return c.json({ error: 'Not found' }, 404);
    const body = await c.req
        .json()
        .catch(() => null);
    if (body !== null && (typeof body !== 'object' || Array.isArray(body)))
        return c.json({ error: 'Invalid body' }, 400);
    const slug = str(body?.slug)
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, '-')
        .replace(/^-+|-+$/g, '') || `screen-${Date.now()}`;
    const title = str(body?.title) || slug;
    if (!slug)
        return c.json({ error: 'Slug required' }, 400);
    const existing = db
        .select()
        .from(screens)
        .where(and(eq(screens.projectId, projectId), eq(screens.slug, slug)))
        .get();
    if (existing)
        return c.json({ error: 'Slug already exists' }, 409);
    const id = crypto.randomUUID();
    const safeHtml = isStr(body?.htmlContent) && body.htmlContent ? sanitizeAiHtml(body.htmlContent) : '';
    const orderIndex = nextScreenOrder(projectId);
    db.insert(screens)
        .values({
        id,
        projectId,
        slug,
        title,
        description: str(body?.description) || null,
        orderIndex,
        htmlContent: safeHtml,
        createdAt: nowMs(),
        updatedAt: nowMs(),
    })
        .run();
    if (safeHtml.trim())
        ensureProjectDna(projectId);
    return c.json({ ok: true, id, slug });
});
// Reorder screens cleanly (MUST come before /:id/screens/:screenId)
projectsRoutes.put('/:id/screens/reorder', requireRole('admin', 'editor'), async (c) => {
    const projectId = c.req.param('id');
    const project = db.select().from(projects).where(eq(projects.id, projectId)).get();
    if (!project)
        return c.json({ error: 'Not found' }, 404);
    const body = await c.req.json().catch(() => null);
    if (!isStrArray(body?.screenIds))
        return c.json({ error: 'screenIds required' }, 400);
    const ids = body.screenIds;
    const existingIds = listScreens(projectId).map((s) => s.id);
    if (ids.length !== existingIds.length ||
        new Set(ids).size !== ids.length ||
        existingIds.some((id) => !ids.includes(id))) {
        return c.json({ error: 'screenIds harus berisi semua screen project tepat satu kali' }, 400);
    }
    const tx = sqlite.transaction((list) => {
        list.forEach((sid, idx) => {
            db.update(screens)
                .set({ orderIndex: idx, updatedAt: nowMs() })
                .where(and(eq(screens.id, sid), eq(screens.projectId, projectId)))
                .run();
        });
    });
    tx(ids);
    return c.json({ ok: true });
});
projectsRoutes.get('/:id/screens/:screenId', (c) => {
    const screen = db.select().from(screens).where(eq(screens.id, c.req.param('screenId'))).get();
    if (!screen || screen.projectId !== c.req.param('id'))
        return c.json({ error: 'Not found' }, 404);
    return c.json(screen);
});
projectsRoutes.put('/:id/screens/:screenId', requireRole('admin', 'editor'), async (c) => {
    const projectId = c.req.param('id');
    const screenId = c.req.param('screenId');
    const screen = db.select().from(screens).where(eq(screens.id, screenId)).get();
    if (!screen || screen.projectId !== projectId)
        return c.json({ error: 'Not found' }, 404);
    const body = await c.req
        .json()
        .catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body))
        return c.json({ error: 'Invalid body' }, 400);
    const patch = { updatedAt: nowMs() };
    if (body.title !== undefined) {
        if (!isStr(body.title))
            return c.json({ error: 'Invalid title' }, 400);
        if (str(body.title))
            patch.title = str(body.title);
    }
    if (body.description !== undefined) {
        if (body.description !== null && !isStr(body.description))
            return c.json({ error: 'Invalid description' }, 400);
        patch.description = isStr(body.description) ? body.description : null;
    }
    if (body.lintReportJson !== undefined) {
        const parsed = jsonField(body.lintReportJson);
        if (!parsed.ok)
            return c.json({ error: 'Invalid lintReportJson' }, 400);
        patch.lintReportJson = parsed.value;
    }
    if (body.statesJson !== undefined) {
        const parsed = jsonField(body.statesJson);
        if (!parsed.ok)
            return c.json({ error: 'Invalid statesJson' }, 400);
        patch.statesJson = parsed.value;
    }
    if (body.htmlContent !== undefined) {
        if (!isStr(body.htmlContent))
            return c.json({ error: 'Invalid htmlContent' }, 400);
        const safeHtml = sanitizeAiHtml(body.htmlContent);
        if (safeHtml !== screen.htmlContent) {
            patch.htmlContent = safeHtml;
        }
    }
    sqlite.transaction(() => {
        if (typeof patch.htmlContent === 'string' && screen.htmlContent && str(body.snapshotLabel)) {
            db.insert(screenSnapshots)
                .values({
                id: crypto.randomUUID(),
                screenId,
                versionNumber: nextSnapshotVersion(screenId),
                label: str(body.snapshotLabel),
                htmlContent: screen.htmlContent,
                statesJson: screen.statesJson,
                createdAt: nowMs(),
            })
                .run();
        }
        db.update(screens).set(patch).where(eq(screens.id, screenId)).run();
    })();
    if (typeof patch.htmlContent === 'string' && patch.htmlContent.trim()) {
        ensureProjectDna(projectId);
    }
    return c.json({ ok: true });
});
projectsRoutes.post('/:id/screens/:screenId/duplicate', requireRole('admin', 'editor'), (c) => {
    const projectId = c.req.param('id');
    const screenId = c.req.param('screenId');
    const screen = db.select().from(screens).where(eq(screens.id, screenId)).get();
    if (!screen || screen.projectId !== projectId)
        return c.json({ error: 'Not found' }, 404);
    const existing = listScreens(projectId);
    const slugSet = new Set(existing.map((s) => s.slug));
    let slug = `${screen.slug}-copy`;
    let n = 2;
    while (slugSet.has(slug)) {
        slug = `${screen.slug}-copy-${n++}`;
    }
    const newId = crypto.randomUUID();
    db.insert(screens)
        .values({
        id: newId,
        projectId,
        slug,
        title: `${screen.title} (Copy)`,
        description: screen.description,
        orderIndex: nextScreenOrder(projectId),
        htmlContent: screen.htmlContent,
        statesJson: screen.statesJson,
        lintReportJson: screen.lintReportJson,
        createdAt: nowMs(),
        updatedAt: nowMs(),
    })
        .run();
    return c.json({ ok: true, id: newId, slug });
});
projectsRoutes.delete('/:id/screens/:screenId', requireRole('admin', 'editor'), (c) => {
    const screenId = c.req.param('screenId');
    const screen = db.select().from(screens).where(eq(screens.id, screenId)).get();
    if (!screen || screen.projectId !== c.req.param('id'))
        return c.json({ error: 'Not found' }, 404);
    db.delete(screens).where(eq(screens.id, screenId)).run();
    return c.json({ ok: true });
});
// ---- Chat history per screen ----
projectsRoutes.get('/:id/screens/:screenId/messages', (c) => {
    const projectId = c.req.param('id');
    const screenId = c.req.param('screenId');
    const screen = db.select().from(screens).where(eq(screens.id, screenId)).get();
    if (!screen || screen.projectId !== projectId)
        return c.json({ error: 'Not found' }, 404);
    const rows = db
        .select()
        .from(screenMessages)
        .where(eq(screenMessages.screenId, screenId))
        .orderBy(asc(screenMessages.createdAt))
        .all();
    return c.json(rows);
});
projectsRoutes.delete('/:id/screens/:screenId/messages', requireRole('admin', 'editor'), (c) => {
    const projectId = c.req.param('id');
    const screenId = c.req.param('screenId');
    const screen = db.select().from(screens).where(eq(screens.id, screenId)).get();
    if (!screen || screen.projectId !== projectId)
        return c.json({ error: 'Not found' }, 404);
    db.delete(screenMessages).where(eq(screenMessages.screenId, screenId)).run();
    return c.json({ ok: true });
});
// ---- Comments (pin — viewers can also post review pins!) ----
projectsRoutes.get('/:id/comments', (c) => {
    const rows = db.select().from(comments).where(eq(comments.projectId, c.req.param('id'))).all();
    return c.json(rows.reverse());
});
projectsRoutes.post('/:id/comments', async (c) => {
    const projectId = c.req.param('id');
    const body = await c.req
        .json()
        .catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body))
        return c.json({ error: 'Invalid body' }, 400);
    const screenId = isStr(body.screenId) ? body.screenId : '';
    if (!screenId)
        return c.json({ error: 'screenId required' }, 400);
    const screen = db.select().from(screens).where(eq(screens.id, screenId)).get();
    if (!screen || screen.projectId !== projectId)
        return c.json({ error: 'Invalid screenId' }, 400);
    const targetUid = isStr(body.targetUid) ? body.targetUid : '';
    const instruction = isStr(body.instruction) ? body.instruction.trim() : '';
    if (!targetUid || !instruction)
        return c.json({ error: 'targetUid & instruction required' }, 400);
    if (typeof body.pinXPct !== 'number' || typeof body.pinYPct !== 'number' || !Number.isFinite(body.pinXPct) || !Number.isFinite(body.pinYPct)) {
        return c.json({ error: 'pin coordinates required' }, 400);
    }
    const id = crypto.randomUUID();
    db.insert(comments)
        .values({
        id,
        projectId,
        screenId: screen.id,
        targetUid,
        elementTag: isStr(body.elementTag) && body.elementTag ? body.elementTag.slice(0, 40) : null,
        elementSnippet: (isStr(body.elementSnippet) ? body.elementSnippet : '').slice(0, 500),
        pinXPct: Math.max(0, Math.min(100, body.pinXPct)),
        pinYPct: Math.max(0, Math.min(100, body.pinYPct)),
        authorName: ((isStr(body.authorName) && body.authorName) || c.get('user')?.username || 'Admin').slice(0, 60),
        instruction: instruction.slice(0, 2000),
        applyGlobally: body.applyGlobally ? 1 : 0,
        status: 'open',
        createdAt: nowMs(),
    })
        .run();
    return c.json({ ok: true, id });
});
// Direct micro-edit persist (0 token) — replace single data-uid element safely via DOM parser
projectsRoutes.post('/:id/screens/:screenId/patch-element', requireRole('admin', 'editor'), async (c) => {
    const projectId = c.req.param('id');
    const screenId = c.req.param('screenId');
    const screen = db.select().from(screens).where(eq(screens.id, screenId)).get();
    if (!screen || screen.projectId !== projectId)
        return c.json({ error: 'Not found' }, 404);
    const body = await c.req.json().catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body))
        return c.json({ error: 'Invalid body' }, 400);
    const targetUid = isStr(body.targetUid) ? body.targetUid.trim() : '';
    const newHtml = isStr(body.newHtml) ? body.newHtml : '';
    if (!targetUid || !newHtml)
        return c.json({ error: 'targetUid & newHtml required' }, 400);
    const safeElementHtml = sanitizeAiHtml(newHtml);
    const patched = replaceElementByUid(screen.htmlContent, targetUid, safeElementHtml);
    if (!patched.found)
        return c.json({ error: `Element data-uid="${targetUid}" not found` }, 404);
    let syncedScreens = 0;
    sqlite.transaction(() => {
        db.insert(screenSnapshots)
            .values({
            id: crypto.randomUUID(),
            screenId,
            versionNumber: nextSnapshotVersion(screenId),
            label: `direct edit: ${targetUid}`,
            htmlContent: screen.htmlContent,
            statesJson: screen.statesJson,
            createdAt: nowMs(),
        })
            .run();
        db.update(screens).set({ htmlContent: patched.html, updatedAt: nowMs() }).where(eq(screens.id, screenId)).run();
        if (body.applyGlobally && patched.sharedPart) {
            for (const sib of listScreens(projectId)) {
                if (sib.id === screenId || !sib.htmlContent.trim())
                    continue;
                const sibRes = replaceSharedPart(sib.htmlContent, patched.sharedPart, safeElementHtml);
                if (!sibRes.replaced)
                    continue;
                db.insert(screenSnapshots)
                    .values({
                    id: crypto.randomUUID(),
                    screenId: sib.id,
                    versionNumber: nextSnapshotVersion(sib.id),
                    label: `global direct edit: ${patched.sharedPart}`,
                    htmlContent: sib.htmlContent,
                    statesJson: sib.statesJson,
                    createdAt: nowMs(),
                })
                    .run();
                db.update(screens).set({ htmlContent: sibRes.html, updatedAt: nowMs() }).where(eq(screens.id, sib.id)).run();
                syncedScreens++;
            }
        }
    })();
    return c.json({ ok: true, syncedScreens });
});
// Insert reusable component snippet into a screen (0 token)
projectsRoutes.post('/:id/retheme', requireRole('admin', 'editor'), async (c) => {
    const projectId = c.req.param('id');
    const project = db.select().from(projects).where(eq(projects.id, projectId)).get();
    if (!project)
        return c.json({ error: 'Not found' }, 404);
    const body = await c.req.json().catch(() => null);
    if (body !== null && (typeof body !== 'object' || Array.isArray(body))) {
        return c.json({ error: 'Invalid body' }, 400);
    }
    if (body?.tokens !== undefined) {
        if (typeof body.tokens !== 'object' || body.tokens === null || Array.isArray(body.tokens)) {
            return c.json({ error: 'tokens harus object' }, 400);
        }
        const clean = {};
        for (const [k, v] of Object.entries(body.tokens)) {
            if (typeof k === 'string' && k.startsWith('--') && typeof v === 'string')
                clean[k] = v.slice(0, 200);
        }
        db.update(projects)
            .set({ designTokensJson: JSON.stringify(clean), updatedAt: nowMs() })
            .where(eq(projects.id, projectId))
            .run();
    }
    try {
        const state = startRetheme(projectId, isStr(body?.instruction) ? body.instruction.slice(0, 1000) : undefined);
        return c.json({ ok: true, state });
    }
    catch (err) {
        return c.json({ error: String(err?.message || err) }, 400);
    }
});
projectsRoutes.get('/:id/retheme', (c) => {
    return c.json(getRetheme(c.req.param('id')) || { status: 'idle' });
});
projectsRoutes.post('/:id/retheme/cancel', requireRole('admin', 'editor'), (c) => {
    return c.json({ ok: cancelRetheme(c.req.param('id')) });
});
projectsRoutes.post('/:id/screens/:screenId/insert-component', requireRole('admin', 'editor'), async (c) => {
    const projectId = c.req.param('id');
    const screenId = c.req.param('screenId');
    const screen = db.select().from(screens).where(eq(screens.id, screenId)).get();
    if (!screen || screen.projectId !== projectId)
        return c.json({ error: 'Not found' }, 404);
    const body = await c.req
        .json()
        .catch(() => null);
    let snippet = str(body?.htmlContent);
    let compName = str(body?.label) || 'component';
    const componentId = isStr(body?.componentId) ? body.componentId : '';
    if (componentId) {
        const comp = db.select().from(components).where(eq(components.id, componentId)).get();
        if (!comp)
            return c.json({ error: 'Komponen tidak ditemukan' }, 404);
        snippet = comp.htmlContent;
        compName = comp.name;
    }
    if (!snippet)
        return c.json({ error: 'componentId atau htmlContent wajib diisi' }, 400);
    const position = body?.position === 'prepend' || body?.position === 'after_uid' ? body.position : 'append';
    const targetUid = isStr(body?.targetUid) ? body.targetUid : undefined;
    const safeSnippet = sanitizeAiHtml(snippet);
    const nextHtml = sanitizeAiHtml(insertComponentHtml(screen.htmlContent, safeSnippet, position, targetUid));
    if (screen.htmlContent) {
        db.insert(screenSnapshots)
            .values({
            id: crypto.randomUUID(),
            screenId,
            versionNumber: nextSnapshotVersion(screenId),
            label: `insert: ${compName}`,
            htmlContent: screen.htmlContent,
            statesJson: screen.statesJson,
            createdAt: nowMs(),
        })
            .run();
    }
    db.update(screens).set({ htmlContent: nextHtml, updatedAt: nowMs() }).where(eq(screens.id, screenId)).run();
    ensureProjectDna(projectId);
    return c.json({ ok: true });
});
// ---- DNA re-extract ----
projectsRoutes.post('/:id/dna/reextract', requireRole('admin', 'editor'), (c) => {
    const projectId = c.req.param('id');
    const project = db.select().from(projects).where(eq(projects.id, projectId)).get();
    if (!project)
        return c.json({ error: 'Not found' }, 404);
    const rows = listScreens(projectId).filter((s) => s.htmlContent);
    const dna = extractDna(rows.map((r) => r.htmlContent));
    db.update(projects).set({ projectDnaHtml: dna, updatedAt: nowMs() }).where(eq(projects.id, projectId)).run();
    return c.json({ ok: true, dna });
});
// ---- Snapshots & restore ----
projectsRoutes.get('/:id/screens/:screenId/snapshots', (c) => {
    const screen = db.select().from(screens).where(eq(screens.id, c.req.param('screenId'))).get();
    if (!screen || screen.projectId !== c.req.param('id'))
        return c.json({ error: 'Not found' }, 404);
    const rows = db.select().from(screenSnapshots).where(eq(screenSnapshots.screenId, screen.id)).all();
    return c.json(rows.reverse());
});
projectsRoutes.post('/:id/screens/:screenId/snapshots', requireRole('admin', 'editor'), async (c) => {
    const screen = db.select().from(screens).where(eq(screens.id, c.req.param('screenId'))).get();
    if (!screen || screen.projectId !== c.req.param('id'))
        return c.json({ error: 'Not found' }, 404);
    const body = await c.req.json().catch(() => null);
    const label = (isStr(body?.label) && body.label.trim()) ? body.label.trim().slice(0, 120) : 'manual snapshot';
    const id = crypto.randomUUID();
    let versionNumber = 1;
    sqlite.transaction(() => {
        versionNumber = nextSnapshotVersion(screen.id);
        db.insert(screenSnapshots)
            .values({
            id,
            screenId: screen.id,
            versionNumber,
            label,
            htmlContent: screen.htmlContent,
            statesJson: screen.statesJson,
            createdAt: nowMs(),
        })
            .run();
    })();
    return c.json({ ok: true, id, versionNumber, label });
});
projectsRoutes.post('/:id/screens/:screenId/snapshots/:snapId/restore', requireRole('admin', 'editor'), (c) => {
    const snap = db.select().from(screenSnapshots).where(eq(screenSnapshots.id, c.req.param('snapId'))).get();
    const screen = db.select().from(screens).where(eq(screens.id, c.req.param('screenId'))).get();
    if (!snap || !screen || snap.screenId !== screen.id || screen.projectId !== c.req.param('id')) {
        return c.json({ error: 'Not found' }, 404);
    }
    db.insert(screenSnapshots)
        .values({
        id: crypto.randomUUID(),
        screenId: screen.id,
        versionNumber: nextSnapshotVersion(screen.id),
        label: 'before restore',
        htmlContent: screen.htmlContent,
        statesJson: screen.statesJson,
        createdAt: nowMs(),
    })
        .run();
    db.update(screens)
        .set({ htmlContent: snap.htmlContent, statesJson: snap.statesJson, updatedAt: nowMs() })
        .where(eq(screens.id, screen.id))
        .run();
    return c.json({ ok: true });
});
projectsRoutes.delete('/:id/screens/:screenId/snapshots/:snapId', requireRole('admin', 'editor'), (c) => {
    const snap = db.select().from(screenSnapshots).where(eq(screenSnapshots.id, c.req.param('snapId'))).get();
    const screen = db.select().from(screens).where(eq(screens.id, c.req.param('screenId'))).get();
    if (!snap || !screen || snap.screenId !== screen.id || screen.projectId !== c.req.param('id')) {
        return c.json({ error: 'Not found' }, 404);
    }
    db.delete(screenSnapshots).where(eq(screenSnapshots.id, snap.id)).run();
    return c.json({ ok: true });
});
// ---- 0-Token Clickable Prototype ZIP & Design Tokens Export ----
projectsRoutes.get('/:id/export/prototype', async (c) => {
    const id = c.req.param('id');
    const project = db.select().from(projects).where(eq(projects.id, id)).get();
    if (!project)
        return c.json({ error: 'Not found' }, 404);
    const screenRows = listScreens(id);
    const assetRows = db.select().from(assets).where(eq(assets.projectId, id)).all();
    const buf = await buildPrototypeZip(project, screenRows, assetRows, UPLOADS_DIR);
    const safeName = project.name
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'kanvasforge';
    c.header('Content-Type', 'application/zip');
    c.header('Content-Disposition', `attachment; filename="${safeName}-prototype.zip"`);
    return c.body(new Uint8Array(buf));
});
projectsRoutes.get('/:id/export/tokens', (c) => {
    const id = c.req.param('id');
    const project = db.select().from(projects).where(eq(projects.id, id)).get();
    if (!project)
        return c.json({ error: 'Not found' }, 404);
    const result = extractProjectDesignTokens(project, listScreens(id));
    const format = c.req.query('format');
    const download = c.req.query('download') === '1';
    if (format === 'css' || format === 'tailwind-v4' || format === 'tailwind-v3' || format === 'json') {
        const fileMap = {
            css: { content: result.files.css, name: 'tokens.css', mime: 'text/css; charset=utf-8' },
            'tailwind-v4': { content: result.files.tailwindV4, name: 'theme.css', mime: 'text/css; charset=utf-8' },
            'tailwind-v3': {
                content: result.files.tailwindV3,
                name: 'tailwind.config.js',
                mime: 'application/javascript; charset=utf-8',
            },
            json: { content: result.files.w3cJson, name: 'tokens.json', mime: 'application/json; charset=utf-8' },
        };
        const picked = fileMap[format];
        c.header('Content-Type', picked.mime);
        if (download)
            c.header('Content-Disposition', `attachment; filename="${picked.name}"`);
        return c.body(picked.content);
    }
    return c.json(result);
});

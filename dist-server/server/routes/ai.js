import { Hono } from 'hono';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import archiver from 'archiver';
import { db, nextSnapshotVersion, nowMs, sqlite } from '../db/index.js';
import { projects, screens, comments, assets, screenSnapshots, screenMessages } from '../db/schema.js';
import { and, asc, eq, inArray } from 'drizzle-orm';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { createJob, getJob } from '../services/jobRunner.js';
import { composeSystemPrompt, ensureProjectDna, pickModelForJob } from '../services/skillEngine.js';
import { getRouterConfig } from '../services/settingsService.js';
import { hasElementUid, replaceElementByUid, replaceSharedPart, safeRepoPath, sanitizeAiHtml, summarizeScreenHtml } from '../services/htmlDom.js';
import { cancelBatch, getBatch, startBatch } from '../services/batchRunner.js';
import { buildSpecContext, compactHtmlForClient, screensDigestForSpec } from '../services/appSpec.js';
import { extractProjectDesignTokens } from '../services/designTokens.js';
import { APP_PRESETS, isAppPresetId, resolveAppAssetTarget, resolveStackProfile } from '../../shared/appPresets.js';
import { buildFontsHeadTags } from '../../shared/fonts.js';
import { cleanupOldExports } from '../services/bootstrap.js';
import { UPLOADS_DIR, safeAssetPath } from './assets.js';
import { APPLY_COMMENTS_PROMPT, APP_SPEC_PROMPT, assetManifestFor, AUTOFIX_PROMPT, CHAT_EDIT_PROMPT, COMPILE_PROMPT, EXTRACT_PLAN_PROMPT, extractJson, GENERATE_SCREEN_PROMPT, GENERATE_STATE_PROMPT, PLAN_ADDITIONAL_SCREENS_PROMPT, PRD_GENERATE_PROMPT, PRD_QUESTIONS_PROMPT, screenContextFor, VARIATIONS_PROMPT, VISION_TO_UI_PROMPT, } from '../services/aiPrompts.js';
import { isStr } from '../lib/validate.js';
export const aiRoutes = new Hono();
aiRoutes.use('*', requireAuth);
aiRoutes.post('*', requireRole('admin', 'editor'));
function requireProject(id) {
    return db.select().from(projects).where(eq(projects.id, id)).get();
}
function parseSitemap(raw) {
    if (!raw)
        return [];
    try {
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : [];
    }
    catch {
        return [];
    }
}
function parseJsonArray(raw) {
    if (!raw)
        return [];
    try {
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : [];
    }
    catch {
        return [];
    }
}
function extractScreenItems(parsed) {
    let raw = [];
    if (Array.isArray(parsed)) {
        raw = parsed;
    }
    else if (parsed && typeof parsed === 'object') {
        const obj = parsed;
        if (Array.isArray(obj.screens))
            raw = obj.screens;
        else if (Array.isArray(obj.new_screens))
            raw = obj.new_screens;
        else if (Array.isArray(obj.pages))
            raw = obj.pages;
    }
    return raw.filter((item) => {
        if (!item || typeof item !== 'object')
            return false;
        const entry = item;
        return Boolean(String(entry.title || '').trim() || String(entry.slug || '').trim());
    });
}
const RESPONSE_JSON = new Set([
    'prd_questions',
    'prd_generate',
    'extract_plan',
    'plan_screens',
    'apply_comments',
    'autofix',
    'chat_edit',
    'generate_variations',
    'compile_code',
    'extract_app_spec',
]);
const USER_PROMPT_HAS_SCREEN_HTML = new Set([
    'generate_state',
    'generate_variations',
    'apply_comments',
    'autofix',
    'chat_edit',
]);
const NEEDS_ASSET_MANIFEST = new Set([
    'generate_screen',
    'vision_to_ui',
    'apply_comments',
    'autofix',
    'chat_edit',
]);
const BIG_OUTPUT = new Set([
    'generate_screen',
    'generate_state',
    'compile_code',
    'autofix',
    'chat_edit',
    'generate_variations',
    'vision_to_ui',
]);
const MULTI_OUTPUT = new Set(['compile_code', 'generate_variations']);
const ALLOWED_START_JOB_TYPES = new Set([
    'prd_questions',
    'prd_generate',
    'extract_plan',
    'plan_screens',
    'generate_screen',
    'generate_state',
    'generate_variations',
    'apply_comments',
    'autofix',
    'chat_edit',
    'compile_code',
    'vision_to_ui',
    'extract_app_spec',
]);
const VALID_COMPILE_STACKS = new Set(['html', 'react', 'vue', 'svelte']);
// POST /api/ai/start — generic AI job launcher
aiRoutes.post('/start', async (c) => {
    const body = await c.req
        .json()
        .catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body))
        return c.json({ error: 'Invalid body' }, 400);
    if (!isStr(body.jobType))
        return c.json({ error: 'jobType required' }, 400);
    if (body.projectId !== undefined && body.projectId !== null && !isStr(body.projectId))
        return c.json({ error: 'Invalid projectId' }, 400);
    if (body.screenId !== undefined && body.screenId !== null && !isStr(body.screenId))
        return c.json({ error: 'Invalid screenId' }, 400);
    if (body.input !== undefined && body.input !== null && (typeof body.input !== 'object' || Array.isArray(body.input))) {
        return c.json({ error: 'Invalid input' }, 400);
    }
    const jobType = body.jobType;
    if (!ALLOWED_START_JOB_TYPES.has(jobType)) {
        return c.json({ error: `Unknown jobType: ${jobType}` }, 400);
    }
    const cfg = getRouterConfig();
    const model = pickModelForJob(jobType, cfg);
    if (!cfg.baseUrl?.trim() || (!model?.trim() && !cfg.fallbackModel?.trim())) {
        return c.json({ error: 'Konfigurasi AI Router belum lengkap (atur Base URL & model di Pengaturan).' }, 400);
    }
    const projectId = body.projectId || undefined;
    const screenId = body.screenId || undefined;
    const input = (body.input || {});
    const fastMode = Boolean(input.fastMode);
    let screenHint;
    if (jobType === 'generate_screen' && projectId) {
        const project = requireProject(projectId);
        const plan = Array.isArray(input.plan) ? input.plan : undefined;
        const siblings = parseSitemap(project?.sitemapJson);
        const item = (plan || siblings).find((p) => p.slug === input.slug);
        screenHint = {
            slug: item?.slug || String(input.slug || ''),
            title: item?.title,
            description: item?.description || (typeof input.notes === 'string' ? input.notes : undefined),
        };
    }
    else if (jobType === 'vision_to_ui') {
        screenHint = {
            slug: typeof input.slug === 'string' ? input.slug : undefined,
            title: typeof input.title === 'string' ? input.title : undefined,
            description: typeof input.instructions === 'string' ? input.instructions : undefined,
        };
    }
    else if (jobType === 'chat_edit') {
        screenHint = { instruction: typeof input.instruction === 'string' ? input.instruction : undefined };
    }
    let messages = [];
    const system = composeSystemPrompt(jobType, projectId, screenId, {
        screenContext: USER_PROMPT_HAS_SCREEN_HTML.has(jobType) ? '' : screenContextFor(screenId),
        assetManifest: projectId && NEEDS_ASSET_MANIFEST.has(jobType) ? assetManifestFor(projectId) : '',
        fastMode,
        screenHint,
    });
    switch (jobType) {
        case 'prd_questions': {
            messages = [{ role: 'user', content: PRD_QUESTIONS_PROMPT(input.initialContext || '') }];
            break;
        }
        case 'prd_generate': {
            messages = [
                {
                    role: 'user',
                    content: PRD_GENERATE_PROMPT(input.answers || input.rawPrd || '', input.platform || 'responsive', input.stack || 'html'),
                },
            ];
            break;
        }
        case 'extract_plan': {
            const project = projectId ? requireProject(projectId) : null;
            if (!project)
                return c.json({ error: 'projectId required' }, 400);
            messages = [{ role: 'user', content: EXTRACT_PLAN_PROMPT(project.prdMarkdown, project.platform, project.targetStack) }];
            break;
        }
        case 'plan_screens': {
            const project = projectId ? requireProject(projectId) : null;
            if (!project)
                return c.json({ error: 'projectId required' }, 400);
            const prompt = String(input.prompt || '').trim();
            if (!prompt)
                return c.json({ error: 'prompt required' }, 400);
            const existingRows = db
                .select()
                .from(screens)
                .where(eq(screens.projectId, project.id))
                .orderBy(asc(screens.orderIndex))
                .all();
            const requestedRefs = Array.isArray(input.referenceScreenIds)
                ? input.referenceScreenIds.filter((id) => typeof id === 'string' && id.trim().length > 0)
                : [];
            const defaultRefs = existingRows.some((s) => s.htmlContent?.trim())
                ? existingRows.filter((s) => s.htmlContent?.trim()).map((s) => s.id)
                : existingRows.map((s) => s.id);
            const refIdSet = new Set(requestedRefs.length ? requestedRefs : defaultRefs);
            const existingScreens = existingRows.map((s) => {
                const isReference = refIdSet.has(s.id);
                return {
                    slug: s.slug,
                    title: s.title,
                    description: s.description || '',
                    digest: summarizeScreenHtml(s.htmlContent, isReference ? 700 : 280),
                    isReference,
                };
            });
            const rawCount = Number(input.requestedCount);
            const requestedCount = Number.isInteger(rawCount) && rawCount >= 1 && rawCount <= 10 ? rawCount : undefined;
            messages = [
                {
                    role: 'user',
                    content: PLAN_ADDITIONAL_SCREENS_PROMPT({
                        projectName: project.name,
                        projectDescription: project.description || '',
                        platform: project.platform,
                        targetStack: project.targetStack,
                        stylePreset: project.stylePreset,
                        prdExcerpt: project.prdMarkdown || '',
                        existingScreens,
                        userPrompt: prompt,
                        requestedCount,
                    }),
                },
            ];
            break;
        }
        case 'generate_screen': {
            const project = projectId ? requireProject(projectId) : null;
            if (!project)
                return c.json({ error: 'projectId required' }, 400);
            const plan = Array.isArray(input.plan) ? input.plan : undefined;
            const siblings = parseSitemap(project.sitemapJson);
            const item = (plan || siblings).find((p) => p?.slug === input.slug);
            if (!item)
                return c.json({ error: 'Unknown screen slug' }, 400);
            messages = [
                {
                    role: 'user',
                    content: GENERATE_SCREEN_PROMPT(project.name, project.description || '', project.targetStack, project.stylePreset, project.prdMarkdown, plan || siblings, item, input.notes, project.sharedLayout, fastMode),
                },
            ];
            break;
        }
        case 'generate_state': {
            const screen = screenId ? db.select().from(screens).where(eq(screens.id, screenId)).get() : null;
            if (!screen)
                return c.json({ error: 'screenId required' }, 400);
            if (projectId && screen.projectId !== projectId)
                return c.json({ error: 'screen tidak berada di project ini' }, 400);
            messages = [
                {
                    role: 'user',
                    content: GENERATE_STATE_PROMPT(screen.title, screen.htmlContent, input.stateName || 'loading', input.description || ''),
                },
            ];
            break;
        }
        case 'generate_variations': {
            const project = projectId ? requireProject(projectId) : null;
            const screen = screenId ? db.select().from(screens).where(eq(screens.id, screenId)).get() : null;
            if (!project || !screen)
                return c.json({ error: 'projectId & screenId required' }, 400);
            if (screen.projectId !== project.id)
                return c.json({ error: 'screen tidak berada di project ini' }, 400);
            messages = [
                {
                    role: 'user',
                    content: VARIATIONS_PROMPT(project.name, screen.title, screen.slug, project.stylePreset, screen.htmlContent, input.notes),
                },
            ];
            break;
        }
        case 'apply_comments': {
            const project = projectId ? requireProject(projectId) : null;
            const screen = screenId ? db.select().from(screens).where(eq(screens.id, screenId)).get() : null;
            if (!project || !screen)
                return c.json({ error: 'projectId & screenId required' }, 400);
            if (screen.projectId !== project.id)
                return c.json({ error: 'screen tidak berada di project ini' }, 400);
            const requestedIds = Array.isArray(input.commentIds)
                ? input.commentIds.filter((id) => typeof id === 'string' && id.trim().length > 0)
                : [];
            const openComments = requestedIds.length
                ? db
                    .select()
                    .from(comments)
                    .where(and(eq(comments.screenId, screen.id), inArray(comments.id, requestedIds)))
                    .all()
                : db
                    .select()
                    .from(comments)
                    .where(and(eq(comments.screenId, screen.id), eq(comments.status, 'open')))
                    .all();
            if (!openComments.length)
                return c.json({ error: 'No open comments to apply' }, 400);
            messages = [{ role: 'user', content: APPLY_COMMENTS_PROMPT(screen.title, screen.htmlContent, openComments, '') }];
            break;
        }
        case 'autofix': {
            const screen = screenId ? db.select().from(screens).where(eq(screens.id, screenId)).get() : null;
            if (!screen)
                return c.json({ error: 'screenId required' }, 400);
            if (projectId && screen.projectId !== projectId)
                return c.json({ error: 'screen tidak berada di project ini' }, 400);
            const rawIssues = Array.isArray(input.issues) ? input.issues : parseJsonArray(screen.lintReportJson);
            if (!rawIssues.length)
                return c.json({ error: 'No lint issues recorded' }, 400);
            // Verify which target_uids actually exist in persisted DB HTML so we never send synthetic iframe UIDs to patch mode.
            let forceFullHtml = false;
            const sanitizedIssues = rawIssues.map((raw) => {
                if (!raw || typeof raw !== 'object') {
                    forceFullHtml = true;
                    return raw;
                }
                const item = raw;
                const uid = typeof item.target_uid === 'string' ? item.target_uid : '';
                const existsInDb = Boolean(uid && hasElementUid(screen.htmlContent, uid));
                if (!existsInDb || item.kind === 'overflow')
                    forceFullHtml = true;
                if (existsInDb)
                    return item;
                const { target_uid: _ignored, ...rest } = item;
                return { ...rest, note: 'target element has no persisted data-uid in DB HTML — fix via full_html mode' };
            });
            messages = [
                {
                    role: 'user',
                    content: AUTOFIX_PROMPT(screen.title, screen.htmlContent, sanitizedIssues, assetManifestFor(screen.projectId), forceFullHtml),
                },
            ];
            break;
        }
        case 'chat_edit': {
            const project = projectId ? requireProject(projectId) : null;
            const screen = screenId ? db.select().from(screens).where(eq(screens.id, screenId)).get() : null;
            if (!project || !screen)
                return c.json({ error: 'projectId & screenId required' }, 400);
            if (screen.projectId !== project.id)
                return c.json({ error: 'screen tidak berada di project ini' }, 400);
            const instruction = String(input.instruction || '').trim();
            if (!instruction)
                return c.json({ error: 'instruction required' }, 400);
            const history = db
                .select()
                .from(screenMessages)
                .where(eq(screenMessages.screenId, screen.id))
                .orderBy(asc(screenMessages.createdAt))
                .all()
                .slice(-6);
            const sitemap = parseSitemap(project.sitemapJson);
            const existingRows = db
                .select()
                .from(screens)
                .where(eq(screens.projectId, project.id))
                .orderBy(asc(screens.orderIndex))
                .all();
            const inventory = existingRows.map((s) => ({
                slug: s.slug,
                title: s.title,
                description: s.description || undefined,
                hasHtml: Boolean(s.htmlContent?.trim()),
                digest: summarizeScreenHtml(s.htmlContent, 260),
            }));
            const seenSlugs = new Set(inventory.map((s) => s.slug));
            for (const item of sitemap) {
                if (item.slug && !seenSlugs.has(item.slug)) {
                    seenSlugs.add(item.slug);
                    inventory.push({ ...item, hasHtml: false });
                }
            }
            messages = [
                {
                    role: 'user',
                    content: CHAT_EDIT_PROMPT(screen.title, screen.slug, screen.htmlContent, inventory, history, instruction, ''),
                },
            ];
            break;
        }
        case 'compile_code': {
            const project = projectId ? requireProject(projectId) : null;
            if (!project)
                return c.json({ error: 'projectId required' }, 400);
            const screenRows = db.select().from(screens).where(eq(screens.projectId, project.id)).all();
            const manifest = db.select().from(assets).where(eq(assets.projectId, project.id)).all();
            const compileStack = typeof input.stack === 'string' && VALID_COMPILE_STACKS.has(input.stack)
                ? input.stack
                : project.targetStack;
            let rawTokens = {};
            try {
                const parsedTok = JSON.parse(project.designTokensJson || '{}');
                if (parsedTok && typeof parsedTok === 'object' && !Array.isArray(parsedTok))
                    rawTokens = parsedTok;
            }
            catch {
                rawTokens = {};
            }
            const rawCssLines = Object.entries(rawTokens)
                .filter(([k, v]) => /^--[a-zA-Z0-9_-]+$/.test(k.trim()) && typeof v === 'string' && v.trim())
                .map(([k, v]) => `  ${k.trim()}: ${String(v).replace(/[<>{};]/g, '').trim()};`);
            const extractedTokens = extractProjectDesignTokens(project, screenRows);
            const tokensCss = [
                rawCssLines.length ? `:root {\n${rawCssLines.join('\n')}\n}` : '',
                extractedTokens.files.css,
            ]
                .filter(Boolean)
                .join('\n\n');
            const compactScreens = screenRows.map((s) => ({
                title: s.title,
                slug: s.slug,
                htmlContent: compactHtmlForClient(s.htmlContent),
            }));
            const safeManifest = manifest.map((a) => ({
                ...a,
                filename: path.posix.basename(String(a.filename || '').replace(/\\/g, '/')),
            }));
            messages = [
                {
                    role: 'user',
                    content: COMPILE_PROMPT(project, compactScreens, safeManifest, compileStack, {
                        tokensCss,
                        fontsHeadTags: buildFontsHeadTags(rawTokens),
                    }),
                },
            ];
            break;
        }
        case 'vision_to_ui': {
            const project = projectId ? requireProject(projectId) : null;
            if (!project)
                return c.json({ error: 'projectId required' }, 400);
            let imageDataUrl = '';
            if (typeof input.imageDataUrl === 'string' && input.imageDataUrl.trim()) {
                const candidate = input.imageDataUrl.trim();
                if (candidate.length > 10_500_000 ||
                    !/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i.test(candidate)) {
                    return c.json({ error: 'Invalid imageDataUrl (max ~7.5MB, PNG/JPEG/WebP/GIF base64 required)' }, 400);
                }
                imageDataUrl = candidate;
            }
            else if (typeof input.assetId === 'string' && input.assetId.trim()) {
                const asset = db.select().from(assets).where(eq(assets.id, input.assetId.trim())).get();
                if (!asset || asset.projectId !== project.id) {
                    return c.json({ error: 'Asset not found in project' }, 400);
                }
                if (!['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(asset.mimeType)) {
                    return c.json({ error: 'Vision requires raster image asset (PNG/JPEG/WebP/GIF)' }, 400);
                }
                const fp = safeAssetPath(project.id, asset.filename);
                if (!fp || !fs.existsSync(fp))
                    return c.json({ error: 'Asset file missing on disk' }, 400);
                const stat = fs.statSync(fp);
                if (stat.size > 8 * 1024 * 1024)
                    return c.json({ error: 'Asset image exceeds 8MB limit' }, 400);
                const b64 = fs.readFileSync(fp).toString('base64');
                imageDataUrl = `data:${asset.mimeType};base64,${b64}`;
            }
            else {
                return c.json({ error: 'imageDataUrl or assetId required for vision_to_ui' }, 400);
            }
            const sitemap = parseSitemap(project.sitemapJson);
            const title = String(input.title || 'Vision Screen').trim() || 'Vision Screen';
            const slug = String(input.slug || title)
                .toLowerCase()
                .trim()
                .replace(/[^a-z0-9-]+/g, '-')
                .replace(/^-+|-+$/g, '') || 'vision-screen';
            const fidelityMode = input.fidelityMode === 'faithful' ? 'faithful' : 'adapt_brand';
            const promptText = VISION_TO_UI_PROMPT(project.name, project.stylePreset, sitemap, title, slug, typeof input.instructions === 'string' ? input.instructions : undefined, fidelityMode, project.sharedLayout);
            messages = [
                {
                    role: 'user',
                    content: [
                        { type: 'text', text: promptText },
                        { type: 'image_url', image_url: { url: imageDataUrl, detail: 'high' } },
                    ],
                },
            ];
            break;
        }
        case 'extract_app_spec': {
            const project = projectId ? requireProject(projectId) : null;
            if (!project)
                return c.json({ error: 'projectId required' }, 400);
            const ctx = buildSpecContext(project.id);
            if (!ctx)
                return c.json({ error: 'Project not found' }, 404);
            const preset = APP_PRESETS.find((p) => p.id === project.appStackPreset) || APP_PRESETS[0];
            let stackDetails = '';
            if (project.appConfigJson && project.appConfigJson !== '{}') {
                try {
                    const cfgObj = JSON.parse(project.appConfigJson);
                    const parts = [
                        cfgObj.frontend ? `Frontend: ${cfgObj.frontend}` : '',
                        cfgObj.backend ? `Backend: ${cfgObj.backend}` : '',
                        cfgObj.database ? `Database: ${cfgObj.database}` : '',
                        cfgObj.orm ? `ORM: ${cfgObj.orm}` : '',
                        cfgObj.authStrategy ? `Auth strategy: ${cfgObj.authStrategy} (${cfgObj.authLabel || ''})` : '',
                        Array.isArray(cfgObj.features) && cfgObj.features.length ? `Required features: ${cfgObj.features.join(', ')}` : '',
                    ].filter(Boolean);
                    stackDetails = parts.join('\n');
                }
                catch {
                    stackDetails = '';
                }
            }
            messages = [
                {
                    role: 'user',
                    content: APP_SPEC_PROMPT({
                        appName: project.name,
                        description: project.description || '',
                        platform: project.platform,
                        presetId: preset.id,
                        presetName: preset.name,
                        stackDetails: stackDetails || undefined,
                        screensDigest: screensDigestForSpec(ctx),
                        presetList: APP_PRESETS.map((p) => `${p.id} (${p.name})`).join(', '),
                    }),
                },
            ];
            break;
        }
        default:
            return c.json({ error: `Unknown jobType: ${jobType}` }, 400);
    }
    const maxTokens = MULTI_OUTPUT.has(jobType)
        ? Math.max(16384, cfg.maxTokens)
        : BIG_OUTPUT.has(jobType)
            ? Math.max(12288, cfg.maxTokens)
            : undefined;
    const jobId = createJob(jobType, projectId, screenId, {
        messages: [{ role: 'system', content: system }, ...messages],
        model,
        responseJson: RESPONSE_JSON.has(jobType),
        maxTokens,
    });
    return c.json({ ok: true, jobId });
});
// POST /api/ai/apply-patches — safely apply completed apply_comments/autofix patches + optional global sync
aiRoutes.post('/apply-patches', async (c) => {
    const body = await c.req.json().catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body))
        return c.json({ error: 'Invalid body' }, 400);
    const screen = isStr(body.screenId) && body.screenId ? db.select().from(screens).where(eq(screens.id, body.screenId)).get() : null;
    if (!screen)
        return c.json({ error: 'screenId required' }, 404);
    const job = isStr(body.jobId) && body.jobId ? getJob(body.jobId) : null;
    if (!job || job.status !== 'completed' || !job.resultJson)
        return c.json({ error: 'Job not completed' }, 400);
    if (job.jobType !== 'apply_comments' && job.jobType !== 'autofix') {
        return c.json({ error: `Job type tidak sesuai: ${job.jobType}` }, 400);
    }
    if ((job.screenId && job.screenId !== screen.id) || (job.projectId && job.projectId !== screen.projectId)) {
        return c.json({ error: 'Job ini milik screen/project lain' }, 400);
    }
    let result;
    try {
        const parsed = extractJson(job.resultJson);
        result = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    }
    catch {
        return c.json({ error: 'Invalid AI JSON output' }, 500);
    }
    const ops = Array.isArray(result.patches) ? result.patches : [];
    let html = screen.htmlContent;
    const applied = [];
    const skipped = [];
    const appliedDetails = [];
    let fullHtmlApplied = false;
    if (result.mode !== 'full_html') {
        for (const op of ops) {
            if (!op || typeof op !== 'object' || typeof op.target_uid !== 'string' || !op.target_uid)
                continue;
            if (op.action && op.action !== 'replace_outer_html' && op.action !== 'replace')
                continue;
            if (typeof op.html !== 'string' || !op.html.trim())
                continue;
            const safeOpHtml = sanitizeAiHtml(op.html);
            const res = replaceElementByUid(html, op.target_uid, safeOpHtml);
            if (res.found) {
                html = res.html;
                applied.push(op.target_uid);
                appliedDetails.push({ uid: op.target_uid, html: safeOpHtml, sharedPart: res.sharedPart });
            }
            else {
                skipped.push(op.target_uid);
            }
        }
    }
    // Support full_html mode for autofix (handles page-level overflow & elements missing DB data-uid).
    if (job.jobType === 'autofix' &&
        applied.length === 0 &&
        typeof result.html === 'string' &&
        result.html.trim().length > 20) {
        html = sanitizeAiHtml(result.html.trim());
        fullHtmlApplied = true;
    }
    if (!fullHtmlApplied && applied.length === 0) {
        return c.json({
            error: skipped.length > 0
                ? `Patch lama/tidak cocok (${skipped.length} target_uid tidak ditemukan di HTML screen). Klik ulang "Auto-Fix Masalah Lint" untuk membuat perbaikan baru.`
                : 'Output AI tidak berisi perubahan HTML/patch yang valid. Klik ulang "Auto-Fix Masalah Lint".',
        }, 400);
    }
    const globalSyncTargets = [];
    let syncedScreens = 0;
    sqlite.transaction(() => {
        if (body?.snapshot !== false && (applied.length || fullHtmlApplied)) {
            db.insert(screenSnapshots)
                .values({
                id: crypto.randomUUID(),
                screenId: screen.id,
                versionNumber: nextSnapshotVersion(screen.id),
                label: job.jobType === 'autofix' ? 'before AI lint fix' : 'before AI patch',
                htmlContent: screen.htmlContent,
                statesJson: screen.statesJson,
                createdAt: nowMs(),
            })
                .run();
        }
        db.update(screens)
            .set({
            htmlContent: html,
            ...(job.jobType === 'autofix' ? { lintReportJson: '[]' } : {}),
            updatedAt: nowMs(),
        })
            .where(eq(screens.id, screen.id))
            .run();
        if (applied.length) {
            const screenComments = db.select().from(comments).where(eq(comments.screenId, screen.id)).all();
            for (const cm of screenComments) {
                if (cm.status === 'open' && applied.includes(cm.targetUid)) {
                    db.update(comments).set({ status: 'resolved' }).where(eq(comments.id, cm.id)).run();
                    if (cm.applyGlobally) {
                        const detail = appliedDetails.find((d) => d.uid === cm.targetUid);
                        if (detail)
                            globalSyncTargets.push(detail);
                    }
                }
            }
        }
        if (globalSyncTargets.length) {
            const siblings = db.select().from(screens).where(eq(screens.projectId, screen.projectId)).all();
            for (const sib of siblings) {
                if (sib.id === screen.id || !sib.htmlContent.trim())
                    continue;
                let sibHtml = sib.htmlContent;
                let changed = false;
                for (const target of globalSyncTargets) {
                    if (target.sharedPart) {
                        const r = replaceSharedPart(sibHtml, target.sharedPart, target.html);
                        if (r.replaced) {
                            sibHtml = r.html;
                            changed = true;
                            continue;
                        }
                    }
                    const fallback = replaceElementByUid(sibHtml, target.uid, target.html);
                    if (fallback.found) {
                        sibHtml = fallback.html;
                        changed = true;
                    }
                }
                if (changed) {
                    db.insert(screenSnapshots)
                        .values({
                        id: crypto.randomUUID(),
                        screenId: sib.id,
                        versionNumber: nextSnapshotVersion(sib.id),
                        label: 'global shared-part sync',
                        htmlContent: sib.htmlContent,
                        statesJson: sib.statesJson,
                        createdAt: nowMs(),
                    })
                        .run();
                    db.update(screens).set({ htmlContent: sibHtml, updatedAt: nowMs() }).where(eq(screens.id, sib.id)).run();
                    syncedScreens++;
                }
            }
        }
    })();
    ensureProjectDna(screen.projectId);
    return c.json({ ok: true, mode: fullHtmlApplied ? 'full_html' : 'patches', applied, skipped, syncedScreens });
});
// POST /api/ai/apply-chat — apply completed chat_edit job, create any requested new screens & record messages
aiRoutes.post('/apply-chat', async (c) => {
    const body = await c.req
        .json()
        .catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body))
        return c.json({ error: 'Invalid body' }, 400);
    if (body.projectId !== undefined && body.projectId !== null && !isStr(body.projectId)) {
        return c.json({ error: 'Invalid projectId' }, 400);
    }
    const screen = isStr(body.screenId) && body.screenId ? db.select().from(screens).where(eq(screens.id, body.screenId)).get() : null;
    if (!screen || (isStr(body.projectId) && body.projectId && screen.projectId !== body.projectId)) {
        return c.json({ error: 'screenId required' }, 404);
    }
    const job = isStr(body.jobId) && body.jobId ? getJob(body.jobId) : null;
    if (!job || job.status !== 'completed' || !job.resultJson) {
        return c.json({ error: 'Job not completed' }, 400);
    }
    if (job.jobType !== 'chat_edit') {
        return c.json({ error: `Job type tidak sesuai: ${job.jobType}` }, 400);
    }
    if ((job.screenId && job.screenId !== screen.id) || (job.projectId && job.projectId !== screen.projectId)) {
        return c.json({ error: 'Job ini milik screen/project lain' }, 400);
    }
    let parsed;
    try {
        const raw = extractJson(job.resultJson);
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
            return c.json({ error: 'Invalid AI JSON output' }, 500);
        }
        parsed = raw;
    }
    catch {
        return c.json({ error: 'Invalid AI JSON output' }, 500);
    }
    let html = screen.htmlContent;
    const applied = [];
    const skipped = [];
    let changed = false;
    if (Array.isArray(parsed.patches) && parsed.patches.length) {
        for (const op of parsed.patches) {
            if (!op || typeof op !== 'object' || op.action !== 'replace_outer_html' || typeof op.target_uid !== 'string' || !op.target_uid)
                continue;
            if (typeof op.html !== 'string')
                continue;
            const safeOpHtml = sanitizeAiHtml(op.html);
            const res = replaceElementByUid(html, op.target_uid, safeOpHtml);
            if (res.found) {
                html = res.html;
                applied.push(op.target_uid);
                changed = true;
            }
            else {
                skipped.push(op.target_uid);
            }
        }
    }
    else if (parsed.mode !== 'add_screens' && typeof parsed.html === 'string' && parsed.html.trim()) {
        html = sanitizeAiHtml(parsed.html.trim());
        changed = true;
    }
    const createdScreens = [];
    let batchStarted = false;
    const candidateNewScreens = Array.isArray(parsed.new_screens) && parsed.new_screens.length > 0
        ? parsed.new_screens
        : parsed.mode === 'add_screens'
            ? extractScreenItems(parsed)
            : [];
    const ts = nowMs();
    const reply = typeof parsed.reply === 'string' && parsed.reply.trim() ? parsed.reply.trim() : 'Desain berhasil diperbarui.';
    sqlite.transaction(() => {
        if (changed && html !== screen.htmlContent) {
            db.insert(screenSnapshots)
                .values({
                id: crypto.randomUUID(),
                screenId: screen.id,
                versionNumber: nextSnapshotVersion(screen.id),
                label: 'before AI chat',
                htmlContent: screen.htmlContent,
                statesJson: screen.statesJson,
                createdAt: nowMs(),
            })
                .run();
            db.update(screens).set({ htmlContent: html, updatedAt: nowMs() }).where(eq(screens.id, screen.id)).run();
        }
        if (candidateNewScreens.length > 0) {
            const existingRows = db
                .select()
                .from(screens)
                .where(eq(screens.projectId, screen.projectId))
                .orderBy(asc(screens.orderIndex))
                .all();
            const usedSlugs = new Set(existingRows.map((s) => s.slug));
            let nextOrder = existingRows.reduce((max, s) => Math.max(max, s.orderIndex ?? -1), -1) + 1;
            for (const rawEntry of candidateNewScreens.slice(0, 12)) {
                const rawTitle = String(rawEntry?.title || '').trim();
                const rawSlug = String(rawEntry?.slug || '').trim();
                if (!rawTitle && !rawSlug)
                    continue;
                const baseSlug = (rawSlug || rawTitle)
                    .toLowerCase()
                    .replace(/[^a-z0-9-]+/g, '-')
                    .replace(/^-+|-+$/g, '') || `screen-${nextOrder + 1}`;
                let uniqueSlug = baseSlug;
                let suffix = 2;
                while (usedSlugs.has(uniqueSlug)) {
                    uniqueSlug = `${baseSlug}-${suffix++}`;
                }
                usedSlugs.add(uniqueSlug);
                const finalTitle = rawTitle || uniqueSlug;
                const finalDesc = String(rawEntry?.description || '').trim();
                const safeNewHtml = typeof rawEntry?.html === 'string' && rawEntry.html.trim() ? sanitizeAiHtml(rawEntry.html.trim()) : '';
                const newId = crypto.randomUUID();
                db.insert(screens)
                    .values({
                    id: newId,
                    projectId: screen.projectId,
                    slug: uniqueSlug,
                    title: finalTitle,
                    description: finalDesc || null,
                    orderIndex: nextOrder++,
                    htmlContent: safeNewHtml,
                    createdAt: nowMs(),
                    updatedAt: nowMs(),
                })
                    .run();
                createdScreens.push({
                    id: newId,
                    slug: uniqueSlug,
                    title: finalTitle,
                    description: finalDesc,
                    hasHtml: Boolean(safeNewHtml.trim()),
                });
            }
            if (createdScreens.length > 0) {
                const project = requireProject(screen.projectId);
                if (project) {
                    const sitemap = parseSitemap(project.sitemapJson);
                    const inSitemap = new Set(sitemap.map((s) => s.slug));
                    if (!sitemap.length) {
                        for (const s of existingRows) {
                            if (!inSitemap.has(s.slug)) {
                                sitemap.push({ slug: s.slug, title: s.title, description: s.description || '' });
                                inSitemap.add(s.slug);
                            }
                        }
                    }
                    for (const cs of createdScreens) {
                        if (!inSitemap.has(cs.slug)) {
                            sitemap.push({ slug: cs.slug, title: cs.title, description: cs.description });
                            inSitemap.add(cs.slug);
                        }
                    }
                    db.update(projects)
                        .set({ sitemapJson: JSON.stringify(sitemap), updatedAt: nowMs() })
                        .where(eq(projects.id, project.id))
                        .run();
                }
            }
        }
        if (typeof body.userPrompt === 'string' && body.userPrompt.trim()) {
            db.insert(screenMessages)
                .values({
                id: crypto.randomUUID(),
                projectId: screen.projectId,
                screenId: screen.id,
                role: 'user',
                content: body.userPrompt.trim(),
                jobId: job.id,
                createdAt: ts,
            })
                .run();
        }
        db.insert(screenMessages)
            .values({
            id: crypto.randomUUID(),
            projectId: screen.projectId,
            screenId: screen.id,
            role: 'assistant',
            content: reply,
            jobId: job.id,
            createdAt: ts + 1,
        })
            .run();
    })();
    const pendingSlugs = createdScreens.filter((s) => !s.hasHtml).map((s) => s.slug);
    if (pendingSlugs.length > 0 && getBatch(screen.projectId)?.status !== 'running') {
        startBatch(screen.projectId, { fastMode: Boolean(body?.fastMode), targetSlugs: pendingSlugs });
        batchStarted = true;
    }
    if ((changed && html.trim()) || createdScreens.some((s) => s.hasHtml)) {
        ensureProjectDna(screen.projectId);
    }
    return c.json({
        ok: true,
        reply,
        mode: parsed.mode || 'full_html',
        applied,
        skipped,
        createdScreens: createdScreens.map(({ id, slug, title, hasHtml }) => ({ id, slug, title, hasHtml })),
        batchStarted,
    });
});
// POST /api/ai/apply-screen-plan — insert planned multi-screen batch & optionally trigger targeted parallel design
aiRoutes.post('/apply-screen-plan', async (c) => {
    const body = await c.req
        .json()
        .catch(() => null);
    const project = isStr(body?.projectId) && body.projectId ? requireProject(body.projectId) : null;
    if (!project)
        return c.json({ error: 'projectId required' }, 404);
    let rawList = [];
    let summary = String(body?.summary || '').trim();
    let sharedLayout = String(body?.sharedLayout || '').trim();
    let useSeparateLayout = Boolean(body?.useSeparateLayout);
    if (Array.isArray(body?.screens) && body.screens.length > 0) {
        rawList = extractScreenItems(body.screens);
    }
    else {
        const job = isStr(body?.jobId) && body.jobId ? getJob(body.jobId) : null;
        if (!job || job.status !== 'completed' || !job.resultJson || (job.projectId && job.projectId !== project.id)) {
            return c.json({ error: 'Job not completed' }, 400);
        }
        if (job.jobType !== 'plan_screens') {
            return c.json({ error: `Job type tidak sesuai: ${job.jobType}` }, 400);
        }
        let parsed;
        try {
            parsed = extractJson(job.resultJson);
        }
        catch {
            return c.json({ error: 'Invalid AI JSON output' }, 500);
        }
        rawList = extractScreenItems(parsed);
        if (!summary && typeof parsed?.summary === 'string')
            summary = parsed.summary.trim();
        if (!sharedLayout) {
            if (typeof parsed?.shared_layout === 'string')
                sharedLayout = parsed.shared_layout.trim();
            else if (typeof parsed?.sharedLayout === 'string')
                sharedLayout = parsed.sharedLayout.trim();
        }
        if (body?.useSeparateLayout === undefined) {
            useSeparateLayout = Boolean(parsed?.use_separate_layout ?? parsed?.useSeparateLayout);
        }
    }
    if (!rawList.length) {
        return c.json({ error: 'AI tidak menghasilkan daftar screen baru. Coba perjelas prompt Anda.' }, 400);
    }
    const existingRows = db
        .select()
        .from(screens)
        .where(eq(screens.projectId, project.id))
        .orderBy(asc(screens.orderIndex))
        .all();
    const usedSlugs = new Set(existingRows.map((s) => s.slug));
    let nextOrder = existingRows.reduce((max, s) => Math.max(max, s.orderIndex ?? -1), -1) + 1;
    const createdScreens = [];
    sqlite.transaction(() => {
        for (const rawEntry of rawList.slice(0, 10)) {
            const rawTitle = String(rawEntry?.title || '').trim();
            const rawSlug = String(rawEntry?.slug || '').trim();
            if (!rawTitle && !rawSlug)
                continue;
            const baseSlug = (rawSlug || rawTitle)
                .toLowerCase()
                .replace(/[^a-z0-9-]+/g, '-')
                .replace(/^-+|-+$/g, '') || `screen-${nextOrder + 1}`;
            let uniqueSlug = baseSlug;
            let suffix = 2;
            while (usedSlugs.has(uniqueSlug)) {
                uniqueSlug = `${baseSlug}-${suffix++}`;
            }
            usedSlugs.add(uniqueSlug);
            const finalTitle = rawTitle || uniqueSlug;
            const finalDesc = String(rawEntry?.description || '').trim();
            const newId = crypto.randomUUID();
            db.insert(screens)
                .values({
                id: newId,
                projectId: project.id,
                slug: uniqueSlug,
                title: finalTitle,
                description: finalDesc || null,
                orderIndex: nextOrder++,
                htmlContent: '',
                createdAt: nowMs(),
                updatedAt: nowMs(),
            })
                .run();
            createdScreens.push({
                id: newId,
                slug: uniqueSlug,
                title: finalTitle,
                description: finalDesc,
            });
        }
    })();
    if (!createdScreens.length) {
        return c.json({ error: 'AI tidak menghasilkan daftar screen baru. Coba perjelas prompt Anda.' }, 400);
    }
    const sitemap = parseSitemap(project.sitemapJson);
    const inSitemap = new Set(sitemap.map((s) => s.slug));
    if (!sitemap.length) {
        for (const s of existingRows) {
            if (!inSitemap.has(s.slug)) {
                sitemap.push({ slug: s.slug, title: s.title, description: s.description || '' });
                inSitemap.add(s.slug);
            }
        }
    }
    for (const cs of createdScreens) {
        if (!inSitemap.has(cs.slug)) {
            sitemap.push({ slug: cs.slug, title: cs.title, description: cs.description });
            inSitemap.add(cs.slug);
        }
    }
    db.update(projects)
        .set({ sitemapJson: JSON.stringify(sitemap), updatedAt: nowMs() })
        .where(eq(projects.id, project.id))
        .run();
    const refIds = Array.isArray(body?.referenceScreenIds)
        ? body.referenceScreenIds.filter((id) => typeof id === 'string' && id.trim().length > 0)
        : [];
    const refSet = new Set(refIds);
    const designedExisting = existingRows.filter((s) => Boolean(s.htmlContent?.trim()));
    const refRows = refSet.size
        ? designedExisting.filter((s) => refSet.has(s.id))
        : designedExisting;
    const referenceDigest = (refRows.length ? refRows : designedExisting)
        .map((s) => `- ${s.title} (/${s.slug}): ${summarizeScreenHtml(s.htmlContent, 360)}`)
        .join('\n')
        .slice(0, 1800);
    let batchStarted = false;
    let batchBusy = false;
    if (body?.autoStartBatch !== false) {
        if (getBatch(project.id)?.status === 'running') {
            batchBusy = true;
        }
        else {
            startBatch(project.id, {
                fastMode: Boolean(body?.fastMode),
                targetSlugs: createdScreens.map((s) => s.slug),
                layoutOverride: useSeparateLayout && sharedLayout ? sharedLayout : undefined,
                referenceDigest: referenceDigest || undefined,
            });
            batchStarted = true;
        }
    }
    return c.json({
        ok: true,
        summary,
        sharedLayout,
        useSeparateLayout,
        createdScreens,
        batchStarted,
        batchBusy,
    });
});
// ---- Batch Build Queue (server-side, 2-stage parallel) ----
aiRoutes.post('/batch/:projectId/start', async (c) => {
    const projectId = c.req.param('projectId');
    const project = requireProject(projectId);
    if (!project)
        return c.json({ error: 'Not found' }, 404);
    const body = await c.req.json().catch(() => null);
    return c.json(startBatch(projectId, {
        fastMode: Boolean(body?.fastMode),
        concurrency: typeof body?.concurrency === 'number' ? body.concurrency : undefined,
    }));
});
aiRoutes.get('/batch/:projectId', (c) => {
    const projectId = c.req.param('projectId');
    return c.json(getBatch(projectId) || {
        projectId,
        status: 'idle',
        phase: 'done',
        total: 0,
        completed: 0,
        currentTitle: '',
        steps: [],
        updatedAt: nowMs(),
    });
});
aiRoutes.post('/batch/:projectId/cancel', (c) => {
    return c.json({ ok: cancelBatch(c.req.param('projectId')) });
});
// POST /api/ai/export-zip — build zip from completed compile_code / build_app job + physical uploaded assets
aiRoutes.post('/export-zip', async (c) => {
    const body = await c.req.json().catch(() => null);
    const job = isStr(body?.jobId) && body.jobId ? getJob(body.jobId) : null;
    if (!job || job.status !== 'completed' || !job.resultJson)
        return c.json({ error: 'Job not completed' }, 400);
    if (job.jobType !== 'compile_code' && job.jobType !== 'build_app') {
        return c.json({ error: `Job type tidak sesuai: ${job.jobType}` }, 400);
    }
    let result;
    try {
        const raw = extractJson(job.resultJson);
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
            return c.json({ error: 'Invalid AI JSON output' }, 500);
        }
        result = raw;
    }
    catch {
        return c.json({ error: 'Invalid AI JSON output' }, 500);
    }
    const files = (Array.isArray(result.files) ? result.files : [])
        .filter((f) => Boolean(f && typeof f === 'object'))
        .map((f) => ({ path: safeRepoPath(f.path), content: f.content }))
        .filter((f) => Boolean(f.path) && typeof f.content === 'string');
    if (!files.length)
        return c.json({ error: 'No files in result' }, 400);
    const project = job.projectId ? requireProject(job.projectId) : null;
    const projectAssets = project ? db.select().from(assets).where(eq(assets.projectId, project.id)).all() : [];
    let assetDir = 'public/assets';
    let assetUrlPrefix = '/assets/';
    if (result.preset) {
        let customCfg = {};
        if (project?.appConfigJson) {
            try {
                const parsedCfg = JSON.parse(project.appConfigJson);
                if (parsedCfg && typeof parsedCfg === 'object' && !Array.isArray(parsedCfg)) {
                    customCfg = parsedCfg;
                }
            }
            catch {
                customCfg = {};
            }
        }
        const presetId = isAppPresetId(result.preset)
            ? result.preset
            : isAppPresetId(project?.appStackPreset)
                ? project.appStackPreset
                : 'react-hono-pg';
        const profile = resolveStackProfile(customCfg, presetId);
        const target = resolveAppAssetTarget(files.map((f) => f.path), profile);
        assetDir = target.assetDir;
        assetUrlPrefix = target.urlPrefix;
    }
    else {
        assetDir =
            project?.targetStack === 'html'
                ? 'assets'
                : project?.targetStack === 'svelte'
                    ? 'static/assets'
                    : 'public/assets';
        assetUrlPrefix = assetDir === 'assets' ? './assets/' : '/assets/';
    }
    const safeName = ((project?.name || 'kanvasforge')
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'kanvasforge').slice(0, 64);
    const exportId = crypto.randomUUID().slice(0, 8);
    const exportDir = process.env.KF_EXPORT_DIR || path.join(process.env.KF_DATA_DIR || '/data', 'exports');
    cleanupOldExports();
    fs.mkdirSync(exportDir, { recursive: true });
    const zipPath = path.join(exportDir, `${safeName}-${exportId}.zip`);
    let packedAssets = 0;
    const filesToPack = [];
    const assetRewrites = [];
    if (project) {
        const uploadsRoot = path.resolve(UPLOADS_DIR);
        const assetsRoot = path.resolve(uploadsRoot, project.id);
        if (path.dirname(assetsRoot) === uploadsRoot) {
            for (const a of projectAssets) {
                const rawName = String(a.filename || '').replace(/\\/g, '/');
                const baseName = path.posix.basename(rawName);
                if (!baseName || baseName === '.' || baseName === '..' || baseName !== rawName)
                    continue;
                const fp = path.resolve(assetsRoot, rawName);
                if (!fp.startsWith(assetsRoot + path.sep))
                    continue;
                if (fs.existsSync(fp)) {
                    filesToPack.push({ fp, zipName: `${assetDir}/${baseName}` });
                    assetRewrites.push([`/api/assets/${project.id}/${a.id}`, `${assetUrlPrefix}${baseName}`]);
                }
            }
        }
    }
    try {
        await new Promise((resolve, reject) => {
            const archive = archiver('zip', { zlib: { level: 9 } });
            const out = fs.createWriteStream(zipPath);
            archive.pipe(out);
            for (const f of files) {
                let content = f.content;
                if (assetRewrites.length) {
                    for (const [fromUrl, toUrl] of assetRewrites) {
                        if (content.includes(fromUrl))
                            content = content.split(fromUrl).join(toUrl);
                    }
                }
                archive.append(content, { name: f.path });
            }
            for (const asset of filesToPack) {
                archive.file(asset.fp, { name: asset.zipName });
                packedAssets++;
            }
            out.on('close', () => resolve());
            out.on('error', reject);
            archive.on('error', reject);
            archive.finalize();
        });
    }
    catch (err) {
        try {
            fs.unlinkSync(zipPath);
        }
        catch {
            /* */
        }
        throw err;
    }
    return c.json({ ok: true, url: `/api/ai/export/${safeName}-${exportId}.zip`, fileCount: files.length + packedAssets });
});
aiRoutes.get('/export/:file', (c) => {
    const file = c.req.param('file');
    if (!/^[a-z0-9_-]+\.zip$/.test(file))
        return c.json({ error: 'Invalid file' }, 400);
    const exportDir = process.env.KF_EXPORT_DIR || path.join(process.env.KF_DATA_DIR || '/data', 'exports');
    const zipPath = path.join(exportDir, file);
    if (!fs.existsSync(zipPath))
        return c.json({ error: 'Not found' }, 404);
    c.header('Content-Type', 'application/zip');
    c.header('Content-Disposition', `attachment; filename="${file}"`);
    return c.body(fs.readFileSync(zipPath));
});

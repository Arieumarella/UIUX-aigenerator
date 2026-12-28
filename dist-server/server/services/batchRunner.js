import crypto from 'node:crypto';
import { and, asc, eq } from 'drizzle-orm';
import { db, nowMs } from '../db/index.js';
import { projects, screens } from '../db/schema.js';
import { getRouterConfig } from './settingsService.js';
import { composeSystemPrompt, ensureProjectDna, pickModelForJob } from './skillEngine.js';
import { runChatWithContinue } from './jobRunner.js';
import { sanitizeAiHtml, extractSharedParts } from './htmlDom.js';
import { assetManifestFor, EXTRACT_PLAN_PROMPT, extractJson, GENERATE_SCREEN_PROMPT } from './aiPrompts.js';
const batches = new Map();
const controllers = new Map();
export function getBatch(projectId) {
    return batches.get(projectId) || null;
}
export function cancelBatch(projectId) {
    const ctrl = controllers.get(projectId);
    const st = batches.get(projectId);
    if (ctrl) {
        ctrl.abort();
        if (st) {
            st.status = 'cancelled';
            st.currentTitle = 'Dibatalkan';
            st.updatedAt = nowMs();
        }
        return true;
    }
    return false;
}
export function startBatch(projectId, opts) {
    const existing = batches.get(projectId);
    if (existing && existing.status === 'running')
        return existing;
    const ctrl = new AbortController();
    controllers.set(projectId, ctrl);
    const fastMode = Boolean(opts?.fastMode);
    const concurrency = Math.max(1, Math.min(4, Math.floor(opts?.concurrency ?? 3)));
    const state = {
        projectId,
        status: 'running',
        phase: 'plan',
        total: 0,
        completed: 0,
        currentTitle: 'Menyiapkan antrian…',
        steps: [],
        updatedAt: nowMs(),
    };
    batches.set(projectId, state);
    queueMicrotask(() => runBatch(projectId, state, ctrl.signal, fastMode, concurrency, opts, ctrl));
    return state;
}
function dedupePlan(items) {
    const out = [];
    const seen = new Set();
    for (const raw of Array.isArray(items) ? items : []) {
        const item = raw;
        const slug = typeof item?.slug === 'string' ? item.slug.trim() : '';
        if (!item || !slug || !item.title || seen.has(slug))
            continue;
        seen.add(slug);
        out.push({ ...item, slug, title: String(item.title), description: String(item.description || '') });
    }
    return out;
}
async function runBatch(projectId, state, signal, fastMode, concurrency, opts, ctrl) {
    try {
        let project = db.select().from(projects).where(eq(projects.id, projectId)).get();
        if (!project)
            throw new Error('Project tidak ditemukan');
        const cfg = getRouterConfig();
        let plan = [];
        try {
            plan = dedupePlan(JSON.parse(project.sitemapJson || '[]'));
        }
        catch {
            plan = [];
        }
        const initialExistingRows = db
            .select()
            .from(screens)
            .where(eq(screens.projectId, projectId))
            .orderBy(asc(screens.orderIndex))
            .all();
        const initialBySlug = new Map(initialExistingRows.map((s) => [s.slug, s]));
        const requestedSlugs = (opts?.targetSlugs || []).map((s) => s.trim()).filter(Boolean);
        let workItems = [];
        if (requestedSlugs.length > 0) {
            const seenTarget = new Set();
            for (const slug of requestedSlugs) {
                if (seenTarget.has(slug))
                    continue;
                seenTarget.add(slug);
                const fromPlan = plan.find((p) => p.slug === slug);
                const fromDb = initialBySlug.get(slug);
                workItems.push(fromPlan ||
                    (fromDb
                        ? { slug: fromDb.slug, title: fromDb.title, description: fromDb.description || '' }
                        : { slug, title: slug, description: '' }));
            }
        }
        if (!workItems.length) {
            if (!plan.length) {
                if (!project.prdMarkdown?.trim())
                    throw new Error('PRD masih kosong');
                state.phase = 'plan';
                state.currentTitle = 'Menyusun sitemap dari PRD…';
                state.updatedAt = nowMs();
                const sys = composeSystemPrompt('extract_plan', projectId);
                const { clean } = await runChatWithContinue(cfg, {
                    model: pickModelForJob('extract_plan', cfg),
                    messages: [
                        { role: 'system', content: sys },
                        { role: 'user', content: EXTRACT_PLAN_PROMPT(project.prdMarkdown, project.platform, project.targetStack) },
                    ],
                    responseJson: true,
                    signal,
                });
                const parsed = extractJson(clean);
                plan = dedupePlan(parsed.screens);
                if (!plan.length)
                    throw new Error('AI tidak menghasilkan daftar halaman');
                db.update(projects)
                    .set({
                    sitemapJson: JSON.stringify(plan),
                    sharedLayout: parsed.shared_layout || project.sharedLayout,
                    updatedAt: nowMs(),
                })
                    .where(eq(projects.id, projectId))
                    .run();
            }
            workItems = plan;
        }
        const existingRows = db
            .select()
            .from(screens)
            .where(eq(screens.projectId, projectId))
            .orderBy(asc(screens.orderIndex))
            .all();
        const bySlug = new Map(existingRows.map((s) => [s.slug, s]));
        const allSiblings = [];
        const siblingSlugs = new Set();
        for (const p of [...plan, ...workItems]) {
            if (p.slug && !siblingSlugs.has(p.slug)) {
                siblingSlugs.add(p.slug);
                allSiblings.push(p);
            }
        }
        for (const s of existingRows) {
            if (s.slug && !siblingSlugs.has(s.slug)) {
                siblingSlugs.add(s.slug);
                allSiblings.push({ slug: s.slug, title: s.title, description: s.description || '' });
            }
        }
        state.phase = 'design';
        state.steps = workItems.map((p) => {
            const cur = bySlug.get(p.slug);
            return {
                slug: p.slug,
                title: p.title,
                status: cur?.htmlContent?.trim() ? 'done' : 'pending',
            };
        });
        state.total = state.steps.length;
        state.completed = state.steps.filter((s) => s.status === 'done').length;
        state.updatedAt = nowMs();
        const manifest = assetManifestFor(projectId);
        const maxTokens = Math.max(12288, cfg.maxTokens);
        let anyFailed = false;
        let batchGroupShell = '';
        const baseOrderIndex = existingRows.reduce((max, s) => Math.max(max, s.orderIndex ?? -1), -1) + 1;
        const refreshCurrentTitle = () => {
            const running = state.steps.filter((s) => s.status === 'running').map((s) => s.title);
            if (running.length > 1) {
                state.currentTitle = `${running.slice(0, 3).join(', ')} (${running.length} paralel)`;
            }
            else if (running.length === 1) {
                state.currentTitle = `${state.completed + 1}/${workItems.length}: ${running[0]}`;
            }
            state.updatedAt = nowMs();
        };
        const buildOneScreen = async (idx, extractShell = false) => {
            if (signal.aborted)
                return;
            const item = workItems[idx];
            const step = state.steps[idx];
            if (!item || !step || step.status === 'done')
                return;
            step.status = 'running';
            refreshCurrentTitle();
            try {
                const latestProj = db.select().from(projects).where(eq(projects.id, projectId)).get();
                if (!latestProj)
                    return;
                const sys = composeSystemPrompt('generate_screen', projectId, undefined, {
                    assetManifest: manifest,
                    fastMode,
                    screenHint: {
                        slug: item.slug,
                        title: item.title,
                        description: item.description || undefined,
                    },
                    layoutOverride: opts?.layoutOverride,
                    groupShellHtml: batchGroupShell || undefined,
                });
                const effectiveNotes = opts?.referenceDigest
                    ? `${item.description || ''}\n\nKONTEKS SCREEN REFERENSI YANG SUDAH ADA (sesuaikan entitas, data, dan modul dengan konten layar ini):\n${opts.referenceDigest.slice(0, 1800)}`.trim()
                    : item.description;
                const prompt = GENERATE_SCREEN_PROMPT(latestProj.name, latestProj.description || '', latestProj.targetStack, latestProj.stylePreset, latestProj.prdMarkdown, allSiblings, item, effectiveNotes, opts?.layoutOverride?.trim() || latestProj.sharedLayout, fastMode);
                const { clean: rawHtml } = await runChatWithContinue(cfg, {
                    model: pickModelForJob('generate_screen', cfg),
                    messages: [
                        { role: 'system', content: sys },
                        { role: 'user', content: prompt },
                    ],
                    maxTokens,
                    signal,
                });
                const clean = sanitizeAiHtml(rawHtml);
                if (extractShell && opts?.layoutOverride && !batchGroupShell) {
                    const sharedParts = extractSharedParts(clean);
                    if (sharedParts.length) {
                        // Note: only extract in anchor stage; workers consume whatever the anchor produced.
                        let budget = 3200;
                        const partLines = [];
                        for (const p of sharedParts) {
                            if (budget <= 0)
                                break;
                            const snippet = p.html.slice(0, budget);
                            budget -= snippet.length;
                            partLines.push(`<!-- shared-part="${p.part}" -->\n${snippet}`);
                        }
                        batchGroupShell = partLines.join('\n\n');
                    }
                }
                if (signal.aborted) {
                    step.status = 'pending';
                    return;
                }
                const cur = db
                    .select({ id: screens.id })
                    .from(screens)
                    .where(and(eq(screens.projectId, projectId), eq(screens.slug, item.slug)))
                    .get();
                if (cur) {
                    db.update(screens)
                        .set({ htmlContent: clean, updatedAt: nowMs() })
                        .where(eq(screens.id, cur.id))
                        .run();
                }
                else {
                    db.insert(screens)
                        .values({
                        id: crypto.randomUUID(),
                        projectId,
                        slug: item.slug,
                        title: item.title,
                        description: item.description || null,
                        orderIndex: baseOrderIndex + idx,
                        htmlContent: clean,
                        createdAt: nowMs(),
                        updatedAt: nowMs(),
                    })
                        .run();
                }
                ensureProjectDna(projectId);
                step.status = 'done';
                state.completed = state.steps.filter((s) => s.status === 'done').length;
            }
            catch (err) {
                if (signal.aborted) {
                    step.status = 'pending';
                    return;
                }
                anyFailed = true;
                step.status = 'failed';
                step.error = String(err?.message || err).slice(0, 300);
                state.error = step.error;
            }
            refreshCurrentTitle();
        };
        const pendingIndices = state.steps
            .map((s, i) => (s.status === 'pending' ? i : -1))
            .filter((i) => i >= 0);
        // Stage 1: Build anchor screen sequentially when Project DNA or group shell is not yet extracted
        project = db.select().from(projects).where(eq(projects.id, projectId)).get();
        if (!project)
            return;
        if (pendingIndices.length > 0 &&
            !signal.aborted &&
            (!project.projectDnaHtml?.trim() || (Boolean(opts?.layoutOverride) && pendingIndices.length > 1))) {
            const anchorIdx = pendingIndices.shift();
            await buildOneScreen(anchorIdx, true);
        }
        // Stage 2: Build remaining screens concurrently (worker pool)
        if (pendingIndices.length > 0 && !signal.aborted) {
            let cursor = 0;
            const workerCount = Math.min(concurrency, pendingIndices.length);
            const workers = Array.from({ length: workerCount }, async () => {
                while (!signal.aborted) {
                    const pos = cursor++;
                    if (pos >= pendingIndices.length)
                        break;
                    await buildOneScreen(pendingIndices[pos]);
                }
            });
            await Promise.all(workers);
        }
        if (signal.aborted) {
            state.status = 'cancelled';
            state.currentTitle = 'Dibatalkan';
        }
        else {
            state.phase = 'done';
            state.status = anyFailed ? 'failed' : 'completed';
            state.currentTitle = anyFailed ? 'Sebagian halaman gagal dibuat' : 'Semua halaman selesai';
        }
        state.updatedAt = nowMs();
    }
    catch (err) {
        state.status = signal.aborted ? 'cancelled' : 'failed';
        state.error = signal.aborted ? 'Cancelled' : String(err?.message || err).slice(0, 500);
        state.currentTitle = state.status === 'cancelled' ? 'Dibatalkan' : 'Gagal';
        state.updatedAt = nowMs();
    }
    finally {
        if (controllers.get(projectId) === ctrl)
            controllers.delete(projectId);
    }
}

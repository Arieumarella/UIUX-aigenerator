import crypto from 'node:crypto';
import path from 'node:path';
import { and, asc, desc, eq } from 'drizzle-orm';
import { db, nowMs } from '../db/index.js';
import { aiJobs, assets, projects, screens } from '../db/schema.js';
import { getAppPreset, isAppPresetId, presetToFullstackConfig, resolveAppAssetTarget, resolveStackProfile, } from '../../shared/appPresets.js';
import { buildFontsHeadTags } from '../../shared/fonts.js';
import { getRouterConfig } from './settingsService.js';
import { composeSystemPrompt, pickModelForJob } from './skillEngine.js';
import { runChatWithContinue } from './jobRunner.js';
import { safeRepoPath } from './htmlDom.js';
import { extractProjectDesignTokens } from './designTokens.js';
import { APP_API_PROMPT, APP_CLIENT_BATCH_PROMPT, APP_CLIENT_PROMPT, APP_DB_PROMPT, APP_INFRA_PROMPT, } from './aiPrompts.js';
import { buildClientScreenBatches, formatClientScreensBlock, loadScreensForClient, readProjectSpec, specDigest, } from './appSpec.js';
import { extractJson } from './aiPrompts.js';
export const APP_BUILD_STEPS = ['db', 'api', 'client', 'infra'];
const STEPS = APP_BUILD_STEPS;
const STEP_TITLE = {
    db: 'Skema database',
    api: 'Backend & API',
    client: 'Frontend ter-wire',
    infra: 'Manifest & deployment',
};
const JOB_FOR_STEP = {
    db: 'gen_app_db',
    api: 'gen_app_api',
    client: 'gen_app_client',
    infra: 'gen_app_infra',
};
const MAX_FILES = 140;
const MAX_TOTAL_CHARS = 1_600_000;
const builds = new Map();
const controllers = new Map();
export function getAppBuild(projectId) {
    const live = builds.get(projectId)?.state;
    if (live)
        return live;
    // Restore last completed build from DB after server restart so ZIP download remains available
    const row = db
        .select()
        .from(aiJobs)
        .where(and(eq(aiJobs.projectId, projectId), eq(aiJobs.jobType, 'build_app'), eq(aiJobs.status, 'completed')))
        .orderBy(desc(aiJobs.updatedAt))
        .get();
    if (!row?.resultJson)
        return null;
    try {
        const parsed = JSON.parse(row.resultJson);
        const fileCount = typeof parsed.fileCount === 'number' ? parsed.fileCount : parsed.files?.length || 0;
        const presetId = isAppPresetId(parsed.preset) ? parsed.preset : 'react-hono-pg';
        const steps = Array.isArray(parsed.steps) && parsed.steps.length === STEPS.length
            ? parsed.steps
            : STEPS.map((key) => ({ key, title: STEP_TITLE[key], status: 'done', fileCount: 0 }));
        return {
            projectId,
            presetId,
            status: 'completed',
            currentStep: `Selesai — ${fileCount} file`,
            steps,
            fileCount,
            conflicts: Array.isArray(parsed.conflicts) ? parsed.conflicts : [],
            warnings: Array.isArray(parsed.warnings) ? parsed.warnings : [],
            jobId: row.id,
            builderVersion: typeof parsed.builderVersion === 'number' ? parsed.builderVersion : 1,
            updatedAt: row.updatedAt,
        };
    }
    catch {
        return null;
    }
}
export function getAppBuildFiles(projectId) {
    const live = builds.get(projectId);
    if (live && live.state.status === 'completed') {
        return {
            jobId: live.state.jobId,
            preset: live.state.presetId,
            files: [...live.files.entries()].map(([filePath, content]) => ({ path: filePath, content })),
            conflicts: [...new Set(live.state.conflicts)],
            warnings: [...new Set(live.state.warnings)],
        };
    }
    const row = db
        .select()
        .from(aiJobs)
        .where(and(eq(aiJobs.projectId, projectId), eq(aiJobs.jobType, 'build_app'), eq(aiJobs.status, 'completed')))
        .orderBy(desc(aiJobs.updatedAt))
        .get();
    if (!row?.resultJson)
        return null;
    try {
        const parsed = JSON.parse(row.resultJson);
        return {
            jobId: row.id,
            preset: isAppPresetId(parsed.preset) ? parsed.preset : 'react-hono-pg',
            files: Array.isArray(parsed.files) ? parsed.files : [],
            conflicts: Array.isArray(parsed.conflicts) ? parsed.conflicts : [],
            warnings: Array.isArray(parsed.warnings) ? parsed.warnings : [],
        };
    }
    catch {
        return null;
    }
}
export function cancelAppBuild(projectId) {
    const ctrl = controllers.get(projectId);
    const runtime = builds.get(projectId);
    if (ctrl) {
        ctrl.abort();
        if (runtime) {
            runtime.state.status = 'cancelled';
            runtime.state.currentStep = 'Dibatalkan';
            runtime.state.updatedAt = nowMs();
        }
        return true;
    }
    return false;
}
export function startAppBuild(projectId, presetId, options) {
    const existing = builds.get(projectId);
    if (existing?.state.status === 'running')
        return existing.state;
    const project = db.select().from(projects).where(eq(projects.id, projectId)).get();
    if (!project)
        throw new Error('Project tidak ditemukan');
    const preset = isAppPresetId(presetId)
        ? presetId
        : isAppPresetId(project.appStackPreset)
            ? project.appStackPreset
            : 'react-hono-pg';
    const state = {
        projectId,
        presetId: preset,
        status: 'running',
        currentStep: 'Menyiapkan…',
        steps: STEPS.map((key) => ({ key, title: STEP_TITLE[key], status: 'pending', fileCount: 0 })),
        fileCount: 0,
        conflicts: [],
        warnings: [],
        builderVersion: 2,
        updatedAt: nowMs(),
    };
    const runtime = { state, files: new Map(), owners: new Map() };
    builds.set(projectId, runtime);
    const ctrl = new AbortController();
    controllers.set(projectId, ctrl);
    let hasCustomConfig = false;
    if (options?.preserveCustomConfig) {
        hasCustomConfig = true;
    }
    else if (project.appConfigJson) {
        try {
            const parsed = JSON.parse(project.appConfigJson);
            hasCustomConfig = parsed?.mode === 'custom';
        }
        catch {
            hasCustomConfig = false;
        }
    }
    const presetChanged = preset !== project.appStackPreset;
    db.update(projects)
        .set({
        appStackPreset: preset,
        ...(presetChanged && !hasCustomConfig ? { appConfigJson: JSON.stringify(presetToFullstackConfig(preset)) } : {}),
        updatedAt: nowMs(),
    })
        .where(eq(projects.id, projectId))
        .run();
    queueMicrotask(() => runAppBuild(runtime, preset, [...STEPS], ctrl.signal, ctrl));
    return state;
}
function parseAppConfig(raw) {
    if (!raw)
        return {};
    try {
        const parsed = JSON.parse(raw);
        return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    }
    catch {
        return {};
    }
}
export function startAppStepRebuild(projectId, stepKey) {
    const existing = builds.get(projectId);
    if (existing?.state.status === 'running')
        return existing.state;
    const project = db.select().from(projects).where(eq(projects.id, projectId)).get();
    if (!project)
        throw new Error('Project tidak ditemukan');
    const prev = getAppBuildFiles(projectId);
    const prevState = getAppBuild(projectId);
    if (!prev || !prev.files.length) {
        throw new Error('Belum ada hasil build sebelumnya untuk dibangun ulang per tahap.');
    }
    const preset = prev.preset;
    const customCfg = parseAppConfig(project.appConfigJson);
    const profile = resolveStackProfile(customCfg, preset);
    const ownership = profile.ownership;
    const targetStep = stepKey;
    const targetPrefixes = profile.ownership[stepKey];
    const files = new Map();
    const owners = new Map();
    for (const f of prev.files) {
        // Drop old files exclusively owned by the rebuilt step so stale removed files don't linger
        const owner = exclusiveOwner(f.path, ownership);
        if (owner === targetStep)
            continue;
        files.set(f.path, f.content);
        if (owner)
            owners.set(f.path, owner);
    }
    const steps = STEPS.map((key) => {
        const prevStep = prevState?.steps.find((s) => s.key === key);
        if (key === stepKey)
            return { key, title: STEP_TITLE[key], status: 'pending', fileCount: 0 };
        return prevStep ? { ...prevStep, status: 'done' } : { key, title: STEP_TITLE[key], status: 'done', fileCount: 0 };
    });
    const state = {
        projectId,
        presetId: preset,
        status: 'running',
        currentStep: `Membangun ulang ${STEP_TITLE[stepKey]}…`,
        steps,
        fileCount: files.size,
        conflicts: [],
        warnings: [],
        builderVersion: stepKey === 'client' ? 2 : (prevState?.builderVersion ?? 1),
        updatedAt: nowMs(),
    };
    const runtime = { state, files, owners };
    builds.set(projectId, runtime);
    const ctrl = new AbortController();
    controllers.set(projectId, ctrl);
    queueMicrotask(() => runAppBuild(runtime, preset, [stepKey], ctrl.signal, ctrl));
    return state;
}
/** Resume a failed or cancelled in-memory build from the first incomplete step, keeping finished steps intact. */
export function resumeAppBuild(projectId) {
    const existing = builds.get(projectId);
    if (!existing) {
        throw new Error('Tidak ada state build sebelumnya di server. Klik Mulai Build untuk membangun dari awal.');
    }
    if (existing.state.status === 'running')
        return existing.state;
    const remaining = existing.state.steps
        .filter((s) => s.status !== 'done')
        .map((s) => s.key);
    if (!remaining.length) {
        throw new Error('Semua tahap build sudah selesai.');
    }
    existing.state.status = 'running';
    existing.state.error = undefined;
    existing.state.currentStep = `Melanjutkan dari ${STEP_TITLE[remaining[0]]}…`;
    for (const s of existing.state.steps) {
        if (s.status !== 'done') {
            s.status = 'pending';
            s.error = undefined;
        }
    }
    existing.state.updatedAt = nowMs();
    const ctrl = new AbortController();
    controllers.set(projectId, ctrl);
    queueMicrotask(() => runAppBuild(existing, existing.state.presetId, remaining, ctrl.signal, ctrl));
    return existing.state;
}
export function startAppWarningFix(projectId) {
    const existing = builds.get(projectId);
    if (existing?.state.status === 'running')
        return existing.state;
    const prev = getAppBuildFiles(projectId);
    if (!prev || !prev.files.length)
        throw new Error('Belum ada hasil build sebelumnya.');
    if (!prev.warnings.length)
        throw new Error('Tidak ada warning untuk diperbaiki.');
    const project = db.select().from(projects).where(eq(projects.id, projectId)).get();
    if (!project)
        throw new Error('Project tidak ditemukan');
    const customCfg = parseAppConfig(project.appConfigJson);
    const preset = prev.preset;
    const profile = resolveStackProfile(customCfg, preset);
    const spec = readProjectSpec(projectId);
    const files = new Map();
    const owners = new Map();
    for (const f of prev.files) {
        files.set(f.path, f.content);
        const owner = exclusiveOwner(f.path, profile.ownership);
        if (owner)
            owners.set(f.path, owner);
    }
    const prevState = getAppBuild(projectId);
    const state = {
        projectId,
        presetId: preset,
        status: 'running',
        currentStep: 'Memperbaiki warning dengan AI…',
        steps: (prevState?.steps || STEPS.map((key) => ({ key, title: STEP_TITLE[key], status: 'done', fileCount: 0 }))).map((s) => ({ ...s, status: 'done' })),
        fileCount: files.size,
        conflicts: prev.conflicts,
        warnings: [],
        updatedAt: nowMs(),
    };
    const runtime = { state, files, owners };
    builds.set(projectId, runtime);
    const ctrl = new AbortController();
    controllers.set(projectId, ctrl);
    const missingAllowed = new Set();
    for (const w of prev.warnings) {
        const reqMatch = w.match(/File wajib belum ada:\s*(\S+)/);
        if (reqMatch) {
            const safe = safeRepoPath(reqMatch[1]);
            if (safe)
                missingAllowed.add(safe);
        }
        if (w.includes('.env.example belum ada'))
            missingAllowed.add('.env.example');
    }
    queueMicrotask(async () => {
        try {
            const cfg = getRouterConfig();
            const jobType = 'compile_code';
            const fileList = [...files.keys()].join('\n');
            const warnText = prev.warnings.join('\n').toLowerCase();
            const orderedEntries = [...files.entries()].sort(([a], [b]) => {
                const aHit = warnText.includes(a.toLowerCase()) || a === '.env.example' || /(^|\/)(package\.json|composer\.json|go\.mod|cargo\.toml|requirements\.txt)$/i.test(a);
                const bHit = warnText.includes(b.toLowerCase()) || b === '.env.example' || /(^|\/)(package\.json|composer\.json|go\.mod|cargo\.toml|requirements\.txt)$/i.test(b);
                return Number(bHit) - Number(aHit);
            });
            const bodyChunks = [];
            let used = 0;
            const bodyBudget = 40000;
            for (const [p, content] of orderedEntries) {
                if (used >= bodyBudget)
                    break;
                const remain = bodyBudget - used;
                const snippet = content.length > remain ? `${content.slice(0, remain)}\n// ...(truncated)` : content;
                const block = `--- FILE: ${p} ---\n${snippet}`;
                bodyChunks.push(block);
                used += block.length;
            }
            const fileBodies = bodyChunks.join('\n\n');
            const missingNote = missingAllowed.size
                ? `Missing required files you MAY create: ${[...missingAllowed].join(', ')}`
                : 'Do not create new paths; update existing files only.';
            const { clean, result } = await runChatWithContinue(cfg, {
                model: pickModelForJob(jobType, cfg),
                messages: [
                    {
                        role: 'system',
                        content: `${composeSystemPrompt(jobType, projectId)}\n\nYou are now in WARNING-FIX mode. You receive validation warnings from a previous build plus the current file contents. Return ONLY the files that must change or required files that are explicitly missing.`,
                    },
                    {
                        role: 'user',
                        content: [
                            `Project: ${project.name}`,
                            `Preset: ${preset}`,
                            spec ? `Spec digest:\n${specDigest(spec, 2400)}` : '',
                            `WARNINGS TO FIX:\n${prev.warnings.map((w) => `- ${w}`).join('\n')}`,
                            `Current files:\n${fileList}\n\n${fileBodies}`,
                            `Return JSON: {"files":[{"path":"...","content":"full updated file content"}]} — only include files you changed or explicitly missing required files. ${missingNote}`,
                        ]
                            .filter(Boolean)
                            .join('\n\n'),
                    },
                ],
                responseJson: true,
                maxTokens: Math.max(12288, cfg.maxTokens),
                signal: ctrl.signal,
            });
            if (ctrl.signal.aborted || controllers.get(projectId) !== ctrl) {
                state.status = 'cancelled';
                state.currentStep = 'Dibatalkan';
                state.updatedAt = nowMs();
                return;
            }
            const extracted = extractFilesFromOutput(clean);
            if (extracted.parseFailed && !extracted.files.length) {
                throw new Error('Output perbaikan warning bukan JSON valid (kemungkinan terpotong).');
            }
            const { files: patched, dropped } = extracted;
            let applied = 0;
            for (const f of patched) {
                const isExisting = files.has(f.path);
                const isAllowedNew = !isExisting && missingAllowed.has(f.path) && files.size < MAX_FILES;
                if (!isExisting && !isAllowedNew)
                    continue;
                files.set(f.path, f.content);
                applied++;
            }
            if (dropped > 0)
                state.warnings.push(`${dropped} file hasil perbaikan tidak valid dilewati`);
            if (!applied)
                state.warnings.push('AI tidak mengubah file apa pun untuk warning ini');
            state.warnings = [...new Set(state.warnings)];
            if (spec)
                validateFiles(runtime, profile, spec);
            state.warnings = [...new Set(state.warnings)];
            const compiled = [...files.entries()].map(([filePath, content]) => ({ path: filePath, content }));
            const jobId = crypto.randomUUID();
            db.insert(aiJobs)
                .values({
                id: jobId,
                projectId,
                jobType: 'build_app',
                status: 'completed',
                streamBuffer: '',
                resultJson: JSON.stringify({
                    preset,
                    builderVersion: prevState?.builderVersion ?? 1,
                    spec,
                    steps: state.steps,
                    files: compiled,
                    conflicts: state.conflicts,
                    warnings: state.warnings,
                    fileCount: compiled.length,
                }),
                modelUsed: result.modelUsed || 'app-builder-warning-fix',
                promptTokens: result.promptTokens,
                completionTokens: result.completionTokens,
                createdAt: nowMs(),
                updatedAt: nowMs(),
            })
                .run();
            state.jobId = jobId;
            state.fileCount = compiled.length;
            state.status = 'completed';
            state.currentStep = `Selesai — ${applied} file diperbaiki, ${compiled.length} file`;
            state.updatedAt = nowMs();
        }
        catch (err) {
            state.status = ctrl.signal.aborted ? 'cancelled' : 'failed';
            state.error = ctrl.signal.aborted ? 'Dibatalkan' : String(err?.message || err).slice(0, 600);
            state.currentStep = state.status === 'cancelled' ? 'Dibatalkan' : 'Gagal';
            state.updatedAt = nowMs();
        }
        finally {
            if (controllers.get(projectId) === ctrl)
                controllers.delete(projectId);
        }
    });
    return state;
}
export function updateAppBuildFile(projectId, rawPath, content) {
    const filePath = safeRepoPath(rawPath);
    if (!filePath)
        throw new Error('Path file tidak valid');
    if (!content.trim())
        throw new Error('Isi file tidak boleh kosong');
    const project = db.select().from(projects).where(eq(projects.id, projectId)).get();
    if (!project)
        throw new Error('Project tidak ditemukan');
    const spec = readProjectSpec(projectId);
    const prev = getAppBuildFiles(projectId);
    if (!prev)
        throw new Error('Belum ada hasil build untuk diedit');
    const live = builds.get(projectId);
    if (live?.state.status === 'running') {
        throw new Error('Build aplikasi masih berjalan');
    }
    const fileMap = new Map(prev.files.map((f) => [f.path, f.content]));
    if (!fileMap.has(filePath) && fileMap.size >= MAX_FILES) {
        throw new Error(`Batas maksimum ${MAX_FILES} file tercapai`);
    }
    fileMap.set(filePath, content);
    const totalChars = [...fileMap.values()].reduce((sum, v) => sum + v.length, 0);
    if (totalChars > MAX_TOTAL_CHARS) {
        throw new Error(`Ukuran total build melebihi batas aman (${MAX_TOTAL_CHARS.toLocaleString('id-ID')} karakter)`);
    }
    const customCfg = parseAppConfig(project.appConfigJson);
    const profile = resolveStackProfile(customCfg, prev.preset);
    const prevState = getAppBuild(projectId);
    const tempRuntime = {
        state: {
            projectId,
            presetId: prev.preset,
            status: 'completed',
            currentStep: `Selesai — ${fileMap.size} file`,
            steps: prevState?.steps || STEPS.map((key) => ({ key, title: STEP_TITLE[key], status: 'done', fileCount: 0 })),
            fileCount: fileMap.size,
            conflicts: prev.conflicts,
            warnings: [],
            jobId: prev.jobId,
            updatedAt: nowMs(),
        },
        files: fileMap,
        owners: new Map(),
    };
    if (spec)
        validateFiles(tempRuntime, profile, spec);
    const compiled = [...fileMap.entries()].map(([p, c]) => ({ path: p, content: c }));
    const payload = {
        preset: prev.preset,
        builderVersion: prevState?.builderVersion ?? 1,
        spec,
        steps: tempRuntime.state.steps,
        files: compiled,
        conflicts: [...new Set(prev.conflicts)],
        warnings: [...new Set(tempRuntime.state.warnings)],
        fileCount: compiled.length,
    };
    if (prev.jobId) {
        db.update(aiJobs)
            .set({ resultJson: JSON.stringify(payload), updatedAt: nowMs() })
            .where(eq(aiJobs.id, prev.jobId))
            .run();
    }
    const currentLive = builds.get(projectId);
    if (currentLive && currentLive.state.status === 'completed') {
        currentLive.files = fileMap;
        currentLive.state.fileCount = compiled.length;
        currentLive.state.warnings = payload.warnings;
        currentLive.state.updatedAt = nowMs();
    }
    return { ok: true, path: filePath, fileCount: compiled.length, warnings: payload.warnings };
}
function parseFiles(raw) {
    const files = [];
    let dropped = 0;
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
        const obj = raw;
        // Single file object shape: { path: "...", content: "..." }
        if (typeof (obj.path ?? obj.file ?? obj.filePath ?? obj.file_path ?? obj.filename) === 'string' &&
            typeof (obj.content ?? obj.code ?? obj.contents ?? obj.body ?? obj.source) === 'string') {
            const fp = safeRepoPath(obj.path ?? obj.file ?? obj.filePath ?? obj.file_path ?? obj.filename);
            const body = String(obj.content ?? obj.code ?? obj.contents ?? obj.body ?? obj.source);
            if (fp && body.trim())
                return { files: [{ path: fp, content: body }], dropped: 0 };
            return { files: [], dropped: 1 };
        }
        // Dictionary map shape: { "src/App.tsx": "..." }
        for (const [k, v] of Object.entries(obj)) {
            const filePath = safeRepoPath(k);
            if (!filePath || typeof v !== 'string' || !v.trim()) {
                dropped++;
                continue;
            }
            files.push({ path: filePath, content: v });
        }
        return { files, dropped };
    }
    const list = Array.isArray(raw) ? raw : [];
    for (const item of list) {
        if (!item || typeof item !== 'object') {
            dropped++;
            continue;
        }
        const entry = item;
        const filePath = safeRepoPath(entry.path ?? entry.file ?? entry.filePath ?? entry.file_path ?? entry.filename ?? entry.file_name ?? entry.target ?? entry.name);
        const rawContent = entry.content ?? entry.code ?? entry.contents ?? entry.body ?? entry.source ?? entry.text;
        const contentRaw = typeof rawContent === 'string' ? rawContent : '';
        if (!filePath || !contentRaw.trim()) {
            dropped++;
            continue;
        }
        files.push({ path: filePath, content: contentRaw });
    }
    return { files, dropped };
}
function unwrapFileListCandidate(parsed) {
    if (!parsed || typeof parsed !== 'object')
        return undefined;
    if (Array.isArray(parsed))
        return parsed;
    const obj = parsed;
    for (const key of ['files', 'file_list', 'codeFiles', 'generatedFiles', 'artifacts', 'frontend', 'client', 'backend', 'pages', 'output']) {
        if (obj[key] !== undefined)
            return obj[key];
    }
    for (const wrap of ['data', 'result', 'response']) {
        const inner = obj[wrap];
        if (inner && typeof inner === 'object' && !Array.isArray(inner)) {
            const nested = unwrapFileListCandidate(inner);
            if (nested !== undefined)
                return nested;
        }
    }
    // Single file object at top level
    if (typeof (obj.path ?? obj.file ?? obj.filePath ?? obj.file_path ?? obj.filename) === 'string' &&
        typeof (obj.content ?? obj.code ?? obj.contents ?? obj.body ?? obj.source) === 'string') {
        return obj;
    }
    return undefined;
}
/** Decode JSON string literals safely starting at the opening quote index. */
function readJsonString(src, openQuoteIdx) {
    if (src[openQuoteIdx] !== '"')
        return null;
    let i = openQuoteIdx + 1;
    while (i < src.length) {
        const ch = src[i];
        if (ch === '\\') {
            i += 2;
            continue;
        }
        if (ch === '"') {
            const raw = src.slice(openQuoteIdx, i + 1);
            try {
                return { value: JSON.parse(raw), end: i + 1 };
            }
            catch {
                // Retry escaping raw control characters inside malformed JSON string
                const escaped = raw.replace(/\r/g, '\\r').replace(/\n/g, '\\n').replace(/\t/g, '\\t');
                try {
                    return { value: JSON.parse(escaped), end: i + 1 };
                }
                catch {
                    return null;
                }
            }
        }
        i++;
    }
    return null;
}
/** Last-resort recovery for partially truncated JSON or markdown file-fenced outputs. */
function recoverFilesFallback(rawText) {
    const found = new Map();
    // Strategy A: scan `{"path": "...", "content": "..."}` pairs directly (survives tail truncation / 1 bad entry)
    const pairRe = /"(?:path|file|filePath|file_path|filename)"\s*:\s*/g;
    let m;
    while ((m = pairRe.exec(rawText)) !== null) {
        const pathStr = readJsonString(rawText, m.index + m[0].length);
        if (!pathStr)
            continue;
        const fp = safeRepoPath(pathStr.value);
        if (!fp)
            continue;
        const tail = rawText.slice(pathStr.end, pathStr.end + 120);
        const contentKey = tail.match(/^\s*,\s*"(?:content|code|contents|body|source)"\s*:\s*/);
        if (!contentKey)
            continue;
        const contentStart = pathStr.end + contentKey[0].length;
        const contentStr = readJsonString(rawText, contentStart);
        if (!contentStr || !contentStr.value.trim())
            continue;
        found.set(fp, contentStr.value);
        pairRe.lastIndex = contentStr.end;
    }
    if (found.size > 0) {
        return [...found.entries()].map(([p, content]) => ({ path: p, content }));
    }
    // Strategy B: markdown code blocks preceded by a file path heading/label
    const mdRe = /(?:^|\n)(?:#+\s*|\/\/\s*FILE:\s*|\*\*|`)([a-zA-Z0-9._@/\[\]()+$-]+\.[a-zA-Z0-9]{1,10})(?:\*\*|`|:)?[^\n]*\r?\n```[a-zA-Z0-9_-]*[ \t]*\r?\n([\s\S]*?)\r?\n```/g;
    while ((m = mdRe.exec(rawText)) !== null) {
        const fp = safeRepoPath(m[1]);
        if (!fp || !m[2].trim())
            continue;
        found.set(fp, m[2]);
    }
    return [...found.entries()].map(([p, content]) => ({ path: p, content }));
}
function extractFilesFromOutput(rawText) {
    let parseFailed = false;
    let topKeys = [];
    let primaryDropped = 0;
    try {
        const parsed = extractJson(rawText);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            topKeys = Object.keys(parsed).slice(0, 8);
        }
        const candidate = unwrapFileListCandidate(parsed);
        if (candidate !== undefined) {
            const res = parseFiles(candidate);
            if (res.files.length > 0) {
                return { files: res.files, dropped: res.dropped, parseFailed: false, topKeys };
            }
            primaryDropped = res.dropped;
        }
    }
    catch {
        parseFailed = true;
    }
    // Fallback recovery (handles Pass-2 inner JSON hijack, truncated tail, or markdown-fenced output).
    const recovered = recoverFilesFallback(rawText);
    if (recovered.length > 0) {
        return { files: recovered, dropped: primaryDropped, parseFailed: false, topKeys };
    }
    return { files: [], dropped: primaryDropped, parseFailed, topKeys };
}
function isOwnedBy(filePath, prefixes) {
    return prefixes.some((p) => (p.endsWith('/') ? filePath.startsWith(p) : filePath === p));
}
function maxOwnedPrefixLen(filePath, prefixes) {
    let best = -1;
    for (const p of prefixes) {
        const hit = p.endsWith('/') ? filePath.startsWith(p) : filePath === p;
        if (hit && p.length > best)
            best = p.length;
    }
    return best;
}
/** A stage may write a path only if no other stage owns it via a strictly longer (nested) prefix. */
function isOwnedByStage(filePath, ownership, stepKey) {
    const mine = maxOwnedPrefixLen(filePath, ownership[stepKey]);
    if (mine < 0)
        return false;
    for (const k of STEPS) {
        if (k !== stepKey && maxOwnedPrefixLen(filePath, ownership[k]) > mine)
            return false;
    }
    return true;
}
/** Unique owner stage by longest prefix (null when two stages tie on the same prefix, e.g. Supabase). */
function exclusiveOwner(filePath, ownership) {
    let best = -1;
    let owner = null;
    for (const k of STEPS) {
        const len = maxOwnedPrefixLen(filePath, ownership[k]);
        if (len > best) {
            best = len;
            owner = k;
        }
        else if (len === best && len >= 0) {
            owner = null;
        }
    }
    return owner;
}
function mergeFiles(runtime, stepKey, ownership, files, options) {
    for (const file of files) {
        if (!runtime.files.has(file.path) && runtime.files.size >= MAX_FILES) {
            runtime.state.warnings.push(`Batas ${MAX_FILES} file tercapai, sisanya dilewati`);
            break;
        }
        const inOwnScope = isOwnedByStage(file.path, ownership, stepKey);
        if (!inOwnScope && runtime.state.warnings.length < 60) {
            runtime.state.warnings.push(`File di luar kepemilikan tahap ${STEP_TITLE[stepKey]}: ${file.path}`);
        }
        if (runtime.files.has(file.path)) {
            const prevOwner = runtime.owners.get(file.path);
            if (!(options?.allowSameStageUpdate && prevOwner === stepKey)) {
                runtime.state.conflicts.push(file.path);
            }
            // Do not let a non-owner stage overwrite a file already written by its rightful owner
            if (prevOwner && !inOwnScope) {
                continue;
            }
        }
        runtime.files.set(file.path, file.content);
        if (inOwnScope)
            runtime.owners.set(file.path, stepKey);
    }
}
function summarizeFilesForPrompt(files, ownership, stepKey, budget = 18000) {
    const matched = [...files.entries()].filter(([p]) => isOwnedByStage(p, ownership, stepKey));
    if (!matched.length)
        return '(none)';
    // Prioritize contracts/schemas/models/routes over seed/helper data so drift is avoided.
    const rank = (p) => {
        const l = p.toLowerCase();
        if (/seed/.test(l))
            return 3;
        if (/(schema|migration|model|route|handler|controller|types?|index|app)\b/.test(l))
            return 0;
        return 1;
    };
    const sorted = matched.sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b));
    const indexHeader = `// FILES IN ${stepKey.toUpperCase()} (${sorted.length}): ${sorted.map(([p]) => p).join(', ')}`;
    const chunks = [indexHeader];
    let used = indexHeader.length;
    const maxPerFile = Math.max(1500, Math.floor(budget / Math.min(sorted.length, 4)));
    for (const [filePath, content] of sorted) {
        if (used >= budget)
            break;
        const remain = Math.min(budget - used, maxPerFile);
        const body = content.length > remain ? `${content.slice(0, remain)}\n// ...(truncated)` : content;
        const block = `// FILE: ${filePath}\n${body}`;
        chunks.push(block);
        used += block.length;
    }
    return chunks.join('\n\n');
}
const LOCKFILES = ['package-lock.json', 'pnpm-lock.yaml', 'yarn.lock', 'bun.lockb', 'Cargo.lock'];
const IGNORED_META_ENV = new Set(['MODE', 'DEV', 'PROD', 'SSR', 'BASE_URL', 'NODE_ENV']);
function envVarsUsed(files) {
    const used = new Set();
    for (const [filePath, content] of files) {
        if (/\.(ts|tsx|js|jsx|mjs|cjs)$/.test(filePath)) {
            for (const m of content.matchAll(/process\.env\.([A-Z][A-Z0-9_]+)/g)) {
                if (!IGNORED_META_ENV.has(m[1]))
                    used.add(m[1]);
            }
            for (const m of content.matchAll(/import\.meta\.env\.([A-Z][A-Z0-9_]+)/g)) {
                if (!IGNORED_META_ENV.has(m[1]))
                    used.add(m[1]);
            }
        }
        else if (/\.php$/.test(filePath)) {
            for (const m of content.matchAll(/(?:getenv|env)\(\s*['"]([A-Z][A-Z0-9_]+)['"]\s*\)/g))
                used.add(m[1]);
            for (const m of content.matchAll(/\$_ENV\[\s*['"]([A-Z][A-Z0-9_]+)['"]\s*\]/g))
                used.add(m[1]);
        }
        else if (/\.go$/.test(filePath)) {
            for (const m of content.matchAll(/os\.(?:Getenv|LookupEnv)\(\s*"([A-Z][A-Z0-9_]+)"\s*\)/g))
                used.add(m[1]);
        }
        else if (/\.rs$/.test(filePath)) {
            for (const m of content.matchAll(/(?:std::env|env)::(?:var|var_os)\(\s*"([A-Z][A-Z0-9_]+)"\s*\)/g))
                used.add(m[1]);
        }
        else if (/\.py$/.test(filePath)) {
            for (const m of content.matchAll(/os\.(?:getenv|environ\.get)\(\s*['"]([A-Z][A-Z0-9_]+)['"]/g))
                used.add(m[1]);
            for (const m of content.matchAll(/os\.environ\[\s*['"]([A-Z][A-Z0-9_]+)['"]\s*\]/g))
                used.add(m[1]);
        }
    }
    return used;
}
function escapeRegExp(s) {
    return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
function endpointPattern(rawPath) {
    const clean = (`/${rawPath.trim().replace(/^\/+/, '')}`).replace(/\/+$/, '');
    if (!clean || clean === '/')
        return null;
    const rawParts = clean.split('/').slice(1);
    const isParam = (seg) => /^(:|\{|<|\$)/.test(seg);
    const parts = rawParts.map((seg) => isParam(seg) ? '(?::[\\w-]+|\\{[\\w-]+\\}|<[\\w:-]+>|\\$[\\w-]+|\\([^)]+\\))' : escapeRegExp(seg));
    // Accept full path (e.g. /api/books/:id/reviews) with segment boundary.
    // Only allow base-prefix fallback when the trailing segment(s) are purely parameters (e.g. /api/books/:id -> /api/books).
    const full = `/${parts.join('/')}(?=['"\`\\s/?#),]|$)`;
    const firstParamIdx = rawParts.findIndex(isParam);
    const onlyTrailingParams = firstParamIdx > 0 && rawParts.slice(firstParamIdx).every(isParam);
    if (onlyTrailingParams) {
        const basePrefix = `/${rawParts.slice(0, firstParamIdx).map(escapeRegExp).join('/')}`;
        return new RegExp(`(?:${full}|${basePrefix}(?=['"\`\\s/?#),]|$))`);
    }
    return new RegExp(full);
}
function endpointCoverage(files, endpoints, ownership) {
    const corpus = [...files.entries()]
        .filter(([p]) => isOwnedByStage(p, ownership, 'api') ||
        /^(server|api|app\/api|routes|backend|cmd|internal|supabase\/functions)\//.test(p))
        .map(([, c]) => c)
        .join('\n');
    if (!corpus)
        return [];
    const missing = [];
    for (const ep of endpoints) {
        const pattern = endpointPattern(ep.path);
        if (!pattern)
            continue;
        if (!pattern.test(corpus)) {
            // Also allow relative resource route (e.g. "/books" inside app.route('/api/books', ...))
            const rel = ep.path.replace(/^\/api(?=\/)/, '');
            const relPattern = rel !== ep.path ? endpointPattern(rel) : null;
            if (!relPattern || !relPattern.test(corpus)) {
                missing.push(`${ep.method} ${ep.path}`);
            }
        }
    }
    return missing;
}
function validateFiles(runtime, profile, spec) {
    const paths = new Set(runtime.files.keys());
    const bodies = [...runtime.files.entries()];
    const warn = (msg) => {
        if (runtime.state.warnings.length < 60)
            runtime.state.warnings.push(msg);
    };
    const totalChars = bodies.reduce((sum, [, c]) => sum + c.length, 0);
    if (totalChars > MAX_TOTAL_CHARS) {
        warn(`Ukuran total ${totalChars} karakter melebihi batas aman ZIP`);
    }
    for (const required of profile.requiredFiles) {
        if (!paths.has(required))
            warn(`File wajib belum ada: ${required}`);
    }
    for (const manifestName of ['package.json', 'frontend/package.json', 'backend/package.json', 'composer.json']) {
        const raw = runtime.files.get(manifestName);
        if (!raw)
            continue;
        try {
            const parsed = JSON.parse(raw);
            if (manifestName.endsWith('package.json') && !parsed.dependencies && !parsed.devDependencies) {
                warn(`${manifestName} tanpa dependencies`);
            }
            if (manifestName === 'composer.json' && !parsed.require) {
                warn('composer.json tanpa bagian require');
            }
        }
        catch {
            warn(`${manifestName} bukan JSON valid`);
        }
    }
    for (const goMod of ['go.mod', 'backend/go.mod']) {
        const raw = runtime.files.get(goMod);
        if (raw && !/^\s*module\s+\S+/m.test(raw))
            warn(`${goMod} tanpa deklarasi module`);
    }
    for (const cargo of ['Cargo.toml', 'backend/Cargo.toml']) {
        const raw = runtime.files.get(cargo);
        if (raw && !/^\s*\[package\]/m.test(raw))
            warn(`${cargo} tanpa bagian [package]`);
    }
    for (const reqs of ['requirements.txt', 'backend/requirements.txt']) {
        const raw = runtime.files.get(reqs);
        if (!raw)
            continue;
        const deps = raw
            .split(/\r?\n/)
            .map((l) => l.trim())
            .filter((l) => l && !l.startsWith('#'));
        if (!deps.length)
            warn(`${reqs} kosong tanpa dependency`);
    }
    // Env parity: every env variable read in backend/frontend code must be documented in .env.example.
    const envExample = runtime.files.get('.env.example');
    if (!envExample) {
        warn('.env.example belum ada');
    }
    else {
        const documented = new Set([...envExample.matchAll(/^\s*([A-Z][A-Z0-9_]*)\s*=/gm)].map((m) => m[1]));
        const undocumented = [...envVarsUsed(bodies)].filter((v) => !documented.has(v)).sort();
        if (undocumented.length) {
            warn(`Variabel dipakai kode tapi tidak ada di .env.example: ${undocumented.slice(0, 8).join(', ')}`);
        }
    }
    // Endpoint coverage: spec endpoints must appear in the API layer.
    const missingEndpoints = endpointCoverage(runtime.files, spec.endpoints, profile.ownership);
    if (missingEndpoints.length) {
        warn(`${missingEndpoints.length} endpoint spec tidak ditemukan di kode API: ${missingEndpoints.slice(0, 5).join(', ')}`);
    }
    // Entity coverage: spec entities/tables must appear in the DB layer.
    const dbCorpus = bodies
        .filter(([p]) => isOwnedByStage(p, profile.ownership, 'db') ||
        /(?:^|\/)(?:db|database|migrations?|models?|prisma|drizzle|schema)\b/i.test(p) ||
        /\.sql$/i.test(p))
        .map(([, c]) => c.toLowerCase())
        .join('\n');
    if (dbCorpus && spec.entities.length) {
        const missingEntities = spec.entities
            .filter((e) => {
            const tbl = e.table.toLowerCase();
            const nm = e.name.toLowerCase();
            return !dbCorpus.includes(tbl) && !dbCorpus.includes(nm);
        })
            .map((e) => `${e.name} (${e.table})`);
        if (missingEntities.length) {
            warn(`${missingEntities.length} entitas spec belum ditemukan di layer database: ${missingEntities.slice(0, 5).join(', ')}`);
        }
    }
    // Output hygiene: lockfiles, placeholders, inlined binaries.
    for (const lock of LOCKFILES) {
        if (paths.has(lock))
            warn(`Lockfile tidak boleh ikut di ZIP: ${lock}`);
    }
    const placeholders = bodies.filter(([p, c]) => /\.(ts|tsx|js|jsx|mjs|cjs|php|go|rs|py)$/.test(p) && /\b(TODO|FIXME)\b/.test(c)).map(([p]) => p);
    if (placeholders.length) {
        warn(`File mengandung TODO/FIXME: ${placeholders.slice(0, 5).join(', ')}`);
    }
    const inlined = bodies.find(([, c]) => /data:[\w/+.-]+;base64,[A-Za-z0-9+/]{2000,}/.test(c));
    if (inlined)
        warn(`Data binary/base64 besar di ${inlined[0]}`);
    const secrets = bodies.find(([, content]) => /(\bsk-[a-z0-9]{16,}|\bAKIA[0-9A-Z]{16}\b|-----BEGIN [A-Z ]*PRIVATE KEY-----)/i.test(content));
    if (secrets)
        warn(`Kemungkinan kredensial ter-hardcode di ${secrets[0]}`);
    // Visual fidelity parity checks (against Canvas & Preview renderer)
    const frontendEntries = bodies.filter(([p]) => isOwnedByStage(p, profile.ownership, 'client') ||
        /\.(html|css|tsx|jsx|vue|svelte|blade\.php|php)$/.test(p));
    if (frontendEntries.length) {
        const projectRow = db.select().from(projects).where(eq(projects.id, runtime.state.projectId)).get();
        const screenRows = db
            .select({ slug: screens.slug, title: screens.title, htmlContent: screens.htmlContent })
            .from(screens)
            .where(eq(screens.projectId, runtime.state.projectId))
            .all()
            .filter((s) => s.htmlContent?.trim());
        if (screenRows.length) {
            const feCorpus = frontendEntries.map(([, c]) => c).join('\n');
            const allCorpus = bodies.map(([, c]) => c).join('\n');
            const canvasUsesTailwind = screenRows.some((s) => /\b(?:flex|grid|rounded-|shadow-|bg-(?:slate|zinc|gray|indigo|blue|emerald|rose|amber|primary)-|px-\d|py-\d)\b/.test(s.htmlContent));
            if (canvasUsesTailwind && !/(?:tailwindcss|cdn\.tailwindcss\.com|@tailwind\b)/i.test(allCorpus)) {
                warn('Canvas memakai Tailwind CSS, tetapi setup Tailwind belum ditemukan di file hasil build (tampilan ZIP bisa tidak ter-style).');
            }
            if (projectRow?.designTokensJson && projectRow.designTokensJson.trim() !== '{}' && !/:root\s*\{/.test(feCorpus)) {
                warn('Design tokens belum ditulis sebagai :root CSS variables di frontend hasil build.');
            }
        }
        // Spec page coverage: every planned/spec page should appear in frontend paths or routes.
        if (spec.pages.length) {
            const fePathsAndCode = frontendEntries.map(([p, c]) => `${p}\n${c}`).join('\n').toLowerCase();
            const missingPages = spec.pages
                .filter((pg) => {
                const slug = pg.slug.toLowerCase();
                const route = pg.route.toLowerCase().trim();
                const compactSlug = slug.replace(/[-_]+/g, '');
                const cleanRoute = route.replace(/^\/+|\/+$/g, '');
                if (!cleanRoute || cleanRoute === 'home' || cleanRoute === 'index') {
                    return !/(?:home|index|beranda|app\/page|\+page|app\.tsx|main\.tsx|routes)/i.test(fePathsAndCode);
                }
                return (!fePathsAndCode.includes(slug) &&
                    !fePathsAndCode.includes(compactSlug) &&
                    !fePathsAndCode.includes(`/${cleanRoute}`));
            })
                .map((pg) => `${pg.title} (${pg.route})`);
            if (missingPages.length) {
                warn(`${missingPages.length} halaman spec belum ditemukan di frontend: ${missingPages.slice(0, 5).join(', ')}`);
            }
        }
    }
}
async function runAppBuild(runtime, presetId, targetSteps, signal, ctrl) {
    const { state } = runtime;
    const projectId = state.projectId;
    const preset = getAppPreset(presetId);
    const cfg = getRouterConfig();
    const maxTokens = Math.max(16384, cfg.maxTokens);
    let promptTokens = 0;
    let completionTokens = 0;
    try {
        const spec = readProjectSpec(projectId);
        if (!spec)
            throw new Error('Spec aplikasi belum ada. Jalankan analisis aplikasi (extract_app_spec) dulu.');
        if (!cfg.baseUrl?.trim() || (!cfg.compilerModel?.trim() && !cfg.fallbackModel?.trim())) {
            throw new Error('Konfigurasi AI Router belum lengkap (atur Base URL & model di Pengaturan).');
        }
        const project = db.select().from(projects).where(eq(projects.id, projectId)).get();
        const customCfg = parseAppConfig(project?.appConfigJson);
        const profile = resolveStackProfile(customCfg, presetId);
        const projectScreenRows = db
            .select()
            .from(screens)
            .where(eq(screens.projectId, projectId))
            .orderBy(asc(screens.orderIndex))
            .all();
        const projectAssets = db.select().from(assets).where(eq(assets.projectId, projectId)).all();
        const buildAssetMap = () => {
            const { urlPrefix } = resolveAppAssetTarget([...runtime.files.keys()], profile);
            return projectAssets
                .map((a) => {
                const safeName = path.posix.basename(String(a.filename || '').replace(/\\/g, '/'));
                if (!safeName)
                    return '';
                return `/api/assets/${projectId}/${a.id} -> ${urlPrefix}${safeName} (${a.originalName})`;
            })
                .filter(Boolean)
                .join('\n');
        };
        let rawTokens = {};
        try {
            const parsedTok = JSON.parse(project?.designTokensJson || '{}');
            if (parsedTok && typeof parsedTok === 'object' && !Array.isArray(parsedTok))
                rawTokens = parsedTok;
        }
        catch {
            rawTokens = {};
        }
        const rawCssLines = Object.entries(rawTokens)
            .filter(([k, v]) => /^--[a-zA-Z0-9_-]+$/.test(k.trim()) && typeof v === 'string' && v.trim())
            .map(([k, v]) => `  ${k.trim()}: ${String(v).replace(/[<>{};]/g, '').trim()};`);
        const extractedTokens = project ? extractProjectDesignTokens(project, projectScreenRows) : null;
        const tokensCss = [
            rawCssLines.length ? `/* Raw Canvas Design Tokens (keep exact names for var(--...) used in HTML) */\n:root {\n${rawCssLines.join('\n')}\n}` : '',
            extractedTokens?.files.css || '',
        ]
            .filter(Boolean)
            .join('\n\n');
        const fontsHeadTags = buildFontsHeadTags(rawTokens);
        const presetBlock = [
            `architecture: ${profile.architecture}`,
            `frontend: ${customCfg.frontend || preset.frontend}`,
            `backend: ${customCfg.backend || preset.backend}`,
            `database: ${customCfg.database || preset.database}`,
            `orm: ${customCfg.orm || preset.orm}`,
            `auth: ${customCfg.authLabel || preset.auth}`,
            ...(Array.isArray(customCfg.features) && customCfg.features.length
                ? [`required_features: ${customCfg.features.join(', ')}`]
                : []),
            `structure: ${profile.conventions}`,
        ].join('\n');
        const runStepPass = async (jobType, system, prompt, stepTitle) => {
            let passFiles = [];
            let passDropped = 0;
            let lastErr;
            for (let stepAttempt = 0; stepAttempt < 2; stepAttempt++) {
                if (signal.aborted)
                    break;
                const attemptPrompt = stepAttempt === 0
                    ? prompt
                    : `${prompt}\n\nIMPORTANT RETRY: Your previous output was truncated, empty, or invalid JSON. Output ONLY a single complete valid JSON object {"files":[{"path":"...","content":"..."}]} with no markdown fences or extra text.`;
                try {
                    const { clean, result } = await runChatWithContinue(cfg, {
                        model: pickModelForJob(jobType, cfg),
                        messages: [
                            { role: 'system', content: system },
                            { role: 'user', content: attemptPrompt },
                        ],
                        responseJson: true,
                        maxTokens,
                        signal,
                    });
                    promptTokens += result.promptTokens;
                    completionTokens += result.completionTokens;
                    if (signal.aborted)
                        break;
                    const extracted = extractFilesFromOutput(clean);
                    if (!extracted.files.length) {
                        if (extracted.parseFailed) {
                            throw new Error(`Output ${stepTitle} bukan JSON valid (kemungkinan terpotong). Coba lagi.`);
                        }
                        console.error('[appBuilder] empty files for step', {
                            step: stepTitle,
                            topKeys: extracted.topKeys,
                            dropped: extracted.dropped,
                            len: clean.length,
                            sample: clean.slice(0, 200),
                        });
                        throw new Error(`Tidak ada file yang dihasilkan untuk ${stepTitle}${extracted.topKeys.length ? ` (keys: ${extracted.topKeys.join(', ')})` : ''}${extracted.dropped ? `, ${extracted.dropped} entri tidak valid` : ''}`);
                    }
                    passFiles = extracted.files;
                    passDropped = extracted.dropped;
                    lastErr = undefined;
                    break;
                }
                catch (stepErr) {
                    lastErr = stepErr;
                    if (signal.aborted)
                        throw stepErr;
                    if (stepAttempt === 1)
                        throw stepErr;
                    state.currentStep = `${stepTitle} (mencoba ulang…)`;
                    state.updatedAt = nowMs();
                }
            }
            if (lastErr)
                throw lastErr;
            return { files: passFiles, dropped: passDropped };
        };
        const stepSet = new Set(targetSteps);
        for (const step of state.steps) {
            if (!stepSet.has(step.key))
                continue;
            if (signal.aborted)
                break;
            step.status = 'running';
            state.currentStep = STEP_TITLE[step.key];
            state.updatedAt = nowMs();
            const jobType = JOB_FOR_STEP[step.key];
            const stepPrefixes = profile.ownership[step.key];
            const ownership = stepPrefixes.join(', ');
            const existingPaths = [...runtime.files.keys()].sort().join('\n') || '(none yet)';
            const system = composeSystemPrompt(jobType, projectId);
            if (step.key === 'client') {
                const apiFiles = summarizeFilesForPrompt(runtime.files, profile.ownership, 'api', 18000);
                const clientScreens = loadScreensForClient(projectId);
                const batches = buildClientScreenBatches(clientScreens, 40_000, 30_000);
                const seenSummarySlugs = new Set(clientScreens.map((s) => s.slug));
                const allScreenSummary = [
                    ...clientScreens.map((s) => `- ${s.slug}: "${s.title}" [${s.hasHtml ? 'designed' : 'planned'}]`),
                    ...spec.pages
                        .filter((pg) => !seenSummarySlugs.has(pg.slug))
                        .map((pg) => `- ${pg.slug}: "${pg.title}" (${pg.route}) [spec page — build matching UI & wiring]`),
                ].join('\n');
                const assetMap = buildAssetMap();
                const prdExcerpt = project?.prdMarkdown?.trim() ? project.prdMarkdown.trim().slice(0, 3500) : undefined;
                let totalClientFiles = 0;
                let totalDropped = 0;
                for (let bIdx = 0; bIdx < batches.length; bIdx++) {
                    if (signal.aborted)
                        break;
                    const batchLabel = batches.length > 1 ? `Batch ${bIdx + 1}/${batches.length} (${batches[bIdx].map((s) => s.slug).join(', ')})` : undefined;
                    if (batches.length > 1) {
                        state.currentStep = `${STEP_TITLE.client} (${bIdx + 1}/${batches.length})`;
                        state.updatedAt = nowMs();
                    }
                    const prompt = bIdx === 0
                        ? APP_CLIENT_PROMPT({
                            presetId,
                            presetBlock,
                            ownership,
                            clientTips: profile.clientTips,
                            spec: specDigest(spec, 12_000),
                            prdExcerpt,
                            apiFiles: apiFiles === '(none)' ? undefined : apiFiles,
                            screens: formatClientScreensBlock(batches[0], 30_000),
                            allScreenSummary: batches.length > 1 || spec.pages.some((pg) => !seenSummarySlugs.has(pg.slug)) ? allScreenSummary : undefined,
                            sharedLayout: project?.sharedLayout || undefined,
                            tokensCss,
                            fontsHeadTags: fontsHeadTags || undefined,
                            assetMap: assetMap || undefined,
                            projectName: project?.name || spec.appName,
                            batchLabel,
                        })
                        : APP_CLIENT_BATCH_PROMPT({
                            presetId,
                            presetBlock,
                            ownership,
                            clientTips: profile.clientTips,
                            spec: specDigest(spec, 12_000),
                            existingClientFiles: summarizeFilesForPrompt(runtime.files, profile.ownership, 'client', 14_000),
                            screens: formatClientScreensBlock(batches[bIdx], 30_000),
                            assetMap: assetMap || undefined,
                            batchLabel: batchLabel || `Batch ${bIdx + 1}/${batches.length}`,
                        });
                    const passRes = await runStepPass(jobType, system, prompt, batchLabel ? `${STEP_TITLE.client} ${batchLabel}` : STEP_TITLE.client);
                    if (signal.aborted)
                        break;
                    totalDropped += passRes.dropped;
                    mergeFiles(runtime, 'client', profile.ownership, passRes.files, {
                        allowSameStageUpdate: bIdx > 0,
                    });
                    totalClientFiles += passRes.files.length;
                    state.fileCount = runtime.files.size;
                    state.updatedAt = nowMs();
                }
                if (signal.aborted)
                    break;
                if (totalDropped > 0)
                    state.warnings.push(`${STEP_TITLE.client}: ${totalDropped} file tidak valid dilewati`);
                step.fileCount = totalClientFiles;
                step.status = 'done';
                state.fileCount = runtime.files.size;
                state.updatedAt = nowMs();
                continue;
            }
            let userPrompt = '';
            const prdExcerpt = project?.prdMarkdown?.trim() ? project.prdMarkdown.trim().slice(0, 3500) : undefined;
            if (step.key === 'db') {
                userPrompt = APP_DB_PROMPT({
                    presetId,
                    presetBlock,
                    ownership,
                    dbTips: profile.dbTips,
                    isMongo: profile.isMongo,
                    spec: specDigest(spec, 12_000),
                    prdExcerpt,
                    projectName: project?.name || spec.appName,
                });
            }
            else if (step.key === 'api') {
                const dbFiles = summarizeFilesForPrompt(runtime.files, profile.ownership, 'db', 18000);
                userPrompt = APP_API_PROMPT({
                    presetId,
                    presetBlock,
                    ownership,
                    apiTips: profile.apiTips,
                    spec: specDigest(spec, 12_000),
                    prdExcerpt,
                    dbFiles,
                    projectName: project?.name || spec.appName,
                });
            }
            else {
                userPrompt = APP_INFRA_PROMPT({
                    presetId,
                    presetBlock,
                    ownership,
                    infraTips: profile.infraTips,
                    spec: specDigest(spec, 4_000),
                    prdExcerpt: prdExcerpt ? prdExcerpt.slice(0, 1500) : undefined,
                    fileList: existingPaths.slice(0, 5000),
                    projectName: project?.name || spec.appName,
                });
            }
            const { files, dropped } = await runStepPass(jobType, system, userPrompt, STEP_TITLE[step.key]);
            if (signal.aborted)
                break;
            if (dropped > 0)
                state.warnings.push(`${STEP_TITLE[step.key]}: ${dropped} file tidak valid dilewati`);
            mergeFiles(runtime, step.key, profile.ownership, files);
            step.fileCount = files.length;
            step.status = 'done';
            state.fileCount = runtime.files.size;
            state.updatedAt = nowMs();
        }
        if (signal.aborted || controllers.get(projectId) !== ctrl) {
            state.status = 'cancelled';
            state.currentStep = 'Dibatalkan';
            state.updatedAt = nowMs();
            return;
        }
        validateFiles(runtime, profile, spec);
        const compiled = [...runtime.files.entries()].map(([filePath, content]) => ({
            path: filePath,
            content,
        }));
        const nextBuilderVersion = stepSet.has('client') || (state.builderVersion ?? 1) >= 2 ? 2 : 1;
        const jobId = crypto.randomUUID();
        const payload = {
            preset: presetId,
            builderVersion: nextBuilderVersion,
            spec,
            steps: state.steps,
            files: compiled,
            conflicts: [...new Set(state.conflicts)],
            warnings: [...new Set(state.warnings)],
            fileCount: compiled.length,
        };
        db.insert(aiJobs)
            .values({
            id: jobId,
            projectId,
            jobType: 'build_app',
            status: 'completed',
            streamBuffer: '',
            resultJson: JSON.stringify(payload),
            promptTokens,
            completionTokens,
            modelUsed: 'app-builder',
            createdAt: nowMs(),
            updatedAt: nowMs(),
        })
            .run();
        state.jobId = jobId;
        state.builderVersion = nextBuilderVersion;
        state.conflicts = payload.conflicts;
        state.warnings = payload.warnings;
        state.status = 'completed';
        state.currentStep = `Selesai — ${compiled.length} file`;
        state.updatedAt = nowMs();
    }
    catch (err) {
        const running = state.steps.find((s) => s.status === 'running');
        if (running) {
            running.status = 'failed';
            running.error = String(err?.message || err).slice(0, 400);
        }
        state.status = signal.aborted ? 'cancelled' : 'failed';
        state.error = signal.aborted ? 'Dibatalkan' : String(err?.message || err).slice(0, 600);
        state.currentStep = state.status === 'cancelled' ? 'Dibatalkan' : 'Gagal';
        state.updatedAt = nowMs();
    }
    finally {
        if (controllers.get(projectId) === ctrl)
            controllers.delete(projectId);
    }
}

import { PLATFORMS, STACKS, STYLE_PRESETS } from '../../shared/constants.js';
import { APP_PRESETS, FULLSTACK_ARCHITECTURE_OPTIONS, FULLSTACK_AUTH_OPTIONS, FULLSTACK_BACKEND_OPTIONS, FULLSTACK_DB_OPTIONS, FULLSTACK_FEATURE_OPTIONS, FULLSTACK_FRONTEND_OPTIONS, FULLSTACK_ORM_OPTIONS, POLYGLOT_QUICK_SHORTCUTS, mapFrontendToTargetStack, presetToFullstackConfig, resolveBestPresetId, } from '../../shared/appPresets.js';
import { FONT_PAIRINGS } from '../../shared/fonts.js';
import { extractJson } from '../services/aiPrompts.js';
function reqStr(args, key) {
    const val = typeof args[key] === 'string' ? args[key].trim() : '';
    if (!val)
        throw new Error(`Parameter "${key}" wajib diisi.`);
    return val;
}
function optStr(args, key) {
    return typeof args[key] === 'string' ? args[key].trim() : undefined;
}
function safeParseJson(raw, fallback) {
    if (!raw?.trim())
        return fallback;
    try {
        return JSON.parse(raw);
    }
    catch {
        return fallback;
    }
}
function normalizeSlug(raw) {
    return raw
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9-]+/g, '-')
        .replace(/^-+|-+$/g, '');
}
function isPlainObject(v) {
    return Boolean(v && typeof v === 'object' && !Array.isArray(v));
}
function parseAiResultJson(raw) {
    if (!raw?.trim())
        return {};
    const parsed = extractJson(raw);
    if (!isPlainObject(parsed))
        throw new Error('Output AI bukan objek JSON yang valid.');
    return parsed;
}
function workspaceLink(client, projectId) {
    return client.baseUrl ? `${client.baseUrl}/project/${projectId}` : `/project/${projectId}`;
}
function resolveFullstackPayload(raw) {
    const basePreset = typeof raw?.presetId === 'string' && APP_PRESETS.some((p) => p.id === raw.presetId)
        ? raw.presetId
        : 'react-hono-pg';
    const base = presetToFullstackConfig(basePreset);
    const merged = {
        mode: raw?.mode === 'preset' ? 'preset' : 'custom',
        presetId: basePreset,
        architecture: raw?.architecture === 'decoupled' || raw?.architecture === 'monolith-mvc' || raw?.architecture === 'baas'
            ? raw.architecture
            : base.architecture,
        frontend: typeof raw?.frontend === 'string' && raw.frontend.trim() ? raw.frontend.trim() : base.frontend,
        backend: typeof raw?.backend === 'string' && raw.backend.trim() ? raw.backend.trim() : base.backend,
        database: typeof raw?.database === 'string' && raw.database.trim() ? raw.database.trim() : base.database,
        orm: typeof raw?.orm === 'string' && raw.orm.trim() ? raw.orm.trim() : base.orm,
        authStrategy: raw?.authStrategy === 'session' ||
            raw?.authStrategy === 'jwt' ||
            raw?.authStrategy === 'supabase' ||
            raw?.authStrategy === 'custom'
            ? raw.authStrategy
            : base.authStrategy,
        authLabel: typeof raw?.authLabel === 'string' && raw.authLabel.trim()
            ? raw.authLabel.trim()
            : raw?.authStrategy && raw.authStrategy !== base.authStrategy
                ? FULLSTACK_AUTH_OPTIONS.find((a) => a.strategy === raw.authStrategy)?.label || base.authLabel
                : base.authLabel,
        features: Array.isArray(raw?.features)
            ? raw.features.filter((f) => typeof f === 'string' && Boolean(f.trim()))
            : base.features,
    };
    merged.presetId = resolveBestPresetId(merged);
    return merged;
}
function formatStackContextLines(args) {
    const projectType = args.projectType === 'fullstack' ? 'fullstack' : 'uiux';
    const platform = optStr(args, 'platform') || 'responsive';
    const stylePreset = optStr(args, 'stylePreset') || 'clean-saas';
    const platformName = PLATFORMS.find((p) => p.id === platform)?.name || platform;
    const styleName = STYLE_PRESETS.find((s) => s.id === stylePreset)?.name || stylePreset;
    if (projectType !== 'fullstack') {
        const stack = (optStr(args, 'targetStack') || 'html');
        const stackName = STACKS.find((s) => s.id === stack)?.name || stack;
        return {
            projectType,
            platform,
            targetStack: stack,
            contextLines: `Tipe Project: Desain UI/UX\nPlatform: ${platformName}\nTech Stack UI/Export: ${stackName}\nGaya Visual: ${styleName}`,
        };
    }
    const fsConfig = resolveFullstackPayload(isPlainObject(args.appConfig) ? args.appConfig : undefined);
    const targetStack = mapFrontendToTargetStack(fsConfig.frontend);
    return {
        projectType,
        platform,
        targetStack,
        contextLines: [
            'Tipe Project: Aplikasi Full-Stack (UI/UX + Database + Backend API + Auth)',
            `Arsitektur: ${fsConfig.architecture}`,
            `Platform: ${platformName}`,
            `Frontend Framework: ${fsConfig.frontend}`,
            `Backend / API Framework: ${fsConfig.backend}`,
            `Database & ORM: ${fsConfig.database} (${fsConfig.orm})`,
            `Strategi Autentikasi: ${fsConfig.authLabel}`,
            `Fitur Teknis Wajib: ${fsConfig.features.join(', ') || 'CRUD & Validasi Input'}`,
            `Gaya Visual: ${styleName}`,
        ].join('\n'),
    };
}
async function startAndWaitAiJob(client, payload, timeoutMs = 180_000) {
    const started = await client.request('POST', '/api/ai/start', payload);
    const job = await client.waitForAiJob(started.jobId, timeoutMs);
    if (job.status !== 'completed') {
        throw new Error(job.errorMessage || `AI job ${payload.jobType} berakhir dengan status: ${job.status}`);
    }
    return job;
}
export const MCP_TOOLS = [
    // ---- 0. Catalog & System ----
    {
        name: 'kf_get_catalogs',
        description: 'Mengambil seluruh katalog pilihan resmi Kodingin persis seperti UI Setup Wizard & Fullstack Picker: projectTypes (uiux/fullstack), platforms, uiTargetStacks, stylePresets, fontPairings, dan pilihan stack independen per layer (architecture, frontend, backend, database, orm, auth, features, quickShortcuts, presets). Wajib dipanggil sebelum membantu user memilih stack.',
        inputSchema: { type: 'object', properties: {} },
        handler: async () => ({
            projectTypes: [
                { id: 'uiux', label: 'Hanya UI/UX Prototype (Kanvas, Design Tokens, Preview & ZIP Prototype)' },
                { id: 'fullstack', label: 'Full-Stack Application Builder (UI/UX + Database + Backend API + Frontend + Infra)' },
            ],
            platforms: PLATFORMS,
            uiTargetStacks: STACKS,
            stylePresets: STYLE_PRESETS,
            fontPairings: FONT_PAIRINGS,
            fullstack: {
                architectures: FULLSTACK_ARCHITECTURE_OPTIONS,
                frontends: FULLSTACK_FRONTEND_OPTIONS,
                backends: FULLSTACK_BACKEND_OPTIONS,
                databases: FULLSTACK_DB_OPTIONS,
                orms: FULLSTACK_ORM_OPTIONS,
                authOptions: FULLSTACK_AUTH_OPTIONS,
                features: FULLSTACK_FEATURE_OPTIONS,
                quickShortcuts: POLYGLOT_QUICK_SHORTCUTS,
                presets: APP_PRESETS.map(({ id, name, frontend, backend, database, orm, auth }) => ({
                    id,
                    name,
                    frontend,
                    backend,
                    database,
                    orm,
                    auth,
                })),
            },
        }),
    },
    {
        name: 'kf_get_system_status',
        description: 'Mengecek kesehatan server Kodingin, kesiapan AI Router (apakah Base URL & model role sudah dikonfigurasi tanpa membuka API key), serta ringkasan jumlah project, screen, dan skill aktif.',
        inputSchema: { type: 'object', properties: {} },
        handler: async (client) => {
            const [health, router] = await Promise.all([
                client.request('GET', '/api/health'),
                client.request('GET', '/api/settings/router'),
            ]);
            return {
                webAppUrl: client.baseUrl || '(same-origin server)',
                health,
                aiRouter: {
                    hasApiKey: Boolean(router.hasApiKey),
                    baseUrl: router.baseUrl,
                    architectModel: router.architectModel,
                    designerModel: router.designerModel,
                    patcherModel: router.patcherModel,
                    compilerModel: router.compilerModel,
                    fallbackModel: router.fallbackModel,
                    visionModel: router.visionModel,
                    maxTokens: router.maxTokens,
                    temperature: router.temperature,
                },
            };
        },
    },
    // ---- 1. PRD Wizard Flow ----
    {
        name: 'kf_generate_prd_questions',
        description: 'Langkah Wizard #1→#2: Menghasilkan 5–10 pertanyaan klarifikasi dari ide produk & stack terpilih (mode uiux atau fullstack) untuk diajukan ke user sebelum menyusun PRD.',
        inputSchema: {
            type: 'object',
            properties: {
                name: { type: 'string', description: 'Nama produk/aplikasi' },
                idea: { type: 'string', description: 'Ide awal atau deskripsi kebutuhan produk' },
                projectType: { type: 'string', enum: ['uiux', 'fullstack'] },
                platform: { type: 'string', enum: ['web', 'mobile', 'desktop', 'responsive'] },
                targetStack: { type: 'string', enum: ['html', 'react', 'vue', 'svelte'], description: 'Untuk mode uiux' },
                stylePreset: { type: 'string', description: 'ID preset gaya visual dari kf_get_catalogs' },
                appConfig: {
                    type: 'object',
                    description: 'Untuk mode fullstack: { architecture, frontend, backend, database, orm, authStrategy, authLabel, features }',
                },
            },
            required: ['idea'],
        },
        handler: async (client, args) => {
            const name = optStr(args, 'name') || '(tanpa nama)';
            const idea = reqStr(args, 'idea');
            const { contextLines } = formatStackContextLines(args);
            const job = await startAndWaitAiJob(client, {
                jobType: 'prd_questions',
                input: {
                    initialContext: `Produk: ${name}\n${contextLines}\nIde: ${idea}`,
                },
            });
            const parsed = parseAiResultJson(job.resultJson);
            return {
                jobId: job.id,
                modelUsed: job.modelUsed,
                questions: parsed.questions || [],
            };
        },
    },
    {
        name: 'kf_generate_prd',
        description: 'Langkah Wizard #2→#3: Membuat dokumen PRD Markdown lengkap berdasarkan jawaban kuesioner (atau ringkasan kebutuhan), platform, dan stack terpilih.',
        inputSchema: {
            type: 'object',
            properties: {
                name: { type: 'string' },
                projectType: { type: 'string', enum: ['uiux', 'fullstack'] },
                platform: { type: 'string', enum: ['web', 'mobile', 'desktop', 'responsive'] },
                targetStack: { type: 'string', enum: ['html', 'react', 'vue', 'svelte'] },
                stylePreset: { type: 'string' },
                appConfig: { type: 'object', description: 'Konfigurasi stack full-stack terpilih (jika mode fullstack)' },
                answers: {
                    description: 'Bisa string Q&A / brief atau array [{ question, answer }] dari hasil kuesioner user',
                    oneOf: [{ type: 'string' }, { type: 'array', items: { type: 'object' } }],
                },
            },
            required: ['answers'],
        },
        handler: async (client, args) => {
            const name = optStr(args, 'name') || '(tanpa nama)';
            const { contextLines, platform, targetStack } = formatStackContextLines(args);
            let answersText = '';
            if (typeof args.answers === 'string') {
                answersText = args.answers.trim();
            }
            else if (Array.isArray(args.answers)) {
                answersText = args.answers
                    .filter((item) => isPlainObject(item))
                    .map((o) => `Q: ${String(o.question || '')}\nA: ${String(o.answer || '(tidak dijawab)')}`)
                    .join('\n\n');
            }
            if (!answersText)
                throw new Error('Parameter "answers" tidak boleh kosong.');
            const job = await startAndWaitAiJob(client, {
                jobType: 'prd_generate',
                input: {
                    answers: `Produk: ${name}\n${contextLines}\n\n${answersText}`,
                    platform,
                    stack: targetStack,
                },
            });
            const parsed = parseAiResultJson(job.resultJson);
            return {
                jobId: job.id,
                modelUsed: job.modelUsed,
                prdMarkdown: parsed.prd_markdown || '',
                suggestedStylePreset: parsed.style_preset,
                suggestedPrimaryColor: parsed.primary_color,
            };
        },
    },
    // ---- 2. Project Lifecycle ----
    {
        name: 'kf_list_projects',
        description: 'Menampilkan daftar semua project yang tersimpan di Kodingin lengkap dengan link Workspace web.',
        inputSchema: { type: 'object', properties: {} },
        handler: async (client) => {
            const rows = await client.request('GET', '/api/projects');
            return {
                count: rows.length,
                projects: rows.map((p) => ({
                    id: p.id,
                    name: p.name,
                    description: p.description,
                    projectType: p.projectType,
                    platform: p.platform,
                    targetStack: p.targetStack,
                    stylePreset: p.stylePreset,
                    appStackPreset: p.appStackPreset,
                    updatedAt: p.updatedAt,
                    workspaceUrl: workspaceLink(client, String(p.id)),
                })),
            };
        },
    },
    {
        name: 'kf_create_project',
        description: 'Membuat project baru di Kodingin (mode uiux atau fullstack) lengkap dengan stack pilihan, PRD, brand color & font pairing. Project langsung muncul di Dashboard & Workspace aplikasi web.',
        inputSchema: {
            type: 'object',
            properties: {
                name: { type: 'string', description: 'Nama project' },
                description: { type: 'string', description: 'Deskripsi singkat tujuan project' },
                projectType: { type: 'string', enum: ['uiux', 'fullstack'], description: 'Default: uiux' },
                platform: { type: 'string', enum: ['web', 'mobile', 'desktop', 'responsive'], description: 'Default: responsive' },
                targetStack: { type: 'string', enum: ['html', 'react', 'vue', 'svelte'], description: 'Stack UI kanvas (otomatis dipetakan dari frontend jika fullstack)' },
                stylePreset: { type: 'string', description: 'Default: clean-saas' },
                prdMarkdown: { type: 'string', description: 'Dokumen PRD dalam Markdown' },
                brandColor: { type: 'string', description: 'Warna utama hex, mis. #4f46e5' },
                fontPairId: { type: 'string', description: 'ID pasangan font dari kf_get_catalogs (default: jakarta-inter)' },
                designTokens: { type: 'object', description: 'Override CSS design tokens custom (key-value)' },
                appConfig: {
                    type: 'object',
                    description: 'Konfigurasi stack fullstack per layer: { architecture, frontend, backend, database, orm, authStrategy, authLabel, features }',
                },
            },
            required: ['name'],
        },
        handler: async (client, args) => {
            const name = reqStr(args, 'name');
            const projectType = args.projectType === 'fullstack' ? 'fullstack' : 'uiux';
            const platform = optStr(args, 'platform') || 'responsive';
            const stylePreset = optStr(args, 'stylePreset') || 'clean-saas';
            const fsConfig = projectType === 'fullstack'
                ? resolveFullstackPayload(isPlainObject(args.appConfig) ? args.appConfig : undefined)
                : undefined;
            const targetStack = projectType === 'fullstack' && fsConfig
                ? mapFrontendToTargetStack(fsConfig.frontend)
                : (optStr(args, 'targetStack') || 'html');
            const fontId = optStr(args, 'fontPairId') || FONT_PAIRINGS[0].id;
            const fontPair = FONT_PAIRINGS.find((f) => f.id === fontId) || FONT_PAIRINGS[0];
            const tokensObj = {
                '--color-primary': optStr(args, 'brandColor') || '#4f46e5',
                '--font-pair': fontPair.id,
                '--font-heading': fontPair.heading,
                '--font-body': fontPair.body,
                ...(isPlainObject(args.designTokens)
                    ? args.designTokens
                    : {}),
            };
            const res = await client.request('POST', '/api/projects', {
                name,
                description: optStr(args, 'description') || '',
                platform,
                targetStack,
                stylePreset,
                prdMarkdown: optStr(args, 'prdMarkdown') || '',
                designTokensJson: JSON.stringify(tokensObj),
                projectType,
                appStackPreset: fsConfig?.presetId || 'react-hono-pg',
                appConfigJson: fsConfig ? JSON.stringify(fsConfig) : '{}',
            });
            return {
                ok: true,
                projectId: res.id,
                projectType,
                platform,
                targetStack,
                ...(fsConfig ? { appConfig: fsConfig } : {}),
                workspaceUrl: workspaceLink(client, res.id),
            };
        },
    },
    {
        name: 'kf_get_project',
        description: 'Mengambil detail lengkap sebuah project beserta sitemap, design tokens, konfigurasi full-stack, app spec, dan ringkasan seluruh screen di Kanvas.',
        inputSchema: {
            type: 'object',
            properties: { projectId: { type: 'string' } },
            required: ['projectId'],
        },
        handler: async (client, args) => {
            const projectId = reqStr(args, 'projectId');
            const [project, screens] = await Promise.all([
                client.request('GET', `/api/projects/${encodeURIComponent(projectId)}`),
                client.request('GET', `/api/projects/${encodeURIComponent(projectId)}/screens`),
            ]);
            return {
                ...project,
                sitemap: safeParseJson(project.sitemapJson, []),
                designTokens: safeParseJson(project.designTokensJson, {}),
                appConfig: safeParseJson(project.appConfigJson, {}),
                appSpec: safeParseJson(project.appSpecJson, null),
                disabledSkillIds: safeParseJson(project.disabledSkillIdsJson, []),
                workspaceUrl: workspaceLink(client, projectId),
                screens: screens.map((s) => ({
                    id: s.id,
                    slug: s.slug,
                    title: s.title,
                    description: s.description,
                    orderIndex: s.orderIndex,
                    hasHtml: Boolean(typeof s.htmlContent === 'string' && s.htmlContent.trim()),
                    htmlLength: typeof s.htmlContent === 'string' ? s.htmlContent.length : 0,
                    statesCount: (() => {
                        const parsed = safeParseJson(s.statesJson, {});
                        return isPlainObject(parsed) ? Object.keys(parsed).length : 0;
                    })(),
                    lintIssuesCount: (() => {
                        const parsed = safeParseJson(s.lintReportJson, []);
                        return Array.isArray(parsed) ? parsed.length : 0;
                    })(),
                })),
            };
        },
    },
    {
        name: 'kf_update_project',
        description: 'Memperbarui metadata, PRD, mode project (uiux/fullstack), platform, targetStack, stylePreset, designTokens, sharedLayout, atau disabledSkillIds project.',
        inputSchema: {
            type: 'object',
            properties: {
                projectId: { type: 'string' },
                name: { type: 'string' },
                description: { type: 'string' },
                projectType: { type: 'string', enum: ['uiux', 'fullstack'] },
                platform: { type: 'string', enum: ['web', 'mobile', 'desktop', 'responsive'] },
                targetStack: { type: 'string', enum: ['html', 'react', 'vue', 'svelte'] },
                stylePreset: { type: 'string' },
                prdMarkdown: { type: 'string' },
                sharedLayout: { type: 'string' },
                designTokens: { type: 'object' },
                sitemap: { type: 'array', items: { type: 'object' } },
                disabledSkillIds: { type: 'array', items: { type: 'string' } },
                appConfig: { type: 'object' },
            },
            required: ['projectId'],
        },
        handler: async (client, args) => {
            const projectId = reqStr(args, 'projectId');
            const body = {};
            for (const k of ['name', 'description', 'projectType', 'platform', 'targetStack', 'stylePreset', 'prdMarkdown', 'sharedLayout']) {
                if (args[k] !== undefined)
                    body[k] = args[k];
            }
            if (isPlainObject(args.designTokens))
                body.designTokensJson = JSON.stringify(args.designTokens);
            if (Array.isArray(args.sitemap))
                body.sitemapJson = JSON.stringify(args.sitemap);
            if (Array.isArray(args.disabledSkillIds))
                body.disabledSkillIdsJson = JSON.stringify(args.disabledSkillIds);
            if (isPlainObject(args.appConfig)) {
                const existing = await client.request('GET', `/api/projects/${encodeURIComponent(projectId)}`);
                const rawPrev = safeParseJson(existing.appConfigJson, {});
                const prevCfg = isPlainObject(rawPrev) ? rawPrev : {};
                const reqCfg = args.appConfig;
                const mergedInput = { ...prevCfg, ...reqCfg };
                if (reqCfg.authStrategy && !reqCfg.authLabel && reqCfg.authStrategy !== prevCfg.authStrategy) {
                    const authOpt = FULLSTACK_AUTH_OPTIONS.find((a) => a.strategy === reqCfg.authStrategy);
                    if (authOpt)
                        mergedInput.authLabel = authOpt.label;
                }
                const cfg = resolveFullstackPayload(mergedInput);
                body.appConfigJson = JSON.stringify(cfg);
                body.appStackPreset = cfg.presetId;
                if (args.targetStack === undefined && typeof reqCfg.frontend === 'string' && reqCfg.frontend.trim()) {
                    body.targetStack = mapFrontendToTargetStack(cfg.frontend);
                }
            }
            await client.request('PUT', `/api/projects/${encodeURIComponent(projectId)}`, body);
            return { ok: true, projectId, workspaceUrl: workspaceLink(client, projectId) };
        },
    },
    {
        name: 'kf_duplicate_project',
        description: 'Menduplikasi sebuah project beserta seluruh screens, tokens, assets, PRD, dan app spec-nya.',
        inputSchema: { type: 'object', properties: { projectId: { type: 'string' } }, required: ['projectId'] },
        handler: async (client, args) => {
            const projectId = reqStr(args, 'projectId');
            const res = await client.request('POST', `/api/projects/${encodeURIComponent(projectId)}/duplicate`);
            return { ok: true, newProjectId: res.id, workspaceUrl: workspaceLink(client, res.id) };
        },
    },
    {
        name: 'kf_delete_project',
        description: 'Menghapus project secara permanen beserta screens dan file asetnya.',
        inputSchema: { type: 'object', properties: { projectId: { type: 'string' } }, required: ['projectId'] },
        handler: async (client, args) => {
            const projectId = reqStr(args, 'projectId');
            return await client.request('DELETE', `/api/projects/${encodeURIComponent(projectId)}`);
        },
    },
    // ---- 3. Sitemap Planning & Canvas Screen Design ----
    {
        name: 'kf_extract_sitemap',
        description: 'Langkah Wizard #4 (Plan): Mengekstrak daftar halaman (sitemap) dan shared layout shell dari PRD project, lalu menyimpannya ke project. Opsional langsung membuat row screen kosong agar siap di-design.',
        inputSchema: {
            type: 'object',
            properties: {
                projectId: { type: 'string' },
                createPlaceholderScreens: {
                    type: 'boolean',
                    description: 'Jika true, langsung membuat row screen di Kanvas untuk tiap item sitemap yang belum ada (default: true)',
                },
                fastMode: { type: 'boolean' },
            },
            required: ['projectId'],
        },
        handler: async (client, args) => {
            const projectId = reqStr(args, 'projectId');
            const job = await startAndWaitAiJob(client, {
                jobType: 'extract_plan',
                projectId,
                input: { fastMode: Boolean(args.fastMode) },
            });
            const parsed = parseAiResultJson(job.resultJson);
            const seenSlugs = new Set();
            const items = (Array.isArray(parsed.screens) ? parsed.screens : [])
                .map((s) => ({
                ...s,
                slug: typeof s?.slug === 'string' ? normalizeSlug(s.slug) : '',
                title: typeof s?.title === 'string' ? s.title.trim() : '',
            }))
                .filter((s) => {
                if (!s.slug || !s.title || seenSlugs.has(s.slug))
                    return false;
                seenSlugs.add(s.slug);
                return true;
            });
            if (!items.length)
                throw new Error('AI tidak menghasilkan daftar halaman di sitemap.');
            const updateBody = { sitemapJson: JSON.stringify(items) };
            if (typeof parsed.shared_layout === 'string' && parsed.shared_layout.trim()) {
                updateBody.sharedLayout = parsed.shared_layout;
            }
            await client.request('PUT', `/api/projects/${encodeURIComponent(projectId)}`, updateBody);
            const created = [];
            if (args.createPlaceholderScreens !== false) {
                const existing = await client.request('GET', `/api/projects/${encodeURIComponent(projectId)}/screens`);
                const have = new Set(existing.map((s) => normalizeSlug(s.slug)));
                for (const item of items) {
                    if (have.has(item.slug))
                        continue;
                    have.add(item.slug);
                    const res = await client.request('POST', `/api/projects/${encodeURIComponent(projectId)}/screens`, {
                        slug: item.slug,
                        title: item.title,
                        description: item.description || '',
                        htmlContent: '',
                    });
                    created.push({ id: res.id, slug: res.slug, title: item.title });
                }
            }
            return {
                ok: true,
                ...(typeof updateBody.sharedLayout === 'string' ? { sharedLayout: updateBody.sharedLayout } : {}),
                sitemap: items,
                createdScreens: created,
                workspaceUrl: workspaceLink(client, projectId),
            };
        },
    },
    {
        name: 'kf_plan_additional_screens',
        description: 'Sama seperti fitur "Tambah Screen dengan AI" di Workspace: merencanakan screen tambahan konsisten dengan screen yang sudah ada, memasukkannya ke Kanvas & sitemap, dan opsional langsung mendesainnya lewat batch runner.',
        inputSchema: {
            type: 'object',
            properties: {
                projectId: { type: 'string' },
                prompt: { type: 'string', description: 'Deskripsi halaman tambahan yang diinginkan' },
                requestedCount: { type: 'number', description: 'Opsional jumlah screen (1–10)' },
                autoDesign: { type: 'boolean', description: 'Jika true, langsung jalankan batch AI untuk mendesain HTML screen baru (default: true)' },
                waitForDesign: { type: 'boolean', description: 'Jika true & autoDesign=true, tunggu sampai desain HTML selesai (default: true)' },
                fastMode: { type: 'boolean' },
            },
            required: ['projectId', 'prompt'],
        },
        handler: async (client, args) => {
            const projectId = reqStr(args, 'projectId');
            const prompt = reqStr(args, 'prompt');
            const job = await startAndWaitAiJob(client, {
                jobType: 'plan_screens',
                projectId,
                input: {
                    prompt,
                    ...(typeof args.requestedCount === 'number' ? { requestedCount: args.requestedCount } : {}),
                },
            });
            const autoStartBatch = args.autoDesign !== false;
            const applied = await client.request('POST', '/api/ai/apply-screen-plan', {
                projectId,
                jobId: job.id,
                autoStartBatch,
                fastMode: Boolean(args.fastMode),
            });
            let batch = null;
            if (autoStartBatch && applied.batchStarted && args.waitForDesign !== false) {
                batch = await client.waitForBatch(projectId);
            }
            return { ...applied, ...(batch ? { batch } : {}), workspaceUrl: workspaceLink(client, projectId) };
        },
    },
    {
        name: 'kf_generate_screen',
        description: 'Mendesain satu screen Kanvas by slug (menggunakan seluruh 61 Skills aktif + Stack tag + Design Tokens + Project DNA) dan langsung menyimpannya ke Kanvas agar bisa dilihat di aplikasi web.',
        inputSchema: {
            type: 'object',
            properties: {
                projectId: { type: 'string' },
                slug: { type: 'string', description: 'Slug screen dari sitemap/kanvas' },
                title: { type: 'string', description: 'Judul screen (jika belum ada di sitemap)' },
                notes: { type: 'string', description: 'Instruksi/catatan tambahan khusus halaman ini' },
                fastMode: { type: 'boolean' },
            },
            required: ['projectId', 'slug'],
        },
        handler: async (client, args) => {
            const projectId = reqStr(args, 'projectId');
            const slug = normalizeSlug(reqStr(args, 'slug'));
            if (!slug)
                throw new Error('Parameter "slug" tidak valid.');
            const project = await client.request('GET', `/api/projects/${encodeURIComponent(projectId)}`);
            const rawSitemap = safeParseJson(project.sitemapJson, []);
            const sitemap = Array.isArray(rawSitemap)
                ? rawSitemap
                : [];
            if (!sitemap.some((p) => p?.slug === slug)) {
                sitemap.push({ slug, title: optStr(args, 'title') || slug, description: optStr(args, 'notes') || '' });
                await client.request('PUT', `/api/projects/${encodeURIComponent(projectId)}`, { sitemapJson: JSON.stringify(sitemap) });
            }
            const job = await startAndWaitAiJob(client, {
                jobType: 'generate_screen',
                projectId,
                input: { slug, plan: sitemap, notes: optStr(args, 'notes') || '', fastMode: Boolean(args.fastMode) },
            });
            const htmlContent = (job.resultJson || '').trim();
            if (!htmlContent) {
                throw new Error('AI mengembalikan HTML kosong.');
            }
            const existingScreens = await client.request('GET', `/api/projects/${encodeURIComponent(projectId)}/screens`);
            const match = existingScreens.find((s) => s.slug === slug);
            let screenId = match?.id;
            if (match) {
                await client.request('PUT', `/api/projects/${encodeURIComponent(projectId)}/screens/${encodeURIComponent(match.id)}`, {
                    htmlContent,
                    snapshotLabel: 'AI MCP regenerate',
                });
            }
            else {
                const planItem = sitemap.find((p) => p.slug === slug);
                const created = await client.request('POST', `/api/projects/${encodeURIComponent(projectId)}/screens`, {
                    slug,
                    title: planItem?.title || optStr(args, 'title') || slug,
                    description: planItem?.description || optStr(args, 'notes') || '',
                    htmlContent,
                });
                screenId = created.id;
            }
            return {
                ok: true,
                projectId,
                screenId,
                slug,
                htmlLength: htmlContent.length,
                workspaceUrl: workspaceLink(client, projectId),
            };
        },
    },
    {
        name: 'kf_batch_design_screens',
        description: 'Menjalankan batch generator server-side untuk mendesain seluruh screen yang masih kosong di project secara paralel (DNA-first + paralel stage).',
        inputSchema: {
            type: 'object',
            properties: {
                projectId: { type: 'string' },
                concurrency: { type: 'number', description: 'Default sesuai server' },
                fastMode: { type: 'boolean' },
                waitForCompletion: { type: 'boolean', description: 'Tunggu sampai batch selesai (default: true)' },
            },
            required: ['projectId'],
        },
        handler: async (client, args) => {
            const projectId = reqStr(args, 'projectId');
            const started = await client.request('POST', `/api/ai/batch/${encodeURIComponent(projectId)}/start`, {
                fastMode: Boolean(args.fastMode),
                ...(typeof args.concurrency === 'number' ? { concurrency: args.concurrency } : {}),
            });
            if (args.waitForCompletion !== false) {
                return await client.waitForBatch(projectId);
            }
            return started;
        },
    },
    {
        name: 'kf_list_screens',
        description: 'Melihat daftar screen dalam project beserta status HTML, jumlah states, dan lint issues.',
        inputSchema: { type: 'object', properties: { projectId: { type: 'string' } }, required: ['projectId'] },
        handler: async (client, args) => {
            const projectId = reqStr(args, 'projectId');
            const rows = await client.request('GET', `/api/projects/${encodeURIComponent(projectId)}/screens`);
            return rows.map((s) => ({
                id: s.id,
                slug: s.slug,
                title: s.title,
                description: s.description,
                orderIndex: s.orderIndex,
                hasHtml: Boolean(typeof s.htmlContent === 'string' && s.htmlContent.trim()),
                htmlLength: typeof s.htmlContent === 'string' ? s.htmlContent.length : 0,
                states: (() => {
                    const parsed = safeParseJson(s.statesJson, {});
                    return isPlainObject(parsed) ? Object.keys(parsed) : [];
                })(),
                lintIssues: (() => {
                    const parsed = safeParseJson(s.lintReportJson, []);
                    return Array.isArray(parsed) ? parsed : [];
                })(),
            }));
        },
    },
    {
        name: 'kf_get_screen',
        description: 'Mengambil HTML lengkap, states, lintReport, dan riwayat chat panel suatu screen.',
        inputSchema: {
            type: 'object',
            properties: { projectId: { type: 'string' }, screenId: { type: 'string' } },
            required: ['projectId', 'screenId'],
        },
        handler: async (client, args) => {
            const projectId = reqStr(args, 'projectId');
            const screenId = reqStr(args, 'screenId');
            const [screen, messages] = await Promise.all([
                client.request('GET', `/api/projects/${encodeURIComponent(projectId)}/screens/${encodeURIComponent(screenId)}`),
                client.request('GET', `/api/projects/${encodeURIComponent(projectId)}/screens/${encodeURIComponent(screenId)}/messages`),
            ]);
            return {
                ...screen,
                states: safeParseJson(screen.statesJson, {}),
                lintReport: safeParseJson(screen.lintReportJson, []),
                messages,
            };
        },
    },
    {
        name: 'kf_update_screen',
        description: 'Mengedit judul, deskripsi, atau HTML screen secara langsung dengan pembuatan snapshot versi otomatis.',
        inputSchema: {
            type: 'object',
            properties: {
                projectId: { type: 'string' },
                screenId: { type: 'string' },
                title: { type: 'string' },
                description: { type: 'string' },
                htmlContent: { type: 'string' },
                snapshotLabel: { type: 'string' },
            },
            required: ['projectId', 'screenId'],
        },
        handler: async (client, args) => {
            const projectId = reqStr(args, 'projectId');
            const screenId = reqStr(args, 'screenId');
            const body = { snapshotLabel: optStr(args, 'snapshotLabel') || 'MCP manual update' };
            if (args.title !== undefined)
                body.title = args.title;
            if (args.description !== undefined)
                body.description = args.description;
            if (args.htmlContent !== undefined)
                body.htmlContent = args.htmlContent;
            return await client.request('PUT', `/api/projects/${encodeURIComponent(projectId)}/screens/${encodeURIComponent(screenId)}`, body);
        },
    },
    // ---- 4. Iteration, Comments, Autofix, States & Snapshots ----
    {
        name: 'kf_chat_edit_screen',
        description: 'Sama seperti AI Chat Panel di Canvas: mengirim instruksi edit UI/UX atau permintaan screen baru ke AI, langsung menerapkan patch/HTML + membuat snapshot & menyimpan chat log agar terlihat di UI.',
        inputSchema: {
            type: 'object',
            properties: {
                projectId: { type: 'string' },
                screenId: { type: 'string' },
                instruction: { type: 'string', description: 'Instruksi perubahan tampilan atau permintaan screen baru' },
                fastMode: { type: 'boolean' },
            },
            required: ['projectId', 'screenId', 'instruction'],
        },
        handler: async (client, args) => {
            const projectId = reqStr(args, 'projectId');
            const screenId = reqStr(args, 'screenId');
            const instruction = reqStr(args, 'instruction');
            const job = await startAndWaitAiJob(client, {
                jobType: 'chat_edit',
                projectId,
                screenId,
                input: { instruction, fastMode: Boolean(args.fastMode) },
            });
            return await client.request('POST', '/api/ai/apply-chat', {
                projectId,
                screenId,
                jobId: job.id,
                userPrompt: instruction,
                fastMode: Boolean(args.fastMode),
            });
        },
    },
    {
        name: 'kf_screen_comments',
        description: 'Mengelola pin komentar review pada elemen screen: "list" daftar pin, "add" tambah pin pada targetUid, atau "apply" jalankan AI Patcher pada komentar terbuka.',
        inputSchema: {
            type: 'object',
            properties: {
                action: { type: 'string', enum: ['list', 'add', 'apply'] },
                projectId: { type: 'string' },
                screenId: { type: 'string', description: 'Wajib untuk action add & apply' },
                targetUid: { type: 'string', description: 'Nilai data-uid elemen (wajib untuk add)' },
                instruction: { type: 'string', description: 'Instruksi revisi (wajib untuk add)' },
                applyGlobally: { type: 'boolean', description: 'Terapkan juga ke komponen shared (navbar/sidebar) di semua screen' },
                commentIds: { type: 'array', items: { type: 'string' }, description: 'Opsional filter ID komentar untuk action apply' },
            },
            required: ['action', 'projectId'],
        },
        handler: async (client, args) => {
            const action = reqStr(args, 'action');
            const projectId = reqStr(args, 'projectId');
            if (action === 'list') {
                return await client.request('GET', `/api/projects/${encodeURIComponent(projectId)}/comments`);
            }
            const screenId = reqStr(args, 'screenId');
            if (action === 'add') {
                return await client.request('POST', `/api/projects/${encodeURIComponent(projectId)}/comments`, {
                    screenId,
                    targetUid: reqStr(args, 'targetUid'),
                    instruction: reqStr(args, 'instruction'),
                    pinXPct: 50,
                    pinYPct: 50,
                    applyGlobally: Boolean(args.applyGlobally),
                });
            }
            if (action === 'apply') {
                const job = await startAndWaitAiJob(client, {
                    jobType: 'apply_comments',
                    projectId,
                    screenId,
                    input: { ...(Array.isArray(args.commentIds) ? { commentIds: args.commentIds } : {}) },
                });
                return await client.request('POST', '/api/ai/apply-patches', { screenId, jobId: job.id, snapshot: true });
            }
            throw new Error(`Action "${action}" tidak dikenal (gunakan list, add, atau apply).`);
        },
    },
    {
        name: 'kf_autofix_screen',
        description: 'Menjalankan AI Autofix untuk memperbaiki lint issue (overflow, gambar rusak, kontras, missing-uid) pada sebuah screen.',
        inputSchema: {
            type: 'object',
            properties: {
                projectId: { type: 'string' },
                screenId: { type: 'string' },
                issues: { type: 'array', items: { type: 'object' }, description: 'Opsional daftar issue custom; jika kosong pakai lintReportJson screen' },
            },
            required: ['projectId', 'screenId'],
        },
        handler: async (client, args) => {
            const projectId = reqStr(args, 'projectId');
            const screenId = reqStr(args, 'screenId');
            const job = await startAndWaitAiJob(client, {
                jobType: 'autofix',
                projectId,
                screenId,
                input: { ...(Array.isArray(args.issues) ? { issues: args.issues } : {}) },
            });
            return await client.request('POST', '/api/ai/apply-patches', { screenId, jobId: job.id, snapshot: true });
        },
    },
    {
        name: 'kf_generate_screen_state',
        description: 'Menambahkan state UI alternatif (mis. loading, empty, error, success, modal_open) pada suatu screen dan menyimpannya ke statesJson screen.',
        inputSchema: {
            type: 'object',
            properties: {
                projectId: { type: 'string' },
                screenId: { type: 'string' },
                stateName: { type: 'string', description: 'Contoh: loading, empty, error, success' },
                description: { type: 'string', description: 'Penjelasan perilaku visual state ini' },
            },
            required: ['projectId', 'screenId', 'stateName'],
        },
        handler: async (client, args) => {
            const projectId = reqStr(args, 'projectId');
            const screenId = reqStr(args, 'screenId');
            const stateName = reqStr(args, 'stateName');
            const screen = await client.request('GET', `/api/projects/${encodeURIComponent(projectId)}/screens/${encodeURIComponent(screenId)}`);
            const job = await startAndWaitAiJob(client, {
                jobType: 'generate_state',
                projectId,
                screenId,
                input: { stateName, description: optStr(args, 'description') || '' },
            });
            const rawStates = safeParseJson(screen.statesJson, {});
            const states = isPlainObject(rawStates) ? { ...rawStates } : {};
            const stateHtml = (job.resultJson || '').trim();
            if (!stateHtml)
                throw new Error('AI tidak menghasilkan HTML untuk state screen ini.');
            states[stateName] = stateHtml;
            await client.request('PUT', `/api/projects/${encodeURIComponent(projectId)}/screens/${encodeURIComponent(screenId)}`, {
                statesJson: JSON.stringify(states),
            });
            return { ok: true, stateName, statesCount: Object.keys(states).length };
        },
    },
    {
        name: 'kf_snapshots',
        description: 'Melihat riwayat snapshot versi sebuah screen ("list") atau melakukan rollback ("restore").',
        inputSchema: {
            type: 'object',
            properties: {
                action: { type: 'string', enum: ['list', 'restore'] },
                projectId: { type: 'string' },
                screenId: { type: 'string' },
                snapId: { type: 'string', description: 'Wajib untuk action restore' },
            },
            required: ['action', 'projectId', 'screenId'],
        },
        handler: async (client, args) => {
            const action = reqStr(args, 'action');
            const projectId = reqStr(args, 'projectId');
            const screenId = reqStr(args, 'screenId');
            if (action === 'list') {
                return await client.request('GET', `/api/projects/${encodeURIComponent(projectId)}/screens/${encodeURIComponent(screenId)}/snapshots`);
            }
            if (action === 'restore') {
                const snapId = reqStr(args, 'snapId');
                return await client.request('POST', `/api/projects/${encodeURIComponent(projectId)}/screens/${encodeURIComponent(screenId)}/snapshots/${encodeURIComponent(snapId)}/restore`);
            }
            throw new Error(`Action "${action}" tidak dikenal.`);
        },
    },
    // ---- 5. Full-Stack App Builder Studio ----
    {
        name: 'kf_set_fullstack_config',
        description: 'Langkah App Studio #1: Memilih / mengubah kombinasi teknologi Full-Stack per layer secara bebas (architecture, frontend, backend, database, orm, authStrategy, authLabel, features) pada project.',
        inputSchema: {
            type: 'object',
            properties: {
                projectId: { type: 'string' },
                architecture: { type: 'string', enum: ['decoupled', 'monolith-mvc', 'baas'] },
                frontend: { type: 'string', description: 'Contoh: React 19 + Vite 7 + Tailwind CSS 4, Next.js 15 App Router, Laravel Blade, dll.' },
                backend: { type: 'string', description: 'Contoh: PHP — Laravel 11/12, Go (Golang) — Gin Framework, Rust — Axum, Node.js — Hono 4, dll.' },
                database: { type: 'string', description: 'Contoh: PostgreSQL 16, MySQL 8, MariaDB 11, SQLite (WAL file-based), MongoDB 7, dll.' },
                orm: { type: 'string' },
                authStrategy: { type: 'string', enum: ['session', 'jwt', 'supabase', 'custom'] },
                authLabel: { type: 'string' },
                features: { type: 'array', items: { type: 'string' } },
                presetId: { type: 'string', description: 'Opsional shortcut preset ID dari kf_get_catalogs' },
            },
            required: ['projectId'],
        },
        handler: async (client, args) => {
            const projectId = reqStr(args, 'projectId');
            const existing = await client.request('GET', `/api/projects/${encodeURIComponent(projectId)}`);
            const rawPrev = safeParseJson(existing.appConfigJson, {});
            const prevCfg = isPlainObject(rawPrev) ? rawPrev : {};
            const reqPreset = optStr(args, 'presetId');
            const switchingPreset = Boolean(reqPreset && APP_PRESETS.some((p) => p.id === reqPreset) && reqPreset !== prevCfg.presetId);
            const seed = switchingPreset ? presetToFullstackConfig(reqPreset) : prevCfg;
            const mergedInput = { ...seed, ...args };
            if (args.authStrategy && !args.authLabel && args.authStrategy !== seed.authStrategy) {
                const authOpt = FULLSTACK_AUTH_OPTIONS.find((a) => a.strategy === args.authStrategy);
                if (authOpt)
                    mergedInput.authLabel = authOpt.label;
            }
            const nextCfg = resolveFullstackPayload(mergedInput);
            const targetStack = mapFrontendToTargetStack(nextCfg.frontend);
            await client.request('PUT', `/api/projects/${encodeURIComponent(projectId)}`, {
                projectType: 'fullstack',
                targetStack,
                appStackPreset: nextCfg.presetId,
                appConfigJson: JSON.stringify(nextCfg),
            });
            return { ok: true, projectId, targetStack, presetId: nextCfg.presetId, appConfig: nextCfg };
        },
    },
    {
        name: 'kf_extract_app_spec',
        description: 'Langkah App Studio #2: Mengekstrak spesifikasi aplikasi Full-Stack (entities database, REST endpoints, dan pages frontend) dari desain Kanvas & PRD serta stack yang dipilih.',
        inputSchema: {
            type: 'object',
            properties: { projectId: { type: 'string' } },
            required: ['projectId'],
        },
        handler: async (client, args) => {
            const projectId = reqStr(args, 'projectId');
            const job = await startAndWaitAiJob(client, {
                jobType: 'extract_app_spec',
                projectId,
                input: {},
            });
            const parsed = parseAiResultJson(job.resultJson);
            const saved = await client.request('PUT', `/api/app/${encodeURIComponent(projectId)}/spec`, {
                spec: parsed,
            });
            return { ok: true, spec: saved.spec };
        },
    },
    {
        name: 'kf_update_app_spec',
        description: 'Menyimpan atau memperbarui App Spec JSON (entities, endpoints, pages) secara langsung beserta normalisasi otomatis.',
        inputSchema: {
            type: 'object',
            properties: {
                projectId: { type: 'string' },
                spec: { type: 'object', description: 'Objek AppSpec { appName, entities, endpoints, pages }' },
                presetId: { type: 'string' },
            },
            required: ['projectId', 'spec'],
        },
        handler: async (client, args) => {
            const projectId = reqStr(args, 'projectId');
            if (!isPlainObject(args.spec))
                throw new Error('Parameter "spec" harus berupa object.');
            return await client.request('PUT', `/api/app/${encodeURIComponent(projectId)}/spec`, {
                spec: args.spec,
                ...(optStr(args, 'presetId') ? { presetId: optStr(args, 'presetId') } : {}),
            });
        },
    },
    {
        name: 'kf_sync_spec_to_screens',
        description: 'Menyinkronkan daftar pages pada App Spec ke daftar Screen & Sitemap Kanvas (agar semua halaman aplikasi tampil di workspace).',
        inputSchema: {
            type: 'object',
            properties: {
                projectId: { type: 'string' },
                spec: { type: 'object', description: 'Opsional override spec object' },
            },
            required: ['projectId'],
        },
        handler: async (client, args) => {
            const projectId = reqStr(args, 'projectId');
            return await client.request('POST', `/api/app/${encodeURIComponent(projectId)}/sync-screens`, {
                ...(isPlainObject(args.spec) ? { spec: args.spec } : {}),
            });
        },
    },
    {
        name: 'kf_build_app',
        description: 'Langkah App Studio #3: Menjalankan generator kode Full-Stack 4 tahap (db -> api -> client -> infra) untuk stack pilihan. Hasil langsung muncul di tab Build & File serta Live Preview Website aplikasi Kodingin.',
        inputSchema: {
            type: 'object',
            properties: {
                projectId: { type: 'string' },
                waitForCompletion: { type: 'boolean', description: 'Default true (menunggu hingga 4 tahap selesai)' },
            },
            required: ['projectId'],
        },
        handler: async (client, args) => {
            const projectId = reqStr(args, 'projectId');
            const appData = await client.request('GET', `/api/app/${encodeURIComponent(projectId)}`);
            if (!appData.spec) {
                throw new Error('App Spec belum ada. Jalankan kf_extract_app_spec atau kf_update_app_spec terlebih dahulu.');
            }
            const started = await client.request('POST', `/api/app/${encodeURIComponent(projectId)}/build`, {
                presetId: appData.presetId,
                spec: appData.spec,
                ...(appData.appConfig ? { appConfig: appData.appConfig } : {}),
            });
            if (args.waitForCompletion === false)
                return { ...started, workspaceUrl: workspaceLink(client, projectId) };
            const done = await client.waitForAppBuild(projectId);
            if (done.state?.status !== 'completed') {
                throw new Error(done.state?.error || `App build berakhir dengan status: ${done.state?.status || 'unknown'}.`);
            }
            const filesRes = await client
                .request('GET', `/api/app/${encodeURIComponent(projectId)}/files`)
                .catch(() => ({ fileCount: 0, files: [] }));
            return {
                ok: true,
                state: done.state,
                filePaths: filesRes.files.map((f) => f.path),
                workspaceUrl: workspaceLink(client, projectId),
            };
        },
    },
    {
        name: 'kf_rebuild_app_step',
        description: 'Membangun ulang 1 tahap saja (db / api / client / infra) dari build aplikasi full-stack tanpa menimpa tahap lainnya.',
        inputSchema: {
            type: 'object',
            properties: {
                projectId: { type: 'string' },
                step: { type: 'string', enum: ['db', 'api', 'client', 'infra'] },
                waitForCompletion: { type: 'boolean' },
            },
            required: ['projectId', 'step'],
        },
        handler: async (client, args) => {
            const projectId = reqStr(args, 'projectId');
            const step = reqStr(args, 'step');
            const started = await client.request('POST', `/api/app/${encodeURIComponent(projectId)}/rebuild-step`, { step });
            if (args.waitForCompletion === false)
                return started;
            const done = await client.waitForAppBuild(projectId);
            if (done.state?.status !== 'completed') {
                throw new Error(done.state?.error || `Rebuild tahap "${step}" berakhir dengan status: ${done.state?.status || 'unknown'}.`);
            }
            return done;
        },
    },
    {
        name: 'kf_get_app_state',
        description: 'Melihat status build Full-Stack saat ini, progres tiap tahap, warnings/conflicts, dan daftar path file yang tersedia.',
        inputSchema: {
            type: 'object',
            properties: { projectId: { type: 'string' } },
            required: ['projectId'],
        },
        handler: async (client, args) => {
            const projectId = reqStr(args, 'projectId');
            const appData = await client.request('GET', `/api/app/${encodeURIComponent(projectId)}`);
            let filePaths = [];
            if (appData.state?.status === 'completed') {
                const f = await client
                    .request('GET', `/api/app/${encodeURIComponent(projectId)}/files`)
                    .catch(() => ({ files: [] }));
                filePaths = f.files.map((x) => x.path);
            }
            return { ...appData, filePaths, workspaceUrl: workspaceLink(client, projectId) };
        },
    },
    {
        name: 'kf_read_app_file',
        description: 'Membaca isi file kode hasil generate App Builder (mis. db/schema.ts, routes/api.php, src/App.tsx).',
        inputSchema: {
            type: 'object',
            properties: {
                projectId: { type: 'string' },
                path: { type: 'string', description: 'Path relatif file (kosongkan untuk melihat daftar seluruh path)' },
            },
            required: ['projectId'],
        },
        handler: async (client, args) => {
            const projectId = reqStr(args, 'projectId');
            const target = optStr(args, 'path');
            const data = await client.request('GET', `/api/app/${encodeURIComponent(projectId)}/files`);
            if (!target) {
                return { jobId: data.jobId, fileCount: data.files.length, paths: data.files.map((f) => f.path) };
            }
            const found = data.files.find((f) => f.path === target);
            if (!found) {
                throw new Error(`File "${target}" tidak ditemukan. Path tersedia: ${data.files.map((f) => f.path).join(', ')}`);
            }
            return { path: found.path, content: found.content };
        },
    },
    {
        name: 'kf_edit_app_file',
        description: 'Mengedit atau menambah file di dalam hasil build aplikasi Full-Stack secara inline (otomatis ikut ke ZIP download & Live Preview).',
        inputSchema: {
            type: 'object',
            properties: {
                projectId: { type: 'string' },
                path: { type: 'string' },
                content: { type: 'string' },
            },
            required: ['projectId', 'path', 'content'],
        },
        handler: async (client, args) => {
            const projectId = reqStr(args, 'projectId');
            const filePath = reqStr(args, 'path');
            if (typeof args.content !== 'string')
                throw new Error('Parameter "content" harus berupa string.');
            return await client.request('PUT', `/api/app/${encodeURIComponent(projectId)}/files`, {
                path: filePath,
                content: args.content,
            });
        },
    },
    // ---- 6. Skills, Export & Share ----
    {
        name: 'kf_list_skills',
        description: 'Melihat daftar Design & Engineering Skills aktif (61 built-in + custom SKILL.md), dapat difilter berdasarkan scope atau tag stack.',
        inputSchema: {
            type: 'object',
            properties: {
                scope: { type: 'string', description: 'generate, patch, autofix, compile, spec, db, api, client, infra' },
                tag: { type: 'string', description: 'Contoh: always, stack:laravel, stack:react, stack:rust' },
            },
        },
        handler: async (client, args) => {
            const rows = await client.request('GET', '/api/skills');
            const scope = optStr(args, 'scope');
            const tag = optStr(args, 'tag');
            const filtered = rows.filter((r) => {
                if (scope && !r.taskScopes.includes(scope))
                    return false;
                if (tag && !r.contextTags.includes(tag))
                    return false;
                return true;
            });
            return {
                total: rows.length,
                matched: filtered.length,
                skills: filtered.map(({ id, name, category, taskScopes, contextTags, isEnabled, isSystem }) => ({
                    id,
                    name,
                    category,
                    taskScopes,
                    contextTags,
                    isEnabled: Boolean(isEnabled),
                    isSystem: Boolean(isSystem),
                })),
            };
        },
    },
    {
        name: 'kf_import_skill',
        description: 'Mengimpor SKILL.md baru ke Kodingin dari konten Markdown atau URL GitHub agar langsung terpasang saat AI mendesain/membangun aplikasi.',
        inputSchema: {
            type: 'object',
            properties: {
                name: { type: 'string' },
                markdown: { type: 'string' },
                url: { type: 'string', description: 'URL GitHub / raw.githubusercontent.com SKILL.md' },
                taskScopes: { type: 'array', items: { type: 'string' } },
                contextTags: { type: 'array', items: { type: 'string' } },
            },
        },
        handler: async (client, args) => {
            return await client.request('POST', '/api/skills/import', {
                ...(optStr(args, 'name') ? { name: optStr(args, 'name') } : {}),
                ...(optStr(args, 'markdown') ? { markdown: optStr(args, 'markdown') } : {}),
                ...(optStr(args, 'url') ? { url: optStr(args, 'url') } : {}),
                ...(Array.isArray(args.taskScopes) ? { taskScopes: args.taskScopes } : {}),
                ...(Array.isArray(args.contextTags) ? { contextTags: args.contextTags } : {}),
            });
        },
    },
    {
        name: 'kf_export_project',
        description: 'Menghasilkan paket export project: "app_zip" (source code Full-Stack dari App Builder), "prototype_url" (HTML klikable), atau "tokens" (CSS / Tailwind v4 / Tailwind v3 / W3C JSON).',
        inputSchema: {
            type: 'object',
            properties: {
                projectId: { type: 'string' },
                kind: { type: 'string', enum: ['app_zip', 'prototype_url', 'tokens'] },
                tokenFormat: { type: 'string', enum: ['all', 'css', 'tailwind-v4', 'tailwind-v3', 'json'] },
            },
            required: ['projectId', 'kind'],
        },
        handler: async (client, args) => {
            const projectId = reqStr(args, 'projectId');
            const kind = reqStr(args, 'kind');
            if (kind === 'app_zip') {
                const appData = await client.request('GET', `/api/app/${encodeURIComponent(projectId)}`);
                if (appData.state?.status && appData.state.status !== 'completed') {
                    throw new Error(`Build terbaru berstatus "${appData.state.status}", belum siap di-export.`);
                }
                const files = await client
                    .request('GET', `/api/app/${encodeURIComponent(projectId)}/files`)
                    .catch(() => ({ jobId: null }));
                const jobId = appData.state?.jobId || files.jobId;
                if (!jobId) {
                    throw new Error('Belum ada App Build selesai untuk project ini.');
                }
                const zip = await client.request('POST', '/api/ai/export-zip', {
                    jobId,
                });
                return {
                    ...zip,
                    downloadUrl: client.baseUrl ? `${client.baseUrl}${zip.url}` : zip.url,
                };
            }
            if (kind === 'prototype_url') {
                const rel = `/api/projects/${encodeURIComponent(projectId)}/export/prototype`;
                return { ok: true, downloadUrl: client.baseUrl ? `${client.baseUrl}${rel}` : rel };
            }
            if (kind === 'tokens') {
                const fmt = optStr(args, 'tokenFormat') || 'all';
                const q = fmt === 'all' ? '' : `?format=${encodeURIComponent(fmt)}`;
                return await client.request('GET', `/api/projects/${encodeURIComponent(projectId)}/export/tokens${q}`);
            }
            throw new Error(`kind "${kind}" tidak valid.`);
        },
    },
    {
        name: 'kf_manage_share_link',
        description: 'Membuat, melihat, atau menghapus Public Share Link project (opsional ber-PIN 4–8 digit) agar user/klien bisa melihat preview interaktif di browser.',
        inputSchema: {
            type: 'object',
            properties: {
                action: { type: 'string', enum: ['list', 'create', 'delete'] },
                projectId: { type: 'string' },
                pin: { type: 'string', description: 'Opsional 4–8 digit PIN untuk action create' },
                allowComments: { type: 'boolean', description: 'Default true' },
                linkId: { type: 'string', description: 'Wajib untuk action delete' },
            },
            required: ['action', 'projectId'],
        },
        handler: async (client, args) => {
            const action = reqStr(args, 'action');
            const projectId = reqStr(args, 'projectId');
            if (action === 'list') {
                const links = await client.request('GET', `/api/share/admin/project/${encodeURIComponent(projectId)}`);
                return links.map((l) => ({
                    ...l,
                    shareUrl: client.baseUrl ? `${client.baseUrl}/share/${l.token}` : `/share/${l.token}`,
                }));
            }
            if (action === 'create') {
                if (args.pin !== undefined && typeof args.pin !== 'string') {
                    throw new Error('Parameter "pin" harus berupa string (atau tidak dikirim jika tanpa PIN).');
                }
                const pin = typeof args.pin === 'string' ? args.pin.trim() : '';
                const res = await client.request('POST', `/api/share/admin/project/${encodeURIComponent(projectId)}`, {
                    ...(pin ? { pin } : {}),
                    allowComments: args.allowComments !== false,
                });
                return {
                    ...res,
                    shareUrl: client.baseUrl ? `${client.baseUrl}/share/${res.token}` : `/share/${res.token}`,
                };
            }
            if (action === 'delete') {
                const linkId = reqStr(args, 'linkId');
                return await client.request('DELETE', `/api/share/admin/link/${encodeURIComponent(linkId)}`);
            }
            throw new Error(`Action "${action}" tidak dikenal.`);
        },
    },
];

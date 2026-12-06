import { Hono } from 'hono';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import archiver from 'archiver';
import { db, nowMs } from '../db/index.js';
import { projects, screens, comments, assets } from '../db/schema.js';
import { eq } from 'drizzle-orm';
import { requireAuth } from '../middleware/auth.js';
import { createJob, getJob } from '../services/jobRunner.js';
import { composeSystemPrompt, pickModelForJob, pickModelForRole } from '../services/skillEngine.js';
import { getRouterConfig } from '../services/settingsService.js';
import type { JobType, PatchOp, CompiledFile, ScreenPlanItem } from '../../shared/types.js';

export const aiRoutes = new Hono();
aiRoutes.use('*', requireAuth);

function requireProject(id: string) {
  return db.select().from(projects).where(eq(projects.id, id)).get();
}

function assetManifestFor(projectId: string): string {
  const rows = db.select().from(assets).where(eq(assets.projectId, projectId)).all();
  if (!rows.length) return '';
  return rows.map((a) =>
    `- id: ${a.id} | url: /api/assets/${a.projectId}/${a.id} | type: ${a.assetType} | label: ${a.label} | usage_note: ${a.usageNote} | original: ${a.originalName}`
  ).join('\n');
}

function screenContextFor(screenId?: string): string {
  if (!screenId) return '';
  const s = db.select().from(screens).where(eq(screens.id, screenId)).get();
  return s ? `Screen: ${s.title} (slug: ${s.slug})\nCurrent HTML:\n${s.htmlContent.slice(0, 24000)}` : '';
}

function extractJson<T>(content: string): T {
  // strip markdown fences if model added them
  let text = content.trim();
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fence) text = fence[1].trim();
  const start = text.search(/[[{]/);
  if (start > 0) text = text.slice(start);
  const lastBrace = Math.max(text.lastIndexOf('}'), text.lastIndexOf(']'));
  if (lastBrace !== -1) text = text.slice(0, lastBrace + 1);
  return JSON.parse(text) as T;
}

// POST /api/ai/start — generic AI job launcher
aiRoutes.post('/start', async (c) => {
  const body = await c.req.json<{
    jobType?: JobType; projectId?: string; screenId?: string; input?: any;
  }>().catch(() => null);
  if (!body?.jobType) return c.json({ error: 'jobType required' }, 400);
  const jobType = body.jobType as JobType;
  const cfg = getRouterConfig();
  const model = pickModelForJob(jobType, cfg);
  const projectId = body.projectId || undefined;
  const screenId = body.screenId || undefined;

  let messages: { role: 'user'; content: string }[] = [];
  const system = composeSystemPrompt(jobType, projectId, screenId, {
    screenContext: screenContextFor(screenId),
    assetManifest: projectId ? assetManifestFor(projectId) : '',
  });
  const input = body.input || {};

  switch (jobType) {
    case 'prd_questions': {
      messages = [{ role: 'user', content: PRD_QUESTIONS_PROMPT(input.initialContext || '') }];
      break;
    }
    case 'prd_generate': {
      messages = [{ role: 'user', content: PRD_GENERATE_PROMPT(input.answers || input.rawPrd || '', input.platform || 'responsive', input.stack || 'html') }];
      break;
    }
    case 'extract_plan': {
      const project = projectId ? requireProject(projectId) : null;
      if (!project) return c.json({ error: 'projectId required' }, 400);
      messages = [{ role: 'user', content: EXTRACT_PLAN_PROMPT(project.prdMarkdown, project.platform, project.targetStack) }];
      break;
    }
    case 'generate_screen': {
      const project = projectId ? requireProject(projectId) : null;
      if (!project) return c.json({ error: 'projectId required' }, 400);
      const plan = input.plan as ScreenPlanItem[] | undefined;
      const item = (plan || JSON.parse(project.sitemapJson || '[]') as ScreenPlanItem[]).find((p) => p.slug === input.slug);
      if (!item) return c.json({ error: 'Unknown screen slug' }, 400);
      const siblings = JSON.parse(project.sitemapJson || '[]') as ScreenPlanItem[];
      messages = [{ role: 'user', content: GENERATE_SCREEN_PROMPT(project.name, project.description || '', project.targetStack, project.stylePreset, project.prdMarkdown, siblings, item, input.notes) }];
      break;
    }
    case 'generate_state': {
      const screen = screenId ? db.select().from(screens).where(eq(screens.id, screenId)).get() : null;
      if (!screen) return c.json({ error: 'screenId required' }, 400);
      messages = [{ role: 'user', content: GENERATE_STATE_PROMPT(screen.title, screen.htmlContent, input.stateName || 'loading', input.description || '') }];
      break;
    }
    case 'apply_comments': {
      const project = projectId ? requireProject(projectId) : null;
      const screen = screenId ? db.select().from(screens).where(eq(screens.id, screenId)).get() : null;
      if (!project || !screen) return c.json({ error: 'projectId & screenId required' }, 400);
      const openComments = (input.commentIds as string[] | undefined)
        ? db.select().from(comments).all().filter((cm) => (input.commentIds as string[]).includes(cm.id))
        : db.select().from(comments).where(eq(comments.screenId, screen.id)).all().filter((cm) => cm.status === 'open');
      if (!openComments.length) return c.json({ error: 'No open comments to apply' }, 400);
      const manifest = assetManifestFor(project.id);
      messages = [{ role: 'user', content: APPLY_COMMENTS_PROMPT(screen.title, screen.htmlContent, openComments, manifest) }];
      break;
    }
    case 'autofix': {
      const screen = screenId ? db.select().from(screens).where(eq(screens.id, screenId)).get() : null;
      if (!screen) return c.json({ error: 'screenId required' }, 400);
      const issues = input.issues || JSON.parse(screen.lintReportJson || '[]');
      if (!issues.length) return c.json({ error: 'No lint issues recorded' }, 400);
      messages = [{ role: 'user', content: AUTOFIX_PROMPT(screen.title, screen.htmlContent, issues) }];
      break;
    }
    case 'compile_code': {
      const project = projectId ? requireProject(projectId) : null;
      if (!project) return c.json({ error: 'projectId required' }, 400);
      const screenRows = db.select().from(screens).where(eq(screens.projectId, project.id)).all();
      const manifest = db.select().from(assets).where(eq(assets.projectId, project.id)).all();
      messages = [{ role: 'user', content: COMPILE_PROMPT(project, screenRows, manifest, input.stack || project.targetStack) }];
      break;
    }
    default:
      return c.json({ error: `Unknown jobType: ${jobType}` }, 400);
  }

  // Full-page HTML jobs need far more room than conversational jobs.
  const BIG_OUTPUT = new Set<JobType>(['generate_screen', 'generate_state', 'compile_code', 'autofix']);
  const maxTokens = BIG_OUTPUT.has(jobType) ? Math.max(32768, cfg.maxTokens) : undefined;
  const jobId = createJob(jobType, projectId, screenId, { messages: [{ role: 'system', content: system }, ...messages], model, responseJson: RESPONSE_JSON.has(jobType), maxTokens });
  return c.json({ ok: true, jobId });
});

const RESPONSE_JSON = new Set<JobType>(['prd_questions', 'prd_generate', 'extract_plan', 'apply_comments', 'compile_code']);

// POST /api/ai/apply-patches — apply completed apply_comments result to screen
aiRoutes.post('/apply-patches', async (c) => {
  const body = await c.req.json<{ screenId?: string; jobId?: string; snapshot?: boolean }>().catch(() => null);
  const screen = body?.screenId ? db.select().from(screens).where(eq(screens.id, body.screenId)).get() : null;
  if (!screen) return c.json({ error: 'screenId required' }, 404);
  const job = body?.jobId ? getJob(body.jobId) : null;
  if (!job || job.status !== 'completed' || !job.resultJson) return c.json({ error: 'Job not completed' }, 400);
  let result: { patches?: PatchOp[] };
  try { result = extractJson(job.resultJson); } catch { return c.json({ error: 'Invalid AI JSON output' }, 500); }
  const ops = result.patches || [];
  let html = screen.htmlContent;
  const applied: string[] = [];
  const skipped: string[] = [];
  for (const op of ops) {
    if (op.action !== 'replace_outer_html' || !op.target_uid) continue;
    const re = new RegExp(`<([a-zA-Z][a-zA-Z0-9-]*)\\b[^>]*data-uid=["']${escapeRegExp(op.target_uid)}["'][^>]*>[\\s\\S]*?<\\/\\1>`);
    if (re.test(html)) {
      html = html.replace(re, op.html);
      applied.push(op.target_uid);
    } else {
      skipped.push(op.target_uid);
    }
  }
  if (body?.snapshot !== false) {
    const { screenSnapshots } = await import('../db/schema.js');
    const last = db.select().from(screenSnapshots).where(eq(screenSnapshots.screenId, screen.id)).all().length;
    db.insert(screenSnapshots).values({
      id: crypto.randomUUID(), screenId: screen.id, versionNumber: last + 1, label: 'before AI patch',
      htmlContent: screen.htmlContent, statesJson: screen.statesJson, createdAt: nowMs(),
    }).run();
  }
  db.update(screens).set({ htmlContent: html, updatedAt: nowMs() }).where(eq(screens.id, screen.id)).run();
  // Mark applied comments resolved
  if (applied.length) {
    for (const cm of db.select().from(comments).all()) {
      if (cm.screenId === screen.id && cm.status === 'open' && applied.includes(cm.targetUid)) {
        db.update(comments).set({ status: 'resolved' }).where(eq(comments.id, cm.id)).run();
      }
    }
  }
  return c.json({ ok: true, applied, skipped });
});

function escapeRegExp(s: string) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

// POST /api/ai/export-zip — build zip from completed compile_code job
aiRoutes.post('/export-zip', async (c) => {
  const body = await c.req.json<{ jobId?: string }>().catch(() => null);
  const job = body?.jobId ? getJob(body.jobId) : null;
  if (!job || job.status !== 'completed' || !job.resultJson) return c.json({ error: 'Job not completed' }, 400);
  let result: { files?: CompiledFile[] };
  try { result = extractJson(job.resultJson); } catch { return c.json({ error: 'Invalid AI JSON output' }, 500); }
  const files = (result.files || []).filter((f) => f.path && typeof f.content === 'string');
  if (!files.length) return c.json({ error: 'No files in result' }, 400);
  const { projects: projectsT, screens: screensT, assets: assetsT } = await import('../db/schema.js');
  const project = job.projectId ? db.select().from(projectsT).where(eq(projectsT.id, job.projectId)).get() : null;
  const safeName = (project?.name || 'kanvasforge').toLowerCase().replace(/[^a-z0-9-_]+/g, '-');
  const exportId = crypto.randomUUID().slice(0, 8);
  const exportDir = process.env.KF_EXPORT_DIR || path.join(process.env.KF_DATA_DIR || '/data', 'exports');
  fs.mkdirSync(exportDir, { recursive: true });
  const zipPath = path.join(exportDir, `${safeName}-${exportId}.zip`);
  await new Promise<void>((resolve, reject) => {
    const archive = archiver('zip', { zlib: { level: 9 } });
    const out = fs.createWriteStream(zipPath);
    archive.pipe(out);
    for (const f of files) archive.append(f.content, { name: f.path.replace(/^\/+/, '') });
    out.on('close', () => resolve());
    archive.on('error', reject);
    archive.finalize();
  });
  return c.json({ ok: true, url: `/api/ai/export/${safeName}-${exportId}.zip`, fileCount: files.length });
});

aiRoutes.get('/export/:file', (c) => {
  const file = c.req.param('file');
  if (!/^[a-z0-9-]+\.zip$/.test(file)) return c.json({ error: 'Invalid file' }, 400);
  const exportDir = process.env.KF_EXPORT_DIR || path.join(process.env.KF_DATA_DIR || '/data', 'exports');
  const zipPath = path.join(exportDir, file);
  if (!fs.existsSync(zipPath)) return c.json({ error: 'Not found' }, 404);
  c.header('Content-Type', 'application/zip');
  c.header('Content-Disposition', `attachment; filename="${file}"`);
  return c.body(fs.readFileSync(zipPath));
});

// ---- Prompt builders ----
function PRD_QUESTIONS_PROMPT(initialContext: string): string {
  return `Analyze the user's product idea below and generate a focused questionnaire (6-10 questions) to refine the product requirements. Cover: target users, core features/priorities, visual style & brand personality, data/content models, key screens, integrations, and success criteria. Adapt language (Indonesian/English) to the user's input.
${initialContext ? `\nUser initial context:\n${initialContext.slice(0, 4000)}\n` : ''}
Return STRICT JSON only: {"questions":[{"id":"q1","question":"...","hint":"optional guidance","required":true,"suggestions":["opt1","opt2"],"multiline":false}]}`;
}

function PRD_GENERATE_PROMPT(content: string, platform: string, stack: string): string {
  const isRaw = content.length > 500;
  return `${isRaw
    ? `Rewrite and structure the following raw product notes/draft PRD into a complete, professional PRD markdown document.`
    : `Using the questionnaire answers below, generate a complete, professional PRD markdown document.`}
Target platform: ${platform}. Target stack: ${stack}. The PRD must be consistent with that platform and stack (screens list must fit ${platform}).
Include sections: Overview & Problem, Goals & Success Metrics, Target Users & Personas, Features & Requirements (MoSCoW), Information Architecture / Screens List, Design Direction (style, colors, typography, tone), Data & Content Model, Integrations, Non-Functional Requirements, Open Questions. Write in the same language as the source material.

SOURCE CONTENT:
${content.slice(0, 30000)}

Return STRICT JSON only: {"prd_markdown":"the complete PRD in markdown","style_preset":"one of: clean-saas, corporate-gov, minimalist-mobile, dark-dashboard, glassmorphism, ecommerce","primary_color":"#hex","design_rationale":"2-3 sentences"}`;
}

function EXTRACT_PLAN_PROMPT(prd: string, platform: string, stack: string): string {
  return `You are planning the screen inventory for a ${platform} application targeting ${stack}. Read the PRD below and produce a definitive sitemap of user-facing screens.

PRD:
${prd.slice(0, 30000)}

Rules: 4-14 screens max. Include shared layout description in "shared_layout" (navbar/sidebar/footer summary). Each screen needs a concise but specific "description" (what UI sections/blocks it contains, which data it displays) — this description will drive code generation without seeing the full PRD again.

Return STRICT JSON only:
{"screens":[{"slug":"kebab-case-id","title":"Display Title","description":"detailed UI description","priority":1}],"shared_layout":"description of navbar/sidebar/footer shared across screens"}`;
}

function GENERATE_SCREEN_PROMPT(name: string, description: string, stack: string, style: string, prd: string, siblings: ScreenPlanItem[], item: ScreenPlanItem, notes?: string): string {
  return `Generate the COMPLETE production-grade UI for one screen.

PROJECT: ${name} — ${description}
STYLE PRESET: ${style}
TARGET STACK CONTEXT: canonical Semantic HTML + Tailwind CSS (framework conversion happens later; generate canonical HTML)
SHARED LAYOUT SPEC: ${(() => { try { return JSON.parse(prd === '' ? '{}' : '{}') as string; } catch { return ''; } })() || 'consistent navbar/sidebar/footer implied by project DNA'}

SITEMAP (all screens; link between them via data-nav to these slugs):
${siblings.map((s) => `- ${s.slug}: ${s.title}`).join('\n')}

PRD EXCERPT (relevant requirements):
${prd.slice(0, 14000)}

SCREEN TO GENERATE: "${item.title}" (slug: ${item.slug})
SPEC: ${item.description}
${notes ? `\nEXTRA NOTES: ${notes}` : ''}

Requirements:
1. Output ONLY the <body> inner HTML (no <html>/<head>, no markdown fences, no explanations). Start with either a top-level wrapper div or data-shared-part sections.
2. Fully working Figma-like prototype: every interactive element styled with hover/active states; navigation via data-nav attributes to sitemap slugs.
3. Include realistic, specific content matching the PRD domain (real-sounding names, numbers, dates — never lorem ipsum).
4. Every visual section/card/button gets a unique descriptive data-uid. Reused shell parts get data-shared-part.
5. Icons: <i data-lucide="icon-name" class="w-5 h-5"></i> with valid Lucide names.
6. Responsive: no horizontal overflow at 390px; desktop grid layout for data views.
7. Use ONLY the project design tokens (CSS vars / Tailwind config provided in system prompt) for colors, radius, shadows.`;
}

function GENERATE_STATE_PROMPT(title: string, html: string, stateName: string, description: string): string {
  return `Generate a UI state variant for screen "${title}".
Current HTML:
${html.slice(0, 24000)}

STATE: ${stateName}
DESCRIPTION: ${description || 'a sensible ${stateName} state for this screen'}

Return ONLY the full <body> inner HTML for this state (no fences/explanations), keeping identical data-uid naming so pins stay compatible. Apply the state cleanly (e.g., empty states with helpful copy + CTA, loading skeletons, success modals).`;
}

function APPLY_COMMENTS_PROMPT(title: string, html: string, openComments: { targetUid: string; instruction: string; elementTag: string | null; elementSnippet: string | null }[], manifest: string): string {
  return `Apply surgical UI edits to screen "${title}" based on pinned design-review comments.

CURRENT HTML:
${html.slice(0, 24000)}

OPEN COMMENTS:
${openComments.map((cm, i) => `${i + 1}. target_uid="${cm.targetUid}" (${cm.elementTag}) instruction: ${cm.instruction}\n   element snippet: ${(cm.elementSnippet || '').slice(0, 300)}`).join('\n')}
${manifest ? `\nUPLOADED ASSETS (embed these exact URLs when asked):\n${manifest}` : ''}

Rules:
- Return STRICT JSON only: {"patches":[{"target_uid":"...","action":"replace_outer_html","html":"<full updated element HTML>","summary":"..."}]}
- html must be the complete outer element with ALL original attributes preserved (data-uid, data-shared-part, data-nav, classes) except the changes requested.
- Only include patches for elements that exist in the HTML above. Never touch unrelated elements.`;
}

function AUTOFIX_PROMPT(title: string, html: string, issues: unknown): string {
  return `Fix the following design linter/runtime issues on screen "${title}".

CURRENT HTML:
${html.slice(0, 24000)}

LINT ISSUES:
${JSON.stringify(issues, null, 2).slice(0, 6000)}

Fix root causes cleanly (prefer adding min-w-0/overflow handling/contrast-compliant token classes) while keeping data-uid attributes intact.
Return STRICT JSON only: {"patches":[{"target_uid":"...","action":"replace_outer_html","html":"...","summary":"fix description"}]}`;
}

function COMPILE_PROMPT(project: { name: string; description: string | null; targetStack: string; prdMarkdown: string }, screens: { title: string; slug: string; htmlContent: string }[], manifest: { id: string; projectId: string; filename: string; originalName: string }[], stack: string): string {
  return `Convert this complete KanvasForge prototype into production-ready ${stack} code.

PROJECT: ${project.name} — ${project.description || ''}
SCREENS:
${screens.map((s) => `### ${s.title} (slug: ${s.slug})\n${s.htmlContent.slice(0, 12000)}`).join('\n\n')}

ASSET MAP (rewrite /api/assets/<projectId>/<id> → ./assets/<filename> for html, /assets/<filename> for framework code):
${manifest.map((a) => `/api/assets/${a.projectId}/${a.id} → ${a.filename}`).join('\n') || '(no uploaded assets)'}

Requirements per system skill #07. Component structure: shared layout components for data-shared-part parts; one page/component per screen; idiomatic router links from data-nav; lucide icon imports for the target stack.
Return STRICT JSON only: {"files":[{"path":"relative/path","content":"full file content"}]}`;
}

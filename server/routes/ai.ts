import { Hono } from 'hono';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import archiver from 'archiver';
import { db, nowMs } from '../db/index.js';
import { projects, screens, comments, assets, screenSnapshots, screenMessages } from '../db/schema.js';
import { eq, asc } from 'drizzle-orm';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { createJob, getJob } from '../services/jobRunner.js';
import { composeSystemPrompt, ensureProjectDna, pickModelForJob } from '../services/skillEngine.js';
import { getRouterConfig } from '../services/settingsService.js';
import { replaceElementByUid, replaceSharedPart, sanitizeAiHtml } from '../services/htmlDom.js';
import { cancelBatch, getBatch, startBatch } from '../services/batchRunner.js';
import {
  APPLY_COMMENTS_PROMPT,
  assetManifestFor,
  AUTOFIX_PROMPT,
  CHAT_EDIT_PROMPT,
  COMPILE_PROMPT,
  EXTRACT_PLAN_PROMPT,
  extractJson,
  GENERATE_SCREEN_PROMPT,
  GENERATE_STATE_PROMPT,
  PRD_GENERATE_PROMPT,
  PRD_QUESTIONS_PROMPT,
  screenContextFor,
  VARIATIONS_PROMPT,
} from '../services/aiPrompts.js';
import type { JobType, PatchOp, CompiledFile, ScreenPlanItem } from '../../shared/types.js';

export const aiRoutes = new Hono();
aiRoutes.use('*', requireAuth);
aiRoutes.post('*', requireRole('admin', 'editor'));

const UPLOADS_DIR = process.env.KF_UPLOADS_DIR || '/data/uploads';

function requireProject(id: string) {
  return db.select().from(projects).where(eq(projects.id, id)).get();
}

const RESPONSE_JSON = new Set<JobType>([
  'prd_questions',
  'prd_generate',
  'extract_plan',
  'apply_comments',
  'autofix',
  'chat_edit',
  'generate_variations',
  'compile_code',
]);

const BIG_OUTPUT = new Set<JobType>([
  'generate_screen',
  'generate_state',
  'compile_code',
  'autofix',
  'chat_edit',
  'generate_variations',
]);

// POST /api/ai/start — generic AI job launcher
aiRoutes.post('/start', async (c) => {
  const body = await c.req
    .json<{
      jobType?: JobType;
      projectId?: string;
      screenId?: string;
      input?: Record<string, any>;
    }>()
    .catch(() => null);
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
      if (!project) return c.json({ error: 'projectId required' }, 400);
      messages = [{ role: 'user', content: EXTRACT_PLAN_PROMPT(project.prdMarkdown, project.platform, project.targetStack) }];
      break;
    }
    case 'generate_screen': {
      const project = projectId ? requireProject(projectId) : null;
      if (!project) return c.json({ error: 'projectId required' }, 400);
      const plan = input.plan as ScreenPlanItem[] | undefined;
      const siblings = JSON.parse(project.sitemapJson || '[]') as ScreenPlanItem[];
      const item = (plan || siblings).find((p) => p.slug === input.slug);
      if (!item) return c.json({ error: 'Unknown screen slug' }, 400);
      messages = [
        {
          role: 'user',
          content: GENERATE_SCREEN_PROMPT(
            project.name,
            project.description || '',
            project.targetStack,
            project.stylePreset,
            project.prdMarkdown,
            plan || siblings,
            item,
            input.notes,
            project.sharedLayout,
          ),
        },
      ];
      break;
    }
    case 'generate_state': {
      const screen = screenId ? db.select().from(screens).where(eq(screens.id, screenId)).get() : null;
      if (!screen) return c.json({ error: 'screenId required' }, 400);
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
      if (!project || !screen) return c.json({ error: 'projectId & screenId required' }, 400);
      messages = [
        {
          role: 'user',
          content: VARIATIONS_PROMPT(
            project.name,
            screen.title,
            screen.slug,
            project.stylePreset,
            screen.htmlContent,
            input.notes,
          ),
        },
      ];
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
    case 'chat_edit': {
      const project = projectId ? requireProject(projectId) : null;
      const screen = screenId ? db.select().from(screens).where(eq(screens.id, screenId)).get() : null;
      if (!project || !screen) return c.json({ error: 'projectId & screenId required' }, 400);
      const instruction = String(input.instruction || '').trim();
      if (!instruction) return c.json({ error: 'instruction required' }, 400);
      const history = db
        .select()
        .from(screenMessages)
        .where(eq(screenMessages.screenId, screen.id))
        .orderBy(asc(screenMessages.createdAt))
        .all()
        .slice(-6);
      const sitemap = JSON.parse(project.sitemapJson || '[]') as ScreenPlanItem[];
      const manifest = assetManifestFor(project.id);
      messages = [
        {
          role: 'user',
          content: CHAT_EDIT_PROMPT(screen.title, screen.slug, screen.htmlContent, sitemap, history, instruction, manifest),
        },
      ];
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

  const maxTokens = BIG_OUTPUT.has(jobType) ? Math.max(32768, cfg.maxTokens) : undefined;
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
  const body = await c.req.json<{ screenId?: string; jobId?: string; snapshot?: boolean }>().catch(() => null);
  const screen = body?.screenId ? db.select().from(screens).where(eq(screens.id, body.screenId)).get() : null;
  if (!screen) return c.json({ error: 'screenId required' }, 404);
  const job = body?.jobId ? getJob(body.jobId) : null;
  if (!job || job.status !== 'completed' || !job.resultJson) return c.json({ error: 'Job not completed' }, 400);

  let result: { patches?: PatchOp[] };
  try {
    result = extractJson(job.resultJson);
  } catch {
    return c.json({ error: 'Invalid AI JSON output' }, 500);
  }

  const ops = result.patches || [];
  let html = screen.htmlContent;
  const applied: string[] = [];
  const skipped: string[] = [];
  const appliedDetails: { uid: string; html: string; sharedPart: string | null }[] = [];

  for (const op of ops) {
    if (op.action !== 'replace_outer_html' || !op.target_uid) continue;
    const safeOpHtml = sanitizeAiHtml(op.html);
    const res = replaceElementByUid(html, op.target_uid, safeOpHtml);
    if (res.found) {
      html = res.html;
      applied.push(op.target_uid);
      appliedDetails.push({ uid: op.target_uid, html: safeOpHtml, sharedPart: res.sharedPart });
    } else {
      skipped.push(op.target_uid);
    }
  }

  if (body?.snapshot !== false && applied.length) {
    const last = db.select().from(screenSnapshots).where(eq(screenSnapshots.screenId, screen.id)).all().length;
    db.insert(screenSnapshots)
      .values({
        id: crypto.randomUUID(),
        screenId: screen.id,
        versionNumber: last + 1,
        label: 'before AI patch',
        htmlContent: screen.htmlContent,
        statesJson: screen.statesJson,
        createdAt: nowMs(),
      })
      .run();
  }

  db.update(screens).set({ htmlContent: html, updatedAt: nowMs() }).where(eq(screens.id, screen.id)).run();

  const globalSyncTargets: { uid: string; html: string; sharedPart: string | null }[] = [];
  if (applied.length) {
    const screenComments = db.select().from(comments).where(eq(comments.screenId, screen.id)).all();
    for (const cm of screenComments) {
      if (cm.status === 'open' && applied.includes(cm.targetUid)) {
        db.update(comments).set({ status: 'resolved' }).where(eq(comments.id, cm.id)).run();
        if (cm.applyGlobally) {
          const detail = appliedDetails.find((d) => d.uid === cm.targetUid);
          if (detail) globalSyncTargets.push(detail);
        }
      }
    }
  }

  let syncedScreens = 0;
  if (globalSyncTargets.length) {
    const siblings = db.select().from(screens).where(eq(screens.projectId, screen.projectId)).all();
    for (const sib of siblings) {
      if (sib.id === screen.id || !sib.htmlContent.trim()) continue;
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
        const sibSnaps = db.select().from(screenSnapshots).where(eq(screenSnapshots.screenId, sib.id)).all().length;
        db.insert(screenSnapshots)
          .values({
            id: crypto.randomUUID(),
            screenId: sib.id,
            versionNumber: sibSnaps + 1,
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

  ensureProjectDna(screen.projectId);
  return c.json({ ok: true, applied, skipped, syncedScreens });
});

// POST /api/ai/apply-chat — apply completed chat_edit job and record conversation messages
aiRoutes.post('/apply-chat', async (c) => {
  const body = await c.req
    .json<{ projectId?: string; screenId?: string; jobId?: string; userPrompt?: string }>()
    .catch(() => null);
  const screen = body?.screenId ? db.select().from(screens).where(eq(screens.id, body.screenId)).get() : null;
  if (!screen || (body?.projectId && screen.projectId !== body.projectId)) {
    return c.json({ error: 'screenId required' }, 404);
  }
  const job = body?.jobId ? getJob(body.jobId) : null;
  if (!job || job.status !== 'completed' || !job.resultJson) {
    return c.json({ error: 'Job not completed' }, 400);
  }

  let parsed: { mode?: 'patches' | 'full_html'; reply?: string; patches?: PatchOp[]; html?: string };
  try {
    parsed = extractJson(job.resultJson);
  } catch {
    return c.json({ error: 'Invalid AI JSON output' }, 500);
  }

  let html = screen.htmlContent;
  const applied: string[] = [];
  const skipped: string[] = [];
  let changed = false;

  if (parsed.mode === 'patches' && parsed.patches?.length) {
    for (const op of parsed.patches) {
      if (op.action !== 'replace_outer_html' || !op.target_uid) continue;
      const safeOpHtml = sanitizeAiHtml(op.html);
      const res = replaceElementByUid(html, op.target_uid, safeOpHtml);
      if (res.found) {
        html = res.html;
        applied.push(op.target_uid);
        changed = true;
      } else {
        skipped.push(op.target_uid);
      }
    }
  } else if (parsed.html?.trim()) {
    html = sanitizeAiHtml(parsed.html.trim());
    changed = true;
  }

  if (changed && html !== screen.htmlContent) {
    const last = db.select().from(screenSnapshots).where(eq(screenSnapshots.screenId, screen.id)).all().length;
    db.insert(screenSnapshots)
      .values({
        id: crypto.randomUUID(),
        screenId: screen.id,
        versionNumber: last + 1,
        label: 'before AI chat',
        htmlContent: screen.htmlContent,
        statesJson: screen.statesJson,
        createdAt: nowMs(),
      })
      .run();
    db.update(screens).set({ htmlContent: html, updatedAt: nowMs() }).where(eq(screens.id, screen.id)).run();
    ensureProjectDna(screen.projectId);
  }

  const ts = nowMs();
  if (body?.userPrompt?.trim()) {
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
  const reply = parsed.reply?.trim() || 'Desain berhasil diperbarui.';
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

  return c.json({ ok: true, reply, mode: parsed.mode || 'full_html', applied, skipped });
});

// ---- Batch Build Queue (server-side) ----
aiRoutes.post('/batch/:projectId/start', (c) => {
  const projectId = c.req.param('projectId');
  const project = requireProject(projectId);
  if (!project) return c.json({ error: 'Not found' }, 404);
  return c.json(startBatch(projectId));
});

aiRoutes.get('/batch/:projectId', (c) => {
  const projectId = c.req.param('projectId');
  return c.json(
    getBatch(projectId) || {
      projectId,
      status: 'idle',
      phase: 'done',
      total: 0,
      completed: 0,
      currentTitle: '',
      steps: [],
      updatedAt: nowMs(),
    },
  );
});

aiRoutes.post('/batch/:projectId/cancel', (c) => {
  return c.json({ ok: cancelBatch(c.req.param('projectId')) });
});

// POST /api/ai/export-zip — build zip from completed compile_code job + physical uploaded assets
aiRoutes.post('/export-zip', async (c) => {
  const body = await c.req.json<{ jobId?: string }>().catch(() => null);
  const job = body?.jobId ? getJob(body.jobId) : null;
  if (!job || job.status !== 'completed' || !job.resultJson) return c.json({ error: 'Job not completed' }, 400);
  let result: { files?: CompiledFile[] };
  try {
    result = extractJson(job.resultJson);
  } catch {
    return c.json({ error: 'Invalid AI JSON output' }, 500);
  }
  const files = (result.files || []).filter((f) => f.path && typeof f.content === 'string');
  if (!files.length) return c.json({ error: 'No files in result' }, 400);

  const project = job.projectId ? requireProject(job.projectId) : null;
  const projectAssets = project ? db.select().from(assets).where(eq(assets.projectId, project.id)).all() : [];
  const assetDir =
    project?.targetStack === 'html'
      ? 'assets'
      : project?.targetStack === 'svelte'
        ? 'static/assets'
        : 'public/assets';

  const safeName = (project?.name || 'kanvasforge')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'kanvasforge';
  const exportId = crypto.randomUUID().slice(0, 8);
  const exportDir = process.env.KF_EXPORT_DIR || path.join(process.env.KF_DATA_DIR || '/data', 'exports');
  fs.mkdirSync(exportDir, { recursive: true });
  const zipPath = path.join(exportDir, `${safeName}-${exportId}.zip`);

  let packedAssets = 0;
  await new Promise<void>((resolve, reject) => {
    const archive = archiver('zip', { zlib: { level: 9 } });
    const out = fs.createWriteStream(zipPath);
    archive.pipe(out);
    for (const f of files) {
      archive.append(f.content, { name: f.path.replace(/^\/+/, '') });
    }
    if (project) {
      for (const a of projectAssets) {
        const fp = path.join(UPLOADS_DIR, project.id, a.filename);
        if (fs.existsSync(fp)) {
          archive.file(fp, { name: `${assetDir}/${a.filename}` });
          packedAssets++;
        }
      }
    }
    out.on('close', () => resolve());
    archive.on('error', reject);
    archive.finalize();
  });

  return c.json({ ok: true, url: `/api/ai/export/${safeName}-${exportId}.zip`, fileCount: files.length + packedAssets });
});

aiRoutes.get('/export/:file', (c) => {
  const file = c.req.param('file');
  if (!/^[a-z0-9_-]+\.zip$/.test(file)) return c.json({ error: 'Invalid file' }, 400);
  const exportDir = process.env.KF_EXPORT_DIR || path.join(process.env.KF_DATA_DIR || '/data', 'exports');
  const zipPath = path.join(exportDir, file);
  if (!fs.existsSync(zipPath)) return c.json({ error: 'Not found' }, 404);
  c.header('Content-Type', 'application/zip');
  c.header('Content-Disposition', `attachment; filename="${file}"`);
  return c.body(fs.readFileSync(zipPath));
});

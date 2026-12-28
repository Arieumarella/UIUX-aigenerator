import { asc, eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { projects, screens } from '../db/schema.js';
import { summarizeScreenHtml } from './htmlDom.js';
import { isAppPresetId } from '../../shared/appPresets.js';
import { normalizeAppSpec } from '../../shared/appSpecNormalize.js';
import type { AppPresetId, AppSpec } from '../../shared/types.js';

export { normalizeAppSpec } from '../../shared/appSpecNormalize.js';
export type { AppSpec } from '../../shared/types.js';

export interface SpecScreen {
  slug: string;
  title: string;
  description: string;
  hasHtml: boolean;
  digest: string;
}

export interface SpecContext {
  projectId: string;
  appName: string;
  description: string;
  platform: string;
  presetId: AppPresetId;
  screens: SpecScreen[];
}

export function buildSpecContext(projectId: string): SpecContext | null {
  const project = db.select().from(projects).where(eq(projects.id, projectId)).get();
  if (!project) return null;
  const rows = db
    .select()
    .from(screens)
    .where(eq(screens.projectId, projectId))
    .orderBy(asc(screens.orderIndex))
    .all();
  return {
    projectId,
    appName: project.name,
    description: project.description || '',
    platform: project.platform,
    presetId: isAppPresetId(project.appStackPreset) ? project.appStackPreset : 'react-hono-pg',
    screens: rows.map((s) => ({
      slug: s.slug,
      title: s.title,
      description: s.description || '',
      hasHtml: Boolean(s.htmlContent?.trim()),
      digest: summarizeScreenHtml(s.htmlContent, 900),
    })),
  };
}

/** Read + normalize the spec currently saved on the project (null when absent/invalid). */
export function readProjectSpec(projectId: string): AppSpec | null {
  const project = db.select().from(projects).where(eq(projects.id, projectId)).get();
  if (!project?.appSpecJson?.trim()) return null;
  try {
    return normalizeAppSpec(JSON.parse(project.appSpecJson), {
      presetId: project.appStackPreset,
      appName: project.name,
      description: project.description || '',
    }).spec;
  } catch {
    return null;
  }
}

function fitLines(lines: string[], budget: number): string {
  const out: string[] = [];
  let used = 0;
  for (const line of lines) {
    if (used + line.length + 1 > budget) {
      if (out.length === 0 && budget > 20) out.push(`${line.slice(0, budget - 5)}…`);
      out.push('…(dipotong)');
      break;
    }
    out.push(line);
    used += line.length + 1;
  }
  return out.join('\n');
}

/** Compact, token-bounded view of a spec for prompt injection. */
export function specDigest(spec: AppSpec, maxChars = 12_000): string {
  const header = [
    `APP: ${spec.appName}${spec.description ? ` — ${spec.description}` : ''}`,
    `PRESET: ${spec.preset}`,
    `AUTH: ${spec.auth.strategy} (roles: ${spec.auth.roles.join(', ')})`,
  ].join('\n');

  const entityLines = spec.entities.map((e) => {
    const fields = e.fields
      .map(
        (f) =>
          `${f.name}:${f.type}${f.required ? '!' : ''}${f.enumValues?.length ? `[${f.enumValues.join('|')}]` : ''}${f.relationTo ? `>${f.relationTo}` : ''}`,
      )
      .join(', ');
    return `- ${e.name} (table ${e.table})${e.description ? ` — ${e.description}` : ''}\n  fields: ${fields}`;
  });
  const endpointLines = spec.endpoints.map(
    (ep) => `- ${ep.method} ${ep.path} [${ep.auth}] ${ep.entity}${ep.description ? ` — ${ep.description}` : ''}`,
  );
  const pageLines = spec.pages.map(
    (p) =>
      `- ${p.route} "${p.title}" (${p.type})${p.entity ? ` entity ${p.entity}` : ''} slug ${p.slug}`,
  );

  const overhead = header.length + '\nENTITIES:\n\nENDPOINTS:\n\nPAGES:'.length + 6;
  const contentBudget = Math.max(600, maxChars - overhead);
  // Guarantee endpoints and pages always survive; cap entity notes to the remaining budget.
  const endpointBudget = Math.min(Math.max(300, Math.floor(contentBudget * 0.35)), endpointLines.join('\n').length);
  const pageBudget = Math.min(Math.max(200, Math.floor(contentBudget * 0.25)), pageLines.join('\n').length);
  const entityBudget = Math.max(150, contentBudget - endpointBudget - pageBudget);

  const text = [
    header,
    'ENTITIES:',
    fitLines(entityLines, entityBudget),
    'ENDPOINTS:',
    fitLines(endpointLines, endpointBudget),
    'PAGES:',
    fitLines(pageLines, pageBudget),
  ].join('\n');
  return text.length > maxChars ? `${text.slice(0, Math.max(0, maxChars - 12))}\n…(dipotong)` : text;
}

export interface ClientScreenSource {
  slug: string;
  title: string;
  description: string;
  hasHtml: boolean;
  compactedHtml: string;
}

/**
 * Strip non-visual editor attributes (`data-uid`), HTML comments, and redundant
 * whitespace while preserving 100% of tags, Tailwind classes, styles, icons,
 * images, `data-nav`, `data-shared-part`, and copy so the AI can port Canvas
 * designs faithfully without wasting tokens.
 */
export function compactHtmlForClient(html: string): string {
  if (!html?.trim()) return '';
  return html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\s+data-uid=(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/>\s*\r?\n\s*</g, '><')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

export function loadScreensForClient(projectId: string): ClientScreenSource[] {
  const rows = db
    .select()
    .from(screens)
    .where(eq(screens.projectId, projectId))
    .orderBy(asc(screens.orderIndex))
    .all();
  return rows.map((s) => ({
    slug: s.slug,
    title: s.title,
    description: s.description || '',
    hasHtml: Boolean(s.htmlContent?.trim()),
    compactedHtml: compactHtmlForClient(s.htmlContent || ''),
  }));
}

/**
 * Partition screens into token-safe batches so every designed screen gets its
 * actual Canvas HTML passed to the client generator instead of a heading-only
 * digest. Small projects fit in a single batch; large multi-screen projects
 * split cleanly across sequential passes.
 */
export function buildClientScreenBatches(
  list: ClientScreenSource[],
  maxBatchChars = 40_000,
  maxPerScreen = 30_000,
): ClientScreenSource[][] {
  if (!list.length) return [[]];
  const batches: ClientScreenSource[][] = [];
  let current: ClientScreenSource[] = [];
  let currentSize = 0;

  for (const s of list) {
    const htmlLen = Math.min(s.compactedHtml.length, maxPerScreen);
    const entrySize = htmlLen + (s.description ? Math.min(s.description.length, 300) : 0) + 160;
    if (current.length > 0 && currentSize + entrySize > maxBatchChars) {
      batches.push(current);
      current = [];
      currentSize = 0;
    }
    current.push(s);
    currentSize += entrySize;
  }
  if (current.length) batches.push(current);
  return batches;
}

export function formatClientScreensBlock(
  list: ClientScreenSource[],
  maxPerScreen = 30_000,
): string {
  if (!list.length) return '(no screens designed yet — infer UI from spec & project description)';
  return list
    .map((s) => {
      const header = `### SCREEN: "${s.title}" (slug: ${s.slug}, status: ${s.hasHtml ? 'designed' : 'planned'})${
        s.description ? `\nDescription: ${s.description.slice(0, 300)}` : ''
      }`;
      if (!s.hasHtml || !s.compactedHtml) {
        return `${header}\n(No Canvas HTML yet — design this page to match the visual system and shared layout of the other screens.)`;
      }
      const html =
        s.compactedHtml.length > maxPerScreen
          ? `${s.compactedHtml.slice(0, maxPerScreen)}\n<!-- ...truncated for token limit; preserve same layout & style to finish page -->`
          : s.compactedHtml;
      return `${header}\nCANVAS HTML (PORT 1:1 — preserve layout, Tailwind classes, colors, icons, images & copy):\n\`\`\`html\n${html}\n\`\`\``;
    })
    .join('\n\n');
}

export function screensDigestForSpec(ctx: SpecContext): string {
  return ctx.screens
    .map(
      (s) =>
        `- slug: ${s.slug} | title: ${s.title} | ${s.hasHtml ? 'designed' : 'planned'}${s.description ? ` | desc: ${s.description.slice(0, 200)}` : ''}\n  content: ${s.digest}`,
    )
    .join('\n');
}

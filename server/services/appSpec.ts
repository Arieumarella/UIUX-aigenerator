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

/** Compact, token-bounded view of a spec for prompt injection. */
export function specDigest(spec: AppSpec, maxChars = 6000): string {
  const lines: string[] = [];
  lines.push(`APP: ${spec.appName}${spec.description ? ` — ${spec.description}` : ''}`);
  lines.push(`PRESET: ${spec.preset}`);
  lines.push(`AUTH: ${spec.auth.strategy} (roles: ${spec.auth.roles.join(', ')})`);
  lines.push('ENTITIES:');
  for (const e of spec.entities) {
    const fields = e.fields
      .map(
        (f) =>
          `${f.name}:${f.type}${f.required ? '!' : ''}${f.enumValues?.length ? `[${f.enumValues.join('|')}]` : ''}${f.relationTo ? `>${f.relationTo}` : ''}`,
      )
      .join(', ');
    lines.push(`- ${e.name} (table ${e.table})${e.description ? ` — ${e.description}` : ''}\n  fields: ${fields}`);
  }
  lines.push('ENDPOINTS:');
  for (const ep of spec.endpoints) {
    lines.push(`- ${ep.method} ${ep.path} [${ep.auth}] ${ep.entity}${ep.description ? ` — ${ep.description}` : ''}`);
  }
  lines.push('PAGES:');
  for (const p of spec.pages) {
    lines.push(`- ${p.route} "${p.title}" (${p.type})${p.entity ? ` entity ${p.entity}` : ''} slug ${p.slug}`);
  }
  const text = lines.join('\n');
  return text.length > maxChars ? `${text.slice(0, maxChars)}\n…(dipotong)` : text;
}

export function screensDigestForSpec(ctx: SpecContext): string {
  return ctx.screens
    .map(
      (s) =>
        `- slug: ${s.slug} | title: ${s.title} | ${s.hasHtml ? 'designed' : 'planned'}${s.description ? ` | desc: ${s.description.slice(0, 200)}` : ''}\n  content: ${s.digest}`,
    )
    .join('\n');
}

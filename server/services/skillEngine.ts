import { db } from '../db/index.js';
import { skills, projects, screens } from '../db/schema.js';
import { eq, inArray, and } from 'drizzle-orm';
import type { JobType } from '../../shared/types.js';

const SCOPE_TO_ROLES: Record<string, string[]> = {
  generate: ['designerModel'],
  patch: ['patcherModel'],
  autofix: ['patcherModel'],
  compile: ['compilerModel'],
};

export function pickModelForJob(jobType: JobType, cfg: { architectModel: string; designerModel: string; patcherModel: string; compilerModel: string }): string {
  switch (jobType) {
    case 'prd_questions':
    case 'prd_generate':
    case 'extract_plan':
      return cfg.architectModel;
    case 'generate_screen':
    case 'generate_state':
      return cfg.designerModel;
    case 'apply_comments':
    case 'autofix':
      return cfg.patcherModel;
    case 'compile_code':
      return cfg.compilerModel;
    default:
      return cfg.designerModel;
  }
}

export function pickModelForRole(role: string, cfg: { architectModel: string; designerModel: string; patcherModel: string; compilerModel: string }): string {
  const map: Record<string, string> = {
    architectModel: cfg.architectModel, designerModel: cfg.designerModel,
    patcherModel: cfg.patcherModel, compilerModel: cfg.compilerModel,
  };
  return map[role] || cfg.designerModel;
}

// Build system prompt: role directive + DNA + enabled skills filtered by task scope
export function composeSystemPrompt(
  jobType: JobType,
  projectId?: string,
  screenId?: string,
  extra?: { screenContext?: string; assetManifest?: string },
): string {
  const scopes = SCOPE_MAP[jobType] || ['generate'];
  const parts: string[] = [`You are the KanvasForge ${ROLE_NAME[jobType] || 'AI Design'} Agent.`];

  if (projectId) {
    const project = db.select().from(projects).where(eq(projects.id, projectId)).get();
    if (project) {
      if (project.projectDnaHtml) {
        parts.push(`## Project DNA (canonical extracted design patterns)\n${project.projectDnaHtml.slice(0, 6000)}`);
      }
      const tokens = JSON.parse(project.designTokensJson || '{}');
      if (Object.keys(tokens).length) {
        parts.push(`## Design Tokens\n${JSON.stringify(tokens)}`);
      }
      if (extra?.screenContext) parts.push(`## Context\n${extra.screenContext}`);
      if (extra?.assetManifest) parts.push(`## Asset Manifest\n${extra.assetManifest}`);

      // Skills: enabled, matching any scope, not disabled for this project
      const disabled = new Set(JSON.parse(project.disabledSkillIdsJson || '[]'));
      const enabled = db.select().from(skills).where(eq(skills.isEnabled, 1)).all()
        .filter((s) => !disabled.has(s.id))
        .filter((s) => (JSON.parse(s.taskScopesJson) as string[]).some((sc) => scopes.includes(sc)));
      if (enabled.length) {
        parts.push(`## Active Design Skills (MUST follow)\n${enabled.map((s) => s.content).join('\n\n')}`);
      }
    }
  } else {
    // No project context (e.g., PRD questionnaire) — still inject base skills for generation tasks
    const enabled = db.select().from(skills).where(eq(skills.isEnabled, 1)).all()
      .filter((s) => (JSON.parse(s.taskScopesJson) as string[]).some((sc) => scopes.includes(sc)));
    if (enabled.length) {
      parts.push(`## Active Design Skills (MUST follow)\n${enabled.map((s) => s.content).join('\n\n')}`);
    }
  }
  return parts.join('\n\n');
}

const SCOPE_MAP: Record<JobType, string[]> = {
  prd_questions: [], prd_generate: [], extract_plan: ['generate'],
  generate_screen: ['generate'], generate_state: ['generate'],
  apply_comments: ['patch'], autofix: ['autofix', 'patch'], compile_code: ['compile'],
};

const ROLE_NAME: Record<JobType, string> = {
  prd_questions: 'PRD Architect',
  prd_generate: 'PRD Architect',
  extract_plan: 'Screen Planner',
  generate_screen: 'UI Designer',
  generate_state: 'UI Designer',
  apply_comments: 'Surgical Patcher',
  autofix: 'Auto-Fix Linter',
  compile_code: 'Framework Compiler',
};

// ---- Project DNA extraction (regex heuristics, 0 tokens) ----
export function extractDna(htmls: string[]): string {
  const counts = new Map<string, number>();
  const bump = (label: string, re: RegExp, html: string) => {
    const m = html.match(re);
    if (m) counts.set(label, (counts.get(label) || 0) + 1);
  };
  const palette = new Map<string, number>();
  const classes = new Map<string, number>();
  for (const html of htmls) {
    // bg/text colors used
    for (const m of html.matchAll(/(?:bg|text|border)-(?:\[)?(#[0-9a-fA-F]{3,8})/g)) {
      palette.set(m[1].toLowerCase(), (palette.get(m[1].toLowerCase()) || 0) + 1);
    }
    // gradient classes
    bump('gradient', /bg-gradient|bg-linear/, html);
    bump('dark-mode', /dark:/, html);
    bump('rounded', /rounded/, html);
    bump('shadow', /shadow/, html);
    bump('backdrop-blur', /backdrop-blur/, html);
    bump('badge', /inline-flex items-center (?:gap-1 )?(?:px-|rounded-full)/, html);
    // common utility signatures
    for (const m of html.matchAll(/class="([^"]{10,200})"/g)) {
      for (const cls of m[1].split(/\s+/)) {
        if (cls.length > 2 && !cls.startsWith('data-')) classes.set(cls, (classes.get(cls) || 0) + 1);
      }
    }
  }
  const topClasses = [...classes.entries()].sort((a, b) => b[1] - a[1]).slice(0, 40).map(([c]) => c);
  const colors = [...palette.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([hex, n]) => `${hex} (x${n})`);
  const lines = [
    '<!-- Project DNA extracted from existing screens -->',
    colors.length ? `- Color palette in use: ${colors.join(', ')}` : '',
    topClasses.length ? `- Recurring utility classes: ${topClasses.join(' ')}` : '',
    `- Visual language markers: ${[...counts.entries()].filter(([, n]) => n > 0).map(([k]) => k).join(', ') || 'minimal'}`,
  ];
  return lines.filter(Boolean).join('\n');
}

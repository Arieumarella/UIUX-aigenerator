import { db } from '../db/index.js';
import { skills, projects, screens } from '../db/schema.js';
import { eq, asc } from 'drizzle-orm';
import type { JobType } from '../../shared/types.js';
import { extractSharedParts } from './htmlDom.js';

export function pickModelForJob(
  jobType: JobType,
  cfg: {
    architectModel: string;
    designerModel: string;
    patcherModel: string;
    compilerModel: string;
    visionModel?: string;
  },
): string {
  switch (jobType) {
    case 'prd_questions':
    case 'prd_generate':
    case 'extract_plan':
    case 'plan_screens':
      return cfg.architectModel;
    case 'generate_screen':
    case 'generate_state':
    case 'generate_variations':
      return cfg.designerModel;
    case 'vision_to_ui':
      return cfg.visionModel || cfg.designerModel;
    case 'apply_comments':
    case 'autofix':
      return cfg.patcherModel;
    case 'chat_edit':
      return cfg.patcherModel || cfg.designerModel;
    case 'compile_code':
    case 'gen_app_db':
    case 'gen_app_api':
    case 'gen_app_infra':
    case 'build_app':
      return cfg.compilerModel;
    case 'extract_app_spec':
      return cfg.architectModel;
    case 'gen_app_client':
      return cfg.designerModel;
    default:
      return cfg.designerModel;
  }
}

export function pickModelForRole(
  role: string,
  cfg: { architectModel: string; designerModel: string; patcherModel: string; compilerModel: string },
): string {
  const map: Record<string, string> = {
    architectModel: cfg.architectModel,
    designerModel: cfg.designerModel,
    patcherModel: cfg.patcherModel,
    compilerModel: cfg.compilerModel,
  };
  return map[role] || cfg.designerModel;
}

export interface ScreenContextHint {
  platform?: string;
  slug?: string;
  title?: string;
  description?: string;
  instruction?: string;
}

export function detectScreenContexts(hint: ScreenContextHint): Set<string> {
  const ctx = new Set<string>(['always']);
  const text = `${hint.slug || ''} ${hint.title || ''} ${hint.description || ''} ${hint.instruction || ''}`.toLowerCase();

  if (
    hint.platform === 'mobile' ||
    /\b(mobile|ios|android|tab-bar|bottom-nav|onboarding-app|wallet-app)\b/.test(text)
  ) {
    ctx.add('mobile');
  }
  if (
    /\b(dashboard|admin|analytics|overview|report|reports|orders|customers|products|inventory|users|billing|audit|manage|backoffice|crud|table|metrics|crm|erp|cms|panel)\b/.test(
      text,
    ) ||
    text.includes('admin-') ||
    text.includes('manage-') ||
    text.includes('kelola')
  ) {
    ctx.add('dashboard');
  }
  if (
    /\b(home|landing|index|pricing|features|about|waitlist|showcase|marketing|hero|promo|beranda|publik)\b/.test(
      text,
    )
  ) {
    ctx.add('landing');
  }
  if (
    /\b(login|signin|signup|register|auth|settings|profile|preferences|checkout|payment|form|wizard|onboarding)\b/.test(
      text,
    )
  ) {
    ctx.add('forms');
  }
  return ctx;
}

const FAST_MODE_SKILL_IDS = new Set([
  '01-design-system-guard',
  '03-semantic-dom-pins',
  '05-content-asset-hygiene',
  '06-surgical-patcher',
  '07-framework-compiler',
  '11-antislop-negative-filter',
  '17-anthropic-aesthetic-direction',
]);

// App-builder scopes must survive fast mode: a trimmed design prompt must not lose backend rules.
const FAST_MODE_EXEMPT_SCOPES = new Set(['spec', 'db', 'api', 'client', 'infra']);

function pickActiveSkills(
  scopes: string[],
  disabled: Set<string>,
  activeContexts: Set<string>,
  fastMode?: boolean,
) {
  return db
    .select()
    .from(skills)
    .where(eq(skills.isEnabled, 1))
    .orderBy(asc(skills.sortOrder))
    .all()
    .filter((s) => !disabled.has(s.id))
    .filter((s) => (JSON.parse(s.taskScopesJson) as string[]).some((sc) => scopes.includes(sc)))
    .filter((s) => {
      let tags: string[] = ['always'];
      try {
        const parsed = JSON.parse(s.contextTagsJson || '["always"]');
        if (Array.isArray(parsed) && parsed.length) tags = parsed;
      } catch {
        tags = ['always'];
      }
      const matchesContext = tags.includes('always') || tags.some((t) => activeContexts.has(t));
      if (!matchesContext) return false;
      if (!fastMode) return true;
      const isSpecialist = !tags.includes('always');
      const scopesOfSkill = JSON.parse(s.taskScopesJson) as string[];
      const isAppBuilderSkill = scopesOfSkill.some((sc) => FAST_MODE_EXEMPT_SCOPES.has(sc));
      return s.isSystem === 0 || FAST_MODE_SKILL_IDS.has(s.id) || isSpecialist || isAppBuilderSkill;
    });
}

// Build system prompt: role directive + DNA + enabled skills filtered by task scope & screen context
export function composeSystemPrompt(
  jobType: JobType,
  projectId?: string,
  screenId?: string,
  extra?: {
    screenContext?: string;
    assetManifest?: string;
    fastMode?: boolean;
    screenHint?: ScreenContextHint;
    layoutOverride?: string;
    groupShellHtml?: string;
  },
): string {
  const scopes = SCOPE_MAP[jobType] || ['generate'];
  const parts: string[] = [`You are the KanvasForge ${ROLE_NAME[jobType] || 'AI Design'} Agent.`];
  const disabled = new Set<string>();
  const dnaCap = extra?.fastMode ? 2500 : 5000;

  let hint: ScreenContextHint = { ...(extra?.screenHint || {}) };
  if (screenId && (!hint.slug || !hint.title)) {
    const scr = db.select().from(screens).where(eq(screens.id, screenId)).get();
    if (scr) {
      hint = {
        slug: hint.slug || scr.slug,
        title: hint.title || scr.title,
        description: hint.description || scr.description || undefined,
        instruction: hint.instruction,
      };
    }
  }

  if (projectId) {
    const project = db.select().from(projects).where(eq(projects.id, projectId)).get();
    if (project) {
      hint.platform = hint.platform || project.platform;
      if (project.projectDnaHtml) {
        const hasGroupLayout = Boolean(extra?.layoutOverride?.trim() || extra?.groupShellHtml?.trim());
        const rawDna = hasGroupLayout
          ? project.projectDnaHtml.replace(/\n### Canonical Shared Layout Parts[\s\S]*$/, '')
          : project.projectDnaHtml;
        if (rawDna.trim()) {
          parts.push(`## Project DNA (canonical extracted design patterns)\n${rawDna.slice(0, dnaCap)}`);
        }
      }
      if (extra?.layoutOverride?.trim() || extra?.groupShellHtml?.trim()) {
        const groupLines = ['## Group Layout Override (MUST follow for this screen group instead of public navbar)'];
        if (extra?.layoutOverride?.trim()) groupLines.push(extra.layoutOverride.trim());
        if (extra?.groupShellHtml?.trim()) {
          groupLines.push(`### Canonical Group Shared Layout Parts (reuse identically across this group)\n${extra.groupShellHtml.trim()}`);
        }
        parts.push(groupLines.join('\n\n'));
      }
      const tokens = JSON.parse(project.designTokensJson || '{}');
      if (Object.keys(tokens).length) {
        parts.push(`## Design Tokens\n${JSON.stringify(tokens)}`);
      }
      if (extra?.screenContext) parts.push(`## Context\n${extra.screenContext}`);
      if (extra?.assetManifest) parts.push(`## Asset Manifest\n${extra.assetManifest}`);
      for (const id of JSON.parse(project.disabledSkillIdsJson || '[]') as string[]) {
        disabled.add(id);
      }
    }
  } else {
    if (extra?.screenContext) parts.push(`## Context\n${extra.screenContext}`);
    if (extra?.assetManifest) parts.push(`## Asset Manifest\n${extra.assetManifest}`);
  }

  const activeContexts = detectScreenContexts(hint);
  const enabled = pickActiveSkills(scopes, disabled, activeContexts, extra?.fastMode);
  if (enabled.length) {
    parts.push(`## Active Design Skills (MUST follow)\n${enabled.map((s) => s.content).join('\n\n')}`);
  }
  return parts.join('\n\n');
}

const SCOPE_MAP: Record<JobType, string[]> = {
  prd_questions: [],
  prd_generate: [],
  extract_plan: ['generate'],
  plan_screens: [],
  generate_screen: ['generate'],
  generate_state: ['generate'],
  generate_variations: ['generate'],
  vision_to_ui: ['generate'],
  apply_comments: ['patch'],
  autofix: ['autofix', 'patch'],
  chat_edit: ['generate', 'patch'],
  compile_code: ['compile'],
  extract_app_spec: ['spec'],
  gen_app_db: ['db'],
  gen_app_api: ['api'],
  gen_app_client: ['generate', 'compile', 'client'],
  gen_app_infra: ['infra'],
  build_app: [],
};

const ROLE_NAME: Record<JobType, string> = {
  prd_questions: 'PRD Architect',
  prd_generate: 'PRD Architect',
  extract_plan: 'Screen Planner',
  plan_screens: 'Multi-Screen Architect',
  generate_screen: 'UI Designer',
  generate_state: 'UI Designer',
  generate_variations: 'UI Variations Designer',
  vision_to_ui: 'Vision Reference-to-UI Designer',
  apply_comments: 'Surgical Patcher',
  autofix: 'Auto-Fix Linter',
  chat_edit: 'Interactive UI Editor',
  compile_code: 'Framework Compiler',
  extract_app_spec: 'Application Architect',
  gen_app_db: 'Database Engineer',
  gen_app_api: 'Backend Engineer',
  gen_app_client: 'Frontend Engineer',
  gen_app_infra: 'DevOps Engineer',
  build_app: 'App Assembler',
};

// ---- Project DNA extraction (regex + shared DOM heuristics, 0 tokens) ----
export function extractDna(htmls: string[]): string {
  const counts = new Map<string, number>();
  const bump = (label: string, re: RegExp, html: string) => {
    const m = html.match(re);
    if (m) counts.set(label, (counts.get(label) || 0) + 1);
  };
  const palette = new Map<string, number>();
  const classes = new Map<string, number>();
  for (const html of htmls) {
    for (const m of html.matchAll(/(?:bg|text|border)-(?:\[)?(#[0-9a-fA-F]{3,8})/g)) {
      palette.set(m[1].toLowerCase(), (palette.get(m[1].toLowerCase()) || 0) + 1);
    }
    bump('gradient', /bg-gradient|bg-linear/, html);
    bump('dark-mode', /dark:/, html);
    bump('rounded', /rounded/, html);
    bump('shadow', /shadow/, html);
    bump('backdrop-blur', /backdrop-blur/, html);
    bump('badge', /inline-flex items-center (?:gap-1 )?(?:px-|rounded-full)/, html);
    for (const m of html.matchAll(/class="([^"]{10,200})"/g)) {
      for (const cls of m[1].split(/\s+/)) {
        if (cls.length > 2 && !cls.startsWith('data-')) classes.set(cls, (classes.get(cls) || 0) + 1);
      }
    }
  }
  const topClasses = [...classes.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 40)
    .map(([c]) => c);
  const colors = [...palette.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12)
    .map(([hex, n]) => `${hex} (x${n})`);

  const lines = [
    '<!-- Project DNA extracted from existing screens -->',
    colors.length ? `- Color palette in use: ${colors.join(', ')}` : '',
    topClasses.length ? `- Recurring utility classes: ${topClasses.join(' ')}` : '',
    `- Visual language markers: ${[...counts.entries()].filter(([, n]) => n > 0).map(([k]) => k).join(', ') || 'minimal'}`,
  ];

  const firstHtml = htmls.find((h) => h.trim());
  if (firstHtml) {
    const shared = extractSharedParts(firstHtml);
    let partBudget = 4000;
    const partLines: string[] = [];
    for (const p of shared) {
      if (partBudget <= 0) break;
      const snippet = p.html.slice(0, partBudget);
      partBudget -= snippet.length;
      partLines.push(`<!-- shared-part="${p.part}" -->\n${snippet}`);
    }
    if (partLines.length) {
      lines.push(`### Canonical Shared Layout Parts (reuse consistently)\n${partLines.join('\n\n')}`);
    }
  }

  return lines.filter(Boolean).join('\n');
}

/** Auto-populate project DNA once the first screen HTML exists. */
export function ensureProjectDna(projectId: string) {
  const project = db.select().from(projects).where(eq(projects.id, projectId)).get();
  if (!project || project.projectDnaHtml?.trim()) return;
  const rows = db
    .select()
    .from(screens)
    .where(eq(screens.projectId, projectId))
    .orderBy(asc(screens.orderIndex))
    .all()
    .filter((s) => s.htmlContent?.trim());
  if (!rows.length) return;
  const dna = extractDna(rows.map((r) => r.htmlContent));
  db.update(projects).set({ projectDnaHtml: dna, updatedAt: Date.now() }).where(eq(projects.id, projectId)).run();
  db.update(screens).set({ isDnaSource: 1 }).where(eq(screens.id, rows[0].id)).run();
}

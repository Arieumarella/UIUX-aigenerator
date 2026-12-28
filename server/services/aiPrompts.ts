import { db } from '../db/index.js';
import { assets, screens } from '../db/schema.js';
import { eq } from 'drizzle-orm';
import type { ScreenPlanItem } from '../../shared/types.js';

export function assetManifestFor(projectId: string): string {
  const rows = db.select().from(assets).where(eq(assets.projectId, projectId)).all();
  if (!rows.length) return '';
  return rows
    .map(
      (a) =>
        `- id: ${a.id} | url: /api/assets/${a.projectId}/${a.id} | type: ${a.assetType} | label: ${a.label} | usage_note: ${a.usageNote} | original: ${a.originalName}`,
    )
    .join('\n');
}

export function screenContextFor(screenId?: string): string {
  if (!screenId) return '';
  const s = db.select().from(screens).where(eq(screens.id, screenId)).get();
  return s ? `Screen: ${s.title} (slug: ${s.slug})\nCurrent HTML:\n${s.htmlContent.slice(0, 24000)}` : '';
}

function balancedJsonEnd(text: string, start: number): number {
  const stack: string[] = [];
  let inString = false;
  let escaped = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') {
      inString = true;
      continue;
    }
    if (ch === '{' || ch === '[') stack.push(ch === '{' ? '}' : ']');
    else if (ch === '}' || ch === ']') {
      if (stack.pop() !== ch) return -1;
      if (stack.length === 0) return i + 1;
    }
  }
  return -1;
}

/** Safely repair common LLM JSON glitches (trailing commas, raw control chars inside strings) without touching valid JSON. */
function repairJsonText(input: string): string {
  let out = '';
  let inString = false;
  let escaped = false;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (inString) {
      if (escaped) {
        out += ch;
        escaped = false;
      } else if (ch === '\\') {
        out += ch;
        escaped = true;
      } else if (ch === '"') {
        out += ch;
        inString = false;
      } else if (ch === '\n') {
        out += '\\n';
      } else if (ch === '\r') {
        out += '\\r';
      } else if (ch === '\t') {
        out += '\\t';
      } else {
        out += ch;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
      out += ch;
    } else if (ch === ',') {
      // Drop trailing comma before `}` or `]`.
      let j = i + 1;
      while (j < input.length && /\s/.test(input[j])) j++;
      if (input[j] === '}' || input[j] === ']') continue;
      out += ch;
    } else {
      out += ch;
    }
  }
  return out;
}

export function extractJson<T>(content: string): T {
  const raw = content.trim();
  const directCandidates: string[] = [];
  // Prefer outermost fenced block first (handles inner ``` blocks inside JSON strings like README.md).
  const outerFence = raw.match(/^```(?:json)?[ \t]*\r?\n([\s\S]*?)\r?\n[ \t]*```$/);
  if (outerFence) directCandidates.push(outerFence[1].trim());
  const firstFence = raw.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (firstFence) directCandidates.push(firstFence[1].trim());
  directCandidates.push(raw);

  // Pass 1: try direct JSON.parse on all candidates before any repair or substring scan.
  for (const text of directCandidates) {
    try {
      return JSON.parse(text) as T;
    } catch {
      /* try next candidate */
    }
  }

  // Pass 1b: repair trailing commas / unescaped control chars inside JSON strings before falling back to scan.
  for (const text of directCandidates) {
    try {
      return JSON.parse(repairJsonText(text)) as T;
    } catch {
      /* try next candidate */
    }
  }

  // Pass 2: balanced scan only on outerFence / raw (never truncated firstFence) so inner examples never win.
  const scanCandidates = outerFence ? [outerFence[1].trim(), raw] : [raw];
  for (const text of scanCandidates) {
    let attempts = 0;
    for (let i = 0; i < text.length && attempts < 200; i++) {
      const ch = text[i];
      if (ch !== '{' && ch !== '[') continue;
      const end = balancedJsonEnd(text, i);
      if (end === -1) continue;
      attempts++;
      const slice = text.slice(i, end);
      try {
        return JSON.parse(slice) as T;
      } catch {
        try {
          return JSON.parse(repairJsonText(slice)) as T;
        } catch {
          /* try next candidate */
        }
      }
    }
  }
  throw new Error('JSON tidak valid pada output AI');
}

export function PRD_QUESTIONS_PROMPT(initialContext: string): string {
  return `Analyze the user's product idea below and generate a focused questionnaire (6-10 questions) to refine the product requirements. Cover: target users, core features/priorities, visual style & brand personality, data/content models, key screens, integrations, and success criteria. Adapt language (Indonesian/English) to the user's input.
${initialContext ? `\nUser initial context:\n${initialContext.slice(0, 4000)}\n` : ''}
Return STRICT JSON only: {"questions":[{"id":"q1","question":"...","hint":"optional guidance","required":true,"suggestions":["opt1","opt2"],"multiline":false}]}`;
}

export function PRD_GENERATE_PROMPT(content: string, platform: string, stack: string): string {
  const isRaw = content.length > 500;
  return `${
    isRaw
      ? 'Rewrite and structure the following raw product notes/draft PRD into a complete, professional PRD markdown document.'
      : 'Using the questionnaire answers below, generate a complete, professional PRD markdown document.'
  }
Target platform: ${platform}. Target stack: ${stack}. The PRD must be consistent with that platform and stack (screens list must fit ${platform}).
Include sections: Overview & Problem, Goals & Success Metrics, Target Users & Personas, Features & Requirements (MoSCoW), Information Architecture / Screens List, Design Direction (style, colors, typography, tone), Data & Content Model, Integrations, Non-Functional Requirements, Open Questions. Write in the same language as the source material.

SOURCE CONTENT:
${content.slice(0, 30000)}

Return STRICT JSON only: {"prd_markdown":"the complete PRD in markdown","style_preset":"one of: clean-saas, corporate-gov, minimalist-mobile, dark-dashboard, glassmorphism, ecommerce","primary_color":"#hex","design_rationale":"2-3 sentences"}`;
}

export function EXTRACT_PLAN_PROMPT(prd: string, platform: string, stack: string): string {
  return `You are planning the screen inventory for a ${platform} application targeting ${stack}. Read the PRD below and produce a definitive sitemap of user-facing screens.

PRD:
${prd.slice(0, 30000)}

Rules: 4-14 screens max. Include shared layout description in "shared_layout" (navbar/sidebar/footer summary). Each screen needs a concise but specific "description" (what UI sections/blocks it contains, which data it displays) — this description will drive code generation without seeing the full PRD again.

Return STRICT JSON only:
{"screens":[{"slug":"kebab-case-id","title":"Display Title","description":"detailed UI description","priority":1}],"shared_layout":"description of navbar/sidebar/footer shared across screens"}`;
}

export function PLAN_ADDITIONAL_SCREENS_PROMPT(params: {
  projectName: string;
  projectDescription: string;
  platform: string;
  targetStack: string;
  stylePreset: string;
  prdExcerpt: string;
  existingScreens: { slug: string; title: string; description: string; digest: string; isReference: boolean }[];
  userPrompt: string;
  requestedCount?: number;
}): string {
  const existingBlock = params.existingScreens.length
    ? params.existingScreens
        .map(
          (s) =>
            `- [${s.isReference ? 'PRIMARY REFERENCE' : 'EXISTING'}] slug: "${s.slug}" | title: "${s.title}"${
              s.description ? ` | desc: ${s.description.slice(0, 160)}` : ''
            }\n  Content: ${s.digest}`,
        )
        .join('\n')
    : '(no existing screens yet)';

  const targetCountLine =
    params.requestedCount && params.requestedCount >= 1 && params.requestedCount <= 10
      ? `Generate EXACTLY ${params.requestedCount} new cohesive screens.`
      : 'Choose the optimal 3 to 8 new cohesive screens covering every module/entity implied by USER REQUEST and the PRIMARY REFERENCE screens.';

  return `You are planning MULTIPLE brand-new screens to expand an existing UI/UX prototype project.

PROJECT: ${params.projectName}${params.projectDescription ? ` — ${params.projectDescription}` : ''}
PLATFORM: ${params.platform} | TARGET STACK: ${params.targetStack} | STYLE PRESET: ${params.stylePreset}
${params.prdExcerpt.trim() ? `\nPRD EXCERPT:\n${params.prdExcerpt.slice(0, 3000)}\n` : ''}
EXISTING SCREENS IN PROJECT (DO NOT DUPLICATE THESE SLUGS):
${existingBlock}

USER REQUEST:
${params.userPrompt}

TARGET COUNT:
${targetCountLine}

Rules:
1. ALWAYS return at least 1 (maximum 10) brand-new screens in "screens".
2. NEVER reuse any existing slug listed above. If an existing screen (such as "dashboard-admin") currently only contains a login form or different functionality, invent fresh descriptive slugs (e.g. "admin-overview", "admin-kelola-beranda", "admin-kelola-berita", etc.).
3. Carefully inspect the headings, section data-uids, tables, forms, and nav links of the [PRIMARY REFERENCE] screens and design CRUD tables, management forms, KPI cards, filters, and realistic domain copy that directly manage or extend that exact content.
4. Each screen's "description" MUST be 2-4 detailed sentences specifying layout structure, specific UI blocks/columns/fields/modals, realistic domain data, and data-nav links connecting the new screens to each other and back to relevant existing screens.
5. Set "use_separate_layout": true when this batch forms a distinct app shell (for example, an Admin Dashboard / Backoffice with its own left sidebar + topbar, or a standalone Auth flow) separate from the existing public site navbar/footer; set "use_separate_layout": false if these screens share the existing public site layout. Always describe the exact shared navigation shell in "shared_layout" including all new slugs for data-nav links.
6. Write "summary" (1-2 concise sentences) in the same language as USER REQUEST.

Return STRICT JSON only:
{"summary":"...","use_separate_layout":true,"shared_layout":"detailed shared layout & sidebar/navbar links across this group","screens":[{"slug":"unique-kebab-case","title":"Display Title","description":"2-4 detailed sentences"}]}`;
}

export function GENERATE_SCREEN_PROMPT(
  name: string,
  description: string,
  _stack: string,
  style: string,
  prd: string,
  siblings: ScreenPlanItem[],
  item: ScreenPlanItem,
  notes?: string,
  sharedLayout?: string,
  fastMode?: boolean,
): string {
  return `Generate the COMPLETE production-grade UI for one screen.

PROJECT: ${name} — ${description}
STYLE PRESET: ${style}
TARGET STACK CONTEXT: canonical Semantic HTML + Tailwind CSS (framework conversion happens later; generate canonical HTML)
SHARED LAYOUT SPEC: ${sharedLayout?.trim() || 'consistent navbar/sidebar/footer matching Project DNA'}

SITEMAP (all screens; link between them via data-nav to these slugs):
${siblings.map((s) => `- ${s.slug}: ${s.title}`).join('\n')}

PRD EXCERPT (relevant requirements):
${prd.slice(0, fastMode ? 2200 : 4500)}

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
7. Use ONLY the project design tokens (CSS vars / Tailwind config provided in system prompt) for colors, radius, shadows.
8. Keep markup clean and concise — avoid redundant nested wrappers or oversized inline SVGs so rendering stays fast.`;
}

export function GENERATE_STATE_PROMPT(title: string, html: string, stateName: string, description: string): string {
  return `Generate a UI state variant for screen "${title}".
Current HTML:
${html.slice(0, 24000)}

STATE: ${stateName}
DESCRIPTION: ${description || `a sensible ${stateName} state for this screen`}

Return ONLY the full <body> inner HTML for this state (no fences/explanations), keeping identical data-uid naming so pins stay compatible. Apply the state cleanly (e.g., empty states with helpful copy + CTA, loading skeletons, success modals).`;
}

export function APPLY_COMMENTS_PROMPT(
  title: string,
  html: string,
  openComments: { targetUid: string; instruction: string; elementTag: string | null; elementSnippet: string | null }[],
  manifest = '',
): string {
  return `Apply surgical UI edits to screen "${title}" based on pinned design-review comments.

CURRENT HTML:
${html.slice(0, 24000)}

OPEN COMMENTS:
${openComments
  .map(
    (cm, i) =>
      `${i + 1}. target_uid="${cm.targetUid}" (${cm.elementTag}) instruction: ${cm.instruction}\n   element snippet: ${(cm.elementSnippet || '').slice(0, 300)}`,
  )
  .join('\n')}
${manifest ? `\nUPLOADED ASSETS (embed these exact URLs when asked):\n${manifest}` : ''}

Rules:
- Return STRICT JSON only: {"patches":[{"target_uid":"...","action":"replace_outer_html","html":"<full updated element HTML>","summary":"..."}]}
- html must be the complete outer element with ALL original attributes preserved (data-uid, data-shared-part, data-nav, classes) except the changes requested.
- Only include patches for elements that exist in the HTML above. Never touch unrelated elements.`;
}

export function AUTOFIX_PROMPT(
  title: string,
  html: string,
  issues: unknown,
  manifest = '',
  forceFullHtml = false,
): string {
  const outputFormat = forceFullHtml
    ? `Return STRICT JSON only (full_html mode is REQUIRED because some issues are page-level or target elements without a persisted data-uid):
{"mode":"full_html","html":"<complete fixed <body> inner HTML, no <html>/<head>/scripts/fences>","summary":"fix description"}`
    : `Return STRICT JSON only (choose ONE mode):
- If EVERY issue targets an element whose exact data-uid attribute ALREADY exists in CURRENT HTML above:
  {"mode":"patches","patches":[{"target_uid":"existing-data-uid","action":"replace_outer_html","html":"<complete fixed element HTML preserving data-uid/data-shared-part/data-nav>","summary":"fix description"}]}
- If ANY issue is page-level (e.g. horizontal overflow), targets an element WITHOUT a matching data-uid in CURRENT HTML above, or requires updating multiple wrappers:
  {"mode":"full_html","html":"<complete fixed <body> inner HTML, no <html>/<head>/scripts/fences>","summary":"fix description"}`;

  return `Fix ALL of the following design linter/runtime issues on screen "${title}".

CURRENT HTML:
${html.slice(0, 48000)}

LINT ISSUES:
${JSON.stringify(issues, null, 2).slice(0, 6000)}
${manifest ? `\nUPLOADED ASSETS (use these exact URLs when fixing broken-image):\n${manifest}\n` : ''}
Fix rules by issue kind:
- "overflow": eliminate horizontal overflow at mobile & desktop widths by adding overflow-x-hidden on the page wrapper, min-w-0 on flex/grid children, w-full max-w-full instead of rigid wide fixed widths, overflow-x-auto wrappers around wide tables, and break-words on long text/URLs.
- "broken-image": replace broken/missing <img src="..."> with a matching uploaded asset URL above if relevant; otherwise replace the <img> with a clean styled placeholder container (<div class="... flex items-center justify-center bg-slate-100 text-slate-400"><i data-lucide="image" class="w-6 h-6"></i></div>). NEVER use data:image/svg+xml (stripped by sanitizer) or random external image URLs.
- "runtime" (Lucide icon not rendered): replace the invalid data-lucide="..." name with a valid standard Lucide icon name (e.g. layout-dashboard, settings, users, search, check, alert-circle, file-text, home, bell, arrow-right, image, star, shopping-cart).

${outputFormat}`;
}

export function CHAT_EDIT_PROMPT(
  title: string,
  slug: string,
  html: string,
  existingScreens: (ScreenPlanItem & { hasHtml?: boolean; digest?: string })[],
  history: { role: string; content: string }[],
  instruction: string,
  manifest = '',
): string {
  const inventory = existingScreens.length
    ? existingScreens
        .map(
          (s) =>
            `- ${s.slug}: "${s.title}" [${s.hasHtml ? 'designed' : 'planned'}]${
              s.description ? ` — ${s.description.slice(0, 140)}` : ''
            }${s.digest ? ` | Content: ${s.digest}` : ''}`,
        )
        .join('\n')
    : `(single screen: ${slug})`;

  return `Update screen "${title}" (slug: ${slug}) OR create new screens for this project according to the user's instruction.

EXISTING PROJECT SCREENS (all slugs already present; connect links via data-nav="<slug>"):
${inventory}
${manifest ? `\nUPLOADED ASSETS:\n${manifest}\n` : ''}
RECENT CONVERSATION:
${history.map((m) => `${m.role.toUpperCase()}: ${m.content}`).join('\n') || '(none)'}

USER INSTRUCTION:
${instruction}

CURRENT SCREEN HTML (${slug}):
${(html || '(empty screen)').slice(0, 26000)}

Decision rules:
1. mode="patches": use when modifying 1-3 specific existing elements on the current screen (targeted replace_outer_html patches).
2. mode="full_html": use when restructuring or redesigning the current screen's overall layout or adding a section to the current screen (preserving data-uid, data-shared-part, data-nav, and Lucide <i data-lucide="...">).
3. mode="add_screens": use WHENEVER the user asks to add, create, or generate one or more NEW screens/pages (e.g., admin/backend management screens for existing public pages, login/auth, detail views, settings, CRUD panels).
   - Put each new screen in "new_screens": [{"slug":"unique-kebab-case","title":"Display Title","description":"detailed UI sections, tables, forms & features tailored to existing screens"}].
   - NEVER reuse a slug that is already listed in EXISTING PROJECT SCREENS.
   - When adding 2 or more screens, OMIT "html" in "new_screens" (give rich "description" instead so our parallel designer builds all screens fast); only optionally include "html" when adding a single screen.
   - You may ALSO include "patches" for the current screen in the same JSON if you want to link to the new screen(s) via data-nav.
4. Never claim in "reply" that you created new screens unless they are actually present in "new_screens". Always reply in the same language as the user's instruction.

Return STRICT JSON only:
{"mode":"patches"|"full_html"|"add_screens","reply":"concise explanation of what changed or screens added","patches":[{"target_uid":"...","action":"replace_outer_html","html":"...","summary":"..."}],"html":"full body inner HTML when mode is full_html","new_screens":[{"slug":"admin-dashboard","title":"Admin Dashboard","description":"..."}]}`;
}

export function VARIATIONS_PROMPT(
  name: string,
  title: string,
  slug: string,
  style: string,
  currentHtml: string,
  notes?: string,
): string {
  return `Generate 2 DISTINCT design layout variations (A and B) for screen "${title}" (slug: ${slug}) in project "${name}" (style preset: ${style}).
${notes ? `Creative direction from user: ${notes}\n` : ''}
CURRENT HTML (use as content/domain reference, keep realistic domain copy & data-nav slugs):
${currentHtml.slice(0, 14000)}

Rules:
1. Create 2 genuinely different visual/layout directions (e.g., Variation A: clean editorial / spacious hierarchy; Variation B: compact high-density / split-panel layout).
2. Keep valid Tailwind classes, <i data-lucide="..."> icons, data-uid attributes, data-shared-part shells, and data-nav links.
3. Each variation's "html" MUST contain complete <body> inner HTML (no <html>/<head>/scripts/markdown fences).

Return STRICT JSON only:
{"variations":[{"name":"Short Direction Name","rationale":"1-2 sentences explaining the UX trade-off","html":"<full body inner HTML>"}]}`;
}

export function VISION_TO_UI_PROMPT(
  projectName: string,
  stylePreset: string,
  sitemap: ScreenPlanItem[],
  title: string,
  slug: string,
  instructions?: string,
  fidelityMode: 'adapt_brand' | 'faithful' = 'adapt_brand',
  sharedLayout?: string,
): string {
  const modeRule =
    fidelityMode === 'faithful'
      ? 'Mirror the reference image layout, hierarchy, visual density, spacing, and palette closely while writing clean, semantic Tailwind HTML.'
      : `Preserve the structural layout and UX composition of the reference image, but adapt colors, styling, typography, and domain copy to match project "${projectName}" (preset: ${stylePreset}) and its Design Tokens.`;
  return `Convert the attached UI screenshot / wireframe reference into complete, responsive, production-grade Kodingin UI HTML.

PROJECT: ${projectName} (style preset: ${stylePreset})
TARGET SCREEN: "${title}" (slug: ${slug})
SHARED LAYOUT SPEC: ${sharedLayout?.trim() || 'consistent navbar/sidebar/footer'}
FIDELITY MODE: ${modeRule}

SITEMAP SLUGS (connect navigation elements via data-nav="<slug>"):
${sitemap.map((s) => `- ${s.slug}: ${s.title}`).join('\n') || `- ${slug}: ${title}`}
${instructions?.trim() ? `\nADDITIONAL USER INSTRUCTIONS:\n${instructions.trim()}\n` : ''}
Requirements:
1. Output ONLY the <body> inner HTML (no <html>, no <head>, no markdown code fences, no explanations).
2. Reconstruct all visible sections, navigation bars, cards, tables, forms, buttons, and stats accurately using responsive Tailwind CSS utilities.
3. Add unique descriptive data-uid="..." attributes to every meaningful section, card, heading, image, and button; add data-shared-part="..." on top navbar / sidebar / footer shells; add data-nav="<slug>" on links/buttons.
4. Use <i data-lucide="icon-name" class="w-5 h-5"></i> for icons with valid Lucide icon names.
5. Never output scripts, iframes, or inline event handlers; ensure zero horizontal overflow at 390px mobile width.
6. Keep markup clean and concise — avoid redundant nested wrappers so generation and rendering stay fast.`;
}

export function COMPILE_PROMPT(
  project: { name: string; description: string | null; targetStack: string; prdMarkdown: string },
  screens: { title: string; slug: string; htmlContent: string }[],
  manifest: { id: string; projectId: string; filename: string; originalName: string }[],
  stack: string,
  extras?: { tokensCss?: string; fontsHeadTags?: string },
): string {
  const assetRule =
    stack === 'html'
      ? './assets/<filename>'
      : '/assets/<filename>';
  return `Convert this complete Kodingin prototype into production-ready ${stack} code with STRICT 1:1 VISUAL FIDELITY to the Canvas HTML.

PROJECT: ${project.name} — ${project.description || ''}
${extras?.tokensCss ? `\nDESIGN TOKENS CSS (include in global CSS / :root so colors, radius & fonts match the Canvas):\n${extras.tokensCss}\n` : ''}${extras?.fontsHeadTags ? `\nGOOGLE FONTS HEAD TAGS (include in index.html / root layout <head>):\n${extras.fontsHeadTags}\n` : ''}
SCREENS (PORT 1:1 — preserve layout, Tailwind classes, colors, spacing, icons, images & copy):
${screens.map((s) => `### ${s.title} (slug: ${s.slug})\n${s.htmlContent.slice(0, 30000)}`).join('\n\n')}

ASSET MAP (rewrite /api/assets/<projectId>/<id> -> ${assetRule}):
${manifest.map((a) => `/api/assets/${a.projectId}/${a.id} -> ${assetRule.replace('<filename>', a.filename)}`).join('\n') || '(no uploaded assets)'}

Requirements per system skill #07:
1. Preserve exact visual layout, Tailwind CSS classes, colors, gradients, borders, shadows, spacing, section order, icons, images, and real domain copy from every screen above.
2. Component structure: shared layout components for data-shared-part parts; one page/component per screen; idiomatic router links from data-nav; Lucide icon imports for the target stack.
3. Ensure Tailwind CSS, the DESIGN TOKENS CSS variables (:root), and Google Fonts <link> tags are loaded in the generated app so output matches the Canvas pixel-for-pixel.
Return STRICT JSON only: {"files":[{"path":"relative/path","content":"full file content"}]}`;
}

// ---- App Builder prompts (full-stack output) ----

export function APP_SPEC_PROMPT(params: {
  appName: string;
  description: string;
  platform: string;
  presetId: string;
  presetName: string;
  stackDetails?: string;
  screensDigest: string;
  presetList: string;
}): string {
  return `You are designing the application contract (spec) that will be generated from an existing UI prototype.

PROJECT: ${params.appName}${params.description ? ` — ${params.description}` : ''}
PLATFORM: ${params.platform}
TARGET PRESET: ${params.presetId} (${params.presetName})
${params.stackDetails ? `CHOSEN STACK DETAILS:\n${params.stackDetails}\n` : ''}AVAILABLE PRESETS: ${params.presetList}

EXISTING SCREENS (with headings, table columns, form fields and actions extracted from the design):
${params.screensDigest || '(no screens yet — infer from project description)'}

Rules:
1. Derive 3-10 entities from the tables, forms, cards and domain copy actually present in the screens. Never invent unrelated modules.
2. Every entity: PascalCase "name", snake_case plural "table", 3-12 "fields" (name, type one of string|text|number|boolean|date|enum|json|uuid|relation, required, enumValues, relationTo).
3. Endpoints: CRUD per entity plus auth endpoints (register, login, logout, me, change-password) when auth strategy is not supabase. method GET/POST/PUT/PATCH/DELETE, path starting with "/", auth one of public|user|admin.
4. Pages: one entry per existing screen (reuse its slug) plus auth pages when needed. type one of list|form|detail|dashboard|auth|marketing|settings; link "entity" when the page lists or edits an entity; "route" is the frontend path.
5. Descriptions in the same language as the project description (Indonesian or English).
6. No code, no markdown fences.

Return STRICT JSON only:
{"appName":"...","description":"1-2 sentences","auth":{"strategy":"session|jwt|supabase","roles":["admin","user"]},"entities":[{"name":"Product","table":"products","description":"...","fields":[{"name":"title","type":"string","required":true}]}],"endpoints":[{"method":"GET","path":"/api/products","entity":"Product","description":"...","auth":"user"}],"pages":[{"slug":"products","title":"Products","route":"/products","type":"list","entity":"Product"}],"notes":"optional"}`;
}

export function APP_DB_PROMPT(params: {
  presetId: string;
  presetBlock: string;
  ownership: string;
  dbTips?: string;
  isMongo?: boolean;
  spec: string;
  prdExcerpt?: string;
  projectName: string;
}): string {
  const schemaRules = params.isMongo
    ? `1. One collection/model per entity, using exact "table" collection name from the spec. Include typed schema/validation rules, required fields, enum checks, timestamps (created_at, updated_at), and owner reference when auth is used.
2. Create explicit indexes (unique on emails/slugs where implied, and indexes on relation/foreign ObjectIds/refs). Do NOT write SQL CREATE TABLE.`
    : `1. One table per entity, exact "table" name from the spec. Columns: spec fields + id primary key, created_at, updated_at, plus owner/user reference when the project uses auth.
2. Types must match the chosen database & ORM: string/text, integer/numeric, boolean, timestamp/datetime, json/jsonb, uuid/char(36), enum via enum/CHECK constraint, relation via foreign key with ON DELETE CASCADE.
3. Include unique constraints for emails/slugs where the spec implies them, and indexes on foreign keys.`;

  return `Generate the DATABASE layer for a ${params.presetId} / custom-stack application.

STACK CONFIGURATION:
${params.presetBlock}
APP SPEC:
${params.spec}
${params.prdExcerpt ? `\nPRODUCT PLAN / PRD REQUIREMENTS (align schema & constraints with these rules):\n${params.prdExcerpt}\n` : ''}
YOUR FILES (only these paths; other agents own the rest): ${params.ownership}
${params.dbTips || 'Typical: db/schema.ts, db/client.ts, drizzle/0000_init.sql, db/seed.ts, drizzle.config.ts.'}

Rules:
${schemaRules}
4. Seed file: 5-10 realistic rows per entity using the project's domain (${params.projectName}), no lorem ipsum. Make seed idempotent.
5. Read database connection details from environment variables only (matching the chosen language's env mechanism). Never hardcode credentials.
6. Follow idiomatic conventions for the chosen database & ORM strictly. Keep code minimal and runnable; no tests.

Return STRICT JSON only: {"files":[{"path":"relative/path","content":"..."}]}`;
}

export function APP_API_PROMPT(params: {
  presetId: string;
  presetBlock: string;
  ownership: string;
  apiTips?: string;
  spec: string;
  prdExcerpt?: string;
  dbFiles: string;
  projectName: string;
}): string {
  return `Generate the BACKEND/API layer for a ${params.presetId} / custom-stack application.

STACK CONFIGURATION:
${params.presetBlock}
APP SPEC:
${params.spec}
${params.prdExcerpt ? `\nPRODUCT PLAN / PRD REQUIREMENTS (honor business rules, roles, validations & workflows):\n${params.prdExcerpt}\n` : ''}
DATABASE FILES ALREADY WRITTEN (mirror these names/models/tables/columns exactly):
${params.dbFiles}

YOUR FILES (only these paths; other agents own the rest): ${params.ownership}
${params.apiTips || 'Typical: server/index.ts, server/app.ts, server/env.ts, server/middleware/auth.ts, server/routes/<entity>.ts, server/routes/auth.ts, server/lib/validation.ts.'}

Rules:
1. Implement EVERY endpoint in the spec using idiomatic patterns of the chosen backend framework (e.g., Laravel Controllers/Routes, CI3/CI4 Controllers/Models, Go Gin/Fiber handlers, Rust Axum/Actix routers, FastAPI routers, Hono/Express routes). RESTful paths exactly as written.
2. Strict request validation using the chosen stack's native/idiomatic validator (Zod, FormRequest, CI validation, go-playground/validator, serde+validator, Pydantic). Return JSON errors {error:"..."} with proper HTTP status codes (400/401/403/404/409/422).
3. Auth: secure password hashing (bcrypt/argon2/scrypt), session/JWT/framework-native auth middleware enforcing the spec's auth level (public|user|admin).
4. Parameterized queries / ORM query builders only (no string-concatenated SQL or unvalidated NoSQL filter injection). Enforce ownership: users may only read/write their own rows unless role is admin.
5. CORS configured via env (e.g. APP_ORIGIN / CORS_ORIGIN), request size limits, no stack traces leaked in responses.
6. Read all secrets and DB config from environment variables only. Never hardcode.
7. Include a clean health endpoint (/api/health) and clean application entrypoint / router registration.

Return STRICT JSON only: {"files":[{"path":"relative/path","content":"..."}]}`;
}

export function APP_CLIENT_PROMPT(params: {
  presetId: string;
  presetBlock: string;
  ownership: string;
  clientTips?: string;
  spec: string;
  prdExcerpt?: string;
  apiFiles?: string;
  screens: string;
  allScreenSummary?: string;
  sharedLayout?: string;
  tokensCss: string;
  fontsHeadTags?: string;
  assetMap?: string;
  projectName: string;
  batchLabel?: string;
}): string {
  return `Generate the FRONTEND layer for a ${params.presetId} / custom-stack application that matches the Kodingin Canvas designs faithfully AND integrates cleanly with the backend.${params.batchLabel ? `\nPASS: ${params.batchLabel}` : ''}

STACK CONFIGURATION:
${params.presetBlock}
APP SPEC (routes, entities, auth):
${params.spec}
${params.prdExcerpt ? `\nPRODUCT PLAN / PRD REQUIREMENTS (honor user flows, roles & feature requirements):\n${params.prdExcerpt}\n` : ''}${params.allScreenSummary ? `\nALL PROJECT PAGES (register routes/nav links for all of these):\n${params.allScreenSummary}\n` : ''}${params.apiFiles ? `\nBACKEND/API FILES ALREADY WRITTEN (match these exact routes, params & JSON shapes):\n${params.apiFiles}\n` : ''}${params.sharedLayout ? `\nSHARED LAYOUT (navbar/sidebar/footer to preserve across pages):\n${params.sharedLayout.slice(0, 2000)}\n` : ''}
DESIGN TOKENS CSS (include these exact custom properties in global CSS / :root so colors, radius & fonts match the Canvas):
${params.tokensCss || '(use colors/classes directly from Canvas HTML)'}
${params.fontsHeadTags ? `\nGOOGLE FONTS HEAD TAGS (include these in index.html / root layout <head>):\n${params.fontsHeadTags}\n` : ''}
ASSET MAP (rewrite every /api/assets/<projectId>/<id> URL from Canvas HTML to the target path below):
${params.assetMap || '(no uploaded assets)'}

SOURCE SCREENS — ACTUAL CANVAS HTML (port visual design 1:1):
${params.screens}

YOUR FILES (only these paths; other agents own the rest): ${params.ownership}
${params.clientTips || 'Typical: src/main.tsx, src/App.tsx, src/lib/api.ts, src/lib/auth.ts, src/components/*.tsx, src/pages/*.tsx.'}

Rules:
1. STRICT VISUAL FIDELITY: Port every designed screen's ACTUAL Canvas HTML structure, Tailwind CSS classes, colors, gradients, borders, shadows, spacing, section order, cards, hero banners, tables, forms, typography, and real domain copy (Indonesian/English) 1:1 into the chosen frontend framework (React Router, Next.js App Router, Vue Router, Laravel Blade, CI3/CI4 Views, HTML+Tailwind). Do NOT downgrade a rich Canvas design into a generic plain CRUD table or bare scaffold.
2. Convert HTML syntax idiomatically: class->className & for->htmlFor in JSX, <i data-lucide="name"> -> proper Lucide icon components/imports (or Lucide script in Blade/PHP/HTML), data-nav="slug" -> real router links matching the spec routes, and extract shared data-shared-part shells (navbar/sidebar/footer) into reusable layout components so every page shares the exact Canvas chrome.
3. Styling & Fonts: Ensure Tailwind CSS is properly loaded/configured for the stack AND include the DESIGN TOKENS CSS variables + Google Fonts <link> tags in the root layout / index.html / global stylesheet so rendered output looks identical to the Canvas.
4. Assets: Replace every /api/assets/<projectId>/<id> URL with the exact mapped path from ASSET MAP above.
5. Responsive down to 390px, no horizontal overflow, visible hover/focus states, accessible labels and semantic landmarks.
6. Handle loading, empty, error (with retry), and success states cleanly while keeping the Canvas visual shell intact.
7. Auth: login/register/logout flows wired to the backend auth strategy, protected routes guard unauthorized access.
8. Centralize API calls/clients cleanly; wire data-driven tables/cards/forms directly to backend endpoints (only use graceful empty/fallback UI if API has no data yet). Do not invent endpoints outside the spec.

Return STRICT JSON only: {"files":[{"path":"relative/path","content":"..."}]}`;
}

export function APP_CLIENT_BATCH_PROMPT(params: {
  presetId: string;
  presetBlock: string;
  ownership: string;
  clientTips?: string;
  spec: string;
  existingClientFiles: string;
  screens: string;
  assetMap?: string;
  batchLabel: string;
}): string {
  return `Continue generating the FRONTEND layer for a ${params.presetId} / custom-stack application.
PASS: ${params.batchLabel}

STACK CONFIGURATION:
${params.presetBlock}
APP SPEC (routes, entities, auth):
${params.spec}

EXISTING CLIENT FILES ALREADY WRITTEN (reuse these exact layout components, CSS tokens, API client & routing conventions — only update the router/nav file if needed to register the new pages):
${params.existingClientFiles}

ASSET MAP (rewrite every /api/assets/<projectId>/<id> URL from Canvas HTML to the target path below):
${params.assetMap || '(no uploaded assets)'}

REMAINING SOURCE SCREENS — ACTUAL CANVAS HTML (port visual design 1:1):
${params.screens}

YOUR FILES (only these paths): ${params.ownership}
${params.clientTips || ''}

Rules:
1. STRICT VISUAL FIDELITY: Port every screen above 1:1 from its Canvas HTML — preserve layout, Tailwind classes, colors, gradients, shadows, spacing, section order, icons, images, and real copy. Never downgrade to a generic table or stub.
2. Convert HTML syntax idiomatically for the chosen framework, reuse the existing shared layout/components and API client, and replace /api/assets/... URLs using ASSET MAP.
3. Return ONLY the new page/component files for the screens in this pass (plus updated router/routes file if you must register their routes). Do NOT rewrite unrelated existing files.
4. Keep visual wiring, responsive layout (390px+), loading/empty/error states, and real backend API integration consistent with the first pass.

Return STRICT JSON only: {"files":[{"path":"relative/path","content":"..."}]}`;
}

export function APP_INFRA_PROMPT(params: {
  presetId: string;
  presetBlock: string;
  ownership: string;
  infraTips?: string;
  spec: string;
  prdExcerpt?: string;
  fileList: string;
  projectName: string;
}): string {
  return `Generate the INFRASTRUCTURE + manifests for a ${params.presetId} / custom-stack application.

STACK CONFIGURATION:
${params.presetBlock}
APP SPEC SUMMARY:
${params.spec}
${params.prdExcerpt ? `\nPRODUCT PLAN / PRD SUMMARY:\n${params.prdExcerpt}\n` : ''}
FILES ALREADY GENERATED BY OTHER AGENTS (reference these exact paths/commands, do not rewrite them):
${params.fileList}

YOUR FILES (only these paths): ${params.ownership}
${params.infraTips || 'Required: package.json, README.md, .env.example, Dockerfile, compose.yaml, .gitignore.'}

Rules:
1. Dependency manifests MUST match the chosen stack accurately (e.g., package.json for Node/JS/TS, composer.json for PHP Laravel/CI, go.mod for Go, Cargo.toml for Rust, requirements.txt for Python; if decoupled frontend + backend, put manifests in their respective folders or root as structured above). No lockfiles.
2. Dockerfile(s): multi-stage / slim runtime tailored to the chosen runtime (PHP 8.3 FPM/Apache, Go static binary, Rust release binary, Python 3.12, or Node 22), non-root user where practical, clear CMD.
3. compose.yaml: app service(s) + chosen database service (PostgreSQL / MySQL / MariaDB / MongoDB / Redis / or volume for SQLite) with healthcheck and named volume; env_file .env; no secrets inline.
4. .env.example: every environment variable read by the generated backend & frontend with safe placeholder values.
5. README.md: prerequisites, env setup, migrate + seed + dev + build + docker compose commands specific to the chosen stack, default admin credentials note, and API base URL. Same language as the project description.
6. Production deploy guidance: reverse proxy/TLS note, database backup command, health endpoint path (/api/health).

Return STRICT JSON only: {"files":[{"path":"relative/path","content":"..."}]}`;
}

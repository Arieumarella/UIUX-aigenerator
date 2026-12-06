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

export function extractJson<T>(content: string): T {
  let text = content.trim();
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fence) text = fence[1].trim();
  const start = text.search(/[[{]/);
  if (start > 0) text = text.slice(start);
  const lastBrace = Math.max(text.lastIndexOf('}'), text.lastIndexOf(']'));
  if (lastBrace !== -1) text = text.slice(0, lastBrace + 1);
  return JSON.parse(text) as T;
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
): string {
  return `Generate the COMPLETE production-grade UI for one screen.

PROJECT: ${name} — ${description}
STYLE PRESET: ${style}
TARGET STACK CONTEXT: canonical Semantic HTML + Tailwind CSS (framework conversion happens later; generate canonical HTML)
SHARED LAYOUT SPEC: ${sharedLayout?.trim() || 'consistent navbar/sidebar/footer matching Project DNA'}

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
  manifest: string,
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

export function AUTOFIX_PROMPT(title: string, html: string, issues: unknown): string {
  return `Fix the following design linter/runtime issues on screen "${title}".

CURRENT HTML:
${html.slice(0, 24000)}

LINT ISSUES:
${JSON.stringify(issues, null, 2).slice(0, 6000)}

Fix root causes cleanly (prefer adding min-w-0/overflow handling/contrast-compliant token classes) while keeping data-uid attributes intact.
Return STRICT JSON only: {"patches":[{"target_uid":"...","action":"replace_outer_html","html":"...","summary":"fix description"}]}`;
}

export function CHAT_EDIT_PROMPT(
  title: string,
  slug: string,
  html: string,
  sitemap: ScreenPlanItem[],
  history: { role: string; content: string }[],
  instruction: string,
  manifest: string,
): string {
  return `Update screen "${title}" (slug: ${slug}) according to the user's iterative design prompt.

SITEMAP SLUGS (use data-nav for navigation links):
${sitemap.map((s) => `- ${s.slug}: ${s.title}`).join('\n') || '(single screen)'}
${manifest ? `\nUPLOADED ASSETS:\n${manifest}\n` : ''}
RECENT CONVERSATION:
${history.map((m) => `${m.role.toUpperCase()}: ${m.content}`).join('\n') || '(none)'}

USER INSTRUCTION:
${instruction}

CURRENT HTML:
${html.slice(0, 26000)}

Decision rules:
- If the request modifies only 1-3 specific existing elements with data-uid, return mode="patches" with targeted replace_outer_html patches.
- If the request restructures layout, adds a new major section, or changes overall page design, return mode="full_html" with the complete updated <body> inner HTML (preserving data-uid, data-shared-part, data-nav, and Lucide <i data-lucide="...">).
- Always reply in the same language as the user's instruction.

Return STRICT JSON only:
{"mode":"patches"|"full_html","reply":"concise explanation of what changed","patches":[{"target_uid":"...","action":"replace_outer_html","html":"...","summary":"..."}],"html":"full body inner HTML when mode is full_html"}`;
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

export function COMPILE_PROMPT(
  project: { name: string; description: string | null; targetStack: string; prdMarkdown: string },
  screens: { title: string; slug: string; htmlContent: string }[],
  manifest: { id: string; projectId: string; filename: string; originalName: string }[],
  stack: string,
): string {
  const assetRule =
    stack === 'html'
      ? './assets/<filename>'
      : '/assets/<filename>';
  return `Convert this complete KanvasForge prototype into production-ready ${stack} code.

PROJECT: ${project.name} — ${project.description || ''}
SCREENS:
${screens.map((s) => `### ${s.title} (slug: ${s.slug})\n${s.htmlContent.slice(0, 12000)}`).join('\n\n')}

ASSET MAP (rewrite /api/assets/<projectId>/<id> -> ${assetRule}):
${manifest.map((a) => `/api/assets/${a.projectId}/${a.id} -> ${a.filename}`).join('\n') || '(no uploaded assets)'}

Requirements per system skill #07. Component structure: shared layout components for data-shared-part parts; one page/component per screen; idiomatic router links from data-nav; lucide icon imports for the target stack.
Return STRICT JSON only: {"files":[{"path":"relative/path","content":"full file content"}]}`;
}

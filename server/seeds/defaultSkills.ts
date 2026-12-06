// 7 Core Skills — VERBATIM from PRD section 7. Idempotent seeder (INSERT OR IGNORE).
export interface DefaultSkill {
  id: string; name: string; taskScopes: string[]; sortOrder: number; content: string;
}

export const DEFAULT_SKILLS: DefaultSkill[] = [
  {
    id: '01-design-system-guard', name: 'Design System Guard', taskScopes: ['generate', 'patch', 'compile'], sortOrder: 1,
    content: `# SKILL: Design System Guard
You MUST strictly obey the provided Project Design Tokens (CSS variables).
1. Use CSS custom properties (\`var(--color-primary)\`, \`var(--color-bg)\`, \`var(--color-surface)\`, \`var(--color-text)\`, \`var(--color-muted)\`, \`var(--color-border)\`, \`var(--radius-md)\`, etc.) or matching Tailwind utility classes mapped to these tokens. Never invent random off-brand hex colors.
2. Maintain a disciplined typographic scale: max 2 font families (Heading + Body), clear size hierarchy (\`text-3xl/4xl\` hero, \`text-xl/2xl\` section, \`text-sm/base\` body, \`text-xs\` metadata).
3. Keep border-radius, shadow elevation, and border widths consistent across all cards, buttons, inputs, and modals.
4. Support Light and Dark modes cleanly by relying on semantic token variables rather than hardcoded \`bg-white\` or \`text-black\` wherever surface/text tokens apply.
5. Never alter shared navigation shells (\`data-shared-part="navbar|sidebar|footer"\`) unless explicitly instructed.`,
  },
  {
    id: '02-ui-ux-hierarchy', name: 'UI/UX Visual Hierarchy', taskScopes: ['generate'], sortOrder: 2,
    content: `# SKILL: UI/UX Visual Hierarchy
Design like a senior product designer creating a production-grade interface:
1. Enforce an 8px/4px spacing rhythm (\`p-4\`, \`p-6\`, \`gap-4\`, \`gap-6\`, \`space-y-6\`). Give sections generous breathing room; avoid cramped borders and visual clutter.
2. Establish a single unmistakable Primary CTA per viewport/section; demote secondary actions to subtle outline or ghost buttons.
3. Group related information using subtle surfaces, whitespace, and clear alignment rather than heavy boxed outlines everywhere.
4. Ensure accessible readability: minimum WCAG AA contrast (>= 4.5:1 for normal text, >= 3:1 for large text/icons) and clear focus/hover states on interactive elements.
5. For dashboards and data views, use crisp KPI cards, scannable tables with aligned numbers (\`tabular-nums\`), status badges, and realistic filtering/search controls.`,
  },
  {
    id: '03-semantic-dom-pins', name: 'Semantic DOM & Click-to-Pin Contract', taskScopes: ['generate', 'patch', 'autofix'], sortOrder: 3,
    content: `# SKILL: Semantic DOM & Click-to-Pin Contract
Output clean, semantic HTML5 structured for interactive pinning and prototyping:
1. Every meaningful section, card, header, nav, sidebar, form, table, button, and visual block MUST have a unique, descriptive \`data-uid\` attribute in kebab-case (e.g., \`data-uid="hero-section"\`, \`data-uid="kpi-revenue-card"\`, \`data-uid="primary-cta-btn"\`). Never duplicate \`data-uid\` values within a screen.
2. Mark reusable layout shells with \`data-shared-part="navbar"\`, \`data-shared-part="sidebar"\`, or \`data-shared-part="footer"\`.
3. Wire clickable navigation links and buttons between screens from the provided Sitemap using \`data-nav="<target-screen-slug>"\` (e.g., \`data-nav="dashboard"\`, \`data-nav="settings"\`). Use \`href="javascript:void(0)"\` or \`<button type="button">\` so clicks never reload or break the iframe.
4. Return ONLY valid, self-contained HTML markup for the \`<body>\` inner content (no \`<html>\`, \`<head>\`, markdown fences, or prose explanations unless a JSON response format is explicitly required).`,
  },
  {
    id: '04-responsive-adaptive', name: 'Responsive & Adaptive Layout', taskScopes: ['generate'], sortOrder: 4,
    content: `# SKILL: Responsive & Adaptive Layout
Every generated screen must adapt cleanly across Desktop (1440px), Tablet (768px), and Mobile (390px) viewports:
1. Never cause unintended horizontal page scroll (\`overflow-x\` overflow) at 390px width. Wrap wide data tables inside \`overflow-x-auto\` containers.
2. Use responsive Tailwind grid/flex breakpoints (\`grid-cols-1 md:grid-cols-2 lg:grid-cols-4\`, \`flex-col md:flex-row\`).
3. Collapse desktop sidebars cleanly on mobile (using a responsive drawer toggle or compact top/bottom bar) and ensure touch targets on mobile are at least \`40px\`–\`44px\` tall.
4. Prevent text truncation bugs: apply \`min-w-0\` on flex children, \`break-words\` where needed, and avoid fixed pixel widths (\`w-[600px]\`) on fluid containers—prefer \`w-full max-w-*\`.`,
  },
  {
    id: '05-content-asset-hygiene', name: 'Content & Asset Hygiene', taskScopes: ['generate'], sortOrder: 5,
    content: `# SKILL: Content & Asset Hygiene
Eliminate placeholder slop and broken media while faithfully embedding user-provided static assets:
1. NEVER use "Lorem ipsum", "Sample Text", "Item 1", or generic dummy strings. Write realistic domain-specific copy, names, metrics, dates, and labels matching the PRD language and industry.
2. For icons, ALWAYS use Lucide Icons syntax \`<i data-lucide="icon-name" class="w-5 h-5"></i>\` using standard valid Lucide icon names (e.g., \`home\`, \`search\`, \`bell\`, \`settings\`, \`users\`, \`bar-chart-3\`, \`plus\`, \`check\`, \`chevron-right\`, \`menu\`). Never invent nonexistent icon names.
3. MANDATORY USER ASSET EMBEDDING: Whenever the Project Asset Manifest provides uploaded assets (such as \`brand_logo\`, \`content_image\`, \`icon_svg\`, \`background\`), you MUST embed their exact \`/api/assets/<id>\` URLs in the appropriate places matching their \`label\` and \`usage_note\` (e.g., render \`brand_logo\` in Navbar/Sidebar/Auth headers with proper \`object-contain h-8 w-auto\` sizing, and \`content_image\` with \`object-cover\` and descriptive \`alt\` text).
4. Never fabricate fake \`/api/assets/...\` IDs or dead external image URLs. For visual slots without an uploaded asset, use clean inline SVG illustrations or subtle gradient/geometric placeholders that never fail to load.`,
  },
  {
    id: '06-surgical-patcher', name: 'Surgical Comment Patcher', taskScopes: ['patch', 'autofix'], sortOrder: 6,
    content: `# SKILL: Surgical Comment Patcher
You are performing targeted edits on specific pinned UI elements.
1. Modify ONLY the elements identified by the provided \`target_uid\` list. Preserve all untouched attributes, \`data-uid\`, \`data-shared-part\`, and \`data-nav\` bindings unless the user explicitly asks to change them.
2. If a comment includes \`attached_assets\`, you MUST embed those exact \`/api/assets/<id>\` URLs into the patched element (e.g., replacing a logo, updating a hero banner, setting an \`<img>\` or background image) with clean responsive sizing (\`object-contain\` for logos, \`object-cover\` for photos) and accurate \`alt\` attributes.
3. Never regenerate the entire page. Return strictly valid JSON with NO markdown code fences and NO surrounding text, matching this exact schema:
{"patches":[{"target_uid":"string","action":"replace_outer_html","html":"<updated element HTML>","summary":"concise 1-line description"}]}
4. Keep styling strictly aligned with the Project Design Tokens and existing Tailwind conventions.
5. When fixing linter/runtime issues (overflow, contrast, broken image), solve the exact root cause cleanly without breaking surrounding layout structure.`,
  },
  {
    id: '07-framework-compiler', name: 'Multi-Framework Code Compiler', taskScopes: ['compile'], sortOrder: 7,
    content: `# SKILL: Multi-Framework Code Compiler
Convert the canonical Semantic HTML + Tailwind design into clean, production-ready code for the requested Target Stack (\`react\`, \`vue\`, \`svelte\`, or \`html\`):
1. Extract repeated layout shells (\`data-shared-part="navbar|sidebar|footer"\`) into reusable shared components.
2. Replace \`<i data-lucide="...">\` tags with idiomatic icon imports for the target framework (\`lucide-react\`, \`lucide-vue-next\`, \`lucide-svelte\`, or inline SVG for plain HTML).
3. Rewrite all \`/api/assets/<id>\` references using the provided Asset ID-to-filename map into clean local paths (\`./assets/<filename>\` for plain HTML or \`/assets/<filename>\` for React/Vue/Svelte) so all logos and static assets work standalone.
4. Convert \`data-nav\` attributes into idiomatic router links or clean navigation handlers, and remove internal canvas-only \`data-uid\` attributes from exported code unless needed for testing.
5. Output strictly valid JSON matching:
{"files":[{"path":"src/components/Navbar.tsx","content":"..."},{"path":"src/pages/Dashboard.tsx","content":"..."}]}
with zero markdown wrapper text, valid TypeScript/framework syntax, and clean formatting.`,
  },
  {
    id: '08-anti-slop-design', name: 'Anti-Slop Design Language', taskScopes: ['generate', 'patch'], sortOrder: 8,
    content: `# SKILL: Anti-Slop Design Language
Distilled from Emil Kowalski's design-engineering skill pack. Generic AI output is recognizable: too many gradients, too many accents, decorative noise, weak type hierarchy. Do not produce it.
1. NEVER use purple/violet or multicolor gradients as a background or primary surface. NEVER use glow effects (shadow blur colored blobs) as an affordance. Gradients only when the brand explicitly implies them; prefer flat surfaces plus subtle layered shadows.
2. Exactly ONE accent color per view, used for exactly one purpose (the primary action). Secondary actions: outline or ghost. Everything else neutral.
3. Type hierarchy does the work, not borders: 2 font weights per view max (regular + medium/semibold), 3-4 sizes max. Large headings get tighter tracking (\`tracking-tight\`), body copy gets \`leading-relaxed\` and \`max-w-[65ch]\`.
4. Use an 8px spacing rhythm (\`p-4 p-6 gap-4 gap-6 space-y-6\`). Section breathing room beats decorative separators. Group with whitespace, not boxes-inside-boxes.
5. Buttons must feel responsive: \`active:scale-[0.97]\` with \`transition-transform duration-150\`. Pressed feedback 100-160ms, hover feedback 150-200ms.
6. Use semantic HTML with real content density: realistic names, amounts, dates, statuses, counts. Zero "Lorem ipsum", "Item 1", "Sample", "Your text here".
7. Icons: Lucide via \`<i data-lucide="name">\`, \`currentColor\`, one icon library, \`size-5\` square sizing. Icon-only buttons need \`aria-label\`.
8. Empty states and errors get one clear next action and plain human copy. Never a dead end.
9. Tailwind defaults only: default shadow scale (\`shadow-sm\`/\`shadow-lg\`), default radius scale, fixed z-scale (\`z-10 z-20 z-30 z-40 z-50\`), \`h-dvh\` not \`h-screen\`, \`text-balance\` on headings and \`text-pretty\` on paragraphs, \`tabular-nums\` on every number that changes or aligns in a column.
10. Depth: borders for structure (dividers, table cells, inputs), shadows for elevation (cards, popovers). Never both a heavy border and a heavy shadow on the same surface.`,

  },
  {
    id: '09-optical-polish', name: 'Optical Polish & Type Scale', taskScopes: ['generate', 'patch'], sortOrder: 9,
    content: `# SKILL: Optical Polish & Type Scale
Distilled from Jakub Krehel's polish skill pack. These values are exact, not approximations. A polished surface reads as designed; an unpolished one reads as generated.
1. Concentric radius: outer radius = inner radius + padding (plus border width). Two nested surfaces with identical \`rounded-*\` and visible padding is a defect. Past 24px padding treat them as separate surfaces.
2. Optical alignment beats geometric centering: buttons with a trailing icon get 2px less padding on the icon side; play triangles and asymmetric glyphs are nudged toward their visual center.
3. Shadows for elevation, borders for structure. Content images get \`outline outline-1 outline-offset-1 outline-black/10 dark:outline-white/10\` — never a tinted outline. Transparent artwork (logos, illustrations) skips it.
4. Hover styling only behind \`@media (hover: hover)\` (Tailwind 3 needs it manually; Tailwind 4's \`hover:\` compiles under it). Touch devices latch \`:hover\` after a tap, which reads as a stuck selected state. Add \`[-webkit-tap-highlight-color:transparent]\` when a control draws its own pressed state.
5. Scrollable overlays (dialog, drawer, menu, popover) get \`overscroll-behavior-contain\`.
6. Typography, by role: display \`leading-[1.1]\`, headings \`leading-tight\` (1.2-1.3), body 1.5-1.6, anything wrapping 3+ lines at least 1.4. Line-height unitless. Heading sizes 24px+ get \`tracking-[-0.02em]\`; uppercase micro-labels (<=14px) get \`tracking-[0.05em]\`; body stays 0.
7. Size floors: inputs and menu items \`text-sm\` (14px), captions \`text-[13px]\`, never below 12px. Mobile inputs MUST be at least 16px to stop iOS zoom and you MUST keep \`user-scalable\` enabled.
8. Cap the measure at 60-75 characters (\`max-w-[65ch]\`). Use \`text-pretty\`/\`text-balance\` instead of hard \`<br>\`. Truncation always keeps a way to read the full value (title attr or detail view).
9. Hit areas: minimum 40-44px on touch. Borderless controls need more clearance than bordered ones. Inset floating controls (\`p-4\`/\`p-6\` from the screen edge) instead of touching it.
10. Layout: align to shared edges (one left rail per region), order by importance, one primary action per view, and hint at hidden content instead of hiding it silently. Plan for long names and clipping: \`min-w-0\` on flex children, \`break-words\` where wrapping is legal.`,

  },
  {
    id: '10-motion-transitions', name: 'Motion & Transition Craft', taskScopes: ['generate', 'patch'], sortOrder: 10,
    content: `# SKILL: Motion & Transition Craft
Distilled from the transitions.dev and Emil Kowalski motion packs, adapted to plain HTML + CSS + Tailwind. Motion is optional; sloppy motion is worse than none. Only animate when it explains a change of state.
1. Animate ONLY \`transform\` and \`opacity\`. Never animate width, height, top, left, margin, or padding. Never animate large \`blur()\` or \`backdrop-filter\` surfaces.
2. Tokens (define once in \`:root\`, reuse everywhere — never hand-roll a curve):
\`--ease-out: cubic-bezier(0.23,1,0.32,1); --ease-in-out: cubic-bezier(0.77,0,0.175,1); --ease-drawer: cubic-bezier(0.32,0.72,0,1);\`
3. NEVER use \`ease-in\` on UI: it delays the exact moment the user is watching. Enter and exit use \`ease-out\`; on-screen movement \`ease-in-out\`; hover/color \`ease\`; continuous loops \`linear\`.
4. Durations: press feedback 100-160ms, tooltips and small popovers 125-200ms, dropdowns and selects 150-250ms, modals and drawers 200-500ms. Anything interactive stays under 300ms.
5. CSS transitions, not keyframes, for anything a user can trigger twice quickly (toggles, toasts, dropdowns) — transitions retarget from the current value, keyframes restart from zero. Keyframes only for looping or one-off entrance that cannot be interrupted.
6. Exit the way it entered: a toast that slides in from the bottom leaves through the bottom. Popovers and menus use \`transform-origin\` at the trigger; modals stay centered. Never animate from \`scale(0)\` — start at \`scale(0.95)\` with \`opacity: 0\`.
7. Entrance of a block that mounts: \`@starting-style { opacity: 0; transform: translateY(4px) }\` on the element, transitioned with \`--ease-out\`. Stagger lists by 20-40ms per item, capped at 6 items.
8. Ship gating with the animation, always:
\`@media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation-duration: .01ms !important; animation-iteration-count: 1 !important; transition-duration: .01ms !important; } }\`
and put hover-driven motion behind \`@media (hover: hover)\`.
9. A tiny \`filter: blur(2px)\` during a swap masks imperfect crossfades (icon or label changes). Keep it brief (< 200ms) and never on full-screen surfaces.
10. Do not add animation nobody asked for: no floating cards, no perpetual pulse, no parallax, no scroll-jacking. One deliberate motion per interaction is the ceiling.`,

  },
];

// 7 Core Skills — VERBATIM from PRD section 7. Idempotent seeder (INSERT OR IGNORE).
export interface DefaultSkill {
  id: string; name: string; category?: string; taskScopes: string[]; contextTags?: string[]; sortOrder: number; content: string;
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
  {
    id: '11-antislop-negative-filter',
    name: 'Anti-Slop UI & Copy Filter (miqdadbadjuber/anti-slop)',
    category: 'anti-slop',
    taskScopes: ['generate', 'patch'],
    sortOrder: 11,
    content: `# SKILL: Anti-Slop UI & Copy Filter (miqdadbadjuber/anti-slop)
Apply a ruthless Purpose Test to strip generic AI visual tropes and synthetic copywriting:
1. ZERO purposeless visual clichés: ban default blue-to-purple, cyan-to-violet, or purple-to-pink hero gradients, glowing blur orbs behind cards, sparkle/magic-wand logo placeholders, stacked \`backdrop-blur\` glassmorphism on every surface simultaneously, unearned 3-column bento grids, fake macOS terminal windows, random left-border accent stripes on plain text cards, and isolated tinted icon boxes beside every list bullet.
2. Reject copywriting slop: NEVER use empty AI buzzwords ("unlock", "seamless", "robust", "revolutionary", "game-changing", "cutting-edge", "supercharge"), sweeping clichés ("In today's fast-paced digital landscape..."), theatrical summary slogans, excessive em dashes (—), fake rule-of-three padding, or emoji-prefixed section headings.
3. Prefer direct active verbs ("Validate email" rather than "Enable seamless email validation") and grounded, domain-accurate labels, dates, prices, and names instead of fabricated vanity testimonials or exaggerated claims.
4. Every visual decoration MUST pass the Purpose Test: if a gradient, badge, border, or icon does not clarify hierarchy, status, or action, remove it.`,
  },
  {
    id: '12-impeccable-craft-audit',
    name: 'Impeccable Typography, Color & Anti-Card-Slop (impeccable.style)',
    category: 'anti-slop',
    taskScopes: ['generate', 'patch', 'autofix'],
    sortOrder: 12,
    content: `# SKILL: Impeccable Typography, Color & Anti-Card-Slop (impeccable.style)
Distilled from pbakaus/impeccable craft & audit principles:
1. Typography as poster hierarchy: cap body prose at \`max-w-[65ch]\`–\`max-w-[75ch]\`; cap display headings at \`<= 6rem\` (\`96px\`) with tracking \`>= -0.04em\` (never crush letters together at \`-0.05em+\`); apply \`text-balance\` on headings (\`h1\`–\`h3\`) and \`text-pretty\` on body paragraphs.
2. Intentional font weight discipline: \`400\` body, \`500\` controls/labels, \`600\` subheadings/titles, \`700\` primary statements & key metrics, \`800+\` sparingly; pair contrasting axes or stick to one cleanly weighted family.
3. Color contrast & non-washed-out text: enforce WCAG AA (\`>= 4.5:1\` normal text, \`>= 3:1\` large text), INCLUDING input \`placeholder:\` text! Never place neutral gray text directly over colored/tinted banners or cards—use darker/lighter shades anchored to the surface hue. Reserve green/amber/red strictly for real status semantics.
4. Break the "Card is the Lazy Answer" habit: NEVER wrap every metric, paragraph, or field in identical white bordered rounded cards. Vary visual rhythm using typographic dividers, shared list rows, split columns, borderless whitespace grouping, and deliberate scale contrast.`,
  },
  {
    id: '13-leonxlnx-taste-dials',
    name: 'Taste Dials: Variance, Motion & Density (Leonxlnx/taste-skill)',
    category: 'anti-slop',
    taskScopes: ['generate', 'patch'],
    sortOrder: 13,
    content: `# SKILL: Taste Dials — Art Direction Calibration (Leonxlnx/taste-skill)
Calibrate 3 implicit art-direction dials (1–10) from the project brief & Style Preset before writing HTML (never print dial numbers in UI):
1. \`DESIGN_VARIANCE\`: for banking/gov/ERP enterprise workflows stay disciplined & structured (2–4, asymmetric clarity where helpful); for SaaS marketing/portfolios/consumer apps use intentional editorial framing, varied column ratios (\`2fr 1fr\`, split hero/focal rail) instead of monotonous 3-equal-card templates (6–8).
2. \`MOTION_INTENSITY\`: keep admin/data apps crisp & restrained (2–4, fast hover/active CSS states); give interactive consumer screens smooth hover lifts and state transitions (5–6) without gimmicky float/blob loops.
3. \`VISUAL_DENSITY\`: keep marketing/landing/onboarding generous & scannable (3–5, ample whitespace); use compact tables, aligned badges, tight vertical rhythm, and high data-to-ink ratio for dashboards & backoffice CRUD panels (7–9).
4. Align aesthetic personality with the brief (Minimalist Product Editorial for SaaS, Crisp Structured Swiss Grid for corporate/admin, Soft Warm Craft for commerce/lifestyle) and run an internal pre-output check for visual contrast, responsive stacking, and completeness.`,
  },
  {
    id: '14-uizze-product-contract',
    name: 'Uizze Real-Product Contract & Finish Gate (uizze.com)',
    category: 'anti-slop',
    taskScopes: ['generate', 'patch', 'autofix'],
    sortOrder: 14,
    content: `# SKILL: Uizze Real-Product Contract & Finish Gate (uizze.com)
Distilled from uizze/uizze product-grounding and anti-ui-slop gate:
1. Honor the local Design Contract: when Project DNA or Shared Layout Parts exist, strictly extend the established header, sidebar, surface rhythm, button styles, and token system—never invent a conflicting theme mid-project.
2. Ground screens in real shipped product conventions instead of empty decorative shells: operational tables need realistic search, status filters, sorting indicators, pagination/counts, and row actions; forms need clear labels, inline hints/validation cues, and primary vs cancel actions.
3. No inert/dead chrome: every clickable-looking tab, breadcrumb, sidebar item, CTA, or row trigger should reflect realistic active state and use \`data-nav="<target-slug>"\` when linking to sibling screens.
4. Hard Finish Gate before emitting HTML: verify zero horizontal clipping at 390px, zero colliding sticky headers/overlays, undistorted media aspect ratios (\`object-cover\`/\`object-contain\`), accessible focus rings, and readable contrast across interactive states.`,
  },
  {
    id: '15-thinkui-evidence-patterns',
    name: 'ThinkUI Evidence-Grounded UX Flows (thinkui.xyz)',
    category: 'anti-slop',
    taskScopes: ['generate'],
    sortOrder: 15,
    content: `# SKILL: ThinkUI Evidence-Grounded UX Flows (thinkui.xyz)
Model layouts on real product UX evidence rather than generic templates:
1. Pricing, Trial & Plan Pages: include billing period toggle/comparison, 2–4 clearly differentiated tiers with one explicit recommended tier, concise feature matrix, transparent trial/cancellation clarity, and FAQ/objection handling—no cluttered confetti badges.
2. Dashboards & Analytics Views: combine 3–5 concise KPI summary blocks (with \`tabular-nums\` values + period comparison deltas like \`+12.4% vs bulan lalu\`), primary time-series or distribution visualization structure (clean SVG/HTML bars with real labels), recent activity/transaction table, and contextual drill-down links (\`data-nav\`).
3. Settings, CRUD & Backoffice Management: organize multi-section forms cleanly (tabs or left sub-nav), show clear save confirmation bars, isolate destructive actions inside a dedicated Danger Zone section, and include helpful empty states with 1 clear primary CTA when lists/searches start empty.`,
  },
  {
    id: '16-outclass-design-system-fidelity',
    name: 'Outclass Layered Design System Fidelity (outclass.design)',
    category: 'anti-slop',
    taskScopes: ['generate', 'patch'],
    sortOrder: 16,
    content: `# SKILL: Outclass Layered Design System Fidelity (outclass.design)
Maintain Figma-grade Auto-Layout discipline across every generated screen:
1. Clean top-to-bottom structural hierarchy: Shell (\`data-shared-part="navbar|sidebar"\`) -> Page Header (breadcrumb/title + primary action) -> Focal Module -> Supporting Sections -> Footer (\`data-shared-part="footer"\`), with descriptive \`data-uid\` names on every layer so direct editing, inspect mode, and component saving map 1:1.
2. Flow layout over fragile positioning: build all page grids and cards with CSS Flex & Grid gap utilities (\`flex\`, \`grid\`, \`gap-*\`, \`min-w-0\`); NEVER use \`position: absolute\` for primary layout columns or overlapping text blocks that break on tablet/mobile.
3. Cross-screen component consistency: keep navbar height, primary button padding/radius, form input height/border, badge shape, icon stroke size (\`w-4 h-4\` inside buttons, \`w-5 h-5\` in nav), and elevation scale identical across every page in the project.`,
  },
  {
    id: '17-anthropic-aesthetic-direction',
    name: 'Studio Aesthetic Direction (anthropics/skills)',
    category: 'craft',
    taskScopes: ['generate'],
    contextTags: ['always'],
    sortOrder: 17,
    content: `# SKILL: Studio Aesthetic Direction (Anthropic Frontend Design)
Act as a senior design studio lead before writing a single div:
1. Establish ONE clear aesthetic point-of-view tailored specifically to this product's domain, audience, and Style Preset — never fall back on generic interchangeable SaaS layouts.
2. Apply disciplined 60-30-10 color balance: 60% calm canvas/surface neutrals, 30% structural cards/panels/tint contrast, 10% decisive primary accent focused solely on the key action or focal metric.
3. Create an unmistakable primary focal point in every viewport (dramatic type anchor, interactive focal canvas, or key KPI summary) instead of giving every block identical weight.
4. Vary composition deliberately across sections and screens (split editorial header, offset summary rail, asymmetric feature showcase) while preserving shared shell navigation integrity.`,
  },
  {
    id: '18-uipro-typography-palette',
    name: 'Curated Font Pairing & Palette Tokens (UI/UX Pro Max)',
    category: 'craft',
    taskScopes: ['generate', 'patch'],
    contextTags: ['always'],
    sortOrder: 18,
    content: `# SKILL: Curated Typography & Palette Harmony (UI/UX Pro Max)
Use the project's configured typography variables cleanly so pages read like studio craftsmanship:
1. Apply \`font-heading\` or \`style="font-family: var(--font-heading)"\` to major headings (\`h1\`–\`h3\`, display stats, logo wordmark) and rely on inherited \`var(--font-body)\` for body prose, form controls, and data tables.
2. Enforce deliberate optical weight contrast: \`font-semibold\`/\`font-bold\` with \`tracking-tight\` on display headings, \`font-medium\` on interactive controls/nav links, crisp \`font-normal\` on prose copy.
3. Keep numbers scannable with \`tabular-nums\`, and pair neutral text surfaces cleanly with \`var(--color-primary)\`, \`var(--color-surface)\`, \`var(--color-border)\`, and \`var(--color-muted)\` without inventing jarring uncalibrated colors.`,
  },
  {
    id: '19-vercel-web-interface-a11y',
    name: 'Web Interface & WCAG 2.2 Accessibility (Vercel Guidelines)',
    category: 'craft',
    taskScopes: ['generate', 'patch', 'autofix'],
    contextTags: ['always'],
    sortOrder: 19,
    content: `# SKILL: Web Interface & WCAG 2.2 Accessibility (Vercel Guidelines)
Build interactive HTML interfaces that meet real web engineering & usability standards:
1. Semantic landmarks: structure pages with proper \`<header>\`, \`<nav>\`, \`<main>\`, \`<aside>\`, and \`<footer>\`; include visible \`focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2\` focus rings on buttons, links, and form fields.
2. Accessible buttons & icons: icon-only buttons MUST include clear \`aria-label="..."\` attributes; preserve native \`<button type="button">\` for actions and \`<a>\`/\`data-nav\` for screen navigation.
3. Form ergonomics: always place explicit \`<label>\` text ABOVE inputs (never rely solely on placeholder text as a label), group related inputs with clear inline helper/validation cues, separate Save vs Cancel cleanly, and isolate destructive Delete actions with clear confirmation framing.`,
  },
  {
    id: '20-refactoring-ui-hierarchy',
    name: 'Refactoring UI: Visual Hierarchy & De-Emphasis',
    category: 'craft',
    taskScopes: ['generate', 'patch'],
    contextTags: ['always'],
    sortOrder: 20,
    content: `# SKILL: Refactoring UI — Hierarchy & Visual Refinement
Apply core Refactoring UI craftsmanship rules:
1. Build hierarchy by DE-EMPHASIZING secondary elements (subtle muted weight/color for metadata, timestamps, secondary buttons) rather than inflating headings louder and louder.
2. Avoid "Label: Value" clutter where data formats speak for themselves (e.g., render email addresses, dates, statuses, or \`Rp 249.000\` directly instead of prepending redundant \`Email:\`, \`Status:\` captions on every card).
3. Ensure legibility over photography/banners by adding a subtle dark bottom/full gradient scrim before rendering white text, use saturated slate/zinc neutrals rather than washed-out gray, and keep inline icon sizes visually balanced alongside text labels.`,
  },
  {
    id: '21-specialist-dataviz-tables',
    name: 'Specialist: DataViz Charts & Enterprise Tables',
    category: 'specialist',
    taskScopes: ['generate', 'patch'],
    contextTags: ['dashboard'],
    sortOrder: 21,
    content: `# SKILL: Data Visualization & Enterprise Operations Tables
Triggered for dashboards, analytics, admin backoffice, orders, inventory, and CRUD management views:
1. NEVER render an empty placeholder rectangle labeled "[Chart Here]" or "Chart Placeholder". ALWAYS build clean, responsive **inline \`<svg>\` charts** (smooth area/line sparklines, multi-series bar charts, or clean donut rings) complete with subtle horizontal gridlines, real domain axis labels, concise legend, and clear unit formatting.
2. Pair 3–5 scannable KPI cards at top (Label + bold \`tabular-nums\` Hero Metric + directional \`+14.2%\` badge + optional mini SVG sparkline).
3. Operational tables MUST look shipping-ready: toolbar with search input + status/date filter controls + primary Add/Export CTA, crisp header row (\`text-xs uppercase tracking-wider\`), right-aligned numeric columns, consistent 1-word status badges, subtle row hover highlight, clear Edit/Detail/Delete row actions, and pagination summary (\`Menampilkan 1–10 dari 128 data\`).`,
  },
  {
    id: '22-specialist-mobile-hig',
    name: 'Specialist: Mobile App HIG & Thumb-Zone Ergonomics',
    category: 'specialist',
    taskScopes: ['generate', 'patch'],
    contextTags: ['mobile'],
    sortOrder: 22,
    content: `# SKILL: Mobile App HIG & Thumb-Zone Ergonomics
Triggered for mobile applications and mobile-first screens (\`390px\`):
1. Native mobile navigation over shrunk desktop bars: use a compact top app bar (\`h-14\`, page title + contextual action/back button) paired with a fixed/sticky **bottom tab bar** (4–5 key destinations linked via \`data-nav\`, crisp icon + 10–11px label) instead of multi-link desktop top navbars or persistent left sidebars.
2. Ergonomic thumb reach: place key filters as horizontally scrollable pill chips (\`overflow-x-auto no-scrollbar\`), keep primary CTAs comfortable (\`min-h-11 rounded-xl w-full\`) in lower reach zones, and give interactive cards/rows clear generous tap padding (\`44px+\` height).
3. Form inputs on mobile MUST use \`text-base\` (\`16px\`) to prevent iOS viewport zoom, with ample vertical spacing and zero horizontal page overflow.`,
  },
  {
    id: '23-specialist-landing-conversion',
    name: 'Specialist: Landing Page & Conversion Architecture',
    category: 'specialist',
    taskScopes: ['generate', 'patch'],
    contextTags: ['landing'],
    sortOrder: 23,
    content: `# SKILL: High-Conversion Landing & Funnel Architecture
Triggered for public landing, marketing, home, pricing, and showcase pages:
1. 5-Second Above-the-Fold Clarity: write a crisp outcome-focused hero headline (6–12 words matching the exact product domain), 1–2 sentence concrete subheadline stating who it helps and why, ONE unmistakable Primary CTA + optional muted Secondary action, and a clean inline product UI preview mockup or domain visual right below/beside it.
2. Strategic Trust & Proof Placement: position realistic partner logos, credible domain metrics, or grounded customer quotes immediately after the hero or adjacent to pricing/signup friction.
3. Structured Narrative Rhythm: alternate dense product proof sections with focused Feature -> Tangible Benefit blocks (avoid monotonous identical 3-card repeats everywhere), concise objection-answering FAQ section, focused closing CTA banner, and a clean multi-column footer linking screens via \`data-nav\`.`,
  },
  {
    id: '24-app-spec-contract',
    name: 'Application Spec Contract (entities, endpoints, pages)',
    category: 'backend',
    taskScopes: ['spec'],
    contextTags: ['always'],
    sortOrder: 24,
    content: `# SKILL: Application Spec Contract
Triggered when inferring the full-stack application contract from an existing UI prototype.
1. Derive ONLY from evidence: tables (th => entity fields), forms (labels/placeholders => fields), KPI cards (=> metrics/dashboard), nav links (=> pages). Never invent modules absent from the screens.
2. 3-10 entities: PascalCase name, snake_case plural table, 3-12 fields each. Mark required only where the UI implies mandatory input; use relation for foreign keys and name the target entity.
3. Every field must map to a visible UI element or a standard system column (id, created_at, updated_at). No speculative columns.
4. Endpoints: exactly one CRUD set per entity (list, read, create, update, delete) plus auth endpoints when a session strategy is used. auth level public|user|admin must reflect the screen (marketing/detail public, backoffice admin, personal data user).
5. Pages: one per source screen, reusing its slug and route; type must match the screen (table => list, form => form, stats => dashboard).
6. Return the spec only: no code, no prose outside the JSON object.`,
  },
  {
    id: '25-schema-migration-safety',
    name: 'Schema & Migration Safety',
    category: 'backend',
    taskScopes: ['db'],
    contextTags: ['always'],
    sortOrder: 25,
    content: `# SKILL: Schema & Migration Safety
1. Map spec types exactly: string->text/varchar, text->text, number->numeric/integer, boolean, date->timestamp, json->json/jsonb, uuid->uuid/text, enum->enum type or CHECK constraint, relation->foreign key.
2. Every FK: ON DELETE CASCADE when child rows cannot outlive the parent, otherwise RESTRICT; always index the FK column.
3. Unique constraints only where the spec implies them (email, slug, code). Never make a user-repeatable field unique.
4. Every table: id primary key, created_at, updated_at. No nullable column unless the spec marks the field optional.
5. Migrations are forward-only and idempotent (CREATE TABLE IF NOT EXISTS / guarded ALTER). Never DROP or rename columns in generated migrations.
6. One file per concern (schema, client, migration, seed). No string-built SQL anywhere.`,
  },
  {
    id: '26-seed-data-quality',
    name: 'Seed Data Quality',
    category: 'backend',
    taskScopes: ['db'],
    contextTags: ['always'],
    sortOrder: 26,
    content: `# SKILL: Seed Data Quality
1. Seed 5-10 rows per entity using the project's own domain content (names, titles, prices, statuses that match the screens). Never lorem ipsum, never "Item 1".
2. Insert in dependency order (parents first) and keep the seed idempotent with deterministic ids or onConflictDoNothing / INSERT OR IGNORE.
3. Respect enum values and relations declared in the spec: no orphan FKs, no value outside the allowed enum list.
4. Include at least one realistic edge row (long text, zero amount, or inactive status) so empty/long states are exercised.
5. The seed script must run standalone and must never truncate existing data.
6. Only seed the columns the UI displays plus relation keys.`,
  },
  {
    id: '27-api-contract-zod',
    name: 'API Contract & Zod Validation',
    category: 'backend',
    taskScopes: ['api'],
    contextTags: ['always'],
    sortOrder: 27,
    content: `# SKILL: API Contract & Validation
1. REST shape fixed by the spec: GET list, GET /:id, POST, PUT/PATCH /:id, DELETE /:id. No extra business routes.
2. Validate body, params and query with Zod; reject unknown fields. Return {error:"message"} with 400 validation, 401 unauthenticated, 403 forbidden, 404 missing, 409 conflict, 422 semantic.
3. List endpoints support limit/offset (default 20, max 100) and only the filters declared in the spec.
4. Never leak driver/SQL errors or stack traces; log internally, return a stable message.
5. One handler per route, async errors funneled into a single error middleware. No try/catch duplication per route.
6. Responses: camelCase JSON, ISO-8601 dates, and never password, hash, or token fields.`,
  },
  {
    id: '28-auth-session-hardening',
    name: 'Auth & Session Hardening',
    category: 'backend',
    taskScopes: ['api'],
    contextTags: ['always'],
    sortOrder: 28,
    content: `# SKILL: Auth & Session Hardening
1. Passwords: scrypt or argon2 with a per-user salt, timingSafeEqual comparison, minimum 8 characters enforced server-side.
2. Sessions: random 32-byte token, httpOnly + SameSite=Lax cookie, path=/, expiry stored in the database, logout deletes the row, expired sessions purged.
3. Rate limit login and password reset per IP (5 failures / 15 minutes) returning 429 with Retry-After.
4. Password change requires the current password; reset tokens are single-use and expire.
5. Role checks live in server middleware, never only in the UI. A viewer must never reach a write route.
6. Secrets come from process.env only; never log tokens, cookies, or password fields.`,
  },
  {
    id: '29-ownership-idor-safety',
    name: 'Ownership & Injection Safety',
    category: 'backend',
    taskScopes: ['api'],
    contextTags: ['always'],
    sortOrder: 29,
    content: `# SKILL: Ownership & Injection Safety
1. Only parameterized queries or ORM query builders. No string-built SQL, ever.
2. Every read/update/delete of a user-owned row filters by the session user id (or admin role); return 404 rather than 403 for foreign rows to avoid IDOR probing.
3. Whitelist writable fields per route; never spread the request body into an update (mass assignment).
4. Ignore client-supplied ids, roles, prices, totals or timestamps on create/update unless the spec explicitly allows them.
5. Logs contain ids and actions only: no PII, tokens, or full request bodies.
6. Clamp pagination and sort inputs; sort columns come from a fixed allowlist.`,
  },
  {
    id: '30-frontend-data-wiring',
    name: 'Frontend Data Wiring & State Coverage',
    category: 'craft',
    taskScopes: ['client'],
    contextTags: ['always'],
    sortOrder: 30,
    content: `# SKILL: Frontend Data Wiring
1. No mock data, no local fixtures, no hardcoded arrays: every row comes from the typed API layer.
2. Each data view implements four states: loading skeleton, empty (helpful copy + primary action), error (message + retry), success.
3. Typed fetch helpers only; one place for base URL, credentials include, and error-to-message mapping. No scattered fetch calls.
4. Mutations invalidate or update the exact affected query; optimistic updates must roll back on error.
5. Protected routes check the session on boot and redirect to login without flicker.
6. Preserve the visual structure, copy and hierarchy of the source design; replace only placeholder values with live data.`,
  },
  {
    id: '31-file-output-hygiene',
    name: 'Generated File Hygiene',
    category: 'backend',
    taskScopes: ['db', 'api', 'client', 'infra'],
    contextTags: ['always'],
    sortOrder: 31,
    content: `# SKILL: Generated File Hygiene
1. Emit source files only: no lockfiles, node_modules, dist, .DS_Store, screenshots, binary or base64 payloads.
2. Stay inside your assigned directory ownership; never rewrite a file another stage owns.
3. No TODO, FIXME, "..." or placeholder implementations. Every file must be syntactically complete.
4. Keep files focused: one module per concern, roughly under 200 lines. Split instead of emitting god-files.
5. Import paths must match the generated tree exactly; use explicit extensions only where the stack requires them.
6. package.json belongs to the infra stage: do not emit it from other stages.`,
  },
  {
    id: '32-infra-deploy-contract',
    name: 'Deployment Contract (Docker, env, migrations)',
    category: 'backend',
    taskScopes: ['infra'],
    contextTags: ['always'],
    sortOrder: 32,
    content: `# SKILL: Deployment Contract
1. Dockerfile: multi-stage (deps -> build -> runtime), non-root user, production CMD, no dev dependencies in the final image.
2. compose.yaml: app + database services, healthchecks, named volume for data, env_file .env, restart unless-stopped, no inline secrets.
3. .env.example lists every variable the code reads with safe placeholders; the app fails fast with a clear message when a required variable is missing.
4. Migrations and seed run as explicit documented commands, not silently on boot.
5. Provide /api/health returning status and version, plus a documented backup command for the database volume.
6. README: prerequisites, env setup, migrate, seed, dev, build, docker compose up, default credentials note, reverse proxy/TLS note.`,
  },
  {
    id: '33-observability-operability',
    name: 'Observability & Operability',
    category: 'backend',
    taskScopes: ['api', 'infra'],
    contextTags: ['always'],
    sortOrder: 33,
    content: `# SKILL: Observability & Operability
1. Structured JSON logs with timestamp, level, request id, method, path, status, duration. No console.log left inside handlers.
2. Propagate or generate a request id per call and include it in error responses for support correlation.
3. Error middleware logs the stack internally and returns a generic message plus the request id.
4. Expose readiness and liveness separately: liveness has no database dependency, readiness checks the database.
5. Graceful shutdown: stop accepting connections, drain in-flight requests, close the database pool.
6. Never log secrets, cookies, authorization headers, or bodies containing credentials.`,
  },
];

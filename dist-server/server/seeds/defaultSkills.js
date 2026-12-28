export const DEFAULT_SKILLS = [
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
    // ---- Universal Cross-Process Skills ("nempel di semua proses") ----
    {
        id: '34-universal-owasp-security',
        name: 'Universal OWASP Security & Anti-Injection Guard',
        category: 'universal',
        taskScopes: ['generate', 'patch', 'compile', 'db', 'api', 'client', 'infra'],
        contextTags: ['always'],
        sortOrder: 34,
        content: `# SKILL: Universal OWASP Security Guard (API & Web)
1. BOLA/IDOR & Function Auth: Always verify resource ownership or role permissions server-side in use cases/controllers; never trust client-supplied user_id, role, or price.
2. Injection Defense: Strictly use parameterized queries / prepared statements / ORM query builders. Never concatenate raw user input into SQL, NoSQL filters ($ne/$gt), or shell commands.
3. XSS & Output Escaping: Never emit <script>, inline on* handlers, or javascript: URIs. Escape dynamic output contextually (JSX/Vue auto-escape, Blade {{ }}, CI4 esc(), CI3 html_escape()).
4. DTO Filtering & Mass Assignment: Whitelist writable input fields and strip password hashes, internal tokens, and private keys from API responses.
5. SSRF & Misconfiguration: Validate external URLs against allowlists, disable verbose stack traces in production responses, enforce strict CORS and security headers.`,
    },
    {
        id: '35-universal-clean-architecture',
        name: 'Universal Clean Architecture & Modularity',
        category: 'universal',
        taskScopes: ['compile', 'db', 'api', 'client'],
        contextTags: ['always'],
        sortOrder: 35,
        content: `# SKILL: Universal Clean Architecture & Modularity
1. Separation of Concerns: Keep controllers/routes thin (parse input -> call service/use case -> format HTTP response). Place business rules in dedicated service/domain modules and data access in repositories/models.
2. Guard Clauses & Shallow Nesting: Use early returns for validation/auth failures instead of deep if/else pyramids.
3. Single Source of Truth: Share validation schemas, entity field names, and response DTO shapes consistently across DB, API, and frontend client.
4. Zero Dead Code or Placeholders: Never leave unused imports, commented-out blocks, console debug dumps, or stubbed methods.`,
    },
    {
        id: '36-universal-performance-indexing',
        name: 'Universal DB Indexing & Query Performance',
        category: 'universal',
        taskScopes: ['db', 'api', 'client', 'infra'],
        contextTags: ['always'],
        sortOrder: 36,
        content: `# SKILL: Universal DB Indexing & Query Performance
1. Index All Keys & Scopes: Explicitly index every foreign key, unique business column (email, slug), and composite multi-tenant/ownership filter (e.g., tenant_id + resource_id or user_id + created_at).
2. Prevent N+1 Queries: Always eager-load relationships (JOINs, with(), select_related/prefetch_related, populate selectively) instead of issuing queries inside loops.
3. Bounded Queries: Enforce limit/offset or cursor pagination on every list endpoint (default 20, max 100). Avoid leading-wildcard LIKE '%term%' on large unindexed tables.
4. Resource Efficiency: Use connection pooling, lean/read-only projections where supported, and compact assets so apps run smoothly even on constrained 512MB RAM hosts.`,
    },
    {
        id: '37-universal-error-resilience',
        name: 'Universal Error Resilience & UI State Coverage',
        category: 'universal',
        taskScopes: ['generate', 'compile', 'api', 'client'],
        contextTags: ['always'],
        sortOrder: 37,
        content: `# SKILL: Universal Error Resilience & State Coverage
1. Explicit Error Propagation: Never swallow exceptions silently or ignore error returns. Map validation, auth, not-found, and conflict failures to consistent HTTP codes (400/401/403/404/409/422) and stable JSON {error, code}.
2. Complete Data-View States: Every screen or widget displaying async data MUST handle loading (skeleton), empty (helpful copy + CTA), error (clear message + retry), and success cleanly.
3. Safe Parsing & Timeouts: Guard external API/JSON parsing against non-JSON responses, apply request timeouts, and disable submit buttons while mutations are in flight to prevent double writes.`,
    },
    {
        id: '38-universal-ux-copy-i18n',
        name: 'Universal Domain Copy & Form UX',
        category: 'universal',
        taskScopes: ['generate', 'patch', 'spec', 'client'],
        contextTags: ['always'],
        sortOrder: 38,
        content: `# SKILL: Universal Domain Copy & Form UX
1. Language Consistency: Match all headings, labels, navigation, validation messages, and sample seed data to the project's language (Indonesian or English) without awkward mixed jargon.
2. Specific Actionable Copy: Use explicit verb+noun CTAs ("Simpan Produk", "Buat Pesanan") rather than generic "Submit"/"OK"; give form errors clear recovery instructions.
3. Authentic Domain Content: Use realistic local names, currency formats (Rp / USD), dates, and domain metrics — never lorem ipsum or "Test Item 1".`,
    },
    // ---- Stack-Specific Skills ("nempel melekat sesuai stack yang dipakai") ----
    {
        id: '39-stack-laravel',
        name: 'Stack Skill: Laravel 11+ & Modern PHP 8.2+',
        category: 'stack',
        taskScopes: ['db', 'api', 'client', 'infra'],
        contextTags: ['stack:laravel'],
        sortOrder: 39,
        content: `# SKILL: Laravel 11+ & Modern PHP 8.2+ Standards
1. Strict PHP & PSR-12: Declare \`declare(strict_types=1);\` at the top of PHP files, use typed properties, constructor promotion, enums in app/Enums/, and Laravel 11+ bootstrap/app.php conventions (no legacy Kernel.php).
2. Requests & Controllers: Keep controllers thin; validate every input with FormRequest classes (\`$request->validated()\`) — NEVER use \`$request->all()\`. Pull authenticated user via \`$request->user()\`.
3. Eloquent Discipline: Always define \`$fillable\` explicitly (never \`$guarded = []\`), use the \`casts(): array\` method on Models (not legacy \`$casts\`), use \`$user->items()->create(...)\` and \`whereBelongsTo()\`, and eager load with \`with()\` to avoid N+1.
4. Authorization & Views: Enforce Policies/Gates for resource ownership; escape Blade output with \`{{ }}\`, include \`@csrf\` on forms, and use Sanctum or session middleware on protected routes.`,
    },
    {
        id: '40-stack-codeigniter4',
        name: 'Stack Skill: CodeIgniter 4 (PSR-4 & Filters)',
        category: 'stack',
        taskScopes: ['db', 'api', 'client', 'infra'],
        contextTags: ['stack:ci4'],
        sortOrder: 40,
        content: `# SKILL: CodeIgniter 4 Best Practices
1. Structure & Namespaces: Follow PSR-4 namespaces under \`App\\\` mapped in \`app/Config/Autoload.php\`. Extend \`BaseController\` or \`ResourceController\` for REST APIs.
2. Models & Validation: Extend \`CodeIgniter\\Model\`; explicitly configure \`$table\`, \`$primaryKey\`, \`$allowedFields\`, \`$useTimestamps = true\`, and \`$validationRules\`. Always use Query Builder bindings — never concatenate SQL strings.
3. Routing & Filters: Declare all routes cleanly in \`app/Config/Routes.php\`. Put auth, RBAC, CORS, and CSRF checks inside Filters (\`app/Filters/\` registered in \`app/Config/Filters.php\`), not duplicated in controller methods.
4. Views & Errors: Escape every dynamic value in \`app/Views/\` using \`esc($val)\`; throw \`PageNotFoundException\` or handle \`DatabaseException\` cleanly without exposing SQL details.`,
    },
    {
        id: '41-stack-codeigniter3',
        name: 'Stack Skill: CodeIgniter 3 Security & Query Builder',
        category: 'stack',
        taskScopes: ['db', 'api', 'client', 'infra'],
        contextTags: ['stack:ci3'],
        sortOrder: 41,
        content: `# SKILL: CodeIgniter 3 Best Practices
1. Guard & Config: Keep \`defined('BASEPATH') OR exit('No direct script access allowed');\` on PHP files. Disable \`global_xss_filtering\` in \`config.php\`; enable \`csrf_protection = TRUE\` with \`csrf_regenerate = TRUE\` and use \`form_open()\`.
2. Safe Query Builder: Always use CI3 Query Builder (\`$this->db->get_where\`, \`$this->db->where\`) or bound queries (\`$this->db->query($sql, [$param])\`). NEVER interpolate variables inside \`$this->db->query("... '$var'")\`.
3. Database Config: Set \`'pconnect' => FALSE\` and \`'stricton' => TRUE\` in \`application/config/database.php\`, reading credentials via \`getenv()\`.
4. Views & Validation: Escape all output in \`application/views/\` with \`html_escape($var)\` and validate POST payloads using \`$this->form_validation\`.`,
    },
    {
        id: '42-stack-golang',
        name: 'Stack Skill: Go (Gin / Fiber / Chi / Echo)',
        category: 'stack',
        taskScopes: ['db', 'api', 'client', 'infra'],
        contextTags: ['stack:go'],
        sortOrder: 42,
        content: `# SKILL: Idiomatic Go Backend (Gin / Fiber / Chi / Echo)
1. Explicit Error & Context Handling: NEVER ignore errors (\`_ =\`). Wrap errors with \`fmt.Errorf("op: %w", err)\`. Pass \`ctx context.Context\` as the first parameter to every DB/I/O function with timeouts.
2. Gin Discipline: Set \`gin.SetMode(gin.ReleaseMode)\` in prod, bind with \`c.ShouldBindJSON()\` + \`go-playground/validator\` struct tags, register recovery + structured logger middleware at router root.
3. Fiber Context Safety: NEVER retain or pass \`*fiber.Ctx\` into goroutines or async callbacks (Fiber pools and reuses Ctx); copy strings/slices synchronously before spawning work.
4. Resilience & SQL: Use \`pgxpool\` / \`database/sql\` / \`GORM\` with parameterized queries, bounded connection pools, and graceful \`srv.Shutdown(ctx)\` on SIGINT/SIGTERM.`,
    },
    {
        id: '43-stack-rust',
        name: 'Stack Skill: Rust (Axum / Actix-web / SQLx)',
        category: 'stack',
        taskScopes: ['db', 'api', 'client', 'infra'],
        contextTags: ['stack:rust'],
        sortOrder: 43,
        content: `# SKILL: Idiomatic Rust Backend (Axum / Actix / SQLx)
1. Zero Panics in Prod: NEVER use \`.unwrap()\` or \`.expect()\` inside request handlers or DB paths. Propagate errors via \`?\` and a typed \`AppError\` enum (using \`thiserror\`) implementing \`IntoResponse\` / \`ResponseError\`.
2. Async Runtime Safety: Never block the Tokio runtime with heavy CPU work or synchronous I/O; offload via \`tokio::task::spawn_blocking\`.
3. Extractors & State: Share pools/config with \`State<Arc<AppState>>\` (Axum) or \`web::Data<AppState>\` (Actix). Place body extractors (\`Json<T>\`) last in Axum handler signatures.
4. Allocations & Queries: Prefer \`&str\` and \`&[T]\` slices over unnecessary \`.clone()\`; use \`SQLx\` / \`SeaORM\` parameterized queries and \`serde\` + \`validator\` for input DTOs.`,
    },
    {
        id: '44-stack-python-fastapi-django',
        name: 'Stack Skill: Python 3.12+ (FastAPI / Django)',
        category: 'stack',
        taskScopes: ['db', 'api', 'client', 'infra'],
        contextTags: ['stack:python'],
        sortOrder: 44,
        content: `# SKILL: Python 3.12+ (FastAPI / Django REST) Best Practices
1. Layered Architecture & Typing: Separate \`routers -> services -> repositories\`. Enforce strict Python type hints and validate all payloads with Pydantic v2 models (or DRF Serializers) — never pass raw dicts as API contracts.
2. FastAPI Async & DI: Use \`async def\` for async DB/HTTP I/O and standard \`def\` for sync/CPU work; inject DB sessions and current user via \`Depends()\`.
3. Django ORM Discipline: Prevent N+1 queries using \`.select_related()\` and \`.prefetch_related()\`; wrap multi-step writes in \`transaction.atomic()\`.
4. Config & Security: Load env vars with \`pydantic-settings\` or \`os.environ\` (never hardcoded defaults for secrets); pin dependencies cleanly in \`requirements.txt\`.`,
    },
    {
        id: '45-stack-node-hono-drizzle',
        name: 'Stack Skill: Node.js / TypeScript (Hono / Express / Drizzle / Zod)',
        category: 'stack',
        taskScopes: ['db', 'api', 'infra'],
        contextTags: ['stack:node'],
        sortOrder: 45,
        content: `# SKILL: Node.js & TypeScript Backend (Hono / Express / Drizzle / Zod)
1. Strict TypeScript: Never use \`any\`; use \`unknown\` with Zod parsing or type guards. Prefer \`as const\` unions over native TS \`enum\`.
2. Zod Single Source of Truth: Validate params, query, and JSON body via Zod (\`@hono/zod-validator\` or Express middleware) and boot-validate required \`process.env\` variables at startup.
3. Drizzle Discipline: Use \`drizzle-kit generate\` migrations for production (never auto-run \`push\` in prod). Use Drizzle query builders or \`sql\` tagged templates — never string-interpolated SQL.
4. Security & Lifecycle: Apply secure headers, strict CORS allowlist, body size limits, \`crypto.scrypt\` + \`timingSafeEqual\`, and graceful SIGTERM shutdown closing DB pools.`,
    },
    {
        id: '46-stack-react-nextjs',
        name: 'Stack Skill: React 19 & Next.js 15 App Router',
        category: 'stack',
        taskScopes: ['generate', 'compile', 'client'],
        contextTags: ['stack:react', 'stack:nextjs'],
        sortOrder: 46,
        content: `# SKILL: React 19 & Next.js 15 App Router Standards
1. Server vs Client Boundaries (Next.js): Default components to React Server Components (RSC); add \`'use client'\` ONLY when using hooks (\`useState\`, \`useEffect\`), browser APIs, or event listeners.
2. Strict Component Typing: Define explicit prop interfaces, use \`React.ReactNode\` for children (avoid legacy \`JSX.Element\`), and never use \`any\`.
3. Data & Effects Discipline: Centralize fetch calls in \`lib/api.ts\` with typed helpers, AbortController cleanup on unmount, and proper cache revalidation/invalidation on mutations.
4. Clean Markup: Merge conditional Tailwind classes safely with \`clsx\` / \`tailwind-merge\` and extract repeated UI primitives cleanly.`,
    },
    {
        id: '47-stack-vue-svelte',
        name: 'Stack Skill: Vue 3 (Composition API) & Svelte 5 / SvelteKit',
        category: 'stack',
        taskScopes: ['generate', 'compile', 'client'],
        contextTags: ['stack:vue', 'stack:svelte'],
        sortOrder: 47,
        content: `# SKILL: Vue 3 & Svelte 5 / SvelteKit Standards
1. Vue 3 SFCs: Strictly use \`<script setup lang="ts">\`, \`ref()\` / \`computed()\`, typed \`defineProps<{...}>()\`, and \`defineEmits<{...}>()\` (never legacy Options API). Centralize global state in modular Pinia stores.
2. Svelte 5 / SvelteKit: Use Svelte 5 runes (\`$state\`, \`$derived\`, \`$props\`), typed \`PageData\`/\`ActionData\`, and keep all secret env vars/DB access strictly inside \`+page.server.ts\` or \`+server.ts\`.
3. Navigation & Forms: Use idiomatic \`<RouterLink>\` / \`<a href>\` client navigation and disable submit buttons while pending.`,
    },
    {
        id: '48-stack-postgres-mysql-mariadb',
        name: 'Stack Skill: PostgreSQL, MySQL 8 & MariaDB 11 Tuning',
        category: 'stack',
        taskScopes: ['db', 'api', 'infra'],
        contextTags: ['stack:postgres', 'stack:mysql'],
        sortOrder: 48,
        content: `# SKILL: PostgreSQL / MySQL / MariaDB Schema & Query Tuning
1. Engine-Accurate Types: Use \`TIMESTAMPTZ\`, \`JSONB\` (with GIN index where queried), and \`UUID\`/\`BIGINT\` PKs in PostgreSQL; use \`InnoDB\` with \`utf8mb4_unicode_ci\`, \`DATETIME(3)\`, and explicit \`VARCHAR(n)\` lengths in MySQL 8 / MariaDB 11.
2. Strict SQL & Transactions: Enable strict SQL mode, wrap multi-table mutations in explicit transactions, and enforce foreign keys with \`ON DELETE CASCADE\` or \`RESTRICT\`.
3. Composite & Unique Indexes: Add composite indexes matching frequent \`WHERE tenant_id = ? AND ... ORDER BY\` clauses and unique indexes for natural keys.`,
    },
    {
        id: '49-stack-sqlite-wal',
        name: 'Stack Skill: SQLite / LibSQL WAL Mode & Concurrency',
        category: 'stack',
        taskScopes: ['db', 'api', 'infra'],
        contextTags: ['stack:sqlite'],
        sortOrder: 49,
        content: `# SKILL: SQLite / LibSQL Production Tuning
1. Mandatory PRAGMAs on Boot: Always execute \`PRAGMA journal_mode = WAL;\`, \`PRAGMA synchronous = NORMAL;\`, \`PRAGMA foreign_keys = ON;\`, and \`PRAGMA busy_timeout = 5000;\` when opening the SQLite connection.
2. Write Contention Safety: Keep write transactions short and atomic; never hold open transactions across external HTTP calls.
3. Persistence in Containers: Store the SQLite database file inside a dedicated directory mounted to a named Docker volume (e.g. \`/data/app.db\`) and document backup via \`.backup\` / VACUUM INTO.`,
    },
    {
        id: '50-stack-mongodb',
        name: 'Stack Skill: MongoDB Document Modeling & Query Safety',
        category: 'stack',
        taskScopes: ['db', 'api', 'infra'],
        contextTags: ['stack:mongodb'],
        sortOrder: 50,
        content: `# SKILL: MongoDB & ODM (Mongoose / Beanie / Official Driver)
1. Access-Pattern Modeling: Embed small bounded subdocuments read together; reference large or unbounded collections by ObjectId to prevent exceeding 16MB document limits.
2. Schema & Index Discipline: Define explicit schema validation (\`required\`, \`enum\`, \`timestamps: true\`) and explicit indexes (\`{ email: 1 }\` unique, \`{ ownerId: 1, createdAt: -1 }\`) on startup/migration.
3. NoSQL Injection & Memory Safety: Whitelist and coerce query filter fields strictly (reject raw \`$ne\`, \`$gt\`, \`$where\` objects from user input); use \`.lean()\` on read-only queries and bounded \`limit\`/\`skip\`.`,
    },
    {
        id: '51-stack-supabase',
        name: 'Stack Skill: Supabase PostgreSQL, RLS & Auth',
        category: 'stack',
        taskScopes: ['db', 'api', 'client', 'infra'],
        contextTags: ['stack:supabase'],
        sortOrder: 51,
        content: `# SKILL: Supabase PostgreSQL & Row Level Security (RLS)
1. Mandatory RLS: Enable \`ALTER TABLE ... ENABLE ROW LEVEL SECURITY;\` on every table in \`supabase/schema.sql\` and write explicit \`CREATE POLICY\` rules for SELECT/INSERT/UPDATE/DELETE using \`auth.uid() = user_id\`.
2. Key Isolation: Expose ONLY \`SUPABASE_URL\` and \`SUPABASE_ANON_KEY\` to frontend code; NEVER place \`service_role\` keys in client bundles or public env files.
3. Client Auth Flow: Initialize a single typed \`supabase\` client, subscribe to \`onAuthStateChange\`, and handle RLS permission errors gracefully in UI.`,
    },
    {
        id: '52-stack-jvm-dotnet-rails-phoenix',
        name: 'Stack Skill: Spring Boot / ASP.NET Core / Rails / Phoenix',
        category: 'stack',
        taskScopes: ['db', 'api', 'client', 'infra'],
        contextTags: ['stack:jvm-dotnet', 'stack:ruby-elixir'],
        sortOrder: 52,
        content: `# SKILL: Enterprise & Full-Stack Frameworks (Spring / .NET / Rails / Phoenix)
1. Input Contracts: Validate DTOs/records at boundary (\`@Valid\` + Bean Validation in Spring, DataAnnotations/FluentValidation in .NET, Strong Parameters in Rails, Ecto Changesets in Phoenix).
2. Dependency Injection & Persistence: Inject services via constructors, keep repositories transactional, and avoid exposing JPA/EF entity models directly without response DTO mappers.
3. Operability: Expose \`/api/health\` readiness checks and multi-stage container builds with pinned runtime versions.`,
    },
    {
        id: '53-stack-tailwind-ui-consistency',
        name: 'Stack Skill: Tailwind CSS 4 & Token Consistency',
        category: 'craft',
        taskScopes: ['generate', 'patch', 'compile', 'client'],
        contextTags: ['stack:tailwind'],
        sortOrder: 53,
        content: `# SKILL: Tailwind CSS 4 & Design Token Consistency
1. Token-First Styling: Map brand primary, background, surface, border, and radius to CSS variables (\`var(--color-primary)\`, etc.) instead of scattering mismatched hex colors.
2. Layout Discipline: Prefer responsive flex/grid utilities (\`min-w-0\`, \`gap-*\`, \`max-w-7xl\`) over brittle hardcoded pixel widths so mobile (390px) never overflows horizontally.
3. Interactive Polish: Always include visible \`hover:\`, \`focus-visible:ring-2\`, disabled states, and clean \`dark:\` contrast pairs on buttons, inputs, and cards.`,
    },
    {
        id: '54-universal-docker-multistage-hardening',
        name: 'Universal Multi-Stage Docker & Compose Hardening',
        category: 'universal',
        taskScopes: ['infra'],
        contextTags: ['always'],
        sortOrder: 54,
        content: `# SKILL: Multi-Stage Docker & Compose Hardening
1. Multi-Stage Separation: Build/compile in a \`builder\` stage (copying dependency manifests before source for layer caching) and copy only compiled artifacts/prod deps into a slim runtime stage.
2. Non-Root User: Create and switch to a dedicated non-root \`USER\` (with \`--chown\`) in the final runtime stage; never run production app processes as \`root\`.
3. Healthchecks & Compose: Add explicit \`HEALTHCHECK\` on app & DB containers, use \`depends_on: { db: { condition: service_healthy } }\`, named persistent volumes, \`env_file: .env\`, and \`restart: unless-stopped\`.`,
    },
    {
        id: '55-universal-saas-tables-forms-modals',
        name: 'Universal SaaS Tables, Forms, Modals & Empty States',
        category: 'craft',
        taskScopes: ['generate', 'patch', 'compile', 'client'],
        contextTags: ['always'],
        sortOrder: 55,
        content: `# SKILL: SaaS Tables, Forms, Modals & Empty States UX
1. Data Tables: Weight column widths naturally (fluid primary titles, fixed metadata); align text left, numbers/currency right, status badges center; include search/filter toolbar, pagination, loading skeleton rows, and clear row actions.
2. Forms & Validation: Link every \`<label htmlFor>\` explicitly, show helper text + inline error feedback (\`aria-invalid\`), and disable submit buttons with a spinner during submission to prevent duplicate writes.
3. Modals & Drawers: Support \`Escape\` dismissal, scroll lock, visible focus rings, and explicit confirmation before destructive deletes.
4. Actionable Empty States: Never render a bare "0 results" text; provide an icon, helpful explanation, and primary CTA button.`,
    },
    {
        id: '56-stack-htmx-alpine-livewire-inertia',
        name: 'Stack Skill: HTMX + Alpine / Livewire 3 / Inertia.js',
        category: 'stack',
        taskScopes: ['generate', 'compile', 'client', 'api'],
        contextTags: ['stack:htmx', 'stack:livewire', 'stack:inertia'],
        sortOrder: 56,
        content: `# SKILL: Hybrid Server-Driven UI (HTMX / Alpine / Livewire / Inertia)
1. HTMX + Alpine.js: Let HTMX handle network swaps returning HTML partials (\`hx-target\`, \`hx-swap\`, \`hx-indicator\`, \`hx-boost\`), while Alpine \`x-data\` handles purely local UI state (modals, dropdowns, tabs).
2. Laravel Livewire 3: Use \`#[Validate]\` PHP attributes, prefer deferred \`wire:model\` or \`.blur\` (avoid noisy \`.live\` on every keystroke), authorize inside actions via Policies, and use \`wire:loading\` indicators.
3. Inertia.js: Keep controllers slim returning \`Inertia::render()\`, wrap expensive props in lazy closures, and use Inertia \`useForm\` for loading state and server validation error bags.`,
    },
    {
        id: '57-stack-angular-astro-solid',
        name: 'Stack Skill: Angular 19 / Astro 5 / SolidJS',
        category: 'stack',
        taskScopes: ['generate', 'compile', 'client'],
        contextTags: ['stack:angular', 'stack:astro', 'stack:solid'],
        sortOrder: 57,
        content: `# SKILL: Modern Angular 19, Astro 5 & SolidJS Standards
1. Angular 18/19: Use standalone components (no \`NgModule\`), Angular Signals (\`signal\`, \`computed\`), \`ChangeDetectionStrategy.OnPush\`, lazy \`loadComponent\` routes, and Reactive Forms.
2. Astro 5: Keep static layouts zero-JS by default; attach \`client:load\` or \`client:visible\` only to genuinely interactive island components.
3. SolidJS / SolidStart: Use \`createSignal\`/\`createResource\` without destructuring reactive props so fine-grained reactivity stays intact.`,
    },
    {
        id: '58-stack-redis-cache-ratelimit',
        name: 'Stack Skill: Redis Caching, Rate Limiting & Sessions',
        category: 'stack',
        taskScopes: ['db', 'api', 'infra'],
        contextTags: ['stack:redis'],
        sortOrder: 58,
        content: `# SKILL: Redis Caching, Rate Limiting & Session Patterns
1. Cache-Aside with Jitter: Always set a TTL plus random jitter on cached keys to prevent memory bloat and thundering-herd stampedes; invalidate explicitly on mutations.
2. Never Block Event Loop: NEVER run \`KEYS *\` in production — use \`SCAN\` or structured Redis Hashes (\`HSET\`/\`HGETALL\`) with clear key namespaces (\`app:entity:id\`).
3. Atomic Rate Limiting & Sessions: Use \`INCR\`+\`EXPIRE\` or \`ZSET\` sliding windows for auth/API rate limits and configure Redis password/ACL via environment variables.`,
    },
    {
        id: '59-stack-bootstrap-ui',
        name: 'Stack Skill: Bootstrap 5.3 Clean Admin & Responsive Views',
        category: 'stack',
        taskScopes: ['generate', 'patch', 'compile', 'client'],
        contextTags: ['stack:bootstrap'],
        sortOrder: 59,
        content: `# SKILL: Bootstrap 5.3 Clean Admin & Responsive Views
1. Grid & Spacing: Structure layouts with \`.container-fluid\`, \`.row g-3\`, and responsive \`.col-12 .col-md-6 .col-lg-4\` breakpoints; wrap tables in \`.table-responsive\`.
2. Forms & Feedback: Use \`.form-label\`, \`.form-control\`, \`.form-select\`, and \`.is-invalid\` + \`.invalid-feedback\` for validation; use \`.btn\` variants and \`.badge\` consistently.
3. Cards & Modals: Keep clean \`.card shadow-sm border-0\` wrappers and accessible \`.modal\` attributes (\`aria-labelledby\`, \`data-bs-dismiss\`).`,
    },
    {
        id: '60-universal-api-docs-smoke-verify',
        name: 'Universal Smoke Verification & API Contract Docs',
        category: 'universal',
        taskScopes: ['api', 'infra'],
        contextTags: ['always'],
        sortOrder: 60,
        content: `# SKILL: API Contract Docs & Smoke Verification
1. Runnable Smoke Checklist: Include a concise "Smoke Check" section in \`README.md\` with exact \`curl\` commands verifying \`/api/health\`, auth register/login, and one authenticated CRUD create+list roundtrip.
2. OpenAPI / Endpoint Index: Document every route, method, auth requirement, request body fields, and response status codes clearly (or expose \`/api/docs\` / \`openapi.json\` when OpenAPI docs are requested).`,
    },
    {
        id: '61-design-taste-frontend',
        name: 'Design Taste Frontend (Leonxlnx/taste-skill)',
        category: 'anti-slop',
        taskScopes: ['generate', 'patch', 'autofix', 'compile', 'client'],
        contextTags: ['always'],
        sortOrder: 61,
        content: `# SKILL: Design Taste Frontend (Leonxlnx/taste-skill)
Distilled from \`Leonxlnx/taste-skill\` (\`design-taste-frontend\`) to eliminate generic AI UI slop across all frontend views:
1. Calibrate the 3 Dials silently from the brief (default baseline 8, 6, 4):
   - \`DESIGN_VARIANCE\` (1–10): Enterprise/banking/admin -> 2–4 (clean structured grids); SaaS/marketing/consumer -> 6–8 (asymmetric 50/50 splits, varied \`2fr 1fr\` column ratios, zero monotonous 3-equal-card rows).
   - \`MOTION_INTENSITY\` (1–10): Data/admin -> 2–4 (crisp hover/active transitions); landing/consumer -> 5–6 (purposeful hero entrance & smooth hover lifts, zero gimmicky float/blob loops).
   - \`VISUAL_DENSITY\` (1–10): Landing/marketing -> 3–5 (generous negative space); dashboards/CRUD -> 7–9 (compact rows, aligned badges, tight vertical rhythm).
2. Hero & Above-the-Fold Discipline:
   - Hero MUST fit cleanly within the initial viewport without cutting off the primary CTA. Headline max 2 lines on desktop, subtext <= 20 words (3–4 lines max).
   - Avoid centered-hero templates when \`DESIGN_VARIANCE > 4\`: prefer asymmetric split heroes or left-aligned manifesto + right product UI fragment/visual.
   - Maintain equal left/right content margins across all sections with clean viewport proportions.
3. Anti-Card-Slop & Materiality:
   - NEVER use the cliché "3 equal white cards with centered icons" layout or stack heavy grey drop shadows (\`shadow-sm\`/\`shadow-md\`) on every element.
   - Replace redundant card wrappers in dense dashboards with \`border-t\`, \`divide-y\`, hairline \`1px\` borders, and crisp negative space. Inside software/feature showcase blocks, include authentic inline UI fragments or clean structural visuals rather than abstract blobs.
4. Color ("Lila Ban") & Typography Discipline:
   - Ban random bleeding purple/indigo hero gradients, neon button glows, and amorphous mesh blobs. Anchor UIs in crisp neutral surfaces (Zinc/Slate/Stone) with one high-contrast primary accent (\`var(--color-primary)\`).
   - Avoid generic default \`Inter\` on creative/editorial brand pages (favor distinctive grotesk/sans pairings from Project Design Tokens such as Geist, Plus Jakarta Sans, Outfit, Space Grotesk); ban Serif fonts on clean software dashboards.
   - Enforce tight display tracking (\`tracking-tight\`), clear font-weight contrast, and ZERO em-dashes (\`—\`) in UI headlines, body copy, buttons, or captions (use commas, periods, or colons instead).`,
    },
];

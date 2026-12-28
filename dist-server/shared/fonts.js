export const FONT_PAIRINGS = [
    {
        id: 'jakarta-inter',
        label: 'Plus Jakarta Sans + Inter',
        vibe: 'Modern SaaS, Fintech & Dashboard',
        heading: "'Plus Jakarta Sans', 'Inter', system-ui, sans-serif",
        body: "'Inter', system-ui, -apple-system, sans-serif",
        googleQuery: 'Plus+Jakarta+Sans:wght@500;600;700;800&family=Inter:wght@400;500;600;700',
    },
    {
        id: 'instrument-inter',
        label: 'Instrument Serif + Inter',
        vibe: 'Editorial, Agency & Luxury SaaS',
        heading: "'Instrument Serif', Georgia, serif",
        body: "'Inter', system-ui, -apple-system, sans-serif",
        googleQuery: 'Instrument+Serif:ital@0;1&family=Inter:wght@400;500;600;700',
    },
    {
        id: 'space-ibm',
        label: 'Space Grotesk + IBM Plex Sans',
        vibe: 'Developer Tools, AI & Tech Product',
        heading: "'Space Grotesk', system-ui, sans-serif",
        body: "'IBM Plex Sans', system-ui, sans-serif",
        googleQuery: 'Space+Grotesk:wght@500;600;700&family=IBM+Plex+Sans:wght@400;500;600',
    },
    {
        id: 'bricolage-dm',
        label: 'Bricolage Grotesque + DM Sans',
        vibe: 'Brand Startup & Creative Commerce',
        heading: "'Bricolage Grotesque', system-ui, sans-serif",
        body: "'DM Sans', system-ui, sans-serif",
        googleQuery: 'Bricolage+Grotesque:wght@600;700;800&family=DM+Sans:wght@400;500;600',
    },
    {
        id: 'playfair-lato',
        label: 'Playfair Display + Lato',
        vibe: 'Editorial, Hospitality & Fashion',
        heading: "'Playfair Display', Georgia, serif",
        body: "'Lato', system-ui, sans-serif",
        googleQuery: 'Playfair+Display:wght@600;700&family=Lato:wght@400;700',
    },
    {
        id: 'outfit-inter',
        label: 'Outfit + Inter',
        vibe: 'Consumer Mobile App & E-Commerce',
        heading: "'Outfit', system-ui, sans-serif",
        body: "'Inter', system-ui, sans-serif",
        googleQuery: 'Outfit:wght@500;600;700;800&family=Inter:wght@400;500;600',
    },
    {
        id: 'sora-mono',
        label: 'Sora + JetBrains Mono',
        vibe: 'Swiss Grid, Data & Infrastructure',
        heading: "'Sora', system-ui, sans-serif",
        body: "'Inter', system-ui, sans-serif",
        googleQuery: 'Sora:wght@600;700&family=Inter:wght@400;500;600&family=JetBrains+Mono:wght@400;500',
    },
    {
        id: 'system',
        label: 'System UI Default (Offline)',
        vibe: 'Tanpa Google Fonts eksternal',
        heading: 'system-ui, -apple-system, sans-serif',
        body: 'system-ui, -apple-system, sans-serif',
        googleQuery: '',
    },
];
export function resolveFontPairing(tokens) {
    const safeTokens = tokens && typeof tokens === 'object' && !Array.isArray(tokens) ? tokens : {};
    const rawId = safeTokens['--font-pair'];
    const id = typeof rawId === 'string' ? rawId.trim() : '';
    const found = FONT_PAIRINGS.find((p) => p.id === id);
    if (found)
        return found;
    const rawHeading = typeof safeTokens['--font-heading'] === 'string' ? safeTokens['--font-heading'] : '';
    const rawBody = typeof safeTokens['--font-body'] === 'string' ? safeTokens['--font-body'] : '';
    if (rawHeading || rawBody) {
        return {
            id: 'custom',
            label: 'Custom Font Tokens',
            vibe: 'Custom',
            heading: rawHeading || FONT_PAIRINGS[0].heading,
            body: rawBody || FONT_PAIRINGS[0].body,
            googleQuery: FONT_PAIRINGS[0].googleQuery,
        };
    }
    return FONT_PAIRINGS[0];
}
export function buildFontsHeadTags(tokens) {
    const safeTokens = tokens && typeof tokens === 'object' && !Array.isArray(tokens) ? tokens : {};
    const pair = resolveFontPairing(safeTokens);
    const safeFont = (v) => String(v ?? '').replace(/[<>{};]/g, '').replace(/\r?\n/g, ' ').trim();
    const heading = safeFont(typeof safeTokens['--font-heading'] === 'string' && safeTokens['--font-heading'] ? safeTokens['--font-heading'] : pair.heading);
    const body = safeFont(typeof safeTokens['--font-body'] === 'string' && safeTokens['--font-body'] ? safeTokens['--font-body'] : pair.body);
    const links = pair.googleQuery
        ? `<link rel="preconnect" href="https://fonts.googleapis.com">\n<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>\n<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=${pair.googleQuery}&display=swap">`
        : '';
    const style = `<style id="kf-font-vars">:root{--font-heading:${heading};--font-body:${body};}body{font-family:var(--font-body);}h1,h2,h3,h4,.font-heading{font-family:var(--font-heading);}</style>`;
    return [links, style].filter(Boolean).join('\n');
}

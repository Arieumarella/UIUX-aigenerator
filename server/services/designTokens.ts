import type { ScreenPlanItem } from '../../shared/types.js';
import { resolveFontPairing } from '../../shared/fonts.js';

export interface TokenSwatch {
  name: string;
  value: string;
  source: 'token' | 'screen';
}

export interface DesignTokensSummary {
  colors: TokenSwatch[];
  radii: { name: string; value: string }[];
  fonts: string[];
}

export interface DesignTokensExport {
  projectName: string;
  summary: DesignTokensSummary;
  files: {
    css: string;
    tailwindV4: string;
    tailwindV3: string;
    w3cJson: string;
  };
}

const DEFAULT_TOKENS: Record<string, string> = {
  '--color-primary': '#4f46e5',
  '--color-bg': '#ffffff',
  '--color-surface': '#f8fafc',
  '--color-text': '#0f172a',
  '--color-muted': '#64748b',
  '--color-border': '#e2e8f0',
  '--radius-md': '0.75rem',
};

const RADIUS_CLASS_MAP: Record<string, string> = {
  'rounded-none': '0px',
  'rounded-sm': '0.125rem',
  'rounded': '0.25rem',
  'rounded-md': '0.375rem',
  'rounded-lg': '0.5rem',
  'rounded-xl': '0.75rem',
  'rounded-2xl': '1rem',
  'rounded-3xl': '1.5rem',
  'rounded-full': '9999px',
};

function normalizeHex(hex: string): string {
  const clean = hex.trim().toLowerCase();
  if (/^#[0-9a-f]{3}$/.test(clean)) {
    return `#${clean[1]}${clean[1]}${clean[2]}${clean[2]}${clean[3]}${clean[3]}`;
  }
  return clean;
}

function isColorValue(val: string): boolean {
  const v = val.trim().toLowerCase();
  return /^#[0-9a-f]{3,8}$/.test(v) || v.startsWith('rgb') || v.startsWith('hsl');
}

function safeSlug(name: string): string {
  return name
    .replace(/^--+/, '')
    .replace(/^color-/, '')
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'token';
}

export function extractProjectDesignTokens(
  project: { name: string; designTokensJson: string },
  screenRows: { htmlContent: string }[],
): DesignTokensExport {
  let rawTokens: Record<string, string> = {};
  try {
    rawTokens = JSON.parse(project.designTokensJson || '{}') as Record<string, string>;
  } catch {
    rawTokens = {};
  }

  const mergedTokens: Record<string, string> = { ...DEFAULT_TOKENS };
  if (rawTokens && typeof rawTokens === 'object' && !Array.isArray(rawTokens)) {
    for (const [k, v] of Object.entries(rawTokens)) {
      if (typeof v === 'string' && v.trim()) {
        const key = k.startsWith('--') ? k : `--${k}`;
        mergedTokens[key] = v.trim();
      }
    }
  }

  const colors: TokenSwatch[] = [];
  const seenHex = new Set<string>();
  const radii: { name: string; value: string }[] = [];
  const seenRadii = new Set<string>();
  const fontSet = new Set<string>();

  for (const [k, v] of Object.entries(mergedTokens)) {
    const val = v.startsWith('#') ? normalizeHex(v) : v;
    if (k.includes('color') || isColorValue(val)) {
      const name = safeSlug(k);
      colors.push({ name, value: val, source: 'token' });
      if (val.startsWith('#')) seenHex.add(val.toLowerCase());
    } else if (k.includes('radius')) {
      const name = safeSlug(k.replace(/^--radius-?/, '') || 'md');
      radii.push({ name, value: v });
      seenRadii.add(v);
    } else if (k.includes('font') && k !== '--font-pair') {
      fontSet.add(v);
    }
  }

  // Scan screens HTML for recurring hex colors, rounded utilities, and font families
  const screenHexCounts = new Map<string, number>();
  const screenRadiiCounts = new Map<string, string>();
  for (const row of screenRows) {
    const html = row.htmlContent || '';
    if (!html) continue;

    for (const m of html.matchAll(/#[0-9a-fA-F]{3,8}\b/g)) {
      const norm = normalizeHex(m[0]);
      if (norm.length === 7 || norm.length === 9) {
        screenHexCounts.set(norm, (screenHexCounts.get(norm) || 0) + 1);
      }
    }

    const htmlNoTags = html.replace(/<[^>]*>/g, ' ');
    for (const [cls, val] of Object.entries(RADIUS_CLASS_MAP)) {
      const re = new RegExp(`(?:^|[\\s"'])${cls.replace(/-/g, '\\-')}(?=$|[\\s"'])`);
      if (re.test(htmlNoTags) || re.test(html)) {
        screenRadiiCounts.set(cls.replace('rounded-', '') || 'default', val);
      }
    }

    for (const m of html.matchAll(/font-family:\s*([^;"'}\n]+)/gi)) {
      const cleanFont = m[1].trim().replace(/['"]/g, '');
      if (cleanFont) fontSet.add(cleanFont);
    }
    if (/\bfont-sans\b/.test(html)) fontSet.add('Inter, system-ui, sans-serif');
    if (/\bfont-mono\b/.test(html)) fontSet.add('JetBrains Mono, ui-monospace, monospace');
    if (/\bfont-serif\b/.test(html)) fontSet.add('Georgia, Cambria, serif');
  }

  let paletteIdx = 1;
  for (const [hex] of [...screenHexCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 14)) {
    if (seenHex.has(hex)) continue;
    seenHex.add(hex);
    colors.push({ name: `palette-${paletteIdx++}`, value: hex, source: 'screen' });
  }

  for (const [name, val] of screenRadiiCounts.entries()) {
    if (radii.some((r) => r.name === name) || seenRadii.has(val)) continue;
    seenRadii.add(val);
    radii.push({ name, value: val });
  }

  const pair = resolveFontPairing(mergedTokens);
  const headingFont = mergedTokens['--font-heading'] || pair.heading;
  const bodyFont = mergedTokens['--font-body'] || pair.body;
  const fonts = fontSet.size ? [...new Set([headingFont, bodyFont, ...fontSet])] : [headingFont, bodyFont];

  const safeCssVal = (v: string) => String(v).replace(/[<>{};]/g, '').replace(/\r?\n/g, ' ').trim();
  const safeComment = (v: string) => String(v).replace(/\*\//g, '* /').replace(/\r?\n/g, ' ').trim();
  const safeHeadingFont = safeCssVal(headingFont);
  const safeBodyFont = safeCssVal(bodyFont);

  // 1. Standard CSS Variables (tokens.css)
  const cssLines: string[] = [
    `/* Kodingin Design Tokens — ${safeComment(project.name)} */`,
    ':root {',
  ];
  for (const c of colors) {
    cssLines.push(`  --color-${c.name}: ${safeCssVal(c.value)};`);
  }
  for (const r of radii) {
    cssLines.push(`  --radius-${r.name}: ${safeCssVal(r.value)};`);
  }
  cssLines.push(`  --font-heading: ${safeHeadingFont};`);
  cssLines.push(`  --font-body: ${safeBodyFont};`);
  cssLines.push(`  --font-sans: ${safeBodyFont};`);
  cssLines.push('}');
  const css = `${cssLines.join('\n')}\n`;

  // 2. Tailwind v4 @theme (theme.css)
  const v4Lines: string[] = [
    `/* Kodingin Tailwind CSS v4 @theme — ${safeComment(project.name)} */`,
    '@import "tailwindcss";',
    '',
    '@theme {',
  ];
  for (const c of colors) {
    v4Lines.push(`  --color-${c.name}: ${safeCssVal(c.value)};`);
  }
  for (const r of radii) {
    v4Lines.push(`  --radius-${r.name}: ${safeCssVal(r.value)};`);
  }
  v4Lines.push(`  --font-heading: ${safeHeadingFont};`);
  v4Lines.push(`  --font-sans: ${safeBodyFont};`);
  v4Lines.push('}');
  const tailwindV4 = `${v4Lines.join('\n')}\n`;

  // 3. Tailwind v3 CommonJS config (tailwind.config.js)
  const v3Colors: Record<string, string> = {};
  for (const c of colors) v3Colors[c.name] = c.value;
  const v3Radii: Record<string, string> = {};
  for (const r of radii) v3Radii[r.name] = r.value;
  const v3Config = {
    theme: {
      extend: {
        colors: v3Colors,
        borderRadius: v3Radii,
        fontFamily: {
          heading: headingFont.split(',').map((s) => s.trim()),
          sans: bodyFont.split(',').map((s) => s.trim()),
        },
      },
    },
  };
  const tailwindV3 = `// Kodingin Tailwind v3 Config — ${safeComment(project.name)}\n/** @type {import('tailwindcss').Config} */\nmodule.exports = ${JSON.stringify(v3Config, null, 2)};\n`;

  // 4. W3C Design Tokens Format JSON (tokens.json)
  const w3cObj: {
    $schema: string;
    color: Record<string, { $value: string; $type: 'color'; $description?: string }>;
    dimension: Record<string, { $value: string; $type: 'dimension' }>;
    fontFamily: Record<string, { $value: string; $type: 'fontFamily' }>;
  } = {
    $schema: 'https://tr.designtokens.org/format/',
    color: {},
    dimension: {},
    fontFamily: {},
  };
  for (const c of colors) {
    w3cObj.color[c.name] = {
      $value: c.value,
      $type: 'color',
      $description: c.source === 'token' ? 'Project design token' : 'Extracted from generated screens',
    };
  }
  for (const r of radii) {
    w3cObj.dimension[`radius-${r.name}`] = { $value: r.value, $type: 'dimension' };
  }
  w3cObj.fontFamily.heading = { $value: headingFont, $type: 'fontFamily' };
  w3cObj.fontFamily.sans = { $value: bodyFont, $type: 'fontFamily' };
  const w3cJson = `${JSON.stringify(w3cObj, null, 2)}\n`;

  return {
    projectName: project.name,
    summary: { colors, radii, fonts },
    files: { css, tailwindV4, tailwindV3, w3cJson },
  };
}

export function sitemapSlugsSummary(sitemapJson: string): string {
  try {
    const items = JSON.parse(sitemapJson || '[]') as ScreenPlanItem[];
    return items.map((s) => `${s.slug}: ${s.title}`).join('\n');
  } catch {
    return '';
  }
}

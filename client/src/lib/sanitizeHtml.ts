import { buildFontsHeadTags } from '../../../shared/fonts';

/**
 * Serialize design tokens into safe CSS custom property declarations for inline <style> blocks.
 * Prevents breaking out of `:root { ... }` via keys or values containing `<`, `>`, `{`, `}`, or `;`.
 */
export function formatTokensCss(tokens: Record<string, string>): string {
  return Object.entries(tokens)
    .filter(([k]) => /^--[a-zA-Z0-9_-]+$/.test(k.trim()))
    .map(([k, v]) => `${k.trim()}: ${String(v).replace(/[<>{};]/g, '').trim()};`)
    .join(' ');
}

/**
 * Client-side HTML sanitizer for srcdoc preview frames.
 * Strips executable scripts, nested frames, inline event handlers, and javascript: URIs
 * while keeping Tailwind CSS classes, Lucide tags, SVG icons, and data-* attributes intact.
 */
const BAD_TAGS = 'script, iframe, object, embed, meta, link, style, base, foreignobject, animate, set, animatetransform, animatemotion, noscript, noembed, noframes, xmp, plaintext';
const URL_ATTRS = ['href', 'src', 'action', 'formaction', 'xlink:href', 'srcset', 'poster', 'data', 'background', 'ping'];
const SAFE_RASTER_DATA = /^data:image\/(png|jpeg|jpg|webp|gif);base64,/i;

function normalizeCssForCheck(raw: string): string {
  return raw
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\\([0-9a-fA-F]{1,6})\s?/g, (_m, hex: string) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    })
    .replace(/[\x00-\x20\x7f]+/g, '')
    .toLowerCase();
}

function isBadUrl(name: string, rawVal: string): boolean {
  const compact = rawVal.trim().replace(/[\x00-\x20\x7f]+/g, '').toLowerCase();
  if (compact.startsWith('javascript:') || compact.startsWith('vbscript:')) return true;
  if (compact.startsWith('data:')) {
    return !((name === 'src' || name === 'poster') && SAFE_RASTER_DATA.test(compact));
  }
  return false;
}

function sanitizeContainer(container: ParentNode) {
  container.querySelectorAll(BAD_TAGS).forEach((el) => el.remove());

  container.querySelectorAll('form').forEach((form) => {
    form.removeAttribute('action');
    form.removeAttribute('formaction');
    form.removeAttribute('target');
    form.removeAttribute('method');
  });

  container.querySelectorAll('*').forEach((el) => {
    if (el instanceof HTMLTemplateElement) {
      sanitizeContainer(el.content);
    }
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      if (/^on[a-z]+$/.test(name) || name === 'formaction') {
        el.removeAttribute(attr.name);
        continue;
      }
      if (name === 'style') {
        const cssCheck = normalizeCssForCheck(attr.value);
        if (
          /url\(['"]?(javascript:|vbscript:|data:(?!image\/(?:png|jpeg|jpg|webp|gif);base64,))/.test(cssCheck) ||
          /expression\(/.test(cssCheck) ||
          cssCheck.includes('@import') ||
          cssCheck.includes('behavior:') ||
          cssCheck.includes('-moz-binding:')
        ) {
          el.removeAttribute(attr.name);
        }
        continue;
      }
      if (URL_ATTRS.includes(name)) {
        if (name === 'srcset') {
          const safeParts = attr.value
            .split(',')
            .map((part) => part.trim())
            .filter((part) => {
              const url = part.split(/\s+/)[0] || '';
              return url && !isBadUrl('src', url);
            });
          if (safeParts.length) el.setAttribute('srcset', safeParts.join(', '));
          else el.removeAttribute('srcset');
        } else if (isBadUrl(name, attr.value)) {
          if (name === 'href') el.setAttribute('href', '#');
          else el.removeAttribute(attr.name);
        }
      }
    }
  });
}

export function sanitizePreviewHtml(html: string): string {
  if (!html?.trim()) return '';
  try {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    sanitizeContainer(doc.body);
    return doc.body.innerHTML;
  } catch {
    return '';
  }
}

/**
 * Build a sandboxed preview srcdoc that matches CanvasBoard's rendering environment
 * (Tailwind CDN darkMode:'class', Google Fonts, :root tokens, Lucide icons, box-sizing, color-scheme).
 */
export function buildStaticPreviewSrcDoc(
  html: string,
  tokens: Record<string, string>,
  darkPreview: boolean,
  options?: { extraCss?: string; extraRootCss?: string },
): string {
  const tokensCss = formatTokensCss(tokens);
  const safe = sanitizePreviewHtml(html);
  const extraRoot = options?.extraRootCss ? ` ${options.extraRootCss}` : '';
  const extraCss = options?.extraCss || '';
  return `<!doctype html>
<html lang="id" class="${darkPreview ? 'dark' : ''}" style="color-scheme:${darkPreview ? 'dark' : 'light'}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <script src="https://cdn.tailwindcss.com"></script>
  <script>try{tailwind.config={darkMode:'class'};}catch(e){}</script>
  <script src="https://unpkg.com/lucide@latest/dist/umd/lucide.min.js"></script>
  ${buildFontsHeadTags(tokens)}
  <style>
    :root { ${tokensCss}${extraRoot} }
    * { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; min-height: 100%; }
    ${extraCss}
  </style>
</head>
<body class="${darkPreview ? 'bg-zinc-950 text-zinc-100' : 'bg-white text-slate-900'}">
${safe}
<script>
(function(){
  function runLucide(){ try { if (window.lucide) window.lucide.createIcons(); } catch(e) {} }
  runLucide();
  window.addEventListener('load', runLucide);
})();
</script>
</body>
</html>`;
}

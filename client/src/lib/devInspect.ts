const VOID_TAGS = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr',
]);

const ATTR_REACT_MAP: Record<string, string> = {
  class: 'className',
  for: 'htmlFor',
  tabindex: 'tabIndex',
  readonly: 'readOnly',
  maxlength: 'maxLength',
  colspan: 'colSpan',
  rowspan: 'rowSpan',
  'stroke-width': 'strokeWidth',
  'stroke-linecap': 'strokeLinecap',
  'stroke-linejoin': 'strokeLinejoin',
  'fill-rule': 'fillRule',
  'clip-rule': 'clipRule',
  viewbox: 'viewBox',
  srcset: 'srcSet',
  autocomplete: 'autoComplete',
  autofocus: 'autoFocus',
};

function toPascalCase(kebab: string): string {
  return kebab
    .split(/[^a-zA-Z0-9]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('');
}

function cssStyleStringToObject(styleStr: string): string {
  const entries = styleStr
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((decl) => {
      const colon = decl.indexOf(':');
      if (colon === -1) return null;
      const rawProp = decl.slice(0, colon).trim().toLowerCase();
      const val = decl.slice(colon + 1).trim().replace(/'/g, "\\'");
      const camelProp = rawProp.replace(/-([a-z])/g, (_, ch: string) => ch.toUpperCase());
      return `${camelProp}: '${val}'`;
    })
    .filter(Boolean);
  return entries.length ? `{{ ${entries.join(', ')} }}` : '{{}}';
}

export function cleanHtmlForExport(outerHtml: string): string {
  if (!outerHtml) return '';
  if (typeof DOMParser !== 'undefined') {
    const doc = new DOMParser().parseFromString(`<body>${outerHtml}</body>`, 'text/html');
    doc.querySelectorAll('[data-kf-bridge]').forEach((n) => n.remove());
    doc.querySelectorAll('*').forEach((el) => {
      el.removeAttribute('data-uid');
      el.removeAttribute('data-kf-hl');
      el.removeAttribute('data-kf-mode');
      el.removeAttribute('contenteditable');
    });
    return doc.body.innerHTML.trim();
  }
  return outerHtml
    .replace(/\sdata-uid="[^"]*"/g, '')
    .replace(/\sdata-kf-[a-z-]+="[^"]*"/g, '')
    .replace(/\scontenteditable="[^"]*"/g, '')
    .trim();
}

export function htmlToJsx(outerHtml: string): string {
  let code = cleanHtmlForExport(outerHtml);

  // Convert Lucide <i data-lucide="icon-name" ...></i> -> <IconName ... />
  code = code.replace(
    /<i\b([^>]*?)\sdata-lucide="([^"]+)"([^>]*)>\s*<\/i>/gi,
    (_m, before: string, iconName: string, after: string) => {
      const comp = toPascalCase(iconName) || 'Icon';
      const attrs = `${before} ${after}`.replace(/\s+/g, ' ').trim();
      return attrs ? `<${comp} ${attrs} />` : `<${comp} />`;
    },
  );

  // Convert inline style="..." -> style={{ ... }}
  code = code.replace(/\sstyle="([^"]*)"/gi, (_m, styleVal: string) => {
    return ` style=${cssStyleStringToObject(styleVal)}`;
  });

  // Convert HTML/SVG attribute names to React JSX equivalents (attribute boundary only)
  for (const [htmlAttr, jsxAttr] of Object.entries(ATTR_REACT_MAP)) {
    const re = new RegExp(`(\\s)${htmlAttr}(?==|\\s|\\/?>)`, 'gi');
    code = code.replace(re, `$1${jsxAttr}`);
  }

  // Self-close HTML void elements that aren't already self-closed
  code = code.replace(/<([a-zA-Z0-9]+)\b([^>]*?)>/g, (match, tag: string, attrs: string) => {
    const lower = tag.toLowerCase();
    if (!VOID_TAGS.has(lower)) return match;
    if (attrs.trimEnd().endsWith('/')) return match;
    return `<${tag}${attrs} />`;
  });

  return code;
}

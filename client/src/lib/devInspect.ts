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
  // Split on semicolons outside quotes/parentheses so `url("data:image/png;base64,...")` stays intact.
  const decls: string[] = [];
  let cur = '';
  let quote: string | null = null;
  let parenDepth = 0;
  for (let i = 0; i < styleStr.length; i++) {
    const ch = styleStr[i];
    if (quote) {
      cur += ch;
      if (ch === '\\' && i + 1 < styleStr.length) cur += styleStr[++i];
      else if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
      cur += ch;
    } else if (ch === '(') {
      parenDepth++;
      cur += ch;
    } else if (ch === ')') {
      if (parenDepth > 0) parenDepth--;
      cur += ch;
    } else if (ch === ';' && parenDepth === 0) {
      decls.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  if (cur.trim()) decls.push(cur);
  const entries = decls
    .map((s) => s.trim())
    .filter(Boolean)
    .map((decl) => {
      const colon = decl.indexOf(':');
      if (colon === -1) return null;
      const rawProp = decl.slice(0, colon).trim().toLowerCase();
      const val = decl
        .slice(colon + 1)
        .trim()
        .replace(/\\/g, '\\\\')
        .replace(/'/g, "\\'")
        .replace(/\r?\n/g, '\\n');
      const key = rawProp.startsWith('--')
        ? `'${rawProp}'`
        : rawProp.replace(/-([a-z])/g, (_, ch: string) => ch.toUpperCase());
      return `${key}: '${val}'`;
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
      if (el.hasAttribute('data-kf-hl') && el instanceof HTMLElement) {
        el.style.outline = '';
        el.style.outlineOffset = '';
        if (!el.getAttribute('style')?.trim()) el.removeAttribute('style');
      }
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

  // Convert HTML comments <!-- ... --> -> {/* ... */}
  code = code.replace(/<!--([\s\S]*?)-->/g, (_m, inner: string) => `{/*${inner.replace(/\*\//g, '* /')}*/}`);

  // Convert Lucide <i data-lucide="icon-name" ...></i> -> <IconName ... />
  code = code.replace(
    /<i\b([^>]*?)\sdata-lucide="([^"]+)"([^>]*)>\s*<\/i>/gi,
    (_m, before: string, iconName: string, after: string) => {
      const comp = toPascalCase(iconName) || 'Icon';
      const attrs = `${before} ${after}`.replace(/\s+/g, ' ').trim();
      return attrs ? `<${comp} ${attrs} />` : `<${comp} />`;
    },
  );

  // Transform strictly opening tags (respecting quoted attribute values that contain `>`).
  const BOOL_ATTRS = new Set(['readonly', 'autofocus']);
  const OPEN_TAG_RE = /<[a-zA-Z](?:"[^"]*"|'[^']*'|[^'">])*>/g;
  code = code.replace(OPEN_TAG_RE, (openTag) => {
    let tag = openTag.replace(
      /("[^"]*"|'[^']*')|(\s)([a-zA-Z-]+)(\s*=)?/g,
      (m, quoted?: string, ws?: string, name?: string, eq?: string) => {
        if (quoted) return m;
        const lower = (name || '').toLowerCase();
        const mapped = ATTR_REACT_MAP[lower];
        if (!mapped) return m;
        if (eq || BOOL_ATTRS.has(lower)) return `${ws}${mapped}${eq || ''}`;
        return m;
      },
    );
    tag = tag.replace(/\sstyle=(?:"([^"]*)"|'([^']*)')/gi, (_m, dq?: string, sq?: string) => {
      return ` style=${cssStyleStringToObject(dq ?? sq ?? '')}`;
    });
    const mTag = tag.match(/^<([a-zA-Z0-9]+)\b([\s\S]*?)>$/);
    if (mTag) {
      const lower = mTag[1].toLowerCase();
      if (VOID_TAGS.has(lower) && !mTag[2].trimEnd().endsWith('/')) {
        return `<${mTag[1]}${mTag[2]} />`;
      }
    }
    return tag;
  });

  return code;
}

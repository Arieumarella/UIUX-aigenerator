import type { AppSpec } from '../../../shared/types';
import { buildFontsHeadTags } from '../../../shared/fonts';
import { formatTokensCss, sanitizePreviewHtml } from './sanitizeHtml';
import type { AssetRow, ScreenRow } from './api';

export interface GeneratedFileItem {
  path: string;
  content: string;
}

export interface PreviewPageItem {
  id: string;
  slug: string;
  title: string;
  route: string;
  sourcePath?: string;
  codeHtml?: string;
  canvasHtml?: string;
}

function sampleForExpr(expr: string): string {
  const e = expr.toLowerCase();
  if (/(price|total|amount|harga|bayar|biaya|subtotal|saldo)/.test(e)) return 'Rp 145.000';
  if (/(count|qty|jumlah|stock|stok|total_|num)/.test(e)) return '24';
  if (/(email)/.test(e)) return 'admin@kanvas.id';
  if (/(phone|telp|hp|wa)/.test(e)) return '0812-3456-7890';
  if (/(date|created|updated|tanggal|waktu|time)/.test(e)) return '16 Des 2026';
  if (/(status|state)/.test(e)) return 'Aktif';
  if (/(role)/.test(e)) return 'Admin';
  if (/(user|author|owner|customer|nama|name)/.test(e)) return 'Raka Pratama';
  if (/(title|judul|label|heading)/.test(e)) return 'Ringkasan Operasional';
  if (/(desc|description|note|catatan|alamat|address)/.test(e)) return 'Data contoh tampilan langsung dari generator full-stack.';
  if (/(id|code|kode|slug)/.test(e)) return 'INV-0042';
  return 'Sample Data';
}

function findFileByHint(files: GeneratedFileItem[], hint: string): GeneratedFileItem | undefined {
  const norm = hint.replace(/['"]/g, '').replace(/\./g, '/').trim().toLowerCase();
  return (
    files.find((f) => {
      const p = f.path.toLowerCase();
      return p.endsWith(`/${norm}.blade.php`) || p === `${norm}.blade.php` || p.endsWith(`/${norm}.php`) || p === `${norm}.php` || p.endsWith(`/${norm}.html`) || p === `${norm}.html`;
    }) ||
    files.find((f) => {
      const p = f.path.toLowerCase();
      return p.endsWith(`/${norm}`) || p === norm;
    })
  );
}

function repeatBlock(inner: string, times = 2): string {
  return Array.from({ length: times }, () => inner).join('\n');
}

function toKebabCase(name: string): string {
  return name
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/([A-Za-z])(\d)/g, '$1-$2')
    .toLowerCase();
}

function resolveLocalAssetUrls(html: string, assets?: AssetRow[]): string {
  if (!html || !assets?.length) return html;
  let out = html;
  for (const a of assets) {
    const cleanName = String(a.filename || '').replace(/\\/g, '/').split('/').pop();
    if (!cleanName) continue;
    const targetUrl = `/api/assets/${a.projectId}/${a.id}`;
    const escaped = cleanName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`(?:\\.{0,2}/)?assets/${escaped}(?=["'\\s)?#]|$)`, 'g');
    out = out.replace(re, targetUrl);
  }
  return out;
}

const UNITLESS_CSS_PROPS = new Set([
  'font-weight', 'opacity', 'z-index', 'line-height', 'flex', 'flex-grow', 'flex-shrink',
  'order', 'grid-column', 'grid-row', 'aspect-ratio', 'scale', 'columns', 'tab-size',
]);

function convertJsxStyleObject(styleExpr: string): string {
  const decls: string[] = [];
  const pairRe = /([a-zA-Z_$][a-zA-Z0-9_$]*)\s*:\s*(?:'([^']*)'|"([^"]*)"|(-?\d+(?:\.\d+)?))/g;
  let m: RegExpExecArray | null;
  while ((m = pairRe.exec(styleExpr)) !== null) {
    const cssKey = m[1].replace(/[A-Z]/g, (ch) => `-${ch.toLowerCase()}`);
    const val =
      m[2] ??
      m[3] ??
      (m[4] !== undefined ? (UNITLESS_CSS_PROPS.has(cssKey) ? m[4] : `${m[4]}px`) : '');
    if (val) decls.push(`${cssKey}:${val}`);
  }
  return decls.join(';');
}

function extractStaticTemplateClasses(tplBody: string): string {
  const staticParts: string[] = [];
  // Keep literal chunks outside ${...}, and pick only the primary branch string from ternaries so classes don't collide
  const buf = tplBody.replace(/\$\{([^}]*)\}/g, (_m, expr: string) => {
    const firstStr = expr.match(/['"]([^'"]+)['"]/);
    if (firstStr) staticParts.push(firstStr[1]);
    return ' ';
  });
  staticParts.unshift(buf);
  return staticParts.join(' ').replace(/\s+/g, ' ').trim();
}

function findLocalComponentFile(allFiles: GeneratedFileItem[], compName: string, excludePath: string): GeneratedFileItem | undefined {
  return allFiles.find((f) => {
    if (f.path === excludePath) return false;
    const base = f.path.split('/').pop()?.replace(/\.(tsx|jsx|vue|svelte)$/, '');
    return base === compName;
  });
}

function renderBladeToHtml(file: GeneratedFileItem, allFiles: GeneratedFileItem[]): string {
  // Strip Blade comments FIRST so commented-out @extends/@include/@foreach do not execute.
  let html = file.content.replace(/\{\{--[\s\S]*?--\}\}/g, '');

  // Resolve @extends('layouts.app') + @section('content')
  const extMatch = html.match(/@extends\(\s*['"]([^'"]+)['"]\s*\)/);
  if (extMatch) {
    const layout = findFileByHint(allFiles, extMatch[1]);
    const secMatch = html.match(/@section\(\s*['"]content['"]\s*\)([\s\S]*?)(?:@endsection|@stop)/);
    if (layout && secMatch) {
      html = layout.content.replace(/\{\{--[\s\S]*?--\}\}/g, '').replace(/@yield\(\s*['"]content['"][^)]*\)/g, secMatch[1]);
    }
  }

  // Expand @include('partials.nav')
  html = html.replace(/@include\(\s*['"]([^'"]+)['"][^)]*\)/g, (_m, ref: string) => {
    return (findFileByHint(allFiles, ref)?.content || '').replace(/\{\{--[\s\S]*?--\}\}/g, '');
  });

  // Expand @foreach(...) ... @endforeach twice (supports nested parens like collect($items))
  html = html.replace(/@foreach\s*\((?:[^()]|\([^()]*\))*\)([\s\S]*?)@endforeach/g, (_m, inner: string) => repeatBlock(inner, 2));
  html = html.replace(/@forelse\s*\((?:[^()]|\([^()]*\))*\)([\s\S]*?)(?:@empty[\s\S]*?)?@endforelse/g, (_m, inner: string) => repeatBlock(inner, 2));

  // Keep only the primary branch of flat @if ... @else ... @endif so UI isn't duplicated
  html = html.replace(
    /@if\s*\((?:[^()]|\([^()]*\))*\)((?:(?!@if\b)[\s\S])*?)@else(?:(?!@if\b)[\s\S])*?@endif/g,
    '$1',
  );

  // Strip Blade directives (supports one level of nested parens like auth()->check())
  html = html
    .replace(/@(?:csrf|method\([^)]*\)|vite\([^)]*\)|section\([^)]*\)|endsection|stop|show|yield\([^)]*\)|stack\([^)]*\)|push\([^)]*\)|endpush)/g, '')
    .replace(/@(?:if|elseif|unless|auth|guest|can|cannot|isset|empty)\s*\((?:[^()]|\([^()]*\))*\)/g, '')
    .replace(/@(?:else|endif|endunless|endauth|endguest|endcan|endcannot|endisset|endempty|endforeach|endforelse)/g, '')
    .replace(/\{!!\s*([^}]+)\s*!!\}/g, (_m, expr: string) => sampleForExpr(expr))
    .replace(/\{\{\s*([^}]+)\s*\}\}/g, (_m, expr: string) => sampleForExpr(expr));

  return html;
}

function renderPhpViewToHtml(file: GeneratedFileItem, allFiles: GeneratedFileItem[]): string {
  let html = file.content;

  // CI4 $this->extend('layouts/main') + $this->section('content')
  const ci4Ext = html.match(/\$this->extend\(\s*['"]([^'"]+)['"]\s*\)/);
  if (ci4Ext) {
    const layout = findFileByHint(allFiles, ci4Ext[1]);
    const sec = html.match(/\$this->section\(\s*['"]content['"]\s*\)\s*\?>([\s\S]*?)<\?(?:php)?\s*\$this->endSection/);
    if (layout && sec) {
      html = layout.content.replace(/<\?=\s*\$this->renderSection\(\s*['"]content['"]\s*\)\s*\?>/g, sec[1]);
    }
  }

  // Inline $this->include('...') or $this->load->view('...')
  html = html.replace(/<\?(?:php)?[^?]*?\$(?:this->include|this->load->view)\(\s*['"]([^'"]+)['"][^)]*\)[^?]*?\?>/g, (_m, ref: string) => {
    return findFileByHint(allFiles, ref)?.content || '';
  });

  // Replace echo / short-echo tags (allows ternary `?` and null-coalescing `??` inside `<?= ... ?>`)
  html = html
    .replace(/<\?=\s*([\s\S]*?)\s*\?>/g, (_m, expr: string) => sampleForExpr(expr))
    .replace(/<\?php\s+echo\s+([\s\S]*?);?\s*\?>/gi, (_m, expr: string) => sampleForExpr(expr))
    .replace(/<\?(?:php)?[\s\S]*?\?>/g, '');

  return html;
}

function extractBalancedReturnJsx(src: string): string {
  const matches = [...src.matchAll(/return\s*\(\s*(<(?:[A-Za-z]|>)[^]*)/g)];
  if (!matches.length) {
    const plain = [...src.matchAll(/return\s+(<(?:[A-Za-z]|>)[\s\S]*?>)\s*(?:;|\r?\n\s*\})/g)];
    return plain.length ? plain[plain.length - 1][1].trim() : '';
  }
  const tail = matches[matches.length - 1][1];
  let depth = 1;
  let i = 0;
  let quote: string | null = null;
  for (; i < tail.length; i++) {
    const ch = tail[i];
    if (quote) {
      if (ch === '\\') {
        i++;
        continue;
      }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      quote = ch;
    } else if (ch === '(') {
      depth++;
    } else if (ch === ')') {
      depth--;
      if (depth === 0) break;
    }
  }
  return tail.slice(0, i).trim();
}

function stripJsxEventHandlers(src: string): string {
  let out = '';
  let i = 0;
  let inTag = false;
  let quote: string | null = null;
  while (i < src.length) {
    const ch = src[i];
    if (quote) {
      out += ch;
      if (ch === '\\' && i + 1 < src.length) out += src[++i];
      else if (ch === quote) quote = null;
      i++;
      continue;
    }
    if (ch === '<') {
      inTag = true;
      out += ch;
      i++;
      continue;
    }
    if (ch === '>') {
      inTag = false;
      out += ch;
      i++;
      continue;
    }
    if (inTag && (ch === '"' || ch === "'")) {
      quote = ch;
      out += ch;
      i++;
      continue;
    }
    if (inTag && /\s/.test(ch)) {
      const m = src.slice(i).match(/^\s+on[A-Z][a-zA-Z]*=\{/);
      if (m) {
        let j = i + m[0].length;
        let depth = 1;
        let hQuote: string | null = null;
        while (j < src.length && depth > 0) {
          const hch = src[j];
          if (hQuote) {
            if (hch === '\\') {
              j += 2;
              continue;
            }
            if (hch === hQuote) hQuote = null;
          } else if (hch === '"' || hch === "'" || hch === '`') {
            hQuote = hch;
          } else if (hch === '{') {
            depth++;
          } else if (hch === '}') {
            depth--;
          }
          j++;
        }
        i = j;
        continue;
      }
    }
    out += ch;
    i++;
  }
  return out;
}

/** Linear-time scanner for `<Tag ...>` that respects quotes and `{...}` braces (zero ReDoS backtracking). */
function readOpenTagEnd(src: string, openLtIdx: number): { endIdx: number; selfClosing: boolean } | null {
  let i = openLtIdx + 1;
  let quote: string | null = null;
  let braceDepth = 0;
  while (i < src.length) {
    const ch = src[i];
    if (quote) {
      if (ch === '\\') {
        i += 2;
        continue;
      }
      if (ch === quote) quote = null;
      i++;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      quote = ch;
      i++;
      continue;
    }
    if (ch === '{') {
      braceDepth++;
      i++;
      continue;
    }
    if (ch === '}') {
      if (braceDepth > 0) braceDepth--;
      i++;
      continue;
    }
    if (ch === '>' && braceDepth === 0) {
      const before = src.slice(openLtIdx, i).trimEnd();
      return { endIdx: i + 1, selfClosing: before.endsWith('/') };
    }
    i++;
  }
  return null;
}

function findMatchingCloseTag(src: string, fromIdx: number, tagName: string): { openStart: number; closeEnd: number } | null {
  const openToken = `<${tagName}`;
  const closeToken = `</${tagName}>`;
  let depth = 1;
  let pos = fromIdx;
  while (pos < src.length) {
    const nextOpen = src.indexOf(openToken, pos);
    const nextClose = src.indexOf(closeToken, pos);
    if (nextClose === -1) return null;
    if (nextOpen !== -1 && nextOpen < nextClose) {
      const after = src[nextOpen + openToken.length] || '';
      if (/[\s/>]/.test(after)) {
        const tag = readOpenTagEnd(src, nextOpen);
        if (!tag) return null;
        if (!tag.selfClosing) depth++;
        pos = tag.endIdx;
        continue;
      }
      pos = nextOpen + openToken.length;
      continue;
    }
    depth--;
    if (depth === 0) {
      return { openStart: nextClose, closeEnd: nextClose + closeToken.length };
    }
    pos = nextClose + closeToken.length;
  }
  return null;
}

function expandPascalComponents(
  src: string,
  opts: {
    onWrapper?: (compName: string, attrs: string, innerChildren: string) => string | null;
    onSelfClosing?: (compName: string, attrs: string) => string | null;
  },
): string {
  let out = '';
  let pos = 0;
  while (pos < src.length) {
    const lt = src.indexOf('<', pos);
    if (lt === -1) {
      out += src.slice(pos);
      break;
    }
    out += src.slice(pos, lt);
    const m = src.slice(lt, lt + 64).match(/^<([A-Z][A-Za-z0-9]*)(?=[\s/>])/);
    if (!m) {
      out += '<';
      pos = lt + 1;
      continue;
    }
    const compName = m[1];
    const tag = readOpenTagEnd(src, lt);
    if (!tag) {
      out += '<';
      pos = lt + 1;
      continue;
    }
    const rawAttrSlice = src.slice(lt + 1 + compName.length, tag.endIdx - (tag.selfClosing ? 2 : 1));
    if (tag.selfClosing) {
      const rep = opts.onSelfClosing ? opts.onSelfClosing(compName, rawAttrSlice) : null;
      out += rep !== null ? rep : src.slice(lt, tag.endIdx);
      pos = tag.endIdx;
      continue;
    }
    const close = opts.onWrapper ? findMatchingCloseTag(src, tag.endIdx, compName) : null;
    if (!close) {
      out += src.slice(lt, tag.endIdx);
      pos = tag.endIdx;
      continue;
    }
    const inner = src.slice(tag.endIdx, close.openStart);
    const rep = opts.onWrapper!(compName, rawAttrSlice, inner);
    out += rep !== null ? rep : src.slice(lt, close.closeEnd);
    pos = close.closeEnd;
  }
  return out;
}

function renderJsxToHtml(file: GeneratedFileItem, allFiles: GeneratedFileItem[]): string {
  let jsx = extractBalancedReturnJsx(file.content);
  if (!jsx) return '';

  // Inline layout/wrapper components (<AppLayout>...</AppLayout>) replacing {children} (linear O(N), 2 passes)
  for (let pass = 0; pass < 2; pass++) {
    jsx = expandPascalComponents(jsx, {
      onWrapper: (compName, _attrs, innerChildren) => {
        if (compName === 'Link' || compName === 'NavLink') return null;
        const compFile = findLocalComponentFile(allFiles, compName, file.path);
        if (!compFile) return innerChildren;
        const compJsx = extractBalancedReturnJsx(compFile.content);
        if (!compJsx || !/\{\s*children\s*\}/.test(compJsx)) return innerChildren;
        return compJsx.replace(/\{\s*children\s*\}/g, innerChildren);
      },
    });
  }

  // Inline local self-closing components (<Navbar />, <Sidebar />) or convert Lucide icon tags (2 passes for nesting)
  for (let pass = 0; pass < 2; pass++) {
    jsx = expandPascalComponents(jsx, {
      onSelfClosing: (compName, attrs) => {
        const compFile = findLocalComponentFile(allFiles, compName, file.path);
        if (compFile) {
          const inner = extractBalancedReturnJsx(compFile.content);
          if (inner) return inner;
        }
        const classMatch = attrs.match(/\bclassName\s*=\s*(?:"([^"]*)"|'([^']*)'|\{`([^`]*)`\})/);
        const iconCls = classMatch ? (classMatch[1] ?? classMatch[2] ?? extractStaticTemplateClasses(classMatch[3] || '')) : 'w-4 h-4';
        const iconName = toKebabCase(compName.replace(/Icon$/, ''));
        return `<i data-lucide="${iconName}" class="${iconCls}"></i>`;
      },
    });
  }

  // Convert template-literal className={`...`} and inline style={{...}} before generic {expr} stripping
  jsx = jsx
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
    .replace(/\bclassName=\{\s*`([^`]*)`\s*\}/g, (_m, tpl: string) => `class="${extractStaticTemplateClasses(tpl)}"`)
    .replace(/\bstyle=\{\{\s*([\s\S]*?)\s*\}\}/g, (_m, body: string) => {
      const css = convertJsxStyleObject(body);
      return css ? `style="${css}"` : '';
    });

  // Strip JSX comments & JS event handlers (brace-balanced)
  jsx = stripJsxEventHandlers(
    jsx
      .replace(/\bclassName=/g, 'class=')
      .replace(/\bhtmlFor=/g, 'for=')
      .replace(/<(Link|NavLink)\b/gi, '<a')
      .replace(/<\/(Link|NavLink)>/gi, '</a>')
      .replace(/\bto=(['"][^'"]+['"])/g, 'href=$1'),
  )
    .replace(/\s+key=\{[^}]*\}/g, '')
    .replace(/\s+value=\{[^}]*\}/g, '');

  // Handle simple .map((item) => (<...>)) by keeping inner markup twice
  jsx = jsx.replace(/\{[a-zA-Z0-9_?.]+\.map\([^)]*=>\s*\(([\s\S]*?)\)\s*\)\}/g, (_m, inner: string) =>
    repeatBlock(inner, 2),
  );

  // Strip simple conditional {cond && (...)} keeping inner
  jsx = jsx.replace(/\{[^{}\n]{1,80}&&\s*\(([\s\S]*?)\)\}/g, '$1');

  // Preserve string literal JSX expressions in attributes (e.g. src={"/assets/logo.png"})
  jsx = jsx.replace(/=\{\s*(['"`])([^'"`]+)\1\s*\}/g, '="$2"');

  // Replace remaining {expr} interpolations with readable text
  jsx = jsx.replace(/\{([^{}]+)\}/g, (_m, expr: string) => {
    const t = expr.trim();
    if (/^['"`].*['"`]$/.test(t)) return t.slice(1, -1);
    return sampleForExpr(t);
  });

  // Remove React fragments <> </>
  jsx = jsx.replace(/<>/g, '<div>').replace(/<\/>/g, '</div>');
  return jsx;
}

function stripBraceAttr(src: string, attrRe: RegExp): string {
  let out = '';
  let i = 0;
  let inTag = false;
  let quote: string | null = null;
  while (i < src.length) {
    const ch = src[i];
    if (quote) {
      out += ch;
      if (ch === '\\' && i + 1 < src.length) out += src[++i];
      else if (ch === quote) quote = null;
      i++;
      continue;
    }
    if (ch === '<') {
      inTag = true;
      out += ch;
      i++;
      continue;
    }
    if (ch === '>') {
      inTag = false;
      out += ch;
      i++;
      continue;
    }
    if (inTag && (ch === '"' || ch === "'")) {
      quote = ch;
      out += ch;
      i++;
      continue;
    }
    if (inTag && /\s/.test(ch)) {
      const m = src.slice(i).match(attrRe);
      if (m) {
        let j = i + m[0].length;
        let depth = 1;
        let hQuote: string | null = null;
        while (j < src.length && depth > 0) {
          const hch = src[j];
          if (hQuote) {
            if (hch === '\\') {
              j += 2;
              continue;
            }
            if (hch === hQuote) hQuote = null;
          } else if (hch === '"' || hch === "'" || hch === '`') {
            hQuote = hch;
          } else if (hch === '{') {
            depth++;
          } else if (hch === '}') {
            depth--;
          }
          j++;
        }
        i = j;
        continue;
      }
    }
    out += ch;
    i++;
  }
  return out;
}

function findSvelteKitLayouts(pagePath: string, allFiles: GeneratedFileItem[]): GeneratedFileItem[] {
  if (!pagePath.toLowerCase().endsWith('.svelte')) return [];
  const parts = pagePath.split('/');
  const routesIdx = parts.findIndex((p) => p.toLowerCase() === 'routes');
  if (routesIdx === -1) return [];
  // Collect all ancestor +layout.svelte files from innermost upward to routes/+layout.svelte
  const layouts: GeneratedFileItem[] = [];
  for (let i = parts.length - 1; i > routesIdx; i--) {
    const candidate = [...parts.slice(0, i), '+layout.svelte'].join('/');
    if (candidate === pagePath) continue;
    const found = allFiles.find((f) => f.path === candidate);
    if (found) layouts.push(found);
  }
  return layouts;
}

function stripSvelteOrVueTemplate(raw: string): string {
  return raw
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/\{#snippet\b[\s\S]*?\{\/snippet\}/g, '')
    .replace(/\{@(?:const|debug)\s+[^}]*\}/g, '');
}

function extractPrimaryBranchFromQuotedExprs(src: string): string {
  // Handle Svelte `class="px-4 {active ? 'bg-blue-600' : 'bg-slate-100'}"` (double or single quotes)
  return src.replace(/\bclass=(["'])([\s\S]*?)\1/gi, (full, q: string, clsVal: string) => {
    if (!clsVal.includes('{')) return full;
    const cleaned = clsVal.replace(/\{([^}]*)\}/g, (_em, expr: string) => {
      const firstStr = expr.match(/['"]([^'"]+)['"]/);
      return firstStr ? firstStr[1] : '';
    });
    return `class=${q}${cleaned.replace(/\s+/g, ' ').trim()}${q}`;
  });
}

function stripBareTagShorthands(src: string): string {
  // Remove Svelte shorthand attributes (`{disabled}`) and spread props (`{...rest}`) inside opening tags
  return src.replace(/<[a-zA-Z][^>]*>/g, (tag) =>
    tag.replace(/\s+\{(?:\.\.\.)?[a-zA-Z_$][a-zA-Z0-9_$.]*\}(?=[\s/>])/g, ''),
  );
}

function replaceLinearSvelteBlock(
  src: string,
  kind: 'if' | 'each',
  transform: (inner: string) => string,
): string {
  const openRe = kind === 'if' ? /\{#if\b[^{}]*\}/g : /\{#each\b[^{}]*\}/g;
  const openTag = kind === 'if' ? '{#if' : '{#each';
  const closeTag = kind === 'if' ? '{/if}' : '{/each}';
  let out = '';
  let pos = 0;
  while (pos < src.length) {
    openRe.lastIndex = pos;
    const m = openRe.exec(src);
    if (!m) {
      out += src.slice(pos);
      break;
    }
    out += src.slice(pos, m.index);
    const startInner = m.index + m[0].length;
    let depth = 1;
    let scan = startInner;
    let firstElseAtDepth1 = -1;
    let closeAt = -1;
    while (scan < src.length) {
      const nextOpen = src.indexOf(openTag, scan);
      const nextClose = src.indexOf(closeTag, scan);
      const nextElse = depth === 1 && firstElseAtDepth1 === -1 ? src.indexOf('{:else', scan) : -1;
      if (nextClose === -1) break;
      if (nextOpen !== -1 && nextOpen < nextClose && (nextElse === -1 || nextOpen < nextElse)) {
        depth++;
        scan = nextOpen + openTag.length;
        continue;
      }
      if (nextElse !== -1 && nextElse < nextClose) {
        firstElseAtDepth1 = nextElse;
        scan = nextElse + 6;
        continue;
      }
      depth--;
      if (depth === 0) {
        closeAt = nextClose;
        break;
      }
      scan = nextClose + closeTag.length;
    }
    if (closeAt === -1) {
      out += src.slice(m.index, startInner);
      pos = startInner;
      continue;
    }
    const primaryEnd = firstElseAtDepth1 !== -1 ? firstElseAtDepth1 : closeAt;
    const inner = replaceLinearSvelteBlock(src.slice(startInner, primaryEnd), kind, transform);
    out += transform(inner);
    pos = closeAt + closeTag.length;
  }
  return out;
}

function applySvelteControlFlow(src: string): string {
  const afterEach = replaceLinearSvelteBlock(src, 'each', (inner) => repeatBlock(inner, 2));
  return replaceLinearSvelteBlock(afterEach, 'if', (inner) => inner);
}

function renderVueOrSvelteToHtml(file: GeneratedFileItem, allFiles: GeneratedFileItem[], depth = 0): string {
  let tpl = file.content;
  const openIdx = tpl.search(/<template\b[^>]*>/i);
  const closeIdx = tpl.toLowerCase().lastIndexOf('</template>');
  if (openIdx !== -1 && closeIdx > openIdx) {
    const startAfterOpen = tpl.indexOf('>', openIdx) + 1;
    tpl = tpl.slice(startAfterOpen, closeIdx);
  } else {
    tpl = stripSvelteOrVueTemplate(tpl);
  }

  // Resolve control flow inside page first, then inside each ancestor layout BEFORE injecting children
  tpl = applySvelteControlFlow(tpl);

  // Wrap SvelteKit +page.svelte with all ancestor +layout.svelte files (innermost -> root)
  if (depth === 0 && /(?:^|\/)\+page\.svelte$/i.test(file.path)) {
    const layouts = findSvelteKitLayouts(file.path, allFiles);
    const slotRe = /<slot(?:\s[^>]*)?(?:\/>|>\s*<\/slot>)|\{@render\s+children(?:\?\.)?\(\s*\)\s*\}/;
    for (const layoutFile of layouts) {
      const layoutTpl = applySvelteControlFlow(stripSvelteOrVueTemplate(layoutFile.content));
      if (slotRe.test(layoutTpl)) {
        tpl = layoutTpl.replace(slotRe, tpl);
      }
    }
  }

  // Strip remaining @render / @html after layout injection
  tpl = tpl
    .replace(/\{@render\s+[^}]*\}/g, '')
    .replace(/\{@html\s+([^}]*)\}/g, (_m, expr: string) => sampleForExpr(expr));

  // Inline local Svelte/Vue components (<Navbar />, <Sidebar />) or convert Lucide icon tags (linear O(N), 2 passes)
  for (let pass = 0; pass < 2; pass++) {
    tpl = expandPascalComponents(tpl, {
      onWrapper:
        depth < 2
          ? (compName, _attrs, innerChildren) => {
              if (compName === 'RouterLink') return null;
              const compFile = findLocalComponentFile(allFiles, compName, file.path);
              if (!compFile) return innerChildren;
              const compTpl = renderVueOrSvelteToHtml(compFile, allFiles, depth + 1);
              const slotRe = /<slot(?:\s[^>]*)?(?:\/>|>\s*<\/slot>)|\{@render\s+children(?:\?\.)?\(\s*\)\s*\}/;
              return slotRe.test(compTpl) ? compTpl.replace(slotRe, innerChildren) : compTpl;
            }
          : undefined,
      onSelfClosing: (compName, attrs) => {
        const compFile = depth < 2 ? findLocalComponentFile(allFiles, compName, file.path) : undefined;
        if (compFile) return renderVueOrSvelteToHtml(compFile, allFiles, depth + 1);
        const classMatch = attrs.match(/\bclass\s*=\s*(?:"([^"]*)"|'([^']*)')/);
        const iconCls = classMatch ? (classMatch[1] ?? classMatch[2]) : 'w-4 h-4';
        return `<i data-lucide="${toKebabCase(compName.replace(/Icon$/, ''))}" class="${iconCls}"></i>`;
      },
    });
  }

  // Handle flat Svelte control flow (safe second pass after component inlining)
  tpl = applySvelteControlFlow(tpl);

  // Strip Vue directives + Svelte 4/5 brace event/binding attributes & bare shorthand props cleanly
  tpl = extractPrimaryBranchFromQuotedExprs(tpl);
  tpl = stripBraceAttr(
    tpl,
    /^\s+(?:on:[a-z|]+|on[a-z]+|bind:[a-z]+|class:[a-z0-9_-]+|style:[a-z0-9_-]+|in:[a-z]+|out:[a-z]+|transition:[a-z]+|animate:[a-z]+|use:[a-z]+)=\{/,
  );
  tpl = stripBareTagShorthands(tpl);

  return tpl
    .replace(/<RouterLink\b/gi, '<a')
    .replace(/<\/RouterLink>/gi, '</a>')
    .replace(/\s+(?:v-if|v-else-if|v-else|v-for|v-model|v-on:[a-z.-]+|v-bind:[a-z.-]+|@[a-z.-]+|:[a-z.-]+)=(?:"[^"]*"|'[^']*')/gi, '')
    .replace(/\s+(?:use|transition|in|out|animate):[a-z0-9_-]+(?:\b)/gi, '')
    .replace(/=\{\s*(['"`])([^'"`]+)\1\s*\}/g, '="$2"')
    .replace(/\{#(?:each|if|await|key)[^}]*\}/g, '')
    .replace(/\{:(?:else|then|catch)[^}]*\}/g, '')
    .replace(/\{\/(?:each|if|await|key)\}/g, '')
    .replace(/\{\{\s*([^}]+)\s*\}\}/g, (_m, expr: string) => sampleForExpr(expr))
    .replace(/\{([^{}]+)\}/g, (_m, expr: string) => {
      const t = expr.trim();
      if (/^['"`].*['"`]$/.test(t)) return t.slice(1, -1);
      return sampleForExpr(t);
    });
}

export function renderGeneratedFileToPreviewHtml(
  file: GeneratedFileItem,
  allFiles: GeneratedFileItem[],
  assets?: AssetRow[],
): string {
  const lower = file.path.toLowerCase();
  let html = '';
  if (lower.endsWith('.blade.php')) html = renderBladeToHtml(file, allFiles);
  else if (lower.endsWith('.php')) html = renderPhpViewToHtml(file, allFiles);
  else if (lower.endsWith('.tsx') || lower.endsWith('.jsx')) html = renderJsxToHtml(file, allFiles);
  else if (lower.endsWith('.vue') || lower.endsWith('.svelte')) html = renderVueOrSvelteToHtml(file, allFiles);
  else if (lower.endsWith('.html') || lower.endsWith('.templ')) {
    const bodyMatch = file.content.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
    const raw = bodyMatch ? bodyMatch[1] : file.content;
    html = raw
      .replace(/\{\{\s*([^}]+)\s*\}\}/g, (_m, expr: string) => sampleForExpr(expr))
      .replace(/@[a-zA-Z]+\([^)]*\)/g, '');
  }
  return resolveLocalAssetUrls(html, assets);
}

/** Extract safe `:root` and Tailwind v4 `@theme` / `@theme inline` CSS variables from generated stylesheets. */
export function extractSafeCssVarsFromFiles(files: GeneratedFileItem[]): string {
  const chunks: string[] = [];
  for (const f of files) {
    if (!/(?:^|\/)(?:index|global|globals|app|main|tokens|theme|styles?)\.css$/i.test(f.path)) continue;
    for (const m of f.content.matchAll(/(?::root|@theme(?:\s+inline)?)\s*\{([^}]*)\}/g)) {
      const block = m[1]
        .replace(/@import[^;]*;/gi, '')
        .replace(/url\(['"]?(?:javascript:|vbscript:|data:(?!image\/(?:png|jpeg|jpg|webp|gif);base64,))[^)]*\)/gi, '')
        .replace(/expression\([^)]*\)/gi, '')
        .replace(/[<>{}]/g, '')
        .trim();
      if (block) chunks.push(block);
    }
  }
  return chunks.join('\n');
}

function isFrontendPageFile(file: GeneratedFileItem): boolean {
  const p = file.path.toLowerCase();
  if (
    /(?:^|\/)(?:components|partials|layouts|lib|utils|hooks|emails?|mail)\//.test(p) ||
    p.endsWith('_layout.php') ||
    /(?:^|\/)(?:layout|loading|error|not-found|template|providers|\+layout|\+error)\.(?:tsx|jsx|vue|svelte)$/.test(p)
  ) {
    return false;
  }
  if (p.endsWith('.blade.php')) return true;
  if ((p.includes('views/') || p.includes('templates/')) && (p.endsWith('.php') || p.endsWith('.html'))) return true;
  if (p.endsWith('.html')) {
    // Skip Vite SPA shell index.html if it has only <div id="root"></div>
    if (p === 'index.html' || p === 'frontend/index.html') {
      if (/<div\s+id=["'](?:root|app)["']\s*><\/div>/i.test(file.content) && file.content.length < 1500) {
        return false;
      }
    }
    return true;
  }
  if (/(?:^|\/)(?:pages|views|app|routes)\//.test(p) &&
      (/\.(tsx|jsx|vue|svelte)$/.test(p) || p.endsWith('page.tsx') || p.endsWith('page.jsx'))) {
    return !/(?:^|\/)api\//.test(p);
  }
  return false;
}

function slugFromFilePath(filePath: string): string {
  const cleaned = filePath
    .replace(/^(?:.*\/)?(?:pages|views|templates|routes|app|public)\//i, '')
    // Strip SvelteKit/Next.js route group segments like (app)/, (auth)/, (public)/
    .replace(/\([^)/]+\)\//g, '')
    .replace(/(?:\/index|\/page|\/\+page)?\.(blade\.php|tsx|jsx|vue|svelte|php|html)$/i, '')
    .replace(/(?:Page|View|Screen)$/i, '')
    .replace(/^\+page$/i, 'home')
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/[^a-z0-9-]+/gi, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
  return cleaned || 'home';
}

export function buildAppPreviewPages(
  files: GeneratedFileItem[],
  screens: ScreenRow[],
  spec: AppSpec | null,
  assets?: AssetRow[],
): PreviewPageItem[] {
  const pageFiles = files.filter(isFrontendPageFile);
  const bySlug = new Map<string, PreviewPageItem>();

  // 1. Seed from AppSpec pages
  if (spec?.pages?.length) {
    for (const pg of spec.pages) {
      bySlug.set(pg.slug, {
        id: pg.slug,
        slug: pg.slug,
        title: pg.title,
        route: pg.route,
      });
    }
  }

  // 2. Match Canvas screens (high-fidelity UI designed in Kodingin)
  for (const scr of screens) {
    if (!scr.htmlContent?.trim()) continue;
    const existing = bySlug.get(scr.slug);
    if (existing) {
      existing.canvasHtml = scr.htmlContent;
    } else {
      bySlug.set(scr.slug, {
        id: scr.id,
        slug: scr.slug,
        title: scr.title,
        route: `/${scr.slug}`,
        canvasHtml: scr.htmlContent,
      });
    }
  }

  // 3. Match & render generated code files
  for (const f of pageFiles) {
    const rendered = renderGeneratedFileToPreviewHtml(f, files, assets).trim();
    if (!rendered || rendered.length < 25) continue;
    const fSlug = slugFromFilePath(f.path);
    const fTokens = new Set(fSlug.split('-').filter(Boolean));
    const isRootAlias = (s: string) => s === 'home' || s === 'index' || s === 'beranda' || s === 'landing' || s === 'welcome';
    const match =
      bySlug.get(fSlug) ||
      [...bySlug.values()].find((p) => {
        if (p.codeHtml) return false;
        const pSlug = p.slug.toLowerCase();
        const pRoute = p.route
          .replace(/^\/+|\/+$/g, '')
          .replace(/[:[\]{}]/g, '')
          .replace(/[^a-z0-9-]+/gi, '-')
          .replace(/^-+|-+$/g, '')
          .toLowerCase();
        if ((pRoute === '' || isRootAlias(pSlug)) && isRootAlias(fSlug)) return true;
        return fTokens.has(pSlug) || pSlug.split('-').includes(fSlug) || (pRoute && fSlug === pRoute);
      });
    if (match) {
      match.sourcePath = f.path;
      match.codeHtml = rendered;
    } else {
      bySlug.set(fSlug, {
        id: fSlug,
        slug: fSlug,
        title: fSlug.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
        route: `/${fSlug}`,
        sourcePath: f.path,
        codeHtml: rendered,
      });
    }
  }

  return [...bySlug.values()].filter((p) => Boolean(p.codeHtml || p.canvasHtml));
}

export function buildPreviewSrcDoc(
  bodyHtml: string,
  tokens: Record<string, string>,
  darkMode = false,
  extraRootCss = '',
): string {
  const safeBody = sanitizePreviewHtml(bodyHtml);
  const tokensCss = formatTokensCss(tokens);
  const needsBootstrap = /\b(btn-primary|container-fluid|navbar-expand|form-control|table-striped|col-md-)\b/.test(safeBody);

  return `<!doctype html>
<html lang="id" class="${darkMode ? 'dark' : ''}" style="color-scheme:${darkMode ? 'dark' : 'light'}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  ${needsBootstrap ? '<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/css/bootstrap.min.css" />' : ''}
  <script src="https://cdn.tailwindcss.com"></script>
  <script>try{tailwind.config={darkMode:'class'};}catch(e){}</script>
  <script src="https://unpkg.com/lucide@latest/dist/umd/lucide.min.js"></script>
  ${buildFontsHeadTags(tokens)}
  <style>
    :root { ${tokensCss} ${extraRootCss} }
    * { box-sizing: border-box; }
    body { margin: 0; padding: 0; min-height: 100vh; }
    a, [data-nav], button { cursor: pointer; }
  </style>
</head>
<body class="${darkMode ? 'bg-zinc-950 text-zinc-100' : 'bg-white text-slate-900'}">
${safeBody}
<script>
(function(){
  function runLucide(){ try { if (window.lucide) window.lucide.createIcons(); } catch(e) {} }
  runLucide();
  window.addEventListener('load', runLucide);
  document.addEventListener('submit', function(ev) { ev.preventDefault(); }, true);
  document.addEventListener('click', function(ev) {
    var nav = ev.target && ev.target.closest ? ev.target.closest('[data-nav], a[href]') : null;
    if (!nav) return;
    var target = nav.getAttribute('data-nav') || nav.getAttribute('href') || '';
    if (!target || target === '#' || target.startsWith('http') || target.startsWith('mailto:')) return;
    ev.preventDefault();
    parent.postMessage({ type: 'KF_PREVIEW_NAV', target: target }, '*');
  }, true);
})();
</script>
</body>
</html>`;
}

import type { AppSpec } from '../../../shared/types';
import { buildFontsHeadTags } from '../../../shared/fonts';
import { sanitizePreviewHtml } from './sanitizeHtml';
import type { ScreenRow } from './api';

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
  return files.find((f) => {
    const p = f.path.toLowerCase();
    return p.includes(norm) || p.endsWith(`${norm}.blade.php`) || p.endsWith(`${norm}.php`) || p.endsWith(`${norm}.html`);
  });
}

function repeatBlock(inner: string, times = 2): string {
  return Array.from({ length: times }, () => inner).join('\n');
}

function renderBladeToHtml(file: GeneratedFileItem, allFiles: GeneratedFileItem[]): string {
  let html = file.content;

  // Resolve @extends('layouts.app') + @section('content')
  const extMatch = html.match(/@extends\(\s*['"]([^'"]+)['"]\s*\)/);
  if (extMatch) {
    const layout = findFileByHint(allFiles, extMatch[1]);
    const secMatch = html.match(/@section\(\s*['"]content['"]\s*\)([\s\S]*?)(?:@endsection|@stop)/);
    if (layout && secMatch) {
      html = layout.content.replace(/@yield\(\s*['"]content['"][^)]*\)/g, secMatch[1]);
    }
  }

  // Expand @include('partials.nav')
  html = html.replace(/@include\(\s*['"]([^'"]+)['"][^)]*\)/g, (_m, ref: string) => {
    return findFileByHint(allFiles, ref)?.content || '';
  });

  // Expand @foreach(...) ... @endforeach twice
  html = html.replace(/@foreach\s*\([^)]*\)([\s\S]*?)@endforeach/g, (_m, inner: string) => repeatBlock(inner, 2));
  html = html.replace(/@forelse\s*\([^)]*\)([\s\S]*?)(?:@empty[\s\S]*?)?@endforelse/g, (_m, inner: string) => repeatBlock(inner, 2));

  // Strip Blade directives
  html = html
    .replace(/@(?:csrf|method\([^)]*\)|vite\([^)]*\)|section\([^)]*\)|endsection|stop|show|yield\([^)]*\)|stack\([^)]*\)|push\([^)]*\)|endpush)/g, '')
    .replace(/@(?:if|elseif|unless|auth|guest|can|cannot|isset|empty)\s*\([^)]*\)/g, '')
    .replace(/@(?:else|endif|endunless|endauth|endguest|endcan|endcannot|endisset|endempty)/g, '')
    .replace(/\{\{--[\s\S]*?--\}\}/g, '')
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

  // Replace echo / short-echo tags
  html = html
    .replace(/<\?=\s*([^?]+?)\s*\?>/g, (_m, expr: string) => sampleForExpr(expr))
    .replace(/<\?php\s+echo\s+([^;]+);?\s*\?>/gi, (_m, expr: string) => sampleForExpr(expr))
    .replace(/<\?(?:php)?[\s\S]*?\?>/g, '');

  return html;
}

function extractBalancedReturnJsx(src: string): string {
  const matches = [...src.matchAll(/return\s*\(\s*(<[A-Za-z][^]*)/g)];
  if (!matches.length) return '';
  const tail = matches[matches.length - 1][1];
  let depth = 1;
  let i = 0;
  for (; i < tail.length; i++) {
    const ch = tail[i];
    if (ch === '(') depth++;
    else if (ch === ')') {
      depth--;
      if (depth === 0) break;
    }
  }
  return tail.slice(0, i).trim();
}

function renderJsxToHtml(file: GeneratedFileItem, allFiles: GeneratedFileItem[]): string {
  let jsx = extractBalancedReturnJsx(file.content);
  if (!jsx) return '';

  // Inline simple local layout/component self-closing tags like <Navbar /> or <Sidebar />
  jsx = jsx.replace(/<([A-Z][A-Za-z0-9]*)\s*(?:[^/>]*)\/>/g, (_m, compName: string) => {
    const compFile = allFiles.find((f) => {
      const base = f.path.split('/').pop()?.replace(/\.(tsx|jsx)$/, '');
      return base === compName && f.path !== file.path;
    });
    if (!compFile) return '';
    const inner = extractBalancedReturnJsx(compFile.content);
    return inner || '';
  });

  // Strip JSX comments & JS event handlers
  jsx = jsx
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
    .replace(/\bclassName=/g, 'class=')
    .replace(/\bhtmlFor=/g, 'for=')
    .replace(/<(Link|NavLink)\b/gi, '<a')
    .replace(/<\/(Link|NavLink)>/gi, '</a>')
    .replace(/\bto=(['"][^'"]+['"])/g, 'href=$1')
    .replace(/\s+on[A-Z][a-zA-Z]*=\{[^}]*\}/g, '')
    .replace(/\s+key=\{[^}]*\}/g, '')
    .replace(/\s+value=\{[^}]*\}/g, '');

  // Handle simple .map((item) => (<...>)) by keeping inner markup twice
  jsx = jsx.replace(/\{[a-zA-Z0-9_?.]+\.map\([^)]*=>\s*\(([\s\S]*?)\)\s*\)\}/g, (_m, inner: string) =>
    repeatBlock(inner, 2),
  );

  // Strip simple conditional {cond && (...)} keeping inner
  jsx = jsx.replace(/\{[^{}\n]{1,60}&&\s*\(([\s\S]*?)\)\}/g, '$1');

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

function renderVueOrSvelteToHtml(file: GeneratedFileItem): string {
  let tpl = file.content;
  const tplMatch = tpl.match(/<template[^>]*>([\s\S]*?)<\/template>/i);
  if (tplMatch) {
    tpl = tplMatch[1];
  } else {
    tpl = tpl
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/<style[\s\S]*?<\/style>/gi, '');
  }
  return tpl
    .replace(/<RouterLink\b/gi, '<a')
    .replace(/<\/RouterLink>/gi, '</a>')
    .replace(/\s+(?:v-if|v-else-if|v-else|v-for|v-model|@click|@submit|:class|:key|:to)="[^"]*"/g, '')
    .replace(/\{#(?:each|if)[^}]*\}/g, '')
    .replace(/\{:(?:else)[^}]*\}/g, '')
    .replace(/\{\/(?:each|if)\}/g, '')
    .replace(/\{\{\s*([^}]+)\s*\}\}/g, (_m, expr: string) => sampleForExpr(expr))
    .replace(/\{([^{}]+)\}/g, (_m, expr: string) => sampleForExpr(expr));
}

export function renderGeneratedFileToPreviewHtml(file: GeneratedFileItem, allFiles: GeneratedFileItem[]): string {
  const lower = file.path.toLowerCase();
  if (lower.endsWith('.blade.php')) return renderBladeToHtml(file, allFiles);
  if (lower.endsWith('.php')) return renderPhpViewToHtml(file, allFiles);
  if (lower.endsWith('.tsx') || lower.endsWith('.jsx')) return renderJsxToHtml(file, allFiles);
  if (lower.endsWith('.vue') || lower.endsWith('.svelte')) return renderVueOrSvelteToHtml(file);
  if (lower.endsWith('.html') || lower.endsWith('.templ')) {
    const bodyMatch = file.content.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
    const raw = bodyMatch ? bodyMatch[1] : file.content;
    return raw
      .replace(/\{\{\s*([^}]+)\s*\}\}/g, (_m, expr: string) => sampleForExpr(expr))
      .replace(/@[a-zA-Z]+\([^)]*\)/g, '');
  }
  return '';
}

function isFrontendPageFile(file: GeneratedFileItem): boolean {
  const p = file.path.toLowerCase();
  if (p.includes('/components/') || p.includes('/partials/') || p.includes('/layouts/') || p.endsWith('_layout.php')) {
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
  if ((p.includes('/pages/') || p.includes('/views/') || p.includes('/app/') || p.includes('/routes/')) &&
      (/\.(tsx|jsx|vue|svelte)$/.test(p) || p.endsWith('page.tsx') || p.endsWith('page.jsx'))) {
    return !p.includes('/api/');
  }
  return false;
}

function slugFromFilePath(filePath: string): string {
  const cleaned = filePath
    .replace(/^.*\/(?:pages|views|templates|routes|public)\//i, '')
    .replace(/(?:\/index|\/page)?\.(blade\.php|tsx|jsx|vue|svelte|php|html)$/i, '')
    .replace(/[^a-z0-9-]+/gi, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
  return cleaned || 'home';
}

export function buildAppPreviewPages(
  files: GeneratedFileItem[],
  screens: ScreenRow[],
  spec: AppSpec | null,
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

  // 2. Match Canvas screens (high-fidelity UI designed in KanvasForge)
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
    const rendered = renderGeneratedFileToPreviewHtml(f, files).trim();
    if (!rendered || rendered.length < 25) continue;
    const fSlug = slugFromFilePath(f.path);
    const match =
      bySlug.get(fSlug) ||
      [...bySlug.values()].find((p) => fSlug.includes(p.slug) || p.slug.includes(fSlug));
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
): string {
  const safeBody = sanitizePreviewHtml(bodyHtml);
  const tokensCss = Object.entries(tokens)
    .map(([k, v]) => `${k}: ${v};`)
    .join(' ');
  const needsBootstrap = /\b(btn-primary|container-fluid|navbar-expand|form-control|table-striped|col-md-)\b/.test(safeBody);

  return `<!doctype html>
<html lang="id" class="${darkMode ? 'dark' : ''}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  ${needsBootstrap ? '<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/css/bootstrap.min.css" />' : ''}
  <script src="https://cdn.tailwindcss.com"></script>
  <script>try{tailwind.config={darkMode:'class'};}catch(e){}</script>
  <script src="https://unpkg.com/lucide@latest/dist/umd/lucide.min.js"></script>
  ${buildFontsHeadTags(tokens)}
  <style>
    :root { ${tokensCss} }
    * { box-sizing: border-box; }
    body { margin: 0; padding: 0; min-height: 100vh; }
    a, [data-nav], button { cursor: pointer; }
  </style>
</head>
<body class="${darkMode ? 'bg-zinc-950 text-zinc-100' : 'bg-white text-slate-900'}">
${safeBody}
<script>
(function(){
  try { if (window.lucide) window.lucide.createIcons(); } catch(e) {}
  document.addEventListener('click', function(ev) {
    var nav = ev.target.closest('[data-nav], a[href]');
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

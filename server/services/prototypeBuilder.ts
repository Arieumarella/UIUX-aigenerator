import fs from 'node:fs';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import archiver from 'archiver';
import { extractProjectDesignTokens } from './designTokens.js';
import { sanitizeAiHtml } from './htmlDom.js';
import { buildFontsHeadTags } from '../../shared/fonts.js';

interface ProtoProject {
  id: string;
  name: string;
  description: string | null;
  platform: string;
  designTokensJson: string;
}

interface ProtoScreen {
  id: string;
  slug: string;
  title: string;
  htmlContent: string;
}

interface ProtoAsset {
  id: string;
  projectId: string;
  filename: string;
}

function rewriteAssets(html: string, projectId: string, assets: ProtoAsset[], prefix: string): string {
  let out = html;
  for (const a of assets) {
    const safeName = path.posix.basename(String(a.filename || '').replace(/\\/g, '/'));
    if (!safeName) continue;
    out = out.split(`/api/assets/${projectId}/${a.id}`).join(`${prefix}${safeName}`);
  }
  return out;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildStandaloneScreenHtml(
  projectName: string,
  screenTitle: string,
  bodyHtml: string,
  tokensCss: string,
  fontsHeadTags: string,
): string {
  return `<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(screenTitle)} — ${escapeHtml(projectName)}</title>
  <script src="https://cdn.tailwindcss.com"></script>
  <script>try{tailwind.config={darkMode:'class'};}catch(e){}</script>
  <script src="https://unpkg.com/lucide@latest/dist/umd/lucide.min.js"></script>
  ${fontsHeadTags}
  <style>
    :root { ${tokensCss} }
    * { box-sizing: border-box; }
    body { margin: 0; padding: 0; min-height: 100vh; }
    [data-nav] { cursor: pointer; }
  </style>
</head>
<body class="bg-white text-slate-900">
${bodyHtml}
<script>
(function(){
  function runLucide(){ try { if (window.lucide) window.lucide.createIcons(); } catch(e) {} }
  runLucide();
  window.addEventListener('load', runLucide);
  document.addEventListener('click', function(ev) {
    var nav = ev.target && ev.target.closest ? ev.target.closest('[data-nav]') : null;
    if (!nav) return;
    var slug = (nav.getAttribute('data-nav') || '').toLowerCase().trim().replace(/[^a-z0-9-_]+/g, '-').replace(/^-+|-+$/g, '');
    if (slug) {
      ev.preventDefault();
      window.location.href = './' + slug + '.html';
    }
  }, true);
})();
</script>
</body>
</html>`;
}

function buildPlayerHtml(
  project: ProtoProject,
  screens: { slug: string; title: string; html: string }[],
  tokens: Record<string, string>,
  fontsHeadTags: string,
): string {
  const payload = JSON.stringify({
    projectName: project.name,
    platform: project.platform,
    tokens,
    fontsHeadTags,
    screens,
  }).replace(/</g, '\\u003c');

  return `<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(project.name)} — Clickable Prototype (Kodingin)</title>
  <style>
    * { box-sizing: border-box; }
    html, body { height: 100%; margin: 0; font-family: Inter, system-ui, -apple-system, sans-serif; background: #09090b; color: #f4f4f5; }
    .app { height: 100%; display: flex; flex-direction: column; overflow: hidden; }
    .bar { height: 54px; padding: 0 14px; background: rgba(24,24,27,.95); border-bottom: 1px solid #27272a; display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-shrink: 0; }
    .group { display: flex; align-items: center; gap: 6px; min-width: 0; }
    .brand { display: flex; align-items: center; gap: 8px; font-weight: 700; font-size: 13px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 240px; }
    .badge { font-size: 10px; font-weight: 700; padding: 2px 7px; border-radius: 999px; background: rgba(79,70,229,.22); color: #a5b4fc; border: 1px solid rgba(99,102,241,.35); }
    button, select { font: inherit; color: inherit; }
    .btn { background: #18181b; border: 1px solid #27272a; border-radius: 9px; padding: 6px 10px; font-size: 12px; font-weight: 600; cursor: pointer; display: inline-flex; align-items: center; gap: 5px; transition: .15s; }
    .btn:hover:not(:disabled) { background: #27272a; border-color: #3f3f46; }
    .btn:disabled { opacity: .4; cursor: not-allowed; }
    .btn.active { background: #4f46e5; border-color: #6366f1; color: #fff; }
    select { background: #18181b; border: 1px solid #27272a; border-radius: 9px; padding: 6px 10px; font-size: 12px; font-weight: 600; cursor: pointer; max-width: 220px; }
    .stage { flex: 1; overflow: auto; display: flex; justify-content: center; align-items: flex-start; padding: 24px 16px 40px; background-image: radial-gradient(rgba(255,255,255,.08) 1px, transparent 1px); background-size: 20px 20px; }
    .device { background: #fff; border-radius: 14px; overflow: hidden; box-shadow: 0 28px 70px -15px rgba(0,0,0,.75); border: 1px solid rgba(255,255,255,.12); transition: width .2s ease; }
    .device.mobile { border-radius: 30px; border: 6px solid #18181b; }
    .device.tablet { border-radius: 20px; border: 4px solid #18181b; }
    iframe { width: 100%; border: 0; display: block; min-height: 760px; background: #fff; }
    .hint { position: fixed; bottom: 14px; left: 50%; transform: translateX(-50%); background: rgba(24,24,27,.9); border: 1px solid #27272a; padding: 6px 12px; border-radius: 999px; font-size: 11px; color: #a1a1aa; pointer-events: none; }
    .counter { font-family: ui-monospace, monospace; font-size: 11px; color: #a1a1aa; padding: 0 4px; }
  </style>
</head>
<body>
  <div class="app">
    <header class="bar">
      <div class="group">
        <div class="brand">${escapeHtml(project.name)} <span class="badge">Prototype</span></div>
        <button class="btn" id="btnBack" title="Kembali (Alt+Left)">&#8592;</button>
        <button class="btn" id="btnFwd" title="Maju (Alt+Right)">&#8594;</button>
        <button class="btn" id="btnRestart" title="Restart dari awal">Restart</button>
        <select id="screenSel" aria-label="Pilih screen"></select>
        <span class="counter" id="counter"></span>
      </div>
      <div class="group">
        <button class="btn active" data-vp="1440">Desktop</button>
        <button class="btn" data-vp="768">Tablet</button>
        <button class="btn" data-vp="390">Mobile</button>
        <button class="btn" id="btnDark" title="Toggle Dark/Light preview">Theme</button>
        <button class="btn" id="btnHotspots" title="Tampilkan area klik (H)">Hotspots (H)</button>
      </div>
    </header>
    <main class="stage">
      <div class="device" id="device" style="width:1440px;max-width:100%">
        <iframe id="frame" sandbox="allow-scripts" title="Prototype Frame"></iframe>
      </div>
    </main>
    <div class="hint">Klik area interaktif untuk berpindah layar · Tekan <b>H</b> untuk melihat semua hotspot</div>
  </div>
  <script id="kf-prototype-data" type="application/json">${payload}</script>
  <script>
  (function() {
    var data = JSON.parse(document.getElementById('kf-prototype-data').textContent || '{}');
    var screens = data.screens || [];
    var tokens = data.tokens || {};
    var idx = 0;
    var history = [0];
    var hPtr = 0;
    var dark = false;
    var vpWidth = 1440;

    var sel = document.getElementById('screenSel');
    var counter = document.getElementById('counter');
    var frame = document.getElementById('frame');
    var device = document.getElementById('device');
    var btnBack = document.getElementById('btnBack');
    var btnFwd = document.getElementById('btnFwd');

    screens.forEach(function(s, i) {
      var opt = document.createElement('option');
      opt.value = String(i);
      opt.textContent = s.title + ' (/' + s.slug + ')';
      sel.appendChild(opt);
    });

    function renderDoc(html) {
      var vars = Object.keys(tokens).map(function(k) { return k + ':' + tokens[k] + ';'; }).join(' ');
      return '<!doctype html><html lang="id" class="' + (dark ? 'dark' : '') + '" style="color-scheme:' + (dark ? 'dark' : 'light') + '"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
        '<script src="https://cdn.tailwindcss.com"><\\/script>' +
        '<script>try{tailwind.config={darkMode:"class"};}catch(e){}<\\/script>' +
        '<script src="https://unpkg.com/lucide@latest/dist/umd/lucide.min.js"><\\/script>' +
        (data.fontsHeadTags || '') +
        '<style>:root{' + vars + '}*{box-sizing:border-box}html,body{margin:0;padding:0;min-height:100%}[data-nav]{cursor:pointer}</style></head>' +
        '<body class="' + (dark ? 'bg-zinc-950 text-zinc-100' : 'bg-white text-slate-900') + '">' + html +
        '<script>(function(){' +
        'function runLucide(){try{if(window.lucide)window.lucide.createIcons();}catch(e){}}' +
        'runLucide();window.addEventListener("load",runLucide);' +
        'function flash(){' +
        '  var old=document.getElementById("kf-hs");if(old)old.remove();' +
        '  var layer=document.createElement("div");layer.id="kf-hs";layer.style.cssText="position:fixed;inset:0;pointer-events:none;z-index:2147483640";' +
        '  document.querySelectorAll("[data-nav]").forEach(function(el){' +
        '    var r=el.getBoundingClientRect();if(!r.width&&!r.height)return;' +
        '    var b=document.createElement("div");' +
        '    b.style.cssText="position:fixed;left:"+r.left+"px;top:"+r.top+"px;width:"+r.width+"px;height:"+r.height+"px;border:2px solid #38bdf8;background:rgba(56,189,248,.18);border-radius:8px;box-shadow:0 0 0 3px rgba(56,189,248,.22)";' +
        '    var t=document.createElement("span");t.textContent="/"+el.getAttribute("data-nav");' +
        '    t.style.cssText="position:absolute;top:-18px;left:0;background:#0284c7;color:#fff;font:700 10px/1 monospace;padding:2px 5px;border-radius:4px";' +
        '    b.appendChild(t);layer.appendChild(b);' +
        '  });' +
        '  document.body.appendChild(layer);setTimeout(function(){layer.remove();},950);' +
        '}' +
        'function postH(){try{var h=Math.max(760,document.documentElement.scrollHeight||760);parent.postMessage({type:"KF_HEIGHT",height:Math.min(12000,h)},"*");}catch(e){}}' +
        'window.addEventListener("load",postH);setTimeout(postH,250);setTimeout(postH,900);' +
        'window.addEventListener("message",function(ev){if(ev.source!==window.parent)return;if(ev.data&&ev.data.type==="KF_FLASH_HOTSPOTS")flash();});' +
        'document.addEventListener("click",function(ev){' +
        '  var nav=ev.target&&ev.target.closest?ev.target.closest("[data-nav]"):null;' +
        '  if(nav){ev.preventDefault();parent.postMessage({type:"KF_NAVIGATE",slug:nav.getAttribute("data-nav")},"*");return;}' +
        '  if(!ev.target||!ev.target.closest||!ev.target.closest("input,textarea,select,label"))flash();' +
        '},true);' +
        '})();<\\/script></body></html>';
    }

    function show(newIdx, push) {
      if (!screens.length) return;
      idx = Math.max(0, Math.min(screens.length - 1, newIdx));
      if (push) {
        history = history.slice(0, hPtr + 1);
        history.push(idx);
        hPtr = history.length - 1;
      }
      sel.value = String(idx);
      counter.textContent = (idx + 1) + ' / ' + screens.length;
      btnBack.disabled = hPtr <= 0;
      btnFwd.disabled = hPtr >= history.length - 1;
      frame.style.height = '760px';
      frame.srcdoc = renderDoc(screens[idx].html || '<div style="padding:48px;text-align:center;color:#64748b">Screen masih kosong</div>');
      try { location.hash = '#/' + screens[idx].slug; } catch(e) {}
    }

    window.addEventListener('message', function(ev) {
      if (ev.source !== frame.contentWindow || !ev.data) return;
      if (ev.data.type === 'KF_HEIGHT' && typeof ev.data.height === 'number') {
        frame.style.height = Math.max(760, Math.min(12000, ev.data.height)) + 'px';
        return;
      }
      if (ev.data.type !== 'KF_NAVIGATE') return;
      var i = screens.findIndex(function(s) { return s.slug === ev.data.slug; });
      if (i !== -1) show(i, true);
      else if (frame.contentWindow) frame.contentWindow.postMessage({ type: 'KF_FLASH_HOTSPOTS' }, '*');
    });

    sel.addEventListener('change', function() { show(Number(sel.value), true); });
    btnBack.addEventListener('click', function() { if (hPtr > 0) { hPtr--; show(history[hPtr], false); } });
    btnFwd.addEventListener('click', function() { if (hPtr < history.length - 1) { hPtr++; show(history[hPtr], false); } });
    document.getElementById('btnRestart').addEventListener('click', function() { history = [0]; hPtr = 0; show(0, false); });
    document.getElementById('btnDark').addEventListener('click', function(e) {
      dark = !dark; e.currentTarget.classList.toggle('active', dark); show(idx, false);
    });
    document.getElementById('btnHotspots').addEventListener('click', function() {
      if (frame.contentWindow) frame.contentWindow.postMessage({ type: 'KF_FLASH_HOTSPOTS' }, '*');
    });
    document.querySelectorAll('[data-vp]').forEach(function(btn) {
      btn.addEventListener('click', function() {
        document.querySelectorAll('[data-vp]').forEach(function(b) { b.classList.remove('active'); });
        btn.classList.add('active');
        vpWidth = Number(btn.getAttribute('data-vp'));
        device.style.width = vpWidth + 'px';
        device.className = 'device' + (vpWidth === 390 ? ' mobile' : vpWidth === 768 ? ' tablet' : '');
      });
    });

    window.addEventListener('keydown', function(e) {
      if (e.key.toLowerCase() === 'h' && frame.contentWindow) frame.contentWindow.postMessage({ type: 'KF_FLASH_HOTSPOTS' }, '*');
      if (e.altKey && e.key === 'ArrowLeft' && hPtr > 0) { hPtr--; show(history[hPtr], false); }
      if (e.altKey && e.key === 'ArrowRight' && hPtr < history.length - 1) { hPtr++; show(history[hPtr], false); }
    });

    var hashSlug = (location.hash || '').replace(/^#\/?/, '');
    var startIdx = hashSlug ? screens.findIndex(function(s) { return s.slug === hashSlug; }) : 0;
    show(startIdx >= 0 ? startIdx : 0, false);
  })();
  </script>
</body>
</html>`;
}

function safeTokenKey(k: string): string | null {
  const clean = k.trim();
  const normalized = clean.startsWith('--') ? clean : `--${clean.replace(/^[-]+/, '')}`;
  return /^--[a-zA-Z0-9_-]+$/.test(normalized) ? normalized : null;
}

function safeTokenValue(v: string): string {
  return v.replace(/[<>{};]/g, '').trim();
}

export async function buildPrototypeZip(
  project: ProtoProject,
  screenRows: ProtoScreen[],
  assetRows: ProtoAsset[],
  uploadsDir: string,
): Promise<Buffer> {
  let rawTokens: Record<string, unknown> = {};
  try {
    const parsed = JSON.parse(project.designTokensJson || '{}');
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) rawTokens = parsed as Record<string, unknown>;
  } catch {
    rawTokens = {};
  }
  const tokens: Record<string, string> = {};
  for (const [k, v] of Object.entries(rawTokens)) {
    const key = safeTokenKey(k);
    if (!key || typeof v !== 'string') continue;
    const val = safeTokenValue(v);
    if (val) tokens[key] = val;
  }
  const tokensCss = Object.entries(tokens)
    .map(([k, v]) => `${k}: ${v};`)
    .join(' ');

  const tokensExport = extractProjectDesignTokens(project, screenRows);
  const fontsHeadTags = buildFontsHeadTags(tokens);

  const playerScreens = screenRows.map((s) => ({
    slug: s.slug,
    title: s.title,
    html: rewriteAssets(sanitizeAiHtml(s.htmlContent || ''), project.id, assetRows, './assets/'),
  }));

  const playerHtml = buildPlayerHtml(project, playerScreens, tokens, fontsHeadTags);

  const chunks: Buffer[] = [];
  const stream = new PassThrough();
  stream.on('data', (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));

  const archive = archiver('zip', { zlib: { level: 9 } });

  const done = new Promise<Buffer>((resolve, reject) => {
    stream.on('end', () => resolve(Buffer.concat(chunks)));
    stream.on('error', reject);
    archive.on('error', reject);
  });

  archive.pipe(stream);
  archive.append(playerHtml, { name: 'index.html' });

  const usedSlugs = new Set<string>();
  for (const s of screenRows) {
    let fileSlug = s.slug.toLowerCase().replace(/[^a-z0-9-_]+/g, '-').replace(/^-+|-+$/g, '') || 'screen';
    if (usedSlugs.has(fileSlug)) fileSlug = `${fileSlug}-${s.id.slice(0, 4)}`;
    usedSlugs.add(fileSlug);
    const screenBody = rewriteAssets(sanitizeAiHtml(s.htmlContent || ''), project.id, assetRows, '../assets/');
    archive.append(buildStandaloneScreenHtml(project.name, s.title, screenBody, tokensCss, fontsHeadTags), {
      name: `screens/${fileSlug}.html`,
    });
  }

  const rootResolved = path.resolve(uploadsDir);
  const assetsRoot = path.resolve(rootResolved, project.id);
  if (path.dirname(assetsRoot) === rootResolved) {
    for (const a of assetRows) {
      const rawName = String(a.filename || '').replace(/\\/g, '/');
      const baseName = path.posix.basename(rawName);
      if (!baseName || baseName === '.' || baseName === '..' || baseName !== rawName) continue;
      const fp = path.resolve(assetsRoot, rawName);
      if (!fp.startsWith(assetsRoot + path.sep)) continue;
      if (fs.existsSync(fp) && fs.statSync(fp).isFile()) {
        archive.file(fp, { name: `assets/${baseName}` });
      }
    }
  }

  archive.append(tokensExport.files.css, { name: 'tokens.css' });
  archive.append(tokensExport.files.w3cJson, { name: 'tokens.json' });
  archive.append(
    `Kodingin Interactive Prototype — ${project.name}\n` +
      `================================================\n` +
      `1. Buka file index.html langsung di browser (Chrome/Edge/Firefox) atau sajikan via static server.\n` +
      `2. Klik elemen navigasi (data-nav) untuk berpindah halaman.\n` +
      `3. Tekan tombol H untuk menyorot seluruh area hotspot.\n` +
      `4. File HTML individual tersedia di folder screens/, design tokens di tokens.css & tokens.json.\n`,
    { name: 'README.txt' },
  );

  await archive.finalize();
  return done;
}

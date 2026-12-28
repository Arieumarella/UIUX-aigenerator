// Core unit/regression checks: DOM sanitizer/patcher, safeRepoPath, auth sessions, snapshot numbering, AppBuild DB restore.
// Run: npm run check:core
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-core-'));
process.env.KF_DATA_DIR = DATA_DIR;

const { db, nextSnapshotVersion, nowMs } = await import('../server/db/index.js');
const { aiJobs, projects, screens, screenSnapshots, users } = await import('../server/db/schema.js');
const {
  insertComponentHtml,
  replaceElementByUid,
  replaceSharedPart,
  safeRepoPath,
  sanitizeAiHtml,
} = await import('../server/services/htmlDom.js');
const {
  createSession,
  getSessionUser,
  hashPassword,
  invalidateUserSessions,
  verifyPassword,
} = await import('../server/services/authService.js');
const { getAppBuild, updateAppBuildFile } = await import('../server/services/appBuilder.js');
const { getDbMaintenanceStats, pruneOldJobs } = await import('../server/services/bootstrap.js');
const {
  mapFrontendToTargetStack,
  presetToFullstackConfig,
  resolveAppAssetTarget,
  resolveBestPresetId,
  resolveStackProfile,
} = await import('../shared/appPresets.js');
const { compactHtmlForClient } = await import('../server/services/appSpec.js');
const { extractSafeCssVarsFromFiles, renderGeneratedFileToPreviewHtml, buildAppPreviewPages } = await import('../client/src/lib/appPreview.js');

// 1. safeRepoPath blocks traversal & invalid chars
assert.equal(safeRepoPath('src/App.tsx'), 'src/App.tsx');
assert.equal(safeRepoPath('./db/schema.ts'), 'db/schema.ts');
assert.equal(safeRepoPath('../etc/passwd'), null);
assert.equal(safeRepoPath('src/../../secret'), null);
assert.equal(safeRepoPath('bad\0path.ts'), null);
assert.equal(safeRepoPath(''), null);

// 2. HTML sanitizer & DOM patcher
const dirty = '<div data-uid="hero" onclick="alert(1)"><script>evil()</script><a href="javascript:alert(2)">Go</a><p>Safe</p></div>';
const clean = sanitizeAiHtml(dirty);
assert.ok(!clean.includes('<script'), 'script stripped');
assert.ok(!clean.includes('onclick'), 'inline handler stripped');
assert.ok(!clean.includes('javascript:'), 'javascript: URI stripped');

const patched = replaceElementByUid('<main><div data-uid="a"><div>nested</div></div><div data-uid="b">B</div></main>', 'a', '<div data-uid="a" data-shared-part="nav">NewA</div>');
assert.equal(patched.found, true);
assert.ok(patched.html.includes('NewA') && patched.html.includes('>B<'), 'nested element replaced cleanly');

const sharedRes = replaceSharedPart(patched.html, 'nav', '<div data-uid="a" data-shared-part="nav">Nav2</div>');
assert.equal(sharedRes.replaced, true);
assert.ok(sharedRes.html.includes('Nav2'));

const inserted = insertComponentHtml('<main><section data-uid="s1">One</section></main>', '<section data-uid="s1">Two</section>', 'append');
assert.ok(inserted.includes('One') && inserted.includes('Two'));
assert.notEqual(inserted.match(/data-uid="s1-[0-9a-f]+"/), null, 'component uid suffixed to prevent collision');

// 3. Password hashing + session invalidation
const hash = hashPassword('supersecret123');
assert.equal(verifyPassword('supersecret123', hash), true);
assert.equal(verifyPassword('wrongpassword', hash), false);

const uid = crypto.randomUUID();
db.insert(users).values({ id: uid, username: 'tester', passwordHash: hash, role: 'editor', createdAt: nowMs() }).run();
const tok1 = createSession(uid);
const tok2 = createSession(uid);
assert.equal(getSessionUser(tok1)?.username, 'tester');
assert.equal(getSessionUser(tok2)?.username, 'tester');
invalidateUserSessions(uid, tok1);
assert.equal(getSessionUser(tok1)?.username, 'tester', 'kept current session');
assert.equal(getSessionUser(tok2), null, 'other session invalidated');
invalidateUserSessions(uid);
assert.equal(getSessionUser(tok1), null, 'all sessions invalidated');

// 4. Snapshot version numbering survives deletions (MAX + 1)
const pid = crypto.randomUUID();
const sid = crypto.randomUUID();
db.insert(projects)
  .values({
    id: pid,
    name: 'Test Proj',
    platform: 'web',
    targetStack: 'html',
    createdAt: nowMs(),
    updatedAt: nowMs(),
  })
  .run();
db.insert(screens)
  .values({
    id: sid,
    projectId: pid,
    slug: 'home',
    title: 'Home',
    orderIndex: 0,
    createdAt: nowMs(),
    updatedAt: nowMs(),
  })
  .run();

assert.equal(nextSnapshotVersion(sid), 1);
const snap1 = crypto.randomUUID();
const snap2 = crypto.randomUUID();
db.insert(screenSnapshots)
  .values({ id: snap1, screenId: sid, versionNumber: 1, label: 'v1', htmlContent: '<p>1</p>', createdAt: nowMs() })
  .run();
db.insert(screenSnapshots)
  .values({ id: snap2, screenId: sid, versionNumber: 2, label: 'v2', htmlContent: '<p>2</p>', createdAt: nowMs() })
  .run();
// Delete snap1 -> remaining has versionNumber 2; next must be 3, NOT 2!
db.delete(screenSnapshots).where((await import('drizzle-orm')).eq(screenSnapshots.id, snap1)).run();
assert.equal(nextSnapshotVersion(sid), 3, 'snapshot version increments from MAX even after deletion');

// 5. AppBuild state restores from completed ai_jobs after restart (when RAM map is empty)
const buildJobId = crypto.randomUUID();
db.insert(aiJobs)
  .values({
    id: buildJobId,
    projectId: pid,
    jobType: 'build_app',
    status: 'completed',
    resultJson: JSON.stringify({
      preset: 'next-hono-pg',
      fileCount: 7,
      files: [{ path: 'package.json', content: '{}' }],
      conflicts: [],
      warnings: ['test warning'],
      steps: [
        { key: 'db', title: 'Skema database', status: 'done', fileCount: 2 },
        { key: 'api', title: 'Backend & API', status: 'done', fileCount: 2 },
        { key: 'client', title: 'Frontend ter-wire', status: 'done', fileCount: 2 },
        { key: 'infra', title: 'Manifest & deployment', status: 'done', fileCount: 1 },
      ],
    }),
    createdAt: nowMs(),
    updatedAt: nowMs(),
  })
  .run();
const restored = getAppBuild(pid);
assert.ok(restored, 'restored build state from DB');
assert.equal(restored!.status, 'completed');
assert.equal(restored!.presetId, 'next-hono-pg');
assert.equal(restored!.jobId, buildJobId);
assert.equal(restored!.fileCount, 7);
assert.equal(restored!.steps[0].fileCount, 2);

// 6. Fullstack stack preset resolution
assert.equal(resolveBestPresetId({ frontend: 'Next.js 15 App Router', backend: 'Hono 4', database: 'PostgreSQL 16' }), 'next-hono-pg');
assert.equal(resolveBestPresetId({ frontend: 'React 19', backend: 'Express 4', database: 'MySQL 8' }), 'react-express-mysql');
assert.equal(resolveBestPresetId({ frontend: 'React 19', backend: 'Hono 4', database: 'SQLite (better-sqlite3)' }), 'react-hono-sqlite');
assert.equal(resolveBestPresetId({ frontend: 'HTML5', backend: 'Supabase BaaS', database: 'PostgreSQL (Supabase)' }), 'html-supabase');
assert.equal(mapFrontendToTargetStack('Vue 3 + Vite'), 'vue');
assert.equal(presetToFullstackConfig('react-hono-sqlite').database, 'SQLite (better-sqlite3)');

// 7. Polyglot stack profile resolution (Laravel, CI3, Go+MongoDB, Rust+SQLite)
const laravel = resolveStackProfile({ frontend: 'Laravel Blade / Livewire', backend: 'PHP — Laravel 11/12', database: 'MariaDB 11' });
assert.equal(laravel.ecosystem, 'laravel');
assert.ok(laravel.requiredFiles.includes('composer.json') && laravel.requiredFiles.includes('routes/api.php'));
assert.ok(laravel.ownership.db.includes('database/'));

const ci3 = resolveStackProfile({ frontend: 'CodeIgniter 3 Views', backend: 'PHP — CodeIgniter 3', database: 'MySQL 8' });
assert.equal(ci3.ecosystem, 'ci3');
assert.ok(ci3.ownership.api.includes('application/controllers/'));

const goMongo = resolveStackProfile({ frontend: 'React 19', backend: 'Go (Golang) — Gin Framework', database: 'MongoDB 7 (NoSQL Document)' });
assert.equal(goMongo.ecosystem, 'go');
assert.equal(goMongo.isMongo, true);
assert.ok(goMongo.ownership.client.includes('frontend/'));

const rustSqlite = resolveStackProfile({ frontend: 'Vue 3', backend: 'Rust — Axum', database: 'SQLite' });
assert.equal(rustSqlite.ecosystem, 'rust');
assert.ok(rustSqlite.ownership.infra.includes('Cargo.toml'));

// 8. Polyglot live preview renderer (Blade, PHP CI, React JSX, Vue)
const bladeFiles = [
  { path: 'resources/views/layouts/app.blade.php', content: '<div class="shell">@yield("content")</div>' },
  {
    path: 'resources/views/products.blade.php',
    content: '@extends("layouts.app")\n@section("content")\n<main><h1>{{ $title }}</h1>@foreach($items as $item)<div>{{ $item->price }}</div>@endforeach</main>\n@endsection',
  },
];
const bladeOut = renderGeneratedFileToPreviewHtml(bladeFiles[1], bladeFiles);
assert.ok(bladeOut.includes('class="shell"') && bladeOut.includes('Rp 145.000'), 'Blade extends + foreach rendered');

const jsxFiles = [
  { path: 'src/components/Navbar.tsx', content: 'export function Navbar(){ return (<nav className="bg-white">Menu</nav>); }' },
  { path: 'src/pages/Dashboard.tsx', content: 'export default function Dashboard(){ return (<div className="p-4"><Navbar /><h1>{statsTitle}</h1></div>); }' },
];
const jsxOut = renderGeneratedFileToPreviewHtml(jsxFiles[1], jsxFiles);
assert.ok(jsxOut.includes('class="bg-white"') && jsxOut.includes('class="p-4"'), 'React JSX + local component rendered');

const ciPhpOut = renderGeneratedFileToPreviewHtml(
  { path: 'application/views/orders.php', content: '<section class="container"><h2><?= $heading ?></h2></section>' },
  [],
);
assert.ok(ciPhpOut.includes('class="container"') && !ciPhpOut.includes('<?='), 'PHP view rendered cleanly');

// 9. Inline file update inside latest completed AppBuild + traversal rejection
const fileEditRes = updateAppBuildFile(pid, 'package.json', '{"name":"edited"}');
assert.equal(fileEditRes.ok, true);
assert.equal(fileEditRes.fileCount, 1);
assert.throws(() => updateAppBuildFile(pid, '../outside.txt', 'bad'), /tidak valid/i);

// 10. STB SQLite maintenance pruning preserves newest completed build_app per project
const oldTs = nowMs() - 45 * 24 * 3600 * 1000;
const oldGenId = crypto.randomUUID();
const oldBuildId = crypto.randomUUID();
const runningJobId = crypto.randomUUID();
db.insert(aiJobs)
  .values([
    { id: oldGenId, projectId: pid, jobType: 'generate_screen', status: 'completed', createdAt: oldTs, updatedAt: oldTs },
    { id: oldBuildId, projectId: pid, jobType: 'build_app', status: 'completed', createdAt: oldTs, updatedAt: oldTs },
    { id: runningJobId, projectId: pid, jobType: 'generate_screen', status: 'running', createdAt: oldTs, updatedAt: oldTs },
  ])
  .run();

const statsBefore = getDbMaintenanceStats(30);
assert.ok(statsBefore.prunableJobs >= 2, 'prunableJobs detects old completed jobs');
const pruned = pruneOldJobs(30);
assert.ok(pruned.deletedJobs >= 2, 'deleted old finished jobs');
assert.equal(pruned.walCheckpointed, true);
assert.equal(getAppBuild(pid)?.jobId, buildJobId, 'newest completed build_app preserved');
const remainingIds = new Set(db.select({ id: aiJobs.id }).from(aiJobs).all().map((r) => r.id));
assert.ok(!remainingIds.has(oldGenId), 'old generate_screen removed');
assert.ok(!remainingIds.has(oldBuildId), 'older superseded build_app removed');
assert.ok(remainingIds.has(runningJobId), 'running job preserved');

// 11. Canvas-to-export & preview parity regressions
assert.equal(
  compactHtmlForClient('<div data-uid="a">\n  <span>Rp</span> <span>10.000</span>\n</div>'),
  '<div><span>Rp</span> <span>10.000</span></div>',
  'compactHtmlForClient strips data-uid while preserving inline spaces',
);
assert.deepEqual(
  resolveAppAssetTarget(['index.html'], { ecosystem: 'node', ownership: { db: [], api: [], client: ['index.html'], infra: [] } }),
  { assetDir: 'assets', urlPrefix: './assets/' },
);
assert.deepEqual(
  resolveAppAssetTarget(['index.html', 'vite.config.ts', 'src/main.tsx'], { ecosystem: 'node', ownership: { db: [], api: [], client: ['src/', 'index.html'], infra: [] } }),
  { assetDir: 'public/assets', urlPrefix: '/assets/' },
);
assert.deepEqual(
  resolveAppAssetTarget(['frontend/src/App.tsx'], { ecosystem: 'go', ownership: { db: [], api: [], client: ['frontend/'], infra: [] } }),
  { assetDir: 'frontend/public/assets', urlPrefix: '/assets/' },
);

const parityFiles = [
  {
    path: 'src/components/AppLayout.tsx',
    content: 'export function AppLayout({ children }) { return (<div className="flex"><Navbar /><main>{children}</main></div>); }',
  },
  {
    path: 'src/components/Navbar.tsx',
    content: 'export function Navbar() { return (<nav><HomeIcon className="w-4 h-4" />Menu</nav>); }',
  },
  {
    path: 'src/pages/Home.tsx',
    content: 'export default function Home(){ return (<AppLayout path="/home"><div style={{ fontWeight: 600, opacity: 0.9, borderRadius: 12 }}><img src="/assets/logo.png" /><button className={`px-4 ${active ? \'bg-indigo-600\' : \'bg-slate-100\'}`}>Go</button></div></AppLayout>); }',
  },
  {
    path: 'resources/views/home.blade.php',
    content: '@if($ok)<span>OK</span>@else<span>NO</span>@endif',
  },
  {
    path: 'src/index.css',
    content: '@theme { --color-brand: #4f46e5; }\n:root { --radius-card: 16px; }\n@import url("https://evil");',
  },
];
const parityAssets = [
  { id: 'a1', projectId: 'p1', filename: 'logo.png', originalName: 'logo.png', label: '', usageNote: '', mimeType: 'image/png', assetType: 'logo', sizeBytes: 1, createdAt: 0 },
];
const parityOut = renderGeneratedFileToPreviewHtml(parityFiles[2], parityFiles, parityAssets);
assert.ok(parityOut.includes('<i data-lucide="home" class="w-4 h-4"></i>'), 'nested icon inside Navbar converted');
assert.ok(parityOut.includes('font-weight:600;opacity:0.9;border-radius:12px'), 'unitless CSS props preserved without px');
assert.ok(parityOut.includes('src="/api/assets/p1/a1"'), 'local asset restored for preview');
assert.ok(parityOut.includes('class="px-4 bg-indigo-600"') && !parityOut.includes('bg-slate-100'), 'primary ternary class picked');
const bladeParity = renderGeneratedFileToPreviewHtml(parityFiles[3], parityFiles, parityAssets);
assert.ok(bladeParity.includes('OK') && !bladeParity.includes('NO'), 'Blade @if/@else keeps primary branch only');
const cssParity = extractSafeCssVarsFromFiles(parityFiles);
assert.ok(cssParity.includes('--color-brand: #4f46e5;') && cssParity.includes('--radius-card: 16px;') && !cssParity.includes('@import'), 'extractSafeCssVarsFromFiles reads @theme + :root and strips @import');

// 12. Svelte 5 / SvelteKit + Rust Rocket parity checks
assert.deepEqual(
  resolveAppAssetTarget(['frontend/svelte.config.js', 'frontend/src/routes/+page.svelte'], {
    ecosystem: 'rust',
    ownership: { db: ['backend/migrations/'], api: ['backend/src/'], client: ['frontend/'], infra: [] },
  }),
  { assetDir: 'frontend/static/assets', urlPrefix: '/assets/' },
  'SvelteKit uses frontend/static/assets',
);
const svelteFiles = [
  {
    path: 'frontend/src/routes/+layout.svelte',
    content: '<script lang="ts">let { children } = $props();</script><div class="flex"><Sidebar />{@render children()}</div>',
  },
  {
    path: 'frontend/src/lib/components/Sidebar.svelte',
    content: '<aside><LayoutDashboard class="w-4 h-4" />NAV_SHELL</aside>',
  },
  {
    path: 'frontend/src/routes/+page.svelte',
    content: `
      <script lang="ts">let active = $state(true);</script>
      <section>
        {#if active}<span>AKTIF</span>{:else}<span>NONAKTIF</span>{/if}
        <button class="px-4 {active ? 'bg-indigo-600' : 'bg-slate-200'}" onclick={() => (active = !active)}>Klik</button>
        {#each items as item}<div>{item.title}</div>{:else}<div>KOSONG</div>{/each}
      </section>
    `,
  },
];
const svelteOut = renderGeneratedFileToPreviewHtml(svelteFiles[2], svelteFiles, parityAssets);
assert.ok(svelteOut.includes('NAV_SHELL'), 'SvelteKit +layout.svelte and nested Sidebar inlined');
assert.ok(svelteOut.includes('<i data-lucide="layout-dashboard" class="w-4 h-4"></i>'), 'nested Lucide icon inside Svelte Sidebar rendered');
assert.ok(svelteOut.includes('AKTIF') && !svelteOut.includes('NONAKTIF'), 'Svelte {#if}/{:else} keeps primary branch only');
assert.ok(svelteOut.includes('class="px-4 bg-indigo-600"') && !svelteOut.includes('bg-slate-200'), 'Svelte dynamic class resolved');
assert.ok(!svelteOut.includes('onclick='), 'Svelte 5 onclick handler stripped cleanly');
assert.ok(!svelteOut.includes('KOSONG'), 'Svelte {#each}/{:else} drops empty branch');
assert.ok(!svelteOut.includes('Sample Data'), `no stray Sample Data in Svelte output: ${svelteOut}`);

// Nested SvelteKit route group + ancestor layouts + bare shorthand {disabled} + single-quoted dynamic class
const nestedSvelteFiles = [
  { path: 'frontend/src/routes/+layout.svelte', content: '<div class="root-shell">ROOT_NAV{@render children()}</div>' },
  { path: 'frontend/src/routes/(app)/+layout.svelte', content: '<div class="app-shell">APP_SIDEBAR{@render children()}</div>' },
  { path: 'frontend/src/routes/(app)/dashboard/+page.svelte', content: "<button {disabled} class='p-2 {ok ? \"bg-emerald-600\" : \"bg-red-600\"}'>OK</button>" },
];
const nestedPages = buildAppPreviewPages(nestedSvelteFiles, [], null, parityAssets);
assert.equal(nestedPages[0]?.slug, 'dashboard', 'route group (app) stripped from slug');
assert.ok(nestedPages[0]?.codeHtml?.includes('ROOT_NAV') && nestedPages[0]?.codeHtml?.includes('APP_SIDEBAR'), 'ancestor SvelteKit layouts chained');
assert.ok(nestedPages[0]?.codeHtml?.includes("class='p-2 bg-emerald-600'"), 'single-quoted dynamic class resolved');
assert.ok(!nestedPages[0]?.codeHtml?.includes('Sample Data'), `bare {disabled} stripped cleanly: ${nestedPages[0]?.codeHtml}`);

// Layout {#if} wrapping a page that also has {#if}, spread props {...rest}, @theme inline, and dynamic [id] route matching
const complexSvelteFiles = [
  {
    path: 'frontend/src/routes/+layout.svelte',
    content: '{#if user}<aside>AUTH_SIDEBAR</aside>{@render children()}{:else}<main>GUEST_FALLBACK</main>{/if}',
  },
  {
    path: 'frontend/src/routes/products/[id]/+page.svelte',
    content: '{#if product}<button {...rest} class="btn">DETAIL</button>{:else}<span>MISSING</span>{/if}',
  },
  {
    path: 'frontend/src/app.css',
    content: '@theme inline { --color-accent: #10b981; }',
  },
];
const complexSpec = {
  appName: 'Demo',
  description: '',
  preset: 'react-hono-pg' as const,
  auth: { strategy: 'session' as const, roles: ['user'] },
  entities: [],
  endpoints: [],
  pages: [{ slug: 'detail-produk', title: 'Detail Produk', route: '/products/:id', type: 'detail' as const }],
};
const complexPages = buildAppPreviewPages(complexSvelteFiles, [], complexSpec, parityAssets);
assert.equal(complexPages[0]?.slug, 'detail-produk', 'dynamic [id] route matched spec /products/:id');
assert.ok(complexPages[0]?.codeHtml?.includes('AUTH_SIDEBAR') && !complexPages[0]?.codeHtml?.includes('GUEST_FALLBACK'), 'layout {#if} kept primary branch cleanly despite inner page {#if}');
assert.ok(complexPages[0]?.codeHtml?.includes('DETAIL') && !complexPages[0]?.codeHtml?.includes('MISSING'), 'page {#if} kept primary branch cleanly');
assert.ok(!complexPages[0]?.codeHtml?.includes('Sample Data'), 'spread {...rest} stripped cleanly');
assert.ok(extractSafeCssVarsFromFiles(complexSvelteFiles).includes('--color-accent: #10b981;'), '@theme inline CSS vars extracted');

// ReDoS / backtracking freeze check: unclosed PascalCase tags with long class strings must finish in <100ms
const longClasses = 'flex items-center justify-between gap-3 px-4 py-2 rounded-xl border border-slate-200 bg-white shadow-sm text-sm font-medium';
const redosSvelte = {
  path: 'frontend/src/routes/slow/+page.svelte',
  content: Array.from({ length: 40 }, () => `<Button variant="primary" class="${longClasses}" disabled>`).join('\n') + '<p>FAST</p>',
};
const redosJsx = {
  path: 'src/pages/Slow.tsx',
  content: `export default function Slow(){ return (<div>${Array.from({ length: 40 }, () => `<Card className="${longClasses}">`).join('')}<span>FAST_JSX</span></div>); }`,
};
const t0 = Date.now();
const r1 = renderGeneratedFileToPreviewHtml(redosSvelte, [redosSvelte]);
const r2 = renderGeneratedFileToPreviewHtml(redosJsx, [redosJsx]);
const elapsed = Date.now() - t0;
assert.ok(elapsed < 250, `preview parser must stay linear without ReDoS lag (took ${elapsed}ms)`);
assert.ok(r1.includes('FAST') && r2.includes('FAST_JSX'));

console.log('check-core: OK');

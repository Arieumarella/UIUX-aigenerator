// End-to-end check for the App Builder pipeline.
// Spins up a mock OpenAI-compatible router + the real server, then exercises:
// auth setup -> project -> extract_app_spec -> spec save -> build -> ZIP contents.
// Run: npm run e2e:app
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import AdmZip from 'adm-zip';

const APP_PORT = 4187;
const ROUTER_PORT = 4188;
const BASE = `http://127.0.0.1:${APP_PORT}`;
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-e2e-'));

const SPEC = {
  appName: 'Toko Buku',
  description: 'Katalog dan penjualan buku',
  auth: { strategy: 'session', roles: ['admin', 'user'] },
  entities: [
    {
      name: 'Book',
      table: 'books',
      description: 'Buku yang dijual',
      fields: [
        { name: 'title', type: 'string', required: true },
        { name: 'price', type: 'number', required: true },
        { name: 'status', type: 'enum', enumValues: ['draft', 'published'] },
      ],
    },
  ],
  endpoints: [
    { method: 'GET', path: '/api/books', entity: 'Book', description: 'List buku', auth: 'user' },
    { method: 'POST', path: '/api/books', entity: 'Book', description: 'Buat buku', auth: 'admin' },
  ],
  pages: [{ slug: 'books', title: 'Buku', route: '/books', type: 'list', entity: 'Book' }],
};

const INFRA_PACKAGE = JSON.stringify({ name: 'generated-app', dependencies: { hono: '^4.8.5' } }, null, 2);
let SLOW_RESPONSE = false;
let LAST_CLIENT_PROMPT = '';

function filesFor(prompt) {
  if (prompt.includes('DATABASE layer')) {
    return {
      files: [
        { path: 'db/schema.ts', content: 'export const books = {};' },
        { path: '../evil.ts', content: 'blocked' },
      ],
    };
  }
  if (prompt.includes('BACKEND/API layer')) {
    return {
      files: [
        { path: 'server/index.ts', content: "console.log('api');" },
        { path: 'package.json', content: '{"name":"api-wrong"}' },
      ],
    };
  }
  if (prompt.includes('FRONTEND layer')) {
    LAST_CLIENT_PROMPT = prompt;
    return {
      files: [
        { path: 'src/main.tsx', content: 'export default 1;' },
        { path: 'src/lib/config.ts', content: "export const key = 'sk-ABCDEFGHIJKLMNOP1234';" },
        { path: 'src/lib/env.ts', content: 'export const apiUrl = process.env.VITE_API_URL;' },
      ],
    };
  }
  if (prompt.includes('INFRASTRUCTURE')) {
    return {
      files: [
        { path: 'package.json', content: INFRA_PACKAGE },
        { path: 'README.md', content: '# Generated App' },
        { path: '.env.example', content: 'DATABASE_URL=postgres://user:pass@db:5432/app' },
        { path: 'Dockerfile', content: 'FROM node:22-slim' },
        { path: 'compose.yaml', content: 'services: {app: {image: x}}' },
        { path: '.gitignore', content: 'node_modules' },
      ],
    };
  }
  return { files: [] };
}

function respondJson(res, payload) {
  const send = () => {
    if (res.writableEnded) return;
    try {
      const text = JSON.stringify(payload);
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' });
      const half = Math.ceil(text.length / 2);
      const chunks = [text.slice(0, half), text.slice(half)];
      for (const chunk of chunks) {
        res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: chunk } }] })}\n\n`);
      }
      res.write(
        `data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: 'stop' }], usage: { prompt_tokens: 20, completion_tokens: 30 } })}\n\n`,
      );
      res.write('data: [DONE]\n\n');
      res.end();
    } catch {
      /* client aborted mid-write */
    }
  };
  if (SLOW_RESPONSE) setTimeout(send, 2500);
  else send();
}

const router = http.createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => (raw += c));
  req.on('end', () => {
    if (!req.url?.includes('/chat/completions')) {
      res.writeHead(404).end('{}');
      return;
    }
    let prompt = '';
    try {
      const body = JSON.parse(raw);
      const msgs = body.messages || [];
      prompt = String(msgs[msgs.length - 1]?.content || '');
    } catch {
      /* ignore */
    }
    if (prompt.includes('application contract')) respondJson(res, SPEC);
    else respondJson(res, filesFor(prompt));
  });
});

function waitFor(fn, label, timeoutMs = 30_000, intervalMs = 250) {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const tick = async () => {
      try {
        const value = await fn();
        if (value) return resolve(value);
      } catch {
        /* retry */
      }
      if (Date.now() - started > timeoutMs) return reject(new Error(`timeout: ${label}`));
      setTimeout(tick, intervalMs);
    };
    tick();
  });
}

async function main() {
  await new Promise((resolve) => router.listen(ROUTER_PORT, '127.0.0.1', resolve));

  const child = spawn(process.execPath, ['node_modules/tsx/dist/cli.mjs', 'server/index.ts'], {
    env: { ...process.env, KF_DATA_DIR: DATA_DIR, PORT: String(APP_PORT) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const logs = [];
  child.stdout.on('data', (d) => logs.push(String(d)));
  child.stderr.on('data', (d) => logs.push(String(d)));

  let cookie = '';
  const call = async (method, url, body, expectStatus = 200) => {
    const res = await fetch(`${BASE}${url}`, {
      method,
      headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const setCookie = res.headers.get('set-cookie');
    if (setCookie) cookie = setCookie.split(';')[0];
    const text = await res.text();
    assert.equal(res.status, expectStatus, `${method} ${url} -> ${res.status}: ${text.slice(0, 300)}`);
    return text ? JSON.parse(text) : {};
  };
  const rawGet = async (url) => {
    const res = await fetch(`${BASE}${url}`, { headers: cookie ? { Cookie: cookie } : {} });
    return res;
  };

  try {
    await waitFor(async () => (await rawGet('/api/health')).ok, 'health');
    await call('POST', '/api/auth/setup', { username: 'e2e', password: 'e2epassword' });

    // Router config -> mock server
    await call('PUT', '/api/settings/router', {
      baseUrl: `http://127.0.0.1:${ROUTER_PORT}/v1`,
      apiKey: '',
      architectModel: 'mock-model',
      designerModel: 'mock-model',
      patcherModel: 'mock-model',
      compilerModel: 'mock-model',
      fallbackModel: 'mock-model',
      visionModel: 'mock-model',
      maxTokens: 8192,
      temperature: 0.2,
    });

    const project = await call('POST', '/api/projects', {
      name: 'E2E Bookstore',
      description: 'toko buku',
      platform: 'web',
      targetStack: 'html',
    });

    // A screen so the spec digest has content
    await call('POST', `/api/projects/${project.id}/screens`, {
      slug: 'books',
      title: 'Buku',
      htmlContent:
        '<main data-uid="main"><h1 data-uid="h1">Daftar Buku</h1><table data-uid="tbl"><th>Judul</th><th>Harga</th></table><form data-uid="frm"><input name="title" placeholder="Judul buku" /></form></main>',
    });

    // 1. Spec extraction job
    const specJob = await call('POST', '/api/ai/start', { jobType: 'extract_app_spec', projectId: project.id, input: {} });
    const specDone = await waitFor(async () => {
      const job = await call('GET', `/api/jobs/${specJob.jobId}`);
      return job.status === 'completed' ? job : null;
    }, 'spec job');
    const extracted = JSON.parse(specDone.resultJson);
    assert.equal(extracted.entities[0].name, 'Book', 'spec extraction returns entity');
    assert.ok(specDone.completionTokens > 0, 'tokens recorded');

    // 1b. Backend skills are seeded with their own scopes
    const skillRows = await call('GET', '/api/skills');
    const backendSkills = skillRows.filter((s) => s.category === 'backend');
    assert.ok(backendSkills.length >= 9, `backend skills seeded: ${backendSkills.length}`);
    assert.ok(skillRows.length >= 60, `total skills: ${skillRows.length}`);
    assert.equal(skillRows.find((s) => s.id === '30-frontend-data-wiring').category, 'craft');
    const specSkill = skillRows.find((s) => s.id === '24-app-spec-contract');
    assert.deepEqual(specSkill.taskScopes, ['spec']);
    assert.deepEqual(skillRows.find((s) => s.id === '31-file-output-hygiene').taskScopes, ['db', 'api', 'client', 'infra']);
    await call('PUT', `/api/skills/${specSkill.id}`, { taskScopes: ['bogus', 'spec'] });
    const afterScope = await call('GET', '/api/skills');
    assert.deepEqual(afterScope.find((s) => s.id === specSkill.id).taskScopes, ['spec'], 'unknown scope rejected');

    // 2. Save (server normalizes) + reject invalid spec
    const saved = await call('PUT', `/api/app/${project.id}/spec`, { spec: extracted });
    assert.equal(saved.spec.entities[0].table, 'books');
    assert.equal(saved.spec.pages[0].route, '/books');
    await call('PUT', `/api/app/${project.id}/spec`, { spec: { entities: [] } }, 400);

    // 3. Build
    const started = await call('POST', `/api/app/${project.id}/build`, { presetId: 'react-hono-pg' });
    assert.equal(started.state.status, 'running');
    await call('POST', `/api/app/${project.id}/build`, {}, 409); // already running

    const finished = await waitFor(async () => {
      const res = await call('GET', `/api/app/${project.id}`);
      return res.state && res.state.status !== 'running' ? res.state : null;
    }, 'app build', 60_000);

    assert.equal(finished.status, 'completed', `build status: ${finished.status} ${finished.error || ''}`);
    assert.deepEqual(finished.steps.map((s) => s.status), ['done', 'done', 'done', 'done'], 'all 4 stages done');
    assert.ok(finished.jobId, 'build job persisted');
    assert.ok(
      LAST_CLIENT_PROMPT.includes('CANVAS HTML') && LAST_CLIENT_PROMPT.includes('<th>Judul</th><th>Harga</th>'),
      'client stage receives actual Canvas HTML (not heading-only digest)',
    );
    assert.ok(!LAST_CLIENT_PROMPT.includes('data-uid="tbl"'), 'non-visual data-uid stripped from client Canvas HTML');
    assert.ok(LAST_CLIENT_PROMPT.includes('DESIGN TOKENS CSS'), 'client stage receives extracted design tokens CSS');
    assert.ok(finished.fileCount >= 8, `file count ${finished.fileCount}`);
    assert.ok(finished.warnings.some((w) => w.includes('Kemungkinan kredensial')), 'secret warning raised');
    assert.ok(finished.warnings.some((w) => w.includes('tidak valid dilewati')), 'unsafe path dropped');
    assert.ok(finished.warnings.includes('package.json tanpa dependencies') === false, 'infra package.json is valid');
    assert.ok(
      finished.warnings.some((w) => w.includes('tidak ada di .env.example') && w.includes('VITE_API_URL')),
      `env parity warning: ${finished.warnings.join(' | ')}`,
    );
    assert.ok(
      finished.warnings.some((w) => w.includes('endpoint spec tidak ditemukan') && w.includes('/api/books')),
      `endpoint coverage warning: ${finished.warnings.join(' | ')}`,
    );
    assert.ok(finished.conflicts.includes('package.json'), 'duplicate path recorded as conflict');

    // 3b. Files endpoint exposes generated files for File Explorer & Live Preview + inline edit
    const filesRes = await call('GET', `/api/app/${project.id}/files`);
    assert.ok(Array.isArray(filesRes.files) && filesRes.files.length >= 8, 'app files endpoint returns generated files');
    assert.ok(filesRes.files.some((f) => f.path === 'src/main.tsx'), 'files endpoint includes client files');
    await call('PUT', `/api/app/${project.id}/files`, { path: '../evil.txt', content: 'nope' }, 400);
    await call('PUT', `/api/app/${project.id}/files`, { path: 'src/main.tsx', content: '// Edited inline\nconsole.log("ok");' });
    const filesAfterEdit = await call('GET', `/api/app/${project.id}/files`);
    assert.equal(filesAfterEdit.files.find((f) => f.path === 'src/main.tsx')?.content, '// Edited inline\nconsole.log("ok");', 'inline file edit persisted');

    // 3c. Sync spec pages -> Kanvas screens
    const syncRes = await call('POST', `/api/app/${project.id}/sync-screens`, { spec: SPEC });
    assert.equal(syncRes.ok, true, 'sync-screens succeeds');
    assert.ok(syncRes.totalScreens >= SPEC.pages.length, 'all spec pages exist as screens');

    // 3d. Rebuild a single step (`infra`) without overwriting client stage
    await call('POST', `/api/app/${project.id}/rebuild-step`, { step: 'infra' });
    const rebuiltInfra = await waitFor(async () => {
      const res = await call('GET', `/api/app/${project.id}`);
      return res.state?.status === 'completed' || res.state?.status === 'failed' ? res.state : null;
    }, 'rebuild-step infra');
    assert.equal(rebuiltInfra.status, 'completed', `rebuild-step failed: ${rebuiltInfra.error}`);
    const filesAfterRebuild = await call('GET', `/api/app/${project.id}/files`);
    assert.equal(
      filesAfterRebuild.files.find((f) => f.path === 'src/main.tsx')?.content,
      '// Edited inline\nconsole.log("ok");',
      'partial rebuild preserved client file edit',
    );

    // 4. ZIP export + contents
    const zipInfo = await call('POST', '/api/ai/export-zip', { jobId: rebuiltInfra.jobId });
    assert.ok(zipInfo.url.endsWith('.zip'), 'zip url');
    const zipRes = await rawGet(zipInfo.url);
    assert.equal(zipRes.status, 200);
    const zip = new AdmZip(Buffer.from(await zipRes.arrayBuffer()));
    const names = zip.getEntries().map((e) => e.entryName);
    for (const expected of ['db/schema.ts', 'server/index.ts', 'src/main.tsx', 'package.json', 'README.md', '.env.example', 'Dockerfile', 'compose.yaml']) {
      assert.ok(names.includes(expected), `zip missing ${expected}`);
    }
    assert.ok(!names.some((n) => n.includes('evil')), 'path traversal blocked');
    assert.equal(zip.readAsText('package.json'), INFRA_PACKAGE, 'infra owns package.json');

    // 5. Duplicate project keeps preset + spec
    const copy = await call('POST', `/api/projects/${project.id}/duplicate`);
    const copyRow = await call('GET', `/api/projects/${copy.id}`);
    assert.equal(copyRow.appStackPreset, 'react-hono-pg');
    assert.ok(copyRow.appSpecJson.includes('"Book"'));

    // 6. Build without spec is rejected
    const bare = await call('POST', '/api/projects', {
      name: 'No Spec',
      platform: 'web',
      targetStack: 'html',
    });
    await call('POST', `/api/app/${bare.id}/build`, {}, 400);

    // 7. Unknown project
    await call('GET', '/api/app/does-not-exist', undefined, 404);

    // 8. Auth + role enforcement
    const anonRead = await fetch(`${BASE}/api/app/${project.id}`);
    assert.equal(anonRead.status, 401, 'anonymous read blocked');

    await call('POST', '/api/users', { username: 'viewer1', password: 'viewerpass1', role: 'viewer' });
    const viewerLogin = await fetch(`${BASE}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'viewer1', password: 'viewerpass1' }),
    });
    assert.equal(viewerLogin.status, 200, 'viewer login');
    const viewerCookie = viewerLogin.headers.get('set-cookie').split(';')[0];
    const viewerRead = await fetch(`${BASE}/api/app/${project.id}`, { headers: { Cookie: viewerCookie } });
    assert.equal(viewerRead.status, 200, 'viewer can read spec/state');
    const viewerBuild = await fetch(`${BASE}/api/app/${project.id}/build`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: viewerCookie },
      body: '{}',
    });
    assert.equal(viewerBuild.status, 403, 'viewer cannot build');

    const viewerCancel = await fetch(`${BASE}/api/jobs/${specJob.jobId}/cancel`, {
      method: 'POST',
      headers: { Cookie: viewerCookie },
    });
    assert.equal(viewerCancel.status, 403, 'viewer cannot cancel job');

    // 8b. Share PIN rate-limiting across screen endpoint
    const shareRes = await call('POST', `/api/share/admin/project/${project.id}`, { pin: '1234', allowComments: true });
    const screenRows = await call('GET', `/api/projects/${project.id}/screens`);
    for (let i = 0; i < 5; i++) {
      const badPin = await fetch(`${BASE}/api/share/${shareRes.token}/screens/${screenRows[0].id}?pin=9999`);
      assert.equal(badPin.status, 401, `bad PIN attempt ${i + 1}`);
    }
    const lockedPin = await fetch(`${BASE}/api/share/${shareRes.token}/screens/${screenRows[0].id}?pin=9999`);
    assert.equal(lockedPin.status, 429, 'share PIN brute-force locked on sub-route');

    // 9. Cancel a running build
    const cancelProj = await call('POST', '/api/projects', { name: 'Cancel Demo', platform: 'web', targetStack: 'html' });
    SLOW_RESPONSE = true;
    await call('POST', `/api/app/${cancelProj.id}/build`, { spec: SPEC, presetId: 'react-hono-pg' });
    await new Promise((r) => setTimeout(r, 500));
    const cancelRes = await call('POST', `/api/app/${cancelProj.id}/cancel`);
    assert.equal(cancelRes.ok, true, 'cancel accepted');
    const cancelledState = await waitFor(async () => {
      const res = await call('GET', `/api/app/${cancelProj.id}`);
      return res.state?.status === 'cancelled' ? res.state : null;
    }, 'cancel state', 20_000);
    assert.equal(cancelledState.status, 'cancelled');
    SLOW_RESPONSE = false;

    // 10. STB SQLite maintenance endpoints (admin only)
    const maintStats = await call('GET', '/api/settings/maintenance');
    assert.ok(typeof maintStats.dbBytes === 'number' && maintStats.totalJobs >= 1, 'maintenance stats returned');
    const pruneRes = await call('POST', '/api/settings/maintenance/prune', { keepDays: 30, vacuum: false });
    assert.equal(pruneRes.ok, true, 'maintenance prune succeeds');
    const viewerMaint = await fetch(`${BASE}/api/settings/maintenance`, { headers: { Cookie: viewerCookie } });
    assert.equal(viewerMaint.status, 403, 'viewer blocked from maintenance stats');

    console.log('e2e-app-builder: OK');
    console.log(`  stages: ${finished.steps.map((s) => `${s.key}=${s.fileCount}f`).join(' ')}`);
    console.log(`  files: ${finished.fileCount} | warnings: ${finished.warnings.length} | conflicts: ${finished.conflicts.length}`);
  } catch (err) {
    console.error('e2e-app-builder: FAIL');
    console.error(logs.join('').slice(-2500));
    throw err;
  } finally {
    child.kill('SIGKILL');
    router.close();
    await new Promise((r) => setTimeout(r, 300));
    fs.rmSync(DATA_DIR, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

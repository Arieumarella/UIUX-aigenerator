// Runtime API audit probe: no endpoint should 500 on bad input, protected routes must reject anon/viewers.
// Run: npm run check:api
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const PORT = 4191;
const BASE = `http://127.0.0.1:${PORT}`;
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-audit-'));

function waitFor(fn, label, timeoutMs = 30_000) {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const tick = async () => {
      try {
        const v = await fn();
        if (v) return resolve(v);
      } catch {
        /* retry */
      }
      if (Date.now() - started > timeoutMs) return reject(new Error(`timeout: ${label}`));
      setTimeout(tick, 150);
    };
    tick();
  });
}

async function main() {
  const child = spawn(process.execPath, ['node_modules/tsx/dist/cli.mjs', 'server/index.ts'], {
    env: { ...process.env, KF_DATA_DIR: DATA_DIR, KF_DB_PATH: path.join(DATA_DIR, 'audit.db'), PORT: String(PORT) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const logs = [];
  child.stdout.on('data', (d) => logs.push(String(d)));
  child.stderr.on('data', (d) => logs.push(String(d)));
  const serverErrors = [];

  let adminCookie = '';
  const call = async (method, url, body, opts = {}) => {
    const cookie = opts.cookie ?? adminCookie;
    const rawBody = opts.rawBody !== undefined ? opts.rawBody : body === undefined ? undefined : JSON.stringify(body);
    const res = await fetch(`${BASE}${url}`, {
      method,
      headers: {
        ...(rawBody !== undefined ? { 'Content-Type': opts.contentType || 'application/json' } : {}),
        ...(cookie ? { Cookie: cookie } : {}),
      },
      body: rawBody,
    });
    const sc = res.headers.get('set-cookie');
    if (sc && cookie === adminCookie) adminCookie = sc.split(';')[0];
    const text = await res.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      /* non-JSON */
    }
    return { status: res.status, text, json, headers: res.headers };
  };

  const bad = [];
  const expectNo5xx = async (label, method, url, body, opts = {}) => {
    const r = await call(method, url, body, opts);
    if (r.status >= 500) bad.push(`${label}: ${method} ${url} -> ${r.status} ${r.text.slice(0, 200)}`);
    return r;
  };

  try {
    await waitFor(async () => (await fetch(`${BASE}/api/health`)).ok, 'health');
    const setup = await call('POST', '/api/auth/setup', { username: 'audit', password: 'auditpassword' });
    assert.equal(setup.status, 200, `setup: ${setup.text}`);
    assert.ok(adminCookie, 'admin cookie');

    // ---- Anonymous access must be 401 on every protected route ----
    const protectedProbes = [
      ['GET', '/api/projects'],
      ['POST', '/api/projects'],
      ['GET', '/api/app/presets'],
      ['GET', '/api/skills'],
      ['GET', '/api/settings/router'],
      ['GET', '/api/users'],
      ['GET', '/api/jobs/x'],
      ['GET', '/api/components'],
      ['POST', '/api/ai/start'],
      ['GET', '/api/share/admin/backup/export'],
      ['POST', '/api/assets/p'],
      ['POST', '/api/share/admin/project/p'],
    ];
    for (const [m, u] of protectedProbes) {
      const r = await call(m, u, m === 'POST' ? {} : undefined, { cookie: '' });
      if (r.status !== 401) bad.push(`anon ${m} ${u} -> ${r.status} (expected 401)`);
    }

    // ---- Malformed JSON body on write endpoints: 400/422, never 500 ----
    const pid = (await call('POST', '/api/projects', { name: 'Audit Proj', platform: 'web', targetStack: 'html' })).json?.id;
    assert.ok(pid, 'project created');
    const sid = (
      await call('POST', `/api/projects/${pid}/screens`, {
        slug: 'home',
        title: 'Home',
        htmlContent: '<main data-uid="m"><h1 data-uid="h">Hi</h1><form data-uid="f"><input name="email" /></form></main>',
      })
    ).json?.id;
    assert.ok(sid, 'screen created');

    const badJsonProbes = [
      ['POST', '/api/projects'],
      ['PUT', `/api/projects/${pid}`],
      ['POST', `/api/projects/${pid}/screens`],
      ['PUT', `/api/projects/${pid}/screens/${sid}`],
      ['PUT', `/api/projects/${pid}/screens/reorder`],
      ['POST', `/api/projects/${pid}/comments`],
      ['POST', `/api/projects/${pid}/screens/${sid}/patch-element`],
      ['POST', `/api/projects/${pid}/screens/${sid}/insert-component`],
      ['PUT', `/api/app/${pid}/spec`],
      ['POST', `/api/app/${pid}/build`],
      ['POST', `/api/app/${pid}/rebuild-step`],
      ['PUT', `/api/app/${pid}/files`],
      ['POST', `/api/app/${pid}/sync-screens`],
      ['POST', '/api/ai/start'],
      ['POST', '/api/ai/apply-patches'],
      ['POST', '/api/ai/apply-chat'],
      ['POST', '/api/ai/apply-screen-plan'],
      ['POST', '/api/ai/export-zip'],
      ['PUT', '/api/settings/router'],
      ['PUT', '/api/settings/pricing'],
      ['POST', '/api/skills'],
      ['PUT', '/api/skills/01-design-system-guard'],
      ['POST', '/api/users'],
      ['POST', '/api/auth/login'],
      ['POST', '/api/auth/change-password'],
      ['POST', `/api/share/admin/project/${pid}`],
      ['POST', '/api/share/admin/backup/restore'],
      ['PUT', '/api/assets/does-not-exist/1'],
      ['POST', '/api/components'],
    ];
    for (const [m, u] of badJsonProbes) {
      await expectNo5xx('malformed-json', m, u, undefined, { rawBody: '{not json' });
      await expectNo5xx('empty-body', m, u, undefined, { rawBody: '' });
      await expectNo5xx('json-null', m, u, undefined, { rawBody: 'null' });
      await expectNo5xx('json-array', m, u, undefined, { rawBody: '[]' });
      await expectNo5xx('wrong-types', m, u, {
        name: 123,
        slug: {},
        title: [],
        htmlContent: 5,
        presetId: 7,
        spec: 'x',
        role: 'superuser',
        status: 9,
        path: 1,
        content: null,
        files: 'x',
        taskScopes: 'generate',
        messages: 'x',
        username: 1,
        password: null,
      });
    }

    // ---- Nonexistent ids: 404/400, never 500 ----
    const ghost = '00000000-0000-4000-8000-000000000000';
    const ghostProbes = [
      ['GET', `/api/projects/${ghost}`],
      ['PUT', `/api/projects/${ghost}`, { name: 'x' }],
      ['DELETE', `/api/projects/${ghost}`],
      ['POST', `/api/projects/${ghost}/duplicate`],
      ['GET', `/api/projects/${ghost}/screens`],
      ['GET', `/api/projects/${ghost}/screens/${ghost}`],
      ['GET', `/api/projects/${ghost}/export/prototype`],
      ['GET', `/api/projects/${ghost}/export/tokens`],
      ['GET', `/api/app/${ghost}`],
      ['GET', `/api/app/${ghost}/files`],
      ['PUT', `/api/app/${ghost}/spec`, { spec: { entities: [], pages: [] } }],
      ['POST', `/api/app/${ghost}/build`, {}],
      ['POST', `/api/app/${ghost}/rebuild-step`, { step: 'db' }],
      ['PUT', `/api/app/${ghost}/files`, { path: 'a.ts', content: 'x' }],
      ['POST', `/api/app/${ghost}/cancel`],
      ['GET', `/api/jobs/${ghost}`],
      ['GET', `/api/jobs/${ghost}/stream`],
      ['POST', `/api/jobs/${ghost}/cancel`],
      ['GET', `/api/share/nonexistent-token`],
      ['GET', `/api/share/nonexistent-token/screens/${ghost}`],
      ['GET', `/api/share/nonexistent-token/assets/${ghost}`],
      ['POST', `/api/share/nonexistent-token/comments`, { body: 'x' }],
      ['GET', `/api/assets/${ghost}`],
      ['GET', `/api/assets/${ghost}/${ghost}`],
      ['DELETE', `/api/assets/${ghost}/${ghost}`],
    ];
    for (const [m, u, b] of ghostProbes) await expectNo5xx('ghost-id', m, u, b);

    // ---- Untrusted / weird values ----
    for (const step of ['', 'nope', null, 1, '__proto__']) {
      await expectNo5xx('rebuild-step', 'POST', `/api/app/${pid}/rebuild-step`, { step });
    }
    for (const p of ['../x', '/etc/passwd', 'a/b/../../c', 'con', 'a'.repeat(5000), '.env.example']) {
      await expectNo5xx('files-put', 'PUT', `/api/app/${pid}/files`, { path: p, content: 'x' });
    }
    for (const id of ['../x', '__proto__', 'constructor', 'toString', "' OR 1=1--"]) {
      await expectNo5xx('skill-put', 'PUT', `/api/skills/${encodeURIComponent(id)}`, { taskScopes: ['generate'] });
      await expectNo5xx('job-get', 'GET', `/api/jobs/${encodeURIComponent(id)}`);
      await expectNo5xx('project-get', 'GET', `/api/projects/${encodeURIComponent(id)}`);
    }

    // ---- Share link flow with PIN ----
    const linkRes = await call('POST', `/api/share/admin/project/${pid}`, { pin: '1234', allowComments: true });
    assert.ok(linkRes.status < 400, `share create: ${linkRes.status} ${linkRes.text}`);
    const token = linkRes.json?.token || linkRes.json?.link?.split('/').pop();
    if (token) {
      await expectNo5xx('share-no-pin', 'GET', `/api/share/${token}`);
      const wrongPin = await expectNo5xx('share-wrong-pin', 'POST', `/api/share/${token}/verify`, { pin: '0000' });
      assert.ok(wrongPin.status < 500);
      await expectNo5xx('share-comment-bad', 'POST', `/api/share/${token}/comments`, { body: 'x'.repeat(20000) });
    }

    // ---- MCP route: garbage input must not 500 ----
    await expectNo5xx('mcp-get', 'GET', '/mcp');
    await expectNo5xx('mcp-bad-json', 'POST', '/mcp', undefined, { rawBody: '{nope' });
    const mcpNoAuth = await call('POST', '/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/list' }, { cookie: '' });
    if (mcpNoAuth.status >= 500) bad.push(`mcp anon tools/list -> ${mcpNoAuth.status}`);
    await expectNo5xx('mcp-unknown', 'POST', '/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'nope', arguments: {} } });

    const stackLines = logs
      .join('')
      .split(/\r?\n/)
      .filter((l) => /^\[kanvasforge\]|routes\\|services\\|Error:/.test(l));
    if (bad.length) {
      console.error(`audit-api: ${bad.length} problem(s)`);
      for (const b of bad) console.error('  - ' + b);
      console.error('--- server error lines ---\n' + [...new Set(stackLines)].join('\n'));
      process.exitCode = 1;
    } else {
      console.log('audit-api: OK');
    }
  } catch (err) {
    console.error('audit-api: FAIL', err);
    console.error(logs.join('').slice(-2500));
    process.exitCode = 1;
  } finally {
    child.kill('SIGKILL');
    await new Promise((r) => setTimeout(r, 300));
    try {
      fs.rmSync(DATA_DIR, { recursive: true, force: true });
    } catch {
      /* sqlite handle */
    }
  }
}

main();

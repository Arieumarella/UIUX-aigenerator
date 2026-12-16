// MCP Server regression checks: auth, JSON-RPC protocol, catalogs, resources, prompts, fullstack project + spec + screens workflow.
// Run: npm run check:mcp
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-mcp-'));
process.env.KF_DATA_DIR = DATA_DIR;

const { db, nowMs } = await import('../server/db/index.js');
const { users } = await import('../server/db/schema.js');
const { hashPassword } = await import('../server/services/authService.js');
const { createApp } = await import('../server/createApp.js');
const { seedDefaultSkills } = await import('../server/services/bootstrap.js');

seedDefaultSkills();

// Seed admin user so MCP Bearer token & settings endpoints resolve admin actor
const adminId = crypto.randomUUID();
db.insert(users)
  .values({
    id: adminId,
    username: 'mcpadmin',
    passwordHash: hashPassword('mcpsecret123'),
    role: 'admin',
    createdAt: nowMs(),
  })
  .run();

const app = createApp({ includeStatic: false });

async function postJson(urlPath: string, body: unknown, headers: Record<string, string> = {}) {
  const res = await app.fetch(
    new Request(`http://127.0.0.1:3000${urlPath}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
    }),
  );
  return { status: res.status, json: (await res.json().catch(() => null)) as Record<string, any> | null };
}

// 1. Login as admin & mint MCP token via Settings API
const loginRes = await app.fetch(
  new Request('http://127.0.0.1:3000/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'mcpadmin', password: 'mcpsecret123' }),
  }),
);
assert.equal(loginRes.status, 200, 'admin login works');
const adminCookie = loginRes.headers.get('set-cookie')!.split(';')[0];

const genTokRes = await postJson('/api/settings/mcp-token', {}, { Cookie: adminCookie });
assert.equal(genTokRes.status, 200);
const mcpToken = genTokRes.json?.token as string;
assert.ok(mcpToken && mcpToken.startsWith('kf_mcp_'), 'generated MCP token format');

// 2. Reject unauthenticated /mcp calls, accept valid Bearer token
const unauthMcp = await postJson('/mcp', { jsonrpc: '2.0', id: 1, method: 'initialize' });
assert.equal(unauthMcp.status, 401, 'MCP rejects missing token');

const mcpHeaders = { Authorization: `Bearer ${mcpToken}` };
const mcpCall = async (method: string, params?: Record<string, unknown>, id = 1) => {
  const res = await postJson('/mcp', { jsonrpc: '2.0', id, method, ...(params ? { params } : {}) }, mcpHeaders);
  assert.equal(res.status, 200, `MCP ${method} returned HTTP ${res.status}`);
  assert.ok(!res.json?.error, `MCP ${method} JSON-RPC error: ${JSON.stringify(res.json?.error)}`);
  return res.json!.result as Record<string, any>;
};

const mcpTool = async (name: string, args: Record<string, unknown> = {}) => {
  const result = await mcpCall('tools/call', { name, arguments: args });
  assert.equal(result.isError, undefined, `tool ${name} returned isError: ${result.content?.[0]?.text}`);
  return result.structuredContent as Record<string, any>;
};

// 3. Handshake, tools, resources & prompts
const init = await mcpCall('initialize', { protocolVersion: '2025-03-26', clientInfo: { name: 'hermes-test', version: '1.0' } });
assert.equal(init.protocolVersion, '2025-03-26');
assert.equal(init.serverInfo.name, 'kanvasforge-mcp');

const notifRes = await app.fetch(
  new Request('http://127.0.0.1:3000/mcp', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...mcpHeaders },
    body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }),
  }),
);
assert.equal(notifRes.status, 202, 'MCP notification returns 202');

const listedTools = await mcpCall('tools/list');
assert.ok(listedTools.tools.length >= 25, `expected >=25 MCP tools, got ${listedTools.tools.length}`);
const toolNames = new Set(listedTools.tools.map((t: any) => t.name));
for (const reqTool of [
  'kf_get_catalogs',
  'kf_generate_prd_questions',
  'kf_generate_prd',
  'kf_create_project',
  'kf_extract_sitemap',
  'kf_generate_screen',
  'kf_set_fullstack_config',
  'kf_extract_app_spec',
  'kf_build_app',
  'kf_manage_share_link',
]) {
  assert.ok(toolNames.has(reqTool), `missing tool ${reqTool}`);
}

const catRead = await mcpCall('resources/read', { uri: 'kanvasforge://catalogs' });
assert.ok(catRead.contents[0].text.includes('PostgreSQL 16'));

const promptGet = await mcpCall('prompts/get', {
  name: 'kanvasforge-fullstack-workflow',
  arguments: { idea: 'POS Kasir Toko' },
});
assert.ok(promptGet.messages[0].content.text.includes('POS Kasir Toko'));

// 4. Full UI workflow simulation via MCP tools (catalog -> create fullstack project -> config -> spec -> sync -> share)
const catalogs = await mcpTool('kf_get_catalogs');
assert.ok(catalogs.fullstack.frontends.length >= 15);
assert.ok(catalogs.fullstack.backends.length >= 15);
assert.ok(catalogs.fullstack.databases.length >= 10);

const created = await mcpTool('kf_create_project', {
  name: 'Toko Hermes',
  description: 'ERP & Kasir multi-gudang',
  projectType: 'fullstack',
  platform: 'web',
  stylePreset: 'clean-saas',
  brandColor: '#0f766e',
  fontPairId: 'jakarta-inter',
  prdMarkdown: '# Toko Hermes\nAplikasi inventory & POS.',
  appConfig: {
    architecture: 'monolith-mvc',
    frontend: 'Laravel Blade + Tailwind CSS 4',
    backend: 'PHP — Laravel 11/12 (REST API / Sanctum / MVC)',
    database: 'MySQL 8',
    orm: 'Eloquent ORM (Laravel)',
    authStrategy: 'custom',
    authLabel: 'Framework Native (Sanctum / Shield / Middleware)',
    features: ['CRUD & Validasi Input', 'Role-Based Access (RBAC)'],
  },
});
assert.ok(created.projectId);
assert.equal(created.projectType, 'fullstack');
assert.ok(created.workspaceUrl.includes(`/project/${created.projectId}`));

const updatedStack = await mcpTool('kf_set_fullstack_config', {
  projectId: created.projectId,
  architecture: 'decoupled',
  frontend: 'Vue 3 + Vite + Tailwind CSS 4',
  backend: 'Go (Golang) — Gin Framework',
  database: 'MongoDB 7 (NoSQL Document)',
  orm: 'Mongoose / Official MongoDB Driver',
  authStrategy: 'jwt',
  authLabel: 'JWT Access + Refresh Token',
});
assert.equal(updatedStack.targetStack, 'vue');

const specOut = await mcpTool('kf_update_app_spec', {
  projectId: created.projectId,
  spec: {
    appName: 'Toko Hermes',
    entities: [{ name: 'Product', table: 'products', fields: [{ name: 'sku', type: 'string', required: true }] }],
    endpoints: [{ method: 'GET', path: '/api/products', summary: 'List products', auth: false }],
    pages: [
      { slug: 'dashboard', title: 'Dashboard', route: '/', type: 'dashboard' },
      { slug: 'products', title: 'Products', route: '/products', type: 'crud', entity: 'Product' },
    ],
  },
});
assert.equal(specOut.ok, true);

const synced = await mcpTool('kf_sync_spec_to_screens', { projectId: created.projectId });
assert.equal(synced.ok, true);
assert.equal(synced.totalScreens, 2);

const projDetail = await mcpTool('kf_get_project', { projectId: created.projectId });
assert.equal(projDetail.screens.length, 2);
assert.equal(projDetail.appConfig.database, 'MongoDB 7 (NoSQL Document)');

const shareCreated = await mcpTool('kf_manage_share_link', {
  action: 'create',
  projectId: created.projectId,
  pin: '4321',
});
assert.ok(shareCreated.shareUrl.includes(`/share/${shareCreated.token}`));

const resProj = await mcpCall('resources/read', { uri: `kanvasforge://projects/${created.projectId}` });
assert.ok(resProj.contents[0].text.includes('Toko Hermes'));

// 5. Revoke MCP token disables DB token auth
const revokeRes = await app.fetch(
  new Request('http://127.0.0.1:3000/api/settings/mcp-token', {
    method: 'DELETE',
    headers: { Cookie: adminCookie },
  }),
);
assert.equal(revokeRes.status, 200);
const afterRevoke = await postJson('/mcp', { jsonrpc: '2.0', id: 9, method: 'ping' }, mcpHeaders);
assert.equal(afterRevoke.status, 401, 'revoked MCP token rejected');

// 6. Stdio transport smoke check against compiled dist-server/server/mcp/stdio.js
await new Promise<void>((resolve, reject) => {
  const child = spawn(process.execPath, ['dist-server/server/mcp/stdio.js'], {
    env: { ...process.env, KF_MCP_DIRECT: '1', KF_DATA_DIR: DATA_DIR },
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  let out = '';
  let errOut = '';
  const timer = setTimeout(() => {
    child.kill('SIGKILL');
    reject(new Error(`stdio MCP timeout\nstdout=${out}\nstderr=${errOut}`));
  }, 15_000);

  child.stdout.on('data', (d) => {
    out += d.toString('utf8');
    const lines = out.trim().split('\n').filter(Boolean);
    if (lines.length >= 2) {
      clearTimeout(timer);
      child.kill('SIGKILL');
      try {
        const r1 = JSON.parse(lines[0]);
        const r2 = JSON.parse(lines[1]);
        assert.equal(r1.id, 101);
        assert.equal(r1.result.serverInfo.name, 'kanvasforge-mcp');
        assert.equal(r2.id, 102);
        assert.ok(r2.result.structuredContent.fullstack.frontends.length >= 15);
        resolve();
      } catch (e) {
        reject(e);
      }
    }
  });
  child.stderr.on('data', (d) => {
    errOut += d.toString('utf8');
  });
  child.on('error', reject);

  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 101, method: 'initialize', params: { protocolVersion: '2025-03-26' } }) + '\n');
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 102, method: 'tools/call', params: { name: 'kf_get_catalogs', arguments: {} } }) + '\n');
  child.stdin.end();
});

console.log(`check-mcp: OK (${listedTools.tools.length} tools verified via HTTP & Stdio)`);

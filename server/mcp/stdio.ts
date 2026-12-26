import { createApp } from '../createApp.js';
import { getInternalLoopbackSecret } from '../middleware/auth.js';
import { createHttpApiClient, createLoopbackApiClient, type McpApiClient } from './client.js';
import { processMcpPayload } from './protocol.js';
import { Kodingin_MCP_REGISTRY } from './registry.js';
import { seedDefaultSkills } from '../services/bootstrap.js';

function createClientFromEnv(): McpApiClient {
  if (process.env.KF_MCP_DIRECT === '1') {
    seedDefaultSkills();
    const app = createApp({ includeStatic: false });
    const baseUrl = (process.env.KF_PUBLIC_URL || process.env.KF_URL || 'http://127.0.0.1:3000').replace(/\/+$/, '');
    return createLoopbackApiClient(app.fetch, getInternalLoopbackSecret(), baseUrl);
  }
  const baseUrl = (process.env.KF_URL || 'http://127.0.0.1:3000').replace(/\/+$/, '');
  return createHttpApiClient({
    baseUrl,
    mcpToken: process.env.KF_MCP_TOKEN,
    username: process.env.KF_USERNAME,
    password: process.env.KF_PASSWORD,
  });
}

function writeMessage(msg: unknown) {
  process.stdout.write(`${JSON.stringify(msg)}\n`);
}

async function handleRawPayload(client: McpApiClient, rawJson: string) {
  const trimmed = rawJson.trim();
  if (!trimmed) return;
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    writeMessage({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
    return;
  }
  const res = await processMcpPayload(Kodingin_MCP_REGISTRY, client, parsed);
  if (res !== null) {
    writeMessage(res);
  }
}

async function main() {
  const client = createClientFromEnv();
  let buf = Buffer.alloc(0);
  let active = 0;

  const enqueue = (rawJson: string) => {
    // Fire-and-forget: JSON-RPC allows out-of-order responses, so a slow tool call
    // must not block unrelated requests (e.g. initialize / tools/list) behind it.
    active++;
    handleRawPayload(client, rawJson)
      .catch((err) => {
        console.error('[kanvasforge-mcp]', err);
      })
      .finally(() => {
        active--;
        if (stdinEnded && active === 0) process.exit(0);
      });
  };
  let stdinEnded = false;

  process.stdin.on('data', (chunk: Buffer) => {
    buf = Buffer.concat([buf, chunk]);
    while (buf.length > 0) {
      // Auto-detect LSP Content-Length header framing as fallback
      const headPreview = buf.subarray(0, Math.min(buf.length, 32)).toString('utf8');
      if (/^content-length:/i.test(headPreview)) {
        const sepIdx = buf.indexOf('\r\n\r\n');
        const lfSepIdx = sepIdx === -1 ? buf.indexOf('\n\n') : sepIdx;
        const sepLen = sepIdx !== -1 ? 4 : 2;
        if (lfSepIdx === -1) break;
        const headerStr = buf.subarray(0, lfSepIdx).toString('utf8');
        const m = headerStr.match(/content-length:\s*(\d+)/i);
        if (!m) {
          buf = buf.subarray(lfSepIdx + sepLen);
          continue;
        }
        const len = Number(m[1]);
        if (buf.length < lfSepIdx + sepLen + len) break;
        const body = buf.subarray(lfSepIdx + sepLen, lfSepIdx + sepLen + len).toString('utf8');
        buf = buf.subarray(lfSepIdx + sepLen + len);
        enqueue(body);
        continue;
      }

      // Standard MCP newline-delimited JSON-RPC
      const nlIdx = buf.indexOf('\n');
      if (nlIdx === -1) break;
      const line = buf.subarray(0, nlIdx).toString('utf8').replace(/\r$/, '');
      buf = buf.subarray(nlIdx + 1);
      if (line.trim()) enqueue(line);
    }
  });

  process.stdin.on('end', () => {
    stdinEnded = true;
    if (active === 0) process.exit(0);
  });

  console.error(`[kanvasforge-mcp] ready (mode=${process.env.KF_MCP_DIRECT === '1' ? 'direct' : 'http'})`);
}

main().catch((err) => {
  console.error('[kanvasforge-mcp] fatal:', err);
  process.exit(1);
});

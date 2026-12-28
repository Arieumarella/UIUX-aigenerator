import { createApp } from '../createApp.js';
import { getInternalLoopbackSecret } from '../middleware/auth.js';
import { createHttpApiClient, createLoopbackApiClient } from './client.js';
import { processMcpPayload } from './protocol.js';
import { Kodingin_MCP_REGISTRY } from './registry.js';
import { seedDefaultSkills } from '../services/bootstrap.js';
function createClientFromEnv() {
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
const MAX_STDIO_BUFFER_BYTES = 16 * 1024 * 1024;
let useContentLengthFraming = false;
function writeMessage(msg) {
    const payload = JSON.stringify(msg);
    if (useContentLengthFraming) {
        const byteLen = Buffer.byteLength(payload, 'utf8');
        process.stdout.write(`Content-Length: ${byteLen}\r\n\r\n${payload}`);
    }
    else {
        process.stdout.write(`${payload}\n`);
    }
}
async function handleRawPayload(client, rawJson) {
    const trimmed = rawJson.trim();
    if (!trimmed)
        return;
    let parsed;
    try {
        parsed = JSON.parse(trimmed);
    }
    catch {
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
    const enqueue = (rawJson) => {
        // Fire-and-forget: JSON-RPC allows out-of-order responses, so a slow tool call
        // must not block unrelated requests (e.g. initialize / tools/list) behind it.
        active++;
        handleRawPayload(client, rawJson)
            .catch((err) => {
            console.error('[kanvasforge-mcp]', err);
        })
            .finally(() => {
            active--;
            if (stdinEnded && active === 0)
                process.exit(0);
        });
    };
    let stdinEnded = false;
    let discardingLine = false;
    process.stdin.on('data', (chunk) => {
        if (discardingLine) {
            const nl = chunk.indexOf('\n');
            if (nl === -1)
                return;
            discardingLine = false;
            chunk = chunk.subarray(nl + 1);
            if (!chunk.length)
                return;
        }
        const maxBuf = MAX_STDIO_BUFFER_BYTES + 4096;
        if (buf.length + chunk.length > maxBuf) {
            const combined = Buffer.concat([buf, chunk]);
            const nl = combined.indexOf('\n');
            if (nl === -1) {
                buf = Buffer.alloc(0);
                discardingLine = true;
            }
            else {
                buf = combined.subarray(nl + 1);
            }
            writeMessage({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Message exceeds 16 MB limit' } });
            if (!buf.length)
                return;
        }
        else {
            buf = Buffer.concat([buf, chunk]);
        }
        while (buf.length > 0) {
            // Auto-detect LSP Content-Length header framing (including multi-header blocks)
            const headPreview = buf.subarray(0, Math.min(buf.length, 64)).toString('utf8');
            if (/^(?:content-length|content-type):/i.test(headPreview)) {
                useContentLengthFraming = true;
                const crlfIdx = buf.indexOf('\r\n\r\n');
                const lfIdx = buf.indexOf('\n\n');
                let sepIdx = -1;
                let sepLen = 0;
                if (crlfIdx !== -1 && (lfIdx === -1 || crlfIdx < lfIdx)) {
                    sepIdx = crlfIdx;
                    sepLen = 4;
                }
                else if (lfIdx !== -1) {
                    sepIdx = lfIdx;
                    sepLen = 2;
                }
                if (sepIdx === -1)
                    break;
                const headerStr = buf.subarray(0, sepIdx).toString('utf8');
                const m = headerStr.match(/^content-length:\s*(\d+)\s*$/im);
                if (!m) {
                    buf = buf.subarray(sepIdx + sepLen);
                    writeMessage({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Missing Content-Length header' } });
                    continue;
                }
                const len = Number(m[1]);
                if (!Number.isSafeInteger(len) || len < 0 || len > MAX_STDIO_BUFFER_BYTES) {
                    buf = buf.subarray(sepIdx + sepLen);
                    writeMessage({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Invalid Content-Length' } });
                    continue;
                }
                if (buf.length < sepIdx + sepLen + len)
                    break;
                const body = buf.subarray(sepIdx + sepLen, sepIdx + sepLen + len).toString('utf8');
                buf = buf.subarray(sepIdx + sepLen + len);
                enqueue(body);
                continue;
            }
            // Standard MCP newline-delimited JSON-RPC
            const nlIdx = buf.indexOf('\n');
            if (nlIdx === -1)
                break;
            const line = buf.subarray(0, nlIdx).toString('utf8').replace(/\r$/, '');
            buf = buf.subarray(nlIdx + 1);
            if (line.trim())
                enqueue(line);
        }
    });
    process.stdin.on('end', () => {
        stdinEnded = true;
        if (active === 0)
            process.exit(0);
    });
    console.error(`[kanvasforge-mcp] ready (mode=${process.env.KF_MCP_DIRECT === '1' ? 'direct' : 'http'})`);
}
main().catch((err) => {
    console.error('[kanvasforge-mcp] fatal:', err);
    process.exit(1);
});

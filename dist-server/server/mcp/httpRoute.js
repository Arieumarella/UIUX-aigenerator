import { Hono } from 'hono';
import { getCookie } from 'hono/cookie';
import { SESSION_COOKIE } from '../../shared/constants.js';
import { getSessionUser } from '../services/authService.js';
import { verifyMcpToken } from '../services/settingsService.js';
import { extractBearerOrMcpToken, getInternalLoopbackSecret, resolveMcpActor, } from '../middleware/auth.js';
import { createLoopbackApiClient } from './client.js';
import { processMcpPayload } from './protocol.js';
import { Kodingin_MCP_REGISTRY } from './registry.js';
function resolvePublicOrigin(c) {
    const reqOrigin = new URL(c.req.url).origin;
    if (process.env.KF_TRUST_PROXY !== '1')
        return reqOrigin;
    const host = c.req.header('host');
    const fwdHost = c.req.header('x-forwarded-host')?.split(',')[0]?.trim();
    const proto = c.req.header('x-forwarded-proto')?.split(',')[0]?.trim();
    const chosenHost = fwdHost && fwdHost === host ? fwdHost : host;
    if (!chosenHost || !/^[a-zA-Z0-9.:[\]-]+$/.test(chosenHost))
        return reqOrigin;
    const validProto = proto === 'https' || proto === 'http' ? proto : reqOrigin.split(':')[0];
    return `${validProto}://${chosenHost}`;
}
export function createMcpRoutes(appFetch) {
    const mcpRoutes = new Hono();
    mcpRoutes.get('/', (c) => {
        return c.json({
            name: Kodingin_MCP_REGISTRY.name,
            version: Kodingin_MCP_REGISTRY.version,
            transport: 'streamable-http',
            message: 'Gunakan POST /mcp dengan JSON-RPC 2.0 dan header Authorization: Bearer <KF_MCP_TOKEN>.',
        }, 405);
    });
    mcpRoutes.delete('/', (c) => c.body(null, 204));
    mcpRoutes.post('/', async (c) => {
        const cookieToken = getCookie(c, SESSION_COOKIE);
        const sessionUser = getSessionUser(cookieToken);
        const bearer = extractBearerOrMcpToken(c);
        const tokenOk = verifyMcpToken(bearer);
        if (!sessionUser && !tokenOk) {
            return c.json({
                jsonrpc: '2.0',
                id: null,
                error: {
                    code: -32001,
                    message: 'Unauthorized: sertakan header Authorization: Bearer <KF_MCP_TOKEN>.',
                },
            }, 401);
        }
        if (sessionUser && !tokenOk && sessionUser.role !== 'admin') {
            return c.json({
                jsonrpc: '2.0',
                id: null,
                error: { code: -32003, message: 'Forbidden: endpoint MCP hanya untuk admin atau token MCP.' },
            }, 403);
        }
        if (!sessionUser && !resolveMcpActor()) {
            return c.json({
                jsonrpc: '2.0',
                id: null,
                error: {
                    code: -32002,
                    message: 'Belum ada user terdaftar di Kodingin. Silakan registrasi akun admin di web UI terlebih dahulu.',
                },
            }, 400);
        }
        let body;
        try {
            body = await c.req.json();
        }
        catch {
            return c.json({
                jsonrpc: '2.0',
                id: null,
                error: { code: -32700, message: 'Parse error: body harus JSON valid.' },
            }, 400);
        }
        const origin = (process.env.KF_PUBLIC_URL || '').trim() || resolvePublicOrigin(c);
        const client = createLoopbackApiClient(appFetch, getInternalLoopbackSecret(), origin, sessionUser && !tokenOk ? sessionUser.id : undefined);
        const response = await processMcpPayload(Kodingin_MCP_REGISTRY, client, body);
        if (response === null) {
            return c.body(null, 202);
        }
        return c.json(response, 200);
    });
    return mcpRoutes;
}

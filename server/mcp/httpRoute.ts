import { Hono } from 'hono';
import { getCookie } from 'hono/cookie';
import { SESSION_COOKIE } from '../../shared/constants.js';
import { getSessionUser } from '../services/authService.js';
import { verifyMcpToken } from '../services/settingsService.js';
import {
  extractBearerOrMcpToken,
  getInternalLoopbackSecret,
  resolveMcpActor,
} from '../middleware/auth.js';
import { createLoopbackApiClient } from './client.js';
import { processMcpPayload } from './protocol.js';
import { KANVASFORGE_MCP_REGISTRY } from './registry.js';

function resolvePublicOrigin(c: { req: { url: string; header: (k: string) => string | undefined } }): string {
  const host = c.req.header('x-forwarded-host') || c.req.header('host');
  const proto = c.req.header('x-forwarded-proto')?.split(',')[0]?.trim();
  if (host) {
    return `${proto || (new URL(c.req.url).protocol.replace(':', '') || 'http')}://${host}`;
  }
  return new URL(c.req.url).origin;
}

export function createMcpRoutes(appFetch: (req: Request) => Response | Promise<Response>) {
  const mcpRoutes = new Hono();

  mcpRoutes.get('/', (c) => {
    return c.json(
      {
        name: KANVASFORGE_MCP_REGISTRY.name,
        version: KANVASFORGE_MCP_REGISTRY.version,
        transport: 'streamable-http',
        message: 'Gunakan POST /mcp dengan JSON-RPC 2.0 dan header Authorization: Bearer <KF_MCP_TOKEN>.',
      },
      405,
    );
  });

  mcpRoutes.delete('/', (c) => c.body(null, 204));

  mcpRoutes.post('/', async (c) => {
    const cookieToken = getCookie(c, SESSION_COOKIE);
    const sessionUser = getSessionUser(cookieToken);
    const bearer = extractBearerOrMcpToken(c);
    const tokenOk = verifyMcpToken(bearer);

    if (!sessionUser && !tokenOk) {
      return c.json(
        {
          jsonrpc: '2.0',
          id: null,
          error: {
            code: -32001,
            message: 'Unauthorized: sertakan header Authorization: Bearer <KF_MCP_TOKEN>.',
          },
        },
        401,
      );
    }

    if (!sessionUser && !resolveMcpActor()) {
      return c.json(
        {
          jsonrpc: '2.0',
          id: null,
          error: {
            code: -32002,
            message: 'Belum ada user terdaftar di KanvasForge. Silakan registrasi akun admin di web UI terlebih dahulu.',
          },
        },
        400,
      );
    }

    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json(
        {
          jsonrpc: '2.0',
          id: null,
          error: { code: -32700, message: 'Parse error: body harus JSON valid.' },
        },
        400,
      );
    }

    const origin = (process.env.KF_PUBLIC_URL || '').trim() || resolvePublicOrigin(c);
    const client = createLoopbackApiClient(appFetch, getInternalLoopbackSecret(), origin);
    const response = await processMcpPayload(KANVASFORGE_MCP_REGISTRY, client, body);
    if (response === null) {
      return c.body(null, 202);
    }
    return c.json(response, 200);
  });

  return mcpRoutes;
}

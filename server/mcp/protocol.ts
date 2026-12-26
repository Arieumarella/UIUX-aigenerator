import type { McpApiClient } from './client.js';

export interface McpToolDef {
  name: string;
  description: string;
  inputSchema: {
    type: 'object';
    properties: Record<string, unknown>;
    required?: string[];
  };
  handler: (client: McpApiClient, args: Record<string, unknown>) => Promise<unknown>;
}

export interface McpResourceDef {
  uri: string;
  name: string;
  description: string;
  mimeType: string;
  read: (client: McpApiClient) => Promise<string>;
}

export interface McpResourceTemplateDef {
  uriTemplate: string;
  name: string;
  description: string;
  mimeType: string;
  match: (uri: string) => Record<string, string> | null;
  read: (client: McpApiClient, params: Record<string, string>) => Promise<{ mimeType: string; text: string }>;
}

export interface McpPromptDef {
  name: string;
  description: string;
  arguments?: { name: string; description: string; required?: boolean }[];
  render: (args: Record<string, string>) => {
    description: string;
    messages: { role: 'user' | 'assistant'; content: { type: 'text'; text: string } }[];
  };
}

export interface McpServerRegistry {
  name: string;
  version: string;
  instructions: string;
  tools: McpToolDef[];
  resources: McpResourceDef[];
  resourceTemplates: McpResourceTemplateDef[];
  prompts: McpPromptDef[];
}

interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
}

interface JsonRpcResponse {
  jsonrpc: '2.0';
  id: string | number | null;
  result?: unknown;
  error?: { code: number; message: string; data?: unknown };
}

const SUPPORTED_VERSIONS = new Set(['2025-03-26', '2024-11-05']);

function rpcError(id: string | number | null, code: number, message: string, data?: unknown): JsonRpcResponse {
  return { jsonrpc: '2.0', id, error: { code, message, ...(data !== undefined ? { data } : {}) } };
}

function formatToolResult(payload: unknown, isError = false) {
  const text = typeof payload === 'string' ? payload : JSON.stringify(payload, null, 2);
  const isPlainObject =
    typeof payload === 'object' && payload !== null && !Array.isArray(payload) && !isError;
  return {
    content: [{ type: 'text', text }],
    ...(isPlainObject ? { structuredContent: payload } : {}),
    ...(isError ? { isError: true } : {}),
  };
}

export async function processSingleMcpRequest(
  registry: McpServerRegistry,
  client: McpApiClient,
  msg: JsonRpcRequest,
): Promise<JsonRpcResponse | null> {
  if (!msg || typeof msg !== 'object' || Array.isArray(msg) || typeof msg.method !== 'string') {
    return rpcError(null, -32600, 'Invalid JSON-RPC request');
  }
  if (msg.jsonrpc !== undefined && msg.jsonrpc !== '2.0') {
    return rpcError(null, -32600, 'Invalid JSON-RPC version (expected "2.0")');
  }
  if (msg.id === null) {
    return rpcError(null, -32600, 'Invalid JSON-RPC request: id tidak boleh null');
  }
  if (msg.id !== undefined && typeof msg.id !== 'string' && (typeof msg.id !== 'number' || !Number.isFinite(msg.id))) {
    return rpcError(null, -32600, 'Invalid JSON-RPC request: id harus string atau number');
  }

  const isNotification = msg.id === undefined;
  const id = msg.id ?? null;
  const method = msg.method;
  if (msg.params !== undefined && (!msg.params || typeof msg.params !== 'object' || Array.isArray(msg.params))) {
    return isNotification ? null : rpcError(id, -32602, 'Invalid params: expected object');
  }
  const params = (msg.params || {}) as Record<string, unknown>;

  if (isNotification) {
    return null;
  }

  try {
    switch (method) {
      case 'initialize': {
        const requestedVersion = typeof params.protocolVersion === 'string' ? params.protocolVersion : '';
        const protocolVersion = SUPPORTED_VERSIONS.has(requestedVersion) ? requestedVersion : '2025-03-26';
        return {
          jsonrpc: '2.0',
          id,
          result: {
            protocolVersion,
            capabilities: {
              tools: { listChanged: false },
              resources: { subscribe: false, listChanged: false },
              prompts: { listChanged: false },
            },
            serverInfo: {
              name: registry.name,
              version: registry.version,
            },
            instructions: registry.instructions,
          },
        };
      }

      case 'ping':
        return { jsonrpc: '2.0', id, result: {} };

      case 'tools/list':
        return {
          jsonrpc: '2.0',
          id,
          result: {
            tools: registry.tools.map(({ name, description, inputSchema }) => ({
              name,
              description,
              inputSchema,
            })),
          },
        };

      case 'tools/call': {
        const toolName = typeof params.name === 'string' ? params.name : '';
        const tool = registry.tools.find((t) => t.name === toolName);
        if (!tool) {
          return isNotification ? null : rpcError(id, -32602, `Unknown tool: ${toolName}`);
        }
        if (params.arguments !== undefined && (!params.arguments || typeof params.arguments !== 'object' || Array.isArray(params.arguments))) {
          return isNotification ? null : rpcError(id, -32602, 'Invalid tool arguments: expected object');
        }
        const rawArgs = (params.arguments || {}) as Record<string, unknown>;
        try {
          const out = await tool.handler(client, rawArgs);
          return isNotification ? null : { jsonrpc: '2.0', id, result: formatToolResult(out, false) };
        } catch (err) {
          const errMsg = err instanceof Error ? err.message : String(err);
          return isNotification ? null : { jsonrpc: '2.0', id, result: formatToolResult({ error: errMsg }, true) };
        }
      }

      case 'resources/list':
        return {
          jsonrpc: '2.0',
          id,
          result: {
            resources: registry.resources.map(({ uri, name, description, mimeType }) => ({
              uri,
              name,
              description,
              mimeType,
            })),
          },
        };

      case 'resources/templates/list':
        return {
          jsonrpc: '2.0',
          id,
          result: {
            resourceTemplates: registry.resourceTemplates.map(({ uriTemplate, name, description, mimeType }) => ({
              uriTemplate,
              name,
              description,
              mimeType,
            })),
          },
        };

      case 'resources/read': {
        const uri = typeof params.uri === 'string' ? params.uri.trim() : '';
        if (!uri) return rpcError(id, -32602, 'uri parameter is required');
        const staticRes = registry.resources.find((r) => r.uri === uri);
        if (staticRes) {
          const text = await staticRes.read(client);
          return { jsonrpc: '2.0', id, result: { contents: [{ uri, mimeType: staticRes.mimeType, text }] } };
        }
        for (const tpl of registry.resourceTemplates) {
          const matched = tpl.match(uri);
          if (matched) {
            const out = await tpl.read(client, matched);
            return { jsonrpc: '2.0', id, result: { contents: [{ uri, mimeType: out.mimeType, text: out.text }] } };
          }
        }
        return rpcError(id, -32602, `Resource not found: ${uri}`);
      }

      case 'prompts/list':
        return {
          jsonrpc: '2.0',
          id,
          result: {
            prompts: registry.prompts.map(({ name, description, arguments: args }) => ({
              name,
              description,
              ...(args ? { arguments: args } : {}),
            })),
          },
        };

      case 'prompts/get': {
        const name = typeof params.name === 'string' ? params.name : '';
        const prompt = registry.prompts.find((p) => p.name === name);
        if (!prompt) return rpcError(id, -32602, `Unknown prompt: ${name}`);
        if (params.arguments !== undefined && (!params.arguments || typeof params.arguments !== 'object' || Array.isArray(params.arguments))) {
          return rpcError(id, -32602, 'Invalid prompt arguments: expected object');
        }
        const rawArgs: Record<string, string> = {};
        if (params.arguments && typeof params.arguments === 'object') {
          for (const [k, v] of Object.entries(params.arguments)) {
            if (typeof v === 'string') rawArgs[k] = v;
          }
        }
        for (const arg of prompt.arguments || []) {
          if (arg.required && !rawArgs[arg.name]?.trim()) {
            return rpcError(id, -32602, `Missing required argument: ${arg.name}`);
          }
        }
        return { jsonrpc: '2.0', id, result: prompt.render(rawArgs) };
      }

      default:
        return isNotification ? null : rpcError(id, -32601, `Method not found: ${method}`);
    }
  } catch (err) {
    return isNotification ? null : rpcError(id, -32603, err instanceof Error ? err.message : String(err));
  }
}

export async function processMcpPayload(
  registry: McpServerRegistry,
  client: McpApiClient,
  payload: unknown,
): Promise<JsonRpcResponse | JsonRpcResponse[] | null> {
  if (Array.isArray(payload)) {
    if (!payload.length) return rpcError(null, -32600, 'Invalid Request');
    if (payload.length > 50) return rpcError(null, -32600, 'Batch terlalu besar (maks 50 request)');
    const out: JsonRpcResponse[] = [];
    for (const item of payload) {
      const res = await processSingleMcpRequest(registry, client, item as JsonRpcRequest);
      if (res) out.push(res);
    }
    return out.length ? out : null;
  }
  return processSingleMcpRequest(registry, client, payload as JsonRpcRequest);
}

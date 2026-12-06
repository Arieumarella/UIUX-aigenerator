import type { RouterConfig } from '../../shared/types.js';

export type ChatContentPart =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string; detail?: 'auto' | 'low' | 'high' } };

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string | ChatContentPart[];
}

export interface ChatOptions {
  model: string;
  messages: ChatMessage[];
  maxTokens?: number;
  temperature?: number;
  responseJson?: boolean;
  signal?: AbortSignal;
  onDelta?: (chunk: string) => void;
}

export interface ChatResult {
  content: string;
  modelUsed: string;
  promptTokens: number;
  completionTokens: number;
  finishReason?: string;
}

const RETRYABLE = new Set([429, 502, 503, 504]);

export class RouterError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

async function streamChat(cfg: RouterConfig, opts: ChatOptions, model: string): Promise<ChatResult> {
  const base = cfg.baseUrl.replace(/\/$/, '');
  const res = await fetch(`${base}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(cfg.apiKey ? { Authorization: `Bearer ${cfg.apiKey}` } : {}),
    },
    body: JSON.stringify({
      model,
      messages: opts.messages,
      max_tokens: opts.maxTokens ?? cfg.maxTokens,
      temperature: opts.temperature ?? cfg.temperature,
      stream: true,
      ...(opts.responseJson ? { response_format: { type: 'json_object' } } : {}),
    }),
    signal: opts.signal,
  });
  if (!res.ok || !res.body) {
    const text = await res.text().catch(() => '');
    const hasImage = opts.messages.some(
      (m) => Array.isArray(m.content) && m.content.some((p) => p.type === 'image_url'),
    );
    const visionHint =
      hasImage &&
      (res.status === 400 || res.status === 422) &&
      /image|vision|multimodal|content/i.test(text)
        ? ' — Model yang dipilih tidak mendukung input gambar (Vision). Atur Vision Model di Pengaturan > AI Router.'
        : '';
    throw new RouterError(res.status, `Router ${res.status}: ${text.slice(0, 300)}${visionHint}`);
  }
  let content = '';
  let promptTokens = 0;
  let completionTokens = 0;
  let finishReason = '';
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    const lines = buf.split('\n');
    buf = lines.pop() || '';
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data:')) continue;
      const data = trimmed.slice(5).trim();
      if (data === '[DONE]') continue;
      try {
        const json = JSON.parse(data);
        if (json.choices?.[0]?.finish_reason) finishReason = json.choices[0].finish_reason;
        const delta = json.choices?.[0]?.delta?.content;
        if (typeof delta === 'string') { content += delta; opts.onDelta?.(delta); }
        if (json.usage) {
          promptTokens = json.usage.prompt_tokens ?? promptTokens;
          completionTokens = json.usage.completion_tokens ?? completionTokens;
        }
      } catch { /* partial JSON line */ }
    }
  }
  if (!content.trim()) throw new RouterError(502, 'Empty completion from router');
  // Estimate tokens when usage absent (~4 chars/token)
  if (!completionTokens) completionTokens = Math.ceil(content.length / 4);
  return { content, modelUsed: model, promptTokens, completionTokens, finishReason };
}

export async function chatWithFallback(cfg: RouterConfig, opts: ChatOptions): Promise<ChatResult> {
  const models = [opts.model, cfg.fallbackModel].filter((m, i, a) => m && a.indexOf(m) === i) as string[];
  let lastErr: unknown;
  for (let i = 0; i < models.length; i++) {
    try { return await streamChat(cfg, opts, models[i]); }
    catch (err) {
      lastErr = err;
      if (opts.signal?.aborted) throw err;
      const retryable = err instanceof RouterError ? RETRYABLE.has(err.status) : true;
      if (!retryable || i === models.length - 1) throw err;
    }
  }
  throw lastErr;
}

export async function fetchModels(cfg: RouterConfig): Promise<string[]> {
  const base = cfg.baseUrl.replace(/\/$/, '');
  const res = await fetch(`${base}/models`, {
    headers: cfg.apiKey ? { Authorization: `Bearer ${cfg.apiKey}` } : {},
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw new RouterError(res.status, `Router ${res.status}`);
  const json = await res.json();
  return (json.data || []).map((m: { id: string }) => m.id);
}

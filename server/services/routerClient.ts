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

const CONNECT_TIMEOUT_MS = 60_000;
const IDLE_CHUNK_TIMEOUT_MS = 90_000;

async function streamChat(cfg: RouterConfig, opts: ChatOptions, model: string): Promise<ChatResult> {
  const base = cfg.baseUrl.replace(/\/$/, '');
  const reqCtrl = new AbortController();
  const onParentAbort = () => reqCtrl.abort(opts.signal?.reason);
  if (opts.signal) {
    if (opts.signal.aborted) reqCtrl.abort(opts.signal.reason);
    else opts.signal.addEventListener('abort', onParentAbort, { once: true });
  }
  let idleTimer: ReturnType<typeof setTimeout> | undefined;
  const armTimeout = (ms: number, label: string) => {
    if (idleTimer) clearTimeout(idleTimer);
    idleTimer = setTimeout(() => reqCtrl.abort(new RouterError(504, label)), ms);
  };
  armTimeout(CONNECT_TIMEOUT_MS, 'AI router connect/header timeout');

  try {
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
        stream_options: { include_usage: true },
        ...(opts.responseJson ? { response_format: { type: 'json_object' } } : {}),
      }),
      signal: reqCtrl.signal,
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
    let sawSse = false;
    let rawNonSse = '';
    let streamDone = false;
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = '';
    const processLine = (line: string) => {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data:')) return;
      if (!sawSse) {
        sawSse = true;
        rawNonSse = '';
      }
      const data = trimmed.slice(5).trim();
      if (!data || data === '[DONE]') return;
      let json: Record<string, any>;
      try {
        json = JSON.parse(data);
      } catch {
        return; /* partial JSON line */
      }
      if (!json || typeof json !== 'object') return;
      if (json.error) {
        const msg = typeof json.error === 'string' ? json.error : json.error.message || JSON.stringify(json.error);
        const status = typeof json.error?.code === 'number' && json.error.code >= 400 && json.error.code < 600 ? json.error.code : 502;
        throw new RouterError(status, `Router stream error: ${String(msg).slice(0, 300)}`);
      }
      if (json.choices?.[0]?.finish_reason) finishReason = json.choices[0].finish_reason;
      const delta = json.choices?.[0]?.delta?.content;
      if (typeof delta === 'string') {
        content += delta;
        opts.onDelta?.(delta);
      }
      if (json.usage) {
        promptTokens = json.usage.prompt_tokens ?? promptTokens;
        completionTokens = json.usage.completion_tokens ?? completionTokens;
      }
    };
    try {
      while (true) {
        armTimeout(IDLE_CHUNK_TIMEOUT_MS, 'AI router stream idle timeout');
        const { done, value } = await reader.read();
        if (done) {
          streamDone = true;
          break;
        }
        const chunk = decoder.decode(value, { stream: true });
        if (!sawSse) rawNonSse += chunk;
        buf += chunk;
        const lines = buf.split('\n');
        buf = lines.pop() || '';
        for (const line of lines) processLine(line);
      }
    } finally {
      if (!streamDone) reader.cancel().catch(() => {});
      reader.releaseLock();
    }
    const tailDecoded = decoder.decode();
    if (tailDecoded) {
      if (!sawSse) rawNonSse += tailDecoded;
      buf += tailDecoded;
    }
    if (buf.trim()) processLine(buf);

    // Fallback for routers that ignore stream:true and return a plain JSON completion.
    if (!sawSse) {
      const raw = rawNonSse.trim();
      if (raw) {
        let json: Record<string, any> | null = null;
        try {
          json = JSON.parse(raw);
        } catch {
          json = null;
        }
        if (json?.error) {
          const msg = typeof json.error === 'string' ? json.error : json.error.message || JSON.stringify(json.error);
          throw new RouterError(502, `Router error: ${String(msg).slice(0, 300)}`);
        }
        const msg = json?.choices?.[0]?.message?.content ?? json?.choices?.[0]?.delta?.content;
        if (typeof msg === 'string') {
          content = msg;
          opts.onDelta?.(msg);
        }
        if (json?.choices?.[0]?.finish_reason) finishReason = json.choices[0].finish_reason;
        if (json?.usage) {
          promptTokens = json.usage.prompt_tokens ?? promptTokens;
          completionTokens = json.usage.completion_tokens ?? completionTokens;
        }
      }
    }
    if (!content.trim()) throw new RouterError(502, 'Empty completion from router');
    // Estimate tokens when usage absent (~4 chars/token)
    if (!completionTokens) completionTokens = Math.ceil(content.length / 4);
    return { content, modelUsed: model, promptTokens, completionTokens, finishReason };
  } finally {
    if (idleTimer) clearTimeout(idleTimer);
    if (opts.signal) opts.signal.removeEventListener('abort', onParentAbort);
  }
}

export async function chatWithFallback(cfg: RouterConfig, opts: ChatOptions): Promise<ChatResult> {
  const models = [opts.model, cfg.fallbackModel].filter((m, i, a) => m && a.indexOf(m) === i) as string[];
  if (!models.length) throw new RouterError(400, 'Model AI belum dikonfigurasi');
  let lastErr: unknown;
  for (let i = 0; i < models.length; i++) {
    let emitted = false;
    const attemptOpts: ChatOptions = {
      ...opts,
      onDelta: opts.onDelta
        ? (chunk) => {
            emitted = true;
            opts.onDelta!(chunk);
          }
        : undefined,
    };
    try {
      return await streamChat(cfg, attemptOpts, models[i]);
    } catch (err) {
      lastErr = err;
      if (opts.signal?.aborted) throw err;
      // Never retry after deltas were streamed: a retry would duplicate the prefix in the job buffer.
      const retryable = !emitted && (err instanceof RouterError ? RETRYABLE.has(err.status) : true);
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
  if (!Array.isArray(json?.data)) return [];
  return json.data
    .map((m: unknown) => (m && typeof m === 'object' ? (m as { id?: unknown }).id : undefined))
    .filter((id: unknown): id is string => typeof id === 'string' && id.length > 0);
}

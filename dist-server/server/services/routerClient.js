const RETRYABLE_STATUS = new Set([408, 429, 500, 502, 503, 504, 520, 522, 524]);
const TRANSIENT_MSG_RE = /upstream|connection lost|connection reset|terminated|econnreset|etimedout|epipe|econnrefused|socket hang up|fetch failed|premature close|overloaded|temporarily unavailable|bad gateway|service unavailable|gateway timeout|rate.?limit|idle timeout|connect\/header timeout|empty completion|stream (?:error|ended|aborted|closed)|network error/i;
export class RouterError extends Error {
    status;
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}
/** Thrown when a transient upstream error interrupts a stream after substantial output was received. */
export class PartialStreamError extends RouterError {
    partial;
    constructor(partial, cause) {
        super(cause instanceof RouterError ? cause.status : 502, cause instanceof Error ? cause.message : String(cause));
        this.partial = partial;
    }
}
export function isTransientRouterError(err) {
    if (err instanceof RouterError) {
        if (RETRYABLE_STATUS.has(err.status))
            return true;
        return TRANSIENT_MSG_RE.test(err.message);
    }
    const msg = err instanceof Error ? err.message : String(err);
    return TRANSIENT_MSG_RE.test(msg);
}
const CONNECT_TIMEOUT_MS = 90_000;
const IDLE_CHUNK_TIMEOUT_MS = 120_000;
const MIN_PARTIAL_RECOVERY_CHARS = 200;
const MAX_RETRIES_PER_MODEL = 2;
function sleepWithAbort(ms, signal) {
    if (signal?.aborted)
        return Promise.reject(signal.reason || new Error('Aborted'));
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
            signal?.removeEventListener('abort', onAbort);
            resolve();
        }, ms);
        const onAbort = () => {
            clearTimeout(timer);
            reject(signal?.reason || new Error('Aborted'));
        };
        signal?.addEventListener('abort', onAbort, { once: true });
    });
}
function parseMaxTokenLimit(errText) {
    const m = errText.match(/(?:max(?:imum)?|limit|at most|<=?)\s*(?:output\s*)?(?:tokens?)?\s*(?:is|of|:)?\s*(\d{3,6})/i) ||
        errText.match(/(\d{3,6})\s*(?:max(?:imum)?\s*)?(?:output\s*)?tokens?\s*(?:limit|allowed|supported)/i);
    if (!m)
        return null;
    const n = Number(m[1]);
    return Number.isFinite(n) && n >= 256 && n <= 131072 ? n : null;
}
async function streamChat(cfg, opts, model) {
    const base = cfg.baseUrl.replace(/\/$/, '');
    let useStreamOptions = true;
    let useResponseFormat = Boolean(opts.responseJson);
    let useTemperature = true;
    let maxTokens = opts.maxTokens ?? cfg.maxTokens;
    let compatRetries = 0;
    while (true) {
        const reqCtrl = new AbortController();
        const onParentAbort = () => reqCtrl.abort(opts.signal?.reason);
        if (opts.signal) {
            if (opts.signal.aborted)
                reqCtrl.abort(opts.signal.reason);
            else
                opts.signal.addEventListener('abort', onParentAbort, { once: true });
        }
        let idleTimer;
        const armTimeout = (ms, label) => {
            if (idleTimer)
                clearTimeout(idleTimer);
            idleTimer = setTimeout(() => reqCtrl.abort(new RouterError(504, label)), ms);
        };
        armTimeout(CONNECT_TIMEOUT_MS, 'AI router connect/header timeout');
        try {
            const payload = {
                model,
                messages: opts.messages,
                max_tokens: maxTokens,
                stream: true,
            };
            if (useTemperature)
                payload.temperature = opts.temperature ?? cfg.temperature;
            if (useStreamOptions)
                payload.stream_options = { include_usage: true };
            if (useResponseFormat)
                payload.response_format = { type: 'json_object' };
            const res = await fetch(`${base}/chat/completions`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    ...(cfg.apiKey ? { Authorization: `Bearer ${cfg.apiKey}` } : {}),
                },
                body: JSON.stringify(payload),
                signal: reqCtrl.signal,
            });
            if (!res.ok || !res.body) {
                const text = await res.text().catch(() => '');
                // Auto-negotiate unsupported optional OpenAI parameters with compatible routers/models.
                if ((res.status === 400 || res.status === 422) && compatRetries < 4) {
                    if (useStreamOptions && /stream_options|include_usage/i.test(text)) {
                        useStreamOptions = false;
                        compatRetries++;
                        continue;
                    }
                    if (useResponseFormat && /response_format|json_object|json mode/i.test(text)) {
                        useResponseFormat = false;
                        compatRetries++;
                        continue;
                    }
                    if (useTemperature && /temperature/i.test(text)) {
                        useTemperature = false;
                        compatRetries++;
                        continue;
                    }
                    if (/max_tokens|max_completion_tokens|output.?token|token.?limit/i.test(text) && maxTokens > 4096) {
                        const hinted = parseMaxTokenLimit(text);
                        const nextLimit = hinted && hinted < maxTokens ? hinted : maxTokens > 16384 ? 16384 : maxTokens > 8192 ? 8192 : 4096;
                        if (nextLimit < maxTokens) {
                            maxTokens = nextLimit;
                            compatRetries++;
                            continue;
                        }
                    }
                }
                const hasImage = opts.messages.some((m) => Array.isArray(m.content) && m.content.some((p) => p.type === 'image_url'));
                const visionHint = hasImage &&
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
            const processLine = (line) => {
                const trimmed = line.trim();
                if (!trimmed.startsWith('data:'))
                    return;
                if (!sawSse) {
                    sawSse = true;
                    rawNonSse = '';
                }
                const data = trimmed.slice(5).trim();
                if (!data || data === '[DONE]')
                    return;
                let json;
                try {
                    json = JSON.parse(data);
                }
                catch {
                    return; /* partial JSON line */
                }
                if (!json || typeof json !== 'object')
                    return;
                if (json.error) {
                    const msg = typeof json.error === 'string' ? json.error : json.error.message || JSON.stringify(json.error);
                    const status = typeof json.error?.code === 'number' && json.error.code >= 400 && json.error.code < 600 ? json.error.code : 502;
                    throw new RouterError(status, `Router stream error: ${String(msg).slice(0, 300)}`);
                }
                if (json.choices?.[0]?.finish_reason)
                    finishReason = json.choices[0].finish_reason;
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
                    if (!sawSse)
                        rawNonSse += chunk;
                    buf += chunk;
                    const lines = buf.split('\n');
                    buf = lines.pop() || '';
                    for (const line of lines)
                        processLine(line);
                }
                const tailDecoded = decoder.decode();
                if (tailDecoded) {
                    if (!sawSse)
                        rawNonSse += tailDecoded;
                    buf += tailDecoded;
                }
                if (buf.trim())
                    processLine(buf);
            }
            catch (streamErr) {
                if (opts.signal?.aborted)
                    throw streamErr;
                const wrapped = streamErr instanceof RouterError
                    ? streamErr
                    : reqCtrl.signal.aborted && reqCtrl.signal.reason instanceof RouterError
                        ? reqCtrl.signal.reason
                        : new RouterError(502, `Router stream error: ${String(streamErr?.message || streamErr).slice(0, 300)}`);
                if (content.trim().length >= MIN_PARTIAL_RECOVERY_CHARS && isTransientRouterError(wrapped)) {
                    throw new PartialStreamError({
                        content,
                        modelUsed: model,
                        promptTokens,
                        completionTokens: completionTokens || Math.ceil(content.length / 4),
                        finishReason: 'length',
                    }, wrapped);
                }
                throw wrapped;
            }
            finally {
                if (!streamDone)
                    reader.cancel().catch(() => { });
                reader.releaseLock();
            }
            // Fallback for routers that ignore stream:true and return a plain JSON completion.
            if (!sawSse) {
                const raw = rawNonSse.trim();
                if (raw) {
                    let json = null;
                    try {
                        json = JSON.parse(raw);
                    }
                    catch {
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
                    if (json?.choices?.[0]?.finish_reason)
                        finishReason = json.choices[0].finish_reason;
                    if (json?.usage) {
                        promptTokens = json.usage.prompt_tokens ?? promptTokens;
                        completionTokens = json.usage.completion_tokens ?? completionTokens;
                    }
                }
            }
            if (!content.trim())
                throw new RouterError(502, 'Empty completion from router');
            // Estimate tokens when usage absent (~4 chars/token)
            if (!completionTokens)
                completionTokens = Math.ceil(content.length / 4);
            return { content, modelUsed: model, promptTokens, completionTokens, finishReason };
        }
        catch (err) {
            if (opts.signal?.aborted)
                throw err;
            if (reqCtrl.signal.aborted && reqCtrl.signal.reason instanceof RouterError && !(err instanceof RouterError)) {
                throw reqCtrl.signal.reason;
            }
            throw err;
        }
        finally {
            if (idleTimer)
                clearTimeout(idleTimer);
            if (opts.signal)
                opts.signal.removeEventListener('abort', onParentAbort);
        }
    }
}
export async function chatWithFallback(cfg, opts) {
    const models = [opts.model, cfg.fallbackModel].filter((m, i, a) => m && a.indexOf(m) === i);
    if (!models.length)
        throw new RouterError(400, 'Model AI belum dikonfigurasi');
    let lastErr;
    for (let i = 0; i < models.length; i++) {
        const model = models[i];
        for (let attempt = 0; attempt <= MAX_RETRIES_PER_MODEL; attempt++) {
            let emitted = false;
            const attemptOpts = {
                ...opts,
                onDelta: opts.onDelta
                    ? (chunk) => {
                        emitted = true;
                        opts.onDelta(chunk);
                    }
                    : undefined,
            };
            try {
                return await streamChat(cfg, attemptOpts, model);
            }
            catch (err) {
                lastErr = err;
                if (opts.signal?.aborted)
                    throw err;
                // Let runChatWithContinue recover seamlessly from partial streamed output instead of restarting.
                if (err instanceof PartialStreamError)
                    throw err;
                const canRetry = !emitted && isTransientRouterError(err);
                if (!canRetry)
                    throw err;
                if (attempt < MAX_RETRIES_PER_MODEL) {
                    const delay = 1500 * Math.pow(2, attempt) + Math.floor(Math.random() * 500);
                    await sleepWithAbort(delay, opts.signal);
                    continue;
                }
                // Exhausted retries for this model — try next fallback model if available.
                break;
            }
        }
    }
    throw lastErr;
}
export async function fetchModels(cfg) {
    const base = cfg.baseUrl.replace(/\/$/, '');
    const res = await fetch(`${base}/models`, {
        headers: cfg.apiKey ? { Authorization: `Bearer ${cfg.apiKey}` } : {},
        signal: AbortSignal.timeout(10000),
    });
    if (!res.ok)
        throw new RouterError(res.status, `Router ${res.status}`);
    const json = await res.json();
    if (!Array.isArray(json?.data))
        return [];
    return json.data
        .map((m) => (m && typeof m === 'object' ? m.id : undefined))
        .filter((id) => typeof id === 'string' && id.length > 0);
}

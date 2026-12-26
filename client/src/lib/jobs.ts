import { useEffect, useRef } from 'react';
import { api, ApiError, type JobRow } from './api';

const TERMINAL = new Set<JobRow['status']>(['completed', 'failed', 'cancelled']);
const NON_RETRYABLE_STATUS = new Set([401, 403, 404]);

function balancedJsonEnd(text: string, start: number): number {
  const opener = text[start];
  const stack: string[] = [opener === '{' ? '}' : ']'];
  let inString = false;
  let escape = false;
  for (let i = start + 1; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escape) escape = false;
      else if (ch === '\\') escape = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === '{') stack.push('}');
    else if (ch === '[') stack.push(']');
    else if (ch === '}' || ch === ']') {
      if (stack.pop() !== ch) return -1;
      if (stack.length === 0) return i + 1;
    }
  }
  return -1;
}

export function parseAiJson<T = unknown>(raw: string): T {
  const trimmed = raw.trim();
  const candidates: string[] = [];
  const outerFence = trimmed.match(/^```(?:json)?[ \t]*\r?\n([\s\S]*?)\r?\n[ \t]*```$/);
  if (outerFence) candidates.push(outerFence[1].trim());
  const firstFence = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (firstFence) candidates.push(firstFence[1].trim());
  candidates.push(trimmed);

  for (const text of candidates) {
    try {
      return JSON.parse(text) as T;
    } catch {
      /* fall through to balanced scan */
    }
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (ch !== '{' && ch !== '[') continue;
      const end = balancedJsonEnd(text, i);
      if (end === -1) continue;
      try {
        return JSON.parse(text.slice(i, end)) as T;
      } catch {
        /* try next candidate */
      }
    }
  }
  throw new Error('JSON tidak valid pada output AI');
}

/**
 * Wait for an AI job to complete with near-zero latency via SSE `init`/`delta`/`done` frames,
 * seamlessly falling back to fast polling if the SSE connection closes early.
 */
export function waitForJob(
  jobId: string,
  opts?: { onText?: (fullText: string) => void; signal?: AbortSignal },
): Promise<JobRow> {
  return new Promise<JobRow>((resolve, reject) => {
    let settled = false;
    let buf = '';
    let es: EventSource | null = null;
    let pollTimer: ReturnType<typeof setTimeout> | undefined;

    const cleanup = () => {
      if (es) {
        es.close();
        es = null;
      }
      if (pollTimer) {
        clearTimeout(pollTimer);
        pollTimer = undefined;
      }
      opts?.signal?.removeEventListener('abort', onAbort);
    };

    const finishOk = (job: JobRow) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(job);
    };

    const finishErr = (err: unknown) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err);
    };

    const onAbort = () => {
      finishErr(new DOMException('Cancelled', 'AbortError'));
    };

    if (opts?.signal?.aborted) {
      onAbort();
      return;
    }
    opts?.signal?.addEventListener('abort', onAbort);

    let consecutiveErrors = 0;
    const pollOnce = async () => {
      if (settled) return;
      try {
        const job = await api.get<JobRow>(`/api/jobs/${jobId}`);
        if (settled) return;
        consecutiveErrors = 0;
        if (job.streamBuffer && job.streamBuffer.length > buf.length) {
          buf = job.streamBuffer;
          opts?.onText?.(buf);
        }
        if (TERMINAL.has(job.status)) {
          finishOk(job);
          return;
        }
      } catch (err) {
        if (err instanceof ApiError && NON_RETRYABLE_STATUS.has(err.status)) {
          finishErr(err);
          return;
        }
        consecutiveErrors++;
        if (consecutiveErrors >= 10) {
          finishErr(err instanceof Error ? err : new Error('Gagal memeriksa status job AI'));
          return;
        }
      }
      if (!settled) {
        const delay = Math.min(4000, 1000 + consecutiveErrors * 300);
        pollTimer = setTimeout(pollOnce, delay);
      }
    };

    const startFallbackPoll = (delayMs = 200) => {
      if (settled || pollTimer) return;
      pollTimer = setTimeout(pollOnce, delayMs);
    };

    try {
      es = new EventSource(`/api/jobs/${jobId}/stream`);
      es.onmessage = (ev) => {
        if (settled) return;
        if (ev.data === '__DONE__') {
          es?.close();
          es = null;
          pollOnce();
          return;
        }
        try {
          const parsed = JSON.parse(ev.data) as { t?: 'init' | 'delta' | 'done'; d?: string } | string;
          if (typeof parsed === 'string') {
            buf += parsed;
            opts?.onText?.(buf);
            return;
          }
          if (parsed.t === 'init') {
            buf = parsed.d || '';
            opts?.onText?.(buf);
          } else if (parsed.t === 'delta') {
            buf += parsed.d || '';
            opts?.onText?.(buf);
          } else if (parsed.t === 'done') {
            es?.close();
            es = null;
            pollOnce();
          }
        } catch {
          // ignore malformed SSE line
        }
      };
      es.onerror = () => {
        es?.close();
        es = null;
        startFallbackPoll(250);
      };
    } catch {
      startFallbackPoll(250);
    }
  });
}

// React hook subscribing to active job completion + live streamed text
export function useJobPoll(
  jobId: string | null,
  onDone: (job: JobRow) => void,
  onStream?: (fullText: string) => void,
  onError?: (err: unknown) => void,
) {
  const onDoneRef = useRef(onDone);
  const onStreamRef = useRef(onStream);
  const onErrorRef = useRef(onError);
  onDoneRef.current = onDone;
  onStreamRef.current = onStream;
  onErrorRef.current = onError;

  useEffect(() => {
    if (!jobId) return;
    const ctrl = new AbortController();
    waitForJob(jobId, {
      signal: ctrl.signal,
      onText: (txt) => onStreamRef.current?.(txt),
    })
      .then((job) => {
        if (!ctrl.signal.aborted) onDoneRef.current(job);
      })
      .catch((err) => {
        if (!ctrl.signal.aborted) onErrorRef.current?.(err);
      });
    return () => ctrl.abort();
  }, [jobId]);
}

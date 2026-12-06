import { useEffect, useRef } from 'react';
import { api, type JobRow } from './api';

const TERMINAL = new Set<JobRow['status']>(['completed', 'failed', 'cancelled']);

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

    const pollOnce = async () => {
      if (settled) return;
      try {
        const job = await api.get<JobRow>(`/api/jobs/${jobId}`);
        if (settled) return;
        if (job.streamBuffer && job.streamBuffer.length > buf.length) {
          buf = job.streamBuffer;
          opts?.onText?.(buf);
        }
        if (TERMINAL.has(job.status)) {
          finishOk(job);
          return;
        }
      } catch {
        // retry on transient network errors
      }
      if (!settled) pollTimer = setTimeout(pollOnce, 1000);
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
) {
  const onDoneRef = useRef(onDone);
  const onStreamRef = useRef(onStream);
  onDoneRef.current = onDone;
  onStreamRef.current = onStream;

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
      .catch(() => {
        // ignore abort
      });
    return () => ctrl.abort();
  }, [jobId]);
}

import { useEffect, useRef, useCallback } from 'react';
import { api, type JobRow } from './api';

// Poll job until terminal state; returns final job.
export function useJobPoll(jobId: string | null, onDone: (job: JobRow) => void) {
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  useEffect(() => {
    if (!jobId) return;
    let alive = true;
    const tick = async () => {
      try {
        const job = await api.get<JobRow>(`/api/jobs/${jobId}`);
        if (!alive) return;
        if (job.status === 'completed' || job.status === 'failed' || job.status === 'cancelled') {
          onDoneRef.current(job);
          return;
        }
      } catch { /* keep polling */ }
      if (alive) timer.current = setTimeout(tick, 1500);
    };
    tick();
    return () => { alive = false; clearTimeout(timer.current); };
  }, [jobId]);
}

// Simple SSE helper (unused for now — polling is more robust behind tunnels)
export function useJobStream(jobId: string | null, onChunk: (buf: string) => void) {
  const cb = useCallback(onChunk, [onChunk]);
  useEffect(() => {
    if (!jobId) return;
    const es = new EventSource(`/api/jobs/${jobId}/stream`);
    es.onmessage = (ev) => {
      if (ev.data === '__DONE__') { es.close(); return; }
      cb(ev.data === '' ? '' : JSON.parse(ev.data));
    };
    es.onerror = () => es.close();
    return () => es.close();
  }, [jobId, cb]);
}

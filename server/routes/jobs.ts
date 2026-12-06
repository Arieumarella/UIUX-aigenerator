import { Hono } from 'hono';
import type { Context } from 'hono';
import { getJob, cancelJob, bus } from '../services/jobRunner.js';
import { requireAuth } from '../middleware/auth.js';

export const jobsRoutes = new Hono();
jobsRoutes.use('*', requireAuth);

jobsRoutes.get('/:id', (c) => {
  const job = getJob(c.req.param('id'));
  if (!job) return c.json({ error: 'Not found' }, 404);
  return c.json({
    id: job.id, jobType: job.jobType, status: job.status, modelUsed: job.modelUsed,
    streamBuffer: job.streamBuffer, resultJson: job.resultJson, errorMessage: job.errorMessage,
    promptTokens: job.promptTokens, completionTokens: job.completionTokens,
  });
});

jobsRoutes.post('/:id/cancel', (c) => {
  const ok = cancelJob(c.req.param('id'));
  return c.json({ ok, status: ok ? 'cancelling' : 'not_running' });
});

// SSE stream with replay from DB buffer
jobsRoutes.get('/:id/stream', (c: Context) => {
  const id = c.req.param('id')!;
  const job = getJob(id);
  if (!job) return c.json({ error: 'Not found' }, 404);
  const stream = new ReadableStream({
    start(controller) {
      const enc = new TextEncoder();
      let closed = false;
      const send = (payload: string | null) => {
        if (closed) return;
        try { controller.enqueue(enc.encode(`data: ${payload === null ? '__DONE__' : JSON.stringify(payload)}\n\n`)); } catch { /* */ }
      };
      // replay stored buffer
      send(job.streamBuffer);
      if (job.status === 'completed' || job.status === 'failed' || job.status === 'cancelled') {
        send(null); closed = true; controller.close(); return;
      }
      const fn = (chunk: string | null) => {
        send(chunk);
        if (chunk === null) {
          bus.unsubscribe(id, fn);
          closed = true;
          try { controller.close(); } catch { /* */ }
        }
      };
      bus.subscribe(id, fn);
      const ping = setInterval(() => {
        if (!closed) { try { controller.enqueue(enc.encode(': ping\n\n')); } catch { /* */ } }
      }, 15000);
      c.req.raw.signal.addEventListener('abort', () => {
        closed = true; clearInterval(ping); bus.unsubscribe(id, fn);
        try { controller.close(); } catch { /* */ }
      });
    },
  });
  return new Response(stream, {
    headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', 'Connection': 'keep-alive' },
  });
});

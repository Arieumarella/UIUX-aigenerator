import { Hono } from 'hono';
import { getJob, getLiveBuffer, cancelJob, bus } from '../services/jobRunner.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
export const jobsRoutes = new Hono();
jobsRoutes.use('*', requireAuth);
jobsRoutes.get('/:id', (c) => {
    const job = getJob(c.req.param('id'));
    if (!job)
        return c.json({ error: 'Not found' }, 404);
    return c.json({
        id: job.id,
        jobType: job.jobType,
        status: job.status,
        modelUsed: job.modelUsed,
        streamBuffer: getLiveBuffer(job.id) ?? job.streamBuffer,
        resultJson: job.resultJson,
        errorMessage: job.errorMessage,
        promptTokens: job.promptTokens,
        completionTokens: job.completionTokens,
    });
});
jobsRoutes.post('/:id/cancel', requireRole('admin', 'editor'), (c) => {
    const ok = cancelJob(c.req.param('id'));
    return c.json({ ok, status: ok ? 'cancelling' : 'not_running' });
});
// SSE stream with structured frames (init / delta / done) & RAM live buffer replay
jobsRoutes.get('/:id/stream', (c) => {
    const id = c.req.param('id');
    const job = getJob(id);
    if (!job)
        return c.json({ error: 'Not found' }, 404);
    let cleanupStream = null;
    const stream = new ReadableStream({
        start(controller) {
            const enc = new TextEncoder();
            let closed = false;
            let ping = null;
            const onAbort = () => {
                if (cleanupStream)
                    cleanupStream();
                try {
                    controller.close();
                }
                catch {
                    /* */
                }
            };
            cleanupStream = () => {
                if (closed)
                    return;
                closed = true;
                if (ping) {
                    clearInterval(ping);
                    ping = null;
                }
                bus.unsubscribe(id, fn);
                c.req.raw.signal.removeEventListener('abort', onAbort);
            };
            const sendFrame = (frame) => {
                if (closed)
                    return;
                try {
                    controller.enqueue(enc.encode(`data: ${JSON.stringify(frame)}\n\n`));
                }
                catch {
                    /* */
                }
            };
            const fn = (chunk) => {
                if (chunk === null) {
                    sendFrame({ t: 'done' });
                    cleanupStream?.();
                    try {
                        controller.close();
                    }
                    catch {
                        /* */
                    }
                    return;
                }
                if (chunk !== '')
                    sendFrame({ t: 'delta', d: chunk });
            };
            const cur = getLiveBuffer(id) ?? job.streamBuffer;
            if (job.status === 'completed' || job.status === 'failed' || job.status === 'cancelled') {
                sendFrame({ t: 'init', d: cur });
                sendFrame({ t: 'done' });
                closed = true;
                try {
                    controller.close();
                }
                catch {
                    /* */
                }
                return;
            }
            if (c.req.raw.signal.aborted) {
                closed = true;
                try {
                    controller.close();
                }
                catch {
                    /* */
                }
                return;
            }
            ping = setInterval(() => {
                if (!closed) {
                    try {
                        controller.enqueue(enc.encode(': ping\n\n'));
                    }
                    catch {
                        /* */
                    }
                }
            }, 15000);
            bus.subscribe(id, fn);
            sendFrame({ t: 'init', d: cur });
            c.req.raw.signal.addEventListener('abort', onAbort, { once: true });
        },
        cancel() {
            cleanupStream?.();
        },
    });
    return new Response(stream, {
        headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', 'Connection': 'keep-alive' },
    });
});

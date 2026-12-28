import { Hono } from 'hono';
import { serveStatic } from '@hono/node-server/serve-static';
import fs from 'node:fs';
import path from 'node:path';
import { sqlite } from './db/index.js';
import { attachUser, rateLimit } from './middleware/auth.js';
import { skillsRoutes } from './routes/skills.js';
import { authRoutes } from './routes/auth.js';
import { settingsRoutes } from './routes/settings.js';
import { jobsRoutes } from './routes/jobs.js';
import { projectsRoutes } from './routes/projects.js';
import { shareRoutes } from './routes/share.js';
import { aiRoutes } from './routes/ai.js';
import { appRoutes } from './routes/app.js';
import { assetsRoutes } from './routes/assets.js';
import { usersRoutes } from './routes/users.js';
import { componentsRoutes } from './routes/components.js';
import { createMcpRoutes } from './mcp/httpRoute.js';
export function createApp(opts) {
    const app = new Hono();
    app.onError((err, c) => {
        console.error('[kanvasforge]', err);
        return c.json({ error: 'Internal Server Error' }, 500);
    });
    app.use('/api/*', attachUser);
    app.use('/api/*', async (c, next) => {
        await next();
        c.header('X-Content-Type-Options', 'nosniff');
        c.header('X-Frame-Options', 'SAMEORIGIN');
    });
    app.get('/api/health', (c) => {
        const counts = sqlite.prepare(`SELECT (SELECT COUNT(*) FROM projects) as projects,
              (SELECT COUNT(*) FROM screens) as screens,
              (SELECT COUNT(*) FROM skills WHERE is_enabled=1) as skills_enabled`).get();
        return c.json({ status: 'ok', version: '1.1.0', ...counts });
    });
    const clientErrorLimiter = rateLimit('client-error', { maxAttempts: 30 });
    app.post('/api/client-error', async (c) => {
        const blocked = clientErrorLimiter.check(c);
        if (blocked)
            return blocked;
        const cl = Number(c.req.header('content-length') || '0');
        if (Number.isFinite(cl) && cl > 8192)
            return c.json({ ok: false }, 413);
        const rawText = await c.req.text().catch(() => '');
        if (Buffer.byteLength(rawText, 'utf8') > 8192)
            return c.json({ ok: false }, 413);
        let raw = null;
        try {
            raw = rawText ? JSON.parse(rawText) : null;
        }
        catch {
            return c.json({ ok: true });
        }
        if (!raw || typeof raw !== 'object' || Array.isArray(raw))
            return c.json({ ok: true });
        clientErrorLimiter.fail(c);
        const body = raw;
        const clip = (v, n) => typeof v === 'string' ? v.replace(/[\r\n\x00-\x1f]/g, ' ').slice(0, n) : '';
        console.error('[client-error]', clip(body.url, 300), clip(body.message, 300), clip(body.stack, 1500));
        return c.json({ ok: true });
    });
    app.route('/api/auth', authRoutes);
    app.route('/api/settings', settingsRoutes);
    app.route('/api/skills', skillsRoutes);
    app.route('/api/jobs', jobsRoutes);
    app.route('/api/projects', projectsRoutes);
    app.route('/api/share', shareRoutes);
    app.route('/api/ai', aiRoutes);
    app.route('/api/app', appRoutes);
    app.route('/api/assets', assetsRoutes);
    app.route('/api/users', usersRoutes);
    app.route('/api/components', componentsRoutes);
    // Streamable HTTP MCP Server for Hermes Agent & MCP clients
    app.route('/mcp', createMcpRoutes(app.fetch));
    // Unknown API/MCP paths must return JSON 404, not the SPA index.html.
    app.all('/api', (c) => c.json({ error: 'Not found' }, 404));
    app.all('/api/*', (c) => c.json({ error: 'Not found' }, 404));
    app.all('/mcp/*', (c) => c.json({ error: 'Not found' }, 404));
    if (opts?.includeStatic !== false) {
        const DIST = process.env.KF_DIST_DIR || path.join(process.cwd(), 'dist');
        const indexPath = path.join(DIST, 'index.html');
        if (fs.existsSync(DIST) && fs.existsSync(indexPath)) {
            const indexHtml = fs.readFileSync(indexPath, 'utf-8');
            app.use('/*', serveStatic({ root: path.relative(process.cwd(), DIST) || '.' }));
            app.get('*', (c) => c.html(indexHtml));
        }
    }
    return app;
}

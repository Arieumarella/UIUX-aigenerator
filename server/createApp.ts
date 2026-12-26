import { Hono } from 'hono';
import { serveStatic } from '@hono/node-server/serve-static';
import fs from 'node:fs';
import path from 'node:path';
import { sqlite } from './db/index.js';
import { attachUser } from './middleware/auth.js';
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

export function createApp(opts?: { includeStatic?: boolean }) {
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
    const counts = sqlite.prepare(
      `SELECT (SELECT COUNT(*) FROM projects) as projects,
              (SELECT COUNT(*) FROM screens) as screens,
              (SELECT COUNT(*) FROM skills WHERE is_enabled=1) as skills_enabled`,
    ).get();
    return c.json({ status: 'ok', version: '1.1.0', ...(counts as Record<string, number>) });
  });

  app.post('/api/client-error', async (c) => {
    const raw = await c.req.json<unknown>().catch(() => null);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return c.json({ ok: true });
    const body = raw as Record<string, unknown>;
    const clip = (v: unknown, n: number) => (typeof v === 'string' ? v.slice(0, n) : '');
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
  app.all('/api/*', (c) => c.json({ error: 'Not found' }, 404));
  app.all('/mcp/*', (c) => c.json({ error: 'Not found' }, 404));

  if (opts?.includeStatic !== false) {
    const DIST = process.env.KF_DIST_DIR || path.join(process.cwd(), 'dist');
    if (fs.existsSync(DIST)) {
      app.use('/*', serveStatic({ root: path.relative(process.cwd(), DIST) }));
      app.get('*', (c) => c.html(fs.readFileSync(path.join(DIST, 'index.html'), 'utf-8')));
    }
  }

  return app;
}

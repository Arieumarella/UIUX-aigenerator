import { serve } from '@hono/node-server';
import { createApp } from './createApp.js';
import { seedDefaultSkills, recoverStuckJobs, cleanupOldExports, pruneOldJobs } from './services/bootstrap.js';

const app = createApp({ includeStatic: true });

seedDefaultSkills();
recoverStuckJobs();
cleanupOldExports();
pruneOldJobs(30);

const PORT = Number(process.env.PORT || 3000);
serve({ fetch: app.fetch, port: PORT }, (info) => {
  console.log(`KanvasForge v1.1.0 listening on http://localhost:${info.port}`);
});

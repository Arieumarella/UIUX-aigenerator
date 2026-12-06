import fs from 'node:fs';
import path from 'node:path';
import { inArray } from 'drizzle-orm';
import { db, nowMs } from '../db/index.js';
import { skills, aiJobs } from '../db/schema.js';
import { DEFAULT_SKILLS } from '../seeds/defaultSkills.js';

/** Idempotently insert all built-in core design skills so fresh installs have them immediately. */
export function seedDefaultSkills() {
  for (const s of DEFAULT_SKILLS) {
    db.insert(skills)
      .values({
        id: s.id,
        name: s.name,
        category: s.category || 'core',
        taskScopesJson: JSON.stringify(s.taskScopes),
        contextTagsJson: JSON.stringify(s.contextTags || ['always']),
        content: s.content,
        isEnabled: 1,
        isSystem: 1,
        sortOrder: s.sortOrder,
        updatedAt: nowMs(),
      })
      .onConflictDoNothing()
      .run();
  }
}

/** Mark any queued/running jobs left over from a previous crash/restart as failed. */
export function recoverStuckJobs() {
  db.update(aiJobs)
    .set({
      status: 'failed',
      errorMessage: 'Interrupted by server restart',
      updatedAt: nowMs(),
    })
    .where(inArray(aiJobs.status, ['queued', 'running']))
    .run();
}

/** Delete temporary code-export ZIP files older than `maxAgeMs` (default 24h). */
export function cleanupOldExports(maxAgeMs = 24 * 3600 * 1000) {
  const exportDir = process.env.KF_EXPORT_DIR || path.join(process.env.KF_DATA_DIR || '/data', 'exports');
  try {
    if (!fs.existsSync(exportDir)) return;
    const cutoff = Date.now() - maxAgeMs;
    for (const entry of fs.readdirSync(exportDir)) {
      if (!entry.endsWith('.zip')) continue;
      const fp = path.join(exportDir, entry);
      try {
        const stat = fs.statSync(fp);
        if (stat.isFile() && stat.mtimeMs < cutoff) {
          fs.unlinkSync(fp);
        }
      } catch {
        // ignore single-file errors
      }
    }
  } catch {
    // ignore cleanup directory errors
  }
}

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
        category: 'core',
        taskScopesJson: JSON.stringify(s.taskScopes),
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

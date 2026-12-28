import fs from 'node:fs';
import path from 'node:path';
import { inArray } from 'drizzle-orm';
import { db, sqlite, DB_PATH, nowMs } from '../db/index.js';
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
        if (!fs.existsSync(exportDir))
            return;
        const cutoff = Date.now() - maxAgeMs;
        for (const entry of fs.readdirSync(exportDir)) {
            if (!entry.endsWith('.zip'))
                continue;
            const fp = path.join(exportDir, entry);
            try {
                const stat = fs.statSync(fp);
                if (stat.isFile() && (maxAgeMs <= 0 || stat.mtimeMs <= cutoff)) {
                    fs.unlinkSync(fp);
                }
            }
            catch {
                // ignore single-file errors
            }
        }
    }
    catch {
        // ignore cleanup directory errors
    }
}
const PRUNABLE_JOBS_WHERE = `
  status IN ('completed', 'failed', 'cancelled')
  AND (
    (project_id IS NOT NULL AND project_id NOT IN (SELECT id FROM projects))
    OR (
      created_at < ?
      AND NOT (
        job_type = 'build_app'
        AND status = 'completed'
        AND project_id IS NOT NULL
        AND id = (
          SELECT j2.id FROM ai_jobs j2
          WHERE j2.project_id = ai_jobs.project_id
            AND j2.job_type = 'build_app'
            AND j2.status = 'completed'
          ORDER BY j2.created_at DESC, j2.rowid DESC
          LIMIT 1
        )
      )
    )
  )
`;
/** Prune finished AI jobs older than `keepDays` (always keeping each project's latest completed App Build) and shrink SQLite WAL. */
export function pruneOldJobs(keepDays = 30, options) {
    const days = Math.max(0, Math.min(3650, Number.isFinite(keepDays) ? keepDays : 30));
    const cutoff = nowMs() - days * 24 * 3600 * 1000;
    const jobRes = sqlite.prepare(`DELETE FROM ai_jobs WHERE ${PRUNABLE_JOBS_WHERE}`).run(cutoff);
    const sessRes = sqlite.prepare('DELETE FROM sessions WHERE expires_at < ?').run(nowMs());
    if (options?.clearAllExports) {
        cleanupOldExports(0);
    }
    let walCheckpointed = false;
    try {
        sqlite.pragma('wal_checkpoint(TRUNCATE)');
        walCheckpointed = true;
    }
    catch {
        // ignore checkpoint failure if locked
    }
    let vacuumed = false;
    if (options?.vacuum) {
        try {
            sqlite.exec('VACUUM');
            vacuumed = true;
        }
        catch {
            // ignore VACUUM failure if busy
        }
    }
    return {
        deletedJobs: jobRes.changes,
        deletedSessions: sessRes.changes,
        walCheckpointed,
        vacuumed,
    };
}
/** Return SQLite size, WAL size, export cache size, and row counts for STB monitoring. */
export function getDbMaintenanceStats(keepDays = 30) {
    const safeSize = (p) => {
        try {
            return fs.existsSync(p) ? fs.statSync(p).size : 0;
        }
        catch {
            return 0;
        }
    };
    const exportDir = process.env.KF_EXPORT_DIR || path.join(process.env.KF_DATA_DIR || '/data', 'exports');
    let exportZipCount = 0;
    let exportBytes = 0;
    try {
        if (fs.existsSync(exportDir)) {
            for (const entry of fs.readdirSync(exportDir)) {
                if (!entry.endsWith('.zip'))
                    continue;
                try {
                    const st = fs.statSync(path.join(exportDir, entry));
                    if (st.isFile()) {
                        exportZipCount += 1;
                        exportBytes += st.size;
                    }
                }
                catch {
                    // ignore file deleted concurrently
                }
            }
        }
    }
    catch {
        // ignore
    }
    const count = (sql, ...params) => sqlite.prepare(sql).get(...params)?.c || 0;
    const days = Math.max(0, Math.min(3650, Number.isFinite(keepDays) ? keepDays : 30));
    const cutoff = nowMs() - days * 24 * 3600 * 1000;
    return {
        dbBytes: safeSize(DB_PATH),
        walBytes: safeSize(`${DB_PATH}-wal`),
        exportZipCount,
        exportBytes,
        totalJobs: count('SELECT COUNT(*) as c FROM ai_jobs'),
        prunableJobs: count(`SELECT COUNT(*) as c FROM ai_jobs WHERE ${PRUNABLE_JOBS_WHERE}`, cutoff),
        expiredSessions: count('SELECT COUNT(*) as c FROM sessions WHERE expires_at < ?', nowMs()),
        projectsCount: count('SELECT COUNT(*) as c FROM projects'),
        screensCount: count('SELECT COUNT(*) as c FROM screens'),
        snapshotsCount: count('SELECT COUNT(*) as c FROM screen_snapshots'),
    };
}

import crypto from 'node:crypto';
import { asc, eq } from 'drizzle-orm';
import { db, nextSnapshotVersion, nowMs } from '../db/index.js';
import { projects, screens, screenSnapshots } from '../db/schema.js';
import { getRouterConfig } from './settingsService.js';
import { runChatWithContinue } from './jobRunner.js';
import { pickModelForJob } from './skillEngine.js';
import { sanitizeAiHtml } from './htmlDom.js';
const running = new Map();
export function getRetheme(projectId) {
    return running.get(projectId)?.state || null;
}
export function cancelRetheme(projectId) {
    const r = running.get(projectId);
    if (!r || r.state.status !== 'running')
        return false;
    r.ctrl.abort();
    return true;
}
const SYSTEM_PROMPT = `You are a senior UI designer restyling an existing HTML page. Apply a new design theme (colors, fonts, border radius, spacing, shadows, dark/light feel) to the page while:
- Keeping ALL content, copy, and information architecture unchanged.
- Keeping the DOM structure and all data-uid attributes, data-nav links, and data-shared-part attributes intact.
- Keeping Tailwind CSS utility class approach; swap the palette/typography classes to match the new theme.
- Keeping the page a complete standalone HTML fragment (body content only, no <html>/<head> wrappers).
Return ONLY the rewritten HTML — no explanations, no markdown fences.`;
export function startRetheme(projectId, instruction) {
    const existing = running.get(projectId);
    if (existing?.state.status === 'running')
        return existing.state;
    const project = db.select().from(projects).where(eq(projects.id, projectId)).get();
    if (!project)
        throw new Error('Project tidak ditemukan');
    const rows = db
        .select()
        .from(screens)
        .where(eq(screens.projectId, projectId))
        .orderBy(asc(screens.orderIndex))
        .all();
    const targets = rows.filter((s) => s.htmlContent?.trim());
    if (!targets.length)
        throw new Error('Tidak ada screen ber-desain untuk diterapkan tema baru');
    const state = {
        projectId,
        status: 'running',
        total: targets.length,
        completed: 0,
        failed: 0,
        currentTitle: 'Menyiapkan tema…',
        updatedAt: nowMs(),
    };
    const ctrl = new AbortController();
    running.set(projectId, { state, ctrl });
    queueMicrotask(async () => {
        try {
            const cfg = getRouterConfig();
            const latest = db.select().from(projects).where(eq(projects.id, projectId)).get() || project;
            let tokens = {};
            try {
                const parsed = JSON.parse(latest.designTokensJson || '{}');
                tokens = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
            }
            catch {
                tokens = {};
            }
            const themeBlock = [
                Object.keys(tokens).length ? `CSS custom properties:\n${Object.entries(tokens).map(([k, v]) => `${k}: ${v};`).join('\n')}` : '',
                instruction?.trim() ? `Additional direction: ${instruction.trim()}` : '',
            ]
                .filter(Boolean)
                .join('\n\n');
            const maxTokens = Math.max(12288, cfg.maxTokens);
            for (const s of targets) {
                if (ctrl.signal.aborted)
                    break;
                state.currentTitle = `${state.completed + 1}/${state.total}: ${s.title}`;
                state.updatedAt = nowMs();
                try {
                    const { clean } = await runChatWithContinue(cfg, {
                        model: pickModelForJob('chat_edit', cfg),
                        messages: [
                            { role: 'system', content: SYSTEM_PROMPT },
                            {
                                role: 'user',
                                content: `APPLY THIS THEME:\n${themeBlock || '(gunakan tema konsisten modern)'}\n\nCURRENT PAGE HTML:\n${s.htmlContent}`,
                            },
                        ],
                        maxTokens,
                        signal: ctrl.signal,
                    });
                    const html = sanitizeAiHtml(clean);
                    if (ctrl.signal.aborted)
                        break;
                    if (html.trim().length > 200) {
                        if (s.htmlContent.trim()) {
                            db.insert(screenSnapshots)
                                .values({
                                id: crypto.randomUUID(),
                                screenId: s.id,
                                versionNumber: nextSnapshotVersion(s.id),
                                label: 'before re-theme',
                                htmlContent: s.htmlContent,
                                statesJson: s.statesJson,
                                createdAt: nowMs(),
                            })
                                .run();
                        }
                        db.update(screens)
                            .set({ htmlContent: html, updatedAt: nowMs() })
                            .where(eq(screens.id, s.id))
                            .run();
                        state.completed++;
                    }
                    else {
                        state.failed++;
                        state.error = `Output HTML terlalu pendek untuk "${s.title}"`;
                    }
                }
                catch (err) {
                    if (ctrl.signal.aborted)
                        break;
                    state.failed++;
                    state.error = String(err?.message || err).slice(0, 300);
                }
                state.updatedAt = nowMs();
            }
            state.status = ctrl.signal.aborted ? 'cancelled' : 'completed';
            state.currentTitle = ctrl.signal.aborted
                ? 'Dibatalkan'
                : state.failed
                    ? `Selesai — ${state.completed}/${state.total} screen (gagal: ${state.failed})`
                    : `Selesai — ${state.completed}/${state.total} screen di-tema ulang`;
        }
        catch (err) {
            state.status = ctrl.signal.aborted ? 'cancelled' : 'failed';
            state.error = String(err?.message || err).slice(0, 500);
            state.currentTitle = state.status === 'cancelled' ? 'Dibatalkan' : 'Gagal';
        }
        finally {
            state.updatedAt = nowMs();
            if (running.get(projectId)?.ctrl === ctrl && state.status !== 'running') {
                const snapshot = { ...state };
                setTimeout(() => {
                    if (running.get(projectId)?.ctrl === ctrl && running.get(projectId)?.state.status === snapshot.status) {
                        running.delete(projectId);
                    }
                }, 5 * 60 * 1000).unref?.();
            }
        }
    });
    return state;
}

import crypto from 'node:crypto';
import { db, nowMs } from '../db/index.js';
import { aiJobs } from '../db/schema.js';
import { eq } from 'drizzle-orm';
import type { JobType } from '../../shared/types.js';
import { chatWithFallback, type ChatMessage } from './routerClient.js';

export interface JobPayload {
  messages: ChatMessage[];
  model: string;
  responseJson?: boolean;
  maxTokens?: number;
  [key: string]: unknown;
}

const controllers = new Map<string, AbortController>();

export function createJob(jobType: JobType, projectId?: string, screenId?: string, payload?: JobPayload): string {
  const id = crypto.randomUUID();
  db.insert(aiJobs).values({
    id, projectId: projectId || null, screenId: screenId || null, jobType,
    status: 'queued', streamBuffer: '', createdAt: nowMs(), updatedAt: nowMs(),
  }).run();
  queueMicrotask(() => runJob(id, jobType, projectId || undefined, screenId || undefined, payload));
  return id;
}

async function runJob(id: string, jobType: JobType, projectId?: string, screenId?: string, payload?: JobPayload) {
  const controller = new AbortController();
  controllers.set(id, controller);
  const appendBuffer = (chunk: string) => {
    const row = db.select({ b: aiJobs.streamBuffer }).from(aiJobs).where(eq(aiJobs.id, id)).get();
    db.update(aiJobs).set({ streamBuffer: (row?.b || '') + chunk, updatedAt: nowMs() }).where(eq(aiJobs.id, id)).run();
    bus.publish(id, chunk);
  };
  try {
    db.update(aiJobs).set({ status: 'running', updatedAt: nowMs() }).where(eq(aiJobs.id, id)).run();
    bus.publish(id, '');
    if (!payload?.messages?.length) throw new Error('Job payload missing messages');
    let result = await chatWithFallback(getCfg(), {
      model: payload.model,
      messages: payload.messages,
      responseJson: payload.responseJson,
      maxTokens: payload.maxTokens,
      signal: controller.signal,
      onDelta: appendBuffer,
    });

    // Long HTML pages get cut upstream. Continue from the exact cut point instead of
    // shipping half a page (max 3 passes).
    const truncated = (t: string) => !/[>}\]`"']\s*$/.test(t.trimEnd());
    for (let pass = 0; pass < 3; pass++) {
      const cut = result.finishReason === 'length' || truncated(result.content);
      if (!cut || payload.responseJson) break;
      const follow = await chatWithFallback(getCfg(), {
        messages: [
          ...payload.messages,
          { role: 'assistant', content: result.content },
          { role: 'user', content: 'LANJUTKAN HTML tepat dari karakter terakhir di atas. Jangan ulangi bagian sebelumnya, jangan buka blok kode, jangan tambah komentar pembuka.' },
        ],
        maxTokens: payload.maxTokens,
        model: payload.model,
        signal: controller.signal,
        onDelta: appendBuffer,
      });
      result = { ...result, content: result.content + follow.content, completionTokens: result.completionTokens + follow.completionTokens };
    }
    const clean = result.content
      .replace(/^```[a-zA-Z0-9]*[ \t]*\r?\n/, '')
      .replace(/\r?\n[ \t]*```\s*$/, '')
      .trim();
    db.update(aiJobs).set({
      status: 'completed', resultJson: clean, modelUsed: result.modelUsed,
      promptTokens: result.promptTokens, completionTokens: result.completionTokens, updatedAt: nowMs(),
    }).where(eq(aiJobs.id, id)).run();
    bus.publish(id, null);
  } catch (err) {
    const aborted = controller.signal.aborted;
    db.update(aiJobs).set({
      status: aborted ? 'cancelled' : 'failed',
      errorMessage: aborted ? 'Cancelled' : String((err as Error)?.message || err).slice(0, 1000),
      updatedAt: nowMs(),
    }).where(eq(aiJobs.id, id)).run();
    bus.publish(id, null);
  } finally {
    controllers.delete(id);
    bus.close(id);
  }
}

import { getRouterConfig } from './settingsService.js';
const getCfg = getRouterConfig;

export function cancelJob(id: string): boolean {
  const c = controllers.get(id);
  if (c) { c.abort(); return true; }
  return false;
}

export function getJob(id: string) {
  return db.select().from(aiJobs).where(eq(aiJobs.id, id)).get();
}

// ---- SSE bus ----
type Sub = (chunk: string | null) => void;
const subs = new Map<string, Set<Sub>>();
export const bus = {
  publish(jobId: string, chunk: string | null) {
    subs.get(jobId)?.forEach((fn) => { try { fn(chunk); } catch { /* */ } });
  },
  subscribe(jobId: string, fn: Sub) {
    if (!subs.has(jobId)) subs.set(jobId, new Set());
    subs.get(jobId)!.add(fn);
  },
  unsubscribe(jobId: string, fn: Sub) { subs.get(jobId)?.delete(fn); },
  close(jobId: string) { subs.delete(jobId); },
};

import crypto from 'node:crypto';
import { db, nowMs } from '../db/index.js';
import { aiJobs } from '../db/schema.js';
import { eq } from 'drizzle-orm';
import type { JobType, RouterConfig } from '../../shared/types.js';
import { chatWithFallback, type ChatMessage, type ChatResult } from './routerClient.js';
import { getRouterConfig } from './settingsService.js';
import { sanitizeAiHtml } from './htmlDom.js';

export interface JobPayload {
  messages: ChatMessage[];
  model: string;
  responseJson?: boolean;
  maxTokens?: number;
  [key: string]: unknown;
}

const controllers = new Map<string, AbortController>();

export async function runChatWithContinue(
  cfg: RouterConfig,
  opts: {
    model: string;
    messages: ChatMessage[];
    responseJson?: boolean;
    maxTokens?: number;
    signal?: AbortSignal;
    onDelta?: (chunk: string) => void;
  },
): Promise<{ clean: string; result: ChatResult }> {
  let result = await chatWithFallback(cfg, opts);

  const truncated = (t: string) => !/[>}\]`"']\s*$/.test(t.trimEnd());
  for (let pass = 0; pass < 3; pass++) {
    const cut = result.finishReason === 'length' || truncated(result.content);
    if (!cut || opts.responseJson) break;
    const follow = await chatWithFallback(cfg, {
      messages: [
        ...opts.messages,
        { role: 'assistant', content: result.content },
        {
          role: 'user',
          content:
            'LANJUTKAN HTML tepat dari karakter terakhir di atas. Jangan ulangi bagian sebelumnya, jangan buka blok kode, jangan tambah komentar pembuka.',
        },
      ],
      maxTokens: opts.maxTokens,
      model: opts.model,
      signal: opts.signal,
      onDelta: opts.onDelta,
    });
    result = {
      ...result,
      content: result.content + follow.content,
      completionTokens: result.completionTokens + follow.completionTokens,
      finishReason: follow.finishReason,
    };
  }

  const clean = result.content
    .replace(/^```[a-zA-Z0-9]*[ \t]*\r?\n/, '')
    .replace(/\r?\n[ \t]*```\s*$/, '')
    .trim();

  return { clean, result };
}

export function createJob(jobType: JobType, projectId?: string, screenId?: string, payload?: JobPayload): string {
  const id = crypto.randomUUID();
  db.insert(aiJobs)
    .values({
      id,
      projectId: projectId || null,
      screenId: screenId || null,
      jobType,
      status: 'queued',
      streamBuffer: '',
      createdAt: nowMs(),
      updatedAt: nowMs(),
    })
    .run();
  queueMicrotask(() => runJob(id, payload));
  return id;
}

async function runJob(id: string, payload?: JobPayload) {
  const controller = new AbortController();
  controllers.set(id, controller);
  const appendBuffer = (chunk: string) => {
    const row = db.select({ b: aiJobs.streamBuffer }).from(aiJobs).where(eq(aiJobs.id, id)).get();
    db.update(aiJobs)
      .set({ streamBuffer: (row?.b || '') + chunk, updatedAt: nowMs() })
      .where(eq(aiJobs.id, id))
      .run();
    bus.publish(id, chunk);
  };
  try {
    db.update(aiJobs).set({ status: 'running', updatedAt: nowMs() }).where(eq(aiJobs.id, id)).run();
    bus.publish(id, '');
    if (!payload?.messages?.length) throw new Error('Job payload missing messages');
    const { clean, result } = await runChatWithContinue(getRouterConfig(), {
      model: payload.model,
      messages: payload.messages,
      responseJson: payload.responseJson,
      maxTokens: payload.maxTokens,
      signal: controller.signal,
      onDelta: appendBuffer,
    });
    const finalOutput = payload.responseJson ? clean : sanitizeAiHtml(clean);
    db.update(aiJobs)
      .set({
        status: 'completed',
        resultJson: finalOutput,
        modelUsed: result.modelUsed,
        promptTokens: result.promptTokens,
        completionTokens: result.completionTokens,
        updatedAt: nowMs(),
      })
      .where(eq(aiJobs.id, id))
      .run();
    bus.publish(id, null);
  } catch (err) {
    const aborted = controller.signal.aborted;
    db.update(aiJobs)
      .set({
        status: aborted ? 'cancelled' : 'failed',
        errorMessage: aborted ? 'Cancelled' : String((err as Error)?.message || err).slice(0, 1000),
        updatedAt: nowMs(),
      })
      .where(eq(aiJobs.id, id))
      .run();
    bus.publish(id, null);
  } finally {
    controllers.delete(id);
    bus.close(id);
  }
}

export function cancelJob(id: string): boolean {
  const c = controllers.get(id);
  if (c) {
    c.abort();
    return true;
  }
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
    subs.get(jobId)?.forEach((fn) => {
      try {
        fn(chunk);
      } catch {
        /* */
      }
    });
  },
  subscribe(jobId: string, fn: Sub) {
    if (!subs.has(jobId)) subs.set(jobId, new Set());
    subs.get(jobId)!.add(fn);
  },
  unsubscribe(jobId: string, fn: Sub) {
    subs.get(jobId)?.delete(fn);
  },
  close(jobId: string) {
    subs.delete(jobId);
  },
};

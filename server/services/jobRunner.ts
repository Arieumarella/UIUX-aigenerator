import crypto from 'node:crypto';
import { db, nowMs } from '../db/index.js';
import { aiJobs } from '../db/schema.js';
import { eq } from 'drizzle-orm';
import type { JobType, RouterConfig } from '../../shared/types.js';
import { chatWithFallback, PartialStreamError, type ChatMessage, type ChatResult } from './routerClient.js';
import { getRouterConfig } from './settingsService.js';
import { sanitizeAiHtml } from './htmlDom.js';
import { extractJson } from './aiPrompts.js';

export interface JobPayload {
  messages: ChatMessage[];
  model: string;
  responseJson?: boolean;
  maxTokens?: number;
  [key: string]: unknown;
}

const controllers = new Map<string, AbortController>();
const liveBuffers = new Map<string, string>();

export function getLiveBuffer(id: string): string | undefined {
  return liveBuffers.get(id);
}

function isIncompleteJson(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;
  if (!/^[\[{`]/.test(trimmed)) return false;
  try {
    extractJson<unknown>(trimmed);
    return false;
  } catch {
    return true;
  }
}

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
  let result: ChatResult;
  let recoveredFromDrop = false;
  try {
    result = await chatWithFallback(cfg, opts);
  } catch (err) {
    if (err instanceof PartialStreamError) {
      result = err.partial;
      recoveredFromDrop = true;
    } else {
      throw err;
    }
  }

  const truncatedHtml = (t: string) => !/[>}\]`"']\s*$/.test(t.trimEnd());
  const maxPasses = opts.responseJson ? 4 : 3;
  for (let pass = 0; pass < maxPasses; pass++) {
    const cut = opts.responseJson
      ? result.finishReason === 'length' || recoveredFromDrop || isIncompleteJson(result.content)
      : result.finishReason === 'length' ||
        recoveredFromDrop ||
        (!result.finishReason && truncatedHtml(result.content));
    if (!cut) break;
    // Avoid wasting a continuation call if a recovered partial JSON is already complete & valid.
    if (opts.responseJson && recoveredFromDrop && !isIncompleteJson(result.content)) break;
    recoveredFromDrop = false;
    const followInstruction = opts.responseJson
      ? 'LANJUTKAN JSON tepat dari karakter terakhir di atas agar menjadi JSON valid utuh. Jangan ulangi bagian sebelumnya, jangan buka blok kode, jangan tambah komentar.'
      : 'LANJUTKAN HTML tepat dari karakter terakhir di atas. Jangan ulangi bagian sebelumnya, jangan buka blok kode, jangan tambah komentar pembuka.';
    let follow: ChatResult;
    try {
      follow = await chatWithFallback(cfg, {
        messages: [
          ...opts.messages,
          { role: 'assistant', content: result.content },
          { role: 'user', content: followInstruction },
        ],
        maxTokens: opts.maxTokens,
        model: result.modelUsed || opts.model,
        responseJson: false,
        signal: opts.signal,
        onDelta: opts.onDelta,
      });
    } catch (err) {
      if (err instanceof PartialStreamError) {
        follow = err.partial;
        recoveredFromDrop = true;
      } else {
        // If we already recovered valid JSON/HTML before a failed continuation, stop cleanly.
        if (opts.responseJson && !isIncompleteJson(result.content)) break;
        throw err;
      }
    }
    result = {
      ...result,
      content: result.content + follow.content,
      promptTokens: result.promptTokens + follow.promptTokens,
      completionTokens: result.completionTokens + follow.completionTokens,
      finishReason: follow.finishReason,
    };
  }

  // Trim first: leading whitespace/newline before a code fence would otherwise leave the fence in place.
  const clean = result.content
    .trim()
    .replace(/^```[a-zA-Z0-9]*[ \t]*\r?\n/, '')
    .replace(/\r?\n[ \t]*```\s*$/, '')
    .replace(/^```[a-zA-Z0-9]*[ \t]*\r?\n?/, '')
    .replace(/\r?\n?[ \t]*```\s*$/, '')
    .trim();

  return { clean, result };
}

export function createJob(jobType: JobType, projectId?: string, screenId?: string, payload?: JobPayload): string {
  const id = crypto.randomUUID();
  const controller = new AbortController();
  controllers.set(id, controller);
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
  queueMicrotask(() => {
    runJob(id, controller, payload).catch((err) => {
      console.error('[jobRunner] unhandled failure:', id, err);
    });
  });
  return id;
}

async function runJob(id: string, controller: AbortController, payload?: JobPayload) {
  let memBuf = '';
  let lastFlush = 0;
  liveBuffers.set(id, '');
  const appendBuffer = (chunk: string) => {
    memBuf += chunk;
    liveBuffers.set(id, memBuf);
    bus.publish(id, chunk);
    const now = Date.now();
    if (now - lastFlush >= 2500) {
      lastFlush = now;
      try {
        db.update(aiJobs)
          .set({ streamBuffer: memBuf, updatedAt: nowMs() })
          .where(eq(aiJobs.id, id))
          .run();
      } catch {
        /* best-effort checkpoint */
      }
    }
  };
  try {
    if (controller.signal.aborted) {
      db.update(aiJobs)
        .set({ status: 'cancelled', errorMessage: 'Cancelled', updatedAt: nowMs() })
        .where(eq(aiJobs.id, id))
        .run();
      bus.publish(id, null);
      return;
    }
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
        streamBuffer: memBuf,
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
    try {
      db.update(aiJobs)
        .set({
          status: aborted ? 'cancelled' : 'failed',
          streamBuffer: memBuf,
          errorMessage: aborted ? 'Cancelled' : String((err as Error)?.message || err).slice(0, 1000),
          updatedAt: nowMs(),
        })
        .where(eq(aiJobs.id, id))
        .run();
    } catch (dbErr) {
      console.error('[jobRunner] failed to persist terminal job state:', id, dbErr);
    }
    bus.publish(id, null);
  } finally {
    liveBuffers.delete(id);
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
    const set = subs.get(jobId);
    if (!set) return;
    set.delete(fn);
    if (set.size === 0) subs.delete(jobId);
  },
  close(jobId: string) {
    subs.delete(jobId);
  },
};

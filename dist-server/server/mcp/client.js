import { INTERNAL_ACTOR_HEADER, INTERNAL_LOOPBACK_HEADER } from '../middleware/auth.js';
const DEFAULT_TIMEOUT_MS = 180_000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function parseErrorMessage(res) {
    const txt = await res.text().catch(() => '');
    try {
        const parsed = JSON.parse(txt);
        return parsed.error || parsed.message || `HTTP ${res.status}`;
    }
    catch {
        return txt || `HTTP ${res.status}`;
    }
}
async function pollUntil(label, fetcher, isDone, timeoutMs = DEFAULT_TIMEOUT_MS, intervalMs = 900) {
    const deadline = Date.now() + Math.max(2_000, timeoutMs);
    while (Date.now() < deadline) {
        const val = await fetcher();
        if (isDone(val))
            return val;
        await sleep(intervalMs);
    }
    throw new Error(`Timeout menunggu ${label} (${Math.round(timeoutMs / 1000)}s)`);
}
function attachPollers(baseUrl, request) {
    return {
        baseUrl,
        request,
        waitForAiJob(jobId, timeoutMs = DEFAULT_TIMEOUT_MS) {
            return pollUntil(`AI job ${jobId}`, () => request('GET', `/api/jobs/${encodeURIComponent(jobId)}`), (j) => j.status === 'completed' || j.status === 'failed' || j.status === 'cancelled', timeoutMs);
        },
        waitForAppBuild(projectId, timeoutMs = 240_000) {
            return pollUntil(`App build ${projectId}`, () => request('GET', `/api/app/${encodeURIComponent(projectId)}`), (res) => res.state != null &&
                (res.state.status === 'completed' || res.state.status === 'failed' || res.state.status === 'cancelled'), timeoutMs, 1100);
        },
        waitForBatch(projectId, timeoutMs = 240_000) {
            return pollUntil(`Batch design ${projectId}`, () => request('GET', `/api/ai/batch/${encodeURIComponent(projectId)}`), (b) => b.status === 'completed' || b.status === 'failed' || b.status === 'cancelled' || b.status === 'idle', timeoutMs, 1100);
        },
    };
}
/** In-process loopback client executing directly against Hono's `app.fetch`. */
export function createLoopbackApiClient(appFetch, internalSecret, publicBaseUrl = '', actorUserId) {
    const request = async (method, routePath, body) => {
        const headers = {
            [INTERNAL_LOOPBACK_HEADER]: internalSecret,
            ...(actorUserId ? { [INTERNAL_ACTOR_HEADER]: actorUserId } : {}),
        };
        const init = { method: method.toUpperCase(), headers };
        if (body !== undefined && method.toUpperCase() !== 'GET') {
            headers['Content-Type'] = 'application/json';
            init.body = JSON.stringify(body);
        }
        const res = await appFetch(new Request(`http://127.0.0.1${routePath}`, init));
        if (!res.ok) {
            throw new Error(await parseErrorMessage(res));
        }
        const ct = res.headers.get('content-type') || '';
        if (ct.includes('application/json')) {
            return (await res.json());
        }
        return (await res.text());
    };
    return attachPollers(publicBaseUrl.replace(/\/+$/, ''), request);
}
/** HTTP client talking to a running Kodingin server (used by stdio MCP transport). */
export function createHttpApiClient(opts) {
    const cleanBase = opts.baseUrl.replace(/\/+$/, '');
    let cookieHeader = '';
    let loginPromise = null;
    const ensureSession = async () => {
        if (opts.mcpToken || cookieHeader)
            return;
        if (loginPromise)
            return loginPromise;
        if (!opts.username || !opts.password) {
            throw new Error('Set KF_MCP_TOKEN (disarankan) atau KF_USERNAME + KF_PASSWORD untuk mengakses server Kodingin.');
        }
        loginPromise = (async () => {
            try {
                const loginRes = await fetch(`${cleanBase}/api/auth/login`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ username: opts.username, password: opts.password }),
                    signal: AbortSignal.timeout(15_000),
                });
                if (!loginRes.ok) {
                    throw new Error(`Login Kodingin gagal: ${await parseErrorMessage(loginRes)}`);
                }
                const rawCookie = loginRes.headers.get('set-cookie');
                if (rawCookie)
                    cookieHeader = rawCookie.split(';')[0];
            }
            finally {
                loginPromise = null;
            }
        })();
        return loginPromise;
    };
    const request = async (method, routePath, body) => {
        await ensureSession();
        const headers = {};
        if (opts.mcpToken)
            headers['Authorization'] = `Bearer ${opts.mcpToken}`;
        else if (cookieHeader)
            headers['Cookie'] = cookieHeader;
        const init = { method: method.toUpperCase(), headers, signal: AbortSignal.timeout(30_000) };
        if (body !== undefined && method.toUpperCase() !== 'GET') {
            headers['Content-Type'] = 'application/json';
            init.body = JSON.stringify(body);
        }
        let res = await fetch(`${cleanBase}${routePath}`, init);
        // Retry login once if session cookie expired
        if (res.status === 401 && !opts.mcpToken && opts.username && opts.password) {
            cookieHeader = '';
            await ensureSession();
            if (cookieHeader)
                headers['Cookie'] = cookieHeader;
            res = await fetch(`${cleanBase}${routePath}`, { ...init, signal: AbortSignal.timeout(30_000) });
        }
        if (!res.ok) {
            throw new Error(await parseErrorMessage(res));
        }
        const ct = res.headers.get('content-type') || '';
        if (ct.includes('application/json')) {
            return (await res.json());
        }
        return (await res.text());
    };
    return attachPollers(cleanBase, request);
}

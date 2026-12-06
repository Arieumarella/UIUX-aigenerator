// Typed fetch client
export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    headers: init?.body && !(init.body instanceof FormData) ? { 'Content-Type': 'application/json' } : undefined,
    ...init,
    body: init?.body instanceof FormData || typeof init?.body === 'string' ? init.body : init?.body ? JSON.stringify(init.body) as BodyInit : undefined,
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : {};
  if (res.status === 401 && !path.startsWith('/api/auth/')) {
    // session gone (different device/browser or expired) — back to login instead of a white page
    if (location.pathname !== '/') location.replace('/');
  }
  if (!res.ok) throw new ApiError(res.status, (data as any).error || res.statusText);
  return data as T;
}

export const api = {
  get: <T>(path: string) => request<T>(path),
  post: <T>(path: string, body?: unknown) => request<T>(path, { method: 'POST', body: body as BodyInit }),
  put: <T>(path: string, body?: unknown) => request<T>(path, { method: 'PUT', body: body as BodyInit }),
  del: <T>(path: string) => request<T>(path, { method: 'DELETE' }),
  upload: <T>(path: string, form: FormData) => request<T>(path, { method: 'POST', body: form }),
};

export interface AuthStatus { initialized: boolean; user: { username: string; role: string } | null }
export interface ProjectRow {
  id: string; name: string; description: string | null; platform: string;
  targetStack: string; stylePreset: string; createdAt: number; updatedAt: number;
}
export interface ProjectFull extends ProjectRow {
  prdMarkdown: string; designTokensJson: string; sitemapJson: string;
  projectDnaHtml: string; disabledSkillIdsJson: string;
}
export interface ScreenRow {
  id: string; projectId: string; slug: string; title: string; description: string | null;
  orderIndex: number; htmlContent: string; statesJson: string; isDnaSource: number;
  lintReportJson: string; createdAt: number; updatedAt: number;
}
export interface CommentRow {
  id: string; projectId: string; screenId: string; targetUid: string; elementTag: string | null;
  elementSnippet: string | null; pinXPct: number; pinYPct: number; authorName: string;
  instruction: string; attachedAssetIdsJson: string; applyGlobally: number; status: string; createdAt: number;
}
export interface AssetRow {
  id: string; projectId: string; filename: string; originalName: string; label: string;
  usageNote: string; mimeType: string; assetType: string; sizeBytes: number; createdAt: number;
  url?: string;
}
export interface SkillRow {
  id: string; name: string; category: string; taskScopes: string[]; content: string;
  isEnabled: number; isSystem: number; sortOrder: number; updatedAt: number;
}
export interface RouterConfigRow {
  baseUrl: string; apiKey: string; hasApiKey: boolean;
  architectModel: string; designerModel: string; patcherModel: string;
  compilerModel: string; fallbackModel: string; maxTokens: number; temperature: number;
}
export interface JobRow {
  id: string; jobType: string; status: 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';
  modelUsed: string | null; streamBuffer: string; resultJson: string | null;
  errorMessage: string | null; promptTokens: number; completionTokens: number;
}
export interface ShareLinkRow { id: string; projectId: string; token: string; hasPin: boolean; allowComments: number; isActive: number; createdAt: number }

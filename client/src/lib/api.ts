import type { AppPresetId, AppSpec, FullstackStackConfig, ProjectType, UserRole } from '../../../shared/types';

// Typed fetch client
export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const needsJsonHeader = Boolean(init?.body && !(init.body instanceof FormData));
  const mergedHeaders = new Headers(init?.headers);
  if (needsJsonHeader && !mergedHeaders.has('Content-Type')) {
    mergedHeaders.set('Content-Type', 'application/json');
  }
  const res = await fetch(path, {
    ...init,
    headers: mergedHeaders,
    body:
      init?.body instanceof FormData || typeof init?.body === 'string'
        ? init.body
        : init?.body
          ? (JSON.stringify(init.body) as BodyInit)
          : undefined,
  });
  const text = await res.text();
  let data: unknown = {};
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { error: text.slice(0, 200) };
    }
  }
  const isPublicShare = path.startsWith('/api/share/') && !path.startsWith('/api/share/admin/');
  if (res.status === 401 && !path.startsWith('/api/auth/') && !isPublicShare) {
    if (location.pathname !== '/') location.replace('/');
  }
  if (!res.ok) throw new ApiError(res.status, (data as { error?: string }).error || res.statusText);
  return data as T;
}

export const api = {
  get: <T>(path: string, init?: RequestInit) => request<T>(path, init),
  post: <T>(path: string, body?: unknown, init?: RequestInit) =>
    request<T>(path, { ...init, method: 'POST', body: body as BodyInit }),
  put: <T>(path: string, body?: unknown) => request<T>(path, { method: 'PUT', body: body as BodyInit }),
  del: <T>(path: string) => request<T>(path, { method: 'DELETE' }),
  upload: <T>(path: string, form: FormData) => request<T>(path, { method: 'POST', body: form }),
};

export interface AuthStatus {
  initialized: boolean;
  user: { username: string; role: UserRole } | null;
}
export interface ProjectRow {
  id: string;
  name: string;
  description: string | null;
  platform: string;
  targetStack: string;
  stylePreset: string;
  projectType?: ProjectType;
  appStackPreset?: AppPresetId;
  appConfigJson?: string;
  createdAt: number;
  updatedAt: number;
}
export interface ProjectFull extends ProjectRow {
  prdMarkdown: string;
  designTokensJson: string;
  sitemapJson: string;
  sharedLayout: string;
  projectDnaHtml: string;
  disabledSkillIdsJson: string;
  appConfigJson?: string;
  appSpecJson?: string;
}
export interface ScreenRow {
  id: string;
  projectId: string;
  slug: string;
  title: string;
  description: string | null;
  orderIndex: number;
  htmlContent: string;
  statesJson: string;
  isDnaSource: number;
  lintReportJson: string;
  createdAt: number;
  updatedAt: number;
}
export interface CommentRow {
  id: string;
  projectId: string;
  screenId: string;
  targetUid: string;
  elementTag: string | null;
  elementSnippet: string | null;
  pinXPct: number;
  pinYPct: number;
  authorName: string;
  instruction: string;
  attachedAssetIdsJson: string;
  applyGlobally: number;
  status: string;
  createdAt: number;
}
export interface AssetRow {
  id: string;
  projectId: string;
  filename: string;
  originalName: string;
  label: string;
  usageNote: string;
  mimeType: string;
  assetType: string;
  sizeBytes: number;
  createdAt: number;
  url?: string;
}
export interface SkillRow {
  id: string;
  name: string;
  category: string;
  taskScopes: string[];
  contextTags: string[];
  content: string;
  isEnabled: number;
  isSystem: number;
  sortOrder: number;
  updatedAt: number;
}
export interface RouterConfigRow {
  baseUrl: string;
  apiKey: string;
  hasApiKey: boolean;
  architectModel: string;
  designerModel: string;
  patcherModel: string;
  compilerModel: string;
  fallbackModel: string;
  visionModel?: string;
  maxTokens: number;
  temperature: number;
}
export interface JobRow {
  id: string;
  projectId?: string | null;
  screenId?: string | null;
  jobType: string;
  status: 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';
  modelUsed: string | null;
  streamBuffer: string;
  resultJson: string | null;
  errorMessage: string | null;
  promptTokens: number;
  completionTokens: number;
}
export interface ShareLinkRow {
  id: string;
  projectId: string;
  token: string;
  hasPin: boolean;
  allowComments: number;
  isActive: number;
  createdAt: number;
}
export interface ScreenMessageRow {
  id: string;
  projectId: string;
  screenId: string;
  role: 'user' | 'assistant';
  content: string;
  jobId: string | null;
  createdAt: number;
}
export interface BatchStateRow {
  projectId: string;
  status: 'idle' | 'running' | 'completed' | 'failed' | 'cancelled';
  phase: 'plan' | 'design' | 'done';
  total: number;
  completed: number;
  currentTitle: string;
  error?: string;
  steps: { slug: string; title: string; status: 'pending' | 'running' | 'done' | 'failed'; error?: string }[];
  updatedAt: number;
}
export interface SnapshotRow {
  id: string;
  screenId: string;
  versionNumber: number;
  label: string;
  htmlContent: string;
  statesJson: string;
  createdAt: number;
}
export interface TeamUserRow {
  id: string;
  username: string;
  role: UserRole;
  createdAt: number;
}
export interface ComponentItemRow {
  id: string;
  projectId: string | null;
  name: string;
  category: string;
  htmlContent: string;
  createdBy: string;
  createdAt: number;
}
export interface PricingConfig {
  default: { inputPer1M: number; outputPer1M: number };
  models: Record<string, { inputPer1M: number; outputPer1M: number }>;
}
export interface UsageAnalyticsResponse {
  byModel: {
    model: string | null;
    jobs: number;
    promptTokens: number;
    completionTokens: number;
    estimatedCostUsd: number;
  }[];
  byProject: {
    projectId: string;
    projectName: string;
    jobs: number;
    promptTokens: number;
    completionTokens: number;
    estimatedCostUsd: number;
  }[];
  totals: {
    jobs: number;
    promptTokens: number;
    completionTokens: number;
    estimatedCostUsd: number;
  };
  pricing: PricingConfig;
}
export interface DesignTokensExportResponse {
  projectName: string;
  summary: {
    colors: { name: string; value: string; source: string }[];
    radii: { name: string; value: string }[];
    fonts: string[];
  };
  files: {
    css: string;
    tailwindV4: string;
    tailwindV3: string;
    w3cJson: string;
  };
}

export interface AppPresetRow {
  id: string;
  name: string;
  frontend: string;
  backend: string;
  database: string;
  orm: string;
  auth: string;
}

export interface AppBuildStepRow {
  key: 'db' | 'api' | 'client' | 'infra';
  title: string;
  status: 'pending' | 'running' | 'done' | 'failed';
  fileCount: number;
  error?: string;
}

export interface AppBuildStateRow {
  projectId: string;
  presetId: string;
  status: 'running' | 'completed' | 'failed' | 'cancelled';
  currentStep: string;
  steps: AppBuildStepRow[];
  fileCount: number;
  conflicts: string[];
  warnings: string[];
  jobId?: string;
  builderVersion?: number;
  error?: string;
  updatedAt: number;
}

export interface AppStateResponse {
  projectId: string;
  projectType?: ProjectType;
  presetId: string;
  appConfig?: FullstackStackConfig | null;
  spec: AppSpec | null;
  state: AppBuildStateRow | null;
}

export interface AppFilesResponse {
  jobId: string | null;
  preset: string;
  files: { path: string; content: string }[];
  conflicts: string[];
  warnings: string[];
}

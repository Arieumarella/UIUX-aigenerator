// KanvasForge shared types
export type Platform = 'web' | 'mobile' | 'desktop' | 'responsive';
export type TargetStack = 'html' | 'react' | 'vue' | 'svelte';
export type TaskScope = 'generate' | 'patch' | 'autofix' | 'compile';
export type UserRole = 'admin' | 'editor' | 'viewer';
export type JobType =
  | 'prd_questions' | 'prd_generate' | 'extract_plan' | 'generate_screen'
  | 'generate_state' | 'apply_comments' | 'autofix' | 'compile_code' | 'chat_edit'
  | 'generate_variations';
export type JobStatus = 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';
export type AssetType = 'brand_logo' | 'content_image' | 'icon_svg' | 'background' | 'design_reference' | 'other_static';

export interface RouterConfig {
  baseUrl: string;
  apiKey: string;
  architectModel: string;
  designerModel: string;
  patcherModel: string;
  compilerModel: string;
  fallbackModel: string;
  maxTokens: number;
  temperature: number;
}

export interface ScreenPlanItem {
  slug: string;
  title: string;
  description?: string;
  priority?: number;
}

export interface PatchOp {
  target_uid: string;
  action: 'replace_outer_html';
  html: string;
  summary: string;
}

export interface CompiledFile {
  path: string;
  content: string;
}

export interface AssetManifestItem {
  id: string;
  url: string;
  label: string;
  asset_type: AssetType;
  usage_note: string;
}

export interface LintIssue {
  kind: 'overflow' | 'broken-image' | 'missing-uid' | 'contrast' | 'runtime';
  message: string;
  target_uid?: string;
  extra?: string;
}

// Canvas Bridge protocol (iframe <-> parent)
export type BridgeToHost =
  | { type: 'KF_NAVIGATE'; slug: string }
  | { type: 'KF_PIN_ELEMENT'; uid: string; tag: string; snippet: string; xPct: number; yPct: number }
  | { type: 'KF_SELECT_ELEMENT'; uid: string; tag: string; snippet: string }
  | { type: 'KF_DIRECT_EDIT_COMMIT'; uid: string; updates: { text?: string; classes?: string; style?: Record<string, string>; src?: string; alt?: string; nav?: string } }
  | { type: 'KF_INLINE_TEXT_COMMIT'; uid: string; outerHtml: string }
  | { type: 'KF_RUNTIME_ERROR'; message: string; line?: number }
  | { type: 'KF_LINT_RESULT'; issues: LintIssue[] }
  | { type: 'KF_NAV_LINKS'; slugs: string[] }
  | { type: 'KF_READY' };

export type HostToBridge =
  | { type: 'KF_SET_MODE'; mode: 'preview' | 'annotate' | 'direct-edit' }
  | { type: 'KF_SET_READONLY'; readOnly: boolean }
  | { type: 'KF_UPDATE_TOKENS'; cssVars: Record<string, string>; darkMode: boolean }
  | { type: 'KF_HIGHLIGHT_UID'; uid: string | null }
  | { type: 'KF_RUN_LINT' };

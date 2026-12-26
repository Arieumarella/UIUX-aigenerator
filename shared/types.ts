// Kodingin shared types
export type Platform = 'web' | 'mobile' | 'desktop' | 'responsive';
export type TargetStack = 'html' | 'react' | 'vue' | 'svelte';
export type ProjectType = 'uiux' | 'fullstack';
export type TaskScope = 'generate' | 'patch' | 'autofix' | 'compile' | 'spec' | 'db' | 'api' | 'client' | 'infra';
export type SkillContextTag =
  | 'always'
  | 'dashboard'
  | 'landing'
  | 'mobile'
  | 'forms'
  | `stack:${string}`;
export type UserRole = 'admin' | 'editor' | 'viewer';
export type JobType =
  | 'prd_questions' | 'prd_generate' | 'extract_plan' | 'plan_screens' | 'generate_screen'
  | 'generate_state' | 'apply_comments' | 'autofix' | 'compile_code' | 'chat_edit'
  | 'generate_variations' | 'vision_to_ui'
  | 'extract_app_spec' | 'gen_app_db' | 'gen_app_api' | 'gen_app_client' | 'gen_app_infra'
  | 'build_app';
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
  visionModel?: string;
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

export interface BoxSides {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface InspectElementInfo {
  uid: string;
  tag: string;
  id: string;
  classes: string;
  outerHtml: string;
  textPreview: string;
  nav: string;
  sharedPart: string;
  rect: { width: number; height: number; top: number; left: number };
  box: { margin: BoxSides; padding: BoxSides; border: BoxSides };
  typography: {
    fontFamily: string;
    fontSize: string;
    fontWeight: string;
    lineHeight: string;
    letterSpacing: string;
    color: string;
    colorHex: string;
    textAlign: string;
  };
  styles: {
    display: string;
    position: string;
    flexDirection: string;
    justifyContent: string;
    alignItems: string;
    gap: string;
    backgroundColor: string;
    backgroundHex: string;
    borderRadius: string;
    border: string;
    boxShadow: string;
    opacity: string;
  };
  cssSnippet: string;
}

// Canvas Bridge protocol (iframe <-> parent)
export type BridgeToHost =
  | { type: 'KF_NAVIGATE'; slug: string }
  | { type: 'KF_PIN_ELEMENT'; uid: string; tag: string; snippet: string; xPct: number; yPct: number }
  | { type: 'KF_SELECT_ELEMENT'; uid: string; tag: string; snippet: string }
  | { type: 'KF_INSPECT_ELEMENT'; info: InspectElementInfo }
  | { type: 'KF_DIRECT_EDIT_COMMIT'; uid: string; updates: { text?: string; classes?: string; style?: Record<string, string>; src?: string; alt?: string; nav?: string } }
  | { type: 'KF_INLINE_TEXT_COMMIT'; uid: string; outerHtml: string }
  | { type: 'KF_RUNTIME_ERROR'; message: string; line?: number }
  | { type: 'KF_LINT_RESULT'; issues: LintIssue[] }
  | { type: 'KF_NAV_LINKS'; slugs: string[] }
  | { type: 'KF_READY' }
  | { type: 'KF_HEIGHT'; height: number };

export type HostToBridge =
  | { type: 'KF_SET_MODE'; mode: 'preview' | 'annotate' | 'direct-edit' | 'inspect' }
  | { type: 'KF_SET_READONLY'; readOnly: boolean }
  | { type: 'KF_SET_PROTOTYPE'; enabled: boolean }
  | { type: 'KF_FLASH_HOTSPOTS' }
  | { type: 'KF_UPDATE_TOKENS'; cssVars: Record<string, string>; darkMode: boolean }
  | { type: 'KF_HIGHLIGHT_UID'; uid: string | null }
  | { type: 'KF_RUN_LINT' };

// ---- App Builder (output full-stack) ----
export type AppPresetId =
  | 'react-hono-pg'
  | 'next-hono-pg'
  | 'react-express-mysql'
  | 'react-hono-sqlite'
  | 'html-supabase';

export type AppArchitecture = 'decoupled' | 'monolith-mvc' | 'baas';

export interface FullstackStackConfig {
  mode?: 'custom' | 'preset';
  presetId?: AppPresetId;
  architecture?: AppArchitecture;
  frontend: string;
  backend: string;
  database: string;
  orm: string;
  authStrategy: 'session' | 'jwt' | 'supabase' | 'custom';
  authLabel: string;
  features: string[];
}

export type AppFieldType =
  | 'string' | 'text' | 'number' | 'boolean' | 'date' | 'enum' | 'json' | 'uuid' | 'relation';

export interface AppEntityField {
  name: string;
  type: AppFieldType;
  required?: boolean;
  enumValues?: string[];
  relationTo?: string;
  note?: string;
}

export interface AppEntity {
  name: string;
  table: string;
  description?: string;
  fields: AppEntityField[];
}

export interface AppEndpoint {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  path: string;
  entity: string;
  description: string;
  auth: 'public' | 'user' | 'admin';
}

export interface AppPage {
  slug: string;
  title: string;
  route: string;
  type: 'list' | 'form' | 'detail' | 'dashboard' | 'auth' | 'marketing' | 'settings';
  entity?: string;
}

export interface AppSpec {
  appName: string;
  description: string;
  preset: AppPresetId;
  auth: { strategy: 'session' | 'jwt' | 'supabase'; roles: string[] };
  entities: AppEntity[];
  endpoints: AppEndpoint[];
  pages: AppPage[];
  notes?: string;
}

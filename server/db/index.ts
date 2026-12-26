import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import * as schema from './schema.js';

const DATA_DIR = process.env.KF_DATA_DIR || '/data';
export const DB_PATH = process.env.KF_DB_PATH || path.join(DATA_DIR, 'kanvasforge.db');

fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

const sqlite = new Database(DB_PATH);
sqlite.pragma('journal_mode = WAL');
sqlite.pragma('busy_timeout = 5000');
sqlite.pragma('foreign_keys = ON');

// Auto-migration (idempotent DDL)
sqlite.exec(`
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY, username TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'admin', created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  ip_address TEXT, user_agent TEXT, expires_at INTEGER NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY, value_json TEXT NOT NULL, updated_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS skills (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, category TEXT NOT NULL,
  task_scopes_json TEXT NOT NULL, context_tags_json TEXT NOT NULL DEFAULT '["always"]',
  content TEXT NOT NULL, is_enabled INTEGER NOT NULL DEFAULT 1, is_system INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT, platform TEXT NOT NULL,
  target_stack TEXT NOT NULL, style_preset TEXT NOT NULL DEFAULT 'clean-saas',
  prd_markdown TEXT NOT NULL DEFAULT '', design_tokens_json TEXT NOT NULL DEFAULT '{}',
  sitemap_json TEXT NOT NULL DEFAULT '[]', shared_layout TEXT NOT NULL DEFAULT '',
  project_dna_html TEXT NOT NULL DEFAULT '',
  disabled_skill_ids_json TEXT NOT NULL DEFAULT '[]',
  project_type TEXT NOT NULL DEFAULT 'uiux',
  app_stack_preset TEXT NOT NULL DEFAULT 'react-hono-pg',
  app_config_json TEXT NOT NULL DEFAULT '{}',
  app_spec_json TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS screens (
  id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  slug TEXT NOT NULL, title TEXT NOT NULL, description TEXT,
  order_index INTEGER NOT NULL DEFAULT 0, html_content TEXT NOT NULL DEFAULT '',
  states_json TEXT NOT NULL DEFAULT '{}', is_dna_source INTEGER NOT NULL DEFAULT 0,
  lint_report_json TEXT NOT NULL DEFAULT '[]',
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS screen_snapshots (
  id TEXT PRIMARY KEY, screen_id TEXT NOT NULL REFERENCES screens(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL, label TEXT NOT NULL, html_content TEXT NOT NULL,
  states_json TEXT NOT NULL DEFAULT '{}', created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS comments (
  id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  screen_id TEXT NOT NULL REFERENCES screens(id) ON DELETE CASCADE,
  target_uid TEXT NOT NULL, element_tag TEXT, element_snippet TEXT,
  pin_x_pct REAL NOT NULL, pin_y_pct REAL NOT NULL,
  author_name TEXT NOT NULL DEFAULT 'Admin', instruction TEXT NOT NULL,
  attached_asset_ids_json TEXT NOT NULL DEFAULT '[]',
  apply_globally INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'open',
  source TEXT NOT NULL DEFAULT 'internal',
  created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS assets (
  id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  filename TEXT NOT NULL, original_name TEXT NOT NULL, label TEXT NOT NULL DEFAULT '',
  usage_note TEXT NOT NULL DEFAULT '', mime_type TEXT NOT NULL, asset_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS ai_jobs (
  id TEXT PRIMARY KEY, project_id TEXT, screen_id TEXT, job_type TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued', model_used TEXT,
  stream_buffer TEXT NOT NULL DEFAULT '', result_json TEXT, error_message TEXT,
  prompt_tokens INTEGER NOT NULL DEFAULT 0, completion_tokens INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS share_links (
  id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  token TEXT UNIQUE NOT NULL, pin_hash TEXT, allow_comments INTEGER NOT NULL DEFAULT 1,
  is_active INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS screen_messages (
  id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  screen_id TEXT NOT NULL REFERENCES screens(id) ON DELETE CASCADE,
  role TEXT NOT NULL, content TEXT NOT NULL, job_id TEXT, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS components (
  id TEXT PRIMARY KEY, project_id TEXT, name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'section', html_content TEXT NOT NULL,
  created_by TEXT NOT NULL DEFAULT 'Admin', created_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS idx_screens_project ON screens(project_id, order_index);
CREATE INDEX IF NOT EXISTS idx_jobs_project ON ai_jobs(project_id);
CREATE INDEX IF NOT EXISTS idx_jobs_build_lookup ON ai_jobs(job_type, status, project_id, created_at);
CREATE INDEX IF NOT EXISTS idx_sessions_expiry ON sessions(expires_at);
CREATE INDEX IF NOT EXISTS idx_screen_messages_screen ON screen_messages(screen_id, created_at);
CREATE INDEX IF NOT EXISTS idx_components_created ON components(created_at);
`);

// Idempotent column migrations for existing databases
const projectCols = sqlite.prepare('PRAGMA table_info(projects)').all() as { name: string }[];
if (!projectCols.some((c) => c.name === 'shared_layout')) {
  sqlite.exec("ALTER TABLE projects ADD COLUMN shared_layout TEXT NOT NULL DEFAULT ''");
}
const skillCols = sqlite.prepare('PRAGMA table_info(skills)').all() as { name: string }[];
if (!skillCols.some((c) => c.name === 'context_tags_json')) {
  sqlite.exec(`ALTER TABLE skills ADD COLUMN context_tags_json TEXT NOT NULL DEFAULT '["always"]'`);
}
if (!projectCols.some((c) => c.name === 'app_stack_preset')) {
  sqlite.exec("ALTER TABLE projects ADD COLUMN app_stack_preset TEXT NOT NULL DEFAULT 'react-hono-pg'");
}
if (!projectCols.some((c) => c.name === 'app_spec_json')) {
  sqlite.exec("ALTER TABLE projects ADD COLUMN app_spec_json TEXT NOT NULL DEFAULT ''");
}
if (!projectCols.some((c) => c.name === 'project_type')) {
  sqlite.exec("ALTER TABLE projects ADD COLUMN project_type TEXT NOT NULL DEFAULT 'uiux'");
}
if (!projectCols.some((c) => c.name === 'app_config_json')) {
  sqlite.exec("ALTER TABLE projects ADD COLUMN app_config_json TEXT NOT NULL DEFAULT '{}'");
}
const commentCols = sqlite.prepare('PRAGMA table_info(comments)').all() as { name: string }[];
if (!commentCols.some((c) => c.name === 'source')) {
  sqlite.exec("ALTER TABLE comments ADD COLUMN source TEXT NOT NULL DEFAULT 'internal'");
}

export const db = drizzle(sqlite, { schema });
export { sqlite };
export const nowMs = () => Date.now();

export function nextSnapshotVersion(screenId: string): number {
  const row = sqlite
    .prepare('SELECT COALESCE(MAX(version_number), 0) as maxVer FROM screen_snapshots WHERE screen_id = ?')
    .get(screenId) as { maxVer: number } | undefined;
  return (row?.maxVer ?? 0) + 1;
}

import { sqliteTable, text, integer, real } from 'drizzle-orm/sqlite-core';
export const users = sqliteTable('users', {
    id: text('id').primaryKey(),
    username: text('username').notNull().unique(),
    passwordHash: text('password_hash').notNull(),
    role: text('role').notNull().default('admin'),
    createdAt: integer('created_at').notNull(),
});
export const sessions = sqliteTable('sessions', {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    expiresAt: integer('expires_at').notNull(),
    createdAt: integer('created_at').notNull(),
});
export const settings = sqliteTable('settings', {
    key: text('key').primaryKey(),
    valueJson: text('value_json').notNull(),
    updatedAt: integer('updated_at').notNull(),
});
export const skills = sqliteTable('skills', {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    category: text('category').notNull(), // 'core' | 'anti-slop' | 'craft' | 'specialist' | 'custom'
    taskScopesJson: text('task_scopes_json').notNull(),
    contextTagsJson: text('context_tags_json').notNull().default('["always"]'),
    content: text('content').notNull(),
    isEnabled: integer('is_enabled').notNull().default(1),
    isSystem: integer('is_system').notNull().default(1),
    sortOrder: integer('sort_order').notNull().default(0),
    updatedAt: integer('updated_at').notNull(),
});
export const projects = sqliteTable('projects', {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    description: text('description'),
    platform: text('platform').notNull(),
    targetStack: text('target_stack').notNull(),
    stylePreset: text('style_preset').notNull().default('clean-saas'),
    prdMarkdown: text('prd_markdown').notNull().default(''),
    designTokensJson: text('design_tokens_json').notNull().default('{}'),
    sitemapJson: text('sitemap_json').notNull().default('[]'),
    sharedLayout: text('shared_layout').notNull().default(''),
    projectDnaHtml: text('project_dna_html').notNull().default(''),
    disabledSkillIdsJson: text('disabled_skill_ids_json').notNull().default('[]'),
    projectType: text('project_type').notNull().default('uiux'),
    appStackPreset: text('app_stack_preset').notNull().default('react-hono-pg'),
    appConfigJson: text('app_config_json').notNull().default('{}'),
    appSpecJson: text('app_spec_json').notNull().default(''),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
});
export const screens = sqliteTable('screens', {
    id: text('id').primaryKey(),
    projectId: text('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
    slug: text('slug').notNull(),
    title: text('title').notNull(),
    description: text('description'),
    orderIndex: integer('order_index').notNull().default(0),
    htmlContent: text('html_content').notNull().default(''),
    statesJson: text('states_json').notNull().default('{}'),
    isDnaSource: integer('is_dna_source').notNull().default(0),
    lintReportJson: text('lint_report_json').notNull().default('[]'),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
});
export const screenSnapshots = sqliteTable('screen_snapshots', {
    id: text('id').primaryKey(),
    screenId: text('screen_id').notNull().references(() => screens.id, { onDelete: 'cascade' }),
    versionNumber: integer('version_number').notNull(),
    label: text('label').notNull(),
    htmlContent: text('html_content').notNull(),
    statesJson: text('states_json').notNull().default('{}'),
    createdAt: integer('created_at').notNull(),
});
export const comments = sqliteTable('comments', {
    id: text('id').primaryKey(),
    projectId: text('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
    screenId: text('screen_id').notNull().references(() => screens.id, { onDelete: 'cascade' }),
    targetUid: text('target_uid').notNull(),
    elementTag: text('element_tag'),
    elementSnippet: text('element_snippet'),
    pinXPct: real('pin_x_pct').notNull(),
    pinYPct: real('pin_y_pct').notNull(),
    authorName: text('author_name').notNull().default('Admin'),
    instruction: text('instruction').notNull(),
    attachedAssetIdsJson: text('attached_asset_ids_json').notNull().default('[]'),
    applyGlobally: integer('apply_globally').notNull().default(0),
    status: text('status').notNull().default('open'),
    source: text('source').notNull().default('internal'),
    createdAt: integer('created_at').notNull(),
});
export const assets = sqliteTable('assets', {
    id: text('id').primaryKey(),
    projectId: text('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
    filename: text('filename').notNull(),
    originalName: text('original_name').notNull(),
    label: text('label').notNull().default(''),
    usageNote: text('usage_note').notNull().default(''),
    mimeType: text('mime_type').notNull(),
    assetType: text('asset_type').notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    createdAt: integer('created_at').notNull(),
});
export const aiJobs = sqliteTable('ai_jobs', {
    id: text('id').primaryKey(),
    projectId: text('project_id'),
    screenId: text('screen_id'),
    jobType: text('job_type').notNull(),
    status: text('status').notNull().default('queued'),
    modelUsed: text('model_used'),
    streamBuffer: text('stream_buffer').notNull().default(''),
    resultJson: text('result_json'),
    errorMessage: text('error_message'),
    promptTokens: integer('prompt_tokens').notNull().default(0),
    completionTokens: integer('completion_tokens').notNull().default(0),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
});
export const shareLinks = sqliteTable('share_links', {
    id: text('id').primaryKey(),
    projectId: text('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
    token: text('token').notNull().unique(),
    pinHash: text('pin_hash'),
    allowComments: integer('allow_comments').notNull().default(1),
    isActive: integer('is_active').notNull().default(1),
    createdAt: integer('created_at').notNull(),
});
export const screenMessages = sqliteTable('screen_messages', {
    id: text('id').primaryKey(),
    projectId: text('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
    screenId: text('screen_id').notNull().references(() => screens.id, { onDelete: 'cascade' }),
    role: text('role').notNull(), // 'user' | 'assistant'
    content: text('content').notNull(),
    jobId: text('job_id'),
    createdAt: integer('created_at').notNull(),
});
export const components = sqliteTable('components', {
    id: text('id').primaryKey(),
    projectId: text('project_id'),
    name: text('name').notNull(),
    category: text('category').notNull().default('section'),
    htmlContent: text('html_content').notNull(),
    createdBy: text('created_by').notNull().default('Admin'),
    createdAt: integer('created_at').notNull(),
});

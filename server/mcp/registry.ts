import type { McpServerRegistry } from './protocol.js';
import { MCP_TOOLS } from './tools.js';
import { MCP_RESOURCES, MCP_RESOURCE_TEMPLATES } from './resources.js';
import { MCP_PROMPTS } from './prompts.js';

export const KANVASFORGE_MCP_REGISTRY: McpServerRegistry = {
  name: 'kanvasforge-mcp',
  version: '1.1.0',
  instructions: [
    'KanvasForge MCP Server untuk membangun desain UI/UX dan aplikasi Full-Stack multi-stack.',
    'ALUR KERJA STANDAR (sama persis dengan aplikasi web KanvasForge):',
    '1. Panggil `kf_get_catalogs` terlebih dahulu sebelum memilih stack.',
    '2. Tanyakan/tentukan apakah user ingin mode `uiux` (Hanya UI/UX Prototype) atau `fullstack` (Aplikasi Full-Stack).',
    '3. Jika `fullstack`, bantu user memilih stack independen di tiap layer (architecture, frontend, backend, database, orm, authStrategy, features) dari katalog.',
    '4. Jalankan alur Wizard: `kf_generate_prd_questions` -> konfirmasi jawaban -> `kf_generate_prd` -> `kf_create_project`.',
    '5. Susun & desain UI Kanvas: `kf_extract_sitemap` -> `kf_generate_screen` / `kf_batch_design_screens` -> iterasi (`kf_chat_edit_screen` / `kf_screen_comments` / `kf_autofix_screen`).',
    '6. Untuk mode `fullstack`, lanjutkan Studio App Builder: `kf_extract_app_spec` -> `kf_sync_spec_to_screens` -> `kf_build_app` -> baca/edit file (`kf_read_app_file`, `kf_edit_app_file`).',
    '7. Selalu sertakan `workspaceUrl` project pada jawaban akhir agar user dapat langsung membuka aplikasi web KanvasForge untuk melihat Live Preview, File Explorer, dan mengunduh ZIP.',
  ].join('\n'),
  tools: MCP_TOOLS,
  resources: MCP_RESOURCES,
  resourceTemplates: MCP_RESOURCE_TEMPLATES,
  prompts: MCP_PROMPTS,
};

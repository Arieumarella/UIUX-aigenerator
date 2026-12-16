import { PLATFORMS, STACKS, STYLE_PRESETS } from '../../shared/constants.js';
import {
  APP_PRESETS,
  FULLSTACK_ARCHITECTURE_OPTIONS,
  FULLSTACK_AUTH_OPTIONS,
  FULLSTACK_BACKEND_OPTIONS,
  FULLSTACK_DB_OPTIONS,
  FULLSTACK_FEATURE_OPTIONS,
  FULLSTACK_FRONTEND_OPTIONS,
  FULLSTACK_ORM_OPTIONS,
} from '../../shared/appPresets.js';
import { FONT_PAIRINGS } from '../../shared/fonts.js';
import type { McpResourceDef, McpResourceTemplateDef } from './protocol.js';

export const MCP_RESOURCES: McpResourceDef[] = [
  {
    uri: 'kanvasforge://catalogs',
    name: 'KanvasForge Stack & Style Catalogs',
    description: 'Semua pilihan resmi platform, style preset, font pairing, dan stack full-stack independen per layer.',
    mimeType: 'application/json',
    read: async () =>
      JSON.stringify(
        {
          platforms: PLATFORMS,
          uiTargetStacks: STACKS,
          stylePresets: STYLE_PRESETS,
          fontPairings: FONT_PAIRINGS,
          architectures: FULLSTACK_ARCHITECTURE_OPTIONS,
          frontends: FULLSTACK_FRONTEND_OPTIONS,
          backends: FULLSTACK_BACKEND_OPTIONS,
          databases: FULLSTACK_DB_OPTIONS,
          orms: FULLSTACK_ORM_OPTIONS,
          authOptions: FULLSTACK_AUTH_OPTIONS,
          features: FULLSTACK_FEATURE_OPTIONS,
          presets: APP_PRESETS,
        },
        null,
        2,
      ),
  },
  {
    uri: 'kanvasforge://projects',
    name: 'KanvasForge Projects List',
    description: 'Daftar semua project UI/UX & Full-Stack beserta metadata stack.',
    mimeType: 'application/json',
    read: async (client) => {
      const rows = await client.request<unknown[]>('GET', '/api/projects');
      return JSON.stringify(rows, null, 2);
    },
  },
];

export const MCP_RESOURCE_TEMPLATES: McpResourceTemplateDef[] = [
  {
    uriTemplate: 'kanvasforge://projects/{projectId}',
    name: 'KanvasForge Project Detail',
    description: 'Detail project, PRD, Design Tokens, App Config, App Spec, dan daftar screens.',
    mimeType: 'application/json',
    match: (uri) => {
      const m = uri.match(/^kanvasforge:\/\/projects\/([^/]+)$/);
      return m ? { projectId: decodeURIComponent(m[1]) } : null;
    },
    read: async (client, { projectId }) => {
      const [project, screens] = await Promise.all([
        client.request('GET', `/api/projects/${encodeURIComponent(projectId)}`),
        client.request('GET', `/api/projects/${encodeURIComponent(projectId)}/screens`),
      ]);
      return { mimeType: 'application/json', text: JSON.stringify({ project, screens }, null, 2) };
    },
  },
  {
    uriTemplate: 'kanvasforge://projects/{projectId}/screens/{screenId}',
    name: 'KanvasForge Screen HTML',
    description: 'Markup HTML lengkap sebuah screen di Kanvas.',
    mimeType: 'text/html',
    match: (uri) => {
      const m = uri.match(/^kanvasforge:\/\/projects\/([^/]+)\/screens\/([^/]+)$/);
      return m ? { projectId: decodeURIComponent(m[1]), screenId: decodeURIComponent(m[2]) } : null;
    },
    read: async (client, { projectId, screenId }) => {
      const screen = await client.request<{ htmlContent?: string }>(
        'GET',
        `/api/projects/${encodeURIComponent(projectId)}/screens/${encodeURIComponent(screenId)}`,
      );
      return { mimeType: 'text/html', text: screen.htmlContent || '' };
    },
  },
  {
    uriTemplate: 'kanvasforge://projects/{projectId}/app-files',
    name: 'KanvasForge Full-Stack Generated Files',
    description: 'Seluruh file kode hasil build App Builder untuk project full-stack.',
    mimeType: 'application/json',
    match: (uri) => {
      const m = uri.match(/^kanvasforge:\/\/projects\/([^/]+)\/app-files$/);
      return m ? { projectId: decodeURIComponent(m[1]) } : null;
    },
    read: async (client, { projectId }) => {
      const files = await client.request('GET', `/api/app/${encodeURIComponent(projectId)}/files`);
      return { mimeType: 'application/json', text: JSON.stringify(files, null, 2) };
    },
  },
];

import { PLATFORMS, STACKS, STYLE_PRESETS } from '../../shared/constants.js';
import { APP_PRESETS, FULLSTACK_ARCHITECTURE_OPTIONS, FULLSTACK_AUTH_OPTIONS, FULLSTACK_BACKEND_OPTIONS, FULLSTACK_DB_OPTIONS, FULLSTACK_FEATURE_OPTIONS, FULLSTACK_FRONTEND_OPTIONS, FULLSTACK_ORM_OPTIONS, } from '../../shared/appPresets.js';
import { FONT_PAIRINGS } from '../../shared/fonts.js';
export const MCP_RESOURCES = [
    {
        uri: 'kodingin://catalogs',
        name: 'Kodingin Stack & Style Catalogs',
        description: 'Semua pilihan resmi platform, style preset, font pairing, dan stack full-stack independen per layer.',
        mimeType: 'application/json',
        read: async () => JSON.stringify({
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
        }, null, 2),
    },
    {
        uri: 'kodingin://projects',
        name: 'Kodingin Projects List',
        description: 'Daftar semua project UI/UX & Full-Stack beserta metadata stack.',
        mimeType: 'application/json',
        read: async (client) => {
            const rows = await client.request('GET', '/api/projects');
            return JSON.stringify(rows, null, 2);
        },
    },
];
function safeDecodeSegment(seg) {
    try {
        const decoded = decodeURIComponent(seg);
        if (!decoded || decoded === '.' || decoded === '..' || decoded.includes('/') || decoded.includes('\\'))
            return null;
        return decoded;
    }
    catch {
        return null;
    }
}
export const MCP_RESOURCE_TEMPLATES = [
    {
        uriTemplate: 'kodingin://projects/{projectId}',
        name: 'Kodingin Project Detail',
        description: 'Detail project, PRD, Design Tokens, App Config, App Spec, dan daftar screens.',
        mimeType: 'application/json',
        match: (uri) => {
            const m = uri.match(/^kodingin:\/\/projects\/([^/]+)$/);
            if (!m)
                return null;
            const projectId = safeDecodeSegment(m[1]);
            return projectId ? { projectId } : null;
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
        uriTemplate: 'kodingin://projects/{projectId}/screens/{screenId}',
        name: 'Kodingin Screen HTML',
        description: 'Markup HTML lengkap sebuah screen di Kanvas.',
        mimeType: 'text/html',
        match: (uri) => {
            const m = uri.match(/^kodingin:\/\/projects\/([^/]+)\/screens\/([^/]+)$/);
            if (!m)
                return null;
            const projectId = safeDecodeSegment(m[1]);
            const screenId = safeDecodeSegment(m[2]);
            return projectId && screenId ? { projectId, screenId } : null;
        },
        read: async (client, { projectId, screenId }) => {
            const screen = await client.request('GET', `/api/projects/${encodeURIComponent(projectId)}/screens/${encodeURIComponent(screenId)}`);
            return { mimeType: 'text/html', text: screen.htmlContent || '' };
        },
    },
    {
        uriTemplate: 'kodingin://projects/{projectId}/app-files',
        name: 'Kodingin Full-Stack Generated Files',
        description: 'Seluruh file kode hasil build App Builder untuk project full-stack.',
        mimeType: 'application/json',
        match: (uri) => {
            const m = uri.match(/^kodingin:\/\/projects\/([^/]+)\/app-files$/);
            if (!m)
                return null;
            const projectId = safeDecodeSegment(m[1]);
            return projectId ? { projectId } : null;
        },
        read: async (client, { projectId }) => {
            const files = await client.request('GET', `/api/app/${encodeURIComponent(projectId)}/files`);
            return { mimeType: 'application/json', text: JSON.stringify(files, null, 2) };
        },
    },
];

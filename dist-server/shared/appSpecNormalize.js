// Pure, dependency-free app spec normalization (shared by server + client).
import { getAppPreset, isAppPresetId } from './appPresets.js';
const FIELD_TYPES = ['string', 'text', 'number', 'boolean', 'date', 'enum', 'json', 'uuid', 'relation'];
const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];
const PAGE_TYPES = ['list', 'form', 'detail', 'dashboard', 'auth', 'marketing', 'settings'];
const str = (v, max = 120) => String(v ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
export function toPascal(raw) {
    const words = raw.replace(/[^a-zA-Z0-9]+/g, ' ').trim().split(/\s+/).filter(Boolean);
    return words.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join('') || 'Item';
}
export function toTable(raw) {
    const snake = raw
        .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
        .replace(/[^a-zA-Z0-9]+/g, '_')
        .toLowerCase()
        .replace(/^_+|_+$/g, '');
    if (!snake)
        return 'items';
    return /s$/.test(snake) ? snake : `${snake}s`;
}
function toSlug(raw) {
    return raw
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 60);
}
const parseRequired = (v) => v === true || v === 1 || v === 'true' || v === '1' || v === 'yes';
function normalizeField(raw) {
    if (!raw || typeof raw !== 'object')
        return null;
    const r = raw;
    const name = str(r.name ?? r.field ?? r.column, 60)
        .replace(/[^a-zA-Z0-9_]+/g, '_')
        .replace(/^_+|_+$/g, '');
    if (!name)
        return null;
    const typeRaw = str(r.type, 20).toLowerCase();
    const type = FIELD_TYPES.includes(typeRaw) ? typeRaw : 'string';
    const field = {
        name,
        type,
        required: r.required !== undefined ? parseRequired(r.required) : parseRequired(r.notNull),
    };
    const enumRaw = r.enumValues ?? r.enum_values ?? r.options;
    if (type === 'enum' && Array.isArray(enumRaw)) {
        const values = enumRaw.map((v) => str(v, 40)).filter(Boolean).slice(0, 20);
        if (values.length)
            field.enumValues = values;
    }
    const relationTo = str(r.relationTo ?? r.relation_to ?? r.references, 60);
    if (type === 'relation' && relationTo)
        field.relationTo = toPascal(relationTo);
    const note = str(r.note ?? r.description, 160);
    if (note)
        field.note = note;
    return field;
}
function normalizeEntity(raw) {
    if (!raw || typeof raw !== 'object')
        return null;
    const r = raw;
    const nameRaw = str(r.name ?? r.entity, 60);
    if (!nameRaw)
        return null;
    const fieldsRaw = Array.isArray(r.fields) ? r.fields : [];
    const seen = new Set();
    const fields = [];
    for (const item of fieldsRaw.slice(0, 24)) {
        const field = normalizeField(item);
        if (!field || seen.has(field.name))
            continue;
        seen.add(field.name);
        fields.push(field);
    }
    if (!fields.length)
        return null;
    const name = toPascal(nameRaw);
    return {
        name,
        table: toTable(str(r.table, 60) || name),
        description: str(r.description, 220) || undefined,
        fields,
    };
}
function normalizeEndpoint(raw) {
    if (!raw || typeof raw !== 'object')
        return null;
    const r = raw;
    const methodRaw = str(r.method, 10).toUpperCase();
    const method = METHODS.includes(methodRaw) ? methodRaw : 'GET';
    let path = str(r.path ?? r.route, 160);
    if (!path.startsWith('/'))
        path = `/${path}`;
    const entityRaw = str(r.entity ?? r.resource, 60);
    if (!entityRaw)
        return null;
    const authRaw = str(r.auth, 12).toLowerCase();
    const auth = authRaw === 'public' || authRaw === 'admin' ? authRaw : 'user';
    return {
        method,
        path,
        entity: toPascal(entityRaw),
        description: str(r.description, 200) || `${method} ${path}`,
        auth,
    };
}
function normalizePage(raw) {
    if (!raw || typeof raw !== 'object')
        return null;
    const r = raw;
    const slug = toSlug(str(r.slug ?? r.id ?? r.title, 60));
    if (!slug)
        return null;
    const typeRaw = str(r.type, 20).toLowerCase();
    let route = str(r.route ?? r.path, 120) || `/${slug}`;
    if (!route.startsWith('/'))
        route = `/${route}`;
    const entity = str(r.entity, 60);
    return {
        slug,
        title: str(r.title, 120) || toPascal(slug),
        route,
        type: PAGE_TYPES.includes(typeRaw) ? typeRaw : 'list',
        entity: entity ? toPascal(entity) : undefined,
    };
}
function unwrap(raw) {
    if (!raw || typeof raw !== 'object')
        return {};
    const obj = raw;
    for (const key of ['spec', 'app_spec', 'appSpec', 'app']) {
        const inner = obj[key];
        if (inner && typeof inner === 'object' && !Array.isArray(inner))
            return inner;
    }
    return obj;
}
/**
 * Normalize & clamp an AI (or user-edited) app spec into a predictable shape.
 * Lenient on key naming, strict on structure: entities/endpoints/pages are capped and deduped.
 */
export function normalizeAppSpec(raw, opts = {}) {
    const errors = [];
    if (!raw || typeof raw !== 'object')
        return { spec: null, errors: ['Spec bukan objek JSON'] };
    const root = unwrap(raw);
    const preset = getAppPreset(opts.presetId);
    const presetId = isAppPresetId(opts.presetId)
        ? opts.presetId
        : isAppPresetId(root.preset)
            ? root.preset
            : preset.id;
    const entitiesRaw = Array.isArray(root.entities) ? root.entities : [];
    const entitySeen = new Set();
    const entities = [];
    for (const item of entitiesRaw.slice(0, 12)) {
        const entity = normalizeEntity(item);
        if (!entity || entitySeen.has(entity.name))
            continue;
        entitySeen.add(entity.name);
        entities.push(entity);
    }
    if (!entities.length)
        errors.push('Tidak ada entitas valid di spec');
    const endpointsRaw = Array.isArray(root.endpoints) ? root.endpoints : [];
    const endpointSeen = new Set();
    const endpoints = [];
    for (const item of endpointsRaw.slice(0, 60)) {
        const endpoint = normalizeEndpoint(item);
        if (!endpoint)
            continue;
        const key = `${endpoint.method} ${endpoint.path}`;
        if (endpointSeen.has(key))
            continue;
        endpointSeen.add(key);
        endpoints.push(endpoint);
    }
    const pagesRaw = Array.isArray(root.pages) ? root.pages : [];
    const pageSeen = new Set();
    const pages = [];
    for (const item of pagesRaw.slice(0, 30)) {
        const page = normalizePage(item);
        if (!page || pageSeen.has(page.slug))
            continue;
        pageSeen.add(page.slug);
        pages.push(page);
    }
    if (!pages.length)
        errors.push('Tidak ada halaman valid di spec');
    const authRaw = root.auth && typeof root.auth === 'object' ? root.auth : {};
    const strategyRaw = str(authRaw.strategy, 20).toLowerCase();
    const strategy = strategyRaw === 'jwt' || strategyRaw === 'supabase'
        ? strategyRaw
        : presetId === 'html-supabase'
            ? 'supabase'
            : 'session';
    const roleList = Array.isArray(authRaw.roles)
        ? authRaw.roles.map((r) => str(r, 24).toLowerCase()).filter(Boolean)
        : [];
    const roles = roleList.length ? [...new Set(roleList)].slice(0, 6) : ['admin', 'user'];
    if (errors.length)
        return { spec: null, errors };
    return {
        spec: {
            appName: str(root.appName ?? root.app_name, 120) || opts.appName || 'Generated App',
            description: str(root.description, 400) || opts.description || '',
            preset: presetId,
            auth: { strategy, roles },
            entities,
            endpoints,
            pages,
            notes: str(root.notes ?? root.summary, 600) || undefined,
        },
        errors: [],
    };
}

// Runnable self-check for appSpecNormalize. No framework: `npm run check:appspec`.
import assert from 'node:assert/strict';
import { normalizeAppSpec } from '../shared/appSpecNormalize.js';

// 1. Non-object input rejected with a message.
assert.equal(normalizeAppSpec(null).spec, null);
assert.deepEqual(normalizeAppSpec('x').errors, ['Spec bukan objek JSON']);

// 2. Wrapped payload ({"app_spec": {...}}) is unwrapped, keys are lenient.
const wrapped = normalizeAppSpec({
  app_spec: {
    appName: 'Toko Buku',
    description: 'Katalog buku',
    auth: { strategy: 'jwt', roles: ['Admin', 'User', 'user'] },
    entities: [
      {
        name: 'book item',
        fields: [
          { field: 'title', type: 'string', required: true },
          { name: 'price', type: 'money' },
          { name: 'author', type: 'relation', relation_to: 'author' },
          { name: 'title', type: 'text' },
        ],
      },
    ],
    endpoints: [{ method: 'post', route: 'api/books', resource: 'book item' }],
    pages: [{ slug: 'Books List', title: 'Buku', route: 'books' }],
  },
});
assert.ok(wrapped.spec, wrapped.errors.join('; '));
const spec = wrapped.spec!;
assert.equal(spec.appName, 'Toko Buku');
assert.equal(spec.auth.strategy, 'jwt');
assert.deepEqual(spec.auth.roles, ['admin', 'user']);
assert.equal(spec.entities[0].name, 'BookItem');
assert.equal(spec.entities[0].table, 'book_items');
assert.equal(spec.entities[0].fields.length, 3, 'duplicate field name dropped');
assert.equal(spec.entities[0].fields[1].type, 'string', 'unknown type falls back to string');
assert.equal(spec.entities[0].fields[2].relationTo, 'Author');
assert.equal(spec.endpoints[0].method, 'POST');
assert.equal(spec.endpoints[0].path, '/api/books');
assert.equal(spec.endpoints[0].auth, 'user');
assert.equal(spec.pages[0].slug, 'books-list');
assert.equal(spec.pages[0].route, '/books');
assert.equal(spec.pages[0].type, 'list');

// 3. Caps + dedupe.
const many = normalizeAppSpec({
  entities: Array.from({ length: 20 }, (_, i) => ({ name: `Item${i}`, fields: [{ name: 'id', type: 'uuid' }] })),
  endpoints: [
    { method: 'GET', path: '/api/items', entity: 'Item' },
    { method: 'GET', path: '/api/items', entity: 'Item' },
  ],
  pages: [{ slug: 'home' }, { slug: 'home' }],
});
assert.ok(many.spec);
assert.equal(many.spec!.entities.length, 12);
assert.equal(many.spec!.endpoints.length, 1);
assert.equal(many.spec!.pages.length, 1);

// 4. Preset coercion: unknown preset -> requested/default, supabase forces supabase auth.
const sb = normalizeAppSpec(
  {
    entities: [{ name: 'Note', fields: [{ name: 'body', type: 'text' }] }],
    pages: [{ slug: 'notes' }],
  },
  { presetId: 'html-supabase' },
);
assert.equal(sb.spec!.preset, 'html-supabase');
assert.equal(sb.spec!.auth.strategy, 'supabase');

const bad = normalizeAppSpec({ entities: [{ name: 'X', fields: [] }], pages: [] });
assert.equal(bad.spec, null, 'entity without fields is dropped');
assert.equal(bad.errors.length, 2);

console.log('check-app-spec: OK');

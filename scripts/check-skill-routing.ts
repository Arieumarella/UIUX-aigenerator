// Routing check: each app-builder job must receive only its own skill scopes.
// Run: npm run check:skills
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-skills-'));
process.env.KF_DATA_DIR = DATA_DIR;

const { composeSystemPrompt } = await import('../server/services/skillEngine.js');
const { seedDefaultSkills } = await import('../server/services/bootstrap.js');
const { db, nowMs } = await import('../server/db/index.js');
const { projects } = await import('../server/db/schema.js');
const crypto = await import('node:crypto');

seedDefaultSkills();

const prompt = (jobType: string) => composeSystemPrompt(jobType, undefined, undefined, {});

const cases = [
  {
    job: 'extract_app_spec',
    must: ['Application Spec Contract'],
    mustNot: ['Schema & Migration Safety', 'API Contract & Validation', 'Deployment Contract', 'Frontend Data Wiring'],
  },
  {
    job: 'gen_app_db',
    must: ['Schema & Migration Safety', 'Seed Data Quality', 'Generated File Hygiene'],
    mustNot: ['API Contract & Validation', 'Frontend Data Wiring', 'Deployment Contract'],
  },
  {
    job: 'gen_app_api',
    must: ['API Contract & Validation', 'Auth & Session Hardening', 'Ownership & Injection Safety', 'Observability & Operability'],
    mustNot: ['Schema & Migration Safety', 'Frontend Data Wiring', 'Deployment Contract'],
  },
  {
    job: 'gen_app_client',
    must: ['Frontend Data Wiring', 'Generated File Hygiene', 'Anti-Slop'],
    mustNot: ['Schema & Migration Safety', 'Auth & Session Hardening', 'Deployment Contract'],
  },
  {
    job: 'gen_app_infra',
    must: ['Deployment Contract', 'Observability & Operability', 'Generated File Hygiene'],
    mustNot: ['Frontend Data Wiring', 'API Contract & Validation'],
  },
  {
    job: 'generate_screen',
    must: ['Design System Guard'],
    mustNot: [
      'Application Spec Contract',
      'Schema & Migration Safety',
      'API Contract & Validation',
      'Frontend Data Wiring',
      'Deployment Contract',
      'Observability & Operability',
    ],
  },
  {
    job: 'compile_code',
    must: ['Multi-Framework Code Compiler'],
    mustNot: ['Application Spec Contract', 'Deployment Contract', 'Frontend Data Wiring'],
  },
];

for (const c of cases) {
  const text = prompt(c.job);
  for (const needle of c.must) {
    assert.ok(text.includes(needle), `${c.job}: missing skill "${needle}"`);
  }
  for (const needle of c.mustNot) {
    assert.ok(!text.includes(needle), `${c.job}: leaked skill "${needle}"`);
  }
}

// Fast mode keeps specialist skills but drops core design ones for a backend job.
const fastBackend = composeSystemPrompt('gen_app_api', undefined, undefined, { fastMode: true });
assert.ok(fastBackend.includes('API Contract & Validation'), 'fast mode keeps backend skills');
assert.ok(!fastBackend.includes('Anti-Slop'), 'fast mode drops core design skills');

// Stack-specific routing: Laravel + MariaDB project gets Laravel + MySQL/MariaDB + Universal, never Rust/Go/MongoDB
const laravelPid = crypto.randomUUID();
db.insert(projects)
  .values({
    id: laravelPid,
    name: 'Laravel App',
    platform: 'web',
    targetStack: 'html',
    appStackPreset: 'react-express-mysql',
    appConfigJson: JSON.stringify({
      frontend: 'Laravel Blade + Tailwind CSS 4',
      backend: 'PHP — Laravel 11/12',
      database: 'MariaDB 11',
      orm: 'Eloquent ORM (Laravel)',
    }),
    createdAt: nowMs(),
    updatedAt: nowMs(),
  })
  .run();

const laravelApiPrompt = composeSystemPrompt('gen_app_api', laravelPid, undefined, { fastMode: true });
assert.ok(laravelApiPrompt.includes('Universal OWASP Security Guard'), 'universal security skill attached');
assert.ok(laravelApiPrompt.includes('Laravel 11+ & Modern PHP 8.2+ Standards'), 'laravel skill attached even in fastMode');
assert.ok(laravelApiPrompt.includes('PostgreSQL / MySQL / MariaDB Schema & Query Tuning'), 'mariadb skill attached');
assert.ok(!laravelApiPrompt.includes('Idiomatic Rust Backend'), 'rust skill not leaked to laravel');
assert.ok(!laravelApiPrompt.includes('Idiomatic Go Backend'), 'go skill not leaked to laravel');
assert.ok(!laravelApiPrompt.includes('MongoDB & ODM'), 'mongo skill not leaked to mariadb');

// Go + React + MongoDB project gets Go + MongoDB + React + Universal, never Laravel/CI3
const goMongoPid = crypto.randomUUID();
db.insert(projects)
  .values({
    id: goMongoPid,
    name: 'Go Mongo App',
    platform: 'web',
    targetStack: 'react',
    appStackPreset: 'react-hono-pg',
    appConfigJson: JSON.stringify({
      frontend: 'React 19 + Vite 7 + Tailwind CSS 4',
      backend: 'Go (Golang) — Fiber Framework',
      database: 'MongoDB 7 (NoSQL Document)',
      orm: 'Mongoose / Official MongoDB Driver',
    }),
    createdAt: nowMs(),
    updatedAt: nowMs(),
  })
  .run();

const goApiPrompt = composeSystemPrompt('gen_app_api', goMongoPid);
assert.ok(goApiPrompt.includes('Idiomatic Go Backend'), 'go skill attached');
assert.ok(goApiPrompt.includes('MongoDB & ODM'), 'mongodb skill attached');
assert.ok(!goApiPrompt.includes('Laravel 11+'), 'laravel skill not leaked to go');
assert.ok(!goApiPrompt.includes('CodeIgniter 3'), 'ci3 skill not leaked to go');

const goClientPrompt = composeSystemPrompt('gen_app_client', goMongoPid);
assert.ok(goClientPrompt.includes('React 19 & Next.js 15 App Router Standards'), 'react skill attached on client');
assert.ok(goClientPrompt.includes('Tailwind CSS 4 & Design Token Consistency'), 'tailwind skill attached on client');
assert.ok(goClientPrompt.includes('SaaS Tables, Forms, Modals & Empty States UX'), 'saas UI craft skill attached on client');

const goInfraPrompt = composeSystemPrompt('gen_app_infra', goMongoPid);
assert.ok(goInfraPrompt.includes('Multi-Stage Docker & Compose Hardening'), 'docker hardening skill attached on infra');
assert.ok(goInfraPrompt.includes('API Contract Docs & Smoke Verification'), 'smoke verification skill attached on infra');

// Astro + HTMX + PostgreSQL + Redis gets HTMX, Astro, Postgres, Redis, and NOT Bootstrap/Angular
const astroRedisPid = crypto.randomUUID();
db.insert(projects)
  .values({
    id: astroRedisPid,
    name: 'Astro Redis App',
    platform: 'web',
    targetStack: 'html',
    appStackPreset: 'react-hono-pg',
    appConfigJson: JSON.stringify({
      frontend: 'Astro 5 + HTMX + Alpine.js + Tailwind CSS 4',
      backend: 'Node.js — Hono 4',
      database: 'PostgreSQL 16 + Redis 7 (Cache/Session)',
      orm: 'Drizzle ORM',
    }),
    createdAt: nowMs(),
    updatedAt: nowMs(),
  })
  .run();

const astroApiPrompt = composeSystemPrompt('gen_app_api', astroRedisPid);
assert.ok(astroApiPrompt.includes('Redis Caching, Rate Limiting & Session Patterns'), 'redis skill attached');
assert.ok(astroApiPrompt.includes('Hybrid Server-Driven UI'), 'htmx skill attached');
assert.ok(!astroApiPrompt.includes('Modern Angular 18/19'), 'angular skill not leaked');

const astroClientPrompt = composeSystemPrompt('gen_app_client', astroRedisPid);
assert.ok(astroClientPrompt.includes('Modern Angular 19, Astro 5 & SolidJS Standards'), 'astro skill attached');
assert.ok(!astroClientPrompt.includes('Bootstrap 5.3 Clean Admin'), 'bootstrap skill not leaked to tailwind astro');

// CI3 + Bootstrap gets Bootstrap 5.3 + CI3 skills
const ci3Pid = crypto.randomUUID();
db.insert(projects)
  .values({
    id: ci3Pid,
    name: 'CI3 Bootstrap App',
    platform: 'web',
    targetStack: 'html',
    appStackPreset: 'react-express-mysql',
    appConfigJson: JSON.stringify({
      frontend: 'CodeIgniter 3 Views + Bootstrap 5 / Tailwind CSS',
      backend: 'PHP — CodeIgniter 3',
      database: 'MySQL 8',
      orm: 'CodeIgniter Model & Query Builder',
    }),
    createdAt: nowMs(),
    updatedAt: nowMs(),
  })
  .run();

const ci3ClientPrompt = composeSystemPrompt('gen_app_client', ci3Pid);
assert.ok(ci3ClientPrompt.includes('Bootstrap 5.3 Clean Admin'), 'bootstrap skill attached');
assert.ok(ci3ClientPrompt.includes('CodeIgniter 3 Best Practices'), 'ci3 skill attached');
assert.ok(ci3ClientPrompt.includes('Design Taste Frontend (Leonxlnx/taste-skill)'), 'design-taste-frontend attached on fullstack client');

// design-taste-frontend attaches to all frontend/UI scopes (including fast mode), never to pure backend DB/API
const uiFastPrompt = composeSystemPrompt('generate_screen', undefined, undefined, { fastMode: true });
assert.ok(uiFastPrompt.includes('Design Taste Frontend (Leonxlnx/taste-skill)'), 'design-taste-frontend active on generate_screen fastMode');
const compilePrompt = composeSystemPrompt('compile_code', undefined, undefined);
assert.ok(compilePrompt.includes('Design Taste Frontend (Leonxlnx/taste-skill)'), 'design-taste-frontend active on compile_code');
assert.ok(!fastBackend.includes('Design Taste Frontend'), 'design-taste-frontend does not leak to gen_app_api');

// Windows keeps the sqlite handle open, so the temp data dir is left for the OS to clean.
console.log('check-skill-routing: OK');

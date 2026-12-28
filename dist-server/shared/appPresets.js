export const APP_PRESETS = [
    {
        id: 'react-hono-pg',
        name: 'React + Hono + PostgreSQL',
        frontend: 'React 19 + Vite 7 + Tailwind 4',
        backend: 'Hono 4 + Node 22 (REST, Zod)',
        database: 'PostgreSQL 16',
        orm: 'Drizzle ORM',
        auth: 'email+password, scrypt, session cookie httpOnly',
        requiredFiles: ['package.json', 'README.md', '.env.example', 'Dockerfile', 'compose.yaml', 'db/schema.ts', 'server/index.ts', 'src/main.tsx'],
        ownership: {
            db: ['db/', 'drizzle/', 'drizzle.config.ts'],
            api: ['server/'],
            client: ['src/', 'index.html', 'vite.config.ts', 'tsconfig.json'],
            infra: ['package.json', 'README.md', '.env.example', 'Dockerfile', 'compose.yaml', '.gitignore', 'tsconfig.server.json', '.github/'],
        },
        conventions: 'Monorepo satu paket: frontend di src/, backend di server/, skema Drizzle di db/. Satu package.json di root. Vite dev server proxy /api ke server.',
    },
    {
        id: 'next-hono-pg',
        name: 'Next.js + Hono + PostgreSQL',
        frontend: 'Next.js 15 App Router + Tailwind 4',
        backend: 'Hono 4 (dipasang sebagai route handler)',
        database: 'PostgreSQL 16',
        orm: 'Drizzle ORM',
        auth: 'email+password, scrypt, session cookie httpOnly',
        requiredFiles: ['package.json', 'README.md', '.env.example', 'Dockerfile', 'compose.yaml', 'db/schema.ts', 'app/layout.tsx'],
        ownership: {
            db: ['db/', 'drizzle/', 'drizzle.config.ts'],
            api: ['server/'],
            client: ['app/', 'components/', 'public/'],
            infra: ['package.json', 'README.md', '.env.example', 'Dockerfile', 'compose.yaml', '.gitignore', 'next.config.ts', 'tailwind.config.ts'],
        },
        conventions: 'Next.js App Router di app/, komponen di components/, backend Hono di server/ lalu diekspor lewat app/api/[[...route]]/route.ts. Satu package.json di root.',
    },
    {
        id: 'react-express-mysql',
        name: 'React + Express + MySQL',
        frontend: 'React 19 + Vite 7 + Tailwind 4',
        backend: 'Express 4 + Node 22 (REST, Zod)',
        database: 'MySQL 8',
        orm: 'Drizzle ORM (mysql2)',
        auth: 'email+password, scrypt, session cookie httpOnly',
        requiredFiles: ['package.json', 'README.md', '.env.example', 'Dockerfile', 'compose.yaml', 'db/schema.ts', 'server/index.ts', 'src/main.tsx'],
        ownership: {
            db: ['db/', 'drizzle/', 'drizzle.config.ts'],
            api: ['server/'],
            client: ['src/', 'index.html', 'vite.config.ts', 'tsconfig.json'],
            infra: ['package.json', 'README.md', '.env.example', 'Dockerfile', 'compose.yaml', '.gitignore', 'tsconfig.server.json', '.github/'],
        },
        conventions: 'Frontend di src/, backend Express di server/, skema Drizzle (mysql2) di db/. Satu package.json di root. Vite proxy /api ke server.',
    },
    {
        id: 'react-hono-sqlite',
        name: 'React + Hono + SQLite (Ringan)',
        frontend: 'React 19 + Vite 7 + Tailwind 4',
        backend: 'Hono 4 + Node 22 (REST, Zod)',
        database: 'SQLite (better-sqlite3)',
        orm: 'Drizzle ORM (sqlite)',
        auth: 'email+password, scrypt, session cookie httpOnly',
        requiredFiles: ['package.json', 'README.md', '.env.example', 'Dockerfile', 'compose.yaml', 'db/schema.ts', 'server/index.ts', 'src/main.tsx'],
        ownership: {
            db: ['db/', 'drizzle/', 'drizzle.config.ts'],
            api: ['server/'],
            client: ['src/', 'index.html', 'vite.config.ts', 'tsconfig.json'],
            infra: ['package.json', 'README.md', '.env.example', 'Dockerfile', 'compose.yaml', '.gitignore', 'tsconfig.server.json', '.github/'],
        },
        conventions: 'Monorepo ringan satu paket: frontend di src/, backend Hono di server/, skema Drizzle SQLite (better-sqlite3, WAL mode) di db/. Cocok untuk single-container/STB.',
    },
    {
        id: 'html-supabase',
        name: 'HTML + Supabase (BaaS)',
        frontend: 'HTML + Tailwind 4 (multi-halaman, tanpa bundler)',
        backend: 'Supabase Auth + REST (PostgREST)',
        database: 'PostgreSQL (Supabase)',
        orm: 'tanpa ORM (SQL migration + supabase-js)',
        auth: 'Supabase Auth email+password',
        requiredFiles: ['README.md', '.env.example', 'index.html', 'supabase/schema.sql'],
        ownership: {
            db: ['supabase/'],
            api: ['supabase/'],
            client: ['public/', 'assets/', 'index.html'],
            infra: ['README.md', '.env.example', '.gitignore', 'vercel.json'],
        },
        conventions: 'Situs statis di public/ (HTML+Tailwind CDN), skema & RLS di supabase/schema.sql, akses data lewat supabase-js dengan anon key di env. Tanpa server sendiri.',
    },
];
export const APP_PRESET_IDS = APP_PRESETS.map((p) => p.id);
export const FULLSTACK_ARCHITECTURE_OPTIONS = [
    { id: 'decoupled', label: 'Frontend + Backend Terpisah', desc: 'SPA/SSR + REST API terpisah (cocok untuk React/Vue + Go/Rust/Laravel API/Express)' },
    { id: 'monolith-mvc', label: 'Full-Stack Monolith / MVC', desc: 'Satu project terpadu (cocok untuk Laravel, CodeIgniter 3/4, Next.js, Django)' },
    { id: 'baas', label: 'Static / SPA + BaaS', desc: 'Frontend terhubung langsung ke Supabase / BaaS tanpa backend server sendiri' },
];
export const FULLSTACK_FRONTEND_OPTIONS = [
    { id: 'react-vite', group: 'SPA & Meta-Framework (JS/TS)', label: 'React 19 + Vite 7 + Tailwind CSS 4', targetStack: 'react' },
    { id: 'nextjs-app', group: 'SPA & Meta-Framework (JS/TS)', label: 'Next.js 15 App Router + Tailwind CSS 4', targetStack: 'react' },
    { id: 'remix-rr7', group: 'SPA & Meta-Framework (JS/TS)', label: 'React Router v7 / Remix + Tailwind CSS 4', targetStack: 'react' },
    { id: 'vue-vite', group: 'SPA & Meta-Framework (JS/TS)', label: 'Vue 3 + Vite + Tailwind CSS 4', targetStack: 'vue' },
    { id: 'nuxt-3', group: 'SPA & Meta-Framework (JS/TS)', label: 'Nuxt 3 + Tailwind CSS 4', targetStack: 'vue' },
    { id: 'svelte-kit', group: 'SPA & Meta-Framework (JS/TS)', label: 'Svelte 5 / SvelteKit + Tailwind CSS 4', targetStack: 'svelte' },
    { id: 'astro', group: 'SPA & Meta-Framework (JS/TS)', label: 'Astro 5 (Islands) + Tailwind CSS 4', targetStack: 'html' },
    { id: 'angular-19', group: 'SPA & Meta-Framework (JS/TS)', label: 'Angular 19 + Tailwind CSS 4', targetStack: 'html' },
    { id: 'solid-start', group: 'SPA & Meta-Framework (JS/TS)', label: 'SolidJS / SolidStart + Tailwind CSS 4', targetStack: 'react' },
    { id: 'laravel-blade', group: 'Server-Rendered & Hybrid MVC', label: 'Laravel Blade + Tailwind CSS 4', targetStack: 'html' },
    { id: 'laravel-livewire', group: 'Server-Rendered & Hybrid MVC', label: 'Laravel Livewire 3 + Alpine.js + Tailwind CSS 4', targetStack: 'html' },
    { id: 'laravel-inertia-react', group: 'Server-Rendered & Hybrid MVC', label: 'Laravel + Inertia.js (React) + Tailwind CSS 4', targetStack: 'react' },
    { id: 'laravel-inertia-vue', group: 'Server-Rendered & Hybrid MVC', label: 'Laravel + Inertia.js (Vue 3) + Tailwind CSS 4', targetStack: 'vue' },
    { id: 'ci4-views', group: 'Server-Rendered & Hybrid MVC', label: 'CodeIgniter 4 Views + Tailwind CSS / Bootstrap 5', targetStack: 'html' },
    { id: 'ci3-views', group: 'Server-Rendered & Hybrid MVC', label: 'CodeIgniter 3 Views + Bootstrap 5 / Tailwind CSS', targetStack: 'html' },
    { id: 'django-htmx', group: 'Server-Rendered & Hybrid MVC', label: 'Django Templates + HTMX + Tailwind CSS 4', targetStack: 'html' },
    { id: 'go-templ', group: 'Server-Rendered & Hybrid MVC', label: 'Go Templ + HTMX + Tailwind CSS 4', targetStack: 'html' },
    { id: 'rails-hotwire', group: 'Server-Rendered & Hybrid MVC', label: 'Rails ERB + Hotwire (Turbo) + Tailwind CSS', targetStack: 'html' },
    { id: 'html-tailwind', group: 'Server-Rendered & Hybrid MVC', label: 'HTML5 + Tailwind CSS 4 + Alpine.js / HTMX', targetStack: 'html' },
    { id: 'headless-api', group: 'Minimal / API-First', label: 'Minimal Web Admin + OpenAPI Docs (Fokus Backend)', targetStack: 'html' },
];
export const FULLSTACK_BACKEND_OPTIONS = [
    { id: 'hono', group: 'Node.js / Bun / TypeScript', label: 'Node.js — Hono 4 + TypeScript (Zod)' },
    { id: 'express', group: 'Node.js / Bun / TypeScript', label: 'Node.js — Express 4 + TypeScript (Zod)' },
    { id: 'fastify', group: 'Node.js / Bun / TypeScript', label: 'Node.js — Fastify 5 + TypeScript (Zod)' },
    { id: 'nestjs', group: 'Node.js / Bun / TypeScript', label: 'Node.js — NestJS + TypeScript' },
    { id: 'adonis', group: 'Node.js / Bun / TypeScript', label: 'Node.js — AdonisJS 6 (VineJS)' },
    { id: 'next-hono', group: 'Node.js / Bun / TypeScript', label: 'Next.js Route Handlers + Hono 4' },
    { id: 'bun-elysia', group: 'Node.js / Bun / TypeScript', label: 'Bun — ElysiaJS + TypeScript' },
    { id: 'laravel', group: 'PHP', label: 'PHP — Laravel 11/12 (REST API / Sanctum / MVC)' },
    { id: 'ci4', group: 'PHP', label: 'PHP — CodeIgniter 4 (RESTful Resource / MVC)' },
    { id: 'ci3', group: 'PHP', label: 'PHP — CodeIgniter 3 (MVC / REST Controller)' },
    { id: 'symfony', group: 'PHP', label: 'PHP — Symfony 7 (REST API)' },
    { id: 'slim', group: 'PHP', label: 'PHP — Slim 4 (Micro REST API)' },
    { id: 'go-gin', group: 'Go (Golang)', label: 'Go (Golang) — Gin Framework' },
    { id: 'go-fiber', group: 'Go (Golang)', label: 'Go (Golang) — Fiber Framework' },
    { id: 'go-echo', group: 'Go (Golang)', label: 'Go (Golang) — Echo Framework' },
    { id: 'go-chi', group: 'Go (Golang)', label: 'Go (Golang) — Chi Router (Clean Arch)' },
    { id: 'rust-axum', group: 'Rust', label: 'Rust — Axum (Tokio + Tower)' },
    { id: 'rust-actix', group: 'Rust', label: 'Rust — Actix-web' },
    { id: 'rust-rocket', group: 'Rust', label: 'Rust — Rocket' },
    { id: 'python-fastapi', group: 'Python', label: 'Python — FastAPI (Pydantic v2)' },
    { id: 'python-django', group: 'Python', label: 'Python — Django 5 + Django REST Framework' },
    { id: 'python-flask', group: 'Python', label: 'Python — Flask + Pydantic' },
    { id: 'spring-boot', group: 'JVM / .NET / Ruby / Elixir', label: 'Java / Kotlin — Spring Boot 3' },
    { id: 'dotnet-webapi', group: 'JVM / .NET / Ruby / Elixir', label: 'C# / .NET 8 — ASP.NET Core Web API' },
    { id: 'rails-api', group: 'JVM / .NET / Ruby / Elixir', label: 'Ruby — Ruby on Rails 7/8' },
    { id: 'elixir-phoenix', group: 'JVM / .NET / Ruby / Elixir', label: 'Elixir — Phoenix 1.7 (Ecto)' },
    { id: 'supabase-baas', group: 'BaaS (Tanpa Server Sendiri)', label: 'Supabase BaaS (PostgREST + RLS)' },
    { id: 'pocketbase', group: 'BaaS (Tanpa Server Sendiri)', label: 'PocketBase (Go Embedded BaaS + SQLite)' },
];
export const FULLSTACK_DB_OPTIONS = [
    { id: 'pg', group: 'Relational SQL', database: 'PostgreSQL 16', label: 'PostgreSQL 16' },
    { id: 'mysql', group: 'Relational SQL', database: 'MySQL 8', label: 'MySQL 8' },
    { id: 'mariadb', group: 'Relational SQL', database: 'MariaDB 11', label: 'MariaDB 11' },
    { id: 'sqlite', group: 'Relational SQL', database: 'SQLite (WAL file-based)', label: 'SQLite (WAL file-based)' },
    { id: 'turso', group: 'Relational SQL', database: 'LibSQL / Turso (Edge SQLite)', label: 'LibSQL / Turso (Edge SQLite)' },
    { id: 'mssql', group: 'Relational SQL', database: 'Microsoft SQL Server (MSSQL)', label: 'Microsoft SQL Server (MSSQL)' },
    { id: 'cockroach', group: 'Relational SQL', database: 'CockroachDB (Distributed Postgres)', label: 'CockroachDB' },
    { id: 'mongodb', group: 'NoSQL & Hybrid Cache', database: 'MongoDB 7 (NoSQL Document)', label: 'MongoDB 7 (NoSQL Document)' },
    { id: 'pg-redis', group: 'NoSQL & Hybrid Cache', database: 'PostgreSQL 16 + Redis 7 (Cache/Session)', label: 'PostgreSQL 16 + Redis 7' },
    { id: 'mysql-redis', group: 'NoSQL & Hybrid Cache', database: 'MySQL 8 + Redis 7 (Cache/Session)', label: 'MySQL 8 + Redis 7' },
    { id: 'supabase-pg', group: 'Managed / Cloud BaaS', database: 'PostgreSQL (Supabase + RLS)', label: 'Supabase PostgreSQL (RLS)' },
    { id: 'firestore', group: 'Managed / Cloud BaaS', database: 'Firebase Firestore (NoSQL)', label: 'Firebase Firestore (NoSQL)' },
];
export const FULLSTACK_ORM_OPTIONS = [
    { id: 'auto', group: 'Default', label: 'Otomatis (Ikuti standar terbaik backend & DB)' },
    { id: 'drizzle', group: 'TypeScript / Node', label: 'Drizzle ORM (TypeScript)' },
    { id: 'prisma', group: 'TypeScript / Node', label: 'Prisma ORM (TypeScript)' },
    { id: 'typeorm', group: 'TypeScript / Node', label: 'TypeORM / MikroORM (TypeScript)' },
    { id: 'lucid', group: 'TypeScript / Node', label: 'Adonis Lucid ORM' },
    { id: 'eloquent', group: 'PHP', label: 'Eloquent ORM (Laravel)' },
    { id: 'doctrine', group: 'PHP', label: 'Doctrine ORM (Symfony)' },
    { id: 'ci-model', group: 'PHP', label: 'CodeIgniter Model & Query Builder' },
    { id: 'gorm', group: 'Go', label: 'GORM (Go)' },
    { id: 'sqlc-pgx', group: 'Go', label: 'sqlc + pgx (Go Type-safe SQL)' },
    { id: 'ent-go', group: 'Go', label: 'Ent (Go Entity Framework)' },
    { id: 'sqlx', group: 'Rust', label: 'SQLx (Rust Async SQL)' },
    { id: 'seaorm', group: 'Rust', label: 'SeaORM (Rust)' },
    { id: 'diesel', group: 'Rust', label: 'Diesel (Rust)' },
    { id: 'sqlalchemy', group: 'Python', label: 'SQLAlchemy 2 + Alembic (Python)' },
    { id: 'django-orm', group: 'Python', label: 'Django ORM (Python)' },
    { id: 'beanie', group: 'Python', label: 'Beanie / Motor ODM (MongoDB Python)' },
    { id: 'mongoose', group: 'NoSQL / Native', label: 'Mongoose / Official MongoDB Driver' },
    { id: 'jpa', group: 'JVM / .NET / Ruby / Elixir', label: 'Spring Data JPA / Hibernate' },
    { id: 'efcore', group: 'JVM / .NET / Ruby / Elixir', label: 'Entity Framework Core (.NET)' },
    { id: 'activerecord', group: 'JVM / .NET / Ruby / Elixir', label: 'ActiveRecord (Rails) / Ecto (Elixir)' },
    { id: 'raw-sql', group: 'NoSQL / Native', label: 'Raw Parameterized SQL / Native Driver' },
];
export const FULLSTACK_AUTH_OPTIONS = [
    { strategy: 'session', label: 'Session Cookie httpOnly (per-user salt hash)' },
    { strategy: 'jwt', label: 'JWT Access + Refresh Token' },
    { strategy: 'custom', label: 'Framework Native (Sanctum / Shield / Middleware)' },
    { strategy: 'custom', label: 'OAuth2 / OIDC + Role-Based Session' },
    { strategy: 'supabase', label: 'Supabase Auth (email + password + RLS)' },
    { strategy: 'custom', label: 'Tanpa Auth / Public API Only' },
];
export const FULLSTACK_FEATURE_OPTIONS = [
    'CRUD & Validasi Input',
    'Role-Based Access (RBAC)',
    'Pagination, Search & Filter',
    'Seed Data Domain Realistis',
    'Docker & Compose Siap Jalan',
    'Healthcheck & Structured Logs',
    'Dark Mode & Responsive UI',
    'OpenAPI / Swagger Docs',
];
export const POLYGLOT_QUICK_SHORTCUTS = [
    {
        id: 'laravel-mysql',
        label: 'Laravel 11 + Blade + MySQL',
        config: {
            mode: 'custom',
            presetId: 'react-express-mysql',
            architecture: 'monolith-mvc',
            frontend: 'Laravel Blade + Tailwind CSS 4',
            backend: 'PHP — Laravel 11/12 (REST API / Sanctum / MVC)',
            database: 'MySQL 8',
            orm: 'Eloquent ORM (Laravel)',
            authStrategy: 'custom',
            authLabel: 'Framework Native (Sanctum / Shield / Middleware)',
            features: ['CRUD & Validasi Input', 'Role-Based Access (RBAC)', 'Pagination, Search & Filter', 'Seed Data Domain Realistis', 'Docker & Compose Siap Jalan'],
        },
    },
    {
        id: 'ci4-mariadb',
        label: 'CodeIgniter 4 + MariaDB',
        config: {
            mode: 'custom',
            presetId: 'react-express-mysql',
            architecture: 'monolith-mvc',
            frontend: 'CodeIgniter 4 Views + Tailwind CSS / Bootstrap 5',
            backend: 'PHP — CodeIgniter 4 (RESTful Resource / MVC)',
            database: 'MariaDB 11',
            orm: 'CodeIgniter Model & Query Builder',
            authStrategy: 'custom',
            authLabel: 'Framework Native (Sanctum / Shield / Middleware)',
            features: ['CRUD & Validasi Input', 'Role-Based Access (RBAC)', 'Pagination, Search & Filter', 'Seed Data Domain Realistis', 'Docker & Compose Siap Jalan'],
        },
    },
    {
        id: 'ci3-mysql',
        label: 'CodeIgniter 3 + MySQL',
        config: {
            mode: 'custom',
            presetId: 'react-express-mysql',
            architecture: 'monolith-mvc',
            frontend: 'CodeIgniter 3 Views + Bootstrap 5 / Tailwind CSS',
            backend: 'PHP — CodeIgniter 3 (MVC / REST Controller)',
            database: 'MySQL 8',
            orm: 'CodeIgniter Model & Query Builder',
            authStrategy: 'session',
            authLabel: 'Session Cookie httpOnly (per-user salt hash)',
            features: ['CRUD & Validasi Input', 'Role-Based Access (RBAC)', 'Pagination, Search & Filter', 'Seed Data Domain Realistis'],
        },
    },
    {
        id: 'go-react-pg',
        label: 'Go Gin + React + PostgreSQL',
        config: {
            mode: 'custom',
            presetId: 'react-hono-pg',
            architecture: 'decoupled',
            frontend: 'React 19 + Vite 7 + Tailwind CSS 4',
            backend: 'Go (Golang) — Gin Framework',
            database: 'PostgreSQL 16',
            orm: 'GORM (Go)',
            authStrategy: 'jwt',
            authLabel: 'JWT Access + Refresh Token',
            features: ['CRUD & Validasi Input', 'Role-Based Access (RBAC)', 'Seed Data Domain Realistis', 'Docker & Compose Siap Jalan', 'Healthcheck & Structured Logs'],
        },
    },
    {
        id: 'rust-vue-sqlite',
        label: 'Rust Axum + Vue 3 + SQLite',
        config: {
            mode: 'custom',
            presetId: 'react-hono-sqlite',
            architecture: 'decoupled',
            frontend: 'Vue 3 + Vite + Tailwind CSS 4',
            backend: 'Rust — Axum (Tokio + Tower)',
            database: 'SQLite (WAL file-based)',
            orm: 'SQLx (Rust Async SQL)',
            authStrategy: 'jwt',
            authLabel: 'JWT Access + Refresh Token',
            features: ['CRUD & Validasi Input', 'Role-Based Access (RBAC)', 'Seed Data Domain Realistis', 'Docker & Compose Siap Jalan'],
        },
    },
    {
        id: 'fastapi-react-mongo',
        label: 'FastAPI + React + MongoDB',
        config: {
            mode: 'custom',
            presetId: 'react-hono-pg',
            architecture: 'decoupled',
            frontend: 'React 19 + Vite 7 + Tailwind CSS 4',
            backend: 'Python — FastAPI (Pydantic v2)',
            database: 'MongoDB 7 (NoSQL Document)',
            orm: 'Beanie / Motor ODM (MongoDB Python)',
            authStrategy: 'jwt',
            authLabel: 'JWT Access + Refresh Token',
            features: ['CRUD & Validasi Input', 'Role-Based Access (RBAC)', 'Seed Data Domain Realistis', 'Docker & Compose Siap Jalan', 'OpenAPI / Swagger Docs'],
        },
    },
    {
        id: 'nextjs-hono-pg',
        label: 'Next.js 15 + Hono + PostgreSQL',
        config: presetToFullstackConfig('next-hono-pg'),
    },
    {
        id: 'react-hono-sqlite',
        label: 'React + Hono + SQLite',
        config: presetToFullstackConfig('react-hono-sqlite'),
    },
];
export function getAppPreset(id) {
    return APP_PRESETS.find((p) => p.id === id) || APP_PRESETS[0];
}
export function isAppPresetId(id) {
    return typeof id === 'string' && APP_PRESETS.some((p) => p.id === id);
}
export function presetToFullstackConfig(id) {
    const preset = getAppPreset(id);
    const authStrategy = preset.id === 'html-supabase' ? 'supabase' : 'session';
    const architecture = preset.id === 'html-supabase'
        ? 'baas'
        : preset.id === 'next-hono-pg'
            ? 'monolith-mvc'
            : 'decoupled';
    return {
        mode: 'preset',
        presetId: preset.id,
        architecture,
        frontend: preset.frontend,
        backend: preset.backend,
        database: preset.database,
        orm: preset.orm,
        authStrategy,
        authLabel: preset.auth,
        features: [...FULLSTACK_FEATURE_OPTIONS],
    };
}
export function resolveBestPresetId(cfg) {
    const fe = (cfg.frontend || '').toLowerCase();
    const be = (cfg.backend || '').toLowerCase();
    const db = (cfg.database || '').toLowerCase();
    if (be.includes('supabase') || db.includes('supabase'))
        return 'html-supabase';
    if (fe.includes('next.js') || be.includes('next.js'))
        return 'next-hono-pg';
    // Resolve from the database first so e.g. Express+SQLite or Hono+MySQL pick the right DB preset.
    if (db.includes('sqlite'))
        return 'react-hono-sqlite';
    if (db.includes('mysql') || db.includes('mariadb')) {
        return be.includes('express') ? 'react-express-mysql' : 'react-hono-pg';
    }
    if (be.includes('express') && (!db || db.includes('mysql') || db.includes('mariadb')))
        return 'react-express-mysql';
    return 'react-hono-pg';
}
export function mapFrontendToTargetStack(frontend) {
    const f = (frontend || '').toLowerCase();
    const exact = FULLSTACK_FRONTEND_OPTIONS.find((o) => o.label.toLowerCase() === f || o.id.toLowerCase() === f);
    if (exact)
        return exact.targetStack;
    if (f.includes('vue') || f.includes('nuxt') || f.includes('inertia-vue'))
        return 'vue';
    if (f.includes('svelte'))
        return 'svelte';
    if (/html|blade|livewire|codeigniter|django|templ|hotwire|rails erb|htmx|astro|angular|minimal|api docs/.test(f)) {
        return 'html';
    }
    return 'react';
}
/**
 * Derive idiomatic directory layout, validation rules, and prompt guidance
 * from ANY user-chosen combination of frontend, backend, database, ORM, and architecture.
 */
export function resolveStackProfile(cfg, fallbackPresetId) {
    const preset = getAppPreset(cfg.presetId || fallbackPresetId);
    const fe = (cfg.frontend || preset.frontend).toLowerCase();
    const be = (cfg.backend || preset.backend).toLowerCase();
    const db = (cfg.database || preset.database).toLowerCase();
    const orm = (cfg.orm || preset.orm).toLowerCase();
    const architecture = cfg.architecture ||
        (be.includes('supabase')
            ? 'baas'
            : be.includes('laravel') || be.includes('codeigniter') || fe.includes('next.js') || be.includes('django')
                ? 'monolith-mvc'
                : 'decoupled');
    const isMongo = /mongo/.test(db) || /mongoose|beanie/.test(orm);
    const dbEngineNote = isMongo
        ? 'MongoDB document schemas/collections, validation rules, indexes, and idempotent seed script (NO SQL CREATE TABLE).'
        : `Database schema/migrations matching ${cfg.database || preset.database} (${cfg.orm || preset.orm}), indexes, FKs, and idempotent seed script.`;
    // 1. Supabase BaaS
    if (be.includes('supabase') && !/laravel|codeigniter|go|rust|python|express|hono/.test(be)) {
        return {
            isNodeDefault: true,
            ecosystem: 'supabase',
            isMongo: false,
            architecture: 'baas',
            ownership: getAppPreset('html-supabase').ownership,
            requiredFiles: getAppPreset('html-supabase').requiredFiles,
            dbTips: 'Typical: supabase/schema.sql, supabase/seed.sql (PostgreSQL tables, RLS policies, indexes).',
            apiTips: 'Typical: supabase/functions/<fn>/index.ts or RLS/RPC policies matching spec endpoints.',
            clientTips: 'Typical: public/index.html, public/*.html, public/js/supabase.js using @supabase/supabase-js.',
            infraTips: 'Typical: README.md, .env.example (SUPABASE_URL, SUPABASE_ANON_KEY), .gitignore, vercel.json.',
            conventions: getAppPreset('html-supabase').conventions,
        };
    }
    // 2. PHP — Laravel
    if (be.includes('laravel') || fe.includes('laravel')) {
        const isDecoupledSpa = architecture === 'decoupled' && !fe.includes('blade') && !fe.includes('livewire') && !fe.includes('inertia') && !fe.includes('minimal');
        return {
            isNodeDefault: false,
            ecosystem: 'laravel',
            isMongo,
            architecture,
            ownership: {
                db: ['database/'],
                api: ['app/', 'routes/', 'config/', 'bootstrap/'],
                client: isDecoupledSpa ? ['frontend/'] : ['resources/', 'public/'],
                infra: ['composer.json', 'artisan', '.env.example', 'Dockerfile', 'compose.yaml', 'README.md', '.gitignore', 'package.json', 'vite.config.js'],
            },
            requiredFiles: ['composer.json', 'README.md', '.env.example', 'routes/api.php'],
            dbTips: isMongo
                ? 'Typical: database/migrations/*.php (MongoDB indexes/collections), app/Models/*.php (MongoDB Eloquent), database/seeders/*.php.'
                : 'Typical: database/migrations/*.php (Laravel Schema Builder), database/seeders/*.php (DatabaseSeeder + domain seeders).',
            apiTips: 'Typical: routes/api.php, routes/web.php, app/Http/Controllers/*.php, app/Http/Requests/*.php (FormRequest validation), app/Models/*.php, Sanctum/session auth middleware.',
            clientTips: isDecoupledSpa
                ? `Separate frontend under frontend/ (${cfg.frontend}) consuming /api/* endpoints via typed fetch/axios client.`
                : `Laravel views/frontend (${cfg.frontend}) under resources/views/ (Blade/Livewire) or resources/js/ (Inertia) wired to routes/controllers.`,
            infraTips: 'Typical: composer.json, .env.example (APP_KEY, DB_CONNECTION, DB_HOST, DB_DATABASE, DB_USERNAME, DB_PASSWORD), Dockerfile (PHP 8.3 FPM/Apache + Composer), compose.yaml (app + DB service), README.md.',
            conventions: isDecoupledSpa
                ? 'Laravel REST API at root (app/, routes/, database/) + decoupled frontend under frontend/.'
                : 'Standard Laravel MVC structure: database/, app/, routes/, resources/, public/, composer.json.',
        };
    }
    // 3. PHP — CodeIgniter 4
    if (be.includes('codeigniter 4') || be.includes('ci4') || fe.includes('codeigniter 4')) {
        const isDecoupledSpa = architecture === 'decoupled' && !fe.includes('codeigniter') && !fe.includes('minimal');
        return {
            isNodeDefault: false,
            ecosystem: 'ci4',
            isMongo,
            architecture,
            ownership: {
                db: ['app/Database/'],
                api: ['app/Controllers/', 'app/Models/', 'app/Config/', 'app/Filters/'],
                client: isDecoupledSpa ? ['frontend/'] : ['app/Views/', 'public/'],
                infra: ['composer.json', 'spark', '.env.example', 'Dockerfile', 'compose.yaml', 'README.md', '.gitignore'],
            },
            requiredFiles: ['composer.json', 'README.md', '.env.example', 'app/Config/Routes.php'],
            dbTips: `Typical: app/Database/Migrations/*.php, app/Database/Seeds/*.php. ${dbEngineNote}`,
            apiTips: 'Typical: app/Config/Routes.php, app/Controllers/Api/*.php (ResourceController), app/Models/*.php, app/Filters/AuthFilter.php (Validation Rules + Shield/Session/JWT).',
            clientTips: isDecoupledSpa
                ? `Separate frontend under frontend/ (${cfg.frontend}) calling CI4 REST API.`
                : `CodeIgniter 4 views under app/Views/ with layouts, Tailwind/Bootstrap styling, and CSRF-safe forms/fetch.`,
            infraTips: 'Typical: composer.json (codeigniter4/framework), .env.example (app.baseURL, database.default.*), Dockerfile (PHP 8.2+ Apache/FPM + intl/mbstring), compose.yaml, README.md.',
            conventions: 'CodeIgniter 4 PSR-4 layout: app/Database/, app/Controllers/, app/Models/, app/Config/, app/Views/, public/.',
        };
    }
    // 4. PHP — CodeIgniter 3
    if (be.includes('codeigniter 3') || be.includes('ci3') || fe.includes('codeigniter 3')) {
        const isDecoupledSpa = architecture === 'decoupled' && !fe.includes('codeigniter') && !fe.includes('minimal');
        return {
            isNodeDefault: false,
            ecosystem: 'ci3',
            isMongo,
            architecture,
            ownership: {
                db: ['application/migrations/', 'application/sql/'],
                api: ['application/controllers/', 'application/models/', 'application/config/', 'application/libraries/'],
                client: isDecoupledSpa ? ['frontend/'] : ['application/views/', 'assets/'],
                infra: ['composer.json', 'index.php', '.htaccess', '.env.example', 'Dockerfile', 'compose.yaml', 'README.md', '.gitignore'],
            },
            requiredFiles: ['README.md', '.env.example', 'application/config/routes.php'],
            dbTips: `Typical: application/sql/schema.sql, application/sql/seed.sql, application/migrations/001_init.php (CI3 DBForge). ${dbEngineNote}`,
            apiTips: 'Typical: application/config/routes.php, application/config/database.php (reading getenv()), application/controllers/api/*.php (CI_Controller with JSON output & form_validation), application/models/*_model.php (CI Query Builder with bindings).',
            clientTips: isDecoupledSpa
                ? `Separate frontend under frontend/ (${cfg.frontend}) consuming CI3 JSON endpoints.`
                : `CodeIgniter 3 PHP views under application/views/ (header/sidebar/footer partials + Bootstrap/Tailwind) and assets/.`,
            infraTips: 'Typical: composer.json (optional vlucas/phpdotenv or CI3 deps), .env.example, .htaccess, index.php, Dockerfile (PHP 8.1/8.2 + Apache mod_rewrite + mysqli/pdo), compose.yaml, README.md.',
            conventions: 'CodeIgniter 3 classic layout: application/controllers/, application/models/, application/views/, application/config/, application/sql/.',
        };
    }
    // 5. Go (Golang) — exclude PocketBase (embedded BaaS) which mentions "(Go Embedded BaaS)"
    if (!be.includes('pocketbase') && /\b(go|golang|gin|fiber|echo|chi)\b/.test(be)) {
        const isHeadless = fe.includes('minimal') || fe.includes('api docs');
        return {
            isNodeDefault: false,
            ecosystem: 'go',
            isMongo,
            architecture,
            ownership: {
                db: ['backend/migrations/', 'backend/internal/db/', 'migrations/'],
                api: ['backend/cmd/', 'backend/internal/', 'cmd/', 'internal/'],
                client: isHeadless ? ['frontend/'] : ['frontend/'],
                infra: ['backend/go.mod', 'go.mod', 'frontend/package.json', 'Dockerfile', 'backend/Dockerfile', 'frontend/Dockerfile', 'compose.yaml', '.env.example', 'README.md', '.gitignore', 'Makefile'],
            },
            requiredFiles: ['README.md', '.env.example', 'compose.yaml'],
            dbTips: isMongo
                ? 'Typical: backend/internal/db/mongo.go (collections, indexes, context timeouts), backend/internal/db/seed.go.'
                : `Typical: backend/migrations/0001_init.up.sql, backend/internal/db/db.go (models/GORM or pgx/sqlc), backend/internal/db/seed.go. ${dbEngineNote}`,
            apiTips: `Idiomatic Go (${cfg.backend}): backend/cmd/server/main.go, backend/internal/handlers/*.go, backend/internal/middleware/auth.go, struct validation (go-playground/validator), graceful shutdown, parameterized queries / ORM.`,
            clientTips: `Separate frontend under frontend/ (${cfg.frontend}) with Vite/framework proxy to Go backend /api/* and typed API helpers.`,
            infraTips: 'Typical: backend/go.mod, frontend/package.json (when JS frontend used), multi-stage Dockerfile(s), compose.yaml (frontend + backend + DB with healthchecks), .env.example, README.md.',
            conventions: 'Clean polyglot monorepo: Go backend in backend/ (go.mod, cmd/, internal/, migrations/) + frontend in frontend/ + root compose.yaml & README.md.',
        };
    }
    // 6. Rust
    if (/\b(rust|axum|actix|rocket)\b/.test(be)) {
        const svelteNote = fe.includes('svelte')
            ? ' SvelteKit: put Google Fonts in frontend/src/app.html, Tailwind v4 + :root tokens in frontend/src/app.css, shared navbar/sidebar/footer in frontend/src/routes/+layout.svelte (using {@render children()}), pages in frontend/src/routes/**/+page.svelte, and static assets in frontend/static/assets/.'
            : '';
        return {
            isNodeDefault: false,
            ecosystem: 'rust',
            isMongo,
            architecture,
            ownership: {
                db: ['backend/migrations/', 'backend/src/db/', 'migrations/'],
                api: ['backend/src/', 'src/'],
                client: ['frontend/'],
                infra: ['backend/Cargo.toml', 'Cargo.toml', 'frontend/package.json', 'Dockerfile', 'backend/Dockerfile', 'frontend/Dockerfile', 'compose.yaml', '.env.example', 'README.md', '.gitignore'],
            },
            requiredFiles: ['README.md', '.env.example', 'compose.yaml'],
            dbTips: isMongo
                ? 'Typical: backend/src/db/mod.rs (mongodb client, typed serde structs, index creation, seed helper).'
                : `Typical: backend/migrations/0001_init.sql, backend/src/db/mod.rs (SQLx/SeaORM models + pool + idempotent seed). ${dbEngineNote}`,
            apiTips: `Idiomatic Rust (${cfg.backend}): backend/src/main.rs, backend/src/routes/*.rs, backend/src/models/*.rs, backend/src/auth.rs (argon2/jwt/session extractor, serde + validator, structured AppError).`,
            clientTips: `Separate frontend under frontend/ (${cfg.frontend}) consuming Rust REST endpoints under /api/*.${svelteNote}`,
            infraTips: 'Typical: backend/Cargo.toml, frontend/package.json (when JS frontend used), multi-stage Dockerfile, compose.yaml (frontend + backend + DB), .env.example, README.md.',
            conventions: 'Polyglot monorepo: Rust backend in backend/ (Cargo.toml, src/, migrations/) + frontend in frontend/ + root compose.yaml & README.md.',
        };
    }
    // 7. Python (FastAPI / Django)
    if (/python|fastapi|django|flask/.test(be)) {
        const isDjango = be.includes('django');
        return {
            isNodeDefault: false,
            ecosystem: 'python',
            isMongo,
            architecture,
            ownership: {
                db: ['backend/app/db/', 'backend/migrations/', 'backend/alembic/'],
                api: ['backend/app/', 'backend/api/', 'backend/manage.py'],
                client: ['frontend/'],
                infra: ['backend/requirements.txt', 'backend/pyproject.toml', 'frontend/package.json', 'Dockerfile', 'backend/Dockerfile', 'compose.yaml', '.env.example', 'README.md', '.gitignore'],
            },
            requiredFiles: ['README.md', '.env.example', 'compose.yaml'],
            dbTips: isMongo
                ? 'Typical: backend/app/db/database.py (Motor/Beanie ODM documents + index setup), backend/app/db/seed.py.'
                : `Typical: backend/app/db/models.py (${isDjango ? 'Django models' : 'SQLAlchemy models'}), backend/migrations/ (Alembic/Django migrations), backend/app/db/seed.py. ${dbEngineNote}`,
            apiTips: `Idiomatic Python (${cfg.backend}): Pydantic schemas, dependency-injected auth/ownership checks, parameterized ORM queries, FastAPI routers or DRF ViewSets.`,
            clientTips: `Separate frontend under frontend/ (${cfg.frontend}) wired to /api/* endpoints.`,
            infraTips: 'Typical: backend/requirements.txt (pinned deps), frontend/package.json (when JS frontend used), Dockerfile, compose.yaml, .env.example, README.md.',
            conventions: 'Polyglot monorepo: Python backend in backend/ + frontend in frontend/ + root compose.yaml & README.md.',
        };
    }
    // 8. Node.js / Bun / TypeScript (or Next.js) — preserves default Node presets cleanly
    const isNodeKnown = /hono|express|next\.js|nestjs|fastify|adonis|elysia/.test(be) && !isMongo;
    if (isNodeKnown && (fe.includes('react') || fe.includes('next.js') || fe.includes('html')) && !/fastify|nestjs|adonis|elysia|astro|angular|solid|remix/.test(be + ' ' + fe)) {
        const hasExplicitLayers = Boolean(cfg.frontend || cfg.backend || cfg.database);
        const resolvedPresetId = cfg.mode === 'custom' || (hasExplicitLayers && !cfg.presetId)
            ? resolveBestPresetId({
                frontend: cfg.frontend || preset.frontend,
                backend: cfg.backend || preset.backend,
                database: cfg.database || preset.database,
            })
            : isAppPresetId(cfg.presetId)
                ? cfg.presetId
                : resolveBestPresetId({
                    frontend: cfg.frontend || preset.frontend,
                    backend: cfg.backend || preset.backend,
                    database: cfg.database || preset.database,
                });
        const matched = getAppPreset(resolvedPresetId);
        const isNext = fe.includes('next.js') || be.includes('next.js');
        const dbLabel = cfg.database || preset.database;
        const beLabel = cfg.backend || preset.backend;
        return {
            isNodeDefault: true,
            ecosystem: 'node',
            isMongo: false,
            architecture,
            ownership: {
                db: ['db/', 'drizzle/', 'drizzle.config.ts'],
                api: ['server/'],
                client: isNext ? ['app/', 'components/', 'public/'] : ['src/', 'index.html', 'vite.config.ts', 'tsconfig.json'],
                infra: ['package.json', 'README.md', '.env.example', 'Dockerfile', 'compose.yaml', '.gitignore', 'tsconfig.server.json', '.github/'],
            },
            requiredFiles: matched.requiredFiles,
            dbTips: `Typical: db/schema.ts, db/client.ts, drizzle/0000_init.sql, db/seed.ts, drizzle.config.ts. ${dbEngineNote}`,
            apiTips: `Typical: server/index.ts, server/app.ts, server/middleware/auth.ts, server/routes/*.ts, server/lib/validation.ts (${beLabel}).`,
            clientTips: isNext
                ? 'Typical: app/layout.tsx, app/**/page.tsx, components/*.tsx, lib/api.ts.'
                : 'Typical: src/main.tsx, src/App.tsx, src/lib/api.ts, src/lib/auth.ts, src/components/*.tsx, src/pages/*.tsx.',
            infraTips: 'Typical: package.json, README.md, .env.example, Dockerfile, compose.yaml, .gitignore.',
            conventions: `Monorepo satu paket: frontend di ${isNext ? 'app/' : 'src/'}, backend di server/, skema Drizzle (${dbLabel}) di db/. Satu package.json di root.`,
        };
    }
    // 9. Polyglot / Symfony / Rails / Phoenix / .NET / Node+Mongo / NestJS / Vue / Svelte / Java / Custom stacks
    const isPhpMicro = /symfony|slim/.test(be);
    return {
        isNodeDefault: false,
        ecosystem: isPhpMicro ? 'laravel' : /java|spring/.test(be) ? 'java' : 'polyglot',
        isMongo,
        architecture,
        ownership: {
            db: isPhpMicro ? ['migrations/', 'src/Entity/', 'drizzle.config.ts'] : ['backend/db/', 'backend/migrations/', 'db/', 'migrations/', 'drizzle.config.ts'],
            api: isPhpMicro ? ['src/', 'config/'] : ['backend/', 'server/', 'api/'],
            client: isPhpMicro ? ['frontend/', 'templates/', 'public/'] : ['frontend/', 'resources/', 'src/', 'app/', 'public/'],
            infra: ['package.json', 'composer.json', 'backend/package.json', 'backend/pom.xml', 'backend/build.gradle', 'backend/Gemfile', 'backend/mix.exs', 'frontend/package.json', 'Dockerfile', 'backend/Dockerfile', 'frontend/Dockerfile', 'compose.yaml', '.env.example', 'README.md', '.gitignore'],
        },
        requiredFiles: ['README.md', '.env.example', 'compose.yaml'],
        dbTips: dbEngineNote,
        apiTips: `Idiomatic ${cfg.backend || 'backend'} implementation with strict schema validation, parameterized queries (${cfg.orm || 'native/ORM'}), auth (${cfg.authLabel || cfg.authStrategy}), and ownership checks.`,
        clientTips: `Idiomatic ${cfg.frontend || 'frontend'} implementation wired cleanly to the backend endpoints.`,
        infraTips: `Appropriate dependency manifest(s) for ${cfg.backend} + ${cfg.frontend}, Dockerfile(s), compose.yaml (app + ${cfg.database}), .env.example, and README.md.`,
        conventions: `Custom stack (${cfg.frontend} + ${cfg.backend} + ${cfg.database}): organize cleanly into backend/, frontend/ (or unified MVC structure if monolith), with root compose.yaml, .env.example, and README.md.`,
    };
}
/**
 * Single source of truth for where uploaded project assets live inside a
 * generated full-stack ZIP and what URL prefix generated frontend code should use.
 */
export function resolveAppAssetTarget(filePaths, profile) {
    const hasFrontendDir = filePaths.some((p) => p.startsWith('frontend/'));
    const hasFrontendSvelteKit = filePaths.some((p) => /^frontend\/(?:svelte\.config\.[cm]?[jt]s|src\/routes\/)/.test(p));
    const hasStaticDir = filePaths.some((p) => p.startsWith('static/'));
    const hasPublicDir = filePaths.some((p) => p.startsWith('public/'));
    const hasRootIndexHtml = filePaths.includes('index.html');
    const hasBuildTool = filePaths.some((p) => /(?:^|\/)(?:vite\.config\.[jt]s|next\.config\.[cm]?[jt]s|svelte\.config\.[jt]s|nuxt\.config\.[jt]s|src\/main\.[jt]sx?)$/.test(p));
    if (profile.ecosystem === 'supabase' || profile.ecosystem === 'ci3') {
        return { assetDir: 'assets', urlPrefix: './assets/' };
    }
    if (hasFrontendSvelteKit) {
        return { assetDir: 'frontend/static/assets', urlPrefix: '/assets/' };
    }
    if (hasFrontendDir || profile.ownership.client.includes('frontend/')) {
        return { assetDir: 'frontend/public/assets', urlPrefix: '/assets/' };
    }
    if (hasStaticDir) {
        return { assetDir: 'static/assets', urlPrefix: '/assets/' };
    }
    if (hasRootIndexHtml && !hasBuildTool && !hasPublicDir) {
        return { assetDir: 'assets', urlPrefix: './assets/' };
    }
    return { assetDir: 'public/assets', urlPrefix: '/assets/' };
}

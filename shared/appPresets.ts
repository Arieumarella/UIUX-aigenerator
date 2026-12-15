// KanvasForge — preset aplikasi hasil generate (bundle bernama, bukan cartesian).
import type { AppPresetId } from './types.js';

export interface AppPreset {
  id: AppPresetId;
  name: string;
  frontend: string;
  backend: string;
  database: string;
  orm: string;
  auth: string;
  /** Path yang wajib ada di ZIP final (divalidasi statis, bukan build). */
  requiredFiles: string[];
  /** Kepemilikan direktori per tahap generate, mencegah bentrok path antar job. */
  ownership: { db: string[]; api: string[]; client: string[]; infra: string[] };
  conventions: string;
}

export const APP_PRESETS: AppPreset[] = [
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
      db: ['db/', 'drizzle/'],
      api: ['server/'],
      client: ['src/', 'index.html', 'vite.config.ts', 'tsconfig.json'],
      infra: ['package.json', 'README.md', '.env.example', 'Dockerfile', 'compose.yaml', '.gitignore', 'tsconfig.server.json', '.github/'],
    },
    conventions:
      'Monorepo satu paket: frontend di src/, backend di server/, skema Drizzle di db/. Satu package.json di root. Vite dev server proxy /api ke server.',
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
      db: ['db/', 'drizzle/'],
      api: ['server/'],
      client: ['app/', 'components/', 'public/'],
      infra: ['package.json', 'README.md', '.env.example', 'Dockerfile', 'compose.yaml', '.gitignore', 'next.config.ts', 'tailwind.config.ts'],
    },
    conventions:
      'Next.js App Router di app/, komponen di components/, backend Hono di server/ lalu diekspor lewat app/api/[[...route]]/route.ts. Satu package.json di root.',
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
      db: ['db/', 'drizzle/'],
      api: ['server/'],
      client: ['src/', 'index.html', 'vite.config.ts', 'tsconfig.json'],
      infra: ['package.json', 'README.md', '.env.example', 'Dockerfile', 'compose.yaml', '.gitignore', 'tsconfig.server.json', '.github/'],
    },
    conventions:
      'Frontend di src/, backend Express di server/, skema Drizzle (mysql2) di db/. Satu package.json di root. Vite proxy /api ke server.',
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
      client: ['public/', 'assets/'],
      infra: ['README.md', '.env.example', '.gitignore', 'vercel.json'],
    },
    conventions:
      'Situs statis di public/ (HTML+Tailwind CDN), skema & RLS di supabase/schema.sql, akses data lewat supabase-js dengan anon key di env. Tanpa server sendiri.',
  },
];

export const APP_PRESET_IDS = APP_PRESETS.map((p) => p.id);

export function getAppPreset(id?: string | null): AppPreset {
  return APP_PRESETS.find((p) => p.id === id) || APP_PRESETS[0];
}

export function isAppPresetId(id: unknown): id is AppPresetId {
  return typeof id === 'string' && APP_PRESETS.some((p) => p.id === id);
}

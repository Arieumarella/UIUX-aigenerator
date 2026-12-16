import type { Platform, TargetStack, AssetType } from './types.js';

export const STYLE_PRESETS = [
  { id: 'clean-saas', name: 'Clean SaaS' },
  { id: 'corporate-gov', name: 'Corporate / Gov' },
  { id: 'minimalist-mobile', name: 'Minimalist Mobile' },
  { id: 'dark-dashboard', name: 'Dark Dashboard' },
  { id: 'glassmorphism', name: 'Glassmorphism' },
  { id: 'ecommerce', name: 'E-Commerce' },
] as const;

export const PLATFORMS: { id: Platform; name: string }[] = [
  { id: 'web', name: 'Web App' },
  { id: 'mobile', name: 'Mobile App' },
  { id: 'desktop', name: 'Desktop App' },
  { id: 'responsive', name: 'Responsive Web' },
];

export const STACKS: { id: TargetStack; name: string }[] = [
  { id: 'html', name: 'HTML + Tailwind' },
  { id: 'react', name: 'React / Next.js' },
  { id: 'vue', name: 'Vue 3 / Nuxt' },
  { id: 'svelte', name: 'Svelte 5 / SvelteKit' },
];

export const VIEWPORTS = [
  { id: 'desktop', name: 'Desktop', width: 1440 },
  { id: 'tablet', name: 'Tablet', width: 768 },
  { id: 'mobile', name: 'Mobile', width: 390 },
] as const;

export const ALLOWED_IMAGE_MIME = [
  'image/png', 'image/jpeg', 'image/webp', 'image/svg+xml', 'image/gif', 'image/x-icon',
] as const;

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

export const ASSET_TYPES: AssetType[] = [
  'brand_logo', 'content_image', 'icon_svg', 'background', 'design_reference', 'other_static',
];

export const SESSION_COOKIE = 'kf_session';
export const SESSION_TTL_MS = 7 * 24 * 3600 * 1000;

export const JOB_MODEL_ROLES = ['architectModel', 'designerModel', 'patcherModel', 'compilerModel', 'fallbackModel'] as const;

export const SKILL_CONTEXT_TAGS = [
  'always',
  'dashboard',
  'landing',
  'mobile',
  'forms',
  'stack:tailwind',
  'stack:bootstrap',
  'stack:react',
  'stack:nextjs',
  'stack:vue',
  'stack:svelte',
  'stack:angular',
  'stack:astro',
  'stack:solid',
  'stack:htmx',
  'stack:livewire',
  'stack:inertia',
  'stack:node',
  'stack:laravel',
  'stack:ci4',
  'stack:ci3',
  'stack:go',
  'stack:rust',
  'stack:python',
  'stack:jvm-dotnet',
  'stack:ruby-elixir',
  'stack:supabase',
  'stack:postgres',
  'stack:mysql',
  'stack:sqlite',
  'stack:mongodb',
  'stack:redis',
] as const;

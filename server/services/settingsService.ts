import { db, nowMs } from '../db/index.js';
import { settings } from '../db/schema.js';
import { eq } from 'drizzle-orm';
import type { RouterConfig } from '../../shared/types.js';

const DEFAULT_ROUTER: RouterConfig = {
  baseUrl: 'http://127.0.0.1:20128/v1',
  apiKey: '',
  architectModel: '', designerModel: '', patcherModel: '', compilerModel: '',
  fallbackModel: '', maxTokens: 8192, temperature: 0.7,
};

export function getSetting<T>(key: string): T | null {
  const row = db.select().from(settings).where(eq(settings.key, key)).get();
  return row ? (JSON.parse(row.valueJson) as T) : null;
}

export function setSetting(key: string, value: unknown) {
  db.insert(settings).values({ key, valueJson: JSON.stringify(value), updatedAt: nowMs() })
    .onConflictDoUpdate({ target: settings.key, set: { valueJson: JSON.stringify(value), updatedAt: nowMs() } })
    .run();
}

export function getRouterConfig(): RouterConfig {
  const saved = getSetting<Partial<RouterConfig>>('router_config');
  return { ...DEFAULT_ROUTER, ...(saved || {}) };
}

export function maskApiKey(key: string): string {
  if (!key) return '';
  if (key.length <= 8) return 'sk-****';
  return `sk-...${key.slice(-4)}`;
}

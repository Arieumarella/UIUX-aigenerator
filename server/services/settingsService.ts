import crypto from 'node:crypto';
import { db, nowMs } from '../db/index.js';
import { settings } from '../db/schema.js';
import { eq } from 'drizzle-orm';
import type { RouterConfig } from '../../shared/types.js';
import { decryptSecret, encryptSecret } from './crypto.js';

const DEFAULT_ROUTER: RouterConfig = {
  baseUrl: 'http://127.0.0.1:20128/v1',
  apiKey: '',
  architectModel: '',
  designerModel: '',
  patcherModel: '',
  compilerModel: '',
  fallbackModel: '',
  visionModel: '',
  maxTokens: 8192,
  temperature: 0.7,
};

export interface ModelPricingEntry {
  inputPer1M: number;
  outputPer1M: number;
}

export interface ModelPricingConfig {
  default: ModelPricingEntry;
  models: Record<string, ModelPricingEntry>;
}

const DEFAULT_PRICING: ModelPricingConfig = {
  default: { inputPer1M: 0.5, outputPer1M: 1.5 },
  models: {},
};

export function getSetting<T>(key: string): T | null {
  const row = db.select().from(settings).where(eq(settings.key, key)).get();
  if (!row) return null;
  try {
    return JSON.parse(row.valueJson) as T;
  } catch {
    return null;
  }
}

export function setSetting(key: string, value: unknown) {
  db.insert(settings)
    .values({ key, valueJson: JSON.stringify(value), updatedAt: nowMs() })
    .onConflictDoUpdate({ target: settings.key, set: { valueJson: JSON.stringify(value), updatedAt: nowMs() } })
    .run();
}

export function getRouterConfig(): RouterConfig {
  const saved = getSetting<Partial<RouterConfig>>('router_config');
  const merged = { ...DEFAULT_ROUTER, ...(saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {}) };
  merged.apiKey = decryptSecret(typeof merged.apiKey === 'string' ? merged.apiKey : '');
  return merged;
}

export function saveRouterConfig(cfg: Partial<RouterConfig>) {
  const next = { ...DEFAULT_ROUTER, ...cfg };
  next.apiKey = encryptSecret(typeof next.apiKey === 'string' ? next.apiKey : '');
  setSetting('router_config', next);
}

function finiteRate(n: unknown, fallback: number): number {
  return typeof n === 'number' && Number.isFinite(n) && n >= 0 ? n : fallback;
}

export function getPricingConfig(): ModelPricingConfig {
  const saved = getSetting<Partial<ModelPricingConfig>>('pricing_config');
  const rawDefault = (saved && typeof saved.default === 'object' && saved.default ? saved.default : {}) as Partial<ModelPricingEntry>;
  const models: Record<string, ModelPricingEntry> = {};
  if (saved?.models && typeof saved.models === 'object' && !Array.isArray(saved.models)) {
    for (const [name, entry] of Object.entries(saved.models)) {
      if (!entry || typeof entry !== 'object') continue;
      models[name] = {
        inputPer1M: finiteRate((entry as ModelPricingEntry).inputPer1M, DEFAULT_PRICING.default.inputPer1M),
        outputPer1M: finiteRate((entry as ModelPricingEntry).outputPer1M, DEFAULT_PRICING.default.outputPer1M),
      };
    }
  }
  return {
    default: {
      inputPer1M: finiteRate(rawDefault.inputPer1M, DEFAULT_PRICING.default.inputPer1M),
      outputPer1M: finiteRate(rawDefault.outputPer1M, DEFAULT_PRICING.default.outputPer1M),
    },
    models,
  };
}

export function savePricingConfig(cfg: ModelPricingConfig) {
  setSetting('pricing_config', cfg);
}

export function maskApiKey(key: string): string {
  if (!key || typeof key !== 'string') return '';
  if (key.length <= 8) return 'sk-****';
  return `sk-...${key.slice(-4)}`;
}

function safeEqualText(a: string, b: string): boolean {
  if (!a || !b) return false;
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && crypto.timingSafeEqual(ab, bb);
}

export function getMcpTokenInfo(): {
  hasToken: boolean;
  maskedToken: string;
  source: 'env' | 'db' | 'none';
  rawToken: string;
} {
  const envToken = (process.env.KF_MCP_TOKEN || '').trim();
  if (envToken) {
    return {
      hasToken: true,
      maskedToken: envToken.length > 10 ? `${envToken.slice(0, 7)}...${envToken.slice(-4)}` : 'kf_mcp_****',
      source: 'env',
      rawToken: envToken,
    };
  }
  const enc = getSetting<string>('mcp_token_enc') || '';
  const dbToken = enc ? decryptSecret(enc).trim() : '';
  if (!dbToken) {
    return { hasToken: false, maskedToken: '', source: 'none', rawToken: '' };
  }
  return {
    hasToken: true,
    maskedToken: dbToken.length > 10 ? `${dbToken.slice(0, 7)}...${dbToken.slice(-4)}` : 'kf_mcp_****',
    source: 'db',
    rawToken: dbToken,
  };
}

export function rotateMcpToken(): string {
  const token = `kf_mcp_${crypto.randomBytes(24).toString('hex')}`;
  setSetting('mcp_token_enc', encryptSecret(token));
  return token;
}

export function revokeMcpToken() {
  db.delete(settings).where(eq(settings.key, 'mcp_token_enc')).run();
}

export function verifyMcpToken(candidate: string | null | undefined): boolean {
  const clean = (candidate || '').trim();
  if (!clean) return false;
  const envToken = (process.env.KF_MCP_TOKEN || '').trim();
  if (envToken && safeEqualText(clean, envToken)) return true;
  const enc = getSetting<string>('mcp_token_enc') || '';
  const dbToken = enc ? decryptSecret(enc).trim() : '';
  return Boolean(dbToken && safeEqualText(clean, dbToken));
}

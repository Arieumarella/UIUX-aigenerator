import crypto from 'node:crypto';
import { db, nowMs } from '../db/index.js';
import { settings } from '../db/schema.js';
import { eq } from 'drizzle-orm';
import type { RouterConfig } from '../../shared/types.js';
import { decryptSecret, encryptSecret, tryDecryptSecret } from './crypto.js';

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
  const src = saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {};
  const strOr = (v: unknown, fb: string) => (typeof v === 'string' ? v : fb);
  const numOr = (v: unknown, fb: number) => (typeof v === 'number' && Number.isFinite(v) ? v : fb);
  const rawKey = typeof src.apiKey === 'string' ? src.apiKey : '';
  const dec = tryDecryptSecret(rawKey);
  if (dec.failed) {
    console.error('[settings] Gagal mendekripsi router_config.apiKey (periksa KF_MASTER_KEY / .kf-secret)');
  }
  return {
    baseUrl: strOr(src.baseUrl, DEFAULT_ROUTER.baseUrl),
    apiKey: dec.value,
    architectModel: strOr(src.architectModel, DEFAULT_ROUTER.architectModel),
    designerModel: strOr(src.designerModel, DEFAULT_ROUTER.designerModel),
    patcherModel: strOr(src.patcherModel, DEFAULT_ROUTER.patcherModel),
    compilerModel: strOr(src.compilerModel, DEFAULT_ROUTER.compilerModel),
    fallbackModel: strOr(src.fallbackModel, DEFAULT_ROUTER.fallbackModel),
    visionModel: strOr(src.visionModel, DEFAULT_ROUTER.visionModel || ''),
    maxTokens: numOr(src.maxTokens, DEFAULT_ROUTER.maxTokens),
    temperature: numOr(src.temperature, DEFAULT_ROUTER.temperature),
  };
}

export function saveRouterConfig(cfg: Partial<RouterConfig>) {
  const rawSaved = getSetting<Partial<RouterConfig>>('router_config');
  const savedObj = rawSaved && typeof rawSaved === 'object' && !Array.isArray(rawSaved) ? rawSaved : {};
  const prevEncKey = typeof savedObj.apiKey === 'string' ? savedObj.apiKey : '';
  const next = { ...DEFAULT_ROUTER, ...savedObj, ...cfg };
  // Preserve existing encrypted secret when caller omits apiKey (prevents silent wipe on partial update or decrypt failure).
  if (cfg.apiKey === undefined) {
    next.apiKey = prevEncKey;
  } else {
    next.apiKey = encryptSecret(typeof cfg.apiKey === 'string' ? cfg.apiKey : '');
  }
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
  const maskToken = (tok: string) =>
    tok.length >= 24 ? `${tok.slice(0, 7)}...${tok.slice(-4)}` : 'kf_mcp_****';
  const envToken = (process.env.KF_MCP_TOKEN || '').trim();
  if (envToken) {
    return {
      hasToken: true,
      maskedToken: maskToken(envToken),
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
    maskedToken: maskToken(dbToken),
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
  if (envToken) return safeEqualText(clean, envToken);
  const enc = getSetting<string>('mcp_token_enc') || '';
  const dbToken = enc ? decryptSecret(enc).trim() : '';
  return Boolean(dbToken && safeEqualText(clean, dbToken));
}

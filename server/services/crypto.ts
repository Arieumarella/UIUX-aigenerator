import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

let cachedKey: Buffer | null = null;

function getMasterKey(): Buffer {
  if (cachedKey) return cachedKey;
  const envKey = process.env.KF_MASTER_KEY?.trim();
  if (envKey) {
    if (/^[0-9a-fA-F]{64}$/.test(envKey)) {
      cachedKey = Buffer.from(envKey, 'hex');
    } else {
      cachedKey = crypto.createHash('sha256').update(envKey).digest();
    }
    return cachedKey;
  }

  const dataDir = process.env.KF_DATA_DIR || '/data';
  const secretPath = path.join(dataDir, '.kf-secret');
  fs.mkdirSync(dataDir, { recursive: true });
  if (fs.existsSync(secretPath)) {
    const raw = fs.readFileSync(secretPath, 'utf-8').trim();
    if (/^[0-9a-fA-F]{64}$/.test(raw)) {
      cachedKey = Buffer.from(raw, 'hex');
      return cachedKey;
    }
    // A corrupt/partial existing key file must not be silently replaced: stored secrets would become unrecoverable.
    throw new Error(`File kunci master tidak valid: ${secretPath} (harus 64 karakter hex)`);
  }
  const generated = crypto.randomBytes(32);
  fs.writeFileSync(secretPath, generated.toString('hex'), { mode: 0o600 });
  cachedKey = generated;
  return cachedKey;
}

export function encryptSecret(plain: string): string {
  if (!plain || typeof plain !== 'string') return '';
  if (plain.startsWith('enc:v1:')) return plain;
  const key = getMasterKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([cipher.update(plain, 'utf-8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `enc:v1:${iv.toString('hex')}:${tag.toString('hex')}:${enc.toString('hex')}`;
}

export function decryptSecret(stored: string): string {
  if (!stored || typeof stored !== 'string') return '';
  if (!stored.startsWith('enc:v1:')) return stored;
  const parts = stored.split(':');
  if (parts.length !== 5) return '';
  try {
    const [, , ivHex, tagHex, cipherHex] = parts;
    const decipher = crypto.createDecipheriv('aes-256-gcm', getMasterKey(), Buffer.from(ivHex, 'hex'));
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    const dec = Buffer.concat([decipher.update(Buffer.from(cipherHex, 'hex')), decipher.final()]);
    return dec.toString('utf-8');
  } catch {
    return '';
  }
}

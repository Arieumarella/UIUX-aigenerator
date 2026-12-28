import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
let cachedKey = null;
function getMasterKey() {
    if (cachedKey)
        return cachedKey;
    const envKey = process.env.KF_MASTER_KEY?.trim();
    if (envKey) {
        if (/^[0-9a-fA-F]{64}$/.test(envKey)) {
            cachedKey = Buffer.from(envKey, 'hex');
        }
        else {
            cachedKey = crypto.createHash('sha256').update(envKey).digest();
        }
        return cachedKey;
    }
    const dataDir = process.env.KF_DATA_DIR || '/data';
    const secretPath = path.join(dataDir, '.kf-secret');
    fs.mkdirSync(dataDir, { recursive: true });
    const readExisting = () => {
        const raw = fs.readFileSync(secretPath, 'utf-8').trim();
        if (/^[0-9a-fA-F]{64}$/.test(raw)) {
            cachedKey = Buffer.from(raw, 'hex');
            return cachedKey;
        }
        throw new Error(`File kunci master tidak valid: ${secretPath} (harus 64 karakter hex)`);
    };
    if (fs.existsSync(secretPath))
        return readExisting();
    const generated = crypto.randomBytes(32);
    try {
        fs.writeFileSync(secretPath, generated.toString('hex'), { mode: 0o600, flag: 'wx' });
        cachedKey = generated;
        return cachedKey;
    }
    catch (err) {
        if (err?.code === 'EEXIST')
            return readExisting();
        throw err;
    }
}
export function encryptSecret(plain) {
    if (!plain || typeof plain !== 'string')
        return '';
    if (plain.startsWith('enc:v1:'))
        return plain;
    const key = getMasterKey();
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const enc = Buffer.concat([cipher.update(plain, 'utf-8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return `enc:v1:${iv.toString('hex')}:${tag.toString('hex')}:${enc.toString('hex')}`;
}
export function tryDecryptSecret(stored) {
    if (!stored || typeof stored !== 'string')
        return { value: '', failed: false };
    if (!stored.startsWith('enc:v1:'))
        return { value: stored, failed: false };
    const parts = stored.split(':');
    if (parts.length !== 5)
        return { value: '', failed: true };
    try {
        const [, , ivHex, tagHex, cipherHex] = parts;
        const iv = Buffer.from(ivHex, 'hex');
        const tag = Buffer.from(tagHex, 'hex');
        if (iv.length !== 12 || tag.length !== 16)
            return { value: '', failed: true };
        const decipher = crypto.createDecipheriv('aes-256-gcm', getMasterKey(), iv, { authTagLength: 16 });
        decipher.setAuthTag(tag);
        const dec = Buffer.concat([decipher.update(Buffer.from(cipherHex, 'hex')), decipher.final()]);
        return { value: dec.toString('utf-8'), failed: false };
    }
    catch {
        return { value: '', failed: true };
    }
}
export function decryptSecret(stored) {
    return tryDecryptSecret(stored).value;
}

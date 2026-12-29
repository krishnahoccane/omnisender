import crypto from 'node:crypto';
import os from 'node:os';

const ENC_PREFIX = 'enc:v1:';

export function isEncryptionKeyConfigured(): boolean {
  return Boolean(process.env.ENCRYPTION_KEY && process.env.ENCRYPTION_KEY.trim().length >= 16);
}

function getMasterKey(): Buffer {
  const configured = process.env.ENCRYPTION_KEY?.trim();
  if (configured && configured.length > 0) {
    if (/^[0-9a-fA-F]{64}$/.test(configured)) {
      return Buffer.from(configured, 'hex');
    }
    try {
      const b64 = Buffer.from(configured, 'base64');
      if (b64.length === 32) return b64;
    } catch {
      // fall through to SHA-256 key derivation
    }
    return crypto.createHash('sha256').update(configured).digest();
  }
  // Host-scoped fallback strictly for first-run preview before ENCRYPTION_KEY is configured in env.
  // Production deployments MUST set ENCRYPTION_KEY in environment variables.
  return crypto
    .createHash('sha256')
    .update(`relaydesk-runtime:${os.hostname()}:${process.cwd()}`)
    .digest();
}

export function encryptSecret(plaintext: string): string {
  if (!plaintext) return '';
  if (plaintext.startsWith(ENC_PREFIX)) return plaintext;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getMasterKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${ENC_PREFIX}${iv.toString('base64')}:${tag.toString('base64')}:${ciphertext.toString('base64')}`;
}

export function decryptSecret(stored: string): string {
  if (!stored) return '';
  if (!stored.startsWith(ENC_PREFIX)) return stored;
  try {
    const rest = stored.slice(ENC_PREFIX.length);
    const parts = rest.split(':');
    if (parts.length !== 3) return '';
    const [ivB64, tagB64, ctB64] = parts;
    if (!ivB64 || !tagB64 || !ctB64) return '';
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      getMasterKey(),
      Buffer.from(ivB64, 'base64'),
    );
    decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
    const plain = Buffer.concat([
      decipher.update(Buffer.from(ctB64, 'base64')),
      decipher.final(),
    ]);
    return plain.toString('utf8');
  } catch {
    // Master key mismatch — return empty string rather than leaking ciphertext
    return '';
  }
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, hexKey] = parts;
  if (!salt || !hexKey) return false;
  const keyBuf = Buffer.from(hexKey, 'hex');
  const derived = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derived.length) return false;
  return crypto.timingSafeEqual(keyBuf, derived);
}

export function hashSessionToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function maskSecret(value: string): string {
  if (!value) return '';
  if (value.length <= 4) return '••••';
  return `••••${value.slice(-4)}`;
}

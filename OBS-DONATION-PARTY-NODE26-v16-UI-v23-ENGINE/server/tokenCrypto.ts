import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { resolveDataDir } from './dataDir.ts';

const DPAPI_PREFIX = 'dpapi:v1:';
const AESGCM_PREFIX = 'aesgcm:v1:';

function getDataDir(): string {
  return resolveDataDir();
}

function getOrCreateLocalAesKey(): Buffer {
  const envKeyHex = process.env['LOCAL_TOKEN_ENCRYPTION_KEY'];
  if (envKeyHex && /^[0-9a-fA-F]{64}$/.test(envKeyHex.trim())) {
    return Buffer.from(envKeyHex.trim(), 'hex');
  }

  const dataDir = getDataDir();
  fs.mkdirSync(dataDir, { recursive: true });
  const keyFile = path.join(dataDir, '.local-master.key');

  if (fs.existsSync(keyFile)) {
    const existingHex = fs.readFileSync(keyFile, 'utf8').trim();
    if (/^[0-9a-fA-F]{64}$/.test(existingHex)) {
      return Buffer.from(existingHex, 'hex');
    }
  }

  const generated = crypto.randomBytes(32);
  fs.writeFileSync(keyFile, generated.toString('hex'), { encoding: 'utf8', mode: 0o600 });
  try {
    fs.chmodSync(keyFile, 0o600);
  } catch {
    // chmod may be a no-op on some Windows filesystems
  }
  return generated;
}

function protectWithDpapi(plaintext: string): string {
  const b64Input = Buffer.from(plaintext, 'utf8').toString('base64');
  const script = [
    'Add-Type -AssemblyName System.Security',
    '$raw = [Console]::In.ReadToEnd().Trim()',
    '$bytes = [Convert]::FromBase64String($raw)',
    '$enc = [System.Security.Cryptography.ProtectedData]::Protect($bytes, $null, [System.Security.Cryptography.DataProtectionScope]::CurrentUser)',
    '[Console]::Out.Write([Convert]::ToBase64String($enc))',
  ].join('; ');

  const protectedB64 = execFileSync(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-Command', script],
    {
      input: b64Input,
      encoding: 'utf8',
      windowsHide: true,
      timeout: 5000,
    },
  ).trim();

  if (!protectedB64) {
    throw new Error('Windows DPAPI protection returned empty output');
  }
  return `${DPAPI_PREFIX}${protectedB64}`;
}

function unprotectWithDpapi(payload: string): string {
  const b64Cipher = payload.slice(DPAPI_PREFIX.length);
  const script = [
    'Add-Type -AssemblyName System.Security',
    '$raw = [Console]::In.ReadToEnd().Trim()',
    '$bytes = [Convert]::FromBase64String($raw)',
    '$dec = [System.Security.Cryptography.ProtectedData]::Unprotect($bytes, $null, [System.Security.Cryptography.DataProtectionScope]::CurrentUser)',
    '[Console]::Out.Write([Convert]::ToBase64String($dec))',
  ].join('; ');

  const plainB64 = execFileSync(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-Command', script],
    {
      input: b64Cipher,
      encoding: 'utf8',
      windowsHide: true,
      timeout: 5000,
    },
  ).trim();

  return Buffer.from(plainB64, 'base64').toString('utf8');
}

export function encryptSecret(plaintext: string): string {
  if (!plaintext) return '';
  if (process.platform === 'win32') {
    return protectWithDpapi(plaintext);
  }

  const key = getOrCreateLocalAesKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${AESGCM_PREFIX}${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
}

export function decryptSecret(stored: string | null | undefined): string | null {
  if (!stored) return null;

  if (stored.startsWith(DPAPI_PREFIX)) {
    if (process.platform !== 'win32') {
      throw new Error('Cannot decrypt Windows DPAPI token on non-Windows host');
    }
    return unprotectWithDpapi(stored);
  }

  if (stored.startsWith(AESGCM_PREFIX)) {
    const parts = stored.slice(AESGCM_PREFIX.length).split(':');
    if (parts.length !== 3) {
      throw new Error('Malformed encrypted token envelope');
    }
    const [ivB64, tagB64, cipherB64] = parts;
    const key = getOrCreateLocalAesKey();
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      key,
      Buffer.from(ivB64!, 'base64'),
    );
    decipher.setAuthTag(Buffer.from(tagB64!, 'base64'));
    const plain = Buffer.concat([
      decipher.update(Buffer.from(cipherB64!, 'base64')),
      decipher.final(),
    ]);
    return plain.toString('utf8');
  }

  // Legacy plaintext fallback only if pre-hardening local record exists
  return stored;
}

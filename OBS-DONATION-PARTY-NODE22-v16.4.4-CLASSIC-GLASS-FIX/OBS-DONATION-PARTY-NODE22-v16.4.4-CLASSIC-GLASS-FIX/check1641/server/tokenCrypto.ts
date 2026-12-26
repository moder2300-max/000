import { spawn } from 'node:child_process';

function runPowerShell(script: string, input: string, timeoutMs = 15000): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
      windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    let settled = false;
    const finish = (err?: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (err) reject(err); else resolve(stdout.trim());
    };
    const timer = setTimeout(() => {
      child.kill();
      finish(new Error(`PowerShell DPAPI operation timed out after ${timeoutMs}ms`));
    }, timeoutMs);
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => { stdout += chunk; });
    child.stderr.on('data', (chunk: string) => { stderr += chunk; });
    child.on('error', (err) => finish(err));
    child.on('close', (code) => {
      if (code !== 0) finish(new Error(`PowerShell DPAPI failed (exit ${code}): ${stderr.trim().slice(0, 1000)}`));
      else finish();
    });
    child.stdin.end(input);
  });
}
const decryptedCache = new Map<string, string>();
const decryptInFlight = new Map<string, Promise<string>>();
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

async function protectWithDpapiAsync(plaintext: string): Promise<string> {
  const b64Input = Buffer.from(plaintext, 'utf8').toString('base64');
  const script = [
    'Add-Type -AssemblyName System.Security',
    '$raw = [Console]::In.ReadToEnd().Trim()',
    '$bytes = [Convert]::FromBase64String($raw)',
    '$enc = [System.Security.Cryptography.ProtectedData]::Protect($bytes, $null, [System.Security.Cryptography.DataProtectionScope]::CurrentUser)',
    '[Console]::Out.Write([Convert]::ToBase64String($enc))',
  ].join('; ');
  const protectedB64 = await runPowerShell(script, b64Input);
  if (!protectedB64) throw new Error('Windows DPAPI protection returned empty output');
  const envelope = `${DPAPI_PREFIX}${protectedB64}`;
  decryptedCache.set(envelope, plaintext);
  return envelope;
}

async function unprotectWithDpapiAsync(payload: string): Promise<string> {
  const cached = decryptedCache.get(payload);
  if (cached !== undefined) return cached;
  const existing = decryptInFlight.get(payload);
  if (existing) return existing;

  const task = (async () => {
    const b64Cipher = payload.slice(DPAPI_PREFIX.length);
    const script = [
      'Add-Type -AssemblyName System.Security',
      '$raw = [Console]::In.ReadToEnd().Trim()',
      '$bytes = [Convert]::FromBase64String($raw)',
      '$dec = [System.Security.Cryptography.ProtectedData]::Unprotect($bytes, $null, [System.Security.Cryptography.DataProtectionScope]::CurrentUser)',
      '[Console]::Out.Write([Convert]::ToBase64String($dec))',
    ].join('; ');
    const plainB64 = await runPowerShell(script, b64Cipher);
    if (!plainB64) throw new Error('Windows DPAPI decryption returned empty output');
    const plaintext = Buffer.from(plainB64, 'base64').toString('utf8');
    decryptedCache.set(payload, plaintext);
    return plaintext;
  })();
  decryptInFlight.set(payload, task);
  try { return await task; } finally { decryptInFlight.delete(payload); }
}

/** Preload a DPAPI secret asynchronously so synchronous status paths never spawn PowerShell. */
export async function warmDecryptSecret(stored: string | null | undefined): Promise<void> {
  if (!stored || !stored.startsWith(DPAPI_PREFIX) || process.platform !== 'win32') return;
  await unprotectWithDpapiAsync(stored);
}

export async function encryptSecret(plaintext: string): Promise<string> {
  if (!plaintext) return '';
  if (process.platform === 'win32') {
    return protectWithDpapiAsync(plaintext);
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
    const cached = decryptedCache.get(stored);
    if (cached === undefined) {
      throw new Error('OAuth DPAPI secret is not preloaded; startup warm-up is required');
    }
    return cached;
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

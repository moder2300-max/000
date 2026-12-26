import crypto from 'node:crypto';
import type { Request } from 'express';

const STATE_TTL_MS = 10 * 60 * 1000;
const MAX_PENDING_STATES = 1000;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_SESSIONS = 5000;

interface PendingStateEntry {
  nonceHash: string;
  expiresAt: number;
}

interface SessionEntry {
  createdAt: number;
  expiresAt: number;
}

const globalStore = globalThis as typeof globalThis & {
  __obsOAuthPendingStates?: Map<string, PendingStateEntry>;
  __obsOAuthSessions?: Map<string, SessionEntry>;
};

const pendingStates = (globalStore.__obsOAuthPendingStates ??= new Map());
const sessions = (globalStore.__obsOAuthSessions ??= new Map());

export const STATE_COOKIE_NAME = 'obs_oauth_state_nonce';
export const SESSION_COOKIE_NAME = 'obs_oauth_session';

export function getServerPort(): string {
  return process.env['PORT'] || '49173';
}

export function getLocalBaseUrl(): string {
  return `http://localhost:${getServerPort()}`;
}

export function getExpectedOrigin(): string {
  return getLocalBaseUrl();
}

export function isHttpsRequest(req?: Request): boolean {
  if (!req) return false;
  return Boolean(req.secure);
}

export function getCookieOptions(req: Request, path = '/'): {
  httpOnly: boolean;
  secure: boolean;
  sameSite: 'none' | 'lax';
  path: string;
} {
  const https = isHttpsRequest(req);
  return {
    httpOnly: true,
    secure: https,
    sameSite: https ? 'none' : 'lax',
    path,
  };
}

export function isLocalHostHeader(hostHeader: string | undefined): boolean {
  if (!hostHeader || typeof hostHeader !== 'string') return false;
  // Strictly allow localhost[:port] or 127.0.0.1[:port] (never forwarded hosts)
  return /^(localhost|127\.0\.0\.1)(:\d{1,5})?$/i.test(hostHeader.trim());
}

export function isLocalOriginUrl(originHeader: string | undefined): boolean {
  if (!originHeader || typeof originHeader !== 'string') return false;
  try {
    const parsed = new URL(originHeader);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return false;
    }
    return parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
  } catch {
    return false;
  }
}

export function isAllowedRequestOrigin(req: Request): boolean {
  // Never trust arbitrary forwarded host/proto headers
  if (req.headers['x-forwarded-host']) {
    return false;
  }

  const hostHeader = req.headers.host;
  if (!isLocalHostHeader(hostHeader)) {
    return false;
  }

  const origin = req.headers.origin;
  if (origin) {
    if (!isLocalOriginUrl(origin)) {
      return false;
    }
    try {
      const parsed = new URL(origin);
      if (parsed.host.toLowerCase() !== hostHeader!.trim().toLowerCase()) {
        // Allow localhost <-> 127.0.0.1 equivalence ONLY on matching port
        const hostPort = hostHeader!.includes(':') ? hostHeader!.split(':')[1] : '80';
        const originPort = parsed.port || (parsed.protocol === 'https:' ? '443' : '80');
        return originPort === hostPort;
      }
      return true;
    } catch {
      return false;
    }
  }

  const secFetchSite = req.headers['sec-fetch-site'];
  if (typeof secFetchSite === 'string' && secFetchSite === 'cross-site') {
    return false;
  }

  return true;
}

export function parseCookieHeader(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

export function getRedirectUri(callbackPath = '/auth/callback'): string {
  return `${getLocalBaseUrl()}${callbackPath}`;
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

export function hashPasscode(passcode: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(passcode, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPasscodeHash(passcode: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, hexKey] = parts;
  if (!salt || !hexKey) return false;
  const expected = Buffer.from(hexKey, 'hex');
  const actual = crypto.scryptSync(passcode, salt, 64);
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

export function verifyEnvPasscode(candidate: string, configured: string): boolean {
  const a = crypto.createHash('sha256').update(candidate, 'utf8').digest();
  const b = crypto.createHash('sha256').update(configured, 'utf8').digest();
  return crypto.timingSafeEqual(a, b);
}

export function createOAuthState(): { state: string; nonce: string } {
  const now = Date.now();
  for (const [key, entry] of pendingStates.entries()) {
    if (entry.expiresAt <= now) pendingStates.delete(key);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldestKey = pendingStates.keys().next().value;
    if (!oldestKey) break;
    pendingStates.delete(oldestKey);
  }
  const state = crypto.randomBytes(32).toString('hex');
  const nonce = crypto.randomBytes(32).toString('hex');
  pendingStates.set(state, {
    nonceHash: sha256Hex(nonce),
    expiresAt: now + STATE_TTL_MS,
  });
  return { state, nonce };
}

export function consumeOAuthState(
  incomingState: string | undefined,
  cookieNonce: string | undefined,
): boolean {
  if (!incomingState || !cookieNonce) return false;
  const entry = pendingStates.get(incomingState);
  if (!entry) return false;
  pendingStates.delete(incomingState);
  if (entry.expiresAt <= Date.now()) return false;

  const expectedBuf = Buffer.from(entry.nonceHash, 'utf8');
  const actualBuf = Buffer.from(sha256Hex(cookieNonce), 'utf8');
  return (
    expectedBuf.length === actualBuf.length &&
    crypto.timingSafeEqual(expectedBuf, actualBuf)
  );
}

export function createSession(): string {
  const now = Date.now();
  for (const [key, entry] of sessions.entries()) {
    if (entry.expiresAt <= now) sessions.delete(key);
  }
  while (sessions.size >= MAX_SESSIONS) {
    const oldestKey = sessions.keys().next().value;
    if (!oldestKey) break;
    sessions.delete(oldestKey);
  }
  const sessionId = crypto.randomBytes(32).toString('hex');
  sessions.set(sessionId, { createdAt: now, expiresAt: now + SESSION_TTL_MS });
  return sessionId;
}

export function isValidSession(sessionId: string | undefined): boolean {
  if (!sessionId) return false;
  const entry = sessions.get(sessionId);
  if (!entry) return false;
  if (entry.expiresAt <= Date.now()) {
    sessions.delete(sessionId);
    return false;
  }
  return true;
}

export function deleteSession(sessionId: string | undefined): void {
  if (sessionId) sessions.delete(sessionId);
}

export function clearAllSessions(): void {
  sessions.clear();
}

export function renderOAuthCallbackHtml(success: boolean, errorMessage?: string): string {
  const payload = success
    ? { type: 'OAUTH_AUTH_SUCCESS' }
    : { type: 'OAUTH_AUTH_ERROR', error: errorMessage || 'Authentication failed' };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const statusText = success
    ? 'تم ربط قناة يوتيوب بنجاح. سيتم إغلاق هذه النافذة تلقائياً.'
    : 'تعذر إتمام الربط. يمكنك إغلاق هذه النافذة والمحاولة مرة أخرى.';

  return `<!doctype html>
<html lang="ar" dir="rtl">
  <head><meta charset="utf-8" /><title>YouTube OAuth</title></head>
  <body style="background:#090D16;color:#F8FAFC;font-family:sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;">
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          window.close();
        } else {
          window.location.href = '/';
        }
      })();
    </script>
    <p>${statusText}</p>
  </body>
</html>`;
}

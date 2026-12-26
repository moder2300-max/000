import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { WebSocket } from 'ws';

// Isolate test database & master key inside a temporary directory before importing server modules
const tempDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'obs-party-sec-'));
process.env['OBS_DATA_DIR'] = tempDataDir;
process.env['OBS_TEST_NO_AUTOSTART'] = '1';
process.env['GOOGLE_CLIENT_ID'] = 'test_google_client_id_secret';
process.env['GOOGLE_CLIENT_SECRET'] = 'test_google_client_secret_value';
delete process.env['DASHBOARD_PASSCODE'];

const { SERVER_HOST, startAppServer } = await import('../server.ts');
const {
  getDatabase,
  enqueueChatDisplayMessage,
  getNextChatDisplayMessage,
  acknowledgeChatDisplayMessage,
  getChatDisplayQueueCount,
  getOAuthCreds,
  getSettings,
  recordRealDonationEvent,
  runInTransaction,
  saveOAuthCreds,
  updateSettings,
} = await import('../server/db.ts');

let server: http.Server;
let port = 0;
let baseUrl = '';
let wsBaseUrl = '';
let sessionCookie = '';
let overlayToken = '';

function extractSessionCookie(res: Response): string {
  const raw = res.headers.get('set-cookie') || '';
  const match = /obs_oauth_session=([^;]+)/.exec(raw);
  assert.ok(match && match[1], 'Expected obs_oauth_session cookie to be set');
  return `obs_oauth_session=${match[1]}`;
}

function rawHttpRequest(options: {
  method?: string;
  path: string;
  headers?: Record<string, string>;
  body?: string;
}): Promise<{ statusCode: number; headers: http.IncomingHttpHeaders; body: string }> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        host: '127.0.0.1',
        port,
        method: options.method || 'GET',
        path: options.path,
        headers: options.headers,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => {
          resolve({
            statusCode: res.statusCode ?? 0,
            headers: res.headers,
            body: Buffer.concat(chunks).toString('utf8'),
          });
        });
      },
    );
    req.on('error', reject);
    if (options.body) req.write(options.body);
    req.end();
  });
}

function expectWsRejected(
  wsPath: string,
  headers?: Record<string, string>,
): Promise<number> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`${wsBaseUrl}${wsPath}`, { headers });
    ws.on('unexpected-response', (_req, res) => {
      resolve(res.statusCode ?? 0);
    });
    ws.on('open', () => {
      ws.close();
      reject(new Error(`Expected WebSocket ${wsPath} to be rejected, but it opened`));
    });
    ws.on('error', () => {
      // Handled via unexpected-response or close
    });
  });
}

function connectWsAndReceiveInit(
  wsPath: string,
  headers?: Record<string, string>,
): Promise<{ ws: WebSocket; initMsg: Record<string, unknown> }> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`${wsBaseUrl}${wsPath}`, { headers });
    const timer = setTimeout(() => {
      ws.close();
      reject(new Error(`Timed out waiting for init message on ${wsPath}`));
    }, 4000);
    ws.on('message', (data) => {
      clearTimeout(timer);
      const parsed = JSON.parse(data.toString()) as Record<string, unknown>;
      resolve({ ws, initMsg: parsed });
    });
    ws.on('unexpected-response', (_req, res) => {
      clearTimeout(timer);
      reject(new Error(`Unexpected WS rejection ${res.statusCode} on ${wsPath}`));
    });
    ws.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

before(async () => {
  const started = await startAppServer({ port: 0, skipVite: true, manageSignals: false });
  server = started.httpServer;
  port = started.port;
  process.env['PORT'] = String(port);
  baseUrl = `http://127.0.0.1:${port}`;
  wsBaseUrl = `ws://127.0.0.1:${port}`;
  overlayToken = getSettings().overlayToken;
});

after(async () => {
  if (server) {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
  fs.rmSync(tempDataDir, { recursive: true, force: true });
});

describe('OBS DONATION PARTY Security Hardening Suite', () => {
  test('1. Binds HTTP server strictly to 127.0.0.1, never 0.0.0.0', () => {
    assert.equal(SERVER_HOST, '127.0.0.1');
    const addr = server.address();
    assert.ok(addr && typeof addr === 'object');
    assert.equal(addr.address, '127.0.0.1');

    const serverSrc = fs.readFileSync(path.resolve(process.cwd(), 'server.ts'), 'utf8');
    assert.ok(!serverSrc.includes("'0.0.0.0'"), 'server.ts must not bind to 0.0.0.0');
  });

  test('2. Blocks all protected dashboard, settings, events, leaderboard, battle, and upload APIs when unauthenticated', async () => {
    const protectedEndpoints: Array<{ method: string; path: string; body?: unknown }> = [
      { method: 'GET', path: '/api/settings' },
      { method: 'PUT', path: '/api/settings', body: { muted: true } },
      { method: 'POST', path: '/api/settings/regenerate-token' },
      { method: 'GET', path: '/api/events' },
      { method: 'GET', path: '/api/leaderboard' },
      { method: 'GET', path: '/api/donor-battle' },
      { method: 'POST', path: '/api/stream/new-session' },
      { method: 'POST', path: '/api/test-event', body: { eventType: 'super_chat' } },
      { method: 'POST', path: '/api/alerts/replay' },
      { method: 'POST', path: '/api/alerts/clear' },
      { method: 'POST', path: '/api/test-battle', body: { action: 'rally' } },
      { method: 'POST', path: '/api/upload', body: { mimeType: 'image/png', base64Data: 'AA==' } },
      { method: 'GET', path: '/api/overlay/verify' },
      { method: 'GET', path: '/api/download-source' },
      { method: 'GET', path: '/api/auth/status' },
      { method: 'GET', path: '/api/auth/url' },
      { method: 'POST', path: '/api/auth/logout' },
      { method: 'POST', path: '/api/youtube/refresh-poll' },
    ];

    for (const ep of protectedEndpoints) {
      const res = await fetch(`${baseUrl}${ep.path}`, {
        method: ep.method,
        headers: {
          Origin: baseUrl,
          ...(ep.body ? { 'Content-Type': 'application/json' } : {}),
        },
        body: ep.body ? JSON.stringify(ep.body) : undefined,
      });
      assert.equal(
        res.status,
        401,
        `Expected 401 Unauthorized for unauthenticated ${ep.method} ${ep.path}, got ${res.status}`,
      );
    }
  });

  test('3. Enforces first-run passcode setup, rejects weak/wrong passcodes, and issues working session cookies', async () => {
    const initial = await (await fetch(`${baseUrl}/api/auth/session`)).json() as {
      authenticated: boolean;
      setupRequired: boolean;
    };
    assert.equal(initial.authenticated, false);
    assert.equal(initial.setupRequired, true);

    // Reject weak passcode
    const weakRes = await fetch(`${baseUrl}/api/auth/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: baseUrl },
      body: JSON.stringify({ passcode: '1234' }),
    });
    assert.equal(weakRes.status, 400);

    // Complete first-run setup
    const setupRes = await fetch(`${baseUrl}/api/auth/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: baseUrl },
      body: JSON.stringify({ passcode: 'StrongLocalPass#2026' }),
    });
    assert.equal(setupRes.status, 200);
    sessionCookie = extractSessionCookie(setupRes);

    // Repeat setup must fail with 409 Conflict
    const repeatSetup = await fetch(`${baseUrl}/api/auth/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: baseUrl },
      body: JSON.stringify({ passcode: 'AnotherPass#2026' }),
    });
    assert.equal(repeatSetup.status, 409);

    // Wrong login fails with 401
    const badLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: baseUrl },
      body: JSON.stringify({ passcode: 'WrongPasscode123' }),
    });
    assert.equal(badLogin.status, 401);

    // Authenticated requests succeed
    for (const pathCheck of ['/api/settings', '/api/events', '/api/leaderboard', '/api/donor-battle']) {
      const okRes = await fetch(`${baseUrl}${pathCheck}`, {
        headers: { Cookie: sessionCookie },
      });
      assert.equal(okRes.status, 200, `Expected 200 for authenticated ${pathCheck}`);
    }
  });

  test('4. Rejects unknown WebSocket/SSE roles and enforces role-specific dashboard session vs overlay token', async () => {
    // Unknown or missing WS roles
    assert.equal(await expectWsRejected('/ws?role=admin'), 401);
    assert.equal(await expectWsRejected('/ws'), 401);

    // Dashboard WS without session cookie -> 401
    assert.equal(await expectWsRejected('/ws?role=dashboard'), 401);

    // Overlay WS without token or wrong token -> 401
    assert.equal(await expectWsRejected('/ws?role=overlay'), 401);
    assert.equal(await expectWsRejected('/ws?role=overlay&token=wrong_token_abc'), 401);

    // Unknown or unauthorized SSE
    const sseUnknown = await fetch(`${baseUrl}/api/events/stream?role=admin`);
    assert.equal(sseUnknown.status, 401);

    const sseDashUnauth = await fetch(`${baseUrl}/api/events/stream?role=dashboard`);
    assert.equal(sseDashUnauth.status, 401);

    const sseOverlayUnauth = await fetch(`${baseUrl}/api/events/stream?role=overlay`);
    assert.equal(sseOverlayUnauth.status, 401);

    const sseOverlayBad = await fetch(`${baseUrl}/api/events/stream?role=overlay&token=bad`);
    assert.equal(sseOverlayBad.status, 401);

    // Valid Dashboard WS & Valid Overlay WS succeed and NEVER expose overlayToken
    const dashConn = await connectWsAndReceiveInit('/ws?role=dashboard', {
      Cookie: sessionCookie,
      Origin: baseUrl,
    });
    const ovConn = await connectWsAndReceiveInit(`/ws?role=overlay&token=${overlayToken}`);

    assert.equal(dashConn.initMsg['type'], 'init');
    assert.equal(ovConn.initMsg['type'], 'init');

    const dashSettings = dashConn.initMsg['settings'] as Record<string, unknown>;
    const ovSettings = ovConn.initMsg['settings'] as Record<string, unknown>;
    assert.equal('overlayToken' in dashSettings, false, 'Dashboard WS must not expose overlayToken');
    assert.equal('overlayToken' in ovSettings, false, 'Overlay WS must not expose overlayToken');

    dashConn.ws.close();
    ovConn.ws.close();

    // Valid SSE succeeds for both dashboard session and overlay token, and omits overlayToken
    const ctrlDash = new AbortController();
    const sseDashOk = await fetch(`${baseUrl}/api/events/stream?role=dashboard`, {
      headers: { Cookie: sessionCookie },
      signal: ctrlDash.signal,
    });
    assert.equal(sseDashOk.status, 200);
    const readerDash = sseDashOk.body!.getReader();
    const firstChunkDash = new TextDecoder().decode((await readerDash.read()).value);
    assert.ok(!firstChunkDash.includes(overlayToken), 'SSE must not expose overlayToken');
    ctrlDash.abort();

    const ctrlOv = new AbortController();
    const sseOvOk = await fetch(`${baseUrl}/api/events/stream?role=overlay&token=${overlayToken}`, {
      signal: ctrlOv.signal,
    });
    assert.equal(sseOvOk.status, 200);
    const readerOv = sseOvOk.body!.getReader();
    const firstChunkOv = new TextDecoder().decode((await readerOv.read()).value);
    assert.ok(!firstChunkOv.includes(overlayToken), 'Overlay SSE must not expose overlayToken');
    ctrlOv.abort();
  });

  test('5. Never exposes overlayToken, OAuth tokens, or client secrets on bootstrap or status endpoints, and encrypts stored OAuth tokens at rest', async () => {
    await saveOAuthCreds({
      channelId: 'UC_TEST_123',
      channelTitle: 'Test Channel',
      channelThumbnail: null,
      accessToken: 'ya29.plaintext_access_token_should_be_encrypted',
      refreshToken: '1//plaintext_refresh_token_should_be_encrypted',
      expiresAt: Date.now() + 3600_000,
      scope: 'https://www.googleapis.com/auth/youtube.readonly',
    });

    // Verify raw SQLite row is encrypted and does NOT contain plaintext
    const rawDb = new DatabaseSync(path.join(tempDataDir, 'obs-donation-party.db'), { readOnly: true });
    const rawRow = rawDb
      .prepare('SELECT access_token, refresh_token FROM oauth_credentials WHERE id = ?')
      .get('primary') as { access_token: string; refresh_token: string };
    rawDb.close();

    assert.ok(
      rawRow.access_token.startsWith('dpapi:v1:') || rawRow.access_token.startsWith('aesgcm:v1:'),
      'Access token must be encrypted at rest',
    );
    assert.ok(!rawRow.access_token.includes('ya29.plaintext_access_token'));
    assert.ok(
      rawRow.refresh_token.startsWith('dpapi:v1:') || rawRow.refresh_token.startsWith('aesgcm:v1:'),
      'Refresh token must be encrypted at rest',
    );
    assert.ok(!rawRow.refresh_token.includes('plaintext_refresh_token'));

    // Verify server decryption helper recovers original tokens
    const decrypted = getOAuthCreds();
    assert.equal(decrypted?.accessToken, 'ya29.plaintext_access_token_should_be_encrypted');
    assert.equal(decrypted?.refreshToken, '1//plaintext_refresh_token_should_be_encrypted');

    // Verify overlay bootstrap & auth status never expose tokens/secrets
    const bootRes = await fetch(`${baseUrl}/api/overlay/bootstrap?token=${overlayToken}`);
    assert.equal(bootRes.status, 200);
    const bootText = await bootRes.text();
    for (const secret of [
      overlayToken,
      'ya29.plaintext_access_token_should_be_encrypted',
      '1//plaintext_refresh_token_should_be_encrypted',
      'test_google_client_id_secret',
      'test_google_client_secret_value',
    ]) {
      assert.ok(!bootText.includes(secret), `Bootstrap leaked secret: ${secret}`);
    }

    const statusRes = await fetch(`${baseUrl}/api/auth/status`, {
      headers: { Cookie: sessionCookie },
    });
    assert.equal(statusRes.status, 200);
    const statusText = await statusRes.text();
    for (const secret of [
      overlayToken,
      'ya29.plaintext_access_token_should_be_encrypted',
      '1//plaintext_refresh_token_should_be_encrypted',
      'test_google_client_id_secret',
      'test_google_client_secret_value',
    ]) {
      assert.ok(!statusText.includes(secret), `Auth status leaked secret: ${secret}`);
    }
  });

  test('6. Restricts origin and host validation to localhost and rejects arbitrary X-Forwarded-Host headers', async () => {
    const spoofedForward = await rawHttpRequest({
      method: 'PUT',
      path: '/api/settings',
      headers: {
        Host: `127.0.0.1:${port}`,
        'X-Forwarded-Host': 'evil.attacker.com',
        Origin: 'http://evil.attacker.com',
        Cookie: sessionCookie,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ muted: true }),
    });
    assert.equal(spoofedForward.statusCode, 403);

    const spoofedHost = await rawHttpRequest({
      method: 'GET',
      path: '/api/auth/session',
      headers: {
        Host: 'evil.attacker.com',
      },
    });
    assert.equal(spoofedHost.statusCode, 403);

    const spoofedOAuthCallback = await rawHttpRequest({
      method: 'GET',
      path: '/auth/callback?error=access_denied',
      headers: {
        Host: 'evil.attacker.com',
      },
    });
    assert.equal(spoofedOAuthCallback.statusCode, 403);

    const crossOriginMutation = await rawHttpRequest({
      method: 'POST',
      path: '/api/test-event',
      headers: {
        Host: `127.0.0.1:${port}`,
        Origin: 'https://evil.example.org',
        Cookie: sessionCookie,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ eventType: 'super_chat' }),
    });
    assert.equal(crossOriginMutation.statusCode, 403);
  });

  test('7. Rejects malformed Base64 and spoofed file content on /api/upload while allowing valid PNG', async () => {
    const malformed = await fetch(`${baseUrl}/api/upload`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: baseUrl,
        Cookie: sessionCookie,
      },
      body: JSON.stringify({
        mimeType: 'image/png',
        base64Data: 'not!valid!base64$$$',
      }),
    });
    assert.equal(malformed.status, 400);

    // Valid base64 encoding of HTML script disguised as image/png -> must fail magic-byte check
    const htmlSpoof = await fetch(`${baseUrl}/api/upload`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: baseUrl,
        Cookie: sessionCookie,
      },
      body: JSON.stringify({
        mimeType: 'image/png',
        base64Data: Buffer.from('<script>alert(1)</script>').toString('base64'),
      }),
    });
    assert.equal(htmlSpoof.status, 400);

    // Valid 1x1 PNG header + body
    const validPng = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
      'base64',
    );
    const okUpload = await fetch(`${baseUrl}/api/upload`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: baseUrl,
        Cookie: sessionCookie,
      },
      body: JSON.stringify({
        mimeType: 'image/png',
        base64Data: `data:image/png;base64,${validPng.toString('base64')}`,
      }),
    });
    assert.equal(okUpload.status, 200);
    const uploaded = (await okUpload.json()) as { url: string };
    const assetRes = await fetch(`${baseUrl}${uploaded.url}`);
    assert.equal(assetRes.status, 200);
    assert.equal(assetRes.headers.get('x-content-type-options'), 'nosniff');
  });

  test('8. Verifies .gitignore excludes data/ and DB files and session logout invalidates access', async () => {
    const gitignore = fs.readFileSync(path.resolve(process.cwd(), '.gitignore'), 'utf8');
    assert.ok(gitignore.includes('data/'));
    assert.ok(gitignore.includes('*.db'));

    // ZIP source download requires auth and returns valid PK zip without .env or data/
    const zipRes = await fetch(`${baseUrl}/api/download-source`, {
      headers: { Cookie: sessionCookie },
    });
    assert.equal(zipRes.status, 200);
    const zipBuf = Buffer.from(await zipRes.arrayBuffer());
    assert.equal(zipBuf.readUInt32LE(0), 0x04034b50);

    // Logout revokes session
    const logoutRes = await fetch(`${baseUrl}/api/auth/session/logout`, {
      method: 'POST',
      headers: { Origin: baseUrl, Cookie: sessionCookie },
    });
    assert.equal(logoutRes.status, 200);

    const afterLogout = await fetch(`${baseUrl}/api/settings`, {
      headers: { Cookie: sessionCookie },
    });
    assert.equal(afterLogout.status, 401);
  });

  test('9. stop.bat validates PID safely, start.bat requires Node 22 x64 + npm ci, and lockfile excludes better-sqlite3', () => {
    const stopBat = fs.readFileSync(path.resolve(process.cwd(), 'stop.bat'), 'utf8');
    const startBat = fs.readFileSync(path.resolve(process.cwd(), 'start.bat'), 'utf8');

    assert.ok(stopBat.includes('server.pid'), 'stop.bat must use server.pid');
    assert.ok(stopBat.includes('Win32_Process'), 'stop.bat must inspect Win32_Process');
    assert.ok(stopBat.includes('CommandLine'), 'stop.bat must verify process CommandLine');
    assert.ok(!stopBat.includes('netstat'), 'stop.bat must not kill arbitrary port 49173 processes via netstat');
    assert.ok(!stopBat.includes(':49173'), 'stop.bat must not target arbitrary listeners on port 49173');

    assert.ok(startBat.includes('maj !== 22'), 'start.bat must require Node.js major version 22');
    assert.ok(startBat.includes("process.arch !== 'x64'"), 'start.bat must require x64 architecture');
    assert.ok(startBat.includes('Installed Node.js:'), 'start.bat must display installed Node.js version');
    assert.ok(startBat.includes('package-lock.json'), 'start.bat must check package-lock.json');
    assert.ok(startBat.includes('npm ci'), 'start.bat must run npm ci when package-lock.json exists');
    assert.ok(startBat.includes('INSTALL_ERR'), 'start.bat must report npm ci exit code and abort on error');
    assert.ok(startBat.includes('exit /b %INSTALL_ERR%'), 'start.bat must not continue if npm ci fails');

    const pkg = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'package.json'), 'utf8')) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    assert.equal(pkg.dependencies?.['better-sqlite3'], undefined, 'better-sqlite3 must be removed');
    assert.equal(pkg.dependencies?.['@types/better-sqlite3'], undefined, '@types/better-sqlite3 must be removed');
    assert.ok((pkg as { engines?: { node?: string } }).engines?.node?.startsWith('>=22.16'), 'package must declare Node.js 22.16+ support');
    assert.ok(pkg.devDependencies?.['@types/node']?.startsWith('^22.'), '@types/node must target Node.js 22');

    const lock = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'package-lock.json'), 'utf8')) as {
      packages?: Record<string, { version?: string }>;
    };
    const lockPkgs = lock.packages || {};
    assert.equal(lockPkgs['node_modules/better-sqlite3'], undefined, 'lockfile must not include better-sqlite3');
    assert.equal(
      lockPkgs['node_modules/@types/better-sqlite3'],
      undefined,
      'lockfile must not include @types/better-sqlite3',
    );
    for (const winPkg of [
      'node_modules/@tailwindcss/oxide-win32-x64-msvc',
      'node_modules/lightningcss-win32-x64-msvc',
      'node_modules/@rolldown/binding-win32-x64-msvc',
      'node_modules/@typescript/typescript-win32-x64',
      'node_modules/@esbuild/win32-x64',
    ]) {
      assert.ok(lockPkgs[winPkg]?.version, `package-lock.json missing Windows x64 package: ${winPkg}`);
    }
  });

  test('10. Source ZIP archive contains code only and excludes data/, SQLite WAL/SHM, keys, uploads, and .env files', async () => {
    const { buildProjectZipBuffer } = await import('../server/zipExport.ts');
    const mockWorkspace = fs.mkdtempSync(path.join(os.tmpdir(), 'obs-zip-clean-'));
    try {
      fs.writeFileSync(path.join(mockWorkspace, 'package.json'), '{}');
      fs.writeFileSync(path.join(mockWorkspace, 'package-lock.json'), '{}');
      fs.writeFileSync(path.join(mockWorkspace, 'server.ts'), '// server');
      fs.mkdirSync(path.join(mockWorkspace, 'src'), { recursive: true });
      fs.writeFileSync(path.join(mockWorkspace, 'src', 'App.tsx'), '// app');
      fs.mkdirSync(path.join(mockWorkspace, 'data', 'uploads'), { recursive: true });
      fs.writeFileSync(path.join(mockWorkspace, 'data', 'obs-donation-party.db'), 'SECRET_DB');
      fs.writeFileSync(path.join(mockWorkspace, 'data', 'obs-donation-party.db-wal'), 'SECRET_WAL');
      fs.writeFileSync(path.join(mockWorkspace, 'data', 'obs-donation-party.db-shm'), 'SECRET_SHM');
      fs.writeFileSync(path.join(mockWorkspace, 'data', '.local-master.key'), 'SECRET_MASTER_KEY');
      fs.writeFileSync(path.join(mockWorkspace, 'data', 'uploads', 'custom.png'), 'UPLOAD_DATA');
      fs.writeFileSync(path.join(mockWorkspace, '.env'), 'GOOGLE_CLIENT_SECRET=SECRET_ENV_VALUE');
      fs.writeFileSync(path.join(mockWorkspace, '.env.local'), 'DASHBOARD_PASSCODE=SECRET_PASS');
      fs.writeFileSync(path.join(mockWorkspace, 'leak.sqlite3'), 'LEAK_SQLITE');

      const zipBuf = buildProjectZipBuffer(mockWorkspace);
      const zipContent = zipBuf.toString('latin1');
      assert.ok(zipContent.includes('server.ts'));
      assert.ok(zipContent.includes('package-lock.json'));
      assert.ok(zipContent.includes('src/App.tsx'));

      for (const forbidden of [
        'obs-donation-party.db',
        'db-wal',
        'db-shm',
        '.local-master.key',
        'SECRET_ENV_VALUE',
        'SECRET_PASS',
        'UPLOAD_DATA',
        'LEAK_SQLITE',
        'SECRET_MASTER_KEY',
      ]) {
        assert.ok(!zipContent.includes(forbidden), `ZIP leaked forbidden item: ${forbidden}`);
      }
    } finally {
      fs.rmSync(mockWorkspace, { recursive: true, force: true });
    }
  });

  test('11. Generates unique 32-byte overlayToken on fresh installs, removes unused @google/genai, and makes zero external Google Fonts requests', () => {
    const dbSrc = fs.readFileSync(path.resolve(process.cwd(), 'server/db.ts'), 'utf8');
    assert.ok(
      dbSrc.includes("crypto.randomBytes(32).toString('hex')"),
      'overlayToken must use crypto.randomBytes(32) per installation',
    );
    assert.ok(/^[0-9a-f]{64}$/.test(overlayToken), 'overlayToken must be 64-char hex (32 random bytes)');

    const pkg = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'package.json'), 'utf8')) as {
      dependencies?: Record<string, string>;
    };
    assert.equal(pkg.dependencies?.['@google/genai'], undefined, 'Unused @google/genai must be removed');
    assert.ok(fs.existsSync(path.resolve(process.cwd(), 'package-lock.json')), 'package-lock.json must exist');

    const indexHtml = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf8');
    const cssSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/index.css'), 'utf8');
    assert.ok(!indexHtml.includes('fonts.googleapis.com'), 'No external Google Fonts requests in index.html');
    assert.ok(!indexHtml.includes('fonts.gstatic.com'), 'No external gstatic font requests in index.html');
    assert.ok(!cssSrc.includes('fonts.googleapis.com'), 'No external Google Fonts imports in src/index.css');
  });

  test('12. Live workspace ZIP and root directory contain zero data/, DB, WAL/SHM, key, PID, or .env files, and verifier rejects forbidden paths', async () => {
    const { assertCleanZipEntryPath, buildProjectZipBuffer, verifyCleanProjectZipBuffer } = await import(
      '../server/zipExport.ts'
    );
    const { resolveDataDir } = await import('../server/dataDir.ts');

    const zipBuf = buildProjectZipBuffer(process.cwd());
    const entries = verifyCleanProjectZipBuffer(zipBuf);
    assert.ok(entries.length > 0, 'ZIP must contain source files');
    for (const rel of entries) {
      const lower = rel.toLowerCase();
      assert.ok(!lower.startsWith('data/'), `ZIP must not contain data/: ${rel}`);
      assert.ok(!lower.startsWith('uploads/'), `ZIP must not contain uploads/: ${rel}`);
      assert.ok(
        !/\.(db|db-wal|db-shm|sqlite|sqlite3|sqlite-wal|sqlite-shm|key|pem|pid|log|zip)$/i.test(lower),
        `ZIP must not contain runtime/DB artifact: ${rel}`,
      );
      if (lower.startsWith('.env')) {
        assert.equal(lower, '.env.example', `Unexpected env file in ZIP: ${rel}`);
      }
    }
    assert.equal(
      fs.existsSync(path.resolve(process.cwd(), 'data')),
      false,
      'Project workspace root must not contain runtime data/ directory',
    );

    for (const badPath of [
      'data/obs-donation-party.db-wal',
      'data/obs-donation-party.db',
      'obs-donation-party.db-shm',
      '.env',
      '.env.local',
      'data/.local-master.key',
      'data/server.pid',
    ]) {
      assert.throws(() => assertCleanZipEntryPath(badPath), /Rejected ZIP export/);
    }

    const prevObs = process.env['OBS_DATA_DIR'];
    const prevRun = process.env['GOOGLE_RUNTIME'];
    const prevAppUrl = process.env['APP_URL'];
    try {
      delete process.env['OBS_DATA_DIR'];
      process.env['GOOGLE_RUNTIME'] = '1';
      assert.ok(
        resolveDataDir().startsWith(os.tmpdir()),
        'Preview runtime must isolate DB/WAL/PID files into OS temp dir',
      );

      delete process.env['GOOGLE_RUNTIME'];
      delete process.env['K_SERVICE'];
      delete process.env['CLOUD_RUN_JOB'];
      process.env['APP_URL'] = 'http://localhost:49173';
      assert.equal(
        resolveDataDir(),
        path.resolve(process.cwd(), 'data'),
        'Local Windows/desktop runs must store DB locally in ./data',
      );
    } finally {
      if (prevObs !== undefined) process.env['OBS_DATA_DIR'] = prevObs;
      if (prevRun !== undefined) process.env['GOOGLE_RUNTIME'] = prevRun;
      if (prevAppUrl !== undefined) process.env['APP_URL'] = prevAppUrl;
      else delete process.env['APP_URL'];
    }
  });

  test('13. node:sqlite initializes tables, indexes, WAL mode, foreign keys, and persists settings', () => {
    const db = getDatabase();

    const walRow = db.prepare('PRAGMA journal_mode').get() as { journal_mode: string };
    assert.equal(walRow.journal_mode.toLowerCase(), 'wal', 'SQLite must run in WAL mode');

    const fkRow = db.prepare('PRAGMA foreign_keys').get() as { foreign_keys: number };
    assert.equal(fkRow.foreign_keys, 1, 'SQLite foreign_keys enforcement must be enabled');

    const tables = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
      .all()
      .map((r) => String(r['name']));
    for (const tableName of [
      'settings',
      'oauth_credentials',
      'stream_sessions',
      'real_events',
      'supporters',
      'chat_display_queue',
    ]) {
      assert.ok(tables.includes(tableName), `Missing expected SQLite table: ${tableName}`);
    }

    const indexes = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'index'")
      .all()
      .map((r) => String(r['name']));
    for (const idxName of [
      'idx_real_events_created_at',
      'idx_real_events_stream',
      'idx_real_events_supporter',
      'idx_chat_display_queue_order',
    ]) {
      assert.ok(indexes.includes(idxName), `Missing expected SQLite index: ${idxName}`);
    }

    // Verify foreign key constraint enforcement on the live connection
    db.exec(`
      CREATE TEMP TABLE fk_parent_test (id TEXT PRIMARY KEY);
      CREATE TEMP TABLE fk_child_test (
        id TEXT PRIMARY KEY,
        parent_id TEXT NOT NULL REFERENCES fk_parent_test(id)
      );
    `);
    assert.throws(
      () => db.prepare('INSERT INTO fk_child_test (id, parent_id) VALUES (?, ?)').run('c1', 'missing_parent'),
      /FOREIGN KEY/i,
      'Foreign key violation must be rejected',
    );
    db.exec('DROP TABLE fk_child_test; DROP TABLE fk_parent_test;');

    // Settings persistence round-trip
    const updated = updateSettings({
      customBannerTitle: 'بطولة الداعمين 26',
      minDonationAmount: 25,
      customLogoUrl: null,
    });
    assert.equal(updated.customBannerTitle, 'بطولة الداعمين 26');
    const reloaded = getSettings();
    assert.equal(reloaded.customBannerTitle, 'بطولة الداعمين 26');
    assert.equal(reloaded.minDonationAmount, 25);
    assert.equal(reloaded.customLogoUrl, null);
  });

  test('14. node:sqlite supporter updates, duplicate event prevention, and transaction rollback work atomically', () => {
    const db = getDatabase();
    const baseEvent = {
      id: 'ev_mig_1',
      youtubeEventId: 'yt_mig_unique_1',
      streamSessionId: null,
      eventType: 'super_chat' as const,
      supporterChannelId: 'UC_MIG_SUPPORTER_1',
      supporterName: 'طارق الداعم',
      supporterAvatar: null,
      amountDisplay: '150 EGP',
      amountNumeric: 150,
      currency: 'EGP',
      message: 'دعم رائع',
      isTest: false,
      intensity: 'medium' as const,
      animationStyle: 'epic_gold' as const,
      publishedAt: '2026-12-11T16:00:00.000Z',
      createdAt: '2026-12-11T16:00:00.000Z',
    };

    const first = recordRealDonationEvent(baseEvent);
    assert.equal(first.inserted, true);

    // Duplicate youtubeEventId must be ignored without incrementing supporter totals
    const duplicate = recordRealDonationEvent({ ...baseEvent, id: 'ev_mig_1_dup' });
    assert.equal(duplicate.inserted, false);

    // Second unique event updates supporter totals and event count
    const second = recordRealDonationEvent({
      ...baseEvent,
      id: 'ev_mig_2',
      youtubeEventId: 'yt_mig_unique_2',
      amountDisplay: '250 EGP',
      amountNumeric: 250,
    });
    assert.equal(second.inserted, true);

    const sup = db
      .prepare('SELECT primary_amount, event_count, highest_single_amount FROM supporters WHERE channel_id = ?')
      .get('UC_MIG_SUPPORTER_1') as {
      primary_amount: number;
      event_count: number;
      highest_single_amount: number;
    };
    assert.equal(sup.primary_amount, 400);
    assert.equal(sup.event_count, 2);
    assert.equal(sup.highest_single_amount, 250);

    // Explicit BEGIN IMMEDIATE / ROLLBACK must revert all writes inside failed transaction
    assert.throws(() => {
      runInTransaction(() => {
        db.prepare('INSERT INTO settings (key, value) VALUES (?, ?)').run('tx_rollback_key', 'should_not_persist');
        throw new Error('Simulated mid-transaction failure');
      });
    }, /Simulated mid-transaction failure/);

    const rolledBack = db
      .prepare('SELECT value FROM settings WHERE key = ?')
      .get('tx_rollback_key');
    assert.equal(rolledBack, undefined, 'Rolled back transaction must not persist data');
  });

  test('15. Live chat display queue is durable FIFO and deletes only after head acknowledgement', async () => {
    const db = getDatabase();
    db.prepare('DELETE FROM chat_display_queue').run();
    const first = { id: 'queue_msg_1', authorName: 'الأول', authorAvatar: null, authorChannelId: 'UC1', text: 'رسالة أولى', publishedAt: '2026-12-21T00:00:00.000Z' };
    const second = { id: 'queue_msg_2', authorName: 'الثاني', authorAvatar: null, authorChannelId: 'UC2', text: 'رسالة ثانية', publishedAt: '2026-12-21T00:00:01.000Z' };
    assert.equal(enqueueChatDisplayMessage(first), true);
    assert.equal(enqueueChatDisplayMessage(second), true);
    assert.equal(enqueueChatDisplayMessage(first), false, 'duplicate message IDs must not enqueue twice');
    assert.equal(getChatDisplayQueueCount(), 2);
    assert.deepEqual(getNextChatDisplayMessage(), first);
    assert.equal(acknowledgeChatDisplayMessage(second.id), false, 'a later message cannot be acknowledged ahead of the queue head');
    assert.equal(getChatDisplayQueueCount(), 2, 'fetching a message must not remove it');
    assert.equal(acknowledgeChatDisplayMessage(first.id), true);
    assert.deepEqual(getNextChatDisplayMessage(), second);
    assert.equal(acknowledgeChatDisplayMessage(second.id), true);
    assert.equal(acknowledgeChatDisplayMessage(second.id), true, 'repeated ACK after a lost response must be idempotent');
    assert.equal(getNextChatDisplayMessage(), null);
    assert.equal(getChatDisplayQueueCount(), 0);

    const invalidToken = await fetch(`${baseUrl}/api/overlay/chat-queue/next?token=invalid`);
    assert.equal(invalidToken.status, 401);
    const invalidAck = await fetch(`${baseUrl}/api/overlay/chat-queue/ack?token=invalid`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: 'route_msg' }),
    });
    assert.equal(invalidAck.status, 401);

    assert.equal(enqueueChatDisplayMessage({ ...first, id: 'route_msg' }), true);
    const validNext = await fetch(`${baseUrl}/api/overlay/chat-queue/next?token=${encodeURIComponent(overlayToken)}`);
    assert.equal(validNext.status, 200);
    assert.deepEqual((await validNext.json()).message, { ...first, id: 'route_msg' });
    assert.equal(getChatDisplayQueueCount(), 1, 'GET must leave the message in the durable queue');
    const validAck = await fetch(`${baseUrl}/api/overlay/chat-queue/ack?token=${encodeURIComponent(overlayToken)}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: 'route_msg' }),
    });
    assert.equal(validAck.status, 200);
    assert.equal(getChatDisplayQueueCount(), 0, 'ACK after display must delete the message');
  });

});



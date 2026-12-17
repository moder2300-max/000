# Security Summary

**Reviewed Files**: 12  
**Issues Resolved**: 8

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Network Binding | `server.ts` | 539 | HTTP server bound to `0.0.0.0`, exposing local dashboard and control endpoints across LAN interfaces. | High | Fixed | Bound server strictly to `127.0.0.1` (`SERVER_HOST = '127.0.0.1'`). |
| Missing Route Authentication | `server.ts` | 216 | Dashboard management, settings, events, leaderboard, battle, test, and upload endpoints lacked server-side session checks. | High | Fixed | Enforced `requireDashboardSession` (`isValidSession`) across all dashboard, settings, event, leaderboard, battle, upload, verification, and export routes, backed by `scrypt` passcode setup/login. |
| Overlay Token Exposure | `server/realtime.ts` | 108 | WebSocket `init` / `settings_update` and `/api/overlay/bootstrap` serialized `overlayToken` inside `settings`. | High | Fixed | Added `sanitizeSettingsForPublic` to strip `overlayToken` from all overlay bootstrap, WebSocket, and SSE payloads. |
| Weak WebSocket & SSE Authorization | `server/realtime.ts` | 87 | Unknown realtime roles could connect without validation and loopback overlays bypassed token verification. | High | Fixed | Added `authorizeRealtimeConnection` to reject unknown roles (`401`), require valid session cookies for `role=dashboard`, and require valid `overlayToken` for `role=overlay` on both WebSocket and SSE. |
| Plaintext OAuth Token Storage | `server/db.ts` | 240 | Google OAuth `access_token` and `refresh_token` were stored in plaintext inside SQLite. | High | Fixed | Added `server/tokenCrypto.ts` to encrypt tokens at rest using Windows DPAPI (`CurrentUser`) on Windows and AES-256-GCM with an isolated runtime key (`0o600`) on non-Windows hosts. |
| Forwarded Host Spoofing | `server/oauthHelpers.ts` | 69 | `trust proxy` and `x-forwarded-host` were accepted during origin validation. | Medium | Fixed | Disabled `trust proxy`, rejected `x-forwarded-host` headers, and restricted `Host`, `Origin`, and OAuth callbacks strictly to `localhost` / `127.0.0.1`. |
| Unvalidated Upload Payloads | `server.ts` | 436 | `/api/upload` relied on permissive Base64 decoding without strict MIME or magic-byte file verification. | Medium | Fixed | Enforced strict Base64 syntax/padding checks, data-URL MIME matching, magic-byte signature validation, and `X-Content-Type-Options: nosniff` on `/api/assets/*`. |
| Unignored Local Data | `.gitignore` | 1 | `data/` and SQLite `.db` files were not explicitly listed in `.gitignore`. | Low | Fixed | Added `data/`, `*.db`, `*.db-shm`, `*.db-wal`, `*.sqlite`, and `*.sqlite3` to `.gitignore`. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Localhost Binding | `server.ts` | Binds strictly to `127.0.0.1` and verifies `Host` headers are `localhost` or `127.0.0.1`. |
| Session & Passcode Storage | `server/oauthHelpers.ts` | Passcodes are hashed with per-user random salt using `crypto.scryptSync` and verified in constant time; sessions use `HttpOnly` cookies. |
| Database Queries | `server/db.ts` | All SQLite queries use `better-sqlite3` prepared statements with bound parameters. |
| External Network Requests | `server/youtubeService.ts` | Outbound server fetches communicate exclusively with `accounts.google.com`, `oauth2.googleapis.com`, and `www.googleapis.com/youtube/v3/*`. |
| Package Dependencies | `package.json` | Verified via `bun audit` across 267 packages with 0 known vulnerabilities. |

## PoC Verification

### 1. Unauthorized API & WebSocket/SSE Access
#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Session & Realtime Role Authorization |
| Impact | High |
| Affected File | `server.ts`, `server/realtime.ts` |
| Test Scenario | Unauthenticated `GET /api/settings`, `GET /api/events`, `POST /api/upload`, `ws://127.0.0.1/ws?role=admin`, and `ws://127.0.0.1/ws?role=overlay` (no token) |

#### How It Was Fixed
Added `requireDashboardSession` on all dashboard/settings/event/leaderboard/battle/upload endpoints and `authorizeRealtimeConnection` on both `/ws` upgrades and `/api/events/stream`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Unauthenticated requests hit protected HTTP routes or `/ws` / `/api/events/stream` | Enters auth guard |
| 2 | `requireDashboardSession` checks `isValidSession(sid)`; `authorizeRealtimeConnection` rejects unknown roles and missing/invalid tokens or sessions | Access denied |
| 3 | Final result | **Handled Safely (`401 Unauthorized`)** |

#### Conclusion
**Fix Verified** - Verified by `tests/security.test.ts` (Tests 2, 4, and 8), confirming all 18 protected endpoints and unauthorized WebSocket/SSE connections return `401`.

### 2. Token Non-Exposure & Encrypted OAuth Storage
#### Summary
| Field | Value |
|---|---|
| Issue Type | Secret Exposure & Plaintext Credential Storage |
| Impact | High |
| Affected File | `server/db.ts`, `server/tokenCrypto.ts`, `server/realtime.ts` |
| Test Scenario | Saving OAuth credentials in SQLite, inspecting raw `oauth_credentials` table, and inspecting WebSocket/SSE `init` and `/api/overlay/bootstrap` |

#### How It Was Fixed
Encrypted OAuth tokens via `encryptSecret` before inserting into SQLite and stripped `overlayToken` via `sanitizeSettingsForPublic` before sending settings over `/api/overlay/bootstrap`, WebSocket, or SSE.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `saveOAuthCreds` passes tokens through `encryptSecret` (`dpapi:v1:` on Windows, `aesgcm:v1:` on non-Windows) | Plaintext never hits disk |
| 2 | Overlay bootstrap, WebSocket `init`, and SSE `init` call `sanitizeSettingsForPublic(getSettings())` | `overlayToken` stripped |
| 3 | Final result | **Handled Safely (Encrypted at rest, zero secret exposure)** |

#### Conclusion
**Fix Verified** - Verified by `tests/security.test.ts` (Test 5), confirming raw SQLite values are encrypted and neither bootstrap, auth status, WebSocket, nor SSE payloads contain secrets.

### 3. Spoofed Forwarded Host & Malformed Upload Content
#### Summary
| Field | Value |
|---|---|
| Issue Type | Origin/Host Validation Bypass & Unvalidated File Upload |
| Impact | Medium |
| Affected File | `server/oauthHelpers.ts`, `server.ts` |
| Test Scenario | Requests with `X-Forwarded-Host: evil.attacker.com` and `POST /api/upload` with malformed Base64 or HTML bytes labeled `image/png` |

#### How It Was Fixed
Rejected any request carrying `x-forwarded-host` or non-localhost `Host`/`Origin` headers, and added strict Base64 roundtrip checks plus magic-byte verification in `decodeStrictBase64Upload`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Requests with spoofed host/origin reach `requireLocalHost` / `isAllowedRequestOrigin`; bad uploads reach `decodeStrictBase64Upload` | Guard triggered |
| 2 | Spoofed host/origin returns `403 Forbidden`; invalid Base64 or non-PNG magic bytes return `400 Bad Request` | Rejected prior to mutation or disk write |
| 3 | Final result | **Handled Safely (`403` / `400` enforced)** |

#### Conclusion
**Fix Verified** - Verified by `tests/security.test.ts` (Tests 6 and 7).

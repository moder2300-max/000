# OBS Donation Party — v15 Chat Studio + OBS Test Preview + Quota Shortcut

This release is based on v13 PRELIVE-CHAT and adds ordinary YouTube live-chat message forwarding plus a dedicated OBS chat overlay/editor.

## v15 additions
- Homepage shortcut opens the exact YouTube Data API v3 quota page for project `ultra-physics-517511-f9` and Google account selector `authuser=3`.
- Live Chat Editor includes an OBS test-preview URL for normal, long, and emoji test messages; the overlay renders these locally without opening a YouTube realtime connection.
- Existing chat editor controls, overlay token flow, OAuth, database, and other features are retained.

## v14 additions
- Ordinary `textMessageEvent` messages are forwarded separately from donation events and do not enter donor totals or leaderboards.
- New dashboard section: **محرر المحادثة المباشرة**.
- Five themes, font family and sizing, text/background colors, box width and position, duration, entrance motion, and optional soft notification tone.
- New OBS browser source route: `/overlay/chat` (the editor provides a tokenized URL).

## Upgrade safety
Keep your existing v13 folder untouched. Copy your `.env` and `data` folder into this new folder only when you are ready to use v14. Never share `.env` or OAuth credentials.

## Important test note
YouTube may not replay older chat messages on first connection; the app suppresses the initial backlog and forwards newly arriving comments. Verify with a new message from a second account.

All existing v13 project files and features are retained; this release adds files and targeted chat handling changes.
# OBS DONATION PARTY

## v16.2.8 — Node.js 22 and durable FIFO chat display

- Incoming YouTube text chat messages are written to a SQLite FIFO queue in the same transaction as message deduplication and stream resume-token persistence.
- The OBS chat overlay displays exactly one message at a time for its configured duration (default 7 seconds).
- The overlay fetches only the queue head; it does not delete it when fetched. It acknowledges deletion only after the display duration finishes.
- If OBS or the browser source disconnects, unacknowledged messages remain queued and are resumed in order after reconnect/restart.
- The queue is local to the machine and is not sent to YouTube; reading/acknowledging it does not consume YouTube Data API quota.
- Dashboard realtime chat notifications remain available independently of the OBS display queue.
- Test chat messages are inserted into the same FIFO queue.

**Storage behavior:** pending messages are persisted in the local SQLite database until displayed and acknowledged. Displayed messages are deleted from the queue. The existing `seen_chat_messages` table remains a separate deduplication index with its own retention policy. The queue can grow if chat arrives faster than the configured display rate; monitor free disk space during very busy streams.

## طريقة العمل الموصى بها
- **تبويب 1 في المتصفح**: `YouTube Studio` لمتابعة الشات والتفاعل مع المشاهدين.
- **تبويب 2 في المتصفح**: لوحة تحكم `OBS DONATION PARTY` على الرابط `http://localhost:49173`.
- **برنامج OBS Studio**: يضيف مصادر متصفح محلية (`Browser Source`) مباشرة من `http://localhost:49173/overlay/...`.

## 1. التشغيل والإيقاف على Windows 10 (64-bit)
1. ثبّت **Node.js 22.16+ (64-bit / x64)** من [nodejs.org](https://nodejs.org/) (يستخدم `node:sqlite` المدمج بدون الحاجة لأدوات Visual Studio C++ Build Tools).
2. شغّل ملف **`start.bat`** بنقرتين:
   - يثبّت الحزم تلقائياً في أول تشغيل.
   - ينشئ ملف `.env` من `.env.example` إذا لم يكن موجوداً.
   - يبني الواجهة ويشغّل خادم Node.js مقيداً على `127.0.0.1:49173` فقط.
   - يفتح لوحة التحكم تلقائياً في متصفحك على `http://localhost:49173`.
3. في أول زيارة لـ `http://localhost:49173`، سيُطلب منك إنشاء رمز حماية محلي (8 أحرف على الأقل) لحماية لوحة التحكم وروابط OBS وسجل الداعمين.
4. لإيقاف الخادم في أي وقت، شغّل ملف **`stop.bat`**.
5. لتشغيل اختبارات الأمان محلياً: `npm run test:security`.

## 2. إعداد Google Cloud OAuth & YouTube Data API v3 (محلياً)
1. افتح [Google Cloud Console](https://console.cloud.google.com/) وأنشئ مشروعاً جديداً.
2. فعّل **YouTube Data API v3**.
3. من **OAuth consent screen** اختر `External` وأضف بريد قناتك ضمن **Test Users**.
4. من **Credentials** أنشئ **OAuth Client ID** من نوع **Web application**.
5. أضف رابط الاستقبال المحلي التالي في **Authorized redirect URIs**:
   ```text
   http://localhost:49173/auth/callback
   ```
6. انسخ `Client ID` و `Client Secret` وضعهما في ملف `.env`:
   ```env
   PORT="49173"
   DASHBOARD_PASSCODE=""
   GOOGLE_CLIENT_ID="your-client-id"
   GOOGLE_CLIENT_SECRET="your-client-secret"
   ```

## 3. الإضافة داخل OBS Studio
1. في OBS افتح قائمة **Sources** واضغط **+** ثم اختر **Browser**.
2. انسخ الرابط المحمي من تبويب **روابط OBS والأدلة** في لوحة التحكم:
   - `http://localhost:49173/overlay/alerts?token=...` (التنبيهات الرئيسية)
   - `http://localhost:49173/overlay/full-screen-celebration?token=...` (احتفالات ملء الشاشة)
   - `http://localhost:49173/overlay/leaderboard?token=...` (لوحة المتصدرين المباشرة)
   - `http://localhost:49173/overlay/donor-battle?token=...` (شريط منافسة المتصدرين وانتقال التاج)
   - `http://localhost:49173/overlay/top-donors?token=...` (أكبر 3 داعمين)
   - `http://localhost:49173/overlay/latest-supporter?token=...` (أحدث داعم)
3. اضبط الأبعاد على `1920×1080` أو `1280×720` أو `1080×1920` (للبث الطولي). الخلفية شفافة تلقائياً.

## 4. قاعدة البيانات المحلية والأمان
- جميع السجلات الحقيقية (الداعمون، التبرعات، الإعدادات، وجلسات البث) تُحفظ محلياً في `data/obs-donation-party.db`.
- الخادم مربوط حصرياً بالعنوان `127.0.0.1` ولا يقبل اتصالات من خارج جهازك أو عبر ترويسات `X-Forwarded-Host`.
- رموز Google OAuth (`access_token` و `refresh_token`) تُشفّر قبل الحفظ في SQLite عبر Windows DPAPI على ويندوز 10.
- الأحداث التجريبية في **مركز الاختبار** لا تُسجل أبداً في إحصائيات المتصدرين الحقيقية.



### OBS alert layout: editor-controlled position and size
For the normal visual-editor workflow, use the regular alerts URL without `fit=1`:
`http://localhost:49173/overlay/alerts?token=YOUR_EXISTING_TOKEN`

Set the OBS Browser Source Width to `1920` and Height to `1080` for a 1920×1080 OBS base canvas, then right-click the source → Transform → Fit to Screen. Keep this Browser Source covering the full OBS canvas. The alert card itself is positioned and resized over the right-side news rectangle by the Visual Layout Editor. The editor's “Default for All Events” save now applies to every event type, including large VIP events.

The optional `&fit=1` mode is only for a separate Browser Source whose own dimensions match the target rectangle (for example 600×900). In that mode the alert fills the Browser Source viewport and intentionally ignores the editor's saved X/Y/width/height. Do not use `fit=1` when you want the editor to control the position on the full OBS canvas.


## v12 — Scheduled live chat monitoring

- Broadcast discovery now prefers an active broadcast, then a scheduled/ready/testing broadcast that already exposes `snippet.liveChatId`.
- The app can begin polling the scheduled broadcast's live chat before the stream itself starts, once YouTube exposes that chat ID.
- Broadcast discovery is refreshed periodically while chat polling continues, so the app can detect the transition from scheduled to live.
- Stream leaderboard/session state is created only after YouTube reports the broadcast as `live`; connecting to a scheduled chat does not falsely mark the stream as live.
- Existing OAuth credentials, SQLite database, event history, settings, overlays, and OBS URLs are unchanged.

Important: YouTube must expose a `liveChatId` for the scheduled broadcast. If the creator has not opened/enabled its live chat, the API cannot be polled yet. This change does not make ordinary subscriptions visible through Live Chat; that remains a separate periodic-public-subscriber feature.


## v16.2.9 — Non-blocking DPAPI credential warm-up

- Removed synchronous PowerShell DPAPI decryption from normal OAuth status and stream paths.
- Decrypts stored Windows DPAPI credentials asynchronously during startup before the HTTP server begins accepting requests.
- Caches decrypted credentials in process memory and deduplicates concurrent warm-up requests (single-flight).
- Newly encrypted DPAPI values are cached immediately in the current process.
- If startup decryption fails, startup reports the error instead of allowing repeated synchronous PowerShell stalls during live streaming.
- OAuth token encryption during credential writes still uses the existing synchronous DPAPI protection path; this is not part of routine stream/status polling but should be migrated separately if token refresh stalls are observed.

Validation note: source-level changes only; a full npm install/build and live broadcast soak test were not run in this environment.


## v16.3.0 — Stable credential I/O and unified display FIFO

- Replaced synchronous PowerShell DPAPI calls with asynchronous child-process I/O; token encryption and decryption no longer block the Node.js event loop while PowerShell starts.
- OAuth credential persistence is asynchronous and callers await completion before continuing.
- Normal chat messages, recognized donation/member events, and otherwise-unmapped streamList items are placed into the same durable FIFO using the original YouTube item ID for deduplication.
- The overlay continues to display one item at a time and acknowledges deletion only after its display interval.
- Full production build and live-stream soak testing still need to be run on the target Windows machine with dependencies installed.


## v16.3.2 — Runtime and source-export hardening

- HTTP startup now rejects listen failures instead of leaving startup pending when the selected port cannot be bound.
- Unhandled promise rejections and uncaught exceptions are logged and terminate the process so the bounded launcher restart policy can recover from a known-bad process state.
- Windows startup rebuilds the production UI on each launch to avoid serving stale `dist` assets.
- The clean script uses Node.js filesystem APIs and works on Windows without relying on Unix `rm`.
- Source ZIP validation rejects absolute paths and path traversal, in addition to excluding runtime data, uploads, environment files, and key material.
- YouTube quota logic, StreamList behavior, message reception, SQLite queue, FIFO ordering, and ACK behavior were intentionally left unchanged.

Validation note: ZIP export and path-safety unit tests were added. Full dependency installation, security suite, TypeScript check, and production build still require a successful `npm ci` on a machine with registry access; a live YouTube stream test remains necessary on the target Windows machine.

## v16.3.6 — Motion Engine
- Adds five new chat entrance effects: glass blur reveal, 3D flip, elastic bounce, cinematic glide, and glow, while retaining Pop, Slide, Fade, and Rise.
- Adds a configurable entrance duration (250–1400 ms), saved through the existing visual configuration sync.
- Applies the selected motion to the author and message layers in the OBS overlay and the editor preview.
- Honors `prefers-reduced-motion`.
- Motion is presentation-only. No changes were made to YouTube StreamList, quota usage, NextPageToken, SQLite FIFO, or ACK timing.

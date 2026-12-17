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

تطبيق ويب محلي احترافي لتنبيهات التبرعات والعضويات واحتفالات البث المباشر على **YouTube Live** و **OBS Studio**، يعمل بالكامل على جهازك عبر **Node.js** وقاعدة بيانات **SQLite** محلية دون أي استضافة خارجية أو إضافات متصفح أو Electron.

## طريقة العمل الموصى بها
- **تبويب 1 في المتصفح**: `YouTube Studio` لمتابعة الشات والتفاعل مع المشاهدين.
- **تبويب 2 في المتصفح**: لوحة تحكم `OBS DONATION PARTY` على الرابط `http://localhost:3000`.
- **برنامج OBS Studio**: يضيف مصادر متصفح محلية (`Browser Source`) مباشرة من `http://localhost:3000/overlay/...`.

## 1. التشغيل والإيقاف على Windows 10 (64-bit)
1. ثبّت **Node.js 26 (64-bit / x64)** من [nodejs.org](https://nodejs.org/) (يستخدم `node:sqlite` المدمج بدون الحاجة لأدوات Visual Studio C++ Build Tools).
2. شغّل ملف **`start.bat`** بنقرتين:
   - يثبّت الحزم تلقائياً في أول تشغيل.
   - ينشئ ملف `.env` من `.env.example` إذا لم يكن موجوداً.
   - يبني الواجهة ويشغّل خادم Node.js مقيداً على `127.0.0.1:3000` فقط.
   - يفتح لوحة التحكم تلقائياً في متصفحك على `http://localhost:3000`.
3. في أول زيارة لـ `http://localhost:3000`، سيُطلب منك إنشاء رمز حماية محلي (8 أحرف على الأقل) لحماية لوحة التحكم وروابط OBS وسجل الداعمين.
4. لإيقاف الخادم في أي وقت، شغّل ملف **`stop.bat`**.
5. لتشغيل اختبارات الأمان محلياً: `npm run test:security`.

## 2. إعداد Google Cloud OAuth & YouTube Data API v3 (محلياً)
1. افتح [Google Cloud Console](https://console.cloud.google.com/) وأنشئ مشروعاً جديداً.
2. فعّل **YouTube Data API v3**.
3. من **OAuth consent screen** اختر `External` وأضف بريد قناتك ضمن **Test Users**.
4. من **Credentials** أنشئ **OAuth Client ID** من نوع **Web application**.
5. أضف رابط الاستقبال المحلي التالي في **Authorized redirect URIs**:
   ```text
   http://localhost:3000/auth/callback
   ```
6. انسخ `Client ID` و `Client Secret` وضعهما في ملف `.env`:
   ```env
   PORT="3000"
   DASHBOARD_PASSCODE=""
   GOOGLE_CLIENT_ID="your-client-id"
   GOOGLE_CLIENT_SECRET="your-client-secret"
   ```

## 3. الإضافة داخل OBS Studio
1. في OBS افتح قائمة **Sources** واضغط **+** ثم اختر **Browser**.
2. انسخ الرابط المحمي من تبويب **روابط OBS والأدلة** في لوحة التحكم:
   - `http://localhost:3000/overlay/alerts?token=...` (التنبيهات الرئيسية)
   - `http://localhost:3000/overlay/full-screen-celebration?token=...` (احتفالات ملء الشاشة)
   - `http://localhost:3000/overlay/leaderboard?token=...` (لوحة المتصدرين المباشرة)
   - `http://localhost:3000/overlay/donor-battle?token=...` (شريط منافسة المتصدرين وانتقال التاج)
   - `http://localhost:3000/overlay/top-donors?token=...` (أكبر 3 داعمين)
   - `http://localhost:3000/overlay/latest-supporter?token=...` (أحدث داعم)
3. اضبط الأبعاد على `1920×1080` أو `1280×720` أو `1080×1920` (للبث الطولي). الخلفية شفافة تلقائياً.

## 4. قاعدة البيانات المحلية والأمان
- جميع السجلات الحقيقية (الداعمون، التبرعات، الإعدادات، وجلسات البث) تُحفظ محلياً في `data/obs-donation-party.db`.
- الخادم مربوط حصرياً بالعنوان `127.0.0.1` ولا يقبل اتصالات من خارج جهازك أو عبر ترويسات `X-Forwarded-Host`.
- رموز Google OAuth (`access_token` و `refresh_token`) تُشفّر قبل الحفظ في SQLite عبر Windows DPAPI على ويندوز 10.
- الأحداث التجريبية في **مركز الاختبار** لا تُسجل أبداً في إحصائيات المتصدرين الحقيقية.



### OBS alert layout: editor-controlled position and size
For the normal visual-editor workflow, use the regular alerts URL without `fit=1`:
`http://localhost:3000/overlay/alerts?token=YOUR_EXISTING_TOKEN`

Set the OBS Browser Source Width to `1920` and Height to `1080` for a 1920×1080 OBS base canvas, then right-click the source → Transform → Fit to Screen. Keep this Browser Source covering the full OBS canvas. The alert card itself is positioned and resized over the right-side news rectangle by the Visual Layout Editor. The editor's “Default for All Events” save now applies to every event type, including large VIP events.

The optional `&fit=1` mode is only for a separate Browser Source whose own dimensions match the target rectangle (for example 600×900). In that mode the alert fills the Browser Source viewport and intentionally ignores the editor's saved X/Y/width/height. Do not use `fit=1` when you want the editor to control the position on the full OBS canvas.


## v12 — Scheduled live chat monitoring

- Broadcast discovery now prefers an active broadcast, then a scheduled/ready/testing broadcast that already exposes `snippet.liveChatId`.
- The app can begin polling the scheduled broadcast's live chat before the stream itself starts, once YouTube exposes that chat ID.
- Broadcast discovery is refreshed periodically while chat polling continues, so the app can detect the transition from scheduled to live.
- Stream leaderboard/session state is created only after YouTube reports the broadcast as `live`; connecting to a scheduled chat does not falsely mark the stream as live.
- Existing OAuth credentials, SQLite database, event history, settings, overlays, and OBS URLs are unchanged.

Important: YouTube must expose a `liveChatId` for the scheduled broadcast. If the creator has not opened/enabled its live chat, the API cannot be polled yet. This change does not make ordinary subscriptions visible through Live Chat; that remains a separate periodic-public-subscriber feature.

import { useCallback, useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Monitor,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { UI_TEXT } from '../i18n/translations.ts';
import type { AppLanguage } from '../types/donation.ts';

interface ObsGuidesPanelProps {
  language: AppLanguage;
  overlayToken: string;
  onRegenerateToken: () => Promise<void>;
}

interface VerifiedEndpointResult {
  path: string;
  localUrl: string;
  httpStatus: number;
  ready: boolean;
}

interface VerificationState {
  checking: boolean;
  ok: boolean;
  sqliteReady: boolean;
  oauthCallbackUrl: string;
  websocketPath: string;
  endpoints: VerifiedEndpointResult[];
  checkedAt: string | null;
}

const LOCAL_BASE_URL = 'http://localhost:49173';

export function ObsGuidesPanel({
  language,
  overlayToken,
  onRegenerateToken,
}: ObsGuidesPanelProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [regenerating, setRegenerating] = useState(false);
  const [verification, setVerification] = useState<VerificationState>({
    checking: false,
    ok: false,
    sqliteReady: false,
    oauthCallbackUrl: `${LOCAL_BASE_URL}/auth/callback`,
    websocketPath: '/ws',
    endpoints: [],
    checkedAt: null,
  });

  const t = UI_TEXT[language].obs;
  const isAr = language === 'ar';

  const overlays = [
    {
      id: 'alerts',
      title: isAr ? 'تنبيهات التبرعات والاشتراكات (الرئيسي)' : 'Main Donation & Member Alerts',
      routePath: '/overlay/alerts',
      recommended: '1920×1080 / 1280×720 / 1080×1920',
    },
    {
      id: 'leaderboard',
      title: isAr ? 'لوحة المتصدرين المباشرة (Top 10)' : 'Live Supporter Leaderboard (Top 10)',
      routePath: '/overlay/leaderboard',
      recommended: '800×900',
    },
    {
      id: 'latest-supporter',
      title: isAr ? 'أحدث داعم (شريط زاوية البث)' : 'Latest Supporter Widget',
      routePath: '/overlay/latest-supporter',
      recommended: '520×180',
    },
    {
      id: 'top-donors',
      title: isAr ? 'أكبر 3 داعمين (بطاقة مضغوطة)' : 'Top 3 Donors Spotlight',
      routePath: '/overlay/top-donors',
      recommended: '760×260',
    },
    {
      id: 'donor-battle',
      title: isAr ? 'شريط تنافس المتصدرين (DONOR BATTLE)' : 'DONOR BATTLE Live Bar',
      routePath: '/overlay/donor-battle',
      recommended: '920×220',
    },
    {
      id: 'full-screen',
      title: isAr ? 'احتفال ملء الشاشة (للتبرعات الكبيرة والهدايا)' : 'Full-Screen Celebration',
      routePath: '/overlay/full-screen-celebration',
      recommended: '1920×1080 / 1080×1920',
    },
    {
      id: 'chat',
      title: isAr ? 'المحادثة المباشرة (تسمع لحظي مع المحرر)' : 'Live Chat Alerts (Instant Sync)',
      routePath: '/overlay/chat',
      recommended: '1920×1080',
    },
  ];

  const runVerification = useCallback(async () => {
    setVerification((prev) => ({ ...prev, checking: true }));
    try {
      const verifyRes = await fetch('/api/overlay/verify', { credentials: 'include' });
      const verifyJson = (await verifyRes.json()) as {
        ok: boolean;
        sqliteReady: boolean;
        oauthCallbackUrl: string;
        websocketPath: string;
        overlays: Array<{ path: string; localUrl: string; ready: boolean }>;
      };

      const routeChecks = await Promise.all(
        verifyJson.overlays.map(async (item) => {
          try {
            const pageRes = await fetch(item.path, { credentials: 'include' });
            return {
              path: item.path,
              localUrl: item.localUrl,
              httpStatus: pageRes.status,
              ready: pageRes.ok && item.ready,
            };
          } catch {
            return {
              path: item.path,
              localUrl: item.localUrl,
              httpStatus: 0,
              ready: false,
            };
          }
        }),
      );

      setVerification({
        checking: false,
        ok: verifyJson.ok && routeChecks.every((r) => r.ready),
        sqliteReady: verifyJson.sqliteReady,
        oauthCallbackUrl: verifyJson.oauthCallbackUrl,
        websocketPath: verifyJson.websocketPath,
        endpoints: routeChecks,
        checkedAt: new Date().toLocaleTimeString(isAr ? 'ar-EG' : 'en-US'),
      });
    } catch {
      setVerification((prev) => ({
        ...prev,
        checking: false,
        ok: false,
      }));
    }
  }, [isAr]);

  useEffect(() => {
    void runVerification();
  }, [runVerification]);

  const handleCopy = async (id: string, fullUrl: string) => {
    try {
      await navigator.clipboard.writeText(fullUrl);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Fallback if clipboard API is restricted
    }
  };

  const handleRegen = async () => {
    setRegenerating(true);
    try {
      await onRegenerateToken();
      await runVerification();
    } finally {
      setRegenerating(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-5">
        <div>
          <h2 className="text-xl font-extrabold text-white">{t.title}</h2>
          <p className="mt-1 text-sm text-slate-400">
            {isAr
              ? 'جميع روابط OBS تعمل محلياً على http://localhost:49173 وتُحمى برمز وصول خاص (Token) للتوثيق الفوري.'
              : 'All OBS Browser Source URLs run locally on http://localhost:49173 and require the private overlay token.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <a
            href="/api/download-source"
            download="obs-donation-party-local.zip"
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-extrabold text-slate-950 transition-colors hover:bg-emerald-400 whitespace-nowrap shrink-0"
          >
            <Download className="h-4 w-4" />
            <span>
              {isAr ? 'تحميل المشروع لويندوز 10 (.zip)' : 'Download Local Source (.zip)'}
            </span>
          </a>
          <button
            type="button"
            onClick={() => void runVerification()}
            disabled={verification.checking}
            className="inline-flex items-center gap-2 rounded-lg border border-sky-500/40 bg-sky-500/10 px-4 py-2 text-xs font-bold text-sky-300 transition-colors hover:bg-sky-500/20 whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${verification.checking ? 'animate-spin' : ''}`} />
            <span>{isAr ? 'فحص الروابط المحلية' : 'Verify Local URLs'}</span>
          </button>
          <button
            type="button"
            onClick={() => void handleRegen()}
            disabled={regenerating}
            className="inline-flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-2 text-xs font-bold text-amber-300 transition-colors hover:bg-amber-500/20 whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${regenerating ? 'animate-spin' : ''}`} />
            <span>{t.regenerateToken}</span>
          </button>
        </div>
      </div>

      {/* Overlay URLs Grid */}
      <div className="divide-y divide-slate-800 rounded-xl border border-slate-800 bg-slate-900/60">
        {overlays.map((item) => {
          // Main alerts use the full OBS canvas so editor X/Y/width/height coordinates
          // map 1:1 to the 1920x1080 scene. Do not add fit=1 here: that mode intentionally
          // ignores editor coordinates and is only for a separately-sized Browser Source.
          const fullUrl = `${LOCAL_BASE_URL}${item.routePath}?token=${overlayToken}`;
          const previewHref = `${item.routePath}?token=${overlayToken}`;
          const verifiedItem = verification.endpoints.find((e) => e.path === item.routePath);
          const isCopied = copiedId === item.id;
          return (
            <div
              key={item.id}
              className="flex flex-col justify-between gap-4 p-4 lg:flex-row lg:items-center"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 text-sm font-bold text-white">
                  <span>{item.title}</span>
                  <span className="text-slate-500">·</span>
                  <span className="font-mono-num text-xs font-normal text-sky-400">
                    {item.recommended}
                  </span>
                  {verifiedItem && (
                    <>
                      <span className="text-slate-500">·</span>
                      <span
                        className={`font-mono-num inline-flex items-center gap-1 text-xs font-bold ${
                          verifiedItem.ready ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {verifiedItem.ready
                          ? `HTTP ${verifiedItem.httpStatus} · ${isAr ? 'جاهز محلياً' : 'Local Ready'}`
                          : `HTTP ${verifiedItem.httpStatus}`}
                      </span>
                    </>
                  )}
                </div>
                <div
                  dir="ltr"
                  className="font-mono-num mt-1.5 truncate rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-amber-200 select-all text-left"
                >
                  {fullUrl}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleCopy(item.id, fullUrl)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 text-xs font-extrabold text-slate-950 transition-colors hover:bg-amber-400 whitespace-nowrap shrink-0"
                >
                  {isCopied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                  <span>{isCopied ? t.copied : t.copyUrl}</span>
                </button>
                <a
                  href={previewHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-200 transition-colors hover:bg-slate-700 whitespace-nowrap shrink-0"
                >
                  <ExternalLink className="h-4 w-4" />
                  <span>{t.openPreview}</span>
                </a>
              </div>
            </div>
          );
        })}
      </div>

      <div className="rounded-xl border border-cyan-500/25 bg-slate-900/70 p-4 text-sm leading-7 text-slate-300">
        <div className="font-extrabold text-cyan-300">{isAr ? 'إعداد التنبيهات مع محرر التخطيط' : 'Alerts + Visual Layout Editor'}</div>
        <p className="mt-1">
          {isAr
            ? 'لجعل موضع وحجم البطاقة مطابقين للمحرر: استخدم رابط التنبيهات العادي بدون fit=1، واجعل Browser Source في OBS بعرض 1920 وارتفاع 1080، ثم اختر Transform → Fit to Screen. حرّك البطاقة وغيّر حجمها من محرر التخطيط؛ لا تصغّر مصدر المتصفح إلى مقاس المستطيل الجانبي.'
            : 'To make the editor control the alert position and size, use the normal alerts URL (without fit=1), set the OBS Browser Source to 1920×1080, and choose Transform → Fit to Screen. Move and resize the alert in the editor; do not shrink the Browser Source to the side-panel size.'}
        </p>
        <p className="mt-1 text-amber-300">
          {isAr
            ? 'وضع fit=1 مخصص لمصدر متصفح منفصل بمقاس المستطيل نفسه، ويتجاهل إحداثيات محرر التخطيط.'
            : 'fit=1 is only for a separate Browser Source sized to the target rectangle; it ignores editor coordinates.'}
        </p>
      </div>

      {/* Live Local Verification Summary */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm font-extrabold text-white">
          <span>
            {isAr ? 'نتيجة فحص الخادم المحلي (127.0.0.1 + SQLite + WebSocket)' : 'Local Backend Verification (127.0.0.1)'}
          </span>
          {verification.checkedAt && (
            <span className="font-mono-num text-xs font-normal text-slate-400">
              {verification.checkedAt}
            </span>
          )}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-semibold text-slate-300">
          <span>
            SQLite:{' '}
            <strong className={verification.sqliteReady ? 'text-emerald-400' : 'text-rose-400'}>
              {verification.sqliteReady ? 'data/obs-donation-party.db (OK)' : 'Checking...'}
            </strong>
          </span>
          <span className="text-slate-600">·</span>
          <span>
            WebSocket:{' '}
            <strong className="font-mono-num text-sky-300">
              ws://localhost:49173{verification.websocketPath}
            </strong>
          </span>
          <span className="text-slate-600">·</span>
          <span>
            OAuth Callback:{' '}
            <strong className="font-mono-num text-amber-300">{verification.oauthCallbackUrl}</strong>
          </span>
        </div>
      </div>

      {/* Setup Instructions */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <section className="rounded-xl border border-slate-800 bg-slate-900/50 p-5">
          <div className="mb-3 flex items-center gap-2 text-base font-extrabold text-amber-300">
            <Monitor className="h-5 w-5" />
            <h3>{t.obsStepsTitle}</h3>
          </div>
          <ol className="space-y-2.5 text-sm leading-relaxed text-slate-300 list-decimal list-inside">
            <li>
              {isAr
                ? 'افتح برنامج OBS Studio واختر المشهد (Scene) الخاص بالبث.'
                : 'Open OBS Studio and select your live stream Scene.'}
            </li>
            <li>
              {isAr
                ? 'من قائمة المصادر (Sources) اضغط + ثم اختر Browser (مصدر متصفح).'
                : 'Under Sources click + and choose Browser.'}
            </li>
            <li>
              {isAr
                ? 'انسخ رابط التنبيهات المحلي المحمي برمز الوصول من الأعلى والصقه في خانة URL.'
                : 'Copy the authenticated Alerts URL above and paste it into the URL field.'}
            </li>
            <li>
              {isAr
                ? 'اضبط الأبعاد: 1920×1080 (أو 1280×720 أو 1080×1920 للبث الطولي).'
                : 'Set Width/Height: 1920×1080 (or 1280×720 / 1080×1920 vertical).'}
            </li>
            <li>
              {isAr
                ? 'فعّل خيار "Control audio via OBS" إذا أردت التحكم بالصوت من OBS، واختر Refresh browser when scene becomes active.'
                : 'Optionally enable "Control audio via OBS" and check "Refresh browser when scene becomes active".'}
            </li>
          </ol>
        </section>

        <section className="rounded-xl border border-slate-800 bg-slate-900/50 p-5">
          <div className="mb-3 flex items-center gap-2 text-base font-extrabold text-sky-300">
            <ShieldCheck className="h-5 w-5" />
            <h3>{t.googleSetupTitle}</h3>
          </div>
          <ol className="space-y-2.5 text-sm leading-relaxed text-slate-300 list-decimal list-inside">
            <li>
              {isAr
                ? 'أنشئ مشروعاً في Google Cloud Console وفعّل YouTube Data API v3.'
                : 'Create a project in Google Cloud Console and enable YouTube Data API v3.'}
            </li>
            <li>
              {isAr
                ? 'من OAuth consent screen اختر External وأضف بريد قناتك في Test Users (أو انشر التطبيق).'
                : 'Configure OAuth consent screen (External) and add your channel email under Test Users.'}
            </li>
            <li>
              {isAr
                ? 'أنشئ OAuth Client ID (Web application) وأضف رابط Callback التالي في Authorized redirect URIs:'
                : 'Create an OAuth Client ID (Web application) and add this exact Authorized redirect URI:'}
              <div
                dir="ltr"
                className="font-mono-num mt-1.5 break-all rounded-lg border border-slate-800 bg-slate-950 p-2 text-xs text-sky-300 select-all text-left"
              >
                {`${LOCAL_BASE_URL}/auth/callback`}
              </div>
            </li>
            <li>
              {isAr
                ? 'أضف GOOGLE_CLIENT_ID و GOOGLE_CLIENT_SECRET في ملف .env المحلي.'
                : 'Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in your local .env file.'}
            </li>
          </ol>
        </section>

        <section className="rounded-xl border border-slate-800 bg-slate-900/50 p-5">
          <div className="mb-3 flex items-center gap-2 text-base font-extrabold text-purple-300">
            <Monitor className="h-5 w-5" />
            <h3>{t.localRunTitle}</h3>
          </div>
          <div className="space-y-2.5 text-sm leading-relaxed text-slate-300">
            <p>
              {isAr
                ? 'يعمل التطبيق كخادم ويب محلي مقيد على 127.0.0.1 عبر Node.js 22 وتفتحه على http://localhost:49173 بجانب تبويب YouTube Studio:'
                : 'Runs locally bound to 127.0.0.1 via Node.js 22 at http://localhost:49173 alongside YouTube Studio:'}
            </p>
            <pre
              dir="ltr"
              className="font-mono-num overflow-x-auto rounded-lg border border-slate-800 bg-slate-950 p-3 text-xs text-emerald-300 text-left"
            >
{`:: Start local server & open browser
start.bat

:: Stop local server cleanly
stop.bat`}
            </pre>
            <p className="text-xs text-slate-400">
              {isAr
                ? 'تُحفظ قاعدة البيانات SQLite محلياً في data/obs-donation-party.db مع تشفير رموز Google OAuth محلياً عبر DPAPI.'
                : 'SQLite records are stored locally in data/obs-donation-party.db with OAuth tokens encrypted at rest.'}
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}

# Live Chat Editor — Visual Layout Editor interaction port

Source of truth: the uploaded `OBS-DONATION-PARTY-Node26-v15-AUTO-MONITOR(2).zip`.

Changes are limited to the live-chat editor and its overlay renderer:
- Replaced the old slider-only chat editor with a 1920×1080 visual canvas.
- Ported the Visual Layout Editor's pointer-drag model: pointer capture at window level, canvas-to-output coordinate scaling, bounded movement, and eight independent resize handles.
- Added two independent editable layers: the message card and optional backing panel.
- Added 16 functional style presets that change actual overlay colors, gradients, radius, opacity, and visual treatment.
- Kept the outer browser document transparent; the editor canvas uses a dark preview surface only to make transparency visible while designing.
- The OBS overlay renders the message and backing panel separately and uses the exact rectangle values encoded in the `cfg` query parameter.

Important architecture note:
This source builds the overlay URL with the configuration encoded in its `cfg` query parameter. After changing the design, use **Copy OBS URL** and replace the URL in the existing OBS Browser Source for the new geometry/theme to reach OBS. This uploaded source does not provide a server-side live config-save channel for the chat editor, so the editor cannot silently push changes into an already-open Browser Source without adding a new server/realtime protocol.


## إضافات مركز الاختبار واستهلاك الحصة

- أضيف مركز اختبار داخل محرر المحادثة المباشرة لعرض رسالة عادية أو طويلة أو برسوم تعبيرية داخل نفس مساحة المعاينة، مع إمكانية إنهاء الاختبار والعودة لآخر رسالة فعلية. الاختبارات محلية ولا ترسل طلبات إلى YouTube ولا تستهلك حصة API.
- أضيف رابط «استهلاك YouTube API v3» إلى صفحة Quotas الرسمية في Google Cloud Console: `https://console.cloud.google.com/apis/api/youtube.googleapis.com/quotas`. يجب اختيار مشروع Google Cloud المرتبط ببيانات OAuth الخاصة بالتطبيق؛ لا يحتوي ملف المشروع على Project ID، لذلك لم يتم تخمينه أو تثبيته في الرابط.

# OBS DONATION PARTY 16.4.0 – AI VISUAL DIRECTOR

## ما الجديد
- تصنيف بصري تلقائي للأحداث إلى standard وfeatured وheadliner اعتمادًا على نوع الحدث وشدته ورتبة الداعم وعدد العضويات المهداة.
- تقوية/تهدئة إضاءة Smart Spotlight والـ vignette وظلال بطاقة التنبيه وفق التصنيف.
- احترام إعداد `prefers-reduced-motion`.

## حدود التغيير
- التغيير في طبقة العرض فقط داخل `CelebrationOverlay` وCSS.
- لا يعاد ترتيب طابور الأحداث، ولا تُسقط أحداث، ولا تتغير مدد/آلية ACK أو FIFO.
- لا توجد طلبات إضافية إلى YouTube API ولا تغيير في StreamList أو NextPageToken أو استراتيجية الحصة.
- الملفات المحمية `server/youtubeService.ts`, `server/db.ts`, `server/realtime.ts`, `server/v16DonationAdapter.ts` لم تُعدّل.

## التحقق
- تم فحص سلامة أرشيف ZIP بعد إنشائه.
- تم فحص تطابق بصمات الملفات المحمية مع الإصدار 16.3.8.
- لم يتم تشغيل Production Build أو اختبار OBS فعليًا في هذه البيئة؛ يلزم اختبار الإصدار في بيئة التشغيل قبل اعتماده النهائي.

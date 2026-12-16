# تصمیمات معماری

این فایل مرجع تصمیمات پذیرفته‌شده و موارد باز پروژه است.

## تصمیمات اولیه

### D-001 — مخزن مستقل
وضعیت: پذیرفته‌شده

کد ویجت و Backend در `RemoteVm-Live/remotevm-support` توسعه داده می‌شود. مخزن `remotevm.home` فقط در مرحله اتصال نهایی Embed تغییر خواهد کرد.

### D-002 — رابط در iframe
وضعیت: پذیرفته‌شده به‌عنوان جهت معماری؛ نیازمند تست P3

UI چت در iframe روی Origin مستقل اجرا می‌شود تا CSS و JavaScript آن از سایت میزبان جدا بماند.

### D-003 — بارگذاری تنبل
وضعیت: پذیرفته‌شده

Loader کوچک در صفحه میزبان بارگذاری می‌شود؛ iframe و منابع اصلی چت فقط پس از کلیک کاربر ایجاد می‌شوند.

### D-004 — Worker و Static Assets
وضعیت: پذیرفته‌شده از نظر فنی؛ تأیید تنظیمات واقعی حساب/دامنه در Cloudflare باقی است.

یک Cloudflare Worker با Workers Static Assets هم UI استاتیک و هم API را در یک Origin ارائه می‌کند. مسیرهای `/api/*` ابتدا به Worker می‌رسند و سایر مسیرها از Static Assets سرو می‌شوند.

### D-005 — دانش مبتنی بر Markdown
وضعیت: پذیرفته‌شده

Knowledge Base در فایل Markdown نسخه‌بندی می‌شود. در نسخه اول Vector DB یا embedding لازم نیست.

### D-006 — بدون ذخیره دائمی مکالمه
وضعیت: پذیرفته‌شده

مکالمه در نسخه اول فقط به‌صورت موقت در مرورگر نگهداری می‌شود؛ دیتابیس مکالمات ساخته نمی‌شود.

### D-007 — Rate limit ترکیبی
وضعیت: طرح پیشنهادی؛ نیازمند تأیید سقف هزینه و پیاده‌سازی در P4

Durable Objects گزینه پیشنهادی برای شمارنده دقیق و هماهنگ per-session است. Workers Rate Limiting API فقط لایه تقریبی مکمل برای مهار flood خواهد بود و نباید به‌عنوان سهمیه سخت و سراسری تلقی شود. اعداد و retention تا تعیین budget نهایی نمی‌شوند.

### D-008 — اسکلت P1
وضعیت: پذیرفته‌شده — 2026-12-17

مالک نصب dependencies، اجرای چهار تست اولیه، بررسی Syntax، راه‌اندازی Wrangler Dev و دریافت پاسخ Health و صفحه Static Assets را در مرورگر تأیید کرده است. این پذیرش فقط محیط محلی را پوشش می‌دهد؛ deployment یا تنظیمات Production را تأیید نمی‌کند.

### D-009 — رابط P2 مستقل و بدون اتصال Backend
وضعیت: پیاده‌سازی‌شده؛ پذیرش بصری نهایی در انتظار تست مالک

رابط در فایل‌های `public/index.html`، `public/styles.css` و `public/app.js` پیاده‌سازی می‌شود. CSS و JS از HTML جدا هستند و هیچ API call یا اتصال OpenRouter در این فاز وجود ندارد. پیام‌های واردشده فقط در DOM و حافظه همان صفحه باقی می‌مانند و با شروع گفتگوی جدید پاک می‌شوند. رویداد سفارشی `remotevm-support:state` امکان تغییر وضعیت UI را برای مرحله P4 فراهم می‌کند.

### D-010 — P3 Embed Loader و قرارداد پیام نسخه‌دار
وضعیت: پیاده‌سازی اولیه روی branch مستقل؛ پذیرش مرورگری و Originهای نهایی باز — 2026-12-17

Loader در `public/embed.js` دکمه شناور را اضافه می‌کند و iframe را فقط پس از کلیک کاربر می‌سازد. iframe از همان Origin سرویس پشتیبانی بارگذاری می‌شود. parent Origin در allowlist صریح محدود شده است؛ پیام‌های بین parent و iframe دارای channel و version ثابت‌اند و فقط `READY` و `CLOSE` پذیرفته می‌شوند. Loader، `event.origin` و `event.source` را کنترل می‌کند و targetOrigin در iframe صریح است؛ wildcard استفاده نمی‌شود.

صفحه `/embed-demo.html` برای تست مستقل در نظر گرفته شده است. در Production، sandbox به scripts، same-origin در Origin مستقل iframe و forms محدود است؛ در دموی محلی که parent و سرویس روی یک Origin هستند، allow-same-origin حذف می‌شود تا iframe نتواند به‌دلیل هم‌Origin بودن از مرز sandbox خارج شود. هیچ permission دوربین/میکروفون/موقعیت مکانی داده نمی‌شود. هیچ تغییری در مخزن سایت میزبان و هیچ Deployment یا DNS mutation انجام نشده است.

## موارد باز برای P0

- [x] مالک تأیید کرده Zone `remotevm.ir` در Cloudflare موجود است و به داشبورد دسترسی دارد.
- [ ] بررسی وجود DNS record/امکان افزودن `support.remotevm.ir` و وضعیت SSL/TLS.
- [ ] بررسی اتصال GitHub App و دسترسی Workers Builds به مخزن `RemoteVm-Live/remotevm-support`.
- [ ] تعیین اعداد دقیق محدودیت per-session و per-IP و بودجه قابل قبول.
- [ ] بررسی هزینه و محدودیت Durable Objects در پلن واقعی Cloudflare.
- [ ] بررسی تنظیمات واقعی OpenRouter Logging/ZDR و provider routing.
- [ ] استخراج و تأیید جزئیات صفحات اختصاصی محصولات.
- [ ] تأیید Originهای production و preview برای `frame-ancestors` و Embed.

## تغییرات تصمیم

هر تغییر باید شامل تاریخ، مسئله، گزینه‌ها، تصمیم، دلیل و پیامدهای فنی باشد.
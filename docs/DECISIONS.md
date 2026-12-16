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

یک Cloudflare Worker با Workers Static Assets هم UI استاتیک و هم API را در یک Origin ارائه می‌کند. Wrangler پیکربندی پروژه را با `wrangler.jsonc` نگه می‌دارد. مسیرهای `/api/*` باید ابتدا به Worker برسند و سایر مسیرها از Static Assets سرو شوند.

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
وضعیت: ایجاد شده؛ پذیرش runtime معلق است.

اسکلت اولیه شامل Wrangler config، Worker health endpoint، Static Assets placeholder، پوشه Knowledge Base، تست‌های Node.js و نمونه متغیر محیطی بدون Secret است. هیچ اتصال OpenRouter یا deployment انجام نشده است.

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

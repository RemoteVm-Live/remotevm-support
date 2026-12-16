# تصمیمات معماری

## D-001 — مخزن مستقل
پذیرفته‌شده. کد ویجت و Worker در `RemoteVm-Live/remotevm-support` توسعه می‌یابد؛ مخزن `remotevm.home` فقط در P7 تغییر می‌کند.

## D-002 — رابط iframe
پذیرفته‌شده. UI چت روی Origin مستقل سرو می‌شود.

## D-003 — Lazy loading
پذیرفته‌شده. iframe فقط پس از کلیک کاربر ساخته می‌شود.

## D-004 — Worker + Static Assets
پذیرفته‌شده از نظر معماری؛ دامنه و تنظیمات حساب Cloudflare هنوز عملیاتی تأیید نشده‌اند.

## D-005 — Markdown Knowledge Base
پذیرفته‌شده. Vector DB در نسخه اول لازم نیست.

## D-006 — عدم ذخیره دائمی مکالمه
پذیرفته‌شده. history فقط در حافظه مرورگر است.

## D-007 — Rate limit هماهنگ
طرح Production باز است. Durable Objects یا راهکار هماهنگ معادل باید پس از بررسی هزینه و budget انتخاب شود. هیچ سهمیه سخت سراسری فعلی وجود ندارد.

## D-008 — پذیرش P1
مالک اجرای محلی Health، Static Assets و تست‌های اولیه را تأیید کرده است.

## D-009 — UI P2
UI مستقل فارسی RTL با پیام‌های موقت در DOM و بدون ذخیره دائمی پیاده‌سازی شده است.

## D-010 — Embed P3
Loader مستقل، lazy iframe و پیام‌های نسخه‌دار READY/CLOSE ایجاد شده‌اند. مالک نمایش ویجت را در صفحه آزمایشی محلی تأیید کرده است. Originهای Production هنوز نهایی نیستند.

## D-011 — API P4: JSON request/response و محدودیت‌های موقت
وضعیت: پیاده‌سازی اولیه؛ پذیرش runtime باز — 2026-12-17

Worker مسیر `POST /api/chat` را ارائه می‌کند. درخواست JSON شامل `message` و `history` است. ورودی کاربر حداکثر ۱۰۰۰ کاراکتر، history حداکثر شش پیام اخیر و ۶۰۰۰ کاراکتر، خروجی حداکثر ۴۰۰ توکن و timeout upstream بیست ثانیه است. اتصال به `https://openrouter.ai/api/v1/chat/completions` از طریق `OPENROUTER_API_KEY` و `OPENROUTER_MODEL` سمت سرور انجام می‌شود. مدل پیش‌فرض hardcode نشده است تا انتخاب مدل و هزینه ناخواسته ایجاد نشود.

rate limit فعلی پنج درخواست در شصت ثانیه برای IP در حافظه هر isolate است؛ فقط یک کنترل best-effort برای توسعه است، نه سهمیه سراسری یا کنترل هزینه قطعی. Provider error body به کاربر منتقل نمی‌شود. Streaming در این پیاده‌سازی فعال نیست؛ ابتدا JSON response پایدار پذیرفته می‌شود. تا اتصال Knowledge Base در P5، system prompt صریحاً مدل را از حدس‌زدن مشخصات RemoteVM منع می‌کند.

## موارد باز پیش از Production

- تأیید DNS/Custom Domain/SSL و GitHub App.
- تعیین budget و سقف هزینه OpenRouter.
- انتخاب مدل و بررسی قیمت/قابلیت‌ها.
- rate limit هماهنگ و کنترل abuse.
- بررسی Logging/ZDR و provider routing.
- تکمیل Knowledge Base و Privacy Policy.
- بررسی CSP، frame-ancestors و Originهای مجاز.
- تست‌های runtime واقعی و پذیرش مالک.

هر تصمیم جدید باید تاریخ، مسئله، گزینه‌ها، دلیل و پیامدهای فنی را ثبت کند.
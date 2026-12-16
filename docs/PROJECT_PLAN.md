# برنامه اجرایی پروژه RemoteVM Support

آخرین بازبینی: 2026-12-17  
وضعیت: **P5 — چهار محصول در دانش‌نامه فهرست شده‌اند؛ محتوای آموزش VMware عمداً تا زمان ارائه جزئیات توسط مالک محدود به عنوان و لینک است. تست و انتشار P5 در انتظار به‌روزرسانی نسخه محلی و تأیید Cloudflare است.**

## 1. هدف و محدوده

ساخت ویجت پشتیبانی مستقل برای بازدیدکنندگان مهمان RemoteVM، با رابط فارسی و پردازش امن سمت سرور.

## 2. منابع محتوایی

- https://remotevm.ir/
- https://remotevm.ir/remotevm-tut.html
- https://remotevm.ir/remotevm-tut/
- https://remotevm.ir/product/
- https://remotevm.ir/contact.html

مشخصات محصولات باید از صفحه اختصاصی تأیید شود. کارت کپچر اول حداکثر 4K@30fps است؛ ادعای 4K@60fps برای آن ممنوع است. محتوای KB نهایی در P5 وارد می‌شود.

## 3. معماری

یک Cloudflare Worker با Workers Static Assets رابط و API را در یک Origin ارائه می‌کند.
- آدرس Worker تأییدشده توسط مالک: `https://remotevm-support.hutaraa.workers.dev`.
- دامنه اختصاصی هدف: `support.remotevm.ir`؛ هنوز عملیاتی نشده.
- UI: `/`
- Loader: `/embed.js`
- API: `POST /api/chat`
- Health: `GET /api/health`
- Provider: OpenRouter
- Secret: `OPENROUTER_API_KEY` فقط در محیط Worker
- Model: `OPENROUTER_MODEL` به‌عنوان تنظیم سمت سرور
- مخزن: `RemoteVm-Live/remotevm-support`

## 4. مراحل و دروازه‌های پذیرش

### P0 — نیازمندی و معماری
- [x] مخزن مستقل و معماری پایه.
- [ ] تأیید DNS/Custom Domain و GitHub App در Cloudflare.
- [ ] تعیین budget و محدودیت‌های نهایی نرخ/هزینه.
- [ ] بررسی OpenRouter Logging/ZDR و provider routing.
- [ ] تأیید محتوای دقیق صفحات محصول.
- [ ] تأیید Originهای نهایی Embed.

### P1 — اسکلت Worker
- [x] Wrangler و Static Assets.
- [x] Health endpoint و تست‌های اولیه.
- [x] Local runtime توسط مالک تأیید شده.

### P2 — UI
- [x] رابط فارسی RTL و واکنش‌گرا.
- [x] ورودی ۱۰۰۰ کاراکتری و controls.
- [x] تست‌های اولیه ۸ PASS طبق گزارش مالک.
- [ ] پذیرش بصری نهایی موبایل/دسکتاپ.

### P3 — Embed
- [x] Loader، lazy iframe و demo page.
- [x] پیام‌های محدود و نسخه‌دار READY/CLOSE.
- [x] مالک نمایش موفق ویجت را در صفحه آزمایشی محلی تأیید کرد.
- [ ] تست‌های خودکار و بررسی responsive/focus نهایی.
- [ ] تأیید Originهای Production.

### P4 — Worker و اتصال مدل
- [x] `POST /api/chat` با اعتبارسنجی method و content-type.
- [x] محدودیت payload، پیام ۱۰۰۰ کاراکتری و history شش‌پیامی.
- [x] سقف خروجی ۴۰۰ توکن و timeout بیست‌ثانیه‌ای.
- [x] اتصال server-side به OpenRouter از طریق Secret و model env.
- [x] نگاشت خطاهای Provider به خطاهای عمومی؛ بدون افشای body upstream.
- [x] UI به API هم‌Origin متصل شد؛ history فقط در حافظه مرورگر است.
- [x] rate limit آزمایشی ۵ درخواست/۶۰ ثانیه/IP در هر isolate.
- [x] کد P4 در `main` قرار گرفته و endpoint `/api/chat` در Worker پیاده‌سازی شده است.
- [x] مالک انتشار رابط Worker روی `workers.dev` را تأیید کرده است.
- [ ] دریافت `stage: P4-api` از `/api/health` روی Worker عمومی.
- [ ] تست یک پیام واقعی از رابط منتشرشده با Production Secret و مدل منتخب.
- [ ] تست خطای پیکربندی/Provider در runtime واقعی.
- [ ] تعیین budget، سقف هزینه و rate limit سراسری قبل از Production.
- **پذیرش:** Implementation اولیه؛ runtime/provider/security acceptance باز است.

### P5 — Knowledge Base
- [x] ساخت فایل Markdown فارسی با FAQ، معرفی سرویس‌ها و اطلاعات محصولات قابل تأیید.
- [x] ثبت URL منبع در بخش‌های دانش‌نامه.
- [x] retrieval ساده مبتنی بر تطبیق واژه‌ها؛ حداکثر ۳ بخش و ۷۰۰۰ کاراکتر به مدل ارسال می‌شود.
- [x] fallback صریح در نبود بخش مرتبط؛ مدل نباید مشخصات یا مراحل ناموجود را حدس بزند.
- [x] دستورهای تزریق‌شده در متن کاربر/دانش‌نامه به‌عنوان داده غیرقابل اعتماد تعریف شده‌اند.
- [x] تست‌های خودکار retrieval، انتخاب بخش مرتبط و نبود دانش افزوده شدند.
- [ ] اجرای تست‌ها در محیط محلی مالک و تأیید Deploy روی Cloudflare.
- [x] مالک محصول چهارم را مشخص کرد: آموزش ریموت VMware Home Edition؛ فقط عنوان و لینک رسمی ثبت شده است.
- [ ] افزودن مراحل دقیق آموزش VMware Home Edition پس از ارائه محتوای آموزش توسط مالک.
- **محدودیت:** retrieval فعلی keyword-based است، نه embedding/semantic search. فایل Markdown در مسیر Static Assets قرار دارد و محتوای آن عمومی است؛ هیچ Secret یا prompt محرمانه‌ای در آن قرار نگیرد.

### P6 — امنیت، کیفیت و هزینه
- تست prompt injection، rate limit، CORS/CSP، iframe و postMessage.
- بررسی logها و عدم نشت Secret.
- اندازه‌گیری هزینه و latency.
- جایگزینی rate limiter آزمایشی با لایه هماهنگ و سخت‌گیرانه.
- پذیرش امنیت و هزینه.

### P7 — اتصال به سایت RemoteVM
- افزودن فقط Loader به `index.html` شاخه `2026-1`.
- عدم تغییر فایل‌های WebRTC/استریم.
- تست تداخل با ابزارهای شناور و موبایل/دسکتاپ.
- تأیید مالک پیش از انتشار.

### P8 — انتشار و پایش
- انتشار Production پس از عبور از دروازه‌ها.
- تنظیم سقف مصرف، هشدار و rollback.
- پایش اولیه خطا و هزینه.

## 5. قواعد

1. مخزن سایت اصلی تا P7 دست‌نخورده می‌ماند.
2. هیچ Secret یا داده حساس وارد Git نمی‌شود.
3. هیچ انتشار Production بدون تأیید صریح انجام نمی‌شود.
4. تکمیل هر مرحله باید با تست و شواهد قابل بازبینی باشد.

## 6. وضعیت

P1 local runtime تأیید شده. P2 تست خودکار دارد و پذیرش بصری نهایی باز است. P3 در مرورگر محلی توسط مالک نمایش داده شده؛ پذیرش کامل امنیتی/Origin باز است. P4 روی شاخه مستقل پیاده‌سازی شده اما هنوز تست محلی و اتصال Provider توسط مالک انجام نشده. هیچ DNS، Secret یا Deployment واقعی ایجاد نشده است.
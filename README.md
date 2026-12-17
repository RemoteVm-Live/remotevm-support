# RemoteVM Support

پروژه مستقل ویجت پشتیبانی هوشمند RemoteVM.

## وضعیت فعلی

- شاخه `main`: نسخه P5 پشتیبانی هوشمند.
- شاخه `feat/human-support-telegram-websocket`: پیاده‌سازی قابلیت پشتیبانی انسانی در حال تکمیل و بازبینی؛ این شاخه هنوز Merge یا Deploy نشده است.
- وضعیت CI و تست‌های SQLite/Telegram را در Actions همین شاخه بررسی کنید؛ کد این شاخه را Production-ready فرض نکنید.

آدرس Worker منتشرشده: `https://remotevm-support.hutaraa.workers.dev` (تأیید مشاهده رابط توسط مالک). آدرس Health برای بررسی نسخه: `/api/health` که در نسخه P5 باید `stage: P5-knowledge-base` برگرداند. رابط فارسی RTL در iframe مستقل ارائه می‌شود. Loader دکمه شناور را ایجاد می‌کند و iframe فقط پس از کلیک ساخته می‌شود. صفحه `/embed-demo.html` برای آزمایش مستقل Embed است. هیچ تغییری در مخزن سایت اصلی انجام نشده است.

Worker مسیر `POST /api/chat` را با اعتبارسنجی ورودی، محدودیت اندازه پیام/history، سقف خروجی ۴۰۰ توکن، timeout و مدیریت خطا ارائه می‌کند. کلید OpenRouter فقط از Secret سمت Worker خوانده می‌شود. مکالمه فقط در حافظه صفحه باقی می‌ماند.

**محدودیت مهم:** rate limit فعلی فقط best-effort و در حافظه هر Worker isolate است؛ سهمیه سراسری یا کنترل هزینه قطعی نیست و برای Production کافی محسوب نمی‌شود. قبل از انتشار باید لایه هماهنگ و budget واقعی تعیین شود.

## اسناد

- [راهنمای راه‌اندازی پشتیبانی انسانی و Telegram](docs/HUMAN_SUPPORT_OPERATIONS.md)
- [معماری پشتیبانی انسانی](docs/HUMAN_SUPPORT_ARCHITECTURE.md)
- [برنامه پروژه](docs/PROJECT_PLAN.md)
- [معماری](docs/ARCHITECTURE.md)
- [تصمیمات](docs/DECISIONS.md)
- [گزارش بازبینی P0](docs/P0_REVIEW_2026-12-16.md)

## توسعه محلی

```bash
npm install
npm test
npm run check
npm run dev
```

رابط محلی: `http://localhost:8787/`  
Health endpoint: `http://localhost:8787/api/health`  
صفحه آزمایش Embed: `http://localhost:8787/embed-demo.html`

برای آزمایش واقعی محلی، فایل `.dev.vars` را از روی `.dev.vars.example` بساز و مقادیر زیر را فقط در فایل محلی وارد کن:

```dotenv
OPENROUTER_API_KEY=your_key
OPENROUTER_MODEL=provider/model-id
```

نام مدل باید یک شناسه معتبر و فعال در حساب OpenRouter باشد. فایل `.dev.vars` در Git نادیده گرفته می‌شود. کلید واقعی را در پیام، Git، اسکرین‌شات یا خروجی تست قرار نده.

برای Cloudflare Production، کلید باید با دستور Secret مربوط به Wrangler یا داشبورد Cloudflare ثبت شود؛ نه در `wrangler.jsonc` یا متغیرهای عمومی.

## API

`POST /api/chat` با بدنه JSON:

```json
{
  "message": "سؤال کاربر",
  "history": [
    { "role": "user", "content": "پیام قبلی" },
    { "role": "assistant", "content": "پاسخ قبلی" }
  ]
}
```

- پیام جاری: حداکثر ۱۰۰۰ کاراکتر.
- history: حداکثر ۶ پیام اخیر و ۶۰۰۰ کاراکتر مجموع.
- خروجی مدل: حداکثر ۴۰۰ توکن.
- timeout درخواست upstream: ۲۰ ثانیه.
- rate limit آزمایشی: ۵ درخواست در هر ۶۰ ثانیه برای IP در هر isolate؛ غیرسراسری و قابل reset با جابه‌جایی isolate.
- خطاهای upstream به‌صورت پیام عمومی برگردانده می‌شوند؛ متن خطای Provider به مرورگر منتقل نمی‌شود.

## قرارداد Embed

برای Production، Loader از Origin سرویس پشتیبانی بارگذاری می‌شود:

```html
<script src="https://support.remotevm.ir/embed.js" defer></script>
```

این snippet فقط پس از تأیید DNS، Custom Domain، SSL و allowlist نهایی قابل استفاده است.

## مخزن سایت میزبان

`RemoteVm-Live/remotevm.home` — شاخه `2026-1`

اتصال سایت میزبان در مرحله P7 انجام می‌شود. هیچ تغییری در مخزن سایت در این مرحله مجاز نیست.

## اصول

- مخزن مستقل و انتشار مستقل از سایت اصلی.
- کلید OpenRouter فقط در Secret سمت Cloudflare.
- بدون ثبت‌نام اجباری؛ قابلیت پشتیبانی انسانی از شناسه تصادفی و capability token استفاده می‌کند و داده مکالمه انسانی را در Durable Objects SQLite نگه می‌دارد. این قابلیت فقط در شاخه feature قرار دارد تا پس از تست و تأیید منتشر شود.
- عدم دستکاری منطق WebRTC/استریم سایت.
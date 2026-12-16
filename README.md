# RemoteVM Support

پروژه مستقل ویجت پشتیبانی هوشمند RemoteVM.

## وضعیت فعلی

**مرحله: P3 — Loader و قرارداد iframe پیاده‌سازی اولیه شده؛ پذیرش مرورگری و تأیید Originهای نهایی باقی است.**

رابط فارسی RTL در iframe مستقل ارائه می‌شود. Loader دکمه شناور را ایجاد می‌کند و iframe فقط پس از کلیک ساخته می‌شود. صفحه `/embed-demo.html` برای آزمایش مستقل Embed در نظر گرفته شده است. هیچ تغییری در مخزن سایت اصلی انجام نشده است.

در این مرحله هیچ API چت یا اتصال OpenRouter وجود ندارد؛ پیام‌ها فقط در حافظه همان صفحه نمایش داده می‌شوند.

## اسناد

- [برنامه پروژه](docs/PROJECT_PLAN.md)
- [معماری و قرارداد Embed](docs/ARCHITECTURE.md)
- [تصمیمات معماری](docs/DECISIONS.md)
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

برای P1 تا P3 به کلید OpenRouter نیاز نیست. هیچ Secret واقعی را در Git قرار ندهید.

## قرارداد Embed

برای محیط Production، Loader از Origin سرویس پشتیبانی بارگذاری می‌شود:

```html
<script src="https://support.remotevm.ir/embed.js" defer></script>
```

این snippet فقط پس از تأیید DNS، Custom Domain، SSL و allowlist نهایی قابل استفاده است. iframe و منابع چت فقط پس از کلیک کاربر بارگذاری می‌شوند.

## مخزن سایت میزبان

`RemoteVm-Live/remotevm.home` — شاخه `2026-1`

اتصال سایت میزبان در مرحله P7 و پس از تکمیل تست مستقل انجام می‌شود. هیچ تغییری در مخزن سایت در مرحله فعلی مجاز نیست.

## اصول

- مخزن مستقل و انتشار مستقل از سایت اصلی.
- رابط چت ایزوله در iframe.
- بارگذاری تنبل پس از تعامل کاربر.
- کلید OpenRouter فقط در Secret سمت Cloudflare.
- بدون حساب کاربری، دیتابیس مکالمات، Vector DB یا ابزارهای Agent در نسخه اول.
- عدم دستکاری منطق WebRTC/استریم سایت.
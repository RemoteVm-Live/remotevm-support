# RemoteVM Support

پروژه مستقل ویجت پشتیبانی هوشمند RemoteVM.

## وضعیت فعلی

**مرحله: P1 — اسکلت فنی ایجاد شده؛ اجرای محلی هنوز تأیید نشده است.**

اسکلت اولیه شامل Cloudflare Worker health endpoint، Workers Static Assets، Wrangler config، تست‌های Node.js و پوشه رزرو Knowledge Base است. هنوز رابط چت، API مدل، Knowledge Base محتوایی یا deployment وجود ندارد.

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

Health endpoint محلی: `GET /api/health`

برای اجرای محلی به کلید OpenRouter نیاز نیست. هیچ Secret واقعی را در Git قرار ندهید.

## مخزن سایت میزبان

`RemoteVm-Live/remotevm.home` — شاخه `2026-1`

اتصال سایت میزبان در مرحله انتشار و پس از تست مستقل ویجت انجام می‌شود. هیچ تغییری در مخزن سایت در مرحله فعلی مجاز نیست.

## اصول

- مخزن مستقل و انتشار مستقل از سایت اصلی.
- رابط چت ایزوله در iframe.
- بارگذاری تنبل پس از تعامل کاربر.
- کلید OpenRouter فقط در Secret سمت Cloudflare.
- بدون حساب کاربری، دیتابیس مکالمات، Vector DB یا ابزارهای Agent در نسخه اول.
- عدم دستکاری منطق WebRTC/استریم سایت.

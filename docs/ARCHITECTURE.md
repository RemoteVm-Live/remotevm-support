# معماری فنی RemoteVM Support

وضعیت: پیشنهادی برای تأیید در P0

## 1. اجزای سیستم

### سایت میزبان
- آدرس: `https://remotevm.ir`
- مخزن: `RemoteVm-Live/remotevm.home`
- شاخه فعلی موردنظر: `2026-1`
- فقط Embed Loader کوچک به سایت اضافه می‌شود؛ UI چت داخل سایت تزریق نمی‌شود.

### سرویس مستقل پشتیبانی
- دامنه پیشنهادی: `https://support.remotevm.ir`
- یک Cloudflare Worker برای API و ارائه Static Assets.
- فایل‌های UI از همان Origin سرو می‌شوند.
- مسیر API پیشنهادی: `POST /api/chat`.

### مدل و دانش
- Provider: OpenRouter.
- Secret فقط در Cloudflare Worker.
- Knowledge Base: فایل Markdown نسخه‌بندی‌شده در مخزن.
- retrieval ساده و محدود به بخش‌های مرتبط.

## 2. چرایی انتخاب iframe

iframe مرز اجرایی و CSS مستقلی بین سایت میزبان و UI چت ایجاد می‌کند. این روش ریسک تداخل با Tailwind، CSS عمومی، منو، overlay و منطق استودیو انتقال تصویر را کاهش می‌دهد.

iframe باید فقط پس از تعامل کاربر ایجاد شود. Loader اولیه باید کوچک، مستقل و بدون وابستگی به کتابخانه‌های سایت باشد.

## 3. قرارداد Embed پیشنهادی

کد نهایی پس از P3 ساخته و تست می‌شود. شکل مفهومی اتصال:

```html
<script
  src="https://support.remotevm.ir/embed.js"
  defer
  data-widget="remotevm-support">
</script>
```

این نمونه قرارداد پیشنهادی است، نه فایل منتشرشده یا کد قابل استفاده فعلی.

Loader:
1. Origin و تنظیمات مجاز را ثابت و محدود نگه می‌دارد.
2. یک دکمه شناور accessible می‌سازد.
3. تا پیش از کلیک، iframe یا منابع چت را دانلود نمی‌کند.
4. پس از کلیک، iframe را از Origin رسمی ایجاد می‌کند.
5. امکان بستن و بازکردن مجدد را فراهم می‌کند.
6. در صورت خطای بارگذاری، پیام خطای قابل فهم نشان می‌دهد.

## 4. ارتباط parent و iframe

در صورت نیاز به ارتباط دوطرفه از `window.postMessage` استفاده می‌شود.

قواعد:
- ارسال پیام با targetOrigin دقیق `https://remotevm.ir` یا Origin واقعی میزبان انجام شود.
- دریافت‌کننده `event.origin` و `event.source` را بررسی کند.
- پیام‌ها schema و type محدود داشته باشند؛ مانند `READY`، `RESIZE` و `CLOSE`.
- هیچ HTML یا کد اجرایی از پیام دریافتی پذیرفته نشود.
- از `targetOrigin: "*"` استفاده نشود.
- پیام‌های خارج از allowlist نادیده گرفته شوند.

## 5. امنیت iframe و Headerها

پیشنهادها برای بررسی و تست در P6:
- `Content-Security-Policy: frame-ancestors https://remotevm.ir`
- عدم ارسال `X-Frame-Options: DENY` برای صفحه‌ای که باید Embed شود.
- محدودسازی `sandbox` به مجوزهای لازم و تست واقعی رفتار فرم/اسکریپت.
- عدم اعطای camera، microphone، geolocation یا سایر permissions غیرضروری.
- `Referrer-Policy` محافظه‌کارانه.
- عدم اتکا به CORS یا frame-ancestors به‌عنوان احراز هویت API.

از آنجا که iframe روی Origin جداگانه اجرا می‌شود، `allow-scripts` و `allow-same-origin` باید با توجه به نیاز واقعی و آزمون امنیتی انتخاب شوند؛ ترکیب این دو در iframe هم‌Origin با parent می‌تواند محدودیت sandbox را تضعیف کند. اینجا Originها متفاوت‌اند، اما باز هم باید حداقل‌سازی مجوز رعایت شود.

## 6. API و جریان پیام

1. مرورگر پیام را به `POST /api/chat` در همان Origin ویجت ارسال می‌کند.
2. Worker payload، طول پیام، history و سقف تعداد پیام‌ها را بررسی می‌کند.
3. Rate limit و سقف مصرف اعمال می‌شود.
4. Worker بخش‌های مرتبط Knowledge Base را انتخاب می‌کند.
5. System Prompt و context محدود به درخواست اضافه می‌شوند.
6. Worker با Secret سمت سرور به OpenRouter درخواست می‌دهد.
7. پاسخ به شکل کنترل‌شده به UI برمی‌گردد؛ ترجیحاً Streaming پس از تست قطع اتصال و timeout.

محدودیت پیشنهادی اولیه برای بررسی، نه مقدار قطعی:
- پیام کاربر: حداکثر ۱۰۰۰ کاراکتر.
- history: حداکثر ۶ پیام اخیر.
- پاسخ: سقف توکن قابل تنظیم و متناسب با هزینه.
- Rate limit: مقدار نهایی پس از بررسی Cloudflare و threat model تعیین شود.

## 7. مدل میزبانی

پیشنهاد فعلی استفاده از Workers Static Assets به‌همراه Worker API و اتصال GitHub از طریق Workers Builds است. این روش یک سرویس و یک Origin برای رابط و API فراهم می‌کند و نیاز به CORS بین UI و API را حذف می‌کند.

پیکربندی دقیق Wrangler، نام Worker، مسیر assets و تنظیمات deployment در P1/P4 پس از تأیید حساب Cloudflare ایجاد می‌شوند.

## 8. داده و حریم خصوصی

- نسخه اول بدون حساب کاربری و بدون ذخیره دائمی مکالمه است.
- history فقط در حافظه موقت مرورگر نگهداری می‌شود.
- logها نباید متن کامل پیام یا اطلاعات شخصی غیرضروری را ثبت کنند.
- پیام کاربر برای پردازش به OpenRouter ارسال می‌شود؛ این موضوع باید پیش از انتشار در Privacy Policy سایت توضیح داده شود.
- retention و سیاست پردازش OpenRouter باید پیش از production بررسی شود.

# معماری فنی RemoteVM Support

وضعیت: معماری پایه پذیرفته‌شده؛ جزئیات P4 پیاده‌سازی اولیه شده و پذیرش عملیاتی باز است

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
3. اعتبارسنجی payload و محدودیت‌های موقت ورودی و نرخ اعمال می‌شوند.
4. در P5 بخش‌های مرتبط Knowledge Base به درخواست افزوده خواهند شد؛ در P4 هنوز KB متصل نیست.
5. Worker system prompt محدود و history پاک‌سازی‌شده را می‌سازد.
6. Worker با Secret سمت سرور به OpenRouter Chat Completions درخواست JSON غیر-streaming می‌دهد.
7. برای پرسش‌های دارای دانش محصول معتبر، Worker کارت‌های ساختاریافته را با شناسه، مشخصات تأییدشده و لینک رسمی کاتالوگ برمی‌گرداند؛ UI فقط با DOM API و لینک‌های HTTPS روی `remotevm.ir` کارت را رندر می‌کند.
7. پاسخ و usage محدود و کنترل‌شده به UI برمی‌گردند؛ خطاهای upstream عمومی‌سازی می‌شوند و body Provider افشا نمی‌شود.

محدودیت‌های پیاده‌سازی فعلی P4 (موقت و غیر Production):
- پیام کاربر: حداکثر ۱۰۰۰ کاراکتر.
- بدنه JSON: حداکثر ۱۲٬۰۰۰ بایت.
- history: حداکثر ۶ پیام اخیر و ۶٬۰۰۰ کاراکتر مجموع.
- خروجی مدل: حداکثر ۴۰۰ توکن.
- timeout درخواست Provider: ۲۰ ثانیه.
- rate limit: پنج درخواست در ۶۰ ثانیه به‌ازای IP در حافظه هر isolate؛ محدودیت سراسری یا بودجه هزینه نیست و باید پیش از Production با راهکار هماهنگ جایگزین شود.

## 7. مدل میزبانی

پیشنهاد فعلی استفاده از Workers Static Assets به‌همراه Worker API و اتصال GitHub از طریق Workers Builds است. این روش یک سرویس و یک Origin برای رابط و API فراهم می‌کند و نیاز به CORS بین UI و API را حذف می‌کند.

پیکربندی دقیق Wrangler، نام Worker، مسیر assets و تنظیمات deployment در P1/P4 پس از تأیید حساب Cloudflare ایجاد می‌شوند.

## 8. داده و حریم خصوصی

- نسخه اول بدون حساب کاربری و بدون ذخیره دائمی مکالمه است.
- history فقط در حافظه موقت مرورگر نگهداری می‌شود.
- logها نباید متن کامل پیام یا اطلاعات شخصی غیرضروری را ثبت کنند.
- پیام کاربر برای پردازش به OpenRouter ارسال می‌شود؛ این موضوع باید پیش از انتشار در Privacy Policy سایت توضیح داده شود.
- retention و سیاست پردازش OpenRouter باید پیش از production بررسی شود.


## 9. امنیت دامنه و کارت محصول — P6

- Host allowlist در Worker: `support.remotevm.ir` و `remotevm-support.hutaraa.workers.dev`؛ Hostهای دیگر در مسیرهای Worker با 404 رد می‌شوند. Cloudflare این Worker را فقط با همین Custom Domain و workers.dev منتشر می‌کند.
- مسیرهای Static Assets عمداً asset-first باقی می‌مانند و فقط `/api/*` از Worker عبور می‌کنند تا بارگذاری فایل‌های ثابت همچنان از کش/شبکه Static Assets استفاده کند و هر فایل باعث اجرای Worker نشود. هدرهای HTML از `public/_headers` اعمال می‌شوند.
- Parent-origin allowlist: apex، `www`، تمام زیردامنه‌های HTTPS در `remotevm.ir` و Origin دقیق workers.dev. wildcard زیردامنه apex را شامل نمی‌شود؛ apex جداگانه مجاز است.
- `POST /api/chat` نیازمند Origin دقیقاً هم‌مبدأ با Worker است؛ این کنترل CSRF/مرورگر است و احراز هویت در برابر کلاینتی که Header جعل می‌کند محسوب نمی‌شود.
- CSP `frame-ancestors` برای HTML، به‌همراه `X-Content-Type-Options`، `Referrer-Policy` و `Permissions-Policy` اعمال می‌شود.
- کارت‌های محصول داده ثابت و ساختاریافته‌اند؛ فقط وقتی Knowledge Base با موفقیت بارگذاری و بخش مرتبط پیدا شود برگردانده می‌شوند. قیمت زنده و URL تصویر حدس زده نمی‌شود.

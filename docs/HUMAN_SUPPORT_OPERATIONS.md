# راهنمای راه‌اندازی پشتیبانی انسانی RemoteVM

وضعیت این سند: قرارداد اجرایی شاخه `feat/human-support-telegram-websocket`. کد این شاخه هنوز نباید به Production منتشر شود؛ ابتدا CI، بازبینی امنیتی و آزمایش واقعی گروه تلگرام لازم است.

## 1. اجزای پیاده‌سازی‌شده

- `POST /api/support/session`: ساخت/بازیابی visitor session با شناسه تصادفی و capability token.
- `POST /api/support/handoff`: ساخت Topic در اولین handoff و ارسال خلاصه مکالمه AI و آخرین سؤال.
- `POST /api/support/mode`: تغییر حالت بین `ai` و `human`.
- `POST /api/support/ws-ticket`: صدور ticket یک‌بارمصرف با عمر ۶۰ ثانیه.
- `GET /api/support/socket`: WebSocket متصل به VisitorConversation Durable Object.
- `POST /api/telegram/webhook`: بررسی webhook secret، گروه، Topic و allowlist اپراتورها.
- VisitorConversation: SQLite، حداکثر ۲۰ پیام آخر، ticketها، rate limit، WebSocket Hibernation callbacks و Telegram outbox با retry محدود.
- SupportDirectory: نگاشت یکتای Telegram chat/topic به visitor.
- رابط ویجت: سوییچ AI/Human، ثبت اختیاری نام/شماره، اتصال مجدد و بازیابی پیام‌ها.

## 2. ساخت گروه و ربات تلگرام

1. یک گروه خصوصی جدید در Telegram بسازید.
2. از تنظیمات گروه، Topics/Forum را فعال کنید.
3. Bot را به گروه اضافه و Admin کنید.
4. مجوز مدیریت Topicها و ارسال پیام را به Bot بدهید.
5. Telegram User ID تمام اپراتورهای مجاز را استخراج کنید؛ نام کاربری Telegram معیار مجوز نیست.
6. Chat ID گروه را ثبت کنید. مقدار معمول گروه سوپرگروه با پیشوند منفی است؛ مقدار واقعی را از Bot API دریافت کنید.

هر visitor یک Topic پایدار دارد. حذف دستی Topic یا تغییر گروه، نگاشت موجود را خراب می‌کند؛ در این نسخه برای انتقال گروه باید فرایند مهاجرت جداگانه طراحی شود.

## 3. Cloudflare Secrets و Variables

این مقادیر را فقط در Cloudflare تنظیم کنید؛ هیچ‌کدام را در Git، Frontend یا فایل عمومی قرار ندهید.

Secrets:

```bash
npx wrangler secret put TELEGRAM_BOT_TOKEN
npx wrangler secret put TELEGRAM_WEBHOOK_SECRET
npx wrangler secret put TELEGRAM_SUPPORT_CHAT_ID
npx wrangler secret put TELEGRAM_OPERATOR_IDS
```

برای webhook secret یک مقدار تصادفی قوی (حداقل ۳۲ بایت تصادفی) بسازید. `TELEGRAM_OPERATOR_IDS` فهرست IDهای عددی و جداشده با کاما است؛ برای مثال `123456789,987654321`.

Secretهای موجود AI را نیز حفظ کنید:

```bash
npx wrangler secret put OPENROUTER_API_KEY
```

`OPENROUTER_MODEL` مطابق تنظیم فعلی پروژه باید به‌صورت Variable تنظیم شده باشد.

## 4. ثبت Telegram Webhook

پس از Deploy تأییدشده روی دامنه نهایی Worker، Webhook را روی این URL تنظیم کنید:

`https://support.remotevm.ir/api/telegram/webhook`

نمونه فرمان (توکن و secret را در محیط امن shell وارد کنید؛ مقادیر واقعی را در ترمینال اشتراکی یا گزارش ذخیره نکنید):

```bash
curl -X POST "https://api.telegram.org/bot$TELEGRAM_BOT_TOKEN/setWebhook" \
  -H "Content-Type: application/json" \
  -d "{\"url\":\"https://support.remotevm.ir/api/telegram/webhook\",\"secret_token\":\"$TELEGRAM_WEBHOOK_SECRET\",\"allowed_updates\":[\"message\"]}"
```

بررسی:

```bash
curl "https://api.telegram.org/bot$TELEGRAM_BOT_TOKEN/getWebhookInfo"
```

برای Windows PowerShell:

```powershell
$body = @{
  url = "https://support.remotevm.ir/api/telegram/webhook"
  secret_token = $env:TELEGRAM_WEBHOOK_SECRET
  allowed_updates = @("message")
} | ConvertTo-Json -Compress

Invoke-RestMethod -Method Post `
  -Uri "https://api.telegram.org/bot$env:TELEGRAM_BOT_TOKEN/setWebhook" `
  -ContentType "application/json" `
  -Body $body

Invoke-RestMethod -Uri "https://api.telegram.org/bot$env:TELEGRAM_BOT_TOKEN/getWebhookInfo"
```

در این نسخه فقط پیام متنی عادی در Topic پردازش می‌شود. پیام‌های غیرمتنی، پیام‌های خارج از گروه، Topicهای ناشناخته و اپراتورهای خارج از allowlist نادیده گرفته می‌شوند.

## 5. قرارداد API سمت مرورگر

تمام endpointهای پشتیبانی JSON و same-origin هستند. capability token در `localStorage` نگهداری می‌شود و نباید در URL، log یا Telegram ارسال شود.

- Session: `POST /api/support/session` با `visitor_id` و `session_token` قبلی، در صورت وجود.
- Handoff: `POST /api/support/handoff` با `summary`، `last_question` و اطلاعات اختیاری.
- Mode: `POST /api/support/mode` با `mode: "ai" | "human"`.
- Ticket: `POST /api/support/ws-ticket`.
- Socket: ticket خام فقط یک‌بار و با عمر کوتاه در query استفاده می‌شود؛ capability token بلندمدت هرگز در URL قرار نمی‌گیرد.

در حالت AI، پیام اپراتور در UI زنده نمایش داده نمی‌شود، اما در SQLite/Telegram ثبت می‌شود. بازگشت به Human آخرین ۲۰ پیام ذخیره‌شده را بازیابی می‌کند.

## 6. محدودیت‌ها و تضمین‌ها

- نرخ پیام Human: حداکثر ۵ پیام در ۶۰ ثانیه برای هر visitor.
- سقف اتصال هم‌زمان WebSocket برای هر visitor: ۴.
- Outbox تا ۵ تلاش با backoff محدود انجام می‌دهد. Telegram و SQLite تراکنش مشترک ندارند؛ exactly-once برای ارسال خارجی تضمین نمی‌شود.
- Telegram آرشیو کامل اپراتورهاست؛ API عمومی Bot تاریخچه قدیمی Topic را برای بازیابی کامل ارائه نمی‌کند. UI فقط از SQLite بازیابی می‌کند.
- rate limit endpointهای Worker در حال حاضر best-effort و per-isolate است، نه سهمیه سراسری.
- توکن نشست در localStorage در برابر XSS مصون نیست؛ به همین دلیل تمام پیام‌ها با `textContent` رندر می‌شوند و نباید HTML اپراتور/کاربر اجرا شود.
- حذف داده visitor یا درخواست حذف کامل در این نسخه API مدیریتی ندارد.
- ارسال فایل، عکس، voice، location، edited message و callback query در این نسخه پشتیبانی نمی‌شود.
- اپراتور باید در Topic اختصاصی همان visitor پاسخ دهد؛ پاسخ در گروه عمومی یا Topic دیگر وارد ویجت نمی‌شود.

## 7. تست و پذیرش

```bash
npm install
npm test
npm run check
npm run test:runtime
```

تست‌های API از mock استفاده می‌کنند؛ تست‌های Runtime باید SQLite واقعی Miniflare را اجرا کنند. پیش از انتشار، موارد زیر با Bot واقعی و گروه آزمایشی بررسی شوند:

- ایجاد Topic و نگاشت visitor
- پیام visitor به Topic و پاسخ اپراتور به همان visitor
- چند اپراتور مجاز و یک اپراتور غیرمجاز
- تکرار webhook و reconnect WebSocket
- تغییر Human به AI و بازگشت مجدد
- retry بعد از خطای موقت Telegram
- موبایل، iframe و Originهای مجاز

## 8. مراحل انتشار

1. تمام تست‌های CI سبز شوند.
2. بازبینی مستقل امنیتی انجام شود.
3. Secrets و Variables در محیط آزمایشی ثبت شوند.
4. Bot و گروه آزمایشی ساخته و webhook ثبت شود.
5. آزمایش end-to-end واقعی و بررسی logها انجام شود.
6. فقط پس از تأیید جداگانه، PR به `main` باز و Merge شود.
7. Deploy از Merge مستقل است و تأیید جداگانه می‌خواهد.

هیچ Secret، webhook، merge یا deploy توسط این سند یا تست‌های CI به‌صورت خودکار اعمال نمی‌شود.

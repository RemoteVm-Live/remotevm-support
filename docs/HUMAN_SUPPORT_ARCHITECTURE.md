# معماری پشتیبانی انسانی RemoteVM

وضعیت: معماری H0 مصوب؛ پیاده‌سازی اولیه H1 و Runtime Test Harness اضافه شده‌اند. اجرای واقعی تست‌ها هنوز باید در CI تأیید شود.  
Branch: `feat/human-support-telegram-websocket`  
مبنای طراحی: `main` در commit `fbdeacda5e4cb39a35a3f7610024bc6c9fbd106d`

## 1. هدف و محدوده

افزودن حالت پشتیبانی انسانی زنده به ویجت موجود، در کنار حالت AI. در حالت AI مسیر فعلی Worker و OpenRouter حفظ می‌شود. در حالت انسانی، پیام‌ها از WebSocket به Durable Object می‌روند و از طریق Telegram Bot API به Topic اختصاصی بازدیدکننده ارسال می‌شوند. پاسخ اپراتور از Telegram Webhook دریافت، ذخیره و از WebSocket به ویجت همان بازدیدکننده منتقل می‌شود.

این سند قرارداد طراحی است؛ در H0 هیچ قابلیت اجرایی، Migration، Secret یا تنظیم Cloudflare اعمال نمی‌شود.

## 2. تصمیم‌های قطعی

- یک شناسه تصادفی پایدار برای هر مرورگر؛ بدون الزام ورود.
- شناسه بازدیدکننده به‌تنهایی مجوز دسترسی نیست.
- توکن نشست تصادفی و محرمانه، جدا از شناسه بازدیدکننده، برای مجوز دسترسی.
- نام و شماره موبایل اختیاری؛ OTP در نسخه اول وجود ندارد.
- یک Telegram Forum Topic دائمی برای هر بازدیدکننده.
- گروه خصوصی جدید با Forum Topics فعال.
- چند اپراتور مجاز؛ ثبت Telegram User ID پاسخ‌دهنده.
- انتقال به Human: خلاصه مکالمه AI + آخرین سؤال؛ بدون فراخوانی اضافه OpenRouter برای خلاصه‌سازی.
- تغییر Human به AI، Topic را نمی‌بندد؛ پیام‌های اپراتور همچنان در Telegram و SQLite ثبت می‌شوند.
- در بازگشت به Human، پیام‌های اخیر بازیابی می‌شوند.
- حداکثر ۲۰ پیام انسانی آخر در SQLite برای بازیابی و نمایش ویجت نگهداری می‌شود؛ آرشیو کامل انسانی در Telegram Topic می‌ماند.
- WebSocket Hibernation API برای اتصال‌های بیکار.
- Merge و Deploy دو مرحله مستقل و نیازمند تأیید جداگانه‌اند.

## 3. ساختار Durable Objects

دو کلاس Durable Object در نظر گرفته می‌شود:

### 3.1 `VisitorConversation`

برای هر visitor یک نمونه پایدار، با نام مشتق‌شده از visitor ID. مسئول:
- مالکیت نشست و اعتبارسنجی capability token
- ایجاد/بازیابی Topic بازدیدکننده
- وضعیت AI/Human
- ذخیره پیام‌ها و آخرین ۲۰ پیام انسانی
- مدیریت WebSocket و reconnect
- ارسال پیام کاربر به Telegram
- دریافت و پخش پاسخ اپراتور

### 3.2 `SupportDirectory`

یک Durable Object منطقی برای نگاشت Telegram Topic به visitor:
- کلید نگاشت: `telegram_chat_id + message_thread_id`
- مقدار: `visitor_id`
- ثبت و بازیابی Topic هنگام Webhook
- هدایت رویداد اپراتور به VisitorConversation مربوطه

این Directory فقط عملیات نگاشت سبک انجام می‌دهد؛ متن مکالمه و WebSocket در VisitorConversation نگهداری می‌شوند.

### Wrangler

در `wrangler.jsonc` برای هر دو کلاس binding تعریف می‌شود و هر کلاس در `exports` با `storage: sqlite` ثبت می‌شود. این Worker هنوز Migration قدیمی ندارد؛ بنابراین از روش declarative جدید `exports` استفاده می‌کنیم و آرایه legacy `migrations` اضافه نمی‌کنیم. این دو روش نباید هم‌زمان در یک پیکربندی استفاده شوند.

## 4. مدل داده SQLite

### VisitorConversation

**visitor_profile**
- `visitor_id TEXT PRIMARY KEY`
- `display_name TEXT NULL`
- `phone TEXT NULL`
- `created_at INTEGER`
- `updated_at INTEGER`

**conversation_state**
- `id TEXT PRIMARY KEY` (یک رکورد پایدار برای visitor)
- `mode TEXT` — فقط `ai` یا `human`
- `telegram_chat_id TEXT NULL`
- `message_thread_id INTEGER NULL`
- `last_sequence INTEGER`
- `capability_token_hash TEXT` — هش توکن مجوز؛ هرگز توکن خام ذخیره نمی‌شود.
- `created_at INTEGER`
- `updated_at INTEGER`

**messages**
- `sequence INTEGER PRIMARY KEY AUTOINCREMENT`
- `message_id TEXT UNIQUE` — شناسه داخلی یکتا
- `client_message_id TEXT NULL UNIQUE` — idempotency پیام مرورگر
- `source TEXT` — `visitor`, `operator`, `system`
- `sender_telegram_id TEXT NULL`
- `sender_display_name TEXT NULL`
- `body TEXT`
- `created_at INTEGER`
- `telegram_message_id INTEGER NULL`
- `delivery_status TEXT`

**processed_updates**
- `update_id INTEGER PRIMARY KEY`
- `processed_at INTEGER`

**telegram_outbox**
- `outbox_id TEXT PRIMARY KEY`
- `message_id TEXT`
- `payload_json TEXT`
- `status TEXT`
- `attempts INTEGER`
- `created_at INTEGER`
- `sent_at INTEGER NULL`

Retention پیام‌ها: بعد از درج پیام جدید، فقط ۲۰ پیام انسانی آخر برای نمایش در ویجت نگهداری می‌شوند. رکوردهای deduplication و outbox سیاست پاک‌سازی جداگانه دارند تا حذف پیام قدیمی باعث پردازش دوباره Update نشود.

### SupportDirectory

**topic_routes**
- `telegram_chat_id TEXT`
- `message_thread_id INTEGER`
- `visitor_id TEXT`
- `created_at INTEGER`
- کلید اصلی مرکب: `(telegram_chat_id, message_thread_id)`
- قید یکتا روی هر Topic

## 5. قرارداد HTTP API

تمام مسیرها زیر Origin فعلی Worker و زیر `/api/support` قرار می‌گیرند. پاسخ‌ها JSON، دارای `cache-control: no-store` و دارای خطاهای عمومی و پایدار هستند.

### `POST /api/support/session`

ایجاد یا بازیابی نشست:
- ورودی: `visitor_id` و `session_token` در صورت وجود.
- اگر شناسه/توکن معتبر نباشد، کلاینت یک visitor ID تصادفی جدید می‌سازد و نشست جدید درخواست می‌کند.
- خروجی: `visitor_id`، توکن نشست جدید یا تمدیدشده، `mode` و وضعیت پشتیبانی.
- شناسه visitor بدون توکن معتبر نباید امکان خواندن تاریخچه یا ارسال پیام بدهد.

### `POST /api/support/handoff`

انتقال از AI به Human:
- Authorization با capability token.
- ورودی: `summary`، `last_question` و فیلدهای اختیاری `display_name` و `phone`.
- سرور اندازه و نوع ورودی را اعتبارسنجی می‌کند.
- Topic موجود بازیابی یا در اولین انتقال ایجاد می‌شود.
- خلاصه و آخرین سؤال به Topic ارسال و حالت به `human` تغییر می‌کند.
- خروجی: وضعیت Topic، mode و اطلاعات لازم برای اتصال.

### `POST /api/support/mode`

تغییر حالت با ورودی `mode: "ai" | "human"`.
- تغییر به AI پیام‌های اپراتور را متوقف یا پاک نمی‌کند.
- تغییر به Human Topic و تاریخچه را بازیابی می‌کند.
- این endpoint باید با capability token احراز هویت شود.

### `POST /api/support/ws-ticket`

صدور ticket کوتاه‌عمر و یک‌بارمصرف برای WebSocket:
- نیازمند capability token معتبر.
- ticket فقط برای یک اتصال و مدت کوتاه معتبر است.
- توکن بلندمدت در URL WebSocket قرار نمی‌گیرد.

### `GET /api/support/socket?ticket=...`

ارتقای اتصال به WebSocket:
- فقط ticket معتبر، منقضی‌نشده و مصرف‌نشده پذیرفته می‌شود.
- Origin باید با allowlist فعلی RemoteVM تطبیق کند.
- اتصال به VisitorConversation همان visitor هدایت می‌شود.

### `POST /api/telegram/webhook`

ورودی Telegram Bot API:
- بررسی header `X-Telegram-Bot-Api-Secret-Token`
- بررسی گروه مجاز، Topic و Telegram User ID اپراتور
- Update نامعتبر یا خارج از گروه/Topic مجاز رد یا نادیده گرفته می‌شود.
- پیام با `update_id` deduplicate می‌شود.
- پاسخ اپراتور در VisitorConversation ذخیره و در صورت اتصال Human-mode به WebSocket broadcast می‌شود.

مسیر فعلی `POST /api/chat` برای AI حفظ می‌شود و قرارداد آن در این فاز تغییر نمی‌کند.

## 6. قرارداد WebSocket

پیام‌های کلاینت به سرور:
- `resume`: درخواست همگام‌سازی از آخرین sequence دریافت‌شده
- `message`: شامل `client_message_id` و `text`
- `ping`: بررسی زنده‌بودن اتصال

پیام‌های سرور به کلاینت:
- `ready`: وضعیت اتصال و mode
- `history`: حداکثر ۲۰ پیام اخیر، مرتب‌شده بر اساس sequence
- `ack`: تأیید دریافت پیام با `client_message_id` و وضعیت ارسال
- `message`: پیام جدید با sequence، source، متن، زمان و شناسه/نام اپراتور در صورت وجود
- `status`: وضعیت waiting/answered/reconnecting
- `error`: کد خطای عمومی و قابل نمایش

کلاینت آخرین sequence نمایش‌داده‌شده را نگه می‌دارد. پس از reconnect، سرور پیام‌های دارای sequence بزرگ‌تر را ارسال می‌کند. کلاینت با `message_id` یا sequence از نمایش تکراری جلوگیری می‌کند.

## 7. جریان‌های اصلی

### AI به Human
1. کاربر حالت پشتیبانی انسانی را انتخاب می‌کند.
2. ویجت خلاصه تاریخچه AI و آخرین سؤال را می‌فرستد.
3. Worker نشست را اعتبارسنجی می‌کند.
4. VisitorConversation Topic را بازیابی یا ایجاد می‌کند.
5. Directory نگاشت Topic را ثبت می‌کند.
6. پیام handoff در Topic ارسال می‌شود.
7. حالت Human فعال و WebSocket ticket صادر می‌شود.
8. WebSocket متصل و تاریخچه اخیر همگام می‌شود.

### پیام کاربر در Human
1. کلاینت پیام را با client_message_id می‌فرستد.
2. VisitorConversation پیام را ثبت و outbox ایجاد می‌کند.
3. پیام با `message_thread_id` به Topic ارسال می‌شود.
4. وضعیت ارسال و Telegram message ID ثبت می‌شود.
5. ACK به ویجت برمی‌گردد.

### پاسخ اپراتور
1. اپراتور در Topic اختصاصی پاسخ می‌دهد.
2. Telegram Webhook به Worker می‌رسد.
3. Secret، chat، topic و operator ID بررسی می‌شوند.
4. Directory visitor را پیدا می‌کند.
5. VisitorConversation Update را deduplicate و پیام را ذخیره می‌کند.
6. اگر mode برابر Human باشد، پیام از WebSocket ارسال می‌شود؛ در غیر این صورت فقط ذخیره می‌شود.

### Human به AI
- mode به AI تغییر می‌کند.
- Topic باز می‌ماند.
- پیام‌های اپراتور همچنان در Telegram و SQLite ثبت می‌شوند.
- ویجت در حالت AI پاسخ اپراتور را به‌عنوان پیام زنده نمایش نمی‌دهد.
- با بازگشت به Human، آخرین ۲۰ پیام از SQLite بازیابی می‌شود.

## 8. امنیت

- Origin allowlist فعلی RemoteVM برای HTTP و WebSocket اعمال می‌شود؛ Origin به‌تنهایی احراز هویت نیست.
- visitor ID شناسه عمومی و غیرمحرمانه است؛ capability token با entropy بالا و ذخیره hash سمت سرور مجوز دسترسی است.
- WebSocket فقط با ticket کوتاه‌عمر و یک‌بارمصرف برقرار می‌شود.
- capability token بلندمدت در query string، log یا URL قرار نمی‌گیرد.
- Telegram Bot Token و Webhook Secret فقط Cloudflare Secrets هستند.
- operator allowlist بر اساس Telegram User ID و فقط سمت سرور نگهداری می‌شود.
- پیام‌ها با textContent یا renderer امن نمایش داده می‌شوند؛ HTML اپراتور/کاربر اجرا نمی‌شود.
- سقف طول پیام، نرخ ارسال، تعداد اتصال‌ها و payload اعمال می‌شود.
- اطلاعات تماس اختیاری است و در عنوان Topic قرار نمی‌گیرد.
- پیام‌های خطا نباید Secret، stack trace یا پاسخ خام Telegram/OpenRouter را افشا کنند.

## 9. تنظیمات محرمانه و پیکربندی

Secrets:
- `TELEGRAM_BOT_TOKEN`
- `TELEGRAM_WEBHOOK_SECRET`
- `OPENROUTER_API_KEY` (موجود)

Variables:
- `TELEGRAM_SUPPORT_CHAT_ID`
- `TELEGRAM_OPERATOR_IDS` (لیست شناسه‌های مجاز، قالب نهایی در H2 تعیین می‌شود)

ربات باید در گروه خصوصی جدید مدیر باشد و مجوز مدیریت Forum Topics داشته باشد. Webhook فقط برای endpoint رسمی Worker ثبت می‌شود. هیچ Secret یا شناسه شخصی اپراتور نباید در Frontend یا repository قرار گیرد.

## 10. تست‌های پذیرش

- دو visitor مستقل Topic و تاریخچه مجزا داشته باشند.
- Refresh و reconnect به همان visitor و Topic بازگردد.
- visitor ID بدون capability token دسترسی ایجاد نکند.
- دسترسی cross-visitor غیرممکن باشد.
- Human mode هرگز OpenRouter را فراخوانی نکند.
- AI mode پیام عادی را به Telegram ارسال نکند؛ فقط handoff تأییدشده خلاصه و سؤال آخر را می‌فرستد.
- پاسخ چند اپراتور با sender Telegram ID درست ثبت شود.
- operator خارج از allowlist نتواند پیام را وارد ویجت کند.
- Telegram Update تکراری دوباره ذخیره یا broadcast نشود.
- قطع WebSocket باعث ازدست‌رفتن پیام‌های ذخیره‌شده نشود.
- پس از عبور از ۲۰ پیام، فقط ۲۰ پیام آخر در UI بازیابی شود و آرشیو Telegram دست‌نخورده بماند.
- خطای Telegram مسیر AI را مختل نکند.
- iframe، موبایل، Origin allowlist و نمایش RTL تست شوند.

## 11. مراحل اجرا

- H1: پیکربندی و کلاس‌های Durable Object، SQLite schema و migration
- H2: Telegram Bot، ایجاد Topic و ارسال پیام
- H3: Webhook، اعتبارسنجی اپراتورها و deduplication
- H4: WebSocket Hibernation و همگام‌سازی
- H5: UI سوییچ AI/Human و اطلاعات اختیاری کاربر
- H6: reconnect، replay و سیاست ۲۰ پیام
- H7: امنیت، rate limiting و کنترل سوءاستفاده
- H8: تست یکپارچه و تست واقعی گروه آزمایشی
- H9: مستندات و آماده‌سازی Release

هر فاز با گزارش تغییرات، تست‌ها و معیار پذیرش تحویل می‌شود. هیچ Merge یا Deploy بدون تأیید جداگانه انجام نمی‌شود.

## 12. نکات اجرایی باز برای اعتبارسنجی در H1/H2

- تأیید سهمیه و صورتحساب جاری Cloudflare برای حساب مالک پیش از فعال‌سازی Production.
- انتخاب قالب نهایی نام Topic و قالب متغیر operator IDs.
- تعیین محدودیت‌های دقیق نرخ و اندازه payload با تست واقعی.
- Telegram Bot API امکان خواندن تاریخچه قدیمی Topic را به‌عنوان API عمومی ارائه نمی‌کند؛ بنابراین SQLite مرجع بازیابی ویجت و Telegram آرشیو اپراتورها است.
- ارسال به Telegram و ذخیره نتیجه در دو سیستم مستقل تراکنش اتمیک مشترک ندارد؛ outbox، retry و deduplication برای کاهش تکرار/ازدست‌رفتن پیام استفاده می‌شوند، اما تضمین exactly-once برای اثر خارجی Telegram ادعا نمی‌شود.

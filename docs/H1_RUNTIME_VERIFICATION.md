# H1 Runtime Verification — گزارش پیاده‌سازی

وضعیت این سند: Test harness و اصلاحات Storage به شاخه توسعه افزوده شده‌اند؛ اجرای محلی/CI باید پیش از اعلام PASS انجام شود.

## اصلاحات Storage

- هر VisitorConversation فقط یک visitor_id را می‌پذیرد؛ ثبت شناسه دوم با `visitor_mismatch` رد می‌شود.
- تغییر Profile برای Visitor نامنطبق رد می‌شود.
- Capability hash با `rotateCapabilityTokenHash` قابل Rotation است؛ مقدار خام توکن در Storage وارد نمی‌شود.
- `markTelegramUpdateProcessed` ابتدا cursor را مصرف می‌کند و سپس `rowsWritten` را می‌خواند.
- وضعیت delivery، زمان‌ها، شناسه Telegram و ورودی‌های متنی اعتبارسنجی می‌شوند.
- Topic conflictها با کدهای `topic_owned_by_another_visitor`، `visitor_already_has_topic` و `topic_mapping_conflict` گزارش می‌شوند.
- عملیات تغییر Mode/Topic و Append روی Storage خالی با `not_found` رد می‌شوند.
- `last_sequence` با MAX حفظ می‌شود و Retention فقط ۲۰ پیام آخر را حذف‌نشدنی نگه می‌دارد.

## اجرای تست‌ها

```sh
npm test
npm run check
npm run test:runtime
```

Runtime tests از Miniflare و SQLite واقعی استفاده می‌کنند. Test-only Durable Object classes در `tests/runtime/do-test-entry.js` قرار دارند و در Wrangler Production config ثبت نشده‌اند.

Node unit tests برای بارگذاری ماژول‌های Worker در محیط Node از یک shim آزمایشی در `tests/node-compat/` استفاده می‌کنند. این shim فقط در `npm test` فعال است و `npm run test:runtime` بدون آن اجرا می‌شود؛ بنابراین اثبات وراثت واقعی Durable Object فقط از Runtime tests می‌آید.

## پوشش Runtime

- Schema و ایجاد واقعی DO
- Visitor isolation و رد visitor دوم
- Capability rotation
- Validation و retention بیست پیام
- Sequence افزایشی
- Telegram update deduplication و رقابت هم‌زمان
- Topic mapping conflicts
- Persistence با راه‌اندازی مجدد Miniflare
- وراثت واقعی دو کلاس `VisitorConversation` و `SupportDirectory` از `DurableObject` واقعی `cloudflare:workers`
- یک‌بارمصرف‌بودن و انقضای ticket WebSocket

## محدودیت اثبات

اجرای موفق Miniflare، معادل Deploy یا آزمون کامل Cloudflare Production نیست. WebSocket Hibernation، Telegram Bot API، Webhook، Secrets، اپراتورها، نرخ‌دهی Production و مسیر end-to-end در این مرحله پیاده‌سازی/تأیید نشده‌اند و به فازهای بعدی و Staging نیاز دارند.

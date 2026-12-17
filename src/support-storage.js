const MAX_RETAINED_MESSAGES = 20;
const MAX_MESSAGE_CHARS = 4000;
const MAX_PROFILE_NAME_CHARS = 80;
const MAX_PROFILE_PHONE_CHARS = 32;

function nowSeconds() {
  return Math.floor(Date.now() / 1000);
}

function requiredText(value, maxLength, field) {
  if (typeof value !== "string" || !value.trim() || value.length > maxLength) {
    throw new TypeError(`invalid_${field}`);
  }
  return value.trim();
}

function optionalText(value, maxLength, field) {
  if (value == null || value === "") return null;
  return requiredText(value, maxLength, field);
}

function rows(cursor) {
  return cursor && typeof cursor.toArray === "function" ? cursor.toArray() : [];
}

function initializeSqlite(ctx, statements) {
  const initialize = () => {
    for (const statement of statements) ctx.storage.sql.exec(statement);
  };
  if (typeof ctx.blockConcurrencyWhile === "function") {
    ctx.blockConcurrencyWhile(initialize);
  } else {
    initialize();
  }
}

const VISITOR_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS visitor_profile (
    visitor_id TEXT PRIMARY KEY,
    display_name TEXT,
    phone TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS conversation_state (
    id TEXT PRIMARY KEY,
    mode TEXT NOT NULL CHECK (mode IN ('ai', 'human')),
    telegram_chat_id TEXT,
    message_thread_id INTEGER,
    last_sequence INTEGER NOT NULL DEFAULT 0,
    capability_token_hash TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS messages (
    sequence INTEGER PRIMARY KEY AUTOINCREMENT,
    message_id TEXT NOT NULL UNIQUE,
    client_message_id TEXT UNIQUE,
    source TEXT NOT NULL CHECK (source IN ('visitor', 'operator', 'system')),
    sender_telegram_id TEXT,
    sender_display_name TEXT,
    body TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    telegram_message_id INTEGER,
    delivery_status TEXT NOT NULL DEFAULT 'stored'
  )`,
  `CREATE INDEX IF NOT EXISTS idx_messages_created_at ON messages(created_at)`,
  `CREATE TABLE IF NOT EXISTS processed_updates (
    update_id INTEGER PRIMARY KEY,
    processed_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS telegram_outbox (
    outbox_id TEXT PRIMARY KEY,
    message_id TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('pending', 'sent', 'failed')),
    attempts INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    sent_at INTEGER
  )`
];

const DIRECTORY_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS topic_routes (
    telegram_chat_id TEXT NOT NULL,
    message_thread_id INTEGER NOT NULL,
    visitor_id TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (telegram_chat_id, message_thread_id),
    UNIQUE (visitor_id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_topic_routes_visitor ON topic_routes(visitor_id)`
];

export class VisitorConversation {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    initializeSqlite(ctx, VISITOR_SCHEMA);
  }

  ensureConversation(visitorId, capabilityTokenHash) {
    const id = requiredText(visitorId, 128, "visitor_id");
    const tokenHash = requiredText(capabilityTokenHash, 256, "token_hash");
    const now = nowSeconds();
    this.ctx.storage.sql.exec(
      `INSERT INTO visitor_profile (visitor_id, created_at, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT(visitor_id) DO UPDATE SET updated_at = excluded.updated_at`,
      id, now, now
    );
    this.ctx.storage.sql.exec(
      `INSERT INTO conversation_state
       (id, mode, last_sequence, capability_token_hash, created_at, updated_at)
       VALUES (?, 'ai', 0, ?, ?, ?)
       ON CONFLICT(id) DO NOTHING`,
      id, tokenHash, now, now
    );
    const result = rows(this.ctx.storage.sql.exec(
      `SELECT id, mode, telegram_chat_id, message_thread_id, last_sequence, updated_at
       FROM conversation_state WHERE id = ?`,
      id
    ));
    return result[0] || null;
  }

  getConversation() {
    return rows(this.ctx.storage.sql.exec(
      `SELECT id, mode, telegram_chat_id, message_thread_id, last_sequence, updated_at
       FROM conversation_state LIMIT 1`
    ))[0] || null;
  }

  verifyCapabilityTokenHash(tokenHash) {
    if (typeof tokenHash !== "string" || !tokenHash) return false;
    const stored = rows(this.ctx.storage.sql.exec(
      `SELECT capability_token_hash FROM conversation_state LIMIT 1`
    ))[0];
    return Boolean(stored && stored.capability_token_hash === tokenHash);
  }

  updateProfile(visitorId, profile = {}) {
    const id = requiredText(visitorId, 128, "visitor_id");
    const name = optionalText(profile.displayName, MAX_PROFILE_NAME_CHARS, "display_name");
    const phone = optionalText(profile.phone, MAX_PROFILE_PHONE_CHARS, "phone");
    const now = nowSeconds();
    this.ctx.storage.sql.exec(
      `UPDATE visitor_profile
       SET display_name = ?, phone = ?, updated_at = ?
       WHERE visitor_id = ?`,
      name, phone, now, id
    );
    return rows(this.ctx.storage.sql.exec(
      `SELECT visitor_id, display_name, phone, created_at, updated_at
       FROM visitor_profile WHERE visitor_id = ?`,
      id
    ))[0] || null;
  }

  setMode(mode) {
    if (mode !== "ai" && mode !== "human") throw new TypeError("invalid_mode");
    this.ctx.storage.sql.exec(
      `UPDATE conversation_state SET mode = ?, updated_at = ? WHERE id = (SELECT id FROM conversation_state LIMIT 1)`,
      mode, nowSeconds()
    );
    return this.getConversation();
  }

  setTelegramTopic(chatId, threadId) {
    const chat = requiredText(String(chatId), 64, "telegram_chat_id");
    if (!Number.isSafeInteger(threadId) || threadId <= 0) {
      throw new TypeError("invalid_message_thread_id");
    }
    this.ctx.storage.sql.exec(
      `UPDATE conversation_state
       SET telegram_chat_id = ?, message_thread_id = ?, updated_at = ?
       WHERE id = (SELECT id FROM conversation_state LIMIT 1)`,
      chat, threadId, nowSeconds()
    );
    return this.getConversation();
  }

  appendMessage(message) {
    if (!message || !["visitor", "operator", "system"].includes(message.source)) {
      throw new TypeError("invalid_message_source");
    }
    const messageId = requiredText(message.messageId, 128, "message_id");
    const body = requiredText(message.body, MAX_MESSAGE_CHARS, "message");
    const clientMessageId = optionalText(message.clientMessageId, 128, "client_message_id");
    const senderTelegramId = message.senderTelegramId == null ? null : String(message.senderTelegramId);
    const senderDisplayName = optionalText(message.senderDisplayName, MAX_PROFILE_NAME_CHARS, "sender_display_name");
    const createdAt = Number.isSafeInteger(message.createdAt) ? message.createdAt : nowSeconds();

    this.ctx.storage.sql.exec(
      `INSERT INTO messages
       (message_id, client_message_id, source, sender_telegram_id, sender_display_name, body, created_at, telegram_message_id, delivery_status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(message_id) DO NOTHING`,
      messageId, clientMessageId, message.source, senderTelegramId, senderDisplayName,
      body, createdAt, message.telegramMessageId ?? null, message.deliveryStatus || "stored"
    );

    this.ctx.storage.sql.exec(
      `UPDATE conversation_state
       SET last_sequence = COALESCE((SELECT MAX(sequence) FROM messages), 0), updated_at = ?
       WHERE id = (SELECT id FROM conversation_state LIMIT 1)`,
      nowSeconds()
    );
    this.ctx.storage.sql.exec(
      `DELETE FROM messages
       WHERE sequence NOT IN (SELECT sequence FROM messages ORDER BY sequence DESC LIMIT ?)`,
      MAX_RETAINED_MESSAGES
    );

    return rows(this.ctx.storage.sql.exec(
      `SELECT sequence, message_id, client_message_id, source, sender_telegram_id,
              sender_display_name, body, created_at, telegram_message_id, delivery_status
       FROM messages WHERE message_id = ? OR (? IS NOT NULL AND client_message_id = ?)
       ORDER BY sequence DESC LIMIT 1`,
      messageId, clientMessageId, clientMessageId
    ))[0] || null;
  }

  listMessages(afterSequence = 0) {
    const cursor = Number.isSafeInteger(afterSequence) && afterSequence >= 0 ? afterSequence : 0;
    return rows(this.ctx.storage.sql.exec(
      `SELECT sequence, message_id, client_message_id, source, sender_telegram_id,
              sender_display_name, body, created_at, telegram_message_id, delivery_status
       FROM messages WHERE sequence > ? ORDER BY sequence DESC LIMIT ?
      `,
      cursor, MAX_RETAINED_MESSAGES
    )).reverse();
  }

  markTelegramUpdateProcessed(updateId) {
    if (!Number.isSafeInteger(updateId) || updateId < 0) {
      throw new TypeError("invalid_update_id");
    }
    const before = rows(this.ctx.storage.sql.exec(
      `SELECT update_id FROM processed_updates WHERE update_id = ?`, updateId
    )).length > 0;
    if (before) return false;
    this.ctx.storage.sql.exec(
      `INSERT INTO processed_updates (update_id, processed_at) VALUES (?, ?)`,
      updateId, nowSeconds()
    );
    return true;
  }

  getProfile() {
    return rows(this.ctx.storage.sql.exec(
      `SELECT visitor_id, display_name, phone, created_at, updated_at FROM visitor_profile LIMIT 1`
    ))[0] || null;
  }
}

export class SupportDirectory {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    initializeSqlite(ctx, DIRECTORY_SCHEMA);
  }

  registerTopic(chatId, threadId, visitorId) {
    const chat = requiredText(String(chatId), 64, "telegram_chat_id");
    const visitor = requiredText(visitorId, 128, "visitor_id");
    if (!Number.isSafeInteger(threadId) || threadId <= 0) {
      throw new TypeError("invalid_message_thread_id");
    }
    this.ctx.storage.sql.exec(
      `INSERT INTO topic_routes (telegram_chat_id, message_thread_id, visitor_id, created_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(telegram_chat_id, message_thread_id) DO UPDATE SET visitor_id = excluded.visitor_id
       WHERE topic_routes.visitor_id = excluded.visitor_id`,
      chat, threadId, visitor, nowSeconds()
    );
    return this.findVisitor(chat, threadId);
  }

  findVisitor(chatId, threadId) {
    const chat = requiredText(String(chatId), 64, "telegram_chat_id");
    if (!Number.isSafeInteger(threadId) || threadId <= 0) return null;
    return rows(this.ctx.storage.sql.exec(
      `SELECT visitor_id FROM topic_routes WHERE telegram_chat_id = ? AND message_thread_id = ?`,
      chat, threadId
    ))[0]?.visitor_id || null;
  }

  findTopic(visitorId) {
    const visitor = requiredText(visitorId, 128, "visitor_id");
    return rows(this.ctx.storage.sql.exec(
      `SELECT telegram_chat_id, message_thread_id, visitor_id, created_at
       FROM topic_routes WHERE visitor_id = ?`,
      visitor
    ))[0] || null;
  }
}

export const SUPPORT_STORAGE_LIMITS = Object.freeze({
  maxRetainedMessages: MAX_RETAINED_MESSAGES,
  maxMessageChars: MAX_MESSAGE_CHARS
});

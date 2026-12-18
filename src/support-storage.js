import { DurableObject } from "cloudflare:workers";

const MAX_RETAINED_MESSAGES = 20;
const MAX_MESSAGE_CHARS = 4000;
const MAX_PROFILE_NAME_CHARS = 80;
const MAX_PROFILE_PHONE_CHARS = 32;
const DELIVERY_STATUSES = new Set(["stored", "pending", "sent", "failed"]);

export class SupportStorageError extends Error {
  constructor(code, message = code) {
    super(message);
    this.name = "SupportStorageError";
    this.code = code;
  }
}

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

function assertPositiveSafeInteger(value, field) {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new TypeError(`invalid_${field}`);
  }
}

function assertVisitorId(visitorId) {
  return requiredText(visitorId, 128, "visitor_id");
}

function assertTelegramChatId(chatId) {
  if (!(typeof chatId === "string" || Number.isSafeInteger(chatId))) {
    throw new TypeError("invalid_telegram_chat_id");
  }
  const value = String(chatId);
  if (!/^-?[1-9][0-9]{0,19}$/.test(value)) throw new TypeError("invalid_telegram_chat_id");
  return value;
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
      CHECK (delivery_status IN ('stored', 'pending', 'sent', 'failed'))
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
  )`,
  `CREATE TABLE IF NOT EXISTS ws_tickets (
    ticket_hash TEXT PRIMARY KEY,
    expires_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS support_rate_limits (
    bucket TEXT PRIMARY KEY,
    window_start INTEGER NOT NULL,
    request_count INTEGER NOT NULL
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

export class VisitorConversation extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.ctx = ctx;
    this.env = env;
    initializeSqlite(ctx, VISITOR_SCHEMA);
  }

  currentVisitorId() {
    const profile = rows(this.ctx.storage.sql.exec(
      "SELECT visitor_id FROM visitor_profile LIMIT 1"
    ))[0];
    return profile?.visitor_id || null;
  }

  assertOwner(visitorId) {
    const id = assertVisitorId(visitorId);
    const owner = this.currentVisitorId();
    if (!owner) throw new SupportStorageError("not_found");
    if (owner !== id) throw new SupportStorageError("visitor_mismatch");
    return id;
  }

  ensureConversation(visitorId, capabilityTokenHash) {
    const id = assertVisitorId(visitorId);
    const tokenHash = requiredText(capabilityTokenHash, 256, "token_hash");
    const owner = this.currentVisitorId();
    if (owner && owner !== id) {
      throw new SupportStorageError("visitor_mismatch");
    }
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
    return this.getConversation();
  }

  rotateCapabilityTokenHash(visitorId, newTokenHash) {
    const id = this.assertOwner(visitorId);
    const hash = requiredText(newTokenHash, 256, "token_hash");
    this.ctx.storage.sql.exec(
      "UPDATE conversation_state SET capability_token_hash = ?, updated_at = ? WHERE id = ?",
      hash, nowSeconds(), id
    );
    return true;
  }

  getConversation(visitorId) {
    if (visitorId != null) this.assertOwner(visitorId);
    return rows(this.ctx.storage.sql.exec(
      `SELECT id, mode, telegram_chat_id, message_thread_id, last_sequence, updated_at
       FROM conversation_state LIMIT 1`
    ))[0] || null;
  }

  verifyCapabilityTokenHash(tokenHash) {
    if (typeof tokenHash !== "string" || !tokenHash) return false;
    const stored = rows(this.ctx.storage.sql.exec(
      "SELECT capability_token_hash FROM conversation_state LIMIT 1"
    ))[0];
    return Boolean(stored && stored.capability_token_hash === tokenHash);
  }

  updateProfile(visitorId, profile = {}) {
    const id = this.assertOwner(visitorId);
    if (!profile || typeof profile !== "object" || Array.isArray(profile)) {
      throw new TypeError("invalid_profile");
    }
    const name = optionalText(profile.displayName, MAX_PROFILE_NAME_CHARS, "display_name");
    const phone = optionalText(profile.phone, MAX_PROFILE_PHONE_CHARS, "phone");
    const now = nowSeconds();
    this.ctx.storage.sql.exec(
      `UPDATE visitor_profile
       SET display_name = ?, phone = ?, updated_at = ?
       WHERE visitor_id = ?`,
      name, phone, now, id
    );
    return this.getProfile();
  }

  setMode(mode, visitorId) {
    if (mode !== "ai" && mode !== "human") throw new TypeError("invalid_mode");
    if (visitorId != null) this.assertOwner(visitorId);
    if (!this.getConversation()) throw new SupportStorageError("not_found");
    this.ctx.storage.sql.exec(
      `UPDATE conversation_state SET mode = ?, updated_at = ?
       WHERE id = (SELECT id FROM conversation_state LIMIT 1)`,
      mode, nowSeconds()
    );
    return this.getConversation();
  }

  setTelegramTopic(chatId, threadId, visitorId) {
    if (visitorId != null) this.assertOwner(visitorId);
    const chat = assertTelegramChatId(chatId);
    assertPositiveSafeInteger(threadId, "message_thread_id");
    if (!this.getConversation()) throw new SupportStorageError("not_found");
    this.ctx.storage.sql.exec(
      `UPDATE conversation_state
       SET telegram_chat_id = ?, message_thread_id = ?, updated_at = ?
       WHERE id = (SELECT id FROM conversation_state LIMIT 1)`,
      chat, threadId, nowSeconds()
    );
    return this.getConversation();
  }

  appendMessage(message) {
    if (!message || typeof message !== "object" || Array.isArray(message) ||
        !["visitor", "operator", "system"].includes(message.source)) {
      throw new TypeError("invalid_message_source");
    }
    const messageId = requiredText(message.messageId, 128, "message_id");
    const body = requiredText(message.body, MAX_MESSAGE_CHARS, "message");
    const clientMessageId = optionalText(message.clientMessageId, 128, "client_message_id");
    let senderTelegramId = null;
    if (message.senderTelegramId != null) {
      if (Number.isSafeInteger(message.senderTelegramId) && message.senderTelegramId > 0) {
        senderTelegramId = String(message.senderTelegramId);
      } else if (typeof message.senderTelegramId === "string" &&
          /^[1-9][0-9]{0,19}$/.test(message.senderTelegramId)) {
        senderTelegramId = message.senderTelegramId;
      } else {
        throw new TypeError("invalid_sender_telegram_id");
      }
    }
    const senderDisplayName = optionalText(message.senderDisplayName, MAX_PROFILE_NAME_CHARS, "sender_display_name");
    const createdAt = message.createdAt == null ? nowSeconds() : message.createdAt;
    if (!Number.isSafeInteger(createdAt) || createdAt <= 0) {
      throw new TypeError("invalid_created_at");
    }
    const telegramMessageId = message.telegramMessageId == null ? null : message.telegramMessageId;
    if (telegramMessageId != null) assertPositiveSafeInteger(telegramMessageId, "telegram_message_id");
    const deliveryStatus = message.deliveryStatus == null ? "stored" : message.deliveryStatus;
    if (!DELIVERY_STATUSES.has(deliveryStatus)) throw new TypeError("invalid_delivery_status");

    if (!this.getConversation()) throw new SupportStorageError("not_found");
    this.ctx.storage.sql.exec(
      `INSERT INTO messages
       (message_id, client_message_id, source, sender_telegram_id, sender_display_name, body, created_at, telegram_message_id, delivery_status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT DO NOTHING`,
      messageId, clientMessageId, message.source, senderTelegramId, senderDisplayName,
      body, createdAt, telegramMessageId, deliveryStatus
    );

    this.ctx.storage.sql.exec(
      `UPDATE conversation_state
       SET last_sequence = MAX(last_sequence, COALESCE((SELECT MAX(sequence) FROM messages), 0)),
           updated_at = ?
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
    if (!Number.isSafeInteger(afterSequence) || afterSequence < 0) {
      throw new TypeError("invalid_after_sequence");
    }
    return rows(this.ctx.storage.sql.exec(
      `SELECT sequence, message_id, client_message_id, source, sender_telegram_id,
              sender_display_name, body, created_at, telegram_message_id, delivery_status
       FROM messages WHERE sequence > ? ORDER BY sequence DESC LIMIT ?`,
      afterSequence, MAX_RETAINED_MESSAGES
    )).reverse();
  }

  markTelegramUpdateProcessed(updateId) {
    if (!Number.isSafeInteger(updateId) || updateId < 0) {
      throw new TypeError("invalid_update_id");
    }
    const cursor = this.ctx.storage.sql.exec(
      `INSERT OR IGNORE INTO processed_updates (update_id, processed_at) VALUES (?, ?)`,
      updateId, nowSeconds()
    );
    rows(cursor);
    return cursor?.rowsWritten === 1;
  }

  getProfile() {
    return rows(this.ctx.storage.sql.exec(
      `SELECT visitor_id, display_name, phone, created_at, updated_at FROM visitor_profile LIMIT 1`
    ))[0] || null;
  }
}

export class SupportDirectory extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.ctx = ctx;
    this.env = env;
    initializeSqlite(ctx, DIRECTORY_SCHEMA);
  }

  registerTopic(chatId, threadId, visitorId) {
    const chat = assertTelegramChatId(chatId);
    const visitor = assertVisitorId(visitorId);
    assertPositiveSafeInteger(threadId, "message_thread_id");

    const byTopic = this.findVisitor(chat, threadId);
    const byVisitor = this.findTopic(visitor);
    if (byTopic === visitor && byVisitor?.telegram_chat_id === chat &&
        byVisitor?.message_thread_id === threadId) return visitor;
    if (byTopic && byTopic !== visitor) {
      throw new SupportStorageError("topic_owned_by_another_visitor");
    }
    if (byVisitor && (byVisitor.telegram_chat_id !== chat ||
        byVisitor.message_thread_id !== threadId)) {
      throw new SupportStorageError("visitor_already_has_topic");
    }

    try {
      this.ctx.storage.sql.exec(
        `INSERT INTO topic_routes (telegram_chat_id, message_thread_id, visitor_id, created_at)
         VALUES (?, ?, ?, ?)`,
        chat, threadId, visitor, nowSeconds()
      );
    } catch (error) {
      if (/constraint failed|unique constraint/i.test(String(error?.message || error))) {
        throw new SupportStorageError("topic_mapping_conflict");
      }
      throw error;
    }
    return visitor;
  }

  findVisitor(chatId, threadId) {
    const chat = assertTelegramChatId(chatId);
    if (!Number.isSafeInteger(threadId) || threadId <= 0) return null;
    return rows(this.ctx.storage.sql.exec(
      `SELECT visitor_id FROM topic_routes WHERE telegram_chat_id = ? AND message_thread_id = ?`,
      chat, threadId
    ))[0]?.visitor_id || null;
  }

  findTopic(visitorId) {
    const visitor = assertVisitorId(visitorId);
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

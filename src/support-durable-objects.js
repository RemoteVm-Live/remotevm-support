import {
  VisitorConversation as VisitorConversationStorage,
  SupportDirectory as SupportDirectoryStorage,
  SupportStorageError
} from "./support-storage.js";

const MAX_SOCKET_MESSAGE = 4000;
const TICKET_TTL_SECONDS = 60;
const MAX_SOCKET_COUNT = 4;
const MAX_MESSAGES_PER_MINUTE = 5;

function json(data, status = 200) {
  return Response.json(data, {
    status,
    headers: { "cache-control": "no-store", "x-content-type-options": "nosniff" }
  });
}
function rows(cursor) {
  return cursor && typeof cursor.toArray === "function" ? cursor.toArray() : [];
}
function nowSeconds() {
  return Math.floor(Date.now() / 1000);
}
async function runStorageTransaction(storage, callback) {
  if (typeof storage.transactionSync === "function") return storage.transactionSync(callback);
  return storage.transaction(callback);
}
async function telegramRequest(env, method, payload) {
  if (!env.TELEGRAM_BOT_TOKEN) throw new Error("telegram_not_configured");
  const response = await fetch(
    `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/${method}`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(12000)
    }
  );
  const data = await response.json().catch(() => null);
  if (!response.ok || !data?.ok) throw new Error("telegram_request_failed");
  return data.result;
}

export class VisitorConversation extends VisitorConversationStorage {
  constructor(ctx, env) {
    super(ctx, env);
    this.ctx = ctx;
    this.env = env;

  }

  issueWebSocketTicket(visitorId, tokenHash, ticketHash) {
    this.assertOwner(visitorId);
    if (!this.verifyCapabilityTokenHash(tokenHash)) throw new SupportStorageError("unauthorized");
    if (typeof ticketHash !== "string" || !/^[a-f0-9]{64}$/.test(ticketHash)) {
      throw new TypeError("invalid_ticket");
    }
    const expiresAt = nowSeconds() + TICKET_TTL_SECONDS;
    this.ctx.storage.sql.exec("DELETE FROM ws_tickets WHERE expires_at < ?", nowSeconds());
    this.ctx.storage.sql.exec(
      "INSERT INTO ws_tickets (ticket_hash, expires_at) VALUES (?, ?)",
      ticketHash, expiresAt
    );
    return { expiresAt };
  }

  consumeWebSocketTicket(ticketHash) {
    if (typeof ticketHash !== "string" || !/^[a-f0-9]{64}$/.test(ticketHash)) return false;
    const ticket = rows(this.ctx.storage.sql.exec(
      "SELECT expires_at FROM ws_tickets WHERE ticket_hash = ?", ticketHash
    ))[0];
    this.ctx.storage.sql.exec("DELETE FROM ws_tickets WHERE ticket_hash = ?", ticketHash);
    return Boolean(ticket && ticket.expires_at >= nowSeconds());
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (request.headers.get("upgrade")?.toLowerCase() !== "websocket") {
      return json({ error: "not_found" }, 404);
    }
    if (this.ctx.getWebSockets().length >= MAX_SOCKET_COUNT) {
      return json({ error: "too_many_connections" }, 429);
    }
    const ticketHash = url.searchParams.get("ticket_hash") || "";
    if (!this.consumeWebSocketTicket(ticketHash)) return json({ error: "invalid_ticket" }, 401);
    const afterSequence = Number(url.searchParams.get("after_sequence") || 0);
    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    this.ctx.acceptWebSocket(server);
    server.send(JSON.stringify({
      type: "ready",
      mode: this.getConversation()?.mode || "ai"
    }));
    server.send(JSON.stringify({
      type: "history",
      messages: this.listMessages(Number.isSafeInteger(afterSequence) && afterSequence > 0 ? afterSequence : 0)
    }));
    return new Response(null, { status: 101, webSocket: client });
  }

  consumeMessageRateLimit() {
    const now = nowSeconds();
    this.ctx.storage.sql.exec(
      `INSERT INTO support_rate_limits (bucket, window_start, request_count)
       VALUES ('visitor-message', ?, 1)
       ON CONFLICT(bucket) DO UPDATE SET
         request_count = CASE
           WHEN support_rate_limits.window_start <= ? THEN 1
           ELSE support_rate_limits.request_count + 1
         END,
         window_start = CASE
           WHEN support_rate_limits.window_start <= ? THEN excluded.window_start
           ELSE support_rate_limits.window_start
         END`,
      now, now - 60, now - 60
    );
    const result = rows(this.ctx.storage.sql.exec(
      "SELECT request_count FROM support_rate_limits WHERE bucket = 'visitor-message'"
    ))[0];
    return (result?.request_count || 0) <= MAX_MESSAGES_PER_MINUTE;
  }

  async webSocketMessage(socket, message) {
    let payload;
    try {
      const raw = typeof message === "string" ? message : new TextDecoder().decode(message);
      if (raw.length > MAX_SOCKET_MESSAGE + 512) throw new Error("payload_too_large");
      payload = JSON.parse(raw);
    } catch {
      socket.send(JSON.stringify({ type: "error", code: "invalid_message" }));
      return;
    }
    if (!payload || payload.type !== "message" ||
        typeof payload.text !== "string" || !payload.text.trim() ||
        payload.text.length > MAX_SOCKET_MESSAGE ||
        typeof payload.client_message_id !== "string" ||
        !/^[a-zA-Z0-9_-]{8,128}$/.test(payload.client_message_id)) {
      socket.send(JSON.stringify({ type: "error", code: "invalid_message" }));
      return;
    }
    if (!this.consumeMessageRateLimit()) {
      socket.send(JSON.stringify({ type: "error", code: "rate_limited" }));
      return;
    }
    const state = this.getConversation();
    if (!state || state.mode !== "human" || !state.telegram_chat_id || !state.message_thread_id) {
      socket.send(JSON.stringify({ type: "error", code: "human_support_inactive" }));
      return;
    }

    const existing = rows(this.ctx.storage.sql.exec(
      "SELECT sequence, message_id, client_message_id, delivery_status FROM messages WHERE client_message_id = ?",
      payload.client_message_id
    ))[0];
    if (existing) {
      socket.send(JSON.stringify({
        type: "ack",
        client_message_id: payload.client_message_id,
        delivery_status: existing.delivery_status,
        sequence: existing.sequence
      }));
      return;
    }

    const messageId = crypto.randomUUID();
    const outboxId = crypto.randomUUID();
    const text = payload.text.trim();
    let stored;
    let duplicate = null;
    await runStorageTransaction(this.ctx.storage, () => {
      duplicate = rows(this.ctx.storage.sql.exec(
        "SELECT sequence, delivery_status FROM messages WHERE client_message_id = ?",
        payload.client_message_id
      ))[0] || null;
      if (duplicate) return;
      stored = this.appendMessage({
        messageId,
        clientMessageId: payload.client_message_id,
        source: "visitor",
        body: text,
        deliveryStatus: "pending"
      });
      this.ctx.storage.sql.exec(
        `INSERT INTO telegram_outbox
         (outbox_id, message_id, payload_json, status, attempts, created_at)
         VALUES (?, ?, ?, 'pending', 0, ?)`,
        outboxId, messageId,
        JSON.stringify({
          chat_id: state.telegram_chat_id,
          message_thread_id: state.message_thread_id,
          text
        }),
        nowSeconds()
      );
    });
    if (duplicate) {
      socket.send(JSON.stringify({
        type: "ack",
        client_message_id: payload.client_message_id,
        delivery_status: duplicate.delivery_status,
        sequence: duplicate.sequence
      }));
      return;
    }
    await this.ctx.storage.setAlarm(Date.now() + 15000);
    await this.deliverOutbox(outboxId, socket, payload.client_message_id, stored);
  }

  async deliverOutbox(outboxId, socket = null, clientMessageId = null, stored = null) {
    const entry = rows(this.ctx.storage.sql.exec(
      "SELECT outbox_id, message_id, payload_json, attempts FROM telegram_outbox WHERE outbox_id = ? AND status = 'pending'",
      outboxId
    ))[0];
    if (!entry) return;
    try {
      const sent = await telegramRequest(this.env, "sendMessage", JSON.parse(entry.payload_json));
      this.ctx.storage.sql.exec(
        "UPDATE messages SET delivery_status = 'sent', telegram_message_id = ? WHERE message_id = ?",
        sent.message_id, entry.message_id
      );
      this.ctx.storage.sql.exec(
        "UPDATE telegram_outbox SET status = 'sent', sent_at = ? WHERE outbox_id = ?",
        nowSeconds(), outboxId
      );
      const message = stored
        ? { ...stored, delivery_status: "sent", telegram_message_id: sent.message_id }
        : rows(this.ctx.storage.sql.exec(
            "SELECT sequence, message_id, client_message_id, source, sender_telegram_id, sender_display_name, body, created_at, telegram_message_id, delivery_status FROM messages WHERE message_id = ?",
            entry.message_id
          ))[0];
      this.broadcast({ type: "message", message });
      if (socket && clientMessageId) {
        socket.send(JSON.stringify({
          type: "ack", client_message_id: clientMessageId,
          delivery_status: "sent", sequence: message?.sequence
        }));
      }
    } catch {
      const attempts = entry.attempts + 1;
      const status = attempts >= 5 ? "failed" : "pending";
      this.ctx.storage.sql.exec(
        "UPDATE telegram_outbox SET attempts = ?, status = ? WHERE outbox_id = ?",
        attempts, status, outboxId
      );
      this.ctx.storage.sql.exec(
        "UPDATE messages SET delivery_status = ? WHERE message_id = ?",
        status, entry.message_id
      );
      if (status === "pending") await this.ctx.storage.setAlarm(Date.now() + Math.min(60000, 5000 * (2 ** attempts)));
      if (socket && clientMessageId) {
        socket.send(JSON.stringify({
          type: "ack", client_message_id: clientMessageId,
          delivery_status: status, sequence: stored?.sequence
        }));
      }
    }
  }

  async alarm() {
    const retentionCutoff = nowSeconds() - (30 * 24 * 60 * 60);
    this.ctx.storage.sql.exec("DELETE FROM processed_updates WHERE processed_at < ?", retentionCutoff);
    this.ctx.storage.sql.exec(
      "DELETE FROM telegram_outbox WHERE status IN ('sent', 'failed') AND created_at < ?",
      retentionCutoff
    );
    const pending = rows(this.ctx.storage.sql.exec(
      "SELECT outbox_id FROM telegram_outbox WHERE status = 'pending' ORDER BY created_at LIMIT 10"
    ));
    for (const entry of pending) await this.deliverOutbox(entry.outbox_id);
    const remaining = rows(this.ctx.storage.sql.exec(
      "SELECT 1 AS pending FROM telegram_outbox WHERE status = 'pending' LIMIT 1"
    ));
    if (remaining.length) await this.ctx.storage.setAlarm(Date.now() + 15000);
  }

  webSocketClose() {}
  webSocketError() {}

  broadcast(payload) {
    const encoded = JSON.stringify(payload);
    for (const socket of this.ctx.getWebSockets()) {
      try { socket.send(encoded); } catch { /* closed socket */ }
    }
  }

  async recordOperatorMessage(updateId, message) {
    let result;
    await runStorageTransaction(this.ctx.storage, () => {
      if (!this.markTelegramUpdateProcessed(updateId)) {
        result = { duplicate: true };
        return;
      }
      const stored = this.appendMessage({
        messageId: `tg-${updateId}`,
        source: "operator",
        senderTelegramId: message.senderTelegramId,
        senderDisplayName: message.senderDisplayName,
        body: message.body,
        createdAt: message.createdAt,
        telegramMessageId: message.telegramMessageId,
        deliveryStatus: "stored"
      });
      result = { duplicate: false, message: stored, mode: this.getConversation()?.mode };
    });
    if (!result.duplicate && result.mode === "human" && result.message) {
      this.broadcast({ type: "message", message: result.message });
    }
    return result;
  }
}

export class SupportDirectory extends SupportDirectoryStorage {}

import {
  VisitorConversation as VisitorConversationStorage,
  SupportDirectory as SupportDirectoryStorage,
  SupportStorageError
} from "./support-storage.js";

const MAX_SOCKET_MESSAGE = 4000;
const TICKET_TTL_SECONDS = 60;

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
    const init = () => ctx.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS ws_tickets (
        ticket_hash TEXT PRIMARY KEY,
        expires_at INTEGER NOT NULL
      )
    `);
    if (typeof ctx.blockConcurrencyWhile === "function") ctx.blockConcurrencyWhile(init);
    else init();
  }

  issueWebSocketTicket(visitorId, tokenHash, ticketHash) {
    this.assertOwner(visitorId);
    if (!this.verifyCapabilityTokenHash(tokenHash)) throw new SupportStorageError("unauthorized");
    if (typeof ticketHash !== "string" || ticketHash.length !== 64) throw new TypeError("invalid_ticket");
    const expiresAt = nowSeconds() + TICKET_TTL_SECONDS;
    this.ctx.storage.sql.exec("DELETE FROM ws_tickets WHERE expires_at < ?", nowSeconds());
    this.ctx.storage.sql.exec(
      "INSERT INTO ws_tickets (ticket_hash, expires_at) VALUES (?, ?)",
      ticketHash, expiresAt
    );
    return { expiresAt };
  }

  consumeWebSocketTicket(ticketHash) {
    if (typeof ticketHash !== "string" || ticketHash.length !== 64) return false;
    const ticket = rows(this.ctx.storage.sql.exec(
      "SELECT expires_at FROM ws_tickets WHERE ticket_hash = ?", ticketHash
    ))[0];
    if (!ticket || ticket.expires_at < nowSeconds()) {
      this.ctx.storage.sql.exec("DELETE FROM ws_tickets WHERE ticket_hash = ?", ticketHash);
      return false;
    }
    this.ctx.storage.sql.exec("DELETE FROM ws_tickets WHERE ticket_hash = ?", ticketHash);
    return true;
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (request.headers.get("upgrade")?.toLowerCase() !== "websocket") {
      return json({ error: "not_found" }, 404);
    }
    const ticketHash = url.searchParams.get("ticket_hash") || "";
    if (!this.consumeWebSocketTicket(ticketHash)) return json({ error: "invalid_ticket" }, 401);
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
      messages: this.listMessages(0)
    }));
    return new Response(null, { status: 101, webSocket: client });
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
    const state = this.getConversation();
    if (!state || state.mode !== "human" || !state.telegram_chat_id || !state.message_thread_id) {
      socket.send(JSON.stringify({ type: "error", code: "human_support_inactive" }));
      return;
    }
    const messageId = crypto.randomUUID();
    const stored = this.appendMessage({
      messageId,
      clientMessageId: payload.client_message_id,
      source: "visitor",
      body: payload.text.trim(),
      deliveryStatus: "pending"
    });
    if (!stored) {
      socket.send(JSON.stringify({ type: "error", code: "message_not_saved" }));
      return;
    }
    try {
      const sent = await telegramRequest(this.env, "sendMessage", {
        chat_id: state.telegram_chat_id,
        message_thread_id: state.message_thread_id,
        text: payload.text.trim()
      });
      this.ctx.storage.sql.exec(
        "UPDATE messages SET delivery_status = 'sent', telegram_message_id = ? WHERE message_id = ?",
        sent.message_id, stored.message_id
      );
      const updated = { ...stored, delivery_status: "sent", telegram_message_id: sent.message_id };
      this.broadcast({ type: "message", message: updated });
      socket.send(JSON.stringify({
        type: "ack",
        client_message_id: payload.client_message_id,
        delivery_status: "sent",
        sequence: stored.sequence
      }));
    } catch {
      this.ctx.storage.sql.exec(
        "UPDATE messages SET delivery_status = 'failed' WHERE message_id = ?",
        stored.message_id
      );
      socket.send(JSON.stringify({
        type: "ack",
        client_message_id: payload.client_message_id,
        delivery_status: "failed",
        sequence: stored.sequence
      }));
    }
  }

  webSocketClose() {}
  webSocketError() {}

  broadcast(payload) {
    const encoded = JSON.stringify(payload);
    for (const socket of this.ctx.getWebSockets()) {
      try { socket.send(encoded); } catch { /* closed socket */ }
    }
  }

  recordOperatorMessage(updateId, message) {
    if (!this.markTelegramUpdateProcessed(updateId)) return { duplicate: true };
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
    const mode = this.getConversation()?.mode;
    if (mode === "human" && stored) this.broadcast({ type: "message", message: stored });
    return { duplicate: false, message: stored, mode };
  }
}

export class SupportDirectory extends SupportDirectoryStorage {}

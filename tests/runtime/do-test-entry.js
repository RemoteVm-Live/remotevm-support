import { DurableObject } from "cloudflare:workers";
import {
  VisitorConversation as VisitorConversationStorage,
  SupportDirectory as SupportDirectoryStorage
} from "../../src/support-durable-objects.js";

async function dispatch(storage, request) {
  let input;
  try {
    input = await request.json();
  } catch {
    return Response.json({ ok: false, error: "invalid_json" }, { status: 400 });
  }
  try {
    let result;
    switch (input.action) {
      case "ensure": result = storage.ensureConversation(input.visitorId, input.tokenHash); break;
      case "get": result = storage.getConversation(input.visitorId); break;
      case "rotate": result = storage.rotateCapabilityTokenHash(input.visitorId, input.tokenHash); break;
      case "verify": result = storage.verifyCapabilityTokenHash(input.tokenHash); break;
      case "profile": result = storage.updateProfile(input.visitorId, input.profile); break;
      case "getProfile": result = storage.getProfile(); break;
      case "mode": result = storage.setMode(input.mode, input.visitorId); break;
      case "topic": result = storage.setTelegramTopic(input.chatId, input.threadId, input.visitorId); break;
      case "append": result = storage.appendMessage(input.message); break;
      case "messages": result = storage.listMessages(input.afterSequence ?? 0); break;
      case "processed": result = storage.markTelegramUpdateProcessed(input.updateId); break;
      case "ticket": result = storage.issueWebSocketTicket(input.visitorId, input.tokenHash, input.ticketHash); break;
      case "consumeTicket": result = storage.consumeWebSocketTicket(input.ticketHash); break;
      case "expiredTicket": {
        storage.ctx.storage.sql.exec(
          "INSERT INTO ws_tickets (ticket_hash, expires_at) VALUES (?, ?)",
          input.ticketHash, Math.floor(Date.now() / 1000) - 1
        );
        result = true;
        break;
      }
      case "inheritance": {
        result = {
          durableObject: storage instanceof DurableObject,
          hasContext: Boolean(storage.ctx),
          hasSql: typeof storage.ctx?.storage?.sql?.exec === "function"
        };
        break;
      }
      case "operator": result = await storage.recordOperatorMessage(input.updateId, input.message); break;
      case "outboxCount": result = storage.ctx.storage.sql.exec("SELECT COUNT(*) AS count FROM telegram_outbox").toArray()[0].count; break;
      case "socketMessage": {
        const sent = [];
        await storage.webSocketMessage({ send: value => sent.push(JSON.parse(value)) }, JSON.stringify(input.message));
        result = sent;
        break;
      }
      case "registerTopic": result = storage.registerTopic(input.chatId, input.threadId, input.visitorId); break;
      case "findVisitor": result = storage.findVisitor(input.chatId, input.threadId); break;
      case "findTopic": result = storage.findTopic(input.visitorId); break;
      default: return Response.json({ ok: false, error: "unknown_action" }, { status: 400 });
    }
    return Response.json({ ok: true, result });
  } catch (error) {
    return Response.json({
      ok: false,
      error: error?.code || error?.message || "storage_error"
    }, { status: 400 });
  }
}

export class VisitorConversation extends VisitorConversationStorage {
  fetch(request) { return dispatch(this, request); }
}

export class SupportDirectory extends SupportDirectoryStorage {
  fetch(request) { return dispatch(this, request); }
}

export default {
  fetch() {
    return new Response("Not Found", { status: 404 });
  }
};

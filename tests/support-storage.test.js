import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  VisitorConversation,
  SupportDirectory,
  SUPPORT_STORAGE_LIMITS
} from "../src/support-storage.js";

function createMockContext() {
  const statements = [];
  const ctx = {
    storage: {
      sql: {
        exec(statement, ...bindings) {
          statements.push({ statement, bindings });
          return { toArray: () => [] };
        }
      }
    },
    blockConcurrencyWhile(callback) {
      callback();
    }
  };
  return { ctx, statements };
}

test("VisitorConversation initializes isolated SQLite schema", () => {
  const { ctx, statements } = createMockContext();
  const storage = new VisitorConversation(ctx, {});
  assert.ok(storage);
  const sql = statements.map(item => item.statement).join("\n");
  assert.match(sql, /CREATE TABLE IF NOT EXISTS visitor_profile/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS conversation_state/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS messages/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS processed_updates/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS telegram_outbox/);
  assert.match(sql, /CHECK \(mode IN \('ai', 'human'\)\)/);
  assert.match(sql, /CHECK \(source IN \('visitor', 'operator', 'system'\)\)/);
});

test("SupportDirectory initializes a unique Telegram topic mapping", () => {
  const { ctx, statements } = createMockContext();
  new SupportDirectory(ctx, {});
  const sql = statements.map(item => item.statement).join("\n");
  assert.match(sql, /PRIMARY KEY \(telegram_chat_id, message_thread_id\)/);
  assert.match(sql, /UNIQUE \(visitor_id\)/);
});

test("message retention policy is fixed at twenty", () => {
  assert.equal(SUPPORT_STORAGE_LIMITS.maxRetainedMessages, 20);
});

test("VisitorConversation validates untrusted inputs before SQL", () => {
  const { ctx, statements } = createMockContext();
  const storage = new VisitorConversation(ctx, {});
  const initializedStatements = statements.length;
  assert.throws(() => storage.setMode("admin"), /invalid_mode/);
  assert.throws(() => storage.appendMessage({
    messageId: "m1", source: "operator", body: "x".repeat(4001)
  }), /invalid_message/);
  assert.throws(() => storage.markTelegramUpdateProcessed(-1), /invalid_update_id/);
  assert.throws(() => storage.setTelegramTopic("-100123", 0), /invalid_message_thread_id/);
  assert.equal(statements.length, initializedStatements);
});

test("SQL statements use bound parameters for visitor-controlled values", () => {
  const { ctx, statements } = createMockContext();
  const storage = new VisitorConversation(ctx, {});
  const initializedStatements = statements.length;
  storage.ensureConversation("visitor-1", "hash-value");
  const writes = statements.slice(initializedStatements);
  assert.ok(writes.length >= 2);
  assert.ok(writes.every(item => !item.statement.includes("visitor-1")));
  assert.ok(writes.some(item => item.bindings.includes("visitor-1")));
});

test("storage source exports both Durable Object classes and configured limits", async () => {
  const source = await readFile(new URL("../src/support-storage.js", import.meta.url), "utf8");
  assert.match(source, /export class VisitorConversation/);
  assert.match(source, /export class SupportDirectory/);
  assert.match(source, /MAX_RETAINED_MESSAGES = 20/);
});

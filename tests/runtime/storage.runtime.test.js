import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHarness, call } from "./harness.js";

test("real SQLite initializes, creates a conversation, and isolates visitor identity", async t => {
  const h = await createHarness();
  t.after(() => h.close());
  const a = await h.visitor("visitor-a");
  const created = await call(a, { action: "ensure", visitorId: "visitor-a", tokenHash: "hash-a" });
  assert.equal(created.ok, true);
  assert.equal(created.result.id, "visitor-a");
  assert.equal((await call(a, { action: "ensure", visitorId: "visitor-a", tokenHash: "ignored-hash" })).ok, true);
  assert.equal((await call(a, { action: "verify", tokenHash: "hash-a" })).result, true);
  const mismatch = await call(a, { action: "ensure", visitorId: "visitor-b", tokenHash: "hash-b" });
  assert.equal(mismatch.error, "visitor_mismatch");
  const b = await h.visitor("visitor-b");
  assert.equal((await call(b, { action: "ensure", visitorId: "visitor-b", tokenHash: "hash-b" })).result.id, "visitor-b");
  assert.equal((await call(b, { action: "getProfile" })).result.visitor_id, "visitor-b");
});

test("capability rotation invalidates the previous hash", async t => {
  const h = await createHarness();
  t.after(() => h.close());
  const stub = await h.visitor("rotate");
  await call(stub, { action: "ensure", visitorId: "rotate", tokenHash: "old-hash" });
  assert.equal((await call(stub, { action: "verify", tokenHash: "old-hash" })).result, true);
  assert.equal((await call(stub, { action: "rotate", visitorId: "rotate", tokenHash: "new-hash" })).result, true);
  assert.equal((await call(stub, { action: "verify", tokenHash: "old-hash" })).result, false);
  assert.equal((await call(stub, { action: "verify", tokenHash: "new-hash" })).result, true);
});

test("real SQLite enforces validation, sequence, and twenty-message retention", async t => {
  const h = await createHarness();
  t.after(() => h.close());
  const stub = await h.visitor("messages");
  await call(stub, { action: "ensure", visitorId: "messages", tokenHash: "hash" });
  const invalid = await call(stub, { action: "append", message: {
    messageId: "bad", source: "visitor", body: "x", createdAt: -1
  }});
  assert.equal(invalid.ok, false);
  assert.equal(invalid.error, "invalid_created_at");
  for (let i = 1; i <= 25; i++) {
    const result = await call(stub, { action: "append", message: {
      messageId: "m-" + i, clientMessageId: "c-" + i, source: "visitor",
      body: "message " + i, createdAt: 1700000000 + i
    }});
    assert.equal(result.ok, true);
  }
  const listed = await call(stub, { action: "messages" });
  assert.equal(listed.result.length, 20);
  assert.equal(listed.result[0].message_id, "m-6");
  assert.equal(listed.result.at(-1).message_id, "m-25");
  const state = await call(stub, { action: "get" });
  assert.equal(state.result.last_sequence, 25);
});

test("Telegram update idempotency is based on SQLite insert result", async t => {
  const h = await createHarness();
  t.after(() => h.close());
  const stub = await h.visitor("updates");
  await call(stub, { action: "ensure", visitorId: "updates", tokenHash: "hash" });
  assert.equal((await call(stub, { action: "processed", updateId: 1001 })).result, true);
  assert.equal((await call(stub, { action: "processed", updateId: 1001 })).result, false);
  const concurrent = await Promise.all(Array.from({ length: 8 }, () =>
    call(stub, { action: "processed", updateId: 1002 })
  ));
  assert.equal(concurrent.filter(item => item.result === true).length, 1);
  assert.equal(concurrent.filter(item => item.result === false).length, 7);
});

test("topic directory rejects ownership and visitor mapping conflicts", async t => {
  const h = await createHarness();
  t.after(() => h.close());
  const stub = await h.directoryStub();
  assert.equal((await call(stub, { action: "registerTopic", chatId: "-1001", threadId: 11, visitorId: "v1" })).result, "v1");
  assert.equal((await call(stub, { action: "registerTopic", chatId: "-1001", threadId: 11, visitorId: "v1" })).result, "v1");
  assert.equal((await call(stub, { action: "registerTopic", chatId: "-1001", threadId: 11, visitorId: "v2" })).error, "topic_owned_by_another_visitor");
  assert.equal((await call(stub, { action: "registerTopic", chatId: "-1001", threadId: 12, visitorId: "v1" })).error, "visitor_already_has_topic");
  assert.equal((await call(stub, { action: "findVisitor", chatId: "-1001", threadId: 11 })).result, "v1");
});

test("SQLite state persists across Miniflare restart", async t => {
  const directory = await mkdtemp(join(tmpdir(), "remotevm-support-persist-"));
  let first;
  let second;
  t.after(async () => {
    const cleanupErrors = [];
    for (const runtime of [second, first]) {
      if (!runtime) continue;
      try {
        await runtime.close(false);
      } catch (error) {
        cleanupErrors.push(error);
      }
    }
    try {
      await rm(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    } catch (error) {
      cleanupErrors.push(error);
    }
    if (cleanupErrors.length) {
      throw new AggregateError(cleanupErrors, "Miniflare persistence cleanup failed");
    }
  });
  first = await createHarness(directory);
  const stub = await first.visitor("persisted");
  await call(stub, { action: "ensure", visitorId: "persisted", tokenHash: "persist-hash" });
  await call(stub, { action: "append", message: {
    messageId: "persist-1", source: "visitor", body: "persist me"
  }});
  await first.close(false);
  first = null;
  second = await createHarness(directory);
  const restored = await call(await second.visitor("persisted"), { action: "messages" });
  assert.equal(restored.result.length, 1);
  assert.equal(restored.result[0].body, "persist me");
});

test("Durable Object classes inherit from the real cloudflare:workers base", async t => {
  const h = await createHarness();
  t.after(() => h.close());
  const visitor = await call(await h.visitor("inheritance"), { action: "inheritance" });
  assert.deepEqual(visitor.result, {
    durableObject: true,
    hasContext: true,
    hasSql: true
  });
  const directory = await call(await h.directoryStub(), { action: "inheritance" });
  assert.deepEqual(directory.result, {
    durableObject: true,
    hasContext: true,
    hasSql: true
  });
});


test("WebSocket tickets are one-time and expire through durable SQLite storage", async t => {
  const h = await createHarness();
  t.after(() => h.close());
  const stub = await h.visitor("ticket-owner");
  await call(stub, { action: "ensure", visitorId: "ticket-owner", tokenHash: "token-hash" });
  const ticketHash = "a".repeat(64);
  const issued = await call(stub, {
    action: "ticket", visitorId: "ticket-owner", tokenHash: "token-hash", ticketHash
  });
  assert.equal(issued.ok, true);
  assert.equal((await call(stub, { action: "consumeTicket", ticketHash })).result, true);
  assert.equal((await call(stub, { action: "consumeTicket", ticketHash })).result, false);
  const expiredTicketHash = "b".repeat(64);
  assert.equal((await call(stub, {
    action: "expiredTicket", ticketHash: expiredTicketHash
  })).result, true);
  assert.equal((await call(stub, { action: "consumeTicket", ticketHash: expiredTicketHash })).result, false);
});

test("operator webhook update is atomically deduplicated and stored once", async t => {
  const h = await createHarness();
  t.after(() => h.close());
  const stub = await h.visitor("operator-update");
  await call(stub, { action: "ensure", visitorId: "operator-update", tokenHash: "hash" });
  await call(stub, { action: "mode", visitorId: "operator-update", mode: "human" });
  const message = {
    senderTelegramId: 123456,
    senderDisplayName: "Operator",
    body: "پاسخ کارشناس",
    createdAt: 1700000100,
    telegramMessageId: 91
  };
  const first = await call(stub, { action: "operator", updateId: 5001, message });
  const duplicate = await call(stub, { action: "operator", updateId: 5001, message });
  assert.equal(first.result.duplicate, false);
  assert.equal(duplicate.result.duplicate, true);
  const messages = await call(stub, { action: "messages" });
  assert.equal(messages.result.length, 1);
  assert.equal(messages.result[0].sender_telegram_id, "123456");
});

test("visitor WebSocket messages are persisted and queued before Telegram delivery", async t => {
  const h = await createHarness();
  t.after(() => h.close());
  const stub = await h.visitor("outbox");
  await call(stub, { action: "ensure", visitorId: "outbox", tokenHash: "hash" });
  await call(stub, { action: "topic", visitorId: "outbox", chatId: "-100123", threadId: 22 });
  await call(stub, { action: "mode", visitorId: "outbox", mode: "human" });
  const response = await call(stub, {
    action: "socketMessage",
    message: {
      type: "message",
      client_message_id: "client-message-0001",
      text: "سلام، به راهنمایی نیاز دارم"
    }
  });
  assert.equal(response.ok, true);
  assert.equal(response.result.at(-1).type, "ack");
  assert.equal(response.result.at(-1).delivery_status, "pending");
  const duplicate = await call(stub, {
    action: "socketMessage",
    message: {
      type: "message",
      client_message_id: "client-message-0001",
      text: "سلام، به راهنمایی نیاز دارم"
    }
  });
  assert.equal(duplicate.result.at(-1).type, "ack");
  assert.equal((await call(stub, { action: "outboxCount" })).result, 1);
  const messages = await call(stub, { action: "messages" });
  assert.equal(messages.result.length, 1);
  assert.equal(messages.result[0].delivery_status, "pending");
});


test("Telegram chat identifiers reject missing and non-numeric values", async t => {
  const h = await createHarness();
  t.after(() => h.close());
  const stub = await h.visitor("chat-validation");
  await call(stub, { action: "ensure", visitorId: "chat-validation", tokenHash: "hash" });
  const missing = await call(stub, { action: "topic", visitorId: "chat-validation", threadId: 12 });
  assert.equal(missing.ok, false);
  assert.equal(missing.error, "invalid_telegram_chat_id");
  const invalid = await call(stub, {
    action: "topic", visitorId: "chat-validation", chatId: "undefined", threadId: 12
  });
  assert.equal(invalid.ok, false);
  assert.equal(invalid.error, "invalid_telegram_chat_id");
});

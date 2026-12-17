import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHarness, call } from "./harness.js";

test("real SQLite initializes, creates a conversation, and isolates visitor identity", async t => {
  const h = await createHarness();
  t.after(() => h.close());
  const a = h.visitor("visitor-a");
  const created = await call(a, { action: "ensure", visitorId: "visitor-a", tokenHash: "hash-a" });
  assert.equal(created.ok, true);
  assert.equal(created.result.id, "visitor-a");
  assert.equal((await call(a, { action: "ensure", visitorId: "visitor-a", tokenHash: "ignored-hash" })).ok, true);
  assert.equal((await call(a, { action: "verify", tokenHash: "hash-a" })).result, true);
  const mismatch = await call(a, { action: "ensure", visitorId: "visitor-b", tokenHash: "hash-b" });
  assert.equal(mismatch.error, "visitor_mismatch");
  const b = h.visitor("visitor-b");
  assert.equal((await call(b, { action: "ensure", visitorId: "visitor-b", tokenHash: "hash-b" })).result.id, "visitor-b");
  assert.equal((await call(b, { action: "getProfile" })).result.visitor_id, "visitor-b");
});

test("capability rotation invalidates the previous hash", async t => {
  const h = await createHarness();
  t.after(() => h.close());
  const stub = h.visitor("rotate");
  await call(stub, { action: "ensure", visitorId: "rotate", tokenHash: "old-hash" });
  assert.equal((await call(stub, { action: "verify", tokenHash: "old-hash" })).result, true);
  assert.equal((await call(stub, { action: "rotate", visitorId: "rotate", tokenHash: "new-hash" })).result, true);
  assert.equal((await call(stub, { action: "verify", tokenHash: "old-hash" })).result, false);
  assert.equal((await call(stub, { action: "verify", tokenHash: "new-hash" })).result, true);
});

test("real SQLite enforces validation, sequence, and twenty-message retention", async t => {
  const h = await createHarness();
  t.after(() => h.close());
  const stub = h.visitor("messages");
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
  const stub = h.visitor("updates");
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
  const stub = h.directoryStub();
  assert.equal((await call(stub, { action: "registerTopic", chatId: "-1001", threadId: 11, visitorId: "v1" })).result, "v1");
  assert.equal((await call(stub, { action: "registerTopic", chatId: "-1001", threadId: 11, visitorId: "v1" })).result, "v1");
  assert.equal((await call(stub, { action: "registerTopic", chatId: "-1001", threadId: 11, visitorId: "v2" })).error, "topic_owned_by_another_visitor");
  assert.equal((await call(stub, { action: "registerTopic", chatId: "-1001", threadId: 12, visitorId: "v1" })).error, "visitor_already_has_topic");
  assert.equal((await call(stub, { action: "findVisitor", chatId: "-1001", threadId: 11 })).result, "v1");
});

test("SQLite state persists across Miniflare restart", async t => {
  const directory = await mkdtemp(join(tmpdir(), "remotevm-support-persist-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const first = await createHarness(directory);
  const stub = first.visitor("persisted");
  await call(stub, { action: "ensure", visitorId: "persisted", tokenHash: "persist-hash" });
  await call(stub, { action: "append", message: {
    messageId: "persist-1", source: "visitor", body: "persist me"
  }});
  await first.close(false);
  const second = await createHarness(directory);
  t.after(() => second.close(false));
  const restored = await call(second.visitor("persisted"), { action: "messages" });
  assert.equal(restored.result.length, 1);
  assert.equal(restored.result[0].body, "persist me");
});

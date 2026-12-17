import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

function makeEnv() {
  const visitors = new Map();
  const topicRoutes = new Map();
  const calls = [];
  const VISITOR_CONVERSATION = {
    idFromName: value => value,
    get(id) {
      if (!visitors.has(id)) {
        const state = {
          id, mode: "ai", capability_token_hash: null,
          telegram_chat_id: null, message_thread_id: null, messages: []
        };
        visitors.set(id, {
          state,
          async ensureConversation(visitorId, hash) {
            if (state.id !== visitorId) throw new Error("visitor_mismatch");
            state.capability_token_hash ||= hash;
            return { id: visitorId, mode: state.mode };
          },
          async verifyCapabilityTokenHash(hash) { return state.capability_token_hash === hash; },
          async getConversation() { return { ...state }; },
          async getProfile() { return state.profile || null; },
          async listMessages() { return state.messages.slice(); },
          async updateProfile(id, profile) { state.profile = profile; return profile; },
          async setTelegramTopic(chat, thread) {
            state.telegram_chat_id = chat;
            state.message_thread_id = thread;
            return { ...state };
          },
          async setMode(mode) { state.mode = mode; return { ...state }; },
          async issueWebSocketTicket() { return { expiresAt: 9999999999 }; },
          async recordOperatorMessage(updateId, message) {
            if (state.messages.some(item => item.updateId === updateId)) return { duplicate: true };
            state.messages.push({ updateId, ...message });
            return { duplicate: false };
          }
        });
      }
      return visitors.get(id);
    }
  };
  const SUPPORT_DIRECTORY = {
    idFromName: value => value,
    get() {
      return {
        async registerTopic(chat, thread, visitorId) {
          topicRoutes.set(chat + ":" + thread, visitorId);
          return visitorId;
        },
        async findVisitor(chat, thread) { return topicRoutes.get(chat + ":" + thread) || null; }
      };
    }
  };
  return {
    env: {
      VISITOR_CONVERSATION, SUPPORT_DIRECTORY,
      TELEGRAM_BOT_TOKEN: "test-bot-token",
      TELEGRAM_WEBHOOK_SECRET: "test-webhook-secret",
      TELEGRAM_SUPPORT_CHAT_ID: "-1001234567890",
      TELEGRAM_OPERATOR_IDS: "12345,67890"
    },
    visitors, topicRoutes, calls
  };
}

let nextIp = 1;
function request(path, body, headers = {}) {
  return new Request("https://support.remotevm.ir" + path, {
    method: "POST",
    headers: { "content-type": "application/json", "cf-connecting-ip": `192.0.2.${nextIp++}`, ...headers },
    body: JSON.stringify(body)
  });
}

test("support session issues a random capability and resumes only with the matching token", async () => {
  const { env } = makeEnv();
  const firstResponse = await worker.fetch(request("/api/support/session", {}), env);
  assert.equal(firstResponse.status, 200);
  const first = await firstResponse.json();
  assert.match(first.visitor_id, /^[a-f0-9]{32}$/);
  assert.match(first.session_token, /^[a-f0-9]{64}$/);

  const resumedResponse = await worker.fetch(request("/api/support/session", first), env);
  const resumed = await resumedResponse.json();
  assert.equal(resumed.visitor_id, first.visitor_id);
  assert.equal(resumed.session_token, first.session_token);

  const forgedResponse = await worker.fetch(request("/api/support/session", {
    visitor_id: first.visitor_id, session_token: "0".repeat(64)
  }), env);
  const forged = await forgedResponse.json();
  assert.notEqual(forged.visitor_id, first.visitor_id);
});

test("human handoff creates one topic and sends summary without invoking OpenRouter", async () => {
  const { env, calls } = makeEnv();
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    const method = String(url).split("/").at(-1);
    calls.push({ method, body: JSON.parse(options.body) });
    const result = method === "createForumTopic"
      ? { message_thread_id: 77 }
      : { message_id: 9001 };
    return new Response(JSON.stringify({ ok: true, result }), { status: 200 });
  };
  try {
    const session = await (await worker.fetch(request("/api/support/session", {}), env)).json();
    const response = await worker.fetch(request("/api/support/handoff", {
      ...session,
      summary: "کاربر درباره اتصال OBS سؤال کرد.",
      last_question: "چطور OBS را متصل کنم؟",
      display_name: "کاربر آزمایشی",
      phone: "09120000000"
    }), env);
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.mode, "human");
    assert.equal(calls.map(item => item.method).join(","), "createForumTopic,sendMessage");
    assert.match(calls[1].body.text, /چطور OBS را متصل کنم/);
    assert.equal(calls[1].body.message_thread_id, 77);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Telegram webhook rejects invalid secret and ignores non-allowlisted operators", async () => {
  const { env } = makeEnv();
  const update = {
    update_id: 10,
    message: {
      message_id: 22, message_thread_id: 77, date: 1700000000,
      chat: { id: -1001234567890 },
      from: { id: 99999, first_name: "Unknown", is_bot: false },
      text: "unauthorized reply"
    }
  };
  const denied = await worker.fetch(request("/api/telegram/webhook", update), env);
  assert.equal(denied.status, 401);
  const ignored = await worker.fetch(request("/api/telegram/webhook", update, {
    "x-telegram-bot-api-secret-token": "test-webhook-secret"
  }), env);
  assert.equal(ignored.status, 200);
  assert.deepEqual(await ignored.json(), { ok: true });
});

test("Telegram webhook records only allowlisted operator messages for a mapped topic", async () => {
  const { env, visitors, topicRoutes } = makeEnv();
  const session = await (await worker.fetch(request("/api/support/session", {}), env)).json();
  topicRoutes.set("-1001234567890:77", session.visitor_id);
  const update = {
    update_id: 11,
    message: {
      message_id: 23, message_thread_id: 77, date: 1700000001,
      chat: { id: -1001234567890 },
      from: { id: 12345, first_name: "Support", is_bot: false },
      text: "پاسخ کارشناس"
    }
  };
  const response = await worker.fetch(request("/api/telegram/webhook", update, {
    "x-telegram-bot-api-secret-token": "test-webhook-secret"
  }), env);
  assert.equal(response.status, 200);
  const state = visitors.get(session.visitor_id).state;
  assert.equal(state.messages.length, 1);
  assert.equal(state.messages[0].body, "پاسخ کارشناس");
});


test("returning from AI mode resumes the existing Telegram topic without a second handoff", async () => {
  const { env, calls } = makeEnv();
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    const method = String(url).split("/").at(-1);
    calls.push({ method, body: JSON.parse(options.body) });
    const result = method === "createForumTopic"
      ? { message_thread_id: 88 }
      : { message_id: 9100 };
    return new Response(JSON.stringify({ ok: true, result }), { status: 200 });
  };
  try {
    const session = await (await worker.fetch(request("/api/support/session", {}), env)).json();
    const handoff = await worker.fetch(request("/api/support/handoff", {
      ...session, summary: "", last_question: "نیاز به کارشناس دارم"
    }), env);
    const first = await handoff.json();
    assert.equal(first.has_human_support, true);
    await worker.fetch(request("/api/support/mode", {
      ...first, mode: "ai"
    }), env);
    const resumed = await worker.fetch(request("/api/support/mode", {
      ...first, mode: "human"
    }), env);
    assert.equal(resumed.status, 200);
    assert.equal((await resumed.json()).mode, "human");
    assert.equal(calls.length, 2);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

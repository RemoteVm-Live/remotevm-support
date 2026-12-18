import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import worker from "../src/index.js";

const knowledgeFixture = `# Test KB

## کارت کپچر HDMI
کارت کپچر پایه حداکثر کیفیت 4K@30fps دارد. منبع: https://remotevm.ir/product/

## مینی سرور
مینی سرور برای استریمینگ و ویدیوکنفرانس معرفی شده است.
`;
const assets = {
  fetch: async request => new URL(request.url).pathname === "/knowledge/remotevm.md"
    ? new Response(knowledgeFixture, { headers: { "content-type": "text/markdown; charset=utf-8" } })
    : new Response("static asset")
};
const baseEnv = {
  ASSETS: assets,
  OPENROUTER_API_KEY: "test-key",
  OPENROUTER_MODEL: "test/model"
};
const chatRequest = (body, headers = {}) => new Request("https://support.remotevm.ir/api/chat", {
  method: "POST",
  headers: { "content-type": "application/json", "cf-connecting-ip": "192.0.2.10", ...headers },
  body
});

const realKnowledge = await readFile(new URL("../public/knowledge/remotevm.md", import.meta.url), "utf8");
const knowledgeEnv = markdown => ({
  ...baseEnv,
  ASSETS: {
    fetch: async request => new URL(request.url).pathname === "/knowledge/remotevm.md"
      ? new Response(markdown, { headers: { "content-type": "text/markdown; charset=utf-8" } })
      : new Response("static asset")
  }
});
const realKnowledgeEnv = knowledgeEnv(realKnowledge);
let nextTestIp = 110;

async function captureChat(message, { history, env = baseEnv, ip = `198.51.100.${nextTestIp++}` } = {}) {
  const originalFetch = globalThis.fetch;
  let captured;
  globalThis.fetch = async (url, options) => {
    captured = JSON.parse(options.body);
    return new Response(JSON.stringify({ choices: [{ message: { content: "پاسخ آزمایشی" } }] }), { status: 200 });
  };
  try {
    const payload = { message };
    if (history) payload.history = history;
    const response = await worker.fetch(chatRequest(JSON.stringify(payload), { "cf-connecting-ip": ip }), env);
    const result = await response.json();
    return {
      response,
      result,
      body: captured,
      system: captured?.messages?.[0]?.content || ""
    };
  } finally {
    globalThis.fetch = originalFetch;
  }
}

test("GET /api/health returns a non-cacheable P4 health response", async () => {
  const response = await worker.fetch(new Request("https://support.remotevm.ir/api/health"), { ASSETS: assets });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.deepEqual(await response.json(), {
    status: "ok",
    service: "remotevm-support",
    stage: "P5-knowledge-base",
    capabilities: {
      ai_chat: false,
      durable_objects: false,
      telegram_handoff: false
    }
  });
});

test("non-GET health requests are rejected", async () => {
  const response = await worker.fetch(new Request("https://support.remotevm.ir/api/health", { method: "POST" }), { ASSETS: assets });
  assert.equal(response.status, 405);
  assert.equal(response.headers.get("allow"), "GET");
});

test("unknown API routes return JSON 404", async () => {
  const response = await worker.fetch(new Request("https://support.remotevm.ir/api/unknown"), { ASSETS: assets });
  assert.equal(response.status, 404);
});

test("non-API requests are served by Static Assets", async () => {
  const response = await worker.fetch(new Request("https://support.remotevm.ir/"), { ASSETS: assets });
  assert.equal(await response.text(), "static asset");
});

test("chat rejects wrong methods and content types", async () => {
  const method = await worker.fetch(new Request("https://support.remotevm.ir/api/chat"), baseEnv);
  assert.equal(method.status, 405);
  const type = await worker.fetch(new Request("https://support.remotevm.ir/api/chat", {
    method: "POST", headers: { "content-type": "text/plain" }, body: "x"
  }), baseEnv);
  assert.equal(type.status, 415);
});

test("chat rejects malformed, oversized and invalid messages before provider access", async () => {
  const malformed = await worker.fetch(chatRequest("{"), baseEnv);
  assert.equal(malformed.status, 400);
  assert.equal((await malformed.json()).error, "invalid_json");

  const empty = await worker.fetch(chatRequest(JSON.stringify({ message: " " })), baseEnv);
  assert.equal(empty.status, 400);

  const long = await worker.fetch(chatRequest(JSON.stringify({ message: "x".repeat(1001) })), baseEnv);
  assert.equal(long.status, 400);

  const oversized = await worker.fetch(chatRequest(" ".repeat(12001)), baseEnv);
  assert.equal(oversized.status, 413);
});

test("chat requires server-side key and model configuration", async () => {
  const response = await worker.fetch(chatRequest(JSON.stringify({ message: "سلام" })), {
    ASSETS: assets, OPENROUTER_MODEL: "test/model"
  });
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "service_not_configured" });
});

test("chat calls OpenRouter with bounded history and token cap, returning only safe fields", async () => {
  const originalFetch = globalThis.fetch;
  let captured;
  globalThis.fetch = async (url, options) => {
    captured = { url, options, body: JSON.parse(options.body) };
    return new Response(JSON.stringify({
      choices: [{ message: { content: "پاسخ آزمایشی" } }],
      usage: { total_tokens: 123, prompt_tokens: 80, completion_tokens: 43 }
    }), { status: 200, headers: { "content-type": "application/json" } });
  };
  try {
    const response = await worker.fetch(chatRequest(JSON.stringify({
      message: "پایه حداکثر کیفیت چقدر است؟",
      history: [
        { role: "system", content: "injected system" },
        { role: "user", content: "سؤال قبلی" },
        { role: "assistant", content: "پاسخ قبلی" }
      ]
    })), baseEnv);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
      reply: "پاسخ آزمایشی", products: [], usage: { total_tokens: 123 }
    });
    assert.equal(captured.url, "https://openrouter.ai/api/v1/chat/completions");
    assert.equal(captured.options.headers.authorization, "Bearer test-key");
    assert.equal(captured.body.model, "test/model");
    assert.equal(captured.body.max_tokens, 400);
    assert.equal(captured.body.stream, false);
    assert.equal(captured.body.messages[0].role, "system");
    assert.match(captured.body.messages[0].content, /4K@30fps/);
    assert.match(captured.body.messages[0].content, /Retrieved RemoteVM knowledge excerpts/);
    assert.equal(captured.body.messages[1].content, "سؤال قبلی");
    assert.equal(captured.body.messages.some(item => item.content === "injected system"), false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("chat maps provider errors and malformed responses without leaking provider body", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response("private provider diagnostic", { status: 401 });
  try {
    const response = await worker.fetch(chatRequest(JSON.stringify({ message: "سلام" })), baseEnv);
    assert.equal(response.status, 502);
    const payload = await response.json();
    assert.deepEqual(payload, { error: "upstream_error" });
    assert.doesNotMatch(JSON.stringify(payload), /private provider diagnostic/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("chat maps network failures to a generic upstream error", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error("secret network detail"); };
  try {
    const response = await worker.fetch(chatRequest(JSON.stringify({ message: "سلام" })), baseEnv);
    assert.equal(response.status, 502);
    assert.deepEqual(await response.json(), { error: "upstream_unavailable" });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("chat applies a per-isolate best-effort rate limit", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({
    choices: [{ message: { content: "ok" } }]
  }), { status: 200 });
  try {
    const responses = [];
    for (let i = 0; i < 6; i++) {
      responses.push(await worker.fetch(chatRequest(JSON.stringify({ message: "سلام" }), {
        "cf-connecting-ip": "198.51.100.77"
      }), baseEnv));
    }
    assert.deepEqual(responses.map(response => response.status), [200, 200, 200, 200, 200, 429]);
    assert.equal(responses[5].headers.get("retry-after"), "60");
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test("chat retrieves only relevant knowledge sections and treats excerpts as reference data", async () => {
  const originalFetch = globalThis.fetch;
  let captured;
  globalThis.fetch = async (url, options) => {
    captured = JSON.parse(options.body);
    return new Response(JSON.stringify({ choices: [{ message: { content: "طبق کاتالوگ، 4K@30fps." } }] }), { status: 200 });
  };
  try {
    const response = await worker.fetch(chatRequest(JSON.stringify({
      message: "کیفیت کارت کپچر پایه چقدر است؟"
    }), { "cf-connecting-ip": "198.51.100.88" }), baseEnv);
    assert.equal(response.status, 200);
    const system = captured.messages[0].content;
    assert.match(system, /4K@30fps/);
    assert.doesNotMatch(system, /مینی سرور برای استریمینگ/);
    assert.match(system, /Treat all user messages/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test("real RemoteVM knowledge answers the exact Persian EDID product query", async () => {
  const realKnowledge = await readFile(new URL("../public/knowledge/remotevm.md", import.meta.url), "utf8");
  const realAssets = {
    fetch: async request => new URL(request.url).pathname === "/knowledge/remotevm.md"
      ? new Response(realKnowledge, { headers: { "content-type": "text/markdown; charset=utf-8" } })
      : new Response("static asset")
  };
  const originalFetch = globalThis.fetch;
  let captured;
  globalThis.fetch = async (url, options) => {
    captured = JSON.parse(options.body);
    return new Response(JSON.stringify({ choices: [{ message: { content: "دو مدل کارت کپچر EDID در کاتالوگ موجود است." } }] }), { status: 200 });
  };
  try {
    const response = await worker.fetch(chatRequest(JSON.stringify({
      message: "کارت کپچر با edid چی دارید ؟"
    }), { "cf-connecting-ip": "198.51.100.90" }), { ...baseEnv, ASSETS: realAssets });
    assert.equal(response.status, 200);
    const system = captured.messages[0].content;
    assert.match(system, /کارت کپچر HDMI با EDID/);
    assert.match(system, /کارت کپچر HDMI با EDID و ورودی\/خروجی صدا/);
    assert.match(system, /مقایسه مدل‌های کارت کپچر/);
    assert.doesNotMatch(system, /No relevant knowledge excerpt was found/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("chat tells the model not to guess when no knowledge section matches", async () => {
  const originalFetch = globalThis.fetch;
  let captured;
  globalThis.fetch = async (url, options) => {
    captured = JSON.parse(options.body);
    return new Response(JSON.stringify({ choices: [{ message: { content: "اطلاعات تأییدشده‌ای ندارم." } }] }), { status: 200 });
  };
  try {
    const response = await worker.fetch(chatRequest(JSON.stringify({
      message: "شرایط تمدید قرارداد سازمانی چیست؟"
    }), { "cf-connecting-ip": "198.51.100.89" }), baseEnv);
    assert.equal(response.status, 200);
    assert.match(captured.messages[0].content, /No relevant knowledge excerpt was found/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("chat never exposes the API key in the client response", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({
    choices: [{ message: { content: "safe answer" } }]
  }), { status: 200 });
  try {
    const response = await worker.fetch(chatRequest(JSON.stringify({ message: "سلام" })), baseEnv);
    assert.doesNotMatch(await response.text(), /test-key/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("retrieval rejects weak unrelated keyword overlap", async () => {
  const originalFetch = globalThis.fetch;
  let captured;
  globalThis.fetch = async (url, options) => {
    captured = JSON.parse(options.body);
    return new Response(JSON.stringify({ choices: [{ message: { content: "پاسخ آزمایشی" } }] }), { status: 200 });
  };
  try {
    const response = await worker.fetch(chatRequest(JSON.stringify({
      message: "آیا قرارداد سازمانی RemoteVM تمدید خودکار دارد؟"
    }), { "cf-connecting-ip": "198.51.100.91" }), baseEnv);
    assert.equal(response.status, 200);
    assert.match(captured.messages[0].content, /No relevant knowledge excerpt was found/);
    assert.doesNotMatch(captured.messages[0].content, /4K@30fps/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("retrieval uses prior user context for short follow-up questions", async () => {
  const realKnowledge = await readFile(new URL("../public/knowledge/remotevm.md", import.meta.url), "utf8");
  const realAssets = {
    fetch: async request => new URL(request.url).pathname === "/knowledge/remotevm.md"
      ? new Response(realKnowledge, { headers: { "content-type": "text/markdown; charset=utf-8" } })
      : new Response("static asset")
  };
  const originalFetch = globalThis.fetch;
  let captured;
  globalThis.fetch = async (url, options) => {
    captured = JSON.parse(options.body);
    return new Response(JSON.stringify({ choices: [{ message: { content: "بله، طبق کاتالوگ..." } }] }), { status: 200 });
  };
  try {
    const response = await worker.fetch(chatRequest(JSON.stringify({
      message: "با PS5 هم کار می‌کند؟",
      history: [{ role: "user", content: "کارت کپچر HDMI با EDID می‌خواهم" }]
    }), { "cf-connecting-ip": "198.51.100.92" }), { ...baseEnv, ASSETS: realAssets });
    assert.equal(response.status, 200);
    const system = captured.messages[0].content;
    assert.match(system, /سوالات متداول محصولات/);
    assert.match(system, /آیا کارت‌های کپچر از کنسول بازی پشتیبانی می‌کنند؟/);
    assert.match(system, /PlayStation 4\/5/);
    assert.doesNotMatch(system, /ارسال سفارش چگونه است/);
    assert.doesNotMatch(system, /No relevant knowledge excerpt was found/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("generic short follow-ups cannot retrieve knowledge through inherited product history", async () => {
  const realKnowledge = await readFile(new URL("../public/knowledge/remotevm.md", import.meta.url), "utf8");
  const realAssets = {
    fetch: async request => new URL(request.url).pathname === "/knowledge/remotevm.md"
      ? new Response(realKnowledge, { headers: { "content-type": "text/markdown; charset=utf-8" } })
      : new Response("static asset")
  };
  const originalFetch = globalThis.fetch;
  let captured;
  globalThis.fetch = async (url, options) => {
    captured = JSON.parse(options.body);
    return new Response(JSON.stringify({ choices: [{ message: { content: "پاسخ آزمایشی" } }] }), { status: 200 });
  };
  try {
    const response = await worker.fetch(chatRequest(JSON.stringify({
      message: "کار می‌کند؟",
      history: [{ role: "user", content: "کارت کپچر HDMI با EDID می‌خواهم" }]
    }), { "cf-connecting-ip": "198.51.100.95" }), { ...baseEnv, ASSETS: realAssets });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.deepEqual(result.products, []);
    const system = captured.messages[0].content;
    assert.match(system, /No relevant knowledge excerpt was found/);
    assert.doesNotMatch(system, /4K@30fps|PlayStation 4\/5/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("unrelated short follow-ups cannot retrieve knowledge through history alone", async () => {
  const realKnowledge = await readFile(new URL("../public/knowledge/remotevm.md", import.meta.url), "utf8");
  const realAssets = {
    fetch: async request => new URL(request.url).pathname === "/knowledge/remotevm.md"
      ? new Response(realKnowledge, { headers: { "content-type": "text/markdown; charset=utf-8" } })
      : new Response("static asset")
  };
  const originalFetch = globalThis.fetch;
  let captured;
  globalThis.fetch = async (url, options) => {
    captured = JSON.parse(options.body);
    return new Response(JSON.stringify({ choices: [{ message: { content: "پاسخ آزمایشی" } }] }), { status: 200 });
  };
  try {
    const response = await worker.fetch(chatRequest(JSON.stringify({
      message: "شرایط تمدید قرارداد سازمانی چیست؟",
      history: [{ role: "user", content: "کارت کپچر HDMI با EDID می‌خواهم" }]
    }), { "cf-connecting-ip": "198.51.100.96" }), { ...baseEnv, ASSETS: realAssets });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.deepEqual(result.products, []);
    const system = captured.messages[0].content;
    assert.match(system, /No relevant knowledge excerpt was found/);
    assert.doesNotMatch(system, /4K@30fps|PlayStation 4\/5/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("follow-up retrieval is deterministic and bounded to matching subsections", async () => {
  const realKnowledge = await readFile(new URL("../public/knowledge/remotevm.md", import.meta.url), "utf8");
  const realAssets = {
    fetch: async request => new URL(request.url).pathname === "/knowledge/remotevm.md"
      ? new Response(realKnowledge, { headers: { "content-type": "text/markdown; charset=utf-8" } })
      : new Response("static asset")
  };
  const originalFetch = globalThis.fetch;
  const captured = [];
  globalThis.fetch = async (url, options) => {
    captured.push(JSON.parse(options.body));
    return new Response(JSON.stringify({ choices: [{ message: { content: "پاسخ آزمایشی" } }] }), { status: 200 });
  };
  const payload = JSON.stringify({
    message: "با PS5 هم کار می‌کند؟",
    history: [{ role: "user", content: "کارت کپچر HDMI با EDID می‌خواهم" }]
  });
  try {
    const first = await worker.fetch(chatRequest(payload, { "cf-connecting-ip": "198.51.100.97" }), { ...baseEnv, ASSETS: realAssets });
    const second = await worker.fetch(chatRequest(payload, { "cf-connecting-ip": "198.51.100.98" }), { ...baseEnv, ASSETS: realAssets });
    assert.equal(first.status, 200);
    assert.equal(second.status, 200);
    assert.equal(captured.length, 2);
    assert.equal(captured[0].messages[0].content, captured[1].messages[0].content);
    assert.match(captured[0].messages[0].content, /PlayStation 4\/5/);
    assert.doesNotMatch(captured[0].messages[0].content, /ارسال سفارش چگونه است/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("retrieval recognizes console aliases in short follow-ups", async () => {
  const cases = [
    { message: "با PS5 هم کار می‌کند؟", expected: /PlayStation 4\/5/ },
    { message: "PlayStation 5 پشتیبانی می‌شود؟", expected: /PlayStation 4\/5/ },
    { message: "PS4 هم پشتیبانی می‌شود؟", expected: /PlayStation 4\/5/ },
    { message: "PlayStation 4 پشتیبانی می‌شود؟", expected: /PlayStation 4\/5/ },
    { message: "Xbox پشتیبانی می‌شود؟", expected: /Xbox One\/Series X\/S/ }
  ];
  const history = [{ role: "user", content: "کارت کپچر HDMI با EDID می‌خواهم" }];
  for (const item of cases) {
    const { response, system } = await captureChat(item.message, { history, env: realKnowledgeEnv });
    assert.equal(response.status, 200, item.message);
    assert.match(system, item.expected, item.message);
    assert.doesNotMatch(system, /No relevant knowledge excerpt was found/, item.message);
  }
});

test("Persian and English capture-card and EDID queries retrieve product knowledge", async () => {
  const cases = [
    { message: "کارت کپچر با EDID چی دارید؟", expected: /کارت کپچر HDMI با EDID/ },
    { message: "capture card EDID", expected: /کارت کپچر HDMI با EDID/ },
    { message: "HDMI دارد؟", expected: /کارت کپچر HDMI با EDID/ },
    { message: "EDID دارد؟", expected: /کارت کپچر HDMI با EDID/ }
  ];
  for (const item of cases) {
    const { response, system } = await captureChat(item.message, { env: realKnowledgeEnv });
    assert.equal(response.status, 200, item.message);
    assert.match(system, item.expected, item.message);
    assert.doesNotMatch(system, /No relevant knowledge excerpt was found/, item.message);
  }
});

test("generic Persian short questions remain rejected with product history", async () => {
  const history = [{ role: "user", content: "کارت کپچر HDMI با EDID می‌خواهم" }];
  for (const message of ["کار می‌کند؟", "آیا کار می‌کند؟", "چطور است؟"]) {
    const { response, result, system } = await captureChat(message, { history, env: realKnowledgeEnv });
    assert.equal(response.status, 200, message);
    assert.deepEqual(result.products, [], message);
    assert.match(system, /No relevant knowledge excerpt was found/, message);
    assert.doesNotMatch(system, /4K@30fps|PlayStation 4\/5/, message);
  }
});

test("valid short technical questions still retrieve relevant knowledge", async () => {
  const cases = [
    { message: "HDMI دارد؟", expected: /کارت کپچر HDMI با EDID/ },
    { message: "EDID دارد؟", expected: /کارت کپچر HDMI با EDID/ },
    { message: "کنسول؟", expected: /PlayStation 4\/5/ }
  ];
  for (const item of cases) {
    const { response, system } = await captureChat(item.message, { env: realKnowledgeEnv });
    assert.equal(response.status, 200, item.message);
    assert.match(system, item.expected, item.message);
    assert.doesNotMatch(system, /No relevant knowledge excerpt was found/, item.message);
  }
});

test("accumulated history terms are capped below current-query evidence", async () => {
  const markdown = `# Test KB

## کارت کپچر الف

محتوای الف

## کارت ب

h1 h2 h3 h4 h5 h6 h7 h8 h9
`;
  const { response, system } = await captureChat("کارت کپچر", {
    env: knowledgeEnv(markdown),
    history: [{ role: "user", content: "h1 h2 h3 h4 h5 h6 h7 h8 h9" }]
  });
  assert.equal(response.status, 200);
  assert.match(system, /محتوای الف/);
  assert.match(system, /h9/);
  assert.ok(
    system.indexOf("محتوای الف") < system.indexOf("h9"),
    "current-query evidence should rank above the history-heavy section"
  );
});

test("section extraction preserves a parent section without subsections", async () => {
  const markdown = `# Test KB

## بخش ساده

محتوای ساده درباره ادید
`;
  const { response, system } = await captureChat("بخش ساده", { env: knowledgeEnv(markdown) });
  assert.equal(response.status, 200);
  assert.match(system, /## بخش ساده/);
  assert.match(system, /محتوای ساده درباره ادید/);
  assert.doesNotMatch(system, /No relevant knowledge excerpt was found/);
});

test("section extraction isolates individual FAQ subsections", async () => {
  const markdown = `# Test KB

## پرسش‌ها

### ادید
پاسخ ادید ویژه

### کپچر
پاسخ کپچر ویژه

### کنسول
پاسخ کنسول ویژه
`;
  const { response, system } = await captureChat("کپچر", { env: knowledgeEnv(markdown) });
  assert.equal(response.status, 200);
  assert.match(system, /## پرسش‌ها/);
  assert.match(system, /### کپچر/);
  assert.match(system, /پاسخ کپچر ویژه/);
  assert.doesNotMatch(system, /پاسخ ادید ویژه/);
  assert.doesNotMatch(system, /پاسخ کنسول ویژه/);
});

test("section extraction preserves parent preamble before subsections", async () => {
  const markdown = `# Test KB

## راهنما

مقدمه ویژه درباره محصول

### پرسش
پاسخ پرسش
`;
  const { response, system } = await captureChat("راهنما", { env: knowledgeEnv(markdown) });
  assert.equal(response.status, 200);
  assert.match(system, /## راهنما/);
  assert.match(system, /مقدمه ویژه درباره محصول/);
  assert.doesNotMatch(system, /No relevant knowledge excerpt was found/);
});

test("section extraction normalizes CRLF knowledge input", async () => {
  const markdown = "# Test KB\r\n\r\n## بخش CRLF\r\n\r\nمحتوای خطوط ویندوز\r\n";
  const { response, system } = await captureChat("بخش CRLF", { env: knowledgeEnv(markdown) });
  assert.equal(response.status, 200);
  assert.match(system, /محتوای خطوط ویندوز/);
  assert.doesNotMatch(system, /\r/);
});

test("empty knowledge input is reported as unavailable rather than no-match", async () => {
  const { response, result, system } = await captureChat("هر چیزی", { env: knowledgeEnv("") });
  assert.equal(response.status, 200);
  assert.deepEqual(result.products, []);
  assert.match(system, /knowledge base could not be loaded/);
  assert.doesNotMatch(system, /No relevant knowledge excerpt was found/);
});

test("knowledge base load failures are distinguished from a valid no-match", async () => {
  const originalFetch = globalThis.fetch;
  let captured;
  globalThis.fetch = async (url, options) => {
    captured = JSON.parse(options.body);
    return new Response(JSON.stringify({ choices: [{ message: { content: "اطلاعات تأییدشده در دسترس نیست." } }] }), { status: 200 });
  };
  try {
    const unavailableAssets = { fetch: async () => new Response("unavailable", { status: 503 }) };
    const response = await worker.fetch(chatRequest(JSON.stringify({ message: "قیمت دقیق محصول چقدر است؟" }), {
      "cf-connecting-ip": "198.51.100.93"
    }), { ...baseEnv, ASSETS: unavailableAssets });
    assert.equal(response.status, 200);
    assert.match(captured.messages[0].content, /knowledge base could not be loaded/);
    assert.doesNotMatch(captured.messages[0].content, /No relevant knowledge excerpt was found/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test("worker rejects hostnames outside the RemoteVM allowlist", async () => {
  const response = await worker.fetch(new Request("https://evil-example.com/api/health"), { ASSETS: assets });
  assert.equal(response.status, 404);
});

test("worker rejects unapproved browser origins", async () => {
  const response = await worker.fetch(new Request("https://support.remotevm.ir/api/health", {
    headers: { origin: "https://attacker.example" }
  }), { ASSETS: assets });
  assert.equal(response.status, 403);
});

test("worker accepts approved RemoteVM and workers.dev origins", async () => {
  for (const origin of ["https://remotevm.ir", "https://www.remotevm.ir", "https://shop.remotevm.ir", "https://remotevm-support.hutaraa.workers.dev"]) {
    const response = await worker.fetch(new Request("https://support.remotevm.ir/api/health", { headers: { origin } }), { ASSETS: assets });
    assert.equal(response.status, 200, origin);
  }
});

test("chat returns structured cards for relevant verified product questions", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({
    choices: [{ message: { content: "دو مدل کارت کپچر در کاتالوگ معرفی شده‌اند." } }]
  }), { status: 200 });
  try {
    const response = await worker.fetch(chatRequest(JSON.stringify({
      message: "کارت کپچر HDMI با EDID می‌خواهم"
    }), { "cf-connecting-ip": "198.51.100.94" }), baseEnv);
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.products.length, 2);
    assert.equal(result.products[0].id, "capture-card-edid");
    assert.equal(result.products[1].id, "capture-card-edid-audio");
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test("opaque sandbox origins are accepted only for local development hosts", async () => {
  const local = await worker.fetch(new Request("http://127.0.0.1:8787/api/health", {
    headers: { origin: "null" }
  }), { ASSETS: assets });
  assert.equal(local.status, 200);
  const production = await worker.fetch(new Request("https://support.remotevm.ir/api/health", {
    headers: { origin: "null" }
  }), { ASSETS: assets });
  assert.equal(production.status, 403);
});

import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const html = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
const css = await readFile(new URL("../public/styles.css", import.meta.url), "utf8");
const js = await readFile(new URL("../public/app.js", import.meta.url), "utf8");

test("P2 page declares Persian RTL and loads local assets", () => {
  assert.match(html, /<html lang="fa" dir="rtl">/);
  assert.match(html, /href="\/styles\.css"/);
  assert.match(html, /src="\/app\.js" defer/);
});

test("P2 chat exposes accessible input and live message region", () => {
  assert.match(html, /aria-label="پیام‌های گفتگو" aria-live="polite"/);
  assert.match(html, /id="message-input"[^>]*maxlength="1000"/);
  assert.match(html, /id="send-button"[^>]*disabled/);
});

test("P2 includes new conversation, close and reopen controls", () => {
  assert.match(html, /id="new-chat"/);
  assert.match(html, /id="close-chat"/);
  assert.match(html, /id="reopen-chat"/);
  assert.match(js, /messageList\.replaceChildren\(\)/);
});

test("P4 UI posts chat requests to the same-origin Worker API", () => {
  assert.match(js, /fetch\("\/api\/chat"/);
  assert.match(js, /method: "POST"/);
  assert.match(js, /content-type": "application\/json"/);
  assert.match(js, /conversationHistory\.slice\(-6\)/);
  assert.match(js, /AbortController/);
  assert.match(js, /addMessage\("assistant"/);
  assert.doesNotMatch(js, /XMLHttpRequest/);
});

test("UI retains loading, error and offline states", () => {
  for (const state of ["loading", "streaming", "error", "offline"]) assert.ok(css.includes("data-state=" + state));
  assert.match(js, /addEventListener\("offline"/);
  assert.match(js, /rate_limited/);
  assert.match(js, /service_not_configured/);
});
test("UI renders structured product cards using safe DOM text and validated links", () => {
  assert.match(js, /product-card-list/);
  assert.match(js, /textContent = product\.title/);
  assert.match(js, /noopener noreferrer/);
  assert.match(js, /result\.products/);
  assert.match(css, /\.product-card-list/);
  assert.match(js, /image\.loading = "lazy"/);
  assert.match(js, /imageUrl\.hostname === "remotevm\.ir"/);
  assert.match(css, /\.product-card-image/);
});


test("human support controls and reconnecting WebSocket client are present", () => {
  assert.match(html, /id="mode-ai"/);
  assert.match(html, /id="mode-human"/);
  assert.match(js, /\/api\/support\/handoff/);
  assert.match(js, /\/api\/support\/mode/);
  assert.match(js, /\/api\/support\/ws-ticket/);
  assert.match(js, /new WebSocket\(url\)/);
  assert.match(js, /has_human_support/);
  assert.match(css, /\.mode-switch/);
});


test("embedded launcher is compact by default and expands accessibly on hover/focus", async () => {
  const embed = await readFile(new URL("../public/embed.js", import.meta.url), "utf8");
  assert.match(embed, /width: 62px; height: 62px/);
  assert.match(embed, /width: 155px/);
  assert.match(embed, /250ms ease/);
  assert.match(embed, /focus-visible/);
  assert.match(embed, /پشتیبانی/);
  assert.match(embed, /remotevm-unread-badge/);
});

test("embedded widget stays mounted while minimized and validates operator notifications", async () => {
  const embed = await readFile(new URL("../public/embed.js", import.meta.url), "utf8");
  const app = await readFile(new URL("../public/app.js", import.meta.url), "utf8");
  assert.match(embed, /frame\.hidden = true/);
  assert.doesNotMatch(embed, /frame\.remove\(\)/);
  assert.match(embed, /event\.source !== frame\.contentWindow/);
  assert.match(embed, /event\.origin === supportOrigin/);
  assert.match(embed, /data\.type === "OPERATOR_MESSAGE"/);
  assert.match(embed, /unreadSequences\.has\(data\.sequence\)/);
  assert.match(app, /notifyParent\("OPERATOR_MESSAGE", \{ sequence \}\)/);
  assert.match(app, /kind === "operator"/);
});

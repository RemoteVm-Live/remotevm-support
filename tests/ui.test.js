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


const embed = await readFile(new URL("../public/embed.js", import.meta.url), "utf8");

test("floating support launcher uses compact icon-first teal bot UI", () => {
  assert.match(embed, /width: 62px; height: 62px/);
  assert.match(embed, /width: 155px/);
  assert.match(embed, /remotevm-bot-icon/);
  assert.match(embed, /remotevm-launcher-label/);
  assert.match(embed, /remotevm-unread-badge/);
  assert.match(embed, /prefers-reduced-motion: reduce/);
  assert.match(embed, /@media \(max-width: 600px\)/);
});

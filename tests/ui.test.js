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

const previewHtml = await readFile(new URL("../public/preview.html", import.meta.url), "utf8");

test("GitHub Pages preview uses repository-relative assets under /public", () => {
  assert.match(previewHtml, /<html lang="fa" dir="rtl">/);
  assert.match(previewHtml, /href="\.\/styles\.css"/);
  assert.doesNotMatch(previewHtml, /href="\/styles\.css"/);
  const stylesheet = new URL("./styles.css", "https://remotevm-live.github.io/remotevm-support/public/preview.html");
  assert.equal(stylesheet.pathname, "/remotevm-support/public/styles.css");
});

test("preview includes floating launcher and open/close support panel", () => {
  assert.match(previewHtml, /id="preview-launcher"/);
  assert.match(previewHtml, /id="preview-panel"[^>]*hidden/);
  assert.match(previewHtml, /aria-expanded="false"/);
  assert.match(previewHtml, /id="preview-close"/);
  assert.match(previewHtml, /<svg class="launcher-bot"[^>]*viewBox="0 0 300 300"/);
  assert.match(previewHtml, /fill="#00bea8"/);
  assert.match(previewHtml, /previewTealLook/);
  assert.match(previewHtml, /class="teal-look"/);
  assert.match(previewHtml, /class="teal-blink"/);
  assert.match(previewHtml, /@keyframes previewTealLook/);
  assert.match(previewHtml, /@keyframes previewTealBlink/);
  assert.doesNotMatch(previewHtml, /<circle cx="12" cy="17"|<circle cx="20" cy="17"/);
  assert.match(previewHtml, /event\.key === "Escape"/);
});

test("preview shows sample conversation and product card", () => {
  assert.match(previewHtml, /نمونه پیام‌های گفتگو/);
  assert.match(previewHtml, /پاسخ نمونه/);
  assert.match(previewHtml, /کارت نمونه محصول RemoteVM/);
  assert.match(previewHtml, /بدون لینک خرید/);
});

test("preview disables sending and all real support actions", () => {
  assert.match(previewHtml, /textarea[^>]*disabled/);
  assert.match(previewHtml, /type="button" disabled aria-label="ارسال پیام غیرفعال"/);
  assert.match(previewHtml, /گفتگو با کارشناس[\s\S]*?disabled/);
});

test("preview never loads live chat scripts or opens network transports", () => {
  assert.doesNotMatch(previewHtml, /(?:src|href)="[^"]*(?:app\.js|embed\.js)/);
  const scripts = [...previewHtml.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(match => match[1]).join("\n");
  assert.doesNotMatch(scripts, /\bfetch\s*\(|XMLHttpRequest|WebSocket|EventSource|postMessage|localStorage|sessionStorage|\/api\//);
});

test("preview launcher is responsive and honors reduced motion", () => {
  assert.match(previewHtml, /width:62px;height:62px/);
  assert.match(previewHtml, /width:155px/);
  assert.match(previewHtml, /250ms ease/);
  assert.match(previewHtml, /@media\(max-width:600px\)/);
  assert.match(previewHtml, /prefers-reduced-motion:reduce/);
  assert.match(css, /\.chat-panel/);
  assert.match(css, /\.product-card-list/);
});

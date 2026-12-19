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

const previewHtml = await readFile(new URL("../public/preview.html", import.meta.url), "utf8");

test("GitHub Pages and Worker preview use repository-relative stylesheet assets", () => {
  assert.match(previewHtml, /<html lang="fa" dir="rtl">/);
  assert.match(previewHtml, /href="\.\/styles\.css"/);
  assert.doesNotMatch(previewHtml, /href="\/styles\.css"/);
  const pagesStylesheet = new URL("./styles.css", "https://remotevm-live.github.io/remotevm-support/public/preview.html");
  const workerStylesheet = new URL("./styles.css", "https://support.remotevm.ir/preview.html");
  assert.equal(pagesStylesheet.pathname, "/remotevm-support/public/styles.css");
  assert.equal(workerStylesheet.pathname, "/styles.css");
  assert.match(previewHtml, /REMOTEVM · SUPPORT EXPERIENCE/);
});

test("preview includes the floating teal bot launcher and accessible support panel", () => {
  assert.match(previewHtml, /id="preview-launcher"/);
  assert.match(previewHtml, /id="preview-panel"[^>]*hidden/);
  assert.match(previewHtml, /aria-expanded="false"/);
  assert.match(previewHtml, /id="preview-close"/);
  assert.match(previewHtml, /<svg class="launcher-bot"[^>]*viewBox="0 0 300 300"/);
  assert.match(previewHtml, /fill="#00bea8"/);
  assert.match(previewHtml, /previewTealLook/);
  assert.match(previewHtml, /class="teal-look"/);
  assert.match(previewHtml, /class="teal-blink"/);
  assert.match(previewHtml, /event\.key === "Escape"/);
});

test("preview presents sample conversation and a clearly labeled sample product", () => {
  assert.match(previewHtml, /نمونه پیام‌های گفتگو/);
  assert.match(previewHtml, /پاسخ نمونه/);
  assert.match(previewHtml, /کارت نمونه محصول RemoteVM/);
  assert.match(previewHtml, /بدون لینک خرید/);
});

test("preview disables message composition and all real support actions", () => {
  assert.match(previewHtml, /textarea[^>]*disabled/);
  assert.match(previewHtml, /type="button" disabled aria-label="ارسال پیام غیرفعال"/);
  assert.match(previewHtml, /امکان ارسال پیام در پیش‌نمایش وجود ندارد/);
  assert.match(previewHtml, /گفتگو با کارشناس[\s\S]*?disabled/);
});

test("preview is isolated from live Worker and support transports", () => {
  assert.doesNotMatch(previewHtml, /(?:src|href)="[^"]*(?:app\.js|embed\.js)/);
  const scripts = [...previewHtml.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(match => match[1]).join("\n");
  assert.doesNotMatch(scripts, /\bfetch\s*\(|XMLHttpRequest|WebSocket|EventSource|postMessage|localStorage|sessionStorage|\/api\//);
});

test("preview launcher is responsive, compact by default and respects reduced motion", () => {
  assert.match(previewHtml, /width:62px;height:62px/);
  assert.match(previewHtml, /width:155px/);
  assert.match(previewHtml, /250ms ease/);
  assert.match(previewHtml, /@media\(max-width:600px\)/);
  assert.match(previewHtml, /#preview-launcher \.launcher-label\{display:none\}/);
  assert.match(previewHtml, /prefers-reduced-motion:reduce/);
  assert.match(css, /\.chat-panel/);
  assert.match(css, /\.product-card-list/);
});

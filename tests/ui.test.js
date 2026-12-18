import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const html = await readFile(new URL("../public/preview.html", import.meta.url), "utf8");
const css = await readFile(new URL("../public/styles.css", import.meta.url), "utf8");

test("visual preview is Persian RTL and reuses the production widget stylesheet", () => {
  assert.match(html, /<html lang="fa" dir="rtl">/);
  assert.match(html, /href="\/styles\.css"/);
  assert.match(html, /پیش‌نمایش ویجت پشتیبانی RemoteVM/);
});

test("preview includes the floating launcher and a toggleable support panel", () => {
  assert.match(html, /id="preview-launcher"/);
  assert.match(html, /id="preview-panel"[^>]*hidden/);
  assert.match(html, /aria-expanded="false"/);
  assert.match(html, /id="preview-close"/);
  assert.match(html, /addEventListener\("click"/);
  assert.match(html, /event\.key === "Escape"/);
});

test("preview shows sample conversation and a clearly labeled sample product card", () => {
  assert.match(html, /نمونه پیام‌های گفتگو/);
  assert.match(html, /نمونه پاسخ/);
  assert.match(html, /نمونه کارت محصول RemoteVM/);
  assert.match(html, /بدون لینک خرید/);
});

test("all message composition and support actions are disabled in preview", () => {
  assert.match(html, /textarea[^>]*disabled/);
  assert.match(html, /type="button" disabled aria-label="ارسال پیام غیرفعال"/);
  assert.match(html, /امکان ارسال پیام در پیش‌نمایش وجود ندارد/);
  assert.match(html, /گفتگو با کارشناس[\s\S]*?disabled/);
});

test("preview is isolated from the Worker and live support transports", () => {
  assert.doesNotMatch(html, /(?:src|href)="[^"]*(?:app\.js|embed\.js)/);
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(match => match[1]).join("\n");
  assert.doesNotMatch(scripts, /\bfetch\s*\(|XMLHttpRequest|WebSocket|EventSource|postMessage|localStorage|sessionStorage|\/api\//);
});

test("preview launcher matches the compact production launcher and mobile behavior", () => {
  assert.match(html, /width:62px;height:62px/);
  assert.match(html, /width:155px/);
  assert.match(html, /250ms ease/);
  assert.match(html, /#36b9c7/);
  assert.match(html, /@media\(max-width:600px\)/);
  assert.match(html, /#preview-launcher \.launcher-label\{display:none\}/);
  assert.match(html, /prefers-reduced-motion:reduce/);
  assert.match(css, /\.chat-panel/);
  assert.match(css, /\.product-card-list/);
});

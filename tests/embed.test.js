import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const loader = await readFile(new URL("../public/embed.js", import.meta.url), "utf8");
const app = await readFile(new URL("../public/app.js", import.meta.url), "utf8");
const html = await readFile(new URL("../public/embed-demo.html", import.meta.url), "utf8");
const css = await readFile(new URL("../public/styles.css", import.meta.url), "utf8");
const headers = await readFile(new URL("../public/_headers", import.meta.url), "utf8");

test("P3 loader creates the iframe only after launcher interaction", () => {
  assert.match(loader, /launcher\.addEventListener\("click"/);
  assert.match(loader, /document\.createElement\("iframe"\)/);
  assert.match(loader, /function openWidget\(\)/);
});

test("P3 loader restricts parent origins and validates message source", () => {
  assert.match(loader, /https:\/\/remotevm\.ir/);
  assert.match(loader, /https:\/\/www\.remotevm\.ir/);
  assert.match(loader, /remotevm-support\.hutaraa\.workers\.dev/);
  assert.match(loader, /endsWith\("\.remotevm\.ir"\)/);
  assert.match(loader, /event\.origin === supportOrigin/);
  assert.match(loader, /isLocalSupportHost && event\.origin === "null"/);
  assert.match(loader, /event\.source !== frame\.contentWindow/);
  assert.doesNotMatch(loader, /postMessage\([^;]*,\s*["']\*["']\s*\)/);
});

test("P3 iframe uses a minimal sandbox and no device permissions", () => {
  assert.match(loader, /allow-scripts allow-same-origin allow-forms/);
  assert.match(loader, /isLocalSupportHost \? "allow-scripts allow-forms"/);
  assert.match(loader, /setAttribute\("allow", ""\)/);
  assert.doesNotMatch(loader, /allow="[^"]*(camera|microphone|geolocation)/i);
});

test("P3 chat sends versioned messages to the explicitly allowed parent origin", () => {
  assert.match(app, /channel:\s*["']remotevm-support["']/);
  assert.match(app, /version:\s*1/);
  assert.match(app, /notifyParent\(["']READY["']\)/);
  assert.match(app, /notifyParent\(["']CLOSE["']\)/);
  assert.match(app, /window\.parent\.postMessage/);
  assert.match(app, /window\.parent\.postMessage\([\s\S]*parentOrigin\)/);
  assert.doesNotMatch(app, /postMessage\([^;]*,\s*["']\*["']\s*\)/);
});

test("P3 demo page loads the local loader and is excluded from indexing", () => {
  assert.match(html, /src="\/embed\.js" defer/);
  assert.match(html, /noindex,nofollow/);
});

test("P3 iframe layout has a small-screen full-viewport mode", () => {
  assert.match(loader, /max-width: 600px/);
  assert.match(loader, /right: 24px; bottom: 24px/);
  assert.match(loader, /right: 16px; bottom: 16px/);
  assert.match(loader, /width: 100%; height: 100dvh/);
  assert.match(css, /@media\(max-width:600px\)/);
  assert.match(app, /is-embedded/);
  assert.match(css, /html\.is-embedded \.chat-panel/);
});
test("static assets use Cloudflare headers while only API paths run Worker-first", async () => {
  const config = await readFile(new URL("../wrangler.jsonc", import.meta.url), "utf8");
  assert.ok(config.includes('"run_worker_first": ["/api/*"]'));
  assert.match(headers, /Content-Security-Policy: frame-ancestors/);
  assert.match(headers, /https:\/\/remotevm\.ir/);
  assert.match(headers, /https:\/\/www\.remotevm\.ir/);
  assert.match(headers, /https:\/\/\*\.remotevm\.ir/);
  assert.match(headers, /https:\/\/remotevm-support\.hutaraa\.workers\.dev/);
});

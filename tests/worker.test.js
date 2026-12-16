import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

const env = {
  ASSETS: {
    fetch: async () => new Response("static asset")
  }
};

test("GET /api/health returns a non-cacheable health response", async () => {
  const response = await worker.fetch(
    new Request("https://support.example/api/health"),
    env
  );

  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.deepEqual(await response.json(), {
    status: "ok",
    service: "remotevm-support",
    stage: "P1-scaffold"
  });
});

test("non-GET health requests are rejected", async () => {
  const response = await worker.fetch(
    new Request("https://support.example/api/health", { method: "POST" }),
    env
  );

  assert.equal(response.status, 405);
  assert.deepEqual(await response.json(), { error: "method_not_allowed" });
});

test("unknown API routes return JSON 404", async () => {
  const response = await worker.fetch(
    new Request("https://support.example/api/unknown"),
    env
  );

  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), { error: "not_found" });
});

test("non-API requests are served by Static Assets", async () => {
  const response = await worker.fetch(
    new Request("https://support.example/"),
    env
  );

  assert.equal(await response.text(), "static asset");
});

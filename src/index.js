const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      ...headers
    }
  });

const MAX_MESSAGE_CHARS = 1000;
const MAX_HISTORY_MESSAGES = 6;
const MAX_HISTORY_CHARS = 6000;
const MAX_BODY_BYTES = 12000;
const MAX_OUTPUT_TOKENS = 400;
const REQUEST_TIMEOUT_MS = 20000;
const RATE_LIMIT_REQUESTS = 5;
const RATE_LIMIT_WINDOW_MS = 60000;

// Best-effort per-isolate limiter only. It is not a globally consistent quota.
const rateBuckets = new Map();

function consumeRateLimit(key, now = Date.now()) {
  const recent = (rateBuckets.get(key) || []).filter(
    timestamp => now - timestamp < RATE_LIMIT_WINDOW_MS
  );
  if (recent.length >= RATE_LIMIT_REQUESTS) {
    rateBuckets.set(key, recent);
    return false;
  }
  recent.push(now);
  rateBuckets.set(key, recent);
  if (rateBuckets.size > 5000) {
    for (const [bucketKey, timestamps] of rateBuckets) {
      if (!timestamps.length || now - timestamps[timestamps.length - 1] >= RATE_LIMIT_WINDOW_MS) {
        rateBuckets.delete(bucketKey);
      }
    }
  }
  return true;
}

function validText(value, maxLength) {
  return typeof value === "string" &&
    value.trim().length > 0 &&
    value.length <= maxLength;
}

function parseConversation(payload) {
  if (!Array.isArray(payload.history)) return [];
  const history = payload.history.slice(-MAX_HISTORY_MESSAGES);
  const clean = [];
  let total = 0;

  for (const item of history) {
    if (!item || !["user", "assistant"].includes(item.role) ||
        !validText(item.content, MAX_MESSAGE_CHARS)) continue;
    total += item.content.length;
    if (total > MAX_HISTORY_CHARS) break;
    clean.push({ role: item.role, content: item.content.trim() });
  }
  return clean;
}

async function handleChat(request, env) {
  if (request.method !== "POST") {
    return json({ error: "method_not_allowed" }, 405, { allow: "POST" });
  }

  const contentType = request.headers.get("content-type") || "";
  if (!contentType.toLowerCase().startsWith("application/json")) {
    return json({ error: "unsupported_media_type" }, 415);
  }

  const declaredLength = Number(request.headers.get("content-length") || 0);
  if (declaredLength > MAX_BODY_BYTES) {
    return json({ error: "payload_too_large" }, 413);
  }

  let rawBody = "";
  if (request.body) {
    const reader = request.body.getReader();
    const chunks = [];
    let totalBytes = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        totalBytes += value.byteLength;
        if (totalBytes > MAX_BODY_BYTES) {
          await reader.cancel();
          return json({ error: "payload_too_large" }, 413);
        }
        chunks.push(value);
      }
    } catch {
      return json({ error: "invalid_request" }, 400);
    }
    const bodyBytes = new Uint8Array(totalBytes);
    let offset = 0;
    for (const chunk of chunks) {
      bodyBytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    try {
      rawBody = new TextDecoder("utf-8", { fatal: true }).decode(bodyBytes);
    } catch {
      return json({ error: "invalid_json" }, 400);
    }
  }

  let payload;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return json({ error: "invalid_json" }, 400);
  }
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return json({ error: "invalid_payload" }, 400);
  }
  if (!validText(payload.message, MAX_MESSAGE_CHARS)) {
    return json({ error: "invalid_message" }, 400);
  }

  const ip = request.headers.get("cf-connecting-ip") || "unknown";
  if (!consumeRateLimit(ip)) {
    return json({ error: "rate_limited", retry_after_seconds: 60 }, 429, {
      "retry-after": "60"
    });
  }

  if (!env.OPENROUTER_API_KEY || !env.OPENROUTER_MODEL) {
    return json({ error: "service_not_configured" }, 503);
  }

  const messages = [
    {
      role: "system",
      content: "You are the RemoteVM support assistant. Reply in the language used by the user, normally Persian. Be concise, practical, and clear. The verified RemoteVM knowledge base is not connected yet; do not invent product specifications, service capabilities, prices, or troubleshooting steps. If a question requires RemoteVM-specific facts that are not present in the conversation, say that the verified support knowledge base is not available yet and avoid guessing. Never claim to have accessed the user's account or performed an action."
    },
    ...parseConversation(payload),
    { role: "user", content: payload.message.trim() }
  ];

  let upstream;
  try {
    upstream = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        authorization: `Bearer ${env.OPENROUTER_API_KEY}`,
        "content-type": "application/json",
        "http-referer": "https://remotevm.ir",
        "x-openrouter-title": "RemoteVM Support"
      },
      body: JSON.stringify({
        model: env.OPENROUTER_MODEL,
        messages,
        max_tokens: MAX_OUTPUT_TOKENS,
        temperature: 0.2,
        stream: false
      }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    });
  } catch (error) {
    const timedOut = error && (error.name === "TimeoutError" || error.name === "AbortError");
    return json({ error: timedOut ? "upstream_timeout" : "upstream_unavailable" }, 502);
  }

  if (!upstream.ok) {
    // Do not forward provider response bodies, which may contain sensitive diagnostics.
    return json({ error: "upstream_error" }, 502);
  }

  let result;
  try {
    result = await upstream.json();
  } catch {
    return json({ error: "invalid_upstream_response" }, 502);
  }

  const answer = result?.choices?.[0]?.message?.content;
  if (typeof answer !== "string" || !answer.trim()) {
    return json({ error: "empty_upstream_response" }, 502);
  }

  return json({
    reply: answer.trim(),
    usage: result.usage && typeof result.usage.total_tokens === "number"
      ? { total_tokens: result.usage.total_tokens }
      : null
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/health") {
      if (request.method !== "GET") {
        return json({ error: "method_not_allowed" }, 405, { allow: "GET" });
      }
      return json({
        status: "ok",
        service: "remotevm-support",
        stage: "P4-api"
      });
    }

    if (url.pathname === "/api/chat") {
      return handleChat(request, env);
    }

    if (url.pathname.startsWith("/api/")) {
      return json({ error: "not_found" }, 404);
    }

    return env.ASSETS.fetch(request);
  }
};
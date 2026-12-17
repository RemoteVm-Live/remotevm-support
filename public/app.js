(() => {
  "use strict";

  const panel = document.getElementById("chat-panel");
  const closedPanel = document.getElementById("closed-panel");
  const welcome = document.getElementById("welcome");
  const messageList = document.getElementById("message-list");
  const composer = document.getElementById("composer");
  const input = document.getElementById("message-input");
  const sendButton = document.getElementById("send-button");
  const characterCount = document.getElementById("character-count");
  const statusArea = document.getElementById("status-area");
  const statusText = document.getElementById("status-text");
  const connectionIndicator = document.getElementById("connection-indicator");
  const connectionLabel = document.getElementById("connection-label");
  const faNumber = new Intl.NumberFormat("fa-IR");
  const stateLabels = {
    idle: "آماده دریافت پیام",
    loading: "در حال آماده‌سازی...",
    streaming: "در حال دریافت پاسخ...",
    error: "در دریافت پاسخ مشکلی پیش آمد.",
    offline: "اتصال اینترنت در دسترس نیست."
  };

  const params = new URLSearchParams(window.location.search);
  const embedMode = params.get("embed") === "1" && window.parent !== window;
  if (embedMode) document.documentElement.classList.add("is-embedded");
  const requestedParentOrigin = params.get("parentOrigin");
  function isAllowedParentOrigin(origin) {
    try {
      const parsed = new URL(origin);
      const host = parsed.hostname.toLowerCase();
      const local = host === "127.0.0.1" || host === "localhost";
      const allowedHost = host === "remotevm.ir" || host.endsWith(".remotevm.ir") ||
        host === "remotevm-support.hutaraa.workers.dev" || local;
      return allowedHost && (parsed.protocol === "https:" || (local && parsed.protocol === "http:")) &&
        parsed.origin === origin;
    } catch {
      return false;
    }
  }
  let parentOrigin = null;
  const conversationHistory = [];
  let pendingController = null;

  if (embedMode && requestedParentOrigin) {
    try {
      const candidate = new URL(requestedParentOrigin).origin;
      if (isAllowedParentOrigin(candidate)) parentOrigin = candidate;
    } catch {
      parentOrigin = null;
    }
  }

  function notifyParent(type) {
    if (!embedMode || !parentOrigin) return;
    window.parent.postMessage({
      channel: "remotevm-support",
      version: 1,
      type
    }, parentOrigin);
  }

  function setState(state, message) {
    const safeState = Object.prototype.hasOwnProperty.call(stateLabels, state) ? state : "idle";
    statusArea.dataset.state = safeState;
    statusText.textContent = message || stateLabels[safeState];
    connectionIndicator.dataset.state = safeState === "offline" ? "offline" : "online";
    connectionLabel.textContent = safeState === "offline" ? "آفلاین" : "آماده";
  }

  function updateComposer() {
    const length = input.value.length;
    characterCount.textContent = faNumber.format(length) + " / " + faNumber.format(1000);
    sendButton.disabled = input.value.trim().length === 0 || !navigator.onLine || Boolean(pendingController);
    input.style.height = "auto";
    input.style.height = Math.min(input.scrollHeight, 112) + "px";
  }

  function addMessage(kind, text, label, products = []) {
    const article = document.createElement("article");
    article.className = "message message-" + kind;
    const meta = document.createElement("span");
    meta.className = "message-meta";
    meta.textContent = label;
    const bubble = document.createElement("div");
    bubble.className = "message-bubble";
    bubble.textContent = text;
    article.append(meta, bubble);

    if (kind === "assistant" && Array.isArray(products) && products.length) {
      const grid = document.createElement("div");
      grid.className = "product-card-list";
      products.slice(0, 2).forEach(product => {
        if (!product || typeof product.title !== "string" || typeof product.url !== "string") return;
        let destination;
        try { destination = new URL(product.url); } catch { return; }
        if (destination.protocol !== "https:" ||
            !(destination.hostname === "remotevm.ir" || destination.hostname.endsWith(".remotevm.ir"))) return;

        const card = document.createElement("article");
        card.className = "product-card";
        if (typeof product.image === "string") {
          let imageUrl;
          try { imageUrl = new URL(product.image); } catch { imageUrl = null; }
          if (imageUrl && imageUrl.protocol === "https:" &&
              (imageUrl.hostname === "remotevm.ir" || imageUrl.hostname.endsWith(".remotevm.ir"))) {
            const image = document.createElement("img");
            image.className = "product-card-image";
            image.src = imageUrl.href;
            image.alt = product.title;
            image.loading = "lazy";
            image.decoding = "async";
            card.append(image);
          }
        }
        const title = document.createElement("h3");
        title.textContent = product.title;
        const description = document.createElement("p");
        description.textContent = typeof product.description === "string" ? product.description : "";
        card.append(title, description);
        if (Array.isArray(product.specifications) && product.specifications.length) {
          const list = document.createElement("ul");
          product.specifications.slice(0, 4).forEach(spec => {
            if (typeof spec !== "string") return;
            const item = document.createElement("li");
            item.textContent = spec;
            list.append(item);
          });
          card.append(list);
        }
        const link = document.createElement("a");
        link.href = destination.href;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.textContent = "مشاهده در کاتالوگ RemoteVM";
        card.append(link);
        grid.append(card);
      });
      if (grid.childElementCount) article.append(grid);
    }

    messageList.append(article);
    messageList.parentElement.scrollTop = messageList.parentElement.scrollHeight;
  }

  async function submitMessage(text) {
    const message = text.trim();
    if (!message || message.length > 1000 || !navigator.onLine || pendingController) return;

    welcome.hidden = true;
    addMessage("user", message, "شما");
    input.value = "";
    const controller = new AbortController();
    pendingController = controller;
    setState("loading", "در حال دریافت پاسخ...");
    updateComposer();

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ message, history: conversationHistory.slice(-6) }),
        signal: controller.signal
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        const errors = {
          rate_limited: "تعداد درخواست‌ها زیاد است. کمی بعد دوباره تلاش کنید.",
          service_not_configured: "سرویس پاسخ‌گویی هنوز پیکربندی نشده است.",
          upstream_timeout: "پاسخ‌گویی بیش از حد طول کشید. دوباره تلاش کنید.",
          upstream_unavailable: "ارتباط با سرویس پاسخ‌گویی برقرار نشد.",
          upstream_error: "سرویس پاسخ‌گویی موقتاً خطا داد."
        };
        throw new Error(errors[result.error] || "در دریافت پاسخ مشکلی پیش آمد. دوباره تلاش کنید.");
      }
      if (typeof result.reply !== "string" || !result.reply.trim()) {
        throw new Error("پاسخ معتبر از سرویس دریافت نشد.");
      }
      conversationHistory.push(
        { role: "user", content: message },
        { role: "assistant", content: result.reply }
      );
      if (conversationHistory.length > 6) conversationHistory.splice(0, conversationHistory.length - 6);
      addMessage("assistant", result.reply, "پشتیبانی RemoteVM", result.products);
      setState("idle", "پاسخ دریافت شد.");
    } catch (error) {
      if (error.name !== "AbortError") {
        addMessage("notice", error.message || "در دریافت پاسخ مشکلی پیش آمد.", "خطا");
        setState("error", "در دریافت پاسخ مشکلی پیش آمد.");
      }
    } finally {
      if (pendingController === controller) pendingController = null;
      updateComposer();
      if (navigator.onLine) input.focus();
    }
  }

  composer.addEventListener("submit", event => {
    event.preventDefault();
    submitMessage(input.value);
  });
  input.addEventListener("input", updateComposer);
  input.addEventListener("keydown", event => {
    if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      if (!sendButton.disabled) submitMessage(input.value);
    }
  });

  document.querySelectorAll("[data-prompt]").forEach(button => {
    button.addEventListener("click", () => {
      input.value = button.dataset.prompt || "";
      updateComposer();
      input.focus();
    });
  });

  document.getElementById("new-chat").addEventListener("click", () => {
    if (pendingController) pendingController.abort();
    pendingController = null;
    conversationHistory.length = 0;
    messageList.replaceChildren();
    input.value = "";
    welcome.hidden = false;
    setState(navigator.onLine ? "idle" : "offline");
    updateComposer();
    input.focus();
  });

  document.getElementById("close-chat").addEventListener("click", () => {
    if (embedMode && parentOrigin) {
      notifyParent("CLOSE");
      return;
    }
    panel.hidden = true;
    closedPanel.hidden = false;
    document.getElementById("reopen-chat").focus();
  });

  document.getElementById("reopen-chat").addEventListener("click", () => {
    closedPanel.hidden = true;
    panel.hidden = false;
    input.focus();
  });

  function updateNetworkState() {
    if (navigator.onLine) {
      setState("idle", "اتصال اینترنت برقرار است.");
    } else {
      setState("offline");
    }
    updateComposer();
  }

  window.addEventListener("remotevm-support:state", event => {
    const detail = event.detail;
    if (detail && typeof detail.state === "string") {
      setState(detail.state, typeof detail.message === "string" ? detail.message : undefined);
    }
  });
  window.addEventListener("online", updateNetworkState);
  window.addEventListener("offline", updateNetworkState);

  updateNetworkState();
  updateComposer();
  notifyParent("READY");
})();
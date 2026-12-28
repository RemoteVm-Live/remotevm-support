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
  let supportSession = null;
  let supportSessionPromise = null;
  let currentMode = "ai";
  let supportSocket = null;
  let reconnectAttempt = 0;
  let reconnectTimer = null;
  let lastSupportSequence = Number(localStorage.getItem("remotevm-support-sequence") || 0);
  const renderedMessageIds = new Set();
  const aiModeButton = document.getElementById("mode-ai");
  const humanModeButton = document.getElementById("mode-human");

  if (embedMode && requestedParentOrigin) {
    try {
      const candidate = new URL(requestedParentOrigin).origin;
      if (isAllowedParentOrigin(candidate)) parentOrigin = candidate;
    } catch {
      parentOrigin = null;
    }
  }

  function notifyParent(type, detail = {}) {
    if (!embedMode || !parentOrigin) return;
    window.parent.postMessage({
      channel: "remotevm-support",
      version: 1,
      type,
      ...detail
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
    sendButton.disabled = input.value.trim().length === 0 || !navigator.onLine || Boolean(pendingController) || (currentMode === "human" && (!supportSocket || supportSocket.readyState !== WebSocket.OPEN));
    input.style.height = "auto";
    input.style.height = Math.min(input.scrollHeight, 112) + "px";
  }

  function addMessage(kind, text, label, products = [], identity = null) {
    if (identity && (renderedMessageIds.has(identity) || (Number.isSafeInteger(identity) && identity <= lastSupportSequence))) return;
    if (identity) renderedMessageIds.add(identity);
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

    if (identity && Number.isSafeInteger(identity)) {
      lastSupportSequence = Math.max(lastSupportSequence, identity);
      localStorage.setItem("remotevm-support-sequence", String(lastSupportSequence));
    }
    messageList.append(article);
    messageList.parentElement.scrollTop = messageList.parentElement.scrollHeight;
    return true;
  }

  async function submitMessage(text) {
    const message = text.trim();
    if (currentMode === "human") {
      if (!message || message.length > 1000 || !navigator.onLine) return;
      sendHumanMessage(message);
      return;
    }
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


  async function supportApi(path, payload) {
    const response = await fetch(path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload)
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || "support_request_failed");
    return result;
  }

  function saveSupportSession(session) {
    supportSession = {
      visitor_id: session.visitor_id,
      session_token: session.session_token,
      has_human_support: Boolean(session.has_human_support)
    };
    localStorage.setItem("remotevm-support-session", JSON.stringify(supportSession));
  }

  function updateModeUi() {
    aiModeButton.classList.toggle("is-active", currentMode === "ai");
    humanModeButton.classList.toggle("is-active", currentMode === "human");
    aiModeButton.setAttribute("aria-pressed", String(currentMode === "ai"));
    humanModeButton.setAttribute("aria-pressed", String(currentMode === "human"));
    document.getElementById("mode-caption").textContent =
      currentMode === "human" ? "پشتیبانی انسانی" : "پشتیبانی هوشمند";
    input.placeholder = currentMode === "human"
      ? "پیام خود را برای کارشناس بنویسید..."
      : "پیام خود را بنویسید...";
    updateComposer();
  }

  function renderSupportMessages(messages) {
    if (!Array.isArray(messages)) return;
    messages.forEach(message => {
      if (!message || typeof message.body !== "string") return;
      const sequence = Number(message.sequence);
      const kind = message.source === "operator" ? "operator" :
        message.source === "system" ? "system" : "user";
      const label = kind === "operator"
        ? (message.sender_display_name || "کارشناس RemoteVM")
        : kind === "system" ? "اطلاع‌رسانی" : "شما";
      addMessage(kind, message.body, label, [], Number.isSafeInteger(sequence) ? sequence : null);
    });
  }

  function ensureSupportSession() {
    if (supportSessionPromise) return supportSessionPromise;
    supportSessionPromise = (async () => {
      try {
        let stored = null;
        try { stored = JSON.parse(localStorage.getItem("remotevm-support-session") || "null"); } catch {}
        const session = await supportApi("/api/support/session", stored || {});
        saveSupportSession(session);
        currentMode = session.mode === "human" ? "human" : "ai";
        updateModeUi();
        if (currentMode === "human") {
          welcome.hidden = true;
          renderSupportMessages(session.messages);
          connectHumanSocket();
        }
        return true;
      } catch {
        supportSessionPromise = null;
        setState("error", "راه‌اندازی نشست پشتیبانی انجام نشد.");
        return false;
      }
    })();
    return supportSessionPromise;
  }

let isConnectingSocket = false;

  async function connectHumanSocket() {
    if (
      currentMode !== "human" ||
      !supportSession ||
      isConnectingSocket ||
      supportSocket?.readyState === WebSocket.OPEN ||
      supportSocket?.readyState === WebSocket.CONNECTING
    ) {
      return;
    }

    isConnectingSocket = true;
    clearTimeout(reconnectTimer);

    try {
      const ticket = await supportApi("/api/support/ws-ticket", supportSession);
      const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      const url = new URL("/api/support/socket", window.location.href);
      url.protocol = protocol;
      url.searchParams.set("visitor_id", supportSession.visitor_id);
      url.searchParams.set("ticket", ticket.ticket);
      url.searchParams.set("after_sequence", String(lastSupportSequence));

      const socket = new WebSocket(url);
      supportSocket = socket;
      setState("loading", "در حال اتصال به کارشناس...");

      socket.addEventListener("open", () => {
        reconnectAttempt = 0;
        isConnectingSocket = false;
        setState("idle", "اتصال به پشتیبانی انسانی برقرار شد.");
        updateComposer();
      });

      socket.addEventListener("message", event => {
        let payload;
        try { payload = JSON.parse(event.data); } catch { return; }
        if (payload.type === "history") {
          renderSupportMessages(payload.messages);
        } else if (payload.type === "message" && payload.message) {
          const message = payload.message;
          const kind = message.source === "operator" ? "operator" :
            message.source === "system" ? "system" : "user";
          const label = kind === "operator"
            ? (message.sender_display_name || "کارشناس RemoteVM")
            : kind === "system" ? "اطلاع‌رسانی" : "شما";
          const sequence = Number(message.sequence);
          const added = addMessage(kind, message.body || "", label, [], Number.isSafeInteger(sequence) ? sequence : null);
          if (added && kind === "operator" && Number.isSafeInteger(sequence)) {
            notifyParent("OPERATOR_MESSAGE", { sequence });
          }
        } else if (payload.type === "error") {
          setState("error", "ارسال پیام انجام نشد. دوباره تلاش کنید.");
        }
      });

      socket.addEventListener("close", () => {
        if (supportSocket === socket) supportSocket = null;
        isConnectingSocket = false;
        updateComposer();
        scheduleSocketReconnect();
      });

      socket.addEventListener("error", () => {
        isConnectingSocket = false;
        if (reconnectAttempt >= 6) {
          setState("offline", "ارتباط با پشتیبانی قطع است.");
        }
      });
    } catch {
      isConnectingSocket = false;
      scheduleSocketReconnect();
    }
  }

  function scheduleSocketReconnect() {
    if (currentMode !== "human" || !navigator.onLine) return;
    if (reconnectAttempt >= 6) {
      setState("offline", "ارتباط با پشتیبانی قطع است.");
      return;
    }
    const delay = Math.min(1000 * (2 ** reconnectAttempt), 15000);
    reconnectAttempt++;
    clearTimeout(reconnectTimer);
    reconnectTimer = setTimeout(connectHumanSocket, delay);
    setState("offline", "اتصال قطع شد؛ تلاش مجدد...");
  }

  function sendHumanMessage(text) {
    const message = String(text || "").trim();
    if (!message || message.length > 1000 || !supportSocket || supportSocket.readyState !== WebSocket.OPEN) {
      setState("offline", "اتصال با کارشناس برقرار نیست. کمی بعد دوباره تلاش کنید.");
      return;
    }
    const clientMessageId = crypto.randomUUID().replace(/-/g, "");
    supportSocket.send(JSON.stringify({
      type: "message",
      client_message_id: clientMessageId,
      text: message
    }));
    welcome.hidden = true;
    input.value = "";
    updateComposer();
  }

  async function switchToHuman() {
    await ensureSupportSession();
    if (!supportSession) return;
    if (supportSession.has_human_support) {
      try {
        const result = await supportApi("/api/support/mode", { ...supportSession, mode: "human" });
        saveSupportSession(result);
        currentMode = "human";
        welcome.hidden = true;
        messageList.replaceChildren();
        renderedMessageIds.clear();
        lastSupportSequence = 0;
        localStorage.setItem("remotevm-support-sequence", "0");
        renderSupportMessages(result.messages);
        updateModeUi();
        connectHumanSocket();
      } catch {
        setState("error", "بازیابی گفتگوی کارشناس انجام نشد.");
      }
      return;
    }
    let displayName = "";
    let phone = "";
    try { displayName = window.prompt("نام شما (اختیاری):") || ""; } catch {}
    try { phone = window.prompt("شماره موبایل (اختیاری):") || ""; } catch {}
    const userMessages = conversationHistory.filter(item => item.role === "user").slice(-6);
    const summary = conversationHistory.slice(-12)
      .map(item => (item.role === "user" ? "کاربر: " : "هوش مصنوعی: ") + item.content)
      .join("\n").slice(0, 4500);
    const lastQuestion = userMessages.at(-1)?.content || "درخواست گفتگو با کارشناس";
    try {
      const result = await supportApi("/api/support/handoff", {
        ...supportSession, summary, last_question: lastQuestion, display_name: displayName, phone
      });
      saveSupportSession(result);
      currentMode = "human";
      welcome.hidden = true;
      messageList.replaceChildren();
      renderedMessageIds.clear();
      lastSupportSequence = 0;
      localStorage.setItem("remotevm-support-sequence", "0");
      renderSupportMessages(result.messages);
      updateModeUi();
      connectHumanSocket();
    } catch {
      setState("error", "انتقال به پشتیبانی انسانی انجام نشد. تنظیمات تلگرام را بررسی کنید.");
    }
  }

  async function switchToAi() {
    await ensureSupportSession();
    if (!supportSession) return;
    try {
      await supportApi("/api/support/mode", { ...supportSession, mode: "ai" });
      currentMode = "ai";
      if (supportSocket) supportSocket.close(1000, "mode changed");
      supportSocket = null;
      clearTimeout(reconnectTimer);
      updateModeUi();
      setState("idle", "حالت پشتیبانی هوشمند فعال شد.");
    } catch {
      setState("error", "تغییر حالت پشتیبانی انجام نشد.");
    }
  }

  aiModeButton.addEventListener("click", switchToAi);
  humanModeButton.addEventListener("click", switchToHuman);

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

  if (embedMode && parentOrigin) {
    window.addEventListener("message", event => {
      const data = event.data;
      if (
        event.origin !== parentOrigin ||
        event.source !== window.parent ||
        !data || typeof data !== "object" ||
        data.channel !== "remotevm-support" ||
        data.version !== 1 ||
        data.type !== "ACTIVATE"
      ) return;
      ensureSupportSession().then(activated => {
        notifyParent(activated ? "ACTIVATED" : "ACTIVATION_ERROR");
      }).catch(() => {
        notifyParent("ACTIVATION_ERROR");
      });
    });
  } else {
    ensureSupportSession();
  }

  notifyParent("READY");
})();

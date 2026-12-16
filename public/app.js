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
  const allowedParentOrigins = new Set([
    "https://remotevm.ir",
    "http://127.0.0.1:8787",
    "http://localhost:8787"
  ]);
  let parentOrigin = null;

  if (embedMode && requestedParentOrigin) {
    try {
      const candidate = new URL(requestedParentOrigin).origin;
      if (allowedParentOrigins.has(candidate)) parentOrigin = candidate;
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
    sendButton.disabled = input.value.trim().length === 0 || !navigator.onLine;
    input.style.height = "auto";
    input.style.height = Math.min(input.scrollHeight, 112) + "px";
  }

  function addMessage(kind, text, label) {
    const article = document.createElement("article");
    article.className = "message message-" + kind;
    const meta = document.createElement("span");
    meta.className = "message-meta";
    meta.textContent = label;
    const bubble = document.createElement("div");
    bubble.className = "message-bubble";
    bubble.textContent = text;
    article.append(meta, bubble);
    messageList.append(article);
    messageList.parentElement.scrollTop = messageList.parentElement.scrollHeight;
  }

  function submitMessage(text) {
    const message = text.trim();
    if (!message || message.length > 1000 || !navigator.onLine) return;
    welcome.hidden = true;
    addMessage("user", message, "شما");
    addMessage("notice", "پیام در این پیش‌نمایش فقط در همین صفحه نمایش داده می‌شود. اتصال به دستیار و دریافت پاسخ در مرحله P4 فعال خواهد شد.", "وضعیت نسخه آزمایشی");
    input.value = "";
    updateComposer();
    setState("idle", "رابط آماده است؛ سرویس پاسخ‌گویی هنوز متصل نشده است.");
    input.focus();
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
    messageList.replaceChildren();
    input.value = "";
    welcome.hidden = false;
    updateComposer();
    setState(navigator.onLine ? "idle" : "offline");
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
      setState("idle", "اتصال اینترنت برقرار است؛ سرویس پاسخ‌گویی در مرحله بعد فعال می‌شود.");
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
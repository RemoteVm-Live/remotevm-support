(() => {
  "use strict";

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

  const script = document.currentScript;
  if (!script || !script.src) return;
  const scriptUrl = new URL(script.src, window.location.href);
  const isLocalSupportHost = scriptUrl.hostname === "127.0.0.1" || scriptUrl.hostname === "localhost";
  if (scriptUrl.protocol !== "https:" && !isLocalSupportHost) return;
  if (
    scriptUrl.hostname !== "support.remotevm.ir" &&
    scriptUrl.hostname !== "remotevm-support.hutaraa.workers.dev" &&
    !isLocalSupportHost
  ) return;

  const supportOrigin = scriptUrl.origin;
  const parentOrigin = window.location.origin;
  if (!isAllowedParentOrigin(parentOrigin)) return;
  if (document.getElementById("remotevm-support-launcher")) return;

  const style = document.createElement("style");
  style.textContent = `
    #remotevm-support-launcher {
      position: fixed; z-index: 2147483000; right: 24px; bottom: 24px;
      width: 62px; height: 62px; padding: 0; display: inline-flex;
      align-items: center; justify-content: center; gap: 0; overflow: visible;
      border: 1px solid #36b9c7; border-radius: 999px;
      background: linear-gradient(145deg, #164c64, #123b52 72%);
      color: #fff; box-shadow: 0 9px 28px rgba(7, 28, 43, .3), 0 0 0 1px rgba(54,185,199,.08);
      font: 600 14px/1.2 Tahoma, sans-serif; cursor: pointer;
      transition: width 250ms ease, padding 250ms ease, gap 250ms ease,
        transform 250ms ease, box-shadow 250ms ease, background 250ms ease;
    }
    #remotevm-support-launcher:hover, #remotevm-support-launcher:focus-visible {
      width: 155px; padding: 0 18px; justify-content: flex-start; gap: 0;
      box-shadow: 0 13px 34px rgba(7, 28, 43, .36), 0 0 0 3px rgba(54,185,199,.13);
      transform: translateY(-2px); background: linear-gradient(145deg, #19566e, #123b52 78%);
    }
    #remotevm-support-launcher:focus-visible { outline: 3px solid #71e3e0; outline-offset: 4px; }
    #remotevm-support-launcher > svg {
      position: absolute; top: 50%; left: 50%; right: auto;
      width: 36px; height: 36px; display: block; flex: none;
      transform: translate(-50%, -50%); pointer-events: none;
    }
    #remotevm-support-launcher:hover > svg,
    #remotevm-support-launcher:focus-visible > svg {
      left: auto; right: 18px; transform: translateY(-50%);
    }
    #remotevm-support-launcher .remotevm-launcher-label {
      position: absolute; top: 50%; right: 58px; max-width: 0;
      overflow: hidden; opacity: 0; white-space: nowrap; text-align: right;
      transform: translateY(calc(-50% + 5px));
      transition: max-width 250ms ease, opacity 180ms ease, transform 250ms ease;
    }
    #remotevm-support-launcher:hover .remotevm-launcher-label,
    #remotevm-support-launcher:focus-visible .remotevm-launcher-label {
      max-width: 80px; opacity: 1; transform: translateY(-50%);
    }
    #remotevm-support-launcher .remotevm-unread-badge {
      position: absolute; top: -5px; left: -5px; min-width: 21px; height: 21px;
      padding: 0 5px; display: grid; place-items: center; border: 2px solid #0b1220;
      border-radius: 999px; background: #ef6474; color: #fff;
      font: 700 10px/1 Tahoma, sans-serif; box-shadow: 0 2px 8px rgba(0,0,0,.25);
    }
    #remotevm-support-launcher .remotevm-unread-badge[hidden] { display:none; }
    #remotevm-support-frame {
      position: fixed; z-index: 2147483001; right: 24px; bottom: 100px;
      width: min(420px, calc(100vw - 32px)); height: min(680px, calc(100dvh - 124px));
      border: 1px solid rgba(120,160,190,.3); border-radius: 20px; background: #0b1220;
      box-shadow: 0 18px 60px rgba(0,0,0,.34); animation: remotevm-support-enter .18s ease-out;
    }
    #remotevm-support-frame[hidden] { display:none; }
    #remotevm-support-toast {
      position: fixed; z-index: 2147483002; right: 24px; bottom: 98px;
      max-width: min(310px, calc(100vw - 32px)); padding: 12px 15px;
      border: 1px solid rgba(54,185,199,.38); border-radius: 13px;
      background: #102d3e; color: #effcff; box-shadow: 0 10px 30px rgba(0,0,0,.28);
      font: 600 12px/1.7 Tahoma, sans-serif; text-align: right; cursor: pointer;
      animation: remotevm-support-enter .18s ease-out;
    }
    @keyframes remotevm-support-enter {
      from { opacity: 0; transform: translateY(8px); }
      to { opacity: 1; transform: translateY(0); }
    }
    @media (max-width: 600px) {
      #remotevm-support-launcher { right: 16px; bottom: 16px; width: 62px; height: 62px; }
      #remotevm-support-launcher:hover, #remotevm-support-launcher:focus-visible {
        width: 62px; padding: 0; justify-content: center; gap: 0; transform: none;
      }
      #remotevm-support-launcher:hover > svg,
      #remotevm-support-launcher:focus-visible > svg {
        left: 50%; right: auto; transform: translate(-50%, -50%);
      }
      #remotevm-support-launcher .remotevm-launcher-label { display:none; }
      #remotevm-support-frame { inset: 0; width: 100%; height: 100dvh; max-height: 100dvh; border: 0; border-radius: 0; }
      #remotevm-support-toast { right: 16px; bottom: 88px; }
    }
    @media (prefers-reduced-motion: reduce) {
      #remotevm-support-launcher, #remotevm-support-launcher .remotevm-launcher-label,
      #remotevm-support-frame, #remotevm-support-toast { transition: none; animation: none; }
      #remotevm-support-launcher .remotevm-bot-icon .teal-look,
      #remotevm-support-launcher .remotevm-bot-icon .teal-blink { animation: none; }
    }
  `;
  document.head.append(style);

  const launcher = document.createElement("button");
  launcher.id = "remotevm-support-launcher";
  launcher.type = "button";
  const launcherBotSvg = `<svg class="remotevm-bot-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 300" width="36" height="36" aria-hidden="true" focusable="false">
    <style>
      .remotevm-bot-icon .teal-look {
        animation: remotevmTealLook 4.4s ease-in-out infinite;
      }
      .remotevm-bot-icon .teal-blink {
        animation: remotevmTealBlink 3.9s ease-in-out infinite;
      }
      @keyframes remotevmTealLook {
        0%, 100% { transform: translate(0px, 0px); }
        25% { transform: translate(5px, 3px); }
        50% { transform: translate(-4px, -4px); }
        75% { transform: translate(3px, 5px); }
      }
      @keyframes remotevmTealBlink {
        0%, 43%, 47%, 91%, 100% { transform: scaleY(1); }
        45%, 93% { transform: scaleY(0.08); }
      }
    </style>
    <rect x="32" y="40" width="236" height="220" rx="78" ry="78" fill="#00bea8"/>
    <g transform="translate(150, 150)">
      <g class="teal-look">
        <g class="teal-blink" style="transform-origin: 0 0;">
          <rect x="-42" y="-42" width="28" height="84" rx="14" fill="#000000"/>
          <rect x="14" y="-42" width="28" height="84" rx="14" fill="#000000"/>
        </g>
      </g>
    </g>
  </svg>`;
  launcher.innerHTML = `${launcherBotSvg}<span class="remotevm-launcher-label">پشتیبانی</span><span class="remotevm-unread-badge" aria-hidden="true" hidden>0</span>`;
  launcher.setAttribute("aria-label", "باز کردن پشتیبانی RemoteVM");
  launcher.setAttribute("aria-haspopup", "dialog");
  launcher.setAttribute("aria-expanded", "false");
  launcher.setAttribute("aria-controls", "remotevm-support-frame");
  document.body.append(launcher);

  const unreadBadge = launcher.querySelector(".remotevm-unread-badge");
  const launcherLabel = launcher.querySelector(".remotevm-launcher-label");
  let frame = null;
  let toast = null;
  let isOpen = false;
  let frameReady = false;
  let activationRequested = false;
  let preloadState = "idle";
  let preloadTimer = 0;
  let idleCallbackId = 0;
  const PRELOAD_DELAY_MS = 15000;
  const ACTIVATION_RETRY_DELAY_MS = 750;
  const MAX_ACTIVATION_ATTEMPTS = 8;
  let activationRetryTimer = 0;
  let activationAttempts = 0;
  const unreadSequences = new Set();

  function setLauncherOpen(open) {
    isOpen = open;
    launcher.setAttribute("aria-expanded", String(open));
    launcherLabel.textContent = open ? "بستن گفتگو" : "پشتیبانی";
    const currentIcon = launcher.querySelector("svg");
    currentIcon.outerHTML = open
      ? '<svg viewBox="0 0 32 32" aria-hidden="true" focusable="false"><path d="m8 8 16 16M24 8 8 24" fill="none" stroke="#e9fbff" stroke-width="2.5" stroke-linecap="round"/></svg>'
      : launcherBotSvg;
    updateUnreadBadge();
  }

  function updateUnreadBadge() {
    const count = unreadSequences.size;
    unreadBadge.hidden = count === 0;
    unreadBadge.textContent = count > 9 ? "۹+" : String(count);
    launcher.setAttribute("aria-label", count
      ? (isOpen ? "بستن گفتگو؛ " : "باز کردن پشتیبانی؛ ") + count + " پیام خوانده‌نشده"
      : (isOpen ? "بستن گفتگوی پشتیبانی RemoteVM" : "باز کردن پشتیبانی RemoteVM"));
  }

  function clearUnread() {
    unreadSequences.clear();
    updateUnreadBadge();
    if (toast) { toast.remove(); toast = null; }
  }

  function showToast() {
    if (toast) toast.remove();
    toast = document.createElement("button");
    toast.id = "remotevm-support-toast";
    toast.type = "button";
    toast.textContent = "پیام جدیدی از کارشناس پشتیبانی دریافت کردید.";
    toast.addEventListener("click", openWidget, { once: true });
    document.body.append(toast);
    window.setTimeout(() => {
      if (toast) { toast.remove(); toast = null; }
    }, 5000);
  }

  function cancelScheduledPreload() {
    if (preloadTimer) {
      window.clearTimeout(preloadTimer);
      preloadTimer = 0;
    }
    if (idleCallbackId && typeof window.cancelIdleCallback === "function") {
      window.cancelIdleCallback(idleCallbackId);
      idleCallbackId = 0;
    }
    document.removeEventListener("visibilitychange", resumePreloadWhenVisible);
  }

  function createFrame(visible) {
    if (frame) return frame;
    frameReady = false;
    activationRequested = false;
    preloadState = "loading";
    const createdFrame = document.createElement("iframe");
    frame = createdFrame;
    createdFrame.id = "remotevm-support-frame";
    createdFrame.title = "پشتیبانی RemoteVM";
    createdFrame.setAttribute("role", "dialog");
    createdFrame.setAttribute("aria-label", "گفتگوی پشتیبانی RemoteVM");
    createdFrame.setAttribute("tabindex", "-1");
    createdFrame.setAttribute("aria-hidden", String(!visible));
    createdFrame.loading = "eager";
    createdFrame.referrerPolicy = "strict-origin";
    createdFrame.setAttribute("sandbox", isLocalSupportHost ? "allow-scripts allow-forms" : "allow-scripts allow-same-origin allow-forms");
    createdFrame.setAttribute("allow", "");
    createdFrame.hidden = !visible;
    createdFrame.src = supportOrigin + "/?embed=1&parentOrigin=" + encodeURIComponent(parentOrigin);
    createdFrame.addEventListener("load", () => {
      if (frame !== createdFrame) return;
      frameReady = true;
      if (preloadState === "loading") preloadState = "ready";
      if (isOpen) createdFrame.focus();
      sendActivationIfReady();
    });
    createdFrame.addEventListener("error", () => {
      if (frame !== createdFrame) return;
      preloadState = "error";
      frameReady = false;
    });
    document.body.append(createdFrame);
    return createdFrame;
  }

  function clearActivationRetry() {
    if (activationRetryTimer) {
      window.clearTimeout(activationRetryTimer);
      activationRetryTimer = 0;
    }
  }

  function scheduleActivationRetry() {
    clearActivationRetry();
    if (!isOpen || !activationRequested || activationAttempts >= MAX_ACTIVATION_ATTEMPTS) {
      if (activationAttempts >= MAX_ACTIVATION_ATTEMPTS) preloadState = "error";
      return;
    }
    activationRetryTimer = window.setTimeout(() => {
      activationRetryTimer = 0;
      sendActivationIfReady();
    }, ACTIVATION_RETRY_DELAY_MS);
  }

  function sendActivationIfReady() {
    if (!frame || !frameReady || !activationRequested || !isOpen) return;
    if (activationAttempts >= MAX_ACTIVATION_ATTEMPTS) return;
    activationAttempts++;
    frame.contentWindow.postMessage({
      channel: "remotevm-support",
      version: 1,
      type: "ACTIVATE"
    }, supportOrigin);
    scheduleActivationRetry();
  }

  function requestActivation() {
    clearActivationRetry();
    activationAttempts = 0;
    activationRequested = true;
    sendActivationIfReady();
  }

  function closeWidget() {
    clearActivationRetry();
    if (frame) {
      frame.hidden = true;
      frame.setAttribute("aria-hidden", "true");
    }
    setLauncherOpen(false);
    launcher.focus();
  }

  function openWidget() {
    cancelScheduledPreload();
    if (!frame || preloadState === "error") {
      if (frame) {
        frame.remove();
        frame = null;
      }
      createFrame(true);
    } else {
      frame.hidden = false;
      frame.setAttribute("aria-hidden", "false");
    }
    setLauncherOpen(true);
    clearUnread();
    requestActivation();
    if (frame) frame.focus();
  }

  function scheduleIdlePreload() {
    if (frame || isOpen || preloadState !== "idle") return;
    if (document.visibilityState === "hidden") {
      document.addEventListener("visibilitychange", resumePreloadWhenVisible);
      return;
    }
    const start = () => {
      idleCallbackId = 0;
      preloadTimer = 0;
      if (!frame && !isOpen && preloadState === "idle" && document.visibilityState !== "hidden") {
        createFrame(false);
      }
    };
    if (typeof window.requestIdleCallback === "function") {
      idleCallbackId = window.requestIdleCallback(start, { timeout: 5000 });
    } else {
      preloadTimer = window.setTimeout(start, 500);
    }
  }

  function resumePreloadWhenVisible() {
    if (document.visibilityState !== "hidden") {
      document.removeEventListener("visibilitychange", resumePreloadWhenVisible);
      scheduleIdlePreload();
    }
  }

  function scheduleBackgroundPreload() {
    if (preloadTimer || frame || preloadState !== "idle") return;
    preloadTimer = window.setTimeout(() => {
      preloadTimer = 0;
      scheduleIdlePreload();
    }, PRELOAD_DELAY_MS);
  }

  launcher.addEventListener("click", () => {
    if (isOpen) closeWidget();
    else openWidget();
  });

  window.addEventListener("message", event => {
    const validOrigin = event.origin === supportOrigin || (isLocalSupportHost && event.origin === "null");
    if (!frame || !validOrigin || event.source !== frame.contentWindow) return;
    const data = event.data;
    if (
      !data || typeof data !== "object" ||
      data.channel !== "remotevm-support" ||
      data.version !== 1 ||
      typeof data.type !== "string"
    ) return;
    if (data.type === "READY") {
      frameReady = true;
      if (preloadState === "loading") preloadState = "ready";
      sendActivationIfReady();
      return;
    }
    if (data.type === "ACTIVATED") {
      clearActivationRetry();
      preloadState = "ready";
      return;
    }
    if (data.type === "ACTIVATION_ERROR") {
      scheduleActivationRetry();
      return;
    }
    if (data.type === "CLOSE") { closeWidget(); return; }
    if (data.type === "OPERATOR_MESSAGE" && Number.isSafeInteger(data.sequence) && data.sequence > 0 && !isOpen) {
      if (unreadSequences.has(data.sequence)) return;
      unreadSequences.add(data.sequence);
      updateUnreadBadge();
      showToast();
    }
  });

  scheduleBackgroundPreload();
})();
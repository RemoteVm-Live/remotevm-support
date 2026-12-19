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
      align-items: center; justify-content: center; gap: 10px; overflow: visible;
      border: 1px solid #36b9c7; border-radius: 999px;
      background: linear-gradient(145deg, #164c64, #123b52 72%);
      color: #fff; box-shadow: 0 9px 28px rgba(7, 28, 43, .3), 0 0 0 1px rgba(54,185,199,.08);
      font: 600 14px/1.2 Tahoma, sans-serif; cursor: pointer;
      transition: width 250ms ease, padding 250ms ease, gap 250ms ease,
        transform 250ms ease, box-shadow 250ms ease, background 250ms ease;
    }
    #remotevm-support-launcher:hover, #remotevm-support-launcher:focus-visible {
      width: 155px; padding: 0 18px; justify-content: flex-start;
      box-shadow: 0 13px 34px rgba(7, 28, 43, .36), 0 0 0 3px rgba(54,185,199,.13);
      transform: translateY(-2px); background: linear-gradient(145deg, #19566e, #123b52 78%);
    }
    #remotevm-support-launcher:focus-visible { outline: 3px solid #71e3e0; outline-offset: 4px; }
    #remotevm-support-launcher svg { width: 30px; height: 30px; flex: 0 0 30px; display:block; }
    #remotevm-support-launcher .remotevm-launcher-label {
      max-width: 0; overflow: hidden; opacity: 0; white-space: nowrap;
      transform: translateX(5px); transition: max-width 250ms ease, opacity 180ms ease, transform 250ms ease;
    }
    #remotevm-support-launcher:hover .remotevm-launcher-label,
    #remotevm-support-launcher:focus-visible .remotevm-launcher-label {
      max-width: 80px; opacity: 1; transform: translateX(0);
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
        width: 62px; padding: 0; justify-content: center; transform: none;
      }
      #remotevm-support-launcher .remotevm-launcher-label { display:none; }
      #remotevm-support-frame { inset: 0; width: 100%; height: 100dvh; max-height: 100dvh; border: 0; border-radius: 0; }
      #remotevm-support-toast { right: 16px; bottom: 88px; }
    }
    @media (prefers-reduced-motion: reduce) {
      #remotevm-support-launcher, #remotevm-support-launcher .remotevm-launcher-label,
      #remotevm-support-frame, #remotevm-support-toast { transition: none; animation: none; }
    }
  `;
  document.head.append(style);

  const launcher = document.createElement("button");
  launcher.id = "remotevm-support-launcher";
  launcher.type = "button";
  launcher.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" width="30" height="30" aria-hidden="true">
  <style>
    .rvs-look { animation: rvs-look 5.5s ease-in-out infinite; will-change: transform; }
    .rvs-eye { transform-box: fill-box; transform-origin: center; animation: rvs-blink 4.3s ease-in-out infinite; will-change: transform; }
    @keyframes rvs-look {
      0%, 100% { transform: translate(0, 0); }
      16%, 30% { transform: translate(8px, 2px); }
      50%, 66% { transform: translate(-8px, -2px); }
      82% { transform: translate(0, -4px); }
    }
    @keyframes rvs-blink {
      0%, 46%, 50%, 90%, 94%, 100% { transform: scaleY(1); }
      48%, 92% { transform: scaleY(0.08); }
    }
    @media (prefers-reduced-motion: reduce) { .rvs-look, .rvs-eye { animation: none; } }
  </style>
  <rect x="46" y="46" width="108" height="108" rx="28" fill="#ff3b5c"/>
  <g class="rvs-look">
    <rect class="rvs-eye" x="76" y="85" width="15" height="30" rx="7.5" fill="#fff"/>
    <rect class="rvs-eye" x="109" y="85" width="15" height="30" rx="7.5" fill="#fff"/>
  </g>
</svg><span class="remotevm-launcher-label">پشتیبانی</span><span class="remotevm-unread-badge" aria-hidden="true" hidden>0</span>`;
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
  const unreadSequences = new Set();

  function setLauncherOpen(open) {
    isOpen = open;
    launcher.setAttribute("aria-expanded", String(open));
    launcherLabel.textContent = open ? "بستن گفتگو" : "پشتیبانی";
    const svg = launcher.querySelector("svg");
    svg.innerHTML = open
      ? '<path d="m8 8 16 16M24 8 8 24" fill="none" stroke="#e9fbff" stroke-width="2.5" stroke-linecap="round"/>'
      : '<path d="M16 3.5v3M13.5 3.5h5" fill="none" stroke="#7ce4e1" stroke-width="1.8" stroke-linecap="round"/><rect x="5" y="8" width="22" height="19" rx="7" fill="#e9fbff" stroke="#79d9e1" stroke-width="1.4"/><path d="M5 15h-1a2 2 0 0 0 0 4h1m22-4h1a2 2 0 0 1 0 4h-1" fill="none" stroke="#7ce4e1" stroke-width="1.8"/><circle cx="12" cy="17" r="2" fill="#123b52"/><circle cx="20" cy="17" r="2" fill="#123b52"/><path d="M12 22c2.2 1.8 5.8 1.8 8 0" fill="none" stroke="#1596a8" stroke-width="1.7" stroke-linecap="round"/><circle cx="16" cy="5" r="1.4" fill="#36b9c7"/>';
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

  function closeWidget() {
    if (frame) frame.hidden = true;
    setLauncherOpen(false);
    launcher.focus();
  }

  function openWidget() {
    if (frame) {
      frame.hidden = false;
      setLauncherOpen(true);
      clearUnread();
      frame.focus();
      return;
    }
    frame = document.createElement("iframe");
    frame.id = "remotevm-support-frame";
    frame.title = "پشتیبانی RemoteVM";
    frame.setAttribute("role", "dialog");
    frame.setAttribute("aria-label", "گفتگوی پشتیبانی RemoteVM");
    frame.loading = "eager";
    frame.referrerPolicy = "strict-origin";
    frame.setAttribute("sandbox", isLocalSupportHost ? "allow-scripts allow-forms" : "allow-scripts allow-same-origin allow-forms");
    frame.setAttribute("allow", "");
    frame.src = supportOrigin + "/?embed=1&parentOrigin=" + encodeURIComponent(parentOrigin);
    frame.addEventListener("load", () => {
      if (frame && isOpen) frame.focus();
    }, { once: true });
    document.body.append(frame);
    setLauncherOpen(true);
    clearUnread();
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
    if (data.type === "READY") return;
    if (data.type === "CLOSE") { closeWidget(); return; }
    if (data.type === "OPERATOR_MESSAGE" && Number.isSafeInteger(data.sequence) && data.sequence > 0 && !isOpen) {
      if (unreadSequences.has(data.sequence)) return;
      unreadSequences.add(data.sequence);
      updateUnreadBadge();
      showToast();
    }
  });
})();

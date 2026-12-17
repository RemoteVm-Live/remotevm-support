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
  const isLocalSupportHost =
    scriptUrl.hostname === "127.0.0.1" ||
    scriptUrl.hostname === "localhost";
  if (
    scriptUrl.protocol !== "https:" && !isLocalSupportHost
  ) return;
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
      min-width: 58px; height: 58px; padding: 0 18px; display: inline-flex;
      align-items: center; justify-content: center; gap: 9px;
      border: 1px solid #36b9c7; border-radius: 999px; background: #123b52; color: #fff;
      box-shadow: 0 8px 28px rgba(0,0,0,.28); font: 600 14px/1.2 Tahoma, sans-serif;
      cursor: pointer; transition: transform .18s ease, box-shadow .18s ease, background .18s ease;
    }
    #remotevm-support-launcher:hover {
      transform: translateY(-2px); background: #174b65; box-shadow: 0 12px 32px rgba(0,0,0,.32);
    }
    #remotevm-support-launcher:focus-visible {
      outline: 3px solid #71e3e0; outline-offset: 4px;
    }
    #remotevm-support-launcher svg { width: 21px; height: 21px; flex: 0 0 21px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
    #remotevm-support-frame {
      position: fixed; z-index: 2147483001; right: 24px; bottom: 96px;
      width: min(420px, calc(100vw - 32px)); height: min(680px, calc(100dvh - 120px));
      border: 1px solid rgba(120,160,190,.3); border-radius: 20px; background: #0b1220;
      box-shadow: 0 18px 60px rgba(0,0,0,.34);
      animation: remotevm-support-enter .18s ease-out;
    }
    @keyframes remotevm-support-enter {
      from { opacity: 0; transform: translateY(8px); }
      to { opacity: 1; transform: translateY(0); }
    }
    @media (max-width: 600px) {
      #remotevm-support-launcher { right: 16px; bottom: 16px; }
      #remotevm-support-frame {
        inset: 0; width: 100%; height: 100dvh; max-height: 100dvh;
        border: 0; border-radius: 0;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      #remotevm-support-launcher, #remotevm-support-frame { transition: none; animation: none; }
    }
  `;
  document.head.append(style);

  const launcher = document.createElement("button");
  launcher.id = "remotevm-support-launcher";
  launcher.type = "button";
  const launcherIcon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  launcherIcon.setAttribute("viewBox", "0 0 24 24");
  launcherIcon.setAttribute("aria-hidden", "true");
  const launcherPath = document.createElementNS("http://www.w3.org/2000/svg", "path");
  launcherPath.setAttribute("d", "M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H10l-5 4v-4.6A2.5 2.5 0 0 1 4 13.5z");
  launcherIcon.append(launcherPath);
  const launcherLabel = document.createElement("span");
  launcherLabel.textContent = "پشتیبانی";
  launcher.append(launcherIcon, launcherLabel);
  launcher.setAttribute("aria-label", "باز کردن پشتیبانی RemoteVM");
  launcher.setAttribute("aria-haspopup", "dialog");
  launcher.setAttribute("aria-expanded", "false");
  launcher.setAttribute("aria-controls", "remotevm-support-frame");
  document.body.append(launcher);

  let frame = null;
  let ready = false;

  function setLauncherOpen(open) {
    launcher.setAttribute("aria-expanded", String(open));
    launcher.setAttribute("aria-label", open ? "بستن گفتگوی پشتیبانی RemoteVM" : "باز کردن پشتیبانی RemoteVM");
    launcherLabel.textContent = open ? "بستن گفتگو" : "پشتیبانی";
  }

  function closeWidget() {
    if (frame) frame.remove();
    frame = null;
    ready = false;
    setLauncherOpen(false);
    launcher.focus();
  }

  function openWidget() {
    if (frame) {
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
      if (!ready) launcher.setAttribute("aria-label", "پنجره پشتیبانی RemoteVM");
    }, { once: true });
    document.body.append(frame);
    setLauncherOpen(true);
  }

  launcher.addEventListener("click", () => {
    if (frame) closeWidget();
    else openWidget();
  });

  window.addEventListener("message", event => {
    const validOrigin = event.origin === supportOrigin || (isLocalSupportHost && event.origin === "null");
    if (!frame || !validOrigin || event.source !== frame.contentWindow) return;
    const data = event.data;
    if (
      !data ||
      data.channel !== "remotevm-support" ||
      data.version !== 1 ||
      typeof data.type !== "string"
    ) return;

    if (data.type === "READY") {
      ready = true;
      return;
    }
    if (data.type === "CLOSE") closeWidget();
  });
})();
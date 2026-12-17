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
      min-width: 58px; height: 58px; padding: 0 18px; border: 1px solid #36b9c7;
      border-radius: 999px; background: #123b52; color: #fff;
      box-shadow: 0 8px 28px rgba(0,0,0,.28); font: 600 14px/1.2 Tahoma, sans-serif;
      cursor: pointer;
    }
    #remotevm-support-frame {
      position: fixed; z-index: 2147483001; right: 24px; bottom: 96px;
      width: min(420px, calc(100vw - 32px)); height: min(680px, calc(100dvh - 120px));
      border: 1px solid rgba(120,160,190,.3); border-radius: 20px; background: #0b1220;
      box-shadow: 0 18px 60px rgba(0,0,0,.34);
    }
    @media (max-width: 600px) {
      #remotevm-support-launcher { right: 16px; bottom: 16px; }
      #remotevm-support-frame {
        inset: 0; width: 100%; height: 100dvh; max-height: 100dvh;
        border: 0; border-radius: 0;
      }
    }
  `;
  document.head.append(style);

  const launcher = document.createElement("button");
  launcher.id = "remotevm-support-launcher";
  launcher.type = "button";
  launcher.textContent = "پشتیبانی";
  launcher.setAttribute("aria-label", "باز کردن پشتیبانی RemoteVM");
  launcher.setAttribute("aria-expanded", "false");
  launcher.setAttribute("aria-controls", "remotevm-support-frame");
  document.body.append(launcher);

  let frame = null;
  let ready = false;

  function closeWidget() {
    if (frame) frame.remove();
    frame = null;
    ready = false;
    launcher.setAttribute("aria-expanded", "false");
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
    frame.loading = "eager";
    frame.referrerPolicy = "strict-origin";
    frame.setAttribute("sandbox", isLocalSupportHost ? "allow-scripts allow-forms" : "allow-scripts allow-same-origin allow-forms");
    frame.setAttribute("allow", "");
    frame.src = supportOrigin + "/?embed=1&parentOrigin=" + encodeURIComponent(parentOrigin);
    frame.addEventListener("load", () => {
      if (!ready) launcher.setAttribute("aria-label", "پنجره پشتیبانی RemoteVM");
    }, { once: true });
    document.body.append(frame);
    launcher.setAttribute("aria-expanded", "true");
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
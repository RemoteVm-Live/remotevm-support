(() => {
  "use strict";

  const allowedParentOrigins = ["https://remotevm.ir", "https://www.remotevm.ir", "https://remotevm-support.hutaraa.workers.dev", "http://127.0.0.1:8787", "http://localhost:8787"];
  function isAllowedParentOrigin(value) {
    if (allowedParentOrigins.includes(value)) return true;
    try { const url = new URL(value); return url.protocol === "https:" && url.hostname.endsWith(".remotevm.ir") && url.hostname !== "remotevm.ir"; }
    catch { return false; }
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
      min-width: 58px; height: 58px; padding: 0 18px; display:inline-flex; align-items:center; justify-content:center; gap:9px;
      border: 1px solid #36b9c7; border-radius: 999px; background:linear-gradient(135deg,#17617a,#123b52); color:#fff;
      box-shadow:0 8px 28px rgba(0,0,0,.28); font:600 14px/1.2 Tahoma,sans-serif; cursor:pointer; transition:transform .18s ease,box-shadow .18s ease;
    }
    #remotevm-support-launcher:hover { transform:translateY(-2px); box-shadow:0 12px 32px rgba(0,0,0,.34); }
    #remotevm-support-launcher:focus-visible { outline:3px solid #35d4d0; outline-offset:4px; }
    #remotevm-support-launcher svg { width:22px;height:22px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round; }
    @media (prefers-reduced-motion:reduce) { #remotevm-support-launcher { transition:none; }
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
  launcher.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5.8A2.8 2.8 0 0 1 6.8 3h10.4A2.8 2.8 0 0 1 20 5.8v7.4a2.8 2.8 0 0 1-2.8 2.8h-6.4L6 20v-4.1a2.8 2.8 0 0 1-2-2.7z"/><path d="M8 8h8M8 11.5h5"/></svg><span>پشتیبانی</span>';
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
(() => {
  "use strict";

  const driveOrigin = "https://drive.google.com";
  const playerOrigin = "https://youtube.googleapis.com";
  const channel = "drive-video-speed-v1";
  const embeddedPlayer = location.origin === playerOrigin;
  // The additional origin is used only for a Drive-owned direct child player.
  if (embeddedPlayer && (window.parent === window ||
      location.ancestorOrigins[0] !== driveOrigin ||
      new URLSearchParams(location.search).get("ps") !== "docs")) return;
  const mediaChannel = "drive-video-speed-media-v1";
  let media = null;
  let pendingDownload = null;
  let resourceCutoff = 0;
  let hadVideo = false;
  const remotes = new Map();
  let remote = null;
  const rates = [1, 1.25, 1.5, 2, 2.5, 3];
  const choices = new WeakMap();
  let video = null;
  let timer = null;
  let expanded = false;
  let uiHidden = false;
  const host = document.createElement("div");
  // Shadow DOM keeps the controls' styling separate from Drive's styling.
  const root = host.attachShadow({ mode: "closed" });
  const style = document.createElement("style");
  style.textContent = `
    :host { all: initial !important; position: fixed !important;
      top: 12px !important; right: 12px !important; z-index: 2147483647 !important;
      max-width: calc(100vw - 24px) !important; color-scheme: dark; }
    section { box-sizing: border-box; padding: 8px; border: 1px solid #657185;
      border-radius: 12px; background: #172131; color: #fff;
      box-shadow: 0 4px 16px #0005; font: 13px/1.4 system-ui, sans-serif; }
    header { display: flex; align-items: center; gap: 10px; }
    output { flex: 1; white-space: nowrap; }
    nav { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 6px; }
    [hidden] { display: none !important; }
    .launcher { padding: 4px 7px; border-radius: 8px; background: #172131;
      font: 11px/18px system-ui, sans-serif; opacity: .6; }
    .launcher:hover, .launcher:focus-visible { opacity: 1; }
    button { font: inherit; color: #fff; border: 1px solid #657185;
      border-radius: 6px; background: #26354c; padding: 5px 8px; cursor: pointer; }
    button:hover { background: #3d516f; }
    button[aria-pressed="true"] { background: #b9ddff; color: #102239; }
    button:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
  `;
  const launcher = document.createElement("button");
  launcher.type = "button";
  launcher.className = "launcher";
  launcher.textContent = "速度";
  launcher.title = "速度パネルを開く（Option/Alt + Shift + H で非表示・再表示）";
  launcher.setAttribute("aria-label", "速度パネルを開く");
  launcher.addEventListener("click", () => { expanded = true; updateUI(); });
  const panel = document.createElement("section");
  panel.setAttribute("aria-label", "Drive動画の再生速度");
  const header = document.createElement("header");
  const status = document.createElement("output");
  status.setAttribute("aria-live", "polite");
  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.textContent = "−";
  toggle.setAttribute("aria-label", "小さなボタンに戻す");
  toggle.setAttribute("aria-expanded", "true");
  const nav = document.createElement("nav");
  nav.setAttribute("aria-label", "速度を選択");
  toggle.addEventListener("click", () => { expanded = false; updateUI(); });
  const hide = document.createElement("button");
  hide.type = "button";
  hide.textContent = "×";
  hide.title = "完全に隠す。Option/Alt + Shift + H で再表示";
  hide.setAttribute("aria-label", "パネルを非表示にする（Option/Alt + Shift + H で再表示）");
  hide.addEventListener("click", () => { uiHidden = true; updateUI(); });
  function updateUI() {
    launcher.hidden = uiHidden || expanded;
    panel.hidden = uiHidden || !expanded;
    launcher.setAttribute("aria-expanded", String(expanded && !uiHidden));
    toggle.setAttribute("aria-expanded", String(expanded && !uiHidden));
  }
  function toggleUI() {
    uiHidden = !uiHidden;
    expanded = false;
    updateUI();
  }
  const buttons = rates.map((rate, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = `${rate}×`;
    button.title = `Alt/Option + Shift + ${index}`;
    button.addEventListener("click", () => setRate(rate));
    nav.append(button);
    return button;
  });
  header.append(status, toggle, hide);
  const downloadButton = document.createElement("button");
  downloadButton.type = "button";
  downloadButton.textContent = "動画を直接保存";
  downloadButton.style.marginTop = "8px";
  const downloadStatus = document.createElement("div");
  downloadStatus.style.cssText = "max-width:300px;margin-top:4px;white-space:normal";
  downloadStatus.setAttribute("aria-live", "polite");
  downloadButton.addEventListener("click", event => {
    if (event.isTrusted) downloadVideo();
  });
  panel.append(header, nav, downloadButton, downloadStatus);
  root.append(style, launcher, panel);
  updateUI();


  function allowedMedia(raw) {
    try {
      const u = new URL(raw);
      return u.protocol === "https:" && !u.username && !u.password &&
        (u.hostname.endsWith(".googlevideo.com") || u.hostname.endsWith(".googleusercontent.com")) &&
        (u.pathname === "/videoplayback" || u.pathname.startsWith("/videoplayback/"));
    } catch { return false; }
  }

  function downloadCandidate(expectedId) {
    if (media && media.id === expectedId) {
      const formats = media.formats.filter(f => allowedMedia(f.url) &&
        /^(video\/mp4|video\/webm)(;|$)/.test(f.mime)).sort((a,b) => b.height-a.height);
      if (formats[0]) return { ...formats[0], title: media.title };
    }
    if (!video) return null;
    // Progressive MP4 streams can also be observed without touching page requests.
    const urls = [video.currentSrc, ...performance.getEntriesByType("resource")
      .filter(entry => entry.startTime >= resourceCutoff).reverse().map(entry => entry.name)];
    for (const raw of urls) {
      if (!allowedMedia(raw)) continue;
      const u = new URL(raw);
      if (!["18", "22"].includes(u.searchParams.get("itag"))) continue;
      // Do not modify a range if it is part of the signed parameters.
      if ((u.searchParams.get("sparams") || "").split(",").includes("range")) continue;
      u.searchParams.delete("range");
      return { url: u.href, mime: "video/mp4", height: u.searchParams.get("itag") === "22" ? 720 : 360 };
    }
    return null;
  }

  function queryPlayer(id) {
    if (!remote) return Promise.resolve(null);
    return new Promise(resolve => {
      const requestId = crypto.randomUUID();
      const source = remote.source;
      const timeout = setTimeout(() => { pendingDownload = null; resolve(null); }, 3000);
      pendingDownload = { requestId, source, resolve: candidate => {
        clearTimeout(timeout); pendingDownload = null; resolve(candidate);
      }};
      source.postMessage({ channel, type: "get-download", requestId, id }, playerOrigin);
    });
  }

  async function downloadVideo() {
    if (downloadButton.disabled) return;
    downloadButton.disabled = true;
    downloadStatus.textContent = "保存できる再生用動画を確認中…";
    try {
      const id = location.pathname.match(/\/file\/d\/([\w-]+)/)?.[1];
      if (!id) throw new Error("動画を新しいウィンドウで開いてから保存してください。");
      window.postMessage({ channel: mediaChannel, type: "get-formats" }, location.origin);
      // A short wait permits a replay of metadata captured before content.js loaded.
      await new Promise(resolve => setTimeout(resolve, 100));
      refresh();
      const candidate = downloadCandidate(id) || await queryPlayer(id);
      if (!candidate || !allowedMedia(candidate.url)) {
        throw new Error("直接保存できる動画が見つかりません。再読み込みして数秒再生後に再試行してください。映像・音声の分離配信のみの場合は非対応です。");
      }
      const result = await chrome.runtime.sendMessage({type:"dvs-download",url:candidate.url,
        title:candidate.title || document.title.replace(/ - Google ドライブ$/, ""),
        extension:candidate.mime?.startsWith("video/webm") ? "webm" : "mp4"});
      if (!Number.isInteger(result?.id)) throw new Error(result?.error || "保存を開始できませんでした");
      downloadStatus.textContent = "ダウンロード開始。Chromeのダウンロード一覧でも確認できます。";
      let finished = false;
      while (!finished && host.isConnected) {
        await new Promise(resolve => setTimeout(resolve, 1000));
        const state = await chrome.runtime.sendMessage({type:"dvs-download-status",id:result.id});
        if (state?.state === "complete") {
          downloadStatus.textContent = state.mime?.includes("text/html") ?
            "動画ではなくエラーページが返されました。配信側が保存を拒否した可能性があります。" : "ダウンロード完了";
          finished = true;
        } else if (!state || state.error || state.state === "interrupted") {
          throw new Error("ダウンロードが中断されました。Chromeのダウンロード一覧を確認してください。");
        } else {
          const mb = (state.bytes / 1048576).toFixed(1);
          const percent = state.total > 0 ? ` / ${Math.round(state.bytes/state.total*100)}%` : "";
          downloadStatus.textContent = `保存中 ${mb} MB${percent}`;
        }
      }
    } catch (error) {
      downloadStatus.textContent = error.message || "保存できませんでした";
    } finally {
      downloadButton.disabled = false;
    }
  }

  function render() {
    const rate = video ? video.playbackRate : remote?.rate;
    if (!Number.isFinite(rate)) return;
    const label = `速度 ${Number(rate.toFixed(2))}×`;
    if (status.textContent !== label) status.textContent = label;
    if (launcher.textContent !== label) launcher.textContent = label;
    buttons.forEach((button, index) => {
      button.setAttribute("aria-pressed", String(rate === rates[index]));
    });
  }

  function setRate(rate) {
    refresh();
    if (!rates.includes(rate)) return;
    if (!video && remote) {
      remote.source.postMessage({ channel, type: "set-rate", rate }, playerOrigin);
      return; // Wait for the player's actual playbackRate, not an optimistic label.
    }
    if (!video) return;
    try {
      video.playbackRate = rate;
      choices.set(video, rate);
      report();
      render();
    } catch {
      status.textContent = "この動画では速度変更できません";
    }
  }

  function metadata(event) {
    const target = event.currentTarget;
    if (choices.has(target)) {
      try { target.playbackRate = choices.get(target); } catch { /* Unsupported media. */ }
    }
    render();
  }

  function visible(item) {
    const rect = item.getBoundingClientRect();
    const css = getComputedStyle(item);
    return rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.right > 0 &&
      rect.top < innerHeight && rect.left < innerWidth &&
      css.visibility !== "hidden" && css.display !== "none";
  }

  function report() {
    if (embeddedPlayer) window.parent.postMessage({ channel, type: "state",
      rate: video ? video.playbackRate : null }, driveOrigin);
  }

  function changed() { render(); report(); }

  window.addEventListener("message", (event) => {
    const data = event.data;
    if (event.source === window && event.origin === location.origin && data?.channel === mediaChannel &&
        data.type === "formats" && typeof data.id === "string" && Array.isArray(data.formats)) {
      media = { id:data.id, title:String(data.title || "Drive-video").slice(0,180),
        formats:data.formats.slice(0,12).filter(f => f && allowedMedia(f.url)).map(f => ({
          url:f.url, mime:String(f.mime), height:Number(f.height) || 0 })) };
      return;
    }
    if (!data || data.channel !== channel) return;
    if (embeddedPlayer) {
      if (event.origin === driveOrigin && event.source === window.parent &&
          data.type === "get-download" && typeof data.requestId === "string" && typeof data.id === "string") {
        window.parent.postMessage({ channel, type: "download-candidate", requestId: data.requestId,
          candidate: downloadCandidate(data.id) }, driveOrigin);
      }
      if (event.origin === driveOrigin && event.source === window.parent &&
          data.type === "set-rate" && rates.includes(data.rate)) setRate(data.rate);
      return;
    }
    if (event.origin !== playerOrigin) return;
    if (data.type === "download-candidate" && pendingDownload &&
        event.source === pendingDownload.source && data.requestId === pendingDownload.requestId) {
      pendingDownload.resolve(data.candidate);
      return;
    }
    if (data.type === "toggle-ui") {
      if ([...document.querySelectorAll("iframe")].some(item => item.contentWindow === event.source)) toggleUI();
      return;
    }
    if (data.type !== "state") return;
    // Accept state only from a currently attached, direct iframe of this page.
    const frame = [...document.querySelectorAll("iframe")].find(item => item.contentWindow === event.source);
    if (!frame) return;
    if (Number.isFinite(data.rate) && data.rate > 0 && data.rate <= 16) {
      remotes.set(event.source, { source: event.source, frame, rate: data.rate, seen: Date.now() });
    } else {
      remotes.delete(event.source);
    }
    refresh();
  });

  function refresh() {
    const candidates = [...document.querySelectorAll("video")].filter(visible);
    const next = candidates.find((item) => !item.paused && !item.ended) || candidates[0] || null;
    if (next !== video) {
      if (video) {
        video.removeEventListener("ratechange", changed);
        video.removeEventListener("loadedmetadata", metadata);
      }
      if (hadVideo) resourceCutoff = performance.now();
      video = next;
      if (video) hadVideo = true;
      if (video) {
        video.addEventListener("ratechange", changed);
        video.addEventListener("loadedmetadata", metadata);
      }
    }
    for (const [source, item] of remotes) {
      if (!item.frame.isConnected || Date.now() - item.seen > 3000) remotes.delete(source);
    }
    remote = [...remotes.values()].find(item => visible(item.frame)) || null;
    report();
    // The parent Drive UI stays clickable even when Drive overlays the iframe.
    // A video element's native fullscreen cannot display HTML overlays.
    const fullscreen = document.fullscreenElement;
    if (embeddedPlayer || (!video && !remote) || fullscreen?.tagName === "VIDEO") {
      host.remove();
    } else {
      const parent = fullscreen || document.body;
      if (parent && host.parentNode !== parent) parent.append(host);
    }
    render();
  }

  document.addEventListener("keydown", (event) => {
    if (!event.altKey || !event.shiftKey || event.ctrlKey || event.metaKey ||
        event.repeat || event.isComposing || event.defaultPrevented) return;
    // Do not interfere with typing, including editors inside Shadow DOM.
    if (event.composedPath().some((item) => item instanceof Element &&
        (item.matches("input, textarea, select, [role='textbox']") || item.isContentEditable))) return;
    if (event.code === "KeyH") {
      event.preventDefault();
      event.stopPropagation();
      if (embeddedPlayer) window.parent.postMessage({ channel, type: "toggle-ui" }, driveOrigin);
      else toggleUI();
      return;
    }
    const index = ["Digit0", "Digit1", "Digit2", "Digit3", "Digit4", "Digit5"].indexOf(event.code);
    if (index < 0) return;
    refresh();
    if (!video && !remote) return;
    event.preventDefault();
    event.stopPropagation();
    setRate(rates[index]);
  }, true);
  document.addEventListener("fullscreenchange", refresh);

  function start() {
    if (timer !== null) return;
    refresh();
    // A small poll also handles Drive replacing its player without a page load.
    timer = setInterval(refresh, 750);
  }
  window.addEventListener("pagehide", () => {
    clearInterval(timer);
    timer = null;
  });
  window.addEventListener("pageshow", start);
  window.postMessage({ channel: mediaChannel, type: "get-formats" }, location.origin);
  start();
})();

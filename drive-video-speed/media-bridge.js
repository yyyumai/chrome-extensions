(() => {
  "use strict";
  if (location.origin === "https://youtube.googleapis.com" &&
      (window.parent === window || location.ancestorOrigins[0] !== "https://drive.google.com" ||
       new URLSearchParams(location.search).get("ps") !== "docs")) return;
  // Runs in MAIN only to read the playback response the page already requested.
  const channel = "drive-video-speed-media-v1";
  const apiOrigin = "https://content-workspacevideo-pa.googleapis.com";
  let latest = null;
  function mediaId(raw) {
    try {
      const url = new URL(raw, location.href);
      return url.origin === apiOrigin && url.pathname.match(/^\/v1\/drive\/media\/([\w-]+)\/playback$/)?.[1];
    } catch { return null; }
  }
  function receive(id, data) {
    const formats = data?.mediaStreamingData?.formatStreamingData?.progressiveTranscodes;
    if (!id || !Array.isArray(formats)) return;
    latest = { channel, type: "formats", id,
      title: String(data.mediaMetadata?.title || "Drive-video").slice(0,180),
      formats: formats.filter(f => typeof f.url === "string").map(f => ({
        url: f.url, mime: f.transcodeMetadata?.mimeType || "",
        height: Number(f.transcodeMetadata?.height) || 0
      })).slice(0,12) };
    window.postMessage(latest, location.origin);
  }
  const originalFetch = window.fetch;
  window.fetch = function(...args) {
    const id = mediaId(args[0] instanceof Request ? args[0].url : args[0]);
    const result = Reflect.apply(originalFetch, this, args);
    if (id) result.then(response => {
      if (response.ok) response.clone().json().then(data => receive(id,data)).catch(() => {});
    }).catch(() => {});
    return result;
  };
  const originalOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function(...args) {
    const id = mediaId(args[1]);
    if (id) this.addEventListener("load", () => {
      try {
        if (this.status >= 200 && this.status < 300) {
          receive(id, this.responseType === "json" ? this.response : JSON.parse(this.responseText));
        }
      } catch { /* The original request and response are left unchanged. */ }
    }, { once: true });
    return Reflect.apply(originalOpen, this, args);
  };
  window.addEventListener("message", event => {
    if (event.source === window && event.origin === location.origin &&
        event.data?.channel === channel && event.data.type === "get-formats" && latest) {
      window.postMessage(latest, location.origin);
    }
  });
})();

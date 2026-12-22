"use strict";

function allowedMedia(raw) {
  try {
    const u = new URL(raw);
    return u.protocol === "https:" && !u.username && !u.password &&
      (u.hostname.endsWith(".googlevideo.com") || u.hostname.endsWith(".googleusercontent.com")) &&
      (u.pathname === "/videoplayback" || u.pathname.startsWith("/videoplayback/"));
  } catch { return false; }
}
function allowedSender(sender) {
  try {
    const u = new URL(sender.url);
    return sender.id === chrome.runtime.id && Number.isInteger(sender.tab?.id) &&
      (u.origin === "https://drive.google.com" ||
       (u.origin === "https://youtube.googleapis.com" && u.pathname.startsWith("/embed/")));
  } catch { return false; }
}
function filename(title, extension) {
  const name = String(title || "Drive-video").replace(/\.[a-z0-9]{2,5}$/i, "")
    .replace(/[<>:"/\\|?*\x00-\x1f]/g,"_").replace(/\.+/g,".").replace(/^[. ]+|[. ]+$/g,"").slice(0,120);
  return `chatgpt/${name || "Drive-video"}.${extension === "webm" ? "webm" : "mp4"}`;
}
chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (!allowedSender(sender)) return;
  if (message?.type === "dvs-download") {
    if (!allowedMedia(message.url)) { reply({ error: "対応するGoogle動画配信URLではありません" }); return; }
    chrome.downloads.download({ url: message.url, filename: filename(message.title,message.extension),
      conflictAction: "uniquify", saveAs: true }).then(id => reply({ id }), () =>
      reply({ error: "保存を開始できませんでした。キャンセル、URLの期限切れ、または配信側の拒否の可能性があります。" }));
    return true;
  }
  if (message?.type === "dvs-download-status" && Number.isInteger(message.id)) {
    chrome.downloads.search({id:message.id}).then(items => {
      const item=items[0];
      if (!item || item.byExtensionId !== chrome.runtime.id) return reply({ error: "保存状態を確認できません" });
      reply({state:item.state, bytes:item.bytesReceived, total:item.totalBytes, error:item.error || null,
        mime:item.mime || ""});
    }, () => reply({error:"保存状態を確認できません"}));
    return true;
  }
});

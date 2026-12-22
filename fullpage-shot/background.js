/* background.js — 画面キャプチャの実行、合成の仲介、結果タブの表示 */

const log = (...a) => console.log('[Fullpage Shot/bg]', ...a);

const MIN_CAPTURE_GAP_MS = 550; // captureVisibleTab は 1秒あたり2回までの制限がある
let lastCaptureAt = 0;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || msg.target === 'offscreen') return;

  const handlers = {
    INIT_CANVAS: () => initCanvas(msg),
    CAPTURE_TILE: () => captureTile(msg, sender),
    FINISH: () => finish(msg),
    ABORT: () => abort(),
    VIEWER_LOADED: () => abort(), // viewer が blob を受け取ったのでオフスクリーンを閉じる
  };
  const run = handlers[msg.type];
  if (!run) return;

  run()
    .then((r) => sendResponse(Object.assign({ ok: true }, r)))
    .catch((e) => {
      console.error('[Fullpage Shot/bg]', msg.type, e);
      sendResponse({ ok: false, error: (e && e.message) || String(e) });
    });
  return true;
});

/* ---------- オフスクリーン文書（合成用キャンバスの置き場） ---------- */

async function hasOffscreen() {
  const contexts = await chrome.runtime.getContexts({
    contextTypes: ['OFFSCREEN_DOCUMENT'],
  });
  return contexts.length > 0;
}

async function ensureOffscreen() {
  if (await hasOffscreen()) return;
  try {
    await chrome.offscreen.createDocument({
      url: 'offscreen.html',
      reasons: ['BLOBS'],
      justification: 'スクリーンショットを1枚の画像に合成するため',
    });
    log('offscreen 作成');
  } catch (e) {
    if (!/single offscreen/i.test(String(e && e.message))) throw e;
  }
}

async function closeOffscreen() {
  if (await hasOffscreen()) {
    try {
      await chrome.offscreen.closeDocument();
      log('offscreen 終了');
    } catch (_) {}
  }
}

async function toOffscreen(payload) {
  const res = await chrome.runtime.sendMessage(Object.assign({ target: 'offscreen' }, payload));
  if (!res || !res.ok) throw new Error((res && res.error) || '画像の合成に失敗しました');
  return res;
}

/* ---------- 各ステップ ---------- */

async function initCanvas({ width, height }) {
  await ensureOffscreen();
  const res = await toOffscreen({ cmd: 'init', width, height });
  return { factor: res.factor, width: res.width, height: res.height };
}

async function captureTile(msg, sender) {
  const windowId = sender.tab ? sender.tab.windowId : chrome.windows.WINDOW_ID_CURRENT;
  const dataUrl = await captureThrottled(windowId);
  await toOffscreen({
    cmd: 'tile',
    dataUrl,
    dx: msg.dx,
    dy: msg.dy,
    dw: msg.dw,
    dh: msg.dh,
  });
  return {};
}

async function captureThrottled(windowId) {
  const wait = MIN_CAPTURE_GAP_MS - (Date.now() - lastCaptureAt);
  if (wait > 0) await sleep(wait);

  let lastError = null;
  for (let attempt = 0; attempt < 6; attempt++) {
    try {
      const dataUrl = await chrome.tabs.captureVisibleTab(windowId, { format: 'png' });
      lastCaptureAt = Date.now();
      if (!dataUrl) throw new Error('空の画像が返されました');
      return dataUrl;
    } catch (e) {
      lastError = e;
      lastCaptureAt = Date.now();
      await sleep(700);
    }
  }
  throw new Error(
    'この画面は撮影できませんでした（' + ((lastError && lastError.message) || '原因不明') + '）'
  );
}

/* 合成した画像は新しいタブ（viewer.html）で開く。
   blob URL は拡張機能と同一オリジンなので viewer 側から取り込める。 */
async function finish({ format, quality, filename }) {
  const out = await toOffscreen({ cmd: 'export', format, quality });
  const viewerUrl =
    chrome.runtime.getURL('viewer.html') +
    '?name=' + encodeURIComponent(filename) +
    '&w=' + out.width +
    '&h=' + out.height +
    '&size=' + out.size +
    '#' + encodeURIComponent(out.url);
  const tab = await chrome.tabs.create({ url: viewerUrl, active: true });
  log('viewer タブを開きました', tab.id);
  return { size: out.size, width: out.width, height: out.height };
}

async function abort() {
  await closeOffscreen();
  return {};
}

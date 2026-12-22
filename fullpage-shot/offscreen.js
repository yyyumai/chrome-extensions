/* offscreen.js — 受け取ったタイル画像を1枚のキャンバスに貼り合わせる */

const log = (...a) => console.log('[Fullpage Shot/offscreen]', ...a);

let canvas = null;
let ctx = null;

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || msg.target !== 'offscreen') return;
  handle(msg)
    .then((r) => sendResponse(Object.assign({ ok: true }, r)))
    .catch((e) => {
      console.error('[Fullpage Shot/offscreen]', msg.cmd, e);
      sendResponse({ ok: false, error: (e && e.message) || String(e) });
    });
  return true;
});

async function handle(msg) {
  switch (msg.cmd) {
    case 'init':
      return init(msg);
    case 'tile':
      return drawTile(msg);
    case 'export':
      return exportImage(msg);
    case 'release':
      release();
      return {};
    default:
      throw new Error('不明な命令です: ' + msg.cmd);
  }
}

/* 指定サイズで確保できるか実際に試し、無理なら段階的に縮める。
   Chrome はキャンバスの確保に失敗しても例外を投げず、
   静かに描画できない状態になるため、1ピクセル読み戻して検証する。 */
function init({ width, height }) {
  release();
  let factor = 1;
  for (let attempt = 0; attempt < 5; attempt++) {
    const w = Math.max(1, Math.round(width * factor));
    const h = Math.max(1, Math.round(height * factor));
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d', { alpha: false });
    if (g && c.width === w && c.height === h && usable(c, g)) {
      canvas = c;
      ctx = g;
      ctx.imageSmoothingQuality = 'high';
      log('canvas', w + 'x' + h, 'factor', factor);
      return { factor, width: w, height: h };
    }
    log('canvas 確保に失敗', w + 'x' + h, '→ 縮小して再試行');
    factor *= 0.68;
  }
  throw new Error('画像が大きすぎて作成できませんでした。JPEG を選ぶか、短いページでお試しください');
}

function usable(c, g) {
  try {
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, c.width, c.height);
    const px = g.getImageData(c.width - 1, c.height - 1, 1, 1).data;
    return px[0] === 255 && px[3] === 255;
  } catch (_) {
    return false;
  }
}

async function drawTile({ dataUrl, dx, dy, dw, dh }) {
  if (!ctx) throw new Error('合成用の画像が初期化されていません');
  const img = new Image();
  img.src = dataUrl;
  await img.decode();
  ctx.drawImage(img, 0, 0, img.naturalWidth, img.naturalHeight, dx, dy, dw, dh);
  return {};
}

async function exportImage({ format, quality }) {
  if (!canvas) throw new Error('保存できる画像がありません');
  const mime = format === 'jpeg' ? 'image/jpeg' : 'image/png';
  const blob = await new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('画像の書き出しに失敗しました（サイズが大きすぎる可能性があります）'))),
      mime,
      format === 'jpeg' ? quality : undefined
    );
  });
  const url = URL.createObjectURL(blob);
  const width = canvas.width;
  const height = canvas.height;
  log('export', mime, blob.size + ' bytes');
  // キャンバスのメモリだけ先に解放する（blob は viewer が受け取るまで保持）
  canvas.width = 1;
  canvas.height = 1;
  canvas = null;
  ctx = null;
  return { url, size: blob.size, width, height };
}

function release() {
  if (canvas) {
    canvas.width = 1;
    canvas.height = 1;
  }
  canvas = null;
  ctx = null;
}

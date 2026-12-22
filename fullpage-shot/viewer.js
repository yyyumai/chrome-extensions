/* viewer.js — 合成された画像を受け取って表示し、保存する */

const params = new URLSearchParams(location.search);
const filename = (params.get('name') || 'fullpage.png').split('/').pop();
const nameEl = document.getElementById('name');
const metaEl = document.getElementById('meta');
const noticeEl = document.getElementById('notice');
const shotEl = document.getElementById('shot');
const saveBtn = document.getElementById('save');
const saveText = document.getElementById('saveText');

let objectUrl = null;

nameEl.textContent = filename;
metaEl.textContent = buildMeta();
saveBtn.addEventListener('click', () => save(true));

load();

function buildMeta() {
  const w = params.get('w');
  const h = params.get('h');
  const size = Number(params.get('size') || 0);
  const parts = [];
  if (w && h) parts.push(`${w} × ${h} px`);
  if (size) parts.push(formatBytes(size));
  return parts.join('  /  ');
}

function formatBytes(n) {
  if (n > 1024 * 1024) return (n / 1024 / 1024).toFixed(1) + ' MB';
  return Math.round(n / 1024) + ' KB';
}

async function load() {
  const source = decodeURIComponent(location.hash.slice(1));
  if (!source) {
    fail('画像の場所が渡されませんでした。もう一度撮影してください。');
    return;
  }
  try {
    // 合成用の一時領域から自分のページへ画像を取り込む
    const res = await fetch(source);
    const blob = await res.blob();
    objectUrl = URL.createObjectURL(blob);

    // 取り込みが済んだので、合成用の一時領域を解放してよいと伝える
    chrome.runtime.sendMessage({ type: 'VIEWER_LOADED' }).catch(() => {});

    shotEl.src = objectUrl;
    shotEl.hidden = false;
    noticeEl.hidden = true;
    saveBtn.disabled = false;
    metaEl.textContent = buildMeta() || formatBytes(blob.size);

    save(false);
  } catch (e) {
    console.error('[Fullpage Shot/viewer]', e);
    fail('画像を読み込めませんでした：' + ((e && e.message) || e));
  }
}

function save(manual) {
  if (!objectUrl) return;
  const a = document.createElement('a');
  a.href = objectUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  saveText.textContent = manual ? '保存しました' : 'もう一度保存';
  if (manual) setTimeout(() => (saveText.textContent = 'もう一度保存'), 1600);
}

function fail(message) {
  noticeEl.textContent = message;
  noticeEl.dataset.tone = 'error';
  noticeEl.hidden = false;
  shotEl.hidden = true;
  saveBtn.disabled = true;
}

window.addEventListener('beforeunload', () => {
  if (objectUrl) URL.revokeObjectURL(objectUrl);
});

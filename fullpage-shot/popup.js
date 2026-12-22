/* popup.js */

const shootBtn = document.getElementById('shoot');
const shootText = shootBtn.querySelector('.shutter__text');
const statusEl = document.getElementById('status');
const stripFill = document.getElementById('stripFill');
const hideFixedEl = document.getElementById('hideFixed');
const preloadEl = document.getElementById('preload');

const DEFAULTS = { format: 'png', hideFixed: true, preload: true };

init();

async function init() {
  const saved = await chrome.storage.local.get(DEFAULTS);
  document.querySelector(`input[name="format"][value="${saved.format}"]`).checked = true;
  hideFixedEl.checked = saved.hideFixed;
  preloadEl.checked = saved.preload;

  for (const el of document.querySelectorAll('input')) {
    el.addEventListener('change', saveOptions);
  }
  shootBtn.addEventListener('click', shoot);
}

function readOptions() {
  return {
    format: document.querySelector('input[name="format"]:checked').value,
    hideFixed: hideFixedEl.checked,
    preload: preloadEl.checked,
    quality: 0.92,
  };
}

function saveOptions() {
  const o = readOptions();
  chrome.storage.local.set({
    format: o.format,
    hideFixed: o.hideFixed,
    preload: o.preload,
  });
}

function setStatus(text, tone) {
  statusEl.textContent = text;
  if (tone) statusEl.dataset.tone = tone;
  else delete statusEl.dataset.tone;
}

function setProgress(ratio) {
  stripFill.style.height = `${Math.min(100, Math.max(0, ratio * 100))}%`;
}

chrome.runtime.onMessage.addListener((msg) => {
  if (!msg || msg.type !== 'PROGRESS') return;
  if (msg.phase === 'preload') {
    setStatus('ページ全体を読み込んでいます…');
    setProgress(0.04);
  } else if (msg.phase === 'capture') {
    setStatus(`撮影中 ${msg.done} / ${msg.total} 画面`);
    setProgress(msg.total ? (msg.done / msg.total) * 0.94 : 0.1);
  } else if (msg.phase === 'save') {
    setStatus('1枚の画像につないでいます…');
    setProgress(0.97);
  }
});

async function shoot() {
  const options = readOptions();
  shootBtn.disabled = true;
  shootText.textContent = '撮影中';
  setProgress(0.02);
  setStatus('準備しています…（ポップアップを閉じても撮影は続きます）');

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !tab.id) throw new Error('対象のタブが見つかりません');

    const url = tab.url || '';
    if (!/^(https?|file):/.test(url)) {
      throw new Error('このページは撮影できません。通常のウェブページで実行してください');
    }

    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ['content.js'],
    });

    const res = await chrome.tabs.sendMessage(tab.id, {
      type: 'START_CAPTURE',
      options,
    });

    if (!res || !res.ok) throw new Error((res && res.error) || '撮影に失敗しました');

    setProgress(1);
    const note = res.scaled ? '／上限に合わせて縮小' : '';
    setStatus(
      `完成：${res.width} × ${res.height}px（${res.shots}画面${note}）\n` +
        '新しいタブに開いて保存しました。',
      'done'
    );
  } catch (e) {
    console.error('[Fullpage Shot/popup]', e);
    setProgress(0);
    setStatus(String((e && e.message) || e), 'error');
  } finally {
    shootBtn.disabled = false;
    shootText.textContent = '撮影する';
  }
}

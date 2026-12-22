/* content.js — ページ側でスクロールを制御し、1画面ずつ撮影を依頼する */
(() => {
  if (window.__fullpageShotLoaded__) return;
  window.__fullpageShotLoaded__ = true;

  const log = (...a) => console.log('[Fullpage Shot]', ...a);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const nextFrame = () =>
    new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

  const send = (msg) => chrome.runtime.sendMessage(msg);
  const notify = (msg) => {
    // 受け手（ポップアップ）が閉じていても失敗させない
    Promise.resolve(chrome.runtime.sendMessage(msg)).catch(() => {});
  };

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || msg.type !== 'START_CAPTURE') return;
    capturePage(msg.options)
      .then((r) => sendResponse({ ok: true, ...r }))
      .catch((e) => {
        console.error('[Fullpage Shot]', e);
        Promise.resolve(chrome.runtime.sendMessage({ type: 'ABORT' })).catch(() => {});
        notify({ type: 'FAILED', error: (e && e.message) || String(e) });
        sendResponse({ ok: false, error: (e && e.message) || String(e) });
      });
    return true;
  });

  /* ---------- ページ計測 ---------- */

  const de = () => document.documentElement;

  function docHeight() {
    const b = document.body;
    return Math.max(
      de().scrollHeight,
      de().offsetHeight,
      b ? b.scrollHeight : 0,
      b ? b.offsetHeight : 0,
      de().clientHeight
    );
  }

  function scrollToY(y) {
    try {
      window.scrollTo(0, y);
    } catch (_) {}
    const sc = document.scrollingElement || de();
    if (sc && Math.abs(sc.scrollTop - y) > 1) sc.scrollTop = y;
  }

  function currentY() {
    const sc = document.scrollingElement || de();
    return Math.round(window.scrollY || (sc ? sc.scrollTop : 0) || 0);
  }

  /* ---------- 固定ヘッダー・追従要素の一時非表示 ---------- */

  function hideFixedElements() {
    const changed = [];
    for (const el of document.querySelectorAll('body *')) {
      const cs = getComputedStyle(el);
      if (cs.position !== 'fixed' && cs.position !== 'sticky') continue;
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) continue;
      changed.push([
        el,
        el.style.getPropertyValue('visibility'),
        el.style.getPropertyPriority('visibility'),
      ]);
      el.style.setProperty('visibility', 'hidden', 'important');
    }
    return changed;
  }

  function restoreElements(list) {
    for (const [el, value, priority] of list) {
      if (value) el.style.setProperty('visibility', value, priority);
      else el.style.removeProperty('visibility');
    }
  }

  /* ---------- 遅延読み込み画像の先読み ---------- */

  async function preloadLazyContent(vh) {
    for (const img of document.querySelectorAll('img[loading="lazy"]')) {
      img.loading = 'eager';
    }
    const step = Math.max(200, Math.floor(vh * 0.85));
    const limit = () => Math.max(0, docHeight() - de().clientHeight);
    for (let y = 0; y <= limit(); y += step) {
      scrollToY(y);
      await sleep(70);
    }
    scrollToY(limit());
    await sleep(400);
  }

  /* ---------- 本体 ---------- */

  async function capturePage(options) {
    const o = Object.assign(
      { format: 'png', quality: 0.92, hideFixed: true, preload: true, settleMs: 140 },
      options || {}
    );

    const style = document.createElement('style');
    style.textContent = `
      html, body, * { scroll-behavior: auto !important; }
      html { scrollbar-width: none !important; }
      ::-webkit-scrollbar { width: 0 !important; height: 0 !important; display: none !important; }
    `;
    (document.head || de()).appendChild(style);

    const startX = window.scrollX;
    const startY = window.scrollY;
    let hidden = [];

    try {
      if (o.preload) {
        notify({ type: 'PROGRESS', phase: 'preload', done: 0, total: 0 });
        await preloadLazyContent(de().clientHeight);
      }

      scrollToY(0);
      await nextFrame();
      await sleep(o.settleMs);

      const dpr = window.devicePixelRatio || 1;
      const vw = de().clientWidth;
      const vh = de().clientHeight;
      const totalH = docHeight();
      const maxScroll = Math.max(0, totalH - vh);

      if (vw < 1 || vh < 1) throw new Error('ページの大きさを取得できませんでした');
      log('viewport', vw + 'x' + vh, 'dpr', dpr, 'total', totalH);

      // Canvas の現実的な上限に収まるよう、必要なら縮小する
      const MAX_SIDE = 16384;
      const MAX_AREA = 80000000;
      let scale = Math.min(1, MAX_SIDE / (totalH * dpr), MAX_SIDE / (vw * dpr));
      const area = vw * dpr * scale * (totalH * dpr * scale);
      if (area > MAX_AREA) scale *= Math.sqrt(MAX_AREA / area);

      // 合成側で確保できなければ、さらに縮めた倍率が返ってくる
      const init = await send({
        type: 'INIT_CANVAS',
        width: Math.max(1, Math.round(vw * dpr * scale)),
        height: Math.max(1, Math.round(totalH * dpr * scale)),
      });
      if (!init || !init.ok) throw new Error((init && init.error) || '画像の準備に失敗しました');
      scale *= init.factor || 1;

      const canvasW = init.width;
      const canvasH = init.height;
      const tileH = Math.max(1, Math.round(vh * dpr * scale));
      log('canvas', canvasW + 'x' + canvasH, 'scale', scale.toFixed(3));

      const estimated = Math.floor(maxScroll / vh) + 1;
      let shots = 0;
      let target = 0;

      while (true) {
        scrollToY(target);
        await nextFrame();
        await sleep(o.settleMs);

        if (shots === 1 && o.hideFixed) {
          hidden = hideFixedElements();
          await nextFrame();
        }

        const y = currentY();
        const res = await send({
          type: 'CAPTURE_TILE',
          dx: 0,
          dy: Math.round(y * dpr * scale),
          dw: canvasW,
          dh: tileH,
        });
        if (!res || !res.ok) throw new Error((res && res.error) || '画面のキャプチャに失敗しました');

        shots++;
        notify({
          type: 'PROGRESS',
          phase: 'capture',
          done: shots,
          total: Math.max(estimated, shots),
        });

        if (y >= maxScroll - 1 || shots >= 400) break;
        target = Math.min(y + vh, maxScroll);
      }

      notify({ type: 'PROGRESS', phase: 'save', done: shots, total: shots });

      const filename = buildFilename(o.format);
      const fin = await send({
        type: 'FINISH',
        format: o.format,
        quality: o.quality,
        filename,
      });
      if (!fin || !fin.ok) throw new Error((fin && fin.error) || '書き出しに失敗しました');

      const result = {
        filename,
        width: canvasW,
        height: canvasH,
        shots,
        size: fin.size,
        scaled: scale < 0.999,
      };
      log('完了', result);
      notify({ type: 'DONE', result });
      return result;
    } finally {
      restoreElements(hidden);
      style.remove();
      scrollToY(startY);
      try {
        window.scrollTo(startX, startY);
      } catch (_) {}
    }
  }

  function buildFilename(format) {
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    const ts =
      `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}` +
      `-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
    let base = (document.title || location.hostname || 'page')
      .replace(/[\u0000-\u001f\u007f]/g, '')
      .replace(/[\\/:*?"<>|#~％%]+/g, '_')
      .replace(/\s+/g, '_')
      .replace(/\.+/g, '.')
      .replace(/^[._]+|[._]+$/g, '')
      .slice(0, 60)
      .trim();
    if (!base) base = 'page';
    return `${base}_${ts}.${format === 'jpeg' ? 'jpg' : 'png'}`;
  }
})();

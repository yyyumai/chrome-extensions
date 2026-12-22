// YouTube Repeat 拡張機能 - コンテンツスクリプト

(function () {
  'use strict';

  let state = {
    loopEnabled: false,
    abLoopEnabled: false,
    pointA: null,
    pointB: null,
  };

  let video = null;
  let controlsContainer = null;
  let observer = null;

  // 動画要素を取得
  function getVideo() {
    return document.querySelector('video.html5-main-video') || document.querySelector('video');
  }

  // 時間を mm:ss 形式にフォーマット
  function formatTime(seconds) {
    if (seconds === null || isNaN(seconds)) return '--:--';
    const m = Math.floor(seconds / 60);
    const s = Math.floor(seconds % 60);
    return `${m}:${s.toString().padStart(2, '0')}`;
  }

  // コントロールUIを作成
  function createControls() {
    const container = document.createElement('div');
    container.id = 'ytr-controls';
    container.className = 'ytr-controls';

    container.innerHTML = `
      <div class="ytr-row">
        <button class="ytr-btn ytr-loop-btn" id="ytr-loop-btn" title="動画をリピート再生">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor">
            <path d="M7 7h10v3l4-4-4-4v3H5v6h2V7zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2v4z"/>
          </svg>
          <span>ループ</span>
        </button>

        <div class="ytr-divider"></div>

        <button class="ytr-btn" id="ytr-set-a" title="A地点を設定">
          A: <span id="ytr-time-a">--:--</span>
        </button>
        <button class="ytr-btn" id="ytr-set-b" title="B地点を設定">
          B: <span id="ytr-time-b">--:--</span>
        </button>
        <button class="ytr-btn ytr-ab-btn" id="ytr-ab-btn" title="A-B区間リピート">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor">
            <path d="M12 5V1L7 6l5 5V7c3.31 0 6 2.69 6 6s-2.69 6-6 6-6-2.69-6-6H4c0 4.42 3.58 8 8 8s8-3.58 8-8-3.58-8-8-8z"/>
          </svg>
          <span>A-B</span>
        </button>
        <button class="ytr-btn ytr-clear-btn" id="ytr-clear-btn" title="A-B地点をクリア">
          クリア
        </button>
      </div>
    `;

    return container;
  }

  // UIをYouTubeプレイヤーの下に挿入
  function injectControls() {
    if (document.getElementById('ytr-controls')) return;

    // 動画タイトルの下、または #above-the-fold に挿入
    const target =
      document.querySelector('#above-the-fold') ||
      document.querySelector('#title.ytd-watch-metadata') ||
      document.querySelector('ytd-watch-metadata');

    if (!target) return;

    controlsContainer = createControls();
    target.parentNode.insertBefore(controlsContainer, target.nextSibling);

    attachListeners();
    updateUI();
  }

  // イベントリスナーを設定
  function attachListeners() {
    document.getElementById('ytr-loop-btn').addEventListener('click', toggleLoop);
    document.getElementById('ytr-set-a').addEventListener('click', setPointA);
    document.getElementById('ytr-set-b').addEventListener('click', setPointB);
    document.getElementById('ytr-ab-btn').addEventListener('click', toggleABLoop);
    document.getElementById('ytr-clear-btn').addEventListener('click', clearAB);
  }

  // ループのオン/オフ
  function toggleLoop() {
    state.loopEnabled = !state.loopEnabled;
    if (video) {
      video.loop = state.loopEnabled;
    }
    // ループとA-Bは排他
    if (state.loopEnabled && state.abLoopEnabled) {
      state.abLoopEnabled = false;
    }
    updateUI();
    saveState();
  }

  // A地点を設定
  function setPointA() {
    if (!video) return;
    state.pointA = video.currentTime;
    // Aより前にBがあればクリア
    if (state.pointB !== null && state.pointB <= state.pointA) {
      state.pointB = null;
      state.abLoopEnabled = false;
    }
    updateUI();
    saveState();
  }

  // B地点を設定
  function setPointB() {
    if (!video) return;
    state.pointB = video.currentTime;
    if (state.pointA !== null && state.pointA >= state.pointB) {
      state.pointA = null;
      state.abLoopEnabled = false;
    }
    updateUI();
    saveState();
  }

  // A-Bリピートのオン/オフ
  function toggleABLoop() {
    if (state.pointA === null || state.pointB === null) {
      alert('先にA地点とB地点を設定してください');
      return;
    }
    state.abLoopEnabled = !state.abLoopEnabled;
    // A-Bと通常ループは排他
    if (state.abLoopEnabled && state.loopEnabled) {
      state.loopEnabled = false;
      if (video) video.loop = false;
    }
    updateUI();
    saveState();
  }

  // A-Bをクリア
  function clearAB() {
    state.pointA = null;
    state.pointB = null;
    state.abLoopEnabled = false;
    updateUI();
    saveState();
  }

  // UI状態を更新
  function updateUI() {
    if (!controlsContainer) return;

    const loopBtn = document.getElementById('ytr-loop-btn');
    const abBtn = document.getElementById('ytr-ab-btn');
    const timeA = document.getElementById('ytr-time-a');
    const timeB = document.getElementById('ytr-time-b');

    if (loopBtn) {
      loopBtn.classList.toggle('active', state.loopEnabled);
      loopBtn.setAttribute('aria-pressed', String(state.loopEnabled));
    }
    if (abBtn) {
      abBtn.classList.toggle('active', state.abLoopEnabled);
      abBtn.setAttribute('aria-pressed', String(state.abLoopEnabled));
    }
    const pointABtn = document.getElementById('ytr-set-a');
    const pointBBtn = document.getElementById('ytr-set-b');
    if (pointABtn) pointABtn.classList.toggle('ytr-point-set', state.pointA !== null);
    if (pointBBtn) pointBBtn.classList.toggle('ytr-point-set', state.pointB !== null);
    if (timeA) timeA.textContent = formatTime(state.pointA);
    if (timeB) timeB.textContent = formatTime(state.pointB);
  }

  // 動画の再生中の処理（A-Bループ用）
  function onTimeUpdate() {
    if (!video || !state.abLoopEnabled) return;
    if (state.pointA === null || state.pointB === null) return;

    if (video.currentTime >= state.pointB) {
      video.currentTime = state.pointA;
    }
    // ユーザーがA地点より前にシークしても、ループ範囲を維持
    if (video.currentTime < state.pointA - 0.5) {
      // 範囲外シークは尊重するため何もしない（必要に応じて調整）
    }
  }

  // 状態を保存（動画ごと）
  function getVideoId() {
    const url = new URL(window.location.href);
    return url.searchParams.get('v');
  }

  function saveState() {
    const videoId = getVideoId();
    if (!videoId) return;
    try {
      chrome.storage.local.set({
        [`ytr_${videoId}`]: {
          pointA: state.pointA,
          pointB: state.pointB,
          loopEnabled: state.loopEnabled,
          abLoopEnabled: state.abLoopEnabled,
        },
      });
    } catch (e) {
      // ストレージが使えない場合は無視
    }
  }

  function loadState() {
    const videoId = getVideoId();
    if (!videoId) return;
    try {
      chrome.storage.local.get([`ytr_${videoId}`], (result) => {
        const saved = result[`ytr_${videoId}`];
        if (saved) {
          state.pointA = saved.pointA;
          state.pointB = saved.pointB;
          state.loopEnabled = saved.loopEnabled || false;
          state.abLoopEnabled = saved.abLoopEnabled || false;
          if (video) video.loop = state.loopEnabled;
          updateUI();
        } else {
          // 新しい動画ではリセット
          state.pointA = null;
          state.pointB = null;
          state.abLoopEnabled = false;
          // loopEnabled はユーザー設定として維持してもよいが、ここでは動画ごとに独立
          if (video) video.loop = state.loopEnabled;
          updateUI();
        }
      });
    } catch (e) {
      // 無視
    }
  }

  // 動画要素にリスナーを設定
  function setupVideo() {
    const newVideo = getVideo();
    if (!newVideo) return false;

    if (video && video !== newVideo) {
      video.removeEventListener('timeupdate', onTimeUpdate);
    }

    video = newVideo;
    video.removeEventListener('timeupdate', onTimeUpdate);
    video.addEventListener('timeupdate', onTimeUpdate);
    video.loop = state.loopEnabled;
    return true;
  }

  // ページ変更を監視（YouTubeはSPA）
  function watchPageChanges() {
    let lastUrl = location.href;

    // URL変更の監視
    const checkUrl = () => {
      if (location.href !== lastUrl) {
        lastUrl = location.href;
        onPageChange();
      }
    };

    // YouTubeのナビゲーションイベント
    document.addEventListener('yt-navigate-finish', onPageChange);
    document.addEventListener('yt-page-data-updated', onPageChange);

    // フォールバック: 定期的にURLをチェック
    setInterval(checkUrl, 1000);
  }

  function onPageChange() {
    // 動画ページでのみ動作
    if (!location.pathname.startsWith('/watch')) {
      removeControls();
      return;
    }

    setTimeout(() => {
      setupVideo();
      injectControls();
      loadState();
    }, 500);
  }

  function removeControls() {
    const existing = document.getElementById('ytr-controls');
    if (existing) existing.remove();
    controlsContainer = null;
  }

  // DOM変更を監視してUIが消えたら再挿入
  function watchDOM() {
    observer = new MutationObserver(() => {
      if (location.pathname.startsWith('/watch')) {
        if (!document.getElementById('ytr-controls')) {
          injectControls();
        }
        if (!video || !document.body.contains(video)) {
          setupVideo();
        }
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }

  // 初期化
  function init() {
    watchPageChanges();
    watchDOM();
    onPageChange();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();

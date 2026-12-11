// メインアプリケーション制御
(async () => {
  const canvas = document.getElementById('stage');
  const ctx = canvas.getContext('2d');
  const loadingEl = document.getElementById('loading');
  const verbEl = document.getElementById('mode-verb');
  const hintEl = document.getElementById('hint-pill');
  const prefBadgeEl = document.getElementById('pref-badge');
  const scoreBadgeEl = document.getElementById('score-badge');
  const scoreNumEl = document.getElementById('score-num');
  const sortBarEl = document.getElementById('sort-bar');
  const sortChips = Array.from(document.querySelectorAll('.sort-chip'));
  const toastEl = document.getElementById('toast');
  const btnSound = document.getElementById('btn-sound');
  const soundIcon = document.getElementById('sound-icon');
  const btnPhoto = document.getElementById('btn-photo');
  const btnReset = document.getElementById('btn-reset');
  const photoModal = document.getElementById('photo-modal');
  const photoPreviewImg = document.getElementById('photo-preview-img');
  const btnPhotoShare = document.getElementById('btn-photo-share');
  const btnPhotoClose = document.getElementById('btn-photo-close');
  const modeBtns = Array.from(document.querySelectorAll('.mode-btn'));
  let lastPhotoBlob = null;
  let lastPhotoFilename = 'nihon.png';
  let lastPhotoUrl = null;

  let stageW = 1, stageH = 1, dpr = 1;
  let currentMode = null;
  let currentModeKey = 'peel';
  let prefBadgeTimer = null;
  let toastTimer = null;
  let mapData = null;

  const callbacks = {
    showPrefName(name) {
      if (prefBadgeTimer) clearTimeout(prefBadgeTimer);
      if (!name) {
        prefBadgeEl.classList.remove('show');
        return;
      }
      prefBadgeEl.textContent = name;
      prefBadgeEl.classList.add('show');
      prefBadgeTimer = setTimeout(() => {
        prefBadgeEl.classList.remove('show');
      }, 1800);
    },
    setScore(num) {
      scoreNumEl.textContent = String(num);
    },
    hideHint() {
      hintEl.style.opacity = '0';
    },
    syncSortUI(activeKey) {
      sortChips.forEach((c) => {
        c.classList.toggle('active', c.dataset.sort === activeKey);
      });
    }
  };

  function showToast(msg) {
    if (toastTimer) clearTimeout(toastTimer);
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    toastTimer = setTimeout(() => {
      toastEl.classList.remove('show');
    }, 1800);
  }

  function resizeCanvas() {
    const rect = canvas.parentElement.getBoundingClientRect();
    stageW = Math.max(1, rect.width);
    stageH = Math.max(1, rect.height);
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.floor(stageW * dpr);
    canvas.height = Math.floor(stageH * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (currentMode) currentMode.resize(stageW, stageH);
  }

  function createMode(key) {
    if (key === 'peel') return window.PeelMode(mapData, callbacks);
    if (key === 'stack') return window.StackMode(mapData, callbacks);
    if (key === 'stretch') return window.StretchMode(mapData, callbacks);
    if (key === 'sort') return window.SortMode(mapData, callbacks);
    return window.PeelMode(mapData, callbacks);
  }

  function switchMode(key) {
    if (currentMode) currentMode.destroy();
    currentModeKey = key;
    currentMode = createMode(key);
    currentMode.init(stageW, stageH);

    // UI更新
    verbEl.textContent = currentMode.verb;
    verbEl.classList.remove('pop');
    void verbEl.offsetWidth;
    verbEl.classList.add('pop');
    setTimeout(() => verbEl.classList.remove('pop'), 220);

    hintEl.textContent = currentMode.hint;
    hintEl.style.opacity = currentMode.hint ? '1' : '0';
    scoreBadgeEl.classList.toggle('hidden', !currentMode.showScore);
    sortBarEl.classList.toggle('hidden', !currentMode.showSortBar);

    modeBtns.forEach((b) => {
      b.classList.toggle('active', b.dataset.mode === key);
    });
  }

  function getLocalPos(e) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top
    };
  }

  // ポインターイベント（マウス＆マルチタッチ統一）
  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    window.SoundFX.unlock();
    if (canvas.setPointerCapture) {
      try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
    }
    const pos = getLocalPos(e);
    if (currentMode) currentMode.onPointerDown(e, pos.x, pos.y);
  });

  canvas.addEventListener('pointermove', (e) => {
    e.preventDefault();
    const pos = getLocalPos(e);
    if (currentMode) currentMode.onPointerMove(e, pos.x, pos.y);
  });

  const handleUp = (e) => {
    if (currentMode) currentMode.onPointerUp(e);
  };
  canvas.addEventListener('pointerup', handleUp);
  canvas.addEventListener('pointercancel', handleUp);

  // ならびかえボタン
  sortChips.forEach((chip) => {
    chip.addEventListener('click', () => {
      window.SoundFX.unlock();
      if (currentMode && currentMode.setSortKey) {
        callbacks.syncSortUI(chip.dataset.sort);
        currentMode.setSortKey(chip.dataset.sort);
      }
    });
  });

  // モード切替ボタン
  modeBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      window.SoundFX.unlock();
      window.SoundFX.switchMode();
      switchMode(btn.dataset.mode);
    });
  });

  // もどすボタン
  btnReset.addEventListener('click', () => {
    window.SoundFX.unlock();
    window.SoundFX.switchMode();
    if (currentMode) {
      currentMode.reset();
      hintEl.style.opacity = currentMode.hint ? '1' : '0';
    }
  });

  // おとボタン
  btnSound.addEventListener('click', () => {
    const next = !window.SoundFX.isEnabled();
    window.SoundFX.setEnabled(next);
    soundIcon.textContent = next ? '🔊' : '🔇';
    if (next) window.SoundFX.switchMode();
  });

  function closePhotoModal() {
    photoModal.classList.add('hidden');
  }

  btnPhotoClose.addEventListener('click', closePhotoModal);
  photoModal.addEventListener('click', (e) => {
    if (e.target === photoModal) closePhotoModal();
  });

  btnPhotoShare.addEventListener('click', async () => {
    if (!lastPhotoBlob) return;
    const file = new File([lastPhotoBlob], lastPhotoFilename, { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({
          files: [file],
          title: `にほんを ${currentMode ? currentMode.verb : ''}`
        });
        showToast('ほぞん・シェアしたよ！');
        closePhotoModal();
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
      }
    }
    // Web Share 非対応時のフォールバック
    showToast('しゃしんを ながおしして ほぞんしてね！');
  });

  // しゃしん（記念カードPNG保存）
  btnPhoto.addEventListener('click', () => {
    window.SoundFX.unlock();
    window.SoundFX.shutter();

    const pad = 28;
    const footerH = 66;
    const out = document.createElement('canvas');
    out.width = Math.floor((stageW + pad * 2) * dpr);
    out.height = Math.floor((stageH + pad + footerH) * dpr);
    const octx = out.getContext('2d');
    octx.scale(dpr, dpr);

    // カード台紙
    octx.fillStyle = '#ffffff';
    octx.fillRect(0, 0, stageW + pad * 2, stageH + pad + footerH);

    // 作品背景
    octx.fillStyle = '#f6f3ec';
    octx.fillRect(pad, pad, stageW, stageH);

    // 現在のキャンバスを転写
    octx.drawImage(canvas, 0, 0, canvas.width, canvas.height, pad, pad, stageW, stageH);

    // 枠線
    octx.strokeStyle = '#e2ddd2';
    octx.lineWidth = 2;
    octx.strokeRect(pad, pad, stageW, stageH);

    // 展覧会カード風のタイトル印字
    octx.fillStyle = '#222222';
    octx.font = '900 20px "Zen Maru Gothic", sans-serif';
    octx.fillText(`にほんを ${currentMode ? currentMode.verb : ''}`, pad + 4, pad + stageH + 42);

    const now = new Date();
    const dateStr = `${now.getFullYear()}.${now.getMonth() + 1}.${now.getDate()}`;
    octx.fillStyle = '#7a766d';
    octx.font = '700 13px "Zen Maru Gothic", sans-serif';
    octx.textAlign = 'right';
    octx.fillText(dateStr, pad + stageW - 4, pad + stageH + 40);

    const filename = `nihon-${currentModeKey}-${Date.now()}.png`;
    const isTouchDevice = window.matchMedia('(pointer: coarse)').matches ||
      /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);

    out.toBlob((blob) => {
      if (!blob) {
        showToast('ほぞんに しっぱいしました');
        return;
      }
      if (lastPhotoUrl) URL.revokeObjectURL(lastPhotoUrl);
      lastPhotoBlob = blob;
      lastPhotoFilename = filename;
      lastPhotoUrl = URL.createObjectURL(blob);

      if (isTouchDevice) {
        // スマホ（特にiOS Safari）はプレビュー表示＋共有シート＆長押し保存で確実に保存できる
        photoPreviewImg.src = lastPhotoUrl;
        photoModal.classList.remove('hidden');
      } else {
        const link = document.createElement('a');
        link.download = filename;
        link.href = lastPhotoUrl;
        document.body.appendChild(link);
        link.click();
        link.remove();
        showToast('しゃしんを ほぞんしたよ！');
      }
    }, 'image/png');
  });

  window.addEventListener('resize', resizeCanvas);

  // 初期化＆ループ開始
  resizeCanvas();
  mapData = await window.MapData.load();
  loadingEl.classList.add('done');
  switchMode('peel');

  function loop() {
    ctx.clearRect(0, 0, stageW, stageH);
    if (currentMode) {
      currentMode.update();
      currentMode.render(ctx);
    }
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
})();

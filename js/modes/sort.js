// モード4：「にほんを ならべる」
// おおきいじゅん・ちいさいじゅん・あいうえお・きたから にシャカシャカ整列（実縮尺比で比較！）
window.SortMode = (() => {
  return function createSortMode(mapData, callbacks) {
    let width = 1, height = 1;
    let mapScale = 1, offsetX = 0, offsetY = 0;
    let gridScale = 0.25;
    let cellW = 60, cellH = 60;
    let sortKey = 'japan'; // 'japan' | 'big' | 'small' | 'aiueo' | 'north'
    let items = [];
    let selectedItem = null;

    function computeMapLayout() {
      const b = mapData.bounds;
      const isMobile = width < 720;
      const padX = isMobile ? 6 : Math.min(32, width * 0.05);
      const padTop = isMobile ? 96 : 98;
      const padBottom = isMobile ? 16 : 104;
      const availW = Math.max(100, width - padX * 2);
      const availH = Math.max(100, height - padTop - padBottom);
      mapScale = Math.min(availW / b.width, availH / b.height);
      offsetX = (width - b.width * mapScale) * 0.5 - b.minX * mapScale;
      offsetY = padTop + (availH - b.height * mapScale) * 0.5 - b.minY * mapScale;
    }

    function getOrderedList(key) {
      const list = mapData.prefectures.slice();
      if (key === 'big') {
        list.sort((a, b) => b.area - a.area);
      } else if (key === 'small') {
        list.sort((a, b) => a.area - b.area);
      } else if (key === 'aiueo') {
        list.sort((a, b) => a.name.localeCompare(b.name, 'ja'));
      } else if (key === 'north') {
        // JISコード1(北海道)〜47(沖縄)はほぼ北東から南西順だが、沖縄を確実に最後にしてY座標(北→南)で整列
        list.sort((a, b) => {
          if (a.id === 47) return 1;
          if (b.id === 47) return -1;
          return a.center.y - b.center.y;
        });
      }
      return list;
    }

    function applyTargets(key, instant = false) {
      sortKey = key;
      computeMapLayout();

      const isMobile = width < 720;
      const padX = isMobile ? 8 : Math.min(24, width * 0.04);
      const padTop = isMobile ? 98 : 102;
      const padBottom = isMobile ? 16 : 108;
      const availW = Math.max(120, width - padX * 2);
      const availH = Math.max(120, height - padTop - padBottom);

      // 画面比率に応じて列数を自動調整（スマホは5列にして1マスを大きく見やすく）
      const cols = width >= 900 ? 10 : width >= 620 ? 8 : 5;
      const rows = Math.ceil(items.length / cols);
      cellW = availW / cols;
      cellH = availH / rows;

      // 全県おなじ縮尺（北海道が1セルより少し大きめに収まるスケールで全体を見やすく）
      const hokkaido = mapData.prefectures.find((p) => p.id === 1) || mapData.prefectures[0];
      const hokMax = Math.max(hokkaido.bbox.width, hokkaido.bbox.height);
      gridScale = Math.min(cellW * 1.28, cellH * 1.28) / Math.max(60, hokMax);

      if (key === 'japan') {
        for (let i = 0; i < items.length; i++) {
          const it = items[i];
          it.rank = i + 1;
          it.label = '';
          it.targetX = it.pref.center.x * mapScale + offsetX;
          it.targetY = it.pref.center.y * mapScale + offsetY;
          it.targetScale = mapScale;
          it.delay = instant ? 0 : (i % 12) * 1.2;
          if (instant) {
            it.x = it.targetX;
            it.y = it.targetY;
            it.scale = it.targetScale;
          }
        }
        return;
      }

      const ordered = getOrderedList(key);
      const rankMap = new Map();
      ordered.forEach((p, idx) => rankMap.set(p.id, idx));

      for (const it of items) {
        const idx = rankMap.get(it.pref.id) ?? 0;
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        it.rank = idx + 1;
        it.label = key === 'aiueo' ? it.pref.name[0] : String(idx + 1);
        it.cellX = padX + col * cellW;
        it.cellY = padTop + row * cellH;
        it.targetX = it.cellX + cellW * 0.5;
        it.targetY = it.cellY + cellH * 0.52;
        it.targetScale = gridScale;
        it.delay = instant ? 0 : idx * 0.7;
        if (instant) {
          it.x = it.targetX;
          it.y = it.targetY;
          it.scale = it.targetScale;
        }
      }
    }

    function setSortKey(key) {
      selectedItem = null;
      applyTargets(key, false);
      window.SoundFX.shuffle();
      callbacks.hideHint();
      callbacks.showPrefName('');
    }

    function reset() {
      selectedItem = null;
      items = mapData.prefectures.map((pref) => ({
        pref,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        scale: 1,
        targetX: 0,
        targetY: 0,
        targetScale: 1,
        popScale: 1,
        delay: 0,
        rank: 0,
        label: '',
        cellX: 0,
        cellY: 0
      }));
      applyTargets('japan', true);
      if (callbacks.syncSortUI) callbacks.syncSortUI('japan');
      callbacks.showPrefName('');
    }

    function hitTest(px, py) {
      if (sortKey !== 'japan') {
        // 整列時はセル単位でタップできるので香川や東京もラクラク選べる！
        for (const it of items) {
          if (
            px >= it.cellX && px <= it.cellX + cellW &&
            py >= it.cellY && py <= it.cellY + cellH
          ) {
            return it;
          }
        }
      }
      // 日本列島表示時はポリゴン＋近傍ヒット
      for (const it of items) {
        const lx = (px - it.x) / it.scale;
        const ly = (py - it.y) / it.scale;
        for (const poly of it.pref.localPolygons) {
          if (window.MapData.pointInPolygon(lx, ly, poly)) return it;
        }
      }
      let nearest = null;
      let bestDist = 28;
      for (const it of items) {
        const d = Math.hypot(px - it.x, py - it.y);
        if (d < bestDist) { bestDist = d; nearest = it; }
      }
      return nearest;
    }

    function onPointerDown(e, x, y) {
      const hit = hitTest(x, y);
      if (!hit) return;
      selectedItem = hit;
      hit.popScale = 1.65;
      window.SoundFX.pop(hit.pref.sizeNorm);
      callbacks.hideHint();

      let badge = hit.pref.name;
      if (sortKey === 'big') badge = `おおきさ ${hit.rank}ばん！ ${hit.pref.name}`;
      else if (sortKey === 'small') badge = `ちいささ ${hit.rank}ばん！ ${hit.pref.name}`;
      else if (sortKey === 'aiueo') badge = `「${hit.pref.name[0]}」 ${hit.pref.name}`;
      else if (sortKey === 'north') badge = `きたから ${hit.rank}ばん！ ${hit.pref.name}`;
      callbacks.showPrefName(badge);
    }

    function update() {
      for (const it of items) {
        if (it.delay > 0) {
          it.delay -= 1;
          continue;
        }
        // やわらかいバネ補間
        const ax = (it.targetX - it.x) * 0.16;
        const ay = (it.targetY - it.y) * 0.16;
        it.vx = (it.vx + ax) * 0.72;
        it.vy = (it.vy + ay) * 0.72;
        it.x += it.vx;
        it.y += it.vy;
        it.scale += (it.targetScale - it.scale) * 0.18;
        it.popScale += (1 - it.popScale) * 0.16;
      }
    }

    function render(ctx) {
      // 1. 整列時の標本ラベル（番号・あいうえお）とうっすら枠
      if (sortKey !== 'japan') {
        ctx.save();
        for (const it of items) {
          const isSel = selectedItem === it;
          ctx.fillStyle = isSel ? 'rgba(232, 76, 61, 0.10)' : 'rgba(255, 255, 255, 0.45)';
          ctx.strokeStyle = isSel ? 'rgba(232, 76, 61, 0.45)' : 'rgba(210, 203, 190, 0.55)';
          ctx.lineWidth = isSel ? 2 : 1;
          const m = 3;
          ctx.beginPath();
          ctx.roundRect(it.cellX + m, it.cellY + m, cellW - m * 2, cellH - m * 2, 10);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = isSel ? '#e84c3d' : '#948e82';
          ctx.font = '700 11px "Zen Maru Gothic", sans-serif';
          ctx.textAlign = 'left';
          ctx.fillText(it.label, it.cellX + 8, it.cellY + 16);
        }
        ctx.restore();
      }

      // 2. 各都道府県を描画（選択中を最前面に）
      const drawOrder = items.slice();
      if (selectedItem) {
        const idx = drawOrder.indexOf(selectedItem);
        if (idx >= 0) {
          drawOrder.splice(idx, 1);
          drawOrder.push(selectedItem);
        }
      }

      for (const it of drawOrder) {
        const isSel = selectedItem === it;
        const s = it.scale * it.popScale;
        ctx.save();
        ctx.translate(it.x, it.y);
        if (isSel) {
          ctx.shadowColor = 'rgba(34, 34, 34, 0.22)';
          ctx.shadowBlur = 12;
          ctx.shadowOffsetY = 5;
        }
        ctx.beginPath();
        for (const poly of it.pref.localPolygons) {
          for (let i = 0; i < poly.length; i++) {
            const px = poly[i].x * s;
            const py = poly[i].y * s;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
        }
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = isSel ? 2.4 : 1.1;
        ctx.lineJoin = 'round';
        ctx.stroke();
        ctx.shadowColor = 'transparent';
        ctx.fillStyle = it.pref.color;
        ctx.fill();
        ctx.restore();
      }
    }

    return {
      verb: 'ならべる',
      hint: 'うえの ボタンで ならびかえて みてね',
      showScore: false,
      showSortBar: true,
      setSortKey,
      init(w, h) {
        width = w;
        height = h;
        reset();
      },
      resize(w, h) {
        width = w;
        height = h;
        applyTargets(sortKey, true);
      },
      reset,
      destroy() {
        selectedItem = null;
      },
      onPointerDown,
      onPointerMove() {},
      onPointerUp() {},
      update,
      render
    };
  };
})();

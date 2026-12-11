// モード1：「にほんを はがす」
// 都道府県をシールみたいにペリペリはがして自由に貼り替えられる
window.PeelMode = (() => {
  return function createPeelMode(mapData, callbacks) {
    let width = 1, height = 1;
    let mapScale = 1, offsetX = 0, offsetY = 0;
    let items = [];
    let dragging = null; // { item, pointerId, grabDx, grabDy }
    let zCounter = 10;

    function computeLayout(w, h) {
      width = w;
      height = h;
      const b = mapData.bounds;
      const isMobile = w < 720;
      const padX = isMobile ? 6 : Math.min(32, w * 0.05);
      const padTop = isMobile ? 42 : 56;
      const padBottom = isMobile ? 16 : 96;
      const availW = Math.max(100, w - padX * 2);
      const availH = Math.max(100, h - padTop - padBottom);
      mapScale = Math.min(availW / b.width, availH / b.height);
      offsetX = (w - b.width * mapScale) * 0.5 - b.minX * mapScale;
      offsetY = padTop + (availH - b.height * mapScale) * 0.5 - b.minY * mapScale;

      for (const it of items) {
        const prevHomeX = it.homeX;
        const prevHomeY = it.homeY;
        it.homeX = it.pref.center.x * mapScale + offsetX;
        it.homeY = it.pref.center.y * mapScale + offsetY;
        if (!it.peeled) {
          it.x = it.homeX;
          it.y = it.homeY;
        } else if (prevHomeX !== undefined) {
          it.x = it.homeX + (it.x - prevHomeX);
          it.y = it.homeY + (it.y - prevHomeY);
        }
      }
    }

    function reset() {
      dragging = null;
      zCounter = 10;
      items = mapData.prefectures.map((pref, idx) => ({
        pref,
        homeX: 0,
        homeY: 0,
        x: 0,
        y: 0,
        angle: 0,
        scale: 1,
        targetScale: 1,
        peeled: false,
        z: idx
      }));
      computeLayout(width, height);
      callbacks.showPrefName('');
    }

    function hitTest(px, py) {
      // 上に重なっている順（z降順）に正確なポリゴン判定
      const sorted = items.slice().sort((a, b) => b.z - a.z);
      for (const it of sorted) {
        // ローカル座標へ逆変換
        const dx = px - it.x;
        const dy = py - it.y;
        const cos = Math.cos(-it.angle);
        const sin = Math.sin(-it.angle);
        const lx = (dx * cos - dy * sin) / (mapScale * it.scale);
        const ly = (dx * sin + dy * cos) / (mapScale * it.scale);
        for (const poly of it.pref.localPolygons) {
          if (window.MapData.pointInPolygon(lx, ly, poly)) {
            return it;
          }
        }
      }
      // 小さい県（香川・東京など）でも子どもの指でつかめるよう近傍フォールバック
      let nearest = null;
      let bestDist = 28;
      for (const it of sorted) {
        const d = Math.hypot(px - it.x, py - it.y);
        if (d < bestDist) {
          bestDist = d;
          nearest = it;
        }
      }
      return nearest;
    }

    function onPointerDown(e, x, y) {
      if (dragging) return;
      const hit = hitTest(x, y);
      if (!hit) return;

      hit.z = ++zCounter;
      hit.peeled = true;
      hit.targetScale = 1.12;
      dragging = {
        item: hit,
        pointerId: e.pointerId,
        grabDx: hit.x - x,
        grabDy: hit.y - y
      };

      window.SoundFX.peel();
      callbacks.showPrefName(hit.pref.name);
      callbacks.hideHint();
    }

    function onPointerMove(e, x, y) {
      if (!dragging || dragging.pointerId !== e.pointerId) return;
      dragging.item.x = x + dragging.grabDx;
      dragging.item.y = y + dragging.grabDy;
    }

    function onPointerUp(e) {
      if (!dragging || dragging.pointerId !== e.pointerId) return;
      const it = dragging.item;
      dragging = null;
      it.targetScale = 1;

      // 元の場所のすぐ近くならピタッと戻る
      const distHome = Math.hypot(it.x - it.homeX, it.y - it.homeY);
      if (distHome < 18) {
        it.x = it.homeX;
        it.y = it.homeY;
        it.angle = 0;
        it.peeled = false;
      } else {
        // ちょっとだけ遊び心のある傾き
        it.angle = (Math.random() - 0.5) * 0.24;
      }
      window.SoundFX.stick();
    }

    function update() {
      for (const it of items) {
        it.scale += (it.targetScale - it.scale) * 0.28;
      }
    }

    function drawPolyPath(ctx, localPolygons, scale) {
      ctx.beginPath();
      for (const poly of localPolygons) {
        for (let i = 0; i < poly.length; i++) {
          const px = poly[i].x * scale;
          const py = poly[i].y * scale;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
      }
    }

    function render(ctx) {
      // 1. はがした後の台紙シルエット（点線）
      ctx.save();
      for (const it of items) {
        if (!it.peeled) continue;
        ctx.save();
        ctx.translate(it.homeX, it.homeY);
        drawPolyPath(ctx, it.pref.localPolygons, mapScale);
        ctx.fillStyle = 'rgba(180, 173, 158, 0.22)';
        ctx.fill();
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = 'rgba(122, 118, 109, 0.55)';
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();

      // 2. 各都道府県シール本体（z昇順）
      const sorted = items.slice().sort((a, b) => a.z - b.z);
      for (const it of sorted) {
        const isHeld = dragging && dragging.item === it;
        ctx.save();
        ctx.translate(it.x, it.y);
        ctx.rotate(it.angle);

        if (isHeld) {
          ctx.shadowColor = 'rgba(34, 34, 34, 0.24)';
          ctx.shadowBlur = 18;
          ctx.shadowOffsetX = 0;
          ctx.shadowOffsetY = 12;
        } else if (it.peeled) {
          ctx.shadowColor = 'rgba(34, 34, 34, 0.14)';
          ctx.shadowBlur = 6;
          ctx.shadowOffsetX = 0;
          ctx.shadowOffsetY = 3;
        }

        drawPolyPath(ctx, it.pref.localPolygons, mapScale * it.scale);
        // 先に白枠を描いてから色を塗ることで、沖縄など小さい県の中身が潰れないようにする
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = isHeld ? 3.2 : 1.4;
        ctx.lineJoin = 'round';
        ctx.stroke();
        ctx.shadowColor = 'transparent';
        ctx.fillStyle = it.pref.color;
        ctx.fill();
        ctx.restore();
      }
    }

    return {
      verb: 'はがす',
      hint: 'ゆびで さわって ペリペリ はがそう',
      showScore: false,
      init(w, h) {
        width = w;
        height = h;
        reset();
      },
      resize(w, h) {
        computeLayout(w, h);
      },
      reset,
      destroy() {
        dragging = null;
      },
      onPointerDown,
      onPointerMove,
      onPointerUp,
      update,
      render
    };
  };
})();

// モード3：「にほんを のばす」
// 日本列島をゴムみたいにびよーんと引っ張って、離すとぼよよ〜んと戻る（マルチタッチ対応！）
window.StretchMode = (() => {
  return function createStretchMode(mapData, callbacks) {
    let width = 1, height = 1;
    let mapScale = 1, offsetX = 0, offsetY = 0;
    let nodes = [];
    let links = [];
    const grabs = new Map(); // pointerId -> { node, targetX, targetY }

    function buildLinks() {
      links = [];
      // 近い都道府県同士をゴムバネでつなぐ
      for (let i = 0; i < nodes.length; i++) {
        const dists = [];
        for (let j = 0; j < nodes.length; j++) {
          if (i === j) continue;
          const d = Math.hypot(
            nodes[i].pref.center.x - nodes[j].pref.center.x,
            nodes[i].pref.center.y - nodes[j].pref.center.y
          );
          dists.push({ j, d });
        }
        dists.sort((a, b) => a.d - b.d);
        const k = Math.min(3, dists.length);
        for (let m = 0; m < k; m++) {
          const j = dists[m].j;
          if (i < j && dists[m].d < 160) {
            links.push({ a: i, b: j, restRatio: dists[m].d });
          }
        }
      }
    }

    function computeLayout(w, h) {
      width = w;
      height = h;
      const b = mapData.bounds;
      const isMobile = w < 720;
      const padX = isMobile ? 10 : Math.min(48, w * 0.08);
      const padTop = isMobile ? 46 : 64;
      const padBottom = isMobile ? 20 : 104;
      const availW = Math.max(100, w - padX * 2);
      const availH = Math.max(100, h - padTop - padBottom);
      mapScale = Math.min(availW / b.width, availH / b.height);
      offsetX = (w - b.width * mapScale) * 0.5 - b.minX * mapScale;
      offsetY = padTop + (availH - b.height * mapScale) * 0.5 - b.minY * mapScale;

      for (const n of nodes) {
        n.homeX = n.pref.center.x * mapScale + offsetX;
        n.homeY = n.pref.center.y * mapScale + offsetY;
        if (n.x === undefined) {
          n.x = n.homeX;
          n.y = n.homeY;
        }
      }
    }

    function reset() {
      grabs.clear();
      nodes = mapData.prefectures.map((pref) => ({
        pref,
        homeX: 0,
        homeY: 0,
        x: undefined,
        y: undefined,
        vx: 0,
        vy: 0,
        angle: 0,
        stretchX: 1,
        stretchY: 1
      }));
      computeLayout(width, height);
      buildLinks();
      callbacks.showPrefName('');
    }

    function findNearestNode(px, py) {
      let best = null;
      let bestDist = 72;
      for (const n of nodes) {
        const d = Math.hypot(px - n.x, py - n.y);
        if (d < bestDist) {
          bestDist = d;
          best = n;
        }
      }
      return best;
    }

    function onPointerDown(e, x, y) {
      const hit = findNearestNode(x, y);
      if (!hit) return;
      grabs.set(e.pointerId, { node: hit, targetX: x, targetY: y });
      callbacks.showPrefName(hit.pref.name);
      callbacks.hideHint();
      window.SoundFX.stretchTick(0.2);
    }

    function onPointerMove(e, x, y) {
      const g = grabs.get(e.pointerId);
      if (!g) return;
      g.targetX = x;
      g.targetY = y;
      const dist = Math.hypot(x - g.node.homeX, y - g.node.homeY);
      if (dist > 25) {
        window.SoundFX.stretchTick(dist / 220);
      }
    }

    function onPointerUp(e) {
      const g = grabs.get(e.pointerId);
      if (!g) return;
      const dist = Math.hypot(g.node.x - g.node.homeX, g.node.y - g.node.homeY);
      grabs.delete(e.pointerId);
      if (dist > 24) {
        window.SoundFX.boing(dist / 240);
      }
    }

    function update() {
      const homeK = 0.045;
      const linkK = 0.11;
      const damping = 0.84;

      // 1. 元の位置への弱い復元バネ
      for (const n of nodes) {
        n.vx += (n.homeX - n.x) * homeK;
        n.vy += (n.homeY - n.y) * homeK;
      }

      // 2. 隣接する県同士のゴムひもバネ
      for (const l of links) {
        const a = nodes[l.a];
        const b = nodes[l.b];
        const rest = l.restRatio * mapScale;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy) || 0.001;
        const diff = (d - rest) / d;
        const fx = dx * diff * linkK;
        const fy = dy * diff * linkK;
        a.vx += fx;
        a.vy += fy;
        b.vx -= fx;
        b.vy -= fy;
      }

      // 3. 指でつかんでいる県を強く引っ張る
      const grabbedSet = new Set();
      for (const g of grabs.values()) {
        grabbedSet.add(g.node);
        g.node.vx = (g.targetX - g.node.x) * 0.45;
        g.node.vy = (g.targetY - g.node.y) * 0.45;
      }

      // 4. 積分＆ぷにぷに伸縮の計算
      for (const n of nodes) {
        if (!grabbedSet.has(n)) {
          n.vx *= damping;
          n.vy *= damping;
        }
        n.x += n.vx;
        n.y += n.vy;

        const dispX = n.x - n.homeX;
        const dispY = n.y - n.homeY;
        const disp = Math.hypot(dispX, dispY);
        const stretch = Math.min(0.45, disp / 380);
        n.angle = disp > 6 ? Math.atan2(dispY, dispX) : 0;
        n.stretchX = 1 + stretch;
        n.stretchY = 1 / (1 + stretch * 0.55);
      }
    }

    function render(ctx) {
      // 1. ゴムのつながりをうっすら可視化（引っ張ったときだけ見えて可愛い！）
      ctx.save();
      for (const l of links) {
        const a = nodes[l.a];
        const b = nodes[l.b];
        const rest = l.restRatio * mapScale;
        const d = Math.hypot(b.x - a.x, b.y - a.y);
        const extra = d - rest;
        if (extra > 12) {
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.strokeStyle = `rgba(232, 93, 74, ${Math.min(0.55, extra / 140)})`;
          ctx.lineWidth = Math.max(1.5, 5 - extra / 50);
          ctx.lineCap = 'round';
          ctx.stroke();
        }
      }
      ctx.restore();

      // 2. 元の日本列島のうっすら影
      ctx.save();
      ctx.fillStyle = 'rgba(180, 173, 158, 0.16)';
      for (const n of nodes) {
        ctx.save();
        ctx.translate(n.homeX, n.homeY);
        ctx.beginPath();
        for (const poly of n.pref.localPolygons) {
          for (let i = 0; i < poly.length; i++) {
            const px = poly[i].x * mapScale;
            const py = poly[i].y * mapScale;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
        }
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();

      // 3. びよーんと伸びる都道府県たち
      for (const n of nodes) {
        ctx.save();
        ctx.translate(n.x, n.y);
        // 引っ張り方向に沿ってぷにっと伸ばす
        ctx.rotate(n.angle);
        ctx.scale(n.stretchX, n.stretchY);
        ctx.rotate(-n.angle);

        ctx.beginPath();
        for (const poly of n.pref.localPolygons) {
          for (let i = 0; i < poly.length; i++) {
            const px = poly[i].x * mapScale;
            const py = poly[i].y * mapScale;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
        }
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.4;
        ctx.lineJoin = 'round';
        ctx.stroke();
        ctx.fillStyle = n.pref.color;
        ctx.fill();
        ctx.restore();
      }

      // 4. つかんでいる指の位置に小さなリング
      for (const g of grabs.values()) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(g.targetX, g.targetY, 18, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(232, 76, 61, 0.65)';
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.restore();
      }
    }

    return {
      verb: 'のばす',
      hint: 'ぐいーっと ひっぱって はなしてみよう！',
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
        grabs.clear();
      },
      onPointerDown,
      onPointerMove,
      onPointerUp,
      update,
      render
    };
  };
})();

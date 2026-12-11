// モード2：「にほんを つむ」
// 実際の形と大きさの比率のまま都道府県を上から落として積み上げる（Matter.js物理演算）
window.StackMode = (() => {
  return function createStackMode(mapData, callbacks) {
    const { Engine, World, Bodies, Body, Events, Vertices } = window.Matter;

    let width = 1, height = 1;
    let engine = null;
    let platform = null;
    let pieces = []; // { body, pref, scale, drawOffsetX, drawOffsetY }
    let deck = [];
    let currentPref = null;
    let aimX = 0;
    let isAiming = false;
    let aimPointerId = null;
    let dropCooldown = 0;
    let pieceScale = 0.7;
    let platformY = 0;
    let platformW = 240;

    function buildDeck() {
      const all = mapData.prefectures.slice();
      // Fisher-Yates シャッフル
      for (let i = all.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [all[i], all[j]] = [all[j], all[i]];
      }
      // 遊び始めてすぐ「北海道デカっ！」を体験できるよう、3〜5番目に北海道を仕込む
      const hokIdx = all.findIndex((p) => p.id === 1);
      if (hokIdx >= 0) {
        const [hok] = all.splice(hokIdx, 1);
        const targetPos = Math.min(all.length, 2 + Math.floor(Math.random() * 2));
        all.splice(targetPos, 0, hok);
      }
      return all;
    }

    function nextPref() {
      if (deck.length === 0) deck = buildDeck();
      currentPref = deck.shift();
      callbacks.showPrefName(currentPref.name);
    }

    function computeMetrics(w, h) {
      width = w;
      height = h;
      const bottomSafe = w >= 720 ? 115 : 44;
      platformY = h - bottomSafe - 24;
      platformW = Math.min(340, Math.max(190, w * 0.58));

      // 北海道の幅が画面幅の約46%（スマホでも大きく見やすく）になるようにスケーリング
      const hokkaido = mapData.prefectures.find((p) => p.id === 1) || mapData.prefectures[0];
      const maxDim = Math.max(hokkaido.bbox.width, hokkaido.bbox.height);
      const targetHokkaidoPx = w < 720
        ? Math.min(240, w * 0.48)
        : Math.min(260, Math.min(w, h) * 0.42);
      pieceScale = targetHokkaidoPx / Math.max(60, maxDim);
    }

    function setupWorld() {
      if (engine) {
        World.clear(engine.world, false);
        Engine.clear(engine);
      }
      engine = Engine.create({
        gravity: { x: 0, y: 1.05 },
        positionIterations: 8,
        velocityIterations: 6
      });

      platform = Bodies.rectangle(width * 0.5, platformY, platformW, 24, {
        isStatic: true,
        friction: 0.9,
        restitution: 0.15,
        chamfer: { radius: 8 }
      });
      World.add(engine.world, platform);

      // 衝突音（大きい県ほど低くドスン！）
      Events.on(engine, 'collisionStart', (ev) => {
        for (const pair of ev.pairs) {
          const speed = Math.hypot(
            pair.bodyA.velocity.x - pair.bodyB.velocity.x,
            pair.bodyA.velocity.y - pair.bodyB.velocity.y
          );
          if (speed < 1.2) continue;
          const pA = pair.bodyA._prefMeta;
          const pB = pair.bodyB._prefMeta;
          const meta = pA || pB;
          if (meta) {
            window.SoundFX.hit(meta.sizeNorm, Math.min(1, speed / 10));
          }
        }
      });

      pieces = [];
      deck = buildDeck();
      aimX = width * 0.5;
      isAiming = false;
      aimPointerId = null;
      dropCooldown = 0;
      nextPref();
      callbacks.setScore(0);
    }

    function dropCurrent() {
      if (!currentPref || dropCooldown > 0) return;

      const pref = currentPref;
      const dropY = 112;
      const s = pieceScale;

      // 物理ボディ用の凸包頂点（小さすぎる県は最小サイズを少し底上げして見やすく安定化）
      const minPx = width < 720 ? 30 : 26;
      const minScaleBoost = pref.bbox.width * s < minPx ? minPx / (pref.bbox.width * s) : 1;
      const effScale = s * Math.min(1.85, minScaleBoost);

      const verts = pref.localHull.map((pt) => ({
        x: pt.x * effScale,
        y: pt.y * effScale
      }));

      // 凸包の重心基準で Matter ボディを生成
      let body;
      try {
        body = Bodies.fromVertices(aimX, dropY, [verts], {
          friction: 0.85,
          frictionStatic: 1.0,
          restitution: 0.12,
          density: 0.002
        });
      } catch (err) {
        body = null;
      }

      if (!body) {
        const r = Math.max(12, (pref.bbox.width * effScale) * 0.4);
        body = Bodies.circle(aimX, dropY, r, {
          friction: 0.85,
          restitution: 0.15
        });
      }

      // Matter.js が内部で計算した重心と、localPolygons の原点(pref.center)の差分を補正
      const hullCentre = Vertices.centre(verts);
      const drawOffsetX = -(pref.hullOffset.x * effScale + hullCentre.x);
      const drawOffsetY = -(pref.hullOffset.y * effScale + hullCentre.y);

      body._prefMeta = pref;
      Body.setAngle(body, (Math.random() - 0.5) * 0.18);
      World.add(engine.world, body);

      pieces.push({
        body,
        pref,
        scale: effScale,
        drawOffsetX,
        drawOffsetY
      });

      window.SoundFX.drop(pref.sizeNorm);
      callbacks.hideHint();
      dropCooldown = 18; // 約0.3秒の連打防止
      nextPref();
    }

    function clampAim(x) {
      const margin = 44;
      return Math.max(margin, Math.min(width - margin, x));
    }

    function onPointerDown(e, x) {
      if (aimPointerId !== null) return;
      aimPointerId = e.pointerId;
      isAiming = true;
      aimX = clampAim(x);
    }

    function onPointerMove(e, x) {
      if (!isAiming || aimPointerId !== e.pointerId) return;
      aimX = clampAim(x);
    }

    function onPointerUp(e) {
      if (!isAiming || aimPointerId !== e.pointerId) return;
      isAiming = false;
      aimPointerId = null;
      dropCurrent();
    }

    function update() {
      if (!engine) return;
      if (dropCooldown > 0) dropCooldown--;
      Engine.update(engine, 1000 / 60);

      // 画面外に落ちた県を掃除してスコア更新
      const fallLimit = height + 160;
      let changed = false;
      for (let i = pieces.length - 1; i >= 0; i--) {
        if (pieces[i].body.position.y > fallLimit) {
          World.remove(engine.world, pieces[i].body);
          pieces.splice(i, 1);
          changed = true;
        }
      }
      if (changed || dropCooldown === 17) {
        callbacks.setScore(pieces.length);
      }
    }

    function drawPrefPolygons(ctx, pref, scale, ox, oy) {
      ctx.beginPath();
      for (const poly of pref.localPolygons) {
        for (let i = 0; i < poly.length; i++) {
          const px = poly[i].x * scale + ox;
          const py = poly[i].y * scale + oy;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
      }
    }

    function render(ctx) {
      // 1. ガイドの縦点線 & 待機中の都道府県
      if (currentPref) {
        const dropY = 112;
        const s = pieceScale;
        const minPx = width < 720 ? 30 : 26;
        const minScaleBoost = currentPref.bbox.width * s < minPx ? minPx / (currentPref.bbox.width * s) : 1;
        const effScale = s * Math.min(1.85, minScaleBoost);

        ctx.save();
        ctx.setLineDash([5, 6]);
        ctx.strokeStyle = 'rgba(34, 34, 34, 0.16)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(aimX, dropY + 10);
        ctx.lineTo(aimX, platformY - 12);
        ctx.stroke();
        ctx.restore();

        // ぷかぷか浮いている演出
        const bob = Math.sin(performance.now() * 0.005) * 4;
        ctx.save();
        ctx.translate(aimX, dropY + bob);
        ctx.globalAlpha = dropCooldown > 0 ? 0.35 : 0.92;
        ctx.shadowColor = 'rgba(34, 34, 34, 0.15)';
        ctx.shadowBlur = 10;
        ctx.shadowOffsetY = 6;
        drawPrefPolygons(ctx, currentPref, effScale, 0, 0);
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.4;
        ctx.lineJoin = 'round';
        ctx.stroke();
        ctx.shadowColor = 'transparent';
        ctx.fillStyle = currentPref.color;
        ctx.fill();
        ctx.restore();
      }

      // 2. 土台（にほんのだい）
      ctx.save();
      const px = width * 0.5 - platformW * 0.5;
      const py = platformY - 12;
      ctx.fillStyle = '#222222';
      roundRect(ctx, px, py, platformW, 24, 12);
      ctx.fill();

      // 土台の小さな脚
      ctx.fillStyle = '#c8c1b3';
      roundRect(ctx, width * 0.5 - 16, py + 24, 32, 16, 6);
      ctx.fill();
      ctx.restore();

      // 3. 積み上がった都道府県たち
      for (const p of pieces) {
        ctx.save();
        ctx.translate(p.body.position.x, p.body.position.y);
        ctx.rotate(p.body.angle);
        drawPrefPolygons(ctx, p.pref, p.scale, p.drawOffsetX, p.drawOffsetY);
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.8;
        ctx.lineJoin = 'round';
        ctx.stroke();
        ctx.fillStyle = p.pref.color;
        ctx.fill();
        ctx.restore();
      }
    }

    function roundRect(ctx, x, y, w, h, r) {
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.lineTo(x + w - r, y);
      ctx.quadraticCurveTo(x + w, y, x + w, y + r);
      ctx.lineTo(x + w, y + h - r);
      ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
      ctx.lineTo(x + r, y + h);
      ctx.quadraticCurveTo(x, y + h, x, y + h - r);
      ctx.lineTo(x, y + r);
      ctx.quadraticCurveTo(x, y, x + r, y);
      ctx.closePath();
    }

    return {
      verb: 'つむ',
      hint: 'よこに うごかして はなすと おちるよ',
      showScore: true,
      init(w, h) {
        computeMetrics(w, h);
        setupWorld();
      },
      resize(w, h) {
        computeMetrics(w, h);
        if (platform) {
          Body.setPosition(platform, { x: width * 0.5, y: platformY });
        }
        aimX = clampAim(aimX);
      },
      reset() {
        setupWorld();
      },
      destroy() {
        if (engine) {
          World.clear(engine.world, false);
          Engine.clear(engine);
          engine = null;
        }
      },
      onPointerDown,
      onPointerMove,
      onPointerUp,
      update,
      render
    };
  };
})();

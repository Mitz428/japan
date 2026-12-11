// 47都道府県の地図データ読み込み・正規化・凸包計算
window.MapData = (() => {
  // 地方ごとの和モダン＆ポップなカラーパレット
  const REGION_COLORS = {
    hokkaido: '#2A7B88',
    tohoku: '#4B86B4',
    kanto: '#E85D4A',
    chubu: '#E6A82E',
    kinki: '#5A67A8',
    chugoku: '#5BA36B',
    shikoku: '#E8873C',
    kyushu: '#D95B82'
  };

  // JISコード (1〜47) のひらがな名と地方
  const PREF_META = {
    1:  { hira: 'ほっかいどう', region: 'hokkaido' },
    2:  { hira: 'あおもり', region: 'tohoku' },
    3:  { hira: 'いわて', region: 'tohoku' },
    4:  { hira: 'みやぎ', region: 'tohoku' },
    5:  { hira: 'あきた', region: 'tohoku' },
    6:  { hira: 'やまがた', region: 'tohoku' },
    7:  { hira: 'ふくしま', region: 'tohoku' },
    8:  { hira: 'いばらき', region: 'kanto' },
    9:  { hira: 'とちぎ', region: 'kanto' },
    10: { hira: 'ぐんま', region: 'kanto' },
    11: { hira: 'さいたま', region: 'kanto' },
    12: { hira: 'ちば', region: 'kanto' },
    13: { hira: 'とうきょう', region: 'kanto' },
    14: { hira: 'かながわ', region: 'kanto' },
    15: { hira: 'にいがた', region: 'chubu' },
    16: { hira: 'とやま', region: 'chubu' },
    17: { hira: 'いしかわ', region: 'chubu' },
    18: { hira: 'ふくい', region: 'chubu' },
    19: { hira: 'やまなし', region: 'chubu' },
    20: { hira: 'ながの', region: 'chubu' },
    21: { hira: 'ぎふ', region: 'chubu' },
    22: { hira: 'しずおか', region: 'chubu' },
    23: { hira: 'あいち', region: 'chubu' },
    24: { hira: 'みえ', region: 'kinki' },
    25: { hira: 'しが', region: 'kinki' },
    26: { hira: 'きょうと', region: 'kinki' },
    27: { hira: 'おおさか', region: 'kinki' },
    28: { hira: 'ひょうご', region: 'kinki' },
    29: { hira: 'なら', region: 'kinki' },
    30: { hira: 'わかやま', region: 'kinki' },
    31: { hira: 'とっとり', region: 'chugoku' },
    32: { hira: 'しまね', region: 'chugoku' },
    33: { hira: 'おかやま', region: 'chugoku' },
    34: { hira: 'ひろしま', region: 'chugoku' },
    35: { hira: 'やまぐち', region: 'chugoku' },
    36: { hira: 'とくしま', region: 'shikoku' },
    37: { hira: 'かがわ', region: 'shikoku' },
    38: { hira: 'えひめ', region: 'shikoku' },
    39: { hira: 'こうち', region: 'shikoku' },
    40: { hira: 'ふくおか', region: 'kyushu' },
    41: { hira: 'さが', region: 'kyushu' },
    42: { hira: 'ながさき', region: 'kyushu' },
    43: { hira: 'くまもと', region: 'kyushu' },
    44: { hira: 'おおいた', region: 'kyushu' },
    45: { hira: 'みやざき', region: 'kyushu' },
    46: { hira: 'かごしま', region: 'kyushu' },
    47: { hira: 'おきなわ', region: 'kyushu' }
  };

  // 少しだけ明度に変化をつけて隣接する県を見分けやすくする
  function shadeHex(hex, percent) {
    const num = parseInt(hex.slice(1), 16);
    const r = Math.min(255, Math.max(0, ((num >> 16) & 0xff) + Math.round(2.55 * percent)));
    const g = Math.min(255, Math.max(0, ((num >> 8) & 0xff) + Math.round(2.55 * percent)));
    const b = Math.min(255, Math.max(0, (num & 0xff) + Math.round(2.55 * percent)));
    return `rgb(${r}, ${g}, ${b})`;
  }

  function polygonArea(pts) {
    let a = 0;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      a += (pts[j].x + pts[i].x) * (pts[j].y - pts[i].y);
    }
    return Math.abs(a) * 0.5;
  }

  function polygonCentroid(pts) {
    let x = 0, y = 0, area2 = 0;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const f = pts[j].x * pts[i].y - pts[i].x * pts[j].y;
      x += (pts[j].x + pts[i].x) * f;
      y += (pts[j].y + pts[i].y) * f;
      area2 += f;
    }
    if (Math.abs(area2) < 1e-6) {
      let sx = 0, sy = 0;
      for (const p of pts) { sx += p.x; sy += p.y; }
      return { x: sx / pts.length, y: sy / pts.length };
    }
    return { x: x / (3 * area2), y: y / (3 * area2) };
  }

  // Monotone Chain 凸包
  function convexHull(points) {
    if (points.length <= 3) return points.slice();
    const pts = points.slice().sort((a, b) => (a.x === b.x ? a.y - b.y : a.x - b.x));
    const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
    const lower = [];
    for (const p of pts) {
      while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) {
        lower.pop();
      }
      lower.push(p);
    }
    const upper = [];
    for (let i = pts.length - 1; i >= 0; i--) {
      const p = pts[i];
      while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) {
        upper.pop();
      }
      upper.push(p);
    }
    lower.pop();
    upper.pop();
    return lower.concat(upper);
  }

  // 凸包の頂点数が多すぎる場合は等間隔に間引いて物理演算を安定化
  function simplifyHull(hull, maxVerts = 14) {
    if (hull.length <= maxVerts) return hull;
    const step = hull.length / maxVerts;
    const res = [];
    for (let i = 0; i < maxVerts; i++) {
      res.push(hull[Math.floor(i * step)]);
    }
    return res;
  }

  // 簡易投影（緯度36度基準の正距円筒図法）
  const COS_LAT = Math.cos((36 * Math.PI) / 180);
  function project(lon, lat) {
    return {
      x: lon * COS_LAT,
      y: -lat
    };
  }

  const GEOJSON_URLS = [
    'https://cdn.jsdelivr.net/gh/dataofjapan/land@master/japan.geojson',
    'https://raw.githubusercontent.com/dataofjapan/land/master/japan.geojson'
  ];

  async function fetchGeoJSON() {
    for (const url of GEOJSON_URLS) {
      try {
        const res = await fetch(url);
        if (res.ok) return await res.json();
      } catch (e) {
        console.warn('Map fetch failed:', url, e);
      }
    }
    return null;
  }

  // オフライン時のフォールバック（主要エリアの簡易形状）
  function buildFallbackData() {
    const shapes = [
      { id: 1, pts: [[560, 80], [720, 60], [790, 170], [660, 230], [540, 220], [510, 150]] },
      { id: 2, pts: [[510, 250], [590, 245], [585, 315], [505, 310]] },
      { id: 13, pts: [[470, 510], [530, 510], [530, 540], [470, 540]] },
      { id: 20, pts: [[400, 440], [465, 440], [455, 555], [395, 545]] },
      { id: 27, pts: [[305, 540], [345, 540], [340, 595], [300, 590]] },
      { id: 34, pts: [[195, 555], [270, 555], [265, 610], [190, 605]] },
      { id: 37, pts: [[245, 625], [295, 625], [290, 650], [245, 650]] },
      { id: 40, pts: [[110, 620], [170, 620], [165, 675], [105, 670]] },
      { id: 46, pts: [[110, 710], [175, 710], [165, 790], [100, 780]] },
      { id: 47, pts: [[120, 390], [185, 355], [195, 385], [130, 420]] }
    ];
    return shapes.map((s) => {
      const meta = PREF_META[s.id];
      const poly = s.pts.map(([x, y]) => ({ x, y }));
      return finalizePref(s.id, meta, [poly]);
    });
  }

  function finalizePref(id, meta, rawPolygons) {
    // 面積順にソートして最大ポリゴンを特定
    const withArea = rawPolygons
      .filter((p) => p.length >= 3)
      .map((p) => ({ pts: p, area: polygonArea(p) }))
      .sort((a, b) => b.area - a.area);

    const mainPoly = withArea[0].pts;
    const totalArea = withArea.reduce((acc, p) => acc + p.area, 0);
    // 描画用に極小離島を間引く（ただし最大ポリゴンは必ず含める）
    const polygons = withArea
      .filter((p, idx) => idx === 0 || p.area > withArea[0].area * 0.025)
      .map((p) => p.pts);

    const center = polygonCentroid(mainPoly);
    const hull = simplifyHull(convexHull(mainPoly), 14);
    const hullCenter = polygonCentroid(hull);

    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const poly of polygons) {
      for (const pt of poly) {
        if (pt.x < minX) minX = pt.x;
        if (pt.y < minY) minY = pt.y;
        if (pt.x > maxX) maxX = pt.x;
        if (pt.y > maxY) maxY = pt.y;
      }
    }

    // ローカル座標（center 原点）も事前計算
    const localPolygons = polygons.map((poly) =>
      poly.map((pt) => ({ x: pt.x - center.x, y: pt.y - center.y }))
    );
    const localHull = hull.map((pt) => ({ x: pt.x - hullCenter.x, y: pt.y - hullCenter.y }));

    const baseHex = REGION_COLORS[meta.region] || '#4B86B4';
    const shade = ((id * 7) % 5 - 2) * 7; // -14〜+14%

    return {
      id,
      name: meta.hira,
      region: meta.region,
      color: shadeHex(baseHex, shade),
      polygons,
      localPolygons,
      mainPoly,
      hull,
      localHull,
      hullOffset: { x: hullCenter.x - center.x, y: hullCenter.y - center.y },
      center,
      area: totalArea,
      bbox: { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY },
      sizeNorm: 0.5
    };
  }

  async function load() {
    const geo = await fetchGeoJSON();
    if (!geo || !geo.features) {
      const fb = buildFallbackData();
      normalizeSizes(fb);
      return { prefectures: fb, bounds: computeBounds(fb), isFallback: true };
    }

    // 1. 全ポリゴンを投影し、本土（id 1〜46）のバウンディングボックスを算出
    const rawItems = [];
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;

    for (const f of geo.features) {
      const id = Number(f.properties.id);
      const meta = PREF_META[id];
      if (!meta || !f.geometry) continue;

      const polys = [];
      const coords = f.geometry.coordinates;
      if (f.geometry.type === 'Polygon') {
        polys.push(coords[0].map(([lon, lat]) => project(lon, lat)));
      } else if (f.geometry.type === 'MultiPolygon') {
        for (const poly of coords) {
          // 遠く離れた離島を除外して日本列島本体を画面いっぱいに大きく表示する
          const ring = poly[0];
          const lon = ring[0][0];
          const lat = ring[0][1];
          if (id === 1 && lon > 146.0) continue; // 北海道の東端離島
          if (id === 13 && lat < 33.5) continue; // 小笠原諸島など
          if (id === 46 && lat < 29.0) continue; // 鹿児島の遠方離島
          if (id === 47 && (lon < 127.2 || lat < 25.8)) continue; // 先島諸島（本島を見やすく）
          polys.push(ring.map(([lo, la]) => project(lo, la)));
        }
      }
      if (!polys.length) continue;

      rawItems.push({ id, meta, polys });

      if (id !== 47) {
        for (const p of polys) {
          for (const pt of p) {
            if (pt.x < minX) minX = pt.x;
            if (pt.y < minY) minY = pt.y;
            if (pt.x > maxX) maxX = pt.x;
            if (pt.y > maxY) maxY = pt.y;
          }
        }
      }
    }

    // 2. 基準サイズ (高さ 800px 相当) にスケーリング
    const mapW = maxX - minX;
    const mapH = maxY - minY;
    const scale = 760 / Math.max(mapW, mapH);

    // 沖縄(47)を日本海側の余白（全体の横幅を広げない位置）へ平行移動（縮尺は維持！）
    const okinawaTargetX = minX + mapW * 0.22;
    const okinawaTargetY = minY + mapH * 0.40;

    const prefectures = [];
    for (const item of rawItems) {
      let shiftX = 0, shiftY = 0;
      if (item.id === 47) {
        // 沖縄本島（最大ポリゴン）の中心をターゲットへ寄せる
        let best = item.polys[0];
        let bestA = 0;
        for (const p of item.polys) {
          const a = polygonArea(p);
          if (a > bestA) { bestA = a; best = p; }
        }
        const oc = polygonCentroid(best);
        shiftX = okinawaTargetX - oc.x;
        shiftY = okinawaTargetY - oc.y;
      }

      const scaledPolys = item.polys.map((poly) =>
        poly.map((pt) => ({
          x: (pt.x + shiftX - minX) * scale,
          y: (pt.y + shiftY - minY) * scale
        }))
      );
      prefectures.push(finalizePref(item.id, item.meta, scaledPolys));
    }

    normalizeSizes(prefectures);
    return {
      prefectures,
      bounds: computeBounds(prefectures),
      isFallback: false
    };
  }

  function normalizeSizes(prefectures) {
    let minA = Infinity, maxA = -Infinity;
    for (const p of prefectures) {
      if (p.area < minA) minA = p.area;
      if (p.area > maxA) maxA = p.area;
    }
    for (const p of prefectures) {
      p.sizeNorm = maxA > minA ? (p.area - minA) / (maxA - minA) : 0.5;
    }
  }

  function computeBounds(prefectures) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const p of prefectures) {
      if (p.bbox.minX < minX) minX = p.bbox.minX;
      if (p.bbox.minY < minY) minY = p.bbox.minY;
      if (p.bbox.maxX > maxX) maxX = p.bbox.maxX;
      if (p.bbox.maxY > maxY) maxY = p.bbox.maxY;
    }
    return { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY };
  }

  // 点が多角形の内側にあるか (Ray Casting)
  function pointInPolygon(px, py, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i].x, yi = poly[i].y;
      const xj = poly[j].x, yj = poly[j].y;
      const intersect = ((yi > py) !== (yj > py)) &&
        (px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-9) + xi);
      if (intersect) inside = !inside;
    }
    return inside;
  }

  return { load, pointInPolygon };
})();

// Web Audio API を使った軽量な効果音エンジン（外部音声ファイル不要）
window.SoundFX = (() => {
  let ctx = null;
  let enabled = true;
  let lastStretchSound = 0;

  function ensureCtx() {
    if (!enabled) return null;
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      ctx = new AudioCtx();
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function unlock() {
    ensureCtx();
  }

  function setEnabled(val) {
    enabled = !!val;
    if (enabled) ensureCtx();
  }

  function isEnabled() {
    return enabled;
  }

  // シールを「ペリッ」とはがす音
  function peel() {
    const c = ensureCtx();
    if (!c) return;
    const now = c.currentTime;

    // 短いフィルタードノイズ
    const dur = 0.09;
    const buf = c.createBuffer(1, Math.floor(c.sampleRate * dur), c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
    }
    const noise = c.createBufferSource();
    noise.buffer = buf;

    const filter = c.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1400, now);
    filter.frequency.exponentialRampToValueAtTime(3200, now + dur);
    filter.Q.value = 1.8;

    const gain = c.createGain();
    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    noise.connect(filter).connect(gain).connect(c.destination);
    noise.start(now);

    // ちょこっと可愛いポップ音
    const osc = c.createOscillator();
    const og = c.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(380, now);
    osc.frequency.exponentialRampToValueAtTime(660, now + 0.07);
    og.gain.setValueAtTime(0.14, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.connect(og).connect(c.destination);
    osc.start(now);
    osc.stop(now + 0.085);
  }

  // ペタッと貼る「ポコッ」
  function stick() {
    const c = ensureCtx();
    if (!c) return;
    const now = c.currentTime;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(280, now);
    osc.frequency.exponentialRampToValueAtTime(160, now + 0.07);
    gain.gain.setValueAtTime(0.2, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.connect(gain).connect(c.destination);
    osc.start(now);
    osc.stop(now + 0.085);
  }

  // 落とすときの「ひゅっ」
  function drop(sizeNorm = 0.5) {
    const c = ensureCtx();
    if (!c) return;
    const now = c.currentTime;
    const osc = c.createOscillator();
    const gain = c.createGain();
    const startFreq = 620 - sizeNorm * 280;
    osc.type = 'sine';
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(startFreq * 0.48, now + 0.12);
    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    osc.connect(gain).connect(c.destination);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  // ぶつかった音（大きい県ほど低いドスン！小さい県ほど高いピコン！）
  function hit(sizeNorm = 0.5, intensity = 0.7) {
    const c = ensureCtx();
    if (!c) return;
    const now = c.currentTime;
    const vol = Math.min(0.28, Math.max(0.03, intensity * 0.22));
    const baseFreq = 560 - Math.pow(sizeNorm, 0.65) * 440; // 香川≈540Hz, 北海道≈120Hz

    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = sizeNorm > 0.55 ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(baseFreq * 1.15, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(55, baseFreq * 0.55), now + 0.11);

    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    osc.connect(gain).connect(c.destination);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  // のばしている最中のゴム音
  function stretchTick(amount = 0.3) {
    const c = ensureCtx();
    if (!c) return;
    const nowMs = performance.now();
    if (nowMs - lastStretchSound < 95) return;
    lastStretchSound = nowMs;

    const now = c.currentTime;
    const osc = c.createOscillator();
    const gain = c.createGain();
    const freq = 220 + Math.min(1.5, amount) * 340;
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.08, now + 0.045);
    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    osc.connect(gain).connect(c.destination);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  // 離したときの「ぼよよ〜ん！」
  function boing(amount = 0.6) {
    const c = ensureCtx();
    if (!c) return;
    const now = c.currentTime;
    const dur = 0.38 + Math.min(0.25, amount * 0.2);

    const osc = c.createOscillator();
    const lfo = c.createOscillator();
    const lfoGain = c.createGain();
    const gain = c.createGain();

    const base = 180 + Math.min(1, amount) * 140;
    osc.type = 'sine';
    osc.frequency.setValueAtTime(base * 1.6, now);
    osc.frequency.exponentialRampToValueAtTime(base * 0.85, now + dur);

    lfo.frequency.value = 18;
    lfoGain.gain.setValueAtTime(45, now);
    lfoGain.gain.exponentialRampToValueAtTime(3, now + dur);
    lfo.connect(lfoGain).connect(osc.frequency);

    gain.gain.setValueAtTime(0.2, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    osc.connect(gain).connect(c.destination);
    osc.start(now);
    lfo.start(now);
    osc.stop(now + dur + 0.02);
    lfo.stop(now + dur + 0.02);
  }

  // モード切替・リセットの「ぽんっ」
  function switchMode() {
    const c = ensureCtx();
    if (!c) return;
    const now = c.currentTime;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(640, now + 0.08);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(gain).connect(c.destination);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  // シャッター音
  function shutter() {
    const c = ensureCtx();
    if (!c) return;
    const now = c.currentTime;
    [0, 0.06].forEach((offset, idx) => {
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(idx === 0 ? 900 : 1200, now + offset);
      osc.frequency.exponentialRampToValueAtTime(300, now + offset + 0.04);
      g.gain.setValueAtTime(0.16, now + offset);
      g.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.045);
      osc.connect(g).connect(c.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.05);
    });
  }

  // ならびかえの「パラララッ♪」
  function shuffle() {
    const c = ensureCtx();
    if (!c) return;
    const now = c.currentTime;
    const notes = [330, 392, 440, 523, 587, 659];
    notes.forEach((freq, i) => {
      const osc = c.createOscillator();
      const g = c.createGain();
      const t = now + i * 0.032;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.08, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
      osc.connect(g).connect(c.destination);
      osc.start(t);
      osc.stop(t + 0.095);
    });
  }

  // タップしたときの「ポンッ」（大きさで音程が変わる）
  function pop(sizeNorm = 0.5) {
    const c = ensureCtx();
    if (!c) return;
    const now = c.currentTime;
    const osc = c.createOscillator();
    const g = c.createGain();
    const freq = 620 - Math.pow(sizeNorm, 0.65) * 380;
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq * 0.85, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.25, now + 0.08);
    g.gain.setValueAtTime(0.16, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(g).connect(c.destination);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  return {
    unlock,
    setEnabled,
    isEnabled,
    peel,
    stick,
    drop,
    hit,
    stretchTick,
    boing,
    switchMode,
    shutter,
    shuffle,
    pop
  };
})();

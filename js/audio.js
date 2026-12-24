'use strict';
// audio.js — All sound: brush noise, UI clicks and room ambience, synthesized with Web Audio (no sound files).

// ================== audio (all synthesized, no files) ==================
const AU = { ctx: null };
function audioInit() {
  if (AU.ctx) {
    if (AU.ctx.state !== 'running') AU.ctx.resume();
    return;
  }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  const ctx = (AU.ctx = new AC());
  AU.master = ctx.createGain();
  AU.master.connect(ctx.destination);
  AU.sfx = ctx.createGain();
  AU.sfx.gain.value = S.set.sfx;
  AU.sfx.connect(AU.master);
  AU.amb = ctx.createGain();
  AU.amb.gain.value = S.set.amb;
  AU.amb.connect(AU.master);
  const len = ctx.sampleRate * 2;
  AU.white = ctx.createBuffer(1, len, ctx.sampleRate);
  {
    const d = AU.white.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  }
  AU.brown = ctx.createBuffer(1, len, ctx.sampleRate);
  {
    const d = AU.brown.getChannelData(0);
    let l = 0;
    for (let i = 0; i < len; i++) {
      l = (l + 0.02 * (Math.random() * 2 - 1)) / 1.02;
      d[i] = l * 3.5;
    }
  }
  AU.bSrc = noiseSrc(AU.white);
  AU.bF = ctx.createBiquadFilter();
  AU.bF2 = ctx.createBiquadFilter();
  AU.bG = ctx.createGain();
  AU.bG.gain.value = 0;
  AU.bSrc.connect(AU.bF).connect(AU.bF2).connect(AU.bG).connect(AU.sfx);
  AU.bSrc.start();
  setAmbience(S.room);
}
function noiseSrc(buf) {
  const s = AU.ctx.createBufferSource();
  s.buffer = buf;
  s.loop = true;
  return s;
}
const BRUSH_SND = {
  round: ['bandpass', 1900, 0.9, 'lowpass', 6000, 0.2],
  flat: ['bandpass', 1500, 0.8, 'lowpass', 5000, 0.24],
  bristle: ['bandpass', 2600, 0.7, 'highpass', 800, 0.28],
  watercolor: ['lowpass', 900, 0.7, 'lowpass', 1200, 0.18],
  ink: ['bandpass', 4200, 1.5, 'highpass', 1500, 0.1],
  pencil: ['bandpass', 5200, 1.8, 'highpass', 2500, 0.18],
  charcoal: ['bandpass', 3300, 1.1, 'highpass', 1200, 0.32],
  spray: ['highpass', 3500, 0.7, 'lowpass', 12000, 0.3],
  blend: ['lowpass', 600, 0.8, 'lowpass', 900, 0.18],
  eraser: ['bandpass', 1100, 2.2, 'lowpass', 3000, 0.22],
  clay: ['lowpass', 380, 1.2, 'lowpass', 600, 0.4],
  blow: ['bandpass', 700, 0.8, 'lowpass', 1500, 0.25],
  jacks: ['bandpass', 3200, 3, 'highpass', 1500, 0.12],
  powder: ['highpass', 3000, 0.8, 'lowpass', 9000, 0.14],
  gas: ['lowpass', 900, 1.2, 'lowpass', 1500, 0.16],
  ember: ['bandpass', 2600, 1.4, 'highpass', 1000, 0.16],
  finger: ['lowpass', 700, 0.8, 'lowpass', 1000, 0.16],
  stump: ['bandpass', 1500, 1.2, 'lowpass', 3000, 0.12],
  chamois: ['lowpass', 500, 0.7, 'lowpass', 800, 0.2],
  kneaded: ['bandpass', 900, 1.8, 'lowpass', 2500, 0.15],
};
let curSnd = '';
function brushSound(type, level) {
  if (!AU.ctx) return;
  const t = AU.ctx.currentTime;
  if (type && type !== curSnd) {
    const p = BRUSH_SND[type];
    AU.bF.type = p[0];
    AU.bF.frequency.setValueAtTime(p[1], t);
    AU.bF.Q.value = p[2];
    AU.bF2.type = p[3];
    AU.bF2.frequency.setValueAtTime(p[4], t);
    curSnd = type;
  }
  let g = type ? BRUSH_SND[type][5] * clamp(level) : 0;
  if (type === 'charcoal' || type === 'pencil' || type === 'bristle') g *= 0.55 + Math.random() * 0.9;
  AU.bG.gain.setTargetAtTime(g, t, 0.03);
}
function blip(f, dur = 0.05, type = 'sine', vol = 0.14, to, dest) {
  if (!AU.ctx) return;
  const t = AU.ctx.currentTime,
    o = AU.ctx.createOscillator(),
    g = AU.ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(dest || AU.sfx);
  o.start(t);
  o.stop(t + dur + 0.03);
}
function noiseBurst(dur, ft, freq, vol, q = 1, dest) {
  if (!AU.ctx) return;
  const t = AU.ctx.currentTime,
    s = AU.ctx.createBufferSource(),
    f = AU.ctx.createBiquadFilter(),
    g = AU.ctx.createGain();
  s.buffer = AU.white;
  f.type = ft;
  f.frequency.value = freq;
  f.Q.value = q;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f)
    .connect(g)
    .connect(dest || AU.sfx);
  s.start(t, Math.random() * 1.5);
  s.stop(t + dur + 0.03);
}
const SFX = {
  click: () => blip(1050, 0.04, 'sine', 0.1),
  toggle: () => {
    blip(700, 0.04, 'sine', 0.1);
    setTimeout(() => blip(1050, 0.05, 'sine', 0.1), 50);
  },
  undo: () => blip(620, 0.12, 'triangle', 0.12, 300),
  redo: () => blip(300, 0.12, 'triangle', 0.12, 620),
  shutter: () => {
    noiseBurst(0.05, 'highpass', 2000, 0.45);
    setTimeout(() => noiseBurst(0.08, 'bandpass', 1200, 0.35), 75);
  },
  save: () => [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => blip(f, 0.2, 'sine', 0.1), i * 85)),
  rattle: () => {
    for (let i = 0; i < 6; i++) setTimeout(() => noiseBurst(0.03, 'bandpass', 3200, 0.28, 4), i * 80);
  },
  thud: () => {
    blip(110, 0.2, 'sine', 0.35, 55);
    noiseBurst(0.14, 'lowpass', 300, 0.3);
  },
  tap: () => noiseBurst(0.04, 'lowpass', 900, 0.16),
  paper: () => {
    noiseBurst(0.18, 'bandpass', 2500, 0.12, 0.6);
    setTimeout(() => noiseBurst(0.12, 'bandpass', 3500, 0.08, 0.6), 90);
  },
  squish: () => noiseBurst(0.15, 'lowpass', 350, 0.35, 2),
  error: () => blip(220, 0.15, 'square', 0.06),
};
let ambNodes = [],
  ambTimers = [];
function chirp(vol) {
  if (!AU.ctx) return;
  const n = 2 + Math.floor(Math.random() * 3),
    base = 2600 + Math.random() * 1600;
  for (let i = 0; i < n; i++)
    setTimeout(
      () => {
        const t = AU.ctx.currentTime,
          o = AU.ctx.createOscillator(),
          g = AU.ctx.createGain();
        o.frequency.setValueAtTime(base, t);
        o.frequency.exponentialRampToValueAtTime(base * 1.35, t + 0.05);
        o.frequency.exponentialRampToValueAtTime(base * 0.9, t + 0.11);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
        o.connect(g).connect(AU.amb);
        o.start(t);
        o.stop(t + 0.14);
      },
      i * (110 + Math.random() * 60),
    );
}
function carPass(vol) {
  if (!AU.ctx) return;
  const t = AU.ctx.currentTime,
    s = noiseSrc(AU.brown),
    f = AU.ctx.createBiquadFilter(),
    g = AU.ctx.createGain();
  f.type = 'lowpass';
  f.frequency.setValueAtTime(300, t);
  f.frequency.linearRampToValueAtTime(900, t + 1.4);
  f.frequency.linearRampToValueAtTime(300, t + 3);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 1.4);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 3);
  s.connect(f).connect(g).connect(AU.amb);
  s.start(t);
  s.stop(t + 3.1);
}
function gull(vol) {
  if (!AU.ctx) return;
  for (let k = 0; k < 2; k++)
    setTimeout(() => {
      const t = AU.ctx.currentTime,
        o = AU.ctx.createOscillator(),
        g = AU.ctx.createGain(),
        v = AU.ctx.createOscillator(),
        vg = AU.ctx.createGain();
      o.type = 'triangle';
      o.frequency.setValueAtTime(1500, t);
      o.frequency.exponentialRampToValueAtTime(2100, t + 0.08);
      o.frequency.exponentialRampToValueAtTime(1100, t + 0.45);
      v.frequency.value = 28;
      vg.gain.value = 60;
      v.connect(vg).connect(o.frequency);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
      o.connect(g).connect(AU.amb);
      o.start(t);
      v.start(t);
      o.stop(t + 0.55);
      v.stop(t + 0.55);
    }, k * 520);
}
function chime(vol) {
  if (!AU.ctx) return;
  const f = [880, 988, 1175, 1319, 1568, 1760][Math.floor(Math.random() * 6)],
    t = AU.ctx.currentTime;
  for (const [m, v] of [
    [1, vol],
    [2.76, vol * 0.3],
    [5.4, vol * 0.12],
  ]) {
    const o = AU.ctx.createOscillator(),
      g = AU.ctx.createGain();
    o.frequency.value = f * m;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(v, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 2.6);
    o.connect(g).connect(AU.amb);
    o.start(t);
    o.stop(t + 2.7);
  }
}
function bubble(vol) {
  if (!AU.ctx) return;
  const t = AU.ctx.currentTime,
    o = AU.ctx.createOscillator(),
    g = AU.ctx.createGain(),
    f = 300 + Math.random() * 500;
  o.frequency.setValueAtTime(f, t);
  o.frequency.exponentialRampToValueAtTime(f * 3, t + 0.07);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
  o.connect(g).connect(AU.amb);
  o.start(t);
  o.stop(t + 0.1);
}
function bell(vol) {
  if (!AU.ctx) return;
  const f = [392, 330, 523][Math.floor(Math.random() * 3)],
    t = AU.ctx.currentTime;
  for (const [m, v] of [
    [1, vol],
    [2.4, vol * 0.4],
    [3.9, vol * 0.2],
  ]) {
    const o = AU.ctx.createOscillator(),
      g = AU.ctx.createGain();
    o.frequency.value = f * m;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(v, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 3.5);
    o.connect(g).connect(AU.amb);
    o.start(t);
    o.stop(t + 3.6);
  }
}
function coo(vol) {
  if (!AU.ctx) return;
  for (let k = 0; k < 2; k++)
    setTimeout(() => {
      const t = AU.ctx.currentTime,
        o = AU.ctx.createOscillator(),
        g = AU.ctx.createGain();
      o.frequency.setValueAtTime(420, t);
      o.frequency.exponentialRampToValueAtTime(300, t + 0.35);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + 0.05);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.4);
      o.connect(g).connect(AU.amb);
      o.start(t);
      o.stop(t + 0.42);
    }, k * 450);
}
function pluck(freq, vol, when) {
  if (!AU.ctx) return;
  const sr = AU.ctx.sampleRate,
    len = Math.floor(sr * 1.8),
    buf = AU.ctx.createBuffer(1, len, sr),
    d = buf.getChannelData(0),
    N = Math.max(2, Math.floor(sr / freq)),
    ring = new Float32Array(N);
  for (let i = 0; i < N; i++) ring[i] = Math.random() * 2 - 1;
  let p = 0;
  for (let i = 0; i < len; i++) {
    const nx = (p + 1) % N,
      v = ring[p];
    d[i] = v;
    ring[p] = 0.996 * 0.5 * (v + ring[nx]);
    p = nx;
  }
  const s = AU.ctx.createBufferSource(),
    g = AU.ctx.createGain();
  s.buffer = buf;
  g.gain.value = vol;
  s.connect(g).connect(AU.amb);
  s.start(AU.ctx.currentTime + when);
}
function strum(vol) {
  const ch = [
    [82.4, 123.5, 164.8, 207.7, 246.9, 329.6],
    [87.3, 130.8, 174.6, 220, 261.6, 349.2],
    [98, 146.8, 196, 246.9, 293.7, 392],
  ][Math.floor(Math.random() * 3)];
  ch.forEach((f, i) => pluck(f, vol, i * 0.035));
}
function setAmbience(room) {
  if (!AU.ctx) return;
  ambNodes.forEach((n) => {
    try {
      n.stop && n.stop();
    } catch (e) {}
    try {
      n.disconnect();
    } catch (e) {}
  });
  ambNodes = [];
  ambTimers.forEach(clearTimeout);
  ambTimers = [];
  const ctx = AU.ctx;
  const bed = (buf, ft, freq, vol, lr = 0, ld = 0) => {
    const s = noiseSrc(buf),
      f = ctx.createBiquadFilter(),
      g = ctx.createGain();
    f.type = ft;
    f.frequency.value = freq;
    g.gain.value = vol;
    s.connect(f).connect(g).connect(AU.amb);
    s.start(0, Math.random() * 1.9);
    ambNodes.push(s, f, g);
    if (lr) {
      const o = ctx.createOscillator(),
        og = ctx.createGain();
      o.frequency.value = lr;
      og.gain.value = ld;
      o.connect(og).connect(g.gain);
      o.start();
      ambNodes.push(o, og);
    }
  };
  const every = (min, max, fn) => {
    const go = () => {
      fn();
      ambTimers.push(setTimeout(go, min + Math.random() * (max - min)));
    };
    ambTimers.push(setTimeout(go, 1200 + Math.random() * 2000));
  };
  if (room === 'studio') {
    bed(AU.brown, 'lowpass', 250, 0.22);
    every(5000, 12000, () => chirp(0.025));
  }
  if (room === 'plaza' || room === 'city') {
    bed(AU.brown, 'lowpass', 500, 0.55);
    bed(AU.white, 'bandpass', 1100, 0.012, 0.13, 0.008);
    every(3000, 9000, () => chirp(0.035));
    every(5000, 12000, () => carPass(0.25));
  }
  if (room === 'gallery') {
    bed(AU.brown, 'lowpass', 170, 0.14);
    bed(AU.brown, 'bandpass', 520, 0.07, 0.45, 0.05);
    every(2500, 7000, () => {
      noiseBurst(0.05, 'lowpass', 400, 0.06, 1, AU.amb);
      setTimeout(() => noiseBurst(0.05, 'lowpass', 380, 0.05, 1, AU.amb), 420);
    });
  }
  if (room === 'rooftop') {
    bed(AU.brown, 'lowpass', 420, 0.45, 0.13, 0.25);
    bed(AU.brown, 'lowpass', 140, 0.4);
    every(7000, 15000, () => carPass(0.12));
  }
  if (room === 'forest') {
    bed(AU.white, 'bandpass', 700, 0.035, 0.11, 0.025);
    bed(AU.brown, 'lowpass', 600, 0.18, 0.35, 0.08);
    every(1200, 4500, () => chirp(0.045));
  }
  if (room === 'beach') {
    bed(AU.brown, 'lowpass', 500, 0.55, 0.09, 0.45);
    bed(AU.white, 'highpass', 2500, 0.02, 0.09, 0.015);
    every(4000, 10000, () => gull(0.035));
  }
  if (room === 'zen') {
    bed(AU.white, 'bandpass', 600, 0.02, 0.07, 0.015);
    bed(AU.white, 'bandpass', 2200, 0.008, 0.3, 0.004);
    every(2500, 7000, () => chime(0.04));
    every(6000, 14000, () => chirp(0.02));
  }
  if (room === 'neon') {
    bed(AU.brown, 'lowpass', 300, 0.4);
    bed(AU.white, 'highpass', 1500, 0.035);
    const o = ctx.createOscillator(),
      f = ctx.createBiquadFilter(),
      g = ctx.createGain();
    o.type = 'sawtooth';
    o.frequency.value = 120;
    f.type = 'lowpass';
    f.frequency.value = 500;
    g.gain.value = 0.012;
    o.connect(f).connect(g).connect(AU.amb);
    o.start();
    ambNodes.push(o, f, g);
    every(8000, 15000, () => carPass(0.15));
  }
  if (room === 'reef') {
    bed(AU.brown, 'lowpass', 200, 0.6, 0.05, 0.2);
    every(500, 2200, () => bubble(0.05));
  }
  if (room === 'moon') {
    bed(AU.brown, 'lowpass', 90, 0.25);
    every(6000, 14000, () => blip(1400, 0.08, 'sine', 0.03, null, AU.amb));
  }
  if (room === 'islands') {
    bed(AU.white, 'bandpass', 500, 0.03, 0.08, 0.02);
    bed(AU.white, 'bandpass', 1200, 0.018);
    every(1500, 5000, () => chirp(0.04));
  }
  if (room === 'theater') {
    bed(AU.brown, 'lowpass', 120, 0.1);
  }
  if (room === 'backyard') {
    bed(AU.white, 'bandpass', 900, 0.012, 0.1, 0.008);
    every(250, 700, () => {
      for (let k = 0; k < 3; k++) setTimeout(() => blip(4700, 0.025, 'sine', 0.014, null, AU.amb), k * 45);
    });
    every(150, 700, () => noiseBurst(0.02, 'bandpass', 2500, 0.05, 1, AU.amb));
  }
  if (room === 'greece') {
    bed(AU.brown, 'lowpass', 380, 0.35, 0.07, 0.2);
    bed(AU.white, 'bandpass', 600, 0.02, 0.09, 0.015);
    every(5000, 12000, () => gull(0.03));
    every(15000, 30000, () => bell(0.04));
  }
  if (room === 'italy') {
    bed(AU.white, 'bandpass', 5200, 0.02, 6, 0.018);
    every(2000, 6000, () => chirp(0.03));
    every(12000, 25000, () => bell(0.035));
  }
  if (room === 'france') {
    bed(AU.brown, 'bandpass', 600, 0.22, 0.6, 0.12);
    every(1500, 5000, () => blip(3200 + Math.random() * 800, 0.05, 'sine', 0.025, null, AU.amb));
    every(4000, 9000, () => coo(0.04));
    every(10000, 20000, () => carPass(0.1));
  }
  if (room === 'spain') {
    bed(AU.white, 'bandpass', 1500, 0.04, 0.5, 0.01);
    every(2000, 6000, () => chirp(0.035));
    every(9000, 18000, () => strum(0.12));
  }
}
addEventListener('pointerdown', audioInit, true);
addEventListener('keydown', audioInit, true);

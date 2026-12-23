'use strict';
// perf.js — Performance meter and automatic quality.
//
// The meter is a small strip above the menu showing how long frames take, so you can see in the headset which
// worlds or tools are slow. Auto quality watches for missed frames (a frame that takes longer than the headset's
// refresh time shows up as a stutter) and softens the edges of the view (foveation) until frames fit again; when
// there is spare time for a while it goes back to your own setting. It only acts inside the headset.

const PERF = {
  show: false,
  rateBefore: 0,
  t0: 0,
  last: 0,
  win: { n: 0, missed: 0, js: 0, worst: 0, start: 0 },
  level: 0,
  slowWins: 0,
  fastSince: 0,
  holdUntil: 0,
  backoff: 5000,
  calls: 0,
  tris: 0,
  text: '',
  fps: 0,
  ms: 0,
  jsMs: 0,
  worstMs: 0,
  missedPct: 0,
};
const PERF_LEVELS = 3; // 0 = your setting, 1 = softer edges, 2 = softest

// ---------- meter ----------
const perfCanvas = mkCanvas(512, 64),
  perfCtx = perfCanvas.getContext('2d'),
  perfTex = new THREE.CanvasTexture(perfCanvas);
perfTex.colorSpace = THREE.SRGBColorSpace;
perfTex.userData.keep = true;
const perfMesh = new THREE.Mesh(
  new THREE.PlaneGeometry(0.32, 0.04),
  new THREE.MeshBasicMaterial({ map: perfTex, toneMapped: false, transparent: true, depthTest: false }),
);
perfMesh.position.set(0, 0.155, 0.001);
perfMesh.renderOrder = 10;
perfMesh.visible = false;
perfMesh.userData.keep = true;
panelMesh.add(perfMesh);
function perfShow() {
  perfMesh.visible = PERF.show;
  P.dirty = true;
  if (PERF.show) perfDraw();
}
function perfDraw() {
  const c = perfCtx,
    ok = PERF.missedPct < 5;
  c.clearRect(0, 0, 512, 64);
  c.fillStyle = 'rgba(16,16,18,0.88)';
  c.beginPath();
  if (c.roundRect) c.roundRect(0, 0, 512, 64, 14);
  else c.rect(0, 0, 512, 64);
  c.fill();
  c.fillStyle = ok ? '#7be07b' : PERF.missedPct < 20 ? '#f2c14e' : '#ff6b5b';
  c.font = '700 26px system-ui';
  c.textBaseline = 'middle';
  c.fillText(PERF.fps + ' fps', 14, 22);
  c.fillStyle = '#ece9e2';
  c.font = '500 19px system-ui';
  c.fillText(
    PERF.ms.toFixed(1) +
      ' ms  ·  JS ' +
      PERF.jsMs.toFixed(1) +
      ' ms  ·  worst ' +
      Math.round(PERF.worstMs) +
      ' ms',
    140,
    22,
  );
  c.fillStyle = '#a9a59c';
  c.font = '400 17px system-ui';
  c.fillText(
    PERF.calls +
      ' draws  ·  ' +
      (PERF.tris / 1000).toFixed(0) +
      'k tris  ·  missed ' +
      PERF.missedPct +
      '%  ·  quality ' +
      (PERF.level ? '−' + PERF.level + ' (auto)' : 'full'),
    14,
    48,
  );
  perfTex.needsUpdate = true;
}

// ---------- frame timing ----------
// target frame time: the headset's refresh rate in VR, 60 Hz otherwise
function perfTarget() {
  const s = renderer.xr.getSession();
  return 1000 / ((s && s.frameRate) || (renderer.xr.isPresenting ? 72 : 60));
}
function perfBegin() {
  PERF.t0 = performance.now();
}
function perfEnd() {
  const now = performance.now(),
    js = now - PERF.t0,
    w = PERF.win;
  const interval = PERF.last ? now - PERF.last : 0;
  PERF.last = now;
  // renderer.info resets on every render; read it right after
  PERF.calls = renderer.info.render.calls;
  PERF.tris = renderer.info.render.triangles;
  if (interval > 0 && interval < 500) {
    if (!w.n) w.start = now;
    w.n++;
    w.js += js;
    if (interval > w.worst) w.worst = interval;
    if (interval > perfTarget() * 1.4) w.missed++;
  }
  if (w.n && now - w.start >= 1000) {
    const span = now - w.start;
    PERF.fps = Math.round((w.n * 1000) / span);
    PERF.ms = span / w.n;
    PERF.jsMs = w.js / w.n;
    PERF.worstMs = w.worst;
    PERF.missedPct = Math.round((100 * w.missed) / w.n);
    perfAuto(now);
    if (PERF.show) perfDraw();
    w.n = 0;
    w.missed = 0;
    w.js = 0;
    w.worst = 0;
  }
}

// ---------- automatic quality ----------
// level 1: softer edges · level 2: softest edges and, if the headset allows, the next lower refresh rate
// (90 → 72 Hz gives each frame 25% more time). Going back to level 0 restores your own choices.
function perfApply() {
  const L = PERF.level,
    sess = renderer.xr.getSession();
  if (!renderer.xr.isPresenting || !sess) return;
  const base = S.set.foveation;
  renderer.xr.setFoveation(L === 0 ? base : L === 1 ? Math.max(base, 0.6) : 1);
  const rates = xrRates();
  if (L === 2 && rates.length && sess.updateTargetFrameRate) {
    const cur = sess.frameRate || rates[rates.length - 1],
      lower = rates.filter((r) => r < cur - 1).pop();
    if (lower) {
      if (!PERF.rateBefore) PERF.rateBefore = cur;
      sess.updateTargetFrameRate(lower).catch(() => {});
    }
  } else if (L < 2 && PERF.rateBefore) {
    const r = PERF.rateBefore;
    PERF.rateBefore = 0;
    sess.updateTargetFrameRate(r).catch(() => {});
  }
  P.dirty = true;
}
function perfResetQuality() {
  PERF.level = 0;
  PERF.slowWins = 0;
  perfApply();
}
function perfAuto(now) {
  if (!S.set.autoQ || document.hidden || !renderer.xr.isPresenting) return;
  // first seconds after entering VR or changing worlds are noisy: don't react to them
  if (now < PERF.holdUntil) return;
  if (PERF.missedPct >= 10) {
    PERF.slowWins++;
    PERF.fastSince = 0;
    if (PERF.slowWins >= 2 && PERF.level < PERF_LEVELS - 1) {
      PERF.level++;
      PERF.slowWins = 0;
      perfApply();
      PERF.holdUntil = now + 2000;
      // went slow again soon after improving quality: wait longer before trying full quality again
      if (PERF.lastUp && now - PERF.lastUp < 15000) PERF.backoff = Math.min(60000, PERF.backoff * 2);
    }
  } else {
    PERF.slowWins = 0;
    if (PERF.missedPct <= 1 && PERF.level > 0) {
      if (!PERF.fastSince) PERF.fastSince = now;
      if (now - PERF.fastSince >= PERF.backoff) {
        PERF.level--;
        PERF.fastSince = 0;
        PERF.lastUp = now;
        perfApply();
        PERF.holdUntil = now + 2000;
      }
    } else PERF.fastSince = 0;
  }
}
// call when something big happens (world change, entering VR) so a one-off hitch isn't mistaken for a slow scene
function perfHold(ms = 2500) {
  PERF.holdUntil = performance.now() + ms;
  PERF.win.n = 0;
  PERF.win.missed = 0;
  PERF.last = 0;
}

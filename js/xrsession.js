'use strict';
// xrsession.js — ENTER VR / START AR buttons, headset performance settings, passthrough (see your real room),
// putting the canvas on a real wall, and the VR & MR menu tab.

// S.ar: in a mixed reality (AR) session · MR.pass: your room is showing · MR.placing: choosing a wall
const MR = { pass: false, placing: false, fog: null };

// ---------- the buttons on the page ----------
// Our own buttons (instead of three's VRButton/ARButton) so the session also asks for hand tracking and walls.
function xrButton(text, onClick) {
  const b = document.createElement('button');
  b.textContent = text;
  b.style.cssText =
    'border:1px solid #fff;border-radius:6px;background:rgba(0,0,0,.35);color:#fff;font:13px sans-serif;letter-spacing:.5px;cursor:pointer;opacity:.85';
  b.onmouseenter = () => (b.style.opacity = '1');
  b.onmouseleave = () => (b.style.opacity = '.85');
  if (onClick) b.onclick = onClick;
  else {
    b.disabled = true;
    b.style.cursor = 'auto';
    b.style.opacity = '.5';
  }
  xrBar.appendChild(b);
  return b;
}
async function setupXRButtons() {
  xrBar.innerHTML = '';
  if (!navigator.xr) {
    xrButton(
      location.protocol === 'https:' || location.hostname === 'localhost'
        ? 'VR NOT SUPPORTED'
        : 'VR NEEDS HTTPS',
    );
    return;
  }
  const [vr, ar] = await Promise.all(
    ['immersive-vr', 'immersive-ar'].map((m) => navigator.xr.isSessionSupported(m).catch(() => false)),
  );
  if (vr) xrButton('ENTER VR', () => startXR('immersive-vr'));
  if (ar) xrButton('START AR', () => startXR('immersive-ar'));
  if (!vr && !ar) xrButton('VR NOT SUPPORTED');
}
let xrSession = null;
async function startXR(mode) {
  if (xrSession) return;
  const features = ['local-floor', 'bounded-floor', 'hand-tracking', 'layers'];
  if (mode === 'immersive-ar') features.push('plane-detection');
  try {
    renderer.xr.setFramebufferScaleFactor(S.set.resScale || 1);
    const session = await navigator.xr.requestSession(mode, { optionalFeatures: features });
    xrSession = session;
    session.addEventListener('end', () => {
      xrSession = null;
    });
    await renderer.xr.setSession(session);
    renderer.xr.setFoveation(S.set.foveation);
    PERF.level = 0;
    PERF.rateBefore = 0;
    perfHold(4000);
    applyFrameRate();
  } catch (e) {
    xrSession = null;
    alert('Could not start ' + (mode === 'immersive-ar' ? 'AR' : 'VR') + ': ' + (e.message || e));
  }
}
setupXRButtons();

// ---------- refresh rate ----------
// Quest can show 72, 90 or 120 frames a second. Higher is smoother but leaves less time to draw each frame.
const xrRates = () => {
  const s = renderer.xr.getSession();
  return s && s.supportedFrameRates
    ? [...s.supportedFrameRates].filter((r) => r >= 60).sort((a, b) => a - b)
    : [];
};
function applyFrameRate() {
  const s = renderer.xr.getSession(),
    want = S.set.fps;
  if (!s || !want || !s.updateTargetFrameRate) return;
  const rates = xrRates();
  if (!rates.length) return;
  const r = rates.reduce((a, b) => (Math.abs(b - want) < Math.abs(a - want) ? b : a));
  s.updateTargetFrameRate(r).catch(() => {});
}

// ---------- passthrough ----------
// In an AR session the headset shows the camera feed wherever nothing is drawn,
// so hiding the virtual world (sky, floor, buildings) reveals your real room.
function setPassthrough(on) {
  if (on && !S.ar) return;
  if (on && !MR.pass) {
    MR.fog = scene.fog;
    scene.fog = null;
    renderer.setClearColor(0x000000, 0);
  }
  if (!on && MR.pass) {
    scene.fog = MR.fog;
    renderer.setClearColor(0x000000, 1);
  }
  MR.pass = on;
  roomGroup.visible = !on;
  P.dirty = true;
}
// Called from the session events in desktop.js.
function arCheck() {
  const s = renderer.xr.getSession();
  S.ar = !!(s && s.environmentBlendMode && s.environmentBlendMode !== 'opaque');
  if (S.ar) {
    setPassthrough(true);
    setTimeout(() => toast('Passthrough on — VR & MR tab → put the canvas on a real wall'), 1200);
  }
}
function arEnd() {
  MR.placing = false;
  setPassthrough(false);
  S.ar = false;
  backing.visible = true;
}
// Building a new world brings its fog and scenery back; keep them hidden while passthrough is on.
function mrAfterRoom() {
  if (MR.pass) {
    MR.fog = scene.fog;
    scene.fog = null;
    roomGroup.visible = false;
  }
}

// ---------- canvas on a real wall ----------
const mrV = new THREE.Vector3(),
  mrN = new THREE.Vector3(),
  mrO = new THREE.Vector3(),
  mrD = new THREE.Vector3(),
  mrM = new THREE.Matrix4(),
  mrI = new THREE.Matrix4(),
  mrP = new THREE.Vector3();
// Ask the headset for walls it knows about (Quest: from your room setup) and find where the pointer ray hits one.
function hitDetectedWall(ctrl) {
  const frame = renderer.xr.getFrame(),
    ref = renderer.xr.getReferenceSpace();
  if (!frame || !frame.detectedPlanes || !ref) return null;
  mrO.setFromMatrixPosition(ctrl.ray.matrixWorld);
  mrD.set(0, 0, -1).transformDirection(ctrl.ray.matrixWorld);
  let best = null;
  for (const plane of frame.detectedPlanes) {
    if (plane.orientation !== 'vertical') continue;
    const pose = frame.getPose(plane.planeSpace, ref);
    if (!pose) continue;
    mrM.fromArray(pose.transform.matrix).premultiply(rig.matrixWorld); // plane space -> world (the reference space is the rig)
    const n = mrN.set(0, 1, 0).transformDirection(mrM),
      p0 = mrP.setFromMatrixPosition(mrM),
      den = n.dot(mrD);
    if (Math.abs(den) < 1e-4) continue;
    const t = mrV.copy(p0).sub(mrO).dot(n) / den;
    if (t < 0.1 || t > 8 || (best && t > best.t)) continue;
    const hit = mrO.clone().addScaledVector(mrD, t),
      local = hit.clone().applyMatrix4(mrI.copy(mrM).invert());
    let x0 = 1e9,
      x1 = -1e9,
      z0 = 1e9,
      z1 = -1e9;
    for (const q of plane.polygon) {
      x0 = Math.min(x0, q.x);
      x1 = Math.max(x1, q.x);
      z0 = Math.min(z0, q.z);
      z1 = Math.max(z1, q.z);
    }
    if (local.x < x0 - 0.05 || local.x > x1 + 0.05 || local.z < z0 - 0.05 || local.z > z1 + 0.05) continue;
    best = { t, point: hit, normal: n.clone() };
  }
  return best;
}
function placeOnWall(point, normal) {
  normal.y = 0;
  if (normal.lengthSq() < 1e-4) return;
  normal.normalize();
  camera.getWorldPosition(headPos);
  if (mrV.copy(headPos).sub(point).dot(normal) < 0) normal.negate(); // face the side you're standing on
  surfaceRoot.position.copy(point).addScaledVector(normal, 0.006);
  surfaceRoot.lookAt(mrV.copy(surfaceRoot.position).add(normal));
  stand.visible = false;
  backing.visible = false;
  surfaceRoot.updateMatrixWorld(true);
  placeRef();
}
// While placing: the pointer shows where it would go; trigger/pinch places it.
// No detected wall? Touch the wall with the brush tip (or fingertip) and pull: it goes right there.
function mrPlaceTick(ctrl) {
  const hit = hitDetectedWall(ctrl);
  rayLine.visible = true;
  rayLine.scale.z = hit ? hit.t : 2.5;
  const down = trigger(ctrl) > 0.5,
    edgeDown = down && !ctrl.prevTrig;
  ctrl.prevTrig = down;
  if (!edgeDown) return true;
  if (hit) placeOnWall(hit.point, hit.normal);
  else {
    getTip(ctrl, mrP);
    camera.getWorldPosition(headPos);
    placeOnWall(mrP.clone(), mrV.copy(headPos).sub(mrP));
  }
  MR.placing = false;
  SFX.thud();
  pulse(ctrl, 0.5, 40);
  toast(hit ? 'Canvas placed on your wall' : 'Canvas placed where you touched');
  P.dirty = true;
  return true;
}

// ---------- menu tab ----------
function drawVRTab() {
  const st = S.set,
    inXR = renderer.xr.isPresenting;
  label(
    inXR
      ? S.ar
        ? 'You are in AR (mixed reality)'
        : 'You are in VR'
      : 'Not in the headset right now — tap ENTER VR or START AR on the page',
    24,
    104,
    19,
    '#ece9e2',
  );
  label('Mixed reality', 24, 148, 20, '#ece9e2');
  button(
    'mr_pass',
    24,
    160,
    300,
    62,
    'Passthrough: ' + (MR.pass ? 'ON' : 'OFF'),
    () => {
      if (!S.ar) {
        toast('Exit VR and tap START AR on the page');
        SFX.error();
        return;
      }
      setPassthrough(!MR.pass);
    },
    { active: MR.pass, font: 19, sub: S.ar ? 'see your real room' : 'needs START AR', sound: 'toggle' },
  );
  button(
    'mr_wall',
    336,
    160,
    330,
    62,
    MR.placing ? 'Point at a wall…' : 'Put canvas on a real wall',
    () => {
      MR.placing = !MR.placing;
      if (MR.placing)
        toast(
          'Point at a wall and pull the trigger (or pinch). No wall detected? Touch the wall with the tip and pull.',
        );
    },
    { active: MR.placing, font: 19, sub: 'trigger / pinch to place' },
  );
  button(
    'mr_here',
    678,
    160,
    322,
    62,
    'Back on the easel',
    () => {
      MR.placing = false;
      bringHere();
    },
    { font: 19, sub: 'in front of you' },
  );
  wrap(
    'Quest 3 / 3S: walls come from your room setup (Settings → Physical space). You can still grab the canvas with the left grip and press it onto a wall by hand.',
    24,
    256,
    976,
    23,
    16,
    '#a9a59c',
  );
  label('Hand tracking', 24, 316, 20, '#ece9e2');
  wrap(
    'Put the controllers down: touch the canvas with your index finger to paint (push in for more pressure), point and pinch to click the menu or spray, and pinch with your menu hand in empty space to bring the menu back.',
    24,
    344,
    976,
    23,
    16,
    '#d8d4cb',
  );
  label('Edge detail (foveated rendering)', 24, 430, 20, '#ece9e2');
  [
    [0, 'Sharpest', 'full detail everywhere'],
    [0.5, 'Balanced', 'slightly softer edges'],
    [1, 'Fastest', 'softest edges, smoothest'],
  ].forEach(([v, n, sub], i) =>
    button(
      'fv_' + i,
      24 + i * 216,
      440,
      208,
      56,
      n,
      () => {
        st.foveation = v;
        saveSettings();
        if (inXR) perfApply();
      },
      { active: st.foveation === v, font: 19, sub },
    ),
  );
  label('Render resolution (used next time you enter)', 24, 532, 20, '#ece9e2');
  [
    [0.8, 'Faster', 'smoother on big worlds'],
    [1, 'Normal', 'default'],
    [1.2, 'Sharper', 'crisper detail, heavier'],
  ].forEach(([v, n, sub], i) =>
    button(
      'rs_' + i,
      24 + i * 216,
      542,
      208,
      56,
      n,
      () => {
        st.resScale = v;
        saveSettings();
        if (inXR) toast('Takes effect next time you enter VR');
      },
      { active: st.resScale === v, font: 19, sub },
    ),
  );
  button(
    'aq_on',
    680,
    440,
    320,
    56,
    'Auto quality: ' + (st.autoQ ? 'ON' : 'OFF'),
    () => {
      st.autoQ = !st.autoQ;
      saveSettings();
      if (!st.autoQ) perfResetQuality();
    },
    {
      active: st.autoQ,
      font: 18,
      sub: st.autoQ ? 'softens edges when busy' : 'keeps your choice',
      sound: 'toggle',
    },
  );
  button(
    'pm_on',
    680,
    542,
    320,
    56,
    'Performance meter: ' + (PERF.show ? 'ON' : 'OFF'),
    () => {
      PERF.show = !PERF.show;
      perfShow();
    },
    { active: PERF.show, font: 18, sub: 'frame time & draw calls', sound: 'toggle' },
  );
  label('Autosave', 24, 636, 20, '#ece9e2');
  button(
    'as_on',
    140,
    612,
    300,
    48,
    'Autosave: ' + (st.autosave ? 'ON' : 'OFF'),
    () => {
      st.autosave = !st.autosave;
      saveSettings();
    },
    { active: st.autosave, font: 18, sound: 'toggle' },
  );
  button(
    'as_now',
    452,
    612,
    200,
    48,
    'Save now',
    () => {
      autosaveDirty = true;
      autosaveNow().then(() => toast('Autosaved'));
    },
    { font: 18 },
  );
  label('Last autosave: ' + autosaveAgo(), 670, 644, 17, '#a9a59c');
  label(
    'Your canvas (all layers) comes back automatically next time you open the app.',
    24,
    682,
    15,
    '#a9a59c',
  );
  const s = renderer.xr.getSession(),
    rates = xrRates(),
    cur = s && s.frameRate;
  label('Refresh rate', 24, 734, 20, '#ece9e2');
  if (!inXR) label('Choose in the headset (Quest: 72 / 90 / 120 Hz)', 180, 734, 16, '#a9a59c');
  else if (!rates.length) label("This headset doesn't let pages change it", 180, 734, 16, '#a9a59c');
  else
    [0, ...rates].forEach((r, i) =>
      button(
        'fps_' + r,
        180 + i * 150,
        708,
        142,
        44,
        r ? r + ' Hz' : 'Default',
        () => {
          S.set.fps = r;
          saveSettings();
          if (r) applyFrameRate();
          else toast('Default rate next time you enter VR');
        },
        { active: (S.set.fps || 0) === r, font: 17, sub: r && Math.round(cur) === r ? 'now' : undefined },
      ),
    );
}

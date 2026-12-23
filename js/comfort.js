'use strict';
// comfort.js — Making VR easier on your body: playing seated, smooth turning, darker edges while moving, and how the
// brush vibrates. Also draws the Comfort menu tab.

// ---------- seated mode ----------
// Lifts you so your eyes are at standing height. It moves the headset's own starting point, so controllers, hands
// and menus all come along. Not used in passthrough, where the floor is your real floor.
// waiting: frames left before we trust the height the headset reports after entering VR
const SEAT = { base: null, lift: 0, eye: 1.6, waiting: 0 };
function seatApply(lift) {
  const xr = renderer.xr;
  if (!xr.isPresenting || !SEAT.base) return;
  SEAT.lift = lift;
  xr.setReferenceSpace(
    lift ? SEAT.base.getOffsetReferenceSpace(new XRRigidTransform({ x: 0, y: -lift, z: 0 })) : SEAT.base,
  );
}
function seatMeasure() {
  if (!renderer.xr.isPresenting) return;
  if (!S.set.seated || S.ar) return seatApply(0);
  const eyes = camera.position.y - SEAT.lift; // real height of your eyes above the floor
  seatApply(clamp(SEAT.eye - eyes, 0, 1.2));
}
renderer.xr.addEventListener('sessionstart', () => {
  SEAT.lift = 0;
  SEAT.base = renderer.xr.getReferenceSpace();
  camera.position.y = 0;
  SEAT.waiting = 20;
});
renderer.xr.addEventListener('sessionend', () => {
  SEAT.base = null;
  SEAT.lift = 0;
  vignette.visible = false;
});

// ---------- darker edges while moving ----------
// Seeing less movement at the edges of your view helps against motion sickness. A dark ball around your head has a
// soft round window in front; the window shrinks while you walk or turn with the stick.
const vignette = new THREE.Mesh(
  new THREE.SphereGeometry(0.5, 32, 24),
  new THREE.ShaderMaterial({
    uniforms: { uAmount: { value: 0 } },
    vertexShader: `varying vec3 vDir; void main(){ vDir=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: `uniform float uAmount; varying vec3 vDir;
      void main(){ float ahead=-normalize(vDir).z; float open=mix(0.55,0.86,uAmount);
        gl_FragColor=vec4(0.0,0.0,0.0,(1.0-smoothstep(open-0.12,open+0.08,ahead))*min(1.0,uAmount*2.5)); }`,
    side: THREE.BackSide,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  }),
);
vignette.renderOrder = 998;
vignette.frustumCulled = false;
vignette.visible = false;
camera.add(vignette);
const VIG = { moving: 0, now: 0 };
function comfortTick(dt) {
  // the height stays 0 until the headset really knows where it is
  if (SEAT.waiting && renderer.xr.isPresenting && camera.position.y > 0.3 && --SEAT.waiting === 0)
    seatMeasure();
  const want =
    VIG.moving && renderer.xr.isPresenting && !MR.pass ? S.set.vignette * Math.min(1, VIG.moving) : 0;
  VIG.moving = 0;
  VIG.now += (want - VIG.now) * Math.min(1, dt * (want > VIG.now ? 10 : 5));
  vignette.visible = VIG.now > 0.01;
  vignette.material.uniforms.uAmount.value = VIG.now;
}
// Turn with the stick: in steps (snap) or gliding (smooth).
let turnLatch = false;
function stickTurn(ax, dt) {
  if (S.set.smoothTurn) {
    const a = Math.abs(ax) < 0.2 ? 0 : (Math.abs(ax) - 0.2) / 0.8;
    if (!a) return;
    snapTurn(((-Math.sign(ax) * a * S.set.turnSpeed * Math.PI) / 180) * dt);
    VIG.moving = Math.max(VIG.moving, a);
  } else if (Math.abs(ax) > 0.7 && !turnLatch) {
    snapTurn(((ax > 0 ? -1 : 1) * S.set.snap * Math.PI) / 180);
    turnLatch = true;
  } else if (Math.abs(ax) < 0.3) turnLatch = false;
}

// ---------- how the brush feels ----------
// [strength, roughness]: rough tools buzz unevenly like real grain, wet ones glide.
const FEEL = {
  charcoal: [0.3, 1],
  pencil: [0.16, 0.8],
  bristle: [0.2, 0.6],
  eraser: [0.16, 0.3],
  kneaded: [0.08, 0.2],
  flat: [0.12, 0.3],
  round: [0.1, 0.2],
  ink: [0.07, 0],
  watercolor: [0.05, 0],
  blend: [0.06, 0],
};
const feel = { u: 0, v: 0 };
function brushTouch(ctrl, p) {
  feel.u = p.u;
  feel.v = p.v;
  pulse(ctrl, 0.2 + 0.6 * p.pressure, 25);
}
// Pressing harder and moving faster both make it stronger; holding still is almost silent.
function brushFeel(ctrl, p, dt) {
  const [amp, rough] = FEEL[S.brush] || FEEL.round,
    speed = Math.hypot((p.u - feel.u) * surf.w, (p.v - feel.v) * surf.h) / Math.max(dt, 1e-3);
  feel.u = p.u;
  feel.v = p.v;
  const a = amp * p.pressure * (0.15 + 0.85 * clamp(speed / 0.4)) * (1 - rough * Math.random() * 0.8);
  if (a > 0.008) pulse(ctrl, a, 12);
}

// ---------- the Comfort tab ----------
function drawComfortTab() {
  const st = S.set,
    set = (k, v) => {
      st[k] = v;
      saveSettings();
    },
    note = (t, y) => label(t, 24, y, 17, '#a9a59c');
  button(
    'seat',
    24,
    84,
    480,
    60,
    'Seated mode: ' + (st.seated ? 'ON' : 'OFF'),
    () => {
      set('seated', !st.seated);
      seatMeasure();
    },
    { active: st.seated, font: 22, sub: 'sit in a chair, see from standing height', sound: 'toggle' },
  );
  button(
    'seat2',
    516,
    84,
    484,
    60,
    'Measure my height again',
    () => {
      if (!renderer.xr.isPresenting) toast('This works inside VR');
      else if (!st.seated) toast('Turn seated mode on first');
      else {
        seatMeasure();
        toast('Raised by ' + Math.round(SEAT.lift * 100) + ' cm');
      }
    },
    { font: 20, sub: 'after you sit down or change chairs' },
  );
  note('Seated mode is off in passthrough (AR), so things stay on your real floor.', 170);

  label('Turning', 24, 222, 22, '#ece9e2');
  [
    [false, 'In steps (snap)'],
    [true, 'Smooth'],
  ].forEach(([v, n], i) =>
    button('tn_' + i, 200 + i * 260, 192, 250, 48, n, () => set('smoothTurn', v), {
      active: !!st.smoothTurn === v,
      font: 19,
    }),
  );
  slider('tspd', 300, 254, 700, 'Smooth turn speed', st.turnSpeed + '°/s', (st.turnSpeed - 20) / 160, (u) =>
    set('turnSpeed', Math.round((20 + u * 160) / 5) * 5),
  );
  note(
    'Snap is the gentler choice if VR ever makes you feel sick. Its step size is in the Settings tab.',
    324,
  );
  slider(
    'vig',
    300,
    346,
    700,
    'Dark edges moving',
    st.vignette ? Math.round(st.vignette * 100) + '%' : 'off',
    st.vignette,
    (u) => set('vignette', u < 0.04 ? 0 : u),
  );
  note(
    'Softly darkens the edges of your view while you walk or smooth turn. Helps against motion sickness.',
    416,
  );

  slider(
    'vib',
    300,
    446,
    700,
    'Vibration',
    st.haptics ? Math.round(st.buzz * 100) + '%' : 'off',
    st.buzz / 2,
    (u) => {
      set('buzz', Math.max(0.1, Math.round(u * 20) / 10));
      if (!st.haptics) set('haptics', true);
      const c = ctrls[S.brushHand];
      if (c) pulse(c, 0.3, 30);
    },
  );
  note('Press harder and the brush buzzes more. Charcoal feels rough, ink feels smooth.', 516);

  button('tourgo', 24, 556, 480, 60, '👋 Show me around', tourStart, {
    font: 22,
    sub: 'the short tour from your first visit',
  });
}

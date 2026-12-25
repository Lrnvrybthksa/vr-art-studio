'use strict';
// moretabs.js — Menu tabs for Layers, Social and Glass.

// ================== tabs: Layers, Social, Glass ==================
function drawLayersTab() {
  for (let i = 2; i >= 0; i--) {
    const y = 92 + (2 - i) * 48,
      L = surf.layers[i];
    button('ly_' + i, 24, y, 260, 42, 'Layer ' + (i + 1) + (i === 0 ? ' (base)' : ''), () => setLayer(i), {
      active: surf.active === i,
      font: 18,
      left: true,
    });
    button(
      'lv_' + i,
      292,
      y,
      110,
      42,
      L && !L.visible ? '🚫 hidden' : '👁 shown',
      () => {
        if (!surf.layers[i]) setLayer(i);
        const Q = surf.layers[i];
        Q.visible = !Q.visible;
        surf.full = true;
      },
      { active: !L || L.visible, font: 16, sound: 'toggle' },
    );
  }
  const A = surf.layers[surf.active];
  slider(
    'lop2',
    600,
    100,
    400,
    'Opacity',
    Math.round(A.opacity * 100) + '%',
    A.opacity,
    (u) => {
      A.opacity = Math.max(0.05, u);
      surf.full = true;
    },
    430,
  );
  button('lmerge', 430, 148, 280, 42, 'Merge down', mergeDown, { font: 18 });
  button('lclear', 720, 148, 280, 42, 'Clear this layer', () => clearSurface(), { font: 18 });
  label('Tape & stencils (crisp edges, like real muralists)', 24, 262, 19, '#ece9e2');
  button('ttape', 24, 272, 200, 50, "Painter's tape", () => setBrush('tape'), {
    active: S.brush === 'tape',
    font: 18,
    sub: 'drag a strip',
  });
  button('tsten', 232, 272, 200, 50, 'Stencil', () => setBrush('stencil'), {
    active: S.brush === 'stencil',
    font: 18,
    sub: 'tap to place',
  });
  button(
    'tcut',
    440,
    272,
    140,
    50,
    'Cut-out',
    () => {
      S.stencil.cut = true;
    },
    { active: S.stencil.cut, font: 17, sub: 'paint inside' },
  );
  button(
    'tshape',
    588,
    272,
    140,
    50,
    'Shape',
    () => {
      S.stencil.cut = false;
    },
    { active: !S.stencil.cut, font: 17, sub: 'paint around' },
  );
  button('tpeel', 736, 272, 264, 50, 'Peel all tape ✨', peelMask, {
    font: 18,
    sub: 'reveal the edges',
    sound: 'none',
  });
  STENCILS.forEach(([k, n, wall], i) => {
    const locked = stencilLocked(wall);
    button(
      'stk_' + k,
      24 + i * 89,
      330,
      84,
      44,
      locked ? '🔒' : n,
      () => {
        if (locked)
          return toast(
            `Paint the ${WALLS.find((w) => w.id === wall).name} in the City to unlock this stencil`,
          );
        S.stencil.kind = k;
        setBrush('stencil');
      },
      { active: S.stencil.kind === k, font: 14 },
    );
  });
  slider(
    'stsz',
    250,
    384,
    750,
    'Stencil size',
    fmtSize(S.stencil.size),
    Math.log(S.stencil.size / 0.03) / Math.log(100),
    (u) => {
      S.stencil.size = 0.03 * Math.pow(100, u);
    },
  );
  label('3D air painting — strokes float in space', 24, 452, 19, '#ece9e2');
  button('aair', 24, 462, 230, 52, '✨ Air brush', () => setBrush('air'), {
    active: S.brush === 'air',
    font: 19,
    sub: 'hold trigger & draw',
  });
  button(
    'arib',
    262,
    462,
    150,
    52,
    'Ribbon',
    () => {
      AIR.glow = false;
    },
    { active: !AIR.glow, font: 18 },
  );
  button(
    'aglow',
    420,
    462,
    150,
    52,
    'Glow',
    () => {
      AIR.glow = true;
    },
    { active: AIR.glow, font: 18 },
  );
  button('aund', 578, 462, 200, 52, 'Undo air stroke', airUndo, { font: 17, sound: 'none' });
  button('aclr', 786, 462, 214, 52, 'Clear air art', airClear, { font: 17, danger: true });
  slider('aw', 250, 526, 750, 'Stroke width', fmtSize(AIR.w), (AIR.w - 0.002) / 0.06, (u) => {
    AIR.w = 0.002 + u * 0.06;
  });
  label('Smoothing', 24, 628, 19, '#ece9e2');
  ['Off', 'Light', 'Medium', 'Strong'].forEach((n, i) =>
    button(
      'sm_' + i,
      250 + i * 190,
      602,
      182,
      44,
      n,
      () => {
        S.smooth = i;
      },
      { active: S.smooth === i, font: 18 },
    ),
  );
  label('Mirror paint', 24, 684, 19, '#ece9e2');
  [
    ['off', 'Off'],
    ['x', 'Left ↔ Right'],
    ['y', 'Top ↕ Bottom'],
    ['xy', '4-way'],
  ].forEach(([k, n], i) =>
    button(
      'ps_' + k,
      250 + i * 190,
      658,
      182,
      44,
      n,
      () => {
        S.psym = k;
      },
      { active: S.psym === k, font: 18 },
    ),
  );
  label(
    'Smoothing steadies shaky lines · Mirror copies every stroke across the canvas · Air brush uses your paint color',
    24,
    738,
    15,
    '#a9a59c',
  );
}
function drawSocialTab() {
  label(
    `Timelapse — recorded automatically as you work (${TL.frames.length} frames)`,
    24,
    102,
    19,
    '#ece9e2',
  );
  button(
    'tlst',
    24,
    112,
    270,
    52,
    TL.busy ? 'Rendering…' : '🎬 Timelapse · Story 9:16',
    () => exportTimelapse('story'),
    { font: 18, sound: 'none' },
  );
  button('tlsq', 302, 112, 250, 52, '🎬 Timelapse · Square', () => exportTimelapse('square'), {
    font: 18,
    sound: 'none',
  });
  button(
    'tlrs',
    560,
    112,
    200,
    52,
    'Restart recording',
    () => {
      TL.frames = [];
      tlCapture();
      toast('Timelapse restarted');
    },
    { font: 17 },
  );
  label('Saved to Downloads + Media', 772, 144, 15);
  const st = store.get('streak', { last: null, n: 0 }),
    today = todaysChallenge();
  label('🎯 Daily challenge', 24, 206, 20, '#ece9e2');
  label(`🔥 Streak: ${st.n} day${st.n === 1 ? '' : 's'}`, 1000, 206, 18, '#f2b544', 'right');
  pc.fillStyle = '#23262d';
  rr(pc, 24, 216, 976, 56, 12);
  pc.fill();
  label(
    CH.active ? 'Now: ' + CH.active.p : 'Today: ' + today.p,
    44,
    252,
    20,
    CH.active ? '#f2b544' : '#ece9e2',
  );
  button('chst', 24, 282, 220, 48, "Start today's", () => startChallenge(today, true), {
    font: 18,
    sound: 'none',
  });
  button(
    'chrn',
    252,
    282,
    190,
    48,
    'Random one',
    () => startChallenge(CHALLENGES[Math.floor(Math.random() * CHALLENGES.length)], false),
    { font: 18, sound: 'none' },
  );
  [
    [5, '5 min'],
    [10, '10 min'],
    [20, '20 min'],
    [0, 'No timer'],
  ].forEach(([m, n], i) =>
    button(
      'chm_' + m,
      450 + i * 96,
      282,
      90,
      48,
      n,
      () => {
        S.chMin = m;
      },
      { active: S.chMin === m, font: 16 },
    ),
  );
  button('chfin', 838, 282, 162, 48, 'Finish now', () => finishChallenge(false), {
    font: 17,
    active: !!CH.active,
    sound: 'none',
  });
  label('👥 Paint with a friend (beta)', 24, 372, 20, '#ece9e2');
  label(MP.status, 1000, 372, 17, '#f2b544', 'right');
  button('mphost', 24, 382, 200, 46, 'Host a room', mpHost, { font: 18 });
  button('mpleave', 232, 382, 130, 46, 'Leave', mpLeave, { font: 17, danger: true });
  pc.fillStyle = '#23262d';
  rr(pc, 372, 382, 180, 46, 10);
  pc.fill();
  label(MP.entry.padEnd(4, '•').split('').join(' '), 462, 414, 26, '#fff', 'center', 700);
  button('mpjoin', 560, 382, 150, 46, 'Join', mpJoin, { font: 18 });
  button(
    'vcon',
    722,
    382,
    168,
    46,
    VOICE.on ? '🎙 Mic: ON' : '🎙 Mic: OFF',
    () => (VOICE.on ? voiceStop() : voiceStart()),
    { font: 17, active: VOICE.on, sound: 'toggle' },
  );
  button('vcmu', 898, 382, 102, 46, VOICE.muted ? 'Unmute' : 'Mute', () => voiceMute(!VOICE.muted), {
    font: 17,
    active: VOICE.on && VOICE.muted,
    sound: 'toggle',
  });
  label('Your friend opens this same page and types your code · ' + voiceStatus(), 24, 502, 15);
  for (let d = 0; d < 10; d++)
    button(
      'np_' + d,
      24 + d * 80,
      436,
      74,
      44,
      String(d),
      () => {
        if (MP.entry.length < 4) MP.entry += d;
      },
      { font: 20 },
    );
  button(
    'np_bk',
    824,
    436,
    176,
    44,
    '⌫ Delete',
    () => {
      MP.entry = MP.entry.slice(0, -1);
    },
    { font: 17 },
  );
  label('🪟 Passthrough — paint on your real walls', 24, 536, 19, '#ece9e2');
  wrap(
    'On the game page, tap START AR next to Enter VR. Your room shows through the headset; grab the canvas with the left grip and press it right onto your actual wall. Great for planning a real mural.',
    24,
    562,
    970,
    24,
    17,
    '#a9a59c',
  );
  label('🖼 Gallery visitors', 24, 626, 19, '#ece9e2');
  wrap(
    'Visitors now walk the Gallery Hall, stop at your showcased pieces and react. Star pieces in Save & Share to give them something to talk about.',
    24,
    652,
    970,
    24,
    17,
    '#a9a59c',
  );
}
function drawGlassTab() {
  const on = S.mode === 'glass';
  button(
    'gon',
    24,
    80,
    330,
    58,
    on ? 'Glass blowing: ON' : 'Glass blowing: OFF',
    () => setMode(on ? 'paint' : 'glass'),
    { active: on, font: 21, sub: 'bench, blowpipe & glory hole' },
  );
  button(
    'gnew',
    362,
    80,
    200,
    58,
    'New gather',
    () => {
      setMode('glass');
      GL.mesh.material = hotMat;
      glassNew();
    },
    { font: 19, sub: 'molten glass' },
  );
  button('gheat', 570, 80, 200, 58, '🔥 Reheat', glassReheat, { font: 19, sub: 'glory hole', sound: 'none' });
  button('gplace', 778, 80, 222, 58, 'Bench to me', glassPlace, { font: 18, sub: 'moves the bench' });
  [
    ['blow', 'Blow', 'inflate the bubble'],
    ['jacks', 'Jacks', 'pinch a neck'],
    ['paddle', 'Paddle', 'smooth & shape'],
    ['flare', 'Flare lip', 'open the end'],
    ['stretch', 'Stretch', 'pull it longer'],
  ].forEach(([k, n, sub], i) =>
    button(
      'gt_' + k,
      24 + i * 198,
      150,
      188,
      62,
      n,
      () => {
        GL.tool = k;
        if (S.mode !== 'glass') setMode('glass');
      },
      { active: GL.tool === k, font: 19, sub, subFont: 13 },
    ),
  );
  label('Heat', 24, 250, 20, '#ece9e2');
  pc.fillStyle = '#2c3039';
  rr(pc, 90, 232, 620, 26, 13);
  pc.fill();
  const hg = pc.createLinearGradient(90, 0, 710, 0);
  hg.addColorStop(0, '#5a2a1a');
  hg.addColorStop(0.5, '#ff5a10');
  hg.addColorStop(1, '#ffe08a');
  pc.fillStyle = hg;
  rr(pc, 90, 232, Math.max(26, 620 * GL.heat), 26, 13);
  pc.fill();
  label(
    GL.cooled
      ? 'finished ✨'
      : GL.heat < 0.15
        ? 'too cold — reheat'
        : GL.heat < 0.4
          ? 'stiffening…'
          : 'workable',
    730,
    252,
    18,
    GL.heat < 0.15 && !GL.cooled ? '#ff7a5a' : '#a9a59c',
  );
  label('Glass color', 24, 302, 19, '#ece9e2');
  GLASS_COLORS.forEach(([n, hex], i) =>
    swatch(
      'gc_' + i,
      140 + i * 76,
      278,
      68,
      40,
      hex,
      () => {
        GL.color = hex;
      },
      GL.color === hex,
    ),
  );
  button(
    'gsw',
    760,
    276,
    116,
    44,
    'Swirl',
    () => {
      GL.swirl = !GL.swirl;
    },
    { active: GL.swirl, font: 17, sound: 'toggle' },
  );
  button(
    'gsp',
    884,
    276,
    116,
    44,
    'Spin',
    () => {
      GL.spin = !GL.spin;
    },
    { active: GL.spin, font: 17, sound: 'toggle' },
  );
  button('gfin', 24, 334, 320, 56, 'Cool & finish ✨', glassFinish, {
    font: 20,
    sub: 'anneal into real glass',
    sound: 'none',
  });
  button('gdisp', 352, 334, 320, 56, 'Put on display shelf', glassDisplay, {
    font: 19,
    sub: 'then start a new one',
  });
  button(
    'gobj',
    680,
    334,
    320,
    56,
    'Export .obj',
    () => {
      if (GL.mesh) exportGeoOBJ(GL.mesh.geometry, 'glass');
    },
    { font: 19, sub: '3D print / Blender', sound: 'none' },
  );
  label('Glass sculpture', 24, 428, 19, '#ece9e2');
  button(
    'gsc',
    24,
    438,
    480,
    52,
    'Sculpt freeform in glass',
    () => {
      const i = CLAYS.findIndex((c) => c[2] === 'glass');
      if (i >= 0) {
        S.clayColor = CLAYS[i][1];
        S.clayGlass = true;
      }
      if (!clay.mesh) newClay();
      if (clay.mesh) clay.mesh.material = glassMat(S.clayColor);
      setMode('sculpt');
      S.tab = 'sculpt';
    },
    { font: 19, sub: 'Sculpt tab with glass materials' },
  );
  button(
    'greal',
    520,
    438,
    480,
    52,
    'Realistic refraction: ' + (S.set.realGlass ? 'ON' : 'OFF'),
    () => setRealGlass(!S.set.realGlass),
    {
      active: !!S.set.realGlass,
      font: 18,
      sub: S.set.realGlass ? 'looks best, much slower in VR' : 'off = fast see-through glass',
      sound: 'toggle',
    },
  );
  wrap(
    'How glass blowing works: gather molten glass on the pipe, blow to grow the bubble, pinch a neck with the jacks, smooth with the paddle, flare the lip open for a vase or bowl, and stretch for tall pieces. Glass stiffens as it cools — keep reheating in the glory hole. Point the tool at the glass and hold the trigger (Blow works anywhere). Finish to anneal it into clear colored glass.',
    24,
    516,
    970,
    25,
    17,
    '#a9a59c',
  );
}

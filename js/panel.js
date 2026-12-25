'use strict';
// panel.js — The hand menu: drawing every tab onto a canvas and handling clicks and sliders.

// ================== panel UI ==================
const P = {
  c: document.createElement('canvas'),
  regions: [],
  hover: null,
  dirty: true,
  active: null,
  toast: null,
  oy: 0,
  hot: [], // buttons that only need their highlight redrawn
  drawnAt: 0,
};
P.c.width = 1024;
P.c.height = 832;
const pc = P.c.getContext('2d');
const panelTex = new THREE.CanvasTexture(P.c);
panelTex.colorSpace = THREE.SRGBColorSpace;
panelTex.anisotropy = 4;
const panelMesh = new THREE.Mesh(
  new THREE.PlaneGeometry(0.32, 0.26),
  new THREE.MeshBasicMaterial({ map: panelTex, toneMapped: false }),
);
const panelBack = new THREE.Mesh(new THREE.BoxGeometry(0.33, 0.27, 0.008), lam('#111'));
panelBack.position.z = -0.005;
panelMesh.add(panelBack);
function toast(t) {
  P.toast = { text: t, until: performance.now() + 2600 };
  P.dirty = true;
}
function R(id, x, y, w, h, onClick, extra = {}) {
  P.regions.push({ id, x, y: y + P.oy, w, h, onClick, ...extra });
}
function label(t, x, y, size = 22, col = '#a9a59c', align = 'left', weight = 600) {
  pc.fillStyle = col;
  pc.font = `${weight} ${size}px system-ui,sans-serif`;
  pc.textAlign = align;
  pc.textBaseline = 'alphabetic';
  pc.fillText(t, x, y);
}
function button(id, x, y, w, h, text, onClick, o = {}) {
  const hov = P.hover === id;
  pc.fillStyle = o.active ? '#f2b544' : hov ? '#474d5b' : o.danger ? '#5a2a2a' : '#2c3039';
  rr(pc, x, y, w, h, 12);
  pc.fill();
  pc.fillStyle = o.active ? '#1b1d23' : '#ece9e2';
  pc.font = `600 ${o.font || 24}px system-ui,sans-serif`;
  pc.textBaseline = 'middle';
  const lx = o.left ? x + 22 : x + w / 2;
  pc.textAlign = o.left ? 'left' : 'center';
  pc.fillText(text, lx, y + h / 2 + (o.sub ? -11 : 0));
  if (o.sub) {
    pc.font = `400 ${o.subFont || 16}px system-ui,sans-serif`;
    pc.fillStyle = o.active ? '#4a3a10' : '#a9a59c';
    pc.fillText(o.sub, lx, y + h / 2 + 14);
  }
  R(id, x, y, w, h, onClick, { sound: o.sound });
}
function swatch(id, x, y, w, h, hex, onClick, sel) {
  pc.fillStyle = hex;
  rr(pc, x, y, w, h, 10);
  pc.fill();
  if (sel || P.hover === id) {
    pc.lineWidth = sel ? 5 : 3;
    pc.strokeStyle = sel ? '#ffffff' : '#f2b544';
    pc.stroke();
  }
  R(id, x, y, w, h, onClick);
}
function slider(id, x, y, w, name, valText, u, onDrag, labelX = 24) {
  label(name, labelX, y + 27, 22, '#ece9e2');
  label(valText, x - 18, y + 27, 19, '#a9a59c', 'right', 400);
  pc.fillStyle = '#2c3039';
  rr(pc, x, y + 8, w, 24, 12);
  pc.fill();
  pc.fillStyle = '#f2b544';
  rr(pc, x, y + 8, Math.max(24, w * u), 24, 12);
  pc.fill();
  pc.fillStyle = P.hover === id || P.active?.id === id ? '#fff' : '#ddd';
  pc.beginPath();
  pc.arc(x + w * u, y + 20, 17, 0, TAU);
  pc.fill();
  R(id, x, y - 4, w, 48, null, { onDrag: (uu) => onDrag(uu) });
}
function wrap(text, x, y, maxW, lh, size = 22, col = '#d8d4cb') {
  pc.font = `400 ${size}px system-ui,sans-serif`;
  pc.fillStyle = col;
  pc.textAlign = 'left';
  pc.textBaseline = 'alphabetic';
  for (const para of text.split('\n')) {
    let line = '';
    for (const w of para.split(' ')) {
      const t = line ? line + ' ' + w : w;
      if (pc.measureText(t).width > maxW && line) {
        pc.fillText(line, x, y);
        y += lh;
        line = w;
      } else line = t;
    }
    pc.fillText(line, x, y);
    y += lh * 1.22;
  }
  return y;
}
const sizeToU = (s) => Math.log(s / 0.002) / Math.log(200),
  uToSize = (u) => 0.002 * Math.pow(200, clamp(u));
const fmtSize = (s) =>
  s < 0.01 ? (s * 1000).toFixed(1) + ' mm' : s < 1 ? (s * 100).toFixed(1) + ' cm' : s.toFixed(2) + ' m';
const otherHand = () => (S.brushHand === 'right' ? 'left' : 'right');
function setColor(hex, fromPicker) {
  S.color = hex;
  if (!fromPicker) [S.h, S.s, S.v] = rgbToHsv(...hexToRgb(hex));
  updateTool();
  P.dirty = true;
}
function setBrush(b) {
  if (S.mode !== 'paint') setMode('paint');
  if (S.brush === 'air' && b !== 'air') airEnd();
  S.brush = b;
  if (b === 'paintball') {
    if (S.sizeM < 0.05) S.sizeM = 0.12;
    blip(220, 0.06, 'square', 0.06);
    setTimeout(() => blip(330, 0.05, 'square', 0.06), 90);
    toast('Paintball: pull the trigger to shoot — hold for full auto');
  }
  if (b === 'spray') {
    if (S.sizeM < 0.03) S.sizeM = 0.08;
    SFX.rattle();
  }
  if (b === 'pencil' && S.sizeM > 0.01) S.sizeM = 0.003;
  updateTool();
  P.dirty = true;
}
function cycleBrush() {
  const i = BRUSHES.findIndex((b) => b[0] === S.brush),
    n = BRUSHES[(i + 1) % BRUSHES.length];
  setBrush(n[0]);
  toast('Brush: ' + n[1]);
}

function drawPaintTab() {
  BRUSHES.forEach(([id, l, sub], i) =>
    button('br_' + id, 24 + (i % 6) * 164, 82 + Math.floor(i / 6) * 70, 158, 62, l, () => setBrush(id), {
      active: S.mode === 'paint' && S.brush === id,
      sub,
      font: 19,
      subFont: 13,
    }),
  );
  slider('size', 250, 232, 750, 'Size', fmtSize(S.sizeM), sizeToU(S.sizeM), (u) => {
    S.sizeM = uToSize(u);
  });
  slider('flow', 250, 284, 750, 'Flow', Math.round(S.flow * 100) + '%', S.flow, (u) => {
    S.flow = Math.max(0.03, u);
  });
  const pal = PALETTES[S.paletteSet],
    hovSw =
      P.hover && P.hover.startsWith('sw_')
        ? pal[+P.hover.slice(3)]?.[0]
        : P.hover && P.hover.startsWith('my_')
          ? 'My paint'
          : null;
  label(hovSw || 'Palette', 24, 368, 22, '#ece9e2');
  // (makes room for the paint's name while you point at one)
  if (!hovSw)
    button('pickc', 130, 338, 188, 42, '◉ Pick a color', pickStart, { font: 17, active: S.brush === 'pick' });
  ['Artist', 'Grays', 'Spray', 'Drawing'].forEach((n, i) =>
    button(
      'ps_' + n,
      330 + i * 132,
      338,
      124,
      42,
      n,
      () => {
        S.paletteSet = n;
      },
      { active: S.paletteSet === n, font: 19 },
    ),
  );
  swatch(
    'cur',
    870,
    338,
    130,
    42,
    S.color,
    () => {
      S.tab = 'mix';
    },
    false,
  );
  pal.forEach(([n, hex], i) =>
    swatch(
      'sw_' + i,
      24 + (i % 8) * 122,
      392 + Math.floor(i / 8) * 62,
      114,
      54,
      hex,
      () => setColor(hex),
      S.color === hex,
    ),
  );
  label('My paints', 24, 548, 19, '#a9a59c');
  for (let i = 0; i < 10; i++) {
    const hex = S.myPaints[i];
    if (hex) swatch('my_' + i, 140 + i * 86, 522, 78, 42, hex, () => setColor(hex), S.color === hex);
    else {
      pc.strokeStyle = '#3a3f4a';
      pc.lineWidth = 2;
      pc.setLineDash([6, 6]);
      rr(pc, 140 + i * 86, 522, 78, 42, 10);
      pc.stroke();
      pc.setLineDash([]);
    }
  }
  if (S.brush === 'paintball' && S.mode === 'paint') drawPbRow();
  else {
    button('undo', 24, 586, 232, 62, 'Undo', undo, { sub: 'X button', sound: 'none' });
    button('redo', 270, 586, 232, 62, 'Redo', redo, { sub: 'A button', sound: 'none' });
    button(
      'laser',
      516,
      586,
      232,
      62,
      'Laser paint: ' + (S.laser ? 'ON' : 'OFF'),
      () => {
        S.laser = !S.laser;
      },
      { active: S.laser, font: 20, sub: 'paint from a distance', sound: 'toggle' },
    );
    button(
      'swap',
      762,
      586,
      238,
      62,
      'Brush hand: ' + S.brushHand,
      () => {
        S.brushHand = otherHand();
        attachTools();
      },
      { font: 20, sub: 'left-handed? tap' },
    );
  }
  if (S.recent.length) {
    label('Recent', 24, 692, 19, '#a9a59c');
    S.recent.forEach((hex, i) =>
      swatch('rc_' + i, 140 + i * 86, 664, 78, 40, hex, () => setColor(hex), S.color === hex),
    );
  }
}
function drawPbRow() {
  const pb = S.pb;
  button(
    'pbfire',
    24,
    586,
    188,
    62,
    pb.auto ? 'Full auto' : 'Single shot',
    () => {
      pb.auto = !pb.auto;
    },
    { active: pb.auto, font: 18, sub: 'fire mode', sound: 'toggle' },
  );
  button(
    'pbrand',
    220,
    586,
    188,
    62,
    'Random colors',
    () => {
      pb.random = !pb.random;
    },
    { active: pb.random, font: 18, sub: pb.random ? 'ON' : 'OFF', sound: 'toggle' },
  );
  button(
    'pbdrip',
    416,
    586,
    188,
    62,
    'Paint drips',
    () => {
      pb.drips = !pb.drips;
    },
    { active: pb.drips, font: 18, sub: pb.drips ? 'ON' : 'OFF', sound: 'toggle' },
  );
  button(
    'pbflame',
    612,
    586,
    188,
    62,
    '🔥 Fire balls',
    () => {
      pb.fire = !pb.fire;
    },
    { active: pb.fire, font: 18, sub: pb.fire ? 'flaming splats' : 'OFF', sound: 'toggle' },
  );
  button('pbundo', 808, 586, 192, 62, 'Undo burst', undo, { font: 18, sub: 'X button', sound: 'none' });
}
function drawMixTab() {
  const sx = 24,
    sy = 82,
    ss = 330;
  pc.fillStyle = hsvToHex(S.h, 1, 1);
  pc.fillRect(sx, sy, ss, ss);
  let g = pc.createLinearGradient(sx, 0, sx + ss, 0);
  g.addColorStop(0, '#fff');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  pc.fillStyle = g;
  pc.fillRect(sx, sy, ss, ss);
  g = pc.createLinearGradient(0, sy, 0, sy + ss);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(1, '#000');
  pc.fillStyle = g;
  pc.fillRect(sx, sy, ss, ss);
  pc.lineWidth = 4;
  pc.strokeStyle = '#fff';
  pc.beginPath();
  pc.arc(sx + S.s * ss, sy + (1 - S.v) * ss, 12, 0, TAU);
  pc.stroke();
  R('sv', sx, sy, ss, ss, null, {
    onDrag: (u, v) => {
      S.s = u;
      S.v = 1 - v;
      setColor(hsvToHex(S.h, S.s, S.v), true);
    },
  });
  const hx = 366;
  g = pc.createLinearGradient(0, sy, 0, sy + ss);
  for (let i = 0; i <= 6; i++) g.addColorStop(i / 6, hsvToHex((i / 6) % 1, 1, 1));
  pc.fillStyle = g;
  pc.fillRect(hx, sy, 44, ss);
  pc.fillStyle = '#fff';
  pc.fillRect(hx - 4, sy + S.h * ss - 3, 52, 6);
  R('hue', hx, sy, 44, ss, null, {
    onDrag: (u, v) => {
      S.h = clamp(v, 0, 0.999);
      setColor(hsvToHex(S.h, S.s, S.v), true);
    },
  });
  pc.fillStyle = S.color;
  rr(pc, 24, 426, 386, 74, 12);
  pc.fill();
  label(S.color.toUpperCase(), 217, 474, 26, lum(S.color) > 0.55 ? '#111' : '#fff', 'center');
  [
    ['+White', 'tint', () => mixInto('#f7f5ef', 1, 3)],
    ['+Black', 'shade', () => mixInto('#1c1b1a', 1, 5)],
    ['+Gray', 'tone', () => mixInto('#808080', 1, 2)],
    [
      '+Opposite',
      'mute',
      () => {
        const [h, s, v] = rgbToHsv(...hexToRgb(S.color));
        mixInto(hsvToHex((h + 0.5) % 1, s, v), 1, 5);
      },
    ],
  ].forEach(([t, sub, f], i) =>
    button('mx' + i, 24 + i * 98, 512, 90, 62, t, f, { font: 18, sub, subFont: 15 }),
  );
  button('save', 24, 588, 386, 60, 'Save to My Paints', () => {
    if (!S.myPaints.includes(S.color)) {
      S.myPaints.unshift(S.color);
      S.myPaints = S.myPaints.slice(0, 10);
      store.set('mypaints', S.myPaints);
    }
    toast('Saved ' + S.color + ' to My Paints');
  });
  label('Mixing puddle — tap paints to dab them in', 440, 108, 22, '#ece9e2');
  const base = PALETTES.Artist.filter((_, i) => [0, 1, 3, 4, 5, 6, 8, 9, 10, 11, 13, 15].includes(i));
  base.forEach(([n, hex], i) =>
    swatch(
      'dab_' + i,
      440 + (i % 6) * 94,
      124 + Math.floor(i / 6) * 66,
      86,
      58,
      hex,
      () => {
        S.puddle.push(hex);
        SFX.tap();
      },
      false,
    ),
  );
  const cx = 560,
    cy = 380,
    r = 100;
  if (S.puddle.length) {
    pc.fillStyle = mixPaints(S.puddle.map((h) => ({ hex: h, w: 1 })));
    pc.beginPath();
    for (let i = 0; i <= 24; i++) {
      const a = (i / 24) * TAU,
        q = r * (1 + 0.08 * Math.sin(a * 5));
      pc.lineTo(cx + Math.cos(a) * q, cy + Math.sin(a) * q);
    }
    pc.fill();
  } else {
    pc.strokeStyle = '#555';
    pc.lineWidth = 3;
    pc.setLineDash([10, 8]);
    pc.beginPath();
    pc.arc(cx, cy, r, 0, TAU);
    pc.stroke();
    pc.setLineDash([]);
    label('empty', cx, cy + 8, 22, '#777', 'center');
  }
  const counts = {};
  for (const h of S.puddle) {
    const n = PALETTES.Artist.find((p) => p[1] === h)?.[0] || h;
    counts[n] = (counts[n] || 0) + 1;
  }
  wrap(
    Object.entries(counts)
      .map(([n, k]) => k + '× ' + n)
      .join(', ') || 'Dab two or more paints to see how real pigments mix.',
    700,
    300,
    300,
    26,
    19,
  );
  button('use', 700, 420, 300, 56, 'Use puddle color', () => {
    if (S.puddle.length) {
      setColor(mixPaints(S.puddle.map((h) => ({ hex: h, w: 1 }))));
      toast('Loaded brush with mix');
    }
  });
  button(
    'clrp',
    700,
    486,
    300,
    50,
    'Clear puddle',
    () => {
      S.puddle = [];
    },
    { font: 20 },
  );
  wrap(
    'Tip: add dark into light a little at a time — darks overpower lights fast.',
    440,
    580,
    560,
    26,
    19,
    '#a9a59c',
  );
}
function mixInto(hex, w, selfW) {
  setColor(
    mixPaints([
      { hex: S.color, w: selfW },
      { hex, w },
    ]),
  );
}
function drawCanvasTab() {
  Object.entries(SIZES).forEach(([k, v], i) =>
    button(
      'sz_' + k,
      24 + (i % 5) * 198,
      80 + Math.floor(i / 5) * 58,
      188,
      52,
      v.label,
      () => {
        let paper = S.surfaceKey;
        if (v.kind === 'mural' && ['canvas', 'paper', 'toned'].includes(paper)) paper = 'brick';
        if (v.kind !== 'mural' && ['brick', 'concrete'].includes(paper)) paper = 'canvas';
        if (S.mode === 'sculpt') setMode('paint');
        newCanvas(k, paper, () => {
          bringHere();
          toast('New ' + v.label + ' (' + v.dims + ')' + (v.levels ? ' — scaffolding up!' : ''));
        });
        SFX.paper();
      },
      { active: S.canvasKey === k, sub: v.dims, font: 19, subFont: 14 },
    ),
  );
  label('Surface', 24, 272, 19);
  SURFACES.forEach(([k, n], i) =>
    button(
      'sf_' + k,
      24 + i * 140,
      280,
      132,
      44,
      n,
      () => {
        newCanvas(S.canvasKey, k, () => {
          buildStand(surfaceRoot.position.y - (rig.position.y - S.level * LEVEL_H));
          toast('Fresh ' + n + ' surface');
        });
        SFX.paper();
      },
      { active: S.surfaceKey === k, font: 20 },
    ),
  );
  label('Overlays', 24, 346, 19);
  [
    [0, 'Grid off'],
    [3, '3×3'],
    [4, '4×4'],
    [6, '6×6'],
    [8, '8×8'],
  ].forEach(([n, t], i) =>
    button(
      'gr_' + n,
      24 + i * 124,
      354,
      116,
      44,
      t,
      () => {
        S.grid = n;
        applyOverlays();
      },
      { active: S.grid === n, font: 19 },
    ),
  );
  button(
    'thirds',
    650,
    354,
    170,
    44,
    'Thirds',
    () => {
      S.thirds = !S.thirds;
      applyOverlays();
    },
    { active: S.thirds, font: 20, sound: 'toggle' },
  );
  button(
    'gray',
    830,
    354,
    170,
    44,
    'Value check',
    () => {
      S.gray = !S.gray;
      applyOverlays();
    },
    { active: S.gray, font: 20, sound: 'toggle' },
  );
  label('Reference image', 24, 420, 19);
  REFS.forEach(([k, n], i) =>
    button(
      'rf_' + k,
      24 + i * 163,
      428,
      155,
      44,
      n,
      () => {
        S.ref = k;
        drawReference();
      },
      { active: S.ref === k, font: 19 },
    ),
  );
  const armed = performance.now() < S.clearArm;
  button('here', 24, 488, 232, 56, 'Bring canvas here', bringHere, { font: 20, sub: 'in front of you' });
  button(
    'clear',
    270,
    488,
    232,
    56,
    armed ? 'Tap again!' : 'Clear canvas',
    () => {
      if (performance.now() < S.clearArm) {
        clearSurface();
        S.clearArm = 0;
      } else {
        S.clearArm = performance.now() + 3000;
        setTimeout(() => (P.dirty = true), 3100);
      }
    },
    { font: 20, active: armed, sub: 'undo-able' },
  );
  button('savep', 516, 488, 232, 56, 'Save piece', () => savePiece(false), {
    font: 20,
    sub: 'to your library',
    sound: 'none',
  });
  button(
    'mkb',
    762,
    488,
    238,
    56,
    'Mark “Before”',
    () => {
      S.before = scaledCopy(surf.disp, 1200);
      toast('Before photo set — paint, then export Before/After');
      SFX.shutter();
    },
    { font: 20, sub: 'for before/after', sound: 'none' },
  );
  const sz = SIZES[S.canvasKey];
  if (sz.levels) {
    label(`Scaffolding: level ${S.level} of ${sz.levels}`, 24, 592, 21, '#ece9e2');
    button('lvup', 300, 560, 170, 52, '▲ Climb up', () => setLevel(S.level + 1), { font: 20, sound: 'none' });
    button('lvdn', 480, 560, 170, 52, '▼ Climb down', () => setLevel(S.level - 1), {
      font: 20,
      sound: 'none',
    });
    button('lvg', 660, 560, 170, 52, 'Ground', () => setLevel(0), { font: 20, sound: 'none' });
    label('Left stick click also climbs', 845, 592, 15);
  } else label('Bigger murals (7 m and up) come with scaffolding you can climb.', 24, 592, 19, '#a9a59c');
  label(
    `${sz.label} ${sz.dims} · ${surf.pxW}×${surf.pxH}px · ${(1000 / surf.ppm).toFixed(1)} mm per pixel`,
    24,
    640,
    18,
    '#a9a59c',
  );
  label('Left grip: grab & move the canvas · Right grip: pick a color from it', 24, 668, 18, '#a9a59c');
}
function drawSculptTab() {
  button(
    'smode',
    24,
    82,
    480,
    62,
    S.mode === 'sculpt' ? 'Sculpt mode: ON' : 'Sculpt mode: OFF',
    () => setMode(S.mode === 'sculpt' ? 'paint' : 'sculpt'),
    { active: S.mode === 'sculpt', font: 24, sub: 'hold trigger with the tool in the clay' },
  );
  button(
    'splace',
    516,
    82,
    484,
    62,
    'Place clay in front of me',
    () => {
      if (!clay.mesh) newClay();
      placeClay();
      setMode('sculpt');
    },
    { font: 22, sub: 'moves the pedestal to you' },
  );
  [
    ['add', 'Add clay', 'build up'],
    ['carve', 'Carve', 'dig in'],
    ['smooth', 'Smooth', 'soften'],
    ['grab', 'Grab', 'pull & shape'],
    ['paint', '🖌 Paint', 'with your color'],
  ].forEach(([k, n, sub], i) =>
    button(
      'st_' + k,
      24 + i * 197,
      156,
      188,
      62,
      n,
      () => {
        S.sculptTool = k;
        if (S.mode !== 'sculpt') setMode('sculpt');
        updateTool();
        if (k === 'paint' && S.clayGlass) toast('Glass can’t be painted — pick a clay below first');
      },
      { active: S.sculptTool === k, sub },
    ),
  );
  slider('sr', 250, 236, 750, 'Tool size', fmtSize(S.sculptR * 2), (S.sculptR - 0.008) / 0.1, (u) => {
    S.sculptR = 0.008 + u * 0.1;
  });
  slider('ss', 250, 288, 750, 'Strength', Math.round(S.sculptStr * 100) + '%', S.sculptStr, (u) => {
    S.sculptStr = Math.max(0.05, u);
  });
  label('Clay', 24, 372, 20, '#ece9e2');
  CLAYS.forEach(([n, hex, kind], i) =>
    swatch(
      'cl_' + i,
      100 + i * 64,
      344,
      58,
      44,
      hex,
      () => {
        S.clayColor = hex;
        S.clayGlass = kind === 'glass';
        if (kind === 'glass') {
          if (clay.mesh) clay.mesh.material = glassMat(hex);
        } else {
          clayTint();
          clayMat.metalness = n === 'Bronze' ? 0.6 : 0;
          clayMat.roughness = n === 'Bronze' ? 0.45 : n === 'Obsidian' ? 0.25 : 0.82;
          if (clay.mesh) clay.mesh.material = clayMat;
        }
        updateTool();
      },
      S.clayColor === hex,
    ),
  );
  label(P.hover && P.hover.startsWith('cl_') ? CLAYS[+P.hover.slice(3)][0] : '', 24, 412, 17);
  button(
    'rl',
    24,
    420,
    232,
    56,
    '⟲ Turn 30°',
    () => {
      turntable.rotation.y += Math.PI / 6;
    },
    { font: 20 },
  );
  button(
    'rr',
    270,
    420,
    232,
    56,
    '⟳ Turn 30°',
    () => {
      turntable.rotation.y -= Math.PI / 6;
    },
    { font: 20 },
  );
  button(
    'spin',
    516,
    420,
    232,
    56,
    'Auto spin: ' + (S.spin ? 'ON' : 'OFF'),
    () => {
      S.spin = !S.spin;
    },
    { active: S.spin, font: 20, sound: 'toggle' },
  );
  button(
    'sym',
    762,
    420,
    238,
    56,
    'Symmetry: ' + (S.sym ? 'ON' : 'OFF'),
    () => {
      S.sym = !S.sym;
    },
    { active: S.sym, font: 20, sub: 'mirror left/right', sound: 'toggle' },
  );
  button(
    'nball',
    24,
    490,
    232,
    56,
    'New ball',
    () => {
      newClay('ball');
      setMode('sculpt');
      SFX.squish();
    },
    { font: 20 },
  );
  button(
    'nblock',
    270,
    490,
    232,
    56,
    'New block',
    () => {
      newClay('block');
      setMode('sculpt');
      SFX.squish();
    },
    { font: 20 },
  );
  button('sundo', 516, 490, 232, 56, 'Undo', sculptUndo, { font: 20, sound: 'none' });
  button(
    'obj',
    762,
    490,
    238,
    56,
    'Export .obj',
    () => {
      if (clay.mesh) exportOBJ();
    },
    { font: 20, sub: '3D print / Blender', sound: 'none' },
  );
  button(
    'sphoto',
    24,
    560,
    232,
    56,
    '📷 Photo of it',
    () => {
      if (S.mode !== 'sculpt') setMode('sculpt');
      photoRequest = true;
    },
    { font: 20, sound: 'none' },
  );
  button('sglb', 270, 560, 232, 56, 'Export .glb', () => exportGLB('clay'), {
    font: 20,
    sub: 'with its colors',
    sound: 'none',
  });
  wrap(
    'Tip: big shapes first, turn the piece often, smooth last. Desktop: drag on the clay, Shift = opposite tool.',
    516,
    580,
    480,
    24,
    17,
    '#a9a59c',
  );
  label(
    'Left grip grabs & moves the whole pedestal. Right stick up/down changes tool size.',
    24,
    668,
    17,
    '#a9a59c',
  );
}
function drawSaveTab() {
  const cur = library.find((x) => x.id === S.currentId),
    photos = S.libFilter === 'photo';
  button('sv1', 24, 80, 232, 56, cur ? 'Save (update)' : 'Save piece', () => savePiece('update'), {
    font: 20,
    sub: cur ? nm(cur) : 'to your library',
    sound: 'none',
  });
  button('svv', 270, 80, 232, 56, 'Save version', () => savePiece(S.currentId ? 'version' : 'new'), {
    font: 20,
    sub: 'v2, v3… of this piece',
    sound: 'none',
  });
  button('sv2', 516, 80, 232, 56, 'Save as new', () => savePiece('new'), { font: 20, sound: 'none' });
  button(
    'mkb2',
    762,
    80,
    238,
    56,
    'Mark “Before”',
    () => {
      S.before = scaledCopy(surf.disp, 1200);
      toast('Before photo set');
      SFX.shutter();
    },
    { font: 20, sound: 'none' },
  );
  const list = library.filter((x) => (photos ? x.kind === 'photo' : x.kind !== 'photo')),
    per = 10,
    pages = Math.max(1, Math.ceil(list.length / per));
  S.libPage = Math.min(S.libPage, pages - 1);
  const items = list.slice(S.libPage * per, S.libPage * per + per);
  for (let i = 0; i < per; i++) {
    const x = 24 + (i % 5) * 196,
      y = 148 + Math.floor(i / 5) * 134,
      w = 186,
      h = 124,
      it = items[i];
    pc.fillStyle = '#23262d';
    rr(pc, x, y, w, h, 10);
    pc.fill();
    if (!it) continue;
    if (it.bmp) {
      const sc = Math.min((w - 12) / it.bmp.width, (h - 12) / it.bmp.height),
        iw = it.bmp.width * sc,
        ih = it.bmp.height * sc;
      pc.drawImage(it.bmp, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih);
    }
    if (it.star) label('★', x + w - 28, y + 30, 26, '#f2b544');
    if ((it.ver || 1) > 1) label('v' + it.ver, x + 10, y + 28, 20, '#f2b544', 'left', 800);
    if (S.sel === it.id || P.hover === 'lib_' + i) {
      pc.lineWidth = S.sel === it.id ? 5 : 3;
      pc.strokeStyle = S.sel === it.id ? '#fff' : '#f2b544';
      rr(pc, x, y, w, h, 10);
      pc.stroke();
    }
    R('lib_' + i, x, y, w, h, () => {
      S.sel = it.id;
    });
  }
  if (!list.length)
    wrap(
      photos
        ? 'No photos yet. Take a 📷 Studio photo — it lands here (and in Downloads).'
        : 'Your library is empty. Paint something, then tap “Save piece”. Everything is stored privately on this device.',
      60,
      210,
      900,
      30,
      22,
    );
  button(
    'fpc',
    24,
    424,
    92,
    40,
    'Pieces',
    () => {
      S.libFilter = 'piece';
      S.libPage = 0;
    },
    { active: !photos, font: 17 },
  );
  button(
    'fph',
    120,
    424,
    92,
    40,
    'Photos',
    () => {
      S.libFilter = 'photo';
      S.libPage = 0;
    },
    { active: photos, font: 17 },
  );
  if (pages > 1) {
    button(
      'pgp',
      218,
      424,
      56,
      40,
      '‹',
      () => {
        S.libPage = (S.libPage + pages - 1) % pages;
      },
      { font: 24 },
    );
    button(
      'pgn',
      278,
      424,
      56,
      40,
      '›',
      () => {
        S.libPage = (S.libPage + 1) % pages;
      },
      { font: 24 },
    );
  }
  const sel = library.find((x) => x.id === S.sel);
  if (sel) {
    const armed = performance.now() < S.delArm,
      B = (id, i, t, f, o = {}) => button(id, 342 + i * 166, 424, 158, 40, t, f, { font: 16, ...o });
    if (sel.kind === 'photo') {
      B(
        'lref',
        0,
        'Use as reference',
        () => {
          addPhoto(sel.png);
          S.tab = 'photo';
        },
        { sound: 'none' },
      );
      B('ldl', 1, 'Download', () => {
        downloadBlob(sel.png, 'open-studio-photo-' + sel.id + '.png');
        toast('Downloading…');
      });
    } else {
      B('lopen', 0, 'Open on canvas', () => openPiece(sel), { sound: 'none' });
      B('lstar', 1, sel.star ? '★ Showcased' : '☆ Showcase', () => toggleStar(sel), {
        active: sel.star,
        sound: 'none',
      });
      B(
        'lref',
        2,
        'Use as reference',
        () => {
          addPhoto(sel.png);
          S.tab = 'photo';
        },
        { sound: 'none' },
      );
    }
    B(
      'ldel',
      3,
      armed ? 'Tap again' : 'Delete',
      () => {
        if (performance.now() < S.delArm) {
          deletePiece(sel);
          S.delArm = 0;
        } else {
          S.delArm = performance.now() + 3000;
          setTimeout(() => (P.dirty = true), 3100);
        }
      },
      { danger: true, active: armed },
    );
  }
  label(
    `Export / share the current canvas  ·  ${library.filter((x) => x.star && x.kind !== 'photo').length}/24 showcased`,
    24,
    498,
    19,
    '#ece9e2',
  );
  [
    ['post11', 'Post 1:1', 'square post'],
    ['post45', 'Post 4:5', 'portrait post'],
    ['story', 'Story 9:16', 'story / reel'],
    ['png', 'Full PNG', 'original size'],
  ].forEach(([k, n, sub], i) =>
    button('ex_' + k, 24 + i * 246, 508, 232, 56, n, () => doExport(k), { font: 20, sub, sound: 'none' }),
  );
  [
    ['ba', 'Before / After', '4:5 post'],
    ['bastory', 'B/A Story', '9:16'],
    ['progress', 'Progress strip', '6 stages'],
    ['photo', '📷 Studio photo', 'you + your work'],
  ].forEach(([k, n, sub], i) =>
    button(
      'ex2_' + k,
      24 + i * 246,
      574,
      232,
      56,
      n,
      () => (k === 'photo' ? (photoRequest = true) : doExport(k)),
      { font: 20, sub, sound: 'none' },
    ),
  );
  button(
    'pdl',
    24,
    644,
    340,
    44,
    'Photos also go to Downloads: ' + (S.set.photoDownload ? 'ON' : 'OFF'),
    () => {
      S.set.photoDownload = !S.set.photoDownload;
      saveSettings();
    },
    { active: S.set.photoDownload, font: 16, sound: 'toggle' },
  );
  label(
    'Frames: set them in the Frames tab — they show in exports (if on) and studio photos.',
    380,
    672,
    15,
    '#a9a59c',
  );
  drawBackupRow();
}
function drawRoomsTab() {
  ROOMS.forEach(([k, n, d], i) =>
    button('rm_' + k, 24 + (i % 2) * 492, 78 + Math.floor(i / 2) * 56, 484, 50, n, () => gotoRoom(k), {
      active: S.room === k,
      left: true,
      font: 19,
      sub: d,
      subFont: 13,
    }),
  );
  label('Lighting', 24, 604, 18, '#ece9e2');
  Object.entries(LIGHTS).forEach(([k, v], i) =>
    button(
      'lt_' + k,
      110 + i * 148,
      582,
      140,
      40,
      v.label,
      () => {
        S.set.light = k;
        saveSettings();
        applyLight();
      },
      { active: S.set.light === k, font: 17 },
    ),
  );
  button(
    'litc',
    24,
    632,
    480,
    46,
    'Room light on canvas: ' + (S.set.litCanvas ? 'ON' : 'OFF'),
    () => {
      S.set.litCanvas = !S.set.litCanvas;
      saveSettings();
      applyOverlays();
    },
    { active: S.set.litCanvas, font: 18, sound: 'toggle' },
  );
  button(
    'lamp',
    516,
    632,
    484,
    46,
    'Work lamp: ' + (S.set.lamp ? 'ON' : 'OFF'),
    () => {
      S.set.lamp = !S.set.lamp;
      saveSettings();
      applyLight();
    },
    { active: S.set.lamp, font: 18, sound: 'toggle' },
  );
  label(
    'Theater worlds hide the canvas and put your media on the big screen (Media tab).',
    24,
    704,
    15,
    '#a9a59c',
  );
}
function drawDrawTab() {
  const C = S.char;
  label('Charcoal type', 24, 104, 20, '#ece9e2');
  Object.entries(CHAR).forEach(([k, v], i) =>
    button(
      'ch_' + k,
      24 + i * 198,
      114,
      188,
      62,
      v.label,
      () => {
        C.type = k;
        if (S.mode === 'sculpt') setMode('paint');
        S.brush = 'charcoal';
        setColor(v.color);
        updateTool();
      },
      { active: S.brush === 'charcoal' && C.type === k, font: 19, sub: v.sub, subFont: 14 },
    ),
  );
  label('Hold', 24, 216, 20, '#ece9e2');
  button(
    'hold_tip',
    90,
    190,
    150,
    50,
    'Tip',
    () => {
      C.hold = 'tip';
    },
    { active: C.hold === 'tip', font: 20, sub: 'lines & edges' },
  );
  button(
    'hold_side',
    248,
    190,
    150,
    50,
    'Side',
    () => {
      C.hold = 'side';
    },
    { active: C.hold === 'side', font: 20, sub: 'broad tone' },
  );
  label('Paper tooth', 424, 216, 20, '#ece9e2');
  [
    ['smooth', 'Smooth'],
    ['medium', 'Medium'],
    ['rough', 'Rough'],
  ].forEach(([k, n], i) =>
    button(
      'tt_' + k,
      560 + i * 148,
      190,
      140,
      50,
      n,
      () => {
        C.tooth = k;
      },
      { active: C.tooth === k, font: 19 },
    ),
  );
  slider('size', 250, 256, 750, 'Size', fmtSize(S.sizeM), sizeToU(S.sizeM), (u) => {
    S.sizeM = uToSize(u);
  });
  slider('flow', 250, 304, 750, 'Pressure feel', Math.round(S.flow * 100) + '%', S.flow, (u) => {
    S.flow = Math.max(0.05, u);
  });
  label('Blend & lift', 24, 376, 20, '#ece9e2');
  [
    ['finger', 'Finger smudge', 'soft, wide'],
    ['stump', 'Blending stump', 'precise blend'],
    ['chamois', 'Chamois', 'big soft wipe'],
    ['kneaded', 'Kneaded eraser', 'dab to lift lights'],
    ['eraser', 'Hard eraser', 'clean edges'],
  ].forEach(([k, n, sub], i) =>
    button('bt_' + k, 24 + i * 198, 386, 188, 62, n, () => setBrush(k), {
      active: S.brush === k,
      font: 19,
      sub,
      subFont: 14,
    }),
  );
  button('fix', 24, 462, 300, 56, 'Spray fixative', fixDrawing, {
    font: 21,
    sub: 'locks it — erasers stop lifting it',
    sound: 'none',
  });
  button(
    'tfill',
    336,
    462,
    320,
    56,
    'Tooth fills up: ' + (C.fill ? 'ON' : 'OFF'),
    () => {
      C.fill = !C.fill;
    },
    { active: C.fill, font: 19, sub: 'heavy layers stop taking more', sound: 'toggle' },
  );
  button(
    'dust',
    668,
    462,
    332,
    56,
    'Charcoal dust: ' + (C.dust ? 'ON' : 'OFF'),
    () => {
      C.dust = !C.dust;
    },
    { active: C.dust, font: 19, sub: 'little falling specks', sound: 'toggle' },
  );
  button(
    'toned',
    24,
    532,
    300,
    50,
    'Switch to toned paper',
    () => {
      setup({
        size: SIZES[S.canvasKey].kind === 'mural' ? 'small' : S.canvasKey,
        surface: 'toned',
        grid: S.grid,
      });
      setBrush('charcoal');
    },
    { font: 19 },
  );
  button(
    'dpal',
    336,
    532,
    320,
    50,
    'Drawing palette',
    () => {
      S.paletteSet = 'Drawing';
      S.tab = 'paint';
    },
    { font: 19 },
  );
  button(
    'cvalue',
    668,
    532,
    332,
    50,
    'Value check: ' + (S.gray ? 'ON' : 'OFF'),
    () => {
      S.gray = !S.gray;
      applyOverlays();
    },
    { active: S.gray, font: 19, sound: 'toggle' },
  );
  wrap(
    "How charcoal works: block in big tone with the side, then edges with the tip. Press lightly and build layers — once the paper's tooth fills, it stops taking more. Smudge with a finger or stump, dab highlights out with the kneaded eraser, add white charcoal last on toned paper, and fix the drawing when you're happy.",
    24,
    610,
    970,
    25,
    17,
    '#a9a59c',
  );
}
function drawPhotoTab() {
  const ph = curPhoto(),
    L = S.layer,
    armed = performance.now() < S.delArm;
  button('pload', 24, 80, 300, 56, '📷 Load photo(s)', requestPhoto, { font: 21, sub: 'from your device' });
  button(
    'prem',
    336,
    80,
    220,
    56,
    armed ? 'Tap again' : 'Remove photo',
    () => {
      if (!ph) return;
      if (performance.now() < S.delArm) {
        removePhoto();
        S.delArm = 0;
      } else {
        S.delArm = performance.now() + 3000;
        setTimeout(() => (P.dirty = true), 3100);
      }
    },
    { font: 20, danger: true, active: armed },
  );
  label(
    `${S.photos.length} photo${S.photos.length === 1 ? '' : 's'} saved on this device`,
    580,
    104,
    19,
    '#ece9e2',
  );
  label('Tip: load photos on the page before entering VR', 580, 128, 15);
  for (let i = 0; i < 12; i++) {
    const x = 24 + (i % 6) * 164,
      y = 146 + Math.floor(i / 6) * 104,
      w = 156,
      h = 96,
      p = S.photos[i];
    pc.fillStyle = '#23262d';
    rr(pc, x, y, w, h, 10);
    pc.fill();
    if (!p) continue;
    const sc = Math.min((w - 8) / p.thumb.width, (h - 8) / p.thumb.height),
      iw = p.thumb.width * sc,
      ih = p.thumb.height * sc;
    pc.drawImage(p.thumb, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih);
    if (S.photoId === p.id || P.hover === 'ph_' + i) {
      pc.lineWidth = S.photoId === p.id ? 5 : 3;
      pc.strokeStyle = S.photoId === p.id ? '#fff' : '#f2b544';
      rr(pc, x, y, w, h, 10);
      pc.stroke();
    }
    R('ph_' + i, x, y, w, h, () => selectPhoto(p.id));
  }
  if (!S.photos.length)
    wrap(
      'No photos yet. On the page (outside VR) tap “📷 Load reference photo” — or drag & drop / paste an image on desktop. You can also use any saved piece or studio photo (Save tab → Use as reference).',
      60,
      196,
      900,
      28,
      20,
    );
  label('Side board', 24, 384, 20, '#ece9e2');
  button(
    'pshow',
    150,
    360,
    130,
    44,
    S.ref === 'photo' ? 'Shown' : 'Hidden',
    () => {
      if (S.ref === 'photo') S.ref = 'none';
      else if (ph) S.ref = 'photo';
      else {
        toast('Load a photo first');
        return;
      }
      drawReference();
      applyOverlays();
    },
    { active: S.ref === 'photo', font: 19, sound: 'toggle' },
  );
  [
    ['auto', 'Auto'],
    ['left', 'Left'],
    ['right', 'Right'],
    ['above', 'Above'],
    ['front', 'In front'],
    ['behind', 'Behind'],
  ].forEach(([k, n], i) =>
    button(
      'rp_' + k,
      290 + i * 119,
      360,
      111,
      44,
      n,
      () => {
        S.refPos = k;
        placeRef();
      },
      { active: S.refPos === k, font: 17 },
    ),
  );
  slider('refh', 250, 414, 750, 'Board size', fmtSize(S.refH), (S.refH - 0.15) / 2.35, (u) => {
    S.refH = 0.15 + u * 2.35;
    placeRef();
  });
  button(
    'pcrop',
    24,
    466,
    300,
    46,
    'Crop to canvas shape: ' + (S.refCrop ? 'ON' : 'OFF'),
    () => {
      S.refCrop = !S.refCrop;
      drawReference();
    },
    { active: S.refCrop, font: 17, sound: 'toggle' },
  );
  button(
    'pflip',
    336,
    466,
    150,
    46,
    'Flip photo',
    () => {
      L.flip = !L.flip;
      placeRef();
      applyOverlays();
    },
    { active: L.flip, font: 17, sound: 'toggle' },
  );
  button(
    'pgray',
    494,
    466,
    150,
    46,
    'B&W',
    () => {
      L.gray = !L.gray;
      applyOverlays();
    },
    { active: L.gray, font: 17, sound: 'toggle' },
  );
  button(
    'pgrid',
    652,
    466,
    170,
    46,
    'Grid: ' + (S.grid ? S.grid + '×' + S.grid : 'off'),
    () => {
      S.grid = [0, 3, 4, 6, 8][([0, 3, 4, 6, 8].indexOf(S.grid) + 1) % 5];
      applyOverlays();
    },
    { active: !!S.grid, font: 17 },
  );
  button(
    'pmir',
    830,
    466,
    170,
    46,
    'Mirror canvas',
    () => {
      S.mirror = !S.mirror;
      applyOverlays();
    },
    { active: S.mirror, font: 17, sound: 'toggle' },
  );
  label(
    'Trace layer — shows on top of the canvas, never becomes part of your painting',
    24,
    540,
    17,
    '#ece9e2',
  );
  button(
    'player',
    24,
    550,
    300,
    46,
    'Layer on canvas: ' + (L.on ? 'ON' : 'OFF'),
    () => {
      if (!ph) {
        toast('Load a photo first');
        return;
      }
      L.on = !L.on;
      applyOverlays();
    },
    { active: L.on, font: 18, sound: 'toggle' },
  );
  button(
    'pfit',
    336,
    550,
    200,
    46,
    'Reset fit',
    () => {
      L.scale = 1;
      L.x = 0;
      L.y = 0;
      applyOverlays();
    },
    { font: 18 },
  );
  slider(
    'lop',
    720,
    552,
    280,
    'Opacity',
    Math.round(L.op * 100) + '%',
    L.op,
    (u) => {
      L.op = u;
      applyOverlays();
    },
    556,
  );
  slider('lsc', 250, 606, 750, 'Layer scale', L.scale.toFixed(2) + '×', (L.scale - 0.2) / 2.8, (u) => {
    L.scale = 0.2 + u * 2.8;
    applyOverlays();
  });
  slider('lx', 180, 656, 320, 'Move ↔', Math.round(L.x * 100) + '', L.x + 0.5, (u) => {
    L.x = u - 0.5;
    applyOverlays();
  });
  slider(
    'ly',
    660,
    656,
    340,
    'Move ↕',
    Math.round(L.y * 100) + '',
    L.y + 0.5,
    (u) => {
      L.y = u - 0.5;
      applyOverlays();
    },
    530,
  );
}
let frameThumb = null,
  frameThumbT = 0;
function drawFrameTab() {
  const mural = SIZES[S.canvasKey].kind === 'mural';
  label('Frame style' + (mural ? "  (murals don't get frames)" : ''), 24, 104, 20, '#ece9e2');
  Object.entries(FRAMES).forEach(([k, f], i) => {
    const x = 24 + (i % 5) * 198,
      y = 114 + Math.floor(i / 5) * 78;
    button(
      'fr_' + k,
      x,
      y,
      188,
      70,
      f.label,
      () => {
        S.frame = k;
        rebuildFrame();
      },
      { active: S.frame === k, font: 18 },
    );
    if (f.col) {
      if (f.metal) {
        const g = pc.createLinearGradient(x + 14, 0, x + 174, 0);
        (k === 'gold'
          ? ['#8a6420', '#f3d98a', '#b8892e', '#fbe7a6']
          : ['#8d9196', '#eef0f2', '#aeb3b8', '#f7f8f9']
        ).forEach((c, j) => g.addColorStop(j / 3, c));
        pc.fillStyle = g;
      } else pc.fillStyle = f.col;
      rr(pc, x + 14, y + 52, 160, 10, 4);
      pc.fill();
    }
  });
  label('Mat (border inside the frame)', 24, 294, 20, '#ece9e2');
  Object.keys(MATS).forEach((k, i) =>
    button(
      'mt_' + k,
      24 + i * 124,
      304,
      116,
      46,
      k === 'none' ? 'None' : k[0].toUpperCase() + k.slice(1),
      () => {
        S.mat = k;
        rebuildFrame();
      },
      { active: S.mat === k, font: 18 },
    ),
  );
  slider(
    'matw',
    780,
    308,
    220,
    'Width',
    fmtSize(S.matW),
    (S.matW - 0.02) / 0.13,
    (u) => {
      S.matW = 0.02 + u * 0.13;
      rebuildFrame();
    },
    660,
  );
  button(
    'exf',
    24,
    370,
    480,
    56,
    'Frame in exported pictures: ' + (S.set.exportFrame ? 'ON' : 'OFF'),
    () => {
      S.set.exportFrame = !S.set.exportFrame;
      saveSettings();
    },
    { active: S.set.exportFrame, font: 19, sub: 'posts, stories, before/after', sound: 'toggle' },
  );
  const sel = library.find((x) => x.id === S.sel && x.kind !== 'photo');
  button(
    'fapply',
    516,
    370,
    484,
    56,
    sel ? 'Apply to “' + nm(sel) + '”' : 'Apply to a saved piece',
    () => {
      if (!sel) {
        toast('Select a piece in the Save tab first');
        return;
      }
      sel.frame = S.frame;
      sel.mat = S.mat;
      sel.matW = S.matW;
      DB.put(plain(sel)).catch(() => {});
      toast('Frame updated' + (sel.star ? ' in the Gallery Hall' : ''));
      if (S.room === 'gallery') refreshGallery();
    },
    { font: 19, sub: 'changes its frame in the Gallery Hall' },
  );
  button('fpost', 24, 442, 232, 52, 'Framed post', () => doExport('post45'), { font: 18, sound: 'none' });
  button('fstory', 270, 442, 232, 52, 'Framed story', () => doExport('story'), { font: 18, sound: 'none' });
  button(
    'fphoto',
    516,
    442,
    232,
    52,
    '📷 Studio photo',
    () => {
      photoRequest = true;
    },
    { font: 18, sound: 'none' },
  );
  button('fsave', 762, 442, 238, 52, 'Save as version', () => savePiece(S.currentId ? 'version' : 'new'), {
    font: 18,
    sub: 'keep each look',
    sound: 'none',
  });
  if (performance.now() - frameThumbT > 1500 || !frameThumb) {
    frameThumb = scaledCopy(surf.disp, 512);
    frameThumbT = performance.now();
  }
  pc.fillStyle = '#23262d';
  rr(pc, 560, 512, 440, 190, 14);
  pc.fill();
  framed(pc, frameThumb, 780, 607, 400, 160, true);
  wrap(
    'Frames show on your canvas in the world, in studio photos, in the Gallery Hall, and in exported pictures (if on). Try a few looks and save each as a version to compare.',
    24,
    540,
    510,
    25,
    17,
    '#a9a59c',
  );
}
function drawSettingsTab() {
  const st = S.set;
  slider('vsfx', 300, 86, 700, 'Sound effects', Math.round(st.sfx * 100) + '%', st.sfx, (u) => {
    st.sfx = u;
    if (AU.sfx) AU.sfx.gain.value = u;
    saveSettings();
  });
  slider('vamb', 300, 140, 700, 'Room ambience', Math.round(st.amb * 100) + '%', st.amb, (u) => {
    st.amb = u;
    if (AU.amb) AU.amb.gain.value = u;
    saveSettings();
  });
  slider('vspd', 300, 194, 700, 'Move speed', st.speed.toFixed(1) + ' m/s', (st.speed - 0.5) / 3, (u) => {
    st.speed = 0.5 + u * 3;
    saveSettings();
  });
  label('Snap turn', 24, 282, 22, '#ece9e2');
  [15, 30, 45, 90].forEach((a, i) =>
    button(
      'sn_' + a,
      300 + i * 130,
      252,
      120,
      46,
      a + '°',
      () => {
        st.snap = a;
        saveSettings();
      },
      { active: st.snap === a, font: 20 },
    ),
  );
  label('Menu size', 24, 346, 22, '#ece9e2');
  [
    [0.8, 'Small'],
    [1, 'Normal'],
    [1.3, 'Large'],
  ].forEach(([s, n], i) =>
    button(
      'ms_' + i,
      300 + i * 130,
      316,
      120,
      46,
      n,
      () => {
        st.panelScale = s;
        saveSettings();
        attachTools();
      },
      { active: st.panelScale === s, font: 20 },
    ),
  );
  button(
    'hap',
    700,
    316,
    300,
    46,
    'Vibration: ' + (st.haptics ? 'ON' : 'OFF'),
    () => {
      st.haptics = !st.haptics;
      saveSettings();
    },
    { active: st.haptics, font: 20, sound: 'toggle' },
  );
  label('Easel', 24, 410, 22, '#ece9e2');
  [
    ['Raise', () => nudge(0, 0.05)],
    ['Lower', () => nudge(0, -0.05)],
    ['Tilt back', () => nudge(-0.06, 0)],
    ['Tilt fwd', () => nudge(0.06, 0)],
    ['Reset', bringHere],
  ].forEach(([n, f], i) => button('es_' + i, 140 + i * 172, 380, 162, 46, n, f, { font: 19 }));
  button(
    'upr',
    24,
    446,
    480,
    56,
    'Keep canvas upright when grabbing: ' + (st.upright ? 'ON' : 'OFF'),
    () => {
      st.upright = !st.upright;
      saveSettings();
    },
    { active: st.upright, font: 18, sound: 'toggle' },
  );
  button(
    'apg',
    516,
    446,
    484,
    56,
    'Auto progress photos: ' + (st.autoProgress ? 'ON' : 'OFF'),
    () => {
      st.autoProgress = !st.autoProgress;
      saveSettings();
    },
    { active: st.autoProgress, font: 18, sub: 'every 12 strokes, for the progress strip', sound: 'toggle' },
  );
  label('Controls', 24, 540, 22, '#ece9e2');
  wrap(
    'Brush hand: touch canvas to paint · stick ↕ size · stick ↔ turn · grip = pick color · A redo · B laser · stick click = next brush\nMenu hand: point+trigger to click · stick = walk · grip = grab canvas/sculpture · X undo · Y hide menu · stick click = climb scaffold',
    24,
    572,
    970,
    25,
    17,
    '#a9a59c',
  );
}
function nudge(tilt, dy) {
  if (CITY.wall) return toast('City walls stay where they are');
  if (dy) {
    surfaceRoot.position.y += dy;
    buildStand(surfaceRoot.position.y - (rig.position.y - S.level * LEVEL_H));
  }
  if (tilt) surfaceRoot.rotateX(tilt);
}
function drawLearnTab() {
  LESSONS.forEach((l, i) =>
    button(
      'ls_' + i,
      24,
      80 + i * 38,
      360,
      34,
      i + 1 + '. ' + l.t,
      () => {
        S.lesson = i;
      },
      { active: S.lesson === i, left: true, font: 15 },
    ),
  );
  const L = LESSONS[S.lesson];
  pc.fillStyle = '#23262d';
  rr(pc, 400, 80, 600, 600, 14);
  pc.fill();
  label(L.t, 422, 124, 27, '#f2b544', 'left', 700);
  wrap(L.body, 422, 164, 556, 27, 19);
  button(
    'setup',
    422,
    612,
    260,
    56,
    'Set it up ▶',
    () => {
      L.setup();
      toast('Ready: ' + L.t);
    },
    { font: 22 },
  );
  button(
    'prev',
    700,
    612,
    135,
    56,
    '‹ Prev',
    () => {
      S.lesson = (S.lesson + LESSONS.length - 1) % LESSONS.length;
    },
    { font: 20 },
  );
  button(
    'next',
    845,
    612,
    135,
    56,
    'Next ›',
    () => {
      S.lesson = (S.lesson + 1) % LESSONS.length;
    },
    { font: 20 },
  );
  button(
    'ls_plan',
    400,
    690,
    600,
    44,
    '🧾 Real murals: budget, timeline, pitch ›',
    () => openPlanner(PLAN.view),
    {
      font: 20,
    },
  );
}
const TABS = [
  ['paint', 'Paint'],
  ['mix', 'Mix'],
  ['draw', 'Charcoal'],
  ['canvas', 'Canvas'],
  ['photo', 'Photo Ref'],
  ['frame', 'Frames'],
  ['layers', 'Layers'],
  ['sculpt', 'Sculpt'],
  ['glass', 'Glass'],
  ['save', 'Save & Share'],
  ['create', '✨ Create'],
  ['fire', '🔥 Fire'],
  ['media', '🎬 Media'],
  ['social', 'Social'],
  ['rooms', 'Worlds'],
  ['city', '🏙 City'],
  ['learn', 'Learn'],
  ['vr', '🥽 VR & MR'],
  ['comfort', 'Comfort'],
  ['settings', '⚙ Settings'],
];
// Pointing at another button only changes two small spots, so only those are redrawn and sent to the graphics chip.
// (Pointing at a paint or clay color also shows its name elsewhere, so those redraw everything.)
function setHover(id) {
  if (id === P.hover) return;
  const changed = [P.hover, id].filter(Boolean);
  P.hover = id;
  if (changed.some((x) => /^(sw|my|cl)_/.test(x))) P.dirty = true;
  else P.hot.push(...changed);
}
// Called every frame: redraw what changed, and nothing at all while the menu is hidden.
function refreshPanel() {
  if (!P.dirty && !P.hot.length) return;
  if (!panelMesh.visible || !panelMesh.parent) return;
  const now = performance.now();
  if (P.active && now - P.drawnAt < 30) return; // dragging a slider: about 30 times a second is plenty
  P.drawnAt = now;
  if (P.dirty) drawPanel();
  else drawHighlights();
  P.dirty = false;
  P.hot.length = 0;
}
function drawHighlights() {
  const spots = [];
  let tour = false;
  for (const r of P.regions) {
    if (!P.hot.includes(r.id)) continue;
    if (r.y < 0) {
      tour = true;
      continue;
    }
    const pad = 20,
      x = Math.max(0, Math.floor(r.x - pad)),
      y = Math.max(0, Math.floor(r.y - pad));
    spots.push([
      x,
      y,
      Math.min(1024, Math.ceil(r.x + r.w + pad)) - x,
      Math.min(832, Math.ceil(r.y + r.h + pad)) - y,
    ]);
  }
  if (!spots.length) {
    if (tour) drawTour();
    return;
  }
  pc.save();
  pc.beginPath();
  for (const s of spots) pc.rect(...s);
  pc.clip();
  drawPanel(true);
  pc.restore();
  for (const s of spots)
    if (!uploadRect(panelTex, P.c, ...s)) {
      panelTex.needsUpdate = true;
      return;
    }
  rebuildMips(panelTex);
}
function drawPanel(partly) {
  P.regions.length = 0;
  P.oy = 0;
  pc.fillStyle = '#1b1d23';
  pc.fillRect(0, 0, 1024, 832);
  TABS.forEach(([id, l], i) => {
    const r = i < 10 ? 0 : 1,
      j = r ? i - 10 : i,
      w = 101;
    button(
      'tab_' + id,
      8 + j * w,
      6 + r * 46,
      w - 5,
      40,
      l,
      () => {
        S.tab = id;
      },
      { active: S.tab === id || (id === 'learn' && S.tab === 'plan'), font: 14 },
    );
  });
  pc.save();
  pc.translate(0, 36);
  P.oy = 36;
  ({
    paint: drawPaintTab,
    mix: drawMixTab,
    draw: drawDrawTab,
    canvas: drawCanvasTab,
    photo: drawPhotoTab,
    frame: drawFrameTab,
    sculpt: drawSculptTab,
    save: drawSaveTab,
    rooms: drawRoomsTab,
    city: drawCityTab,
    learn: drawLearnTab,
    plan: drawPlanTab,
    settings: drawSettingsTab,
    media: drawMediaTab,
    fire: drawFireTab,
    layers: drawLayersTab,
    social: drawSocialTab,
    glass: drawGlassTab,
    vr: drawVRTab,
    create: drawCreateTab,
    comfort: drawComfortTab,
  })[S.tab]();
  pc.restore();
  P.oy = 0;
  if (P.toast && performance.now() < P.toast.until) {
    pc.fillStyle = 'rgba(242,181,68,0.97)';
    rr(pc, 70, 770, 884, 54, 14);
    pc.fill();
    label(P.toast.text, 512, 805, 21, '#1b1d23', 'center');
  }
  if (partly !== true) panelTex.needsUpdate = true;
  drawTour();
}
function hitRegion(px, py) {
  for (let i = P.regions.length - 1; i >= 0; i--) {
    const r = P.regions[i];
    if (px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h) return r;
  }
  return null;
}
function panelHover(px, py) {
  const r = hitRegion(px, py),
    id = r ? r.id : null;
  setHover(id);
}
function panelPress(px, py) {
  const r = hitRegion(px, py);
  if (!r) return false;
  if (r.onDrag) {
    P.active = r;
    r.onDrag(clamp((px - r.x) / r.w), clamp((py - r.y) / r.h));
    SFX.tap();
  } else {
    if (r.sound === 'toggle') SFX.toggle();
    else if (r.sound !== 'none') SFX.click();
    r.onClick && r.onClick();
  }
  P.dirty = true;
  return true;
}
function panelDrag(px, py) {
  if (P.active) {
    const r = P.active;
    r.onDrag(clamp((px - r.x) / r.w), clamp((py - r.y) / r.h));
    P.dirty = true;
  }
}
function panelRelease() {
  if (P.active) {
    P.active = null;
    P.dirty = true;
  }
}
// Where the pointer (ray) touches the menu or the tour card above it, and that spot in menu pixels.
const hitPanel = () =>
  (tourMesh.visible && ray.intersectObject(tourMesh, false)[0]) || ray.intersectObject(panelMesh, false)[0];
const panelPx = (hit) =>
  hit.object === tourMesh
    ? [hit.uv.x * 1024, TOUR_Y + (1 - hit.uv.y) * 232]
    : [hit.uv.x * 1024, (1 - hit.uv.y) * 832];

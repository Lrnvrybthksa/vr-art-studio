'use strict';
// city.js — "Paint the City", a mini-game: walk up to a wall, paint it, finish it, and the street around it comes
// alive. Each wall has a small challenge worth a star, and your art is still there the next time you visit.
//
// The app has one live canvas (surf). When you walk up to a wall, your own canvas is set aside (CITY.stash) and the
// wall becomes the live canvas; the other walls are plain pictures. Leaving the city brings your own canvas back.

const CITY_MIN = 0.08; // part of the wall that has to be painted before you can finish it
const paints = (p) => p.tools.filter((t) => !['eraser', 'tape', 'stencil'].includes(t));
// hood: which neighborhood (none = the first, 1 = the night district)
// x, z: where the wall stands · ry: which way it faces · star(progress, covered part): challenge met?
const WALLS = [
  {
    id: 'shop',
    name: 'Corner Shop',
    size: 'mural',
    paper: 'brick',
    x: 0,
    z: -9,
    ry: 0,
    col: '#e8a23c',
    task: 'Use 3 colors or fewer',
    star: (p) => p.colors.length <= 3,
    status: (p) => `${p.colors.length} of 3 colors used`,
  },
  {
    id: 'court',
    name: 'Ball Court',
    size: 'bigmural',
    paper: 'concrete',
    x: -10,
    z: -2,
    ry: Math.PI / 2,
    col: '#d9604a',
    task: 'Go big: cover at least half of the wall',
    star: (p, covered) => covered >= 0.5,
    status: () => 'checked when you finish',
  },
  {
    id: 'alley',
    name: 'Quiet Alley',
    size: 'mural',
    paper: 'concrete',
    x: 10,
    z: -2,
    ry: -Math.PI / 2,
    col: '#5b9bd0',
    task: 'Use 3 different painting tools',
    star: (p) => paints(p).length >= 3,
    status: (p) => `${paints(p).length} of 3 tools used`,
  },
  {
    id: 'cafe',
    name: 'Little Café',
    size: 'huge',
    paper: 'wood',
    x: -6,
    z: 9,
    ry: Math.PI,
    col: '#67a865',
    task: 'Finish within 5 minutes',
    star: (p) => p.time <= 300,
    status: (p) => {
      const s = Math.max(0, Math.ceil(300 - p.time));
      return s ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} left` : 'time is up';
    },
  },
  {
    id: 'stop',
    name: 'Bus Stop',
    size: 'huge',
    paper: 'canvas',
    x: 6,
    z: 9,
    ry: Math.PI,
    col: '#b07cc6',
    task: 'Spray can only',
    star: (p) => paints(p).every((t) => t === 'spray'),
    status: (p) => (paints(p).every((t) => t === 'spray') ? 'only spray so far' : 'another tool was used'),
  },
  {
    id: 'diner',
    hood: 1,
    name: 'Night Diner',
    size: 'mural',
    paper: 'black',
    x: 0,
    z: -9,
    ry: 0,
    col: '#ff4f9a',
    task: 'Light up the dark: 4 colors or more',
    star: (p) => p.colors.length >= 4,
    status: (p) => `${p.colors.length} of 4 colors used`,
  },
  {
    id: 'under',
    hood: 1,
    name: 'Underpass',
    size: 'bigmural',
    paper: 'concrete',
    x: 10,
    z: -2,
    ry: -Math.PI / 2,
    col: '#37c8ff',
    task: 'Put down at least 3 stencils',
    star: (p) => (p.uses.stencil || 0) >= 3,
    status: (p) => `${p.uses.stencil || 0} of 3 stencils`,
  },
  {
    id: 'records',
    hood: 1,
    name: 'Record Store',
    size: 'mural',
    paper: 'brick',
    x: -10,
    z: -2,
    ry: Math.PI / 2,
    col: '#ffc53d',
    task: 'Paintball only',
    star: (p) => paints(p).every((t) => t === 'paintball'),
    status: (p) =>
      paints(p).every((t) => t === 'paintball') ? 'only paintball so far' : 'another tool was used',
  },
  {
    id: 'arcade',
    hood: 1,
    name: 'Arcade',
    size: 'huge',
    paper: 'black',
    x: -6,
    z: 9,
    ry: Math.PI,
    col: '#7dff8a',
    task: 'Speed round: finish within 2 minutes',
    star: (p) => p.time <= 120,
    status: (p) => (p.time < 120 ? Math.ceil(120 - p.time) + ' seconds left' : 'time is up'),
  },
  {
    id: 'cinema',
    hood: 1,
    name: 'Old Cinema',
    size: 'huge',
    paper: 'paper',
    x: 6,
    z: 9,
    ry: Math.PI,
    col: '#b98cff',
    task: 'Use just one color',
    star: (p) => p.colors.length <= 1,
    status: (p) => `${p.colors.length} of 1 color used`,
  },
];
const HOODS = ['Paint the City', 'Night District'];
const CITY = {
  hood: 0, // the neighborhood you're in
  moving: false,
  wall: null, // the wall that is the live canvas now
  next: null, // the wall being opened
  swap: null, // set just before createSurface() when that call opens a wall
  resetting: false,
  near: null, // the wall you're standing at
  job: 0, // goes up to cancel an opening that is no longer wanted
  stash: null, // your own canvas, while a wall is live
  recs: {}, // saved walls: id → record (see canvasRecord in autosave.js)
  pics: {}, // small pictures of the walls you're not painting
  meshes: {},
  loaded: null,
  armed: 0,
  shown: '',
  prog: store.get('city', {}),
};
// done, star, and what you used so far (for the challenge)
function wallProgress(w) {
  const p =
    CITY.prog[w.id] || (CITY.prog[w.id] = { done: false, star: false, colors: [], tools: [], time: 0 });
  p.uses = p.uses || {}; // how often each tool was used
  return p;
}
const saveCity = () => store.set('city', CITY.prog);
const hoodWalls = (h = CITY.hood) => WALLS.filter((w) => (w.hood || 0) === h);
const cityDone = (h) => hoodWalls(h).filter((w) => wallProgress(w).done).length;
const nightOpen = () => cityDone(0) === hoodWalls(0).length;
const wallHeight = (w) => SIZES[w.size].h / 2 + (SIZES[w.size].kind === 'mural' ? 0.02 : 0.6);
// A spot seen from the wall: right = along the wall, out = away from it, toward you.
const wallSpot = (w, right, out) => [
  w.x + right * Math.cos(w.ry) + out * Math.sin(w.ry),
  w.z - right * Math.sin(w.ry) + out * Math.cos(w.ry),
];

// ================== the live canvas ==================
// Called at the start of every createSurface(): whatever canvas is up now is kept if the city needs it later.
function cityBeforeSwap() {
  if (CITY.resetting) return;
  const to = CITY.swap,
    from = CITY.wall;
  CITY.swap = null;
  if (!to) {
    // something else opened a canvas: forget the wall that was on its way
    CITY.next = null;
    CITY.job++;
    if (!from) return;
  }
  if (stroke.active) endStroke();
  if (SEL.piece) dropPiece();
  if (surf.full || surf.dr) composite(0, 0, surf.pxW, surf.pxH);
  const rec = canvasRecord(),
    layers = surf.layers;
  rec.layers = layers.map((L) => ({ png: L.canvas, visible: L.visible, opacity: L.opacity }));
  surf.L0 = makeLayer(); // the old layers now belong to rec
  if (from) {
    CITY.recs[from.id] = rec;
    CITY.pics[from.id] = scaledCopy(surf.disp, 1024);
    saveCity();
  } else CITY.stash = rec;
  saveCanvas(rec, layers).then((ok) => ok || toast('Could not save to this device — is its storage full?'));
  CITY.wall = to;
  if (!to) {
    CITY.stash = null;
    setTimeout(bringHere, 0);
  }
  autosaveDirty = false;
  showWalls();
}
async function openWall(w) {
  if (CITY.wall === w || CITY.next === w || !AUTO.ready) return;
  if (MP.conn) return toast('Leave the shared session first — city walls are solo for now');
  if (S.mode !== 'paint') setMode('paint');
  const job = ++CITY.job;
  CITY.next = w;
  let pics = null;
  try {
    await loadWalls();
    const rec = CITY.recs[w.id];
    if (rec) pics = await recordPictures(rec);
  } catch (e) {
    // never put an empty wall over art that is saved but could not be read just now
    if (job === CITY.job) CITY.next = null;
    return toast('Could not open this wall — walk away and try again');
  }
  if (job !== CITY.job || S.room !== 'city') return;
  const own = !CITY.wall;
  newCanvas(
    w.size,
    w.paper,
    () => {
      if (pics) drawLayers(CITY.recs[w.id], pics);
      CITY.next = null;
      placeWall();
      toast(`${w.name}: ${w.task}` + (own ? ' · your own canvas is safe' : ''));
      P.dirty = true;
    },
    () => (CITY.swap = w),
  );
}
// Leaving for another world: your own canvas comes back.
async function leaveCity() {
  const job = ++CITY.job,
    rec = CITY.stash;
  if (CITY.next) paperJob = null;
  CITY.next = CITY.near = null;
  if (!CITY.wall || !rec) return;
  const pics = await recordPictures(rec);
  if (job !== CITY.job) return;
  putRecord(rec, pics);
  bringHere();
  P.dirty = true;
}
function placeWall() {
  const w = CITY.wall,
    cy = wallHeight(w);
  surfaceRoot.position.set(w.x, cy, w.z);
  surfaceRoot.rotation.set(0, w.ry, 0);
  backing.visible = true;
  buildStand(cy);
  placeRef();
  surfaceRoot.updateMatrixWorld(true);
}
// The menu's Go button: puts you in front of the wall, looking at it.
function visitWall(w) {
  if (S.room !== 'city' || !hoodWalls().includes(w)) return;
  const sz = SIZES[w.size],
    far = Math.min(4.2, Math.max(1.7, sz.w * 0.38) * (renderer.xr.isPresenting ? 1 : 1.6)),
    [x, z] = wallSpot(w, 0, far);
  scene.updateMatrixWorld();
  camera.getWorldDirection(fwd);
  snapTurn(w.ry + Math.PI - Math.atan2(fwd.x, fwd.z));
  S.level = 0;
  rig.position.y = 0;
  scene.updateMatrixWorld();
  camera.getWorldPosition(headPos);
  rig.position.x += x - headPos.x;
  rig.position.z += z - headPos.z;
  CITY.near = w;
  openWall(w);
}

// Walking over to the other neighborhood. Your own canvas comes along.
async function goHood(h) {
  if (h === CITY.hood || CITY.moving) return;
  if (h && !nightOpen()) return toast('Finish all 5 walls here to open the Night District');
  CITY.moving = true;
  try {
    await leaveCity();
    if (CITY.wall || S.room !== 'city') return;
    CITY.hood = h;
    rig.position.set(0, 0, 0);
    rig.rotation.set(0, 0, 0);
    S.level = 0;
    buildRoom('city');
    warmRoom();
    mrAfterRoom();
    perfHold();
    bringHere();
    toast('Welcome to ' + (h ? 'the Night District' : 'the first neighborhood'));
  } finally {
    CITY.moving = false;
    P.dirty = true;
  }
}

// ================== playing ==================
// Called when a stroke begins or a paintball lands.
function cityMark(tool, color) {
  if (!CITY.wall) return;
  const p = wallProgress(CITY.wall);
  if (!p.tools.includes(tool)) p.tools.push(tool);
  p.uses[tool] = (p.uses[tool] || 0) + 1;
  if (!['eraser', 'blend', 'tape', 'stencil', 'flame'].includes(tool) && !p.colors.includes(color))
    p.colors.push(color);
  P.dirty = true;
}
// Which part of the wall is painted (0–1): compares it with its empty paper.
function wallCovered() {
  composite(0, 0, surf.pxW, surf.pxH);
  const data = (c) => {
      const s = scaledCopy(c, 160);
      return s.getContext('2d').getImageData(0, 0, s.width, s.height).data;
    },
    a = data(surf.disp),
    b = data(surf.base);
  let n = 0;
  for (let i = 0; i < a.length; i += 4)
    if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 45) n++;
  return n / (a.length / 4);
}
function finishWall() {
  const w = CITY.wall;
  if (!w) return;
  if (stroke.active) endStroke();
  const p = wallProgress(w),
    covered = wallCovered(),
    pct = Math.round(covered * 100);
  if (covered < CITY_MIN) return toast(`Only ${pct}% painted — add a bit more first`);
  const star = w.star(p, covered),
    first = !p.done;
  p.done = true;
  p.star = p.star || star;
  saveCity();
  autosaveNow();
  if (first) {
    buildRoom('city'); // the street around this wall gets its colors
    mrAfterRoom();
  }
  SFX.save();
  toast(
    first && cityDone() === hoodWalls().length
      ? CITY.hood
        ? '🎉 The Night District is glowing: you painted the whole city!'
        : '🎉 The whole neighborhood is painted! The Night District is open (City tab)'
      : star
        ? `★ ${w.name} finished, challenge done!`
        : `${w.name} finished! (${pct}% painted) No star yet: ${w.task.toLowerCase()}`,
  );
  P.dirty = true;
}
function restartWall() {
  const w = CITY.wall;
  if (!w) return;
  if (performance.now() > CITY.armed) {
    CITY.armed = performance.now() + 3000;
    setTimeout(() => (P.dirty = true), 3100);
    return;
  }
  CITY.armed = 0;
  if (stroke.active) endStroke();
  if (SEL.piece) dropPiece();
  S.canvasKey = w.size;
  S.surfaceKey = w.paper;
  CITY.resetting = true;
  try {
    createSurface();
  } finally {
    CITY.resetting = false;
  }
  Object.assign(wallProgress(w), { colors: [], tools: [], time: 0, uses: {} });
  saveCity();
  placeWall();
  toast('A clean wall');
}
function cityTick(dt) {
  if (S.room !== 'city') return;
  if (CITY.wall) {
    const p = wallProgress(CITY.wall);
    if (p.tools.length && !p.done) p.time += dt; // the clock starts with your first stroke
    if (S.tab === 'city') {
      const now = CITY.wall.status(p);
      if (now !== CITY.shown) {
        CITY.shown = now;
        P.dirty = true;
      }
    }
  }
  if (CITY.moving || MR.pass || S.mode !== 'paint' || stroke.active || !AUTO.ready) return;
  // walking up to a wall opens it
  camera.getWorldPosition(headPos);
  const near =
    hoodWalls().find((w) => Math.hypot(headPos.x - w.x, headPos.z - w.z) < SIZES[w.size].w / 2 + 2.5) || null;
  if (near === CITY.near) return;
  CITY.near = near;
  if (near) openWall(near);
}

// ================== the neighborhood ==================
// Reads the saved walls from the device, once.
function loadWalls() {
  if (!CITY.loaded)
    CITY.loaded = (async () => {
      if (!DB.db) return;
      for (const w of WALLS) {
        const rec = await DB.req('autosave', 'readonly', (s) => s.get('city_' + w.id));
        if (!rec || CITY.recs[w.id]) continue;
        CITY.recs[w.id] = rec;
        try {
          if (rec.thumb && !CITY.pics[w.id]) CITY.pics[w.id] = await createImageBitmap(rec.thumb);
        } catch (e) {}
      }
    })().catch((e) => {
      CITY.loaded = null; // try again next time
      throw e;
    });
  return CITY.loaded;
}
function buildCity() {
  const night = CITY.hood === 1,
    walls = hoodWalls();
  if (night) {
    roomLights('#a9b4f0', '#30303f', 1.1, '#c3ccff', 0.8, [-6, 12, 8]);
    scene.fog = new THREE.Fog('#2a2350', 40, 150);
    roomGroup.add(sky('#080c26', '#3a2c66', '#14131f'));
  } else {
    roomLights('#f3f1f2', '#8b8b8e', 1.4, '#ffe6c4', 1.7, [6, 12, 8]);
    scene.fog = new THREE.Fog('#f6d9c0', 45, 150);
    roomGroup.add(sky('#6fa6dc', '#f6d9c0', '#9a9086'));
  }
  floor(200, lam('#fff', { map: noiseTex('#8d9095', ['#6b6e73', '#aeb1b6'], 50) }));
  const gray = '#a4a8ae',
    glass = windowTex('#ffffff', '#ffe9b0', '#5d6b78', 0.35),
    happy = night
      ? ['#ff4f9a', '#37c8ff', '#ffc53d', '#7dff8a', '#b98cff']
      : ['#e9b872', '#8fc1d9', '#e39a86', '#a9cf9a', '#c9aee0'],
    r = mulberry32(5),
    done = cityDone();
  // far blocks: they get their colors one group at a time
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * TAU,
      d = 32 + r() * 12,
      h = 9 + r() * 16,
      w = 6 + r() * 4;
    const col = i % walls.length < done ? happy[i % happy.length] : gray;
    box(w, h, w, lam(col, { map: glass }), Math.cos(a) * d, h / 2, Math.sin(a) * d, -a);
  }
  walls.forEach((w, i) => {
    const sz = SIZES[w.size],
      lit = wallProgress(w).done,
      wide = sz.w + 4,
      tall = [9, 7, 10, 6, 8][i],
      put = (right, out, bw, bh, bd, mat, y) => {
        const [x, z] = wallSpot(w, right, out);
        return box(bw, bh, bd, mat, x, y, z, w.ry);
      };
    put(0, -2.9, wide, tall, 5, lam(lit ? w.col : gray, { map: glass }), tall / 2);
    put(0, -2.9, wide + 0.4, 0.3, 5.4, lam(lit ? '#fff3df' : '#7d7b78'), tall + 0.15);
    put(0, 1.4, wide, 0.08, 3.6, lam(lit ? '#c9b79c' : '#8b8986'), -0.02); // sidewalk
    for (const s of [-1, 1]) {
      const side = s * (wide / 2 - 0.5);
      put(side, 0.6, 0.8, 0.5, 0.8, lam(lit ? '#b5673f' : '#6f6d6a'), 0.25);
      const [x, z] = wallSpot(w, side, 0.6);
      if (lit && night) {
        // a glowing street lamp and neon tubes up the building
        put(side, 0.6, 0.1, 3.2, 0.1, lam('#2a2c36'), 1.6);
        put(side, 0.6, 0.36, 0.36, 0.36, basic(w.col), 3.3);
        put(s * (wide / 2 - 0.12), -0.33, 0.1, tall - 0.4, 0.1, basic(w.col), tall / 2);
      } else if (lit) {
        tree(x, z, 0.9, ['#5fae57', '#e58fb0', '#f0b64a', '#74b86a', '#d98bd0'][i]);
        for (let k = 0; k < 4; k++)
          put(side - 0.3 + k * 0.2, 1.05, 0.12, 0.12, 0.12, lam(happy[(k + i) % 5]), 0.55);
      } else put(side, 0.6, 0.12, 1.5, 0.12, lam('#6b6764'), 1);
    }
    if (lit)
      // a string of lights above the wall
      for (let k = 0; k <= 12; k++) {
        const u = k / 6 - 1;
        put((u * wide) / 2.2, 0.5, 0.1, 0.1, 0.1, basic(happy[k % 5]), sz.h + 2 + u * u * 0.5);
      }
  });
  for (const x of [-3, 3]) {
    box(1.8, 0.08, 0.5, lam('#7a5537'), x, 0.45, 5);
    box(1.8, 0.42, 0.08, lam('#444'), x, 0.21, 5);
  }
}
// What changes while you play (name signs, wall pictures, glowing edges) is added after the buildings are merged.
function dressCity() {
  CITY.near = null;
  CITY.meshes = {};
  for (const w of hoodWalls()) {
    const sz = SIZES[w.size],
      p = wallProgress(w),
      g = new THREE.Group(),
      cy = wallHeight(w);
    g.position.set(w.x, cy, w.z);
    g.rotation.y = w.ry;
    const c = mkCanvas(768, 192),
      x = c.getContext('2d');
    x.fillStyle = p.done ? w.col : '#2b2d33';
    x.fillRect(0, 0, 768, 192);
    x.textAlign = 'center';
    x.fillStyle = p.done ? '#1b1d23' : '#fff';
    x.font = '700 72px system-ui,sans-serif';
    x.fillText((p.star ? '★ ' : '') + w.name, 384, 88, 730);
    x.font = '500 38px system-ui,sans-serif';
    x.fillText(p.star ? 'Challenge done' : w.task, 384, 150, 730);
    const st = new THREE.CanvasTexture(c);
    st.colorSpace = THREE.SRGBColorSpace;
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.65), basic('#fff', { map: st }));
    sign.position.set(0, sz.h / 2 + 0.75, 0.05);
    g.add(sign);
    const idle = new THREE.Group(),
      pic = new THREE.Mesh(new THREE.PlaneGeometry(sz.w, sz.h), basic('#c9c4ba'));
    idle.add(pic);
    if (!p.done)
      for (const s of [-1, 1]) {
        const a = new THREE.Mesh(new THREE.BoxGeometry(sz.w + 0.16, 0.08, 0.04), basic('#ffc04d')),
          b = new THREE.Mesh(new THREE.BoxGeometry(0.08, sz.h, 0.04), basic('#ffc04d'));
        a.position.y = s * (sz.h / 2 + 0.04);
        b.position.x = s * (sz.w / 2 + 0.04);
        idle.add(a, b);
      }
    g.add(idle);
    roomGroup.add(g);
    CITY.meshes[w.id] = { idle, pic, shows: null };
  }
  showWalls();
  loadWalls().then(showWalls, () => {});
}
function showWalls() {
  if (S.room !== 'city') return;
  for (const w of WALLS) {
    const m = CITY.meshes[w.id],
      img = CITY.pics[w.id];
    if (!m) continue;
    m.idle.visible = CITY.wall !== w;
    if (!img || m.shows === img) continue;
    m.shows = img;
    if (m.pic.material.map) m.pic.material.map.dispose();
    // drawn onto a canvas first: picture files would come out upside down
    const t = new THREE.CanvasTexture(scaledCopy(img, 1024));
    t.colorSpace = THREE.SRGBColorSpace;
    m.pic.material.map = t;
    m.pic.material.color.set('#fff');
    m.pic.material.needsUpdate = true;
  }
}

// ================== menu tab ==================
function drawCityTab() {
  const here = S.room === 'city',
    walls = hoodWalls(),
    stars = WALLS.filter((w) => wallProgress(w).star).length;
  label(HOODS[CITY.hood], 24, 108, 30, '#ece9e2');
  label(`${cityDone()} of ${walls.length} walls painted · ${stars} ★`, 1000, 108, 22, '#f2b544', 'right');
  if (!here) {
    wrap(
      'A gray little neighborhood is waiting for color. Walk up to a glowing wall and paint it. Finish a wall and the street around it comes alive; meet its challenge and you earn a star. Your walls are saved on this device, and your own canvas waits for you while you play.',
      24,
      150,
      970,
      30,
      21,
    );
    button('city_go', 24, 280, 976, 76, '▶ Go to the city', () => gotoRoom('city'), { font: 26 });
    return;
  }
  walls.forEach((w, i) => {
    const y = 130 + i * 78,
      p = wallProgress(w),
      on = CITY.wall === w;
    pc.fillStyle = on ? '#3a3f4b' : '#24272f';
    rr(pc, 24, y, 976, 70, 12);
    pc.fill();
    pc.fillStyle = p.done ? w.col : '#55585f';
    rr(pc, 36, y + 12, 46, 46, 10);
    pc.fill();
    label(p.star ? '★' : p.done ? '✓' : '', 59, y + 44, 26, '#1b1d23', 'center');
    label(w.name, 98, y + 30, 22, '#ece9e2');
    const used = p.tools.length && !p.done ? ' · ' + w.status(p) : '';
    label((p.star ? '★ ' : '☆ ') + w.task + used, 98, y + 56, 17, '#a9a59c', 'left', 400);
    button('wall_' + w.id, 850, y + 11, 138, 48, on ? 'Here' : 'Go', () => visitWall(w), {
      active: on,
      font: 20,
    });
  });
  const w = CITY.wall;
  if (w) {
    const armed = performance.now() < CITY.armed;
    button('city_fin', 24, 532, 640, 72, `Finish ${w.name}`, finishWall, {
      font: 26,
      sub: 'you can keep painting it afterwards',
      sound: 'none',
    });
    button('city_new', 676, 532, 324, 72, armed ? 'Tap again to erase' : 'Start over', restartWall, {
      font: 21,
      active: armed,
      sub: 'erases this wall',
    });
  } else label('Walk up to a glowing wall, or press Go.', 24, 572, 21, '#ece9e2');
  wrap(
    'Choose colors and tools in the other tabs. Walls save by themselves. Go to another world to get your own canvas back.',
    24,
    640,
    970,
    26,
    18,
    '#a9a59c',
  );
  button(
    'city_plan',
    24,
    684,
    482,
    46,
    '🧾 Cost of this mural in real life?',
    () => openPlanner('budget', !!w),
    {
      font: 18,
    },
  );
  const locked = !CITY.hood && !nightOpen();
  button(
    'city_hood',
    518,
    684,
    482,
    46,
    CITY.hood ? '☀ Back to the first neighborhood' : (locked ? '🔒' : '🌙') + ' Night District',
    () => goHood(CITY.hood ? 0 : 1),
    { font: 18, active: !CITY.hood && !locked },
  );
}

'use strict';
// core.js — Shared helpers, data tables (palettes, sizes, worlds list), app state S, renderer, scene and camera.

// ================== helpers ==================
const TAU = Math.PI * 2,
  UP = new THREE.Vector3(0, 1, 0);
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
function mulberry32(a) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hexToRgb(h) {
  const n = parseInt(h.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
function rgbToHex(r, g, b) {
  return (
    '#' +
    [r, g, b]
      .map((v) =>
        Math.round(clamp(v) * 255)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  );
}
const toLin = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
const toSrgb = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
function rgbToHsv(r, g, b) {
  const mx = Math.max(r, g, b),
    mn = Math.min(r, g, b),
    d = mx - mn;
  let h = 0;
  if (d) {
    if (mx === r) h = ((g - b) / d) % 6;
    else if (mx === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h /= 6;
    if (h < 0) h += 1;
  }
  return [h, mx ? d / mx : 0, mx];
}
function hsvToHex(h, s, v) {
  const i = Math.floor(h * 6),
    f = h * 6 - i,
    p = v * (1 - s),
    q = v * (1 - f * s),
    t = v * (1 - (1 - f) * s);
  const m = [
    [v, t, p],
    [q, v, p],
    [p, v, t],
    [p, q, v],
    [t, p, v],
    [v, p, q],
  ][((i % 6) + 6) % 6];
  return rgbToHex(...m);
}
const lum = (hex) => {
  const [r, g, b] = hexToRgb(hex);
  return 0.299 * r + 0.587 * g + 0.114 * b;
};
// Two-constant Kubelka–Munk mixing: behaves like pigment (blue+yellow = muted green, white tints strongly)
function mixPaints(list) {
  const K = [0, 0, 0],
    Sc = [0, 0, 0];
  for (const p of list) {
    const rgb = hexToRgb(p.hex),
      s = 1 + 19 * clamp((lum(p.hex) - 0.85) / 0.12);
    for (let i = 0; i < 3; i++) {
      const R = clamp(toLin(rgb[i]), 0.002, 0.998);
      K[i] += (p.w * s * (1 - R) * (1 - R)) / (2 * R);
      Sc[i] += p.w * s;
    }
  }
  return rgbToHex(
    ...K.map((k, i) => {
      const ks = k / Sc[i];
      return toSrgb(1 + ks - Math.sqrt(ks * ks + 2 * ks));
    }),
  );
}
function rr(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}
const store = {
  get(k, d) {
    try {
      const v = localStorage.getItem('openstudio_' + k);
      return v ? JSON.parse(v) : d;
    } catch (e) {
      return d;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem('openstudio_' + k, JSON.stringify(v));
      return true;
    } catch (e) {
      return false;
    }
  },
};
const mkCanvas = (w, h) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
};
function scaledCopy(src, maxSide) {
  const s = Math.min(1, maxSide / Math.max(src.width, src.height));
  const c = mkCanvas(Math.max(1, Math.round(src.width * s)), Math.max(1, Math.round(src.height * s)));
  c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
  return c;
}
// Decodes a photo but keeps at most 2048 px on its longest side: a 12-megapixel phone photo would otherwise hold
// ~48 MB of memory for as long as the app is open, and nothing here shows photos bigger than 2048.
async function loadPhotoBitmap(blob, maxSide = 2048) {
  const full = await createImageBitmap(blob),
    s = maxSide / Math.max(full.width, full.height);
  if (s >= 1) return full;
  try {
    const small = await createImageBitmap(full, {
      resizeWidth: Math.round(full.width * s),
      resizeHeight: Math.round(full.height * s),
      resizeQuality: 'high',
    });
    full.close();
    return small;
  } catch (e) {
    return full;
  }
}
// Turns a canvas into an image file (PNG/JPEG). Big canvases are encoded on a background thread (Web Worker),
// because encoding a mural on the main thread freezes the headset view for a moment. Falls back to toBlob.
const canvasBlobMain = (c, type = 'image/png', q) => new Promise((r) => c.toBlob(r, type, q));
const ENC = {
  w: null,
  id: 0,
  jobs: new Map(),
  broken:
    typeof Worker === 'undefined' ||
    typeof OffscreenCanvas === 'undefined' ||
    !OffscreenCanvas.prototype.convertToBlob,
};
function encWorker() {
  if (ENC.w) return ENC.w;
  const src = `onmessage=async e=>{const {id,bm,type,q}=e.data;try{const oc=new OffscreenCanvas(bm.width,bm.height);oc.getContext('2d').drawImage(bm,0,0);bm.close();postMessage({id,blob:await oc.convertToBlob({type,quality:q})});}catch(err){postMessage({id,err:String(err)});}};`;
  ENC.w = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
  ENC.w.onmessage = (e) => {
    const j = ENC.jobs.get(e.data.id);
    if (!j) return;
    ENC.jobs.delete(e.data.id);
    if (e.data.blob) j.res(e.data.blob);
    else {
      ENC.broken = true;
      canvasBlobMain(j.c, j.type, j.q).then(j.res);
    }
  };
  ENC.w.onerror = () => {
    ENC.broken = true;
    for (const j of ENC.jobs.values()) canvasBlobMain(j.c, j.type, j.q).then(j.res);
    ENC.jobs.clear();
  };
  return ENC.w;
}
async function canvasBlob(c, type = 'image/png', q) {
  if (ENC.broken || c.width * c.height < 1e6) return canvasBlobMain(c, type, q);
  try {
    const bm = await createImageBitmap(c),
      id = ++ENC.id;
    return await new Promise((res) => {
      ENC.jobs.set(id, { res, c, type, q });
      encWorker().postMessage({ id, bm, type, q }, [bm]);
    });
  } catch (e) {
    ENC.broken = true;
    return canvasBlobMain(c, type, q);
  }
}
function downloadBlob(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 8000);
}

// ================== data ==================
const PALETTES = {
  Artist: [
    ['Titanium White', '#f7f5ef'],
    ['Ivory Black', '#1c1b1a'],
    ["Payne's Gray", '#3d4852'],
    ['Cadmium Red', '#d1271f'],
    ['Alizarin Crimson', '#8e1b2e'],
    ['Cadmium Orange', '#ec7b1c'],
    ['Cadmium Yellow', '#f4c21a'],
    ['Lemon Yellow', '#f2e33b'],
    ['Yellow Ochre', '#c99434'],
    ['Burnt Sienna', '#8a4a26'],
    ['Burnt Umber', '#5a3a24'],
    ['Sap Green', '#4e6b2a'],
    ['Phthalo Green', '#0f5c4a'],
    ['Ultramarine Blue', '#23379a'],
    ['Cerulean Blue', '#2f7fc1'],
    ['Dioxazine Purple', '#4b2a6e'],
  ],
  Grays: Array.from({ length: 16 }, (_, i) => {
    const v = 1 - i / 15;
    return [
      'Value ' + (i + 1) + (i === 0 ? ' (white)' : i === 15 ? ' (black)' : ''),
      rgbToHex(v * 0.97 + 0.01, v * 0.96 + 0.01, v * 0.94 + 0.01),
    ];
  }),
  Spray: [
    ['Hot Pink', '#ff3e8a'],
    ['Electric Blue', '#1f6bff'],
    ['Lime', '#8ee02a'],
    ['Sunshine', '#ffd400'],
    ['Blaze Orange', '#ff7a00'],
    ['Violet', '#7b3cff'],
    ['Teal', '#00c2b2'],
    ['Fire Red', '#e8132a'],
    ['White', '#ffffff'],
    ['Black', '#111111'],
    ['Sky', '#7fd3ff'],
    ['Mint', '#9ff0c8'],
    ['Chrome', '#c0c6cc'],
    ['Brown', '#6b3e1f'],
    ['Peach', '#ffb38a'],
    ['Lavender', '#c6a7ff'],
  ],
  Drawing: [
    ['Vine Charcoal', '#1e1c1a'],
    ['Compressed Charcoal', '#0e0d0c'],
    ['Graphite 2H', '#8d8f93'],
    ['Graphite HB', '#5f6166'],
    ['Graphite 6B', '#2f3034'],
    ['White Chalk', '#f4f1ea'],
    ['Sanguine', '#a3452c'],
    ['Sepia', '#5b3b26'],
    ['Conté Bistre', '#6e4a33'],
    ['Gray Pastel', '#9a9792'],
    ['Ochre Pastel', '#c79a4a'],
    ['Rose Pastel', '#e2a1a8'],
    ['Sky Pastel', '#9cc3e4'],
    ['Sage Pastel', '#a7b88e'],
    ['Lilac Pastel', '#b7a3d6'],
    ['Peach Pastel', '#f0b994'],
  ],
};
const BRUSHES = [
  ['round', 'Round', 'acrylic'],
  ['flat', 'Flat', 'broad strokes'],
  ['bristle', 'Bristle', 'textured'],
  ['watercolor', 'Watercolor', 'glazes'],
  ['ink', 'Ink / Line', 'sketch'],
  ['pencil', 'Pencil', 'graphite'],
  ['charcoal', 'Charcoal', 'tone & pastel'],
  ['spray', 'Spray Can', 'murals'],
  ['blend', 'Blend', 'smudge'],
  ['eraser', 'Eraser', 'lift / erase'],
  ['paintball', 'Paintball', 'splat murals'],
  ['flame', 'Flamethrower', '🔥 fire art'],
];
const SIZES = {
  mini: { label: 'Mini', dims: '20×20 cm', w: 0.2, h: 0.2, kind: 'easel' },
  a4: { label: 'Paper A4', dims: '21×30 cm', w: 0.21, h: 0.297, kind: 'easel' },
  sketch: { label: 'Sketchbook', dims: '30×40 cm', w: 0.3, h: 0.4, kind: 'easel' },
  small: { label: 'Small', dims: '40×50 cm', w: 0.4, h: 0.5, kind: 'easel' },
  square: { label: 'Square', dims: '60×60 cm', w: 0.6, h: 0.6, kind: 'easel' },
  portrait: { label: 'Portrait', dims: '60×90 cm', w: 0.6, h: 0.9, kind: 'easel' },
  medium: { label: 'Medium', dims: '90×60 cm', w: 0.9, h: 0.6, kind: 'easel' },
  large: { label: 'Large', dims: '120×90 cm', w: 1.2, h: 0.9, kind: 'easel' },
  panorama: { label: 'Panorama', dims: '150×50 cm', w: 1.5, h: 0.5, kind: 'wall' },
  huge: { label: 'Wall Canvas', dims: '180×120 cm', w: 1.8, h: 1.2, kind: 'wall' },
  mural: { label: 'Mural', dims: '4×2.5 m', w: 4, h: 2.5, kind: 'mural', levels: 0 },
  bigmural: { label: 'Big Mural', dims: '7×3.5 m', w: 7, h: 3.5, kind: 'mural', levels: 1 },
  building: { label: 'Building', dims: '10×5 m', w: 10, h: 5, kind: 'mural', levels: 2 },
  block: { label: 'City Block', dims: '15×7.5 m', w: 15, h: 7.5, kind: 'mural', levels: 3 },
  tower: { label: 'Tower Wall', dims: '25×10 m', w: 25, h: 10, kind: 'mural', levels: 5 },
};
const SURFACES = [
  ['canvas', 'Canvas'],
  ['paper', 'Paper'],
  ['toned', 'Toned'],
  ['black', 'Black'],
  ['wood', 'Wood'],
  ['brick', 'Brick'],
  ['concrete', 'Concrete'],
];
const REFS = [
  ['none', 'None'],
  ['sphere', 'Sphere'],
  ['sunset', 'Sunset'],
  ['flower', 'Flower'],
  ['lettering', 'Lettering'],
  ['colorwheel', 'Color wheel'],
];
const ROOMS = [
  ['studio', 'Sunlit Studio', 'Warm loft with big windows'],
  ['plaza', 'City Plaza', 'Street murals & scaffolding'],
  ['city', '🏙 Paint the City', 'Mini-game: bring 5 walls to life'],
  ['gallery', 'Gallery Hall', 'Your private showcase'],
  ['rooftop', 'Sunset Rooftop', 'Golden-hour skyline'],
  ['forest', 'Forest Clearing', 'Lake & mountains'],
  ['beach', 'Tropical Beach', 'Waves, palms, warm sand'],
  ['zen', 'Zen Garden', 'Cherry blossoms & koi'],
  ['neon', 'Neon City Night', 'Rainy alley, glowing signs'],
  ['reef', 'Underwater Reef', 'Coral and fish'],
  ['moon', 'Moon Base', 'Earth in the sky'],
  ['islands', 'Floating Islands', 'Waterfall & rainbow'],
  ['greece', 'Santorini, Greece', 'White & blue cliffside village'],
  ['italy', 'Tuscany, Italy', 'Hills, cypress trees, villa'],
  ['france', 'Paris, France', 'Café boulevard & Eiffel Tower'],
  ['spain', 'Seville, Spain', 'Tiled courtyard & fountain'],
  ['theater', '🎭 Movie Theater', 'Giant screen for your videos'],
  ['backyard', '🌙 Backyard Cinema', 'Projector night under the stars'],
];
const LIGHTS = {
  room: { label: 'Room' },
  daylight: {
    label: 'Daylight',
    sky: '#f4f8ff',
    ground: '#8a8a8a',
    hi: 1.45,
    dir: '#ffffff',
    di: 1.8,
    tint: [1, 1, 1],
  },
  warm: {
    label: 'Warm lamp',
    sky: '#ffe2b8',
    ground: '#6b5640',
    hi: 0.9,
    dir: '#ffc98a',
    di: 1.1,
    tint: [1, 0.9, 0.76],
  },
  cool: {
    label: 'Overcast',
    sky: '#dfe9ff',
    ground: '#6c7480',
    hi: 1.15,
    dir: '#cfe0ff',
    di: 0.8,
    tint: [0.92, 0.97, 1.05],
  },
  golden: {
    label: 'Golden hour',
    sky: '#ffcf9a',
    ground: '#6b4a3a',
    hi: 1.0,
    dir: '#ff9f4a',
    di: 1.8,
    tint: [1.06, 0.88, 0.7],
  },
  night: {
    label: 'Night',
    sky: '#3a4466',
    ground: '#141418',
    hi: 0.3,
    dir: '#8aa0d0',
    di: 0.15,
    lamp: true,
    tint: [0.95, 0.82, 0.62],
  },
};
const CLAYS = [
  ['Terracotta', '#b9673f'],
  ['Gray clay', '#9a958d'],
  ['Porcelain', '#efece4'],
  ['Bronze', '#8c6a3a'],
  ['Marble', '#dcd8d0'],
  ['Obsidian', '#232226'],
  ['Jade', '#5e9a72'],
  ['Cobalt', '#3b5fb3'],
  ['Clear glass', '#e8f4ff', 'glass'],
  ['Blue glass', '#3b7bd6', 'glass'],
  ['Green glass', '#3fae6a', 'glass'],
  ['Amber glass', '#d98a2a', 'glass'],
  ['Ruby glass', '#c0283a', 'glass'],
  ['Smoke glass', '#5a5f6a', 'glass'],
];

const CHAR = {
  vine: {
    label: 'Vine',
    sub: 'soft, light, erasable',
    color: '#2a2724',
    alpha: 0.3,
    dens: 0.6,
    thr: 0.7,
    pres: 0.45,
    ds: 0.0012,
    cap: 40,
  },
  compressed: {
    label: 'Compressed',
    sub: 'dense, deep blacks',
    color: '#0e0d0c',
    alpha: 0.62,
    dens: 1.0,
    thr: 0.6,
    pres: 0.5,
    ds: 0.001,
    cap: 110,
  },
  cpencil: {
    label: 'Charcoal pencil',
    sub: 'fine lines & detail',
    color: '#151413',
    alpha: 0.7,
    dens: 1.6,
    thr: 0.55,
    pres: 0.4,
    ds: 0.0007,
    cap: 90,
  },
  white: {
    label: 'White charcoal',
    sub: 'lights on toned paper',
    color: '#f4f1ea',
    alpha: 0.5,
    dens: 0.8,
    thr: 0.62,
    pres: 0.45,
    ds: 0.0011,
    cap: 70,
  },
  sanguine: {
    label: 'Sanguine conté',
    sub: 'warm red-brown',
    color: '#a3452c',
    alpha: 0.5,
    dens: 0.9,
    thr: 0.6,
    pres: 0.45,
    ds: 0.001,
    cap: 80,
  },
};
const TOOTH_SCALE = { smooth: 0.7, medium: 1.3, rough: 2.4 };
const FRAMES = {
  none: { label: 'No frame' },
  black: { label: 'Gallery Black', w: 0.035, d: 0.03, col: '#151515' },
  oak: { label: 'Natural Oak', w: 0.045, d: 0.03, col: '#b88a55', wood: true },
  walnut: { label: 'Walnut', w: 0.05, d: 0.035, col: '#5a3a24', wood: true },
  gold: { label: 'Ornate Gold', w: 0.09, d: 0.05, col: '#c9a24a', metal: true, ornate: true },
  silver: { label: 'Brushed Silver', w: 0.04, d: 0.03, col: '#c4c8cc', metal: true },
  white: { label: 'White Modern', w: 0.03, d: 0.03, col: '#f2f2ee' },
  float: { label: 'Floater', w: 0.015, d: 0.045, col: '#222222', floater: true },
  barn: { label: 'Rustic Barn', w: 0.07, d: 0.03, col: '#7d6a58', wood: true, rough: true },
};
const MATS = { none: null, white: '#f5f3ee', cream: '#efe6d2', black: '#1a1a1a', gray: '#8d8a85' };
const DEFAULT_SET = {
  sfx: 0.7,
  amb: 0.45,
  speed: 1.8,
  snap: 30,
  haptics: true,
  panelScale: 1,
  upright: false,
  autoProgress: true,
  light: 'room',
  litCanvas: false,
  lamp: false,
  exportFrame: true,
  photoDownload: true,
  autosave: true,
  foveation: 1,
  resScale: 1,
  realGlass: false,
  fps: 0,
  autoQ: true,
  seated: false,
  smoothTurn: false,
  turnSpeed: 80,
  vignette: 0.5,
  buzz: 1,
};
let autosaveDirty = false; // set whenever the canvas changes; autosave.js saves it a little later
const S = {
  brush: 'round',
  sizeM: 0.02,
  flow: 0.9,
  color: '#23379a',
  h: 0,
  s: 0,
  v: 0,
  laser: false,
  brushHand: 'right',
  paletteSet: 'Artist',
  grid: 0,
  thirds: false,
  gray: false,
  ref: 'none',
  room: 'studio',
  canvasKey: 'medium',
  surfaceKey: 'canvas',
  puddle: [],
  myPaints: store.get('mypaints', []),
  lesson: 0,
  tab: 'paint',
  clearArm: 0,
  delArm: 0,
  level: 0,
  mode: 'paint',
  sculptTool: 'add',
  sculptR: 0.03,
  sculptStr: 0.5,
  clayColor: '#b9673f',
  sym: false,
  spin: false,
  libPage: 0,
  sel: null,
  stencil: { kind: 'star', cut: true, size: 0.4 },
  chMin: 10,
  clayGlass: false,
  ar: false,
  pb: { auto: true, random: false, drips: true, rate: 8, fire: false },
  fire: { coarse: false, wide: false },
  flat: false,
  scr: {
    on: false,
    width: 3,
    curved: false,
    pos: 'front',
    loop: true,
    vol: 0.8,
    muted: false,
    dim: true,
    hideCanvas: false,
    slideshow: false,
    interval: 5,
  },
  media: [],
  mediaId: null,
  mediaPage: 0,
  theater: null,
  libFilter: 'piece',
  photos: [],
  photoId: null,
  layer: { on: false, op: 0.5, scale: 1, x: 0, y: 0, flip: false, gray: false },
  refPos: 'auto',
  refH: 0.45,
  refCrop: true,
  mirror: false,
  char: { type: 'vine', hold: 'tip', tooth: 'medium', fill: true, dust: true },
  frame: 'none',
  mat: 'none',
  matW: 0.05,
  currentId: null,
  before: null,
  progress: [],
  strokeCount: 0,
  smooth: 0,
  psym: 'off',
  recent: store.get('recent', []),
  set: Object.assign({}, DEFAULT_SET, store.get('settings', {})),
};
const saveSettings = () => store.set('settings', S.set);
function curPhoto() {
  return S.photos.find((p) => p.id === S.photoId) || null;
}

// ================== renderer / scene ==================
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: false });
renderer.setClearColor(0x000000, 1);
// Shader error checking reads back each compile log, which makes the browser wait for every shader to finish (a freeze
// when a new world appears). Our shaders are three's built-in ones, so the check only costs time; add ?debug to turn it on.
renderer.debug.checkShaderErrors = /[?&]debug/.test(location.search);
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.xr.enabled = true;
document.body.appendChild(renderer.domElement);
const xrBar = document.createElement('div');
xrBar.id = 'xrbar';
document.body.appendChild(xrBar); // ENTER VR / START AR buttons are added by xrsession.js
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.02, 400);
const rig = new THREE.Group();
scene.add(rig);
rig.add(camera);
camera.position.set(0, 1.6, 0);
const hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1.2);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffffff, 1.5);
sun.position.set(5, 10, 4);
scene.add(sun);
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});
const MAXTEX = Math.min(4096, renderer.capabilities.maxTextureSize || 4096);
const lam = (c, o = {}) => new THREE.MeshLambertMaterial({ color: c, ...o });
const basic = (c, o = {}) => new THREE.MeshBasicMaterial({ color: c, ...o });
// Free GPU memory for everything under a group before removing it. Materials/textures flagged userData.keep are shared caches and survive.
function disposeObj(o, skip) {
  for (const c of o.children) if (!skip || !skip.has(c)) disposeObj(c, skip);
  if (o.isInstancedMesh) o.dispose();
  if (o.geometry) o.geometry.dispose();
  for (const m of Array.isArray(o.material) ? o.material : o.material ? [o.material] : []) {
    if (m.userData.keep) continue;
    for (const k in m) {
      const v = m[k];
      if (v && v.isTexture && !v.userData.keep) v.dispose();
    }
    m.dispose();
  }
}
function clearGroup(g, skip) {
  for (const c of g.children) if (!skip || !skip.has(c)) disposeObj(c, skip);
  g.clear();
}

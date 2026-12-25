'use strict';
// surface.js — The paint canvas (layers composited into one texture), every brush, and the paintball gun.

// ================== paint surface ==================
const surf = {
  canvas: document.createElement('canvas'),
  base: document.createElement('canvas'),
  w: 0.9,
  h: 0.6,
  rev: 0, // goes up whenever the painting changes
  pxW: 1024,
  pxH: 683,
  ppm: 1000,
  undo: [],
  redo: [],
  dr: null,
  full: true,
  tex: null,
  pattern: null,
  undoBytes: 0,
  pend: null,
  pre: null, // the active layer as it was at the last snapshot()
  preL: null, // which layer that is
  preOld: null, // one flag per tile: 1 = this part of `pre` is out of date
  mipStale: false,
  mipT: 0,
  strip: null, // next row to send while a big canvas is on its way to the graphics chip
  preview: null,
};
surf.ctx = surf.canvas.getContext('2d', { willReadFrequently: true });
surf.bctx = surf.base.getContext('2d');
surf.L0 = { canvas: surf.canvas, ctx: surf.ctx, visible: true, opacity: 1 };
surf.layers = [surf.L0];
surf.active = 0;
surf.disp = document.createElement('canvas');
surf.dctx = surf.disp.getContext('2d', { willReadFrequently: true });
surf.mask = document.createElement('canvas');
surf.mctx = surf.mask.getContext('2d');
surf.maskHas = false;
surf.protect = null;
surf.maskTex = null;
function composite(x0, y0, w, h) {
  const d = surf.dctx;
  d.globalCompositeOperation = 'source-over';
  d.globalAlpha = 1;
  d.clearRect(x0, y0, w, h);
  for (const L of surf.layers) {
    if (!L.visible) continue;
    d.globalAlpha = L.opacity;
    d.drawImage(L.canvas, x0, y0, w, h, x0, y0, w, h);
  }
  d.globalAlpha = 1;
}
function dirtyRect(x0, y0, x1, y1) {
  const d = surf.dr || (surf.dr = { x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9 });
  d.x0 = Math.min(d.x0, x0);
  d.y0 = Math.min(d.y0, y0);
  d.x1 = Math.max(d.x1, x1);
  d.y1 = Math.max(d.y1, y1);
  growPend(x0, y0, x1, y1);
  markTiles(x0, y0, x1, y1);
  autosaveDirty = true;
  const AL = surf.layers[surf.active];
  if (AL) AL.changed = true;
}
// Remembers which tiles were painted on, so snapshot() only has to copy those.
const TILE = 256;
const tileCols = () => Math.ceil(surf.pxW / TILE);
function markTiles(x0, y0, x1, y1) {
  if (!surf.preOld) return;
  const cols = tileCols(),
    rows = Math.ceil(surf.pxH / TILE),
    c1 = Math.min(cols - 1, Math.floor(x1 / TILE)),
    r1 = Math.min(rows - 1, Math.floor(y1 / TILE));
  for (let r = Math.max(0, Math.floor(y0 / TILE)); r <= r1; r++)
    for (let c = Math.max(0, Math.floor(x0 / TILE)); c <= c1; c++) surf.preOld[r * cols + c] = 1;
}
function markDirty(x, y, r) {
  dirtyRect(x - r, y - r, x + r, y + r);
}
// The open undo step remembers the rectangle that changed since snapshot().
function growPend(x0, y0, x1, y1) {
  const p = surf.pend;
  if (!p) return;
  const b = p.sb || (p.sb = { x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9 });
  b.x0 = Math.min(b.x0, x0);
  b.y0 = Math.min(b.y0, y0);
  b.x1 = Math.max(b.x1, x1);
  b.y1 = Math.max(b.y1, y1);
}
// Canvases bigger than this are sent to the graphics chip a strip per frame, so big murals don't freeze the view.
const BIG_CANVAS = 2.5e6,
  STRIP_PX = 1e6;
function uploadSurface() {
  const tex = surf.tex,
    W = surf.pxW,
    H = surf.pxH,
    big = W * H > BIG_CANVAS;
  if (surf.full) {
    growPend(0, 0, W, H);
    surf.preL = null;
    autosaveDirty = true;
    for (const L of surf.layers) L.changed = true;
    surf.dr = { x0: 0, y0: 0, x1: W, y1: H };
  }
  const d = surf.dr;
  if (d) {
    surf.rev++;
    const x0 = clamp(Math.floor(d.x0), 0, W),
      y0 = clamp(Math.floor(d.y0), 0, H),
      w = clamp(Math.ceil(d.x1), 0, W) - x0,
      h = clamp(Math.ceil(d.y1), 0, H) - y0,
      most = surf.full || w * h > W * H * 0.5;
    surf.dr = null;
    surf.full = false;
    if (w > 0 && h > 0) {
      if (surf.protect) {
        surf.ctx.globalCompositeOperation = 'source-over';
        surf.ctx.globalAlpha = 1;
        surf.ctx.drawImage(surf.protect, x0, y0, w, h, x0, y0, w, h);
      }
      composite(x0, y0, w, h);
      if (most && big) surf.strip = 0;
      else if (most || !uploadRect(tex, surf.disp, x0, y0, w, h)) {
        if (surf.strip == null) tex.needsUpdate = true;
      } else if (surf.strip == null) {
        surf.mipStale = true;
        if (performance.now() - surf.mipT > 250) refreshMips();
      }
    }
  }
  if (surf.strip != null) uploadStrip();
}
function uploadStrip() {
  const W = surf.pxW,
    H = surf.pxH,
    map = surfMat.uniforms.map;
  // a brand-new canvas: show a small copy of it while the sharp one is on its way
  if (surf.strip === 0 && !renderer.properties.get(surf.tex).__webglTexture) {
    reserveTexture(surf.tex);
    surf.preview = new THREE.CanvasTexture(scaledCopy(surf.disp, 600));
    surf.preview.colorSpace = THREE.SRGBColorSpace;
    map.value = surf.preview;
  }
  const y = surf.strip,
    h = Math.min(H - y, Math.ceil(STRIP_PX / W));
  uploadRect(surf.tex, surf.disp, 0, y, W, h);
  surf.strip = y + h;
  if (surf.strip < H) return;
  surf.strip = null;
  refreshMips();
  map.value = surf.tex;
  dropPreview();
}
function dropPreview() {
  if (surf.preview) surf.preview.dispose();
  surf.preview = null;
}
// Rebuilding mipmaps for a big canvas every frame is costly; up close only the full-res level shows, so refresh the smaller levels ~4x/sec and once when painting pauses.
function refreshMips() {
  rebuildMips(surf.tex);
  surf.mipStale = false;
  surf.mipT = performance.now();
}
const overlayVS = `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`;
const overlayFS = `
uniform sampler2D map; uniform float uGray; uniform float uGrid; uniform float uThirds; uniform vec3 uTint;
uniform sampler2D uFire; uniform float uFireOn; uniform sampler2D uMask; uniform float uMaskOn; uniform sampler2D uLayer; uniform float uLayerOp; uniform vec4 uLayerXf; uniform float uLayerFlip; uniform float uLayerGray;
varying vec2 vUv;
float lineAt(float v,float n){ if(n<0.5) return 0.0; float x=v*n; float f=fract(x); float w=fwidth(x)*1.3; return 1.0-smoothstep(0.0,w,min(f,1.0-f)); }
void main(){
  vec3 col=texture2D(map,vUv).rgb*uTint;
  if(uLayerOp>0.001){ vec2 r=(vUv-0.5-uLayerXf.zw)/uLayerXf.xy+0.5; if(uLayerFlip>0.5) r.x=1.0-r.x;
    if(r.x>=0.0&&r.x<=1.0&&r.y>=0.0&&r.y<=1.0){ vec3 lc=texture2D(uLayer,r).rgb; if(uLayerGray>0.5) lc=vec3(dot(lc,vec3(0.2126,0.7152,0.0722))); col=mix(col,lc,uLayerOp); } }
  if(uGray>0.5){ float l=dot(col,vec3(0.2126,0.7152,0.0722)); col=vec3(l); }
  col+=texture2D(uFire,vUv).rgb*uFireOn*1.7;
  col=mix(col,vec3(0.24,0.56,0.9),texture2D(uMask,vUv).a*0.6*uMaskOn);
  float g=max(lineAt(vUv.x,uGrid),lineAt(vUv.y,uGrid));
  col=mix(col,vec3(0.1,0.55,1.0),g*0.8);
  float t=max(lineAt(vUv.x,3.0*uThirds),lineAt(vUv.y,3.0*uThirds));
  col=mix(col,vec3(1.0,0.25,0.6),t*0.75);
  gl_FragColor=vec4(col,1.0);
  #include <colorspace_fragment>
}`;
let BLANK = null;
function overlayMat() {
  if (!BLANK) {
    BLANK = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
    BLANK.needsUpdate = true;
  }
  return new THREE.ShaderMaterial({
    uniforms: {
      map: { value: null },
      uGray: { value: 0 },
      uGrid: { value: 0 },
      uThirds: { value: 0 },
      uTint: { value: new THREE.Vector3(1, 1, 1) },
      uLayer: { value: BLANK },
      uLayerOp: { value: 0 },
      uLayerXf: { value: new THREE.Vector4(1, 1, 0, 0) },
      uLayerFlip: { value: 0 },
      uLayerGray: { value: 0 },
      uFire: { value: BLANK },
      uFireOn: { value: 0 },
      uMask: { value: BLANK },
      uMaskOn: { value: 0 },
    },
    vertexShader: overlayVS,
    fragmentShader: overlayFS,
  });
}
const surfMat = overlayMat();
const surfaceRoot = new THREE.Group();
scene.add(surfaceRoot);
const surfMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), surfMat);
surfaceRoot.add(surfMesh);
const BACK_EASEL = lam('#e2dccf'),
  BACK_MURAL = lam('#8d8a85');
const backing = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), BACK_EASEL);
surfaceRoot.add(backing);
const stand = new THREE.Group();
surfaceRoot.add(stand);
const frameGroup = new THREE.Group();
surfaceRoot.add(frameGroup);
const lampLight = new THREE.PointLight(0xffc98a, 3, 5, 1.5);
surfaceRoot.add(lampLight);
const lampBulb = new THREE.Mesh(new THREE.SphereGeometry(0.04, 12, 8), basic('#fff1cc'));
lampLight.add(lampBulb);
const ring = new THREE.Mesh(
  new THREE.RingGeometry(0.8, 1, 40),
  basic('#ffffff', { transparent: true, opacity: 0.85 }),
);
ring.visible = false;
surfMesh.add(ring);
ring.add(
  new THREE.Mesh(new THREE.RingGeometry(1, 1.18, 40), basic('#000000', { transparent: true, opacity: 0.6 })),
);

// paper grain for charcoal & pencil (paper "tooth")
const GRAIN = new Float32Array(65536);
{
  const r = mulberry32(77),
    coarse = new Float32Array(64 * 64).map(() => r());
  for (let y = 0; y < 256; y++)
    for (let x = 0; x < 256; x++) {
      const gx = x / 4,
        gy = y / 4,
        ix = Math.floor(gx),
        iy = Math.floor(gy),
        fx = gx - ix,
        fy = gy - iy,
        c = (i, j) => coarse[(j & 63) * 64 + (i & 63)];
      const v =
        (c(ix, iy) * (1 - fx) + c(ix + 1, iy) * fx) * (1 - fy) +
        (c(ix, iy + 1) * (1 - fx) + c(ix + 1, iy + 1) * fx) * fy;
      GRAIN[y * 256 + x] = v * 0.55 + r() * 0.45;
    }
}

// Draws the paper, wood, brick… onto c. It pauses (yield) now and then, so a big one can be spread over many frames.
function* paperSteps(c, key, W, H, ppm) {
  const rnd = mulberry32(7);
  c.globalAlpha = 1;
  const speck = function* (n, cols, a, sz) {
    c.globalAlpha = a;
    for (let i = 0; i < n; i++) {
      if (i % 2000 === 1999) {
        yield;
        c.globalAlpha = a;
      }
      c.fillStyle = cols[i % cols.length];
      const s = sz * (0.5 + rnd());
      c.fillRect(rnd() * W, rnd() * H, s, s);
    }
    c.globalAlpha = 1;
  };
  switch (key) {
    case 'canvas': {
      c.fillStyle = '#f3efe6';
      c.fillRect(0, 0, W, H);
      const st = Math.max(2, ppm * 0.0015);
      c.globalAlpha = 0.03;
      for (let x = 0; x < W; x += st) {
        c.fillStyle = rnd() < 0.5 ? '#000' : '#fff';
        c.fillRect(x, 0, st * 0.5, H);
      }
      for (let y = 0; y < H; y += st) {
        c.fillStyle = rnd() < 0.5 ? '#000' : '#fff';
        c.fillRect(0, y, W, st * 0.5);
      }
      c.globalAlpha = 1;
      break;
    }
    case 'paper':
      c.fillStyle = '#fbf8f1';
      c.fillRect(0, 0, W, H);
      yield* speck((W * H) / 300, ['#000', '#c9b9a0'], 0.05, 1.5);
      break;
    case 'toned':
      c.fillStyle = '#c9a77a';
      c.fillRect(0, 0, W, H);
      yield* speck((W * H) / 200, ['#8a6b45', '#e8d2b0'], 0.12, 2);
      break;
    case 'wood': {
      c.fillStyle = '#d8b688';
      c.fillRect(0, 0, W, H);
      c.lineWidth = Math.max(1, ppm * 0.0015);
      const nl = Math.max(40, Math.min(400, H / (ppm * 0.012)));
      for (let i = 0; i < nl; i++) {
        const y0 = rnd() * H;
        c.strokeStyle = `rgba(${(120 + rnd() * 40) | 0},${(80 + rnd() * 30) | 0},${(40 + rnd() * 20) | 0},${0.15 + rnd() * 0.2})`;
        c.beginPath();
        c.moveTo(0, y0);
        for (let x = 0; x <= W; x += W / 40)
          c.lineTo(
            x,
            y0 + Math.sin((x / W) * 6 + i) * ppm * 0.01 + Math.sin((x / W) * 23 + i * 3) * ppm * 0.002,
          );
        c.stroke();
      }
      yield* speck((W * H) / 500, ['#8a6440'], 0.15, 2);
      break;
    }
    case 'black':
      c.fillStyle = '#18181b';
      c.fillRect(0, 0, W, H);
      yield* speck((W * H) / 400, ['#333'], 0.3, 1.5);
      break;
    case 'brick': {
      c.fillStyle = '#b8b0a3';
      c.fillRect(0, 0, W, H);
      const bw = 0.215 * ppm,
        bh = 0.065 * ppm,
        m = Math.max(1, 0.01 * ppm),
        cols = ['#9c4a35', '#a85a40', '#8e3f2e', '#b0634a', '#93503a', '#7f3a2b'];
      let row = 0;
      for (let y = 0; y < H; y += bh + m, row++)
        for (let x = (-(row % 2) * bw) / 2; x < W; x += bw + m) {
          c.fillStyle = cols[Math.floor(rnd() * cols.length)];
          c.fillRect(x, y, bw, bh);
        }
      yield* speck((W * H) / 150, ['#000', '#fff'], 0.06, 2);
      break;
    }
    case 'concrete': {
      c.fillStyle = '#a19e98';
      c.fillRect(0, 0, W, H);
      yield* speck((W * H) / 120, ['#7d7a75', '#c3c0ba'], 0.25, 2);
      for (let i = 0; i < 24; i++) {
        const x = rnd() * W,
          y = rnd() * H,
          r = (0.2 + rnd() * 0.6) * ppm;
        const g = c.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, 'rgba(60,55,50,0.08)');
        g.addColorStop(1, 'rgba(60,55,50,0)');
        c.fillStyle = g;
        c.fillRect(x - r, y - r, 2 * r, 2 * r);
      }
      break;
    }
  }
}
function drawBase() {
  for (const _ of paperSteps(surf.bctx, S.surfaceKey, surf.pxW, surf.pxH, surf.ppm));
}
function canvasPixels(key) {
  const sz = SIZES[key];
  const maxDim = Math.max(sz.w, sz.h);
  let longPx = Math.round(Math.min(MAXTEX, Math.max(1024, maxDim * 1300)));
  let pxW = sz.w >= sz.h ? longPx : Math.round((longPx * sz.w) / sz.h),
    pxH = sz.h > sz.w ? longPx : Math.round((longPx * sz.h) / sz.w);
  if (pxW * pxH > 8e6) {
    const k = Math.sqrt(8e6 / (pxW * pxH));
    pxW = Math.round(pxW * k);
    pxH = Math.round(pxH * k);
  }
  return [pxW, pxH];
}
// Picking a canvas in the menu. A big one takes a moment to make, so its paper is prepared a little per frame while
// the old canvas stays up; then the new one appears and done() runs.
let paperJob = null;
function newCanvas(canvasKey, surfaceKey, done, before) {
  const [W, H] = canvasPixels(canvasKey),
    swap = (paper) => {
      if (before) before();
      S.canvasKey = canvasKey;
      S.surfaceKey = surfaceKey;
      createSurface(paper);
      done();
    };
  paperJob = null;
  if (W * H <= BIG_CANVAS) return swap();
  const paper = mkCanvas(W, H),
    steps = paperSteps(paper.getContext('2d'), surfaceKey, W, H, W / SIZES[canvasKey].w);
  paperJob = { steps, finish: () => swap(paper) };
  toast('Getting your canvas ready…');
}
function paperTick() {
  const job = paperJob,
    end = performance.now() + 3;
  if (!job) return;
  do {
    if (job.steps.next().done) {
      paperJob = null;
      job.finish();
      return;
    }
  } while (performance.now() < end);
}
// paper: an already drawn background to use (from newCanvas)
function createSurface(paper) {
  paperJob = null;
  cityBeforeSwap();
  if (AUTO.saving) surf.L0 = makeLayer(); // the old one is still being saved
  const sz = SIZES[S.canvasKey],
    [pxW, pxH] = canvasPixels(S.canvasKey);
  Object.assign(surf, {
    key: S.canvasKey,
    paperKey: S.surfaceKey,
    w: sz.w,
    h: sz.h,
    pxW,
    pxH,
    ppm: pxW / sz.w,
    undo: [],
    redo: [],
    undoBytes: 0,
    pend: null,
    dr: null,
    full: true,
  });
  surf.layers = [surf.L0];
  surf.active = 0;
  surf.canvas = surf.L0.canvas;
  surf.ctx = surf.L0.ctx;
  surf.L0.visible = true;
  surf.L0.opacity = 1;
  surf.canvas.width = surf.base.width = surf.disp.width = pxW;
  surf.canvas.height = surf.base.height = surf.disp.height = pxH;
  surf.mask.width = Math.ceil(pxW / 2);
  surf.mask.height = Math.ceil(pxH / 2);
  surf.maskHas = false;
  surf.protect = null;
  if (surf.maskTex) surf.maskTex.dispose();
  surf.maskTex = new THREE.CanvasTexture(surf.mask);
  surfMat.uniforms.uMask.value = surf.maskTex;
  surfMat.uniforms.uMaskOn.value = 0;
  if (paper) {
    surf.base = paper;
    surf.bctx = paper.getContext('2d');
  } else drawBase();
  surf.ctx.drawImage(surf.base, 0, 0);
  surf.pattern = surf.ctx.createPattern(surf.base, 'no-repeat');
  surf.tw = Math.ceil(pxW / 4);
  surf.tooth = new Uint8Array(surf.tw * Math.ceil(pxH / 4));
  initFire();
  if (surf.tex) surf.tex.dispose();
  surf.tex = new THREE.CanvasTexture(surf.disp);
  surf.tex.colorSpace = THREE.SRGBColorSpace;
  surf.tex.anisotropy = 4;
  surfMat.uniforms.map.value = surf.tex;
  surfMesh.geometry.dispose();
  surfMesh.geometry = new THREE.PlaneGeometry(sz.w, sz.h);
  surf.strip = null;
  surf.preL = null;
  dropPreview();
  S.currentId = null;
  S.level = 0;
  rig.position.y = 0;
  PB.drips.length = 0;
  resetHistory(surf.base);
  drawReference();
  TL.frames = [];
  if (!MP.applying) mpSend({ t: 'cv', k: S.canvasKey, sf: S.surfaceKey });
}
function resetHistory(from = surf.disp) {
  S.before = scaledCopy(from, 1200);
  S.progress = [scaledCopy(from, 600)];
  S.strokeCount = 0;
}
function applyProtect() {
  if (!surf.protect) return;
  surf.preL = null; // this draws on the whole layer
  surf.ctx.globalCompositeOperation = 'source-over';
  surf.ctx.globalAlpha = 1;
  surf.ctx.drawImage(surf.protect, 0, 0);
}
// Undo stores only the part of a layer that each edit changed, so even big murals get dozens of steps.
// snapshot() copies the active layer into one reusable canvas (surf.pre) and opens a pending step; drawing grows its
// rectangle (growPend); the next snapshot() or undo() crops just that rectangle out of surf.pre.
// surf.pre is kept between strokes: only the tiles painted on since the last time are copied again.
const UNDO_BUDGET = 160e6,
  UNDO_MAX = 100,
  UNDO_RAW = 4;
// Older undo steps are squeezed into PNG in the background (lossless, usually 5–20× smaller); the newest UNDO_RAW stay
// as plain pixels so Undo is instant. When you undo back to a squeezed step, the next one is unpacked ahead of time.
function undoCompress() {
  const u = surf.undo;
  for (let i = 0; i < u.length - UNDO_RAW; i++) {
    const e = u[i];
    if (e.blob) {
      if (e.c) {
        e.c.close?.();
        e.c = null;
        surf.undoBytes += e.zbytes - e.bytes;
        e.bytes = e.zbytes;
      }
      continue;
    }
    if (e.zipping || !e.c || e.w * e.h < 4096) continue;
    e.zipping = true;
    canvasBlob(e.c, 'image/png').then(
      (b) => {
        e.zipping = false;
        if (!b || !e.c || !surf.undo.includes(e) || surf.undo.length - surf.undo.indexOf(e) <= UNDO_RAW)
          return;
        e.blob = b;
        e.zbytes = b.size + fireBytes(e.fire);
        e.c = null;
        surf.undoBytes += e.zbytes - e.bytes;
        e.bytes = e.zbytes;
      },
      () => {
        e.zipping = false;
      },
    );
  }
}
function undoUnpack(e) {
  if (e.c || !e.blob) return Promise.resolve();
  if (!e.dec)
    e.dec = createImageBitmap(e.blob).then((bm) => {
      e.dec = null;
      if (e.c) return;
      e.c = bm;
      const raw = e.w * e.h * 4 + fireBytes(e.fire);
      if (surf.undo.includes(e)) {
        surf.undoBytes += raw - e.bytes;
      }
      e.bytes = raw;
    });
  return e.dec;
}
const fireBytes = (f) => (f ? f.fuel.byteLength + f.type.byteLength + f.state.byteLength : 0);
// Browsers put drawing off until the result is needed. While a copy out of a big canvas is still waiting, painting on
// that canvas makes the browser duplicate all of it. Reading one pixel makes the copy happen now.
const settle = (ctx) => ctx.getImageData(0, 0, 1, 1);
function snapshot() {
  applyProtect();
  commitUndo();
  const W = surf.pxW,
    H = surf.pxH;
  if (!surf.pre || surf.pre.width !== W || surf.pre.height !== H) {
    surf.pre = mkCanvas(W, H);
    surf.prectx = surf.pre.getContext('2d', { willReadFrequently: true });
    surf.preOld = new Uint8Array(tileCols() * Math.ceil(H / TILE));
    surf.preL = null;
  }
  surf.prectx.globalCompositeOperation = 'source-over';
  surf.prectx.globalAlpha = 1;
  const L = surf.layers[surf.active];
  if (surf.full || surf.preL !== L) {
    surf.prectx.clearRect(0, 0, W, H);
    surf.prectx.drawImage(surf.canvas, 0, 0);
  } else {
    const cols = tileCols();
    surf.preOld.forEach((old, i) => {
      if (!old) return;
      const x = (i % cols) * TILE,
        y = Math.floor(i / cols) * TILE,
        w = Math.min(TILE, W - x),
        h = Math.min(TILE, H - y);
      surf.prectx.clearRect(x, y, w, h);
      surf.prectx.drawImage(surf.canvas, x, y, w, h, x, y, w, h);
    });
  }
  settle(surf.prectx);
  surf.preL = L;
  surf.preOld.fill(0);
  surf.pend = { L: surf.active, sb: null, fire: fireSnap() };
  surf.redo.length = 0;
  surf.protect = makeProtect();
}
function commitUndo() {
  const p = surf.pend;
  if (!p) return;
  surf.pend = null;
  const b = p.sb;
  if (!b) return;
  const W = surf.pxW,
    H = surf.pxH;
  const x = clamp(Math.floor(b.x0), 0, W),
    y = clamp(Math.floor(b.y0), 0, H),
    w = clamp(Math.ceil(b.x1), 0, W) - x,
    h = clamp(Math.ceil(b.y1), 0, H) - y;
  if (w <= 0 || h <= 0) return;
  const c = mkCanvas(w, h);
  const cx = c.getContext('2d', { willReadFrequently: true });
  cx.drawImage(surf.pre, x, y, w, h, 0, 0, w, h);
  settle(cx);
  const e = { L: p.L, x, y, w, h, c, fire: p.fire, bytes: w * h * 4 + fireBytes(p.fire) };
  surf.undo.push(e);
  surf.undoBytes += e.bytes;
  while (surf.undo.length > UNDO_MAX || (surf.undoBytes > UNDO_BUDGET && surf.undo.length > 1))
    surf.undoBytes -= surf.undo.shift().bytes;
  undoCompress();
}
// Swap a stored rectangle with what's on the layer now; the current pixels become the opposite (redo/undo) step.
function restore(from, to) {
  PB.drips.length = 0;
  const e = from.pop(),
    L = surf.layers[e.L] || surf.L0,
    cur = mkCanvas(e.w, e.h);
  cur.getContext('2d').drawImage(L.canvas, e.x, e.y, e.w, e.h, 0, 0, e.w, e.h);
  const fire = fireSnap();
  L.ctx.globalCompositeOperation = 'source-over';
  L.ctx.globalAlpha = 1;
  L.ctx.clearRect(e.x, e.y, e.w, e.h);
  L.ctx.drawImage(e.c, e.x, e.y);
  fireRestore(e.fire);
  const n = { L: e.L, x: e.x, y: e.y, w: e.w, h: e.h, c: cur, fire, bytes: e.w * e.h * 4 + fireBytes(fire) };
  to.push(n);
  if (from === surf.undo) {
    surf.undoBytes -= e.bytes;
  } else {
    surf.undoBytes += n.bytes;
  }
  dirtyRect(e.x, e.y, e.x + e.w, e.y + e.h);
  L.changed = true;
  surf.protect = makeProtect();
}
function undo() {
  if (S.mode === 'sculpt') return sculptUndo();
  if (S.mode === 'paint' && S.brush === 'air') return airUndo();
  if (stroke.active) endStroke();
  commitUndo();
  if (!surf.undo.length) {
    toast('Nothing to undo');
    return;
  }
  const top = surf.undo[surf.undo.length - 1];
  // a squeezed step that isn't unpacked yet: unpack, then undo (extra presses meanwhile are queued)
  if (!top.c) {
    surf.undoWait = (surf.undoWait || 0) + 1;
    const u = surf.undo;
    for (let i = 1; i <= Math.min(u.length, surf.undoWait + 1); i++) undoUnpack(u[u.length - i]);
    if (surf.undoWait === 1)
      undoUnpack(top).then(() => {
        const n = surf.undoWait;
        surf.undoWait = 0;
        for (let i = 0; i < n; i++) undo();
      });
    return;
  }
  restore(surf.undo, surf.redo);
  toast('Undo');
  SFX.undo();
  const u = surf.undo;
  for (let i = 1; i <= Math.min(2, u.length); i++) undoUnpack(u[u.length - i]);
}
function redo() {
  if (surf.pend && surf.pend.sb) return;
  if (surf.redo.length) {
    restore(surf.redo, surf.undo);
    toast('Redo');
    SFX.redo();
  }
}
function fixDrawing() {
  surf.bctx.globalCompositeOperation = 'source-over';
  surf.bctx.globalAlpha = 1;
  surf.bctx.drawImage(surf.canvas, 0, 0);
  surf.pattern = surf.ctx.createPattern(surf.base, 'no-repeat');
  for (let i = 0; i < surf.tooth.length; i++) surf.tooth[i] >>= 1;
  noiseBurst(0.9, 'highpass', 3000, 0.3);
  toast('Fixed! Erasers now only lift marks made after this.');
}
function clearSurface() {
  snapshot();
  surf.protect = null;
  surf.ctx.globalAlpha = 1;
  surf.ctx.globalCompositeOperation = 'source-over';
  if (surf.active === 0) {
    drawBase(); // same paper as before: its texture always comes out identical
    surf.pattern = surf.ctx.createPattern(surf.base, 'no-repeat');
    surf.tooth.fill(0);
    if (F) {
      F.fuel.fill(0);
      F.type.fill(0);
      F.state.fill(0);
      F.t.fill(0);
      F.heat.fill(0);
      fireAll();
      F.active = true;
    }
    surf.ctx.drawImage(surf.base, 0, 0);
  } else surf.ctx.clearRect(0, 0, surf.pxW, surf.pxH);
  surf.full = true;
  surf.protect = makeProtect();
  toast(surf.active ? 'Layer cleared — Undo brings it back' : 'Cleared — Undo brings it back');
  SFX.paper();
}

// ================== brushes ==================
// `stroke` is the stroke being drawn (yours, or a friend's in multiplayer). Mirror painting draws extra copies,
// each with its own state in stroke.mir; smoothing keeps a trailing point in stroke.sx/sy.
let stroke = {
  active: false,
  has: false,
  x: 0,
  y: 0,
  rem: 0,
  bristles: [],
  lx: null,
  ly: null,
  sx: null,
  sy: null,
  mir: [{}, {}, {}],
};
let sndT = '',
  sndL = 0;
function beginStroke() {
  if (!MP.applying) {
    snapshot();
    cityMark(S.brush, S.color);
  }
  stroke.active = true;
  stroke.has = false;
  stroke.rem = 0;
  stroke.lx = null;
  stroke.sx = null;
  stroke.tapeA = null;
  stroke.stDone = false;
  const r = Math.random,
    [h, s, v] = rgbToHsv(...hexToRgb(S.color));
  stroke.bristles = [];
  for (let i = 0; i < 16; i++) {
    const a = r() * TAU,
      d = Math.sqrt(r());
    stroke.bristles.push({
      ox: Math.cos(a) * d,
      oy: Math.sin(a) * d * 0.45,
      s: 0.12 + r() * 0.16,
      col: hsvToHex(h, clamp(s + (r() - 0.5) * 0.12), clamp(v + (r() - 0.5) * 0.16)),
    });
  }
  if (!stroke.mir) stroke.mir = [{}, {}, {}];
  for (const m of stroke.mir) Object.assign(m, { has: false, rem: 0, lx: null, bristles: stroke.bristles });
  if (!MP.applying && !NO_COLOR[S.brush]) addRecent(S.color);
}
// Pen lifted off the canvas mid-stroke (desktop): the next point starts a fresh line.
function liftStroke() {
  stroke.has = false;
  stroke.sx = null;
  if (stroke.mir) for (const m of stroke.mir) m.has = false;
}
const NO_COLOR = {
  blend: 1,
  eraser: 1,
  finger: 1,
  stump: 1,
  chamois: 1,
  kneaded: 1,
  tape: 1,
  stencil: 1,
  powder: 1,
  gas: 1,
  flame: 1,
  ember: 1,
  paintball: 1,
  air: 1,
};
function addRecent(hex) {
  const r = S.recent;
  const i = r.indexOf(hex);
  if (i === 0) return;
  if (i > 0) r.splice(i, 1);
  r.unshift(hex);
  r.length = Math.min(r.length, 10);
  store.set('recent', r);
  P.dirty = true;
}
function endStroke() {
  if (!stroke.active) return;
  if (TOUCH_TOOLS[S.brush]) return touchToolEnd();
  applyProtect();
  if (S.brush === 'tape' && stroke.tapeA) commitTape();
  if (!MP.applying) {
    mpSend({ t: 'e' });
    setTimeout(tlCapture, 30);
  }
  stroke.active = false;
  stroke.has = false;
  S.strokeCount++;
  if (S.set.autoProgress && S.strokeCount % 12 === 0) captureProgress();
}
function captureProgress() {
  S.progress.push(scaledCopy(surf.disp, 600));
  if (S.progress.length > 30) S.progress.splice(1, 1);
}
const radiusPx = (pr) => Math.max(0.6, S.sizeM * 0.5 * surf.ppm * (0.35 + 0.65 * pr));
const SPACING = {
  round: 0.15,
  flat: 0.12,
  bristle: 0.08,
  watercolor: 0.2,
  blend: 0.15,
  eraser: 0.15,
  charcoal: 0.25,
  pencil: 0.3,
  finger: 0.22,
  stump: 0.2,
  chamois: 0.25,
  kneaded: 0.2,
  ember: 0.15,
};
const sprayLike = (b) => b === 'spray' || b === 'powder' || b === 'gas';
// The paint under the brush is picked up into a small canvas first. Drawing the big canvas onto itself would make the
// browser duplicate all of it for every dab.
const smudgeC = mkCanvas(1, 1),
  smudgeX = smudgeC.getContext('2d', { willReadFrequently: true });
function smudge(x, y, r, a) {
  if (!stroke.has) return;
  const c = surf.ctx;
  c.save();
  c.beginPath();
  c.arc(x, y, r, 0, TAU);
  c.clip();
  c.globalAlpha = a;
  const R2 = Math.max(1, Math.round(r)),
    sx = Math.round(stroke.px) - R2,
    sy = Math.round(stroke.py) - R2,
    dx = Math.round(x) - R2,
    dy = Math.round(y) - R2;
  if (smudgeC.width < 2 * R2) smudgeC.width = smudgeC.height = 2 * R2;
  smudgeX.clearRect(0, 0, 2 * R2, 2 * R2);
  smudgeX.drawImage(surf.canvas, sx, sy, 2 * R2, 2 * R2, 0, 0, 2 * R2, 2 * R2);
  c.drawImage(smudgeC, 0, 0, 2 * R2, 2 * R2, dx, dy, 2 * R2, 2 * R2);
  c.restore();
}
function stamp(x, y, pr, ang) {
  const c = surf.ctx,
    r = radiusPx(pr);
  c.globalCompositeOperation = 'source-over';
  c.globalAlpha = S.flow;
  switch (S.brush) {
    case 'round':
      c.fillStyle = S.color;
      c.beginPath();
      c.arc(x, y, r, 0, TAU);
      c.fill();
      break;
    case 'flat':
      c.fillStyle = S.color;
      c.save();
      c.translate(x, y);
      c.rotate(ang);
      c.fillRect(-r, -r * 0.22, 2 * r, r * 0.44);
      c.restore();
      break;
    case 'bristle':
      c.globalAlpha = S.flow * 0.85;
      c.save();
      c.translate(x, y);
      c.rotate(ang);
      for (const b of stroke.bristles) {
        c.fillStyle = b.col;
        c.beginPath();
        c.arc(b.ox * r, b.oy * r, Math.max(0.5, b.s * r), 0, TAU);
        c.fill();
      }
      c.restore();
      break;
    case 'watercolor': {
      c.globalCompositeOperation = 'multiply';
      c.globalAlpha = 1;
      const [R, G, B] = hexToRgb(S.color).map((v) => Math.round(v * 255));
      const g = c.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, `rgba(${R},${G},${B},${0.14 * S.flow * (0.5 + pr * 0.5)})`);
      g.addColorStop(0.7, `rgba(${R},${G},${B},${0.1 * S.flow})`);
      g.addColorStop(1, `rgba(${R},${G},${B},0)`);
      c.fillStyle = g;
      c.fillRect(x - r, y - r, 2 * r, 2 * r);
      break;
    }
    case 'charcoal':
    case 'pencil': {
      const pen = S.brush === 'pencil',
        ct = CHAR[S.char.type] || CHAR.vine,
        side = !pen && S.char.hold === 'side';
      const n = Math.min(pen ? 140 : 700, Math.ceil(r * r * (pen ? 1.3 : ct.dens) * (side ? 0.6 : 1)) + 4),
        thr = pen ? 0.6 - 0.35 * pr : ct.thr - ct.pres * pr,
        ds = Math.max(1, surf.ppm * (pen ? 0.0006 : ct.ds)),
        gs = TOOTH_SCALE[S.char.tooth] || 1.3,
        cap = pen ? 100 : ct.cap;
      c.fillStyle = S.color;
      c.globalAlpha = (pen ? 0.6 : ct.alpha) * S.flow;
      const ca = Math.cos(ang),
        sa = Math.sin(ang);
      let rx = r,
        ry = pen || S.char.type === 'cpencil' ? r : r * 0.55;
      if (side) ry = r * 0.16;
      for (let i = 0; i < n; i++) {
        const a = Math.random() * TAU,
          d = Math.sqrt(Math.random()),
          ox = Math.cos(a) * d * rx,
          oy = Math.sin(a) * d * ry,
          px = x + ox * ca - oy * sa,
          py = y + ox * sa + oy * ca;
        if (px < 0 || py < 0 || px >= surf.pxW || py >= surf.pxH) continue;
        if (GRAIN[(((px / gs) | 0) & 255) + ((((py / gs) | 0) & 255) << 8)] < thr) continue;
        if (S.char.fill) {
          const ti = (py >> 2) * surf.tw + (px >> 2),
            t = surf.tooth[ti];
          if (t >= cap && Math.random() < 0.85) continue;
          if (t < 255) surf.tooth[ti] = t + 1;
        }
        c.fillRect(px, py, ds, ds);
      }
      if (!pen && S.char.dust && Math.random() < 0.12) {
        c.globalAlpha = 0.12 * S.flow;
        for (let k = 0; k < 6; k++)
          c.fillRect(x + (Math.random() - 0.5) * r * 2, y + r * (1 + Math.random() * 3), ds, ds);
        markDirty(x, y + r * 2.5, r * 2.5);
      }
      break;
    }
    case 'blend':
      if (stroke.has) {
        smudge(x, y, r, 0.5 * S.flow + 0.2);
      }
      break;
    case 'ember': {
      c.globalCompositeOperation = 'multiply';
      const er = r * 1.6,
        g = c.createRadialGradient(x, y, 0, x, y, er);
      g.addColorStop(0, `rgba(35,20,10,${0.35 * S.flow * (0.5 + pr * 0.5)})`);
      g.addColorStop(0.5, `rgba(110,65,30,${0.2 * S.flow})`);
      g.addColorStop(1, 'rgba(180,130,80,0)');
      c.fillStyle = g;
      c.fillRect(x - er, y - er, 2 * er, 2 * er);
      heatAt(x, y, r * 1.2, 0.9);
      break;
    }
    case 'finger':
      smudge(x, y, r * 1.15, 0.32 * S.flow + 0.12);
      break;
    case 'stump':
      smudge(x, y, Math.max(1, r * 0.5), 0.5 * S.flow + 0.2);
      break;
    case 'chamois':
      smudge(x, y, r * 1.35, 0.3 * S.flow + 0.1);
      break;
    case 'kneaded': {
      c.globalAlpha = 0.08 * S.flow;
      c.fillStyle = surf.pattern;
      c.beginPath();
      c.arc(x, y, r, 0, TAU);
      c.fill();
      c.globalAlpha = 0.55 * S.flow;
      const n = Math.min(500, Math.ceil(r * r * 0.6) + 4),
        gs = TOOTH_SCALE[S.char.tooth] || 1.3,
        ds = Math.max(1, surf.ppm * 0.0012);
      for (let i = 0; i < n; i++) {
        const a = Math.random() * TAU,
          d = Math.sqrt(Math.random()) * r,
          px = x + Math.cos(a) * d,
          py = y + Math.sin(a) * d;
        if (px < 0 || py < 0 || px >= surf.pxW || py >= surf.pxH) continue;
        if (GRAIN[(((px / gs) | 0) & 255) + ((((py / gs) | 0) & 255) << 8)] < 0.5) continue;
        c.fillRect(px, py, ds, ds);
        const ti = (py >> 2) * surf.tw + (px >> 2);
        if (surf.tooth[ti] > 0) surf.tooth[ti]--;
      }
      break;
    }
    case 'eraser':
      c.globalAlpha = Math.max(0.15, S.flow);
      if (surf.active > 0) {
        c.globalCompositeOperation = 'destination-out';
        c.fillStyle = '#000';
      } else c.fillStyle = surf.pattern;
      c.beginPath();
      c.arc(x, y, r, 0, TAU);
      c.fill();
      break;
  }
  c.globalCompositeOperation = 'source-over';
  c.globalAlpha = 1;
  stroke.px = x;
  stroke.py = y;
}
function strokeTo(x, y, pr, ang) {
  if (!stroke.has) {
    stroke.has = true;
    stroke.x = x;
    stroke.y = y;
    stroke.rem = 0;
    stroke.px = x;
    stroke.py = y;
    if (S.brush !== 'ink') stamp(x, y, pr, ang);
    return;
  }
  const dx = x - stroke.x,
    dy = y - stroke.y,
    d = Math.hypot(dx, dy);
  if (S.brush === 'ink') {
    const c = surf.ctx;
    c.globalAlpha = S.flow;
    c.strokeStyle = S.color;
    c.lineCap = 'round';
    c.lineWidth = 2 * radiusPx(pr);
    c.beginPath();
    c.moveTo(stroke.x, stroke.y);
    c.lineTo(x, y);
    c.stroke();
    c.globalAlpha = 1;
    stroke.x = x;
    stroke.y = y;
    return;
  }
  const sp = Math.max(0.8, radiusPx(pr) * SPACING[S.brush]);
  let pos = sp - stroke.rem;
  while (pos <= d) {
    const k = pos / d;
    stamp(stroke.x + dx * k, stroke.y + dy * k, pr, ang);
    pos += sp;
  }
  stroke.rem = d - (pos - sp);
  stroke.x = x;
  stroke.y = y;
}
function sprayFrame(x, y, rPx, pr, dt) {
  const c = surf.ctx;
  if (!stroke.has) {
    stroke.has = true;
    stroke.x = x;
    stroke.y = y;
  }
  const d = Math.hypot(x - stroke.x, y - stroke.y),
    steps = Math.max(1, Math.ceil(d / (rPx * 0.4)));
  const total = Math.min(3000, rPx * rPx * 0.14 * pr * S.flow * dt * 60 + 4),
    per = Math.ceil(total / steps),
    ds = Math.max(1, surf.ppm * 0.0012);
  c.fillStyle = S.color;
  c.globalAlpha = clamp(0.25 + 0.5 * pr * S.flow, 0.1, 0.85);
  for (let s = 1; s <= steps; s++) {
    const cx = stroke.x + ((x - stroke.x) * s) / steps,
      cy = stroke.y + ((y - stroke.y) * s) / steps;
    for (let i = 0; i < per; i++) {
      const a = Math.random() * TAU;
      let g0 = 0.42 * Math.sqrt(-2 * Math.log(Math.random() + 1e-6));
      if (g0 > 1) g0 = Math.random();
      const q = g0 * rPx;
      c.fillRect(cx + Math.cos(a) * q, cy + Math.sin(a) * q, ds, ds);
    }
  }
  c.globalAlpha = 1;
  stroke.x = x;
  stroke.y = y;
}
const SMOOTH_K = [1, 0.45, 0.25, 0.12];
function paintAt(p, dt) {
  let x = p.u * surf.pxW,
    y = (1 - p.v) * surf.pxH;
  if (TOUCH_TOOLS[S.brush]) return touchToolAt(p);
  if (!stroke.active) beginStroke();
  // smoothing: the drawn point trails your hand (time-corrected, so it feels the same at any frame rate)
  const k = MP.applying ? 1 : SMOOTH_K[S.smooth] || 1;
  if (k < 1 && S.brush !== 'tape' && S.brush !== 'stencil') {
    if (stroke.sx == null) {
      stroke.sx = x;
      stroke.sy = y;
    } else {
      const a = 1 - Math.pow(1 - k, Math.max(dt, 1 / 120) * 60);
      stroke.sx += (x - stroke.sx) * a;
      stroke.sy += (y - stroke.sy) * a;
    }
    x = stroke.sx;
    y = stroke.sy;
  }
  if (S.brush === 'tape') {
    if (!stroke.tapeA) stroke.tapeA = [x, y];
    stroke.tapeB = [x, y];
    tapePreview(stroke.tapeA[0], stroke.tapeA[1], x, y);
    return;
  }
  if (S.brush === 'stencil') {
    if (!stroke.stDone) {
      stroke.stDone = true;
      placeStencil(x, y);
    }
    return;
  }
  const rr2 = sprayLike(S.brush) ? (p.sprayR ?? S.sizeM * 0.5) * surf.ppm : radiusPx(1) * 1.4,
    W = surf.pxW,
    H = surf.pxH,
    a = p.angle || 0,
    sym = p.ps ?? S.psym,
    base = stroke;
  // mirror painting: the same mark again, reflected across the middle of the canvas
  const pts = [[x, y, a, base]];
  if (sym === 'x' || sym === 'xy') pts.push([W - x, y, Math.PI - a, base.mir[0]]);
  if (sym === 'y' || sym === 'xy') pts.push([x, H - y, -a, base.mir[1]]);
  if (sym === 'xy') pts.push([W - x, H - y, a + Math.PI, base.mir[2]]);
  for (const [px, py, pa, st] of pts) {
    stroke = st;
    if (st.has) markDirty(st.x, st.y, rr2 + 4);
    markDirty(px, py, rr2 + 4);
    if (S.brush === 'spray') sprayFrame(px, py, rr2, p.pressure, dt);
    else if (S.brush === 'powder' || S.brush === 'gas') fuelFrame(px, py, rr2, p.pressure, dt, S.brush);
    else strokeTo(px, py, p.pressure, pa);
  }
  stroke = base;
  if (S.brush === 'ember' && Math.random() < 0.3) {
    uvToWorld(x, y, tV);
    emit(SMOKE, tV, 0, 0.3, 0, 1.5);
  }
  const moved = stroke.lx == null ? 0 : Math.hypot(x - stroke.lx, y - stroke.ly) / surf.ppm;
  stroke.lx = x;
  stroke.ly = y;
  sndT = S.brush;
  sndL =
    S.brush === 'spray' ? p.pressure : clamp(moved / Math.max(dt, 1e-3) / 0.5) * (0.5 + 0.5 * p.pressure);
  if (!MP.applying && MP.conn)
    mpSend({
      t: 'p',
      b: S.brush,
      c: S.color,
      s: S.sizeM,
      f: S.flow,
      u: x / W,
      v: 1 - y / H,
      ps: sym,
      pr: p.pressure,
      a: p.angle || 0,
      sr: p.sprayR,
      dt,
      ch: S.brush === 'charcoal' ? S.char : undefined,
    });
}
function pickColor(u, v) {
  const d = surf.dctx.getImageData(
    clamp(Math.floor(u * surf.pxW), 0, surf.pxW - 1),
    clamp(Math.floor((1 - v) * surf.pxH), 0, surf.pxH - 1),
    1,
    1,
  ).data;
  takeColor(rgbToHex(d[0] / 255, d[1] / 255, d[2] / 255));
}
function takeColor(hex) {
  setColor(hex);
  toast('Picked ' + S.color);
  SFX.click();
}

// ================== paintball ==================
const PB = { balls: [], drips: [], cool: 0, fireNow: false, geo: new THREE.SphereGeometry(0.009, 10, 8) },
  pbRay = new THREE.Raycaster(),
  pbV = new THREE.Vector3(),
  pbQ = new THREE.Quaternion();
function fireBall(origin, dir) {
  if (S.pb.fire) {
    const m = new THREE.Mesh(PB.geo, new THREE.MeshBasicMaterial({ color: '#ffb03a' }));
    m.position.copy(origin).addScaledVector(dir, 0.3);
    scene.add(m);
    PB.balls.push({
      m,
      v: dir.clone().multiplyScalar(32),
      col: S.pb.random ? hsvToHex(Math.random(), 0.8, 0.95) : S.color,
      life: 2.5,
      fire: true,
    });
    noiseBurst(0.06, 'lowpass', 700, 0.35);
    noiseBurst(0.15, 'bandpass', 900, 0.2, 0.6);
    return;
  }
  const col = S.pb.random
      ? hsvToHex(Math.random(), 0.7 + Math.random() * 0.3, 0.8 + Math.random() * 0.2)
      : S.color,
    m = new THREE.Mesh(PB.geo, new THREE.MeshBasicMaterial({ color: col }));
  m.position.copy(origin).addScaledVector(dir, 0.3);
  scene.add(m);
  PB.balls.push({ m, v: dir.clone().multiplyScalar(32), col, life: 2.5 });
  noiseBurst(0.06, 'lowpass', 700, 0.35);
  blip(170, 0.06, 'sine', 0.18, 80);
}
function killBall(i) {
  const b = PB.balls[i];
  scene.remove(b.m);
  b.m.material.dispose();
  PB.balls.splice(i, 1);
}
function splat(u, v, col, vel) {
  cityMark('paintball', col);
  const c = surf.ctx,
    x = u * surf.pxW,
    y = (1 - v) * surf.pxH,
    R = Math.max(3, Math.max(S.sizeM, 0.02) * 0.5 * surf.ppm * (0.75 + Math.random() * 0.5));
  surfMesh.getWorldQuaternion(pbQ);
  pbV.copy(vel).applyQuaternion(pbQ.invert());
  const sp = Math.hypot(pbV.x, pbV.y),
    ang = Math.atan2(-pbV.y, pbV.x),
    obl = clamp(sp / Math.max(1e-3, Math.abs(pbV.z)), 0, 3),
    spread = obl > 0.5 ? 2.4 : TAU;
  c.save();
  c.globalCompositeOperation = 'source-over';
  c.globalAlpha = 0.96;
  c.fillStyle = col;
  c.beginPath();
  for (let i = 0; i <= 20; i++) {
    const a = (i / 20) * TAU,
      q = R * (0.72 + Math.random() * 0.4) * (1 + obl * 0.3 * Math.max(0, Math.cos(a - ang))),
      px = x + Math.cos(a) * q,
      py = y + Math.sin(a) * q;
    i ? c.lineTo(px, py) : c.moveTo(px, py);
  }
  c.closePath();
  c.fill();
  for (let i = 0; i < 10; i++) {
    const a = ang + (Math.random() - 0.5) * spread,
      l = R * (1 + Math.random() * (1.2 + obl)),
      w = R * (0.07 + Math.random() * 0.12);
    c.save();
    c.translate(x, y);
    c.rotate(a);
    c.beginPath();
    c.ellipse(l * 0.55, 0, l * 0.5, w, 0, 0, TAU);
    c.fill();
    c.restore();
  }
  for (let i = 0; i < 16; i++) {
    const a = ang + (Math.random() - 0.5) * spread,
      d = R * (1.3 + Math.random() * (2 + obl * 1.5)),
      q = R * (0.03 + Math.random() * 0.11);
    c.beginPath();
    c.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, q, 0, TAU);
    c.fill();
  }
  c.restore();
  markDirty(x, y, R * (5 + obl * 2.5) + 4);
  if (S.pb.drips) {
    const nd = 1 + Math.floor(Math.random() * 3);
    for (let i = 0; i < nd; i++)
      PB.drips.push({
        x: x + (Math.random() - 0.5) * R * 1.2,
        y: y + R * 0.55,
        len: 0,
        max: R * (1.5 + Math.random() * 5),
        w: Math.max(1.5, R * (0.06 + Math.random() * 0.08)),
        col,
        spd: R * (0.5 + Math.random() * 0.8),
      });
  }
  noiseBurst(0.09, 'bandpass', 900, 0.3, 0.8);
  noiseBurst(0.05, 'lowpass', 300, 0.22);
}
function pbTick(dt) {
  for (let i = PB.balls.length - 1; i >= 0; i--) {
    const b = PB.balls[i];
    b.life -= dt;
    const p0 = b.m.position.clone();
    b.v.y -= 9.8 * dt;
    b.m.position.addScaledVector(b.v, dt);
    const seg = b.m.position.clone().sub(p0),
      len = seg.length();
    pbRay.set(p0, seg.normalize());
    pbRay.far = len;
    const h = surfaceRoot.visible ? pbRay.intersectObject(surfMesh, false)[0] : null;
    if (h) {
      splat(h.uv.x, h.uv.y, b.col, b.v);
      mpSplat(h.uv.x, h.uv.y, b.col, b.v, !!b.fire);
      if (b.fire) {
        const x = h.uv.x * surf.pxW,
          y = (1 - h.uv.y) * surf.pxH,
          R = Math.max(S.sizeM, 0.02) * 0.5 * surf.ppm;
        scorchAt(x, y, R * 1.8, 0.32);
        igniteAt(x, y, R);
        heatAt(x, y, R * 1.4, 1);
        for (let k = 0; k < 16; k++)
          emit(
            FLAMEP,
            h.point,
            (Math.random() - 0.5) * 1.5,
            Math.random() * 1.5,
            (Math.random() - 0.5) * 1.5,
            0.3 + Math.random() * 0.3,
          );
        noiseBurst(0.35, 'bandpass', 700, 0.4, 0.6);
      }
      killBall(i);
      continue;
    }
    if (b.fire) {
      emit(FLAMEP, b.m.position, (Math.random() - 0.5) * 0.3, 0.3, (Math.random() - 0.5) * 0.3, 0.12);
      if (Math.random() < 0.5)
        emit(SPARK, b.m.position, Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5, 0.25);
    }
    if (b.life <= 0 || b.m.position.y < rig.position.y - S.level * LEVEL_H - 1) killBall(i);
  }
  if (!PB.drips.length) return;
  const c = surf.ctx;
  c.save();
  c.lineCap = 'round';
  c.globalAlpha = 0.95;
  for (let i = PB.drips.length - 1; i >= 0; i--) {
    const d = PB.drips[i],
      st = Math.min(d.spd * dt * (1.1 - d.len / d.max) + 0.2, d.max - d.len);
    c.strokeStyle = d.col;
    c.fillStyle = d.col;
    c.lineWidth = d.w * (1 - (0.4 * d.len) / d.max);
    c.beginPath();
    c.moveTo(d.x, d.y + d.len);
    c.lineTo(d.x, d.y + d.len + st);
    c.stroke();
    d.len += st;
    markDirty(d.x, d.y + d.len, d.w * 2 + st + 2);
    if (d.len >= d.max - 0.3) {
      c.beginPath();
      c.arc(d.x, d.y + d.len, d.w * 0.9, 0, TAU);
      c.fill();
      PB.drips.splice(i, 1);
    }
  }
  c.restore();
}

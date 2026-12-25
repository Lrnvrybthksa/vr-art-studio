'use strict';
// layers.js — Paint layers (show/hide, opacity, merge down) and painter's tape & stencils.

// ================== layers ==================
function makeLayer() {
  const c = mkCanvas(surf.pxW, surf.pxH);
  return { canvas: c, ctx: c.getContext('2d', { willReadFrequently: true }), visible: true, opacity: 1 };
}
function setLayer(i) {
  if (stroke.active) endStroke();
  applyProtect();
  while (surf.layers.length <= i) surf.layers.push(makeLayer());
  surf.active = i;
  const L = surf.layers[i];
  surf.canvas = L.canvas;
  surf.ctx = L.ctx;
  surf.protect = makeProtect();
  toast('Painting on Layer ' + (i + 1) + (i ? '' : ' (base)'));
  P.dirty = true;
}
function mergeDown() {
  const i = surf.active;
  if (i === 0) {
    toast('This is the base layer — nothing below it');
    return;
  }
  const A = surf.layers[i],
    B = surf.layers[i - 1];
  B.ctx.globalCompositeOperation = 'source-over';
  B.ctx.globalAlpha = A.opacity;
  B.ctx.drawImage(A.canvas, 0, 0);
  B.ctx.globalAlpha = 1;
  A.ctx.clearRect(0, 0, surf.pxW, surf.pxH);
  A.opacity = 1;
  surf.undo = [];
  surf.redo = [];
  surf.undoBytes = 0;
  setLayer(i - 1);
  surf.full = true;
  toast('Merged down (undo history reset)');
}

// ================== tape & stencils ==================
const tapeLine = new THREE.Line(
  new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
  new THREE.LineBasicMaterial({ color: '#3d8fe0' }),
);
tapeLine.visible = false;
surfMesh.add(tapeLine);
function pxToLocal(x, y, z = 0.003) {
  return new THREE.Vector3((x / surf.pxW) * surf.w - surf.w / 2, surf.h / 2 - (y / surf.pxH) * surf.h, z);
}
function tapePreview(ax, ay, bx, by) {
  const p = tapeLine.geometry.attributes.position;
  const a = pxToLocal(ax, ay),
    b = pxToLocal(bx, by);
  p.setXYZ(0, a.x, a.y, a.z);
  p.setXYZ(1, b.x, b.y, b.z);
  p.needsUpdate = true;
  tapeLine.visible = true;
}
function makeProtect() {
  if (!surf.maskHas) return null;
  const p = mkCanvas(surf.pxW, surf.pxH),
    x = p.getContext('2d');
  x.drawImage(surf.canvas, 0, 0);
  x.globalCompositeOperation = 'destination-in';
  x.drawImage(surf.mask, 0, 0, surf.pxW, surf.pxH);
  return p;
}
function maskChanged() {
  surf.maskHas = true;
  surf.maskTex.needsUpdate = true;
  surfMat.uniforms.uMaskOn.value = 1;
  surf.protect = makeProtect();
}
function commitTape() {
  tapeLine.visible = false;
  const [ax, ay] = stroke.tapeA,
    [bx, by] = stroke.tapeB;
  stroke.tapeA = null;
  const len = Math.hypot(bx - ax, by - ay);
  if (len < 4) return;
  const w = Math.max(0.02, S.sizeM) * surf.ppm,
    m = surf.mctx,
    k = surf.mask.width / surf.pxW;
  m.save();
  m.scale(k, k);
  m.translate(ax, ay);
  m.rotate(Math.atan2(by - ay, bx - ax));
  m.fillStyle = '#000';
  m.beginPath();
  m.moveTo(0, -w / 2);
  m.lineTo(len, -w / 2);
  for (let t = -w / 2; t <= w / 2; t += w / 6) m.lineTo(len + (Math.random() - 0.5) * w * 0.18, t);
  m.lineTo(0, w / 2);
  for (let t = w / 2; t >= -w / 2; t -= w / 6) m.lineTo((Math.random() - 0.5) * w * 0.18, t);
  m.closePath();
  m.fill();
  m.restore();
  maskChanged();
  noiseBurst(0.3, 'bandpass', 1800, 0.18, 0.7);
  toast('Tape down — paint over it, then peel it off');
}
const STENCILS = [
  ['star', '★ Star'],
  ['heart', '♥ Heart'],
  ['circle', '● Circle'],
  ['bolt', '⚡ Bolt'],
  ['arrow', '➜ Arrow'],
  ['flower', '✿ Flower'],
  // earned in the night district of Paint the City (city.js)
  ['moon', 'Moon', 'diner'],
  ['drop', 'Drop', 'under'],
  ['crown', 'Crown', 'records'],
  ['leaf', 'Leaf', 'arcade'],
  ['skyline', 'Skyline', 'cinema'],
];
const stencilLocked = (wall) => !!wall && !wallProgress(WALLS.find((w) => w.id === wall)).done;
function stencilPath(kind) {
  const p = new Path2D();
  switch (kind) {
    case 'star':
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 5,
          r = i % 2 ? 0.42 : 1;
        i ? p.lineTo(Math.cos(a) * r, Math.sin(a) * r) : p.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      p.closePath();
      break;
    case 'heart':
      p.moveTo(0, 0.9);
      p.bezierCurveTo(-1.3, 0, -0.9, -1.1, 0, -0.45);
      p.bezierCurveTo(0.9, -1.1, 1.3, 0, 0, 0.9);
      break;
    case 'circle':
      p.arc(0, 0, 1, 0, TAU);
      break;
    case 'bolt':
      p.moveTo(0.2, -1);
      p.lineTo(-0.55, 0.1);
      p.lineTo(-0.05, 0.1);
      p.lineTo(-0.25, 1);
      p.lineTo(0.55, -0.15);
      p.lineTo(0.05, -0.15);
      p.closePath();
      break;
    case 'arrow':
      p.moveTo(-1, -0.25);
      p.lineTo(0.2, -0.25);
      p.lineTo(0.2, -0.6);
      p.lineTo(1, 0);
      p.lineTo(0.2, 0.6);
      p.lineTo(0.2, 0.25);
      p.lineTo(-1, 0.25);
      p.closePath();
      break;
    case 'flower':
      for (let i = 0; i < 6; i++) {
        const a = (i * TAU) / 6,
          cx = Math.cos(a) * 0.55,
          cy = Math.sin(a) * 0.55;
        p.moveTo(cx + 0.42, cy);
        p.arc(cx, cy, 0.42, 0, TAU);
      }
      p.moveTo(0.35, 0);
      p.arc(0, 0, 0.35, 0, TAU);
      break;
    case 'moon':
      p.arc(0, 0, 1, 0.9, TAU - 0.9);
      p.quadraticCurveTo(-0.5, 0, Math.cos(0.9), Math.sin(0.9));
      p.closePath();
      break;
    case 'drop':
      p.moveTo(0, -1);
      p.bezierCurveTo(0.25, -0.45, 0.68, -0.05, 0.68, 0.35);
      p.arc(0, 0.32, 0.68, 0, Math.PI);
      p.bezierCurveTo(-0.68, -0.05, -0.25, -0.45, 0, -1);
      p.closePath();
      break;
    case 'leaf':
      p.moveTo(-0.9, 0.9);
      p.bezierCurveTo(-1.1, -0.5, 0.1, -1, 0.95, -0.95);
      p.bezierCurveTo(1, -0.1, 0.5, 1.1, -0.9, 0.9);
      p.closePath();
      break;
    case 'crown':
      p.moveTo(-1, -0.5);
      p.lineTo(-0.5, 0.05);
      p.lineTo(0, -0.8);
      p.lineTo(0.5, 0.05);
      p.lineTo(1, -0.5);
      p.lineTo(0.8, 0.7);
      p.lineTo(-0.8, 0.7);
      p.closePath();
      break;
    case 'skyline':
      p.moveTo(-1, 0.8);
      p.lineTo(-1, 0);
      p.lineTo(-0.65, 0);
      p.lineTo(-0.65, -0.5);
      p.lineTo(-0.3, -0.5);
      p.lineTo(-0.3, 0.15);
      p.lineTo(-0.1, 0.15);
      p.lineTo(-0.1, -0.75);
      p.lineTo(0.05, -1);
      p.lineTo(0.2, -0.75);
      p.lineTo(0.2, -0.1);
      p.lineTo(0.45, -0.1);
      p.lineTo(0.45, -0.6);
      p.lineTo(0.75, -0.6);
      p.lineTo(0.75, 0.2);
      p.lineTo(1, 0.2);
      p.lineTo(1, 0.8);
      p.closePath();
      break;
  }
  return p;
}
function placeStencil(x, y) {
  const R = S.stencil.size * 0.5 * surf.ppm,
    m = surf.mctx,
    k = surf.mask.width / surf.pxW;
  m.save();
  m.scale(k, k);
  m.translate(x, y);
  if (S.stencil.cut) {
    m.fillStyle = '#000';
    m.fillRect(-R * 1.5, -R * 1.5, R * 3, R * 3);
    m.globalCompositeOperation = 'destination-out';
  }
  m.scale(R, R);
  m.fillStyle = '#000';
  m.fill(stencilPath(S.stencil.kind));
  m.restore();
  maskChanged();
  noiseBurst(0.12, 'lowpass', 600, 0.2);
  toast(S.stencil.cut ? 'Stencil sheet down — spray inside the shape' : 'Shape mask down — paint around it');
}
function peelMask() {
  applyProtect();
  surf.full = true;
  surf.mctx.clearRect(0, 0, surf.mask.width, surf.mask.height);
  surf.maskHas = false;
  surf.protect = null;
  surf.maskTex.needsUpdate = true;
  surfMat.uniforms.uMaskOn.value = 0;
  if (AU.ctx) {
    const t = AU.ctx.currentTime,
      s = noiseSrc(AU.white),
      f = AU.ctx.createBiquadFilter(),
      g = AU.ctx.createGain();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(900, t);
    f.frequency.linearRampToValueAtTime(3500, t + 0.6);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.25, t + 0.05);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.65);
    s.connect(f).connect(g).connect(AU.sfx);
    s.start(t);
    s.stop(t + 0.7);
  }
  toast('Peeled! Crisp edges ✨');
}

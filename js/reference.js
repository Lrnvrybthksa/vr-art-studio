'use strict';
// reference.js — The reference image board and canvas overlays (grid, thirds, value check, trace layer).

// ================== reference board ==================
const refCanvas = document.createElement('canvas'),
  refCtx = refCanvas.getContext('2d');
const refMat = overlayMat();
let refTex = null;
const refRoot = new THREE.Group();
scene.add(refRoot);
const refMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), refMat);
refRoot.add(refMesh);
const refFrame = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), lam('#2b2b2f'));
refRoot.add(refFrame);
function drawReference() {
  const ph0 = S.ref === 'photo' ? curPhoto() : null;
  const aspect = ph0 && !S.refCrop ? ph0.img.width / ph0.img.height : surf.w / surf.h;
  let W, H;
  if (aspect >= 1) {
    W = 1024;
    H = Math.max(200, Math.round(1024 / aspect));
  } else {
    H = 1024;
    W = Math.round(1024 * aspect);
  }
  refCanvas.width = W;
  refCanvas.height = H;
  const c = refCtx,
    m = Math.min(W, H),
    rnd = mulberry32(42);
  switch (S.ref) {
    case 'sphere': {
      let g = c.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, '#9a958c');
      g.addColorStop(1, '#6e6a63');
      c.fillStyle = g;
      c.fillRect(0, 0, W, H);
      c.fillStyle = '#b3ada3';
      c.fillRect(0, H * 0.66, W, H);
      const cx = W / 2,
        cy = H * 0.5,
        r = m * 0.25,
        sx = cx + r * 0.55,
        sy = cy + r * 0.95;
      g = c.createRadialGradient(sx, sy, 0, sx, sy, r * 1.4);
      g.addColorStop(0, 'rgba(30,28,25,.85)');
      g.addColorStop(1, 'rgba(30,28,25,0)');
      c.save();
      c.translate(sx, sy);
      c.scale(1, 0.28);
      c.translate(-sx, -sy);
      c.fillStyle = g;
      c.beginPath();
      c.arc(sx, sy, r * 1.4, 0, TAU);
      c.fill();
      c.restore();
      g = c.createRadialGradient(cx - r * 0.38, cy - r * 0.42, r * 0.05, cx, cy, r);
      g.addColorStop(0, '#f6f2ea');
      g.addColorStop(0.45, '#aaa498');
      g.addColorStop(0.82, '#46423c');
      g.addColorStop(1, '#625d55');
      c.fillStyle = g;
      c.beginPath();
      c.arc(cx, cy, r, 0, TAU);
      c.fill();
      break;
    }
    case 'sunset': {
      let g = c.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, '#2c2a6b');
      g.addColorStop(0.42, '#c4487a');
      g.addColorStop(0.62, '#ff9a52');
      g.addColorStop(0.7, '#ffd27a');
      c.fillStyle = g;
      c.fillRect(0, 0, W, H);
      c.fillStyle = '#fff1b8';
      c.beginPath();
      c.arc(W * 0.62, H * 0.6, m * 0.11, 0, TAU);
      c.fill();
      for (const [col, base, amp] of [
        ['#7a3d73', 0.52, 0.1],
        ['#4f2a5c', 0.6, 0.08],
        ['#2b1a3d', 0.68, 0.06],
      ]) {
        c.fillStyle = col;
        c.beginPath();
        c.moveTo(0, H);
        let x = 0;
        c.lineTo(0, H * base);
        while (x < W) {
          x += W * (0.06 + rnd() * 0.1);
          c.lineTo(Math.min(x, W), H * (base - amp * rnd()));
        }
        c.lineTo(W, H);
        c.fill();
      }
      g = c.createLinearGradient(0, H * 0.78, 0, H);
      g.addColorStop(0, '#3b2550');
      g.addColorStop(1, '#1a1030');
      c.fillStyle = g;
      c.fillRect(0, H * 0.78, W, H);
      c.fillStyle = 'rgba(255,220,150,.55)';
      for (let i = 0; i < 7; i++) {
        const w = m * (0.16 - i * 0.018);
        c.fillRect(W * 0.62 - w / 2, H * (0.8 + i * 0.027), w, H * 0.008);
      }
      break;
    }
    case 'flower': {
      let g = c.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, '#dcebd2');
      g.addColorStop(1, '#a9c79b');
      c.fillStyle = g;
      c.fillRect(0, 0, W, H);
      const cx = W / 2,
        cy = H * 0.36,
        r = m * 0.13;
      c.fillStyle = '#b8613f';
      c.beginPath();
      c.moveTo(cx - m * 0.14, H * 0.78);
      c.lineTo(cx + m * 0.14, H * 0.78);
      c.lineTo(cx + m * 0.1, H * 0.97);
      c.lineTo(cx - m * 0.1, H * 0.97);
      c.fill();
      c.fillStyle = '#9d4f31';
      c.fillRect(cx - m * 0.16, H * 0.76, m * 0.32, H * 0.04);
      c.strokeStyle = '#3f7a34';
      c.lineWidth = m * 0.025;
      c.beginPath();
      c.moveTo(cx, H * 0.77);
      c.quadraticCurveTo(cx - m * 0.06, H * 0.55, cx, cy);
      c.stroke();
      c.fillStyle = '#4f9440';
      for (const s of [-1, 1]) {
        c.save();
        c.translate(cx - s * m * 0.03, H * 0.6);
        c.rotate(s * -0.8);
        c.beginPath();
        c.ellipse(s * m * 0.07, 0, m * 0.08, m * 0.03, 0, 0, TAU);
        c.fill();
        c.restore();
      }
      for (let i = 0; i < 10; i++) {
        c.save();
        c.translate(cx, cy);
        c.rotate((i * TAU) / 10);
        c.fillStyle = '#f7f3ff';
        c.strokeStyle = '#c9bfe0';
        c.lineWidth = 2;
        c.beginPath();
        c.ellipse(r * 0.85, 0, r * 0.62, r * 0.24, 0, 0, TAU);
        c.fill();
        c.stroke();
        c.restore();
      }
      c.fillStyle = '#f2b51e';
      c.beginPath();
      c.arc(cx, cy, r * 0.42, 0, TAU);
      c.fill();
      c.fillStyle = '#c98a10';
      c.beginPath();
      c.arc(cx + r * 0.08, cy + r * 0.08, r * 0.22, 0, TAU);
      c.fill();
      break;
    }
    case 'lettering': {
      c.fillStyle = '#8f8c88';
      c.fillRect(0, 0, W, H);
      c.fillStyle = '#2f6fd6';
      rr(c, W * 0.06, H * 0.22, W * 0.88, H * 0.56, m * 0.2);
      c.fill();
      const word = 'CREATE';
      let fs = 200;
      c.font = `900 ${fs}px "Arial Black", Impact, sans-serif`;
      fs = Math.min((fs * (W * 0.78)) / c.measureText(word).width, H * 0.4);
      c.font = `900 ${fs}px "Arial Black", Impact, sans-serif`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      const tx = W / 2,
        ty = H / 2,
        dep = Math.round(fs * 0.12);
      c.fillStyle = '#3b1b55';
      for (let k = dep; k > 0; k--) c.fillText(word, tx + k, ty + k);
      c.lineJoin = 'round';
      c.lineWidth = fs * 0.08;
      c.strokeStyle = '#141414';
      c.strokeText(word, tx, ty);
      c.fillStyle = '#ffcf33';
      c.fillText(word, tx, ty);
      c.fillStyle = 'rgba(255,255,255,.9)';
      for (let i = 0; i < 6; i++)
        c.fillRect(tx - fs * 2.3 + i * fs * 0.8, ty - fs * 0.3, fs * 0.06, fs * 0.18);
      break;
    }
    case 'colorwheel': {
      c.fillStyle = '#f3f0ea';
      c.fillRect(0, 0, W, H);
      const cols = [
          '#f6e11b',
          '#f6b81b',
          '#f28a1c',
          '#ea5a1e',
          '#d9241f',
          '#b0205e',
          '#6e2a86',
          '#47308f',
          '#2848a0',
          '#1f7a8c',
          '#3a9a3a',
          '#9cc532',
        ],
        cx = W / 2,
        cy = H * 0.46,
        r = m * 0.36;
      for (let i = 0; i < 12; i++) {
        c.fillStyle = cols[i];
        c.beginPath();
        c.moveTo(cx, cy);
        c.arc(cx, cy, r, ((i - 3.5) * TAU) / 12, ((i - 2.5) * TAU) / 12);
        c.fill();
      }
      c.fillStyle = '#f3f0ea';
      c.beginPath();
      c.arc(cx, cy, r * 0.42, 0, TAU);
      c.fill();
      c.fillStyle = '#333';
      c.font = `600 ${m * 0.045}px system-ui`;
      c.textAlign = 'center';
      c.fillText('opposites = complements', cx, H * 0.93);
      break;
    }
    case 'photo': {
      if (!ph0) {
        c.fillStyle = '#222';
        c.fillRect(0, 0, W, H);
        break;
      }
      const im = ph0.img,
        sc = Math.max(W / im.width, H / im.height),
        iw = im.width * sc,
        ih = im.height * sc;
      c.drawImage(im, (W - iw) / 2, (H - ih) / 2, iw, ih);
      break;
    }
    default:
      c.fillStyle = '#222';
      c.fillRect(0, 0, W, H);
  }
  if (refTex) refTex.dispose();
  refTex = new THREE.CanvasTexture(refCanvas);
  refTex.colorSpace = THREE.SRGBColorSpace;
  refMat.uniforms.map.value = refTex;
  placeRef();
}
function placeRef() {
  refRoot.visible = S.ref !== 'none';
  if (!refRoot.visible) return;
  const sz = SIZES[S.canvasKey],
    isPh = S.ref === 'photo',
    aspect = refCanvas.width / refCanvas.height;
  const rh = isPh ? S.refH : sz.kind === 'mural' ? (aspect > 2.2 ? 0.35 : 0.5) : aspect >= 1 ? 0.36 : 0.45,
    rw = rh * aspect;
  refMesh.geometry.dispose();
  refMesh.geometry = new THREE.PlaneGeometry(rw, rh);
  refMesh.scale.x = isPh && S.layer.flip ? -1 : 1;
  refFrame.scale.set(rw + 0.03, rh + 0.03, 0.015);
  refFrame.position.z = -0.01;
  if (S.refPos === 'custom') return;
  scene.updateMatrixWorld();
  camera.getWorldPosition(headPos);
  const P0 = surfaceRoot.position;
  const toHead = headPos.clone().sub(P0);
  toHead.y = 0;
  if (toHead.lengthSq() < 1e-4) toHead.set(0, 0, 1);
  toHead.normalize();
  const left = new THREE.Vector3().crossVectors(UP, toHead).normalize().negate();
  const pos = S.refPos === 'auto' ? (sz.kind === 'mural' ? 'front' : 'left') : S.refPos;
  if (pos === 'left' || pos === 'right') {
    const sg = pos === 'left' ? 1 : -1;
    if (sz.kind === 'mural') {
      refRoot.position
        .copy(headPos)
        .addScaledVector(toHead, -0.75)
        .addScaledVector(left, sg * 0.6);
      refRoot.position.y = headPos.y - 0.3;
    } else refRoot.position.copy(P0).addScaledVector(left, sg * (surf.w / 2 + rw / 2 + 0.12));
  } else if (pos === 'above') {
    refRoot.position.copy(P0);
    refRoot.position.y += surf.h / 2 + rh / 2 + 0.15;
  } else if (pos === 'front') {
    refRoot.position.copy(headPos).addScaledVector(toHead, -0.7).addScaledVector(left, 0.45);
    refRoot.position.y = headPos.y - 0.25;
  } else if (pos === 'behind') {
    refRoot.position.copy(P0).addScaledVector(toHead, -1.2);
    refRoot.position.y = P0.y + surf.h / 2 + rh / 2;
  }
  refRoot.lookAt(headPos.x, refRoot.position.y, headPos.z);
}
function applyOverlays() {
  const p = LIGHTS[S.set.light],
    tint = S.set.litCanvas ? p.tint || roomLight?.tint || [1, 1, 1] : [1, 1, 1],
    ph = curPhoto();
  for (const m of [surfMat, refMat]) {
    m.uniforms.uGrid.value = S.grid;
    m.uniforms.uThirds.value = S.thirds ? 1 : 0;
    m.uniforms.uTint.value.set(...tint);
  }
  surfMat.uniforms.uGray.value = S.gray ? 1 : 0;
  refMat.uniforms.uGray.value = S.gray || (S.ref === 'photo' && S.layer.gray) ? 1 : 0;
  const L = surfMat.uniforms;
  surfMesh.scale.x = S.mirror ? -1 : 1;
  if (S.layer.on && ph && ph.tex) {
    const pa = ph.img.width / ph.img.height,
      ca = surf.w / surf.h;
    let sx = 1,
      sy = 1;
    if (pa > ca) sy = ca / pa;
    else sx = pa / ca;
    L.uLayer.value = ph.tex;
    L.uLayerOp.value = S.layer.op;
    L.uLayerXf.value.set(sx * S.layer.scale, sy * S.layer.scale, S.layer.x, S.layer.y);
    L.uLayerFlip.value = S.layer.flip ? 1 : 0;
    L.uLayerGray.value = S.layer.gray ? 1 : 0;
  } else L.uLayerOp.value = 0;
}

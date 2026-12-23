'use strict';
// export.js — Exports for social posts, before/after, progress strip and the in-world studio photo.

// ================== export / share / camera ==================
function avgColor(src) {
  const c = mkCanvas(1, 1),
    x = c.getContext('2d');
  x.drawImage(src, 0, 0, 1, 1);
  const d = x.getImageData(0, 0, 1, 1).data;
  return [d[0], d[1], d[2]];
}
function bgFill(x, W, H, src) {
  const [r, g, b] = avgColor(src),
    k = 0.38,
    gr = x.createLinearGradient(0, 0, W, H);
  gr.addColorStop(0, `rgb(${(r * k + 28) | 0},${(g * k + 28) | 0},${(b * k + 30) | 0})`);
  gr.addColorStop(1, `rgb(${(r * k * 0.45 + 10) | 0},${(g * k * 0.45 + 10) | 0},${(b * k * 0.45 + 14) | 0})`);
  x.fillStyle = gr;
  x.fillRect(0, 0, W, H);
}
function frameFill(x, X, Y, W, H, key) {
  const f = FRAMES[key];
  if (f.metal) {
    const g = x.createLinearGradient(X, Y, X + W, Y + H);
    (key === 'gold'
      ? ['#8a6420', '#f3d98a', '#b8892e', '#fbe7a6', '#7a5418']
      : ['#8d9196', '#eef0f2', '#aeb3b8', '#f7f8f9', '#7c8085']
    ).forEach((c, i) => g.addColorStop(i / 4, c));
    x.fillStyle = g;
    x.fillRect(X, Y, W, H);
    return;
  }
  x.fillStyle = f.col;
  x.fillRect(X, Y, W, H);
  if (f.wood) {
    const r = mulberry32(5);
    x.save();
    x.beginPath();
    x.rect(X, Y, W, H);
    x.clip();
    for (let i = 0; i < 160; i++) {
      x.globalAlpha = 0.05 + r() * 0.1;
      x.fillStyle = r() < 0.5 ? '#000' : '#fff';
      x.fillRect(X, Y + r() * H, W, 1 + r() * (f.rough ? 4 : 2));
      x.fillRect(X + r() * W, Y, 1 + r() * (f.rough ? 4 : 2), H);
    }
    x.restore();
    x.globalAlpha = 1;
  }
}
function bevel(x, X, Y, W, H, F) {
  for (const q of [
    [X, Y, X + W, Y, X + W - F, Y + F, X + F, Y + F, 'rgba(255,255,255,.28)'],
    [X, Y, X + F, Y + F, X + F, Y + H - F, X, Y + H, 'rgba(255,255,255,.16)'],
    [X, Y + H, X + F, Y + H - F, X + W - F, Y + H - F, X + W, Y + H, 'rgba(0,0,0,.32)'],
    [X + W, Y, X + W, Y + H, X + W - F, Y + H - F, X + W - F, Y + F, 'rgba(0,0,0,.22)'],
  ]) {
    x.fillStyle = q[8];
    x.beginPath();
    x.moveTo(q[0], q[1]);
    x.lineTo(q[2], q[3]);
    x.lineTo(q[4], q[5]);
    x.lineTo(q[6], q[7]);
    x.closePath();
    x.fill();
  }
}
function framed(x, src, cx, cy, bw, bh, force) {
  const useF = (force || S.set.exportFrame) && (S.frame !== 'none' || S.mat !== 'none');
  if (!useF) {
    const s = Math.min(bw / src.width, bh / src.height),
      w = src.width * s,
      h = src.height * s,
      X = cx - w / 2,
      Y = cy - h / 2,
      m = Math.max(8, Math.min(w, h) * 0.03);
    x.save();
    x.shadowColor = 'rgba(0,0,0,.5)';
    x.shadowBlur = 40;
    x.shadowOffsetY = 14;
    x.fillStyle = '#fbfaf7';
    x.fillRect(X - m, Y - m, w + 2 * m, h + 2 * m);
    x.restore();
    x.drawImage(src, X, Y, w, h);
    return { X, Y, w, h };
  }
  const { fw, mw, gap } = frameDims(S.frame, S.mat, S.matW, surf.w, surf.h),
    Wm = surf.w + 2 * (mw + fw + gap),
    Hm = surf.h + 2 * (mw + fw + gap),
    s = Math.min(bw / Wm, bh / Hm);
  const OW = Wm * s,
    OH = Hm * s,
    X = cx - OW / 2,
    Y = cy - OH / 2,
    F = fw * s,
    G = gap * s,
    M = mw * s;
  x.save();
  x.shadowColor = 'rgba(0,0,0,.55)';
  x.shadowBlur = 45;
  x.shadowOffsetY = 16;
  x.fillStyle = '#000';
  x.fillRect(X, Y, OW, OH);
  x.restore();
  if (F > 0) {
    frameFill(x, X, Y, OW, OH, S.frame);
    bevel(x, X, Y, OW, OH, F);
  }
  if (G > 0) {
    x.fillStyle = '#0c0c0c';
    x.fillRect(X + F, Y + F, OW - 2 * F, OH - 2 * F);
  }
  const ix = X + F + G,
    iy = Y + F + G,
    iw = OW - 2 * (F + G),
    ih = OH - 2 * (F + G);
  if (M > 0) {
    x.fillStyle = MATS[S.mat];
    x.fillRect(ix, iy, iw, ih);
    x.strokeStyle = 'rgba(0,0,0,.25)';
    x.lineWidth = Math.max(1, M * 0.04);
    x.strokeRect(ix + M, iy + M, iw - 2 * M, ih - 2 * M);
  }
  if (FRAMES[S.frame].ornate && F > 0) {
    x.strokeStyle = '#f6dd94';
    x.lineWidth = F * 0.18;
    x.strokeRect(X + F * 0.9, Y + F * 0.9, OW - F * 1.8, OH - F * 1.8);
    x.fillStyle = '#fbe7a6';
    const st = F * 0.6;
    for (let t = X + F; t < X + OW - F; t += st) {
      x.beginPath();
      x.arc(t, Y + F * 0.45, F * 0.09, 0, TAU);
      x.fill();
      x.beginPath();
      x.arc(t, Y + OH - F * 0.45, F * 0.09, 0, TAU);
      x.fill();
    }
  }
  x.drawImage(src, ix + M, iy + M, iw - 2 * M, ih - 2 * M);
  return { X, Y, w: OW, h: OH };
}
function watermark(x, W, H) {
  x.font = '600 30px system-ui,sans-serif';
  x.fillStyle = 'rgba(255,255,255,.78)';
  x.textAlign = 'center';
  x.textBaseline = 'alphabetic';
  x.fillText('Made in Open Studio VR 🎨', W / 2, H - 46);
}
function pill(x, text, cx, cy, col = '#f2b544') {
  x.font = '800 30px system-ui,sans-serif';
  const w = x.measureText(text).width + 44;
  x.fillStyle = col;
  rr(x, cx - w / 2, cy - 26, w, 52, 26);
  x.fill();
  x.fillStyle = '#1b1d23';
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.fillText(text, cx, cy + 1);
  x.textBaseline = 'alphabetic';
}
function exportPost(W, H) {
  const c = mkCanvas(W, H),
    x = c.getContext('2d');
  bgFill(x, W, H, surf.disp);
  framed(x, surf.disp, W / 2, H / 2 - 25, W * 0.84, H * 0.78);
  watermark(x, W, H);
  return c;
}
function exportBA(W, H) {
  const c = mkCanvas(W, H),
    x = c.getContext('2d'),
    b = S.before || surf.disp,
    a = surf.disp;
  bgFill(x, W, H, a);
  const side = surf.w / surf.h < 0.95;
  if (side) {
    const bw = W * 0.44,
      bh = H * 0.66;
    framed(x, b, W * 0.26, H * 0.48, bw, bh);
    framed(x, a, W * 0.74, H * 0.48, bw, bh);
    pill(x, 'BEFORE', W * 0.26, H * 0.12);
    pill(x, 'AFTER', W * 0.74, H * 0.12);
  } else {
    const bh = (H - 300) / 2,
      bw = W * 0.86;
    framed(x, b, W / 2, 120 + bh / 2, bw, bh - 60);
    framed(x, a, W / 2, 180 + bh * 1.5, bw, bh - 60);
    pill(x, 'BEFORE', W / 2, 70);
    pill(x, 'AFTER', W / 2, 150 + bh);
  }
  watermark(x, W, H);
  return c;
}
function exportProgress(W, H) {
  const fr = S.progress.concat([scaledCopy(surf.disp, 600)]),
    n = Math.min(6, fr.length),
    picks = [];
  for (let i = 0; i < n; i++) picks.push(fr[Math.round((i * (fr.length - 1)) / Math.max(1, n - 1))]);
  const c = mkCanvas(W, H),
    x = c.getContext('2d');
  bgFill(x, W, H, surf.disp);
  x.fillStyle = '#fff';
  x.font = '800 54px system-ui';
  x.textAlign = 'center';
  x.fillText('Progress', W / 2, 92);
  const cols = 2,
    rows = 3,
    bw = (W - 140) / cols,
    bh = (H - 260) / rows;
  picks.forEach((f, i) => {
    const cx = 70 + bw * (i % cols) + bw / 2,
      cy = 140 + bh * Math.floor(i / cols) + bh / 2;
    framed(x, f, cx, cy, bw - 40, bh - 40);
    pill(x, String(i + 1), cx - bw / 2 + 46, cy - bh / 2 + 40);
  });
  watermark(x, W, H);
  return c;
}
const photoRT = new THREE.WebGLRenderTarget(1080, 1350, { samples: 4 });
photoRT.texture.colorSpace = THREE.SRGBColorSpace;
const photoCam = new THREE.PerspectiveCamera(50, 1080 / 1350, 0.05, 400);
let photoRequest = false;
function takeStudioPhoto() {
  scene.updateMatrixWorld();
  const tgt = new THREE.Vector3();
  if (S.mode === 'sculpt' && clay.mesh) clay.mesh.getWorldPosition(tgt);
  else surfaceRoot.getWorldPosition(tgt);
  camera.getWorldPosition(headPos);
  const dir = headPos.clone().sub(tgt);
  dir.y = 0;
  if (dir.lengthSq() < 1e-4) dir.set(0, 0, 1);
  dir.normalize();
  const left = new THREE.Vector3().crossVectors(UP, dir).normalize(),
    size = S.mode === 'sculpt' ? 0.35 : Math.max(surf.w, surf.h);
  const dist = Math.max(0.9, size * 1.35 + 0.6);
  photoCam.position
    .copy(tgt)
    .addScaledVector(dir, dist)
    .addScaledVector(left, -dist * 0.35);
  photoCam.position.y = tgt.y + dist * 0.18;
  photoCam.lookAt(tgt);
  photoCam.updateMatrixWorld();
  const vis = [ring.visible, dot.visible, toolSphere.visible, rayLine.visible, panelMesh.visible];
  ring.visible = dot.visible = toolSphere.visible = rayLine.visible = panelMesh.visible = false;
  const xr = renderer.xr.enabled,
    prevRT = renderer.getRenderTarget();
  renderer.xr.enabled = false;
  renderer.setRenderTarget(photoRT);
  renderer.clear();
  renderer.render(scene, photoCam);
  renderer.setRenderTarget(prevRT);
  renderer.xr.enabled = xr;
  [ring.visible, dot.visible, toolSphere.visible, rayLine.visible, panelMesh.visible] = vis;
  const W = 1080,
    H = 1350,
    buf = new Uint8Array(W * H * 4);
  renderer.readRenderTargetPixels(photoRT, 0, 0, W, H, buf);
  const c = mkCanvas(W, H),
    x = c.getContext('2d'),
    img = x.createImageData(W, H);
  for (let y = 0; y < H; y++) img.data.set(buf.subarray((H - 1 - y) * W * 4, (H - y) * W * 4), y * W * 4);
  x.putImageData(img, 0, 0);
  watermark(x, W, H);
  SFX.shutter();
  flash();
  savePhotoToLibrary(c);
  if (S.set.photoDownload) shareOrDownload(c, 'open-studio-photo');
  else toast('Photo saved to your Photos album (Save tab)');
}
async function shareOrDownload(c, base) {
  const blob = await canvasBlob(c, 'image/png'),
    name = base + '-' + Date.now() + '.png';
  try {
    const file = new File([blob], name, { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [file] }) && !renderer.xr.isPresenting) {
      await navigator.share({ files: [file], title: 'Open Studio VR' });
      toast('Shared!');
      return;
    }
  } catch (e) {
    if (e && e.name === 'AbortError') return;
  }
  downloadBlob(blob, name);
  toast('Saved ' + name + ' to Downloads');
}
function doExport(kind) {
  SFX.shutter();
  flash();
  if (kind === 'png') {
    canvasBlob(surf.disp).then((b) => {
      downloadBlob(b, 'open-studio-' + Date.now() + '.png');
      toast('Full-res PNG downloading…');
    });
    return;
  }
  const m = {
    post11: () => exportPost(1080, 1080),
    post45: () => exportPost(1080, 1350),
    story: () => exportPost(1080, 1920),
    ba: () => exportBA(1080, 1350),
    bastory: () => exportBA(1080, 1920),
    progress: () => exportProgress(1080, 1350),
  };
  shareOrDownload(m[kind](), 'open-studio-' + kind);
}
const flashMesh = new THREE.Mesh(
  new THREE.PlaneGeometry(2, 2),
  basic('#ffffff', { transparent: true, opacity: 0, depthTest: false }),
);
flashMesh.position.z = -0.3;
flashMesh.renderOrder = 999;
camera.add(flashMesh);
let flashT = 0;
function flash() {
  flashT = 0.25;
}

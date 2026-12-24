'use strict';
// stand.js — Easel, wall posts, mural scaffolding, frames in 3D, and placing the canvas in front of you.

// ================== stand, scaffolding, placement ==================
function sbox(w, h, d, mat, x, y, z, parent = stand) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}
function buildStand(cy) {
  clearGroup(stand);
  clearGroup(frameGroup);
  stand.visible = true;
  const sz = SIZES[S.canvasKey],
    wood = lam('#8a6440');
  if (S.flat && !CITY.wall) {
    backing.material = BACK_EASEL;
    backing.scale.set(sz.w, sz.h, 0.025);
    backing.position.set(0, 0, -0.0135);
    lampLight.position.set(0, 0, 0.8);
    if (sz.kind !== 'mural') {
      const tw = sz.w + 0.16,
        th = sz.h + 0.16,
        L = cy - 0.067;
      sbox(tw, th, 0.04, wood, 0, 0, -0.047);
      for (const sx of [-1, 1])
        for (const sy of [-1, 1])
          sbox(0.05, 0.05, L, wood, sx * (tw / 2 - 0.05), sy * (th / 2 - 0.05), -0.067 - L / 2);
    }
    return;
  }
  lampLight.position.set(Math.min(sz.w / 2 + 0.35, 3), Math.min(0.5, sz.h / 2), 0.7);
  if (sz.kind === 'mural') {
    const top = sz.h / 2 + 0.25,
      H = top + cy;
    backing.material = BACK_MURAL;
    backing.scale.set(sz.w + 0.5, H, 0.3);
    backing.position.set(0, top - H / 2, -0.155);
    if (sz.levels) buildScaffold(sz, cy);
    return;
  }
  backing.material = BACK_EASEL;
  backing.scale.set(sz.w, sz.h, 0.025);
  backing.position.set(0, 0, -0.0135);
  buildFrame3D(frameGroup, sz.w, sz.h, S.frame, S.mat, S.matW);
  const fx = frameDims(S.frame, S.mat, S.matW, sz.w, sz.h),
    ext = fx.fw + fx.mw + fx.gap;
  if (sz.kind === 'wall') {
    const post = lam('#555');
    for (const sx of [-1, 1]) {
      const m = sbox(0.06, cy + sz.h / 2 + 0.1, 0.06, post, sx * (sz.w / 2 - 0.2), 0, -0.07);
      m.position.y = (sz.h / 2 + 0.1 - cy) / 2;
    }
    return;
  }
  const legH = cy + sz.h / 2 + 0.15,
    bottom = -cy,
    spread = Math.max(0.12, Math.min(0.3, sz.w * 0.35));
  for (const sx of [-1, 1]) {
    const l = sbox(0.035, legH, 0.035, wood, sx * spread, bottom + legH / 2, -0.04);
    l.rotation.z = -sx * 0.06;
  }
  const back = sbox(0.035, legH, 0.035, wood, 0, bottom + legH / 2 - 0.05, -0.35);
  back.rotation.x = -0.32;
  sbox(Math.max(0.3, sz.w * 0.8), 0.03, 0.08, wood, 0, -sz.h / 2 - ext - 0.015, 0);
  sbox(0.08, 0.03, 0.06, wood, 0, sz.h / 2 + ext + 0.015, -0.01);
}
const FRAME_MATS = {};
function frameMat(key, lip) {
  const id = key + (lip ? 'L' : '');
  if (FRAME_MATS[id]) return FRAME_MATS[id];
  const f = FRAMES[key];
  let m;
  if (f.metal)
    m = new THREE.MeshPhongMaterial({
      color: lip ? (key === 'gold' ? '#f0d58a' : '#eef0f2') : f.col,
      shininess: 90,
      specular: new THREE.Color('#fff6d8'),
    });
  else if (f.wood)
    m = new THREE.MeshLambertMaterial({
      map: texCanvas(
        256,
        (c, s, r) => {
          c.fillStyle = f.col;
          c.fillRect(0, 0, s, s);
          for (let i = 0; i < 80; i++) {
            c.globalAlpha = 0.06 + r() * 0.12;
            c.fillStyle = r() < 0.5 ? '#000' : '#fff';
            c.fillRect(0, r() * s, s, 1 + r() * (f.rough ? 5 : 2));
          }
          c.globalAlpha = 1;
        },
        1,
      ),
    });
  else m = new THREE.MeshPhongMaterial({ color: f.col, shininess: 25 });
  m.userData.keep = true;
  return (FRAME_MATS[id] = m);
}
function frameDims(key, matKey, matW, w, h) {
  const f = FRAMES[key],
    k = clamp(Math.max(w, h) / 0.9, 0.5, 2);
  return {
    fw: f && f.w ? f.w * k : 0,
    mw: matKey && matKey !== 'none' ? matW * k : 0,
    d: f && f.d ? f.d * k : 0,
    gap: f && f.floater ? 0.012 * k : 0,
  };
}
function buildFrame3D(g, w, h, key, matKey, matW) {
  clearGroup(g);
  const f = FRAMES[key] || FRAMES.none,
    { fw, mw, d, gap } = frameDims(key, matKey, matW, w, h),
    iw = w + 2 * mw,
    ih = h + 2 * mw;
  if (mw > 0) {
    const mm = new THREE.Mesh(new THREE.PlaneGeometry(iw, ih), lam(MATS[matKey]));
    mm.position.z = -0.002;
    g.add(mm);
  }
  if (!fw) return;
  const m = frameMat(key),
    ow = iw + 2 * (fw + gap),
    oh = ih + 2 * (fw + gap),
    z = f.floater ? -d / 2 + 0.006 : d / 2 - 0.012;
  const bar = (bw, bh, x, y, mat = m, dd = d, zz = z) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, dd), mat);
    b.position.set(x, y, zz);
    g.add(b);
    return b;
  };
  bar(ow, fw, 0, oh / 2 - fw / 2);
  bar(ow, fw, 0, -oh / 2 + fw / 2);
  bar(fw, oh - 2 * fw, -ow / 2 + fw / 2, 0);
  bar(fw, oh - 2 * fw, ow / 2 - fw / 2, 0);
  if (f.floater) {
    const bk = new THREE.Mesh(new THREE.PlaneGeometry(ow - fw, oh - fw), lam('#0c0c0c'));
    bk.position.z = -0.03;
    g.add(bk);
  }
  if (f.ornate) {
    const L = frameMat(key, true),
      lw = fw * 0.28,
      ld = d * 0.5,
      lz = z + d / 2,
      ix = iw / 2 + lw / 2,
      iy = ih / 2 + lw / 2;
    bar(iw + 2 * lw, lw, 0, iy, L, ld, lz);
    bar(iw + 2 * lw, lw, 0, -iy, L, ld, lz);
    bar(lw, ih, -ix, 0, L, ld, lz);
    bar(lw, ih, ix, 0, L, ld, lz);
    const sg = new THREE.SphereGeometry(fw * 0.32, 12, 8);
    for (const sx of [-1, 1])
      for (const sy of [-1, 1]) {
        const sp = new THREE.Mesh(sg, L);
        sp.position.set(sx * (ow / 2 - fw / 2), sy * (oh / 2 - fw / 2), z + d / 2);
        g.add(sp);
      }
    const sg2 = new THREE.SphereGeometry(fw * 0.2, 10, 6);
    for (const [x, y] of [
      [0, oh / 2 - fw / 2],
      [0, -oh / 2 + fw / 2],
      [-ow / 2 + fw / 2, 0],
      [ow / 2 - fw / 2, 0],
    ]) {
      const sp = new THREE.Mesh(sg2, L);
      sp.position.set(x, y, z + d / 2);
      g.add(sp);
    }
  }
}
const curCy = () => surfaceRoot.position.y - (rig.position.y - S.level * LEVEL_H);
function rebuildFrame() {
  if (SIZES[S.canvasKey].kind === 'mural') {
    clearGroup(frameGroup);
    toast("Murals don't get frames — try a canvas size");
    return;
  }
  buildStand(curCy());
}
const LEVEL_H = 1.8;
function buildScaffold(sz, cy) {
  const L = sz.levels,
    steel = lam('#9aa3ab'),
    plank = lam('#b0874f'),
    yellow = lam('#e0b020'),
    bay = 2.5,
    nb = Math.ceil((sz.w + 0.5) / bay),
    W = nb * bay,
    x0 = -W / 2,
    fy = -cy,
    zB = 0.35,
    zF = 1.25,
    top = fy + L * LEVEL_H + 1.1;
  for (let i = 0; i <= nb; i++)
    for (const z of [zB, zF]) sbox(0.05, top - fy, 0.05, steel, x0 + i * bay, (top + fy) / 2, z);
  for (let k = 0; k <= L; k++) {
    const y = fy + k * LEVEL_H;
    if (k > 0) {
      sbox(W, 0.05, zF - zB + 0.12, plank, 0, y - 0.025, (zF + zB) / 2);
      sbox(W, 0.15, 0.02, yellow, 0, y + 0.075, zF + 0.03);
    }
    for (const z of [zB, zF]) sbox(W, 0.04, 0.04, steel, 0, y + 0.12, z);
    sbox(W, 0.04, 0.04, steel, 0, y + 1.0, zF);
    sbox(W, 0.04, 0.04, steel, 0, y + 0.5, zF);
    for (let i = 0; i < nb; i++) {
      const br = sbox(
        0.03,
        Math.hypot(bay, LEVEL_H),
        0.03,
        steel,
        x0 + i * bay + bay / 2,
        y + LEVEL_H / 2,
        zF + 0.02,
      );
      br.rotation.z = (i % 2 ? 1 : -1) * Math.atan2(bay, LEVEL_H);
      if (k === L) br.visible = false;
    }
  }
  const lx = x0 + 0.6,
    lz = zF + 0.25;
  for (const dx of [-0.22, 0.22])
    sbox(0.04, L * LEVEL_H + 1, 0.04, steel, lx + dx, fy + (L * LEVEL_H + 1) / 2, lz);
  for (let y = fy + 0.3; y < fy + L * LEVEL_H + 0.9; y += 0.3) sbox(0.44, 0.03, 0.03, steel, lx, y, lz);
}
const headPos = new THREE.Vector3(),
  fwd = new THREE.Vector3();
function bringHere() {
  if (CITY.wall && S.room === 'city') return placeWall();
  backing.visible = true;
  scene.updateMatrixWorld();
  camera.getWorldPosition(headPos);
  camera.getWorldDirection(fwd);
  fwd.y = 0;
  if (fwd.lengthSq() < 1e-4) fwd.set(0, 0, -1);
  fwd.normalize();
  const sz = SIZES[S.canvasKey];
  let dist, cy;
  const floorY = rig.position.y - S.level * LEVEL_H;
  if (S.flat) {
    const mural = sz.kind === 'mural';
    cy = mural ? 0.015 : 0.8;
    dist = mural ? Math.max(1.0, sz.h * 0.5 + 0.4) : 0.3 + sz.h * 0.5;
    if (!renderer.xr.isPresenting) dist += 0.3;
    surfaceRoot.position.copy(headPos).addScaledVector(fwd, dist);
    surfaceRoot.position.y = floorY + cy;
    surfaceRoot.quaternion.setFromEuler(new THREE.Euler(-Math.PI / 2, Math.atan2(-fwd.x, -fwd.z), 0, 'YXZ'));
    buildStand(cy);
    placeRef();
    return;
  }
  if (sz.kind === 'easel') {
    dist = 0.45 + sz.h * 0.3;
    cy = Math.max(sz.h / 2 + 0.7, Math.min(headPos.y - floorY - 0.2, 1.65));
  } else if (sz.kind === 'wall') {
    dist = 1.1;
    cy = sz.h / 2 + 0.6;
  } else {
    dist = sz.levels ? 1.9 : Math.max(1.7, sz.w * 0.38);
    cy = sz.h / 2 + 0.02;
  }
  if (!renderer.xr.isPresenting) dist *= sz.kind === 'mural' && sz.levels ? 2.4 : 1.6;
  surfaceRoot.position.copy(headPos).addScaledVector(fwd, dist);
  surfaceRoot.position.y = floorY + cy;
  surfaceRoot.rotation.set(0, 0, 0);
  surfaceRoot.lookAt(headPos.x, floorY + cy, headPos.z);
  buildStand(cy);
  placeRef();
}
function setLevel(k) {
  const L = SIZES[S.canvasKey].levels || 0;
  k = clamp(k, 0, L);
  if (k === S.level && k === 0) {
    toast('On the ground');
    return;
  }
  scene.updateMatrixWorld();
  camera.getWorldPosition(headPos);
  const floorY = surfaceRoot.position.y - (SIZES[S.canvasKey].h / 2 + 0.02);
  if (k > 0) {
    const local = surfaceRoot.worldToLocal(headPos.clone());
    local.x = clamp(local.x, -surf.w / 2 + 0.6, surf.w / 2 - 0.6);
    local.z = 0.85;
    local.y = 0;
    const tgt = surfaceRoot.localToWorld(local);
    rig.position.x += tgt.x - headPos.x;
    rig.position.z += tgt.z - headPos.z;
  }
  S.level = k;
  rig.position.y = floorY + k * LEVEL_H;
  SFX.thud();
  toast(k ? `Scaffold level ${k} of ${L}` : 'Back on the ground');
  P.dirty = true;
}

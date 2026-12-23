'use strict';
// sculpt.js — Clay sculpting: add, carve, smooth, grab, symmetry, undo and .obj export.

// ================== sculpting ==================
const sculptRoot = new THREE.Group();
scene.add(sculptRoot);
sculptRoot.visible = false;
const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.95, 24), lam('#e9e5dd'));
pedestal.position.y = 0.475;
sculptRoot.add(pedestal);
const turntable = new THREE.Group();
turntable.position.y = 0.95;
sculptRoot.add(turntable);
const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.025, 28), lam('#555b63'));
disc.position.y = 0.0125;
turntable.add(disc);
const clay = { mesh: null, geo: null, pos: null, nbr: null };
const sculpt = { active: false, grab: null, undo: [], placed: false };
// The color lives on every point of the clay (white material × point color), so the brush can paint it.
const clayMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0 });
// clay.paint holds 4 numbers per point: the paint's red, green, blue, and how much of it covers the clay (0 to 1).
const clayBase = new THREE.Color();
function clayTintPoint(i) {
  const c = clay.color.array,
    p = clay.paint,
    j = i * 3,
    a = p[i * 4 + 3];
  c[j] = clayBase.r + (p[i * 4] - clayBase.r) * a;
  c[j + 1] = clayBase.g + (p[i * 4 + 1] - clayBase.g) * a;
  c[j + 2] = clayBase.b + (p[i * 4 + 2] - clayBase.b) * a;
}
function clayTint() {
  if (!clay.geo) return;
  clayBase.set(S.clayColor);
  for (let i = 0; i < clay.pos.count; i++) clayTintPoint(i);
  clay.color.needsUpdate = true;
}
const paintCol = new THREE.Color();
function clayPaintStep(pts, dt) {
  paintCol.set(S.color);
  const P = clay.pos.array,
    p = clay.paint,
    r2 = S.sculptR * S.sculptR;
  let touched = false;
  for (const [qx, qy, qz] of pts)
    for (let i = 0; i < clay.pos.count; i++) {
      const j = i * 3,
        d2 = (P[j] - qx) ** 2 + (P[j + 1] - qy) ** 2 + (P[j + 2] - qz) ** 2;
      if (d2 > r2) continue;
      touched = true;
      const f = 1 - Math.sqrt(d2) / S.sculptR,
        a = Math.min(1, Math.min(1, f * 3) * (0.2 + S.sculptStr) * dt * 14),
        o = i * 4,
        had = p[o + 3],
        cover = had + (1 - had) * a, // paint over paint: covers more, and mixes toward the new color
        mix = cover > 0 ? a / cover : 0;
      p[o] += (paintCol.r - p[o]) * mix;
      p[o + 1] += (paintCol.g - p[o + 1]) * mix;
      p[o + 2] += (paintCol.b - p[o + 2]) * mix;
      p[o + 3] = cover;
      clayTintPoint(i);
    }
  if (touched) clay.color.needsUpdate = true;
  return touched;
}
function newClay(shape = 'ball') {
  let g =
    shape === 'block'
      ? new THREE.BoxGeometry(0.24, 0.24, 0.24, 26, 26, 26)
      : new THREE.IcosahedronGeometry(0.14, 30);
  g.deleteAttribute('normal');
  g.deleteAttribute('uv');
  g = mergeVertices(g);
  g.computeVertexNormals();
  const n = g.attributes.position.count,
    sets = Array.from({ length: n }, () => new Set()),
    idx = g.index.array;
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i],
      b = idx[i + 1],
      c = idx[i + 2];
    sets[a].add(b).add(c);
    sets[b].add(a).add(c);
    sets[c].add(a).add(b);
  }
  if (clay.mesh) {
    turntable.remove(clay.mesh);
    clay.geo.dispose();
  }
  clay.geo = g;
  clay.pos = g.attributes.position;
  clay.pos.setUsage(THREE.DynamicDrawUsage);
  clay.nbr = sets.map((s) => Int32Array.from(s));
  // which triangles touch each vertex (packed lists), so normals can be recomputed just around the brush
  const vs = new Int32Array(n + 1);
  for (let i = 0; i < idx.length; i++) vs[idx[i] + 1]++;
  for (let i = 0; i < n; i++) vs[i + 1] += vs[i];
  const vl = new Int32Array(idx.length),
    fill = vs.slice(0, n);
  for (let i = 0; i < idx.length; i++) vl[fill[idx[i]]++] = (i / 3) | 0;
  clay.vfStart = vs;
  clay.vfList = vl;
  clay.mark = new Uint32Array(n);
  clay.stamp = 0;
  clay.moved = new Int32Array(n);
  clay.around = new Int32Array(n);
  g.attributes.normal.setUsage(THREE.DynamicDrawUsage);
  clay.paint = new Float32Array(n * 4);
  clay.color = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('color', clay.color);
  clayTint();
  clay.mesh = new THREE.Mesh(g, S.clayGlass ? glassMat(S.clayColor) : clayMat);
  clay.mesh.position.y = 0.025 + (shape === 'block' ? 0.12 : 0.14);
  turntable.add(clay.mesh);
  sculpt.undo = [];
}
function placeClay() {
  scene.updateMatrixWorld();
  camera.getWorldPosition(headPos);
  camera.getWorldDirection(fwd);
  fwd.y = 0;
  if (fwd.lengthSq() < 1e-4) fwd.set(0, 0, -1);
  fwd.normalize();
  const left = new THREE.Vector3().crossVectors(UP, fwd).normalize();
  sculptRoot.position
    .copy(headPos)
    .addScaledVector(fwd, renderer.xr.isPresenting ? 0.55 : 0.95)
    .addScaledVector(left, renderer.xr.isPresenting ? 0 : 0.1);
  sculptRoot.position.y = rig.position.y;
  sculptRoot.rotation.set(0, 0, 0);
  sculptRoot.lookAt(headPos.x, rig.position.y, headPos.z);
  sculptRoot.visible = true;
  sculpt.placed = true;
}
function setMode(m) {
  if (m === 'glass') glassEnter();
  if (S.mode === 'glass' && m !== 'glass') {
    toolSphere.visible = false;
    GL.root.visible = false;
    surfaceRoot.add(fireLight);
    fireLight.intensity = 0;
  }
  S.mode = m;
  if (m === 'sculpt') {
    if (!clay.mesh) newClay();
    if (!sculpt.placed) placeClay();
    sculptRoot.visible = true;
    SFX.squish();
  } else toolSphere.visible = false;
  updateTool();
  P.dirty = true;
}
const tV = new THREE.Vector3();
// Recompute normals only for vertices that moved and their neighbours (the same result as computeVertexNormals,
// which would redo all ~9000 vertices every frame).
function clayNormals(moved, count) {
  const P = clay.pos.array,
    N = clay.geo.attributes.normal.array,
    I = clay.geo.index.array,
    vs = clay.vfStart,
    vl = clay.vfList,
    mark = clay.mark,
    around = clay.around;
  const st = ++clay.stamp;
  let na = 0;
  for (let m = 0; m < count; m++) {
    const v = moved[m];
    if (mark[v] !== st) {
      mark[v] = st;
      around[na++] = v;
    }
    const nb = clay.nbr[v];
    for (let t = 0; t < nb.length; t++) {
      const q = nb[t];
      if (mark[q] !== st) {
        mark[q] = st;
        around[na++] = q;
      }
    }
  }
  for (let m = 0; m < na; m++) {
    const v = around[m];
    let nx = 0,
      ny = 0,
      nz = 0;
    for (let f = vs[v]; f < vs[v + 1]; f++) {
      const o = vl[f] * 3,
        a = I[o] * 3,
        b = I[o + 1] * 3,
        c = I[o + 2] * 3;
      const e1x = P[b] - P[a],
        e1y = P[b + 1] - P[a + 1],
        e1z = P[b + 2] - P[a + 2],
        e2x = P[c] - P[a],
        e2y = P[c + 1] - P[a + 1],
        e2z = P[c + 2] - P[a + 2];
      nx += e1y * e2z - e1z * e2y;
      ny += e1z * e2x - e1x * e2z;
      nz += e1x * e2y - e1y * e2x;
    }
    const l = Math.hypot(nx, ny, nz) || 1,
      j = v * 3;
    N[j] = nx / l;
    N[j + 1] = ny / l;
    N[j + 2] = nz / l;
  }
  clay.geo.attributes.normal.needsUpdate = true;
}
function sculptStep(tipW, dt, invert) {
  if (S.sculptTool === 'paint' && S.clayGlass) return false;
  if (!sculpt.active) {
    // painting only changes colors, everything else only changes the shape
    sculpt.undo.push(
      S.sculptTool === 'paint' ? { paint: clay.paint.slice() } : { pos: clay.pos.array.slice() },
    );
    if (sculpt.undo.length > 12) sculpt.undo.shift();
    sculpt.active = true;
  }
  const L = clay.mesh.worldToLocal(tV.copy(tipW));
  let tool = S.sculptTool;
  if (invert) tool = tool === 'add' ? 'carve' : tool === 'carve' ? 'add' : tool;
  if (tool === 'grab') return grabStep(L);
  const P = clay.pos.array,
    N = clay.geo.attributes.normal.array,
    r = S.sculptR,
    r2 = r * r,
    k = S.sculptStr,
    cnt = clay.pos.count;
  const pts = S.sym
    ? [
        [L.x, L.y, L.z],
        [-L.x, L.y, L.z],
      ]
    : [[L.x, L.y, L.z]];
  if (tool === 'paint') return clayPaintStep(pts, dt);
  let touched = false,
    nm = 0;
  const moved = clay.moved;
  for (const [qx, qy, qz] of pts)
    for (let i = 0; i < cnt; i++) {
      const j = i * 3,
        dx = P[j] - qx,
        dy = P[j + 1] - qy,
        dz = P[j + 2] - qz,
        d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > r2) continue;
      touched = true;
      moved[nm++] = i;
      const f = 1 - Math.sqrt(d2) / r,
        w = f * f * (3 - 2 * f);
      if (tool === 'smooth') {
        const nb = clay.nbr[i];
        let ax = 0,
          ay = 0,
          az = 0;
        for (let t = 0; t < nb.length; t++) {
          const q = nb[t] * 3;
          ax += P[q];
          ay += P[q + 1];
          az += P[q + 2];
        }
        const inv = 1 / nb.length,
          a = Math.min(1, w * k * dt * 14);
        P[j] += (ax * inv - P[j]) * a;
        P[j + 1] += (ay * inv - P[j + 1]) * a;
        P[j + 2] += (az * inv - P[j + 2]) * a;
      } else {
        const s = (tool === 'add' ? 1 : -1) * w * k * dt * 0.08;
        P[j] += N[j] * s;
        P[j + 1] += N[j + 1] * s;
        P[j + 2] += N[j + 2] * s;
      }
    }
  if (touched) {
    clay.pos.needsUpdate = true;
    clayNormals(moved, Math.min(nm, moved.length));
  }
  return touched;
}
function grabStep(L) {
  const P = clay.pos.array;
  if (!sculpt.grab) {
    const r = S.sculptR,
      r2 = r * r,
      idx = [],
      w = [],
      sx = [],
      p0 = [];
    for (const s of S.sym ? [1, -1] : [1]) {
      const qx = L.x * s;
      for (let i = 0; i < clay.pos.count; i++) {
        const j = i * 3,
          dx = P[j] - qx,
          dy = P[j + 1] - L.y,
          dz = P[j + 2] - L.z,
          d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > r2) continue;
        const f = 1 - Math.sqrt(d2) / r;
        idx.push(i);
        w.push(f * f * (3 - 2 * f));
        sx.push(s);
        p0.push(P[j], P[j + 1], P[j + 2]);
      }
    }
    if (!idx.length) return false;
    sculpt.grab = { start: L.clone(), idx, w, sx, p0 };
  }
  const g = sculpt.grab,
    dx = L.x - g.start.x,
    dy = L.y - g.start.y,
    dz = L.z - g.start.z,
    k = Math.min(1, 0.4 + S.sculptStr);
  for (let t = 0; t < g.idx.length; t++) {
    const j = g.idx[t] * 3,
      ww = g.w[t] * k;
    P[j] = g.p0[t * 3] + dx * ww * g.sx[t];
    P[j + 1] = g.p0[t * 3 + 1] + dy * ww;
    P[j + 2] = g.p0[t * 3 + 2] + dz * ww;
  }
  clay.pos.needsUpdate = true;
  clayNormals(g.idx, g.idx.length);
  return true;
}
function sculptEnd() {
  if (!sculpt.active) return;
  sculpt.active = false;
  sculpt.grab = null;
  clay.geo.computeBoundingSphere();
  clay.geo.computeBoundingBox();
}
function sculptUndo() {
  if (!sculpt.undo.length) return;
  const e = sculpt.undo.pop();
  if (e.paint) {
    clay.paint.set(e.paint);
    clayTint();
  } else {
    clay.pos.array.set(e.pos);
    clay.pos.needsUpdate = true;
    clay.geo.computeVertexNormals();
    clay.geo.computeBoundingSphere();
  }
  toast('Undo');
  SFX.undo();
}
function exportOBJ() {
  const P = clay.pos.array,
    N = clay.geo.attributes.normal.array,
    I = clay.geo.index.array;
  const out = ['# Sculpted in Open Studio VR', 'o sculpture'];
  for (let i = 0; i < P.length; i += 3)
    out.push(`v ${P[i].toFixed(5)} ${P[i + 1].toFixed(5)} ${P[i + 2].toFixed(5)}`);
  for (let i = 0; i < N.length; i += 3)
    out.push(`vn ${N[i].toFixed(4)} ${N[i + 1].toFixed(4)} ${N[i + 2].toFixed(4)}`);
  for (let i = 0; i < I.length; i += 3) {
    const a = I[i] + 1,
      b = I[i + 1] + 1,
      c = I[i + 2] + 1;
    out.push(`f ${a}//${a} ${b}//${b} ${c}//${c}`);
  }
  downloadBlob(
    new Blob([out.join('\n')], { type: 'text/plain' }),
    'open-studio-sculpture-' + Date.now() + '.obj',
  );
  toast('Exported .obj (opens in Blender, Nomad, 3D printers)');
  SFX.save();
}

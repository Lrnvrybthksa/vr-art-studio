'use strict';
// air.js — 3D air painting: ribbon and glowing strokes floating in space.

// ================== 3D air painting ==================
const AIR = { group: new THREE.Group(), strokes: [], cur: null, glow: false, w: 0.012 };
scene.add(AIR.group);
const airSide = new THREE.Vector3(),
  airDir = new THREE.Vector3(),
  airN = new THREE.Vector3();
function airAdd(p, ctrlObj) {
  let s = AIR.cur;
  const MAX = 2000;
  if (!s) {
    const pos = new Float32Array(MAX * 6),
      nor = new Float32Array(MAX * 6),
      idx = new Uint32Array((MAX - 1) * 6);
    for (let i = 0; i < MAX - 1; i++) {
      const a = i * 2,
        o = i * 6;
      idx[o] = a;
      idx[o + 1] = a + 1;
      idx[o + 2] = a + 2;
      idx[o + 3] = a + 1;
      idx[o + 4] = a + 3;
      idx[o + 5] = a + 2;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.setDrawRange(0, 0);
    const mat = AIR.glow
      ? new THREE.MeshBasicMaterial({
          color: S.color,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.9,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      : new THREE.MeshLambertMaterial({ color: S.color, side: THREE.DoubleSide });
    const m = new THREE.Mesh(g, mat);
    m.frustumCulled = false;
    AIR.group.add(m);
    s = AIR.cur = { m, g, pos, nor, n: 0, last: null };
    AIR.strokes.push(m);
  }
  if (s.last && s.last.distanceTo(p) < 0.004) return;
  if (s.n >= MAX) {
    airEnd();
    return;
  }
  airSide.set(1, 0, 0).transformDirection(ctrlObj.matrixWorld);
  airDir
    .copy(s.last ? p : airSide)
    .sub(s.last || new THREE.Vector3())
    .normalize();
  airN.crossVectors(airSide, airDir).normalize();
  const w = AIR.w / 2,
    i = s.n * 6;
  s.pos[i] = p.x - airSide.x * w;
  s.pos[i + 1] = p.y - airSide.y * w;
  s.pos[i + 2] = p.z - airSide.z * w;
  s.pos[i + 3] = p.x + airSide.x * w;
  s.pos[i + 4] = p.y + airSide.y * w;
  s.pos[i + 5] = p.z + airSide.z * w;
  for (let k = 0; k < 6; k += 3) {
    s.nor[i + k] = airN.x;
    s.nor[i + k + 1] = airN.y;
    s.nor[i + k + 2] = airN.z;
  }
  s.n++;
  s.last = (s.last || new THREE.Vector3()).copy(p);
  s.g.attributes.position.needsUpdate = true;
  s.g.attributes.normal.needsUpdate = true;
  s.g.setDrawRange(0, Math.max(0, (s.n - 1) * 6));
  sndT = 'blend';
  sndL = 0.25;
}
function airEnd() {
  if (!AIR.cur) return;
  const s = AIR.cur;
  AIR.cur = null;
  if (s.n < 2) {
    AIR.group.remove(s.m);
    AIR.strokes.pop();
    s.g.dispose();
    s.m.material.dispose();
  } else {
    s.m.userData.n = s.n;
    s.g.computeBoundingSphere();
    airPack();
  }
}
// Every separate stroke is a draw call (two in VR), and each one reserves room for 2000 points on the GPU.
// The newest AIR_KEEP strokes stay separate so Undo can remove them one by one; older ones are packed tightly into
// a few shared meshes (one for ribbons, one for glow) with the color stored per vertex.
const AIR_KEEP = 20,
  AIR_BATCH_MAX = 300000;
AIR.batches = [];
const airBatchMat = {
  lit: new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }),
  glow: new THREE.MeshBasicMaterial({
    vertexColors: true,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  }),
};
function airCompact(m) {
  const n = m.userData.n,
    g = m.geometry,
    vc = n * 2,
    c = m.material.color;
  const out = new THREE.BufferGeometry(),
    col = new Float32Array(vc * 3);
  for (let i = 0; i < vc; i++) {
    col[i * 3] = c.r;
    col[i * 3 + 1] = c.g;
    col[i * 3 + 2] = c.b;
  }
  out.setAttribute('position', new THREE.BufferAttribute(g.attributes.position.array.slice(0, vc * 3), 3));
  out.setAttribute('normal', new THREE.BufferAttribute(g.attributes.normal.array.slice(0, vc * 3), 3));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  out.setIndex(new THREE.BufferAttribute(g.index.array.slice(0, (n - 1) * 6), 1));
  return out;
}
function airPack() {
  if (AIR.strokes.length < AIR_KEEP + 10) return;
  const old = AIR.strokes.splice(0, AIR.strokes.length - AIR_KEEP),
    groups = { lit: [], glow: [] };
  for (const m of old) {
    groups[m.material.blending === THREE.AdditiveBlending ? 'glow' : 'lit'].push(airCompact(m));
    AIR.group.remove(m);
    m.geometry.dispose();
    m.material.dispose();
  }
  for (const kind of ['lit', 'glow']) {
    const gs = groups[kind];
    if (!gs.length) continue;
    let b = AIR.batches.find(
      (x) => x.kind === kind && x.mesh.geometry.attributes.position.count < AIR_BATCH_MAX,
    );
    if (b) {
      gs.unshift(b.mesh.geometry);
    }
    const merged = mergeGeometries(gs, false);
    gs.forEach((g) => g.dispose());
    merged.computeBoundingSphere();
    if (b) b.mesh.geometry = merged;
    else {
      const mesh = new THREE.Mesh(merged, airBatchMat[kind]);
      mesh.frustumCulled = false;
      AIR.group.add(mesh);
      AIR.batches.push({ kind, mesh });
    }
  }
}
function airUndo() {
  const m = AIR.strokes.pop();
  if (m) {
    AIR.group.remove(m);
    m.geometry.dispose();
    m.material.dispose();
    toast('Removed last air stroke');
    SFX.undo();
  } else if (AIR.batches.length)
    toast('Older air strokes are packed together for speed — use Clear air art to start over');
}
function airClear() {
  while (AIR.strokes.length) {
    const m = AIR.strokes.pop();
    AIR.group.remove(m);
    m.geometry.dispose();
    m.material.dispose();
  }
  for (const b of AIR.batches) {
    AIR.group.remove(b.mesh);
    b.mesh.geometry.dispose();
  }
  AIR.batches.length = 0;
  toast('Air art cleared');
}

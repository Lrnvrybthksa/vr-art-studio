'use strict';
// worlds.js — All 17 worlds, lighting presets, and merging static meshes for performance.

// ================== rooms & lighting ==================
const roomGroup = new THREE.Group();
scene.add(roomGroup);
let roomLight = null,
  roomTick = null;
const dummy = new THREE.Object3D();
// Objects that move each frame are flagged so mergeStatic leaves them alone.
const dyn = (...os) => {
  for (const o of os.flat()) o.userData.dyn = true;
};
// Each separate mesh costs a draw call (twice in VR, once per eye). After a world is built, combine all
// non-moving opaque meshes that look the same (same material settings) into one mesh.
function matKey(m) {
  if (
    !(
      m.isMeshLambertMaterial ||
      m.isMeshBasicMaterial ||
      m.isMeshPhongMaterial ||
      m.isMeshStandardMaterial
    ) ||
    m.transparent ||
    m.userData.keep
  )
    return null;
  return [
    m.type,
    m.color.getHex(),
    m.map ? m.map.uuid : '',
    m.side,
    m.flatShading,
    m.fog,
    m.wireframe,
    m.toneMapped,
    m.shininess,
    m.specular ? m.specular.getHex() : '',
    m.emissive ? m.emissive.getHex() : '',
    m.roughness,
    m.metalness,
  ].join('|');
}
const mergeM = new THREE.Matrix4();
function mergeStatic(root) {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert(),
    buckets = new Map();
  const visit = (o) => {
    for (const c of o.children) {
      if (c.userData.dyn || !c.visible) continue;
      if (c.isMesh && !c.isInstancedMesh && !c.children.length && !Array.isArray(c.material)) {
        const k = matKey(c.material),
          g = c.geometry;
        if (k && c.matrixWorld.determinant() > 0) {
          const key = k + '|' + (g.index ? 1 : 0) + '|' + Object.keys(g.attributes).sort().join(',');
          if (!buckets.has(key)) buckets.set(key, []);
          buckets.get(key).push(c);
        }
        continue;
      }
      if (c.isGroup || c.type === 'Object3D') visit(c);
    }
  };
  visit(root);
  for (const list of buckets.values()) {
    if (list.length < 2) continue;
    const geos = list.map((m) => {
      const g = m.geometry.clone();
      g.clearGroups();
      g.applyMatrix4(mergeM.multiplyMatrices(inv, m.matrixWorld));
      return g;
    });
    const merged = mergeGeometries(geos, false);
    geos.forEach((g) => g.dispose());
    if (!merged) continue;
    const mat = list[0].material,
      mesh = new THREE.Mesh(merged, mat);
    mesh.renderOrder = list[0].renderOrder;
    root.add(mesh);
    for (const m of list) {
      m.removeFromParent();
      m.geometry.dispose();
      if (m.material !== mat) m.material.dispose();
    }
  }
}
// Combine flat see-through decorations (puddles, glows, signs) into one mesh. Each part keeps its own color and
// see-through amount, stored on its corners. parts: [geometry, position, color, opacity, lying flat on the ground?]
function mergeSeeThrough(parts, opts) {
  const geos = parts.map(([g, pos, color, opacity, flat]) => {
    if (flat) g.rotateX(-Math.PI / 2);
    g.translate(...pos);
    const c = new THREE.Color(color),
      n = g.attributes.position.count,
      a = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b, opacity], i * 4);
    return g.setAttribute('color', new THREE.BufferAttribute(a, 4));
  });
  const m = new THREE.Mesh(
    mergeGeometries(geos, false),
    new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, ...opts }),
  );
  geos.forEach((g) => g.dispose());
  roomGroup.add(m);
  return m;
}
function texCanvas(size, draw, rep) {
  const c = mkCanvas(size, size);
  draw(c.getContext('2d'), size, mulberry32(3));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rep, rep);
  t.anisotropy = 4;
  return t;
}
const noiseTex = (bg, cols, rep, n = 6000, sz = 3) =>
  texCanvas(
    256,
    (c, s, r) => {
      c.fillStyle = bg;
      c.fillRect(0, 0, s, s);
      for (let i = 0; i < n; i++) {
        c.globalAlpha = 0.15 + r() * 0.2;
        c.fillStyle = cols[i % cols.length];
        c.fillRect(r() * s, r() * s, sz * r() + 1, sz * r() + 1);
      }
      c.globalAlpha = 1;
    },
    rep,
  );
function sky(top, mid, bot) {
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      t: { value: new THREE.Color(top) },
      m: { value: new THREE.Color(mid) },
      b: { value: new THREE.Color(bot) },
    },
    vertexShader:
      'varying vec3 vP;void main(){vP=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
    fragmentShader:
      'uniform vec3 t;uniform vec3 m;uniform vec3 b;varying vec3 vP;void main(){float h=vP.y;vec3 c=h>0.0?mix(m,t,pow(h,0.6)):mix(m,b,min(1.0,-h*4.0));gl_FragColor=vec4(c,1.0);\n#include <colorspace_fragment>\n}',
  });
  const s = new THREE.Mesh(new THREE.SphereGeometry(250, 32, 16), m);
  s.renderOrder = -1;
  return s;
}
function box(w, h, d, mat, x, y, z, ry = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.rotation.y = ry;
  roomGroup.add(m);
  return m;
}
function floor(size, mat) {
  const f = new THREE.Mesh(new THREE.PlaneGeometry(size, size), mat);
  f.rotation.x = -Math.PI / 2;
  f.position.y = 0.004;
  roomGroup.add(f);
  return f;
}
function tree(x, z, s = 1, col = '#3f7d3a') {
  box(0.25 * s, 1.4 * s, 0.25 * s, lam('#6b4a2b'), x, 0.7 * s, z);
  const f = new THREE.Mesh(new THREE.IcosahedronGeometry(1.1 * s, 0), lam(col, { flatShading: true }));
  f.position.set(x, 2.1 * s, z);
  roomGroup.add(f);
}
function windowTex(bg, lit, dark, litChance) {
  return texCanvas(
    256,
    (c, s, r) => {
      c.fillStyle = bg;
      c.fillRect(0, 0, s, s);
      for (let y = 12; y < s - 10; y += 28)
        for (let x = 12; x < s - 10; x += 30) {
          c.fillStyle = r() < litChance ? lit : dark;
          c.fillRect(x, y, 18, 18);
        }
    },
    1,
  );
}
function addStars(n, R) {
  const r = mulberry32(41),
    sp = [];
  for (let i = 0; i < n; i++) {
    const u = r() * 2 - 1,
      a = r() * TAU,
      q = Math.sqrt(1 - u * u);
    if (u < 0.02) continue;
    sp.push(Math.cos(a) * q * R, u * R, Math.sin(a) * q * R);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
  roomGroup.add(
    new THREE.Points(
      g,
      new THREE.PointsMaterial({ color: '#ffffff', size: 1.5, sizeAttenuation: false, fog: false }),
    ),
  );
}
function roomLights(sky_, ground, hi, dir, di, pos, tint = [1, 1, 1]) {
  roomLight = { sky: sky_, ground, hi, dir, di, pos, tint };
  applyLight();
}
function applyLight() {
  const p = LIGHTS[S.set.light],
    L = p && p.sky ? p : roomLight;
  if (!L) return;
  hemi.color.set(L.sky);
  hemi.groundColor.set(L.ground);
  hemi.intensity = L.hi;
  sun.color.set(L.dir);
  sun.intensity = L.di;
  if (roomLight) sun.position.set(...roomLight.pos);
  if (S.scr.dim && typeof screenRoot !== 'undefined' && screenRoot.visible) {
    hemi.intensity *= 0.3;
    sun.intensity *= 0.3;
  }
  lampLight.visible = !!(p && p.lamp) || S.set.lamp;
  applyOverlays();
  P.dirty = true;
}
function buildRoom(k) {
  if (S.room === 'gallery' && k !== 'gallery') leaveGallery();
  S.room = k;
  clearGroup(roomGroup, new Set([galleryGroup]));
  roomTick = null;
  S.theater = null;
  scene.fog = null;
  P.dirty = true;
  setAmbience(k);
  if (k === 'studio') {
    roomLights('#fff4e2', '#8a7660', 1.3, '#ffe2b8', 1.6, [-6, 8, 2], [1, 0.95, 0.88]);
    roomGroup.add(sky('#bfdcf5', '#e8f1f8', '#d9d3c7'));
    floor(
      12,
      lam('#fff', {
        map: texCanvas(
          512,
          (c, s, r) => {
            for (let y = 0; y < s; y += 32) {
              c.fillStyle = ['#a5774c', '#9a6d43', '#b0824f', '#94683f'][Math.floor(r() * 4)];
              c.fillRect(0, y, s, 32);
              c.fillStyle = 'rgba(0,0,0,.25)';
              c.fillRect(0, y, s, 2);
              c.fillRect(r() * s, y, 2, 32);
            }
          },
          3,
        ),
      }),
    );
    const walls = new THREE.Mesh(
      new THREE.BoxGeometry(12, 4.2, 12),
      lam('#efe8dc', { side: THREE.BackSide }),
    );
    walls.position.y = 2.08;
    roomGroup.add(walls);
    for (const z of [-3.5, -0.5, 2.5]) {
      box(0.05, 2.4, 2.2, basic('#dff1ff'), -5.97, 2.1, z);
      box(0.08, 2.5, 0.08, lam('#3a3a3a'), -5.93, 2.1, z);
      box(0.08, 0.08, 2.3, lam('#3a3a3a'), -5.93, 2.1, z);
    }
    box(2.2, 0.06, 1, lam('#7a5537'), 3.6, 0.9, -2);
    for (const [dx, dz] of [
      [-1, -0.4],
      [1, -0.4],
      [-1, 0.4],
      [1, 0.4],
    ])
      box(0.06, 0.9, 0.06, lam('#5b3f28'), 3.6 + dx, 0.45, -2 + dz);
    for (let i = 0; i < 3; i++) {
      const j = new THREE.Mesh(
        new THREE.CylinderGeometry(0.06, 0.06, 0.15, 12),
        lam('#cfe4ea', { transparent: true, opacity: 0.7 }),
      );
      j.position.set(3.1 + i * 0.25, 1.01, -2.2);
      roomGroup.add(j);
      for (let b = 0; b < 4; b++)
        box(0.01, 0.3, 0.01, lam('#b5452f'), 3.1 + i * 0.25 + (b - 1.5) * 0.015, 1.1, -2.2 + (b % 2) * 0.02);
    }
    ['#d1271f', '#23379a', '#f4c21a', '#0f5c4a', '#ec7b1c', '#4b2a6e'].forEach((c, i) =>
      box(0.12, 0.03, 0.035, lam(c), 3.9 + (i % 3) * 0.16, 0.945, -1.8 + Math.floor(i / 3) * 0.1),
    );
    for (let i = 0; i < 4; i++) {
      const cv = box(
        0.9 - i * 0.12,
        0.7 - i * 0.08,
        0.03,
        lam(['#f3efe6', '#e8d7c0', '#f6e0d0', '#dfe9ef'][i]),
        5.85 - i * 0.06,
        0.36 - i * 0.04,
        2.2 + i * 0.05,
        Math.PI / 2,
      );
      cv.rotation.z = 0.12;
    }
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.17, 0.4, 14), lam('#b8613f'));
    pot.position.set(-4.8, 0.2, -5);
    roomGroup.add(pot);
    const pl = new THREE.Mesh(new THREE.IcosahedronGeometry(0.5, 1), lam('#4f8a3c', { flatShading: true }));
    pl.position.set(-4.8, 0.85, -5);
    roomGroup.add(pl);
    const rug = new THREE.Mesh(new THREE.CircleGeometry(1.6, 40), lam('#a8443a'));
    rug.rotation.x = -Math.PI / 2;
    rug.position.y = 0.008;
    roomGroup.add(rug);
    box(0.8, 1.2, 0.4, lam('#e8e2d6'), -3, 0.6, -5.7);
    for (let i = 0; i < 3; i++) box(0.7, 0.02, 0.36, lam('#c9bfae'), -3, 0.3 + i * 0.35, -5.68);
  } else if (k === 'plaza') {
    roomLights('#dff0ff', '#8b8780', 1.2, '#fff3dc', 1.8, [8, 14, 6]);
    scene.fog = new THREE.Fog('#cfe6f7', 40, 160);
    roomGroup.add(sky('#3d8fe0', '#cfe6f7', '#9a9690'));
    floor(240, lam('#fff', { map: noiseTex('#a7a49e', ['#7c7973', '#cfccc6'], 50) }));
    const wt = windowTex('#e8e2d6', '#9fc3dd', '#5f7d93', 0.5),
      cols = ['#e9c9a3', '#c7d6e0', '#e3b6a8', '#d8d0b8', '#b9c9b0', '#f0dcc0', '#c9b8d8'],
      r = mulberry32(11);
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * TAU + 0.2,
        d = 34 + r() * 14,
        h = 8 + r() * 22,
        w = 6 + r() * 6;
      box(w, h, w, lam(cols[i % cols.length], { map: wt }), Math.cos(a) * d, h / 2, Math.sin(a) * d, -a);
    }
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + 0.4;
      tree(Math.cos(a) * 14, Math.sin(a) * 14, 1.1);
    }
    for (const [x, z, ry] of [
      [-4, 4, 0],
      [4, 4, 0],
      [0, 6, Math.PI / 2],
    ]) {
      box(1.8, 0.08, 0.5, lam('#7a5537'), x, 0.45, z, ry);
      box(1.8, 0.45, 0.08, lam('#444'), x, 0.22, z, ry);
    }
    for (const [x, z] of [
      [-6, -2],
      [6, -2],
    ]) {
      box(0.1, 3.5, 0.1, lam('#333'), x, 1.75, z);
      box(0.4, 0.15, 0.4, basic('#fff3c4'), x, 3.5, z);
    }
    for (let i = 0; i < 5; i++) {
      const c = new THREE.Mesh(
        new THREE.CylinderGeometry(0.13, 0.12, 0.3, 12),
        lam(PALETTES.Spray[i * 3][1]),
      );
      c.position.set(-2 + i * 0.35, 0.15, -1.2);
      roomGroup.add(c);
    }
  } else if (k === 'city') {
    buildCity();
  } else if (k === 'gallery') {
    roomLights('#ffffff', '#5a5a5e', 1.5, '#ffffff', 0.6, [2, 8, 3]);
    roomGroup.add(sky('#222', '#222', '#222'));
    const fl = floor(26, lam('#fff', { map: noiseTex('#3d3d40', ['#2c2c2f', '#505055'], 8) }));
    fl.position.z = -4;
    const walls = new THREE.Mesh(new THREE.BoxGeometry(24, 5, 18), lam('#ecebe7', { side: THREE.BackSide }));
    walls.position.set(0, 2.48, -4);
    roomGroup.add(walls);
    box(10, 3.6, 0.3, lam('#f4f2ee'), 0, 1.8, -5);
    for (let x = -10; x <= 10; x += 4) box(0.1, 0.06, 16, basic('#f7f3ea'), x, 4.95, -4);
    box(2.4, 0.45, 0.6, lam('#3a2c22'), 0, 0.225, 1.5);
    box(2.4, 0.45, 0.6, lam('#3a2c22'), 0, 0.225, -9);
    box(0.6, 0.9, 0.6, lam('#f4f2ee'), -8, 0.45, -8);
    box(0.6, 0.9, 0.6, lam('#f4f2ee'), 8, 0.45, -8);
    const sc = new THREE.Mesh(new THREE.TorusKnotGeometry(0.22, 0.07, 80, 10), lam('#c79a3b'));
    sc.position.set(-8, 1.2, -8);
    roomGroup.add(sc);
    const sp = new THREE.Mesh(new THREE.IcosahedronGeometry(0.28, 0), lam('#3b6fd6', { flatShading: true }));
    sp.position.set(8, 1.2, -8);
    roomGroup.add(sp);
    roomGroup.add(galleryGroup);
    refreshGallery();
    spawnVisitors();
  } else if (k === 'rooftop') {
    roomLights('#ffc7a0', '#4a3550', 1.1, '#ff9a5a', 1.6, [-20, 4, -30], [1.05, 0.86, 0.72]);
    scene.fog = new THREE.Fog('#e88a78', 50, 190);
    roomGroup.add(sky('#2b1d4f', '#f08a6a', '#3a2a44'));
    floor(34, lam('#fff', { map: noiseTex('#6f6a70', ['#4f4a52', '#8d888e'], 10) }));
    for (const [x, z, w, d] of [
      [0, -17, 34, 0.4],
      [0, 17, 34, 0.4],
      [-17, 0, 0.4, 34],
      [17, 0, 0.4, 34],
    ])
      box(w, 1.05, d, lam('#8a7f86'), x, 0.52, z);
    const wt = windowTex('#1d1830', '#ffd38a', '#2c2545', 0.35),
      r = mulberry32(5);
    for (let i = 0; i < 80; i++) {
      const a = r() * TAU,
        d = 40 + r() * 60,
        h = 10 + r() * 40,
        w = 5 + r() * 8;
      box(w, h, w, basic('#ffffff', { map: wt }), Math.cos(a) * d, h / 2 - 14, Math.sin(a) * d, r() * 3);
    }
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 2, 16), lam('#6b4a35'));
    tank.position.set(10, 2.6, 10);
    roomGroup.add(tank);
    for (const [dx, dz] of [
      [-0.7, -0.7],
      [0.7, -0.7],
      [-0.7, 0.7],
      [0.7, 0.7],
    ])
      box(0.1, 1.6, 0.1, lam('#333'), 10 + dx, 0.8, 10 + dz);
    const sunM = new THREE.Mesh(new THREE.CircleGeometry(8, 32), basic('#ffd9a0', { fog: false }));
    sunM.position.set(-80, 10, -150);
    sunM.lookAt(0, 1.6, 0);
    roomGroup.add(sunM);
    for (let i = 0; i < 20; i++) {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), basic('#ffe8a8'));
      b.position.set(-9 + i * 0.9, 2.4 + Math.sin(i * 0.7) * 0.15, -16);
      roomGroup.add(b);
    }
  } else if (k === 'forest') {
    roomLights('#e6f4ff', '#5d6b3a', 1.25, '#fff1d6', 1.7, [10, 16, -6], [0.98, 1, 0.98]);
    scene.fog = new THREE.Fog('#d8ebf2', 30, 150);
    roomGroup.add(sky('#6fb2e8', '#d8ebf2', '#6c7a4a'));
    floor(260, lam('#fff', { map: noiseTex('#5f8f3e', ['#4a7a31', '#78a84f', '#6b8f3a'], 50, 9000) }));
    const lake = new THREE.Mesh(
      new THREE.CircleGeometry(7, 48),
      lam('#4f8fb8', { transparent: true, opacity: 0.92 }),
    );
    lake.rotation.x = -Math.PI / 2;
    lake.position.set(-9, 0.02, -14);
    roomGroup.add(lake);
    const r = mulberry32(9),
      N = 180,
      im = new THREE.InstancedMesh(new THREE.ConeGeometry(1, 3, 7), lam('#2f6b35', { flatShading: true }), N),
      it = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.15, 0.2, 1, 6), lam('#5b3f28'), N),
      m = new THREE.Matrix4(),
      q = new THREE.Quaternion(),
      sc = new THREE.Vector3(),
      p = new THREE.Vector3();
    for (let i = 0; i < N; i++) {
      let x, z;
      do {
        x = (r() - 0.5) * 130;
        z = (r() - 0.5) * 130;
      } while (Math.hypot(x, z) < 14 || Math.hypot(x + 9, z + 14) < 8.5);
      const s = 0.8 + r() * 1.4;
      m.compose(p.set(x, 1 + 1.5 * s, z), q.identity(), sc.set(s, s, s));
      im.setMatrixAt(i, m);
      m.compose(p.set(x, 0.5 * s, z), q, sc.set(s, s, s));
      it.setMatrixAt(i, m);
    }
    roomGroup.add(im, it);
    for (let i = 0; i < 7; i++) {
      const mt = new THREE.Mesh(
        new THREE.ConeGeometry(18 + r() * 10, 25 + r() * 20, 6),
        lam('#7d8fa8', { flatShading: true }),
      );
      const a = -Math.PI / 2 + (i - 3) * 0.32;
      mt.position.set(Math.cos(a) * 110, 10, Math.sin(a) * 110);
      roomGroup.add(mt);
    }
    for (let i = 0; i < 8; i++) {
      const rk = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.3 + r() * 0.5, 0),
        lam('#8a8780', { flatShading: true }),
      );
      const a = r() * TAU;
      rk.position.set(-9 + Math.cos(a) * 7.3, 0.15, -14 + Math.sin(a) * 7.3);
      roomGroup.add(rk);
    }
    tree(5, -7, 1.2, '#4f8a3c');
    tree(-5, 6, 1, '#5a9440');
  } else if (k === 'beach') {
    roomLights('#fff6e0', '#c8b48a', 1.3, '#fff1d0', 1.9, [10, 14, -8], [1.02, 1, 0.95]);
    scene.fog = new THREE.Fog('#cfe9f7', 70, 240);
    roomGroup.add(sky('#2f8de0', '#cdeafc', '#e9dcc0'));
    floor(300, lam('#fff', { map: noiseTex('#e7d3a6', ['#d6bf8e', '#f3e4c0'], 60) }));
    const wet = new THREE.Mesh(new THREE.PlaneGeometry(300, 5), lam('#c9b07e'));
    wet.rotation.x = -Math.PI / 2;
    wet.position.set(0, 0.008, -12.5);
    roomGroup.add(wet);
    const wtex = texCanvas(
      256,
      (c, s, r) => {
        c.fillStyle = '#2a8fc4';
        c.fillRect(0, 0, s, s);
        for (let i = 0; i < 120; i++) {
          c.globalAlpha = 0.15 + r() * 0.25;
          c.fillStyle = r() < 0.6 ? '#5fc0ea' : '#1b6e9c';
          c.fillRect(r() * s, r() * s, 20 + r() * 60, 2 + r() * 3);
        }
        c.globalAlpha = 1;
      },
      20,
    );
    const ocean = new THREE.Mesh(
      new THREE.PlaneGeometry(400, 200),
      new THREE.MeshPhongMaterial({ map: wtex, shininess: 90, specular: new THREE.Color('#ffffff') }),
    );
    ocean.rotation.x = -Math.PI / 2;
    ocean.position.set(0, 0.02, -115);
    roomGroup.add(ocean);
    const foams = [];
    for (let i = 0; i < 3; i++) {
      const f = new THREE.Mesh(
        new THREE.PlaneGeometry(300, 0.7),
        basic('#ffffff', { transparent: true, opacity: 0.7 }),
      );
      f.rotation.x = -Math.PI / 2;
      f.position.set(0, 0.03, -14 - i * 2.5);
      roomGroup.add(f);
      foams.push(f);
    }
    const fg = new THREE.PlaneGeometry(2.4, 0.5);
    fg.rotateX(-Math.PI / 2);
    const lm = lam('#3f8f3a', { side: THREE.DoubleSide }),
      tm = lam('#8a6a45');
    const palm = (x, z, s, lean) => {
      const g = new THREE.Group();
      g.position.set(x, 0, z);
      g.rotation.y = x * 1.7;
      roomGroup.add(g);
      let px = 0,
        py = 0;
      for (let i = 0; i < 8; i++) {
        const seg = new THREE.Mesh(
          new THREE.CylinderGeometry(0.16 * s - i * 0.008, 0.18 * s - i * 0.008, 0.7 * s, 8),
          tm,
        );
        px += lean * i * 0.035 * s;
        seg.position.set(px, py + 0.35 * s, 0);
        seg.rotation.z = -lean * 0.25;
        g.add(seg);
        py += 0.66 * s;
      }
      for (let i = 0; i < 8; i++) {
        const fr = new THREE.Mesh(fg, lm);
        const a = (i / 8) * TAU;
        fr.scale.setScalar(s);
        fr.position.set(px + Math.cos(a) * 1.1 * s, py - 0.25 * s, Math.sin(a) * 1.1 * s);
        fr.rotation.set(0, -a, -0.45);
        g.add(fr);
      }
      for (let i = 0; i < 3; i++) {
        const cn = new THREE.Mesh(new THREE.SphereGeometry(0.12 * s, 8, 6), lam('#5a3d22'));
        cn.position.set(px + Math.cos(i * 2) * 0.2 * s, py - 0.15 * s, Math.sin(i * 2) * 0.2 * s);
        g.add(cn);
      }
    };
    palm(-6, -6, 1.1, 1);
    palm(7, -8, 1, 0.8);
    palm(-10, 3, 1.2, 0.6);
    palm(11, 4, 0.9, 1.2);
    palm(4, 9, 1, 0.9);
    palm(-4, 10, 1.1, 0.7);
    box(0.06, 2.3, 0.06, lam('#ddd'), 3, 1.15, -3);
    const umb = new THREE.Mesh(new THREE.ConeGeometry(1.4, 0.5, 12), lam('#e8433f'));
    umb.position.set(3, 2.35, -3);
    roomGroup.add(umb);
    const towel = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 1.8), lam('#2f7fc1'));
    towel.rotation.x = -Math.PI / 2;
    towel.rotation.z = 0.3;
    towel.position.set(3.7, 0.012, -2.2);
    roomGroup.add(towel);
    const ball = new THREE.Mesh(
      new THREE.SphereGeometry(0.25, 16, 12),
      lam('#fff', {
        map: texCanvas(
          128,
          (c, s) => {
            ['#e8433f', '#ffffff', '#2f7fc1', '#ffd400', '#ffffff', '#3fbf5f'].forEach((col, i) => {
              c.fillStyle = col;
              c.fillRect((i * s) / 6, 0, s / 6 + 1, s);
            });
          },
          1,
        ),
      }),
    );
    ball.position.set(2, 0.25, -1.4);
    roomGroup.add(ball);
    const sandM = lam('#d8c08e');
    [
      [0, 0.3, 0.5],
      [0.45, 0.2, 0.3],
      [-0.45, 0.2, 0.3],
    ].forEach(([dx, h, r]) => {
      const t = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.1, h * 2, 10), sandM);
      t.position.set(-2 + dx, h, -4);
      roomGroup.add(t);
      const cn = new THREE.Mesh(new THREE.ConeGeometry(r * 1.05, r * 1.2, 10), sandM);
      cn.position.set(-2 + dx, h * 2 + r * 0.6, -4);
      roomGroup.add(cn);
    });
    for (let i = 0; i < 6; i++) {
      const rk = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.4 + Math.random() * 0.6, 0),
        lam('#7d7a72', { flatShading: true }),
      );
      rk.position.set(-14 + i * 5.5, 0.2, -11.5 + Math.random());
      roomGroup.add(rk);
    }
    const isl = new THREE.Mesh(new THREE.ConeGeometry(20, 10, 10), lam('#5d8f4a', { flatShading: true }));
    isl.position.set(80, 0, -170);
    roomGroup.add(isl);
    const sunD = new THREE.Mesh(new THREE.CircleGeometry(9, 32), basic('#fff4c8', { fog: false }));
    sunD.position.set(40, 38, -210);
    sunD.lookAt(0, 1.6, 0);
    roomGroup.add(sunD);
    const boat = new THREE.Group();
    boat.position.set(-40, 0.3, -70);
    roomGroup.add(boat);
    boat.add(Object.assign(new THREE.Mesh(new THREE.BoxGeometry(3, 0.6, 1), lam('#f4f2ee')), {}));
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 3.5, 6), lam('#6b4a2b'));
    mast.position.y = 2;
    boat.add(mast);
    const sh = new THREE.Shape();
    sh.moveTo(0, 0);
    sh.lineTo(1.6, 0);
    sh.lineTo(0, 3);
    sh.lineTo(0, 0);
    const sail = new THREE.Mesh(new THREE.ShapeGeometry(sh), lam('#ffffff', { side: THREE.DoubleSide }));
    sail.position.set(0.05, 0.4, 0);
    boat.add(sail);
    const gulls = [];
    for (let i = 0; i < 5; i++) {
      const g = new THREE.Group();
      const wm = basic('#f4f4f4');
      const w1 = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.02, 0.1), wm),
        w2 = w1.clone();
      w1.position.x = -0.2;
      w2.position.x = 0.2;
      g.add(w1, w2);
      roomGroup.add(g);
      gulls.push({ g, w1, w2, r: 14 + i * 3, h: 9 + i * 1.3, ph: i * 1.3, sp: 0.12 + i * 0.02 });
    }
    dyn(
      foams,
      boat,
      gulls.map((q) => q.g),
    );
    roomTick = (dt, t) => {
      wtex.offset.x += dt * 0.008;
      wtex.offset.y += dt * 0.012;
      foams.forEach((f, i) => {
        f.position.z = -14 - i * 2.5 + Math.sin(t * 0.55 + i * 1.2) * 1.3;
        f.material.opacity = 0.35 + 0.35 * Math.sin(t * 0.55 + i * 1.2 + 1);
      });
      boat.position.x += dt * 0.6;
      if (boat.position.x > 60) boat.position.x = -60;
      boat.rotation.z = Math.sin(t) * 0.04;
      for (const q of gulls) {
        const a = q.ph + t * q.sp;
        q.g.position.set(Math.cos(a) * q.r, q.h + Math.sin(t + q.ph) * 0.5, -20 + Math.sin(a) * q.r);
        q.g.rotation.y = -a;
        const fl = Math.sin(t * 6 + q.ph) * 0.5;
        q.w1.rotation.z = fl;
        q.w2.rotation.z = -fl;
      }
    };
  } else if (k === 'zen') {
    roomLights('#fff0f4', '#7a8a6a', 1.2, '#fff2e6', 1.5, [6, 12, 4], [1, 0.97, 0.97]);
    scene.fog = new THREE.Fog('#f6e6ec', 30, 150);
    roomGroup.add(sky('#a9cfee', '#f8e9ef', '#9db08a'));
    floor(220, lam('#fff', { map: noiseTex('#6f8f4e', ['#5d7d3f', '#86a660'], 50) }));
    const rocksAt = [
      [150, 180],
      [380, 330],
    ];
    const sand = new THREE.Mesh(
      new THREE.PlaneGeometry(12, 9),
      lam('#fff', {
        map: texCanvas(
          512,
          (c, s) => {
            c.fillStyle = '#d9d4c7';
            c.fillRect(0, 0, s, s);
            c.strokeStyle = 'rgba(120,110,95,.35)';
            c.lineWidth = 3;
            for (let y = 10; y < s; y += 14) {
              c.beginPath();
              c.moveTo(0, y);
              for (let x = 0; x <= s; x += 16) c.lineTo(x, y + Math.sin(x / 60) * 3);
              c.stroke();
            }
            for (const [cx, cy] of rocksAt) {
              c.fillStyle = '#d9d4c7';
              c.beginPath();
              c.arc(cx, cy, 110, 0, TAU);
              c.fill();
              for (let r = 24; r < 110; r += 14) {
                c.beginPath();
                c.arc(cx, cy, r, 0, TAU);
                c.stroke();
              }
            }
          },
          1,
        ),
      }),
    );
    sand.rotation.x = -Math.PI / 2;
    sand.position.set(0, 0.008, -1.5);
    roomGroup.add(sand);
    for (const [cx, cy] of rocksAt) {
      const rk = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.35, 0),
        lam('#6f6c66', { flatShading: true }),
      );
      rk.scale.set(1.3, 0.8, 1);
      rk.position.set((cx / 512 - 0.5) * 12, 0.22, -1.5 + (cy / 512 - 0.5) * 9);
      roomGroup.add(rk);
    }
    const pinks = [
        lam('#f7b8cc', { flatShading: true }),
        lam('#f9cfdc', { flatShading: true }),
        lam('#f3a5be', { flatShading: true }),
      ],
      bark = lam('#4a3228');
    const sakura = (x, z, s) => {
      const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.12 * s, 0.22 * s, 2.4 * s, 8), bark);
      tr.position.set(x, 1.2 * s, z);
      tr.rotation.z = 0.08;
      roomGroup.add(tr);
      for (let i = 0; i < 3; i++) {
        const b = new THREE.Mesh(new THREE.CylinderGeometry(0.05 * s, 0.09 * s, 1.3 * s, 6), bark);
        const a = (i / 3) * TAU;
        b.position.set(x + Math.cos(a) * 0.4 * s, 2.6 * s, z + Math.sin(a) * 0.4 * s);
        b.rotation.set(Math.sin(a) * 0.7, 0, -Math.cos(a) * 0.7);
        roomGroup.add(b);
      }
      for (let i = 0; i < 8; i++) {
        const bl = new THREE.Mesh(
          new THREE.IcosahedronGeometry((0.6 + Math.random() * 0.5) * s, 0),
          pinks[i % 3],
        );
        const a = Math.random() * TAU,
          d = Math.random() * 1.1 * s;
        bl.position.set(x + Math.cos(a) * d, 3.1 * s + Math.random() * 0.9 * s, z + Math.sin(a) * d);
        roomGroup.add(bl);
      }
    };
    [
      [-6, -7, 1.1],
      [7, -6, 1],
      [-8, 4, 1.2],
      [9, 5, 0.9],
      [0, -13, 1.3],
      [-13, -2, 1],
      [13, -1, 1.1],
    ].forEach((a) => sakura(...a));
    const red = lam('#c8322a'),
      blk = lam('#222');
    for (const x of [-1.8, 1.8]) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 4, 12), red);
      p.position.set(x, 2, -10);
      roomGroup.add(p);
    }
    box(5.2, 0.3, 0.45, blk, 0, 4.3, -10);
    box(4.6, 0.25, 0.3, red, 0, 3.6, -10);
    const st = lam('#9a968e');
    box(0.5, 0.3, 0.5, st, 3.5, 0.15, -4);
    box(0.2, 0.7, 0.2, st, 3.5, 0.65, -4);
    box(0.6, 0.4, 0.6, st, 3.5, 1.2, -4);
    box(0.3, 0.25, 0.3, basic('#fff3c4'), 3.5, 1.2, -4);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(0.6, 0.35, 4), st);
    roof.position.set(3.5, 1.58, -4);
    roof.rotation.y = Math.PI / 4;
    roomGroup.add(roof);
    const pond = new THREE.Mesh(new THREE.CircleGeometry(2.6, 40), lam('#3f6f86'));
    pond.rotation.x = -Math.PI / 2;
    pond.position.set(-5, 0.012, -4);
    roomGroup.add(pond);
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * TAU,
        rk = new THREE.Mesh(new THREE.DodecahedronGeometry(0.22, 0), lam('#7a776f', { flatShading: true }));
      rk.position.set(-5 + Math.cos(a) * 2.75, 0.1, -4 + Math.sin(a) * 2.75);
      roomGroup.add(rk);
    }
    const koi = [];
    for (let i = 0; i < 6; i++) {
      const f = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), lam(i % 2 ? '#ff8a2a' : '#f4f1ea'));
      f.scale.set(0.2, 0.05, 0.07);
      roomGroup.add(f);
      koi.push({ f, r: 0.8 + i * 0.25, ph: i, sp: 0.4 + i * 0.05 });
    }
    const bam = lam('#6f9a3c');
    for (let i = 0; i < 46; i++) {
      const h = 4 + Math.random() * 3,
        b = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, h, 6), bam);
      b.position.set(-16 + i * 0.7 + Math.random() * 0.3, h / 2, -16 - Math.random() * 2);
      roomGroup.add(b);
    }
    for (let i = 0; i < 5; i++) {
      const mt = new THREE.Mesh(new THREE.ConeGeometry(25, 30, 6), lam('#b9a7b4', { flatShading: true }));
      mt.position.set(-80 + i * 40, 10, -120);
      roomGroup.add(mt);
    }
    const N = 260,
      pet = new THREE.InstancedMesh(
        new THREE.PlaneGeometry(0.035, 0.025),
        basic('#f7c1d3', { side: THREE.DoubleSide }),
        N,
      ),
      pd = [];
    for (let i = 0; i < N; i++)
      pd.push({
        x: (Math.random() - 0.5) * 28,
        y: Math.random() * 8,
        z: (Math.random() - 0.5) * 28,
        ph: Math.random() * TAU,
      });
    roomGroup.add(pet);
    dyn(koi.map((q) => q.f));
    roomTick = (dt, t) => {
      for (let i = 0; i < N; i++) {
        const q = pd[i];
        q.y -= dt * (0.25 + (i % 5) * 0.05);
        q.x += Math.sin(t + q.ph) * dt * 0.3;
        q.z += dt * 0.08;
        if (q.y < 0) {
          q.y = 6 + Math.random() * 3;
          q.x = (Math.random() - 0.5) * 28;
          q.z = (Math.random() - 0.5) * 28;
        }
        dummy.position.set(q.x, q.y, q.z);
        dummy.rotation.set(t + q.ph, t * 0.7 + q.ph, 0);
        dummy.updateMatrix();
        pet.setMatrixAt(i, dummy.matrix);
      }
      pet.instanceMatrix.needsUpdate = true;
      for (const q of koi) {
        const a = q.ph + t * q.sp;
        q.f.position.set(-5 + Math.cos(a) * q.r, 0.03, -4 + Math.sin(a) * q.r);
        q.f.rotation.y = -(a + Math.PI / 2);
      }
    };
  } else if (k === 'neon') {
    roomLights('#6a48a8', '#120c1e', 0.6, '#8f7dff', 0.3, [0, 10, 5], [0.95, 0.86, 1.05]);
    scene.fog = new THREE.Fog('#1a1030', 18, 80);
    roomGroup.add(sky('#0b0620', '#2a1048', '#0b0814'));
    floor(
      160,
      new THREE.MeshPhongMaterial({
        map: noiseTex('#1b1b24', ['#101018', '#2a2a38'], 40),
        shininess: 100,
        specular: new THREE.Color('#6a5aa8'),
      }),
    );
    const wt = windowTex('#14101f', '#ffcf7a', '#1f1a30', 0.3),
      wt2 = windowTex('#100c1a', '#7ad8ff', '#1c1830', 0.25),
      r = mulberry32(21);
    for (const side of [-1, 1])
      for (let z = 12; z > -70; z -= 8) {
        const h = 10 + r() * 25,
          w = 6 + r() * 2;
        box(w, h, 7.6, basic('#ffffff', { map: r() < 0.5 ? wt : wt2 }), side * (4.2 + w / 2), h / 2, z);
      }
    // all signs share one picture (a row each) and one mesh, farthest first so near ones cover far ones
    const signText = [
      ['PAINT', '#ff3e9a'],
      ['OPEN 24H', '#3ee8ff'],
      ['ART ★', '#ffe14a'],
      ['NOODLES', '#ff5a3c'],
      ['STUDIO', '#b15cff'],
      ['ARCADE', '#5aff8a'],
      ['GALLERY', '#ff9f3e'],
      ['MURALS', '#ff6ad5'],
    ];
    const signCanvas = mkCanvas(512, 160 * signText.length),
      sx = signCanvas.getContext('2d');
    sx.font = '800 88px system-ui,sans-serif';
    sx.textAlign = 'center';
    sx.textBaseline = 'middle';
    const signParts = signText.map(([text, col], i) => {
      const y = i * 160;
      sx.save();
      sx.beginPath();
      sx.rect(0, y + 1, 512, 158);
      sx.clip();
      sx.shadowColor = col;
      sx.shadowBlur = 30;
      sx.strokeStyle = col;
      sx.lineWidth = 7;
      sx.strokeText(text, 256, y + 84);
      sx.shadowBlur = 14;
      sx.fillStyle = '#ffffff';
      sx.fillText(text, 256, y + 84);
      sx.restore();
      const g = new THREE.PlaneGeometry(2.2, 0.69),
        uv = g.attributes.uv;
      for (let q = 0; q < 4; q++) uv.setY(q, 1 - (i + 1 - uv.getY(q)) / signText.length);
      return [g, [(i % 2 ? -1 : 1) * 3.1, 3.6 + (i % 3) * 1.6, 2 - i * 6.5], '#ffffff', 1];
    });
    const signTex = new THREE.CanvasTexture(signCanvas);
    signTex.colorSpace = THREE.SRGBColorSpace;
    // Neon glow on the wet street: soft additive patches instead of 3 point lights. Real lights cost every lit surface
    // extra work on every pixel and make all materials recompile when you enter or leave this world.
    const glowTex = (() => {
      const c = mkCanvas(256, 256),
        x = c.getContext('2d'),
        g = x.createRadialGradient(128, 128, 0, 128, 128, 128);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.35, 'rgba(255,255,255,.45)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = g;
      x.fillRect(0, 0, 256, 256);
      const t = new THREE.CanvasTexture(c);
      return t;
    })();
    const puddles = [];
    for (let i = 0; i < 12; i++)
      puddles.push([
        new THREE.CircleGeometry(0.5 + Math.random() * 0.9, 20),
        [(Math.random() - 0.5) * 6, 0.01, 4 - Math.random() * 40],
        ['#3a2a6a', '#4a2050', '#1f3a5a'][i % 3],
        0.7,
        true,
      ]);
    mergeSeeThrough(puddles).renderOrder = -2;
    const glows = [];
    for (const [c, x, z] of [
      ['#ff3e9a', 3.5, 4],
      ['#3ee8ff', -3.5, -2.5],
      ['#b15cff', 3.5, -22],
    ])
      glows.push(
        [new THREE.PlaneGeometry(9, 9), [x, 0.015, z], c, 0.13, true],
        [new THREE.PlaneGeometry(2.2, 5), [x * 0.72, 0.02, z + 2.5], c, 0.08, true],
      );
    mergeSeeThrough(glows, {
      map: glowTex,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }).renderOrder = -1;
    const signs = mergeSeeThrough(signParts.reverse(), {
        map: signTex,
        depthWrite: false,
        side: THREE.DoubleSide,
        fog: false,
      }),
      signLit = {};
    for (let z = 2; z > -40; z -= 10)
      for (let i = 0; i < 9; i++) {
        const b = new THREE.Mesh(
          new THREE.SphereGeometry(0.06, 8, 6),
          basic(['#ffd27a', '#ff6ad5', '#3ee8ff'][i % 3]),
        );
        b.position.set(-4 + i, 6.2 - Math.sin((i / 8) * Math.PI) * 0.6, z);
        roomGroup.add(b);
      }
    box(1, 2, 0.8, lam('#2a2a3a'), 3.4, 1, -3);
    box(0.8, 1.2, 0.02, basic('#3ee8ff'), 3.4, 1.2, -2.59);
    // Rain: the drops stay put in memory and the graphics chip works out how far each has fallen.
    const RN = 500,
      rainMat = basic('#a9b8ff', { transparent: true, opacity: 0.45 }),
      rainTime = { value: 0 },
      rain = new THREE.InstancedMesh(new THREE.BoxGeometry(0.008, 0.35, 0.008), rainMat, RN);
    rainMat.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = rainTime;
      sh.vertexShader = sh.vertexShader
        .replace('void main() {', 'uniform float uTime;\nvoid main() {')
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          transformed.y+=mod(instanceMatrix[3].y-uTime*14.0,12.0)-instanceMatrix[3].y;`,
        );
    };
    rainMat.customProgramCacheKey = () => 'rain';
    dummy.rotation.set(0, 0, 0);
    for (let i = 0; i < RN; i++) {
      dummy.position.set((Math.random() - 0.5) * 16, Math.random() * 12, 4 - Math.random() * 22);
      dummy.updateMatrix();
      rain.setMatrixAt(i, dummy.matrix);
    }
    rain.frustumCulled = false;
    roomGroup.add(rain);
    roomTick = (dt, t) => {
      rainTime.value = t % 1200; // a multiple of the 12 m the drops fall, so the jump back is invisible
      // two of the signs flicker
      for (const i of [1, 5]) {
        const lit = Math.sin(t * 13 + i * 7) > 0.85 ? 0.25 : 1;
        if (signLit[i] === lit) continue;
        signLit[i] = lit;
        const col = signs.geometry.attributes.color,
          first = (signText.length - 1 - i) * 4;
        for (let q = 0; q < 4; q++) col.setW(first + q, lit);
        col.needsUpdate = true;
      }
    };
  } else if (k === 'reef') {
    roomLights('#86dcff', '#0b3a52', 1.1, '#c8f2ff', 1.3, [2, 14, 1], [0.86, 1, 1.04]);
    scene.fog = new THREE.FogExp2('#0f5f80', 0.04);
    roomGroup.add(sky('#4ab8e6', '#0f5f80', '#05283a'));
    floor(200, lam('#fff', { map: noiseTex('#c7c19a', ['#a9a37e', '#ddd8b6'], 40) }));
    const cols = ['#ff6f61', '#ffb347', '#c86dd7', '#4fd1c5', '#f5d76e', '#ff8fab', '#7bd389'],
      r = mulberry32(31);
    for (let i = 0; i < 55; i++) {
      const a = r() * TAU,
        d = 3.5 + r() * 20,
        x = Math.cos(a) * d,
        z = Math.sin(a) * d,
        col = lam(cols[i % cols.length], { flatShading: true }),
        t = r();
      if (t < 0.3) {
        for (let j = 0; j < 5; j++) {
          const c = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.6 + r() * 0.6, 6), col);
          c.position.set(x + (r() - 0.5) * 0.4, 0.35, z + (r() - 0.5) * 0.4);
          c.rotation.set((r() - 0.5) * 0.6, 0, (r() - 0.5) * 0.6);
          roomGroup.add(c);
        }
      } else if (t < 0.55) {
        const b = new THREE.Mesh(new THREE.IcosahedronGeometry(0.4 + r() * 0.4, 1), col);
        b.scale.y = 0.6;
        b.position.set(x, 0.2, z);
        roomGroup.add(b);
      } else if (t < 0.75) {
        const f = new THREE.Mesh(
          new THREE.CircleGeometry(0.6 + r() * 0.4, 16, 0, Math.PI),
          lam(cols[i % cols.length], { side: THREE.DoubleSide }),
        );
        f.position.set(x, 0.02, z);
        f.rotation.y = r() * TAU;
        roomGroup.add(f);
      } else {
        for (let j = 0; j < 4; j++) {
          const tb = new THREE.Mesh(
            new THREE.CylinderGeometry(0.08, 0.1, 0.5 + r() * 0.8, 8, 1, true),
            lam(cols[(i + j) % cols.length], { side: THREE.DoubleSide }),
          );
          tb.position.set(x + (r() - 0.5) * 0.4, 0.4, z + (r() - 0.5) * 0.4);
          roomGroup.add(tb);
        }
      }
    }
    // 70 swaying weeds drawn as one instanced mesh (one draw call instead of 70)
    const WN = 70,
      wg = new THREE.BoxGeometry(0.06, 1, 0.02);
    wg.translate(0, 0.5, 0);
    const weedM = new THREE.InstancedMesh(wg, lam('#3f9a5a'), WN),
      weeds = [];
    for (let i = 0; i < WN; i++) {
      const h = 1.5 + r() * 2.5,
        a = r() * TAU,
        d = 3 + r() * 22;
      weeds.push([Math.cos(a) * d, Math.sin(a) * d, h]);
    }
    weedM.frustumCulled = false;
    roomGroup.add(weedM);
    const FN = 60,
      fish = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6), lam('#ffffff'), FN),
      fd = [],
      fc = ['#ffb347', '#4fc3f7', '#ff6f61', '#f5d76e', '#ba68c8'],
      tc = new THREE.Color();
    for (let i = 0; i < FN; i++) {
      const sch = i % 3;
      fd.push({
        r: 4 + sch * 3 + Math.random() * 1.5,
        h: 1.2 + sch * 1.1 + Math.random() * 0.6,
        ph: Math.random() * TAU,
        sp: (0.25 + sch * 0.05) * (sch === 1 ? -1 : 1),
      });
      fish.setColorAt(i, tc.set(fc[(i + sch) % 5]));
    }
    fish.instanceColor.needsUpdate = true;
    roomGroup.add(fish);
    for (let i = 0; i < 8; i++) {
      const ry = new THREE.Mesh(
        new THREE.PlaneGeometry(1.5, 20),
        new THREE.MeshBasicMaterial({
          color: '#e8fbff',
          transparent: true,
          opacity: 0.06,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
          fog: false,
        }),
      );
      ry.position.set((r() - 0.5) * 20, 8, (r() - 0.5) * 20);
      ry.rotation.set(0, r() * TAU, 0.3);
      roomGroup.add(ry);
    }
    const BN = 80,
      bub = new THREE.InstancedMesh(
        new THREE.SphereGeometry(0.03, 6, 4),
        basic('#e8fbff', { transparent: true, opacity: 0.6 }),
        BN,
      ),
      bd = [];
    for (let i = 0; i < BN; i++) bd.push([(r() - 0.5) * 16, r() * 14, (r() - 0.5) * 16, 0.6 + r() * 0.6]);
    roomGroup.add(bub);
    const surfW = new THREE.Mesh(
      new THREE.PlaneGeometry(200, 200),
      basic('#7fe0ff', { transparent: true, opacity: 0.35, side: THREE.DoubleSide, fog: false }),
    );
    surfW.rotation.x = Math.PI / 2;
    surfW.position.y = 14;
    roomGroup.add(surfW);
    box(0.8, 0.5, 0.5, lam('#6b4a2b'), -3, 0.25, -5);
    box(0.82, 0.12, 0.52, lam('#d4a93a'), -3, 0.52, -5);
    dyn([weedM]);
    roomTick = (dt, t) => {
      for (let i = 0; i < WN; i++) {
        const w = weeds[i];
        dummy.position.set(w[0], 0, w[1]);
        dummy.rotation.set(Math.cos(t * 0.9 + i) * 0.08, 0, Math.sin(t * 1.2 + i) * 0.15);
        dummy.scale.set(1, w[2], 1);
        dummy.updateMatrix();
        weedM.setMatrixAt(i, dummy.matrix);
      }
      weedM.instanceMatrix.needsUpdate = true;
      dummy.scale.set(1, 1, 1);
      for (let i = 0; i < FN; i++) {
        const q = fd[i],
          a = q.ph + t * q.sp;
        dummy.position.set(Math.cos(a) * q.r, q.h + Math.sin(t + q.ph) * 0.3, Math.sin(a) * q.r);
        dummy.rotation.set(0, q.sp > 0 ? -(a + Math.PI / 2) : -(a - Math.PI / 2), 0);
        dummy.scale.set(0.18, 0.07, 0.05);
        dummy.updateMatrix();
        fish.setMatrixAt(i, dummy.matrix);
      }
      fish.instanceMatrix.needsUpdate = true;
      dummy.scale.set(1, 1, 1);
      for (let i = 0; i < BN; i++) {
        const q = bd[i];
        q[1] += dt * q[3];
        if (q[1] > 14) q[1] = 0;
        dummy.position.set(q[0] + Math.sin(t * 2 + i) * 0.05, q[1], q[2]);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        bub.setMatrixAt(i, dummy.matrix);
      }
      bub.instanceMatrix.needsUpdate = true;
    };
  } else if (k === 'moon') {
    roomLights('#7f7f90', '#16161a', 0.35, '#ffffff', 2.3, [-15, 10, -8], [1, 1, 1]);
    roomGroup.add(sky('#000004', '#04040a', '#0d0d10'));
    const r = mulberry32(41),
      sp = [];
    for (let i = 0; i < 2600; i++) {
      const u = r() * 2 - 1,
        a = r() * TAU,
        s = Math.sqrt(1 - u * u);
      if (u < -0.05) continue;
      sp.push(Math.cos(a) * s * 220, u * 220, Math.sin(a) * s * 220);
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
    roomGroup.add(
      new THREE.Points(
        sg,
        new THREE.PointsMaterial({ color: '#ffffff', size: 1.6, sizeAttenuation: false, fog: false }),
      ),
    );
    const et = texCanvas(
      512,
      (c, s, q) => {
        c.fillStyle = '#1f5fbf';
        c.fillRect(0, 0, s, s);
        for (let i = 0; i < 14; i++) {
          c.fillStyle = q() < 0.6 ? '#3f8f3a' : '#9a7a4a';
          c.beginPath();
          c.ellipse(q() * s, s * 0.2 + q() * s * 0.6, 20 + q() * 60, 15 + q() * 40, q() * 3, 0, TAU);
          c.fill();
        }
        c.globalAlpha = 0.7;
        c.fillStyle = '#ffffff';
        for (let i = 0; i < 30; i++) {
          c.beginPath();
          c.ellipse(q() * s, q() * s, 20 + q() * 50, 5 + q() * 8, q(), 0, TAU);
          c.fill();
        }
        c.globalAlpha = 1;
      },
      1,
    );
    const earth = new THREE.Mesh(
      new THREE.SphereGeometry(14, 32, 24),
      new THREE.MeshPhongMaterial({ map: et, fog: false }),
    );
    earth.position.set(-70, 55, -160);
    roomGroup.add(earth);
    floor(500, lam('#fff', { map: noiseTex('#8b8b8e', ['#6d6d70', '#a3a3a6'], 80) }));
    for (let i = 0; i < 30; i++) {
      let x, z;
      do {
        x = (r() - 0.5) * 90;
        z = (r() - 0.5) * 90;
      } while (Math.hypot(x, z) < 5);
      const R = 0.8 + r() * 4;
      const rim = new THREE.Mesh(new THREE.RingGeometry(R * 0.85, R, 32), lam('#a5a5a8'));
      rim.rotation.x = -Math.PI / 2;
      rim.position.set(x, 0.014, z);
      roomGroup.add(rim);
      const inn = new THREE.Mesh(new THREE.CircleGeometry(R * 0.85, 32), lam('#747477'));
      inn.rotation.x = -Math.PI / 2;
      inn.position.set(x, 0.012, z);
      roomGroup.add(inn);
    }
    for (let i = 0; i < 40; i++) {
      const b = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.15 + r() * 0.6, 0),
        lam('#7a7a7d', { flatShading: true }),
      );
      b.position.set((r() - 0.5) * 60, 0.1, (r() - 0.5) * 60);
      if (Math.hypot(b.position.x, b.position.z) > 3) roomGroup.add(b);
    }
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(3, 24, 12, 0, TAU, 0, Math.PI / 2),
      new THREE.MeshPhongMaterial({
        color: '#cfe8ff',
        transparent: true,
        opacity: 0.35,
        shininess: 100,
        side: THREE.DoubleSide,
      }),
    );
    dome.position.set(9, 0, -11);
    roomGroup.add(dome);
    const plant = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.8, 1),
      lam('#4f9a4a', { flatShading: true }),
    );
    plant.position.set(9, 0.8, -11);
    roomGroup.add(plant);
    const mod = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 6, 16), lam('#e8e8ec'));
    mod.rotation.z = Math.PI / 2;
    mod.position.set(15, 1.2, -5);
    roomGroup.add(mod);
    for (let i = 0; i < 4; i++) box(0.4, 0.3, 0.05, basic('#ffd27a'), 13 + i * 1.3, 1.4, -3.78);
    for (let i = 0; i < 3; i++) {
      const pnl = box(2, 0.05, 1.2, lam('#24346e'), 3 + i * 2.3, 1.1, -14);
      pnl.rotation.x = -0.5;
      box(0.06, 1.1, 0.06, lam('#999'), 3 + i * 2.3, 0.55, -14);
    }
    const pole = box(0.06, 3, 0.06, lam('#ccc'), 12, 1.5, -13);
    const dish = new THREE.Mesh(
      new THREE.SphereGeometry(0.7, 16, 8, 0, TAU, 0, Math.PI / 3),
      lam('#eee', { side: THREE.DoubleSide }),
    );
    dish.position.set(12, 3.1, -13);
    dish.rotation.x = -0.8;
    roomGroup.add(dish);
    box(1.6, 0.5, 1, lam('#dddddd'), -5, 0.6, -6);
    for (const [dx, dz] of [
      [-0.6, -0.55],
      [0.6, -0.55],
      [-0.6, 0.55],
      [0.6, 0.55],
    ]) {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.15, 12), lam('#333'));
      w.rotation.x = Math.PI / 2;
      w.position.set(-5 + dx, 0.25, -6 + dz);
      roomGroup.add(w);
    }
    dyn(earth);
    roomTick = (dt) => {
      earth.rotation.y += dt * 0.02;
    };
  } else if (k === 'islands') {
    roomLights('#fff3f8', '#8aa0c8', 1.3, '#fff0dc', 1.7, [8, 14, 4], [1, 0.98, 0.98]);
    scene.fog = new THREE.Fog('#efe6fa', 60, 280);
    roomGroup.add(sky('#86b4f0', '#f4e8f6', '#f8f0fb'));
    const grassM = lam('#fff', { map: noiseTex('#79b35a', ['#669f4a', '#8fc46c'], 10) }),
      rockM = lam('#8a6e58', { flatShading: true }),
      r = mulberry32(51);
    const island = (x, y, z, R) => {
      const g = new THREE.Group();
      g.position.set(x, y, z);
      const top = new THREE.Mesh(new THREE.CylinderGeometry(R, R * 0.95, 0.8, 20), grassM);
      top.position.y = -0.4;
      g.add(top);
      const cone = new THREE.Mesh(new THREE.ConeGeometry(R * 0.95, R * 1.1, 9), rockM);
      cone.rotation.x = Math.PI;
      cone.position.y = -0.8 - R * 0.55;
      g.add(cone);
      roomGroup.add(g);
      return g;
    };
    island(0, 0, 0, 14);
    for (let i = 0; i < 70; i++) {
      const a = r() * TAU,
        d = 2 + r() * 11,
        f = new THREE.Mesh(
          new THREE.SphereGeometry(0.06, 6, 4),
          basic(['#ff7aa8', '#ffd84a', '#ffffff', '#b58cff'][i % 4]),
        );
      f.position.set(Math.cos(a) * d, 0.06, Math.sin(a) * d);
      roomGroup.add(f);
    }
    tree(-7, -5, 1);
    tree(-9, 3, 0.8);
    tree(6, -9, 1.1);
    const pond = new THREE.Mesh(new THREE.CircleGeometry(1.6, 30), lam('#5fb4e6'));
    pond.rotation.x = -Math.PI / 2;
    pond.position.set(6, 0.012, 4);
    roomGroup.add(pond);
    const ftex = texCanvas(
      64,
      (c, s, q) => {
        c.fillStyle = '#bfe6ff';
        c.fillRect(0, 0, s, s);
        for (let i = 0; i < 40; i++) {
          c.fillStyle = q() < 0.5 ? '#ffffff' : '#8fd0f5';
          c.fillRect(q() * s, q() * s, 2, 10 + q() * 14);
        }
      },
      1,
    );
    ftex.repeat.set(1, 6);
    const stream = new THREE.Mesh(
      new THREE.PlaneGeometry(0.9, 8.5),
      new THREE.MeshBasicMaterial({ map: ftex, transparent: true, opacity: 0.8 }),
    );
    stream.rotation.x = -Math.PI / 2;
    stream.rotation.z = -0.62;
    stream.position.set(9.2, 0.015, 7.6);
    roomGroup.add(stream);
    const fall = new THREE.Mesh(
      new THREE.PlaneGeometry(1.4, 30),
      new THREE.MeshBasicMaterial({ map: ftex, transparent: true, opacity: 0.75, side: THREE.DoubleSide }),
    );
    fall.position.set(11.6, -15, 11);
    fall.rotation.y = -0.65;
    roomGroup.add(fall);
    const isl = [];
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * TAU + 0.3,
        d = 35 + r() * 55,
        y = -12 + r() * 30,
        g = island(Math.cos(a) * d, y, Math.sin(a) * d, 3 + r() * 6);
      if (r() < 0.6) {
        const t = new THREE.Mesh(
          new THREE.IcosahedronGeometry(1.4, 0),
          lam('#5a9440', { flatShading: true }),
        );
        t.position.y = 2;
        g.add(t);
        const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.2, 1.4, 6), lam('#6b4a2b'));
        tr.position.y = 0.7;
        g.add(tr);
      }
      isl.push({ g, y, ph: r() * TAU });
    }
    const CN = 90,
      cl = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8), lam('#ffffff'), CN);
    for (let i = 0; i < CN; i++) {
      const a = r() * TAU,
        d = 20 + r() * 110,
        low = i < 60;
      dummy.position.set(Math.cos(a) * d, low ? -25 + r() * 10 : 8 + r() * 25, Math.sin(a) * d);
      dummy.scale.set(4 + r() * 5, 1.5 + r() * 1.5, 3 + r() * 3);
      dummy.updateMatrix();
      cl.setMatrixAt(i, dummy.matrix);
    }
    dummy.scale.set(1, 1, 1);
    roomGroup.add(cl);
    ['#ff5a5a', '#ffa64a', '#ffe14a', '#5ad66a', '#4aa8ff', '#9a6aff'].forEach((c, j) => {
      const rb = new THREE.Mesh(
        new THREE.TorusGeometry(70 - j * 1.6, 0.8, 6, 64, Math.PI),
        basic(c, { transparent: true, opacity: 0.45, fog: false }),
      );
      rb.position.set(0, -20, -150);
      roomGroup.add(rb);
    });
    const bal = new THREE.Group();
    bal.position.set(-25, 12, -30);
    roomGroup.add(bal);
    const env = new THREE.Mesh(
      new THREE.SphereGeometry(2.5, 16, 12),
      lam('#fff', {
        map: texCanvas(
          128,
          (c, s) => {
            ['#e8433f', '#ffd400', '#2f7fc1', '#ffffff'].forEach((col, i) => {
              for (let k = i; k < 8; k += 4) {
                c.fillStyle = col;
                c.fillRect((k * s) / 8, 0, s / 8 + 1, s);
              }
            });
          },
          1,
        ),
      }),
    );
    env.scale.y = 1.2;
    bal.add(env);
    const bsk = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.6, 0.9), lam('#8a6440'));
    bsk.position.y = -3.6;
    bal.add(bsk);
    dyn(
      isl.map((q) => q.g),
      bal,
    );
    roomTick = (dt, t) => {
      ftex.offset.y -= dt * 0.9;
      for (const q of isl) q.g.position.y = q.y + Math.sin(t * 0.4 + q.ph) * 0.6;
      bal.position.y = 12 + Math.sin(t * 0.3) * 1.2;
      bal.position.x += dt * 0.25;
      if (bal.position.x > 60) bal.position.x = -60;
    };
  } else if (k === 'theater') {
    roomLights('#40303a', '#120c10', 0.45, '#ffe2c8', 0.15, [0, 10, 5], [1, 1, 1]);
    roomGroup.add(sky('#050505', '#050505', '#050505'));
    const walls = new THREE.Mesh(new THREE.BoxGeometry(28, 13, 40), lam('#2a1d22', { side: THREE.BackSide }));
    walls.position.set(0, 6.48, -3);
    roomGroup.add(walls);
    floor(40, lam('#fff', { map: noiseTex('#3a1f26', ['#2c161c', '#4a2830'], 12) }));
    box(22, 13, 0.3, lam('#050505'), 0, 6.5, -15.5);
    const ct = texCanvas(
      128,
      (c, s) => {
        for (let x = 0; x < s; x++) {
          const v = 0.6 + 0.4 * Math.sin((x / s) * TAU * 6);
          c.fillStyle = `rgb(${(150 * v) | 0},${(20 * v) | 0},${(35 * v) | 0})`;
          c.fillRect(x, 0, 1, s);
        }
      },
      1,
    );
    for (const sd of [-1, 1]) box(3.4, 13, 0.6, lam('#fff', { map: ct }), sd * 11.2, 6.5, -15);
    box(22, 0.8, 2.2, lam('#1a1012'), 0, 0.4, -14.2);
    const rows = [];
    for (let i = 0; i < 11; i++)
      for (let x = -9; x <= 9; x += 1) if (Math.abs(x) > 1.2) rows.push([x, -10.5 + i * 1.8]);
    const seat = new THREE.InstancedMesh(new THREE.BoxGeometry(0.78, 0.45, 0.7), lam('#8e1b2e'), rows.length),
      back = new THREE.InstancedMesh(new THREE.BoxGeometry(0.78, 0.85, 0.14), lam('#7a1626'), rows.length);
    rows.forEach(([x, z], i) => {
      dummy.position.set(x, 0.25, z);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      seat.setMatrixAt(i, dummy.matrix);
      dummy.position.set(x, 0.75, z + 0.32);
      dummy.updateMatrix();
      back.setMatrixAt(i, dummy.matrix);
    });
    roomGroup.add(seat, back);
    for (let i = 0; i < 11; i++)
      for (const sd of [-1, 1]) box(0.12, 0.04, 0.12, basic('#ffcf7a'), sd * 1.35, 0.03, -10.5 + i * 1.8);
    for (let z = -10; z <= 12; z += 5.5)
      for (const sd of [-1, 1]) box(0.1, 0.5, 0.3, basic('#ffd9a0'), sd * 13.9, 4, z);
    box(1.2, 0.4, 0.05, basic('#3dff7a'), -8, 3, 16.9);
    box(1.2, 0.4, 0.05, basic('#3dff7a'), 8, 3, 16.9);
    box(1.6, 0.8, 0.05, basic('#fff6d8'), 0, 9, 16.95);
    const bs = new THREE.Vector3(0, 9, 16.8),
      se = new THREE.Vector3(0, 5.6, -15),
      dir = bs.clone().sub(se),
      len = dir.length();
    const beam = new THREE.Mesh(
      new THREE.ConeGeometry(8.5, len, 24, 1, true),
      new THREE.MeshBasicMaterial({
        color: '#bfd4ff',
        transparent: true,
        opacity: 0.025,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    beam.position.copy(bs).add(se).multiplyScalar(0.5);
    beam.quaternion.setFromUnitVectors(UP, dir.normalize());
    roomGroup.add(beam);
    S.theater = { x: 0, y: 5.6, z: -15, ry: 0, w: 16 };
  } else if (k === 'backyard') {
    roomLights('#2a3560', '#0c1018', 0.45, '#9fb0e0', 0.3, [-10, 12, 6], [1, 1, 1]);
    scene.fog = new THREE.Fog('#0b1022', 30, 140);
    roomGroup.add(sky('#060a1c', '#16204a', '#0a0d18'));
    addStars(1500, 200);
    const mn = new THREE.Mesh(new THREE.CircleGeometry(5, 32), basic('#f4f0dc', { fog: false }));
    mn.position.set(40, 45, -120);
    mn.lookAt(0, 1.6, 0);
    roomGroup.add(mn);
    floor(200, lam('#fff', { map: noiseTex('#2e4a2a', ['#243e22', '#3a5a34'], 40) }));
    const wood = lam('#5a4030');
    for (let x = -15; x <= 15; x += 0.5) box(0.45, 1.8, 0.06, wood, x, 0.9, -16);
    for (let z = -16; z <= 8; z += 0.5) {
      box(0.06, 1.8, 0.45, wood, -15, 0.9, z);
      box(0.06, 1.8, 0.45, wood, 15, 0.9, z);
    }
    const blk = lam('#151515');
    for (const sd of [-1, 1]) box(0.12, 5, 0.12, blk, sd * 2.95, 2.5, -9.1);
    box(6.1, 0.12, 0.12, blk, 0, 4.95, -9.1);
    box(5.9, 3.4, 0.05, lam('#0a0a0a'), 0, 2.9, -9.2);
    box(0.8, 0.7, 0.6, lam('#6b4a35'), 0, 0.35, 1.5);
    box(0.35, 0.15, 0.3, lam('#d8d8dc'), 0, 0.78, 1.45);
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.06, 12), basic('#cfe3ff'));
    lens.rotation.x = Math.PI / 2;
    lens.position.set(0, 0.78, 1.28);
    roomGroup.add(lens);
    const ps = new THREE.Vector3(0, 0.78, 1.28),
      pe = new THREE.Vector3(0, 2.9, -9),
      pd = ps.clone().sub(pe),
      pl = pd.length();
    const beam = new THREE.Mesh(
      new THREE.ConeGeometry(3.2, pl, 24, 1, true),
      new THREE.MeshBasicMaterial({
        color: '#cfe0ff',
        transparent: true,
        opacity: 0.05,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    beam.position.copy(ps).add(pe).multiplyScalar(0.5);
    beam.quaternion.setFromUnitVectors(UP, pd.normalize());
    roomGroup.add(beam);
    [
      ['#c0392b', -1.5, -1],
      ['#2f7fc1', 1.4, -1.5],
      ['#e2a13a', -0.2, -3],
    ].forEach(([c, x, z]) => {
      const bl = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 2.2), lam(c));
      bl.rotation.x = -Math.PI / 2;
      bl.rotation.z = Math.random();
      bl.position.set(x, 0.01, z);
      roomGroup.add(bl);
    });
    [
      ['#7b3cff', -2.5, -2],
      ['#00a39a', 2.6, -2.8],
    ].forEach(([c, x, z]) => {
      const bb = new THREE.Mesh(new THREE.SphereGeometry(0.5, 16, 12), lam(c));
      bb.scale.y = 0.6;
      bb.position.set(x, 0.3, z);
      roomGroup.add(bb);
    });
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU,
        st = new THREE.Mesh(new THREE.DodecahedronGeometry(0.16, 0), lam('#666', { flatShading: true }));
      st.position.set(5 + Math.cos(a) * 0.6, 0.1, -1 + Math.sin(a) * 0.6);
      roomGroup.add(st);
    }
    const flames = [];
    for (let i = 0; i < 4; i++) {
      const f = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.5, 8), basic(i % 2 ? '#ffb03a' : '#ff6a1a'));
      f.position.set(5 + (Math.random() - 0.5) * 0.3, 0.3, -1 + (Math.random() - 0.5) * 0.3);
      roomGroup.add(f);
      flames.push(f);
    }
    const fire = new THREE.PointLight('#ff8a3a', 4, 10, 1.6);
    fire.position.set(5, 0.8, -1);
    roomGroup.add(fire);
    for (const [x, z] of [
      [-8, -6],
      [8, -7],
      [-10, 4],
      [10, 3],
    ]) {
      box(0.08, 3, 0.08, lam('#333'), x, 1.5, z);
    }
    for (let i = 0; i < 24; i++) {
      const t = i / 23,
        b = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), basic('#ffd98a'));
      b.position.set(-8 + t * 16, 3 - Math.sin(t * Math.PI) * 0.7, -6.5 + t * 0.5);
      roomGroup.add(b);
    }
    tree(-12, -12, 1.3, '#1d2e1c');
    tree(12, -13, 1.5, '#1a2a19');
    tree(-13, 6, 1.2, '#1d2e1c');
    const FN = 40,
      ff = new THREE.InstancedMesh(new THREE.SphereGeometry(0.025, 6, 4), basic('#e8ff7a'), FN),
      fd = [];
    for (let i = 0; i < FN; i++)
      fd.push([
        (Math.random() - 0.5) * 24,
        0.5 + Math.random() * 2.5,
        -14 + Math.random() * 20,
        Math.random() * TAU,
      ]);
    roomGroup.add(ff);
    dyn(flames);
    roomTick = (dt, t) => {
      fire.intensity = 3.5 + Math.sin(t * 17) * 0.6 + Math.sin(t * 7.3) * 0.5;
      flames.forEach((f, i) => {
        f.scale.y = 0.8 + 0.35 * Math.sin(t * 9 + i * 2);
      });
      for (let i = 0; i < FN; i++) {
        const q = fd[i];
        dummy.position.set(
          q[0] + Math.sin(t * 0.5 + q[3]) * 0.6,
          q[1] + Math.sin(t * 0.8 + q[3] * 2) * 0.3,
          q[2] + Math.cos(t * 0.4 + q[3]) * 0.6,
        );
        dummy.rotation.set(0, 0, 0);
        const s = 0.5 + 0.5 * Math.sin(t * 3 + q[3] * 5);
        dummy.scale.setScalar(Math.max(0.05, s));
        dummy.updateMatrix();
        ff.setMatrixAt(i, dummy.matrix);
      }
      ff.instanceMatrix.needsUpdate = true;
      dummy.scale.set(1, 1, 1);
    };
    S.theater = { x: 0, y: 2.9, z: -9.1, ry: 0, w: 5.6 };
  } else if (k === 'greece') {
    roomLights('#ffffff', '#9ab0c8', 1.35, '#fff3dc', 2.0, [10, 16, 8], [1.02, 1, 0.97]);
    scene.fog = new THREE.Fog('#d9ecf8', 90, 360);
    roomGroup.add(sky('#2f7fd6', '#d9ecf8', '#2a6fb0'));
    const plaster = lam('#fff', { map: noiseTex('#f6f4ee', ['#e6e2d8', '#ffffff'], 4) }),
      blue = lam('#1f5fbf'),
      white = lam('#f8f6f0');
    const ter = new THREE.Mesh(new THREE.PlaneGeometry(22, 20), plaster);
    ter.rotation.x = -Math.PI / 2;
    ter.position.set(0, 0.004, 2);
    roomGroup.add(ter);
    box(22, 1, 0.4, white, 0, 0.5, -8);
    box(200, 40, 6, lam('#8a5a44', { flatShading: true }), 0, -20.1, -11.2);
    box(200, 30, 30, lam('#7a4e3a'), 0, -15, 25);
    const sea = new THREE.Mesh(
      new THREE.PlaneGeometry(900, 600),
      new THREE.MeshPhongMaterial({ color: '#1f5fa8', shininess: 80, specular: new THREE.Color('#9fd0ff') }),
    );
    sea.rotation.x = -Math.PI / 2;
    sea.position.set(0, -40, -300);
    roomGroup.add(sea);
    const vol = new THREE.Mesh(new THREE.ConeGeometry(45, 22, 9), lam('#4a3a36', { flatShading: true }));
    vol.position.set(-70, -30, -220);
    roomGroup.add(vol);
    const r = mulberry32(61);
    for (let i = 0; i < 44; i++) {
      const sd = i % 2 ? 1 : -1,
        x = sd * (11 + r() * 32),
        z = -9 + r() * 22,
        y = -(Math.abs(x) - 11) * 0.45,
        w = 3 + r() * 3,
        h = 2.5 + r() * 2,
        d = 3 + r() * 3;
      box(w, h, d, white, x, y + h / 2, z);
      box(0.9, 1.6, 0.06, blue, x, y + 0.8, z + d / 2 + 0.03);
      if (r() < 0.5) box(0.7, 0.7, 0.06, blue, x + w * 0.3, y + h * 0.65, z + d / 2 + 0.03);
      if (r() < 0.28) {
        const dm = new THREE.Mesh(
          new THREE.SphereGeometry(Math.min(w, d) * 0.4, 20, 10, 0, TAU, 0, Math.PI / 2),
          blue,
        );
        dm.position.set(x, y + h, z);
        roomGroup.add(dm);
      }
      if (r() < 0.25) {
        const bg = new THREE.Mesh(
          new THREE.IcosahedronGeometry(0.7 + r() * 0.5, 0),
          lam(r() < 0.5 ? '#d6337f' : '#e8559a', { flatShading: true }),
        );
        bg.position.set(x - w / 2, y + h * 0.8, z + d / 2);
        roomGroup.add(bg);
      }
    }
    box(4, 4, 4, white, -8, 2, -4);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(1.9, 24, 12, 0, TAU, 0, Math.PI / 2), blue);
    dome.position.set(-8, 4, -4);
    roomGroup.add(dome);
    const cr = box(0.08, 0.8, 0.08, white, -8, 6.3, -4);
    box(0.5, 0.08, 0.08, white, -8, 6.45, -4);
    box(2, 5.5, 1.2, white, -4.5, 2.75, -6.5);
    for (const yy of [3.2, 4.6]) box(0.6, 0.9, 1.3, lam('#2a2a2a'), -4.5, yy, -6.5);
    const bl = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), lam('#c9a24a'));
    bl.position.set(-4.5, 4.6, -6.5);
    roomGroup.add(bl);
    box(1, 0.06, 1, white, 3, 0.75, -3);
    box(0.08, 0.75, 0.08, white, 3, 0.375, -3);
    for (const dx of [-0.8, 0.8]) {
      box(0.45, 0.06, 0.45, blue, 3 + dx, 0.45, -3);
      box(0.45, 0.5, 0.06, blue, 3 + dx, 0.7, -3.22);
    }
    for (const [x, z] of [
      [7, -6],
      [-2, -7],
      [8, 4],
    ]) {
      const pt = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.22, 0.5, 12), lam('#b8613f'));
      pt.position.set(x, 0.25, z);
      roomGroup.add(pt);
      const pf = new THREE.Mesh(
        new THREE.IcosahedronGeometry(0.45, 0),
        lam('#3f8a3a', { flatShading: true }),
      );
      pf.position.set(x, 0.75, z);
      roomGroup.add(pf);
    }
    const boats = [];
    for (let i = 0; i < 4; i++) {
      const b = new THREE.Group();
      b.add(new THREE.Mesh(new THREE.BoxGeometry(4, 0.8, 1.4), white));
      const sh = new THREE.Shape();
      sh.moveTo(0, 0);
      sh.lineTo(2, 0);
      sh.lineTo(0, 4);
      sh.lineTo(0, 0);
      const sl = new THREE.Mesh(new THREE.ShapeGeometry(sh), lam('#fff', { side: THREE.DoubleSide }));
      sl.position.y = 0.5;
      b.add(sl);
      b.position.set(-100 + i * 60, -39.5, -120 - i * 40);
      roomGroup.add(b);
      boats.push(b);
    }
    dyn(boats);
    roomTick = (dt, t) => {
      boats.forEach((b, i) => {
        b.position.x += dt * (1 + i * 0.3);
        if (b.position.x > 150) b.position.x = -150;
        b.rotation.z = Math.sin(t + i) * 0.04;
      });
    };
  } else if (k === 'italy') {
    roomLights('#fff4dc', '#9a8a5a', 1.3, '#ffe0a8', 1.9, [-12, 12, -10], [1.04, 0.97, 0.9]);
    scene.fog = new THREE.Fog('#efe3c8', 70, 280);
    roomGroup.add(sky('#7fb2e6', '#f4e6c8', '#b8a46a'));
    const pav = texCanvas(
      256,
      (c, s, q) => {
        for (let y = 0; y < s; y += 32)
          for (let x = 0; x < s; x += 48) {
            c.fillStyle = ['#cbb89a', '#bfa98a', '#d6c4a6'][Math.floor(q() * 3)];
            c.fillRect(x + ((y / 32) % 2) * 24, y, 46, 30);
          }
      },
      6,
    );
    const ter = new THREE.Mesh(new THREE.PlaneGeometry(22, 20), lam('#fff', { map: pav }));
    ter.rotation.x = -Math.PI / 2;
    ter.position.set(0, 0.006, 1);
    roomGroup.add(ter);
    const fld = new THREE.Mesh(
      new THREE.PlaneGeometry(800, 800),
      lam('#fff', { map: noiseTex('#b5a55a', ['#a39545', '#c9b86a'], 80) }),
    );
    fld.rotation.x = -Math.PI / 2;
    fld.position.y = -0.05;
    roomGroup.add(fld);
    for (let x = -10; x <= 10; x += 1) box(0.25, 0.9, 0.25, lam('#d6c8a8'), x, 0.45, -9);
    box(21, 0.15, 0.4, lam('#e2d6b8'), 0, 0.95, -9);
    const r = mulberry32(71),
      hc = ['#a9a348', '#8f9a3e', '#c4ad5a', '#9aa64a'];
    for (let i = 0; i < 14; i++) {
      const a = -Math.PI / 2 + (r() - 0.5) * 2.6,
        d = 70 + r() * 130,
        R = 40 + r() * 40,
        h = new THREE.Mesh(new THREE.SphereGeometry(R, 24, 12), lam(hc[i % 4]));
      h.scale.y = 0.16;
      h.position.set(Math.cos(a) * d, -R * 0.06, Math.sin(a) * d);
      roomGroup.add(h);
    }
    const cyM = lam('#2f4a2a', { flatShading: true }),
      cyG = new THREE.ConeGeometry(0.6, 7, 8);
    const cyp = (x, z, s = 1) => {
      const c = new THREE.Mesh(cyG, cyM);
      c.scale.set(s, s, s);
      c.position.set(x, 3.5 * s, z);
      roomGroup.add(c);
    };
    for (let i = 0; i < 10; i++) {
      cyp(14 + i * 1.2, -14 - i * 5);
      cyp(19 + i * 1.2, -14 - i * 5);
    }
    for (let i = 0; i < 25; i++) cyp((r() - 0.5) * 240, -40 - r() * 150, 1 + r() * 0.6);
    box(14, 7, 10, lam('#d8a35a'), 30, 3.5, -68);
    const rf = new THREE.Mesh(new THREE.ConeGeometry(10.5, 3.5, 4), lam('#b5562f'));
    rf.rotation.y = Math.PI / 4;
    rf.scale.z = 0.75;
    rf.position.set(30, 8.75, -68);
    roomGroup.add(rf);
    box(3.2, 13, 3.2, lam('#cf9a52'), 22, 6.5, -64);
    const tr = new THREE.Mesh(new THREE.ConeGeometry(2.6, 2, 4), lam('#b5562f'));
    tr.rotation.y = Math.PI / 4;
    tr.position.set(22, 14, -64);
    roomGroup.add(tr);
    for (let i = 0; i < 5; i++)
      for (const yy of [2, 5]) box(1, 1.4, 0.1, lam('#3f5a3a'), 25 + i * 2.4, yy, -62.95);
    const vg = lam('#4f7a2e');
    for (let i = 0; i < 12; i++) box(0.4, 1, 16, vg, -34 + i * 2, 0.5, -34);
    for (const [x, z] of [
      [-7, -5],
      [8, -6],
      [-9, 5],
    ]) {
      box(0.25, 1.4, 0.25, lam('#6b5a45'), x, 0.7, z);
      const ol = new THREE.Mesh(new THREE.IcosahedronGeometry(1.1, 0), lam('#8a9a6a', { flatShading: true }));
      ol.position.set(x, 2, z);
      roomGroup.add(ol);
    }
    const cloth = texCanvas(
      128,
      (c, s) => {
        for (let y = 0; y < 8; y++)
          for (let x = 0; x < 8; x++) {
            c.fillStyle = (x + y) % 2 ? '#c0392b' : '#f4f1ea';
            c.fillRect(x * 16, y * 16, 16, 16);
          }
      },
      1,
    );
    box(1.6, 0.06, 1, lam('#fff', { map: cloth }), 2.5, 0.78, -3);
    box(0.1, 0.75, 0.1, lam('#6b4a35'), 2.5, 0.375, -3);
    const bt = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.32, 10), lam('#2f5a2a'));
    bt.position.set(2.3, 0.97, -3);
    roomGroup.add(bt);
    for (const [x, z] of [
      [5, -7],
      [-4, -7],
    ]) {
      const pt = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.3, 0.6, 12), lam('#b8613f'));
      pt.position.set(x, 0.3, z);
      roomGroup.add(pt);
      const lt = new THREE.Mesh(new THREE.SphereGeometry(0.6, 12, 10), lam('#3f7a34'));
      lt.position.set(x, 1.2, z);
      roomGroup.add(lt);
      for (let j = 0; j < 7; j++) {
        const lm = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), lam('#f2d13a'));
        const a = j * 0.9;
        lm.position.set(x + Math.cos(a) * 0.55, 1.2 + Math.sin(j) * 0.3, z + Math.sin(a) * 0.55);
        roomGroup.add(lm);
      }
    }
  } else if (k === 'france') {
    roomLights('#f4efe6', '#8a8478', 1.25, '#fff0d8', 1.6, [8, 14, 6], [1, 0.98, 0.95]);
    scene.fog = new THREE.Fog('#dfe4ea', 60, 240);
    roomGroup.add(sky('#8fb6e0', '#e6ecf2', '#a8a49c'));
    floor(
      200,
      lam('#fff', {
        map: texCanvas(
          256,
          (c, s, q) => {
            c.fillStyle = '#5f5c58';
            c.fillRect(0, 0, s, s);
            for (let y = 0; y < s; y += 16)
              for (let x = 0; x < s; x += 16) {
                c.fillStyle = ['#8a8680', '#7a7671', '#96918a'][Math.floor(q() * 3)];
                rr(c, x + 1 + ((y / 16) % 2) * 8, y + 1, 14, 14, 4);
                c.fill();
              }
          },
          40,
        ),
      }),
    );
    const fac = texCanvas(
      256,
      (c, s) => {
        c.fillStyle = '#e9dcc4';
        c.fillRect(0, 0, s, s);
        for (let y = 20; y < s - 10; y += 40)
          for (let x = 12; x < s; x += 42) {
            c.fillStyle = '#6f8193';
            c.fillRect(x, y, 20, 30);
            c.fillStyle = '#1d1d1d';
            c.fillRect(x - 3, y + 26, 26, 3);
          }
      },
      1,
    );
    const facM = lam('#fff', { map: fac }),
      roofM = lam('#5f6e7e'),
      r = mulberry32(81);
    for (const sd of [-1, 1])
      for (let z = 14; z > -80; z -= 11) {
        const h = 17 + r() * 4;
        box(7, h, 10.6, facM, sd * 12.5, h / 2, z);
        const rf = box(6, 3, 10.4, roofM, sd * 12.8, h + 1.5, z);
        rf.rotation.z = sd * 0.25;
        box(0.6, 1.6, 0.6, lam('#b5562f'), sd * 12.5, h + 3, z + 2);
      }
    box(0.15, 0.15, 10, lam('#c0392b'), 8.4, 3.6, 1);
    const aw = box(2.4, 0.08, 10, lam('#c0392b'), 7.9, 3.25, 1);
    aw.rotation.z = 0.35;
    for (let i = 0; i < 5; i++) {
      const x = 6.2,
        z = -3 + i * 2;
      const tp = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.04, 16), lam('#d8d4cc'));
      tp.position.set(x, 0.75, z);
      roomGroup.add(tp);
      box(0.05, 0.75, 0.05, lam('#222'), x, 0.375, z);
      for (const dx of [-0.55, 0.55]) {
        box(0.4, 0.05, 0.4, lam('#8a6a45'), x + dx, 0.45, z);
        box(0.05, 0.5, 0.4, lam('#8a6a45'), x + dx * 1.45, 0.7, z);
      }
    }
    for (const sd of [-1, 1])
      for (let z = 8; z > -60; z -= 12) {
        box(0.12, 4, 0.12, lam('#2f3a2f'), sd * 7.5, 2, z);
        box(0.35, 0.5, 0.35, basic('#fff1c4'), sd * 7.5, 4.2, z);
      }
    for (const sd of [-1, 1])
      for (let z = 2; z > -60; z -= 12) {
        box(1, 0.6, 1, lam('#6a6660'), sd * 7.5, 0.3, z - 6);
        const t = new THREE.Mesh(new THREE.SphereGeometry(1.2, 14, 10), lam('#4f7a3a'));
        t.position.set(sd * 7.5, 3, z - 6);
        roomGroup.add(t);
        box(0.15, 2.2, 0.15, lam('#5a4030'), sd * 7.5, 1.4, z - 6);
      }
    const kio = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 3, 12), lam('#2f5a3a'));
    kio.position.set(-5, 1.5, -6);
    roomGroup.add(kio);
    const kd = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8, 0, TAU, 0, Math.PI / 2), lam('#2f5a3a'));
    kd.position.set(-5, 3, -6);
    roomGroup.add(kd);
    const em = new THREE.MeshBasicMaterial({ color: '#4a4038', wireframe: true });
    let y = 0;
    [
      [14, 4.5, 20],
      [4.5, 2.2, 22],
      [2.2, 0.5, 28],
    ].forEach(([a, b, h]) => {
      const g = new THREE.Mesh(new THREE.CylinderGeometry(b, a, h, 4, Math.round(h / 2), true), em);
      g.rotation.y = Math.PI / 4;
      g.position.set(40, y + h / 2, -170);
      roomGroup.add(g);
      y += h;
      box(a * 1.1, 0.8, a * 1.1, lam('#4a4038'), 40, y - h, -170);
    });
    box(0.4, 6, 0.4, lam('#4a4038'), 40, y + 3, -170);
    const pg = [];
    for (let i = 0; i < 6; i++) {
      const p = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), lam('#8a8c94'));
      p.scale.set(1, 0.8, 1.4);
      p.position.set(-2 + Math.random() * 4, 0.12, -3 + Math.random() * 3);
      roomGroup.add(p);
      pg.push(p);
    }
    dyn(pg);
    roomTick = (dt, t) => {
      pg.forEach((p, i) => {
        p.rotation.x = Math.max(0, Math.sin(t * 3 + i * 2)) * 0.6;
      });
    };
  } else if (k === 'spain') {
    roomLights('#fff6e8', '#b08a6a', 1.3, '#ffe6c0', 1.9, [6, 16, 4], [1.03, 0.98, 0.93]);
    roomGroup.add(sky('#3f8fe0', '#cfe6f8', '#d9c8a8'));
    floor(
      40,
      lam('#fff', {
        map: texCanvas(
          256,
          (c, s, q) => {
            c.fillStyle = '#e8dcc8';
            c.fillRect(0, 0, s, s);
            for (let y = 0; y < s; y += 32)
              for (let x = 0; x < s; x += 32) {
                c.fillStyle = ['#b8653f', '#a95a36', '#c2704a'][Math.floor(q() * 3)];
                c.fillRect(x + 1, y + 1, 30, 30);
              }
          },
          10,
        ),
      }),
    );
    const wall = lam('#fff', { map: noiseTex('#f7f3ea', ['#ebe5d8', '#ffffff'], 3) });
    box(18, 6, 0.4, wall, 0, 3, -9);
    box(18, 6, 0.4, wall, 0, 3, 9);
    box(0.4, 6, 18, wall, -9, 3, 0);
    box(0.4, 6, 18, wall, 9, 3, 0);
    const az = texCanvas(
      128,
      (c, s) => {
        c.fillStyle = '#f4efe2';
        c.fillRect(0, 0, s, s);
        c.fillStyle = '#1f4fa0';
        for (let i = 0; i < 4; i++) {
          c.beginPath();
          c.arc(s / 2, s / 2, s / 2 - 6 - i * 14, 0, TAU);
          c.lineWidth = 5;
          c.strokeStyle = i % 2 ? '#e2a13a' : '#1f4fa0';
          c.stroke();
        }
        c.fillStyle = '#e2a13a';
        c.fillRect(s / 2 - 8, s / 2 - 8, 16, 16);
        c.strokeStyle = '#1f4fa0';
        c.lineWidth = 4;
        c.strokeRect(2, 2, s - 4, s - 4);
      },
      1,
    );
    az.repeat.set(12, 1);
    const azM = lam('#fff', { map: az });
    for (const [x, z, ry] of [
      [0, -8.78, 0],
      [0, 8.78, Math.PI],
      [-8.78, 0, Math.PI / 2],
      [8.78, 0, -Math.PI / 2],
    ]) {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(17.4, 1.2), azM);
      p.position.set(x, 0.65, z);
      p.rotation.y = ry;
      roomGroup.add(p);
    }
    for (const sd of [-1, 1]) {
      for (let z = -7; z <= 7; z += 2.33) {
        const c = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 3.2, 12), lam('#f4f0e6'));
        c.position.set(sd * 6.6, 1.6, z);
        roomGroup.add(c);
      }
      for (let z = -7; z < 7; z += 2.33) {
        const a = new THREE.Mesh(new THREE.TorusGeometry(1.16, 0.14, 8, 16, Math.PI), lam('#f4f0e6'));
        a.position.set(sd * 6.6, 3.2, z + 1.165);
        a.rotation.y = Math.PI / 2;
        roomGroup.add(a);
      }
      box(0.5, 0.5, 15, lam('#f4f0e6'), sd * 6.6, 4.6, 0);
      box(2.6, 0.25, 15, lam('#b5562f'), sd * 7.8, 4.85, 0);
    }
    const tiles = lam('#fff', { map: az });
    const basin = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.7, 0.6, 8), tiles);
    basin.position.set(0, 0.3, -3.5);
    roomGroup.add(basin);
    const wat = new THREE.Mesh(
      new THREE.CircleGeometry(1.45, 8),
      new THREE.MeshPhongMaterial({ color: '#3f9fd6', shininess: 90 }),
    );
    wat.rotation.x = -Math.PI / 2;
    wat.position.set(0, 0.55, -3.5);
    roomGroup.add(wat);
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.2, 1.2, 10), lam('#f4f0e6'));
    ped.position.set(0, 1, -3.5);
    roomGroup.add(ped);
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.25, 0.25, 12), lam('#f4f0e6'));
    bowl.position.set(0, 1.65, -3.5);
    roomGroup.add(bowl);
    const DN = 60,
      drops = new THREE.InstancedMesh(
        new THREE.SphereGeometry(0.02, 5, 4),
        basic('#bfe6ff', { transparent: true, opacity: 0.8 }),
        DN,
      ),
      dd = [];
    for (let i = 0; i < DN; i++) dd.push({ a: Math.random() * TAU, t: Math.random() });
    roomGroup.add(drops);
    for (const [x, z] of [
      [-5, -6],
      [5, -6],
      [-5, 6],
      [5, 6],
    ]) {
      const pt = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.35, 0.7, 12), lam('#b8613f'));
      pt.position.set(x, 0.35, z);
      roomGroup.add(pt);
      box(0.18, 1.4, 0.18, lam('#6b4a2b'), x, 1.2, z);
      const cr = new THREE.Mesh(new THREE.SphereGeometry(0.9, 14, 10), lam('#2f6b2f'));
      cr.position.set(x, 2.3, z);
      roomGroup.add(cr);
      for (let j = 0; j < 10; j++) {
        const o = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), lam('#f28a1c'));
        const a = j * 0.7;
        o.position.set(x + Math.cos(a) * 0.82, 2.3 + Math.sin(j * 1.3) * 0.4, z + Math.sin(a) * 0.82);
        roomGroup.add(o);
      }
    }
    for (let i = 0; i < 9; i++) {
      const x = -6 + i * 1.5;
      const pt = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.1, 0.22, 8), lam('#2f5fbf'));
      pt.position.set(x, 2.6, -8.65);
      roomGroup.add(pt);
      const gf = new THREE.Mesh(
        new THREE.IcosahedronGeometry(0.16, 0),
        lam(i % 2 ? '#d1271f' : '#e8559a', { flatShading: true }),
      );
      gf.position.set(x, 2.8, -8.65);
      roomGroup.add(gf);
    }
    box(1.6, 2.6, 0.12, lam('#6b4a2b'), 0, 1.3, 8.75);
    box(3, 0.08, 0.5, lam('#222'), 3, 3.5, -8.6);
    for (let i = 0; i < 12; i++) box(0.03, 0.9, 0.03, lam('#222'), 1.6 + i * 0.25, 3.95, -8.4);
    roomTick = (dt, t) => {
      for (let i = 0; i < DN; i++) {
        const q = dd[i];
        q.t += dt * 0.9;
        if (q.t > 1) {
          q.t = 0;
          q.a = Math.random() * TAU;
        }
        const rr2 = 0.5 + q.t * 0.6;
        dummy.position.set(
          Math.cos(q.a) * rr2,
          1.7 + 0.25 * q.t - 1.3 * q.t * q.t,
          -3.5 + Math.sin(q.a) * rr2,
        );
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        drops.setMatrixAt(i, dummy.matrix);
      }
      drops.instanceMatrix.needsUpdate = true;
    };
  }
  mergeStatic(roomGroup);
  fastLights(roomGroup);
  findRoomPoints();
  afterRoom(k);
}

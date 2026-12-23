'use strict';
// social.js — Daily challenges (prompt, timer, streaks) and the gallery visitors who react to your art.

// ================== daily challenges ==================
const CHALLENGES = [
  {
    p: 'A sunset using only 3 paints — mix everything else',
    go: () => setup({ size: 'medium', surface: 'canvas', brush: 'round', palette: 'Artist', ref: 'sunset' }),
  },
  {
    p: 'Your own hand, in charcoal, from life',
    go: () => {
      setup({ size: 'small', surface: 'toned', brush: 'charcoal', palette: 'Drawing' });
      S.tab = 'draw';
    },
  },
  {
    p: 'A mural made only with the paintball gun',
    go: () => {
      setup({ size: 'mural', surface: 'concrete' });
      setBrush('paintball');
    },
  },
  {
    p: 'Something you can see right now — fast and loose',
    go: () => setup({ size: 'small', surface: 'paper', brush: 'round' }),
  },
  {
    p: 'A stormy sea with a big brush only',
    go: () => setup({ size: 'large', surface: 'canvas', brush: 'flat', sizeM: 0.08 }),
  },
  {
    p: 'A face using only grays (value study)',
    go: () => setup({ size: 'portrait', surface: 'paper', palette: 'Grays', brush: 'round' }),
  },
  {
    p: 'Your name in mural lettering',
    go: () =>
      setup({ size: 'mural', surface: 'concrete', brush: 'spray', palette: 'Spray', ref: 'lettering' }),
  },
  {
    p: 'Night sky over a city, on black',
    go: () => setup({ size: 'panorama', surface: 'black', brush: 'round', palette: 'Spray' }),
  },
  {
    p: 'A gunpowder flower (lay it flat, then light it)',
    go: () => {
      const i = LESSONS.findIndex((l) => l.t.startsWith('Fire'));
      if (i >= 0) LESSONS[i].setup();
    },
  },
  {
    p: 'Only two colors: blue and orange',
    go: () => setup({ size: 'square', surface: 'canvas', brush: 'round', palette: 'Artist' }),
  },
  {
    p: 'One continuous line drawing — never lift the pen',
    go: () => setup({ size: 'sketch', surface: 'paper', brush: 'ink', sizeM: 0.003, color: '#1c1b1a' }),
  },
  {
    p: 'A tree in watercolor, light to dark',
    go: () => setup({ size: 'small', surface: 'paper', brush: 'watercolor', sizeM: 0.05 }),
  },
  {
    p: 'Paint a feeling — abstract, no objects',
    go: () => setup({ size: 'square', surface: 'canvas', brush: 'bristle' }),
  },
  {
    p: 'Self-portrait from memory',
    go: () => setup({ size: 'portrait', surface: 'canvas', brush: 'round' }),
  },
  {
    p: 'Sculpt an animal',
    go: () => {
      newClay('ball');
      placeClay();
      setMode('sculpt');
      S.tab = 'sculpt';
    },
  },
  {
    p: 'Blow a glass vase with a flared lip',
    go: () => {
      setMode('glass');
      S.tab = 'glass';
    },
  },
  {
    p: 'A stencil pattern piece — at least 5 stencils',
    go: () => {
      setup({ size: 'mural', surface: 'brick' });
      setBrush('stencil');
      S.tab = 'layers';
    },
  },
  {
    p: 'A 3D air sculpture you can walk around',
    go: () => {
      setBrush('air');
      S.tab = 'layers';
    },
  },
  {
    p: "Paint the world you're standing in",
    go: () => setup({ size: 'medium', surface: 'canvas', brush: 'round' }),
  },
  {
    p: 'A fruit bowl with only the flat brush',
    go: () => setup({ size: 'medium', surface: 'canvas', brush: 'flat' }),
  },
  {
    p: 'An album cover for your favorite song',
    go: () => setup({ size: 'square', surface: 'canvas', brush: 'round' }),
  },
  {
    p: 'A tiny masterpiece on the Mini canvas',
    go: () => setup({ size: 'mini', surface: 'paper', brush: 'round', sizeM: 0.004 }),
  },
  {
    p: 'What does music look like? Paint a sound',
    go: () => setup({ size: 'panorama', surface: 'canvas', brush: 'bristle' }),
  },
  {
    p: 'Wood-burn a pattern with the ember pen',
    go: () => {
      setup({ size: 'square', surface: 'wood' });
      setBrush('ember');
      S.tab = 'fire';
    },
  },
];
const CH = { active: null, end: 0, tick: 0, label: null, tex: null, cv: mkCanvas(1024, 160) };
const dayKey = (d = new Date()) => d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
function todaysChallenge() {
  let h = 0;
  for (const ch of dayKey()) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return CHALLENGES[h % CHALLENGES.length];
}
function startChallenge(ch, daily) {
  CH.active = { ...ch, daily };
  CH.end = S.chMin ? performance.now() + S.chMin * 60000 : 0;
  try {
    ch.go();
  } catch (e) {}
  if (!CH.label) {
    CH.tex = new THREE.CanvasTexture(CH.cv);
    CH.tex.colorSpace = THREE.SRGBColorSpace;
    CH.label = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: CH.tex, transparent: true, depthTest: false }),
    );
    CH.label.renderOrder = 20;
    scene.add(CH.label);
  }
  CH.label.visible = true;
  updateChLabel();
  SFX.save();
  toast('Challenge: ' + ch.p);
  P.dirty = true;
}
function updateChLabel() {
  if (!CH.active || !CH.label) return;
  const c = CH.cv.getContext('2d');
  c.clearRect(0, 0, 1024, 160);
  c.fillStyle = 'rgba(20,20,26,0.85)';
  rr(c, 0, 0, 1024, 160, 40);
  c.fill();
  c.fillStyle = '#f2b544';
  c.font = '800 50px system-ui';
  c.textAlign = 'left';
  const left = CH.end ? Math.max(0, (CH.end - performance.now()) / 1000) : -1;
  c.fillText(left >= 0 ? '⏱ ' + fmtT(left) : '🎯 Challenge', 36, 64);
  c.fillStyle = '#fff';
  c.font = '500 36px system-ui';
  let t = CH.active.p;
  if (t.length > 52) t = t.slice(0, 50) + '…';
  c.fillText(t, 36, 124);
  CH.tex.needsUpdate = true;
  scene.updateMatrixWorld();
  CH.label.position.copy(surfaceRoot.position);
  CH.label.position.y += S.flat ? 0.6 : surf.h / 2 + 0.22;
  CH.label.scale.set(0.8, 0.125, 1);
}
function finishChallenge(auto) {
  if (!CH.active) return;
  const ch = CH.active;
  CH.active = null;
  if (CH.label) CH.label.visible = false;
  savePiece('new').then(() => {
    const it = library[0];
    if (it && it.kind !== 'photo') {
      it.name = 'Challenge: ' + ch.p.slice(0, 28);
      DB.put(plain(it)).catch(() => {});
    }
  });
  if (ch.daily) {
    const st = store.get('streak', { last: null, n: 0 }),
      today = dayKey(),
      y = dayKey(new Date(Date.now() - 864e5));
    if (st.last !== today) {
      st.n = st.last === y ? st.n + 1 : 1;
      st.last = today;
      store.set('streak', st);
    }
  }
  [523, 659, 784, 1046, 1318].forEach((f, i) => setTimeout(() => blip(f, 0.25, 'triangle', 0.12), i * 110));
  toast((auto ? "Time's up! " : '') + 'Challenge complete 🎉 saved to your library');
  P.dirty = true;
}
function chTick(dt) {
  if (!CH.active) return;
  CH.tick += dt;
  if (CH.tick < 0.5) return;
  CH.tick = 0;
  updateChLabel();
  if (S.tab === 'social') P.dirty = true;
  if (CH.end && performance.now() > CH.end) finishChallenge(true);
}

// ================== gallery visitors ==================
const COMMENTS = [
  'Love the colors! 😍',
  'Whoa, that texture 🔥',
  "What's the story here? 🤔",
  'So bold 👏',
  "This one's my favorite ⭐",
  'The composition works 👌',
  'So peaceful 🌊',
  "I'd hang this at home 🏠",
  'How long did this take?! ⏳',
  'The light is amazing ☀️',
  'Can I buy this? 💸',
  'Brave brushwork 💪',
];
const bubbleCache = new Map();
function bubbleTex(text) {
  if (bubbleCache.has(text)) return bubbleCache.get(text);
  const c = mkCanvas(512, 150),
    x = c.getContext('2d');
  x.fillStyle = '#fff';
  rr(x, 6, 6, 500, 110, 40);
  x.fill();
  x.beginPath();
  x.moveTo(230, 114);
  x.lineTo(256, 146);
  x.lineTo(282, 114);
  x.fill();
  x.fillStyle = '#222';
  x.font = '600 38px system-ui';
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.fillText(text, 256, 62);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.userData.keep = true;
  bubbleCache.set(text, t);
  return t;
}
function spawnVisitors() {
  const skins = ['#f1c27d', '#e0ac69', '#c68642', '#8d5524', '#ffdbac', '#a0522d'],
    shirts = ['#c0392b', '#2f7fc1', '#27ae60', '#8e44ad', '#f39c12', '#16a085', '#34495e'],
    hairs = ['#2b1b10', '#111', '#6b4423', '#d9b26a'],
    vs = [],
    VN = 6;
  // All visitors share 4 instanced meshes (bodies, legs, heads, hair), each colored per visitor: 4 draw calls in total
  // instead of 2 per visitor. Each visitor is still an (invisible) group that walks around and holds its speech bubble.
  const inst = (geo, y) => {
    geo.translate(0, y, 0);
    const m = new THREE.InstancedMesh(geo, lam('#ffffff'), VN);
    m.frustumCulled = false;
    roomGroup.add(m);
    return m;
  };
  const bodies = inst(new THREE.CapsuleGeometry(0.17, 0.5, 4, 10), 0),
    legs = inst(new THREE.CapsuleGeometry(0.13, 0.45, 4, 8), 0.42),
    heads = inst(new THREE.SphereGeometry(0.12, 14, 10), 1.56),
    hair = inst(new THREE.SphereGeometry(0.127, 14, 10, 0, TAU, 0, Math.PI / 2), 1.58);
  const tc = new THREE.Color();
  for (let i = 0; i < VN; i++) {
    const g = new THREE.Group(),
      body = new THREE.Object3D();
    body.position.y = 1.08;
    g.add(body);
    bodies.setColorAt(i, tc.set(shirts[i % 7]));
    legs.setColorAt(i, tc.set('#2c2f38'));
    heads.setColorAt(i, tc.set(skins[i % 6]));
    hair.setColorAt(i, tc.set(hairs[i % 4]));
    const bub = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthTest: false }));
    bub.position.y = 2.0;
    bub.scale.set(0.95, 0.28, 1);
    bub.visible = false;
    bub.renderOrder = 15;
    g.add(bub);
    g.position.set((Math.random() - 0.5) * 16, 0, -1 - Math.random() * 9);
    roomGroup.add(g);
    vs.push({
      g,
      body,
      bub,
      state: 'idle',
      t: Math.random() * 3,
      path: [],
      face: 0,
      ph: Math.random() * TAU,
    });
  }
  const meshes = [bodies, legs, heads, hair];
  meshes.forEach((m) => {
    m.instanceColor.needsUpdate = true;
  });
  const bm = new THREE.Matrix4();
  const place = () => {
    vs.forEach((v, i) => {
      v.g.updateMatrix();
      v.body.updateMatrix();
      legs.setMatrixAt(i, v.g.matrix);
      heads.setMatrixAt(i, v.g.matrix);
      hair.setMatrixAt(i, v.g.matrix);
      bodies.setMatrixAt(i, bm.multiplyMatrices(v.g.matrix, v.body.matrix));
    });
    meshes.forEach((m) => {
      m.instanceMatrix.needsUpdate = true;
    });
  };
  place();
  dyn([...meshes, ...vs.map((v) => v.g)]);
  roomTick = (dt, t) => {
    const n = Math.min(SLOTS.length, library.filter((x) => x.star && x.kind !== 'photo').length);
    for (const v of vs) visitorStep(v, dt, t, n);
    place();
  };
}
function visitorStep(v, dt, t, n) {
  v.t -= dt;
  if (v.state === 'idle' && v.t <= 0) {
    let tx, tz, face;
    if (n && Math.random() < 0.85) {
      const s = SLOTS[Math.floor(Math.random() * n)],
        nx = Math.sin(s[3]),
        nz = Math.cos(s[3]);
      tx = s[0] + nx * 1.7;
      tz = s[2] + nz * 1.7;
      face = Math.atan2(-nx, -nz);
    } else {
      tx = (Math.random() - 0.5) * 18;
      tz = -1 - Math.random() * 10;
      face = null;
    }
    const p = v.g.position;
    v.path = [];
    if ((p.z + 5) * (tz + 5) < 0) {
      const xm = p.x + (tx - p.x) * ((-5 - p.z) / (tz - p.z));
      if (Math.abs(xm) < 5.6) v.path.push([xm < 0 ? -6.4 : 6.4, -5]);
    }
    v.path.push([tx, tz]);
    v.face = face;
    v.state = 'walk';
  }
  if (v.state === 'walk') {
    const [tx, tz] = v.path[0],
      p = v.g.position,
      dx = tx - p.x,
      dz = tz - p.z,
      d = Math.hypot(dx, dz);
    if (d < 0.08) {
      v.path.shift();
      if (!v.path.length) {
        v.state = 'look';
        v.t = 3 + Math.random() * 4;
        if (v.face !== null) v.g.rotation.y = v.face;
        v.said = false;
      }
    } else {
      const sp = 0.75 * dt;
      p.x += (dx / d) * Math.min(sp, d);
      p.z += (dz / d) * Math.min(sp, d);
      v.g.rotation.y = Math.atan2(dx, dz);
      v.body.position.y = 1.08 + Math.abs(Math.sin(t * 7 + v.ph)) * 0.025;
    }
  }
  if (v.state === 'look') {
    if (!v.said && v.t < 2.6) {
      v.said = true;
      const txt = n
        ? COMMENTS[Math.floor(Math.random() * COMMENTS.length)]
        : "Can't wait to see your art! 🎨";
      v.bub.material.map = bubbleTex(txt);
      v.bub.material.needsUpdate = true;
      v.bub.visible = true;
    }
    if (v.t <= 0) {
      v.bub.visible = false;
      v.state = 'idle';
      v.t = 1 + Math.random() * 2;
    }
  }
}

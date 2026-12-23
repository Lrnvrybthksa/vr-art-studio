'use strict';
// fire.js — Fire art (digital only): flamethrower, gunpowder, fuel lines, embers, smoke and particles.

// ================== fire, gunpowder, fuel & flamethrower (digital only) ==================
let F = null;
const fireLight = new THREE.PointLight('#ff7a2a', 0, 4, 1.5);
surfaceRoot.add(fireLight);
function initFire() {
  if (F && F.tex) F.tex.dispose();
  const gw = Math.max(32, Math.min(256, Math.round(surf.w * 100))),
    gh = Math.max(16, Math.round((gw * surf.h) / surf.w)),
    n = gw * gh,
    data = new Uint8Array(n * 4);
  const tex = new THREE.DataTexture(data, gw, gh);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  F = {
    gw,
    gh,
    n,
    fuel: new Float32Array(n),
    type: new Uint8Array(n),
    state: new Uint8Array(n),
    t: new Float32Array(n),
    heat: new Float32Array(n),
    data,
    tex,
    active: false,
    acc: 0,
    burnList: [],
    whoosh: 0,
    lastX: -1,
    lastY: -1,
    box: [0, 0, gw - 1, gh - 1],
    nb: [gw, gh, -1, -1],
  };
  surfMat.uniforms.uFire.value = tex;
  surfMat.uniforms.uFireOn.value = 1;
}
const cellPx = () => surf.pxW / F.gw;
function cellsInRadius(x, y, rPx, fn) {
  const cs = cellPx(),
    r = Math.max(0.5, rPx / cs),
    cx = x / cs,
    cy = y / cs;
  for (let j = Math.max(0, Math.floor(cy - r)); j <= Math.min(F.gh - 1, Math.ceil(cy + r)); j++)
    for (let i = Math.max(0, Math.floor(cx - r)); i <= Math.min(F.gw - 1, Math.ceil(cx + r)); i++) {
      const d = Math.hypot(i + 0.5 - cx, j + 0.5 - cy) / r;
      if (d <= 1) fn(j * F.gw + i, d, i, j);
    }
}
const canvasFlat = () => {
  surfMesh.getWorldQuaternion(tQ);
  tV.set(0, 0, 1).applyQuaternion(tQ);
  return tV.y > 0.6;
};
function uvToWorld(x, y, out) {
  out.set((x / surf.pxW) * surf.w - surf.w / 2, surf.h / 2 - (y / surf.pxH) * surf.h, 0.01);
  return surfMesh.localToWorld(out);
}
let powderWarn = 0;
function fuelFrame(x, y, rPx, pr, dt, kind) {
  const c = surf.ctx;
  if (!stroke.has) {
    stroke.has = true;
    stroke.x = x;
    stroke.y = y;
  }
  let stick = 1;
  if (kind === 'powder' && !canvasFlat()) {
    stick = 0.25;
    if (performance.now() - powderWarn > 4000) {
      powderWarn = performance.now();
      toast('Most of the powder slides off — lay the canvas flat (Fire tab)');
    }
  }
  const d = Math.hypot(x - stroke.x, y - stroke.y),
    steps = Math.max(1, Math.ceil(d / (rPx * 0.4)));
  for (let s = 1; s <= steps; s++) {
    const cx = stroke.x + ((x - stroke.x) * s) / steps,
      cy = stroke.y + ((y - stroke.y) * s) / steps;
    if (kind === 'powder') {
      const coarse = S.fire.coarse,
        n = Math.min(1200, ((rPx * rPx * 0.12 * pr * S.flow * dt * 60) / steps) * stick + 2),
        ds = Math.max(1, surf.ppm * (coarse ? 0.0016 : 0.0009));
      for (let i = 0; i < n; i++) {
        const a = Math.random() * TAU;
        let g0 = 0.45 * Math.sqrt(-2 * Math.log(Math.random() + 1e-6));
        if (g0 > 1) g0 = Math.random();
        const q = g0 * rPx;
        c.globalAlpha = 0.5 + Math.random() * 0.4;
        c.fillStyle = Math.random() < 0.7 ? '#2a2a2c' : '#58585c';
        c.fillRect(cx + Math.cos(a) * q, cy + Math.sin(a) * q, ds, ds);
      }
      cellsInRadius(cx, cy, rPx, (k, dd) => {
        if (F.state[k] === 1) return;
        F.state[k] = 0;
        F.type[k] = 1;
        F.fuel[k] = Math.min(1, F.fuel[k] + ((1 - dd) * 0.08 * pr * S.flow * stick * dt * 60) / steps);
      });
    } else {
      const g = c.createRadialGradient(cx, cy, 0, cx, cy, rPx);
      c.globalAlpha = 1;
      c.globalCompositeOperation = 'multiply';
      g.addColorStop(0, `rgba(150,135,95,${0.05 * S.flow})`);
      g.addColorStop(1, 'rgba(150,135,95,0)');
      c.fillStyle = g;
      c.fillRect(cx - rPx, cy - rPx, 2 * rPx, 2 * rPx);
      c.globalCompositeOperation = 'source-over';
      cellsInRadius(cx, cy, rPx * 0.8, (k) => {
        if (F.state[k] === 1) return;
        F.state[k] = 0;
        F.type[k] = 2;
        F.fuel[k] = 1;
      });
    }
  }
  c.globalAlpha = 1;
  stroke.x = x;
  stroke.y = y;
  F.lastX = x;
  F.lastY = y;
}
// Only the area around burning or still-hot cells is simulated each step (F.box). Anything that lights or heats a cell
// adds it to F.nb, which joins the box at the next step. A full-grid box forces one complete sweep (after undo/clear).
function fireTouch(k) {
  const b = F.nb,
    i = k % F.gw,
    j = (k / F.gw) | 0;
  if (i < b[0]) b[0] = i;
  if (j < b[1]) b[1] = j;
  if (i > b[2]) b[2] = i;
  if (j > b[3]) b[3] = j;
}
function fireAll() {
  if (F) {
    F.box[0] = 0;
    F.box[1] = 0;
    F.box[2] = F.gw - 1;
    F.box[3] = F.gh - 1;
  }
}
function ignite(k) {
  fireTouch(k);
  if (F.state[k] === 1 || F.state[k] === 3) return;
  F.state[k] = 3;
  const ty = F.type[k];
  F.t[k] = ty === 2 ? 0.2 + Math.random() * 0.12 : 0.3 + Math.random() * 0.35 * F.fuel[k] + 0.1;
  F.active = true;
  if (ty === 2 && performance.now() - F.whoosh > 1200) {
    F.whoosh = performance.now();
    noiseBurst(0.6, 'bandpass', 650, 0.45, 0.5);
  }
  if (ty === 1 && Math.random() < 0.022 * F.fuel[k] + 0.004) {
    const i = k % F.gw,
      j = (k / F.gw) | 0,
      cs = cellPx();
    powderBurst((i + 0.5) * cs, (j + 0.5) * cs, F.fuel[k]);
  }
}
function igniteAt(x, y, rPx) {
  let any = false;
  cellsInRadius(x, y, rPx, (k) => {
    if (F.fuel[k] > 0.03 && F.state[k] !== 2) {
      ignite(k);
      any = true;
    }
    F.heat[k] = Math.max(F.heat[k], 0.7);
    fireTouch(k);
  });
  F.active = true;
  return any;
}
function heatAt(x, y, rPx, v) {
  cellsInRadius(x, y, rPx, (k, d) => {
    F.heat[k] = Math.max(F.heat[k], v * (1 - d * 0.5));
  });
  F.active = true;
}
function scorchAt(x, y, rPx, a) {
  const c = surf.ctx;
  c.globalCompositeOperation = 'multiply';
  const g = c.createRadialGradient(x, y, 0, x, y, rPx);
  g.addColorStop(0, `rgba(60,35,18,${clamp(a, 0, 0.35)})`);
  g.addColorStop(0.6, `rgba(120,75,40,${clamp(a * 0.6, 0, 0.25)})`);
  g.addColorStop(1, 'rgba(200,160,120,0)');
  c.fillStyle = g;
  c.fillRect(x - rPx, y - rPx, 2 * rPx, 2 * rPx);
  c.globalCompositeOperation = 'source-over';
  markDirty(x, y, rPx + 2);
}
function powderBurst(x, y, amt) {
  const c = surf.ctx,
    cs = cellPx(),
    n = 8 + Math.floor(Math.random() * 10);
  c.globalCompositeOperation = 'multiply';
  c.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const a = Math.random() * TAU,
      l = cs * (2 + Math.random() * (5 + amt * 7)),
      w = cs * (0.15 + Math.random() * 0.45),
      ca = Math.cos(a),
      sa = Math.sin(a);
    c.fillStyle = `rgba(55,36,22,${0.05 + Math.random() * 0.12})`;
    c.beginPath();
    c.moveTo(x - sa * w, y + ca * w);
    c.lineTo(x + ca * l, y + sa * l);
    c.lineTo(x + sa * w, y - ca * w);
    c.closePath();
    c.fill();
  }
  const g = c.createRadialGradient(x, y, 0, x, y, cs * 3);
  g.addColorStop(0, 'rgba(25,16,10,0.6)');
  g.addColorStop(1, 'rgba(90,60,35,0)');
  c.fillStyle = g;
  c.fillRect(x - cs * 3, y - cs * 3, cs * 6, cs * 6);
  c.globalCompositeOperation = 'source-over';
  markDirty(x, y, cs * 16);
  uvToWorld(x, y, tV);
  for (let i = 0; i < 10; i++)
    emit(
      SPARK,
      tV,
      (Math.random() - 0.5) * 3,
      Math.random() * 3,
      (Math.random() - 0.5) * 3,
      0.4 + Math.random() * 0.5,
    );
  for (let i = 0; i < 3; i++)
    emit(
      SMOKE,
      tV,
      (Math.random() - 0.5) * 0.3,
      0.4 + Math.random() * 0.3,
      (Math.random() - 0.5) * 0.3,
      2 + Math.random() * 2,
    );
  noiseBurst(0.1, 'lowpass', 500 + Math.random() * 400, 0.35);
  noiseBurst(0.04, 'highpass', 2500, 0.15);
}
function drawChar(i, j, ty, amt) {
  const c = surf.ctx,
    cs = cellPx(),
    x = (i + 0.5) * cs,
    y = (j + 0.5) * cs;
  c.globalCompositeOperation = 'multiply';
  let r;
  if (ty === 1) {
    const v = 0.55 + Math.random() * 0.8;
    r = cs * (1.3 + Math.random() * 1.1);
    if (Math.random() < 0.2) {
      const R2 = cs * (4 + Math.random() * 3),
        g2 = c.createRadialGradient(x, y, 0, x, y, R2);
      g2.addColorStop(0, 'rgba(150,105,60,0.07)');
      g2.addColorStop(1, 'rgba(190,150,100,0)');
      c.fillStyle = g2;
      c.fillRect(x - R2, y - R2, 2 * R2, 2 * R2);
    }
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(40,28,18,${(0.22 * amt + 0.07) * v})`);
    g.addColorStop(0.55, `rgba(95,62,36,${(0.15 * amt + 0.03) * v})`);
    g.addColorStop(1, 'rgba(170,130,90,0)');
    c.fillStyle = g;
    c.fillRect(x - r, y - r, 2 * r, 2 * r);
    c.globalCompositeOperation = 'source-over';
    c.fillStyle = 'rgba(20,14,10,0.45)';
    for (let k = 0; k < 3; k++)
      c.fillRect(
        x + (Math.random() - 0.5) * cs * 2,
        y + (Math.random() - 0.5) * cs * 2,
        Math.max(1, cs * 0.15),
        Math.max(1, cs * 0.15),
      );
  } else {
    r = cs * (1.8 + Math.random() * 0.6);
    const jx = x + (Math.random() - 0.5) * cs * 0.6,
      jy = y + (Math.random() - 0.5) * cs * 0.6,
      g = c.createRadialGradient(jx, jy, 0, jx, jy, r);
    g.addColorStop(0, `rgba(30,17,8,${0.3 + Math.random() * 0.12})`);
    g.addColorStop(0.5, 'rgba(110,64,30,0.16)');
    g.addColorStop(1, 'rgba(190,140,90,0)');
    c.fillStyle = g;
    c.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  c.globalCompositeOperation = 'source-over';
  markDirty(x, y, r + 2);
}
function fireStep(h) {
  const { gw, gh, fuel, type, state, t, heat, data } = F;
  let lit = false;
  let burning = 0,
    sx = 0,
    sy = 0,
    maxH = 0;
  F.burnList.length = 0;
  const B = F.box,
    N = F.nb;
  if (N[2] >= 0) {
    B[0] = Math.min(B[0], N[0]);
    B[1] = Math.min(B[1], N[1]);
    B[2] = Math.max(B[2], N[2]);
    B[3] = Math.max(B[3], N[3]);
  }
  N[0] = gw;
  N[1] = gh;
  N[2] = -1;
  N[3] = -1;
  if (B[2] < 0) {
    F.active = false;
    return;
  }
  // next box: every cell still burning or warm after this step (cells lit during the step add themselves via fireTouch)
  let x0 = gw,
    y0 = gh,
    x1 = -1,
    y1 = -1;
  for (let j = B[1]; j <= B[3]; j++)
    for (let i = B[0]; i <= B[2]; i++) {
      const k = j * gw + i;
      if (state[k] === 1) {
        burning++;
        sx += i;
        sy += j;
        if (F.burnList.length < 200) F.burnList.push(k);
        heat[k] = 1;
        t[k] -= h;
        const ty = type[k],
          R = ty === 2 ? 2 : 1;
        for (let dj = -R; dj <= R; dj++)
          for (let di = -R; di <= R; di++) {
            if (!di && !dj) continue;
            const ii = i + di,
              jj = j + dj;
            if (ii < 0 || jj < 0 || ii >= gw || jj >= gh) continue;
            const q = jj * gw + ii;
            if (state[q] !== 0 || fuel[q] < 0.03) continue;
            const p =
              type[q] === 2 ? 0.9 : (0.5 * fuel[q] + 0.12) * (Math.abs(di) + Math.abs(dj) > 1 ? 0.6 : 1);
            if (Math.random() < p * h * 30) ignite(q);
          }
        if (t[k] <= 0) {
          state[k] = 2;
          drawChar(i, j, ty, fuel[k]);
          fuel[k] = 0;
        }
      } else if (heat[k] > 0.003) heat[k] *= type[k] === 1 && state[k] === 2 ? 0.95 : 0.9;
      else heat[k] = 0;
      if (heat[k] > maxH) maxH = heat[k];
      if (state[k] === 1 || state[k] === 3 || heat[k] > 0) {
        if (i < x0) x0 = i;
        if (i > x1) x1 = i;
        if (j < y0) y0 = j;
        if (j > y1) y1 = j;
      }
    }
  // area to finish: this step's box plus newly lit cells
  const U0 = Math.min(B[0], N[0]),
    V0 = Math.min(B[1], N[1]),
    U1 = Math.max(B[2], N[2]),
    V1 = Math.max(B[3], N[3]);
  for (let j = V0; j <= V1; j++)
    for (let i = U0; i <= U1; i++) {
      const k = j * gw + i;
      if (state[k] === 3) {
        state[k] = 1;
        lit = true;
      }
    }
  for (let j = V0; j <= V1; j++) {
    const row = (gh - 1 - j) * gw;
    for (let i = U0; i <= U1; i++) {
      const k = j * gw + i,
        o = (row + i) * 4;
      if (heat[k] === 0) {
        if (data[o] | data[o + 1] | data[o + 2]) {
          data[o] = data[o + 1] = data[o + 2] = 0;
        }
        continue;
      }
      const hh = heat[k] * (0.8 + Math.random() * 0.35);
      data[o] = Math.min(255, hh * 255);
      data[o + 1] = Math.min(255, hh * hh * 170);
      data[o + 2] = Math.min(255, hh * hh * hh * 60);
      data[o + 3] = 255;
    }
  }
  B[0] = Math.min(x0, N[0]);
  B[1] = Math.min(y0, N[1]);
  B[2] = Math.max(x1, N[2]);
  B[3] = Math.max(y1, N[3]);
  N[0] = gw;
  N[1] = gh;
  N[2] = -1;
  N[3] = -1;
  F.tex.needsUpdate = true;
  F.active = burning > 0 || lit || maxH > 0.01; // a cell lit just now starts burning next step
  if (fireLight.parent === surfaceRoot) {
    fireLight.intensity = Math.min(6, burning * 0.06 + maxH * 0.5);
  }
  if (burning && fireLight.parent === surfaceRoot) {
    fireLight.position.set(
      ((sx / burning + 0.5) / gw) * surf.w - surf.w / 2,
      surf.h / 2 - ((sy / burning + 0.5) / gh) * surf.h,
      0.25,
    );
  }
  if (burning && Math.random() < Math.min(0.9, burning / 30))
    noiseBurst(
      0.02 + Math.random() * 0.03,
      'bandpass',
      1500 + Math.random() * 2500,
      0.05 + Math.min(0.15, burning / 400),
    );
  if (burning) {
    for (let s = 0; s < Math.min(6, 1 + burning / 40); s++) {
      const k = F.burnList[(Math.random() * F.burnList.length) | 0];
      if (k === undefined) break;
      const cs = cellPx();
      uvToWorld(((k % gw) + 0.5) * cs, (((k / gw) | 0) + 0.5) * cs, tV);
      emit(
        FLAMEP,
        tV,
        (Math.random() - 0.5) * 0.2,
        0.6 + Math.random() * 0.6,
        (Math.random() - 0.5) * 0.2,
        0.25 + Math.random() * 0.25,
      );
      if (Math.random() < 0.35)
        emit(SMOKE, tV, (Math.random() - 0.5) * 0.2, 0.5, (Math.random() - 0.5) * 0.2, 2.5);
      if (Math.random() < 0.25)
        emit(
          SPARK,
          tV,
          (Math.random() - 0.5) * 1.5,
          1 + Math.random() * 1.5,
          (Math.random() - 0.5) * 1.5,
          0.5,
        );
    }
  }
  surfMat.uniforms.uFireOn.value = 1;
}
function fireTick(dt) {
  if (!F || !F.active) return;
  F.acc += dt;
  let n = 0;
  while (F.acc >= 1 / 30 && n < 3) {
    fireStep(1 / 30);
    F.acc -= 1 / 30;
    n++;
  }
}
function fireSnap() {
  return F ? { fuel: F.fuel.slice(), type: F.type.slice(), state: F.state.slice(), gw: F.gw } : null;
}
function fireRestore(s) {
  if (!F) return;
  if (s && s.gw === F.gw && s.fuel.length === F.n) {
    F.fuel.set(s.fuel);
    F.type.set(s.type);
    F.state.set(s.state);
    for (let k = 0; k < F.n; k++) if (F.state[k] === 1 || F.state[k] === 3) F.state[k] = 2;
  }
  F.t.fill(0);
  F.heat.fill(0);
  fireAll();
  F.active = true;
}
// ---- particles ----
const spriteTex = (() => {
  const c = mkCanvas(64, 64),
    x = c.getContext('2d'),
    g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.4, 'rgba(255,255,255,0.6)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  return t;
})();
function makePS(n, size, additive, opacity, kind) {
  const g = new THREE.BufferGeometry(),
    pos = new Float32Array(n * 3).fill(-999),
    col = new Float32Array(n * 3);
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const m = new THREE.PointsMaterial({
    size,
    map: spriteTex,
    vertexColors: true,
    transparent: true,
    opacity,
    depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    sizeAttenuation: true,
    fog: false,
  });
  const p = new THREE.Points(g, m);
  p.frustumCulled = false;
  p.renderOrder = 5;
  p.visible = false;
  scene.add(p);
  /* hidden (no draw call) until something emits */ return {
    p,
    g,
    pos,
    col,
    vel: new Float32Array(n * 3),
    life: new Float32Array(n),
    max: new Float32Array(n),
    n,
    i: 0,
    kind,
    alive: 0,
  };
}
const FLAMEP = makePS(420, 0.16, true, 0.9, 'flame'),
  SPARK = makePS(300, 0.025, true, 1, 'spark'),
  SMOKE = makePS(160, 0.32, false, 0.28, 'smoke');
function emit(P, p, vx, vy, vz, life) {
  const i = P.i;
  P.i = (P.i + 1) % P.n;
  P.pos[i * 3] = p.x;
  P.pos[i * 3 + 1] = p.y;
  P.pos[i * 3 + 2] = p.z;
  P.vel[i * 3] = vx;
  P.vel[i * 3 + 1] = vy;
  P.vel[i * 3 + 2] = vz;
  P.life[i] = life;
  P.max[i] = life;
  P.alive = 1;
  P.p.visible = true;
}
function psTick(P, dt) {
  if (!P.alive) return;
  let any = 0;
  for (let i = 0; i < P.n; i++) {
    if (P.life[i] <= 0) continue;
    P.life[i] -= dt;
    const o = i * 3;
    if (P.life[i] <= 0) {
      P.pos[o + 1] = -999;
      P.col[o] = P.col[o + 1] = P.col[o + 2] = 0;
      continue;
    }
    any = 1;
    if (P.kind === 'spark') P.vel[o + 1] -= 5 * dt;
    else if (P.kind === 'smoke') {
      P.vel[o + 1] += 0.15 * dt;
      P.vel[o] += (Math.random() - 0.5) * 0.2 * dt;
    } else {
      P.vel[o + 1] += 1.2 * dt;
    }
    P.pos[o] += P.vel[o] * dt;
    P.pos[o + 1] += P.vel[o + 1] * dt;
    P.pos[o + 2] += P.vel[o + 2] * dt;
    const a = 1 - P.life[i] / P.max[i];
    if (P.kind === 'flame') {
      const f = 1 - a;
      P.col[o] = f;
      P.col[o + 1] = f * (0.85 - a * 0.6);
      P.col[o + 2] = f * Math.max(0, 0.45 - a) * 0.9;
    } else if (P.kind === 'spark') {
      const f = 1 - a;
      P.col[o] = f;
      P.col[o + 1] = f * 0.6;
      P.col[o + 2] = f * 0.15;
    } else {
      const f = Math.sin(Math.min(1, a * 1.2) * Math.PI) * 0.5;
      P.col[o] = P.col[o + 1] = P.col[o + 2] = 0.25 + f * 0.2;
    }
  }
  P.g.attributes.position.needsUpdate = true;
  P.g.attributes.color.needsUpdate = true;
  if (!any) {
    P.alive = 0;
    P.p.visible = false;
  }
}
// ---- flamethrower ----
const flameTool = new THREE.Group();
{
  const dark = lam('#3a3c42');
  const wand = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.3, 12), dark);
  wand.rotation.x = Math.PI / 2;
  wand.position.z = -0.13;
  flameTool.add(wand);
  const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.12, 14), lam('#b8322a'));
  tank.position.set(0, -0.05, 0.0);
  flameTool.add(tank);
  const pilot = new THREE.Mesh(new THREE.SphereGeometry(0.008, 10, 8), basic('#5ab4ff'));
  pilot.position.set(0, -0.012, -0.29);
  flameTool.add(pilot);
}
flameTool.visible = false;
brushTool.add(flameTool);
const FL = { on: false, roar: null };
function flameSound(level) {
  if (!AU.ctx) return;
  if (!FL.roar) {
    const s = noiseSrc(AU.brown),
      f = AU.ctx.createBiquadFilter(),
      s2 = noiseSrc(AU.white),
      f2 = AU.ctx.createBiquadFilter(),
      g = AU.ctx.createGain();
    f.type = 'bandpass';
    f.frequency.value = 380;
    f.Q.value = 0.6;
    f2.type = 'highpass';
    f2.frequency.value = 2500;
    g.gain.value = 0;
    const g2 = AU.ctx.createGain();
    g2.gain.value = 0.15;
    s.connect(f).connect(g);
    s2.connect(f2).connect(g2).connect(g);
    g.connect(AU.sfx);
    s.start();
    s2.start();
    FL.roar = g;
  }
  FL.roar.gain.setTargetAtTime(level * 0.9, AU.ctx.currentTime, 0.06);
}
const flDir = new THREE.Vector3();
function flamethrower(origin, dir, dt, firing) {
  FL.on = FL.on || firing;
  if (!firing) {
    flameSound(0);
    return null;
  }
  const wide = S.fire.wide,
    range = 3.5;
  pbRay.set(origin, dir);
  pbRay.far = range;
  const h = surfaceRoot.visible ? pbRay.intersectObject(surfMesh, false)[0] : null,
    dist = h ? h.distance : range;
  for (let i = 0; i < 12; i++) {
    const sp = wide ? 0.16 : 0.07;
    flDir.copy(dir);
    flDir.x += (Math.random() - 0.5) * sp;
    flDir.y += (Math.random() - 0.5) * sp;
    flDir.z += (Math.random() - 0.5) * sp;
    flDir.normalize();
    const v = 6.5 + Math.random() * 1.5;
    tV.copy(origin).addScaledVector(dir, 0.3);
    emit(
      FLAMEP,
      tV,
      flDir.x * v,
      flDir.y * v,
      flDir.z * v,
      Math.min(0.55, Math.max(0.05, dist - 0.3) / v) * (0.8 + Math.random() * 0.4),
    );
  }
  if (Math.random() < 0.2) {
    tV.copy(origin).addScaledVector(dir, Math.min(dist, 1.5));
    emit(SMOKE, tV, dir.x * 0.6, 0.4, dir.z * 0.6, 2);
  }
  flameSound(1);
  if (h) {
    const x = h.uv.x * surf.pxW,
      y = (1 - h.uv.y) * surf.pxH,
      rM = (wide ? 0.06 : 0.035) + dist * (wide ? 0.11 : 0.05),
      rPx = rM * surf.ppm;
    scorchAt(x, y, rPx, dt * 0.9 * S.flow);
    igniteAt(x, y, rPx * 0.8);
    heatAt(x, y, rPx, 0.85);
    mpSend({ t: 'fl', u: h.uv.x, v: h.uv.y, r: rM, a: dt * 0.9 * S.flow });
    if (Math.random() < 0.4)
      emit(SPARK, h.point, (Math.random() - 0.5) * 2, Math.random() * 2, (Math.random() - 0.5) * 2, 0.4);
  }
  return h;
}
function drawFireTab() {
  const fz = S.fire;
  label('Fire tools  (100% digital — never try real fire art at home)', 24, 102, 19, '#ff9a4a');
  [
    ['flame', 'Flamethrower', 'torch & ignite'],
    ['powder', 'Gunpowder', 'sprinkle, then light'],
    ['gas', 'Fuel lines', 'paint it, then light'],
    ['ember', 'Ember pen', 'wood-burn / pyrography'],
    ['firepb', 'Fire paintballs', 'flaming splats'],
  ].forEach(([k, n, sub], i) =>
    button(
      'fx_' + k,
      24 + i * 198,
      112,
      188,
      62,
      n,
      () => {
        if (k === 'firepb') {
          S.pb.fire = true;
          setBrush('paintball');
        } else setBrush(k);
      },
      {
        active: k === 'firepb' ? S.brush === 'paintball' && S.pb.fire : S.brush === k,
        font: 19,
        sub,
        subFont: 13,
      },
    ),
  );
  slider('size', 250, 190, 750, 'Size', fmtSize(S.sizeM), sizeToU(S.sizeM), (u) => {
    S.sizeM = uToSize(u);
  });
  slider('flow', 250, 240, 750, 'Amount / heat', Math.round(S.flow * 100) + '%', S.flow, (u) => {
    S.flow = Math.max(0.05, u);
  });
  button(
    'flat',
    24,
    296,
    320,
    58,
    S.flat ? 'Stand canvas back up' : 'Lay canvas flat',
    () => {
      S.flat = !S.flat;
      bringHere();
      if (S.flat && !renderer.xr.isPresenting) camera.rotation.x = -0.75;
      else if (!renderer.xr.isPresenting) camera.rotation.x = 0;
    },
    { active: S.flat, font: 20, sub: S.flat ? 'back on the easel' : 'on a table — murals go on the floor' },
  );
  button(
    'ign',
    356,
    296,
    320,
    58,
    '🔥 Light it',
    () => {
      if (!F) return;
      let ok = false;
      if (F.lastX >= 0) ok = igniteAt(F.lastX, F.lastY, cellPx() * 2.5);
      if (!ok) {
        for (let k = 0; k < F.n; k++)
          if (F.fuel[k] > 0.03 && F.state[k] === 0) {
            ignite(k);
            ok = true;
            break;
          }
      }
      toast(ok ? 'Lit! Stand back…' : 'Nothing to burn yet — lay down powder or fuel first');
      if (ok) noiseBurst(0.25, 'bandpass', 1200, 0.3);
    },
    { font: 20, sub: 'or hit it with the flamethrower', sound: 'none' },
  );
  button(
    'fwood',
    688,
    296,
    312,
    58,
    'Wood panel surface',
    () => {
      S.surfaceKey = 'wood';
      createSurface();
      buildStand(curCy());
      toast('Fresh plywood panel — great for the ember pen');
    },
    { font: 19, sub: 'for pyrography' },
  );
  label('Powder', 24, 392, 18, '#ece9e2');
  button(
    'pfine',
    100,
    370,
    130,
    40,
    'Fine',
    () => {
      fz.coarse = false;
    },
    { active: !fz.coarse, font: 17 },
  );
  button(
    'pcoarse',
    236,
    370,
    130,
    40,
    'Coarse',
    () => {
      fz.coarse = true;
    },
    { active: fz.coarse, font: 17 },
  );
  label('Flame', 400, 392, 18, '#ece9e2');
  button(
    'fnar',
    470,
    370,
    130,
    40,
    'Narrow',
    () => {
      fz.wide = false;
    },
    { active: !fz.wide, font: 17 },
  );
  button(
    'fwide',
    606,
    370,
    130,
    40,
    'Wide',
    () => {
      fz.wide = true;
    },
    { active: fz.wide, font: 17 },
  );
  button('fundo', 760, 370, 240, 40, 'Undo', undo, { font: 17, sound: 'none' });
  wrap(
    'How it works: lay the canvas flat, sprinkle gunpowder thick where you want dark bursts and thin where you want soft smoky stains, then trail fuel lines to connect areas. Light it with 🔥 or the flamethrower and watch the fire race along the fuel and pop through the powder. The flamethrower also scorches anything it touches. The ember pen burns controlled lines like real wood-burning art. Undo puts everything back, unburnt.',
    24,
    446,
    970,
    26,
    18,
    '#d8d4cb',
  );
  wrap(
    "Real gunpowder & fire art is made only by trained professionals with permits, fire crews and open outdoor space. In here it's safe — have fun.",
    24,
    640,
    970,
    24,
    16,
    '#ff9a4a',
  );
}

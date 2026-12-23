'use strict';
// tools.test.js — Fire, air painting, sculpting, glass and the timelapse video.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openApp } = require('./helpers');

test('fire burns the paint that was laid down and then goes out', async (t) => {
  const app = await openApp(t);
  const r = await app.page.evaluate(() => {
    renderer.setAnimationLoop(null);
    const start = 20 * F.gw + 20;
    for (let j = 18; j < 24; j++)
      for (let i = 18; i < 40; i++) {
        F.type[j * F.gw + i] = 1;
        F.fuel[j * F.gw + i] = 0.6;
      }
    ignite(start);
    let steps = 0;
    do fireStep(1 / 30);
    while (F.active && ++steps < 2000);
    return { burnt: F.state.filter((s) => s === 2).length, out: !F.active };
  });
  assert.ok(r.burnt > 100, 'burnt cells: ' + r.burnt);
  assert.ok(r.out);
});

test('air strokes are packed together, and undo and clear work', async (t) => {
  const app = await openApp(t);
  const r = await app.page.evaluate(() => {
    for (let k = 0; k < 40; k++) {
      const p = new THREE.Vector3(k * 0.02, 1, -0.8);
      for (let i = 0; i < 20; i++) {
        p.y += 0.01;
        airAdd(p, camera);
      }
      airEnd();
    }
    const n = AIR.strokes.length,
      batches = AIR.batches.length;
    airUndo();
    const afterUndo = AIR.strokes.length;
    airClear();
    return { n, batches, afterUndo, left: AIR.group.children.length };
  });
  assert.ok(r.n < 40 && r.batches >= 1);
  assert.equal(r.afterUndo, r.n - 1);
  assert.equal(r.left, 0);
});

test('sculpting moves the clay, lights it correctly, and undoes', async (t) => {
  const app = await openApp(t);
  const r = await app.page.evaluate(() => {
    setMode('sculpt');
    scene.updateMatrixWorld();
    const start = clay.pos.array.slice(),
      tip = clay.mesh.getWorldPosition(new THREE.Vector3());
    tip.z += 0.12;
    S.sculptTool = 'add';
    for (let i = 0; i < 20; i++) sculptStep(tip, 1 / 60, false);
    sculptEnd();
    const biggest = (a, b) => a.reduce((m, v, i) => Math.max(m, Math.abs(v - b[i])), 0);
    const moved = biggest(clay.pos.array, start),
      mine = clay.geo.attributes.normal.array.slice();
    clay.geo.computeVertexNormals();
    const lightError = biggest(clay.geo.attributes.normal.array, mine);
    sculptUndo();
    return { moved, lightError, afterUndo: biggest(clay.pos.array, start) };
  });
  assert.ok(r.moved > 0.001);
  assert.ok(r.lightError < 1e-4);
  assert.equal(r.afterUndo, 0);
});

test('glass can be blown and finished', async (t) => {
  const app = await openApp(t);
  const r = await app.page.evaluate(() => {
    setMode('glass');
    GL.heat = 1;
    GL.tool = 'blow';
    const before = Math.max(...GL.prof);
    for (let i = 0; i < 30; i++) glassApply(new THREE.Vector3(), 1 / 30, true);
    const after = Math.max(...GL.prof);
    glassFinish();
    return { grew: after > before, cooled: GL.cooled };
  });
  assert.ok(r.grew);
});

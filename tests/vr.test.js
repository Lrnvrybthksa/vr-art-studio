'use strict';
// vr.test.js — Runs the app on a pretend Quest 3: entering VR, hands, mixed reality and automatic quality.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openApp } = require('./helpers');

test('paint on the canvas with a fingertip', async (t) => {
  const app = await openApp(t, { xr: true });
  const r = await app.page.evaluate(async () => {
    const d = window.__xr;
    await startXR('immersive-vr');
    await wait(1200);
    const controllers = Object.keys(ctrls).sort();
    d.primaryInputMode = 'hand';
    await wait(1000);
    scene.updateMatrixWorld();
    const target = new THREE.Vector3(0, 0, -0.01).applyMatrix4(surfMesh.matrixWorld),
      tip = new THREE.Vector3();
    for (let k = 0; k < 6; k++) {
      getTip(ctrls.right, tip);
      const hp = d.hands.right.position;
      hp.x += target.x - tip.x;
      hp.y += target.y - tip.y;
      hp.z += target.z - tip.z;
      await wait(120);
    }
    for (let k = 0; k < 8; k++) {
      d.hands.right.position.x += 0.01;
      await wait(60);
    }
    const painted = stroke.active || surf.undo.length > 0 || !!(surf.pend && surf.pend.sb);
    await renderer.xr.getSession().end();
    await wait(500);
    return { controllers, painted, left: !renderer.xr.isPresenting };
  });
  assert.deepEqual(r.controllers, ['left', 'right']);
  assert.ok(r.painted);
  assert.ok(r.left);
});

test('mixed reality hides the world and brings it back', async (t) => {
  const app = await openApp(t, { xr: true });
  const r = await app.page.evaluate(async () => {
    await startXR('immersive-ar');
    await wait(1200);
    const hidden = !roomGroup.visible;
    gotoRoom('beach');
    await wait(300);
    const stillHidden = !roomGroup.visible;
    await renderer.xr.getSession().end();
    await wait(800);
    return { hidden, stillHidden, back: roomGroup.visible };
  });
  assert.deepEqual(r, { hidden: true, stillHidden: true, back: true });
});

test('automatic quality steps down when frames are late and recovers', async (t) => {
  const app = await openApp(t, { xr: true });
  const r = await app.page.evaluate(async () => {
    S.set.foveation = 0;
    await startXR('immersive-vr');
    await wait(500);
    const until = async (level) => {
      for (let t = 0; t < 300 && PERF.level !== level; t++) await wait(100);
      return PERF.level;
    };
    window.perfTarget = () => 0.1; // every frame counts as late
    const slow = await until(2);
    window.perfTarget = () => 1000; // every frame fits
    PERF.backoff = 500;
    const fast = await until(0);
    const fov = renderer.xr.getFoveation();
    await renderer.xr.getSession().end();
    return { slow, fast, fov };
  });
  assert.deepEqual(r, { slow: 2, fast: 0, fov: 0 });
});

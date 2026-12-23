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
    const reach = async (level) => {
      await until(() => PERF.level === level, 30000);
      return PERF.level;
    };
    window.perfTarget = () => 0.1; // every frame counts as late
    const slow = await reach(2);
    window.perfTarget = () => 1000; // every frame fits
    PERF.backoff = 500;
    const fast = await reach(0);
    const fov = renderer.xr.getFoveation();
    await renderer.xr.getSession().end();
    return { slow, fast, fov };
  });
  assert.deepEqual(r, { slow: 2, fast: 0, fov: 0 });
});

test('comfort: seated mode lifts you, smooth turning turns and darkens the edges', async (t) => {
  const app = await openApp(t, { xr: true });
  const r = await app.page.evaluate(async () => {
    const d = window.__xr;
    d.position.y = 1.1; // sitting
    S.set.seated = true;
    await startXR('immersive-vr');
    await until(() => SEAT.lift > 0);
    await wait(300);
    const eyes = () => camera.getWorldPosition(new THREE.Vector3()).y;
    const lifted = eyes(),
      lift = SEAT.lift;
    d.position.y = 1.0; // a lower chair
    await wait(300);
    seatMeasure();
    await wait(300);
    const again = eyes();
    S.set.seated = false;
    seatMeasure();
    await wait(300);
    const normal = eyes();

    S.set.smoothTurn = true;
    const from = rig.rotation.y;
    const stick = d.controllers.right;
    stick.updateAxes('thumbstick', 1, 0);
    await wait(800);
    const dark = await until(() => vignette.visible);
    stick.updateAxes('thumbstick', 0, 0);
    await until(() => !vignette.visible);
    const out = {
      lifted,
      lift,
      again,
      normal,
      turned: rig.rotation.y !== from,
      dark,
      clear: !vignette.visible,
    };
    await renderer.xr.getSession().end();
    return out;
  });
  assert.ok(Math.abs(r.lifted - 1.6) < 0.02, 'eyes at ' + r.lifted);
  assert.ok(Math.abs(r.lift - 0.5) < 0.02);
  assert.ok(Math.abs(r.again - 1.6) < 0.02, 'measured again: ' + r.again);
  assert.ok(Math.abs(r.normal - 1.0) < 0.02);
  assert.ok(r.turned && r.dark && r.clear);
});

test('lasso and the tour card work with the controller laser, and pressing harder buzzes more', async (t) => {
  const app = await openApp(t, { xr: true });
  const r = await app.page.evaluate(async () => {
    const d = window.__xr;
    await startXR('immersive-vr');
    await wait(1200);
    const c = d.controllers.right;
    c.position.set(0.1, 1.3, -0.05);
    const aim = async (target) => {
      const m = new THREE.Matrix4().lookAt(new THREE.Vector3().copy(c.position), target, UP),
        q = new THREE.Quaternion().setFromRotationMatrix(m);
      c.quaternion.set(q.x, q.y, q.z, q.w);
      await wait(60);
    };
    const on = (u, v) => surfMesh.localToWorld(new THREE.Vector3((u - 0.5) * surf.w, (v - 0.5) * surf.h, 0));
    const trig = async (v) => {
      c.updateButtonValue('trigger', v);
      await wait(120);
    };
    // the tour's Next button
    const next = tourButtons[1];
    await aim(
      tourMesh.localToWorld(
        new THREE.Vector3(
          ((next.x + 50) / 1024 - 0.5) * 0.32,
          ((0.5 - (next.y + 20) / 232) * 0.32 * 232) / 1024,
          0,
        ),
      ),
    );
    await trig(1);
    await trig(0);
    const step = TOUR.step;
    tourEnd();
    panelMesh.visible = false;

    setBrush('lasso');
    await aim(on(0.3, 0.3));
    await trig(1);
    for (const [u, v] of [
      [0.6, 0.3],
      [0.6, 0.6],
      [0.3, 0.6],
    ])
      await aim(on(u, v));
    await trig(0);
    const selected = !!activePiece(),
      x0 = SEL.piece?.x;
    await aim(on(0.45, 0.45));
    await trig(1);
    await aim(on(0.6, 0.45));
    await trig(0);
    const moved = ((SEL.piece?.x - x0) / surf.pxW).toFixed(2);

    // vibration: record what the brush sends
    const buzz = [];
    window.pulse = (_, a) => buzz.push(a);
    Math.random = () => 0.5;
    setBrush('round');
    const press = (pressure) => {
      buzz.length = 0;
      brushTouch(null, { u: 0.1, v: 0.5, pressure });
      brushFeel(null, { u: 0.11, v: 0.5, pressure }, 1 / 60);
      return buzz.slice();
    };
    const soft = press(0.2),
      hard = press(1);
    await renderer.xr.getSession().end();
    return { step, selected, moved, soft, hard };
  });
  assert.equal(r.step, 1);
  assert.ok(r.selected);
  assert.equal(r.moved, '0.15');
  assert.ok(r.hard[0] > r.soft[0] * 1.5 && r.hard[1] > r.soft[1] * 2, JSON.stringify(r));
});

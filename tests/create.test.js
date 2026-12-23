'use strict';
// create.test.js — Lasso, text, color picker, painted clay, 3D export and the welcome tour.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openApp } = require('./helpers');

const isRed = ([r, g, b]) => r > 150 && g < 110 && b < 110;
const isPaper = ([r, g, b]) => r > 225 && g > 220 && b > 210;
// Paints a red spot at (0.3, 0.6) and draws a lasso ring around it.
const lassoRedSpot = () => {
  S.color = '#d02020';
  S.sizeM = 0.08;
  setBrush('round');
  dab(0.3, 0.6);
  setBrush('lasso');
  for (let i = 0; i <= 40; i++) {
    const a = (i / 40) * Math.PI * 2;
    paintAt({ u: 0.3 + Math.cos(a) * 0.12, v: 0.62 + Math.sin(a) * 0.18 }, 1 / 60);
  }
  endStroke();
};
const drag = (u0, v0, u1, v1) => {
  for (let i = 0; i <= 10; i++)
    paintAt({ u: u0 + ((u1 - u0) * i) / 10, v: v0 + ((v1 - v0) * i) / 10 }, 1 / 60);
  endStroke();
};
const addHelpers = (page) =>
  page.evaluate(`window.lassoRedSpot=${lassoRedSpot.toString()};window.drag=${drag.toString()};`);

test('lasso moves, resizes, copies and deletes a part, and undo puts it back', async (t) => {
  const { page } = await openApp(t);
  await addHelpers(page);
  const r = await page.evaluate(() => {
    const at = (u, v) => pixel(surf.ctx, u, v);
    lassoRedSpot();
    const before = surf.ctx.getImageData(0, 0, surf.pxW, surf.pxH).data;
    drag(0.3, 0.62, 0.7, 0.62);
    const moved = { from: at(0.3, 0.62), to: at(0.7, 0.62) };
    const edge = at(0.7, 0.62 + 0.12); // outside the spot, until it gets bigger
    scalePiece(2);
    const bigger = at(0.7, 0.62 + 0.12);
    undo();
    const after = surf.ctx.getImageData(0, 0, surf.pxW, surf.pxH).data;
    const undone = before.every((v, i) => v === after[i]);
    selectTick();
    const letGo = !SEL.piece;

    lassoRedSpot();
    duplicatePiece();
    drag(0.33, 0.6, 0.7, 0.3);
    const copy = { from: at(0.3, 0.62), to: at(0.67, 0.32) };
    deletePiece();
    const deleted = { from: at(0.3, 0.62), to: at(0.67, 0.32) };
    return { moved, edge, bigger, undone, letGo, copy, deleted };
  });
  assert.ok(isPaper(r.moved.from), 'the old place shows clean paper');
  assert.ok(isRed(r.moved.to));
  assert.ok(isPaper(r.edge) && isRed(r.bigger), 'twice the size covers more');
  assert.ok(r.undone, 'one undo restores every pixel');
  assert.ok(r.letGo);
  assert.ok(isRed(r.copy.from) && isRed(r.copy.to), 'copying keeps the original');
  assert.ok(isRed(r.deleted.from) && isPaper(r.deleted.to));
});

test('moving a part over other paint does not bring a patch of paper along', async (t) => {
  const { page } = await openApp(t);
  await addHelpers(page);
  const r = await page.evaluate(() => {
    S.color = '#1a3cc0';
    S.sizeM = 0.5;
    setBrush('round');
    dab(0.75, 0.6, 20);
    lassoRedSpot();
    drag(0.3, 0.62, 0.75, 0.62);
    return { spot: pixel(surf.ctx, 0.75, 0.62), inRing: pixel(surf.ctx, 0.84, 0.64) };
  });
  assert.ok(isRed(r.spot));
  assert.ok(r.inRing[2] > 130 && r.inRing[0] < 120, 'still blue: ' + r.inRing);
});

test('lasso on an upper layer leaves the layer below alone', async (t) => {
  const { page } = await openApp(t);
  await addHelpers(page);
  const r = await page.evaluate(() => {
    const L0 = surf.L0.ctx.getImageData(0, 0, surf.pxW, surf.pxH).data;
    setLayer(1);
    lassoRedSpot();
    drag(0.3, 0.62, 0.7, 0.62);
    const now = surf.L0.ctx.getImageData(0, 0, surf.pxW, surf.pxH).data;
    const hole = pixel(surf.ctx, 0.3, 0.62)[3],
      spot = pixel(surf.ctx, 0.7, 0.62);
    // switching layers lets go, so a later edit can't land on the wrong layer
    setLayer(0);
    return { same: L0.every((v, i) => v === now[i]), hole, spot, stuck: scalePiece(2) };
  });
  assert.ok(r.same);
  assert.equal(r.hole, 0);
  assert.ok(isRed(r.spot));
  assert.equal(r.stuck, false);
});

test('text is typed on the menu, placed, and updates while selected', async (t) => {
  const { page } = await openApp(t);
  const r = await page.evaluate(() => {
    tourEnd();
    S.tab = 'create';
    drawPanel();
    const press = (id) => {
      const b = P.regions.find((x) => x.id === id);
      panelPress(b.x + b.w / 2, b.y + b.h / 2);
      drawPanel();
    };
    for (const k of ['m', 'a', 'x']) press('k_' + k);
    const typed = TEXT.str;
    setColor('#d02020');
    TEXT.size = 0.2;
    press('text');
    paintAt({ u: 0.5, v: 0.5 }, 1 / 60);
    endStroke();
    const ink = () => {
      const d = surf.ctx.getImageData(0, 0, surf.pxW, surf.pxH).data;
      let red = 0,
        blue = 0;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i] > 150 && d[i + 1] < 90 && d[i + 2] < 90) red++;
        if (d[i + 2] > 150 && d[i] < 90) blue++;
      }
      return { red, blue };
    };
    const first = ink();
    setColor('#2030d0');
    selectTick();
    const second = ink();
    undo();
    return { typed, first, second, undone: ink() };
  });
  assert.equal(r.typed, 'Max');
  assert.ok(r.first.red > 1000);
  assert.ok(r.second.blue > 1000 && r.second.red === 0);
  assert.deepEqual(r.undone, { red: 0, blue: 0 });
});

test('typing on a real keyboard fills the text box instead of firing shortcuts', async (t) => {
  const { page } = await openApp(t);
  await page.evaluate(() => {
    S.tab = 'create';
    setBrush('text');
    TEXT.typing = true;
  });
  await page.keyboard.type('fp 1');
  await page.keyboard.press('Enter');
  const r = await page.evaluate(() => ({ str: TEXT.str, brush: S.brush, typing: TEXT.typing }));
  assert.deepEqual(r, { str: 'fp 1', brush: 'text', typing: false });
});

test('color picker takes a color from the canvas and gives the brush back', async (t) => {
  const { page } = await openApp(t);
  const r = await page.evaluate(async () => {
    S.color = '#d02020';
    S.sizeM = 0.1;
    setBrush('watercolor');
    setBrush('round');
    dab(0.5, 0.5, 20);
    await wait(200);
    setBrush('ink');
    setColor('#000000');
    pickStart();
    paintAt({ u: 0.5, v: 0.52 }, 1 / 60);
    const preview = pickCard.visible;
    endStroke();
    return {
      preview,
      hidden: !pickCard.visible,
      color: hexToRgb(S.color).map((v) => v * 255),
      brush: S.brush,
    };
  });
  assert.ok(r.preview && r.hidden);
  assert.ok(isRed(r.color), 'color ' + r.color);
  assert.equal(r.brush, 'ink');
});

test('a photo can be placed on the painting and traced on a separate layer', async (t) => {
  const { page } = await openApp(t);
  const r = await page.evaluate(async () => {
    const c = mkCanvas(200, 100);
    c.getContext('2d').fillStyle = '#d02020';
    c.getContext('2d').fillRect(0, 0, 200, 100);
    await addPhoto(await canvasBlob(c, 'image/png'), true);
    placePhoto();
    const center = pixel(surf.ctx, 0.5, 0.5);
    undo();
    const undone = pixel(surf.ctx, 0.5, 0.5);
    startTracing();
    const tracing = { layer: surf.active, on: surfMat.uniforms.uLayerOp.value > 0 };
    startTracing();
    return { center, undone, tracing, off: surfMat.uniforms.uLayerOp.value === 0 };
  });
  assert.ok(isRed(r.center) && isPaper(r.undone));
  assert.deepEqual(r.tracing, { layer: 1, on: true });
  assert.ok(r.off);
});

test('clay can be painted, undone, and exported as a colored 3D file with air art', async (t) => {
  const { page } = await openApp(t);
  const r = await page.evaluate(async () => {
    setMode('sculpt');
    scene.updateMatrixWorld();
    S.sculptTool = 'paint';
    setColor('#0000ff');
    const tip = clay.mesh.getWorldPosition(new THREE.Vector3());
    tip.z += 0.14;
    const shape = clay.pos.array.slice(),
      blue = () => clay.color.array.filter((v, i) => i % 3 === 2 && v > 0.8).length;
    for (let i = 0; i < 30; i++) sculptStep(tip, 1 / 60);
    sculptEnd();
    const painted = blue(),
      sameShape = shape.every((v, i) => v === clay.pos.array[i]);
    // changing the clay underneath keeps the paint
    S.clayColor = '#efe9dd';
    clayTint();
    const kept = blue() >= painted;
    S.clayColor = '#b9673f';
    clayTint();
    const p = new THREE.Vector3(0, 1, -0.8);
    for (let i = 0; i < 20; i++) {
      p.y += 0.01;
      airAdd(p, camera);
    }
    airEnd();
    const data = await makeGLB('both');
    const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
    const file = await new GLTFLoader().parseAsync(data, '');
    const parts = [];
    file.scene.traverse((o) => o.isMesh && parts.push([o.name, !!o.geometry.attributes.color]));
    const floor = new THREE.Box3().setFromObject(file.scene).min.y;
    sculptUndo();
    airClear();
    clay.mesh.removeFromParent();
    clay.mesh = null;
    return { painted, sameShape, kept, parts, floor, undone: blue(), nothing: await makeGLB('both') };
  });
  assert.ok(r.painted > 50 && r.sameShape && r.kept);
  assert.deepEqual(r.parts.sort(), [
    ['Ribbons', true],
    ['Sculpture', true],
  ]);
  assert.ok(Math.abs(r.floor) < 1e-4);
  assert.equal(r.undone, 0);
  assert.equal(r.nothing, null);
});

test('the welcome tour follows along, and shows up only once', async (t) => {
  const app = await openApp(t);
  const clickTour = (id) => {
    drawPanel();
    const b = P.regions.find((x) => x.id === id);
    panelPress(b.x + 5, b.y + 5);
  };
  await app.page.evaluate(`window.clickTour=${clickTour.toString()}`);
  const r = await app.page.evaluate(async () => {
    const start = TOUR.step;
    clickTour('tour_next');
    const stepIs = async (n) => {
      for (let i = 0; i < 100 && TOUR.step !== n; i++) await wait(100);
      return TOUR.step;
    };
    const steps = [start, TOUR.step];
    setBrush('round');
    dab(0.5, 0.5);
    steps.push(await stepIs(2));
    setColor('#d02020');
    steps.push(await stepIs(3));
    setBrush('ink');
    steps.push(await stepIs(4));
    undo();
    steps.push(await stepIs(5));
    clickTour('tour_next');
    return { steps, over: TOUR.step === -1 && !tourMesh.visible };
  });
  assert.deepEqual(r.steps, [0, 1, 2, 3, 4, 5]);
  assert.ok(r.over);
  await app.reload();
  assert.equal(await app.page.evaluate(() => TOUR.step), -1);
});

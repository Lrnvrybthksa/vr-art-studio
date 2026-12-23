'use strict';
// painting.test.js — Painting, undo, layers, mirror, saving and autosave.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openApp } = require('./helpers');

const isRed = ([r, g, b, a]) => r > 150 && g < 90 && b < 90 && a > 200;

test('paint, undo and redo', async (t) => {
  const app = await openApp(t);
  const r = await app.page.evaluate(() => {
    setBrush('round');
    setColor('#d1271f');
    const before = pixel(surf.ctx, 0.5, 0.52);
    dab(0.5, 0.5);
    const painted = pixel(surf.ctx, 0.5, 0.52);
    undo();
    const undone = pixel(surf.ctx, 0.5, 0.52);
    redo();
    return { before, painted, undone, redone: pixel(surf.ctx, 0.5, 0.52) };
  });
  assert.ok(isRed(r.painted), 'paint should be red, got ' + r.painted);
  assert.deepEqual(r.undone, r.before);
  assert.deepEqual(r.redone, r.painted);
});

test('undo goes back exactly through 30 steps, including squeezed ones', async (t) => {
  const app = await openApp(t);
  const r = await app.page.evaluate(async () => {
    setBrush('round');
    const sum = () => {
      const d = surf.ctx.getImageData(0, 0, surf.pxW, surf.pxH).data;
      let h = 0;
      for (let i = 0; i < d.length; i += 7) h = (h * 31 + d[i]) | 0;
      return h;
    };
    const blank = sum();
    for (let k = 0; k < 30; k++) {
      setColor(hsvToHex(k / 30, 0.8, 0.8));
      dab(0.1 + k * 0.025, 0.2 + (k % 5) * 0.05, 50);
    }
    const full = sum();
    commitUndo();
    await wait(2500);
    const squeezed = surf.undo.filter((e) => e.blob).length;
    for (let k = 0; k < 30; k++) undo();
    for (let t = 0; t < 100 && surf.undo.length; t++) await wait(100);
    const back = sum();
    for (let k = 0; k < 30; k++) redo();
    return { squeezed, backToBlank: back === blank, forwardAgain: sum() === full };
  });
  assert.ok(r.squeezed > 10, 'older steps should be squeezed');
  assert.ok(r.backToBlank);
  assert.ok(r.forwardAgain);
});

test('layers keep paint apart, and merging keeps undo working', async (t) => {
  const app = await openApp(t);
  const r = await app.page.evaluate(() => {
    setBrush('round');
    setColor('#d1271f');
    setLayer(1);
    dab(0.3, 0.3);
    const top = pixel(surf.layers[1].ctx, 0.3, 0.32),
      base = pixel(surf.layers[0].ctx, 0.3, 0.32);
    mergeDown();
    return { top, base, merged: pixel(surf.layers[0].ctx, 0.3, 0.32), undoBytes: surf.undoBytes };
  });
  assert.ok(isRed(r.top) && !isRed(r.base) && isRed(r.merged));
  assert.equal(r.undoBytes, 0);
});

test('mirror painting fills all four corners', async (t) => {
  const app = await openApp(t);
  const colors = await app.page.evaluate(() => {
    setBrush('round');
    setColor('#d1271f');
    S.psym = 'xy';
    dab(0.2, 0.3);
    return [
      [0.2, 0.32],
      [0.8, 0.32],
      [0.2, 0.68],
      [0.8, 0.68],
    ].map(([u, v]) => pixel(surf.ctx, u, v));
  });
  assert.ok(colors.every(isRed), JSON.stringify(colors));
});

test('autosave brings back every layer after a reload', async (t) => {
  const app = await openApp(t);
  await app.page.evaluate(async () => {
    setBrush('round');
    setColor('#d1271f');
    dab(0.2, 0.3);
    setLayer(1);
    dab(0.6, 0.3);
    surf.layers[1].opacity = 0.5;
    await wait(100);
    await autosaveNow();
  });
  await app.reload();
  const r = await app.page.evaluate(() => ({
    base: pixel(surf.layers[0].ctx, 0.2, 0.32),
    top: pixel(surf.layers[1].ctx, 0.6, 0.32),
    opacity: surf.layers[1].opacity,
    active: surf.active,
  }));
  assert.ok(isRed(r.base) && isRed(r.top));
  assert.equal(r.opacity, 0.5);
  assert.equal(r.active, 1);
});

test('a saved piece hangs in the gallery and is freed again', async (t) => {
  const app = await openApp(t);
  const r = await app.page.evaluate(async () => {
    await savePiece('new');
    if (!library[0].star) await toggleStar(library[0]);
    gotoRoom('gallery');
    for (let t = 0; t < 40 && !galTex.size; t++) await wait(100);
    const hung = galTex.size;
    gotoRoom('studio');
    return { hung, left: galTex.size };
  });
  assert.deepEqual(r, { hung: 1, left: 0 });
});

'use strict';
// city.test.js — The "Paint the City" mini-game: walls keep their art, and your own canvas is never lost.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openApp } = require('./helpers');

const helpers = () => {
  window.wallById = (id) => WALLS.find((w) => w.id === id);
  window.visit = async (id) => {
    visitWall(wallById(id));
    await until(() => CITY.wall === wallById(id) && !CITY.next, 20000);
  };
  window.red = (ctx, u, v) => {
    const p = pixel(ctx, u, v);
    return p[0] > 150 && p[1] < 100;
  };
  // walls get blue paint: bricks are red already
  window.blue = (ctx, u, v) => {
    const p = pixel(ctx, u, v);
    return p[2] > 150 && p[0] < 100;
  };
  window.brush = (tool, color, size = 0.3) => {
    setBrush(tool);
    setColor(color);
    S.sizeM = size;
  };
};

test('your own canvas is set aside, walls keep their art, also after a reload', async (t) => {
  const { page, reload } = await openApp(t);
  await page.evaluate(helpers);
  const r = await page.evaluate(async () => {
    tourEnd();
    const out = {};
    brush('round', '#d02020', 0.1);
    dab(0.5, 0.5, 20);
    surf.layers.push(makeLayer());
    surf.active = 1;
    surf.canvas = surf.layers[1].canvas;
    surf.ctx = surf.layers[1].ctx;
    resetHistory();
    dab(0.2, 0.2, 10);
    S.frame = 'gold';
    gotoRoom('city');
    await wait(200);
    out.easelStays = S.canvasKey === 'medium' && !CITY.wall && red(surf.layers[0].ctx, 0.5, 0.53);
    await visit('shop');
    out.onWall =
      S.canvasKey === 'mural' && surf.key === 'mural' && Math.abs(surfaceRoot.position.z + 9) < 0.01;
    out.clean = !blue(surf.ctx, 0.5, 0.53);
    brush('round', '#2040d0');
    dab(0.5, 0.5, 20);
    await visit('cafe');
    out.cafeClean = S.canvasKey === 'huge' && !blue(surf.ctx, 0.5, 0.53);
    out.picture = !!CITY.pics.shop && CITY.meshes.shop.idle.visible && !CITY.meshes.cafe.idle.visible;
    await visit('shop');
    out.shopKept = blue(surf.ctx, 0.5, 0.53);
    gotoRoom('studio');
    await until(() => !CITY.wall, 20000);
    out.back =
      S.canvasKey === 'medium' &&
      S.frame === 'gold' &&
      surf.layers.length === 2 &&
      red(surf.layers[0].ctx, 0.5, 0.53) &&
      red(surf.layers[1].ctx, 0.2, 0.22);
    await saveQueue;
    return out;
  });
  for (const k in r) assert.ok(r[k], k + ' ' + JSON.stringify(r));
  await reload();
  await page.evaluate(helpers);
  const after = await page.evaluate(async () => {
    await until(() => AUTO.ready);
    const own = S.canvasKey === 'medium' && red(surf.layers[0].ctx, 0.5, 0.53);
    gotoRoom('city');
    await visit('shop');
    const wall = blue(surf.ctx, 0.5, 0.53);
    // closing the app while standing at a wall must not replace your own canvas either
    brush('round', '#2040d0');
    dab(0.3, 0.7, 20);
    await until(() => surf.strip == null && !surf.full);
    await autosaveNow();
    return { own, wall };
  });
  assert.ok(after.own && after.wall, JSON.stringify(after));
  await reload();
  await page.evaluate(helpers);
  const last = await page.evaluate(async () => {
    await until(() => AUTO.ready);
    const own = S.canvasKey === 'medium' && red(surf.layers[0].ctx, 0.5, 0.53);
    gotoRoom('city');
    await visit('shop');
    return { own, first: blue(surf.ctx, 0.5, 0.53), second: blue(surf.ctx, 0.3, 0.73) };
  });
  assert.ok(last.own && last.first && last.second, JSON.stringify(last));
});

test('walking up opens a wall; another canvas or world in between is safe', async (t) => {
  const { page } = await openApp(t);
  await page.evaluate(helpers);
  const r = await page.evaluate(async () => {
    tourEnd();
    const out = {};
    gotoRoom('city');
    await wait(200);
    out.far = !CITY.wall && !CITY.next;
    rig.position.set(6, 0, 7);
    await until(() => CITY.wall === wallById('stop'), 20000);
    out.walked = S.canvasKey === 'huge';
    brush('spray', '#d02020');
    dab(0.5, 0.5, 30);
    const c = pixel(surf.ctx, 0.5, 0.55).join();
    // "Bring canvas here" and raising it leave the wall in its place
    bringHere();
    nudge(0, 0.5);
    out.fixed = surfaceRoot.position.x === 6 && surfaceRoot.position.y === wallHeight(wallById('stop'));
    // opening a canvas from the menu saves the wall first
    setup({ size: 'small', surface: 'paper' });
    out.own = !CITY.wall && S.canvasKey === 'small' && surf.key === 'small';
    await wait(300);
    out.stays = !CITY.wall;
    await visit('stop');
    out.kept = pixel(surf.ctx, 0.5, 0.55).join() === c;
    // leaving while a big wall is still being prepared
    visitWall(wallById('court'));
    gotoRoom('studio');
    await until(() => !CITY.wall, 20000);
    await wait(500);
    out.left = !CITY.wall && !CITY.next && S.canvasKey === 'small';
    return out;
  });
  for (const k in r) assert.ok(r[k], k + ' ' + JSON.stringify(r));
});

test('finishing walls: needs paint, brings color, and gives a star only for the challenge', async (t) => {
  const { page } = await openApp(t);
  await page.evaluate(helpers);
  const r = await page.evaluate(async () => {
    tourEnd();
    const out = {},
      fill = () => {
        for (let y = 0; y < 5; y++) dab(0.1 + y * 0.2, 0.3, 80);
      };
    gotoRoom('city');
    S.tab = 'city';
    await visit('stop');
    finishWall();
    out.needsPaint = !wallProgress(CITY.wall).done;
    brush('spray', '#d02020', 0.4);
    fill();
    finishWall();
    out.star = wallProgress(CITY.wall).done && wallProgress(CITY.wall).star && cityDone() === 1;
    out.stillThere = CITY.wall === wallById('stop') && !CITY.meshes.stop.idle.visible;
    await visit('cafe');
    brush('round', '#2040d0', 0.4);
    fill();
    wallProgress(CITY.wall).time = 301;
    finishWall();
    out.noStar = wallProgress(CITY.wall).done && !wallProgress(CITY.wall).star;
    // start over: asks first, then gives a clean wall and another try at the star
    restartWall();
    out.asks = wallCovered() > 0.08;
    restartWall();
    out.clean = wallCovered() < 0.01 && wallProgress(CITY.wall).time === 0 && CITY.wall === wallById('cafe');
    fill();
    finishWall();
    out.secondTry = wallProgress(CITY.wall).star;
    // challenge rules
    const p = (o) => ({ colors: [], tools: [], time: 0, ...o });
    out.rules =
      !wallById('shop').star(p({ colors: ['a', 'b', 'c', 'd'] })) &&
      wallById('alley').star(p({ tools: ['ink', 'flat', 'spray'] })) &&
      !wallById('alley').star(p({ tools: ['ink', 'eraser', 'spray'] })) &&
      !wallById('stop').star(p({ tools: ['spray', 'round'] })) &&
      wallById('stop').star(p({ tools: ['spray', 'eraser'] })) &&
      !wallById('court').star(p(), 0.4);
    drawPanel();
    out.menu = !!P.regions.find((q) => q.id === 'city_fin');
    return out;
  });
  for (const k in r) assert.ok(r[k], k + ' ' + JSON.stringify(r));
});

test('the Night District opens after the first five walls and unlocks stencils', async (t) => {
  const { page } = await openApp(t);
  await page.evaluate(helpers);
  const r = await page.evaluate(async () => {
    tourEnd();
    const out = {};
    setBrush('round');
    setColor('#2040d0');
    S.sizeM = 0.1;
    dab(0.5, 0.5, 20);
    gotoRoom('city');
    await wait(200);
    await goHood(1);
    out.locked = CITY.hood === 0;
    for (const w of hoodWalls(0)) wallProgress(w).done = true;
    await visit('shop');
    await goHood(1);
    out.opened = CITY.hood === 1 && !CITY.wall && S.room === 'city';
    out.ownCanvas = S.canvasKey === 'medium' && blue(surf.ctx, 0.5, 0.53);
    out.newWalls = Object.keys(CITY.meshes).join() === 'diner,under,records,arcade,cinema';
    visitWall(wallById('shop')); // a wall of the other neighborhood
    out.otherHood = !CITY.next;
    await visit('cinema');
    out.stencilLocked = stencilLocked('cinema');
    brush('spray', '#d02020', 0.4);
    for (let y = 0; y < 5; y++) dab(0.1 + y * 0.2, 0.3, 80);
    finishWall();
    out.finished = wallProgress(CITY.wall).star && cityDone() === 1 && !stencilLocked('cinema');
    // stencils count for the Underpass, but not as a color or a painting tool
    const p = wallProgress(CITY.wall);
    setBrush('stencil');
    dab(0.5, 0.5, 1);
    dab(0.6, 0.5, 1);
    out.stencils = p.uses.stencil === 2 && p.colors.length === 1 && paints(p).join() === 'spray';
    for (const [k] of STENCILS) if (!(stencilPath(k) instanceof Path2D)) out.shapes = false;
    await goHood(0);
    out.back = CITY.hood === 0 && !CITY.wall && !!CITY.meshes.shop;
    return out;
  });
  for (const k in r) assert.ok(r[k], k + ' ' + JSON.stringify(r));
});

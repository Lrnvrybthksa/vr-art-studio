'use strict';
// transfer.test.js — From painting to real wall: the mockup, the paint list and the grid.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openApp } = require('./helpers');

const helpers = () => {
  tourEnd();
  // half the canvas red, a quarter blue, the last quarter stays empty
  window.twoColors = () => {
    S.canvasKey = 'medium';
    createSurface();
    surf.ctx.fillStyle = '#d1271f';
    surf.ctx.fillRect(0, 0, surf.pxW / 2, surf.pxH);
    surf.ctx.fillStyle = '#23379a';
    surf.ctx.fillRect(surf.pxW / 2, 0, surf.pxW / 4, surf.pxH);
    surf.full = true;
    uploadSurface();
  };
  window.wallPhoto = async (w, h, color) => {
    const c = mkCanvas(w, h),
      x = c.getContext('2d');
    x.fillStyle = color;
    x.fillRect(0, 0, w, h);
    await loadWallPhoto(await canvasBlob(c));
  };
  window.show = (tab, view) => {
    S.tab = tab;
    if (view) PLAN.view = view;
    drawPanel();
  };
  window.region = (id) => P.regions.find((r) => r.id === id);
};

test('mockup: the painting lands between the corners, bent the right way', async (t) => {
  const { page } = await openApp(t);
  await page.evaluate(helpers);
  const r = await page.evaluate(async () => {
    const out = {};
    // corners → unit square, checked at the corners and at the crossing of the diagonals
    const q = [
        [100, 50],
        [500, 120],
        [480, 400],
        [90, 300],
      ],
      m = cornersToUnit(q),
      at = (x, y) => {
        const k = m[6] * x + m[7] * y + m[8];
        return [(m[0] * x + m[1] * y + m[2]) / k, (m[3] * x + m[4] * y + m[5]) / k];
      },
      near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-6;
    out.corners =
      near(at(...q[0]), [0, 0]) &&
      near(at(...q[1]), [1, 0]) &&
      near(at(...q[2]), [1, 1]) &&
      near(at(...q[3]), [0, 1]);
    const [a, b, c, d] = q,
      s =
        ((d[0] - b[0]) * (a[1] - b[1]) - (d[1] - b[1]) * (a[0] - b[0])) /
        ((d[1] - b[1]) * (c[0] - a[0]) - (d[0] - b[0]) * (c[1] - a[1]));
    out.middle = near(at(a[0] + s * (c[0] - a[0]), a[1] + s * (c[1] - a[1])), [0.5, 0.5]);

    twoColors();
    S.ref = 'none';
    await wallPhoto(800, 600, '#c0c0c0');
    out.noBoard = S.ref === 'none';
    const p = mockPhoto(),
      px = (c, x, y) => [...c.getContext('2d').getImageData(x, y, 1, 1).data.slice(0, 3)],
      close = (u, v) => u.every((k, i) => Math.abs(k - v[i]) < 14);
    MOCK.corners[p.id] = [
      [0.25, 0.25],
      [0.75, 0.25],
      [0.75, 0.75],
      [0.25, 0.75],
    ];
    const pic = mockupPicture(2048);
    out.paint = close(px(pic, 300, 300), [209, 39, 31]) && close(px(pic, 450, 300), [35, 55, 154]);
    out.wallShows = close(px(pic, 560, 300), [192, 192, 192]);
    out.outside = close(px(pic, 190, 300), [192, 192, 192]) && close(px(pic, 610, 300), [192, 192, 192]);
    MOCK.through = false;
    out.whole = !close(px(mockupPicture(2048), 560, 300), [192, 192, 192]);
    MOCK.through = true;
    // dragging in the menu moves the nearest corner, and only that one
    show('plan', 'mock');
    const g = region('mock_drag');
    panelPress(g.x + g.w * 0.74, g.y + g.h * 0.26);
    panelDrag(g.x + g.w * 0.9, g.y + g.h * 0.1);
    drawPanel();
    panelDrag(g.x + g.w * 0.3, g.y + g.h * 0.9);
    out.crossed = !cornersFine(mockCorners(p)) && mockupPicture(500) === null;
    drawPanel();
    panelDrag(g.x + g.w * 0.9, g.y + g.h * 0.1);
    panelRelease();
    const k = mockCorners(p);
    out.drag =
      Math.abs(k[1][0] - 0.9) < 0.01 &&
      Math.abs(k[1][1] - 0.1) < 0.01 &&
      k[0][0] === 0.25 &&
      k[2][1] === 0.75;
    // the proposal uses it, unless switched off
    const one = drawProposal().toDataURL();
    MOCK.use = false;
    out.proposal = one !== drawProposal().toDataURL();
    return out;
  });
  for (const k in r) assert.ok(r[k], k + ' ' + JSON.stringify(r));
});

test('paint list finds the colors and buys enough of each', async (t) => {
  const { page } = await openApp(t);
  await page.evaluate(helpers);
  const r = await page.evaluate(() => {
    S.canvasKey = 'medium';
    createSurface();
    const empty = readPaints().colors.length;
    twoColors();
    Object.assign(PLAN, { w: 40, h: 25, wall: 'brick', paint: 'both', list: readPaints(), useList: false });
    const a = paintAmounts(),
      off = planBudget();
    PLAN.useList = true;
    const on = planBudget();
    show('plan', 'paints');
    drawPaintList();
    return { empty, list: PLAN.list, a, off, on, use: !!region('pt_use') };
  });
  assert.equal(r.empty, 0);
  assert.deepEqual(
    r.list.colors.map((c) => c.name),
    ['Cadmium Red', 'Ultramarine Blue'],
  );
  assert.ok(
    Math.abs(r.list.covered - 0.75) < 0.02 && Math.abs(r.list.colors[0].share - 2 / 3) < 0.02,
    JSON.stringify(r.list),
  );
  // red: 500 sq ft, half with brushes: 500 × 2 × ½ / 250 × 1.1 = 2.2 → 2.25 gallons; cans: 250 / 15 × 1.1 = 18.3 → 19
  assert.ok(
    Math.abs(r.a.rows[0].gal - 2.25) <= 0.25 && Math.abs(r.a.rows[0].cans - 19) <= 1,
    JSON.stringify(r.a),
  );
  assert.equal(
    r.a.rows[0].cost,
    Math.floor(r.a.rows[0].gal) * 60 + (r.a.rows[0].gal % 1) * 4 * 20 + r.a.rows[0].cans * 9,
  );
  assert.equal(r.on.paint, r.a.paint);
  assert.ok(r.on.supplies !== r.off.supplies && r.use);
});

test('grid: right number of squares, tapping one opens it', async (t) => {
  const { page } = await openApp(t);
  await page.evaluate(helpers);
  const r = await page.evaluate(() => {
    const out = {};
    twoColors();
    Object.assign(PLAN, { w: 16, h: 9, metric: false });
    GRID.size = 1;
    out.feet = gridCount().join() === '8,5';
    PLAN.metric = true;
    GRID.size = 2;
    out.meters = gridCount().join() === '5,3';
    PLAN.metric = false;
    GRID.size = 1;
    out.names = [0, 25, 26, 27, 52].map(colName).join() === 'A,Z,AA,AB,BA';
    show('plan', 'grid');
    const g = region('gd_map');
    panelPress(g.x + g.w * (5 / 16), g.y + g.h * (3 / 9));
    panelRelease();
    out.tap = GRID.cell?.join() === '2,1';
    drawPanel();
    const next = region('gd_1');
    panelPress(next.x + 5, next.y + 5);
    out.next = GRID.cell.join() === '3,1';
    const page = drawGridPage();
    out.page = page.width === 1754;
    Object.assign(PLAN, { w: 100, h: 60 });
    GRID.size = 0;
    GRID.cell = null;
    drawPanel();
    out.big = gridCount().join() === '100,60';
    return out;
  });
  for (const k in r) assert.ok(r[k], k + ' ' + JSON.stringify(r));
});

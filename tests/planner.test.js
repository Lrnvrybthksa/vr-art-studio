'use strict';
// planner.test.js — The mural planner: the math, the dates, the menu pages and the proposal.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openApp } = require('./helpers');

test('budget math matches a calculation by hand', async (t) => {
  const { page } = await openApp(t);
  const r = await page.evaluate(() => {
    const base = {
      ...PLAN,
      w: 20,
      h: 10,
      wall: 'brick',
      detail: 'medium',
      paint: 'both',
      rate: 50,
      extras: 200,
      reserve: 10,
    };
    const sum = (b) => b.design + b.labor + b.supplies + b.accessCost + b.extras + b.reserve;
    const worst = [];
    for (const w of [3, 16, 100])
      for (const h of [2, 9, 12, 60])
        for (const wall in PLAN_WALLS)
          for (const detail in PLAN_DETAIL)
            for (const paint in PLAN_PAINT) {
              const b = planBudget({ ...base, w, h, wall, detail, paint });
              if (Math.abs(sum(b) - b.total) > 0.01 || !(b.total > 0) || b.reserve < 0 || b.days < 3)
                worst.push([w, h, wall]);
            }
    return {
      b: planBudget(base),
      low: planBudget({ ...base, h: 8 }).access,
      high: planBudget({ ...base, h: 20 }).access,
      brush: planBudget({ ...base, paint: 'brush' }).cans,
      spray: planBudget({ ...base, paint: 'spray' }).paint,
      worst,
    };
  });
  const b = r.b;
  // 200 sq ft of brick: 200 / 250 × 1.1 = 0.88 → 1 gallon of primer and of clear coat
  assert.equal(b.primer, 1);
  assert.equal(b.clear, 1);
  assert.equal(b.paint, 1); // half the wall, 2 coats: 0.88 gallon → 4 quarts
  assert.equal(b.cans, 8); // 100 sq ft / 15 × 1.1 = 7.3
  assert.equal(b.supplies, 35 + 60 + 60 + 8 * 9 + 60 + 30);
  // prep 5.5 h, painting 200 / (4 × 2^0.2) = 43.53 h, clear coat 2.33 h → 1 + 7 + 1 days with a scaffold
  assert.ok(Math.abs(b.hours - 51.36) < 0.01, String(b.hours));
  assert.equal(b.days, 9);
  assert.equal(b.accessCost, 9 * 75);
  // (12 + 51.36) h × $50 + 317 + 675 + 200 = 4360, + 10% = 4796 → rounded up
  assert.equal(b.total, 4800);
  assert.equal(b.deposit, 2400);
  assert.deepEqual([r.low, r.high, r.brush, r.spray], ['Step ladder', 'Lift rental', 0, 0]);
  assert.deepEqual(r.worst, []);
});

test('timeline, menu pages, practice and proposal', async (t) => {
  const { page, reload } = await openApp(t);
  const r = await page.evaluate(async () => {
    tourEnd();
    const out = {},
      click = (id) => {
        drawPanel();
        const q = P.regions.find((x) => x.id === id);
        if (!q) throw new Error('no button ' + id);
        panelPress(q.x + q.w / 2, q.y + q.h / 2);
        panelRelease();
        drawPanel();
      };
    const a = planTimeline({ ...PLAN, permit: true }),
      b = planTimeline({ ...PLAN, permit: false });
    out.permit = a.days - b.days === 21;
    out.chain = a.steps.every(
      (s, i) => s.len > 0 && (i ? s.from === a.steps[i - 1].from + a.steps[i - 1].len : !s.from),
    );
    S.canvasKey = 'mural';
    createSurface();
    S.tab = 'learn';
    click('ls_plan');
    out.open = S.tab === 'plan';
    click('p_canvas');
    out.size = Math.abs(PLAN.w - 13.12) < 0.01 && Math.abs(PLAN.h - 8.2) < 0.01;
    for (const id of [
      'p_unit',
      'p_wall_rough',
      'p_detail_detailed',
      'p_paint_spray',
      'pv_time',
      'p_later',
      'pv_check',
    ])
      click(id);
    out.set = PLAN.metric && PLAN.wall === 'rough' && PLAN.detail === 'detailed' && PLAN.startIn === 2;
    click('pc_owner');
    click('pv_pitch');
    click('p_practice');
    out.first = practiceCard() === 0;
    PRACTICE.t = 55;
    out.last = practiceCard() === 4;
    await until(() => PRACTICE.t < 0, 15000);
    out.ends = PRACTICE.t < 0;
    let saved = null;
    const down = downloadBlob;
    downloadBlob = (blob, name) => (saved = { blob, name });
    await saveProposal();
    downloadBlob = down;
    const img = await createImageBitmap(saved.blob);
    out.proposal = img.width === 1240 && img.height === 1754 && saved.name.startsWith('mural-proposal-');
    return out;
  });
  for (const k in r) assert.ok(r[k], k + ' ' + JSON.stringify(r));
  await reload();
  const kept = await page.evaluate(() => PLAN.wall === 'rough' && PLAN.checks.owner === true);
  assert.ok(kept, 'the plan is still there after a reload');
});

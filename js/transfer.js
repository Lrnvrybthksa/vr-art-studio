'use strict';
// transfer.js — From your painting to the real wall (planner → Paints and Grid): which paints to buy and how much of
// each, and a numbered grid to copy the painting onto a wall by hand.

// ================== shopping list ==================
// Colors as the eye compares them: the distance between two of these says how different they look.
function toLab(r, g, b) {
  const lin = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)),
    f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116),
    [R, G, B] = [lin(r), lin(g), lin(b)],
    x = f((0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.9505),
    y = f(0.2126 * R + 0.7152 * G + 0.0722 * B),
    z = f((0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.089);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
const labDist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const hexLab = (hex) => toLab(...[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));
// Finds up to 8 main colors. Returns { covered: painted part 0–1, colors: [{ hex, name, share }] }, biggest first.
function readPaints() {
  composite(0, 0, surf.pxW, surf.pxH);
  const read = (c) => {
      const s = scaledCopy(c, 180);
      return s.getContext('2d').getImageData(0, 0, s.width, s.height).data;
    },
    a = read(surf.disp),
    b = read(surf.base),
    pts = [];
  for (let i = 0; i < a.length; i += 4)
    if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 45)
      pts.push({ lab: toLab(a[i], a[i + 1], a[i + 2]), rgb: [a[i], a[i + 1], a[i + 2]] });
  const covered = pts.length / (a.length / 4);
  if (covered < 0.01) return { covered: 0, colors: [] };
  // start with the average, then keep adding the color that is worst represented so far
  const mean = (list) => [0, 1, 2].map((k) => list.reduce((t, p) => t + p.lab[k], 0) / list.length);
  let centers = [mean(pts)],
    groups = [pts];
  const assign = () => {
    groups = centers.map(() => []);
    for (const p of pts) {
      let best = 0,
        d = Infinity;
      centers.forEach((c, i) => {
        const e = labDist(p.lab, c);
        if (e < d) {
          d = e;
          best = i;
        }
      });
      p.d = d;
      groups[best].push(p);
    }
    groups = groups.filter((g) => g.length);
    centers = groups.map(mean);
  };
  assign();
  while (centers.length < 8) {
    // the 98th percentile, so a few stray pixels don't become a paint
    const far = pts.slice().sort((p, q) => p.d - q.d)[Math.floor(pts.length * 0.98)];
    if (far.d < 14) break;
    centers.push(far.lab);
    for (let i = 0; i < 6; i++) assign();
  }
  // very similar ones are one paint
  for (let i = 0; i < groups.length; i++)
    for (let j = groups.length - 1; j > i; j--)
      if (labDist(mean(groups[i]), mean(groups[j])) < 11)
        groups[i] = groups[i].concat(groups.splice(j, 1)[0]);
  const big = groups.filter((g) => g.length > pts.length * 0.015),
    total = big.reduce((t, g) => t + g.length, 0),
    known = [...PALETTES.Artist, ...PALETTES.Spray],
    used = {};
  const colors = big
    .sort((g, h) => h.length - g.length)
    .map((g) => {
      const [r, gg, bb] = [0, 1, 2].map((k) => g.reduce((t, p) => t + p.rgb[k], 0) / g.length / 255),
        hex = rgbToHex(r, gg, bb),
        lab = hexLab(hex);
      let name = known.reduce((m, k) => (labDist(hexLab(k[1]), lab) < labDist(hexLab(m[1]), lab) ? k : m))[0];
      used[name] = (used[name] || 0) + 1;
      if (used[name] > 1) name += ' ' + used[name];
      return { hex, name, share: g.length / total };
    });
  return { covered, colors };
}
// How much of each color to buy for the wall in the plan. Paint comes in quarts and gallons.
function paintAmounts(p = PLAN, list = PLAN.list) {
  const M = PLAN_PRICES,
    cansPart = PLAN_PAINT[p.paint][1],
    cover = PLAN_WALLS[p.wall][1],
    rows = list.colors.map((c) => {
      const area = p.w * p.h * list.covered * c.share,
        gal = cansPart < 1 ? Math.max(1, Math.ceil(((area * 2 * (1 - cansPart)) / cover) * 1.1 * 4)) / 4 : 0,
        cans = cansPart ? Math.max(1, Math.ceil(((area * cansPart) / M.canCovers) * 1.1)) : 0,
        whole = Math.floor(gal);
      return {
        ...c,
        gal,
        cans,
        cost: whole * M.paint + Math.min((gal - whole) * 4 * M.quart, M.paint) + cans * M.can,
      };
    }),
    sum = (k) => rows.reduce((t, r) => t + r[k], 0);
  return { rows, paint: sum('gal'), cans: sum('cans'), cost: sum('cost') };
}
function refreshPaints() {
  setPlan({ list: readPaints() });
  toast(
    PLAN.list.colors.length
      ? `Found ${plural(PLAN.list.colors.length, 'main color')}`
      : 'Paint something first',
  );
}
const amountText = (r) =>
  [r.gal && planPaint(r.gal), r.cans && plural(r.cans, 'can')].filter(Boolean).join(' + ');
function drawPlanPaints() {
  const list = PLAN.list;
  if (!list?.colors.length) {
    wrap(
      'This looks at your painting, finds its main colors, and tells you roughly how much of each to buy for the wall in your budget.',
      24,
      170,
      970,
      30,
      22,
    );
    button('pt_read', 24, 250, 976, 70, 'Read my painting', refreshPaints, { font: 24, sound: 'none' });
    return;
  }
  const t = paintAmounts(),
    b = planBudget();
  t.rows.forEach((r, i) => {
    const y = 132 + i * 54;
    pc.fillStyle = '#23262d';
    rr(pc, 24, y, 640, 48, 10);
    pc.fill();
    pc.fillStyle = r.hex;
    rr(pc, 32, y + 6, 70, 36, 8);
    pc.fill();
    label(r.name, 116, y + 31, 20, '#ece9e2');
    label(Math.round(r.share * 100) + '%', 400, y + 31, 18, '#a9a59c', 'right', 400);
    label(amountText(r), 640, y + 31, 19, '#f2b544', 'right');
  });
  pc.fillStyle = '#23262d';
  rr(pc, 684, 132, 316, 262, 14);
  pc.fill();
  label('Also buy', 704, 166, 20, '#f2b544');
  [
    planPaint(b.primer) + ' primer',
    planPaint(b.clear) + ' clear coat',
    'Rollers, brushes, tape, covers',
    PLAN_PAINT[PLAN.paint][1] ? 'Mask for spraying, gloves' : 'Gloves',
  ].forEach((s, i) => label('• ' + s, 704, 198 + i * 28, 17, '#ece9e2', 'left', 400));
  label('These colors', 704, 336, 19, '#ece9e2');
  label(money(t.cost), 980, 336, 22, '#f2b544', 'right');
  label(
    `for ${planArea(b.area)}, ${Math.round(list.covered * 100)}% painted`,
    704,
    366,
    16,
    '#a9a59c',
    'left',
    400,
  );
  button('pt_read', 684, 408, 316, 50, 'Read my painting again', refreshPaints, { font: 18, sound: 'none' });
  button(
    'pt_use',
    684,
    468,
    316,
    56,
    'Use in the budget: ' + (PLAN.useList ? 'ON' : 'OFF'),
    () => setPlan({ useList: !PLAN.useList }),
    { active: PLAN.useList, font: 18, sound: 'toggle' },
  );
  button('pt_save', 684, 534, 316, 56, 'Save the list', savePaintList, { font: 20, sound: 'none' });
  wrap(
    'Names are the closest paint in this app’s palettes, so take the picture to the store and compare. Screens show colors differently than paint: test each one on the wall first.',
    24,
    624,
    970,
    24,
    17,
    '#a9a59c',
  );
}
const pageText = (x, s, X, Y, size, col = '#22252b', weight = 400, align = 'left', max) => {
  x.font = `${weight} ${size}px system-ui,sans-serif`;
  x.fillStyle = col;
  x.textAlign = align;
  x.fillText(s, X, Y, max);
};
function whitePage(W, H, title) {
  const c = mkCanvas(W, H),
    x = c.getContext('2d');
  x.fillStyle = '#fff';
  x.fillRect(0, 0, W, H);
  x.fillStyle = '#e0982a';
  x.fillRect(0, 0, W, 16);
  pageText(x, title, 80, 110, 50, '#22252b', 700, 'left', W - 160);
  return [c, x];
}
function drawPaintList() {
  const t = paintAmounts(),
    b = planBudget(),
    [c, x] = whitePage(1240, 1754, 'Paint list' + (PLAN.name ? ': ' + PLAN.name : ''));
  pageText(
    x,
    `Wall: ${planLen(PLAN.w)} × ${planLen(PLAN.h)} (${planArea(b.area)}), about ${Math.round(PLAN.list.covered * 100)}% painted`,
    80,
    165,
    26,
    '#555a63',
  );
  const s = Math.min(1080 / surf.disp.width, 420 / surf.disp.height);
  x.drawImage(surf.disp, 80, 200, surf.disp.width * s, surf.disp.height * s);
  let y = 670;
  for (const r of t.rows) {
    x.strokeStyle = '#8a8f98';
    x.strokeRect(80, y, 28, 28);
    x.fillStyle = r.hex;
    x.fillRect(130, y - 14, 130, 56);
    pageText(x, r.name, 285, y + 14, 27, '#22252b', 600);
    pageText(x, r.hex, 285, y + 42, 20, '#8a8f98');
    pageText(x, amountText(r), 960, y + 24, 27, '#22252b', 600, 'right');
    pageText(x, money(r.cost), 1160, y + 24, 27, '#22252b', 400, 'right');
    y += 76;
  }
  const rest = [
    [`Primer: ${planPaint(b.primer)}`, b.primer * PLAN_PRICES.primer],
    [`Clear coat: ${planPaint(b.clear)}`, b.clear * PLAN_PRICES.clear],
    ['Rollers, brushes, tape, covers, gloves', b.tools],
  ];
  for (const [name, v] of rest) {
    x.strokeStyle = '#8a8f98';
    x.strokeRect(80, y, 28, 28);
    pageText(x, name, 130, y + 24, 27);
    pageText(x, money(v), 1160, y + 24, 27, '#22252b', 400, 'right');
    y += 56;
  }
  const total = t.cost + rest.reduce((n, r) => n + r[1], 0);
  pageText(x, 'About ' + money(total), 1160, y + 40, 34, '#22252b', 700, 'right');
  pageText(
    x,
    'Amounts and prices are estimates. Test every color on the wall before buying all of it.',
    80,
    1700,
    22,
    '#8a8f98',
  );
  return c;
}
async function savePage(canvas, name, done) {
  const blob = await canvasBlob(canvas, 'image/png');
  if (!blob) return toast('Could not make the page');
  downloadBlob(blob, name + '-' + Date.now() + '.png');
  toast(done);
}
const savePaintList = () => savePage(drawPaintList(), 'paint-list', 'Paint list saved to your downloads');

// ================== grid ==================
const GRID_FT = [1, 2, 3, 5],
  GRID_M = [0.25, 0.5, 1, 2];
const GRID = { size: 1, faded: true, cell: null };
const gridSize = () => (PLAN.metric ? GRID_M[GRID.size] / FT : GRID_FT[GRID.size]); // in feet
const gridSizeText = (i = GRID.size) => (PLAN.metric ? GRID_M[i] + ' m' : GRID_FT[i] + ' ft');
// A, B … Z, AA, AB … for the columns
const colName = (i) =>
  (i > 25 ? String.fromCharCode(64 + Math.floor(i / 26)) : '') + String.fromCharCode(65 + (i % 26));
const gridCount = () => [
  Math.max(1, Math.ceil(PLAN.w / gridSize() - 0.01)),
  Math.max(1, Math.ceil(PLAN.h / gridSize() - 0.01)),
];
const shapeDiffers = () => {
  const k = surf.w / surf.h / (PLAN.w / PLAN.h);
  return k > 1.05 || k < 0.95;
};
// The painting stretched to the wall's shape, with a letter above every column and a number beside every row.
function drawGridOn(x, X, Y, W, H, ink, font) {
  const [cols, rows] = gridCount(),
    s = (gridSize() / PLAN.w) * W;
  x.drawImage(surf.disp, X, Y, W, H);
  if (GRID.faded) {
    x.fillStyle = 'rgba(255,255,255,.45)';
    x.fillRect(X, Y, W, H);
  }
  x.strokeStyle = 'rgba(20,20,24,.85)';
  x.lineWidth = Math.max(1, font / 12);
  x.beginPath();
  for (let i = 0; i <= cols; i++) {
    const gx = X + Math.min(W, i * s);
    x.moveTo(gx, Y);
    x.lineTo(gx, Y + H);
  }
  for (let j = 0; j <= rows; j++) {
    const gy = Y + Math.min(H, j * s);
    x.moveTo(X, gy);
    x.lineTo(X + W, gy);
  }
  x.stroke();
  x.textBaseline = 'alphabetic';
  // when there are many squares, only every second (third …) one gets its name
  const every = Math.max(1, Math.ceil((font * 1.4) / s));
  for (let i = 0; i < cols; i += every)
    pageText(
      x,
      colName(i),
      X + (i * s + Math.min(W, (i + 1) * s)) / 2,
      Y - font * 0.4,
      font,
      ink,
      600,
      'center',
    );
  for (let j = 0; j < rows; j += every)
    pageText(
      x,
      String(j + 1),
      X - font * 0.4,
      Y + (j * s + Math.min(H, (j + 1) * s)) / 2 + font * 0.35,
      font,
      ink,
      600,
      'right',
    );
  return s;
}
function fitWall(W, H) {
  const k = Math.min(W / PLAN.w, H / PLAN.h);
  return [PLAN.w * k, PLAN.h * k];
}
function drawGridPage() {
  const [c, x] = whitePage(1754, 1240, 'Grid' + (PLAN.name ? ': ' + PLAN.name : '')),
    [cols, rows] = gridCount(),
    [w, h] = fitWall(1540, 880);
  pageText(
    x,
    `Wall ${planLen(PLAN.w)} × ${planLen(PLAN.h)}  ·  every square is ${gridSizeText()} on the wall  ·  ${cols} across, ${rows} down`,
    80,
    158,
    26,
    '#555a63',
  );
  drawGridOn(x, 130, 225, w, h, '#22252b', 26);
  pageText(
    x,
    'Measure from the top left corner of the wall and check that the lines are level. Draw the same grid in chalk, then copy one square at a time.',
    80,
    1190,
    22,
    '#555a63',
    400,
    'left',
    1600,
  );
  return c;
}
function drawPlanGrid() {
  const [cols, rows] = gridCount(),
    x = 690;
  GRID.cell = GRID.cell && GRID.cell[0] < cols && GRID.cell[1] < rows ? GRID.cell : null;
  if (GRID.cell) {
    // one square, big
    const [i, j] = GRID.cell,
      g = gridSize(),
      cw = Math.min(g, PLAN.w - i * g),
      ch = Math.min(g, PLAN.h - j * g),
      k = Math.min(620 / cw, 520 / ch),
      sx = surf.disp.width / PLAN.w,
      sy = surf.disp.height / PLAN.h;
    label(`Square ${colName(i)}${j + 1}`, 24, 156, 24, '#f2b544');
    pc.drawImage(surf.disp, i * g * sx, j * g * sy, cw * sx, ch * sy, 24, 170, cw * k, ch * k);
    R('gd_back', 24, 170, cw * k, ch * k, () => (GRID.cell = null));
    [
      ['‹', -1, 0, 0, 1],
      ['›', 1, 0, 2, 1],
      ['▲', 0, -1, 1, 0],
      ['▼', 0, 1, 1, 2],
    ].forEach(([n, dx, dy, c, r]) =>
      button(
        'gd_' + (dx || dy * 2),
        x + c * 104,
        170 + r * 64,
        98,
        58,
        n,
        () => {
          GRID.cell = [clamp(i + dx, 0, cols - 1), clamp(j + dy, 0, rows - 1)];
        },
        { font: 24 },
      ),
    );
    button('gd_all', x, 376, 310, 54, 'Show the whole grid', () => (GRID.cell = null), { font: 20 });
    return;
  }
  const [w, h] = fitWall(600, 510),
    s = drawGridOn(pc, 66, 164, w, h, '#ece9e2', 17);
  R('gd_map', 66, 164, w, h, null, {
    onDrag: (u, v) => {
      if (mockCache.drag === P.active) return; // one press opens one square
      mockCache.drag = P.active;
      GRID.cell = [clamp(Math.floor((u * w) / s), 0, cols - 1), clamp(Math.floor((v * h) / s), 0, rows - 1)];
    },
  });
  label('Squares on the wall', x, 152, 19, '#ece9e2');
  GRID_FT.forEach((_, i) =>
    button('gd_s' + i, x + i * 78, 164, 74, 48, gridSizeText(i), () => (GRID.size = i), {
      active: GRID.size === i,
      font: 17,
    }),
  );
  label(`${cols} across, ${rows} down`, x, 244, 19, '#f2b544');
  button(
    'gd_fade',
    x,
    262,
    310,
    50,
    'Faded picture: ' + (GRID.faded ? 'ON' : 'OFF'),
    () => (GRID.faded = !GRID.faded),
    {
      active: GRID.faded,
      font: 18,
      sound: 'toggle',
    },
  );
  button(
    'gd_save',
    x,
    322,
    310,
    56,
    'Save the grid page',
    () => savePage(drawGridPage(), 'mural-grid', 'Grid saved to your downloads'),
    { font: 20, sound: 'none' },
  );
  wrap(
    'Tap a square to see it big. The wall size comes from the Budget page.',
    x,
    414,
    310,
    25,
    17,
    '#a9a59c',
  );
  if (shapeDiffers()) {
    wrap(
      'Your painting has a different shape than this wall, so it is stretched to fit.',
      x,
      500,
      310,
      25,
      17,
      '#ff8a7a',
    );
    button('gd_fit', x, 580, 310, 50, 'Use my canvas size', () => setPlan(canvasInFeet()), { font: 18 });
  }
}

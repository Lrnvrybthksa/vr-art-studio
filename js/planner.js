'use strict';
// planner.js — "Plan a real mural": budget and supplies, timeline, how to pitch it, a checklist, and a proposal page
// to save. Open it from the Learn or City tab. Everything is a starting guess to replace with your own local prices.

// All sizes are in feet, areas in square feet, paint in US gallons, money in dollars.
const FT = 0.3048;
// cover: square feet one gallon covers in one coat (masonry paint is rated 250–400; rough walls drink more)
const PLAN_WALLS = { smooth: ['Smooth', 350], brick: ['Brick', 250], rough: ['Very rough', 150] };
// speed: square feet painted per hour, all coats together · design: hours at the desk
const PLAN_DETAIL = {
  simple: { label: 'Simple', speed: 7, design: 8 },
  medium: { label: 'Medium', speed: 4, design: 12 },
  detailed: { label: 'Detailed', speed: 2, design: 20 },
};
const PLAN_PAINT = { brush: ['Brush', 0], both: ['Both', 0.5], spray: ['Spray', 1] }; // number: part done with cans
const PLAN_PRICES = {
  primer: 35, // per gallon
  paint: 60, // per gallon
  quart: 20, // the same paint in a small can
  clear: 60, // per gallon
  can: 9, // per spray can
  canCovers: 15, // square feet per can, with overlaps and layers
  scaffoldDay: 75,
  liftDay: 200,
  liftWeek: 475,
  liftDelivery: 150,
};
const PLAN_DAY = 7; // painting hours in a working day
const PLAN = Object.assign(
  {
    view: 'budget',
    w: 16,
    h: 8,
    wall: 'brick',
    detail: 'medium',
    paint: 'both',
    rate: 60,
    extras: 250,
    reserve: 10,
    metric: false,
    permit: true,
    startIn: 1, // weeks from now
    name: '',
    checks: {},
    list: null, // the colors found in your painting (transfer.js)
    useList: false, // use them in the budget
  },
  store.get('plan', {}),
);
const PRACTICE = { t: -1, shown: '' }; // practicing the pitch: seconds so far, −1 = not running
function setPlan(o) {
  Object.assign(PLAN, o);
  store.set('plan', PLAN);
  P.dirty = true;
}
const money = (n) => '$' + Math.round(n).toLocaleString('en-US');
const planLen = (ft) => (PLAN.metric ? (ft * FT).toFixed(1) + ' m' : Math.round(ft) + ' ft');
const planArea = (a) =>
  PLAN.metric ? Math.round(a * FT * FT) + ' m²' : Math.round(a).toLocaleString('en-US') + ' sq ft';
const planPaint = (gal) => (PLAN.metric ? Math.ceil(gal * 3.785) + ' L' : gal + ' gal');
const plural = (n, word) => n + ' ' + word + (n === 1 ? '' : 's');

// ================== the numbers ==================
function planBudget(p = PLAN) {
  const M = PLAN_PRICES,
    area = p.w * p.h,
    cover = PLAN_WALLS[p.wall][1],
    D = PLAN_DETAIL[p.detail],
    cansPart = PLAN_PAINT[p.paint][1],
    list = p.useList && p.list?.colors.length ? paintAmounts(p, p.list) : null,
    spare = 1.1; // 10% more than the math says, for spills and touch-ups
  const primer = Math.ceil((area / cover) * spare),
    clear = Math.ceil((area / cover) * spare),
    // 2 coats, in quarts — or what the shopping list says
    paint = list
      ? list.paint
      : cansPart < 1
        ? Math.ceil(((area * 2 * (1 - cansPart)) / cover) * spare * 4) / 4
        : 0,
    cans = list ? list.cans : Math.ceil(((area * cansPart) / M.canCovers) * spare),
    colorCost = list ? list.cost : paint * M.paint + cans * M.can;
  // big walls go faster per square foot, small ones slower
  const speed = D.speed * clamp(Math.pow(area / 100, 0.2), 0.8, 1.8),
    prepH = 3 + area / 80,
    paintH = area / speed,
    clearH = 1 + area / 150,
    prepDays = Math.ceil(prepH / PLAN_DAY),
    paintDays = Math.ceil(paintH / PLAN_DAY),
    clearDays = Math.ceil(clearH / PLAN_DAY),
    days = prepDays + paintDays + clearDays;
  // how to reach the top
  let access = 'Step ladder',
    accessCost = 0;
  if (p.h > 14) {
    const weeks = Math.floor(days / 5);
    access = 'Lift rental';
    accessCost = weeks * M.liftWeek + Math.min((days % 5) * M.liftDay, M.liftWeek) + M.liftDelivery;
  } else if (p.h > 9) {
    access = 'Scaffold rental';
    accessCost = days * M.scaffoldDay;
  }
  const tools = 60 + area * 0.15,
    supplies = primer * M.primer + clear * M.clear + colorCost + tools,
    design = D.design * p.rate,
    labor = (prepH + paintH + clearH) * p.rate,
    before = design + labor + supplies + accessCost + p.extras,
    reserve = (before * p.reserve) / 100,
    total = Math.ceil((before + reserve) / 10) * 10;
  return {
    area,
    primer,
    paint,
    clear,
    cans,
    tools,
    supplies,
    access,
    accessCost,
    design,
    designH: D.design,
    labor,
    hours: prepH + paintH + clearH,
    prepDays,
    paintDays,
    clearDays,
    days,
    extras: p.extras,
    reserve: total - before,
    total,
    perFt: total / area,
    earn: design + labor,
    deposit: Math.ceil(total / 20) * 10,
  };
}
// The steps with their first and last calendar day, counted from the day you start.
function planTimeline(p = PLAN) {
  const b = planBudget(p),
    cal = (work) => Math.ceil((work * 7) / 5), // working days → calendar days
    steps = [];
  let day = 0;
  const add = (name, note, len) => {
    steps.push({ name, note, from: day, len });
    day += len;
  };
  add('Pitch & agree', 'visit the wall, talk, sign the agreement', 7);
  add(
    'Design & approval',
    `about ${b.designH} hours of design, then changes`,
    cal(Math.ceil(b.designH / 5)) + 7,
  );
  if (p.permit) add('Permit', 'often weeks: ask the city early', 21);
  add(
    'Buy supplies',
    b.accessCost ? 'and book the ' + b.access.toLowerCase() : 'paint, primer, tape, covers',
    3,
  );
  add('Clean & prime', 'let it dry fully before painting', cal(b.prepDays) + 1);
  add('Paint', plural(b.paintDays, 'working day'), cal(b.paintDays));
  add('Weather days', 'rain, wind, too hot or too cold', Math.max(1, Math.ceil(b.paintDays / 4)));
  add('Clear coat', 'after the paint is dry', cal(b.clearDays) + 1);
  add('Photos & last payment', 'show the owner how to care for it', 2);
  return { steps, days: day };
}
function planDate(day) {
  const d = new Date();
  d.setDate(d.getDate() + PLAN.startIn * 7 + day);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

// ================== pitching ==================
const PITCH_STEPS = [
  [
    '1. Find the right wall',
    'Busy street, plain wall, a business that wants to be noticed. Make a list of 10 places.',
  ],
  ['2. Find who decides', 'The tenant often can’t say yes: ask who owns the building, and go talk to them.'],
  [
    '3. Bring a picture',
    'Show your design on their wall, not just a sketch. Photograph the wall and measure it.',
  ],
  [
    '4. Talk about them first',
    'People stopping, photos shared, a cared-for corner. Then your price and dates.',
  ],
  ['5. Get it in writing', 'Permission, price, dates, payments, who repairs it, and who owns the copyright.'],
];
const pitchCards = () => {
  const b = planBudget(),
    t = planTimeline();
  return [
    [10, 'Say hello', '“Hi, I’m … I paint murals here in the neighborhood.”'],
    [
      15,
      'Their wall',
      '“I noticed your wall on … Everyone walks past it. It could be the reason they stop.”',
    ],
    [15, 'Your idea', '“I made a picture of how it could look.” Show it, then stop talking for a moment.'],
    [
      10,
      'The plan',
      `“It takes about ${plural(b.days, 'day')} at the wall, and it could be done in ${plural(Math.ceil(t.days / 7), 'week')}.”`,
    ],
    [10, 'The ask', `“It would be ${money(b.total)}, everything included. Can I send you the proposal?”`],
  ];
};
const PRACTICE_SECONDS = 60;
function practiceCard() {
  let end = 0;
  const cards = pitchCards();
  for (let i = 0; i < cards.length; i++) {
    end += cards[i][0];
    if (PRACTICE.t < end) return i;
  }
  return cards.length - 1;
}
function planTick(dt) {
  if (PRACTICE.t < 0) return;
  PRACTICE.t += dt;
  if (PRACTICE.t >= PRACTICE_SECONDS) {
    PRACTICE.t = -1;
    P.dirty = true;
    SFX.save();
    toast('That was one minute. Again? It gets easier every time');
    return;
  }
  const now = String(Math.ceil(PRACTICE_SECONDS - PRACTICE.t));
  if (now === PRACTICE.shown) return;
  PRACTICE.shown = now;
  P.dirty = true;
}
const PLAN_CHECKS = [
  ['owner', 'Written permission from the building owner'],
  ['permit', 'Asked the city about a mural permit'],
  ['contract', 'Signed agreement: price, dates, payments'],
  ['rights', 'Agreed who owns the copyright and photos'],
  ['care', 'Agreed who repairs it, and for how long'],
  ['insurance', 'Liability insurance, if the owner wants it'],
  ['deposit', 'Deposit received before buying paint'],
  ['design', 'Final design approved in writing'],
  ['wall', 'Wall checked: cracks, damp, loose paint'],
  ['reach', 'Ladder, scaffold or lift booked'],
  ['safety', 'Mask for spraying, gloves, helmet, lift training'],
  ['weather', 'Dry days and right temperature for the paint'],
  ['street', 'Sidewalk blocked? Asked the city first'],
  ['photos', 'Before, during and after photos'],
];

// ================== proposal ==================
// One page to print or send: your painting, the price, the dates.
function drawProposal() {
  const W = 1240,
    H = 1754,
    c = mkCanvas(W, H),
    x = c.getContext('2d'),
    b = planBudget(),
    t = planTimeline(),
    text = (s, X, Y, size, col = '#22252b', weight = 400, align = 'left', max) => {
      x.font = `${weight} ${size}px system-ui,sans-serif`;
      x.fillStyle = col;
      x.textAlign = align;
      x.fillText(s, X, Y, max);
    };
  x.fillStyle = '#ffffff';
  x.fillRect(0, 0, W, H);
  x.fillStyle = '#e0982a';
  x.fillRect(0, 0, W, 16);
  text(PLAN.name || 'Mural proposal', 80, 120, 58, '#22252b', 700, 'left', 1080);
  text('For: ______________________        By: ______________________', 80, 180, 26, '#555a63');
  const pic = (MOCK.use && mockupPicture(1400)) || surf.disp,
    s = Math.min(1080 / pic.width, 560 / pic.height),
    pw = pic.width * s,
    ph = pic.height * s;
  x.drawImage(pic, (W - pw) / 2, 220 + (560 - ph) / 2, pw, ph);
  text(
    `Wall: ${planLen(PLAN.w)} wide × ${planLen(PLAN.h)} high (${planArea(b.area)})`,
    W / 2,
    826,
    26,
    '#555a63',
    400,
    'center',
  );
  text('Price', 80, 910, 36, '#b06f10', 700);
  const rows = [
    ['Design and changes', b.design],
    ['Wall preparation and painting', b.labor],
    ['Paint, primer, clear coat, supplies', b.supplies],
    [b.accessCost ? b.access : 'Access (step ladder)', b.accessCost],
    ['Permits, insurance, travel', b.extras],
    ['Reserve for surprises', b.reserve],
  ].filter((r) => r[1] >= 1);
  // rounded lines have to add up to the total
  let left = b.total;
  rows.forEach((r, i) => {
    const v = i === rows.length - 1 ? left : Math.round(r[1]);
    left -= v;
    text(r[0], 80, 960 + i * 42, 26);
    text(money(v), 560 + 80, 960 + i * 42, 26, '#22252b', 400, 'right');
  });
  const ty = 960 + rows.length * 42;
  x.fillStyle = '#22252b';
  x.fillRect(80, ty - 22, 560, 3);
  text('Total', 80, ty + 24, 34, '#22252b', 700);
  text(money(b.total), 640, ty + 24, 34, '#22252b', 700, 'right');
  text(
    `${money(b.deposit)} to start, ${money(b.total - b.deposit)} when it is finished`,
    80,
    ty + 68,
    24,
    '#555a63',
  );
  text('Timeline', 700, 910, 36, '#b06f10', 700);
  t.steps.forEach((q, i) => {
    text(i ? q.name : 'Agreement', 700, 960 + i * 42, 24);
    text(
      `${planDate(q.from)} – ${planDate(q.from + q.len - 1)}`,
      1160,
      960 + i * 42,
      24,
      '#555a63',
      400,
      'right',
    );
  });
  text('We agree on', 80, 1390, 30, '#b06f10', 700);
  [
    'The owner gives written permission to paint this wall.',
    `The final design is approved before painting starts.`,
    'The artist keeps the copyright; the owner may show photos of the mural.',
    'Bad weather can move the dates. Repairs after vandalism are quoted separately.',
  ].forEach((q, i) => text('•  ' + q, 80, 1434 + i * 38, 24));
  text('Owner: ______________________   Date: __________', 80, 1650, 24, '#22252b');
  text('Artist: ______________________   Date: __________', 660, 1650, 24, '#22252b');
  text('Prices and dates are an estimate until both sides sign.', 80, 1710, 20, '#8a8f98');
  return c;
}
async function saveProposal() {
  const blob = await canvasBlob(drawProposal(), 'image/png');
  if (!blob) return toast('Could not make the page');
  downloadBlob(blob, 'mural-proposal-' + Date.now() + '.png');
  toast(
    shapeDiffers()
      ? 'Saved to your downloads. Your painting has a different shape than this wall'
      : 'Proposal saved to your downloads',
  );
}

// ================== menu tab ==================
function openPlanner(view, fromCanvas) {
  S.tab = 'plan';
  PRACTICE.t = -1;
  setPlan({ view, ...(fromCanvas ? canvasInFeet() : {}) });
}
const canvasInFeet = () => ({ w: clamp(surf.w / FT, 3, 100), h: clamp(surf.h / FT, 2, 60) });
function drawPlanTab() {
  const views = {
    budget: ['Budget', drawPlanBudget],
    time: ['Timeline', drawPlanTime],
    pitch: ['Pitch it', drawPlanPitch],
    check: ['Checklist', drawPlanChecks],
    mock: ['Mockup', drawPlanMock],
    paints: ['Paints', drawPlanPaints],
    grid: ['Grid', drawPlanGrid],
  };
  Object.entries(views).forEach(([k, [n]], i) =>
    button('pv_' + k, 24 + i * 118, 72, 112, 46, n, () => openPlanner(k), {
      active: PLAN.view === k,
      font: 18,
    }),
  );
  button('p_save', 850, 72, 150, 46, 'Proposal ⤓', saveProposal, { font: 18, sound: 'none' });
  (views[PLAN.view] || views.budget)[1]();
}
function drawPlanBudget() {
  const b = planBudget(),
    logU = (v, lo, hi) => Math.log(v / lo) / Math.log(hi / lo),
    fromU = (u, lo, hi) => Math.round(lo * Math.pow(hi / lo, clamp(u)) * 2) / 2,
    row = (key, y, name, val, u, set) =>
      slider('p_' + key, 290, y, 200, name, val, clamp(u), (q) => setPlan(set(q)));
  row('w', 126, 'Width', planLen(PLAN.w), logU(PLAN.w, 3, 100), (u) => ({ w: fromU(u, 3, 100) }));
  row('h', 172, 'Height', planLen(PLAN.h), logU(PLAN.h, 2, 60), (u) => ({ h: fromU(u, 2, 60) }));
  row('rate', 218, 'Your hour', money(PLAN.rate), (PLAN.rate - 15) / 135, (u) => ({
    rate: 15 + Math.round((clamp(u) * 135) / 5) * 5,
  }));
  row('extras', 264, 'Permits etc.', money(PLAN.extras), PLAN.extras / 2000, (u) => ({
    extras: Math.round((clamp(u) * 2000) / 50) * 50,
  }));
  row('reserve', 310, 'Reserve', PLAN.reserve + '%', PLAN.reserve / 30, (u) => ({
    reserve: Math.round(clamp(u) * 30),
  }));
  const pick = (key, y, name, options) => {
    label(name, 24, y + 29, 20, '#ece9e2');
    Object.entries(options).forEach(([k, v], i) =>
      button(`p_${key}_${k}`, 130 + i * 122, y, 116, 44, v.label || v[0], () => setPlan({ [key]: k }), {
        active: PLAN[key] === k,
        font: 18,
      }),
    );
  };
  pick('wall', 372, 'Wall', PLAN_WALLS);
  pick('detail', 424, 'Design', PLAN_DETAIL);
  pick('paint', 476, 'Paint', PLAN_PAINT);
  button('p_canvas', 24, 534, 292, 46, 'Use my canvas size', () => setPlan(canvasInFeet()), { font: 19 });
  button(
    'p_unit',
    326,
    534,
    166,
    46,
    PLAN.metric ? 'Meters' : 'Feet',
    () => setPlan({ metric: !PLAN.metric }),
    {
      font: 19,
    },
  );
  button(
    'p_name',
    24,
    590,
    468,
    52,
    PLAN.name ? '“' + PLAN.name + '”' : 'Name the project',
    () => {
      if (TEXT.str.trim()) setPlan({ name: TEXT.str.trim().slice(0, 40) });
      else toast('Type a name in the text box of the Create tab, then press this again');
    },
    { font: 19, sub: 'uses the text you typed in the Create tab', subFont: 14 },
  );

  // the bill
  pc.fillStyle = '#23262d';
  rr(pc, 516, 128, 484, 514, 14);
  pc.fill();
  let y = 162;
  const line = (name, note, v) => {
    label(name, 536, y, 19, '#ece9e2');
    label(money(v), 980, y, 20, '#ece9e2', 'right');
    label(note, 536, y + 21, 15, '#a9a59c', 'left', 400);
    y += 52;
  };
  const paints = [
    b.paint && planPaint(b.paint) + ' paint',
    b.cans && plural(b.cans, 'can'),
    planPaint(b.primer) + ' primer',
    planPaint(b.clear) + ' clear coat',
  ].filter(Boolean);
  line('Design', `${b.designH} hours`, b.design);
  line(
    'Painting and wall prep',
    `${Math.round(b.hours)} hours · ${plural(b.days, 'day')} at the wall`,
    b.labor,
  );
  line('Supplies', paints.join(' · '), b.supplies);
  line(b.access, b.accessCost ? 'rented for the days at the wall' : 'yours, or borrowed', b.accessCost);
  line('Permits, insurance, travel', 'ask your city and the owner', b.extras);
  line('Reserve', 'for surprises', b.reserve);
  pc.fillStyle = '#4a4e58';
  pc.fillRect(536, y - 20, 444, 2);
  label('Your price', 536, y + 18, 26, '#f2b544', 'left', 700);
  label(money(b.total), 980, y + 18, 30, '#f2b544', 'right', 700);
  label(
    PLAN.metric
      ? `${money(b.perFt / FT / FT)} per m² for ${planArea(b.area)}`
      : `${money(b.perFt)} per sq ft for ${planArea(b.area)}`,
    536,
    y + 48,
    18,
    '#ece9e2',
  );
  label(`You earn ${money(b.earn)} for your time (before tax)`, 536, y + 76, 18, '#ece9e2');
  label(`Ask for ${money(b.deposit)} before you start`, 536, y + 104, 18, '#ece9e2');
  wrap(
    `Many professionals in the US charge about ${PLAN.metric ? '$215–540 per m²' : '$20–50 per sq ft'}, beginners less, and small walls cost more per area. These are starting guesses: check paint, rental and permit prices where you live.`,
    24,
    672,
    970,
    23,
    16,
    '#a9a59c',
  );
}
function drawPlanTime() {
  const t = planTimeline(),
    x0 = 500,
    wide = 490;
  t.steps.forEach((q, i) => {
    const y = 132 + i * 50;
    label(q.name, 24, y + 18, 19, '#ece9e2');
    label(q.note, 24, y + 38, 14, '#a9a59c', 'left', 400);
    pc.fillStyle = '#23262d';
    rr(pc, x0, y + 6, wide, 32, 8);
    pc.fill();
    const bx = x0 + (q.from / t.days) * wide,
      bw = Math.max(8, (q.len / t.days) * wide);
    pc.fillStyle = [
      '#5b9bd0',
      '#b07cc6',
      '#d9604a',
      '#8a8f98',
      '#67a865',
      '#f2b544',
      '#5d6b78',
      '#67a865',
      '#e8a23c',
    ][i + (PLAN.permit || i < 2 ? 0 : 1)];
    rr(pc, bx, y + 6, bw, 32, 8);
    pc.fill();
    label(
      `${planDate(q.from)} – ${planDate(q.from + q.len - 1)}`,
      x0 - 12,
      y + 28,
      15,
      '#ece9e2',
      'right',
      400,
    );
  });
  const y = 594;
  label(
    `Finished around ${planDate(t.days - 1)} · ${plural(Math.ceil(t.days / 7), 'week')}`,
    24,
    y + 30,
    23,
    '#f2b544',
  );
  button(
    'p_permit',
    500,
    y,
    220,
    48,
    'Permit: ' + (PLAN.permit ? 'yes' : 'no'),
    () => setPlan({ permit: !PLAN.permit }),
    {
      active: PLAN.permit,
      font: 19,
    },
  );
  button('p_sooner', 732, y, 128, 48, '‹ Week', () => setPlan({ startIn: Math.max(0, PLAN.startIn - 1) }), {
    font: 19,
  });
  button('p_later', 872, y, 128, 48, 'Week ›', () => setPlan({ startIn: Math.min(52, PLAN.startIn + 1) }), {
    font: 19,
  });
  wrap(
    'The painting is the short part: talking, approval and permits take most of the time. Many paints need dry walls and at least about 50 °F (10 °C), so read the label. Promise a date with some room in it.',
    24,
    672,
    970,
    23,
    16,
    '#a9a59c',
  );
}
function drawPlanPitch() {
  if (PRACTICE.t >= 0) {
    const cards = pitchCards(),
      at = practiceCard();
    label('Say it out loud', 24, 164, 26, '#ece9e2');
    label(Math.ceil(PRACTICE_SECONDS - PRACTICE.t) + ' s', 1000, 164, 30, '#f2b544', 'right', 700);
    cards.forEach(([, name, say], i) => {
      const y = 186 + i * 88,
        on = i === at;
      pc.fillStyle = on ? '#3a3f4b' : '#23262d';
      rr(pc, 24, y, 976, 80, 12);
      pc.fill();
      label(name, 44, y + 30, 20, on ? '#f2b544' : '#a9a59c');
      wrap(say, 200, y + 30, 780, 27, 20, on ? '#ffffff' : '#7d7a73');
    });
    button('p_stop', 24, 636, 976, 56, 'Stop', () => (PRACTICE.t = -1), { font: 22 });
    return;
  }
  PITCH_STEPS.forEach(([name, text], i) => {
    const y = 134 + i * 76;
    pc.fillStyle = '#23262d';
    rr(pc, 24, y, 976, 70, 12);
    pc.fill();
    label(name, 44, y + 29, 21, '#f2b544');
    label(text, 44, y + 55, 18, '#d8d4cb', 'left', 400);
  });
  wrap(
    'If they say “too expensive”, don’t just lower the price: offer a smaller wall or a simpler design. If they say “we’ll think about it”, ask which day you can come back.',
    24,
    540,
    970,
    26,
    18,
  );
  button(
    'p_practice',
    24,
    596,
    976,
    64,
    '🗣 Practice: the one-minute pitch',
    () => {
      PRACTICE.t = 0;
    },
    { font: 23, sub: 'cards show you what to say, with your price and dates' },
  );
  wrap(
    'Rules for permits, contracts and artists’ rights differ from place to place. For a paid job, let someone who knows the law read your contract.',
    24,
    690,
    970,
    22,
    16,
    '#a9a59c',
  );
}
function drawPlanChecks() {
  PLAN_CHECKS.forEach(([k, n], i) => {
    const on = !!PLAN.checks[k];
    button(
      'pc_' + k,
      24 + (i % 2) * 492,
      134 + (i >> 1) * 66,
      484,
      58,
      (on ? '☑  ' : '☐  ') + n,
      () => setPlan({ checks: { ...PLAN.checks, [k]: !on } }),
      { active: on, left: true, font: 17 },
    );
  });
  const n = PLAN_CHECKS.filter(([k]) => PLAN.checks[k]).length;
  label(`${n} of ${PLAN_CHECKS.length} done`, 24, 634, 22, '#f2b544');
  button('pc_new', 760, 606, 240, 46, 'New project', () => setPlan({ checks: {}, name: '' }), {
    font: 18,
  });
}

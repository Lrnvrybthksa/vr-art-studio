'use strict';
// tour.js — The short welcome tour. A card above the menu shows one thing to try at a time and moves on by itself
// once you've done it. It runs on your first visit, can be skipped, and can be replayed from the Comfort tab.

const TOUR = { step: -1, base: null, doneT: 0, look: '' };
const inHeadset = () => renderer.xr.isPresenting;
const handsOnly = () => !!ctrls[S.brushHand]?.isHand;
// Each step: title, what to do, and (optional) how to tell it's done, compared with how things were when it started.
const TOUR_STEPS = [
  {
    title: 'Welcome to your studio! 👋',
    text: () => 'Five quick things to try. Press Next to start, or Skip if you already know your way around.',
  },
  {
    title: 'Make a mark',
    text: () =>
      !inHeadset()
        ? 'Hold the left mouse button and drag on the canvas.'
        : handsOnly()
          ? 'Touch the canvas with your index finger and move it.'
          : 'Touch the canvas with the tip of your brush. Push in a little for a thicker line.',
    done: (b) => S.strokeCount > b.strokes,
  },
  {
    title: 'Change the color',
    text: () =>
      inHeadset() && !handsOnly()
        ? 'Point at a color on this menu and pull the trigger. Tip: the grip button picks a color straight from the canvas.'
        : 'Click a color on this menu.',
    tab: 'paint',
    done: (b) => S.color !== b.color,
  },
  {
    title: 'Try another brush',
    text: () => 'Pick any other brush. Watercolor, charcoal and the spray can all behave differently.',
    tab: 'paint',
    done: (b) => S.brush !== b.brush,
  },
  {
    title: 'Oops? Undo it',
    text: () =>
      !inHeadset()
        ? 'Press Ctrl+Z (or Undo on the menu). It remembers up to 100 steps.'
        : handsOnly()
          ? 'Use the Undo button on the Paint tab. It remembers up to 100 steps.'
          : 'Press X on your menu hand (A on the other hand brings it back). It remembers up to 100 steps.',
    tab: 'paint',
    done: (b) => surf.redo.length > b.redo,
  },
  {
    title: "That's it, have fun! 🎨",
    text: () =>
      'The Worlds tab changes the place, Learn has lessons, and Create has lasso and text. ' +
      (inHeadset() && !handsOnly() ? 'Left stick walks, right stick turns.' : 'Your work saves itself.'),
  },
];
const tourCanvas = mkCanvas(1024, 232),
  tourCtx = tourCanvas.getContext('2d'),
  tourTex = new THREE.CanvasTexture(tourCanvas);
tourTex.colorSpace = THREE.SRGBColorSpace;
const tourMesh = new THREE.Mesh(
  new THREE.PlaneGeometry(0.32, (0.32 * 232) / 1024),
  new THREE.MeshBasicMaterial({ map: tourTex, toneMapped: false }),
);
tourMesh.visible = false;
panelMesh.add(tourMesh);
const tourButtons = [
  { id: 'tour_skip', x: 24, y: 164, w: 200, h: 52, text: 'Skip tour', onClick: () => tourEnd() },
  { id: 'tour_next', x: 780, y: 164, w: 220, h: 52, text: 'Next ›', onClick: () => tourGo(TOUR.step + 1) },
];
function tourStart() {
  tourGo(0);
}
function tourGo(i) {
  if (i >= TOUR_STEPS.length) return tourEnd();
  TOUR.step = i;
  TOUR.doneT = 0;
  TOUR.base = { strokes: S.strokeCount, color: S.color, brush: S.brush, redo: surf.redo.length };
  if (TOUR_STEPS[i].tab) S.tab = TOUR_STEPS[i].tab;
  tourMesh.visible = true;
  P.dirty = true;
}
function tourEnd() {
  TOUR.step = -1;
  tourMesh.visible = false;
  store.set('tourDone', true);
  P.dirty = true;
}
function tourTick(dt) {
  if (TOUR.step < 0) return;
  tourMesh.position.y = 0.13 + (0.32 * 232) / 2048 + 0.008 + (PERF.show ? 0.05 : 0);
  if (TOUR.doneT) {
    TOUR.doneT -= dt;
    if (TOUR.doneT <= 0) tourGo(TOUR.step + 1);
    return;
  }
  const st = TOUR_STEPS[TOUR.step];
  if (st.done && st.done(TOUR.base)) {
    TOUR.doneT = 1.2; // leave the tick on screen for a moment
    SFX.save();
    P.dirty = true;
  }
}
// Called at the end of drawPanel(). The card has its own picture but uses the menu's click areas: its buttons sit at
// y = -1000 and up, a range the menu itself never uses.
const TOUR_Y = -1000;
function drawTour() {
  if (TOUR.step < 0) return;
  const c = tourCtx,
    st = TOUR_STEPS[TOUR.step],
    last = TOUR.step === TOUR_STEPS.length - 1,
    buttons = last ? tourButtons.slice(1) : tourButtons;
  for (const b of buttons) P.regions.push({ ...b, y: b.y + TOUR_Y });
  // draw the card again only if something on it changed
  const look = [TOUR.step, !!TOUR.doneT, st.text(), buttons.findIndex((b) => b.id === P.hover)].join();
  if (look === TOUR.look) return;
  TOUR.look = look;
  c.fillStyle = '#23262d';
  c.fillRect(0, 0, 1024, 232);
  c.fillStyle = '#f2b544';
  c.fillRect(0, 0, 1024 * ((TOUR.step + 1) / TOUR_STEPS.length), 6);
  c.textAlign = 'left';
  c.textBaseline = 'alphabetic';
  c.font = '700 32px system-ui,sans-serif';
  c.fillText((TOUR.doneT ? '✓ ' : '') + st.title, 24, 52);
  c.fillStyle = '#ece9e2';
  c.font = '400 23px system-ui,sans-serif';
  let line = '',
    y = 92;
  for (const w of st.text().split(' ')) {
    if (line && c.measureText(line + ' ' + w).width > 976) {
      c.fillText(line, 24, y);
      line = w;
      y += 32;
    } else line = line ? line + ' ' + w : w;
  }
  c.fillText(line, 24, y);
  for (const b of buttons) {
    const main = b.id === 'tour_next';
    c.fillStyle = main
      ? P.hover === b.id
        ? '#ffcf73'
        : '#f2b544'
      : P.hover === b.id
        ? '#474d5b'
        : '#2c3039';
    rr(c, b.x, b.y, b.w, b.h, 12);
    c.fill();
    c.fillStyle = main ? '#1b1d23' : '#ece9e2';
    c.font = '600 22px system-ui,sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(main && last ? 'Done' : b.text, b.x + b.w / 2, b.y + b.h / 2);
  }
  tourTex.needsUpdate = true;
}
if (!store.get('tourDone', false)) tourStart();

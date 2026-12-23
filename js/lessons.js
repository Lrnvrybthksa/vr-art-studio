'use strict';
// lessons.js — The Learn tab lessons and the setup() helper that prepares each one.

// ================== lessons ==================
function setup(o) {
  if (S.mode === 'sculpt') setMode('paint');
  let rebuild = !!o.fresh;
  if (o.size && o.size !== S.canvasKey) {
    S.canvasKey = o.size;
    rebuild = true;
  }
  if (o.surface && o.surface !== S.surfaceKey) {
    S.surfaceKey = o.surface;
    rebuild = true;
  }
  if (o.palette) S.paletteSet = o.palette;
  if (o.brush) setBrush(o.brush);
  if (o.sizeM) S.sizeM = o.sizeM;
  if (o.color) setColor(o.color);
  S.grid = o.grid ?? 0;
  S.thirds = !!o.thirds;
  S.gray = false;
  const nr = 'ref' in o ? o.ref : S.ref === 'photo' ? 'photo' : 'none',
    refChanged = nr !== S.ref;
  S.ref = nr;
  if (o.puddle) S.puddle = [];
  if (rebuild) {
    createSurface();
    bringHere();
  } else if (refChanged) drawReference();
  applyOverlays();
  if (o.tab) S.tab = o.tab;
  P.dirty = true;
}
const LESSONS = [
  {
    t: 'Grip & arm movement',
    body: 'How you hold the brush changes the mark. Hold near the end of the handle for loose, sweeping strokes; choke up near the metal ferrule for control and detail.\nFor long lines, move your whole arm from the shoulder and keep your wrist fairly still — wrist-only strokes curve and wobble.\nPractice: fill the canvas with rows of long straight lines, then rows of loops, without stopping mid-stroke.',
    setup: () =>
      setup({
        size: 'large',
        surface: 'paper',
        brush: 'round',
        sizeM: 0.025,
        color: '#23379a',
        palette: 'Artist',
      }),
  },
  {
    t: 'Block in big shapes first',
    body: 'Beginners start with details and get lost. Experienced painters squint, find the 3–5 biggest shapes, and paint those first in flat color with the biggest brush that fits.\nOnly once every big shape is in place do you switch to smaller brushes. Save the sharpest details and brightest highlights for the very end.\nPractice: block in the sunset reference with a big flat brush in under 5 minutes.',
    setup: () =>
      setup({
        size: 'medium',
        surface: 'canvas',
        brush: 'flat',
        sizeM: 0.08,
        ref: 'sunset',
        palette: 'Artist',
      }),
  },
  {
    t: 'Value study (grays only)',
    body: 'Value is how light or dark something is, and it does most of the work in making a painting read.\nPaint the sphere with grays only and find its five zones: light side, halftone, core shadow (darkest band on the ball), reflected light (a slightly lighter rim in the shadow), and cast shadow.\nLater, flip on Value Check while painting in color to see if your lights and darks still separate.',
    setup: () =>
      setup({
        size: 'small',
        surface: 'paper',
        palette: 'Grays',
        brush: 'round',
        sizeM: 0.03,
        ref: 'sphere',
        color: PALETTES.Grays[8][1],
      }),
  },
  {
    t: 'Tint, shade & tone',
    body: 'Adding white makes a tint — lighter, but chalkier and cooler. Adding black makes a shade, which can look dull; many painters darken with a deep complementary color instead. Adding gray makes a tone, which calms a color down.\nPractice in the Mix tab: pick one paint, then use +White and +Black to make a five-step strip from light to dark, painting a swatch of each step.',
    setup: () => setup({ tab: 'mix', palette: 'Artist', color: '#d1271f' }),
  },
  {
    t: 'Complementary colors',
    body: 'Colors opposite each other on the color wheel — red & green, blue & orange, yellow & purple — cancel each other out when mixed, making rich browns and grays.\nA small dab of the opposite color is the natural way to calm a color that is too loud. Side by side instead of mixed, complements make each other look brighter.\nPractice: dab Ultramarine and Cadmium Orange into the puddle in different ratios.',
    setup: () => setup({ tab: 'mix', ref: 'colorwheel', puddle: true, palette: 'Artist' }),
  },
  {
    t: 'Grid method for murals',
    body: "This is how muralists scale a small sketch up to a whole wall. Put a grid over the reference, then mark the same number of cells on the wall with chalk lines (both grids are on now).\nCopy one cell at a time, only watching where lines enter and leave that cell's edges — this stops your brain from guessing the whole picture.\nLabel rows A, B, C and columns 1, 2, 3 so you don't get lost. Sketch in a light color first.",
    setup: () =>
      setup({
        size: 'mural',
        surface: 'brick',
        brush: 'ink',
        sizeM: 0.02,
        color: '#f7f5ef',
        grid: 6,
        ref: 'sunset',
      }),
  },
  {
    t: 'Working at mural scale',
    body: 'Big walls are painted from scaffolding or lifts, one section at a time. Muralists usually work from the top down, so drips never land on finished areas.\nEvery so often, climb down and walk back across the street — proportions that look right up close are often off from a distance.\nMix big batches of each color so it matches across the whole wall.\nPractice: on the building wall, use ▲ Climb up in the Canvas tab (or click the left stick).',
    setup: () =>
      setup({
        size: 'building',
        surface: 'brick',
        brush: 'spray',
        sizeM: 0.1,
        palette: 'Spray',
        color: '#1f6bff',
        grid: 8,
        ref: 'sunset',
      }),
  },
  {
    t: 'Spray can control',
    body: 'Distance controls softness: close (about a hand width) for crisp lines, farther back for soft fades.\nStart moving before you press the trigger and keep moving after you let go — stopping in one spot makes blobs and drips. Build color in several light passes. Outlines usually go last.\nPractice: spray lines at three distances, then a smooth fade from one color into another.',
    setup: () =>
      setup({
        size: 'mural',
        surface: 'concrete',
        brush: 'spray',
        sizeM: 0.08,
        palette: 'Spray',
        color: '#ff3e8a',
      }),
  },
  {
    t: 'Watercolor: light to dark',
    body: "Watercolor is transparent, so the paper is your white — you can't paint light on top of dark. Plan your highlights and leave them unpainted.\nStart with pale, watery washes over big areas, then layer darker glazes on top. Each layer stacks, so go lighter than you think.\nPractice: paint the flower reference in three passes — pale, medium, dark.",
    setup: () =>
      setup({
        size: 'small',
        surface: 'paper',
        brush: 'watercolor',
        sizeM: 0.05,
        ref: 'flower',
        color: '#2f7fc1',
        palette: 'Artist',
      }),
  },
  {
    t: 'Hatching & cross-hatching',
    body: 'Shading with lines: parallel strokes close together read darker, far apart read lighter. For deeper shadows add a second layer at an angle (cross-hatching), then a third.\nKeep strokes going the same direction across one surface, or curve them to follow the form.\nPractice: shade the sphere reference with the ink brush only — no smudging.',
    setup: () =>
      setup({
        size: 'sketch',
        surface: 'paper',
        brush: 'ink',
        sizeM: 0.003,
        color: '#1c1b1a',
        ref: 'sphere',
        palette: 'Artist',
      }),
  },
  {
    t: 'Charcoal: tone, smudge, lift, fix',
    body: "Start light: vine charcoal held on its side blocks in big areas of tone. Switch to compressed charcoal for the deepest darks, and a charcoal pencil for edges and small details.\nBlend with a finger for soft areas and a stump for small, precise ones — over-smudging goes muddy. Lift highlights with the kneaded eraser (dab, don't scrub). On toned paper, add white charcoal last.\nWhen you're done, spray fixative. Practice: the sphere on toned paper.",
    setup: () => {
      setup({
        size: 'small',
        surface: 'toned',
        brush: 'charcoal',
        sizeM: 0.03,
        color: CHAR.vine.color,
        palette: 'Drawing',
        ref: 'sphere',
      });
      S.char.type = 'vine';
      S.char.hold = 'side';
      S.tab = 'draw';
    },
  },
  {
    t: 'Drawing from your own photos',
    body: 'Load a photo in the Photo Ref tab. Turn on “Crop to canvas shape” and a grid — the grid shows on both the photo and your canvas — then copy cell by cell, just like the mural grid method.\nOr turn on the trace layer to see the photo faintly over your canvas. Switch it off often so you can see your own work.\nPro checks: flip the photo and mirror your canvas to catch mistakes your eye got used to, and use B&W to compare values.',
    setup: () => {
      S.tab = 'photo';
      S.grid = 4;
      S.refCrop = true;
      if (S.photos.length) {
        if (!curPhoto()) selectPhoto(S.photos[0].id);
        else drawReference();
      } else toast('Load a photo first — tap 📷 Load photo(s)');
      applyOverlays();
      P.dirty = true;
    },
  },
  {
    t: 'Composition: rule of thirds',
    body: 'Divide the canvas into thirds both ways (the pink overlay is on). Put your main subject near one of the four crossing points instead of dead center, and put horizons on a third line instead of the middle.\nIt\'s a starting point, not a law — but it fixes a lot of "boring" compositions.\nPractice: a quick landscape with the horizon on the lower third line and the sun on a crossing point.',
    setup: () => setup({ size: 'medium', thirds: true, palette: 'Artist' }),
  },
  {
    t: 'Step back & squint',
    body: "Painters step back from the easel constantly. Up close you see brushstrokes; from far away you see whether the picture actually works.\nSquinting blurs detail so only the big light and dark shapes remain — that's what reads from across a room.\nIn VR you can really do it: paint for a minute, walk back two or three meters, and squint. Flip on Value Check for a second opinion.",
    setup: () => {
      S.gray = false;
      applyOverlays();
    },
  },
  {
    t: 'Mural lettering',
    body: 'Classic wall lettering is built in layers:\n1) Sketch the letters lightly. 2) Fill with the main color. 3) Add a 3D block or drop shadow on the same side of every letter. 4) Cut clean outlines. 5) Add highlights on the side opposite the shadow.\nKeep letters the same height and spacing — guide lines help.\nPractice: recreate the CREATE reference on the concrete wall.',
    setup: () =>
      setup({
        size: 'mural',
        surface: 'concrete',
        brush: 'spray',
        sizeM: 0.06,
        palette: 'Spray',
        color: '#ffd400',
        ref: 'lettering',
        grid: 4,
      }),
  },
  {
    t: 'Fire & gunpowder art (digital)',
    body: "Some contemporary artists make “gunpowder drawings”: powder is laid out on big sheets on the floor and lit, and the bursts leave sooty explosions and scorched trails no one can fully control. Pyrography (wood-burning) is the calm cousin — a hot pen draws controlled scorch lines.\nHere it's all digital: lay the canvas flat, sprinkle powder thick for dark bursts and thin for soft smoke, connect areas with fuel lines, then light it. Try the ember pen on a wood panel.\nReal fire and gunpowder art is done only by trained pros with permits and fire safety — never at home.",
    setup: () => {
      if (S.mode === 'sculpt') setMode('paint');
      S.canvasKey = 'large';
      S.surfaceKey = 'paper';
      S.flat = true;
      createSurface();
      bringHere();
      if (!renderer.xr.isPresenting) camera.rotation.x = -0.75;
      S.sizeM = 0.08;
      setBrush('powder');
      S.tab = 'fire';
      P.dirty = true;
    },
  },
  {
    t: 'Glass blowing basics',
    body: "Glassblowers gather molten glass from the furnace on the end of a long blowpipe and keep it turning so gravity can't pull it lopsided. A puff of air starts a bubble; then they shape it with jacks (pinch a neck), wooden paddles (smooth and flatten) and by flaring the opening for vases and bowls.\nGlass stiffens fast as it cools, so they reheat it in the glory hole again and again. Finished pieces are annealed — cooled slowly — so they don't crack.\nPractice: blow a round bubble, pinch a neck near the pipe, then flare the far end into a vase.",
    setup: () => {
      setMode('glass');
      GL.tool = 'blow';
      S.tab = 'glass';
      P.dirty = true;
    },
  },
  {
    t: 'Sculpting: big forms first',
    body: "Sculptors rough out the big masses before any detail. Use a large Add or Grab tool for the main shape, turn the turntable often (look from every side, not just the front), then go smaller for features, and smooth last.\nAdding is usually safer than carving — it's easier to take a little away than to fix too much removed. For faces and figures, turn on Symmetry so both sides match.\nPractice: turn the ball into a simple head — grab a nose forward, carve eye sockets, add a brow.",
    setup: () => {
      newClay('ball');
      placeClay();
      S.sculptTool = 'grab';
      S.sculptR = 0.04;
      S.sym = true;
      setMode('sculpt');
      S.tab = 'sculpt';
    },
  },
];

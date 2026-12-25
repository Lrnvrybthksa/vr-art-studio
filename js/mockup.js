'use strict';
// mockup.js — Your painting on a photo of a real wall (planner → Mockup). You drag four corners onto the wall; the
// painting is bent to fit them and takes on the light and shadow of the wall.

const MOCK = Object.assign(
  { photo: null, corners: {}, blend: 0.6, through: true, use: true }, // corners: photo id → 4 × [x, y], 0–1 of the photo
  store.get('mock', {}),
);
const MOCK_BOX = [24, 132, 650, 556]; // where the photo shows in the menu: x, y, w, h
const mockCache = { small: null, src: null, pic: null, drag: null, corner: 0 };
const saveMock = () =>
  store.set('mock', {
    photo: MOCK.photo,
    corners: MOCK.corners,
    blend: MOCK.blend,
    through: MOCK.through,
    use: MOCK.use,
  });
const mockPhoto = () => S.photos.find((p) => p.id === MOCK.photo) || S.photos[0] || null;
// Corners in order: top left, top right, bottom right, bottom left. They start as a rectangle in the painting's shape.
function mockCorners(p) {
  const saved = MOCK.corners[p.id];
  if (saved) return saved;
  const shape = (surf.w / surf.h) * (p.img.height / p.img.width),
    w = shape > 1 ? 0.6 : 0.6 * shape,
    h = shape > 1 ? 0.6 / shape : 0.6,
    [l, t] = [0.5 - w / 2, 0.5 - h / 2];
  return [
    [l, t],
    [l + w, t],
    [l + w, t + h],
    [l, t + h],
  ];
}
// Four corners make a sensible wall only if you always turn the same way walking around them.
function cornersFine(q) {
  return q.every((a, i) => {
    const b = q[(i + 1) % 4],
      c = q[(i + 2) % 4];
    return (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]) > 1e-4;
  });
}
// The painting's pixels, small enough for the job. With `through`, unpainted parts are see-through.
function mockSource(size) {
  const key = [surf.rev, size, MOCK.through].join();
  if (mockCache.src?.key === key) return mockCache.src;
  const read = (c) => {
      const s = scaledCopy(c, size);
      return s.getContext('2d').getImageData(0, 0, s.width, s.height);
    },
    img = read(surf.disp),
    d = img.data;
  if (MOCK.through) {
    const b = read(surf.base).data;
    for (let i = 0; i < d.length; i += 4) {
      const diff = Math.abs(d[i] - b[i]) + Math.abs(d[i + 1] - b[i + 1]) + Math.abs(d[i + 2] - b[i + 2]);
      d[i + 3] = 255 * clamp((diff - 15) / 35);
    }
  }
  return (mockCache.src = { key, img });
}
// Numbers that take a point of the picture back to a point (0–1, 0–1) of the painting.
function cornersToUnit(q) {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q,
    dx1 = x1 - x2,
    dx2 = x3 - x2,
    sx = x0 - x1 + x2 - x3,
    dy1 = y1 - y2,
    dy2 = y3 - y2,
    sy = y0 - y1 + y2 - y3,
    det = dx1 * dy2 - dx2 * dy1,
    g = (sx * dy2 - dx2 * sy) / det,
    h = (dx1 * sy - sx * dy1) / det,
    a = x1 - x0 + g * x1,
    b = x3 - x0 + h * x3,
    d = y1 - y0 + g * y1,
    e = y3 - y0 + h * y3;
  // the inverse of the matrix [a b x0; d e y0; g h 1]
  return [
    e - y0 * h,
    x0 * h - b,
    b * y0 - x0 * e,
    y0 * g - d,
    a - x0 * g,
    x0 * d - a * y0,
    d * h - e * g,
    b * g - a * h,
    a * e - b * d,
  ];
}
// Draws the painting onto `photo` (a canvas), between the corners given in 0–1.
function warpPainting(photo, corners, src, blend) {
  const W = photo.width,
    H = photo.height,
    q = corners.map(([x, y]) => [x * W, y * H]),
    m = cornersToUnit(q),
    xs = q.map((p) => p[0]),
    ys = q.map((p) => p[1]),
    x0 = clamp(Math.floor(Math.min(...xs)), 0, W),
    y0 = clamp(Math.floor(Math.min(...ys)), 0, H),
    w = clamp(Math.ceil(Math.max(...xs)), 0, W) - x0,
    h = clamp(Math.ceil(Math.max(...ys)), 0, H) - y0;
  if (w < 1 || h < 1) return;
  const ctx = photo.getContext('2d'),
    out = ctx.getImageData(x0, y0, w, h),
    d = out.data,
    s = src.data,
    sw = src.width,
    sh = src.height,
    side = (a, b) => Math.hypot(q[a][0] - q[b][0], q[a][1] - q[b][1]),
    across = Math.max(side(0, 1), side(3, 2)),
    down = Math.max(side(0, 3), side(1, 2)),
    light = (i) => 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2],
    at = (px, py) => {
      const k = m[6] * px + m[7] * py + m[8];
      return [(m[0] * px + m[1] * py + m[2]) / k, (m[3] * px + m[4] * py + m[5]) / k];
    };
  // how bright the wall is on average, so only its lighter and darker spots change the paint
  let sum = 0,
    n = 0;
  for (let y = 0; y < h; y += 3)
    for (let x = 0; x < w; x += 3) {
      const [u, v] = at(x0 + x + 0.5, y0 + y + 0.5);
      if (u < 0 || v < 0 || u > 1 || v > 1) continue;
      sum += light((y * w + x) * 4);
      n++;
    }
  const mean = Math.max(8, sum / Math.max(1, n));
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const [u, v] = at(x0 + x + 0.5, y0 + y + 0.5),
        edge = clamp(Math.min(u, 1 - u) * across + 0.5) * clamp(Math.min(v, 1 - v) * down + 0.5);
      if (!(edge > 0)) continue;
      const fx = clamp(u * sw - 0.5, 0, sw - 1),
        fy = clamp(v * sh - 0.5, 0, sh - 1),
        ix = Math.min(sw - 2, Math.floor(fx)),
        iy = Math.min(sh - 2, Math.floor(fy)),
        ax = fx - ix,
        ay = fy - iy,
        i = (iy * sw + ix) * 4,
        o = (y * w + x) * 4,
        mix = (c) =>
          (s[i + c] * (1 - ax) + s[i + 4 + c] * ax) * (1 - ay) +
          (s[i + sw * 4 + c] * (1 - ax) + s[i + sw * 4 + 4 + c] * ax) * ay,
        alpha = (mix(3) / 255) * edge,
        shade = 1 + blend * (clamp(light(o) / mean, 0.25, 1.8) - 1);
      for (let c = 0; c < 3; c++) d[o + c] += (mix(c) * shade - d[o + c]) * alpha;
    }
  ctx.putImageData(out, x0, y0);
}
// The finished picture, or null while there is no photo or the corners are crossed.
function mockupPicture(size) {
  const p = mockPhoto();
  if (!p) return null;
  const q = mockCorners(p);
  if (!cornersFine(q)) return null;
  const c = scaledCopy(p.img, size);
  warpPainting(c, q, mockSource(Math.min(size, 1600)).img, MOCK.blend);
  return c;
}
async function saveMockup() {
  const c = mockupPicture(2048);
  if (!c)
    return toast(
      mockPhoto() ? 'The corners are crossed — move them back first' : 'Load a photo of a wall first',
    );
  const blob = await canvasBlob(c, 'image/jpeg', 0.92);
  if (!blob) return toast('Could not make the picture');
  downloadBlob(blob, 'mural-mockup-' + Date.now() + '.jpg');
  toast('Mockup saved to your downloads');
}

// loading a wall photo: like a reference photo, but it doesn't go up on the reference board
const wallInput = document.createElement('input');
wallInput.type = 'file';
wallInput.accept = 'image/*';
wallInput.style.display = 'none';
document.body.appendChild(wallInput);
wallInput.addEventListener('change', async () => {
  const f = wallInput.files[0];
  wallInput.value = '';
  if (f) await loadWallPhoto(f);
});
async function loadWallPhoto(blob) {
  const p = await addPhoto(blob, true, false);
  if (!p) return;
  MOCK.photo = p.id;
  saveMock();
  toast('Now drag the four corners onto the wall');
  P.dirty = true;
}
function pickWallPhoto() {
  if (renderer.xr.isPresenting) {
    SFX.error();
    return toast("The file picker can't open inside VR — load the photo on the page first");
  }
  wallInput.click();
}

function dragCorner(u, v, box, p) {
  const px = u * box[2],
    py = v * box[3],
    q = mockCorners(p).map((c) => [...c]);
  // a new press takes the nearest corner; after that it follows your hand
  if (mockCache.drag !== P.active) {
    mockCache.drag = P.active;
    const far = q.map(([x, y]) => Math.hypot(x * box[2] - px, y * box[3] - py));
    mockCache.corner = far.indexOf(Math.min(...far));
  }
  q[mockCache.corner] = [clamp(u), clamp(v)];
  MOCK.corners[p.id] = q;
  // forget the corners of photos that were removed
  for (const id in MOCK.corners) if (!S.photos.some((x) => x.id === id)) delete MOCK.corners[id];
  saveMock();
}
function drawPlanMock() {
  const [bx, by, bw, bh] = MOCK_BOX,
    p = mockPhoto(),
    x = 690;
  pc.fillStyle = '#23262d';
  rr(pc, bx, by, bw, bh, 12);
  pc.fill();
  if (!p)
    wrap(
      'See your painting on a real wall.\n1. Take a photo of the wall with your phone and get it onto this device.\n2. Load it here (outside VR).\n3. Drag the four corners onto the wall.\nThen save the picture and show it to the owner.',
      bx + 30,
      by + 60,
      bw - 60,
      32,
      22,
    );
  else {
    const k = Math.min(bw / p.img.width, bh / p.img.height),
      box = [
        bx + (bw - p.img.width * k) / 2,
        by + (bh - p.img.height * k) / 2,
        p.img.width * k,
        p.img.height * k,
      ],
      q = mockCorners(p),
      fine = cornersFine(q),
      key = [p.id, surf.rev, MOCK.blend, MOCK.through, q].join();
    if (mockCache.pic?.key !== key) mockCache.pic = { key, c: mockupPicture(650) || scaledCopy(p.img, 650) };
    pc.drawImage(mockCache.pic.c, ...box);
    const pts = q.map(([u, v]) => [box[0] + u * box[2], box[1] + v * box[3]]);
    pc.strokeStyle = fine ? '#f2b544' : '#ff5a4a';
    pc.lineWidth = 2;
    pc.beginPath();
    pts.forEach((c, i) => (i ? pc.lineTo(...c) : pc.moveTo(...c)));
    pc.closePath();
    pc.stroke();
    for (const c of pts) {
      pc.beginPath();
      pc.arc(c[0], c[1], 13, 0, TAU);
      pc.fillStyle = 'rgba(27,29,35,.55)';
      pc.fill();
      pc.lineWidth = 4;
      pc.stroke();
    }
    R('mock_drag', ...box, null, { onDrag: (u, v) => dragCorner(u, v, box, p) });
    if (!fine) label('Corners are crossed: drag them back', bx + 20, by + bh - 16, 20, '#ff8a7a');
  }
  button('mock_load', x, 132, 310, 54, '📷 Load a wall photo', pickWallPhoto, { font: 20 });
  S.photos.slice(0, 6).forEach((f, i) => {
    const fx = x + (i % 3) * 105,
      fy = 198 + Math.floor(i / 3) * 78,
      s = Math.min(92 / f.thumb.width, 64 / f.thumb.height);
    pc.fillStyle = f === p ? '#f2b544' : '#23262d';
    rr(pc, fx, fy, 100, 72, 8);
    pc.fill();
    pc.drawImage(
      f.thumb,
      fx + 50 - (f.thumb.width * s) / 2,
      fy + 36 - (f.thumb.height * s) / 2,
      f.thumb.width * s,
      f.thumb.height * s,
    );
    R('mock_ph' + i, fx, fy, 100, 72, () => {
      MOCK.photo = f.id;
      saveMock();
    });
  });
  label('Light and texture of the wall: ' + Math.round(MOCK.blend * 100) + '%', x, 382, 17, '#ece9e2');
  slider(
    'mock_blend',
    x + 10,
    388,
    290,
    '',
    '',
    MOCK.blend,
    (u) => {
      MOCK.blend = u;
      saveMock();
    },
    x,
  );
  const flip = (id, y, on, key, name, sub) =>
    button(
      id,
      x,
      y,
      310,
      56,
      name + ': ' + (on ? 'ON' : 'OFF'),
      () => {
        MOCK[key] = !on;
        saveMock();
      },
      { active: on, font: 18, sub, subFont: 14, sound: 'toggle' },
    );
  flip(
    'mock_thru',
    446,
    MOCK.through,
    'through',
    'Only the paint',
    'the real wall shows where you left it empty',
  );
  flip('mock_use', 512, MOCK.use, 'use', 'In the proposal', 'instead of the painting alone');
  button('mock_save', x, 578, 310, 60, 'Save the picture', saveMockup, { font: 21, sound: 'none' });
  wrap('Painting changed? The mockup follows by itself.', x, 664, 310, 22, 15, '#a9a59c');
}

'use strict';
// select.js — Tools that act on the canvas instead of painting: lasso (move, resize, turn part of a painting),
// text (names, titles, signatures), placing a photo on a layer, and the color picker.
//
// A "piece" is a small picture floating over the active layer. While you move it, every change starts again from
// surf.pre (the copy of the layer that snapshot() keeps for Undo), so the pixels never wear out from being moved
// many times, and one Undo puts everything back.

const TOUCH_TOOLS = { lasso: 1, text: 1, pick: 1 };
const TOOL_RING = 0.006; // size of the aiming ring for these tools (meters)

// SEL.piece: { img, k, w, h, x, y, s, rot, flip, path, hole, text, … } — x,y is its center on the canvas in pixels
const SEL = { piece: null, mode: '', lasso: [], ox: 0, oy: 0 };

// ---------- outline ----------
const SEL_MAX = 400;
const selLine = new THREE.LineLoop(
  new THREE.BufferGeometry().setAttribute(
    'position',
    new THREE.BufferAttribute(new Float32Array(SEL_MAX * 3), 3),
  ),
  new THREE.LineBasicMaterial({ color: '#e0218a' }),
);
selLine.frustumCulled = false;
selLine.visible = false;
surfMesh.add(selLine);
function showOutline(points) {
  const pos = selLine.geometry.attributes.position,
    step = Math.max(1, Math.ceil(points.length / SEL_MAX));
  let n = 0;
  for (let i = 0; i < points.length; i += step) {
    const [x, y] = points[i];
    pos.setXYZ(n++, (x / surf.pxW - 0.5) * surf.w, (0.5 - y / surf.pxH) * surf.h, 0.003);
  }
  pos.needsUpdate = true;
  selLine.geometry.setDrawRange(0, n);
  selLine.visible = n > 1;
}
// A point of the piece (measured from its center) → where that is on the canvas now.
function piecePoint(p, [dx, dy]) {
  const x = dx * p.s * (p.flip ? -1 : 1),
    y = dy * p.s,
    c = Math.cos(p.rot),
    s = Math.sin(p.rot);
  return [p.x + x * c - y * s, p.y + x * s + y * c];
}
const pieceOutline = (p) => p.path.map((q) => piecePoint(p, q));
function insidePath(path, x, y) {
  let inside = false;
  for (let i = 0, j = path.length - 1; i < path.length; j = i++) {
    const [xi, yi] = path[i],
      [xj, yj] = path[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function pathBounds(path) {
  const b = { x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9 };
  for (const [x, y] of path) {
    b.x0 = Math.min(b.x0, x);
    b.y0 = Math.min(b.y0, y);
    b.x1 = Math.max(b.x1, x);
    b.y1 = Math.max(b.y1, y);
  }
  return b;
}
const joinBounds = (a, b) =>
  !a
    ? { ...b }
    : {
        x0: Math.min(a.x0, b.x0),
        y0: Math.min(a.y0, b.y0),
        x1: Math.max(a.x1, b.x1),
        y1: Math.max(a.y1, b.y1),
      };
function tracePath(ctx, path) {
  ctx.beginPath();
  path.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
}

// ---------- pieces ----------
// Has anything else changed the canvas since we last touched it? (another brush stroke, Undo, a new canvas…)
const canvasState = () =>
  [surf.undo.length, surf.redo.length, surf.active, surf.pxW, surf.pxH, S.canvasKey].join();
function pieceValid() {
  const p = SEL.piece;
  return !!p && surf.pend === p.pend && canvasState() === p.state;
}
const activePiece = () => (pieceValid() ? SEL.piece : null);
function remember(p) {
  p.pend = surf.pend;
  p.state = canvasState();
}
function newPiece(p) {
  dropPiece();
  SEL.piece = { s: 1, k: 1, rot: 0, flip: false, hole: null, started: false, last: null, sent: null, ...p };
  remember(SEL.piece);
  showOutline(pieceOutline(SEL.piece));
  P.dirty = true;
  return SEL.piece;
}
// Let go of the piece: it simply stays where it is, because it is already drawn on the layer.
function dropPiece() {
  const p = SEL.piece;
  landPiece(p);
  SEL.piece = null;
  selLine.visible = false;
  if (p) {
    if (p.state.split(',').slice(2).join() === canvasState().split(',').slice(2).join()) sharePiece(p);
    P.dirty = true;
  }
}
// Redraw the layer around the piece: old pixels back, hole cut out, piece drawn in its new place.
function drawPiece() {
  const p = SEL.piece,
    c = surf.ctx;
  if (!p.started) {
    snapshot();
    p.started = true;
    remember(p);
    if (p.hole) p.last = pathBounds(p.hole);
  }
  const outline = pieceOutline(p),
    now = pathBounds(outline),
    r = joinBounds(p.last, now);
  p.last = now;
  const x = clamp(Math.floor(r.x0) - 2, 0, surf.pxW),
    y = clamp(Math.floor(r.y0) - 2, 0, surf.pxH),
    w = clamp(Math.ceil(r.x1) + 2, 0, surf.pxW) - x,
    h = clamp(Math.ceil(r.y1) + 2, 0, surf.pxH) - y;
  showOutline(outline);
  if (w <= 0 || h <= 0) return;
  c.save();
  c.globalAlpha = 1;
  c.globalCompositeOperation = 'source-over';
  c.beginPath();
  c.rect(x, y, w, h);
  c.clip();
  c.clearRect(x, y, w, h);
  c.drawImage(surf.pre, x, y, w, h, x, y, w, h);
  if (p.hole) {
    c.save();
    tracePath(c, p.hole);
    c.clip();
    // the bottom layer shows clean paper through the hole; upper layers become see-through
    if (surf.active === 0) c.drawImage(surf.base, x, y, w, h, x, y, w, h);
    else c.clearRect(x, y, w, h);
    c.restore();
  }
  if (!p.gone) {
    c.translate(p.x, p.y);
    c.rotate(p.rot);
    c.scale(p.s * p.k * (p.flip ? -1 : 1), p.s * p.k);
    c.imageSmoothingQuality = 'high';
    c.drawImage(p.img, -p.img.width / 2, -p.img.height / 2);
  }
  c.restore();
  dirtyRect(x, y, x + w, y + h);
  p.sent = joinBounds(p.sent, { x0: x, y0: y, x1: x + w, y1: y + h });
}
// Dragging a big piece: redrawing millions of pixels every frame would stutter. So the piece is taken off the canvas
// once, hovers as its own picture while you move it, and is drawn into the painting when you let go.
const FLOAT_PX = 2e5;
const floater = new THREE.Mesh(
  new THREE.PlaneGeometry(1, 1),
  new THREE.MeshBasicMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  }),
);
floater.position.z = 0.002;
floater.visible = false;
surfMesh.add(floater);
function floatPiece(p) {
  const b = pathBounds(pieceOutline(p));
  if (p.floating || (b.x1 - b.x0) * (b.y1 - b.y0) < FLOAT_PX) return !!p.floating;
  p.gone = true;
  drawPiece();
  p.gone = false;
  p.floating = true;
  const t = new THREE.CanvasTexture(p.img);
  t.colorSpace = THREE.SRGBColorSpace;
  floater.material.map = t;
  floater.material.opacity = surf.layers[surf.active].opacity;
  floater.material.needsUpdate = true;
  floater.visible = true;
  return true;
}
function placeFloater(p) {
  const k = (p.s * p.k * surf.w) / surf.pxW;
  floater.position.x = (p.x / surf.pxW - 0.5) * surf.w;
  floater.position.y = (0.5 - p.y / surf.pxH) * surf.h;
  floater.rotation.z = -p.rot;
  floater.scale.set(p.img.width * k * (p.flip ? -1 : 1), p.img.height * k, 1);
  showOutline(pieceOutline(p));
}
function landPiece(p) {
  if (!p || !p.floating) return;
  p.floating = false;
  floater.visible = false;
  floater.material.map.dispose();
  floater.material.map = null;
  if (pieceValid()) drawPiece();
}
// Every edit goes through here: editPiece(p => p.s = 2)
function editPiece(change) {
  const p = activePiece();
  if (!p) return false;
  change(p);
  if (p.floating) placeFloater(p);
  else drawPiece();
  P.dirty = true;
  return true;
}
const scalePiece = (k) => editPiece((p) => (p.s = clamp(p.s * k, 0.1, 8)));
function deletePiece() {
  if (!editPiece((p) => (p.gone = true))) return;
  dropPiece();
  SFX.paper();
}
function duplicatePiece() {
  const p = activePiece();
  if (!p) return;
  if (!p.started) drawPiece();
  sharePiece(p);
  // a new undo step, starting from the canvas with the first copy already on it
  snapshot();
  p.hole = null;
  p.last = null;
  remember(p);
  const d = Math.min(surf.pxW, surf.pxH) * 0.05;
  editPiece((q) => {
    q.x += d;
    q.y += d;
  });
  toast('Copied — drag the copy where you want it');
}
// Send the changed part of the picture to a friend in the same room.
function sharePiece(p) {
  const b = p.sent;
  p.sent = null;
  if (!b || !MP.conn || MP.applying) return;
  const w = b.x1 - b.x0,
    h = b.y1 - b.y0;
  composite(b.x0, b.y0, w, h);
  const c = mkCanvas(w, h);
  c.getContext('2d').drawImage(surf.disp, b.x0, b.y0, w, h, 0, 0, w, h);
  mpSend({
    t: 'patch',
    x: b.x0 / surf.pxW,
    y: b.y0 / surf.pxH,
    w: w / surf.pxW,
    h: h / surf.pxH,
    img: c.toDataURL('image/jpeg', 0.9),
  });
}

// ---------- lasso ----------
// On the bottom layer the paint and the paper are one picture. Make the pixels that still look like plain paper
// see-through, so only the paint moves and not a patch of paper with it.
function removePaper(c, x, y, w, h) {
  const img = c.getImageData(0, 0, w, h),
    d = img.data,
    paper = surf.bctx.getImageData(x, y, w, h).data;
  for (let i = 0; i < d.length; i += 4) {
    const diff = Math.max(
      Math.abs(d[i] - paper[i]),
      Math.abs(d[i + 1] - paper[i + 1]),
      Math.abs(d[i + 2] - paper[i + 2]),
    );
    if (diff < 18) d[i + 3] *= diff < 3 ? 0 : diff / 18;
  }
  c.putImageData(img, 0, 0);
}
function liftLasso(path) {
  path = path.map(([x, y]) => [clamp(x, 0, surf.pxW), clamp(y, 0, surf.pxH)]);
  const b = pathBounds(path),
    x = Math.floor(b.x0),
    y = Math.floor(b.y0),
    w = Math.ceil(b.x1) - x,
    h = Math.ceil(b.y1) - y;
  if (path.length < 3 || w < 6 || h < 6) return false; // just a tap
  const img = mkCanvas(w, h),
    c = img.getContext('2d');
  c.translate(-x, -y);
  tracePath(c, path);
  c.clip();
  c.drawImage(surf.canvas, 0, 0);
  if (surf.active === 0) removePaper(c, x, y, w, h);
  const cx = x + w / 2,
    cy = y + h / 2;
  newPiece({ img, x: cx, y: cy, hole: path, path: path.map(([px, py]) => [px - cx, py - cy]) });
  return true;
}
const rectPath = (w, h) => [
  [-w / 2, -h / 2],
  [w / 2, -h / 2],
  [w / 2, h / 2],
  [-w / 2, h / 2],
];

// ---------- text ----------
const TEXT_FONTS = [
  ['Clean', '600', 'system-ui,sans-serif'],
  ['Classic', '400', 'Georgia,"Noto Serif",serif'],
  ['Script', '700', '"Dancing Script","Segoe Script","Brush Script MT","Snell Roundhand",cursive'],
  ['Typewriter', '400', '"Courier New","Droid Sans Mono",monospace'],
  ['Heavy', '900', 'Impact,"Arial Black",system-ui,sans-serif'],
];
const TEXT = Object.assign(
  { str: '', font: 2, size: 0.05, caps: true, typing: false },
  store.get('text', {}),
);
const saveText = () => store.set('text', { str: TEXT.str, font: TEXT.font, size: TEXT.size });
// Draws the words onto their own small picture, sharper than needed so making it bigger later still looks good.
function textImage() {
  const [, weight, family] = TEXT_FONTS[TEXT.font],
    want = TEXT.size * surf.ppm;
  let px = clamp(want * 2, 48, 400);
  const c = mkCanvas(8, 8).getContext('2d'),
    font = () => `${weight} ${px}px ${family}`;
  c.font = font();
  const width = c.measureText(TEXT.str).width;
  if (width > 3500) px *= 3500 / width;
  c.font = font();
  c.canvas.width = Math.ceil(c.measureText(TEXT.str).width + px * 0.5);
  c.canvas.height = Math.ceil(px * 1.5);
  c.font = font();
  c.fillStyle = S.color;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(TEXT.str, c.canvas.width / 2, c.canvas.height / 2);
  const k = want / px;
  return { img: c.canvas, k, path: rectPath(c.canvas.width * k, c.canvas.height * k), color: S.color };
}
// The words, font, size or color changed: update the text you just placed, if it is still selected.
function textChanged() {
  saveText();
  P.dirty = true;
  const p = activePiece();
  if (p && p.text && TEXT.str) editPiece((q) => Object.assign(q, textImage()));
}
function typeKey(k) {
  if (k === 'back') TEXT.str = TEXT.str.slice(0, -1);
  else if (TEXT.str.length < 40) TEXT.str += k;
  textChanged();
}

// ---------- a photo on the layer ----------
function placePhoto() {
  const ph = curPhoto();
  if (!ph) {
    toast('Load a photo first (Photo Ref tab)');
    SFX.error();
    return;
  }
  const img = scaledCopy(ph.img, 2048),
    k = Math.min((surf.pxW * 0.6) / img.width, (surf.pxH * 0.6) / img.height);
  setBrush('lasso');
  newPiece({
    img,
    k,
    x: surf.pxW / 2,
    y: surf.pxH / 2,
    path: rectPath(img.width * k, img.height * k),
  });
  drawPiece();
  toast('Photo placed — drag it, or use Size and Turn');
}
// Photo see-through on top, and an empty layer to draw on, so the lines stay separate from the photo.
function startTracing() {
  if (!curPhoto()) {
    toast('Load a photo first (Photo Ref tab)');
    SFX.error();
    return;
  }
  const on = !S.layer.on;
  S.layer.on = on;
  if (on) {
    const empty = surf.active || (surf.layers.length > 1 ? 1 : 0);
    if (!empty) setLayer(1);
    if (TOUCH_TOOLS[S.brush]) setBrush('pencil');
    toast('Trace away! You are drawing on Layer ' + (surf.active + 1));
  } else toast('Photo hidden — your lines stay');
  applyOverlays();
}

// ---------- color picker ----------
const PICK = { back: 'round', hex: null };
const pickCard = new THREE.Mesh(
  new THREE.CircleGeometry(1, 32),
  new THREE.MeshBasicMaterial({ toneMapped: false }),
);
pickCard.add(new THREE.Mesh(new THREE.RingGeometry(1, 1.12, 32), basic('#ffffff')));
pickCard.visible = false;
scene.add(pickCard);
function colorAt(ctx, x, y) {
  const c = ctx.canvas,
    d = ctx.getImageData(clamp(Math.floor(x), 0, c.width - 1), clamp(Math.floor(y), 0, c.height - 1), 1, 1);
  return rgbToHex(d.data[0] / 255, d.data[1] / 255, d.data[2] / 255);
}
function pickStart() {
  if (S.brush !== 'pick') PICK.back = S.brush;
  setBrush('pick');
  toast('Color picker: point at a color, hold to preview, let go to take it');
}
// Show the color under the pointer on a round card floating just above that spot.
function pickPreview(hex, at, faces) {
  PICK.hex = hex;
  pickCard.material.color.set(hex);
  pickCard.scale.setScalar(renderer.xr.isPresenting ? 0.022 : 0.03);
  faces.getWorldQuaternion(pickCard.quaternion);
  tV.set(0, 0.055, 0.02).applyQuaternion(pickCard.quaternion);
  pickCard.position.copy(at).add(tV);
  pickCard.visible = true;
}
function pickEnd() {
  pickCard.visible = false;
  if (!PICK.hex) return;
  setColor(PICK.hex);
  addRecent(PICK.hex);
  PICK.hex = null;
  toast('Picked ' + S.color);
  SFX.click();
  setBrush(PICK.back);
}
// The reference board works too: returns what the ray hits there, or null.
const refHit = () => (refRoot.visible ? ray.intersectObject(refMesh, false)[0] : null);
const refColor = (h) => colorAt(refCtx, h.uv.x * refCanvas.width, (1 - h.uv.y) * refCanvas.height);

// ---------- pressing on the canvas ----------
// paintAt() hands over to this while one of these tools is selected; endStroke() calls touchToolEnd().
function touchToolAt(p) {
  const x = p.u * surf.pxW,
    y = (1 - p.v) * surf.pxH,
    first = !stroke.active;
  stroke.active = true;
  if (S.brush === 'pick') {
    uvToWorld(x, y, tV);
    pickPreview(colorAt(surf.dctx, x, y), tV.clone(), surfMesh);
    return;
  }
  if (first) {
    const piece = activePiece();
    if (piece && insidePath(pieceOutline(piece), x, y)) {
      SEL.mode = 'move';
      SEL.ox = piece.x - x;
      SEL.oy = piece.y - y;
    } else if (S.brush === 'lasso') {
      dropPiece();
      SEL.mode = 'draw';
      SEL.lasso = [];
    } else if (TEXT.str.trim()) {
      newPiece({ x, y, text: true, ...textImage() });
      drawPiece();
      SEL.mode = 'move';
      SEL.ox = SEL.oy = 0;
    } else {
      SEL.mode = '';
      S.tab = 'create';
      P.dirty = true;
      toast('Type something first, in the Create tab');
    }
    SEL.x = x;
    SEL.y = y;
  }
  if (SEL.mode === 'draw') {
    const l = SEL.lasso,
      q = l[l.length - 1];
    if (!q || Math.hypot(x - q[0], y - q[1]) > 3) {
      l.push([x, y]);
      showOutline(l);
    }
  } else if (SEL.mode === 'move' && Math.hypot(x - SEL.x, y - SEL.y) > 0.5) {
    SEL.x = x;
    SEL.y = y;
    if (activePiece()) floatPiece(SEL.piece);
    editPiece((q) => {
      q.x = x + SEL.ox;
      q.y = y + SEL.oy;
    });
  }
}
function touchToolEnd() {
  stroke.active = false;
  if (S.brush === 'pick') return pickEnd();
  if (SEL.mode === 'draw') {
    if (liftLasso(SEL.lasso)) toast('Selected — drag to move · stick ↕ or the Create tab to resize');
    else selLine.visible = false;
  } else if (SEL.piece) {
    landPiece(SEL.piece);
    sharePiece(SEL.piece);
  }
  SEL.mode = '';
}
function selectTick() {
  const p = SEL.piece;
  if (!p) return;
  if (!pieceValid() || (S.brush !== 'lasso' && S.brush !== 'text') || S.mode !== 'paint') dropPiece();
  else if (p.text && p.color !== S.color) textChanged();
}

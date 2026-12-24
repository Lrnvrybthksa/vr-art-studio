'use strict';
// autosave.js — Quietly saves the current canvas (every layer) to the device so a crash or dead battery doesn't lose work.
// It saves at most every 30 s while you paint, and right away when you take the headset off or leave the page.
// On the next launch the canvas comes back exactly as it was.

// ready: false until we've tried restoring, so a blank startup canvas can never overwrite your save.
const AUTO = { last: 0, saving: false, savedAt: 0, interval: 30000, ready: false };
// A description of the live canvas as it is saved: yours is 'current', city walls are 'city_…' (see city.js).
function canvasRecord() {
  return {
    id: CITY.wall ? 'city_' + CITY.wall.id : 'current',
    time: Date.now(),
    canvasKey: surf.key,
    surfaceKey: surf.paperKey,
    frame: S.frame,
    mat: S.mat,
    matW: S.matW,
    currentId: S.currentId,
    active: surf.active,
    thumb: CITY.wall ? scaledCopy(surf.disp, 1024) : null,
    layers: [],
  };
}
// Turns the layers into image files and stores them with rec, one canvas after the other. True if it worked.
let saveQueue = Promise.resolve();
function saveCanvas(rec, layers) {
  return (saveQueue = saveQueue.then(async () => {
    try {
      // only layers painted since the last save are encoded again; the others reuse their last image
      const out = [];
      for (const L of layers) {
        if (L.changed !== false || !L.saved) {
          L.changed = false;
          L.saved = null;
          L.saved = await canvasBlob(L.canvas, 'image/png');
          if (!L.saved) throw new Error('could not encode');
        }
        out.push({ png: L.saved, visible: L.visible, opacity: L.opacity });
      }
      if (rec.thumb) rec.thumb = await canvasBlob(rec.thumb, 'image/jpeg', 0.9);
      rec.layers = out;
      if (rec.id !== 'current' || S.set.autosave) await DB.req('autosave', 'readwrite', (s) => s.put(rec));
      return true;
    } catch (e) {
      for (const L of layers) L.changed = true;
      return false;
    }
  }));
}
async function autosaveNow() {
  if (!AUTO.ready || AUTO.saving || !autosaveDirty || !DB.db || !(S.set.autosave || CITY.wall)) return;
  AUTO.saving = true;
  autosaveDirty = false;
  const w = CITY.wall,
    rec = canvasRecord();
  if (await saveCanvas(rec, surf.layers.slice())) {
    AUTO.savedAt = rec.time;
    if (w && CITY.wall === w) CITY.recs[w.id] = rec;
  } else autosaveDirty = true;
  AUTO.saving = false;
  AUTO.last = performance.now();
}
function autosaveTick() {
  if (autosaveDirty && !stroke.active && performance.now() - AUTO.last > AUTO.interval) autosaveNow();
}
// Opens the pictures of every layer. A missing extra layer stays empty; without the first one there is nothing to show.
async function recordPictures(rec) {
  return Promise.all(
    rec.layers.map((r, i) =>
      createImageBitmap(r.png).catch((e) => {
        if (i === 0) throw e;
        return null;
      }),
    ),
  );
}
function drawLayers(rec, pics) {
  rec.layers.forEach((r, i) => {
    if (!surf.layers[i]) surf.layers.push(makeLayer());
    const L = surf.layers[i];
    if (pics[i]) {
      L.ctx.drawImage(pics[i], 0, 0, surf.pxW, surf.pxH);
      pics[i].close();
    }
    L.visible = r.visible !== false;
    L.opacity = r.opacity ?? 1;
  });
  const a = clamp(rec.active | 0, 0, surf.layers.length - 1);
  surf.active = a;
  surf.canvas = surf.layers[a].canvas;
  surf.ctx = surf.layers[a].ctx;
  surf.full = true;
  composite(0, 0, surf.pxW, surf.pxH);
  resetHistory();
}
// Makes a saved canvas of yours the live one again.
function putRecord(rec, pics) {
  S.canvasKey = SIZES[rec.canvasKey] ? rec.canvasKey : 'medium';
  S.surfaceKey = rec.surfaceKey || 'canvas';
  S.frame = rec.frame || 'none';
  S.mat = rec.mat || 'none';
  S.matW = rec.matW || 0.05;
  createSurface();
  drawLayers(rec, pics);
  S.currentId = library.some((x) => x.id === rec.currentId) ? rec.currentId : null;
}
async function autosaveRestore() {
  try {
    if (!S.set.autosave) return false;
    let rec = null;
    try {
      rec = await DB.req('autosave', 'readonly', (s) => s.get('current'));
    } catch (e) {}
    if (!rec || !rec.layers || !rec.layers.length) return false;
    putRecord(rec, await recordPictures(rec));
    bringHere();
    autosaveDirty = false;
    AUTO.savedAt = rec.time;
    const mins = Math.round((Date.now() - rec.time) / 60000);
    toast(
      'Welcome back — restored your canvas from ' +
        (mins < 1 ? 'just now' : mins < 60 ? mins + ' min ago' : Math.round(mins / 60) + ' h ago'),
    );
    P.dirty = true;
    return true;
  } catch (e) {
    return false; // the saved picture can't be read
  } finally {
    AUTO.ready = true;
    AUTO.last = performance.now();
  }
}
function autosaveAgo() {
  if (!AUTO.savedAt) return 'not yet';
  const s = (Date.now() - AUTO.savedAt) / 1000;
  return s < 60 ? 'just now' : s < 3600 ? Math.round(s / 60) + ' min ago' : Math.round(s / 3600) + ' h ago';
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') autosaveNow();
});
addEventListener('pagehide', () => autosaveNow());

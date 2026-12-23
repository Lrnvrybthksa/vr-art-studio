'use strict';
// autosave.js — Quietly saves the current canvas (every layer) to the device so a crash or dead battery doesn't lose work.
// It saves at most every 30 s while you paint, and right away when you take the headset off or leave the page.
// On the next launch the canvas comes back exactly as it was.

// ready: false until we've tried restoring, so a blank startup canvas can never overwrite your save.
const AUTO = { last: 0, saving: false, savedAt: 0, interval: 30000, ready: false };
async function autosaveNow() {
  if (!AUTO.ready || !S.set.autosave || AUTO.saving || !autosaveDirty || !DB.db) return;
  AUTO.saving = true;
  autosaveDirty = false;
  try {
    // only layers painted since the last save are encoded again; the others reuse their last image
    const layers = [];
    for (const L of surf.layers) {
      if (L.changed !== false || !L.saved) {
        L.changed = false;
        L.saved = await canvasBlob(L.canvas, 'image/png');
      }
      layers.push({ png: L.saved, visible: L.visible, opacity: L.opacity });
    }
    const rec = {
      id: 'current',
      time: Date.now(),
      canvasKey: S.canvasKey,
      surfaceKey: S.surfaceKey,
      frame: S.frame,
      mat: S.mat,
      matW: S.matW,
      currentId: S.currentId,
      layers,
      active: surf.active,
    };
    await DB.req('autosave', 'readwrite', (s) => s.put(rec));
    AUTO.savedAt = rec.time;
  } catch (e) {
    autosaveDirty = true;
    for (const L of surf.layers) L.changed = true;
  }
  AUTO.saving = false;
  AUTO.last = performance.now();
}
function autosaveTick() {
  if (autosaveDirty && !stroke.active && performance.now() - AUTO.last > AUTO.interval) autosaveNow();
}
async function autosaveRestore() {
  try {
    if (!S.set.autosave) return false;
    let rec = null;
    try {
      rec = await DB.req('autosave', 'readonly', (s) => s.get('current'));
    } catch (e) {}
    if (!rec || !rec.layers || !rec.layers.length) return false;
    S.canvasKey = SIZES[rec.canvasKey] ? rec.canvasKey : 'medium';
    S.surfaceKey = rec.surfaceKey || 'canvas';
    S.frame = rec.frame || 'none';
    S.mat = rec.mat || 'none';
    S.matW = rec.matW || 0.05;
    createSurface();
    for (let i = 0; i < rec.layers.length; i++) {
      const r = rec.layers[i];
      if (!surf.layers[i]) surf.layers.push(makeLayer());
      const L = surf.layers[i];
      try {
        const b = await createImageBitmap(r.png);
        if (i > 0) L.ctx.clearRect(0, 0, surf.pxW, surf.pxH);
        L.ctx.drawImage(b, 0, 0, surf.pxW, surf.pxH);
        b.close();
      } catch (e) {
        if (i === 0) return false;
      }
      L.visible = r.visible !== false;
      L.opacity = r.opacity ?? 1;
    }
    const a = clamp(rec.active | 0, 0, surf.layers.length - 1);
    surf.active = a;
    surf.canvas = surf.layers[a].canvas;
    surf.ctx = surf.layers[a].ctx;
    surf.full = true;
    composite(0, 0, surf.pxW, surf.pxH);
    S.currentId = library.some((x) => x.id === rec.currentId) ? rec.currentId : null;
    resetHistory();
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

'use strict';
// backup.js — All your art in one file (Save & Share tab), to keep somewhere safe or move to another device.
//
// The file: "OPENSTUDIO1\n", the length of the list (4 bytes), the list as JSON, then all pictures one after another.
// In the list, a picture is written as { __blob: its number }. Loading a backup only adds; it never replaces your art.

const BACKUP_MAGIC = 'OPENSTUDIO1\n';
const BACKUP_STORES = ['pieces', 'refs', 'media', 'autosave'];
const BACKUP = { videos: false, busy: false };
const isBlobId = (v) => v && typeof v === 'object' && Number.isInteger(v.__blob);

async function makeBackup(videos = BACKUP.videos) {
  await autosaveNow();
  await saveQueue;
  const blobs = [],
    swap = (v) => {
      if (v instanceof Blob) return { __blob: blobs.push(v) - 1 };
      if (Array.isArray(v)) return v.map(swap);
      if (v && typeof v === 'object')
        return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, swap(x)]));
      return v;
    },
    list = { version: 1, time: Date.now(), stores: {}, local: {} };
  for (const name of BACKUP_STORES) {
    if (name === 'media' && !videos) continue;
    list.stores[name] = await DB.req(name, 'readonly', (s) => s.getAll());
  }
  // your canvas as it is now, also when autosave is off or you are painting a city wall
  let now = CITY.wall ? CITY.stash : null;
  if (!CITY.wall) {
    now = canvasRecord();
    now.layers = await Promise.all(
      surf.layers.map(async (L) => ({
        png: await canvasBlob(L.canvas, 'image/png'),
        visible: L.visible,
        opacity: L.opacity,
      })),
    );
  }
  if (now?.layers.every((l) => l.png instanceof Blob))
    list.stores.autosave = [...list.stores.autosave.filter((r) => r.id !== 'current'), now];
  list.stores = swap(list.stores);
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k.startsWith('openstudio_')) list.local[k] = localStorage.getItem(k);
  }
  list.blobs = blobs.map((b) => [b.size, b.type]);
  const json = new TextEncoder().encode(JSON.stringify(list)),
    size = new DataView(new ArrayBuffer(4));
  size.setUint32(0, json.length);
  return new Blob([BACKUP_MAGIC, size.buffer, json, ...blobs], { type: 'application/octet-stream' });
}
// Reads a backup file and checks that all of it is there. Throws if it isn't a complete backup.
async function readBackup(file) {
  const head = BACKUP_MAGIC.length;
  if ((await file.slice(0, head).text()) !== BACKUP_MAGIC) throw new Error('not a backup');
  const n = new DataView(await file.slice(head, head + 4).arrayBuffer()).getUint32(0),
    list = JSON.parse(await file.slice(head + 4, head + 4 + n).text());
  if (list.version !== 1) throw new Error('unknown version');
  let at = head + 4 + n;
  const blobs = list.blobs.map(([size, type]) => {
    const b = file.slice(at, at + size, type);
    at += size;
    return b;
  });
  if (at !== file.size) throw new Error('the file is cut off');
  const swap = (v) => {
    if (isBlobId(v)) {
      if (!blobs[v.__blob]) throw new Error('a picture is missing');
      return blobs[v.__blob];
    }
    if (Array.isArray(v)) return v.map(swap);
    if (v && typeof v === 'object')
      return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, swap(x)]));
    return v;
  };
  list.cityProgress = JSON.parse(list.local.openstudio_city || '{}');
  for (const name of BACKUP_STORES)
    list.stores[name] = (list.stores[name] || []).filter((r) => r && typeof r.id === 'string').map(swap);
  return list;
}
const sameBytes = async (a, b) => {
  if (!a || !b || a.size !== b.size) return false;
  const [x, y] = [new Uint8Array(await a.arrayBuffer()), new Uint8Array(await b.arrayBuffer())];
  return x.every((v, i) => v === y[i]);
};
// A saved canvas with all its layers → one finished piece for the library.
async function recordToPiece(rec) {
  const pics = await recordPictures(rec),
    c = mkCanvas(pics[0].width, pics[0].height),
    x = c.getContext('2d');
  pics.forEach((p, i) => {
    if (!p || rec.layers[i].visible === false) return;
    x.globalAlpha = rec.layers[i].opacity ?? 1;
    x.drawImage(p, 0, 0);
  });
  return {
    id: 'bk_' + rec.time,
    name: 'Canvas from backup',
    created: rec.time,
    sizeKey: rec.canvasKey,
    surfaceKey: rec.surfaceKey,
    star: false,
    kind: 'piece',
    frame: rec.frame,
    mat: rec.mat,
    matW: rec.matW,
    ver: 1,
    png: await canvasBlob(c, 'image/png'),
    thumb: await canvasBlob(scaledCopy(c, 384), 'image/jpeg', 0.85),
  };
}
// Adds everything from a backup that isn't here yet. Returns how many things were added and how many failed.
async function mergeBackup(list) {
  const out = { added: 0, failed: 0 },
    put = async (store, rec) => {
      try {
        // the pictures are copied into memory first: some browsers can't store a part of a file
        const copy = async (v) => {
          if (v instanceof Blob) return new Blob([await v.arrayBuffer()], { type: v.type });
          if (Array.isArray(v)) return Promise.all(v.map(copy));
          if (v && typeof v === 'object') {
            const o = {};
            for (const k in v) o[k] = await copy(v[k]);
            return o;
          }
          return v;
        };
        const full = await copy(rec);
        await DB.req(store, 'readwrite', (s) => s.put(full));
        out.added++;
        return true;
      } catch (e) {
        out.failed++;
        return false;
      }
    },
    get = (store, id) => DB.req(store, 'readonly', (s) => s.get(id));
  for (const p of list.stores.pieces) {
    const mine = await get('pieces', p.id);
    if (!mine) await put('pieces', p);
    else if (!(await sameBytes(mine.png, p.png))) {
      // you changed this one after the backup: keep both
      const id = p.id + '_bk' + list.time;
      if (!(await get('pieces', id)))
        await put('pieces', { ...p, id, name: p.name + ' (backup)', group: undefined });
    }
  }
  for (const store of ['refs', 'media'])
    for (const r of list.stores[store]) if (!(await get(store, r.id))) await put(store, r);
  const prog = list.cityProgress;
  for (const rec of list.stores.autosave) {
    if (rec.id === 'current') {
      if (await get('pieces', 'bk_' + rec.time)) continue;
      try {
        await put('pieces', await recordToPiece(rec));
      } catch (e) {
        out.failed++;
      }
      continue;
    }
    const w = WALLS.find((q) => rec.id === 'city_' + q.id);
    if (!w) continue;
    const mine = await get('autosave', rec.id),
      p = wallProgress(w),
      theirs = prog[w.id];
    if (theirs) {
      p.done = p.done || !!theirs.done;
      p.star = p.star || !!theirs.star;
    }
    // the wall itself: the backup's only if yours is still empty, or older
    if (mine && p.tools.length && mine.time >= rec.time) continue;
    if (mine && mine.time === rec.time) continue;
    if ((await put('autosave', rec)) && theirs)
      Object.assign(p, {
        colors: theirs.colors || [],
        tools: theirs.tools || [],
        time: theirs.time || 0,
        uses: theirs.uses || {},
      });
  }
  saveCity();
  for (const [k, v] of Object.entries(list.local))
    if (k.startsWith('openstudio_') && typeof v === 'string' && localStorage.getItem(k) === null)
      try {
        localStorage.setItem(k, v);
      } catch (e) {}
  return out;
}

async function saveBackup() {
  if (BACKUP.busy || !DB.db)
    return toast(BACKUP.busy ? 'Still working…' : 'Nothing is saved on this device yet');
  BACKUP.busy = true;
  toast('Packing your art…');
  try {
    const b = await makeBackup(),
      day = new Date().toISOString().slice(0, 10);
    downloadBlob(b, `open-studio-backup-${day}.studio`);
    toast(`Backup saved to your downloads (${(b.size / 1e6).toFixed(1)} MB)`);
  } catch (e) {
    toast('Could not make the backup');
  }
  BACKUP.busy = false;
}
const backupInput = document.createElement('input');
backupInput.type = 'file';
backupInput.style.display = 'none';
document.body.appendChild(backupInput);
backupInput.addEventListener('change', async () => {
  const f = backupInput.files[0];
  backupInput.value = '';
  if (f) await loadBackup(f);
});
async function loadBackup(file) {
  if (BACKUP.busy || !DB.db) return toast('Try again in a moment');
  // the app restarts afterwards, and without autosave that would lose the canvas you're on
  if (!S.set.autosave) return toast('Turn Autosave on first, so the canvas you are painting is kept');
  BACKUP.busy = true;
  let list;
  try {
    toast('Reading the backup…');
    list = await readBackup(file);
  } catch (e) {
    BACKUP.busy = false;
    return toast('This is not a complete Open Studio backup — nothing was changed');
  }
  try {
    while (AUTO.saving) await new Promise((ok) => setTimeout(ok, 50));
    autosaveDirty = true;
    await autosaveNow(); // what you're painting now stays as it is
    await saveQueue;
    if (autosaveDirty) throw new Error('could not save the canvas');
    const r = await mergeBackup(list);
    store.set(
      'note',
      `Backup loaded: ${plural(r.added, 'thing')} added` +
        (r.failed ? `, ${r.failed} didn't fit (is the storage full?)` : ''),
    );
    location.reload(); // start fresh, so everything shows up
  } catch (e) {
    BACKUP.busy = false;
    toast('Loading stopped halfway (is the storage full?). Your own art is still here; you can try again');
  }
}
function pickBackup() {
  if (renderer.xr.isPresenting) {
    SFX.error();
    return toast("The file picker can't open inside VR — load the backup on the page");
  }
  backupInput.click();
}
// After loading a backup the app restarts; this says how it went.
function showNote() {
  const n = store.get('note', null);
  if (!n) return;
  localStorage.removeItem('openstudio_note');
  toast(n);
}
function drawBackupRow() {
  button('bk_save', 24, 698, 320, 46, '💾 Back up all my art', saveBackup, { font: 18, sound: 'none' });
  button('bk_load', 354, 698, 320, 46, 'Load a backup', pickBackup, { font: 18 });
  button(
    'bk_vid',
    684,
    698,
    316,
    46,
    'Videos too: ' + (BACKUP.videos ? 'ON' : 'OFF'),
    () => (BACKUP.videos = !BACKUP.videos),
    {
      active: BACKUP.videos,
      font: 18,
      sound: 'toggle',
    },
  );
}

'use strict';
// library.js — Saving pieces to the device (IndexedDB) and hanging them in the Gallery Hall.

// ================== library (IndexedDB) & gallery ==================
const DB = {
  db: null,
  open() {
    return new Promise((res, rej) => {
      try {
        const r = indexedDB.open('openstudio', 4);
        r.onupgradeneeded = () => {
          const d = r.result;
          if (!d.objectStoreNames.contains('pieces')) d.createObjectStore('pieces', { keyPath: 'id' });
          if (!d.objectStoreNames.contains('refs')) d.createObjectStore('refs', { keyPath: 'id' });
          if (!d.objectStoreNames.contains('media')) d.createObjectStore('media', { keyPath: 'id' });
          if (!d.objectStoreNames.contains('autosave')) d.createObjectStore('autosave', { keyPath: 'id' });
        };
        r.onsuccess = () => {
          this.db = r.result;
          res();
        };
        r.onerror = () => rej(r.error);
      } catch (e) {
        rej(e);
      }
    });
  },
  req(store, mode, fn) {
    return new Promise((res, rej) => {
      if (!this.db) return rej('no db');
      const st = this.db.transaction(store, mode).objectStore(store);
      const r = fn(st);
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  },
  all() {
    return this.req('pieces', 'readonly', (s) => s.getAll());
  },
  put(o) {
    return this.req('pieces', 'readwrite', (s) => s.put(o));
  },
  del(id) {
    return this.req('pieces', 'readwrite', (s) => s.delete(id));
  },
  allRefs() {
    return this.req('refs', 'readonly', (s) => s.getAll());
  },
  putRef(o) {
    return this.req('refs', 'readwrite', (s) => s.put(o));
  },
  delRef(id) {
    return this.req('refs', 'readwrite', (s) => s.delete(id));
  },
  allMedia() {
    return this.req('media', 'readonly', (s) => s.getAll());
  },
  putMedia(o) {
    return this.req('media', 'readwrite', (s) => s.put(o));
  },
  delMedia(id) {
    return this.req('media', 'readwrite', (s) => s.delete(id));
  },
};
let library = [];
const galTex = new Map();
const plain = (it) => ({
  id: it.id,
  name: it.name,
  created: it.created,
  sizeKey: it.sizeKey,
  surfaceKey: it.surfaceKey,
  star: it.star,
  png: it.png,
  thumb: it.thumb,
  kind: it.kind || 'piece',
  frame: it.frame,
  mat: it.mat,
  matW: it.matW,
  group: it.group,
  ver: it.ver || 1,
});
const nm = (it) => it.name + ((it.ver || 1) > 1 ? ' v' + it.ver : '');
async function loadLibrary() {
  try {
    await DB.open();
    library = (await DB.all()).sort((a, b) => b.created - a.created);
  } catch (e) {
    library = [];
  }
  const old = store.get('gallery', null);
  if (old && old.length) {
    for (const url of old) {
      try {
        const png = await (await fetch(url)).blob();
        const it = {
          id: 'old_' + Math.random().toString(36).slice(2),
          name: 'Piece ' + (library.length + 1),
          created: Date.now(),
          sizeKey: 'medium',
          surfaceKey: 'canvas',
          star: true,
          png,
          thumb: png,
        };
        library.unshift(it);
        await DB.put(plain(it));
      } catch (e) {}
    }
    try {
      localStorage.removeItem('openstudio_gallery');
    } catch (e) {}
  }
  for (const it of library) {
    try {
      it.bmp = await createImageBitmap(it.thumb);
    } catch (e) {}
  }
  await autosaveRestore();
  try {
    const refs = (await DB.allRefs()).sort((a, b) => b.created - a.created);
    for (const r of refs) {
      try {
        const img = await loadPhotoBitmap(r.blob);
        S.photos.push({
          id: r.id,
          created: r.created,
          blob: r.blob,
          img,
          thumb: await createImageBitmap(scaledCopy(img, 320)),
        });
      } catch (e) {}
    }
  } catch (e) {}
  updatePhotoCount();
  showNote();
  loadMedia();
  P.dirty = true;
  if (S.room === 'gallery') refreshGallery();
}
async function savePiece(mode = 'update') {
  if (mode === true) mode = 'new';
  if (mode === false) mode = 'update';
  const png = await canvasBlob(surf.disp, 'image/png'),
    tc = scaledCopy(surf.disp, 384),
    thumb = await canvasBlob(tc, 'image/jpeg', 0.85);
  const cur = S.currentId ? library.find((x) => x.id === S.currentId) : null,
    meta = {
      png,
      thumb,
      sizeKey: S.canvasKey,
      surfaceKey: S.surfaceKey,
      frame: S.frame,
      mat: S.mat,
      matW: S.matW,
    };
  let it;
  if (mode === 'update' && cur) {
    it = cur;
    Object.assign(it, meta);
    dropGalTex(it.id);
  } else {
    const id = Date.now() + '_' + Math.random().toString(36).slice(2, 6);
    if (mode === 'version' && cur) {
      const grp = cur.group || cur.id,
        ver = 1 + Math.max(...library.filter((x) => (x.group || x.id) === grp).map((x) => x.ver || 1));
      it = { id, name: cur.name, created: Date.now(), star: false, kind: 'piece', group: grp, ver, ...meta };
      if (!cur.group) {
        cur.group = grp;
        try {
          await DB.put(plain(cur));
        } catch (e) {}
      }
    } else
      it = {
        id,
        name: 'Piece ' + (library.filter((x) => x.kind !== 'photo').length + 1),
        created: Date.now(),
        star: false,
        kind: 'piece',
        group: id,
        ver: 1,
        ...meta,
      };
    library.unshift(it);
    S.currentId = it.id;
  }
  try {
    it.bmp = await createImageBitmap(tc);
  } catch (e) {}
  try {
    await DB.put(plain(it));
    toast('Saved “' + nm(it) + '” to your library');
  } catch (e) {
    toast('Saved for this session (device storage unavailable)');
  }
  S.sel = it.id;
  S.libFilter = 'piece';
  SFX.save();
  P.dirty = true;
  if (S.room === 'gallery' && it.star) refreshGallery();
}
async function savePhotoToLibrary(c) {
  const png = await canvasBlob(c, 'image/png'),
    tc = scaledCopy(c, 384),
    thumb = await canvasBlob(tc, 'image/jpeg', 0.85);
  const it = {
    id: 'p' + Date.now(),
    name: 'Photo ' + (library.filter((x) => x.kind === 'photo').length + 1),
    created: Date.now(),
    kind: 'photo',
    star: false,
    png,
    thumb,
    sizeKey: S.canvasKey,
    surfaceKey: S.surfaceKey,
  };
  try {
    it.bmp = await createImageBitmap(tc);
  } catch (e) {}
  library.unshift(it);
  try {
    await DB.put(plain(it));
  } catch (e) {}
  P.dirty = true;
}
async function openPiece(it) {
  S.canvasKey = SIZES[it.sizeKey] ? it.sizeKey : 'medium';
  S.surfaceKey = it.surfaceKey || 'canvas';
  if (it.frame) {
    S.frame = it.frame;
    S.mat = it.mat || 'none';
    S.matW = it.matW || 0.05;
  }
  createSurface();
  try {
    const b = await createImageBitmap(it.png);
    surf.ctx.drawImage(b, 0, 0, surf.pxW, surf.pxH);
    b.close?.();
  } catch (e) {}
  surf.full = true;
  composite(0, 0, surf.pxW, surf.pxH);
  S.currentId = it.id;
  resetHistory();
  if (S.mode === 'sculpt') setMode('paint');
  bringHere();
  toast('Opened “' + it.name + '” — keep painting!');
  SFX.paper();
  P.dirty = true;
}
async function toggleStar(it) {
  it.star = !it.star;
  try {
    await DB.put(plain(it));
  } catch (e) {}
  toast(it.star ? '★ Showcased in the Gallery Hall' : 'Removed from the Gallery Hall');
  SFX.toggle();
  P.dirty = true;
  if (S.room === 'gallery') refreshGallery();
}
async function deletePiece(it) {
  library = library.filter((x) => x !== it);
  dropGalTex(it.id);
  if (S.currentId === it.id) S.currentId = null;
  S.sel = null;
  try {
    await DB.del(it.id);
  } catch (e) {}
  toast('Deleted');
  SFX.paper();
  P.dirty = true;
  if (S.room === 'gallery') refreshGallery();
}
async function getGalTex(it) {
  if (galTex.has(it.id)) return galTex.get(it.id);
  const b = await createImageBitmap(it.png);
  const c = scaledCopy(b, 1024);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  t.userData.keep = true;
  b.close?.();
  const o = { tex: t, aspect: c.width / c.height };
  galTex.set(it.id, o);
  return o;
}
function dropGalTex(id) {
  const o = galTex.get(id);
  if (o) {
    o.tex.dispose();
    galTex.delete(id);
  }
}
// Leaving the gallery world frees its pictures (up to 24 × 1024 px, ~130 MB of GPU memory); they reload when you come back.
function leaveGallery() {
  galToken++;
  clearGroup(galleryGroup);
  for (const id of [...galTex.keys()]) dropGalTex(id);
}
const galleryGroup = new THREE.Group();
galleryGroup.userData.dyn = true;
const SLOTS = [];
for (const x of [0, -3.4, 3.4]) SLOTS.push([x, 1.9, -4.82, 0]);
for (const z of [-2, 2, -6, -10]) {
  SLOTS.push([-11.9, 1.9, z, Math.PI / 2]);
  SLOTS.push([11.9, 1.9, z, -Math.PI / 2]);
}
for (const x of [-10, -6, -2, 2, 6, 10]) SLOTS.push([x, 1.9, -12.9, 0]);
for (const x of [0, -3.4, 3.4]) SLOTS.push([x, 1.9, -5.18, Math.PI]);
for (const x of [-8, -4, 4, 8]) SLOTS.push([x, 1.9, 4.9, Math.PI]);
let galToken = 0;
async function refreshGallery() {
  const my = ++galToken;
  const items = library.filter((x) => x.star && x.kind !== 'photo').slice(0, SLOTS.length);
  const tex = [];
  for (const it of items) {
    try {
      tex.push([it, await getGalTex(it)]);
    } catch (e) {}
  }
  if (my !== galToken) return;
  clearGroup(galleryGroup);
  // free pictures that are no longer hung (un-starred pieces kept their texture forever before)
  const hung = new Set(items.map((x) => x.id));
  for (const id of [...galTex.keys()]) if (!hung.has(id)) dropGalTex(id);
  if (!items.length) {
    const c = mkCanvas(1024, 400),
      x = c.getContext('2d');
    x.fillStyle = '#f4f2ee';
    x.fillRect(0, 0, 1024, 400);
    x.fillStyle = '#333';
    x.font = '700 56px system-ui';
    x.textAlign = 'center';
    x.fillText('Your private gallery', 512, 140);
    x.font = '400 34px system-ui';
    x.fillText('Save pieces, then tap ★ Showcase in the Save tab', 512, 230);
    x.fillText('to hang them here (24 frames).', 512, 285);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.0), new THREE.MeshBasicMaterial({ map: t }));
    sign.position.set(0, 1.8, -4.83);
    galleryGroup.add(sign);
  }
  tex.forEach(([it, g], i) => {
    const [x, y, z, ry] = SLOTS[i];
    let w = 2.0,
      h = w / g.aspect;
    if (h > 1.6) {
      h = 1.6;
      w = h * g.aspect;
    }
    const grp = new THREE.Group();
    grp.position.set(x, y, z);
    grp.rotation.y = ry;
    const fg = new THREE.Group();
    fg.position.z = 0.03;
    grp.add(fg);
    buildFrame3D(
      fg,
      w,
      h,
      it.frame && it.frame !== 'none' ? it.frame : 'black',
      it.mat || 'none',
      it.matW || 0.05,
    );
    const bk = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.02), lam('#ddd'));
    bk.position.z = 0.019;
    grp.add(bk);
    const pic = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ map: g.tex, toneMapped: false }),
    );
    pic.position.z = 0.03;
    grp.add(pic);
    const pc2 = mkCanvas(256, 80),
      px = pc2.getContext('2d');
    px.fillStyle = '#f6f4ef';
    px.fillRect(0, 0, 256, 80);
    px.fillStyle = '#222';
    px.font = '600 26px system-ui';
    px.fillText(nm(it), 14, 34);
    px.font = '400 18px system-ui';
    px.fillStyle = '#666';
    px.fillText((SIZES[it.sizeKey]?.dims || '') + ' · ' + new Date(it.created).toLocaleDateString(), 14, 62);
    const pt = new THREE.CanvasTexture(pc2);
    pt.colorSpace = THREE.SRGBColorSpace;
    const plq = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.1), new THREE.MeshBasicMaterial({ map: pt }));
    plq.position.set(w / 2 + 0.45, -h / 2 + 0.1, 0.02);
    grp.add(plq);
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.05, 0.12), basic('#fff6df'));
    lamp.position.set(0, h / 2 + 0.35, 0.25);
    grp.add(lamp);
    galleryGroup.add(grp);
  });
}

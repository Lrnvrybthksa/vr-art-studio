'use strict';
// photos.js — Loading your own reference photos (file picker, drag & drop, paste).

// ================== reference photos ==================
const fileInput = document.createElement('input');
fileInput.type = 'file';
fileInput.accept = 'image/*';
fileInput.multiple = true;
fileInput.style.display = 'none';
document.body.appendChild(fileInput);
fileInput.addEventListener('change', async () => {
  for (const f of fileInput.files) await addPhoto(f);
  fileInput.value = '';
});
document.getElementById('loadPhoto').addEventListener('click', () => fileInput.click());
addEventListener('dragover', (e) => e.preventDefault());
addEventListener('drop', async (e) => {
  e.preventDefault();
  for (const f of e.dataTransfer.files) {
    if (f.type.startsWith('video/')) await addMedia(f);
    else if (f.type.startsWith('image/')) await (S.tab === 'media' ? addMedia(f) : addPhoto(f));
  }
});
addEventListener('paste', async (e) => {
  for (const it of e.clipboardData?.items || [])
    if (it.type.startsWith('image/')) await addPhoto(it.getAsFile());
});
function updatePhotoCount() {
  const el = document.getElementById('photoCount');
  if (el) el.textContent = S.photos.length ? S.photos.length + ' saved' : '';
}
function requestPhoto() {
  if (renderer.xr.isPresenting) {
    toast("The file picker can't open inside VR — exit VR, tap “📷 Load reference photo”, then come back");
    SFX.error();
    return;
  }
  fileInput.click();
}
async function addPhoto(blob, silent, show = true) {
  try {
    const img = await loadPhotoBitmap(blob);
    const p = {
      id: 'ph_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
      created: Date.now(),
      blob,
      img,
      thumb: await createImageBitmap(scaledCopy(img, 320)),
    };
    S.photos.unshift(p);
    try {
      await DB.putRef({ id: p.id, created: p.created, blob });
    } catch (e) {}
    updatePhotoCount();
    if (show) selectPhoto(p.id);
    if (!silent) {
      toast("Photo loaded — it's on the reference board");
      SFX.save();
    }
    return p;
  } catch (e) {
    toast('Could not read that image');
  }
}
function selectPhoto(id) {
  S.photoId = id;
  const p = curPhoto();
  if (!p) return;
  if (!p.tex) {
    const c = scaledCopy(p.img, 2048);
    p.tex = new THREE.CanvasTexture(c);
    p.tex.colorSpace = THREE.SRGBColorSpace;
    p.tex.anisotropy = 4;
  }
  S.ref = 'photo';
  drawReference();
  applyOverlays();
  P.dirty = true;
}
async function removePhoto() {
  const p = curPhoto();
  if (!p) return;
  S.photos = S.photos.filter((x) => x !== p);
  if (p.tex) p.tex.dispose();
  try {
    await DB.delRef(p.id);
  } catch (e) {}
  updatePhotoCount();
  S.photoId = S.photos[0]?.id || null;
  if (S.photoId) selectPhoto(S.photoId);
  else {
    S.ref = 'none';
    S.layer.on = false;
    drawReference();
    applyOverlays();
  }
  toast('Photo removed');
  P.dirty = true;
}

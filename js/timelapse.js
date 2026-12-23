'use strict';
// timelapse.js — Recording progress frames while you paint and exporting the timelapse video.

// ================== timelapse ==================
const TL = { frames: [], busy: false, fireT: 0 };
function tlCapture() {
  if (TL.busy || !surf.disp.width) return;
  const c = scaledCopy(surf.disp, 720);
  c.toBlob(
    (b) => {
      if (!b) return;
      TL.frames.push(b);
      if (TL.frames.length > 900) TL.frames = TL.frames.filter((_, i) => i % 2 === 0);
      P.dirty = S.tab === 'social' || P.dirty;
    },
    'image/jpeg',
    0.8,
  );
}
function tlTick(dt) {
  if (F && F.active) {
    TL.fireT += dt;
    if (TL.fireT > 0.4) {
      TL.fireT = 0;
      tlCapture();
    }
  }
}
async function shareOrDownloadFile(file) {
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] }) && !renderer.xr.isPresenting) {
      await navigator.share({ files: [file], title: 'Open Studio VR' });
      toast('Shared!');
      return;
    }
  } catch (e) {
    if (e && e.name === 'AbortError') return;
  }
  downloadBlob(file, file.name);
  toast('Saved ' + file.name);
}
async function exportTimelapse(fmt) {
  if (TL.busy) return;
  if (TL.frames.length < 3) {
    toast('Paint a few more strokes first — the timelapse records as you work');
    return;
  }
  const mime = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find(
    (m) => window.MediaRecorder && MediaRecorder.isTypeSupported(m),
  );
  if (!mime) {
    toast("This browser can't record video");
    return;
  }
  TL.busy = true;
  const W = 1080,
    H = fmt === 'story' ? 1920 : 1080,
    c = mkCanvas(W, H);
  c.style.cssText = 'position:fixed;left:-99999px;top:0';
  document.body.appendChild(c);
  const x = c.getContext('2d');
  const st = c.captureStream(30),
    rec = new MediaRecorder(st, { mimeType: mime, videoBitsPerSecond: 8e6 }),
    chunks = [];
  rec.ondataavailable = (e) => {
    if (e.data && e.data.size) chunks.push(e.data);
  };
  const frames = [...TL.frames],
    total = clamp(frames.length / 24, 4, 20),
    per = (total / frames.length) * 1000;
  const draw = (img, lab) => {
    bgFill(x, W, H, img);
    framed(x, img, W / 2, H / 2 - 30, W * 0.86, H * 0.76);
    watermark(x, W, H);
    pill(x, lab, W / 2, 90);
  };
  toast(`Rendering timelapse (${Math.round(total + 2)}s)…`);
  rec.start(250);
  for (const f of frames) {
    const b = await createImageBitmap(f);
    draw(b, 'TIMELAPSE');
    if (b.close) b.close();
    await new Promise((r) => setTimeout(r, per));
  }
  const fin = scaledCopy(surf.disp, 1400);
  for (let t = 0; t < 1800; t += 40) {
    draw(fin, 'FINISHED ✨');
    await new Promise((r) => setTimeout(r, 40));
  }
  rec.stop();
  await new Promise((r) => (rec.onstop = r));
  c.remove();
  TL.busy = false;
  const ext = mime.includes('mp4') ? 'mp4' : 'webm',
    blob = new Blob(chunks, { type: mime.split(';')[0] }),
    file = new File([blob], 'open-studio-timelapse-' + Date.now() + '.' + ext, { type: blob.type });
  try {
    await addMedia(file, true);
  } catch (e) {}
  SFX.save();
  await shareOrDownloadFile(file);
  toast('Timelapse ready — also saved in the 🎬 Media tab');
}

'use strict';
// media.js — Private photo & video gallery on a floating screen, theater and backyard cinema.

// ================== private media gallery (photos & videos on a screen) ==================
const mediaInput = document.createElement('input');
mediaInput.type = 'file';
mediaInput.accept = 'image/*,video/*';
mediaInput.multiple = true;
mediaInput.style.display = 'none';
document.body.appendChild(mediaInput);
mediaInput.addEventListener('change', async () => {
  const fl = [...mediaInput.files];
  mediaInput.value = '';
  for (const f of fl) await addMedia(f);
});
document.getElementById('loadMedia').addEventListener('click', () => mediaInput.click());
function requestMedia() {
  if (renderer.xr.isPresenting) {
    toast("The file picker can't open inside VR — exit VR, tap “🎬 Load photos & videos”, then come back");
    SFX.error();
    return;
  }
  mediaInput.click();
}
function updateMediaCount() {
  const el = document.getElementById('mediaCount');
  if (el) el.textContent = S.media.length ? ' ' + S.media.length + ' saved' : '';
}
const fmtT = (s) => {
  s = Math.max(0, s | 0);
  const h = (s / 3600) | 0,
    m = ((s % 3600) / 60) | 0,
    ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
};
function videoThumb(blob) {
  return new Promise((res) => {
    let fin = false;
    const v = document.createElement('video');
    v.muted = true;
    v.playsInline = true;
    v.preload = 'auto';
    const url = URL.createObjectURL(blob);
    v.src = url;
    const done = (b) => {
      if (fin) return;
      fin = true;
      URL.revokeObjectURL(url);
      res(b);
    };
    v.onloadeddata = () => {
      try {
        v.currentTime = Math.min(1, (v.duration || 2) / 4);
      } catch (e) {
        done(null);
      }
    };
    v.onseeked = async () => {
      try {
        const w = 320,
          h = Math.max(1, Math.round((w * (v.videoHeight || 9)) / (v.videoWidth || 16))),
          c = mkCanvas(w, h);
        c.getContext('2d').drawImage(v, 0, 0, w, h);
        done(await createImageBitmap(c));
      } catch (e) {
        done(null);
      }
    };
    v.onerror = () => done(null);
    setTimeout(() => done(null), 8000);
  });
}
async function makeMediaItem(rec) {
  const it = { ...rec };
  try {
    if (rec.type === 'video') it.thumb = await videoThumb(rec.blob);
    else {
      const b = await createImageBitmap(rec.blob);
      it.thumb = await createImageBitmap(scaledCopy(b, 320));
    }
  } catch (e) {}
  return it;
}
async function addMedia(file, quiet) {
  const type = file.type.startsWith('video') ? 'video' : 'image',
    rec = {
      id: 'm_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
      created: Date.now(),
      type,
      name: file.name || type,
      blob: file,
    };
  try {
    await DB.putMedia(rec);
  } catch (e) {}
  const it = await makeMediaItem(rec);
  S.media.unshift(it);
  updateMediaCount();
  P.dirty = true;
  if (!quiet) {
    showMedia(it.id);
    toast((type === 'video' ? 'Video' : 'Photo') + ' added to your private gallery');
  }
}
async function loadMedia() {
  try {
    const recs = (await DB.allMedia()).sort((a, b) => b.created - a.created);
    for (const r of recs) S.media.push(await makeMediaItem(r));
  } catch (e) {}
  updateMediaCount();
  P.dirty = true;
}
async function removeMedia() {
  const it = S.media.find((m) => m.id === S.mediaId);
  if (!it) return;
  if (V.item === it) stopVideo();
  S.media = S.media.filter((m) => m !== it);
  try {
    await DB.delMedia(it.id);
  } catch (e) {}
  S.mediaId = null;
  updateMediaCount();
  toast('Removed from your gallery');
  P.dirty = true;
}

const screenRoot = new THREE.Group();
scene.add(screenRoot);
screenRoot.visible = false;
const screenMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, fog: false });
const screenMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), screenMat);
screenRoot.add(screenMesh);
const bezel = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), lam('#111'));
screenRoot.add(bezel);
const V = {
  el: null,
  url: null,
  item: null,
  tex: null,
  imgTex: null,
  aspect: 16 / 9,
  slideT: 0,
  placed: false,
};
let PH_TEX = null;
function placeholderTex() {
  const c = mkCanvas(1024, 576),
    x = c.getContext('2d');
  x.fillStyle = '#101014';
  x.fillRect(0, 0, 1024, 576);
  x.fillStyle = '#f2b544';
  x.font = '800 64px system-ui';
  x.textAlign = 'center';
  x.fillText('🎬 Your private screen', 512, 230);
  x.fillStyle = '#ccc';
  x.font = '400 32px system-ui';
  x.fillText('Load photos & videos on the page (outside VR),', 512, 320);
  x.fillText('then pick one in the Media tab', 512, 370);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function setMap(tex) {
  if (V.imgTex && V.imgTex !== tex) {
    V.imgTex.dispose();
    V.imgTex = null;
  }
  screenMat.map = tex;
  screenMat.needsUpdate = true;
}
function ensureScreenTex() {
  if (!screenMat.map) {
    if (!PH_TEX) PH_TEX = placeholderTex();
    setMap(PH_TEX);
    V.aspect = 16 / 9;
  }
}
function rebuildScreen() {
  const w = S.scr.width,
    h = w / V.aspect;
  screenMesh.geometry.dispose();
  if (S.scr.curved) {
    const r = w * 1.1,
      L = w / r,
      g = new THREE.CylinderGeometry(r, r, h, 64, 1, true, Math.PI - L / 2, L),
      uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i));
    screenMesh.geometry = g;
    screenMesh.position.set(0, 0, r);
    screenMat.side = THREE.BackSide;
    bezel.visible = false;
  } else {
    screenMesh.geometry = new THREE.PlaneGeometry(w, h);
    screenMesh.position.set(0, 0, 0);
    screenMat.side = THREE.FrontSide;
    const b = Math.max(0.03, w * 0.02);
    bezel.visible = true;
    bezel.scale.set(w + b, h + b, Math.max(0.03, w * 0.01));
    bezel.position.set(0, 0, -bezel.scale.z / 2 - 0.003);
  }
  screenMat.needsUpdate = true;
}
function placeScreen() {
  if (S.scr.pos === 'theater' && S.theater) {
    const T = S.theater;
    screenRoot.position.set(T.x, T.y, T.z);
    screenRoot.rotation.set(0, T.ry || 0, 0);
    return;
  }
  scene.updateMatrixWorld();
  camera.getWorldPosition(headPos);
  camera.getWorldDirection(fwd);
  fwd.y = 0;
  if (fwd.lengthSq() < 1e-4) fwd.set(0, 0, -1);
  fwd.normalize();
  const h = S.scr.width / V.aspect,
    floorY = rig.position.y - S.level * LEVEL_H,
    dist = S.scr.pos === 'far' ? Math.max(5, S.scr.width * 1.15) : Math.max(1.1, S.scr.width * 0.85);
  screenRoot.position.copy(headPos).addScaledVector(fwd, dist);
  screenRoot.position.y = Math.max(headPos.y, floorY + h / 2 + 0.3);
  screenRoot.rotation.set(0, 0, 0);
  screenRoot.lookAt(headPos.x, screenRoot.position.y, headPos.z);
}
function stopVideo() {
  if (V.el) {
    V.el.pause();
    V.el.removeAttribute('src');
    try {
      V.el.load();
    } catch (e) {}
  }
  if (V.url) URL.revokeObjectURL(V.url);
  if (V.tex) {
    if (screenMat.map === V.tex) screenMat.map = null;
    V.tex.dispose();
  }
  V.el = V.url = V.tex = V.item = null;
}
async function showMedia(id) {
  const it = S.media.find((m) => m.id === id);
  if (!it) return;
  S.mediaId = id;
  S.scr.on = true;
  screenRoot.visible = true;
  V.slideT = 0;
  if (it.type === 'video') {
    stopVideo();
    const v = document.createElement('video');
    v.playsInline = true;
    v.loop = S.scr.loop;
    v.volume = S.scr.vol;
    v.muted = S.scr.muted;
    V.url = URL.createObjectURL(it.blob);
    v.src = V.url;
    V.el = v;
    V.item = it;
    v.addEventListener('loadedmetadata', () => {
      V.aspect = (v.videoWidth || 16) / (v.videoHeight || 9);
      rebuildScreen();
      if (!V.placed || S.scr.pos === 'theater') {
        placeScreen();
        V.placed = true;
      }
      P.dirty = true;
    });
    v.addEventListener('ended', () => {
      P.dirty = true;
      if (S.scr.slideshow) nextMedia(1);
    });
    v.addEventListener('error', () => toast("This video format can't play here — try MP4 (H.264)"));
    V.tex = new THREE.VideoTexture(v);
    V.tex.colorSpace = THREE.SRGBColorSpace;
    setMap(V.tex);
    v.play().catch(() => toast('Tap ▶ Play to start the video'));
  } else {
    stopVideo();
    try {
      const b = await createImageBitmap(it.blob),
        c = scaledCopy(b, MAXTEX),
        t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 8;
      setMap(t);
      V.imgTex = t;
      V.aspect = b.width / b.height;
    } catch (e) {
      toast('Could not open that image');
      return;
    }
    rebuildScreen();
    if (!V.placed || S.scr.pos === 'theater') {
      placeScreen();
      V.placed = true;
    }
  }
  applyLight();
  P.dirty = true;
}
function togglePlay() {
  if (!V.el) {
    toast('Pick a video first');
    return;
  }
  if (V.el.paused) V.el.play().catch(() => toast('Could not play'));
  else V.el.pause();
  P.dirty = true;
}
function seekMedia(d) {
  if (V.el && isFinite(V.el.duration)) V.el.currentTime = clamp(V.el.currentTime + d, 0, V.el.duration);
  P.dirty = true;
}
function nextMedia(dir) {
  const n = S.media.length;
  if (!n) return;
  const i = S.media.findIndex((m) => m.id === S.mediaId);
  showMedia(S.media[(((i < 0 ? 0 : i + dir) % n) + n) % n].id);
}
function applyHide() {
  surfaceRoot.visible = !S.scr.hideCanvas;
  if (S.scr.hideCanvas) refRoot.visible = false;
  else placeRef();
}
// Shaders for a new world are compiled in the background (where the browser supports it) while the world stays hidden
// for a moment, so the headset keeps drawing smoothly instead of freezing.
let roomWarm = 0;
function warmRoom() {
  const id = ++roomWarm;
  if (!renderer.extensions.has('KHR_parallel_shader_compile') || MR.pass) return;
  roomGroup.visible = false;
  const show = () => {
    if (id === roomWarm && !MR.pass) roomGroup.visible = true;
  };
  renderer.compileAsync(roomGroup, camera, scene).then(show, show);
  setTimeout(show, 1500);
}
function gotoRoom(k) {
  if (S.room === k) return;
  if (S.room === 'city') leaveCity();
  buildRoom(k);
  warmRoom();
  perfHold();
  rig.position.set(0, 0, 0);
  rig.rotation.set(0, 0, 0);
  S.level = 0;
  setTimeout(() => {
    bringHere();
    if (S.mode === 'sculpt') placeClay();
    if (screenRoot.visible && S.scr.pos !== 'theater') placeScreen();
    applyHide();
  }, 50);
  toast('Welcome to ' + (ROOMS.find((r) => r[0] === k) || [0, k])[1]);
}
function afterRoom(k) {
  if (k === 'city') dressCity();
  if (S.theater) {
    S.scr.pos = 'theater';
    S.scr.width = S.theater.w;
    S.scr.curved = !!S.theater.curved;
    screenRoot.visible = true;
    ensureScreenTex();
    rebuildScreen();
    placeScreen();
    V.placed = true;
    S.scr.hideCanvas = true;
  } else if (S.scr.pos === 'theater') {
    S.scr.pos = 'front';
    S.scr.hideCanvas = false;
    S.scr.width = Math.min(S.scr.width, 3);
    S.scr.curved = false;
    S.scr.on = false;
    screenRoot.visible = false;
    if (V.el) V.el.pause();
    rebuildScreen();
    V.placed = false;
  }
  applyHide();
  applyLight();
  mrAfterRoom();
}
function mediaTick(dt) {
  if (V.el && !V.el.paused && S.tab === 'media' && (performance.now() | 0) % 500 < 20) P.dirty = true;
  if (S.scr.slideshow && screenRoot.visible && !V.el) {
    V.slideT += dt;
    if (V.slideT > S.scr.interval) {
      V.slideT = 0;
      nextMedia(1);
    }
  }
  if (AU.amb) {
    const playing = V.el && !V.el.paused && !V.el.muted,
      target = S.set.amb * (playing ? 0.25 : 1);
    AU.amb.gain.value += (target - AU.amb.gain.value) * Math.min(1, dt * 3);
  }
}
function drawMediaTab() {
  const it = S.media.find((m) => m.id === S.mediaId),
    armed = performance.now() < S.delArm,
    sc = S.scr,
    v = V.el;
  button('mload', 24, 80, 320, 56, '🎬 Load photos & videos', requestMedia, {
    font: 20,
    sub: 'private — stays on this device',
  });
  button(
    'mrem',
    356,
    80,
    190,
    56,
    armed ? 'Tap again' : 'Remove',
    () => {
      if (!it) return;
      if (performance.now() < S.delArm) {
        removeMedia();
        S.delArm = 0;
      } else {
        S.delArm = performance.now() + 3000;
        setTimeout(() => (P.dirty = true), 3100);
      }
    },
    { font: 20, danger: true, active: armed },
  );
  label(
    `${S.media.length} item${S.media.length === 1 ? '' : 's'}${it ? ' · ' + (it.name.length > 22 ? it.name.slice(0, 20) + '…' : it.name) : ''}`,
    562,
    104,
    17,
    '#ece9e2',
  );
  label('Videos: MP4 (H.264) plays best on Quest', 562, 128, 14);
  const per = 12,
    pages = Math.max(1, Math.ceil(S.media.length / per));
  S.mediaPage = Math.min(S.mediaPage, pages - 1);
  const items = S.media.slice(S.mediaPage * per, S.mediaPage * per + per);
  if (pages > 1) {
    button(
      'mpp',
      876,
      86,
      58,
      44,
      '‹',
      () => {
        S.mediaPage = (S.mediaPage + pages - 1) % pages;
      },
      { font: 24 },
    );
    button(
      'mpn',
      942,
      86,
      58,
      44,
      '›',
      () => {
        S.mediaPage = (S.mediaPage + 1) % pages;
      },
      { font: 24 },
    );
  }
  for (let i = 0; i < per; i++) {
    const x = 24 + (i % 6) * 164,
      y = 146 + Math.floor(i / 6) * 104,
      w = 156,
      h = 96,
      m = items[i];
    pc.fillStyle = '#23262d';
    rr(pc, x, y, w, h, 10);
    pc.fill();
    if (!m) continue;
    if (m.thumb) {
      const s2 = Math.min((w - 8) / m.thumb.width, (h - 8) / m.thumb.height),
        iw = m.thumb.width * s2,
        ih = m.thumb.height * s2;
      pc.drawImage(m.thumb, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih);
    } else label(m.type === 'video' ? '🎬' : '🖼', x + w / 2, y + 60, 34, '#888', 'center');
    if (m.type === 'video') {
      const cx = x + w / 2,
        cy = y + h / 2;
      pc.fillStyle = 'rgba(0,0,0,.55)';
      pc.beginPath();
      pc.arc(cx, cy, 18, 0, TAU);
      pc.fill();
      pc.fillStyle = '#fff';
      pc.beginPath();
      pc.moveTo(cx - 6, cy - 10);
      pc.lineTo(cx + 11, cy);
      pc.lineTo(cx - 6, cy + 10);
      pc.closePath();
      pc.fill();
    }
    if (S.mediaId === m.id || P.hover === 'md_' + i) {
      pc.lineWidth = S.mediaId === m.id ? 5 : 3;
      pc.strokeStyle = S.mediaId === m.id ? '#fff' : '#f2b544';
      rr(pc, x, y, w, h, 10);
      pc.stroke();
    }
    R('md_' + i, x, y, w, h, () => showMedia(m.id));
  }
  if (!S.media.length)
    wrap(
      'Your private photo & video gallery is empty. On the page (outside VR) tap “🎬 Load photos & videos”. Then watch them on a floating screen, a curved theater screen, or the backyard projector — at any size.',
      60,
      196,
      900,
      28,
      20,
    );
  button(
    'scron',
    24,
    360,
    140,
    44,
    screenRoot.visible ? 'Screen ON' : 'Screen OFF',
    () => {
      sc.on = !screenRoot.visible;
      screenRoot.visible = sc.on || !!S.theater;
      if (screenRoot.visible) {
        ensureScreenTex();
        rebuildScreen();
        if (!V.placed) {
          placeScreen();
          V.placed = true;
        }
      }
      applyLight();
    },
    { active: screenRoot.visible, font: 17, sound: 'toggle' },
  );
  button(
    'sflat',
    172,
    360,
    104,
    44,
    'Flat',
    () => {
      sc.curved = false;
      rebuildScreen();
    },
    { active: !sc.curved, font: 17 },
  );
  button(
    'scurv',
    284,
    360,
    104,
    44,
    'Curved',
    () => {
      sc.curved = true;
      rebuildScreen();
    },
    { active: sc.curved, font: 17 },
  );
  [
    ['front', 'In front'],
    ['far', 'Far away'],
    ['theater', 'Theater spot'],
  ].forEach(([k, n], i) =>
    button(
      'sp_' + k,
      404 + i * 132,
      360,
      124,
      44,
      n,
      () => {
        if (k === 'theater' && !S.theater) {
          toast('Go to the Movie Theater or Backyard Cinema first');
          return;
        }
        sc.pos = k;
        placeScreen();
      },
      { active: sc.pos === k, font: 16 },
    ),
  );
  button(
    'shere',
    804,
    360,
    196,
    44,
    'Bring screen here',
    () => {
      if (sc.pos === 'theater' || sc.pos === 'custom') sc.pos = 'front';
      placeScreen();
    },
    { font: 17 },
  );
  slider(
    'ssize',
    250,
    414,
    750,
    'Screen size',
    fmtSize(sc.width) + ' wide',
    Math.log(sc.width / 0.4) / Math.log(60),
    (u) => {
      sc.width = 0.4 * Math.pow(60, u);
      rebuildScreen();
      if (sc.pos === 'front' || sc.pos === 'far') placeScreen();
    },
  );
  const dur = v && isFinite(v.duration) ? v.duration : 0,
    cur = v ? v.currentTime : 0;
  button('vback', 24, 466, 110, 46, '⏪ 10s', () => seekMedia(-10), { font: 18 });
  button('vplay', 142, 466, 150, 46, v && !v.paused ? '⏸ Pause' : '▶ Play', togglePlay, {
    font: 19,
    active: !!(v && !v.paused),
  });
  button('vfwd', 300, 466, 110, 46, '10s ⏩', () => seekMedia(10), { font: 18 });
  button(
    'vloop',
    418,
    466,
    110,
    46,
    'Loop',
    () => {
      sc.loop = !sc.loop;
      if (v) v.loop = sc.loop;
    },
    { active: sc.loop, font: 18, sound: 'toggle' },
  );
  button(
    'vmute',
    536,
    466,
    110,
    46,
    sc.muted ? 'Muted' : 'Sound',
    () => {
      sc.muted = !sc.muted;
      if (v) v.muted = sc.muted;
    },
    { active: !sc.muted, font: 18, sound: 'toggle' },
  );
  label(v ? `${fmtT(cur)} / ${fmtT(dur)}` : 'No video playing', 662, 496, 18, '#ece9e2');
  slider(
    'vtime',
    250,
    520,
    750,
    'Timeline',
    dur ? Math.round((cur / dur) * 100) + '%' : '—',
    dur ? cur / dur : 0,
    (u) => {
      if (v && dur) v.currentTime = u * dur;
    },
  );
  slider('vvol', 250, 572, 750, 'Volume', Math.round(sc.vol * 100) + '%', sc.vol, (u) => {
    sc.vol = u;
    if (v) v.volume = u;
  });
  button(
    'sshow',
    24,
    626,
    170,
    46,
    'Slideshow: ' + (sc.slideshow ? 'ON' : 'OFF'),
    () => {
      sc.slideshow = !sc.slideshow;
      V.slideT = 0;
    },
    { active: sc.slideshow, font: 16, sound: 'toggle' },
  );
  button(
    'sint',
    202,
    626,
    100,
    46,
    sc.interval + 's',
    () => {
      sc.interval = sc.interval === 3 ? 5 : sc.interval === 5 ? 10 : 3;
    },
    { font: 17 },
  );
  button('mprev', 310, 626, 130, 46, '◀ Prev', () => nextMedia(-1), { font: 17 });
  button('mnext', 448, 626, 130, 46, 'Next ▶', () => nextMedia(1), { font: 17 });
  button(
    'mdim',
    586,
    626,
    200,
    46,
    'Lights down: ' + (sc.dim ? 'ON' : 'OFF'),
    () => {
      sc.dim = !sc.dim;
      applyLight();
    },
    { active: sc.dim, font: 16, sound: 'toggle' },
  );
  button(
    'mhide',
    794,
    626,
    206,
    46,
    'Hide canvas: ' + (sc.hideCanvas ? 'ON' : 'OFF'),
    () => {
      sc.hideCanvas = !sc.hideCanvas;
      applyHide();
    },
    { active: sc.hideCanvas, font: 16, sound: 'toggle' },
  );
  button('mth', 24, 684, 240, 40, '🎭 Movie Theater', () => gotoRoom('theater'), { font: 16 });
  button('mby', 272, 684, 240, 40, '🌙 Backyard Cinema', () => gotoRoom('backyard'), { font: 16 });
  label('Left grip near the screen grabs & moves it', 530, 710, 15, '#a9a59c');
}

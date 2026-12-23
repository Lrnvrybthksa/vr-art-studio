'use strict';
// multiplayer.js — Paint with a friend (beta): room codes, peer-to-peer connection, shared strokes and avatars.

// ================== multiplayer (beta, peer-to-peer) ==================
const MP = {
  peer: null,
  conn: null,
  applying: false,
  code: null,
  status: 'Offline',
  entry: '',
  poseT: 0,
  avatar: null,
  rstroke: { active: false, has: false, x: 0, y: 0, rem: 0, bristles: [], lx: null, ly: null },
};
async function mpLoad() {
  if (window.__Peer) return window.__Peer;
  const m = await import('https://cdn.jsdelivr.net/npm/peerjs@1.5.4/+esm');
  window.__Peer = m.Peer || m.default;
  return window.__Peer;
}
async function mpHost() {
  if (MP.peer) {
    toast('Already in a room');
    return;
  }
  try {
    MP.status = 'Connecting…';
    P.dirty = true;
    const Peer = await mpLoad(),
      code = String(1000 + Math.floor(Math.random() * 9000)),
      peer = new Peer('openstudio-vr-' + code);
    MP.peer = peer;
    peer.on('open', () => {
      MP.code = code;
      MP.status = 'Hosting — room code ' + code;
      P.dirty = true;
      toast('Your room code: ' + code);
    });
    peer.on('connection', (c) => mpSetup(c, true));
    peer.on('call', voiceIncoming);
    peer.on('error', (e) => {
      if (e.type === 'unavailable-id') {
        peer.destroy();
        MP.peer = null;
        mpHost();
      } else {
        MP.status = 'Error: ' + e.type;
        P.dirty = true;
      }
    });
  } catch (e) {
    MP.peer = null;
    MP.status = "Couldn't reach the multiplayer service (offline?)";
    P.dirty = true;
  }
}
async function mpJoin() {
  const code = MP.entry;
  if (code.length !== 4) {
    toast('Enter the 4-digit room code');
    return;
  }
  if (MP.peer) mpLeave();
  try {
    MP.status = 'Joining ' + code + '…';
    P.dirty = true;
    const Peer = await mpLoad(),
      peer = new Peer();
    MP.peer = peer;
    peer.on('call', voiceIncoming);
    peer.on('open', () => mpSetup(peer.connect('openstudio-vr-' + code, { reliable: true }), false));
    peer.on('error', (e) => {
      MP.status = e.type === 'peer-unavailable' ? 'No room with code ' + code : 'Error: ' + e.type;
      P.dirty = true;
    });
  } catch (e) {
    MP.peer = null;
    MP.status = "Couldn't reach the multiplayer service (offline?)";
    P.dirty = true;
  }
}
function mpLeave() {
  voiceEnd();
  try {
    MP.conn && MP.conn.close();
  } catch (e) {}
  try {
    MP.peer && MP.peer.destroy();
  } catch (e) {}
  MP.conn = MP.peer = null;
  MP.code = null;
  MP.status = 'Offline';
  if (MP.avatar) MP.avatar.visible = false;
  P.dirty = true;
}
function mpSetup(c, isHost) {
  if (MP.conn) {
    try {
      c.close();
    } catch (e) {}
    return;
  }
  MP.conn = c;
  c.on('open', () => {
    MP.status = isHost ? 'Friend joined! 🎉 Paint together' : 'Connected! 🎉 Paint together';
    P.dirty = true;
    SFX.save();
    voiceCall();
    if (isHost)
      mpSend({ t: 'state', k: S.canvasKey, sf: S.surfaceKey, img: surf.disp.toDataURL('image/jpeg', 0.9) });
  });
  c.on('data', mpRecv);
  c.on('close', () => {
    MP.conn = null;
    voiceEnd();
    MP.status = 'Your friend left';
    if (MP.avatar) MP.avatar.visible = false;
    P.dirty = true;
  });
}
function mpSend(m) {
  if (MP.conn && MP.conn.open) {
    try {
      MP.conn.send(m);
    } catch (e) {}
  }
}
function mpSplat(u, v, col, vel, fire) {
  if (!MP.conn || MP.applying) return;
  surfMesh.getWorldQuaternion(tQ);
  const lv = vel.clone().applyQuaternion(tQ.clone().invert());
  mpSend({ t: 'sp', u, v2: v, c: col, v: [lv.x, lv.y, lv.z], s: S.sizeM, f: fire });
}
function mpApplyPaint(m) {
  const sv = { brush: S.brush, color: S.color, sizeM: S.sizeM, flow: S.flow, char: S.char },
    st = stroke;
  stroke = MP.rstroke;
  Object.assign(S, { brush: m.b, color: m.c, sizeM: m.s, flow: m.f });
  if (m.ch) S.char = m.ch;
  try {
    paintAt({ u: m.u, v: m.v, ps: m.ps || 'off', pressure: m.pr, angle: m.a, sprayR: m.sr }, m.dt || 0.016);
  } catch (e) {}
  MP.rstroke = stroke;
  stroke = st;
  Object.assign(S, sv);
}
function mpRecv(m) {
  if (!m || !m.t) return;
  // your friend painted: let go of a lasso piece, so moving it later can't wipe their new strokes
  if (SEL.piece && !SEL.mode && ['p', 'sp', 'fl', 'patch'].includes(m.t)) dropPiece();
  MP.applying = true;
  try {
    switch (m.t) {
      case 'state': {
        S.canvasKey = m.k;
        S.surfaceKey = m.sf;
        createSurface();
        bringHere();
        const im = new Image();
        im.onload = () => {
          surf.L0.ctx.drawImage(im, 0, 0, surf.pxW, surf.pxH);
          surf.full = true;
        };
        im.src = m.img;
        toast("Synced with your friend's canvas");
        break;
      }
      case 'cv':
        S.canvasKey = m.k;
        S.surfaceKey = m.sf;
        createSurface();
        bringHere();
        break;
      case 'p':
        mpApplyPaint(m);
        break;
      case 'e': {
        const st = stroke;
        stroke = MP.rstroke;
        endStroke();
        MP.rstroke = stroke;
        stroke = st;
        break;
      }
      case 'sp': {
        surfMesh.getWorldQuaternion(tQ);
        const v = new THREE.Vector3(...m.v).applyQuaternion(tQ),
          sv = S.sizeM;
        S.sizeM = m.s;
        splat(m.u, m.v2, m.c, v);
        if (m.f) {
          const x = m.u * surf.pxW,
            y = (1 - m.v2) * surf.pxH,
            R = Math.max(m.s, 0.02) * 0.5 * surf.ppm;
          scorchAt(x, y, R * 1.8, 0.32);
          igniteAt(x, y, R);
          heatAt(x, y, R * 1.4, 1);
        }
        S.sizeM = sv;
        break;
      }
      case 'fl': {
        const x = m.u * surf.pxW,
          y = (1 - m.v) * surf.pxH,
          r = m.r * surf.ppm;
        scorchAt(x, y, r, m.a);
        igniteAt(x, y, r * 0.8);
        heatAt(x, y, r, 0.85);
        break;
      }
      case 'patch': {
        const im = new Image(),
          { x, y, w, h } = m;
        im.onload = () => {
          const W = surf.pxW,
            H = surf.pxH;
          surf.L0.ctx.globalAlpha = 1;
          surf.L0.ctx.globalCompositeOperation = 'source-over';
          surf.L0.ctx.drawImage(im, x * W, y * H, w * W, h * H);
          surf.L0.changed = true;
          dirtyRect(x * W, y * H, (x + w) * W, (y + h) * H);
        };
        im.src = m.img;
        break;
      }
      case 'pose':
        mpPose(m);
        break;
    }
  } finally {
    MP.applying = false;
  }
}
function mpAvatar() {
  if (MP.avatar) return MP.avatar;
  const g = new THREE.Group(),
    col = '#7b3cff';
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.11, 16, 12), lam(col));
  g.add(head);
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.06, 0.05), lam('#111'));
  visor.position.z = -0.09;
  head.add(visor);
  const hl = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), lam(col)),
    hr = hl.clone();
  const tag = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: bubbleTex('Friend 🎨'), transparent: true, depthTest: false }),
  );
  tag.scale.set(0.5, 0.15, 1);
  tag.position.y = 0.25;
  head.add(tag);
  scene.add(g);
  scene.add(hl);
  scene.add(hr);
  MP.avatar = {
    visible: true,
    head,
    hl,
    hr,
    set visible(v) {
      head.visible = hl.visible = hr.visible = v;
    },
  };
  return MP.avatar;
}
const mpQ = new THREE.Quaternion(),
  mpV = new THREE.Vector3();
function mpPose(m) {
  const a = mpAvatar();
  a.visible = true;
  scene.updateMatrixWorld();
  a.head.position.copy(surfaceRoot.localToWorld(mpV.set(...m.h)));
  a.head.quaternion.copy(surfaceRoot.quaternion).multiply(mpQ.set(...m.q));
  if (m.l) {
    a.hl.visible = true;
    a.hl.position.copy(surfaceRoot.localToWorld(mpV.set(...m.l)));
  } else a.hl.visible = false;
  if (m.r) {
    a.hr.visible = true;
    a.hr.position.copy(surfaceRoot.localToWorld(mpV.set(...m.r)));
  } else a.hr.visible = false;
}
function mpTick(dt) {
  if (!MP.conn || !MP.conn.open) return;
  MP.poseT += dt;
  if (MP.poseT < 0.06) return;
  MP.poseT = 0;
  scene.updateMatrixWorld();
  camera.getWorldPosition(tA);
  const h = surfaceRoot.worldToLocal(tA.clone());
  camera.getWorldQuaternion(mpQ);
  const q = surfaceRoot.quaternion.clone().invert().multiply(mpQ);
  const hp = (k) => {
    const c = ctrls[k];
    if (!c) return null;
    c.ray.getWorldPosition(tB);
    const l = surfaceRoot.worldToLocal(tB.clone());
    return [l.x, l.y, l.z];
  };
  mpSend({ t: 'pose', h: [h.x, h.y, h.z], q: [q.x, q.y, q.z, q.w], l: hp('left'), r: hp('right') });
}

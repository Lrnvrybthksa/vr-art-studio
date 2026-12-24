'use strict';
// xr.js — VR controllers: walking, turning, grabbing, painting, sculpting and the menu laser.

// ================== XR controllers ==================
// ctrls.left / ctrls.right hold either a controller or a tracked hand (isHand). Hands have no buttons:
// a pinch acts like the trigger, and the index fingertip is the brush tip.
const ctrls = {},
  handFactory = new XRHandModelFactory();
for (let i = 0; i < 2; i++) {
  const c = renderer.xr.getController(i),
    hand = renderer.xr.getHand(i);
  rig.add(c);
  rig.add(hand);
  hand.add(handFactory.createHandModel(hand, 'spheres'));
  c.addEventListener('connected', (e) => {
    const src = e.data;
    if (!src.gamepad && !src.hand) return;
    ctrls[src.handedness] = {
      ray: c,
      src,
      prev: [],
      prevTrig: false,
      isHand: !!src.hand,
      hand,
      pinch: false,
      pinchPrev: false,
    };
    attachTools();
    if (src.hand) toast('Hands on: touch the canvas with your index finger · pinch to click');
  });
  c.addEventListener('disconnected', () => {
    for (const k in ctrls) if (ctrls[k].ray === c) delete ctrls[k];
    attachTools();
  });
  c.addEventListener('selectstart', () => {
    for (const k in ctrls) if (ctrls[k].ray === c && ctrls[k].isHand) ctrls[k].pinch = true;
  });
  c.addEventListener('selectend', () => {
    for (const k in ctrls) if (ctrls[k].ray === c && ctrls[k].isHand) ctrls[k].pinch = false;
  });
}
// World position of the brush tip: the tool's tip for a controller, the index fingertip for a hand.
function getTip(ctrl, out) {
  const j = ctrl.isHand && ctrl.hand.joints['index-finger-tip'];
  if (j) {
    return j.getWorldPosition(out);
  }
  return tipPoint.getWorldPosition(out);
}
function tipObj(ctrl) {
  return (ctrl.isHand && ctrl.hand.joints['index-finger-tip']) || ctrl.ray;
}
// With hands there is nothing to hold the menu, so it floats in front of you (pinch with the menu hand in empty space to call it back).
function placePanelWorld() {
  scene.updateMatrixWorld();
  camera.getWorldPosition(headPos);
  camera.getWorldDirection(fwd);
  fwd.y = 0;
  if (fwd.lengthSq() < 1e-4) fwd.set(0, 0, -1);
  fwd.normalize();
  const left = tA.crossVectors(UP, fwd).normalize();
  scene.add(panelMesh);
  panelMesh.position.copy(headPos).addScaledVector(fwd, 0.5).addScaledVector(left, 0.22);
  panelMesh.position.y -= 0.22;
  panelMesh.lookAt(headPos);
  panelMesh.scale.setScalar(S.set.panelScale * 1.5);
  panelMesh.visible = true;
}
function placePanelDesktop() {
  camera.add(panelMesh);
  panelMesh.position.set(-0.47, -0.19, -0.62);
  panelMesh.rotation.set(0, 0.3, 0);
  panelMesh.scale.setScalar(1);
}
function attachTools() {
  const bh = ctrls[S.brushHand],
    ph = ctrls[otherHand()];
  if (bh) {
    if (bh.isHand) brushTool.removeFromParent();
    else bh.ray.add(brushTool);
    bh.ray.add(rayLine);
  } else {
    brushTool.removeFromParent();
    rayLine.removeFromParent();
  }
  if (ph && ph.isHand) placePanelWorld();
  else if (ph) {
    ph.ray.add(panelMesh);
    panelMesh.position.set(0, 0.07, -0.07);
    panelMesh.rotation.set(-0.55, 0, 0);
    panelMesh.scale.setScalar(S.set.panelScale);
  } else if (renderer.xr.isPresenting) {
    camera.add(panelMesh);
    panelMesh.position.set(-0.25, -0.3, -0.55);
    panelMesh.rotation.set(-0.3, 0.3, 0);
    panelMesh.scale.setScalar(S.set.panelScale);
  } else placePanelDesktop();
  P.dirty = true;
}
// Trigger amount 0..1 (a pinch counts as a full pull).
const trigger = (ctrl) => (ctrl.isHand ? (ctrl.pinch ? 1 : 0) : ctrl.src.gamepad?.buttons[0]?.value || 0);
const btnPressed = (src, i) => !!(src.gamepad && src.gamepad.buttons[i] && src.gamepad.buttons[i].pressed);
function edge(ctrl, i) {
  const now = btnPressed(ctrl.src, i),
    prev = ctrl.prev[i] || false;
  ctrl.prev[i] = now;
  return now && !prev;
}
function pulse(ctrl, a, ms) {
  if (!S.set.haptics) return;
  try {
    ctrl.src.gamepad?.hapticActuators?.[0]?.pulse(clamp(a * S.set.buzz), ms);
  } catch (e) {}
}
const tA = new THREE.Vector3(),
  tB = new THREE.Vector3(),
  tS = new THREE.Vector3(),
  tQ = new THREE.Quaternion(),
  tM = new THREE.Matrix4(),
  tipW = new THREE.Vector3(),
  tE = new THREE.Euler();
const ray = new THREE.Raycaster();
let uiCapture = false;
const grab = { active: false, m: new THREE.Matrix4(), obj: null };
function moveRig(ax, ay, dt) {
  camera.getWorldDirection(tA);
  tA.y = 0;
  tA.normalize();
  tB.crossVectors(tA, UP).normalize();
  const sp = S.set.speed * dt;
  rig.position.addScaledVector(tA, -ay * sp).addScaledVector(tB, ax * sp);
  VIG.moving = Math.max(VIG.moving, Math.hypot(ax, ay));
}
function snapTurn(a) {
  camera.getWorldPosition(tA);
  rig.position.sub(tA).applyAxisAngle(UP, a).add(tA);
  rig.rotateY(a);
}
function showRing(lx, ly, rM) {
  ring.position.set(lx, ly, 0.002);
  ring.scale.setScalar(Math.max(0.002, rM));
  ring.visible = true;
}
function strokeAngle(o) {
  tA.set(1, 0, 0).transformDirection(o.matrixWorld);
  surfMesh.getWorldQuaternion(tQ);
  tA.applyQuaternion(tQ.invert());
  return Math.atan2(-tA.y, tA.x);
}
const tipL = new THREE.Vector3();
function contactInfo(ctrl) {
  const o = tipObj(ctrl);
  getTip(ctrl, tipW);
  const L = surfMesh.worldToLocal(tipL.copy(tipW));
  const inB = Math.abs(L.x) <= surf.w / 2 + 0.01 && Math.abs(L.y) <= surf.h / 2 + 0.01,
    near = inB && L.z < 0.15 && L.z > -0.1;
  if (near) showRing(L.x, L.y, S.sizeM * 0.5 * (0.35 + 0.65 * clamp((0.012 - L.z) / 0.035, 0.15, 1)));
  else ring.visible = false;
  const out = { near, inB, u: clamp(L.x / surf.w + 0.5), v: clamp(L.y / surf.h + 0.5), touch: false };
  if (inB && L.z < 0.012 && L.z > -0.1) {
    out.touch = true;
    out.pressure = clamp((0.012 - L.z) / 0.035, 0.15, 1);
    out.angle = strokeAngle(o);
  }
  return out;
}
function updateXR(dt) {
  scene.updateMatrixWorld();
  const bh = ctrls[S.brushHand],
    ph = ctrls[otherHand()];
  if (ph) {
    const g = ph.src.gamepad;
    if (g) {
      const ax = g.axes[2] || 0,
        ay = g.axes[3] || 0;
      if (Math.abs(ax) > 0.15 || Math.abs(ay) > 0.15) moveRig(ax, ay, dt);
    }
    if (edge(ph, 4)) undo();
    if (edge(ph, 5)) {
      panelMesh.visible = !panelMesh.visible;
      SFX.click();
    }
    if (edge(ph, 3)) {
      const L = SIZES[S.canvasKey].levels || 0;
      if (L) setLevel(S.level >= L ? 0 : S.level + 1);
    }
    const sq = ph.isHand ? ph.pinch : btnPressed(ph.src, 1);
    let grabStart = sq && !grab.active;
    // Hands only grab what they're close to; a pinch in empty space calls the menu back instead.
    if (grabStart && ph.isHand) {
      if (ph.pinchPrev) grabStart = false;
      else {
        tA.setFromMatrixPosition(ph.ray.matrixWorld);
        const sz = SIZES[S.canvasKey],
          near = (o, d) => o.visible && tA.distanceTo(o.getWorldPosition(tB)) < d;
        if (
          !near(refRoot, 0.5) &&
          !near(screenRoot, Math.max(0.5, S.scr.width * 0.6)) &&
          !(S.mode === 'sculpt'
            ? near(sculptRoot, 0.5)
            : near(surfaceRoot, Math.max(0.5, Math.max(sz.w, sz.h) * 0.55)))
        ) {
          placePanelWorld();
          SFX.click();
          grabStart = false;
        }
      }
    }
    if (ph.isHand) ph.pinchPrev = sq;
    if (grabStart) {
      grab.active = true;
      tA.setFromMatrixPosition(ph.ray.matrixWorld);
      grab.obj =
        refRoot.visible &&
        tA.distanceTo(refRoot.getWorldPosition(tB)) < Math.max(0.35, (S.ref === 'photo' ? S.refH : 0.4) * 0.7)
          ? refRoot
          : screenRoot.visible &&
              tA.distanceTo(screenRoot.getWorldPosition(tB)) < Math.max(0.45, S.scr.width * 0.6)
            ? screenRoot
            : S.mode === 'sculpt'
              ? sculptRoot
              : surfaceRoot;
      if (grab.obj === screenRoot) {
        S.scr.pos = 'custom';
        P.dirty = true;
      }
      if (grab.obj === refRoot) {
        S.refPos = 'custom';
        P.dirty = true;
      }
      grab.m.copy(ph.ray.matrixWorld).invert().multiply(grab.obj.matrixWorld);
      if (grab.obj === surfaceRoot && CITY.wall) {
        grab.active = false;
        toast('City walls stay where they are');
      } else {
        if (grab.obj === surfaceRoot) stand.visible = false;
        pulse(ph, 0.3, 30);
        SFX.tap();
      }
    } else if (!sq && grab.active) grab.active = false;
    if (grab.active) {
      tM.multiplyMatrices(ph.ray.matrixWorld, grab.m);
      tM.decompose(grab.obj.position, grab.obj.quaternion, tS);
      if (S.set.upright || grab.obj === sculptRoot || grab.obj === screenRoot) {
        tE.setFromQuaternion(grab.obj.quaternion, 'YXZ');
        grab.obj.rotation.set(0, tE.y, 0);
      }
      grab.obj.updateMatrixWorld(true);
    }
  }
  if (!bh) return;
  const g = bh.src.gamepad;
  if (g) {
    const ax = g.axes[2] || 0,
      ay = g.axes[3] || 0;
    stickTurn(ax, dt);
    if (Math.abs(ay) > 0.3 && Math.abs(ax) < 0.5) {
      if (S.mode === 'sculpt') S.sculptR = clamp(S.sculptR * Math.pow(2.5, -ay * dt), 0.008, 0.108);
      else if (activePiece()) scalePiece(Math.pow(3, -ay * dt));
      else S.sizeM = clamp(S.sizeM * Math.pow(3, -ay * dt), 0.002, 0.4);
      P.dirty = true;
    }
  }
  if (edge(bh, 4)) redo();
  if (edge(bh, 5)) {
    S.laser = !S.laser;
    toast('Laser paint ' + (S.laser ? 'ON' : 'OFF'));
    SFX.toggle();
  }
  if (edge(bh, 3)) cycleBrush();
  const sqEdge = edge(bh, 1);
  tA.setFromMatrixPosition(bh.ray.matrixWorld);
  tB.set(0, 0, -1).transformDirection(bh.ray.matrixWorld);
  ray.set(tA, tB);
  if (MR.placing && mrPlaceTick(bh)) return;
  const trig = trigger(bh),
    trigDown = trig > 0.5,
    trigEdge = trigDown && !bh.prevTrig;
  bh.prevTrig = trigDown;
  let len = 2.5;
  const pHit = panelMesh.visible ? hitPanel() : null;
  if (pHit) {
    len = pHit.distance;
    dot.position.copy(pHit.point);
    dot.visible = true;
    const [px, py] = panelPx(pHit);
    panelHover(px, py);
    if (trigEdge && !stroke.active && !sculpt.active) {
      uiCapture = true;
      panelPress(px, py);
      pulse(bh, 0.25, 15);
    } else if (trigDown && uiCapture) panelDrag(px, py);
  } else {
    dot.visible = false;
    setHover(null);
  }
  if (!trigDown && uiCapture) {
    uiCapture = false;
    panelRelease();
  }
  if (S.mode === 'paint' && S.brush === 'air') {
    if (stroke.active) endStroke();
    ring.visible = false;
    getTip(bh, tipW);
    if (trigDown && !uiCapture && !pHit) {
      airAdd(tipW, tipObj(bh));
      if (Math.random() < 0.3) pulse(bh, 0.05, 10);
    } else airEnd();
    rayLine.scale.z = len;
    rayLine.visible = !trigDown;
    return;
  }
  if (S.mode === 'paint' && S.brush === 'flame') {
    if (stroke.active) endStroke();
    const firing = trigDown && !uiCapture && !pHit;
    if (firing && trigEdge) snapshot();
    const fh = flamethrower(tA, tB, dt, firing);
    if (firing) pulse(bh, 0.25, 20);
    if (fh) {
      len = Math.min(len, fh.distance);
      const L = surfMesh.worldToLocal(fh.point.clone());
      showRing(L.x, L.y, (S.fire.wide ? 0.06 : 0.035) + fh.distance * (S.fire.wide ? 0.11 : 0.05));
    } else ring.visible = false;
    rayLine.scale.z = fh ? len : 3.5;
    rayLine.visible = !firing;
    return;
  }
  if (S.mode === 'paint' && S.brush === 'paintball') {
    if (stroke.active) endStroke();
    PB.cool -= dt;
    const sh = !pHit && surfaceRoot.visible ? ray.intersectObject(surfMesh, false)[0] : null;
    if (sh) {
      len = Math.min(len, sh.distance);
      const L = surfMesh.worldToLocal(sh.point.clone());
      showRing(L.x, L.y, Math.max(S.sizeM, 0.02) * 0.5);
    } else ring.visible = false;
    if (trigDown && !uiCapture && !pHit) {
      if (trigEdge) snapshot();
      if (trigEdge || (S.pb.auto && PB.cool <= 0)) {
        fireBall(tA, tB);
        PB.cool = 1 / S.pb.rate;
        pulse(bh, 0.6, 35);
      }
    }
    if (sqEdge && sh) pickColor(sh.uv.x, sh.uv.y);
    rayLine.scale.z = sh ? len : 12;
    rayLine.visible = true;
    return;
  }
  if (S.mode === 'glass') {
    ring.visible = false;
    if (stroke.active) endStroke();
    getTip(bh, tipW);
    toolSphere.position.copy(tipW);
    toolSphere.scale.setScalar(0.015);
    toolSphere.visible = true;
    if (trigDown && !uiCapture && !pHit) {
      if (glassApply(tipW, dt, false)) pulse(bh, 0.05, 10);
    }
    rayLine.scale.z = len;
    rayLine.visible = true;
    return;
  }
  if (S.mode === 'sculpt') {
    ring.visible = false;
    if (stroke.active) endStroke();
    getTip(bh, tipW);
    toolSphere.position.copy(tipW);
    toolSphere.scale.setScalar(S.sculptR);
    toolSphere.visible = true;
    if (trigDown && !uiCapture && !pHit && clay.mesh) {
      const first = !sculpt.active;
      const t = sculptStep(tipW, dt, false);
      if (t) {
        sndT = 'clay';
        sndL = 0.55;
        pulse(bh, first ? 0.3 : 0.05, first ? 20 : 10);
      }
    } else if (sculpt.active) sculptEnd();
    rayLine.scale.z = len;
    rayLine.visible = true;
    return;
  }
  let p = null;
  const distanceMode =
    S.laser || sprayLike(S.brush) || S.brush === 'tape' || S.brush === 'stencil' || TOUCH_TOOLS[S.brush];
  // the color picker also works on the reference board
  const board = S.brush === 'pick' && !pHit && !uiCapture ? refHit() : null;
  const ci = distanceMode ? null : contactInfo(bh);
  if (ci && ci.touch && !uiCapture) p = ci;
  let sHit = null;
  if (distanceMode && !pHit && !uiCapture) {
    sHit = ray.intersectObject(surfMesh, false)[0];
    if (sHit) {
      len = Math.min(len, sHit.distance);
      const L = surfMesh.worldToLocal(sHit.point.clone()),
        rM = sprayLike(S.brush)
          ? S.sizeM * 0.5 * (0.3 + sHit.distance * 2.5)
          : S.brush === 'stencil'
            ? S.stencil.size * 0.5
            : TOUCH_TOOLS[S.brush]
              ? TOOL_RING
              : S.sizeM * 0.5;
      showRing(L.x, L.y, rM);
      if (trigDown)
        p = {
          u: sHit.uv.x,
          v: sHit.uv.y,
          pressure: clamp((trig - 0.45) / 0.55, 0.2, 1),
          angle: strokeAngle(bh.ray),
          sprayR: rM,
        };
    } else ring.visible = false;
  }
  if (sqEdge) {
    if (ci && ci.inB && ci.near) pickColor(ci.u, ci.v);
    else {
      const h = sHit || ray.intersectObject(surfMesh, false)[0],
        b = refHit();
      if (b && (!h || b.distance < h.distance)) takeColor(refColor(b));
      else if (h) pickColor(h.uv.x, h.uv.y);
    }
  }
  if (board && (!sHit || board.distance < sHit.distance)) {
    len = board.distance;
    ring.visible = false;
    if (trigDown) {
      stroke.active = true;
      pickPreview(refColor(board), board.point, refRoot);
    } else if (stroke.active) endStroke();
  } else if (p) {
    const first = !stroke.active;
    paintAt(p, dt);
    if (first) {
      if (ci) {
        brushTouch(bh, p);
        SFX.tap();
      } else pulse(bh, 0.35, 25);
    } else if (S.brush === 'spray') pulse(bh, 0.05, 12);
    else if (ci) brushFeel(bh, p, dt);
  } else if (stroke.active) endStroke();
  rayLine.scale.z = len;
  rayLine.visible = !(ci && ci.near);
}

'use strict';
// desktop.js — Mouse and keyboard controls for the desktop preview, plus entering/leaving VR.

// ================== desktop controls ==================
const mouse = new THREE.Vector2(),
  keys = {};
let mPaint = false,
  mUI = false,
  mLook = false,
  mSculpt = false,
  shiftKey = false;
const setMouse = (e) => {
  mouse.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  shiftKey = e.shiftKey;
};
const cv = renderer.domElement;
cv.addEventListener('contextmenu', (e) => e.preventDefault());
const grabPlane = new THREE.Plane(),
  grabHit = new THREE.Vector3();
cv.addEventListener('pointerdown', (e) => {
  if (renderer.xr.isPresenting) return;
  setMouse(e);
  if (e.button === 2) {
    mLook = true;
    return;
  }
  if (e.button !== 0) return;
  scene.updateMatrixWorld();
  ray.setFromCamera(mouse, camera);
  const ph = hitPanel();
  if (ph) {
    mUI = true;
    const [px, py] = panelPx(ph);
    panelPress(px, py);
    return;
  }
  if (S.mode === 'glass') {
    mPaint = true;
    return;
  }
  if (S.mode === 'sculpt' && clay.mesh) {
    const h = ray.intersectObject(clay.mesh, false)[0];
    if (h) {
      mSculpt = true;
      camera.getWorldDirection(tA);
      grabPlane.setFromNormalAndCoplanarPoint(tA.negate(), h.point);
      grabHit.copy(h.point);
    }
    return;
  }
  const h = ray.intersectObject(surfMesh, false)[0];
  if (e.altKey) {
    const b = refHit();
    if (b && (!h || b.distance < h.distance)) takeColor(refColor(b));
    else if (h) pickColor(h.uv.x, h.uv.y);
    if (b || h) return;
  }
  mPaint = true;
  if (S.brush === 'paintball') {
    snapshot();
    PB.fireNow = true;
  }
});
addEventListener('pointerup', () => {
  if (mPaint) endStroke();
  mPaint = false;
  if (mUI) panelRelease();
  mUI = false;
  mLook = false;
  if (mSculpt) sculptEnd();
  mSculpt = false;
});
addEventListener('pointermove', (e) => {
  setMouse(e);
  if (mLook) {
    rig.rotation.y -= e.movementX * 0.004;
    camera.rotation.x = clamp(camera.rotation.x - e.movementY * 0.004, -1.4, 1.4);
  }
});
cv.addEventListener(
  'wheel',
  (e) => {
    camera.getWorldDirection(tA);
    tA.y = 0;
    tA.normalize();
    rig.position.addScaledVector(tA, -e.deltaY * 0.002);
  },
  { passive: true },
);
addEventListener('keydown', (e) => {
  // typing into the text box of the Create tab: keys are letters, not shortcuts
  if (TEXT.typing) {
    if (S.tab !== 'create' || e.key === 'Enter' || e.key === 'Escape') TEXT.typing = false;
    else if (e.key === 'Backspace') typeKey('back');
    else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey) typeKey(e.key);
    else return;
    P.dirty = true;
    e.preventDefault();
    return;
  }
  if ((e.key === 'Delete' || e.key === 'Backspace') && activePiece()) deletePiece();
  keys[e.code] = true;
  shiftKey = e.shiftKey;
  if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ') {
    e.shiftKey ? redo() : undo();
    e.preventDefault();
    return;
  }
  if ((e.ctrlKey || e.metaKey) && e.code === 'KeyY') {
    redo();
    e.preventDefault();
    return;
  }
  const n = e.key === '0' ? 10 : parseInt(e.key);
  if (n >= 1 && n <= 10) setBrush(BRUSHES[n - 1][0]);
  if (e.key === 'p' || e.key === 'P') setBrush('paintball');
  if ((e.key === 'f' || e.key === 'F') && !e.ctrlKey && !e.metaKey) setBrush('flame');
  if ((e.key === 'a' || e.key === 'A') && !e.ctrlKey && !e.metaKey && e.code !== 'KeyA') setBrush('air');
  if (e.key === '[') {
    if (S.mode === 'sculpt') S.sculptR = clamp(S.sculptR / 1.2, 0.008, 0.108);
    else if (activePiece()) scalePiece(1 / 1.1);
    else S.sizeM = clamp(S.sizeM / 1.25, 0.002, 0.4);
    P.dirty = true;
  }
  if (e.key === ']') {
    if (S.mode === 'sculpt') S.sculptR = clamp(S.sculptR * 1.2, 0.008, 0.108);
    else if (activePiece()) scalePiece(1.1);
    else S.sizeM = clamp(S.sizeM * 1.25, 0.002, 0.4);
    P.dirty = true;
  }
});
addEventListener('keyup', (e) => {
  keys[e.code] = false;
  shiftKey = e.shiftKey;
});
function updateDesktop(dt) {
  const f = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0),
    s = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
  if (f || s) {
    camera.getWorldDirection(tA);
    tA.y = 0;
    tA.normalize();
    tB.crossVectors(tA, UP);
    rig.position.addScaledVector(tA, f * 2 * dt).addScaledVector(tB, s * 2 * dt);
  }
  if (keys.KeyQ) rig.rotation.y += 1.5 * dt;
  if (keys.KeyE) rig.rotation.y -= 1.5 * dt;
  scene.updateMatrixWorld();
  ray.setFromCamera(mouse, camera);
  const ph = hitPanel();
  if (ph && !mPaint && !mSculpt) {
    const [px, py] = panelPx(ph);
    panelHover(px, py);
    if (mUI) panelDrag(px, py);
  } else if (P.hover && !mUI) {
    P.hover = null;
    P.dirty = true;
  }
  if (S.mode === 'glass') {
    ring.visible = false;
    const gh = GL.mesh && !(ph && !mPaint) ? ray.intersectObject(GL.mesh, false)[0] : null;
    toolSphere.visible = !!gh;
    if (gh) {
      toolSphere.position.copy(gh.point);
      toolSphere.scale.setScalar(0.015);
    }
    if (mPaint) glassApply(gh ? gh.point : GL.spinner.getWorldPosition(tA), dt, !gh && GL.tool === 'blow');
    return;
  }
  if (S.mode === 'sculpt') {
    ring.visible = false;
    let pt = null;
    if (mSculpt && S.sculptTool === 'grab') {
      if (ray.ray.intersectPlane(grabPlane, grabHit)) pt = grabHit;
    } else if (clay.mesh && !(ph && !mSculpt)) {
      const h = ray.intersectObject(clay.mesh, false)[0];
      if (h) pt = h.point;
    }
    toolSphere.visible = !!pt;
    if (pt) {
      toolSphere.position.copy(pt);
      toolSphere.scale.setScalar(S.sculptR);
    }
    if (mSculpt && pt) {
      if (sculptStep(pt, dt, shiftKey)) {
        sndT = 'clay';
        sndL = 0.5;
      }
    }
    return;
  }
  if (S.brush === 'air') {
    ring.visible = false;
    if (mPaint) {
      camera.getWorldPosition(tA);
      tA.addScaledVector(ray.ray.direction, 1.2);
      airAdd(tA, camera);
    } else airEnd();
    return;
  }
  if (S.brush === 'flame') {
    const firing = mPaint;
    if (firing && !FL.wasDesk) snapshot();
    FL.wasDesk = firing;
    camera.getWorldPosition(tA);
    tA.y -= 0.25;
    const h2 = ph && !mPaint ? null : ray.intersectObject(surfMesh, false)[0];
    if (h2) {
      tB.copy(h2.point).sub(tA).normalize();
      if (!firing) {
        const L = surfMesh.worldToLocal(h2.point.clone());
        showRing(L.x, L.y, 0.05);
      } else ring.visible = false;
    } else {
      tB.copy(ray.ray.direction);
      ring.visible = false;
    }
    flamethrower(tA, tB, dt, firing);
    return;
  }
  if (S.brush === 'paintball') {
    PB.cool -= dt;
    const h2 = ph && !mPaint ? null : ray.intersectObject(surfMesh, false)[0];
    if (h2) {
      const L = surfMesh.worldToLocal(h2.point.clone());
      showRing(L.x, L.y, Math.max(S.sizeM, 0.02) * 0.5);
    } else ring.visible = false;
    if (mPaint && (PB.fireNow || (S.pb.auto && PB.cool <= 0))) {
      camera.getWorldPosition(tA);
      fireBall(tA, ray.ray.direction);
      PB.fireNow = false;
      PB.cool = 1 / S.pb.rate;
    }
    return;
  }
  const h = ph && !mPaint ? null : ray.intersectObject(surfMesh, false)[0],
    board = S.brush === 'pick' && !(ph && !mPaint) ? refHit() : null;
  if (board && (!h || board.distance < h.distance)) {
    ring.visible = false;
    if (mPaint) {
      stroke.active = true;
      pickPreview(refColor(board), board.point, refRoot);
    }
  } else if (h) {
    const L = surfMesh.worldToLocal(h.point.clone()),
      rM = sprayLike(S.brush)
        ? S.sizeM * 0.5 * (0.3 + h.distance * 1.2)
        : S.brush === 'stencil'
          ? S.stencil.size * 0.5
          : TOUCH_TOOLS[S.brush]
            ? TOOL_RING
            : S.sizeM * 0.5;
    showRing(L.x, L.y, rM);
    if (mPaint) paintAt({ u: h.uv.x, v: h.uv.y, pressure: 1, angle: 0, sprayR: rM }, dt);
  } else {
    ring.visible = false;
    if (mPaint) liftStroke();
  }
}

// ================== session events ==================
const hud = document.getElementById('hud');
renderer.xr.addEventListener('sessionstart', () => {
  audioInit();
  camera.position.set(0, 0, 0);
  camera.rotation.set(0, 0, 0);
  rig.position.set(0, 0, 0);
  rig.rotation.set(0, 0, 0);
  S.level = 0;
  hud.style.display = 'none';
  attachTools();
  arCheck();
  setTimeout(() => {
    bringHere();
    if (sculpt.placed) placeClay();
  }, 800);
});
renderer.xr.addEventListener('sessionend', () => {
  endStroke();
  autosaveNow();
  sculptEnd();
  grab.active = false;
  if (uiCapture) {
    uiCapture = false;
    panelRelease();
  }
  for (const k in ctrls) delete ctrls[k];
  brushTool.removeFromParent();
  rayLine.removeFromParent();
  dot.visible = false;
  panelMesh.visible = true;
  placePanelDesktop();
  camera.position.set(0, 1.6, 0);
  camera.rotation.set(0, 0, 0);
  hud.style.display = '';
  arEnd();
});

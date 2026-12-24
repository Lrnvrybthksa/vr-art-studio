'use strict';
// main.js — Startup and the per-frame animation loop.

// ================== start ==================
buildRoom('studio');
createSurface();
setColor(S.color);
placePanelDesktop();
bringHere();
applyOverlays();
updateTool();
loadLibrary();

const clock = new THREE.Clock();
let frame = 0,
  lastToast = false;
renderer.setAnimationLoop(() => {
  perfBegin();
  const dt = Math.min(clock.getDelta(), 0.05);
  frame++;
  if (renderer.xr.isPresenting) updateXR(dt);
  else updateDesktop(dt);
  if (S.spin) turntable.rotation.y += dt * 0.6;
  if (roomTick) roomTick(dt, performance.now() / 1000);
  mediaTick(dt);
  pbTick(dt);
  glassTick(dt);
  selectTick();
  cityTick(dt);
  planTick(dt);
  comfortTick(dt);
  tourTick(dt);
  chTick(dt);
  mpTick(dt);
  tlTick(dt);
  fireTick(dt);
  psTick(FLAMEP, dt);
  psTick(SPARK, dt);
  psTick(SMOKE, dt);
  if (!FL.on && FL.roar) flameSound(0);
  FL.on = false;
  brushSound(sndT, sndL);
  sndT = '';
  sndL = 0;
  const toastOn = !!(P.toast && performance.now() < P.toast.until);
  if (toastOn !== lastToast) {
    lastToast = toastOn;
    P.dirty = true;
  }
  paperTick();
  refreshPanel();
  if (surf.full || surf.dr || surf.strip != null) uploadSurface();
  else if (surf.mipStale) refreshMips();
  autosaveTick();
  if (photoRequest) {
    photoRequest = false;
    takeStudioPhoto();
  }
  flashMesh.visible = flashT > 0;
  if (flashT > 0) {
    flashT -= dt;
    flashMesh.material.opacity = Math.max(0, flashT * 3);
  }
  fastLightTick();
  renderer.render(scene, camera);
  perfEnd();
});

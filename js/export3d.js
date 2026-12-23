'use strict';
// export3d.js — Saves air paintings and clay sculptures as one .glb file: a 3D format, with colors, that opens in
// Blender, Windows 3D Viewer, game engines and on websites.

function clayForExport() {
  const g = clay.geo.clone().applyMatrix4(clay.mesh.matrixWorld);
  let mat;
  if (S.clayGlass) {
    g.deleteAttribute('color');
    mat = new THREE.MeshStandardMaterial({
      color: S.clayColor,
      roughness: 0.05,
      transparent: true,
      opacity: 0.45,
    });
  } else mat = clayMat.clone();
  const m = new THREE.Mesh(g, mat);
  m.name = 'Sculpture';
  return [m];
}
function airForExport() {
  const kinds = { lit: [], glow: [] };
  for (const m of AIR.strokes)
    if (m.userData.n)
      kinds[m.material.blending === THREE.AdditiveBlending ? 'glow' : 'lit'].push(airCompact(m));
  for (const b of AIR.batches) kinds[b.kind].push(b.mesh.geometry.clone());
  return Object.entries(kinds)
    .filter(([, list]) => list.length)
    .map(([kind, list]) => {
      const opts = { vertexColors: true, side: THREE.DoubleSide },
        g = mergeGeometries(list, false);
      list.forEach((x) => x.dispose());
      const m = new THREE.Mesh(
        g,
        kind === 'glow'
          ? new THREE.MeshBasicMaterial(opts)
          : new THREE.MeshStandardMaterial({ ...opts, roughness: 0.8, metalness: 0 }),
      );
      m.name = kind === 'glow' ? 'Glow strokes' : 'Ribbons';
      return m;
    });
}
// what: 'air', 'clay' or 'both'. Returns the file as an ArrayBuffer, or null if there is nothing to save.
async function makeGLB(what) {
  airEnd();
  scene.updateMatrixWorld();
  const parts = [
    ...(what !== 'clay' ? airForExport() : []),
    ...(what !== 'air' && clay.mesh ? clayForExport() : []),
  ];
  if (!parts.length) return null;
  // put the art on the ground at the middle of the file instead of wherever it was in the room
  const box = new THREE.Box3(),
    root = new THREE.Group();
  root.name = 'Open Studio art';
  for (const m of parts) {
    root.add(m);
    box.expandByObject(m);
  }
  const c = box.getCenter(new THREE.Vector3());
  for (const m of parts) m.geometry.translate(-c.x, -box.min.y, -c.z);
  try {
    const { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js');
    return await new GLTFExporter().parseAsync(root, { binary: true });
  } finally {
    for (const m of parts) {
      m.geometry.dispose();
      m.material.dispose();
    }
  }
}
async function exportGLB(what) {
  try {
    const data = await makeGLB(what);
    if (!data) {
      toast(
        what === 'air'
          ? 'No air painting yet (Layers tab)'
          : 'Nothing to save yet — sculpt or air paint first',
      );
      SFX.error();
      return;
    }
    downloadBlob(new Blob([data], { type: 'model/gltf-binary' }), 'open-studio-3d-' + Date.now() + '.glb');
    toast('Saved .glb to Downloads (Blender, 3D viewers, games)');
    SFX.save();
  } catch (e) {
    toast("Couldn't make the 3D file" + (navigator.onLine === false ? ' — go online once first' : ''));
    SFX.error();
  }
}
// Download the exporter quietly while online, so 3D export also works offline later.
if (window.requestIdleCallback)
  setTimeout(
    () => requestIdleCallback(() => import('three/addons/exporters/GLTFExporter.js').catch(() => {})),
    15000,
  );

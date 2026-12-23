'use strict';
// tools.js — The 3D tools in your hand: brush, spray can, paintball gun, sculpt loop.

// ================== tools in hand ==================
const brushTool = new THREE.Group();
const handleM = new THREE.Mesh(new THREE.CylinderGeometry(0.0055, 0.0075, 0.14, 12), lam('#b5452f'));
handleM.rotation.x = -Math.PI / 2;
handleM.position.z = -0.045;
brushTool.add(handleM);
const ferrule = new THREE.Mesh(new THREE.CylinderGeometry(0.0062, 0.0058, 0.025, 12), lam('#c8c8cc'));
ferrule.rotation.x = -Math.PI / 2;
ferrule.position.z = -0.125;
brushTool.add(ferrule);
const tipMat = lam(S.color);
const tip = new THREE.Mesh(new THREE.ConeGeometry(0.0058, 0.035, 12), tipMat);
tip.rotation.x = -Math.PI / 2;
tip.position.z = -0.1525;
brushTool.add(tip);
const stick = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.012, 0.09), tipMat);
stick.position.z = -0.125;
stick.visible = false;
brushTool.add(stick);
const tipPoint = new THREE.Object3D();
tipPoint.position.z = -0.17;
brushTool.add(tipPoint);
const can = new THREE.Group();
can.add(new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.15, 16), tipMat));
const capM = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.02, 0.03, 12), lam('#ddd'));
capM.position.y = 0.09;
can.add(capM);
const nozzle = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.01, 0.014), lam('#222'));
nozzle.position.set(0, 0.108, -0.008);
can.add(nozzle);
can.position.set(0, -0.06, -0.04);
can.visible = false;
brushTool.add(can);
const gun = new THREE.Group();
{
  const dark = lam('#2b2d33'),
    acc = lam('#f2b544');
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.055, 0.2), dark);
  body.position.set(0, 0.01, -0.07);
  gun.add(body);
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.2, 12), lam('#555a63'));
  bar.rotation.x = Math.PI / 2;
  bar.position.set(0, 0.02, -0.27);
  gun.add(bar);
  const hop = new THREE.Mesh(new THREE.SphereGeometry(0.036, 14, 10), tipMat);
  hop.scale.y = 1.2;
  hop.position.set(0, 0.075, -0.05);
  gun.add(hop);
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.08, 0.035), dark);
  grip.position.set(0, -0.04, 0.01);
  grip.rotation.x = 0.3;
  gun.add(grip);
  const tg = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.02, 0.04), acc);
  tg.position.set(0, -0.02, -0.03);
  gun.add(tg);
}
gun.visible = false;
brushTool.add(gun);
const loopTool = new THREE.Mesh(new THREE.TorusGeometry(0.012, 0.002, 8, 20), lam('#c8c8cc'));
loopTool.position.z = -0.17;
loopTool.visible = false;
brushTool.add(loopTool);
const toolSphere = new THREE.Mesh(
  new THREE.SphereGeometry(1, 16, 12),
  basic('#ffffff', { wireframe: true, transparent: true, opacity: 0.35 }),
);
toolSphere.visible = false;
scene.add(toolSphere);
const rayLine = new THREE.Line(
  new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -1)]),
  new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55 }),
);
const dot = new THREE.Mesh(new THREE.SphereGeometry(0.004, 10, 8), basic('#f2b544'));
dot.visible = false;
scene.add(dot);
function updateTool() {
  const sc = S.mode === 'sculpt' || S.mode === 'glass',
    sp = !sc && sprayLike(S.brush),
    dry = !sc && (S.brush === 'charcoal' || S.brush === 'pencil');
  const pbg = !sc && S.brush === 'paintball',
    flm = !sc && S.brush === 'flame';
  gun.visible = pbg;
  flameTool.visible = flm;
  can.visible = sp;
  stick.visible = dry;
  [handleM, ferrule].forEach((m) => (m.visible = !sp && !dry && !pbg && !flm));
  tip.visible = !sp && !dry && !sc && !pbg && !flm;
  loopTool.visible = sc;
  tipMat.color.set(
    sc
      ? S.mode === 'sculpt' && S.sculptTool === 'paint'
        ? S.color
        : S.clayColor
      : {
          eraser: '#ff9fb5',
          kneaded: '#9a9a9a',
          finger: '#e0b49a',
          stump: '#d8d0c0',
          chamois: '#e2c48a',
          blend: '#c8c8c8',
          air: '#ffffff',
          tape: '#3d8fe0',
          stencil: '#c9a77a',
          ember: '#ff7a1a',
          powder: '#3a3a3c',
          gas: '#c9b04a',
          lasso: '#e0218a',
          pick: '#ffffff',
        }[S.brush] || S.color,
  );
}

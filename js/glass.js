'use strict';
// glass.js — Glass blowing: bench, blowpipe, glory hole, shaping tools, cooling and the display shelf.

// ================== glass blowing ==================
const GL={root:new THREE.Group(),spinner:new THREE.Group(),mesh:null,N:44,prof:null,len:0.12,heat:1,color:'#3b8fd6',swirl:false,tool:'blow',cooled:false,spin:true,placed:false,open:false,shelfN:0,warned:0};
scene.add(GL.root);GL.root.visible=false;
{const wood=lam('#6b4a35'),steel=lam('#9aa3ab');
  GL.root.add(atPos(new THREE.Mesh(new THREE.BoxGeometry(1.4,0.06,0.45),wood),-0.35,0.55,0.15));
  for(const[x,z]of[[-1,-0.05],[0.3,-0.05],[-1,0.35],[0.3,0.35]])GL.root.add(atPos(new THREE.Mesh(new THREE.BoxGeometry(0.06,0.55,0.06),wood),x,0.275,z));
  for(const x of[-0.9,-0.15]){const y=new THREE.Mesh(new THREE.BoxGeometry(0.04,0.48,0.04),steel);y.position.set(x,0.82,0);GL.root.add(y);const cr=new THREE.Mesh(new THREE.TorusGeometry(0.03,0.006,6,12,Math.PI),steel);cr.position.set(x,1.06,0);cr.rotation.y=Math.PI/2;cr.rotation.x=Math.PI;GL.root.add(cr);}
  const pipe=new THREE.Mesh(new THREE.CylinderGeometry(0.011,0.011,1.2,10),steel);pipe.rotation.z=Math.PI/2;pipe.position.set(-0.6,1.05,0);GL.root.add(pipe);
  const mouth=new THREE.Mesh(new THREE.CylinderGeometry(0.016,0.016,0.05,10),lam('#c9a24a'));mouth.rotation.z=Math.PI/2;mouth.position.set(-1.2,1.05,0);GL.root.add(mouth);
  const fur=new THREE.Mesh(new THREE.BoxGeometry(0.8,1.2,0.8),lam('#3a3a40'));fur.position.set(1.0,0.6,-0.9);GL.root.add(fur);
  const hole=new THREE.Mesh(new THREE.CircleGeometry(0.2,24),basic('#ff8a2a'));hole.position.set(1.0,0.85,-0.49);GL.root.add(hole);
  // The glory hole borrows the canvas fire light (same color) instead of adding a light: changing the number of lights
  // makes three.js recompile every material in view, a visible freeze in the headset.
  GL.furSpot=new THREE.Object3D();GL.furSpot.position.set(1.0,0.9,-0.3);GL.root.add(GL.furSpot);
  const shelf=new THREE.Mesh(new THREE.BoxGeometry(1.2,0.04,0.35),wood);shelf.position.set(-1.6,1.0,-0.6);GL.root.add(shelf);
  GL.spinner.position.set(0,1.05,0);GL.root.add(GL.spinner);}
function atPos(o,x,y,z){o.position.set(x,y,z);return o;}
const glassMats=new Map();
// Real refraction ("transmission") makes three.js draw the whole scene a second time every frame (per eye in VR)
// while any glass is in view, so by default glass is see-through with a clear-coat shine and a small reflection image.
// "Realistic refraction" in the Glass tab switches back to the real thing.
let glassEnv=null;
function getGlassEnv(){if(glassEnv)return glassEnv;const c=mkCanvas(256,128),x=c.getContext('2d'),g=x.createLinearGradient(0,0,0,128);
  g.addColorStop(0,'#fdfdff');g.addColorStop(0.45,'#b8c4d4');g.addColorStop(0.55,'#6b5a48');g.addColorStop(1,'#2a221c');x.fillStyle=g;x.fillRect(0,0,256,128);
  x.fillStyle='rgba(255,255,255,0.9)';for(const wx of[30,110,190])x.fillRect(wx,22,34,30);   // bright "windows" give crisp highlights
  glassEnv=new THREE.CanvasTexture(c);glassEnv.mapping=THREE.EquirectangularReflectionMapping;glassEnv.colorSpace=THREE.SRGBColorSpace;glassEnv.userData.keep=true;return glassEnv;}
function applyGlassLook(m){const real=!!S.set.realGlass;m.transmission=real?1:0;m.transparent=!real;m.opacity=real?1:0.72;m.depthWrite=real;
  m.clearcoat=real?0:1;m.clearcoatRoughness=0.04;m.envMap=real?null:getGlassEnv();m.envMapIntensity=0.8;m.needsUpdate=true;}
function glassMat(hex){if(glassMats.has(hex))return glassMats.get(hex);const m=new THREE.MeshPhysicalMaterial({color:hex,transmission:1,roughness:0.05,thickness:0.04,ior:1.5,metalness:0,attenuationColor:new THREE.Color(hex),attenuationDistance:0.7,side:THREE.DoubleSide});
  m.userData.glass=true;m.userData.keep=true;applyGlassLook(m);glassMats.set(hex,m);return m;}
function setRealGlass(on){S.set.realGlass=on;saveSettings();const seen=new Set();scene.traverse(o=>{const m=o.material;if(m&&m.userData&&m.userData.glass&&!seen.has(m)){seen.add(m);applyGlassLook(m);}});for(const m of glassMats.values())applyGlassLook(m);}
const hotMat=new THREE.MeshStandardMaterial({color:'#ffb060',emissive:'#ff5a10',emissiveIntensity:1.6,roughness:0.3,side:THREE.DoubleSide});
function swirlTex(hex){const c=mkCanvas(256,64),x=c.getContext('2d');x.fillStyle='#ffffff';x.fillRect(0,0,256,64);x.fillStyle=hex;for(let i=-2;i<12;i++){x.beginPath();x.moveTo(i*28,0);x.lineTo(i*28+14,0);x.lineTo(i*28+44,64);x.lineTo(i*28+30,64);x.fill();}const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.wrapS=t.wrapT=THREE.RepeatWrapping;return t;}
function glassNew(){const N=GL.N;GL.prof=new Float32Array(N);for(let i=0;i<N;i++){const t=i/(N-1);GL.prof[i]=i===0?0.012:Math.max(0.012,0.045*Math.pow(Math.sin(Math.PI*Math.min(1,0.15+t*0.85)),0.6));}
  GL.len=0.12;GL.heat=1;GL.cooled=false;GL.open=false;glassRebuild();SFX.squish();}
function glassRebuild(){const N=GL.N,pts=[];for(let i=0;i<N;i++)pts.push(new THREE.Vector2(Math.max(0.002,GL.prof[i]),i/(N-1)*GL.len));if(!GL.open)pts.push(new THREE.Vector2(0.0005,GL.len+0.0005));
  const g=new THREE.LatheGeometry(pts,40);if(!GL.mesh){GL.mesh=new THREE.Mesh(g,hotMat);GL.mesh.rotation.z=-Math.PI/2;GL.spinner.add(GL.mesh);}else{GL.mesh.geometry.dispose();GL.mesh.geometry=g;}}
function glassPlace(){scene.updateMatrixWorld();camera.getWorldPosition(headPos);camera.getWorldDirection(fwd);fwd.y=0;if(fwd.lengthSq()<1e-4)fwd.set(0,0,-1);fwd.normalize();
  GL.root.position.copy(headPos).addScaledVector(fwd,renderer.xr.isPresenting?0.5:1.0);GL.root.position.y=rig.position.y-S.level*LEVEL_H;GL.root.rotation.set(0,0,0);GL.root.lookAt(headPos.x,GL.root.position.y,headPos.z);GL.root.visible=true;GL.placed=true;
  if(!renderer.xr.isPresenting)camera.rotation.x=-0.35;}
function glassEnter(){if(!GL.mesh)glassNew();if(!GL.placed)glassPlace();GL.root.visible=true;}
const glV=new THREE.Vector3();
function glassApply(worldP,dt,anywhere){
  if(!GL.mesh)return false;if(GL.cooled){if(performance.now()-GL.warned>3000){GL.warned=performance.now();toast('This piece is finished — tap New gather to start another');}return false;}
  const k=Math.max(0,GL.heat-0.15)/0.85;if(k<=0){if(performance.now()-GL.warned>3000){GL.warned=performance.now();toast('Too cold to shape — reheat it in the glory hole 🔥');}return false;}
  const N=GL.N,P=GL.prof;let ci=0;
  if(GL.tool!=='blow'){const L=GL.spinner.worldToLocal(glV.copy(worldP)),t=L.x/GL.len,rad=Math.hypot(L.y,L.z),ii=clamp(Math.round(t*(N-1)),0,N-1);if(!anywhere&&(t<-0.08||t>1.12||rad>P[ii]+0.06))return false;ci=clamp(t,0,1)*(N-1);}
  switch(GL.tool){
    case 'blow':{const mx=Math.max(...P);if(mx<0.16){for(let i=1;i<N;i++){const w=Math.sin(Math.PI*Math.min(1,0.1+i/(N-1)*0.9))*(0.5+i/(N-1)*0.5);P[i]=Math.min(0.16,P[i]+k*dt*0.022*w);}GL.len=Math.min(0.5,GL.len+k*dt*0.02);}break;}
    case 'jacks':for(let i=1;i<N;i++){const g=Math.exp(-((i-ci)**2)/4);P[i]=Math.max(0.005,P[i]-k*dt*0.05*g);}break;
    case 'paddle':{const tmp=P.slice();for(let i=1;i<N-1;i++){const g=Math.exp(-((i-ci)**2)/30),avg=(tmp[i-1]+tmp[i]*2+tmp[i+1])/4;P[i]+=(avg-P[i])*Math.min(1,g*k*dt*12);}break;}
    case 'flare':{GL.open=true;for(let i=Math.floor(ci);i<N;i++){const f=(i-ci)/Math.max(1,N-1-ci);P[i]=Math.min(0.3,P[i]+k*dt*0.07*f);}break;}
    case 'stretch':{const nl=Math.min(0.6,GL.len+k*dt*0.06),s=Math.sqrt(GL.len/nl);for(let i=1;i<N;i++)P[i]=Math.max(0.005,P[i]*s);GL.len=nl;break;}
  }
  glassRebuild();sndT=GL.tool==='blow'?'blow':'jacks';sndL=0.5;return true;
}
function glassTick(dt){if(!GL.mesh||!GL.root.visible)return;if(GL.spin)GL.spinner.rotation.x+=dt*2.2;
  if(!GL.cooled){GL.heat=Math.max(0,GL.heat-dt*0.03);hotMat.emissiveIntensity=Math.pow(GL.heat,1.4)*1.8;hotMat.color.set(GL.color).lerp(new THREE.Color('#ffb060'),Math.min(1,GL.heat*1.2));if(S.tab==='glass'&&Math.random()<0.1)P.dirty=true;}
  if(fireLight.parent!==GL.furSpot){GL.furSpot.add(fireLight);fireLight.position.set(0,0,0);}fireLight.intensity=2.2+Math.sin(performance.now()*0.013)*0.4;}
function glassReheat(){if(GL.cooled){toast('Already finished — start a New gather');return;}GL.heat=1;noiseBurst(1.2,'lowpass',500,.4);blip(90,.8,'sawtooth',.06,60);toast('Reheated in the glory hole 🔥');}
function glassFinish(){if(!GL.mesh||GL.cooled)return;GL.cooled=true;GL.heat=0;const m=glassMat(GL.color+(GL.swirl?'s':'')).clone();m.userData.keep=false;m.color.set(GL.color);if(GL.swirl){m.map=swirlTex(GL.color);m.color.set('#ffffff');}GL.mesh.material=m;
  [1046,1318,1568].forEach((f,i)=>setTimeout(()=>blip(f,.5,'sine',.08),i*120));toast('Annealed and cooled — real glass now ✨');P.dirty=true;}
function glassDisplay(){if(!GL.mesh)return;if(!GL.cooled)glassFinish();const piece=new THREE.Mesh(GL.mesh.geometry.clone(),GL.mesh.material);const n=GL.shelfN++;piece.position.set(-2.1+(n%5)*0.24,1.02,-0.6+Math.floor(n/5)*0.0);piece.scale.setScalar(Math.min(1,0.3/Math.max(GL.len,0.1)));GL.root.add(piece);
  toast('Placed on the display shelf');GL.mesh.material=hotMat;glassNew();}
function exportGeoOBJ(geo,name){const g=geo.index?geo:mergeVertices(geo);const P=g.attributes.position.array,I=g.index.array,out=['# Made in Open Studio VR','o '+name];for(let i=0;i<P.length;i+=3)out.push(`v ${P[i].toFixed(5)} ${P[i+1].toFixed(5)} ${P[i+2].toFixed(5)}`);for(let i=0;i<I.length;i+=3)out.push(`f ${I[i]+1} ${I[i+1]+1} ${I[i+2]+1}`);
  downloadBlob(new Blob([out.join('\n')],{type:'text/plain'}),'open-studio-'+name+'-'+Date.now()+'.obj');toast('Exported .obj');SFX.save();}
const GLASS_COLORS=[['Cobalt','#3b6fd6'],['Teal','#1fa39a'],['Emerald','#2f9a5a'],['Amber','#d98a2a'],['Ruby','#c0283a'],['Violet','#7b3cc0'],['Clear','#e8f4ff'],['Smoke','#5a5f6a']];

'use strict';
// xrsession.js — Enter VR / Enter Mixed Reality buttons, headset performance settings,
// passthrough (see your real room), putting the canvas on a real wall, and the VR & MR menu tab.

S.mr={active:false,pass:false,placing:false,fog:null};

// ---------- the buttons on the page ----------
const xrBar=document.createElement('div');
xrBar.style.cssText='position:fixed;bottom:20px;left:50%;transform:translateX(-50%);display:flex;gap:12px;z-index:10';
document.body.appendChild(xrBar);
function xrButton(text,onClick){const b=document.createElement('button');b.textContent=text;
  b.style.cssText='padding:12px 18px;border:1px solid #fff;border-radius:6px;background:rgba(0,0,0,.35);color:#fff;font:13px sans-serif;letter-spacing:.5px;cursor:pointer;opacity:.85';
  b.onmouseenter=()=>b.style.opacity='1';b.onmouseleave=()=>b.style.opacity='.85';if(onClick)b.onclick=onClick;else{b.disabled=true;b.style.cursor='auto';b.style.opacity='.5';}xrBar.appendChild(b);return b;}
async function setupXRButtons(){
  xrBar.innerHTML='';
  if(!navigator.xr){xrButton(location.protocol==='https:'||location.hostname==='localhost'?'VR NOT SUPPORTED':'VR NEEDS HTTPS');return;}
  const [vr,ar]=await Promise.all(['immersive-vr','immersive-ar'].map(m=>navigator.xr.isSessionSupported(m).catch(()=>false)));
  if(vr)xrButton('ENTER VR',()=>startXR('immersive-vr'));
  if(ar)xrButton('ENTER MIXED REALITY',()=>startXR('immersive-ar'));
  if(!vr&&!ar)xrButton('VR NOT SUPPORTED');
}
let xrSession=null;
async function startXR(mode){
  if(xrSession)return;
  const features=['local-floor','bounded-floor','hand-tracking','layers'];if(mode==='immersive-ar')features.push('plane-detection');
  try{
    renderer.xr.setFramebufferScaleFactor(S.set.resScale||1);
    const session=await navigator.xr.requestSession(mode,{optionalFeatures:features});
    xrSession=session;S.mr.active=mode==='immersive-ar';
    session.addEventListener('end',()=>{xrSession=null;S.mr.active=false;S.mr.placing=false;setPassthrough(false);backing.visible=true;P.dirty=true;});
    await renderer.xr.setSession(session);renderer.xr.setFoveation(S.set.foveation);
    if(S.mr.active){setPassthrough(true);setTimeout(()=>toast('Mixed reality: your room is visible. VR & MR tab → put the canvas on a real wall'),1200);}
  }catch(e){alert('Could not start '+(mode==='immersive-ar'?'mixed reality':'VR')+': '+(e.message||e));}
}
setupXRButtons();

// ---------- passthrough ----------
// In a mixed reality session the browser shows the camera feed wherever nothing is drawn,
// so hiding the virtual world (sky, floor, buildings) reveals your real room.
function setPassthrough(on){
  if(on&&!S.mr.active)return;
  if(on&&!S.mr.pass){S.mr.fog=scene.fog;scene.fog=null;}
  if(!on&&S.mr.pass){scene.fog=S.mr.fog;}
  S.mr.pass=on;roomGroup.visible=!on;P.dirty=true;
}
// Building a new world brings its fog and scenery back; keep them hidden while passthrough is on.
function mrAfterRoom(){if(S.mr.pass){S.mr.fog=scene.fog;scene.fog=null;roomGroup.visible=false;}}

// ---------- canvas on a real wall ----------
const mrV=new THREE.Vector3(),mrN=new THREE.Vector3(),mrO=new THREE.Vector3(),mrD=new THREE.Vector3(),mrM=new THREE.Matrix4(),mrI=new THREE.Matrix4(),mrP=new THREE.Vector3();
// Ask the headset for walls it knows about (Quest: from your room setup) and find where the pointer ray hits one.
function hitDetectedWall(ctrl){
  const frame=renderer.xr.getFrame(),ref=renderer.xr.getReferenceSpace();if(!frame||!frame.detectedPlanes||!ref)return null;
  mrO.setFromMatrixPosition(ctrl.ray.matrixWorld);mrD.set(0,0,-1).transformDirection(ctrl.ray.matrixWorld);
  let best=null;
  for(const plane of frame.detectedPlanes){if(plane.orientation!=='vertical')continue;const pose=frame.getPose(plane.planeSpace,ref);if(!pose)continue;
    mrM.fromArray(pose.transform.matrix).premultiply(rig.matrixWorld);   // plane space -> world (reference space is the rig)
    const n=mrN.set(0,1,0).transformDirection(mrM),p0=mrP.setFromMatrixPosition(mrM),den=n.dot(mrD);if(Math.abs(den)<1e-4)continue;
    const t=mrV.copy(p0).sub(mrO).dot(n)/den;if(t<0.1||t>8||(best&&t>best.t))continue;
    const hit=mrO.clone().addScaledVector(mrD,t),local=hit.clone().applyMatrix4(mrI.copy(mrM).invert());
    let x0=1e9,x1=-1e9,z0=1e9,z1=-1e9;for(const q of plane.polygon){x0=Math.min(x0,q.x);x1=Math.max(x1,q.x);z0=Math.min(z0,q.z);z1=Math.max(z1,q.z);}
    if(local.x<x0-0.05||local.x>x1+0.05||local.z<z0-0.05||local.z>z1+0.05)continue;
    best={t,point:hit,normal:n.clone()};}
  return best;
}
function placeOnWall(point,normal){
  normal.y=0;if(normal.lengthSq()<1e-4)return;normal.normalize();
  camera.getWorldPosition(headPos);if(mrV.copy(headPos).sub(point).dot(normal)<0)normal.negate();   // face the side you're standing on
  surfaceRoot.position.copy(point).addScaledVector(normal,0.006);surfaceRoot.lookAt(mrV.copy(surfaceRoot.position).add(normal));
  stand.visible=false;backing.visible=false;surfaceRoot.updateMatrixWorld(true);placeRef();
}
// While placing: the pointer shows where it would go; trigger/pinch places it.
// No detected wall? Touch the wall with the brush tip (or fingertip) and pull: it goes right there.
function mrPlaceTick(ctrl){
  const hit=hitDetectedWall(ctrl);
  rayLine.visible=true;rayLine.scale.z=hit?hit.t:2.5;
  const down=trigger(ctrl)>0.5,edgeDown=down&&!ctrl.prevTrig;ctrl.prevTrig=down;
  if(!edgeDown)return true;
  if(hit)placeOnWall(hit.point,hit.normal);
  else{getTip(ctrl,mrP);camera.getWorldPosition(headPos);placeOnWall(mrP.clone(),mrV.copy(headPos).sub(mrP));}
  S.mr.placing=false;SFX.thud();pulse(ctrl,.5,40);toast(hit?'Canvas placed on your wall':'Canvas placed where you touched');P.dirty=true;return true;
}

// ---------- menu tab ----------
function drawVRTab(){
  const st=S.set,inXR=renderer.xr.isPresenting,mr=S.mr;
  label(inXR?(mr.active?'You are in mixed reality':'You are in VR'):'Not in the headset right now — use ENTER VR or ENTER MIXED REALITY on the page',24,104,19,'#ece9e2');
  label('Mixed reality',24,148,20,'#ece9e2');
  button('mr_pass',24,160,300,62,'Passthrough: '+(mr.pass?'ON':'OFF'),()=>{if(!mr.active){toast('Exit VR and tap ENTER MIXED REALITY on the page');SFX.error();return;}setPassthrough(!mr.pass);},{active:mr.pass,font:19,sub:mr.active?'see your real room':'needs mixed reality mode',sound:'toggle'});
  button('mr_wall',336,160,330,62,mr.placing?'Point at a wall…':'Put canvas on a real wall',()=>{mr.placing=!mr.placing;if(mr.placing)toast('Point at a wall and pull the trigger (or pinch). No wall detected? Touch the wall with the tip and pull.');},{active:mr.placing,font:19,sub:'trigger / pinch to place'});
  button('mr_here',678,160,322,62,'Back on the easel',()=>{mr.placing=false;bringHere();},{font:19,sub:'in front of you'});
  wrap('Quest 3 / 3S: walls come from your room setup (Settings → Physical space). Murals at real size look amazing on a real wall.',24,256,976,23,16,'#a9a59c');
  label('Hand tracking',24,316,20,'#ece9e2');
  wrap('Put the controllers down: touch the canvas with your index finger to paint (push in for more pressure), point and pinch to click the menu or spray, and pinch with your menu hand in empty space to bring the menu back.',24,344,976,23,16,'#d8d4cb');
  label('Edge detail (foveated rendering)',24,430,20,'#ece9e2');
  [[0,'Sharpest','full detail everywhere'],[0.5,'Balanced','slightly softer edges'],[1,'Fastest','softest edges, smoothest']].forEach(([v,n,sub],i)=>button('fv_'+i,24+i*330,440,318,56,n,()=>{st.foveation=v;saveSettings();if(inXR)renderer.xr.setFoveation(v);},{active:st.foveation===v,font:19,sub}));
  label('Render resolution (used next time you enter)',24,532,20,'#ece9e2');
  [[0.8,'Faster','smoother on big worlds'],[1,'Normal','default'],[1.2,'Sharper','crisper detail, heavier']].forEach(([v,n,sub],i)=>button('rs_'+i,24+i*330,542,318,56,n,()=>{st.resScale=v;saveSettings();if(inXR)toast('Takes effect next time you enter VR');},{active:st.resScale===v,font:19,sub}));
  label('Autosave',24,636,20,'#ece9e2');
  button('as_on',140,612,300,48,'Autosave: '+(st.autosave?'ON':'OFF'),()=>{st.autosave=!st.autosave;saveSettings();},{active:st.autosave,font:18,sound:'toggle'});
  button('as_now',452,612,200,48,'Save now',()=>{autosaveDirty=true;AUTO.last=0;autosaveNow().then(()=>toast('Autosaved'));},{font:18});
  label('Last autosave: '+autosaveAgo(),670,644,17,'#a9a59c');
  label('Your canvas comes back automatically next time you open the app.',24,690,15,'#a9a59c');
}

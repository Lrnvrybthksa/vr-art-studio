'use strict';
// surface.js — The paint canvas (2D canvas uploaded to a texture), every brush, and the paintball gun.

// ================== paint surface ==================
// Two layers: the painting (opaque, includes the canvas/brick texture) and a transparent sketch layer shown on top.
// surf.canvas / surf.ctx always mean the painting (saving and exports use it). Brushes draw on AL, the active layer.
function mkLayer(name){const canvas=document.createElement('canvas');canvas.width=canvas.height=1;return{name,canvas,ctx:canvas.getContext('2d',{willReadFrequently:true}),tex:null,dr:null,full:true,mipStale:false,mipT:0,used:false};}
const LAYERS={paint:mkLayer('paint'),sketch:mkLayer('sketch')};
const surf={canvas:LAYERS.paint.canvas,ctx:LAYERS.paint.ctx,base:document.createElement('canvas'),w:.9,h:.6,pxW:1024,pxH:683,ppm:1000,undo:[],redo:[],undoBytes:0,pend:null,pre:null,pattern:null};
surf.bctx=surf.base.getContext('2d');
let AL=LAYERS.paint;
function dirtyRect(L,x0,y0,x1,y1){const d=L.dr||(L.dr={x0:1e9,y0:1e9,x1:-1e9,y1:-1e9});d.x0=Math.min(d.x0,x0);d.y0=Math.min(d.y0,y0);d.x1=Math.max(d.x1,x1);d.y1=Math.max(d.y1,y1);}
// Every brush reports the area it touched: that area gets re-uploaded to the GPU and remembered for undo.
function markDirty(x,y,r){dirtyRect(AL,x-r,y-r,x+r,y+r);autosaveDirty=true;
  const p=surf.pend;if(p&&p.L===AL){const b=p.sb||(p.sb={x0:1e9,y0:1e9,x1:-1e9,y1:-1e9});b.x0=Math.min(b.x0,x-r);b.y0=Math.min(b.y0,y-r);b.x1=Math.max(b.x1,x+r);b.y1=Math.max(b.y1,y+r);}}
const markAll=()=>markDirty(surf.pxW/2,surf.pxH/2,Math.max(surf.pxW,surf.pxH));
function uploadLayer(L){
  const tex=L.tex,props=renderer.properties.get(tex);
  if(L.full||!props.__webglTexture||props.__version!==tex.version){if(L.full){tex.needsUpdate=true;L.full=false;}L.dr=null;return;}
  const d=L.dr;if(!d)return;L.dr=null;
  const x0=clamp(Math.floor(d.x0),0,surf.pxW),y0=clamp(Math.floor(d.y0),0,surf.pxH),x1=clamp(Math.ceil(d.x1),0,surf.pxW),y1=clamp(Math.ceil(d.y1),0,surf.pxH),w=x1-x0,h=y1-y0;
  if(w<=0||h<=0)return;
  if(w*h>surf.pxW*surf.pxH*0.5){tex.needsUpdate=true;return;}
  try{
    const img=L.ctx.getImageData(x0,y0,w,h),gl=renderer.getContext();
    renderer.state.bindTexture(gl.TEXTURE_2D,props.__webglTexture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);gl.pixelStorei(gl.UNPACK_ALIGNMENT,4);
    gl.texSubImage2D(gl.TEXTURE_2D,0,x0,surf.pxH-(y0+h),w,h,gl.RGBA,gl.UNSIGNED_BYTE,img);
    L.mipStale=true;if(performance.now()-L.mipT>250)refreshMips(L);
  }catch(e){tex.needsUpdate=true;}
}
// Rebuilding mipmaps for a big canvas every frame is costly; up close only the full-res level shows, so refresh the smaller levels ~4x/sec and once when painting pauses.
function refreshMips(L){const props=renderer.properties.get(L.tex);if(!props.__webglTexture)return;const gl=renderer.getContext();renderer.state.bindTexture(gl.TEXTURE_2D,props.__webglTexture);gl.generateMipmap(gl.TEXTURE_2D);L.mipStale=false;L.mipT=performance.now();}
function uploadLayers(){for(const L of Object.values(LAYERS))if(L.tex){if(L.full||L.dr)uploadLayer(L);else if(L.mipStale)refreshMips(L);}}
function layerTex(L){if(L.tex)L.tex.dispose();L.tex=new THREE.CanvasTexture(L.canvas);L.tex.colorSpace=THREE.SRGBColorSpace;L.tex.anisotropy=4;L.full=true;return L.tex;}
// The sketch layer only takes memory once you use it.
function ensureSketch(){const L=LAYERS.sketch;if(L.canvas.width!==surf.pxW||L.canvas.height!==surf.pxH){L.canvas.width=surf.pxW;L.canvas.height=surf.pxH;surfMat.uniforms.uSketch.value=layerTex(L);}L.used=true;applyOverlays();}
function setLayer(name){commitUndo();if(name==='sketch')ensureSketch();AL=LAYERS[name];S.sketch.layer=name;if(name==='sketch'&&!S.sketch.show){S.sketch.show=true;applyOverlays();}P.dirty=true;}
const overlayVS=`varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`;
const overlayFS=`
uniform sampler2D map; uniform float uGray; uniform float uGrid; uniform float uThirds; uniform vec3 uTint;
uniform sampler2D uSketch; uniform float uSketchOp;
uniform sampler2D uLayer; uniform float uLayerOp; uniform vec4 uLayerXf; uniform float uLayerFlip; uniform float uLayerGray;
varying vec2 vUv;
float lineAt(float v,float n){ if(n<0.5) return 0.0; float x=v*n; float f=fract(x); float w=fwidth(x)*1.3; return 1.0-smoothstep(0.0,w,min(f,1.0-f)); }
void main(){
  vec3 col=texture2D(map,vUv).rgb*uTint;
  if(uSketchOp>0.001){ vec4 sk=texture2D(uSketch,vUv); col=mix(col,sk.rgb*uTint,sk.a*uSketchOp); }
  if(uLayerOp>0.001){ vec2 r=(vUv-0.5-uLayerXf.zw)/uLayerXf.xy+0.5; if(uLayerFlip>0.5) r.x=1.0-r.x;
    if(r.x>=0.0&&r.x<=1.0&&r.y>=0.0&&r.y<=1.0){ vec3 lc=texture2D(uLayer,r).rgb; if(uLayerGray>0.5) lc=vec3(dot(lc,vec3(0.2126,0.7152,0.0722))); col=mix(col,lc,uLayerOp); } }
  if(uGray>0.5){ float l=dot(col,vec3(0.2126,0.7152,0.0722)); col=vec3(l); }
  float g=max(lineAt(vUv.x,uGrid),lineAt(vUv.y,uGrid));
  col=mix(col,vec3(0.1,0.55,1.0),g*0.8);
  float t=max(lineAt(vUv.x,3.0*uThirds),lineAt(vUv.y,3.0*uThirds));
  col=mix(col,vec3(1.0,0.25,0.6),t*0.75);
  gl_FragColor=vec4(col,1.0);
  #include <colorspace_fragment>
}`;
let BLANK=null;
function overlayMat(){if(!BLANK){BLANK=new THREE.DataTexture(new Uint8Array([0,0,0,255]),1,1);BLANK.needsUpdate=true;}
  return new THREE.ShaderMaterial({uniforms:{map:{value:null},uGray:{value:0},uGrid:{value:0},uThirds:{value:0},uTint:{value:new THREE.Vector3(1,1,1)},uSketch:{value:BLANK},uSketchOp:{value:0},uLayer:{value:BLANK},uLayerOp:{value:0},uLayerXf:{value:new THREE.Vector4(1,1,0,0)},uLayerFlip:{value:0},uLayerGray:{value:0}},vertexShader:overlayVS,fragmentShader:overlayFS});}
const surfMat=overlayMat();
const surfaceRoot=new THREE.Group();scene.add(surfaceRoot);
const surfMesh=new THREE.Mesh(new THREE.PlaneGeometry(1,1),surfMat);surfaceRoot.add(surfMesh);
const BACK_EASEL=lam('#e2dccf'),BACK_MURAL=lam('#8d8a85');
const backing=new THREE.Mesh(new THREE.BoxGeometry(1,1,1),BACK_EASEL);surfaceRoot.add(backing);
const stand=new THREE.Group();surfaceRoot.add(stand);const frameGroup=new THREE.Group();surfaceRoot.add(frameGroup);
const lampLight=new THREE.PointLight(0xffc98a,3,5,1.5);surfaceRoot.add(lampLight);
const lampBulb=new THREE.Mesh(new THREE.SphereGeometry(0.04,12,8),basic('#fff1cc'));lampLight.add(lampBulb);
const ring=new THREE.Mesh(new THREE.RingGeometry(0.8,1,40),basic('#ffffff',{transparent:true,opacity:.85}));ring.visible=false;surfMesh.add(ring);
ring.add(new THREE.Mesh(new THREE.RingGeometry(1,1.18,40),basic('#000000',{transparent:true,opacity:.6})));

// paper grain for charcoal & pencil (paper "tooth")
const GRAIN=new Float32Array(65536);{const r=mulberry32(77),coarse=new Float32Array(64*64).map(()=>r());
  for(let y=0;y<256;y++)for(let x=0;x<256;x++){const gx=x/4,gy=y/4,ix=Math.floor(gx),iy=Math.floor(gy),fx=gx-ix,fy=gy-iy,c=(i,j)=>coarse[((j&63)*64)+(i&63)];
    const v=(c(ix,iy)*(1-fx)+c(ix+1,iy)*fx)*(1-fy)+(c(ix,iy+1)*(1-fx)+c(ix+1,iy+1)*fx)*fy;GRAIN[y*256+x]=v*0.55+r()*0.45;}}

function drawBase(){
  const c=surf.bctx,W=surf.pxW,H=surf.pxH,ppm=surf.ppm,rnd=mulberry32(7);c.globalAlpha=1;
  const speck=(n,cols,a,sz)=>{c.globalAlpha=a;for(let i=0;i<n;i++){c.fillStyle=cols[i%cols.length];const s=sz*(0.5+rnd());c.fillRect(rnd()*W,rnd()*H,s,s);}c.globalAlpha=1;};
  switch(S.surfaceKey){
    case 'canvas':{c.fillStyle='#f3efe6';c.fillRect(0,0,W,H);const st=Math.max(2,ppm*0.0015);c.globalAlpha=.03;
      for(let x=0;x<W;x+=st){c.fillStyle=rnd()<.5?'#000':'#fff';c.fillRect(x,0,st*.5,H);}for(let y=0;y<H;y+=st){c.fillStyle=rnd()<.5?'#000':'#fff';c.fillRect(0,y,W,st*.5);}c.globalAlpha=1;break;}
    case 'paper':c.fillStyle='#fbf8f1';c.fillRect(0,0,W,H);speck(W*H/300,['#000','#c9b9a0'],.05,1.5);break;
    case 'toned':c.fillStyle='#c9a77a';c.fillRect(0,0,W,H);speck(W*H/200,['#8a6b45','#e8d2b0'],.12,2);break;
    case 'black':c.fillStyle='#18181b';c.fillRect(0,0,W,H);speck(W*H/400,['#333'],.3,1.5);break;
    case 'brick':{c.fillStyle='#b8b0a3';c.fillRect(0,0,W,H);const bw=0.215*ppm,bh=0.065*ppm,m=Math.max(1,0.01*ppm),cols=['#9c4a35','#a85a40','#8e3f2e','#b0634a','#93503a','#7f3a2b'];let row=0;
      for(let y=0;y<H;y+=bh+m,row++)for(let x=-(row%2)*bw/2;x<W;x+=bw+m){c.fillStyle=cols[Math.floor(rnd()*cols.length)];c.fillRect(x,y,bw,bh);}
      speck(W*H/150,['#000','#fff'],.06,2);break;}
    case 'concrete':{c.fillStyle='#a19e98';c.fillRect(0,0,W,H);speck(W*H/120,['#7d7a75','#c3c0ba'],.25,2);
      for(let i=0;i<24;i++){const x=rnd()*W,y=rnd()*H,r=(0.2+rnd()*0.6)*ppm;const g=c.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,'rgba(60,55,50,0.08)');g.addColorStop(1,'rgba(60,55,50,0)');c.fillStyle=g;c.fillRect(x-r,y-r,2*r,2*r);}break;}
  }
}
function createSurface(){
  const sz=SIZES[S.canvasKey],maxDim=Math.max(sz.w,sz.h);
  let longPx=Math.round(Math.min(MAXTEX,Math.max(1024,maxDim*1300)));
  let pxW=sz.w>=sz.h?longPx:Math.round(longPx*sz.w/sz.h),pxH=sz.h>sz.w?longPx:Math.round(longPx*sz.h/sz.w);
  if(pxW*pxH>8e6){const k=Math.sqrt(8e6/(pxW*pxH));pxW=Math.round(pxW*k);pxH=Math.round(pxH*k);}
  Object.assign(surf,{w:sz.w,h:sz.h,pxW,pxH,ppm:pxW/sz.w,undo:[],redo:[],undoBytes:0,pend:null});
  surf.canvas.width=surf.base.width=pxW;surf.canvas.height=surf.base.height=pxH;
  const SK=LAYERS.sketch;SK.canvas.width=SK.canvas.height=1;SK.used=false;if(SK.tex){SK.tex.dispose();SK.tex=null;}surfMat.uniforms.uSketch.value=BLANK;AL=LAYERS.paint;S.sketch.layer='paint';
  drawBase();surf.ctx.drawImage(surf.base,0,0);surf.pattern=surf.ctx.createPattern(surf.base,'no-repeat');surf.blank=mkCanvas(pxW,pxH);surf.blank.getContext('2d').drawImage(surf.base,0,0);surf.tw=Math.ceil(pxW/4);surf.tooth=new Uint8Array(surf.tw*Math.ceil(pxH/4));
  surfMat.uniforms.map.value=layerTex(LAYERS.paint);
  surfMesh.geometry.dispose();surfMesh.geometry=new THREE.PlaneGeometry(sz.w,sz.h);
  S.currentId=null;S.level=0;rig.position.y=0;PB.drips.length=0;resetHistory();drawReference();applyOverlays();
}
function resetHistory(){S.before=scaledCopy(surf.canvas,1200);S.progress=[scaledCopy(surf.canvas,600)];S.strokeCount=0;if(typeof timelapseReset==='function')timelapseReset();}
// Undo keeps only the rectangle each edit changed, so even an 8-megapixel mural gets lots of steps.
// snapshot() copies the active layer before an edit; commitUndo() later crops out just the changed area.
const UNDO_BUDGET=160e6,UNDO_MAX=60;
function snapshot(){commitUndo();
  if(!surf.pre||surf.pre.width!==surf.pxW||surf.pre.height!==surf.pxH)surf.pre=mkCanvas(surf.pxW,surf.pxH);
  const p=surf.pre.getContext('2d');p.clearRect(0,0,surf.pxW,surf.pxH);p.drawImage(AL.canvas,0,0);surf.pend={L:AL,sb:null};surf.redo.length=0;}
function commitUndo(){const p=surf.pend;if(!p)return;surf.pend=null;if(!p.sb)return;
  const x=clamp(Math.floor(p.sb.x0),0,surf.pxW),y=clamp(Math.floor(p.sb.y0),0,surf.pxH),w=clamp(Math.ceil(p.sb.x1),0,surf.pxW)-x,h=clamp(Math.ceil(p.sb.y1),0,surf.pxH)-y;if(w<=0||h<=0)return;
  const c=mkCanvas(w,h);c.getContext('2d').drawImage(surf.pre,x,y,w,h,0,0,w,h);
  surf.undo.push({L:p.L,x,y,w,h,c,bytes:w*h*4});surf.undoBytes+=w*h*4;
  while(surf.undo.length>1&&(surf.undo.length>UNDO_MAX||surf.undoBytes>UNDO_BUDGET))surf.undoBytes-=surf.undo.shift().bytes;
  if(typeof timelapseEdit==='function')timelapseEdit();}
// Put a stored rectangle back and return what was there, for the opposite stack.
function swapRegion(e){const cur=mkCanvas(e.w,e.h);cur.getContext('2d').drawImage(e.L.canvas,e.x,e.y,e.w,e.h,0,0,e.w,e.h);
  const c=e.L.ctx;c.save();c.globalCompositeOperation='source-over';c.globalAlpha=1;c.clearRect(e.x,e.y,e.w,e.h);c.drawImage(e.c,e.x,e.y);c.restore();
  dirtyRect(e.L,e.x,e.y,e.x+e.w,e.y+e.h);autosaveDirty=true;return{...e,c:cur};}
function undo(){if(S.mode==='sculpt')return sculptUndo();commitUndo();const e=surf.undo.pop();if(!e)return;surf.undoBytes-=e.bytes;PB.drips.length=0;surf.redo.push(swapRegion(e));toast('Undo');SFX.undo();P.dirty=true;}
function redo(){const e=surf.redo.pop();if(!e)return;commitUndo();const back=swapRegion(e);surf.undo.push(back);surf.undoBytes+=back.bytes;toast('Redo');SFX.redo();P.dirty=true;}
function fixDrawing(){surf.bctx.globalCompositeOperation='source-over';surf.bctx.globalAlpha=1;surf.bctx.drawImage(surf.canvas,0,0);surf.pattern=surf.ctx.createPattern(surf.base,'no-repeat');for(let i=0;i<surf.tooth.length;i++)surf.tooth[i]>>=1;noiseBurst(0.9,'highpass',3000,0.3);toast('Fixed! Erasers now only lift marks made after this.');}
function clearSurface(){const was=AL;AL=LAYERS.paint;snapshot();surf.bctx.drawImage(surf.blank,0,0);surf.pattern=surf.ctx.createPattern(surf.base,'no-repeat');surf.tooth.fill(0);surf.ctx.globalAlpha=1;surf.ctx.globalCompositeOperation='source-over';surf.ctx.drawImage(surf.base,0,0);markAll();commitUndo();AL=was;toast('Cleared — Undo brings it back');SFX.paper();}
function clearSketch(){if(!LAYERS.sketch.used)return;const was=AL;AL=LAYERS.sketch;snapshot();AL.ctx.clearRect(0,0,surf.pxW,surf.pxH);markAll();commitUndo();AL=was;toast('Sketch cleared — Undo brings it back');SFX.paper();}
function mergeSketch(){if(!LAYERS.sketch.used)return;const was=AL;AL=LAYERS.paint;snapshot();surf.ctx.globalAlpha=S.sketch.op;surf.ctx.drawImage(LAYERS.sketch.canvas,0,0);surf.ctx.globalAlpha=1;markAll();commitUndo();AL=was;
  S.sketch.show=false;if(AL===LAYERS.sketch)setLayer('paint');applyOverlays();toast('Sketch merged into the painting (and hidden) — Undo un-merges');SFX.save();}

// ================== brushes ==================
// MAIN is the real stroke; MIRRORS hold the copies drawn by symmetry. `stroke` points at whichever is being drawn.
const MAIN={active:false,has:false,x:0,y:0,rem:0,bristles:[],lx:null,ly:null,sx:null,sy:null},MIRRORS=[{},{},{}];
let stroke=MAIN;
let sndT='',sndL=0;
function beginStroke(){
  snapshot();stroke=MAIN;MAIN.active=true;MAIN.has=false;MAIN.rem=0;MAIN.lx=null;MAIN.sx=null;
  const r=Math.random,[h,s,v]=rgbToHsv(...hexToRgb(S.color));MAIN.bristles=[];
  for(let i=0;i<16;i++){const a=r()*TAU,d=Math.sqrt(r());MAIN.bristles.push({ox:Math.cos(a)*d,oy:Math.sin(a)*d*0.45,s:0.12+r()*0.16,col:hsvToHex(h,clamp(s+(r()-.5)*.12),clamp(v+(r()-.5)*.16))});}
  for(const m of MIRRORS)Object.assign(m,{has:false,rem:0,bristles:MAIN.bristles});
  if(!NO_COLOR[S.brush])addRecent(S.color);
}
// Lifting the brush off the canvas mid-stroke (desktop: mouse leaves it) so the next touch doesn't draw a line across.
function liftStroke(){MAIN.has=false;MAIN.sx=null;for(const m of MIRRORS)m.has=false;}
const NO_COLOR={blend:1,eraser:1,finger:1,stump:1,chamois:1,kneaded:1};
function addRecent(hex){const r=S.recent;const i=r.indexOf(hex);if(i===0)return;if(i>0)r.splice(i,1);r.unshift(hex);r.length=Math.min(r.length,10);store.set('recent',r);P.dirty=true;}
function endStroke(){stroke=MAIN;if(!MAIN.active)return;MAIN.active=false;MAIN.has=false;S.strokeCount++;if(S.set.autoProgress&&S.strokeCount%12===0)captureProgress();}
function captureProgress(){S.progress.push(scaledCopy(surf.canvas,600));if(S.progress.length>30)S.progress.splice(1,1);}
const radiusPx=pr=>Math.max(0.6,S.sizeM*0.5*surf.ppm*(0.35+0.65*pr));
const SPACING={round:.15,flat:.12,bristle:.08,watercolor:.2,blend:.15,eraser:.15,charcoal:.25,pencil:.3,finger:.22,stump:.2,chamois:.25,kneaded:.2};
function smudge(x,y,r,a){if(!stroke.has)return;const c=AL.ctx;c.save();c.beginPath();c.arc(x,y,r,0,TAU);c.clip();c.globalAlpha=a;const R2=Math.max(1,Math.round(r)),sx=Math.round(stroke.px)-R2,sy=Math.round(stroke.py)-R2,dx=Math.round(x)-R2,dy=Math.round(y)-R2;c.drawImage(AL.canvas,sx,sy,2*R2,2*R2,dx,dy,2*R2,2*R2);c.restore();}
function stamp(x,y,pr,ang){
  const c=AL.ctx,r=radiusPx(pr),sk=AL===LAYERS.sketch;c.globalCompositeOperation='source-over';c.globalAlpha=S.flow;
  switch(S.brush){
    case 'round':c.fillStyle=S.color;c.beginPath();c.arc(x,y,r,0,TAU);c.fill();break;
    case 'flat':c.fillStyle=S.color;c.save();c.translate(x,y);c.rotate(ang);c.fillRect(-r,-r*0.22,2*r,r*0.44);c.restore();break;
    case 'bristle':c.globalAlpha=S.flow*0.85;c.save();c.translate(x,y);c.rotate(ang);for(const b of stroke.bristles){c.fillStyle=b.col;c.beginPath();c.arc(b.ox*r,b.oy*r,Math.max(0.5,b.s*r),0,TAU);c.fill();}c.restore();break;
    case 'watercolor':{c.globalCompositeOperation='multiply';c.globalAlpha=1;const[R,G,B]=hexToRgb(S.color).map(v=>Math.round(v*255));const g=c.createRadialGradient(x,y,0,x,y,r);
      g.addColorStop(0,`rgba(${R},${G},${B},${0.14*S.flow*(0.5+pr*0.5)})`);g.addColorStop(0.7,`rgba(${R},${G},${B},${0.1*S.flow})`);g.addColorStop(1,`rgba(${R},${G},${B},0)`);c.fillStyle=g;c.fillRect(x-r,y-r,2*r,2*r);break;}
    case 'charcoal':case 'pencil':{const pen=S.brush==='pencil',ct=CHAR[S.char.type]||CHAR.vine,side=!pen&&S.char.hold==='side';
      const n=Math.min(pen?140:700,Math.ceil(r*r*(pen?1.3:ct.dens)*(side?0.6:1))+4),thr=pen?0.6-0.35*pr:ct.thr-ct.pres*pr,ds=Math.max(1,surf.ppm*(pen?0.0006:ct.ds)),gs=TOOTH_SCALE[S.char.tooth]||1.3,cap=pen?100:ct.cap;
      c.fillStyle=S.color;c.globalAlpha=(pen?0.6:ct.alpha)*S.flow;const ca=Math.cos(ang),sa=Math.sin(ang);let rx=r,ry=pen||S.char.type==='cpencil'?r:r*0.55;if(side)ry=r*0.16;
      for(let i=0;i<n;i++){const a=Math.random()*TAU,d=Math.sqrt(Math.random()),ox=Math.cos(a)*d*rx,oy=Math.sin(a)*d*ry,px=x+ox*ca-oy*sa,py=y+ox*sa+oy*ca;
        if(px<0||py<0||px>=surf.pxW||py>=surf.pxH)continue;if(GRAIN[(((px/gs)|0)&255)+((((py/gs)|0)&255)<<8)]<thr)continue;
        if(S.char.fill){const ti=(py>>2)*surf.tw+(px>>2),t=surf.tooth[ti];if(t>=cap&&Math.random()<0.85)continue;if(t<255)surf.tooth[ti]=t+1;}
        c.fillRect(px,py,ds,ds);}
      if(!pen&&S.char.dust&&Math.random()<0.12){c.globalAlpha=0.12*S.flow;for(let k=0;k<6;k++)c.fillRect(x+(Math.random()-.5)*r*2,y+r*(1+Math.random()*3),ds,ds);markDirty(x,y+r*2.5,r*2.5);}
      break;}
    case 'blend':if(stroke.has){c.save();c.beginPath();c.arc(x,y,r,0,TAU);c.clip();c.restore();smudge(x,y,r,0.5*S.flow+0.2);}break;
    case 'finger':smudge(x,y,r*1.15,0.32*S.flow+0.12);break;
    case 'stump':smudge(x,y,Math.max(1,r*0.5),0.5*S.flow+0.2);break;
    case 'chamois':smudge(x,y,r*1.35,0.3*S.flow+0.1);break;
    case 'kneaded':{if(sk)c.globalCompositeOperation='destination-out';c.globalAlpha=0.08*S.flow;c.fillStyle=sk?'#000':surf.pattern;c.beginPath();c.arc(x,y,r,0,TAU);c.fill();c.globalAlpha=0.55*S.flow;const n=Math.min(500,Math.ceil(r*r*0.6)+4),gs=TOOTH_SCALE[S.char.tooth]||1.3,ds=Math.max(1,surf.ppm*0.0012);
      for(let i=0;i<n;i++){const a=Math.random()*TAU,d=Math.sqrt(Math.random())*r,px=x+Math.cos(a)*d,py=y+Math.sin(a)*d;if(px<0||py<0||px>=surf.pxW||py>=surf.pxH)continue;if(GRAIN[(((px/gs)|0)&255)+((((py/gs)|0)&255)<<8)]<0.5)continue;c.fillRect(px,py,ds,ds);const ti=(py>>2)*surf.tw+(px>>2);if(surf.tooth[ti]>0)surf.tooth[ti]--;}break;}
    case 'eraser':if(sk)c.globalCompositeOperation='destination-out';c.globalAlpha=Math.max(0.15,S.flow);c.fillStyle=sk?'#000':surf.pattern;c.beginPath();c.arc(x,y,r,0,TAU);c.fill();break;
  }
  c.globalCompositeOperation='source-over';c.globalAlpha=1;stroke.px=x;stroke.py=y;
}
function strokeTo(x,y,pr,ang){
  if(!stroke.has){stroke.has=true;stroke.x=x;stroke.y=y;stroke.rem=0;stroke.px=x;stroke.py=y;if(S.brush!=='ink')stamp(x,y,pr,ang);return;}
  const dx=x-stroke.x,dy=y-stroke.y,d=Math.hypot(dx,dy);
  if(S.brush==='ink'){const c=AL.ctx;c.globalAlpha=S.flow;c.strokeStyle=S.color;c.lineCap='round';c.lineWidth=2*radiusPx(pr);c.beginPath();c.moveTo(stroke.x,stroke.y);c.lineTo(x,y);c.stroke();c.globalAlpha=1;stroke.x=x;stroke.y=y;return;}
  const sp=Math.max(0.8,radiusPx(pr)*SPACING[S.brush]);let pos=sp-stroke.rem;
  while(pos<=d){const k=pos/d;stamp(stroke.x+dx*k,stroke.y+dy*k,pr,ang);pos+=sp;}
  stroke.rem=d-(pos-sp);stroke.x=x;stroke.y=y;
}
function sprayFrame(x,y,rPx,pr,dt){
  const c=AL.ctx;if(!stroke.has){stroke.has=true;stroke.x=x;stroke.y=y;}
  const d=Math.hypot(x-stroke.x,y-stroke.y),steps=Math.max(1,Math.ceil(d/(rPx*0.4)));
  const total=Math.min(3000,rPx*rPx*0.14*pr*S.flow*dt*60+4),per=Math.ceil(total/steps),ds=Math.max(1,surf.ppm*0.0012);
  c.fillStyle=S.color;c.globalAlpha=clamp(0.25+0.5*pr*S.flow,0.1,0.85);
  for(let s=1;s<=steps;s++){const cx=stroke.x+(x-stroke.x)*s/steps,cy=stroke.y+(y-stroke.y)*s/steps;
    for(let i=0;i<per;i++){const a=Math.random()*TAU,q=Math.min(1,0.42*Math.sqrt(-2*Math.log(Math.random()+1e-6)))*rPx;c.fillRect(cx+Math.cos(a)*q,cy+Math.sin(a)*q,ds,ds);}}
  c.globalAlpha=1;stroke.x=x;stroke.y=y;
}
// Smoothing levels: how quickly the brush catches up with your hand (lower = steadier lines).
const SMOOTH_K=[1,0.45,0.25,0.12];
function paintAt(p,dt){
  let x=p.u*surf.pxW,y=(1-p.v)*surf.pxH;
  if(!MAIN.active)beginStroke();
  const k=SMOOTH_K[S.smooth]||1;
  if(k<1){if(MAIN.sx==null){MAIN.sx=x;MAIN.sy=y;}else{const a=1-Math.pow(1-k,Math.max(dt,1/120)*60);MAIN.sx+=(x-MAIN.sx)*a;MAIN.sy+=(y-MAIN.sy)*a;}x=MAIN.sx;y=MAIN.sy;}
  const rr2=S.brush==='spray'?(p.sprayR??S.sizeM*0.5)*surf.ppm:radiusPx(1)*1.4,W=surf.pxW,H=surf.pxH,a=p.angle||0;
  const pts=[[x,y,a,MAIN]];
  if(S.psym==='x'||S.psym==='xy')pts.push([W-x,y,Math.PI-a,MIRRORS[0]]);
  if(S.psym==='y'||S.psym==='xy')pts.push([x,H-y,-a,MIRRORS[1]]);
  if(S.psym==='xy')pts.push([W-x,H-y,a+Math.PI,MIRRORS[2]]);
  for(const[px,py,pa,st]of pts){stroke=st;
    if(st.has)markDirty(st.x,st.y,rr2+4);markDirty(px,py,rr2+4);
    if(S.brush==='spray')sprayFrame(px,py,rr2,p.pressure,dt);else strokeTo(px,py,p.pressure,pa);}
  stroke=MAIN;
  const moved=MAIN.lx==null?0:Math.hypot(x-MAIN.lx,y-MAIN.ly)/surf.ppm;MAIN.lx=x;MAIN.ly=y;
  sndT=S.brush;sndL=S.brush==='spray'?p.pressure:clamp(moved/Math.max(dt,1e-3)/0.5)*(0.5+0.5*p.pressure);
}
function pickColor(u,v){const d=surf.ctx.getImageData(clamp(Math.floor(u*surf.pxW),0,surf.pxW-1),clamp(Math.floor((1-v)*surf.pxH),0,surf.pxH-1),1,1).data;setColor(rgbToHex(d[0]/255,d[1]/255,d[2]/255));toast('Picked '+S.color);SFX.click();}

// ================== paintball ==================
const PB={balls:[],drips:[],cool:0,fireNow:false,geo:new THREE.SphereGeometry(0.009,10,8)},pbRay=new THREE.Raycaster(),pbV=new THREE.Vector3(),pbQ=new THREE.Quaternion();
function fireBall(origin,dir){
  const col=S.pb.random?hsvToHex(Math.random(),0.7+Math.random()*0.3,0.8+Math.random()*0.2):S.color,m=new THREE.Mesh(PB.geo,new THREE.MeshBasicMaterial({color:col}));
  m.position.copy(origin).addScaledVector(dir,0.3);scene.add(m);PB.balls.push({m,v:dir.clone().multiplyScalar(32),col,life:2.5});
  noiseBurst(.06,'lowpass',700,.35);blip(170,.06,'sine',.18,80);
}
function killBall(i){const b=PB.balls[i];scene.remove(b.m);b.m.material.dispose();PB.balls.splice(i,1);}
function splat(u,v,col,vel){
  const c=AL.ctx,x=u*surf.pxW,y=(1-v)*surf.pxH,R=Math.max(3,Math.max(S.sizeM,0.02)*0.5*surf.ppm*(0.75+Math.random()*0.5));
  surfMesh.getWorldQuaternion(pbQ);pbV.copy(vel).applyQuaternion(pbQ.invert());const sp=Math.hypot(pbV.x,pbV.y),ang=Math.atan2(-pbV.y,pbV.x),obl=clamp(sp/Math.max(1e-3,Math.abs(pbV.z)),0,3),spread=obl>0.5?2.4:TAU;
  c.save();c.globalCompositeOperation='source-over';c.globalAlpha=0.96;c.fillStyle=col;c.beginPath();
  for(let i=0;i<=20;i++){const a=i/20*TAU,q=R*(0.72+Math.random()*0.4)*(1+obl*0.3*Math.max(0,Math.cos(a-ang))),px=x+Math.cos(a)*q,py=y+Math.sin(a)*q;i?c.lineTo(px,py):c.moveTo(px,py);}c.closePath();c.fill();
  for(let i=0;i<10;i++){const a=ang+(Math.random()-.5)*spread,l=R*(1+Math.random()*(1.2+obl)),w=R*(0.07+Math.random()*0.12);c.save();c.translate(x,y);c.rotate(a);c.beginPath();c.ellipse(l*0.55,0,l*0.5,w,0,0,TAU);c.fill();c.restore();}
  for(let i=0;i<16;i++){const a=ang+(Math.random()-.5)*spread,d=R*(1.3+Math.random()*(2+obl*1.5)),q=R*(0.03+Math.random()*0.11);c.beginPath();c.arc(x+Math.cos(a)*d,y+Math.sin(a)*d,q,0,TAU);c.fill();}
  c.restore();markDirty(x,y,R*(5+obl*2.5)+4);
  if(S.pb.drips){const nd=1+Math.floor(Math.random()*3);for(let i=0;i<nd;i++)PB.drips.push({L:AL,x:x+(Math.random()-.5)*R*1.2,y:y+R*0.55,len:0,max:R*(1.5+Math.random()*5),w:Math.max(1.5,R*(0.06+Math.random()*0.08)),col,spd:R*(0.5+Math.random()*0.8)});}
  noiseBurst(.09,'bandpass',900,.3,.8);noiseBurst(.05,'lowpass',300,.22);
}
function pbTick(dt){
  for(let i=PB.balls.length-1;i>=0;i--){const b=PB.balls[i];b.life-=dt;const p0=b.m.position.clone();b.v.y-=9.8*dt;b.m.position.addScaledVector(b.v,dt);
    const seg=b.m.position.clone().sub(p0),len=seg.length();pbRay.set(p0,seg.normalize());pbRay.far=len;
    const h=surfaceRoot.visible?pbRay.intersectObject(surfMesh,false)[0]:null;
    if(h){splat(h.uv.x,h.uv.y,b.col,b.v);killBall(i);continue;}
    if(b.life<=0||b.m.position.y<rig.position.y-S.level*LEVEL_H-1)killBall(i);}
  if(!PB.drips.length)return;
  for(let i=PB.drips.length-1;i>=0;i--){const d=PB.drips[i],st=Math.min(d.spd*dt*(1.1-d.len/d.max)+0.2,d.max-d.len),c=d.L.ctx,was=AL;AL=d.L;c.save();c.lineCap='round';c.globalAlpha=0.95;
    c.strokeStyle=d.col;c.fillStyle=d.col;c.lineWidth=d.w*(1-0.4*d.len/d.max);c.beginPath();c.moveTo(d.x,d.y+d.len);c.lineTo(d.x,d.y+d.len+st);c.stroke();d.len+=st;markDirty(d.x,d.y+d.len,d.w*2+st+2);
    if(d.len>=d.max-0.3){c.beginPath();c.arc(d.x,d.y+d.len,d.w*0.9,0,TAU);c.fill();PB.drips.splice(i,1);}c.restore();AL=was;}
}

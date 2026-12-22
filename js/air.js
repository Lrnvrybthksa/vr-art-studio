'use strict';
// air.js — 3D air painting: ribbon and glowing strokes floating in space.

// ================== 3D air painting ==================
const AIR={group:new THREE.Group(),strokes:[],cur:null,glow:false,w:0.012};scene.add(AIR.group);
const airSide=new THREE.Vector3(),airDir=new THREE.Vector3(),airN=new THREE.Vector3();
function airAdd(p,ctrlObj){
  let s=AIR.cur;const MAX=2000;
  if(!s){const pos=new Float32Array(MAX*6),nor=new Float32Array(MAX*6),idx=new Uint32Array((MAX-1)*6);for(let i=0;i<MAX-1;i++){const a=i*2,o=i*6;idx[o]=a;idx[o+1]=a+1;idx[o+2]=a+2;idx[o+3]=a+1;idx[o+4]=a+3;idx[o+5]=a+2;}
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(pos,3));g.setAttribute('normal',new THREE.BufferAttribute(nor,3));g.setIndex(new THREE.BufferAttribute(idx,1));g.setDrawRange(0,0);
    const mat=AIR.glow?new THREE.MeshBasicMaterial({color:S.color,side:THREE.DoubleSide,transparent:true,opacity:.9,blending:THREE.AdditiveBlending,depthWrite:false}):new THREE.MeshLambertMaterial({color:S.color,side:THREE.DoubleSide});
    const m=new THREE.Mesh(g,mat);m.frustumCulled=false;AIR.group.add(m);s=AIR.cur={m,g,pos,nor,n:0,last:null};AIR.strokes.push(m);}
  if(s.last&&s.last.distanceTo(p)<0.004)return;if(s.n>=MAX){airEnd();return;}
  airSide.set(1,0,0).transformDirection(ctrlObj.matrixWorld);airDir.copy(s.last?p:airSide).sub(s.last||new THREE.Vector3()).normalize();airN.crossVectors(airSide,airDir).normalize();
  const w=AIR.w/2,i=s.n*6;s.pos[i]=p.x-airSide.x*w;s.pos[i+1]=p.y-airSide.y*w;s.pos[i+2]=p.z-airSide.z*w;s.pos[i+3]=p.x+airSide.x*w;s.pos[i+4]=p.y+airSide.y*w;s.pos[i+5]=p.z+airSide.z*w;
  for(let k=0;k<6;k+=3){s.nor[i+k]=airN.x;s.nor[i+k+1]=airN.y;s.nor[i+k+2]=airN.z;}
  s.n++;s.last=(s.last||new THREE.Vector3()).copy(p);s.g.attributes.position.needsUpdate=true;s.g.attributes.normal.needsUpdate=true;s.g.setDrawRange(0,Math.max(0,(s.n-1)*6));sndT='blend';sndL=0.25;
}
function airEnd(){if(!AIR.cur)return;const s=AIR.cur;AIR.cur=null;if(s.n<2){AIR.group.remove(s.m);AIR.strokes.pop();s.g.dispose();}else s.g.computeBoundingSphere();}
function airUndo(){const m=AIR.strokes.pop();if(m){AIR.group.remove(m);m.geometry.dispose();m.material.dispose();toast('Removed last air stroke');SFX.undo();}}
function airClear(){while(AIR.strokes.length){const m=AIR.strokes.pop();AIR.group.remove(m);m.geometry.dispose();m.material.dispose();}toast('Air art cleared');}

'use strict';
// autosave.js — Quietly saves the current canvas to the device so a crash or dead battery doesn't lose work.
// It saves at most every 30 s while you paint, and right away when you take the headset off or leave the page.
// On the next launch the canvas comes back exactly as it was.

const AUTO={last:0,saving:false,savedAt:0,interval:30000};
async function autosaveNow(){
  if(!S.set.autosave||AUTO.saving||!autosaveDirty||!DB.db)return;
  AUTO.saving=true;autosaveDirty=false;
  try{
    const SK=LAYERS.sketch,rec={id:'current',time:Date.now(),canvasKey:S.canvasKey,surfaceKey:S.surfaceKey,frame:S.frame,mat:S.mat,matW:S.matW,currentId:S.currentId,
      paint:await canvasBlob(surf.canvas,'image/png'),sketch:SK.used?await canvasBlob(SK.canvas,'image/png'):null,sketchShow:S.sketch.show,sketchOp:S.sketch.op};
    await DB.req('autosave','readwrite',s=>s.put(rec));AUTO.savedAt=rec.time;
  }catch(e){autosaveDirty=true;}
  AUTO.saving=false;AUTO.last=performance.now();
}
function autosaveTick(){if(autosaveDirty&&!MAIN.active&&performance.now()-AUTO.last>AUTO.interval)autosaveNow();}
async function autosaveRestore(){
  if(!S.set.autosave)return false;
  let rec=null;try{rec=await DB.req('autosave','readonly',s=>s.get('current'));}catch(e){}
  if(!rec||!rec.paint)return false;
  S.canvasKey=SIZES[rec.canvasKey]?rec.canvasKey:'medium';S.surfaceKey=rec.surfaceKey||'canvas';S.frame=rec.frame||'none';S.mat=rec.mat||'none';S.matW=rec.matW||0.05;
  createSurface();
  try{const b=await createImageBitmap(rec.paint);surf.ctx.drawImage(b,0,0,surf.pxW,surf.pxH);b.close();}catch(e){return false;}
  LAYERS.paint.full=true;
  if(rec.sketch){try{ensureSketch();const b=await createImageBitmap(rec.sketch);LAYERS.sketch.ctx.drawImage(b,0,0,surf.pxW,surf.pxH);b.close();LAYERS.sketch.full=true;S.sketch.show=rec.sketchShow!==false;S.sketch.op=rec.sketchOp||0.6;}catch(e){}}
  S.currentId=library.some(x=>x.id===rec.currentId)?rec.currentId:null;resetHistory();applyOverlays();bringHere();
  autosaveDirty=false;AUTO.savedAt=rec.time;
  const mins=Math.round((Date.now()-rec.time)/60000);
  toast('Welcome back — restored your canvas from '+(mins<1?'just now':mins<60?mins+' min ago':Math.round(mins/60)+' h ago'));
  P.dirty=true;return true;
}
function autosaveAgo(){if(!AUTO.savedAt)return'not yet';const s=(Date.now()-AUTO.savedAt)/1000;return s<60?'just now':s<3600?Math.round(s/60)+' min ago':Math.round(s/3600)+' h ago';}
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')autosaveNow();});
addEventListener('pagehide',()=>autosaveNow());

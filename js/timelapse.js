'use strict';
// timelapse.js — Records small snapshots of the painting as you work and turns them into a video.

// Frames are kept as JPEG blobs (~50 KB each) so hundreds fit in memory.
const TL={frames:[],edits:0,every:3,busy:false,max:360};
function timelapseReset(){TL.frames=[];TL.edits=0;TL.every=3;timelapseCapture();}
function timelapseCount(){return TL.frames.length;}
// Called after every finished edit (stroke, paintball burst, clear...). Grabs a frame every few edits.
function timelapseEdit(){TL.edits++;if(TL.edits%TL.every===0)timelapseCapture();}
async function timelapseCapture(){
  const blob=await canvasBlob(scaledCopy(surf.canvas,720),'image/jpeg',0.82);if(!blob)return;TL.frames.push(blob);
  // Too many frames: drop every other one and record half as often, so the whole session stays covered.
  if(TL.frames.length>TL.max){TL.frames=TL.frames.filter((_,i)=>i%2===0);TL.every*=2;}
}
function pickRecorderType(){
  for(const t of['video/mp4;codecs=avc1','video/mp4','video/webm;codecs=vp9','video/webm'])if(window.MediaRecorder&&MediaRecorder.isTypeSupported(t))return t;return null;}
async function exportTimelapse(W,H){
  if(TL.busy)return;const type=pickRecorderType();if(!type){toast('This browser can\'t record video');SFX.error();return;}
  await timelapseCapture();const frames=TL.frames.slice();if(frames.length<3){toast('Paint a bit more first — the timelapse needs a few strokes');return;}
  TL.busy=true;
  const fps=clamp(Math.round(frames.length/9),6,30),holdEnd=Math.round(fps*1.8),total=frames.length+holdEnd;
  toast(`Making your timelapse… (${Math.ceil(total/fps)}s)`);
  const c=mkCanvas(W,H),x=c.getContext('2d'),stream=c.captureStream(0),track=stream.getVideoTracks()[0];
  const rec=new MediaRecorder(stream,{mimeType:type,videoBitsPerSecond:6e6}),chunks=[];rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
  const done=new Promise(r=>rec.onstop=r);
  const draw=async blob=>{const img=await createImageBitmap(blob);bgFill(x,W,H,img);framed(x,img,W/2,H/2-25,W*0.84,H*0.78);watermark(x,W,H);img.close();};
  await draw(frames[0]);rec.start();
  const wait=ms=>new Promise(r=>setTimeout(r,ms)),step=1000/fps;let t0=performance.now();
  for(let i=0;i<total;i++){await draw(frames[Math.min(i,frames.length-1)]);if(track.requestFrame)track.requestFrame();t0+=step;await wait(Math.max(0,t0-performance.now()));}
  rec.stop();await done;TL.busy=false;
  const ext=type.startsWith('video/mp4')?'mp4':'webm',blob=new Blob(chunks,{type:type.split(';')[0]}),name='open-studio-timelapse-'+Date.now()+'.'+ext;
  try{const file=new File([blob],name,{type:blob.type});if(navigator.canShare&&navigator.canShare({files:[file]})&&!renderer.xr.isPresenting){await navigator.share({files:[file],title:'Open Studio VR timelapse'});toast('Shared!');return;}}catch(e){if(e&&e.name==='AbortError')return;}
  downloadBlob(blob,name);toast('Timelapse saved: '+name);SFX.save();
}

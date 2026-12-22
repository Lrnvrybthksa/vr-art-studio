'use strict';
// passthrough.js — Passthrough / mixed reality: showing your real room behind the canvas.

// ================== passthrough (mixed reality) ==================
function arCheck(){const s=renderer.xr.getSession();S.ar=!!(s&&s.environmentBlendMode&&s.environmentBlendMode!=='opaque');
  if(S.ar){roomGroup.visible=false;S.savedFog=scene.fog;scene.fog=null;renderer.setClearColor(0x000000,0);setTimeout(()=>toast('Passthrough on — grab the canvas (left grip) and press it onto your real wall'),1200);}}
function arEnd(){if(!S.ar)return;roomGroup.visible=true;scene.fog=S.savedFog||null;renderer.setClearColor(0x000000,1);S.ar=false;}

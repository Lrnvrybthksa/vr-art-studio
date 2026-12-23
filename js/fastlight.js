'use strict';
// fastlight.js — Cheaper lighting for the worlds.
//
// three.js normally works out every light on every pixel, 72+ times a second for each eye, including the little light
// that belongs to the fire tool even when nothing burns. A world is mostly big flat shapes, so sky and sun light can be
// worked out just once per corner instead and blended across the shape. Small nearby lights (work lamp, flames, the
// campfire) still need every pixel, so those are done exactly as before, but only while one of them is really on.
// Light presets keep working, because the shader reads the same lights the rest of the scene uses.

const FAST_POINTS = 3; // at most this many small lights at once
const FASTL = {
  uSky: { value: new THREE.Color() },
  uGround: { value: new THREE.Color() },
  uSun: { value: new THREE.Color() },
  uSunDir: { value: new THREE.Vector3(0, 1, 0) },
  uPtOn: { value: 0 },
  uPtPos: { value: Array.from({ length: FAST_POINTS }, () => new THREE.Vector3()) },
  uPtCol: { value: Array.from({ length: FAST_POINTS }, () => new THREE.Color()) },
  uPtRange: { value: Array.from({ length: FAST_POINTS }, () => new THREE.Vector2(1, 2)) }, // reach, falloff
};
const FAST_PARS = `
uniform vec3 uSky, uGround, uSun, uSunDir;
varying vec3 vWPos;
#ifndef FAST_FLAT
varying vec3 vWNormal;
varying vec3 vWLight;
#ifdef DOUBLE_SIDED
varying vec3 vWLightBack;
#endif
#endif
vec3 skyAndSun(vec3 n){ return mix(uGround,uSky,0.5*n.y+0.5)+uSun*max(dot(n,uSunDir),0.0); }
`;
const FAST_VERTEX = `
{
  mat4 toWorld=modelMatrix;
  #ifdef USE_INSTANCING
  toWorld=modelMatrix*instanceMatrix;
  #endif
  vWPos=(toWorld*vec4(transformed,1.0)).xyz;
  #ifndef FAST_FLAT
  mat3 m=mat3(toWorld);
  vec3 n=normalize(m*(normal/vec3(dot(m[0],m[0]),dot(m[1],m[1]),dot(m[2],m[2]))));
  #ifdef FLIP_SIDED
  n=-n;
  #endif
  vWNormal=n;
  vWLight=skyAndSun(n);
  #ifdef DOUBLE_SIDED
  vWLightBack=skyAndSun(-n);
  #endif
  #endif
}`;
const FAST_FRAGMENT = `
{
  #ifdef FAST_FLAT
  vec3 n=normalize(cross(dFdx(vWPos),dFdy(vWPos)));
  vec3 light=skyAndSun(n);
  #else
  vec3 light=vWLight;
  #ifdef DOUBLE_SIDED
  if(!gl_FrontFacing) light=vWLightBack;
  #endif
  #endif
  if(uPtOn>0.5){
    #ifndef FAST_FLAT
    vec3 n=normalize(vWNormal);
    #ifdef DOUBLE_SIDED
    if(!gl_FrontFacing) n=-n;
    #endif
    #endif
    for(int i=0;i<${FAST_POINTS};i++){
      vec3 to=uPtPos[i]-vWPos; float d=length(to), r=d/uPtRange[i].x, edge=clamp(1.0-r*r*r*r,0.0,1.0);
      light+=uPtCol[i]*max(dot(n,to/d),0.0)*edge*edge/max(pow(d,uPtRange[i].y),0.01);
    }
  }
  outgoingLight*=light*RECIPROCAL_PI;
}
#include <opaque_fragment>`;

// A material that looks like this Lambert one but uses the shader above.
function fastMaterial(m) {
  const f = new THREE.MeshBasicMaterial({
    color: m.color,
    map: m.map,
    side: m.side,
    fog: m.fog,
    transparent: m.transparent,
    opacity: m.opacity,
    alphaTest: m.alphaTest,
    blending: m.blending,
    depthWrite: m.depthWrite,
    depthTest: m.depthTest,
    vertexColors: m.vertexColors,
    toneMapped: m.toneMapped,
  });
  const flat = m.flatShading;
  f.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, FASTL);
    const def = flat ? '#define FAST_FLAT\n' : '';
    sh.vertexShader =
      def +
      sh.vertexShader
        .replace('void main() {', FAST_PARS + 'void main() {')
        .replace('#include <project_vertex>', FAST_VERTEX + '\n#include <project_vertex>');
    sh.fragmentShader =
      def +
      sh.fragmentShader
        .replace(
          'void main() {',
          FAST_PARS +
            `uniform float uPtOn; uniform vec3 uPtPos[${FAST_POINTS}]; uniform vec3 uPtCol[${FAST_POINTS}]; uniform vec2 uPtRange[${FAST_POINTS}];\nvoid main() {`,
        )
        .replace('#include <opaque_fragment>', FAST_FRAGMENT);
  };
  f.customProgramCacheKey = () => (flat ? 'fast-flat' : 'fast');
  return f;
}
// Give a finished world the cheaper materials. Shared ones (userData.keep) and glowing ones stay as they are.
function fastLights(root) {
  const made = new Map();
  root.traverse((o) => {
    const m = o.material;
    if (!m || !m.isMeshLambertMaterial || m.userData.keep) return;
    if (m.emissiveMap || m.emissive.getHex()) return;
    if (!made.has(m)) {
      made.set(m, fastMaterial(m));
      m.dispose();
    }
    o.material = made.get(m);
  });
}
const lightIsOn = (l) => {
  if (l.intensity < 0.01) return false;
  for (let o = l; o; o = o.parent) if (!o.visible) return false;
  return true;
};
let roomPoints = []; // the small lights that belong to this world (the campfire)
function findRoomPoints() {
  roomPoints = [];
  roomGroup.traverse((o) => o.isPointLight && roomPoints.push(o));
}
// Once per frame: copy what the scene's lights are doing right now.
function fastLightTick() {
  FASTL.uSky.value.copy(hemi.color).multiplyScalar(hemi.intensity);
  FASTL.uGround.value.copy(hemi.groundColor).multiplyScalar(hemi.intensity);
  FASTL.uSun.value.copy(sun.color).multiplyScalar(sun.intensity);
  FASTL.uSunDir.value.copy(sun.position).sub(sun.target.position).normalize();
  let n = 0;
  for (const l of [...roomPoints, lampLight, fireLight]) {
    if (n >= FAST_POINTS || !lightIsOn(l)) continue;
    FASTL.uPtPos.value[n].setFromMatrixPosition(l.matrixWorld);
    FASTL.uPtCol.value[n].copy(l.color).multiplyScalar(l.intensity);
    FASTL.uPtRange.value[n].set(l.distance || 1e4, l.decay);
    n++;
  }
  FASTL.uPtOn.value = n ? 1 : 0;
  for (; n < FAST_POINTS; n++) FASTL.uPtCol.value[n].setRGB(0, 0, 0);
}

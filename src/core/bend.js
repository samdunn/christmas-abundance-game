// The world rolls away over the horizon. Built-in materials are patched here; custom shaders
// use `#include <bend_pars>` and `bendWorld(worldPos)`.
// The street also curves: CURVE.c > 0 swings everything ahead to the right by c * distance^2. The game itself stays on a straight line and never knows.
// The number travels to every shader in a corner of the view matrix that is always 0 (row 4, column 1), a thousandth of it, so nothing else notices.
import * as THREE from 'three';

export const BEND = { k: 0.00078, kx: 0.00022, start: 6 }, CURVE = { c: 0 };
export function curveCamera(cam) { const up = cam.updateMatrixWorld; cam.updateMatrixWorld = function (force) { up.call(this, force); this.matrixWorldInverse.elements[3] = CURVE.c * .001; }; }

const f = (n) => { const s = String(n); return s.includes('.') || s.includes('e') ? s : s + '.0'; };

const PARS = /* glsl */`
#ifndef BEND_PARS
#define BEND_PARS
vec3 bendWorld(vec3 p){
  vec2 d = p.xz - cameraPosition.xz;
  float dz = max(0.0, abs(d.y) - ${f(BEND.start)});
  p.y -= dz*dz*${f(BEND.k)} + d.x*d.x*${f(BEND.kx)};
  if (d.y < 0.) p.x += dz*dz*1000.*viewMatrix[0][3];
  return p;
}
#endif
`;

const ORIGINAL = THREE.ShaderChunk.project_vertex;
export function installBend() {
  if (THREE.ShaderChunk.bend_pars) return;
  // the shadow passes must stay unbent
  for (const n of ['depth', 'distance', 'distanceRGBA']) {
    const lib = THREE.ShaderLib[n];
    if (lib) lib.vertexShader = lib.vertexShader.replace('#include <project_vertex>', ORIGINAL);
  }
  THREE.ShaderChunk.bend_pars = PARS;
  // sprites do not go through project_vertex
  const sp = THREE.ShaderLib.sprite; const a = 'vec4 mvPosition = modelViewMatrix[ 3 ];';
  if (sp.vertexShader.includes(a)) sp.vertexShader = sp.vertexShader.replace(a, `vec4 bendW_ = modelMatrix[ 3 ];
  { vec2 bd_ = bendW_.xz - cameraPosition.xz; float bz_ = max(0.0, abs(bd_.y) - ${f(BEND.start)}); bendW_.y -= bz_*bz_*${f(BEND.k)} + bd_.x*bd_.x*${f(BEND.kx)}; if (bd_.y < 0.) bendW_.x += bz_*bz_*1000.*viewMatrix[0][3]; }
  vec4 mvPosition = viewMatrix * bendW_;`); else console.warn('sprite shader changed, not bent');
  THREE.ShaderChunk.project_vertex = /* glsl */`
vec4 mvPosition = vec4( transformed, 1.0 );
#ifdef USE_BATCHING
  mvPosition = batchingMatrix * mvPosition;
#endif
#ifdef USE_INSTANCING
  mvPosition = instanceMatrix * mvPosition;
#endif
vec4 bendW_ = modelMatrix * mvPosition;
{
  vec2 bd_ = bendW_.xz - cameraPosition.xz;
  float bz_ = max(0.0, abs(bd_.y) - ${f(BEND.start)});
  bendW_.y -= bz_*bz_*${f(BEND.k)} + bd_.x*bd_.x*${f(BEND.kx)};
  if (bd_.y < 0.) bendW_.x += bz_*bz_*1000.*viewMatrix[0][3];
}
mvPosition = viewMatrix * bendW_;
gl_Position = projectionMatrix * mvPosition;
`;
}

// JS twin of bendWorld. Mutates and returns v.
export function bendPoint(v, camera) {
  const c = camera.matrixWorld.elements;
  const dx = v.x - c[12], dz = Math.max(0, Math.abs(v.z - c[14]) - BEND.start);
  v.y -= dz * dz * BEND.k + dx * dx * BEND.kx; if (v.z < c[14]) v.x += dz * dz * CURVE.c;
  return v;
}

const _v = new THREE.Vector3();
// world point -> CSS pixels, {x, y, behind, dist}
export function toScreen(p, camera, w, h, out = {}) {
  _v.copy(p); bendPoint(_v, camera);
  _v.applyMatrix4(camera.matrixWorldInverse);
  out.dist = -_v.z; out.behind = _v.z > -0.1;
  _v.applyMatrix4(camera.projectionMatrix);
  out.x = (_v.x * 0.5 + 0.5) * w; out.y = (-_v.y * 0.5 + 0.5) * h;
  return out;
}

installBend();

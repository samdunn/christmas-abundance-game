// Shared plumbing for the cheer explosions: palette, ring buffers, baked noise volume + puff atlas, GLSL chunks, material factory.
import * as THREE from 'three';
import { WINDOW, WIN_GLSL } from '../window.js';
import { bake, fill } from '../../core/bakery.js';

// ---- palette (index -> colour). Particles store the index, shaders read uPal.
export const C = { gold: 0, pale: 1, amber: 2, red: 3, green: 4, cyan: 5, magenta: 6, white: 7, purple: 8, orange: 9, ice: 10, lime: 11, pink: 12, blue: 13, spruce: 14, copper: 15 };
const HEX = [0xffbe3a, 0xffdf8e, 0xff9420, 0xe81c2a, 0x12a84e, 0x28d2f4, 0xf03aa6, 0xfff3df, 0x8d45ea, 0xff661c, 0xb4d6ff, 0xa0e63a, 0xff8cc4, 0x2f66f0, 0x0e7a42, 0xcf6a2c];
export const PAL = HEX.map((h) => { const c = new THREE.Color(h); return new THREE.Vector3(c.r, c.g, c.b); });

// ---- cheap random table, no allocation
const RT = new Float32Array(8192);
const mul = (seed) => { let a = seed | 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };
{ const r = mul(20261224); for (let i = 0; i < RT.length; i++) RT[i] = r(); }
let ri = 0;
export const rnd = () => RT[ri = (ri + 1) & 8191];
export const rr = (a, b) => a + (b - a) * RT[ri = (ri + 1) & 8191];
export const pick = (a) => a[(RT[ri = (ri + 1) & 8191] * a.length) | 0];
export const reseed = (n) => { ri = (n * 977) & 8191; };

// Two clocks. Everything runs on ctx.time (slow motion slows it) except THE BIG ONE: it must finish its show inside a slow-motion shot,
// so it runs on clock B, which hardly slows down. Births on clock B are stored as -(time + 1).
let onB = false; export const useClockB = (b) => { onB = b; };
// ---- ring buffer of particles in one interleaved GPU buffer; a burst uploads only the slice it wrote
export class Ring {
  constructor(cap, stride, instanced = true) {
    this.cap = cap; this.stride = stride; this.data = new Float32Array(cap * stride);
    for (let i = 0; i < cap; i++) this.data[i * stride + 3] = -1e6; // birth far in the past = dead
    this.buf = instanced ? new THREE.InstancedInterleavedBuffer(this.data, stride, 1) : new THREE.InterleavedBuffer(this.data, stride);
    this.buf.setUsage(THREE.DynamicDrawUsage);
    this.head = 0; this.from = 0; this.n = 0; this.deadAt = -1e6; this.deadB = -1e6; this.high = 0;
  }
  stamp(birth) { return onB ? -(birth + 1) : birth; }
  forget() { this.deadAt = this.deadB = -1e6; }
  attr(size, off) { return new THREE.InterleavedBufferAttribute(this.buf, size, off); }
  // float offset of the next particle in this.data; `until` = when it is certainly dead
  next(until) {
    if (this.n === 0) this.from = this.head;
    const i = this.head; this.head = i + 1 === this.cap ? 0 : i + 1; if (this.n < this.cap) this.n++;
    if (onB) { if (until > this.deadB) this.deadB = until; } else if (until > this.deadAt) this.deadAt = until; if (i >= this.high) this.high = i + 1;
    return i * this.stride;
  }
  flush() {
    if (!this.n) return; const s = this.stride, a = this.from, end = a + this.n;
    if (end <= this.cap) this.buf.addUpdateRange(a * s, this.n * s);
    else { this.buf.addUpdateRange(a * s, (this.cap - a) * s); this.buf.addUpdateRange(0, (end - this.cap) * s); }
    this.buf.needsUpdate = true; this.n = 0;
  }
}

// The same, but what is dead is taken out and the living stay together at the front in the order they came: only they are drawn. For the few big things (a cloud is 3800 triangles,
// dead or alive); the thousands of small ones stay in the ring, where nothing has to be moved.
export class Pack extends Ring {
  constructor(cap, stride) { super(cap, stride); this.until = new Float64Array(cap); this.slow = new Uint8Array(cap); this.dirty = cap; }
  forget() { super.forget(); this.until.fill(-1e6); }
  next(until) {
    if (this.high === this.cap) { this.move(1, 0, this.cap - 1); this.high--; this.dirty = 0; }
    const i = this.high++; this.until[i] = until; this.slow[i] = onB ? 1 : 0; if (i < this.dirty) this.dirty = i;
    if (onB) { if (until > this.deadB) this.deadB = until; } else if (until > this.deadAt) this.deadAt = until;
    return i * this.stride;
  }
  move(from, to, n) { const s = this.stride; this.data.copyWithin(to * s, from * s, (from + n) * s); this.until.copyWithin(to, from, from + n); this.slow.copyWithin(to, from, from + n); }
  flush(t, tb, keep) {
    if (!keep) { let w = 0; for (let i = 0; i < this.high; i++) { if (this.until[i] < (this.slow[i] ? tb : t)) continue; if (w !== i) { this.move(i, w, 1); if (w < this.dirty) this.dirty = w; } w++; } this.high = w; }
    if (this.dirty < this.high) { this.buf.addUpdateRange(this.dirty * this.stride, (this.high - this.dirty) * this.stride); this.buf.needsUpdate = true; } this.dirty = this.cap;
  }
}
let packed = false; export const usePack = (b) => { packed = b; };
export const ring = (cap, stride) => packed ? new Pack(cap, stride) : new Ring(cap, stride);

// ---- 48^3 tileable noise: R = big round lumps, G = small round lumps, B/A = smooth noise
export function bakeNoise(N = 48) {
  const t = new THREE.Data3DTexture(null, N, N, N); t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.unpackAlignment = 1;
  fill(bake('noise3', N), (d) => { t.image.data = d; t.needsUpdate = true; }); return t;
}

// ---- 2x2 atlas of soft lumpy puffs: R = light from the upper left, G = density, B = depth inside the puff, A = fine break-up
export function bakePuffs(S = 128) {
  const t = new THREE.DataTexture(null, S * 2, S * 2, THREE.RGBAFormat, THREE.UnsignedByteType); t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true;
  fill(bake('puffs', S), (d) => { t.image.data = d; t.needsUpdate = true; }); return t;
}

// ---- GLSL
export const VS = /* glsl */`
precision highp float; precision highp sampler3D;
#include <common>
#include <bend_pars>
#include <fog_pars_vertex>
uniform float uClr, uGrav; uniform float uTime, uTimeB, uViewH; uniform vec3 uPal[16]; uniform vec2 uWind; uniform vec3 uMoon, uMoonC, uAmb; uniform sampler3D uNoise;
#define DEAD { gl_Position = vec4(2.,2.,2.,1.); return; }
#define CLR (uClr*(2.8-1.8*uGrav)) /* how far the view in front of the lens is kept clear: further where things hang about longer */
float ageOf(float b){ return b < -.5 ? uTimeB + b + 1. : uTime - b; }
// closed form: linear drag k towards a terminal velocity (wind, -fall). uGrav: 1, less where things weigh less
vec3 fly(vec3 o, vec3 v, float k, float fall, float t){ vec3 vt = vec3(uWind.x, -fall*uGrav, uWind.y); return o + vt*t + (v - vt)*(1. - exp(-k*t))/k; }
mat3 rotAA(vec3 a, float g){ float c = cos(g), s = sin(g), o = 1. - c; return mat3(o*a.x*a.x+c, o*a.x*a.y+a.z*s, o*a.z*a.x-a.y*s, o*a.x*a.y-a.z*s, o*a.y*a.y+c, o*a.y*a.z+a.x*s, o*a.z*a.x+a.y*s, o*a.y*a.z-a.x*s, o*a.z*a.z+c); }
float eout(float t, float k){ return 1. - exp(-k*max(t,0.)); }
// the mushroom, shared by the body mesh and the sparkles that ride on it
float capR(float R, float t){ return R*(.08 + .84*eout(t, 4.6) + .055*t); }
float capY(float H, float t){ return H*(.94*eout(t, 3.9)) + .055*H*t; }
vec2 capProf(float v, float R){
  if (v < .5) { float a = v*PI; return vec2(R*pow(max(sin(a),0.), .78), R*.47*cos(a)); }
  float a = (v - .5)*2.*PI, rs = R*.17; return vec2((R+rs)*.5 + (R-rs)*.5*cos(a), -R*.30*sin(a));
}
#define PROJECT(W) vec4 mvPosition = viewMatrix * vec4(bendWorld(W), 1.); gl_Position = projectionMatrix * mvPosition;
`;

export const FS = /* glsl */`
precision highp float; precision highp sampler3D;
#include <common>
#include <fog_pars_fragment>
${WIN_GLSL}
uniform float uClr, uGrav; uniform float uTime; uniform vec3 uPal[16]; uniform vec3 uMoon, uMoonC, uAmb; uniform sampler3D uNoise;
#define CLR (uClr*(2.8-1.8*uGrav))
float fogK(){
#ifdef USE_FOG
  #ifdef FOG_EXP2
  return 1. - exp(-fogDensity*fogDensity*vFogDepth*vFogDepth);
  #else
  return smoothstep(fogNear, fogFar, vFogDepth);
  #endif
#else
  return 0.;
#endif
}
vec3 fogC(){
#ifdef USE_FOG
  return fogColor;
#else
  return vec3(0.);
#endif
}
vec3 hash33(vec3 p){ p = fract(p*vec3(.1031,.1030,.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx)*p.zyx); }
`;
const END = /* glsl */`
#ifdef USE_FOG
  { float wk = winK(vFogDepth);
  #ifdef WIN_BLEND
    gl_FragColor *= wk;
  #else
    if (wk < .985 && wk < winN()) discard;
  #endif
  }
#endif
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function makeMat(shared, o) {
  const { vs, fs, uniforms, defines, ...rest } = o;
  return new THREE.ShaderMaterial({ vertexShader: VS + vs, fragmentShader: FS + fs.trim().replace(/\}\s*$/, '') + END, defines: { ...(rest.blending !== undefined ? { WIN_BLEND: 1 } : {}), ...defines },
    uniforms: Object.assign(THREE.UniformsUtils.clone(THREE.UniformsLib.fog), shared, WINDOW, uniforms || {}), fog: true, ...rest });
}
const CB = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, side: THREE.DoubleSide };
export const ADD = { ...CB, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor };
export const OVER = { ...CB, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor };

export function instanced(verts, index) {
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3)); if (index) g.setIndex(index); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Infinity); return g;
}
export function strip(n) { const v = [], ix = []; for (let i = 0; i <= n; i++) { v.push(-1, i / n, 0, 1, i / n, 0); if (i < n) { const a = i * 2; ix.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } } return instanced(v, ix); }
export function quad() { return instanced([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], [0, 1, 2, 0, 2, 3]); }
export function grid(nu, nv) { const v = [], ix = []; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) v.push(i / nu, j / nv, 0); for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + nu + 1; ix.push(a, a + 1, b, b, a + 1, b + 1); } return instanced(v, ix); }

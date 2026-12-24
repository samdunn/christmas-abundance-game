// A tiny modelling kit (everything of one town or the whole desk ends up in one mesh) and the one hand-painted light shader they share.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _v = new THREE.Vector3(), _n = new THREE.Vector3(), _nm = new THREE.Matrix3(), _c = new THREE.Color(), _d = new THREE.Color();
const cache = new Map(); const geo = (k, f) => { if (!cache.has(k)) cache.set(k, f()); return cache.get(k); };
export const lin = (h) => { _d.set(h); return [_d.r, _d.g, _d.b]; };

export class Clay {
  constructor() { this.P = []; this.N = []; this.C = []; this.M = []; this.U = []; this.I = []; this.glow = []; this.stack = [new THREE.Matrix4()]; this.shade = null; }
  get top() { return this.stack[this.stack.length - 1]; }
  push(x = 0, y = 0, z = 0, ry = 0, s = 1, rx = 0, rz = 0) { _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz, 'YXZ')), _s.setScalar(s)); this.stack.push(this.top.clone().multiply(_m)); return this; }
  pop() { this.stack.pop(); return this; }
  // g: geometry, at/rot/scl local transform. col: hex. o.em emissive, o.gl gloss, o.mt metal, o.lo/o.hi value at the bottom and the top of the piece (painted gradient)
  put(g, col, { at = [0, 0, 0], rot = [0, 0, 0], scl = [1, 1, 1], em = 0, gl = 0, mt = 0, lo = .74, hi = 1.12, col2 = null, uv = false } = {}) {
    const M = this.top.clone().multiply(_m.compose(_p.set(...at), _q.setFromEuler(_e.set(rot[0], rot[1], rot[2], 'YXZ')), _s.set(...(typeof scl === 'number' ? [scl, scl, scl] : scl)))); _nm.getNormalMatrix(M); const flip = M.determinant() < 0;
    const p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv, b = this.P.length / 3; if (!g.boundingBox) g.computeBoundingBox(); const y0 = g.boundingBox.min.y, yh = Math.max(1e-5, g.boundingBox.max.y - y0); _c.set(col); const r = _c.r, gg = _c.g, bb = _c.b; const c2 = col2 != null ? lin(col2) : null;
    for (let i = 0; i < p.count; i++) { const t = (p.getY(i) - y0) / yh; _v.fromBufferAttribute(p, i).applyMatrix4(M); _n.fromBufferAttribute(n, i).applyMatrix3(_nm).normalize(); let k = em ? 1 : lo + (hi - lo) * t; if (this.shade && !em) k *= this.shade(_v, _n); this.P.push(_v.x, _v.y, _v.z); this.N.push(_n.x, _n.y, _n.z);
      const q = c2 ? t : 0, R = r + (c2 ? (c2[0] - r) * q : 0), G = gg + (c2 ? (c2[1] - gg) * q : 0), B = bb + (c2 ? (c2[2] - bb) * q : 0); const w = em ? 0 : (t - .5) * .1; this.C.push(R * k * (1 + w), G * k, B * k * (1 - w)); this.M.push(em, gl, mt); if (uv && u) this.U.push(u.getX(i), u.getY(i)); else this.U.push(-1, -1); }
    const ix = g.index; const cnt = ix ? ix.count : p.count; for (let i = 0; i < cnt; i += 3) { const a = ix ? ix.getX(i) : i, c = ix ? ix.getX(i + 1) : i + 1, d = ix ? ix.getX(i + 2) : i + 2; flip ? this.I.push(b + a, b + d, b + c) : this.I.push(b + a, b + c, b + d); } return this;
  }
  box(w, h, d, col, o = {}) { const b = Math.min(o.b ?? .02, w * .49, h * .49, d * .49); const g = b > 0 ? geo(`rb${w.toFixed(3)},${h.toFixed(3)},${d.toFixed(3)},${b.toFixed(3)}`, () => new RoundedBoxGeometry(w, h, d, 1, b)) : geo(`b${w.toFixed(3)},${h.toFixed(3)},${d.toFixed(3)}`, () => new THREE.BoxGeometry(w, h, d)); return this.put(g, col, o); }
  cyl(r1, r0, h, col, o = {}) { const n = o.n ?? 10; return this.put(geo(`c${r1.toFixed(3)},${r0.toFixed(3)},${h.toFixed(3)},${n},${o.open ? 1 : 0}`, () => new THREE.CylinderGeometry(r1, r0, h, n, 1, !!o.open)), col, o); }
  ball(r, col, o = {}) { const n = o.n ?? 10, t = o.th ?? Math.PI; return this.put(geo(`s${r.toFixed(3)},${n},${t.toFixed(2)}`, () => new THREE.SphereGeometry(r, n, Math.max(3, Math.round(n * .6)), 0, Math.PI * 2, 0, t)), col, o); }
  ring(R, r, col, o = {}) { const n = o.n ?? 20; return this.put(geo(`t${R.toFixed(3)},${r.toFixed(3)},${n}`, () => new THREE.TorusGeometry(R, r, 5, n)), col, o); }
  bead(x, y, z, r, col, em = 4) { return this.put(geo('oct', () => new THREE.OctahedronGeometry(1, 0)), col, { at: [x, y, z], scl: r, em }); }
  quad(w, h, col, o = {}) { return this.put(geo('q', () => new THREE.PlaneGeometry(1, 1)), col, { ...o, scl: [w, h, 1] }); }
  tri(pts, col, o = {}) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts.flat(), 3)); g.computeVertexNormals(); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(pts.length * 2).fill(0), 2)); return this.put(g, col, o); }
  lathe(pts, col, o = {}) { return this.put(new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(p[0], p[1])), o.n ?? 32), col, o); }
  // a beam between two points
  beam(a, b, r, col, o = {}) { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), L = A.distanceTo(B); const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize()), e = new THREE.Euler().setFromQuaternion(q, 'YXZ'); const g = geo('beam' + (o.n ?? 4), () => new THREE.CylinderGeometry(1, 1, 1, o.n ?? 4)); return this.put(g, col, { ...o, at: A.add(B).multiplyScalar(.5).toArray(), rot: [e.x, e.y, e.z], scl: [r, L, r] }); }
  light(x, y, z, col, size = .16, k = 1) { _v.set(x, y, z).applyMatrix4(this.top); const c = lin(col); this.glow.push([_v.x, _v.y, _v.z, c[0] * k, c[1] * k, c[2] * k, size]); return this; }
  get tris() { return this.I.length / 3; }
  build() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.C, 3)); g.setAttribute('aM', new THREE.Float32BufferAttribute(this.M, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.U, 2)); g.setIndex(this.P.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(this.I, 1) : new THREE.Uint16BufferAttribute(this.I, 1)); g.computeBoundingSphere(); return g; }
}

// ------------------------------------------------------------------ light
export const ROOM = /* glsl */`
uniform sampler2D tRoom;
vec3 room(vec3 d, float lod){ d = normalize(d); vec3 c = textureLod(tRoom, vec2(atan(d.x, d.z)*.1591549 + .5, asin(clamp(d.y, -1., 1.))*.3183099 + .5), lod).rgb; float l = max(c.r, max(c.g, c.b)); float l4 = l*l*l*l; return c*(1. + 2.5*l4 + 16.*l4*l4*l4*l4); }
`;
export function paintMaterial(U, { desk = false, map = null, side = THREE.FrontSide, alpha = false, key = '' } = {}) {
  const uniforms = { ...U, tMap: { value: map } };
  return new THREE.ShaderMaterial({ uniforms, side, transparent: alpha, defines: { ...(desk ? { DESK: 1 } : {}), ...(map ? { MAP: 1 } : {}), ...(alpha ? { ALPHA: 1 } : {}), [`K_${key || 'X'}`]: 1 },
    vertexShader: /* glsl */`attribute vec3 color; attribute vec3 aM; varying vec3 vC, vM, vN, vP; varying vec2 vUv; void main(){ vC = color; vM = aM; vUv = uv; vec4 w = modelMatrix*vec4(position, 1.); vP = w.xyz; vN = mat3(modelMatrix)*normal; gl_Position = projectionMatrix*viewMatrix*w; }`,
    fragmentShader: /* glsl */`
      varying vec3 vC, vM, vN, vP; varying vec2 vUv; uniform vec3 uLampP, uLampC, uWinD, uWinC, uSkyC, uGndC, uRimD, uRimC; uniform vec4 uBall; uniform vec3 uBase; uniform float uTime, uLift, uLampOn; uniform sampler2D tMap;
      ${ROOM}
      float wrap(float x, float w){ x = clamp((x + w)/(1. + w), 0., 1.); return x*x*(3. - 2.*x)*.35 + x*.65; }
      // soft shadow of the glass ball and of its base, for any light
      float shadeBall(vec3 p, vec3 l, float spread, out float focus){ vec3 o = uBall.xyz - p; float t = dot(o, l); float d = length(o - l*t); float s = t < 0. ? 1. : smoothstep(uBall.w*.86, uBall.w*(1.04 + spread), d); focus = t < 0. ? 0. : 1. - clamp(d/(uBall.w*.62), 0., 1.);
        vec3 q = vec3(1., 2.3, 1.); vec3 ob = (uBase - p)*q, lb = normalize(l*q); float tb = dot(ob, lb), db = length(ob - lb*tb); return min(s, tb < 0. ? 1. : smoothstep(uBall.w*.78, uBall.w*(1.06 + spread), db)); }
      void main(){
        vec3 N = normalize(gl_FrontFacing ? vN : -vN), V = normalize(cameraPosition - vP), base = vC; float a = 1.;
        #ifdef MAP
          if (vUv.x > -.5) { vec4 t = texture2D(tMap, vUv); base *= t.rgb; a = t.a; }
        #endif
        #ifdef ALPHA
          if (a < .02) discard;
        #endif
        vec3 ld = uLampP - vP; float d2 = dot(ld, ld); vec3 L = ld*inversesqrt(d2); float att = uLampOn*9./(3. + d2); float sl = 1., sw = 1., foc = 0., f2;
        #ifdef DESK
          if (vP.y < .5) { sl = shadeBall(vP, L, .22, foc); sw = shadeBall(vP, uWinD, .3, f2); }
        #endif
        vec3 amb = mix(uGndC, uSkyC, N.y*.5 + .5); vec3 c = base*(amb + uLampC*att*wrap(dot(N, L), .35)*mix(.12, 1., sl) + uWinC*wrap(dot(N, uWinD), .3)*mix(.25, 1., sw));
        #ifdef DESK
          float up = max(0., N.y); c += base*uLampC*att*up*(pow(foc, 5.)*3.4 + pow(foc, 1.6)*.42)*(1. - sl); float ro = length(vP.xz - uBase.xz); if (vP.y < .06) c *= mix(mix(.32, .8, clamp(uLift*4., 0., 1.)), 1., smoothstep(.98, 1.42 + uLift, ro));
        #endif
        float gl = vM.y, mt = vM.z; vec3 R = reflect(-V, N); float nv = clamp(dot(N, V), 0., 1.), fr = pow(1. - nv, 4.);
        if (gl > .01 || mt > .01) { vec3 e = room(R, mix(6., 2.2, max(gl, mt))); vec3 h = normalize(L + V); float sp = pow(max(0., dot(N, h)), mix(24., 130., gl))*att*sl; vec3 h2 = normalize(uWinD + V); float sp2 = pow(max(0., dot(N, h2)), mix(18., 90., gl)); vec3 spec = e*(.05*gl + fr*gl*.6) + (uLampC*sp*1.1 + uWinC*sp2*.8*sw)*gl; c = mix(c + spec, base*(e*1.9 + amb*.6 + uLampC*att*sl*(.25*wrap(dot(N, L), .3) + sp*1.5) + uWinC*(.2*wrap(dot(N, uWinD), .3) + sp2*2.)), mt); }
        c += uRimC*pow(1. - nv, 3.)*max(0., dot(N, uRimD)*.7 + .3)*(1. - mt*.5); if (vM.x > 0.) c = vC*vM.x;
        gl_FragColor = vec4(c, a); }` });
}
export const paintUniforms = () => ({ uLampP: { value: new THREE.Vector3(-2.7, 3.3, 1.5) }, uLampC: { value: new THREE.Color(1, .62, .27).multiplyScalar(3.4) }, uWinD: { value: new THREE.Vector3(.66, .52, .42).normalize() }, uWinC: { value: new THREE.Color(.34, .52, 1).multiplyScalar(.62) }, uSkyC: { value: new THREE.Color(.2, .17, .24) }, uGndC: { value: new THREE.Color(.12, .06, .045) }, uRimD: { value: new THREE.Vector3(.72, .3, -.62).normalize() }, uRimC: { value: new THREE.Color(.32, .52, 1.1).multiplyScalar(.55) }, uBall: { value: new THREE.Vector4(0, 1.18, 0, 1) }, uBase: { value: new THREE.Vector3(0, .3, 0) }, uTime: { value: 0 }, uLift: { value: 0 }, uLampOn: { value: 1 }, tRoom: { value: null } });

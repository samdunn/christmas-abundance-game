// The particle systems. Each one is a single draw call over a ring buffer; every motion is a closed-form function of time in the vertex shader.
import * as THREE from 'three';
import { Ring, ring, rnd, makeMat, ADD, OVER, instanced, strip, quad, grid } from './lib.js';

const fr = (x) => x - Math.floor(x);

class Sys {
  constructor(parent, geo, mat, ring, layout, { order = 0, points = false } = {}) {
    this.ring = ring; let off = 0; layout.forEach((n, i) => { geo.setAttribute('a' + i, ring.attr(n, off)); off += n; });
    this.warm = 4; this.points = points; this.mesh = points ? new THREE.Points(geo, mat) : new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = order; this.mesh.matrixAutoUpdate = false; this.mesh.visible = false; parent.add(this.mesh);
  }
  update(t, tb) { const g = this.mesh.geometry; this.ring.flush(t, tb, this.warm > 0); this.mesh.visible = t < this.ring.deadAt || tb < this.ring.deadB || this.warm > 0; if (this.warm > 0) this.warm--; if (this.points) g.setDrawRange(0, this.ring.high); else g.instanceCount = this.ring.high; }
}

// ------------------------------------------------------------------------------------------------ confetti (opaque, tumbles, settles)
export class Confetti extends Sys {
  constructor(parent, shared, cap) {
    super(parent, quad(), makeMat(shared, {
      side: THREE.DoubleSide,
      vs: /* glsl */`
attribute vec4 a0, a1, a2; varying vec3 vCol; varying vec3 vK;
void main(){
  float t = ageOf(a0.w), life = a2.w; if (t < 0. || t > life) DEAD
  float kind = floor(a2.y/16.), sd = a2.z, ph = sd*91.7, tl = a1.w, tt = min(t, tl); vec3 alb = uPal[int(a2.y - kind*16. + .5)];
  vec3 P = fly(a0.xyz, a1.xyz, 1.5 + .9*fract(sd*7.3), 1.7 + 1.6*fract(sd*3.7), tt);
  float sw = (1. - exp(-tt*1.4))*(.25 + .55*fract(sd*5.1));
  P.x += sin(tt*(1.7 + 1.9*fract(sd*9.1)) + ph)*sw; P.z += cos(tt*(1.4 + 1.9*fract(sd*11.3)) + ph*1.3)*sw;
  float dist = distance(cameraPosition, P);
  // tumbling, then lying flat where it lands
  float spin = 4. + 9.*fract(sd*13.7), ang = spin*(tt + .5*(1. - exp(-tt*2.))) + ph;
  mat3 M = rotAA(normalize(vec3(sin(ph), .55*cos(ph*1.7), sin(ph*2.3 + 1.))), ang);
  float fl = smoothstep(tl - .14, tl, t), yaw = ph*3.; vec3 FX = vec3(cos(yaw), (fract(sd*17.) - .5)*.55, sin(yaw)), FY = vec3(-sin(yaw), (fract(sd*23.) - .5)*.55, cos(yaw));
  vec3 X = normalize(mix(M[0], FX, fl)), Y = normalize(mix(M[1], FY, fl)), N = cross(X, Y); N /= max(length(N), 1e-4);
  vec2 sz = kind < .5 ? vec2(1., .58) : kind < 1.5 ? vec2(.72) : kind < 2.5 ? vec2(.8) : kind < 3.5 ? vec2(.22, 1.9) : vec2(1.05);
  float pop = smoothstep(0., .10, t)*(1. - smoothstep(life - 1.2, life, t))*smoothstep(mix(.9, 3., uClr), mix(4., 15., uClr), dist);
  vec3 W = P + (X*position.x*sz.x + Y*position.y*sz.y)*a2.x*.5*pop;
  vec3 V = normalize(cameraPosition - W); float s = dot(N, V) < 0. ? -1. : 1.; N *= s;
  float ndl = dot(N, uMoon), heat = 1.9*exp(-t*.75)*(1. - .5*fl);
  vec3 L = uAmb*(.75 + .35*N.y) + uMoonC*max(ndl, 0.) + uMoonC*.22*max(-ndl, 0.) + vec3(1.5, .82, .30)*heat*(.55 + .45*N.x*s);
  vec3 col = alb*L*(s > 0. ? 1. : .72);
  float foil = kind > 1.5 && kind < 2.5 ? 1. : (fract(sd*31.) < .28 ? .7 : 0.);
  if (foil > 0.) { // three glints so something always catches the light
    vec3 R = reflect(-V, N); float g = pow(max(dot(R, uMoon), 0.), 26.) + pow(max(dot(R, vec3(.62, .28, .73)), 0.), 34.) + pow(max(dot(R, vec3(-.71, .10, -.69)), 0.), 34.) + pow(max(dot(R, vec3(0., -.9, .43)), 0.), 20.);
    col = mix(col, alb*mix(vec3(.10, .13, .26), vec3(1.25, 1.2, 1.1), .5 + .5*R.y) + alb*heat*.35, foil*.7) + (alb*.6 + .4)*g*foil*7.*(1. - .45*fl); }
  vCol = col; vK = vec3(position.xy, kind);
  PROJECT(W)
  #include <fog_vertex>
}`,
      fs: /* glsl */`
varying vec3 vCol; varying vec3 vK;
void main(){
  if (vK.z > .5 && vK.z < 1.5 && dot(vK.xy, vK.xy) > 1.) discard;
  if (vK.z > 3.5) { float a = atan(vK.x, vK.y), r = length(vK.xy); float k = cos(floor(.5 + a/1.2566)*1.2566 - a)*r; if (k > .36 && r > .42 + .58*pow(abs(cos(a*2.5)), 3.)) discard; }
  vec3 c = vCol*(.86 + .16*vK.y); gl_FragColor = vec4(mix(c, fogC(), fogK()*.75), 1.);
}` }), new Ring(cap, 12), [4, 4, 4]);
  }
  add(x, y, z, birth, vx, vy, vz, size, kind, col, life, floor) {
    const sd = Math.fround(rnd()), k = 1.5 + .9 * fr(sd * 7.3), f = 1.7 + 1.6 * fr(sd * 3.7); let t = Math.max(.05, (y - floor + (vy + f) / k) / f);
    for (let i = 0; i < 3; i++) { const e = Math.exp(-k * t); t = Math.max(.02, t - (y - f * t + (vy + f) * (1 - e) / k - floor) / Math.min(-.2, (vy + f) * e - f)); }
    const d = this.ring.data, o = this.ring.next(birth + life);
    d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = this.ring.stamp(birth); d[o + 4] = vx; d[o + 5] = vy; d[o + 6] = vz; d[o + 7] = t; d[o + 8] = size; d[o + 9] = kind * 16 + col; d[o + 10] = sd; d[o + 11] = life;
  }
}

// ------------------------------------------------------------------------------------------------ glitter (additive points)
// kinds: 0 ballistic, 1 floaty, 2 rides the mushroom cap (vel = u, v, offset; extra = R, H packed), 3 skims the ground, 4 fixed light, 5 rides a tree tier
export class Glitter extends Sys {
  constructor(parent, shared, cap) {
    super(parent, new THREE.BufferGeometry(), makeMat(shared, { ...ADD,
      vs: /* glsl */`
attribute vec4 a0, a1, a2, a3; varying vec4 vCol; varying float vPx;
void main(){
  float t = ageOf(a0.w), life = a1.w; gl_PointSize = 0.; if (t < 0. || t > life) DEAD
  float kind = floor(a2.y/16.), sd = a2.z, ph = sd*97.; vec3 pal = uPal[int(a2.y - kind*16. + .5)]; vec3 P; float gain = 1.;
  vec3 wob = vec3(sin(t*1.7 + ph), cos(t*2.1 + ph*1.3), sin(t*1.3 + ph*2.1))*(1. - exp(-t*1.2));
  if (kind < .5) P = fly(a0.xyz, a1.xyz, 1.35, 4.2 + 2.*fract(sd*7.), t) + wob*.18;
  else if (kind < 1.5) P = fly(a0.xyz, a1.xyz, 2.3, .55 + .9*fract(sd*7.), t) + wob*.7;
  else if (kind < 2.5) { float R = capR(a3.x, t), v = fract(a1.y + (.42*eout(t, 2.) + .10*t)); vec2 q = capProf(clamp(v, .01, .99), R*(1.10 + .38*a1.z)); P = a0.xyz + vec3(cos(a1.x)*q.x, q.y + capY(a3.y, t), sin(a1.x)*q.x) + wob*R*.03; gain = smoothstep(0., .25, t); }
  else if (kind < 3.5) { P = fly(a0.xyz, a1.xyz, 1.9, 0., t); P.y = a0.y + abs(sin(t*3. + ph))*exp(-t*1.4)*2.2*fract(sd*5.) + .1; }
  else P = a0.xyz + wob*a3.x;
  P.y = max(P.y, a2.w + .06);
  float tw = .5 + .5*sin(uTime*(5. + 13.*fract(sd*13.)) + ph*3.); tw = kind > 3.5 ? .75 + .5*tw : .25 + 1.9*tw*tw*tw;
  float a = smoothstep(0., .05, t)*(1. - smoothstep(life*.55, life, t))*gain, dist = distance(cameraPosition, P);
  PROJECT(P)
  float px = a2.x*uViewH*projectionMatrix[1][1]*.5/max(-mvPosition.z, .1), lo = uViewH*.0017 + .6, g = 1.; if (px < lo) { g = px/lo; px = lo; }
  a *= g*smoothstep(mix(1.2, 5., uClr), mix(5., 22., uClr), dist); if (a < .004) DEAD
  px = min(px, uViewH*.05); gl_PointSize = px*2.7; vPx = px;
  #include <fog_vertex>
  vCol = vec4(pal*a3.z*tw*a, 1.);
}`,
      fs: /* glsl */`
varying vec4 vCol; varying float vPx;
void main(){
  vec2 p = gl_PointCoord*2. - 1.; float d = dot(p, p); if (d > 1.) discard; float e = 1. - d;
  float a = exp(-d*15.) + .07*e*e; if (vPx > 3.5) { vec2 q = abs(p); a += .5*e*(exp(-q.x*22. - q.y*2.5) + exp(-q.y*22. - q.x*2.5)); }
  gl_FragColor = vec4((vCol.rgb*a + vec3(1., .95, .85)*max(max(vCol.r, vCol.g), vCol.b)*.35*exp(-d*30.))*(1. - fogK()*.6), 0.);
}` }), new Ring(cap, 16, false), [4, 4, 4, 4], { order: 8, points: true });
    this.mesh.geometry.setAttribute('position', this.ring.attr(3, 0)); // three clamps the draw count to it
    this.mesh.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Infinity);
  }
  add(x, y, z, birth, vx, vy, vz, life, size, kind, col, floor, glow = 5, e0 = 0, e1 = 0) {
    const d = this.ring.data, o = this.ring.next(birth + life);
    d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = this.ring.stamp(birth); d[o + 4] = vx; d[o + 5] = vy; d[o + 6] = vz; d[o + 7] = life; d[o + 8] = size; d[o + 9] = kind * 16 + col; d[o + 10] = rnd(); d[o + 11] = floor; d[o + 12] = e0; d[o + 13] = e1; d[o + 14] = glow; d[o + 15] = 0;
  }
}

// ------------------------------------------------------------------------------------------------ ribbons, wrapping paper, string-light wires
const RIB = /* glsl */`
// kinds: 0 curling ribbon, 1 string-light wire, 2 wrapping paper
vec3 rib(float s, vec4 A0, vec4 A1, float t, float len, float sd, float kind, float flr, out vec3 side, out vec3 nrm){
  float ph = sd*57., tl = A1.w, tt = min(max(t - .22*s, 0.), tl), fl = smoothstep(tl - .5, tl, t);
  vec3 c = fly(A0.xyz, A1.xyz, 1.45, 2.1 + .8*fract(sd*7.), tt); float ft = min(t, tl);
  vec3 A = normalize(vec3(sin(ph + ft*.8), mix(.7*cos(ph*1.9 + ft), 0., fl), cos(ph*1.3 + ft*.7))), E1 = normalize(cross(A, vec3(.31, .9, .27))), E2 = cross(A, E1);
  float open = smoothstep(.05, 1.7, t), g = smoothstep(0., .35, t); vec3 p;
  if (kind < .5) { float th = s*mix(6., 2.3, open)*6.283 + ph + ft*3.5, rc = len*mix(.05, .115, open)*(.7 + .3*sin(ph + s*4.)); vec3 r = cos(th)*E1 + sin(th)*E2; p = c + (A*(s - .5)*len*mix(.35, 1., open) + r*rc)*g; side = normalize(A + r*.15); nrm = r; }
  else if (kind < 1.5) { p = c + (A*(s - .5)*len + E1*sin(s*8. + ph + ft*4.)*len*.10 + E2*cos(s*5.5 + ph*2. + ft*3.)*len*.09)*g; side = E1; nrm = E2; }
  else { float th = (s - .5)*mix(4.4, 1.7, open) + sin(s*7. + ft*6. + ph)*.35; vec3 r = sin(th)*E1 + cos(th)*E2; p = c + (E1*sin(th) + E2*(cos(th) - .7))*len*.36*g + E1*(s - .5)*len*.35*g; side = A; nrm = r; }
  float lie = flr + .05 + .16*len*fract(sd*19. + s*.3)*(kind < .5 ? .5 : .35); if (p.y < lie) { p.y = lie; } nrm = normalize(mix(nrm, vec3(nrm.x*.5, 1., nrm.z*.5), fl*.6)); return p; }
`;
export class Ribbons extends Sys {
  constructor(parent, shared, cap, seg) {
    super(parent, strip(seg), makeMat(shared, { side: THREE.DoubleSide,
      vs: RIB + /* glsl */`
attribute vec4 a0, a1, a2, a3; varying vec3 vN, vV, vA, vB; varying vec4 vU; varying float vT;
void main(){
  float t = ageOf(a0.w), life = a3.y; if (t < 0. || t > life) DEAD
  float kind = floor(a2.w/16.); vec3 S, N, S2, N2; float s = position.y; vec3 P = rib(s, a0, a1, t, a2.x, a2.z, kind, a3.x, S, N);
  float dist = distance(cameraPosition, P), w = a2.y*(kind < .5 ? .55 + .45*sin(s*3.14) : 1.)*smoothstep(0., .15, t)*(1. - smoothstep(life - 1., life, t))*smoothstep(mix(2.5, 5., uClr), mix(9., 19., uClr), dist);
  if (kind > .5 && kind < 1.5) { w = max(w, dist*.0011); S = normalize(cross(cameraPosition - P, S)); }
  vec3 W = P + S*position.x*w*.5; vA = uPal[int(a2.w - kind*16. + .5)]; vB = uPal[int(a3.w + .5)]; vN = N; vV = cameraPosition - W; vU = vec4(position.x, s*a2.x/max(a2.y, .01), kind, a2.z); vT = t;
  PROJECT(W)
  #include <fog_vertex>
}`,
      fs: /* glsl */`
varying vec3 vN, vV, vA, vB; varying vec4 vU; varying float vT;
void main(){
  vec3 N = normalize(vN), V = normalize(vV); if (dot(N, V) < 0.) N = -N; vec3 c = vA; float x = vU.x, y = vU.y;
  if (vU.z > .5 && vU.z < 1.5) { gl_FragColor = vec4(mix(vec3(.012, .06, .025)*(1. + 2.*exp(-vT)), fogC(), fogK()*.75), 1.); }
  else {
    float paper = step(1.5, vU.z);
    if (paper > .5) { // printed wrapping paper: dots, stripes, stars or checks, torn ends
      float pt = floor(fract(vU.w*41.)*4.); vec2 q = vec2(x*1.6, y*3.2), g = fract(q) - .5; float m;
      if (pt < .5) m = 1. - smoothstep(.26, .30, length(g)); else if (pt < 1.5) m = step(.5, fract((q.x + q.y)*.7)); else if (pt < 2.5) { float a = atan(g.x, g.y); m = 1. - smoothstep(.0, .03, length(g) - (.18 + .20*pow(abs(cos(a*2.5)), 2.))); } else m = abs(step(.5, fract(q.x*.5)) - step(.5, fract(q.y*.5)));
      c = mix(vA, vB, m); if (abs(x) > .93 + .07*sin(y*37.)) discard; if (!gl_FrontFacing) c *= .74;
    } else c = mix(c, vB, step(.62, abs(x))*step(.5, fract(vU.w*29.))); // edged ribbon
    float nl = dot(N, uMoon), heat = exp(-vT*.9); vec3 L = uAmb*(.8 + .3*N.y) + uMoonC*max(nl*.8 + .2, 0.)*.85 + vec3(1.35, .85, .42)*heat*.8;
    vec3 R = reflect(-V, N); float sp = pow(max(dot(R, uMoon), 0.), 14.) + pow(max(dot(R, vec3(.62, .28, .73)), 0.), 18.) + pow(max(dot(R, vec3(-.71, .3, -.63)), 0.), 18.);
    gl_FragColor = vec4(mix(c*L + (c*.7 + .3)*sp*mix(1.9, .35, paper), fogC(), fogK()*.75), 1.);
  }
}` }), ring(cap, 16), [4, 4, 4, 4]);
  }
  // returns {seed, tl} so bulbs can ride the same curve
  add(x, y, z, birth, vx, vy, vz, len, width, kind, col, col2, floor, life) {
    const sd = Math.fround(rnd()), k = 1.45, f = 2.1 + .8 * fr(sd * 7); let t = Math.max(.05, (y - floor - .2 + (vy + f) / k) / f);
    for (let i = 0; i < 3; i++) { const e = Math.exp(-k * t); t = Math.max(.05, t - (y - f * t + (vy + f) * (1 - e) / k - floor - .2) / Math.min(-.2, (vy + f) * e - f)); }
    const d = this.ring.data, o = this.ring.next(birth + life);
    d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = this.ring.stamp(birth); d[o + 4] = vx; d[o + 5] = vy; d[o + 6] = vz; d[o + 7] = t; d[o + 8] = len; d[o + 9] = width; d[o + 10] = sd; d[o + 11] = kind * 16 + col; d[o + 12] = floor; d[o + 13] = life; d[o + 14] = 0; d[o + 15] = col2;
    this.seed = sd; this.tl = t;
  }
}
export class Bulbs extends Sys { // glowing bulbs on the wires
  constructor(parent, shared, cap) {
    super(parent, new THREE.BufferGeometry(), makeMat(shared, { ...ADD,
      vs: RIB + /* glsl */`
attribute vec4 a0, a1, a2, a3; varying vec3 vCol;
void main(){
  float t = ageOf(a0.w), life = a3.y; gl_PointSize = 0.; if (t < 0. || t > life) DEAD
  vec3 S, N, P = rib(a2.y, a0, a1, t, a2.x, a2.z, 1., a3.x, S, N); PROJECT(P)
  float px = a3.z*uViewH*projectionMatrix[1][1]*.5/max(-mvPosition.z, .1); gl_PointSize = clamp(px*3.2, 3., uViewH*.06);
  float tw = .7 + .3*sin(uTime*7. + a2.y*40.); vCol = uPal[int(a2.w + .5)]*5.5*tw*smoothstep(0., .1, t)*(1. - smoothstep(life - 1., life, t))*smoothstep(1.2, 4., -mvPosition.z);
  #include <fog_vertex>
}`,
      fs: /* glsl */`
varying vec3 vCol;
void main(){ vec2 p = gl_PointCoord*2. - 1.; float d = dot(p, p); if (d > 1.) discard; float core = smoothstep(.16, .05, d); gl_FragColor = vec4((vCol*(core + .30*exp(-d*5.)*(1. - d)) + vec3(1.6)*smoothstep(.05, .0, d))*(1. - fogK()*.6), 0.); }` }), new Ring(cap, 16, false), [4, 4, 4, 4], { order: 8, points: true });
    this.mesh.geometry.setAttribute('position', this.ring.attr(3, 0)); this.mesh.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Infinity);
  }
  add(x, y, z, birth, vx, vy, vz, tl, len, s, seed, col, floor, life, size) {
    const d = this.ring.data, o = this.ring.next(birth + life);
    d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = this.ring.stamp(birth); d[o + 4] = vx; d[o + 5] = vy; d[o + 6] = vz; d[o + 7] = tl; d[o + 8] = len; d[o + 9] = s; d[o + 10] = seed; d[o + 11] = col; d[o + 12] = floor; d[o + 13] = life; d[o + 14] = size; d[o + 15] = 0;
  }
}

// ------------------------------------------------------------------------------------------------ comets (sparks with tails) and trail segments
export class Comets extends Sys {
  constructor(parent, shared, cap) {
    super(parent, strip(7), makeMat(shared, { ...ADD,
      vs: /* glsl */`
attribute vec4 a0, a1, a2; varying vec4 vC; varying vec2 vU;
void main(){
  float t = ageOf(a0.w), life = a1.w, kind = floor(a2.w/16.); if (t < 0. || t > life) DEAD
  float s = position.y, a; vec3 P, Q; vec3 pal = uPal[int(a2.w - kind*16. + .5)];
  if (kind < .5) { float k = 1.15, f = 7.; P = fly(a0.xyz, a1.xyz, k, f, max(t - s*a2.y, 0.)); Q = fly(a0.xyz, a1.xyz, k, f, max(t - s*a2.y - .02, -.02)); a = (1. - s)*(1. - s)*(1. - smoothstep(life*.6, life, t))*(.7 + .5*sin(uTime*30. + a2.z*80.)); }
  else { P = a0.xyz + a1.xyz*(1. - s); Q = P - a1.xyz*.1; float age = clamp((t + s*a2.y)/life, 0., 1.); a = (1. - age)*(1. - age); }
  vec3 T = normalize(P - Q + 1e-5), V = cameraPosition - P; float dist = length(V); vec3 S = cross(T, V); S /= max(length(S), 1e-4);
  float w = max(a2.x*(kind < .5 ? 1. - .75*s : .3 + .7*a), dist*.0022); vec3 W = P + S*position.x*w;
  vC = vec4(pal, a*smoothstep(1.2, 5., dist)*min(1., a2.x/(dist*.0022))); vU = vec2(position.x, kind < .5 ? s : .5);
  PROJECT(W)
  #include <fog_vertex>
}`,
      fs: /* glsl */`
varying vec4 vC; varying vec2 vU;
void main(){ float e = 1. - vU.x*vU.x, c = e*e; gl_FragColor = vec4((vC.rgb*3.6*c + vec3(3., 2.5, 1.7)*c*c*c*smoothstep(.5, .0, vU.y))*vC.a*(1. - fogK()*.6), 0.); }` }), ring(cap, 12), [4, 4, 4], { order: 8 });
  }
  add(x, y, z, birth, vx, vy, vz, life, width, tail, kind, col) {
    const d = this.ring.data, o = this.ring.next(birth + life);
    d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = this.ring.stamp(birth); d[o + 4] = vx; d[o + 5] = vy; d[o + 6] = vz; d[o + 7] = life; d[o + 8] = width; d[o + 9] = tail; d[o + 10] = rnd(); d[o + 11] = kind * 16 + col;
  }
}

// ------------------------------------------------------------------------------------------------ soft puffs from the atlas: 0 snow, 1 glowing glitter smoke
export class Puffs extends Sys {
  constructor(parent, shared, cap, atlas) {
    super(parent, quad(), makeMat(shared, { ...OVER, uniforms: { uAtlas: { value: atlas } },
      vs: /* glsl */`
attribute vec4 a0, a1, a2, a3; varying vec2 vU, vP; varying vec4 vC; varying vec4 vI; varying float vY;
void main(){
  float t = ageOf(a0.w), life = a2.z; if (t < 0. || t > life) DEAD
  float kind = floor(a2.w/16.), sd = a3.x, q = t/life; vec3 P = a0.xyz + a1.xyz*(1. - exp(-a1.w*t))/a1.w + vec3(uWind.x*t, a3.w*t, uWind.y*t);
  float dist = distance(cameraPosition, P), sz = mix(a2.x, a2.y, eout(t, 2.4)), al = a3.y*smoothstep(0., .06, t)*pow(max(1. - q, 0.), 1.5)*smoothstep(mix(3., 7., uClr), mix(13., 27., uClr), dist); if (al < .004) DEAD
  sz = min(sz, dist*.55); float an = (sd - .5)*6. + t*(sd - .5)*1.2, c = cos(an), s = sin(an); vec2 r = mat2(c, s, -s, c)*position.xy;
  vec3 X = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), Y = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]); vec3 W = P + (X*r.x + Y*r.y)*sz;
  vU = position.xy*.5 + .5; float cell = floor(sd*3.999); vU = (vU*.98 + .01 + vec2(mod(cell, 2.), floor(cell*.5)))*.5; vP = r; vC = vec4(uPal[int(a2.w - kind*16. + .5)], al); vI = vec4(kind, q, sd, t); vY = W.y - a3.z;
  PROJECT(W)
  #include <fog_vertex>
}`,
      fs: /* glsl */`
uniform sampler2D uAtlas; varying vec2 vU, vP; varying vec4 vC; varying vec4 vI; varying float vY;
void main(){
  vec4 m = texture2D(uAtlas, vU); float er = vI.y*.75, a = smoothstep(er*.7, er*.7 + .85, m.g*(.45 + .75*m.a))*vC.a*smoothstep(-.2, 2.2, vY); if (a < .006) discard;
  float up = .5 + .5*vP.y; vec3 c;
  if (vI.x < .5) c = vC.rgb*(uAmb*(.55 + .5*up) + uMoonC*m.r*.75) + vec3(1.3, .62, .18)*exp(-vI.w*2.4)*(1. - m.r*.4)*.9;
  else c = vC.rgb*(.28 + .75*m.r + 1.6*(1. - vI.y)*(1. - vI.y)*m.b);
  gl_FragColor = vec4(mix(c, fogC(), fogK()*.7)*a, a*(vI.x < .5 ? 1. : .55));
}` }), ring(cap, 16), [4, 4, 4, 4], { order: 6 });
  }
  add(x, y, z, birth, vx, vy, vz, drag, s0, s1, life, kind, col, alpha, floor, rise) {
    const d = this.ring.data, o = this.ring.next(birth + life);
    d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = this.ring.stamp(birth); d[o + 4] = vx; d[o + 5] = vy; d[o + 6] = vz; d[o + 7] = drag; d[o + 8] = s0; d[o + 9] = s1; d[o + 10] = life; d[o + 11] = kind * 16 + col; d[o + 12] = rnd(); d[o + 13] = alpha; d[o + 14] = floor; d[o + 15] = rise;
  }
}

// ------------------------------------------------------------------------------------------------ additive light sprites: 0 glow, 1 star burst, 2 anamorphic streak
export class Glows extends Sys {
  constructor(parent, shared, cap, most = .75) { // most: how wide a glow may get, as a part of its distance
    super(parent, quad(), makeMat(shared, { ...OVER,
      vs: /* glsl */`
attribute vec4 a0, a1, a2, a3; varying vec2 vU; varying vec4 vC; varying vec3 vI;
void main(){
  float t = ageOf(a0.w), life = a2.y; if (t < 0. || t > life) DEAD
  float kind = floor(a2.z/16.), q = t/life; vec3 P = a0.xyz + a1.xyz*eout(t, a1.w); float dist = distance(cameraPosition, P);
  float sz = a2.x*mix(1., a3.x, eout(t, 5.)), env = smoothstep(0., a3.y, t)*pow(max(0., 1. - q), a3.z); if (kind < 2.5) sz = min(sz, dist*(kind > 1.5 ? 1.6 : ${most.toFixed(3)}));
  vec2 k = kind > 1.5 && kind < 2.5 ? vec2(1., .055) : vec2(1.); vec3 X = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), Y = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  if (kind > 2.5) { X = vec3(1., 0., 0.); Y = vec3(0., 0., -1.); }
  vec3 W = P + (X*position.x*k.x + Y*position.y*k.y)*sz; if (kind < 2.5) W += normalize(cameraPosition - P)*min(a3.w, dist*.4); vU = position.xy; vC = vec4(uPal[int(a2.z - kind*16. + .5)]*a2.w*env*smoothstep(mix(2., 5., uClr), mix(11., 24., uClr), dist), 1.); vI = vec3(kind, a0.w, t);
  if (max(vC.r, max(vC.g, vC.b)) < .003) DEAD
  PROJECT(W)
  #include <fog_vertex>
}`,
      fs: /* glsl */`
varying vec2 vU; varying vec4 vC; varying vec3 vI;
void main(){
  float r = length(vU), e = max(0., 1. - r), a; if (vI.x < .5) a = e*e*e*(.45 + .55*e) + 1.6*exp(-r*r*26.);
  else if (vI.x < 1.5) { float g = atan(vU.y, vU.x) + sin(vI.z*.6)*.06; a = e*e*exp(-abs(sin(g*2.))*r*30.) + .6*pow(max(0., 1. - r*1.6), 2.)*exp(-abs(cos(g*2.))*r*38.) + .16*e*e*e*pow(abs(sin(g*9. + vI.y + vI.z*.4)), 10.) + 1.1*exp(-r*r*60.); }
  else if (vI.x > 2.5) a = e*e*(.6 + .4*e);
  else { float x = abs(vU.x), y = abs(vU.y); a = (1. - x)*(1. - x)*(exp(-y*y*70.) + .10*(1. - y)*(1. - y)*(1. - y)) + 1.2*exp(-x*x*90.)*(1. - y); }
  vec3 c = vC.rgb*a*(1. - fogK()*.5); gl_FragColor = vec4(c, min(.75, max(c.r, c.g)*(vI.x > 2.5 ? .85 : .22)));
}` }), ring(cap, 16), [4, 4, 4, 4], { order: 7 });
  }
  // grow: end size multiple, attack: seconds to full, fall: fade exponent, lift: metres towards the camera (so walls do not cut it)
  add(x, y, z, birth, vx, vy, vz, drag, size, life, kind, col, power, grow = 1.4, attack = .02, fall = 2, lift = 0) {
    const d = this.ring.data, o = this.ring.next(birth + life);
    d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = this.ring.stamp(birth); d[o + 4] = vx; d[o + 5] = vy; d[o + 6] = vz; d[o + 7] = drag; d[o + 8] = size; d[o + 9] = life; d[o + 10] = kind * 16 + col; d[o + 11] = power; d[o + 12] = grow; d[o + 13] = attack; d[o + 14] = fall; d[o + 15] = lift;
  }
}

// ------------------------------------------------------------------------------------------------ ring of light rolling across the snow
export class Rings extends Sys {
  constructor(parent, shared, cap) {
    super(parent, grid(88, 4), makeMat(shared, { ...OVER,
      vs: /* glsl */`
attribute vec4 a0, a1; varying vec3 vU; varying vec4 vC;
void main(){
  float t = ageOf(a0.w), life = a1.z; if (t < 0. || t > life) DEAD
  float q = t/life, an = position.x*6.28319;
  if (a1.y < 0.) { float r = a1.x*position.y*(.45 + .55*eout(t, 7.)); vec3 W = a0.xyz + vec3(cos(an)*r, .12 + a1.x*.0065, sin(an)*r); vU = vec3(position.y, position.x, -1.); vC = vec4(uPal[int(a1.w + .5)], -a1.y*smoothstep(0., .05, t)*pow(max(0., 1. - q), 1.4)*(.92 + .08*sin(uTime*31.))); PROJECT(W)
  #include <fog_vertex>
  return; }
  float front = a1.x*(1. - pow(max(0., 1. - q), 2.6)), tail = min(front, a1.x*(.16 + .34*q)), r = mix(front - tail, front + a1.x*.05, position.y);
  vec3 W = a0.xyz + vec3(cos(an)*r, .22, sin(an)*r); float dist = distance(cameraPosition, W); vU = vec3((r - front)/max(tail, 1e-3), position.x, q); /* just born: front and tail are both 0 */ vC = vec4(uPal[int(a1.w + .5)], a1.y*pow(max(0., 1. - q), 1.25)*smoothstep(3., 12., dist));
  PROJECT(W)
  #include <fog_vertex>
}`,
      fs: /* glsl */`
varying vec3 vU; varying vec4 vC;
void main(){
  if (vU.z < 0.) { float e = 1. - vU.x*vU.x, s = e*e*vC.a; gl_FragColor = vec4(mix(vec3(.95, .50, .13), vec3(1.5, 1.05, .42), min(s, 1.))*s*(1. - fogK()*.5), min(.92, s*1.15));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    return; }
  float x = vU.x, n = texture(uNoise, vec3(cos(vU.y*6.28319)*1.7, sin(vU.y*6.28319)*1.7, x*.12 + vU.z*.4)).b, n2 = texture(uNoise, vec3(cos(vU.y*6.28319)*5.3, sin(vU.y*6.28319)*5.3, x*.2)).a;
  float edge = exp(-abs(x)*48.), rays = x < 0. ? pow(max(1. + x, 0.), 2.)*(.10 + 1.6*pow(max(n2*1.5 - .35, 0.), 3.)) : 0., s = (edge*(.8 + 1.3*n) + .20*exp(-abs(x)*11.) + rays*.55)*vC.a;
  vec3 c = (vC.rgb*s*2.3 + vec3(2., 1.6, .9)*edge*edge*vC.a)*(1. - fogK()*.5); gl_FragColor = vec4(c, min(.85, s*.95));
}` }), ring(cap, 8), [4, 4], { order: 5 });
  }
  add(x, y, z, birth, radius, power, life, col) { const d = this.ring.data, o = this.ring.next(birth + life); d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = this.ring.stamp(birth); d[o + 4] = radius; d[o + 5] = power; d[o + 6] = life; d[o + 7] = col; }
}

// ------------------------------------------------------------------------------------------------ the glitter bodies: rolling lumps coated in flakes
// kinds: 0 mushroom cap, 1 column, 2 core ball, 3 tree tier, 4 ground surge, 5 tree trunk
export class Blobs extends Sys {
  constructor(parent, shared, cap, nu, nv, low) {
    super(parent, grid(nu, nv), makeMat(shared, { side: THREE.DoubleSide, defines: low ? { LOW: 1 } : {},
      vs: /* glsl */`
attribute vec4 a0, a1, a2; varying vec3 vL, vN, vQ, vV; varying vec4 vI; varying vec4 vS;
float K, R, H, T, SD, L, Rt, Yo; vec3 gQ; float gB;
vec2 prof(float v){
  if (K < .5) return capProf(v, Rt);
  if (K < 1.5) { float top = Yo - Rt*.10, bot = mix(-2.4, H*.72, smoothstep(1.2, 3., T)); return vec2(Rt*(.135 + .30*pow(max(0., 1. - v), 3.2) + .05*sin(v*3.14))*(1. - .55*smoothstep(.75, 1., v))*(1. - .45*smoothstep(.9, 3., T)*v), mix(top, bot, v)); }
  if (K < 2.5) { float a = v*PI; return vec2(sin(a), cos(a)*.95)*Rt; }
  if (K < 3.5) { if (v < .6) { float x = v/.6; return vec2(Rt*mix(.10, 1., pow(max(0., x), .85)), H*pow(max(0., 1. - x), 1.5)); } float a = (v - .6)/.4*PI*.92; return vec2(Rt*(.60 + .40*cos(a)), -Rt*.15*sin(a)); }
  if (K < 4.5) { float a = v*2.*PI + PI, m = R*.10*(1. - exp(-T*5.))*(1. + .7*T); return vec2(Rt - m*1.5*sin(a - 1.57), max(-m*.2, m*.8 + m*cos(a - 1.57))); }
  return vec2(R*(.55 + .5*pow(v, 3.))*eout(T, 5.), H*(1. - v)*eout(T, 4.));
}
vec3 shape(float u, float v){
  vec2 a = prof(v), b = prof(min(v + .012, 1.)), d = b - a; d = v > .985 ? a - prof(v - .012) : d; d /= max(length(d), 1e-4); vec2 n = vec2(-d.y, d.x), c = vec2(cos(u), sin(u)); float r01 = a.x/max(Rt, .01), amp, roll;
  if (K < .5) { roll = .85*eout(T, 2.2) + .20*T; gQ = vec3(c*(.22 + r01)*.40, v*1.35 - roll); amp = Rt; }
  else if (K < 1.5) { roll = 2.4*eout(T, 1.2) + .5*T; gQ = vec3(c*.27, a.y/max(R, .1)*.55 - roll); amp = Rt*.52; }
  else if (K < 2.5) { roll = 1.2*T; gQ = vec3(c*r01*.36, v*.8 - roll); amp = Rt*1.05; }
  else if (K < 3.5) { roll = .55*eout(T, 2.) + .10*T; gQ = vec3(c*(.35 + r01)*.62, v*1.15 - roll); amp = Rt*.40; }
  else if (K < 4.5) { roll = 1.6*eout(T, 2.) + .2*T; gQ = vec3(c*1.1, v*.55 - roll); amp = R*.26; }
  else { roll = 1.5*eout(T, 1.) + .35*T; gQ = vec3(c*.30, a.y/max(R, .1)*.35 - roll); amp = Rt*.40; }
  gQ += vec3(SD*3.1, SD*5.7, SD*2.3); vec4 z = texture(uNoise, gQ); float w = texture(uNoise, vec3(c*.10 + SD, T*.05)).b - .5; gB = z.r*.72 + z.g*.28;
  float ds = amp*(.30*(z.r - .42) + .11*(z.g - .4) + .30*w); vec2 q = a + n*ds; if (K > 2.5 && K < 3.5) { float x = min(v/.6, 1.); q.y -= Rt*.075*x*x*(1. + cos(u*9. + SD*40.)); q.x *= 1. + .06*x*cos(u*9. + SD*40.); }
  if (K < 1.5) q.x = max(q.x, 0.);
  return vec3(c.x*q.x, q.y, c.y*q.x);
}
void main(){
  T = ageOf(a0.w); L = a1.w; if (T < 0. || T > L) DEAD
  K = a1.y; R = a1.x; SD = a1.z; H = a2.z;
  Rt = K < .5 || (K > .5 && K < 1.5) ? capR(R, T) : K < 2.5 ? R*eout(T, 11.)*(1. + .25*T) : K < 3.5 ? R*(1.10*eout(T, 5.) - .10*eout(T, 2.5) + .02*T) : R*(1. - exp(-T*3.4));
  Yo = capY(H, T); if (K > 3.5 && K < 4.5) Rt = R*eout(T, 2.8);
  float u = position.x*6.28319, v = clamp(position.y, .004, .996), e = .02;
  vec3 Pu = shape(u + .06, v), Pv = shape(u, min(v + e, .998)), P = shape(u, v); float b = gB; vec3 q = gQ; float sg = v + e > .998 ? 1. : 1.; vec3 n = cross(Pu - P, Pv - P)*sg; n = length(n) > 1e-7 ? normalize(n) : vec3(0., 1., 0.);
  if (K < .5) P.y += Yo; if (K > 2.5 && K < 3.5) P.y -= a2.w*exp(-T*4.2);
  float up = K < .5 || (K > 2.5 && K < 3.5) ? 1. : clamp(P.y/max(H, .1), 0., 1.); P.xz += a2.xy*up*eout(T, 3.);
  vL = P; vN = n; vQ = q; vec3 W = a0.xyz + P; vV = cameraPosition - W; vS = vec4(b, v, P.y, 0.); vI = vec4(K, SD, T, L);
  PROJECT(W)
  vS.w = -mvPosition.z*2./(projectionMatrix[1][1]*uViewH);
  #include <fog_vertex>
}`,
      fs: /* glsl */`
uniform float uViewH; varying vec3 vL, vN, vQ, vV; varying vec4 vI; varying vec4 vS;
vec3 rampG(float l){ return l < .3 ? mix(vec3(.030, .008, .002), vec3(.42, .145, .014), l/.3) : l < .7 ? mix(vec3(.42, .145, .014), vec3(1.05, .50, .065), (l - .3)/.4) : l < 1.35 ? mix(vec3(1.05, .50, .065), vec3(2.7, 1.50, .30), (l - .7)/.65) : mix(vec3(2.7, 1.50, .30), vec3(6.4, 4.5, 1.9), min((l - 1.35)/1.3, 1.)); }
vec3 rampT(float l){ return l < .3 ? mix(vec3(.001, .014, .007), vec3(.006, .115, .042), l/.3) : l < .7 ? mix(vec3(.006, .115, .042), vec3(.07, .48, .12), (l - .3)/.4) : l < 1.35 ? mix(vec3(.07, .48, .12), vec3(1.7, 1.75, .30), (l - .7)/.65) : mix(vec3(1.7, 1.75, .30), vec3(6., 5.0, 2.1), min((l - 1.35)/1.3, 1.)); }
// one flake per cell of a rotated 3D lattice, cut by the surface. x = inside a flake, yzw = its random numbers
const mat3 LAT = mat3(.36, .48, -.80, -.80, .60, .0, .48, .64, .60);
vec4 flake(vec3 p, float f){ vec3 g = LAT*p*f + f*.37, id = floor(g), h = hash33(id + vI.y*31.); vec3 d = fract(g) - .5 - (h.zxy - .5)*.5; return vec4(step(length(d), .36 + .20*h.y), h); }
void main(){
  float K = vI.x, T = vI.z, L = vI.w, q = T/L, dist = length(vV); vec3 V = vV/dist, N = vN/max(length(vN), 1e-4); bool back = !gl_FrontFacing; if (back) N = -N; float nv = max(dot(N, V), 0.);
  float cell = vS.w*clamp(uViewH*.0062, 4.4, 11.), lv = -log2(max(cell, 1e-6)), l0 = floor(lv), fq = lv - l0; vec4 a = flake(vL, exp2(l0)), b = flake(vL, exp2(l0 + 1.)), fk = a.x > .5 && a.w > fq ? a : b;
#ifdef LOW
  float det = vS.x;
#else
  if (fk.x < .5) { vec4 e = flake(vL, exp2(l0 + 2.)); if (e.w < fq + .35) fk = e; }
  float det = vS.x*.68 + texture(uNoise, vQ*2.6 + vec3(0., 0., T*.05)).g*.32;
#endif
  // how much of the coat is left: silhouettes, the area around the camera and old age all break up into loose flakes
  float n = texture(uNoise, vQ*.8 + .37).b, d0 = K < 1.5 ? .34 : K < 2.5 ? .22 : K < 3.5 ? .74 : .30, dis = smoothstep(d0, .97, q)*1.25, keep = smoothstep(.02, K < 1.5 ? .60 : .42, nv)*smoothstep(mix(5., 10., uClr), mix(17., 34., uClr), dist)*(1. - smoothstep(n - .28, n + .14, dis)); if (K > .5 && K < 1.5) keep *= .80 - .25*smoothstep(.2, 1.4, T);
  if (fk.x < .5) { if (keep < .72) discard; } else if (fk.z > keep*1.06) discard;
  float tree = step(2.5, K)*step(K, 3.5), heat = tree > .5 ? .30 + 1.3*exp(-T*2.) : .34 + 1.25*exp(-T*1.25), crease = 1. - smoothstep(.12, .62, det), under = smoothstep(.15, -.75, N.y);
  float l = .17 + .30*det + heat*(.80*crease*crease + .82*under + .22*max(-N.y, 0.)) + .10*(1. - nv) + 2.0*exp(-T*8.); if (K > .5 && K < 1.5) l += heat*(.30 + .45*smoothstep(.45, .0, vS.y)); if (K > 1.5 && K < 2.5) l += .9*exp(-T*3.); if (K > 3.5 && K < 4.5) l = l*.6 + .1; if (back) l = .55 + .5*heat;
  float rim = tree*smoothstep(.40, .585, vS.y)*(1. - smoothstep(.62, .74, vS.y)); if (tree > .5) l = mix(.10, .40, smoothstep(.02, .42, vS.y)) + .30*(det - .35) + heat*(.42*crease*crease*smoothstep(.1, .5, vS.y) + 1.1*under) + 1.6*exp(-T*7.) + .26*rim;
  l *= fk.x > .5 ? .42 + 1.35*fk.y*fk.y + .25*fk.w : .34; vec3 c = tree > .5 ? rampT(l) : rampG(l);
  if (tree > .5 && fk.w > .90 - .34*rim) c = rampG(l*1.25);
  if (fk.w > (tree > .5 ? .965 : .90) && fk.x > .5) c = uPal[int(fk.y*7.99)]*(.35 + l)*1.25;
  float rosy = tree > .5 ? 0. : smoothstep(.34, .80, q); c = mix(c, c.r*vec3(.86, .34, .33), rosy*.55)*(1. - .35*rosy);
  c += vec3(.10, .15, .30)*max(dot(N, uMoon), 0.)*(1. - nv)*.9; // cool moon rim
  float s = sin(uTime*(4. + 9.*fk.z) + fk.y*60.); if (fk.x > .5 && s > .93 - .05*heat) c += (c*.8 + vec3(1.0, .78, .42))*(tree > .5 ? 1.1 : 4.5)*fk.w;
  gl_FragColor = vec4(mix(c, fogC(), fogK()*.55), 1.);
}` }), ring(cap, 12), [4, 4, 4], { order: 1 });
  }
  add(x, y, z, birth, R, kind, life, H = 0, lx = 0, lz = 0, drop = 0) { const d = this.ring.data, o = this.ring.next(birth + life); d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = this.ring.stamp(birth); d[o + 4] = R; d[o + 5] = kind; d[o + 6] = rnd(); d[o + 7] = life; d[o + 8] = lx; d[o + 9] = lz; d[o + 10] = H; d[o + 11] = drop; }
}

// ------------------------------------------------------------------------------------------------ glass ornaments and the tree star (real geometry)
export class Solids extends Sys {
  constructor(parent, shared, cap, geo, star) {
    const g = instanced([], null); g.setAttribute('position', geo.getAttribute('position')); g.setAttribute('normal', geo.getAttribute('normal')); if (geo.index) g.setIndex(geo.index);
    super(parent, g, makeMat(shared, { defines: star ? { STAR: 1 } : {}, side: star ? THREE.DoubleSide : THREE.FrontSide,
      vs: /* glsl */`
attribute vec4 a0, a1; varying vec3 vN, vV, vC; varying vec3 vI;
void main(){
  float t = ageOf(a0.w), life = a1.w; if (t < 0. || t > life) DEAD
  float e = 1. - exp(-t*7.)*cos(t*17.), out_ = 1. - smoothstep(life - .7, life, t), an = t*.9 + a1.z*6.; mat3 M = mat3(cos(an), 0., -sin(an), 0., 1., 0., sin(an), 0., cos(an));
  vec3 P = M*position*a1.x*e*out_, W = a0.xyz + P; vN = M*normal; vV = cameraPosition - W; vC = uPal[int(a1.y + .5)]; vI = vec3(t, a1.z, position.y);
  PROJECT(W)
  #include <fog_vertex>
}`,
      fs: /* glsl */`
varying vec3 vN, vV, vC; varying vec3 vI;
void main(){
  vec3 N = normalize(vN), V = normalize(vV), R = reflect(-V, N); if (dot(N, V) < 0.) N = -N; float nv = max(dot(N, V), 0.), fz = pow(max(0., 1. - nv), 3.); vec3 c;
#ifdef STAR
  c = mix(vec3(5., 2.7, .55), vec3(11., 8.6, 4.4), pow(max(dot(N, normalize(vec3(.3, .7, .65))), 0.), 1.5))*(.8 + .25*sin(vI.x*9.)) + vec3(14., 12., 8.)*exp(-vI.x*3.);
#else
  float band = smoothstep(.10, .06, abs(vI.z)) ; vec3 alb = mix(vC, vec3(1., .75, .3), band*.8);
  c = alb*(.25 + .55*max(dot(N, uMoon), 0.) + .5*smoothstep(-.2, -.9, R.y)) + alb*vec3(1.6, 1.1, .5)*(.5 + .5*sin(R.x*7. + R.y*5. + vI.y*9.))*.5 + fz*vec3(.9, 1., 1.3) + vec3(9.)*pow(max(dot(R, uMoon), 0.), 90.) + vec3(6., 4.4, 2.)*pow(max(dot(R, vec3(.55, .2, .81)), 0.), 60.) + vC*4.*exp(-vI.x*5.);
#endif
  gl_FragColor = vec4(mix(c, fogC(), fogK()*.5), 1.);
}` }), ring(cap, 8), [4, 4], { order: 0 });
  }
  add(x, y, z, birth, r, col, life) { const d = this.ring.data, o = this.ring.next(birth + life); d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = this.ring.stamp(birth); d[o + 4] = r; d[o + 5] = col; d[o + 6] = rnd(); d[o + 7] = life; }
}
export function starGeometry() { // chunky five-point star with a raised middle, radius 1
  const P = []; for (let i = 0; i < 10; i++) { const a = Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? .46 : 1; P.push([Math.cos(a) * r, Math.sin(a) * r, 0]); }
  const v = []; for (let i = 0; i < 10; i++) { const a = P[i], b = P[(i + 1) % 10]; v.push(0, 0, .34, ...a, ...b, 0, 0, -.34, ...b, ...a); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.computeVertexNormals(); return g;
}

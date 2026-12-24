// What floats in the flight path: reindeer ornaments and milk-and-cookies on a tiny parachute.
// Also owns the two shared draw calls powers.js borrows: `quads` (halos, light beams, ground rings, icons) and `shards` (glass, glitter, crumbs, hearts).
// Everything is pooled. Draw calls: ornaments 1, milk 1, quads 1, shards 1. Nothing is allocated per frame.
//   const P = createPickups(ctx); P.begin(); P.update(dt); ...others push quads...; P.end();
import * as THREE from 'three';
import '../core/bend.js';

const TAU = Math.PI * 2, clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
const backOut = (x, s = 1.9) => { x = clamp(x) - 1; return x * x * ((s + 1) * x + s) + 1; };

// glass = body colour (linear), glow = halo / beam / glitter colour (HDR), cell = emblem in the atlas
export const LOOK = {
  blitzen: { cell: 0, glass: [.20, .05, .62], deep: [.03, .01, .16], glow: [1.0, .82, .25], css: '#ffd23f', label: 'BLITZEN' },
  cupid: { cell: 1, glass: [.78, .05, .20], deep: [.18, .00, .06], glow: [1.0, .30, .52], css: '#ff5a8a', label: 'CUPID' },
  comet: { cell: 2, glass: [.03, .22, .62], deep: [.00, .03, .17], glow: [.38, .72, 1.0], css: '#5cb8ff', label: 'COMET' },
  dasher: { cell: 3, glass: [.80, .16, .02], deep: [.20, .02, .00], glow: [1.0, .48, .10], css: '#ff8a1f', label: 'DASHER' },
  vixen: { cell: 4, glass: [.01, .38, .22], deep: [.00, .08, .06], glow: [.25, 1.0, .55], css: '#3df08a', label: 'VIXEN' },
  donner: { cell: 5, glass: [.10, .16, .30], deep: [.01, .02, .07], glow: [.62, .78, 1.0], css: '#a8c8ff', label: 'DONNER' },
  dancer: { cell: 6, glass: [.62, .10, .60], deep: [.10, .01, .14], glow: [1.0, .35, .95], css: '#ff62e0', label: 'DANCER & PRANCER', disco: 1 },
  milk: { cell: 7, glow: [1.0, .80, .50], css: '#ffe2b0', label: 'MILK AND COOKIES' },
};
export const CELL = { gift: 8, coal: 9, rays: 10, ring: 11, heart: 12, soft: 13, spark: 14, spot: 15 };

/* ------------------------------------------------------------------ painted atlas, 4 x 4 cells */
function paintAtlas(S) {
  const cv = document.createElement('canvas'); cv.width = cv.height = S * 4; const x = cv.getContext('2d'); const u = S / 256; let sd = 11; const R = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
  const cell = (i, f) => { x.save(); x.beginPath(); x.rect((i % 4) * S, (i >> 2) * S, S, S); x.clip(); x.translate((i % 4) * S + S / 2, (i >> 2) * S + S / 2); x.scale(u, u); x.lineJoin = x.lineCap = 'round'; f(); x.restore(); };
  const poly = (pts) => { const p = new Path2D(); pts.forEach(([a, b], i) => i ? p.lineTo(a, b) : p.moveTo(a, b)); p.closePath(); return p; };
  // hand-painted fill: dark border, warm top to cool bottom, brush dabs, a highlight swoosh
  const paint = (path, top, bot, edge, { w = 20, dabs = 34, y0 = -100, y1 = 100, hi = .5 } = {}) => {
    x.strokeStyle = edge; x.lineWidth = w; x.stroke(path); const g = x.createLinearGradient(0, y0, 0, y1); g.addColorStop(0, top); g.addColorStop(1, bot); x.fillStyle = g; x.fill(path); x.save(); x.clip(path);
    for (let i = 0; i < dabs; i++) { x.globalAlpha = .05 + R() * .10; x.strokeStyle = R() < .5 ? '#fff' : bot; x.lineWidth = 5 + R() * 12; const a = (R() - .5) * 200, b = (R() - .5) * 200, l = 20 + R() * 40; x.beginPath(); x.moveTo(a - l, b + l * .5); x.quadraticCurveTo(a, b - 6, a + l, b - l * .5); x.stroke(); }
    x.globalAlpha = hi; x.fillStyle = '#fff'; x.beginPath(); x.ellipse(-46, y0 * .62, 60, 20, -.5, 0, TAU); x.fill(); x.restore(); x.globalAlpha = 1;
  };
  const heart = (s, cx = 0, cy = 0) => { const p = new Path2D(), m = new DOMMatrix([s, 0, 0, s, cx, cy]), q = new Path2D('M0 86C-34 58 -98 22 -98 -30C-98 -70 -68 -90 -44 -90C-20 -90 -4 -74 0 -56C4 -74 20 -90 44 -90C68 -90 98 -70 98 -30C98 22 34 58 0 86Z'); p.addPath(q, m); return p; };
  const star = (n, r0, r1, rot = 0, cx = 0, cy = 0) => { const a = []; for (let i = 0; i < n * 2; i++) { const t = rot + i / (n * 2) * TAU - Math.PI / 2, r = i % 2 ? r1 : r0; a.push([cx + Math.cos(t) * r, cy + Math.sin(t) * r]); } return poly(a); };
  // 0 Blitzen: a bolt
  cell(0, () => paint(poly([[34, -104], [-62, 14], [-12, 14], [-40, 106], [66, -28], [14, -28], [58, -104]]), '#fffbd0', '#ffb400', '#5a2600', { w: 22 }));
  // 1 Cupid: heart and arrow
  cell(1, () => { x.strokeStyle = '#4a0014'; x.lineWidth = 26; x.beginPath(); x.moveTo(-104, 58); x.lineTo(104, -58); x.stroke(); x.strokeStyle = '#ffd76a'; x.lineWidth = 11; x.stroke(); paint(heart(.86, 0, 8), '#fff0f4', '#ff5f94', '#4a0014', { w: 20 }); x.strokeStyle = '#4a0014'; x.lineWidth = 24; x.beginPath(); x.moveTo(52, -29); x.lineTo(100, -56); x.stroke(); x.strokeStyle = '#ffd76a'; x.lineWidth = 11; x.stroke(); paint(poly([[116, -66], [74, -74], [94, -30]]), '#fff3c0', '#ffbe3a', '#4a0014', { w: 12, dabs: 4, hi: 0 });
    x.strokeStyle = '#ffd76a'; x.lineWidth = 9; for (const d of [0, 14, 28]) { x.beginPath(); x.moveTo(-108 + d, 60 - d * .55); x.lineTo(-116 + d, 40 - d * .55); x.moveTo(-108 + d, 60 - d * .55); x.lineTo(-92 + d, 74 - d * .55); x.stroke(); } });
  // 2 Comet: a star that is late for something
  cell(2, () => { const tail = (o, w, c) => { x.fillStyle = c; x.beginPath(); x.moveTo(-34 + o * .6, 26 + o * .6); x.quadraticCurveTo(20 + o * 1.4, -20 + o * .5, 112, -96 + o * 1.5); x.quadraticCurveTo(40 + o, 0 + o, -10 + o * .6 + w * .3, 50 + o * .4 + w * .3); x.closePath(); x.fill(); }; x.shadowColor = '#00103a'; x.shadowBlur = 16 * u; tail(-26, 10, '#ff9a2a'); tail(26, 10, '#ff9a2a'); tail(-12, 12, '#ffcf5a'); tail(12, 12, '#ffcf5a'); tail(0, 12, '#fff3c2'); x.shadowBlur = 0; paint(star(5, 74, 36, -.35, -32, 32), '#fffef0', '#ffd23f', '#04163e', { w: 18, y0: -46, y1: 110 }); });
  // 3 Dasher: boost chevrons pointing the way he is going
  cell(3, () => { [[62, '#ff9b2a', '#d8232a'], [10, '#ffd36b', '#ff7a18'], [-42, '#fffdf0', '#ffc23a']].forEach(([y, a, b]) => paint(poly([[0, y - 58], [92, y + 22], [92, y + 58], [0, y - 14], [-92, y + 58], [-92, y + 22]]), a, b, '#3a0a00', { w: 14, y0: y - 60, y1: y + 60, dabs: 12, hi: 0 })); });
  // 4 Vixen: an eye that has read the list
  cell(4, () => { x.strokeStyle = '#00281c'; x.lineWidth = 26; for (const p of [0, 1]) { for (const [a, b, c, d] of [[-74, -30, -104, -68], [-40, -56, -56, -100], [0, -66, 0, -112], [40, -56, 56, -100], [74, -30, 104, -68]]) { x.beginPath(); x.moveTo(a, b); x.quadraticCurveTo((a + c) / 2 + 4, (b + d) / 2, c, d); x.stroke(); } x.strokeStyle = '#eafff2'; x.lineWidth = 11; }
    const e = new Path2D('M-108 14C-70 -52 -30 -68 0 -68C30 -68 70 -52 108 14C70 66 30 80 0 80C-30 80 -70 66 -108 14Z'); paint(e, '#ffffff', '#bfe8d6', '#00281c', { w: 20, y0: -60, y1: 80, dabs: 10, hi: 0 }); const g = x.createRadialGradient(-10, -4, 4, 0, 8, 56); g.addColorStop(0, '#b6ff9a'); g.addColorStop(.6, '#12b45e'); g.addColorStop(1, '#045030'); x.fillStyle = g; x.beginPath(); x.arc(0, 6, 56, 0, TAU); x.fill();
    x.strokeStyle = '#00281c'; x.lineWidth = 30; x.beginPath(); x.moveTo(-28, 8); x.lineTo(-7, 30); x.lineTo(32, -22); x.stroke(); x.strokeStyle = '#ffffff'; x.lineWidth = 17; x.stroke(); });
  // 5 Donner: a hoof coming down
  cell(5, () => { x.lineCap = 'butt'; for (const [r, w] of [[70, 13], [98, 11]]) for (const s of [0, 1]) { x.strokeStyle = '#0a1430'; x.lineWidth = w + 12; x.beginPath(); x.arc(0, 12, r, s ? -.75 : Math.PI - .62, s ? .62 : Math.PI + .75); x.stroke(); x.strokeStyle = r < 80 ? '#ffd36b' : '#ff9a2a'; x.lineWidth = w; x.stroke(); }
    for (const s of [-1, 1]) { const p = new Path2D(`M${6 * s} -84C${40 * s} -80 ${60 * s} -20 ${52 * s} 40C${46 * s} 82 ${12 * s} 84 ${7 * s} 66C${2 * s} 30 ${4 * s} -40 ${6 * s} -84Z`); paint(p, '#ffffff', '#9fc0ff', '#0a1430', { w: 14, dabs: 14, hi: .2 }); } });
  // 6 Dancer & Prancer: two notes
  cell(6, () => { const p = new Path2D(); p.moveTo(-50, -70); p.lineTo(82, -100); p.lineTo(82, -60); p.lineTo(-50, -30); p.closePath(); p.rect(-58, -72, 18, 136); p.rect(70, -94, 18, 136); const h = (cx, cy) => { const e = new Path2D(); e.ellipse(cx, cy, 36, 27, -.35, 0, TAU); p.addPath(e); }; h(-70, 66); h(58, 44); paint(p, '#ffffff', '#ff8af0', '#3a0040', { w: 20 }); });
  // 7 cookie (milk marker)
  cell(7, () => { const e = new Path2D(); e.arc(0, 0, 84, 0, TAU); paint(e, '#f0b468', '#a85a22', '#3a1804', { w: 16 }); x.fillStyle = '#3a1a0a'; for (const [a, b, r] of [[-34, -30, 15], [26, -42, 13], [44, 14, 16], [-8, 8, 14], [-46, 32, 12], [10, 50, 15]]) { x.beginPath(); x.arc(a, b, r, 0, TAU); x.fill(); } });
  // 8 gift, 9 coal: what to throw
  cell(8, () => { const b = new Path2D(); b.rect(-74, -26, 148, 112); paint(b, '#ff5a4a', '#c00f22', '#fff6e0', { w: 26, y0: -30, y1: 90, dabs: 20, hi: .15 }); const l = new Path2D(); l.rect(-86, -50, 172, 38); paint(l, '#ff7a62', '#d8232a', '#fff6e0', { w: 18, y0: -50, y1: -10, dabs: 8, hi: 0 }); x.fillStyle = '#ffd36b'; x.fillRect(-15, -50, 30, 136); x.fillStyle = '#ffb02e'; x.fillRect(6, -50, 9, 136);
    for (const s of [-1, 1]) { const p = new Path2D(`M0 -50C${20 * s} -110 ${86 * s} -112 ${80 * s} -76C${76 * s} -50 ${30 * s} -46 0 -50Z`); paint(p, '#fff0b0', '#ffb02e', '#fff6e0', { w: 14, y0: -110, y1: -50, dabs: 6, hi: 0 }); x.fillStyle = '#c67a10'; x.beginPath(); x.ellipse(44 * s, -76, 16, 8, -.3 * s, 0, TAU); x.fill(); } });
  cell(9, () => { const p = poly([[-70, 54], [-88, 4], [-58, -48], [-14, -78], [38, -70], [80, -26], [88, 28], [54, 72], [-14, 82]]); paint(p, '#5c6076', '#0d0d16', '#ff8a3a', { w: 22, dabs: 10, hi: 0 }); x.fillStyle = 'rgba(190,205,255,.55)'; x.fill(poly([[-58, -44], [-14, -74], [0, -34], [-34, -10]])); x.fillStyle = 'rgba(120,130,170,.5)'; x.fill(poly([[-12, -74], [38, -66], [30, -30], [2, -34]])); x.strokeStyle = '#ff7a1a'; x.lineWidth = 9; x.beginPath(); x.moveTo(-60, 30); x.lineTo(-26, 12); x.lineTo(-2, 34); x.lineTo(28, 10); x.lineTo(70, 24); x.moveTo(-2, 34); x.lineTo(4, 70); x.stroke(); x.strokeStyle = '#ffe08a'; x.lineWidth = 3; x.stroke(); });
  const rad = (st, r = 126) => { const g = x.createRadialGradient(0, 0, 0, 0, 0, r); st.forEach(([p, a]) => g.addColorStop(p, `rgba(255,255,255,${a})`)); x.fillStyle = g; x.fillRect(-128, -128, 256, 256); };
  cell(10, () => { rad([[0, .75], [.3, .34], [.6, .10], [1, 0]]); x.globalCompositeOperation = 'lighter'; for (let i = 0; i < 18; i++) { const a = i / 18 * TAU + R() * .2, l = 84 + R() * 38, w = .05 + R() * .05; const g = x.createRadialGradient(0, 0, 10, 0, 0, l); g.addColorStop(0, 'rgba(255,255,255,.34)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.beginPath(); x.moveTo(0, 0); x.lineTo(Math.cos(a - w) * l, Math.sin(a - w) * l); x.lineTo(Math.cos(a + w) * l, Math.sin(a + w) * l); x.fill(); } });
  cell(11, () => { rad([[0, .30], [.45, .10], [.75, 0]]); x.strokeStyle = '#fff'; x.lineWidth = 9; x.globalAlpha = .95; x.beginPath(); x.arc(0, 0, 104, 0, TAU); x.stroke(); x.lineWidth = 4; x.globalAlpha = .6; x.beginPath(); x.arc(0, 0, 86, 0, TAU); x.stroke(); x.globalAlpha = .85; x.lineWidth = 7; for (let i = 0; i < 6; i++) { x.save(); x.rotate(i / 6 * TAU); x.beginPath(); x.moveTo(0, 0); x.lineTo(0, -72); x.moveTo(0, -40); x.lineTo(-18, -58); x.moveTo(0, -40); x.lineTo(18, -58); x.stroke(); x.restore(); } });
  cell(12, () => { x.fillStyle = '#fff'; x.shadowColor = '#fff'; x.shadowBlur = 14 * u; x.fill(heart(.95, 0, 4)); });
  cell(13, () => rad([[0, 1], [.12, .8], [.35, .32], [.65, .08], [1, 0]]));
  cell(14, () => { rad([[0, .9], [.10, .4], [.3, .06], [1, 0]]); x.fillStyle = '#fff'; x.fill(star(4, 116, 9)); });
  cell(15, () => rad([[0, .9], [.55, .7], [.8, .28], [1, 0]]));
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; return t;
}

/* ------------------------------------------------------------------ geometry helper: many primitives -> one painted mesh */
export class Build {
  constructor() { this.p = []; this.n = []; this.c = []; this.k = []; this.i = []; }
  add(g, { m = null, color = [1, 1, 1], part = 0, paint = null } = {}) {
    if (m) g.applyMatrix4(m); const P = g.attributes.position, N = g.attributes.normal, b = this.p.length / 3; for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), z = P.getZ(i), nx = N.getX(i), ny = N.getY(i), nz = N.getZ(i); this.p.push(x, y, z); this.n.push(nx, ny, nz); const c = paint ? paint(x, y, z, nx, ny, nz) : color; this.c.push(c[0], c[1], c[2]); this.k.push(part); }
    if (g.index) for (let i = 0; i < g.index.count; i++) this.i.push(b + g.index.getX(i)); else for (let i = 0; i < P.count; i++) this.i.push(b + i); g.dispose(); return this;
  }
  done() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setAttribute('aPart', new THREE.Float32BufferAttribute(this.k, 1)); g.setIndex(this.i); return g; }
}
export const mat4 = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
// a tube that tapers from r0 to r1
function horn(pts, r0, r1, seg = 8, sides = 7) {
  const c = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), g = new THREE.TubeGeometry(c, seg, 1, sides, false), P = g.attributes.position, q = new THREE.Vector3(); for (let i = 0; i <= seg; i++) { c.getPointAt(i / seg, q); const r = lerp(r0, r1, Math.pow(i / seg, .8)); for (let j = 0; j <= sides; j++) { const k = i * (sides + 1) + j; P.setXYZ(k, q.x + (P.getX(k) - q.x) * r, q.y + (P.getY(k) - q.y) * r, q.z + (P.getZ(k) - q.z) * r); } }
  return g;
}

/* ------------------------------------------------------------------ */
const PREMUL = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor };
export function fxMaterial(uniforms, vertexShader, fragmentShader, extra = {}) {
  const u = THREE.UniformsUtils.clone(THREE.UniformsLib.fog); Object.assign(u, uniforms);
  return new THREE.ShaderMaterial({ uniforms: u, fog: true, vertexShader: '#include <common>\n#include <bend_pars>\n#include <fog_pars_vertex>\n' + vertexShader, fragmentShader: `#include <common>\n#include <fog_pars_fragment>
float fogK(){\n#ifdef USE_FOG\n#ifdef FOG_EXP2\n return 1. - exp(-fogDensity*fogDensity*vFogDepth*vFogDepth);\n#else\n return smoothstep(fogNear, fogFar, vFogDepth);\n#endif\n#else\n return 0.;\n#endif\n}
vec3 fogC(){\n#ifdef USE_FOG\n return fogColor;\n#else\n return vec3(0.);\n#endif\n}\n` + fragmentShader.trim().replace(/\}\s*$/, '') + '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}', ...extra });
}
export { PREMUL };

export function createPickups(ctx) {
  const { scene } = ctx, q0 = (ctx.quality ?? 1) <= 0, uTime = { value: 0 }, atlas = { value: paintAtlas(q0 ? 192 : 256) }; const bigSphere = new THREE.Sphere(new THREE.Vector3(), Infinity);
  const dyn = (n, s) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * s), s); a.setUsage(THREE.DynamicDrawUsage); return a; };

  /* ---------- quads: everything flat and glowing, written from scratch every frame */
  const QN = 160, qb = new THREE.InstancedInterleavedBuffer(new Float32Array(QN * 16), 16, 1); qb.setUsage(THREE.DynamicDrawUsage); const Q = qb.array; let qn = 0; const qRange = { start: 0, count: 0 };
  const qg = new THREE.InstancedBufferGeometry(); qg.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); qg.setIndex([0, 1, 2, 0, 2, 3]); 'ABCD'.split('').forEach((k, i) => qg.setAttribute('i' + k, new THREE.InterleavedBufferAttribute(qb, 4, i * 4))); qg.boundingSphere = bigSphere;
  // kind: 0 sprite, 1 upright beam, 2 flat on the ground, 3 beam from P to iD.yzw
  const qm = new THREE.Mesh(qg, fxMaterial({ uAtlas: atlas, uTime }, /* glsl */`
attribute vec4 iA, iB, iC, iD; varying vec2 vQ; varying vec4 vC; varying vec3 vK;
void main(){
  vec2 q = position.xy; float kind = iB.z; vec3 P = iA.xyz, wp; float c = cos(iA.w), s = sin(iA.w); vec2 r = vec2(q.x*c - q.y*s, q.x*s + q.y*c); vec4 mvPosition;
  if (kind < .5) { mvPosition = viewMatrix * vec4(bendWorld(P), 1.); mvPosition.xy += r*min(iB.xy, vec2(-mvPosition.z*.7)); }
  else {
    if (kind < 1.5) { vec2 t = cameraPosition.xz - P.xz; vec2 d = vec2(t.y, -t.x)/max(length(t), 1e-3); wp = P + vec3(d.x, 0., d.y)*q.x*iB.x; wp.y += (q.y*.5+.5)*iB.y; }
    else if (kind < 2.5) wp = P + vec3(r.x*iB.x, 0., r.y*iB.y);
    else { vec3 E = iD.yzw, m = mix(P, E, q.y*.5+.5), side = cross(E - P, cameraPosition - m); side /= max(length(side), 1e-4); wp = m + side*q.x*mix(iB.x, iB.y, q.y*.5+.5); }
    mvPosition = viewMatrix * vec4(bendWorld(wp), 1.);
  }
  gl_Position = projectionMatrix * mvPosition; vQ = q; vC = iC; vK = vec3(kind, iB.w, iD.x);
  #include <fog_vertex>
}`, /* glsl */`
uniform sampler2D uAtlas; uniform float uTime; varying vec2 vQ; varying vec4 vC; varying vec3 vK;
void main(){
  vec4 t; bool beam = vK.x > .5 && vK.x < 1.5 || vK.x > 2.5;
  if (beam) { float v = vQ.y*.5+.5, w = vQ.x; float a = exp(-w*w*5.5)*.55 + exp(-w*w*70.)*.55; a *= vK.x > 2.5 ? (1.-v*.72)*smoothstep(0., .03, v)*(1.-smoothstep(.8, 1., v)) : pow(max(0.,1.-v), 1.5)*(.72+.28*sin(v*26.-uTime*7.+w*3.)); a *= 1. - smoothstep(.7, 1., abs(w)); t = vec4(1., 1., 1., a); }
  else { float k = floor(vK.y + .5); vec2 c = vec2(mod(k, 4.), 3. - floor(k/4. + .001)); t = texture2D(uAtlas, (c + vQ*.496 + .5)/4.); }
  float f = fogK(), a = t.a*vK.z; if (a < .002) discard; gl_FragColor = vec4(mix(t.rgb*vC.rgb, fogC(), f*(1.-vC.a))*a*(1.-f*vC.a*.85), a*(1.-vC.a));
}`, PREMUL)); qm.frustumCulled = false; qm.renderOrder = 6; qm.visible = false; scene.add(qm);
  function put(kind, x, y, z, rot, sx, sy, cell, c, g, a, add, ex, ey, ez) { if (qn >= QN) return; const o = qn++ * 16; Q[o] = x; Q[o + 1] = y; Q[o + 2] = z; Q[o + 3] = rot; Q[o + 4] = sx; Q[o + 5] = sy; Q[o + 6] = kind; Q[o + 7] = cell; Q[o + 8] = c[0] * g; Q[o + 9] = c[1] * g; Q[o + 10] = c[2] * g; Q[o + 11] = add; Q[o + 12] = a; Q[o + 13] = ex; Q[o + 14] = ey; Q[o + 15] = ez; }
  const quads = {
    sprite: (x, y, z, size, cell, col, gain = 1, a = 1, add = 1, rot = 0) => put(0, x, y, z, rot, size, size, cell, col, gain, a, add, 0, 0, 0),
    beam: (x, y, z, w, h, col, gain = 1, a = 1) => put(1, x, y, z, 0, w, h, 13, col, gain, a, 1, 0, 0, 0),
    flat: (x, y, z, sx, sz, cell, col, gain = 1, a = 1, add = 1, rot = 0) => put(2, x, y, z, rot, sx, sz, cell, col, gain, a, add, 0, 0, 0),
    ray: (x, y, z, ex, ey, ez, w0, w1, col, gain = 1, a = 1) => put(3, x, y, z, 0, w0, w1, 13, col, gain, a, 1, ex, ey, ez),
  };

  /* ---------- shards: closed-form particles. type 0 glitter, 1 glass, 2 crumb, 3 heart, 4 confetti */
  const SN = q0 ? 700 : 1500, sb = new THREE.InstancedInterleavedBuffer(new Float32Array(SN * 16), 16, 1); sb.setUsage(THREE.DynamicDrawUsage); const SA = sb.array; for (let i = 0; i < SN; i++) SA[i * 16 + 3] = -1e6; let sh = 0, sFrom = 0, sNew = 0, sDead = -1; const sR = [{ start: 0, count: 0 }, { start: 0, count: 0 }];
  const sg = new THREE.InstancedBufferGeometry(); sg.setAttribute('position', qg.attributes.position); sg.setIndex(qg.index); 'ABCD'.split('').forEach((k, i) => sg.setAttribute('i' + k, new THREE.InterleavedBufferAttribute(sb, 4, i * 4))); sg.boundingSphere = bigSphere; sg.instanceCount = SN;
  const sm = new THREE.Mesh(sg, fxMaterial({ uAtlas: atlas, uTime }, /* glsl */`
attribute vec4 iA, iB, iC, iD; uniform float uTime; varying vec2 vQ; varying vec3 vCol; varying vec3 vK;
mat3 rot(vec3 a, float g){ float c = cos(g), s = sin(g), o = 1. - c; return mat3(o*a.x*a.x+c, o*a.x*a.y+a.z*s, o*a.z*a.x-a.y*s, o*a.x*a.y-a.z*s, o*a.y*a.y+c, o*a.y*a.z+a.x*s, o*a.z*a.x+a.y*s, o*a.y*a.z-a.x*s, o*a.z*a.z+c); }
void main(){
  float t = uTime - iA.w, life = iB.w, u = t/life; if (t < 0. || u >= 1.) { gl_Position = vec4(2., 2., 2., 1.); return; }
  float k = iD.x; vec3 vt = vec3(0., -iD.y/k, 0.); vec3 p = iA.xyz + vt*t + (iB.xyz - vt)*(1. - exp(-k*t))/k; vec2 q = position.xy; float ty = iD.w, sz = iC.w*(1. - smoothstep(.65, 1., u))*smoothstep(0., .04, t); vec4 mvPosition; float lit = 1.;
  vec3 ax = normalize(vec3(sin(iD.z*7.1), cos(iD.z*3.7), sin(iD.z*5.3 + 1.))); float an = t*(3. + abs(iD.z)*1.4) + iD.z*9.;
  if (ty < .5) { mvPosition = viewMatrix * vec4(bendWorld(p), 1.); float tw = pow(abs(sin(an*1.9)), 6.); mvPosition.xy += q*sz*(.55 + tw*1.6); lit = .8 + tw*7.; }
  else if (ty > 2.5 && ty < 3.5) { mvPosition = viewMatrix * vec4(bendWorld(p), 1.); float a = sin(an*.5)*.5; mvPosition.xy += vec2(q.x*cos(a) - q.y*sin(a), q.x*sin(a) + q.y*cos(a))*sz; lit = 1.8; }
  else { mat3 M = rot(ax, an); vec3 n = M[2]; vec3 v = M*vec3(q.x*(ty < 1.5 ? 1. - q.y*.6 : ty > 3.5 ? .45 : 1.), q.y, 0.)*sz; vec3 w = p + v; vec3 H = normalize(normalize(cameraPosition - w) + normalize(vec3(-.4, .8, .35))); lit = ty < 1.5 ? .5 + 9.*pow(abs(dot(n, H)), 40.) + .6*abs(n.y) : .35 + .75*abs(dot(n, normalize(vec3(-.4, .8, .35)))); mvPosition = viewMatrix * vec4(bendWorld(w), 1.); }
  gl_Position = projectionMatrix * mvPosition; vQ = q; vCol = iC.rgb*lit; vK = vec3(ty, 1. - smoothstep(.7, 1., u), 0.);
  #include <fog_vertex>
}`, /* glsl */`
uniform sampler2D uAtlas; varying vec2 vQ; varying vec3 vCol; varying vec3 vK;
void main(){
  float a, add; if (vK.x < .5) { float d = abs(vQ.x) + abs(vQ.y); a = 1. - smoothstep(.25, 1., d); a *= a; add = 1.; } else if (vK.x < 1.5) { a = .8*(1. - smoothstep(.9, 1., max(abs(vQ.x), abs(vQ.y)))); add = .55; } else if (vK.x > 2.5 && vK.x < 3.5) { a = texture2D(uAtlas, (vec2(0., 0.) + vQ*.49 + .5)/4.).a; add = .35; } else { a = 1.; add = 0.; }
  a *= vK.y; if (a < .01) discard; float f = fogK(); gl_FragColor = vec4(mix(vCol, fogC(), f*(1.-add))*a*(1.-f*add), a*(1.-add));
}`, { ...PREMUL, side: THREE.DoubleSide })); sm.frustumCulled = false; sm.renderOrder = 7; sm.visible = false; scene.add(sm);
  function shard(type, x, y, z, vx, vy, vz, life, size, c, gain = 1, drag = 2, grav = 5, delay = 0) {
    if (!sNew) sFrom = sh; const o = sh * 16; sh = (sh + 1) % SN; if (sNew < SN) sNew++; const t = ctx.time + delay; if (t + life > sDead) sDead = t + life;
    SA[o] = x; SA[o + 1] = y; SA[o + 2] = z; SA[o + 3] = t; SA[o + 4] = vx; SA[o + 5] = vy; SA[o + 6] = vz; SA[o + 7] = life; SA[o + 8] = c[0] * gain; SA[o + 9] = c[1] * gain; SA[o + 10] = c[2] * gain; SA[o + 11] = size; SA[o + 12] = drag; SA[o + 13] = grav; SA[o + 14] = rnd() * 4 - 2; SA[o + 15] = type;
  }
  // cheap random table, never Math.random in the loop
  const RT = new Float32Array(2048); { const r = ctx.rng?.fork ? ctx.rng.fork() : Math.random; for (let i = 0; i < 2048; i++) RT[i] = r(); } let ri = 0; const rnd = () => RT[ri = (ri + 1) & 2047], rr = (a, b) => a + (b - a) * rnd();

  /* ---------- the ornament: blown glass, gold cap, gold antlers, a painted emblem that likes to face you */
  const ON = 5, og = (() => {
    const b = new Build(), G = [1, 1, 1], lathe = (p, s = 20) => new THREE.LatheGeometry(p.map(([x, y]) => new THREE.Vector2(x, y)), s);
    b.add(new THREE.SphereGeometry(1, q0 ? 30 : 48, q0 ? 20 : 32), { part: 0 });
    b.add(lathe([[0, -1.30], [.035, -1.28], [.05, -1.2], [.12, -1.14], [.13, -1.08], [.07, -1.03], [.2, -.985], [.22, -.95]], 14), { part: 1, color: G });
    b.add(lathe([[.40, .90], [.42, .93], [.40, .97], [.335, .985], [.33, 1.13], [.345, 1.16], [.31, 1.2], [.12, 1.23], [0, 1.24]], 22), { part: 1, color: G });
    b.add(new THREE.TorusGeometry(.15, .036, 7, 16), { part: 1, m: mat4(0, 1.36, 0) });
    for (const s of [-1, 1]) { b.add(horn([[.16 * s, 1.12, 0], [.52 * s, 1.24, .02], [.86 * s, 1.55, .04], [.90 * s, 2.02, -.04]], .085, .034, 12, 7), { part: 1 }); b.add(horn([[.50 * s, 1.23, .02], [.56 * s, 1.44, .05], [.50 * s, 1.72, .02]], .062, .026, 6, 6), { part: 1 }); b.add(horn([[.80 * s, 1.47, .04], [1.03 * s, 1.60, .04], [1.24 * s, 1.86, .0]], .058, .024, 6, 6), { part: 1 }); b.add(horn([[.72 * s, 1.40, .03], [.72 * s, 1.62, .1], [.68 * s, 1.84, .12]], .05, .024, 5, 6), { part: 1 }); }
    return b.done();
  })();
  const oC = dyn(ON, 3), oD = dyn(ON, 3), oE = dyn(ON, 3), oX = dyn(ON, 4); og.setAttribute('iGlass', oC); og.setAttribute('iDeep', oD); og.setAttribute('iGlow', oE); og.setAttribute('iX', oX);
  const om = new THREE.InstancedMesh(og, fxMaterial({ uAtlas: atlas, uTime }, /* glsl */`
attribute float aPart; attribute vec3 iGlass, iDeep, iGlow; attribute vec4 iX; varying vec3 vN, vL, vW, vGl, vDe, vGw; varying vec4 vX; varying float vPart;
void main(){
  mat3 M = mat3(instanceMatrix); vec3 w = (modelMatrix * instanceMatrix * vec4(position, 1.)).xyz; vN = normalize(M*normal); vL = position; vW = w; vGl = iGlass; vDe = iDeep; vGw = iGlow; vX = iX; vPart = aPart;
  vec4 mvPosition = viewMatrix * vec4(bendWorld(w), 1.); gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`, /* glsl */`
uniform sampler2D uAtlas; uniform float uTime; varying vec3 vN, vL, vW, vGl, vDe, vGw; varying vec4 vX; varying float vPart;
float h21(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1)))*43758.5453); }
float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }
// the street as the glass sees it: moonlit sky, warm windows on the horizon, blue snow below
vec3 env(vec3 r){ float h = r.y; vec3 c = mix(vec3(.10,.15,.42), vec3(.012,.02,.08), smoothstep(.0, .75, h)); c = mix(c, vec3(.20,.30,.72), smoothstep(.02, -.45, h)); float a = atan(r.x, r.z); float w = smoothstep(.55, .9, sin(a*9.)*.5+.5)*smoothstep(.16, .06, abs(h+.02)); c += vec3(2.6,1.25,.35)*w; c += vec3(3.2,3.6,4.4)*smoothstep(.965, .985, dot(r, normalize(vec3(-.45,.62,.64)))); return c; }
void main(){
  vec3 V = normalize(cameraPosition - vW), N = normalize(vN); float pulse = vX.y, nv; vec3 col; vec3 L = normalize(vec3(-.45, .72, .55));
  if (vPart > .5) { // gold
    nv = max(dot(N, V), 0.); vec3 r = reflect(-V, N); float br = n2(vL.xy*9. + vL.z*7.)*.25; vec3 g = mix(vec3(.16,.055,.012), vec3(1.05,.56,.13), smoothstep(-.7, .9, dot(N, L) + br)); g += env(r)*vec3(1.,.66,.26)*.85; g += vec3(1.,.80,.42)*pow(max(dot(r, L), 0.), 22.)*2.6; g += vGw*.35*(1.-nv)*(1.-nv); col = g;
  } else {
    float disco = vX.z; vec3 F = N; float spark = 0.;
    if (disco > .5) { float la = asin(clamp(vL.y, -1., 1.)), rows = 13., ri = floor((la/3.14159 + .5)*rows), lc = (ri + .5)/rows*3.14159 - 1.5708, cols = max(4., floor(cos(lc)*24.)), lo = atan(vL.x, vL.z)/6.28318 + .5, ci = floor(lo*cols); vec2 e = abs(fract(vec2(lo*cols, (la/3.14159+.5)*rows)) - .5); float gap = smoothstep(.5, .43, max(e.x, e.y)), rn = h21(vec2(ci, ri)); F = normalize(N + (vec3(rn, h21(vec2(ri, ci+3.)), h21(vec2(ci+7., ri))) - .5)*.34); spark = gap; float tw = pow(max(0., sin(uTime*3.2 + rn*40.)), 14.); vec3 hue = .55 + .45*cos(6.283*(rn + vec3(0.,.33,.67))); col = mix(vec3(.02,.01,.03), vGl*.35 + hue*.34*(.3+env(reflect(-V, F))*1.3) + hue*tw*3.2, gap); }
    nv = max(dot(N, V), 0.); vec3 r = reflect(-V, F); float brush = n2(vec2(vL.y*7. + vL.x*1.5, atan(vL.x, vL.z)*2.2))*.5 + n2(vL.xy*13.)*.25;
    if (disco < .5) { float g = smoothstep(-1.05, 1., N.y*.75 + .25*dot(N, L) + (brush-.35)*.4); col = mix(vDe, vGl, g); col += vGl*pow(nv, 2.2)*.55*(1.+pulse*.6); col = mix(col, vDe*.7, .35*smoothstep(.35, .0, nv)); }
    // painted trim: gold bands and dots, top and bottom
    float y = vL.y, an = atan(vL.x, vL.z); float band = smoothstep(.022, .012, abs(abs(y) - .72)) + smoothstep(.014, .006, abs(abs(y) - .80)); float dt = length(vec2(fract(an/6.28318*22.) - .5, (abs(y) - .645)*4.6)); band += smoothstep(.27, .20, dt); band = clamp(band, 0., 1.)*step(.6, abs(y));
    vec3 gold = mix(vec3(.5,.22,.04), vec3(1.5,.95,.34), smoothstep(-.4, 1., dot(N, L)) ); col = mix(col, gold, band*(disco > .5 ? 0. : 1.));
    // emblem on both cheeks
    float s = vL.z < 0. ? -1. : 1.; vec2 e = vec2(vL.x*s, vL.y)/.80; if (max(abs(e.x), abs(e.y)) < .99) { float k = floor(vX.x + .5); vec2 c = vec2(mod(k, 4.), 3. - floor(k/4. + .001)); vec4 m = texture2D(uAtlas, (c + e*.5 + .5)/4., -.6); if (disco > .5) col = mix(col, vec3(.05,.0,.07), smoothstep(1., .55, length(e))*.75); col = mix(col, m.rgb*(1.15 + .75*luminance(m.rgb) + pulse*.8), m.a); }
    // glass: window of light upper left, moon, soft sky at the rim
    float fr = pow(max(0., 1. - nv), 3.2); col += env(r)*(.10 + .95*fr); vec2 hq = vec2(dot(N, normalize(cross(vec3(0.,1.,0.), V))), N.y); float win = smoothstep(.17, .13, abs(hq.x + .46))*smoothstep(.20, .16, abs(hq.y - .47 - hq.x*.2)); win *= 1. - .85*smoothstep(.03, .012, min(abs(hq.x + .46), abs(hq.y - .47 - hq.x*.2))); col += vec3(1.5,1.6,1.9)*win*.55; col += vGw*fr*(.9 + pulse); col += vec3(.95,1.,1.2)*pow(max(dot(r, L), 0.), 60.)*3.;
    // a little snow settled on the shoulders
    float sn = smoothstep(.0, .06, vL.y - .835 - .055*sin(an*5. + vX.w*7.) - .035*sin(an*11. + vX.w)); col = mix(col, mix(vec3(.30,.42,.85), vec3(.95,1.02,1.25), smoothstep(-.2, .9, dot(N, L))), sn);
  }
  col += vGw*vX.y*.25; gl_FragColor = vec4(mix(col, fogC(), fogK()*.8), 1.);
}`), ON); om.frustumCulled = false; om.count = 0; om.visible = false; om.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(om);

  /* ---------- milk and cookies, delivered by the tiniest parachute the elves had */
  const mm = (() => {
    const b = new Build(), lathe = (p, s = 28) => new THREE.LatheGeometry(p.map(([x, y]) => new THREE.Vector2(x, y)), s), W = [.92, .90, .86], shade = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
    // plate
    b.add(lathe([[0, -.02], [.9, -.03], [1.1, -.06], [1.18, .0], [1.55, .16], [1.86, .30], [1.90, .36], [1.84, .37], [1.5, .25], [1.16, .10], [.9, .06], [0, .06]], q0 ? 24 : 36), { paint: (x, y, z, nx, ny) => { const r = Math.hypot(x, z); const c = r > 1.76 ? [1.0, .62, .16] : r > 1.36 && r < 1.62 ? [.78, .07, .08] : W; return shade(c, ny > 0 ? .78 + .22 * clamp(r / 1.5) : .45); } });
    // cookies: one flat, one leaning, one with a bite out of it
    const cookie = (m, bite, seed) => { const g = new THREE.CylinderGeometry(.56, .60, .19, 22, 2), P = g.attributes.position; for (let i = 0; i < P.count; i++) { const x = P.getX(i), z = P.getZ(i), a = Math.atan2(z, x), r = Math.hypot(x, z); let k = 1 + .035 * Math.sin(a * 5 + seed) + .025 * Math.sin(a * 9 + seed * 2); if (bite && r > .3) { const d = Math.abs(((a - .7 + Math.PI * 3) % TAU) - Math.PI); if (d < .62) k *= .52 + .12 * Math.abs(Math.sin(a * 9)); } P.setXYZ(i, x * k, P.getY(i) + (P.getY(i) > 0 && r < .3 ? .05 : 0), z * k); } g.computeVertexNormals();
      b.add(g, { m, paint: (x, y, z, nx, ny) => shade([.80, .42, .15], .62 + .42 * clamp(ny * .7 + .3)) }); for (let i = 0; i < 6; i++) { const a = i * 2.4 + seed, r = .12 + (i * .37 % 1) * .30; if (bite && Math.cos(a - .7) > .6) continue; const q = m.clone().multiply(mat4(Math.cos(a) * r, .115, Math.sin(a) * r, 0, a, 0, 1, .7, 1)); b.add(new THREE.IcosahedronGeometry(.085, 0), { m: q, color: [.10, .035, .015] }); } };
    cookie(mat4(-.62, .19, .52, .04, .3, .03), false, 1); cookie(mat4(-.42, .42, .06, .30, 1, -.20), true, 2.2); cookie(mat4(-.95, .33, -.42, -.22, 2, .34), false, 4);
    // glass of milk with a straw and a frosty rim
    b.add(lathe([[0, .07], [.40, .07], [.43, .12], [.50, 1.30], [.54, 1.34], [.50, 1.38], [.46, 1.30], [.45, 1.12], [0, 1.10]], 22), { m: mat4(.62, 0, -.1), paint: (x, y, z, nx, ny) => y > 1.28 ? [.62, .86, 1.12] : y > 1.05 && ny > .5 ? [1.15, 1.12, 1.05] : y < .2 ? [.42, .56, .80] : [1.0, .98, .94].map((v, i) => v * (.72 + .28 * (y / 1.3))) });
    const st = new THREE.CylinderGeometry(.07, .07, 1.25, 8, 9); b.add(st, { m: mat4(.74, 1.42, -.12, .10, 0, -.26), paint: (x, y) => (Math.floor(y * 5.6 + x * 1.4) & 1) ? [.85, .05, .06] : [1.05, 1, .95] });
    // strings and the canopy: far too small for the job
    const top = 3.05; for (let i = 0; i < 8; i++) { const a = i / 8 * TAU + .2, A = new THREE.Vector3(Math.cos(a) * 1.80, .33, Math.sin(a) * 1.80), B = new THREE.Vector3(Math.cos(a) * 1.02, top, Math.sin(a) * 1.02), d = B.clone().sub(A); b.add(new THREE.CylinderGeometry(.018, .018, d.length(), 4, 1), { m: new THREE.Matrix4().compose(A.clone().add(B).multiplyScalar(.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()), new THREE.Vector3(1, 1, 1)), color: [.85, .78, .62] }); }
    const cg = new THREE.SphereGeometry(1, q0 ? 24 : 32, 9, 0, TAU, 0, Math.PI * .52), CP = cg.attributes.position; for (let i = 0; i < CP.count; i++) { const x = CP.getX(i), y = CP.getY(i), z = CP.getZ(i), a = Math.atan2(z, x), e = clamp(1 - y * 1.25), g = Math.abs(Math.sin((a - .2) * 4)); const k = 1.08 + .12 * g * e; CP.setXYZ(i, x * k, y * .92 + top - .02 + .10 * g * e, z * k); } cg.computeVertexNormals();
    b.add(cg, { paint: (x, y, z, nx, ny) => { const s = Math.floor(((Math.atan2(z, x) - .2 + TAU * 2) / TAU * 8) % 8) & 1; return shade(s ? [.90, .05, .07] : [1.05, 1.0, .93], .60 + .40 * clamp((y - top) / .8)); } }); b.add(new THREE.SphereGeometry(.10, 8, 6), { m: mat4(0, top + .93, 0), color: [1.1, .7, .2] });
    const g = b.done(); const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .5, metalness: 0, side: THREE.DoubleSide }); m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += vColor.rgb*(.16 + .26*vColor.rgb);'); };
    const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.visible = false; o.castShadow = false; scene.add(o); return o;
  })();

  /* ---------- pool */
  const items = []; for (let i = 0; i < ON; i++) items.push({ on: false, name: '', milk: false, x: 0, y: 0, z: 0, x0: 0, t: 0, seed: 0, near: 0, L: LOOK.blitzen, vx: 0, sway: 0, swayV: 0, spin: 0 });
  function spawn(name, x, z) { const milk = name === 'milk'; if (milk) for (const it of items) if (it.on && it.milk) return null; const it = items.find((q) => !q.on); if (!it) return null; it.on = true; it.name = name; it.milk = milk; it.x = it.x0 = x; it.z = z; it.y = 15; it.t = 0; it.seed = rnd() * 10; it.near = 0; it.vx = 0; it.sway = 0; it.swayV = 0; it.L = LOOK[name]; return it; }
  function clear() { for (const it of items) it.on = false; }

  // glass everywhere, then glitter that streams back over the sleigh
  function shatter(it) {
    const S = ctx.run.sleigh, v = S.vel.z * .86, c = it.L.glow, g = it.L.glass, n = q0 ? 1 : 2, x = it.x, y = it.y, z = it.z;
    for (let i = 0; i < 46 * n; i++) { const a = rnd() * TAU, u = rr(-1, 1), r = Math.sqrt(1 - u * u), sp = rr(7, 24); shard(1, x + r * Math.cos(a) * 1.8, y + u * 1.8, z + r * Math.sin(a) * 1.8, r * Math.cos(a) * sp + S.vel.x * .4, u * sp + 5, r * Math.sin(a) * sp * .7 + v, rr(.7, 1.5), rr(.12, .42), g, rr(1.2, 2.4), 1.1, 15); }
    for (let i = 0; i < 110 * n; i++) { const a = rnd() * TAU, u = rr(-1, 1), r = Math.sqrt(1 - u * u), sp = rr(3, 30) * rnd(); shard(0, x + r * Math.cos(a), y + u, z + r * Math.sin(a), r * Math.cos(a) * sp + S.vel.x * .3, u * sp + 4, r * Math.sin(a) * sp * .8 + v * rr(.8, 1.08), rr(.7, 2.1), rr(.07, .20), rnd() < .3 ? WARM : c, rr(1.5, 3.4), 1.3, 5); }
  }
  const WARM = [1, .78, .36], CRUMB = [.62, .32, .12], CHIP = [.10, .04, .02], MILK = [1, .98, .92];
  function munch(it) { const S = ctx.run.sleigh, v = S.vel.z; for (let i = 0; i < (q0 ? 60 : 110); i++) { const a = rnd() * TAU, sp = rr(2, 13), k = rnd(); shard(k < .6 ? 2 : 0, it.x + Math.cos(a) * .8, it.y + rr(-.3, .8), it.z + Math.sin(a) * .8, Math.cos(a) * sp + S.vel.x * .3, rr(1, 11), Math.sin(a) * sp * .6 + v * rr(.86, 1.02), rr(.6, 1.5), k < .6 ? rr(.06, .20) : rr(.06, .16), k < .35 ? CRUMB : k < .45 ? CHIP : k < .6 ? MILK : WARM, k < .6 ? 1 : 2, 1.1, 13); } }

  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _e = new THREE.Euler();
  // lead(z) = where the sleigh will be sideways when it gets there. Returns the item that was just flown into, or null.
  function update(dt, live) {
    uTime.value = ctx.time; const S = ctx.run.sleigh, t = ctx.time; let n = 0, got = null; mm.visible = false;
    for (let i = 0; i < ON; i++) {
      const it = items[i]; if (!it.on) continue; it.t += dt; const dz = S.pos.z - it.z; if (dz < -26) { it.on = false; continue; }
      // slight magnetism: it leans toward him, he never leans toward it
      const lead = S.pos.x + S.vel.x * clamp(dz / Math.max(20, -S.vel.z), 0, .35), dx = lead - it.x, ad = Math.abs(dx); let want = 0; if (live && dz > 0 && dz < 62 && ad < 9.5) want = clamp(dx * 3.2, -1, 1) * lerp(9, 2, clamp(dz / 62)) * smooth(9.5, 5.5, ad); it.vx += (want - it.vx) * (1 - Math.exp(-9 * dt)); it.x += it.vx * dt; it.near = clamp(1 - dz / 70);
      it.y = 14.6 + Math.sin(t * 1.9 + it.seed) * .55 + (S.pos.y - 15) * it.near * .7; const pop = backOut(it.t / .7, 1.6);
      if (live && dz < 11 && dz > -1.5 && ad < 3.7) { it.on = false; got = it; continue; }
      const L = it.L, beat = .5 + .5 * Math.sin(t * 5.2 + it.seed), far = smooth(20, 120, dz), sz = (it.milk ? 1.0 : 2.05) * pop * (1 + far * .5), gone = smooth(-1, 6, dz + 6);
      it.swayV += (-28 * it.sway - 2.2 * it.swayV + it.vx * 1.4 + Math.sin(t * 1.3 + it.seed) * .8) * dt; it.sway += it.swayV * dt;
      // light: halo with slow rays, a beam down to the snow, a ring where it lands
      quads.sprite(it.x, it.y + (it.milk ? 1.4 : .1), it.z - 1.6, (it.milk ? 5.2 : 5.6) * pop * (1 + .06 * beat + far * .5), CELL.rays, L.glow, .85 + .25 * beat, .72 * gone, 1, t * .35 + it.seed); if (!q0) quads.sprite(it.x, it.y + (it.milk ? 1.4 : .1), it.z - 1.7, 9.5 * pop, CELL.soft, L.glow, .5, .42 * gone, 1);
      quads.beam(it.x, .1, it.z, 3.0 * pop, it.y + 21, L.glow, 2.3, .72 * gone); quads.flat(it.x, .32, it.z, 4.4 * pop, 4.4 * pop, CELL.ring, L.glow, 1.5, .85 * gone, 1, -t * .6);
      if (it.milk) { mm.visible = true; mm.position.set(it.x, it.y - 1.2, it.z); mm.rotation.set(.22 + Math.sin(t * 1.7 + it.seed) * .06, t * .55 + it.seed, it.sway * .5 + Math.sin(t * 1.25 + it.seed) * .12); mm.scale.setScalar(sz * 1.12); continue; }
      // it spins, but lingers on the painted side: whip round, hold, whip round
      const T = 1.9, k = (t + it.seed) / T, f = k - Math.floor(k), ang = (Math.floor(k) + backOut(smooth(.0, .42, f), 1.1)) * Math.PI + Math.sin(t * 2.3) * .09, face = Math.atan2(ctx.camera.position.x - it.x, ctx.camera.position.z - it.z);
      _e.set(.10 + Math.sin(t * 1.4 + it.seed) * .05, ang + face, it.sway + Math.sin(t * 1.1 + it.seed) * .10); _q.setFromEuler(_e); _m.compose(_p.set(it.x, it.y, it.z), _q, _s.set(sz, sz, sz)); om.setMatrixAt(n, _m);
      oC.setXYZ(n, L.glass[0], L.glass[1], L.glass[2]); oD.setXYZ(n, L.deep[0], L.deep[1], L.deep[2]); oE.setXYZ(n, L.glow[0], L.glow[1], L.glow[2]); oX.setXYZW(n, L.cell, beat * .35 + far * .5, L.disco ? 1 : 0, it.seed); n++;
    }
    om.count = n; om.visible = n > 0; if (n) { om.instanceMatrix.needsUpdate = oC.needsUpdate = oD.needsUpdate = oE.needsUpdate = oX.needsUpdate = true; } return got;
  }
  // an ornament somebody else wants to place this frame (the mirror ball). Call after update().
  function extra(name, x, y, z, size, ry, rz, glow = .4) { const n = om.count; if (n >= ON) return; const L = LOOK[name]; _e.set(0, ry, rz); _q.setFromEuler(_e); _m.compose(_p.set(x, y, z), _q, _s.set(size, size, size)); om.setMatrixAt(n, _m); oC.setXYZ(n, L.glass[0], L.glass[1], L.glass[2]); oD.setXYZ(n, L.deep[0], L.deep[1], L.deep[2]); oE.setXYZ(n, L.glow[0], L.glow[1], L.glow[2]); oX.setXYZW(n, L.cell, glow, L.disco ? 1 : 0, 0); om.count = n + 1; om.visible = true; om.instanceMatrix.needsUpdate = oC.needsUpdate = oD.needsUpdate = oE.needsUpdate = oX.needsUpdate = true; }
  function begin() { qn = 0; }
  function end() {
    qm.visible = qn > 0; qg.instanceCount = qn; if (qn) { qRange.count = qn * 16; qb.updateRanges.length = 0; qb.updateRanges.push(qRange); qb.needsUpdate = true; }
    sm.visible = ctx.time < sDead + .1; if (sNew) { sb.updateRanges.length = 0; const e = sFrom + sNew; sR[0].start = sFrom * 16; sR[0].count = Math.min(sNew, SN - sFrom) * 16; sb.updateRanges.push(sR[0]); if (e > SN) { sR[1].count = (e - SN) * 16; sb.updateRanges.push(sR[1]); } sb.needsUpdate = true; sNew = 0; }
  }
  return { items, spawn, clear, shatter, munch, update, extra, begin, end, quads, shard, rnd, rr, atlas, uTime, meshes: { ornaments: om, milk: mm, quads: qm, shards: sm } };
}

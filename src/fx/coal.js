// The anti-Christmas: everything black, smoky and smouldering.
//   coalBlast(pos, {power, floorY})  WHUMP: black star flash, crown, stem, a rolling mushroom that scowls, a dust ring over the snow, ember showers, stains
//   smoke(pos, {size, dur, rate}) -> {move(pos), stop()}   embers(pos, {n, speed, dir})   sootDecal(pos, {r})   sootPuff(pos, {size, dir})
//   lumpTrail(pos, dir, state)  the smoke behind a flying lump of coal   snowPop(pos)  a snowball bursting
// Four draw calls in all (big smoke, dust rings, small bits, flat stains). Everything moves in the vertex shader from its birth time, so slow motion just works.
import * as THREE from 'three';
import { makeRng } from '../core/ctx.js';
import { WINDOW, WIN_GLSL } from './window.js';
import { smokeTexture, cloudVert, cloudFrag, ringVert, ringFrag, bitVert, bitFrag, decVert, decFrag } from './coal/shaders.js';

//                     crown stem ring dome      (balls of soot per explosion)
const LAYOUT = [[1, 3, 5, 1], [6, 6, 10, 3], [8, 10, 15, 5]];

export function createCoal(ctx) {
  const Q = Math.max(0, Math.min(2, ctx.quality ?? 2)), rng = makeRng(666), scene = ctx.scene; const S = [7, 11, 16][Q], lay = LAYOUT[Q], P = lay.reduce((a, b) => a + b) + 2, NBIT = [420, 1400, 3200][Q], NDEC = [20, 40, 64][Q];
  const tex = smokeTexture(Q ? 256 : 192), fog = () => THREE.UniformsUtils.clone(THREE.UniformsLib.fog); const share = { uTime: { value: 0 }, uCaul: { value: tex }, uMoonD: { value: new THREE.Vector3(-.5, .8, .32).normalize() }, uWind: { value: new THREE.Vector3(.75, 0, .25) }, uDust: { value: new THREE.Vector4(0, 0, 0, 0) } }; // uDust: colour of the ground it kicks up, and how lightly that flies (place.dust, place.gravity). 0 = the usual low black ring
  const grav = () => ctx.route?.place?.gravity ?? 1;
  const vec4s = (n) => Array.from({ length: n }, () => new THREE.Vector4()); const uA = { value: vec4s(S) }, uB = { value: vec4s(S) }, uC = { value: vec4s(S) };
  const clear = (fs) => /varying[^;]*\bvFd\b/.test(fs) ? fs.replace(/void main\(/, WIN_GLSL + 'void main(').replace(/\}\s*$/, ' gl_FragColor *= winK(vFd); }') : fs; // the next house stays readable
  const mat = (vs, fs, u) => new THREE.ShaderMaterial({ vertexShader: vs, fragmentShader: clear(fs), uniforms: { ...fog(), ...share, ...WINDOW, ...u }, fog: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor });
  const add = (g, m, name, order) => { const o = new THREE.Mesh(g, m); o.name = name; o.frustumCulled = false; o.renderOrder = order; o.visible = false; scene.add(o); return o; };
  const quad = (n) => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = n; return g; };

  const grid = (n, k) => { const g = new THREE.InstancedBufferGeometry(), p = [], ix = []; for (let j = 0; j <= k; j++) for (let i = 0; i <= k; i++) p.push(i / k * 2 - 1, j / k * 2 - 1, 0); for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) { const a = j * (k + 1) + i, c = a + k + 1; ix.push(a, a + 1, c + 1, a, c + 1, c); } g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); g.instanceCount = n; return g; }; // flat things need vertices to follow the bent world

  // ---- big smoke: S slots x P balls, back to front inside a slot
  const items = []; { const [crown, stem, ring, dome] = lay; const r = () => [rng(), rng(), rng(), rng()]; const front = (th) => Math.cos(th); // th = 0 faces the camera
    const L = []; for (let i = 0; i < ring; i++) L.push([2, i / ring, (i + .5 * rng()) / ring * 6.283, r()]); for (let i = 0; i < stem; i++) L.push([1, (i + .3 * rng()) / stem, rng() * 6.283, r()]); for (let i = 0; i < dome; i++) L.push([3, i / dome, (i + rng() * .5) / dome * 6.283, r()]); for (let i = 0; i < crown; i++) L.push([0, i / crown, (i + rng() * .6) / crown * 6.283, r()]);
    const key = (e) => e[0] === 2 ? (front(e[2]) < .1 ? -3 : 3) + front(e[2]) : e[0] === 1 ? 0 : e[0] === 3 ? 2 + front(e[2]) * .5 : (front(e[2]) < 0 ? -4 : 1.5) + front(e[2]) * .4; L.sort((a, b) => key(a) - key(b)); items.push(...L, [4, 0, 0, r()], [5, 0, 0, r()]); }
  const cg = quad(S * P); { const a = new Float32Array(S * P * 4), b = new Float32Array(S * P * 4), n = new Float32Array(S * P); for (let s = 0; s < S; s++) for (let i = 0; i < P; i++) { const e = items[i], k = s * P + i; a.set([s, e[0], e[1], e[2]], k * 4); b.set(e[3], k * 4); n[k] = i; } cg.setAttribute('aA', new THREE.InstancedBufferAttribute(a, 4)); cg.setAttribute('aB', new THREE.InstancedBufferAttribute(b, 4)); cg.setAttribute('aN', new THREE.InstancedBufferAttribute(n, 1)); }
  const cloud = add(cg, mat(cloudVert(S, [.24, .30, .36][Q]), cloudFrag, { uA, uB, uC, uFat: { value: [1.42, 1.12, 1][Q] } }), 'fx-smoke', 12);
  const slots = Array.from({ length: S }, () => ({ type: 0, pos: new THREE.Vector3(), t: -99, k: 1, floor: 0, seed: 0, n: 0, dur: 0, life: 1, yaw: 0, lx: 0, lz: 0, end: -99, d: 0, id: 0 })); let sid = 1;
  function slot(type) { const T = ctx.time; let b = null; for (const s of slots) { if (s.end < T) { b = s; break; } if (!b || (s.type === 2 ? 0 : 1e3) + s.t < (b.type === 2 ? 0 : 1e3) + b.t) b = s; } b.type = type; b.t = T; b.id = sid++; b.seed = rng(); return b; }

  // ---- dust ring
  const NR = [40, 72, 96][Q], MR = [5, 7, 9][Q]; const rg = new THREE.BufferGeometry(); { const p = [], idx = []; for (let s = 0; s < S; s++) { const b = p.length / 3; for (let i = 0; i <= NR; i++) for (let j = 0; j <= MR; j++) p.push(s, i / NR, j / MR); for (let i = 0; i < NR; i++) for (let j = 0; j < MR; j++) { const a = b + i * (MR + 1) + j, c = a + MR + 1; idx.push(a, c, c + 1, a, c + 1, a + 1); } } rg.setAttribute('aR', new THREE.Float32BufferAttribute(p, 3)); rg.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); rg.setIndex(idx); }
  const ring = add(rg, mat(ringVert(S), ringFrag, { uA, uB }), 'fx-dustring', 9);

  // ---- ring buffer of small bits
  const bg = quad(NBIT), at = (n, f) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * f), f); a.setUsage(THREE.DynamicDrawUsage); return a; }; const aP = at(NBIT, 4), aV = at(NBIT, 4), aS = at(NBIT, 4); for (let i = 0; i < NBIT; i++) aP.array[i * 4 + 3] = -1e6; bg.setAttribute('aP', aP); bg.setAttribute('aV', aV); bg.setAttribute('aS', aS);
  const bits = add(bg, mat(bitVert, bitFrag, {}), 'fx-embers', 13); let cur = 0, from = 0, count = 0, bitEnd = -1; const ranges = [aP, aV, aS].map((a) => ({ a, r1: { start: 0, count: 0 }, r2: { start: 0, count: 0 } }));
  function bit(x, y, z, delay, vx, vy, vz, life, size, kind, seed, w) { const o = cur * 4, T = ctx.time + delay; aP.array[o] = x; aP.array[o + 1] = y; aP.array[o + 2] = z; aP.array[o + 3] = T; aV.array[o] = vx; aV.array[o + 1] = vy; aV.array[o + 2] = vz; aV.array[o + 3] = life; aS.array[o] = size; aS.array[o + 1] = kind; aS.array[o + 2] = seed; aS.array[o + 3] = w; cur = (cur + 1) % NBIT; count = Math.min(NBIT, count + 1); bitEnd = Math.max(bitEnd, T + life); }
  function flush() { if (!count) return; const end = from + count, n1 = Math.min(end, NBIT) - from; for (const e of ranges) { const u = e.a.updateRanges; u.length = 0; e.r1.start = from * 4; e.r1.count = n1 * 4; u.push(e.r1); if (end > NBIT) { e.r2.start = 0; e.r2.count = (end - NBIT) * 4; u.push(e.r2); } e.a.needsUpdate = true; } from = cur; count = 0; }

  // ---- stains and light pools
  const dg = grid(NDEC, Q ? 8 : 5), dP = at(NDEC, 4), dS = at(NDEC, 4); dg.setAttribute('aP', dP); dg.setAttribute('aS', dS); const dec = add(dg, mat(decVert, decFrag, {}), 'fx-soot', 2); let dc = 0;
  function decal(x, y, z, r, kind, life) { let i = dc; if (kind) i = NDEC - 1 - (dc & 3); else { dc = (dc + 1) % (NDEC - 4); } dP.setXYZW(i, x, y, z, r); dS.setXYZW(i, ctx.time, rng(), kind, life); dP.needsUpdate = dS.needsUpdate = true; dec.visible = true; if (kind) dc = dc; }

  // ---- the vocabulary
  const NE = [64, 150, 280][Q], ES = [1.6, 1.15, 1][Q], NC = [4, 8, 11][Q], NT = [5, 9, 12][Q];
  function embers(pos, { n = 30, speed = 7, dir = null, spread = 1, size = 1 } = {}) { n = Math.round(n * [.5, .8, 1][Q]); for (let i = 0; i < n; i++) { const a = rng() * 6.283, u = rng(), s = speed * (.35 + .9 * rng()), h = Math.sin(a) * spread * (.3 + .7 * u), k = Math.cos(a) * spread * (.3 + .7 * u); bit(pos.x + h * .6, pos.y + rng() * .6, pos.z + k * .6, rng() * .35, (h + (dir ? dir.x * 1.2 : 0)) * s * .7, (dir ? dir.y + .4 : 1) * s * (.55 + .6 * rng()), (k + (dir ? dir.z * 1.2 : 0)) * s * .7, 1.1 + 1.9 * rng(), ES * size * (.045 + .085 * rng() * rng()), 0, rng(), 4.5 * rng() + .5); } bits.visible = true; }
  function sootPuff(pos, { size = 1, dir = null, n = [2, 4, 5][Q] } = {}) { for (let i = 0; i < n; i++) { const a = rng() * 6.283; bit(pos.x + Math.cos(a) * .15 * size, pos.y, pos.z + Math.sin(a) * .15 * size, i * .035, (Math.cos(a) * .9 + (dir ? dir.x * 4 : 0)) * size, (1.2 + rng() * 1.4 + (dir ? dir.y * 3 : 0)) * size, (Math.sin(a) * .9 + (dir ? dir.z * 4 : 1.4)) * size, 1 + rng() * .7, size * (.5 + rng() * .45), 1, rng(), .8); } bits.visible = true; }
  function snowPop(pos) { for (let i = 0; i < 4; i++) { const a = rng() * 6.283; bit(pos.x, pos.y, pos.z, 0, Math.cos(a) * 3, 2 + rng() * 2, Math.sin(a) * 3, .6 + rng() * .3, .3 + rng() * .3, 2, rng(), -.8); } bits.visible = true; }
  function smoke(pos, { size = 2, dur = 8, rate = 8 } = {}) { const s = slot(2), id = s.id; s.pos.copy(pos); s.k = size; s.floor = 0; s.n = Math.min(P, Math.round([6, 11, 16][Q] * Math.min(1.2, .6 + rate * .05))); s.life = 4.2 + size * .4; s.dur = dur; s.end = ctx.time + dur + s.life; s.yaw = 0; cloud.visible = true; return { move(p) { if (s.id === id) s.pos.copy(p); }, stop() { if (s.id === id) { s.dur = Math.min(s.dur, ctx.time - s.t); s.end = s.t + s.dur + s.life; } } }; }
  function sootDecal(pos, { r = 6 } = {}) { decal(pos.x, pos.y, pos.z, r, 0, 0); }
  function coalBlast(pos, { power = 1, floorY = 0 } = {}) {
    const s = slot(1), k = .92 * Math.pow(Math.max(.15, power), .4), c = ctx.camera.matrixWorld.elements, gv = grav(); s.pos.copy(pos); s.k = k; s.floor = floorY; s.n = P; s.dur = 7; s.life = 1; s.end = ctx.time + 5.8; s.yaw = Math.atan2(c[12] - pos.x, c[14] - pos.z); s.lx = Math.max(-7, Math.min(7, (c[12] - pos.x) * .5)); s.lz = 1.5; // it leans over the street to scowl at the sleigh
    cloud.visible = ring.visible = bits.visible = true;
    const x = pos.x, y = pos.y, z = pos.z; for (let i = 0; i < NE; i++) { const a = rng() * 6.283, up = .25 + .95 * rng(), sp = k * (9 + 17 * rng() * rng() + 4 * rng()), h = Math.sqrt(Math.max(.05, 1.2 - up)); bit(x + Math.cos(a) * .8, y + rng(), z + Math.sin(a) * .8, rng() * .12, Math.cos(a) * h * sp, up * sp, Math.sin(a) * h * sp, 1.3 + 2.3 * rng(), ES * k * (.055 + .15 * Math.pow(rng(), 3)), 0, rng(), (8 + 5 * rng()) * gv); }
    for (let i = 0; i < NC; i++) { const a = (i + rng() * .7) / NC * 6.283, sp = k * (13 + 9 * rng()), vx = Math.cos(a) * sp * .72, vz = Math.sin(a) * sp * .72, vy = sp * (.75 + .5 * rng()), g = 13 * gv, dr = .75; bit(x, y, z, 0, vx, vy, vz, 2.2, k * .34, 0, rng(), g); // burning chunks that draw smoke arcs
      for (let j = 1; j <= NT; j++) { const t = .05 + 1.25 * Math.pow(j / NT, 1.35), ex = (1 - Math.exp(-dr * t)) / dr; bit(x + vx * ex, y + vy * ex - .5 * g * t * t / (1 + .35 * t), z + vz * ex, t, vx * .05 + rng() - .5, .5 + rng() * .8, vz * .05 + rng() - .5, .75 + .6 * rng(), k * (.95 - .62 * j / NT) * (.6 + .7 * rng()), 1, rng(), .5); } }
    decal(x, floorY, z, 12.5 * k, 0, 0); decal(x, floorY, z, 30 * k, 1, .9); ctx.fx?.glow?.(pos, { color: 0xff5a14, power: 5, radius: 24 * k, dur: 1.1 }); embers(pos, { n: 24 * k, speed: 5 });
  }
  function lumpTrail(pos, dir, st) { // called every frame by the flying lump
    const T = ctx.time; if (st.seen <= 1 || !(st.tr > -1)) { st.tr = T; } let g = 0; while (T - st.tr > .03 && g++ < 4) { st.tr += .03; if (rng() < [.55, .8, 1][Q]) bit(pos.x - dir.x * .5 + (rng() - .5) * .5, pos.y + (rng() - .5) * .5, pos.z - dir.z * .5 + (rng() - .5) * .5, 0, (rng() - .5) * 1.4, .7 + rng(), (rng() - .5) * 1.4, .55 + .5 * rng(), .5 + .3 * rng(), 1, rng(), .6); bit(pos.x, pos.y, pos.z, 0, (rng() - .5) * 6 - dir.x * 4, rng() * 4, (rng() - .5) * 6 - dir.z * 4, .5 + .7 * rng(), .05 + .06 * rng(), 0, rng(), 5); } bits.visible = true;
  }

  const dustC = new THREE.Color(); let warm = 4; // draw everything once, empty, while the title is up, so the first explosion does not wait for shaders
  function update() {
    const T = ctx.time, c = ctx.camera.matrixWorld.elements; share.uTime.value = T; { const p = ctx.route?.place, on = p?.dust !== undefined && grav() < 1; if (on) dustC.set(p.dust); share.uDust.value.set(dustC.r, dustC.g, dustC.b, on ? 1 - grav() : 0); } const sun = ctx.sky?.sun; if (sun?.position) { share.uMoonD.value.copy(sun.position); if (sun.target) share.uMoonD.value.sub(sun.target.position); share.uMoonD.value.normalize(); }
    let on = 0, rings = 0; for (const s of slots) { const dx = s.pos.x - c[12], dy = s.pos.y - c[13], dz = s.pos.z - c[14]; s.d = s.end < T ? -1 : dx * dx + dy * dy + dz * dz; }
    for (let i = 1; i < S; i++) { const e = slots[i]; let j = i - 1; while (j >= 0 && slots[j].d < e.d) { slots[j + 1] = slots[j]; j--; } slots[j + 1] = e; } // far first
    for (let i = 0; i < S; i++) { const s = slots[i], live = s.d >= 0; if (live) { on++; if (s.type === 1 && T - s.t < 2.6 + 2.2 * share.uDust.value.w) rings++; } uA.value[i].set(s.pos.x, s.pos.y, s.pos.z, s.t); uB.value[i].set(s.k, s.floor, s.seed, live ? s.type : 0); if (s.type === 1) uC.value[i].set(s.lx, s.lz, 0, s.yaw); else uC.value[i].set(s.n, s.dur, s.life, 0); }
    cloud.visible = on > 0; ring.visible = rings > 0; cg.instanceCount = Math.max(1, on * P); if (bitEnd < T) bits.visible = false; if (warm > 0) { warm--; cloud.visible = ring.visible = bits.visible = dec.visible = true; } flush();
  }
  return { coalBlast, smoke, embers, sootDecal, sootPuff, lumpTrail, snowPop, update };
}

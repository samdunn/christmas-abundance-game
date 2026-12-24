// The reindeer team: four pairs and "the Nose" (lead, red bulb = targeting laser emitter).
// createTeam(ctx) -> { group, nose(outV3), bits, hitch, update(dt), flare(power), deer }
//  group : world space, add it to the scene (hero.js does)
//  bits  : rein anchors at the bridles, rear to front, left/right alternating: [4L,4R,3L,3R,2L,2R,1L,1R,NoseL,NoseR]; userData = {row, side:-1|1}
//  hitch : world Object3D at the back end of the gangline, just behind the last pair (tie it to the sleigh's nose)
// Flight: a chain of headings. The Nose's link turns first, every link behind it repeats the same turn a beat later through its own
// slightly under-damped spring, and positions are the running sum from the sleigh outwards: constant spacing, a whip in, an overshoot out.
import * as THREE from 'three';
import '../core/bend.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { lightShadow } from './sleigh-model.js';
import { quiet } from '../core/still.js';

const TAU = Math.PI * 2, clamp = (x, a, b) => x < a ? a : x > b ? b : x, lerp = (a, b, t) => a + (b - a) * t;
const soft = (x, l) => l * Math.tanh(x / l), damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const SCALE = 1.10, ROWS = 5, TUG = 1.45;
// Formation, live-tunable through team.tune: metres from the sleigh origin to the last pair, pair spacing, half the pair width, height of the last pair
// relative to the sleigh origin, and the climb per row in radians. The sleigh is big, so the line climbs just enough to stay in sight over and around Santa.
// `hook` is how much harder each row further forward turns than the one behind it: the banana in the whip.
const TUNE = { first: 5.0, gap: 3.1, half: 1.32, lift: .30, climb: .115, hook: .13 };

// who is who: rear pair first, the Nose last. tint = linear multiplier on fur, cream keeps most of its brightness
const CAST = [
  { id: 'Tank', row: 0, side: -1, antler: 'antlerC', s: 1.07, tint: [.80, .72, .66], bulk: 1.10, head: 1.02, ant: .96 },
  { id: 'Duchess', row: 0, side: 1, antler: 'antlerA', s: 1.00, tint: [1.12, 1.06, .98], bulk: .97, head: 1, ant: 1.0 },
  { id: 'Stogie', row: 1, side: -1, antler: 'antlerB', s: .98, tint: [1.0, .86, .72], bulk: 1.0, head: 1.04, ant: .92, extra: ['carrot'] },
  { id: 'Patch', row: 1, side: 1, antler: 'antlerD', s: 1.03, tint: [.70, .66, .68], bulk: 1.05, head: 1, ant: 1.0, extra: ['patch'] },
  { id: 'Smokey', row: 2, side: -1, antler: 'antlerA', s: .97, tint: [.86, .84, .92], bulk: 1.0, head: 1, ant: .94 },
  { id: 'Goose', row: 2, side: 1, antler: 'antlerC', s: .99, tint: [1.10, .92, .74], bulk: 1.0, head: 1.02, ant: .86, extra: ['scarf'] },
  { id: 'Ace', row: 3, side: -1, antler: 'antlerB', s: 1.0, tint: [.95, .88, .82], bulk: 1.02, head: 1.02, ant: .96, extra: ['goggles'] },
  { id: 'Rookie', row: 3, side: 1, antler: 'antlerA', s: .92, tint: [1.22, 1.10, .94], bulk: .94, head: 1.08, ant: .82 },
  { id: 'the Nose', row: 4, side: 0, antler: 'antlerA', s: 1.04, tint: [1.04, .92, .80], bulk: 1.02, head: 1.04, ant: 1.06, bulb: true },
];

// gallop, 8 keys per stride. phase 0 = that leg at full forward reach. + swings forward, - backward
const K = {
  f1: [.62, .35, .00, -.35, -.52, -.25, .15, .50], f2: [.45, .25, .05, -.10, .05, .65, 1.00, .85], f3: [-.05, 0, 0, -.05, -.75, -1.65, -1.75, -.80], f4: [-.05, .15, .25, .05, -.75, -1.05, -.85, -.35],
  h1: [.70, .42, .02, -.40, -.74, -.50, .05, .55], h2: [-.30, -.20, -.05, .10, .14, -.55, -1.05, -.75], h3: [.35, .15, .00, -.20, -.38, .30, .95, .75], h4: [.15, .20, .25, .00, -.65, -.95, -.70, -.20],
};
function key(k, p) { p = (p - Math.floor(p)) * 8; const i = p | 0, f = p - i, a = k[(i + 7) & 7], b = k[i & 7], c = k[(i + 1) & 7], d = k[(i + 2) & 7]; return b + .5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a))); }

export async function createTeam(ctx) {
  const group = new THREE.Group(); group.name = 'reindeerTeam';
  const Q = clamp(ctx.quality ?? 2, 0, 2) | 0, load = async (p) => { const url = new URL(p, import.meta.url).href; return ctx.assets?.load ? ctx.assets.load(url) : new (await import('three/addons/loaders/GLTFLoader.js')).GLTFLoader().loadAsync(url); };
  let gltf; try { gltf = await load(`../../assets/reindeer-q${Q}.glb`); } catch (e) { console.warn('reindeer: full model', e); gltf = await load('../../assets/reindeer.glb'); }   // thinned copies: tools/hero-lod.mjs
  const part = {}; gltf.scene.traverse((o) => { if (o.isMesh) part[o.name] = o; });
  const src = part.base.skeleton, names = src.bones.map((b) => b.name), rest = src.bones.map((b) => b.position.clone()), parent = src.bones.map((b) => src.bones.indexOf(b.parent)), BI = Object.fromEntries(names.map((n, i) => [n, i]));
  const uni = { uTime: { value: 0 }, uBulb: { value: 7 }, uFlashDir: { value: new THREE.Vector3(1, 0, 0) }, uFlashCol: { value: new THREE.Color(0, 0, 0) } };
  const mat = makeMaterial(ctx, uni);

  const herd = { geos: [], main: [], light: [], bones: [], inv: [], n: 0 };   // everybody ends up in one skinned mesh: one draw for the team, one for its shadow
  const tune = { ...TUNE }, deer = CAST.map((c, i) => makeDeer(c, i)), nose = deer[8];
  function makeDeer(c, index) {
    const list = ['base', c.bulb ? 'noseBulb' : 'noseDark', c.antler, ...(c.extra || [])].filter((n) => part[n]).map((n) => part[n]);
    const geo = mergeGeometries(list.map((m) => { const h = m.geometry.clone(), ix = h.index.array, cut = m.userData.main ?? ix.length; for (let i = 0; i < ix.length; i++) (i < cut ? herd.main : herd.light).push(herd.n + ix[i]); herd.n += h.attributes.position.count; h.morphAttributes = {}; h.setIndex(null); return h; })); paint(geo, c);
    { const a = geo.attributes.skinIndex, o = index * names.length; for (let i = 0; i < a.count; i++) a.setXYZW(i, a.getX(i) + o, a.getY(i) + o, a.getZ(i) + o, a.getW(i) + o); } herd.geos.push(geo);
    const bones = names.map((n, k) => { const b = new THREE.Bone(); b.name = n; b.position.copy(rest[k]); return b; }); bones.forEach((b, k) => { if (parent[k] >= 0) bones[parent[k]].add(b); });
    const mesh = new THREE.Object3D(); mesh.name = c.id; mesh.add(bones[0]); herd.bones.push(...bones); herd.inv.push(...src.boneInverses.map((m) => m.clone()));
    const s = SCALE * c.s; mesh.scale.setScalar(s); mesh.rotation.order = 'YXZ'; group.add(mesh);
    const b = {}; for (const n of names) { b[n] = bones[BI[n]]; b[n].rotation.order = 'YXZ'; } b.head.scale.setScalar(c.head);
    const anchor = (bone, x, y, z) => { const o = new THREE.Object3D(), j = src.bones[BI[bone]]; let p = new THREE.Vector3(x, y, z); for (let q = j; q && q.isBone; q = q.parent) p.sub(q.position); o.position.copy(p); b[bone].add(o); return o; };
    const r = ctx.rng ? ctx.rng.fork ? ctx.rng.fork() : ctx.rng : Math.random;
    const D = { c, index, mesh, b, phase: r(), lead: r() < .5 ? 1 : -1, w1: 1.1 + r() * .7, w2: .7 + r() * .6, o1: r() * TAU, o2: r() * TAU, bank: 0, bankV: 0, yaw: 0, pitch: 0, look: 0, effort: 0, gl: 0, glA: 0, glT: 0, glD: 0, strike: 0, st: [0, 0, 0, 0],
      bitL: anchor('head', -.108, .590, -1.205), bitR: anchor('head', .108, .590, -1.205), ringL: anchor('chest', -.325, .05, -.03), ringR: anchor('chest', .325, .05, -.03), hoofs: ['h4L', 'h4R', 'f4L', 'f4R'].map((n) => b[n]) };
    return D;
  }
  { const g = mergeGeometries(herd.geos), ix = herd.main.concat(herd.light); g.setIndex(new THREE.BufferAttribute(herd.n > 65535 ? Uint32Array.from(ix) : Uint16Array.from(ix), 1)); const m = new THREE.SkinnedMesh(g, mat); m.name = 'herd'; m.frustumCulled = false; m.receiveShadow = Q > 0; m.bind(new THREE.Skeleton(herd.bones, herd.inv), new THREE.Matrix4());
    if (herd.light.length) lightShadow(m, herd.main.length, herd.light.length); else m.castShadow = true; group.add(m); for (const x of herd.geos) x.dispose(); }
  const bits = []; for (const D of deer) { if (D.c.side <= 0) { D.bitL.userData = { row: D.c.row, side: -1 }; bits.push(D.bitL); } if (D.c.side >= 0) { D.bitR.userData = { row: D.c.row, side: 1 }; bits.push(D.bitR); } }
  const bulb = new THREE.Object3D(); bulb.position.set(0, -.015, -.47); nose.b.head.add(bulb);
  const hitch = new THREE.Object3D(); hitch.name = 'hitch'; group.add(hitch);
  const halo = makeHalo(uni); group.add(halo);
  const lines = makeLines(ctx); lines.mesh.castShadow = Q > 1; group.add(lines.mesh);
  const dust = makeDust(ctx); if (Q) group.add(dust.mesh); let burstCd = 0; const spark = { n: 10 };

  // ---------------------------------------------------------------- the chain: one heading and one climb angle per row, fed from a delay line
  const N = 128, H = 1 / 120, tH = new Float32Array(N), tP = new Float32Array(N); let head = 0, acc = 0, heroK = 0, primed = false, lastZ = 0, lastX = 0, avx = 0, aax = 0, avy = 0, flareV = 0, flash = 0;
  const row = Array.from({ length: ROWS }, () => ({ h: 0, hv: 0, p: 0, pv: 0, c: new THREE.Vector3(), d: new THREE.Vector3(0, 0, -1), k: new THREE.Vector3() }));
  const S0 = { pos: new THREE.Vector3(0, 15, 0), vel: new THREE.Vector3(0, 0, -26) }, tmp = new THREE.Vector3();
  const late = (arr, t) => { const f = clamp(t / H, 0, N - 2), i = f | 0, a = arr[(head - i + N) % N], b = arr[(head - i - 1 + N) % N]; return a + (b - a) * (f - i); };
  function reset(S) { tH.fill(0); tP.fill(0); for (const r of row) r.h = r.hv = r.p = r.pv = 0; for (const D of deer) D.bank = D.bankV = D.effort = 0; avx = S.vel?.x || 0; aax = 0; primed = true; }

  function update(dt) {
    if (!(dt > 0)) dt = 0; dt = Math.min(dt, .05);
    const S = ctx.run?.sleigh || S0, P = S.pos || S0.pos, Ve = S.vel || S0.vel, v = Math.max(16, -Ve.z || 26), boost = +S.boost || 0; uni.uTime.value += dt;
    if (!primed || Math.abs(P.z - lastZ) > 40 || Math.abs(P.x - lastX) > 40) reset(S); lastZ = P.z; lastX = P.x;
    if (dt > 0) {
      const rawA = clamp((Ve.x - avx) / dt, -160, 160); avx = Ve.x; aax = damp(aax, rawA, 22, dt); avy = damp(avy, Ve.y || 0, 12, dt);
      const wantH = soft((Ve.x + aax * .10) / v * .95, .60), wantP = soft((avy + (S.pitch || 0) * 4) / v * 1.1, .30), beat = clamp(2.6 / v, .045, .11);
      acc += dt; while (acc >= H) { acc -= H; head = (head + 1) % N; tH[head] = wantH; tP[head] = wantP;
        for (let i = 0; i < ROWS; i++) { const r = row[i], w = i === 4 ? 15 : 13 - (3 - i) * .6, z = i === 4 ? .44 : .47, tg = late(tH, (4 - i) * beat) * (.92 + i * tune.hook); r.hv += (w * w * (tg - r.h) - 2 * z * w * r.hv) * H; r.h += r.hv * H; r.pv += (110 * (late(tP, (4 - i) * beat) - r.p) - 11.5 * r.pv) * H; r.p += r.pv * H; } }
    }
    heroK = damp(heroK, heroOn, 7, dt); let x = P.x, y = P.y + tune.lift - heroK * .5, z = P.z; for (let i = 0; i < ROWS; i++) { const r = row[i], L = (i ? tune.gap : tune.first + heroK * 3.2) * (1 + boost * .05), pp = r.p + (i ? tune.climb : 0), ch = Math.cos(r.h), cp = Math.cos(pp); r.d.set(Math.sin(r.h) * cp, Math.sin(pp), -ch * cp); x += r.d.x * L; y += r.d.y * L; z += r.d.z * L; r.c.set(x, y, z); r.k.copy(r.c).addScaledVector(r.d, -TUG); }
    if (dt > 0) for (const D of deer) step(D, dt, v, boost);
    // whatever we are parented to, the team itself lives in world space
    group.fresh(false); group.matrixAutoUpdate = false; if (group.parent) { group.parent.updateWorldMatrix(true, false); group.matrix.copy(group.parent.matrixWorld).invert(); } else group.matrix.identity();
    group.updateMatrixWorld(true);
    hitch.position.copy(row[0].k); hitch.position.y += .04; hitch.updateMatrixWorld(true); lines.update(deer, row, uni.uTime.value);
    // hooves strike sparks off the cold air
    burstCd -= dt; for (const D of deer) { if (!D.strike) continue; for (let i = 0; Q && i < 4; i++) if (D.strike & (1 << i)) { tmp.set(0, -.10, -.03).applyMatrix4(D.hoofs[i].matrixWorld); dust.emit(tmp, Ve, D.effort > .35 ? 7 : 3, D.effort); if (D.effort > .6 && burstCd <= 0 && ctx.fx?.sparkle && ctx.quality > 0) { burstCd = .4; try { ctx.fx.sparkle(tmp, spark); } catch { burstCd = 1e9; } } } D.strike = 0; }
    dust.update(uni.uTime.value);
    flareV = Math.max(0, flareV - dt * 2.6); const pulse = 1 + .10 * Math.sin(uni.uTime.value * 7.3) + .05 * Math.sin(uni.uTime.value * 17.1); uni.uBulb.value = (6 + flareV * 14) * pulse;
    halo.position.setFromMatrixPosition(bulb.matrixWorld); halo.updateMatrixWorld(true); halo.material.uniforms.uSize.value = 1.30 + flareV * 1.1; halo.material.uniforms.uPow.value = (.80 + flareV * 1.7) * pulse;
    flash = Math.max(0, flash - dt * 2.2); uni.uFlashCol.value.copy(flashBase).multiplyScalar(flash * flash); group.fresh();
  }

  function step(D, dt, v, boost) {
    const c = D.c, T = uni.uTime.value, r = row[c.row], q = row[Math.min(4, c.row + 1)], aheadH = c.row === 4 ? r.h + clamp(r.hv * .05, -.2, .2) : q.h, heading = r.h * .55 + aheadH * .45;
    // lean into the turn: how fast the heading swings, plus a share of the heading itself; the lean has its own springy body
    const lean = -.92 * Math.tanh(r.hv * .20 + r.h * .75); D.bankV += (170 * (lean - D.bank) - 2 * .46 * 13 * D.bankV) * dt; D.bank += D.bankV * dt;
    D.yaw = -heading * 1.06; D.pitch = r.p + tune.climb * .55; D.look = damp(D.look, clamp((late(tH, 0) - r.h) * -1.0 - r.hv * .045, -.55, .55), 12, dt);
    // everybody sneaks a look at the blast. The Nose and Patch do not look at explosions.
    if (D.glT > 0) { D.glT -= dt; } D.gl = damp(D.gl, D.glT > 0 && D.glT < D.glD ? D.glA : 0, D.glT > 0 ? 11 : 5, dt); const look = D.look + D.gl;
    D.effort = damp(D.effort, clamp(Math.abs(r.hv) * .17 + Math.abs(D.bankV) * .07 - .06, 0, 1), D.effort < .5 ? 16 : 4.5, dt);
    const e = D.effort, f = (1.80 + (v - 26) * .020 + boost * .7 + e * 1.3) * (1 + .03 * Math.sin(T * .9 + D.o1)) * (2.05 - c.s); D.phase += f * dt; const ph = D.phase, a = TAU * ph, amp = .94 + e * .16 + boost * .12;
    // --- body
    const side = c.side * tune.half * (1 + .05 * Math.sin(T * D.w2 + D.o2)), cy = Math.cos(D.yaw), sy = Math.sin(D.yaw), m = D.mesh, wob = .045;
    const surge = .15 * Math.sin(T * D.w1 * .8 + D.o2) + .05 * Math.cos(a - 1.2) + (c.side ? c.side * r.h * -.35 : 0);
    m.position.set(r.c.x + side * cy * Math.cos(D.bank * .5) + wob * Math.sin(T * D.w1 + D.o1) - sy * surge, r.c.y + side * Math.sin(D.bank) * .55 + .085 * Math.cos(a - TAU * .62) + wob * Math.sin(T * D.w2 * 1.7 + D.o2), r.c.z - side * sy - surge * cy);
    m.rotation.set(D.pitch + .075 * Math.cos(a - TAU * .45) + .03 + boost * .05, D.yaw, D.bank + .03 * Math.sin(T * D.w1 * 1.3 + D.o2) + .02 * Math.sin(a));
    // --- spine, neck, head
    const b = D.b, g = Math.cos(a), g2 = Math.cos(a - .5);
    b.hips.rotation.set(.215 * g * amp, clamp(-D.look * .25, -.2, .2), 0); b.chest.rotation.set(-.145 * g2 * amp, D.look * .30, 0); b.root.position.y = 0;
    b.neck1.rotation.set(-.12 * Math.cos(a - 3.3) - .10 - boost * .12, look * .45, -D.bank * .16); b.neck2.rotation.set(.11 * Math.cos(a - 3.9) - .03, look * .45, -D.bank * .20); b.head.rotation.set(.12 * Math.cos(a - .9) + .10 + boost * .06 - D.pitch * .4, look * .55, -D.bank * .24 + D.gl * .15); b.jaw.rotation.x = -.05 - .10 * e;
    const er = .30 + .22 * boost + .16 * Math.sin(a - 1.4) + .25 * e; b.earL.rotation.set(0, er, .10 * Math.sin(a - 2)); b.earR.rotation.set(0, -er, -.10 * Math.sin(a - 2.2));
    b.tail1.rotation.set(-.35 - .22 * Math.sin(a - .8) - .3 * e, clamp(D.bankV * .10, -.5, .5) + .12 * Math.sin(a * .5), 0); b.tail2.rotation.set(-.12 - .30 * Math.sin(a - 1.7), clamp(D.bankV * .12, -.6, .6), 0);
    // --- legs: hind pair pushes at 0, fore pair reaches half a stride later; scramble when it gets hairy
    const l = D.lead, j = e * .06; leg(D, b, 'h', 'L', ph + .045 * l + j * Math.sin(T * 31 + D.o1), amp, e, D.bank, -1); leg(D, b, 'h', 'R', ph - .045 * l + j * Math.sin(T * 27 + D.o2), amp, e, D.bank, 1);
    leg(D, b, 'f', 'L', ph + .5 + .055 * l + j * Math.sin(T * 29 + D.o2), amp, e, D.bank, -1); leg(D, b, 'f', 'R', ph + .5 - .055 * l + j * Math.sin(T * 33 + D.o1), amp, e, D.bank, 1);
  }
  const LEG = { hL: ['h1L', 'h2L', 'h3L', 'h4L'], hR: ['h1R', 'h2R', 'h3R', 'h4R'], fL: ['f1L', 'f2L', 'f3L', 'f4L'], fR: ['f1R', 'f2R', 'f3R', 'f4R'] };
  function leg(D, b, t, s, p, amp, e, bank, sx) {
    const q = LEG[t === 'h' ? (sx < 0 ? 'hL' : 'hR') : (sx < 0 ? 'fL' : 'fR')], A = t === 'h' ? K.h1 : K.f1, B = t === 'h' ? K.h2 : K.f2, C = t === 'h' ? K.h3 : K.f3, E = t === 'h' ? K.h4 : K.f4;
    const n = Math.floor(p - .12), li = (t === 'h' ? 0 : 2) + (sx > 0 ? 1 : 0); if (n !== D.st[li]) { D.st[li] = n; D.strike |= 1 << li; }
    const splay = sx * (.05 + e * .22 * (.6 + .4 * Math.sin(p * TAU))) + clamp(bank, -.8, .8) * -.18;
    b[q[0]].rotation.set(key(A, p) * amp, 0, splay); b[q[1]].rotation.x = key(B, p) * amp; b[q[2]].rotation.x = key(C, p) * amp; b[q[3]].rotation.x = key(E, p) * amp;
  }

  const flashBase = new THREE.Color(1, .62, .22);
  ctx.bus?.on?.('shock', (s) => { if (!s?.pos) return; tmp.copy(s.pos).sub(nose.mesh.position); const d = tmp.length(); uni.uFlashDir.value.copy(tmp).normalize(); flash = Math.max(flash, clamp((s.strength || 1) * 20 / (d + 14), 0, 1));
    for (const D of deer) { if (D.c.bulb || D.c.id === 'Patch' || d > 60) continue; const dx = s.pos.x - D.mesh.position.x, dz = s.pos.z - D.mesh.position.z; D.glA = clamp(Math.atan2(-dx, -dz) - D.yaw, -.85, .85); D.glD = .55 + .35 * Math.abs(Math.sin(D.o1)); D.glT = D.glD + .02 + .16 * Math.abs(Math.sin(D.o2)); } if (s.kind === 'coal') flashBase.setRGB(1, .36, .10); else flashBase.setRGB(1, .66, .26); });

  ctx.bus?.on?.('lock', (e) => { if (e?.house) flareV = Math.max(flareV, .45); }); ctx.bus?.on?.('toss', () => { flareV = Math.max(flareV, .8); });
  let heroOn = 0; ctx.bus?.on?.('hero:shot', (e) => { heroOn = e?.on ? 1 : 0; });
  const team = { group, bits, hitch, deer, tune, update, nose: (out) => out.setFromMatrixPosition(bulb.matrixWorld), flare: (p = 1) => { flareV = Math.max(flareV, p); } };
  quiet(group); update(0); return team;
}

// ---------------------------------------------------------------- per-animal paint: coat tint, own red glow for the Nose
function paint(geo, c) {
  const a = geo.attributes.color, p = geo.attributes.position, uv = geo.attributes.uv, n = geo.attributes.normal, t = c.tint;
  for (let i = 0; i < a.count; i++) {
    const m = Math.round(a.getW(i) * 15); if (m !== 0) continue;
    const r = a.getX(i), g = a.getY(i), b = a.getZ(i), l = Math.min(1, (r + g + b) * .62), k = 1 - l * .75;      // cream stays cream
    a.setXYZ(i, Math.min(1, r * lerp(1, t[0], k)), Math.min(1, g * lerp(1, t[1], k)), Math.min(1, b * lerp(1, t[2], k)));
    if (c.bulb) { const dx = -p.getX(i), dy = .650 - p.getY(i), dz = -1.42 - p.getZ(i), d = Math.hypot(dx, dy, dz) + 1e-4, f = Math.max(0, (dx * n.getX(i) + dy * n.getY(i) + dz * n.getZ(i)) / d + .25); uv.setXY(i, f * .030 / (d * d + .02), 0); }
  }
  a.needsUpdate = true; uv.needsUpdate = true;
}

// ---------------------------------------------------------------- one material for everything
function makeMaterial(ctx, uni) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9, metalness: 0 });
  try { mat.envMap = makeEnv(ctx.renderer); mat.envMapIntensity = 1; } catch (e) { /* no env, fine */ }
  const lite = ctx.quality === 0; mat.customProgramCacheKey = () => 'herd' + (lite ? 0 : 1);
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uni);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest; varying vec3 vRestN; varying vec2 vSt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position; vRestN = normal; vSt = uv;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vRest; varying vec3 vRestN; varying vec2 vSt; uniform float uBulb; uniform vec3 uFlashDir; uniform vec3 uFlashCol;
const float RGH[11] = float[11](.88,.48,.26,.62,.42,.08,.30,.35,.10,.80,.55);
float h31(vec3 p){ p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float vn(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
int mid = int(vColor.a * 15. + .5); vec3 rn = normalize(vRestN); float frost = 0.;
float furH = 0., foot = length(fwidth(vRest));
if (mid == 0) { float down = max(smoothstep(-.22, -.42, vRest.y), smoothstep(-.46, -.62, vRest.z) * smoothstep(-1.02, -.9, vRest.z)); vec3 q = mix(vec3(52., 34., 12.), vec3(52., 11., 46.), down); float a1 = vn(vRest * q), a2 = vn(vRest * q * 2.3 + 7.); furH = mix(.5, a1 * .58 + a2 * .42, 1. - smoothstep(.02, .07, foot)); furH = furH * furH * (3. - 2. * furH); diffuseColor.rgb *= .70 + .58 * furH; }
if (mid == 0 || mid == 3) { float n = vn(vRest * vec3(10., 10., 5.)) * .62 + vn(vRest * vec3(30., 30., 11.)) * .38; frost = mid == 3 ? smoothstep(.72, .98, rn.y * .78 + n * .46) * .8 : smoothstep(.72, 1.14, rn.y * .74 + n * .46) * smoothstep(.16, .30, vRest.y) * smoothstep(-1.12, -1.02, vRest.z) * .52; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.74, .84, 1.), frost); }
if (mid == 1) { float e = abs(vSt.y); float dash = smoothstep(.25, .35, abs(fract(vSt.x * 26.) - .5) * 1.0 + .12); float st = smoothstep(.10, .05, abs(e - .74)) * dash; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.95, .74, .36), st * .85); diffuseColor.rgb *= .85 + .3 * vn(vRest * 40.); }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(RGH[mid], .8, frost);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = mid == 2 ? 1. : 0.;')
      .replace('#include <emissivemap_fragment>', `if (mid == 7) { float f = max(0., dot(normal, normalize(vViewPosition))); diffuseColor.rgb = vec3(.55, .01, .01); totalEmissiveRadiance += vec3(1., .010, .006) * uBulb * (.30 + .75 * f * f); }
if (mid == 8) { float f = 1. - max(0., dot(normal, normalize(vViewPosition))); totalEmissiveRadiance += vec3(1., .34, .05) * (.10 + .55 * f * f); }
if (mid == 0) totalEmissiveRadiance += diffuseColor.rgb * vec3(1., .05, .03) * vSt.x * uBulb;`)
      .replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\niblIrradiance *= .45; radiance *= mid == 0 ? .25 : mid == 8 ? .55 : 1.;')
      .replace('#include <opaque_fragment>', `{ if (mid != 2 && mid != 7 && mid != 5) outgoingLight += diffuseColor.rgb * vec3(.40, .34, .33) * (.35 + .65 * max(0., dot(normal, normalize(vViewPosition))));
vec3 Nw = inverseTransformDirection(normal, viewMatrix); float fr = 1. - max(0., dot(normal, normalize(vViewPosition))); float rim = pow(fr, 2.6) * smoothstep(-.35, .75, Nw.y);
outgoingLight += (diffuseColor.rgb * .75 + .10) * vec3(.52, .70, 1.15) * rim * (mid == 0 ? 1.15 : .35);
outgoingLight += (diffuseColor.rgb + .06) * uFlashCol * max(0., (dot(Nw, uFlashDir) + .3) / 1.3) * (.35 + 2.2 * pow(fr, 1.8)); }
#include <opaque_fragment>`);
    if (lite) { const cut = (a, b) => { if (!s.fragmentShader.includes(a)) console.warn('herd: lite shader', a); s.fragmentShader = s.fragmentShader.replace(a, b); }; cut(/if \(mid == 0\) \{ float down = [^\n]*\n/.exec(s.fragmentShader)?.[0], ''); cut('float n = vn(vRest * vec3(10., 10., 5.)) * .62 + vn(vRest * vec3(30., 30., 11.)) * .38;', 'float n = .5;'); cut(' diffuseColor.rgb *= .85 + .3 * vn(vRest * 40.);', ''); }
  };
  return mat;
}
function makeEnv(renderer) {     // a tiny night sky to reflect in the brass: moon, blue dome, warm windows below
  const s = new THREE.Scene(), g = new THREE.SphereGeometry(20, 24, 16), c = new Float32Array(g.attributes.position.count * 3), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const y = p.getY(i) / 20, u = Math.max(0, y), d = Math.max(0, -y), h = Math.pow(1 - Math.abs(y), 6); c[i * 3] = .05 + .10 * u + .20 * d + h * .55; c[i * 3 + 1] = .09 + .17 * u + .22 * d + h * .34; c[i * 3 + 2] = .24 + .42 * u + .38 * d + h * .20; }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3)); s.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  const blob = (x, y, z, r, col, k) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(k) })); m.position.set(x, y, z); s.add(m); };
  blob(-8, 13, 6, 2.6, 0xcfe0ff, 22); for (let i = 0; i < 9; i++) { const a = i / 9 * TAU; blob(Math.cos(a) * 15, -3.5 - (i % 3), Math.sin(a) * 15, 1.3, 0xffa94a, 9); }
  const pm = new THREE.PMREMGenerator(renderer), t = pm.fromScene(s, .02).texture; pm.dispose(); s.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); }); return t;
}
function makeHalo() {
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uSize: { value: 1.2 }, uPow: { value: 1 } },
    vertexShader: `#include <common>
#include <bend_pars>
varying vec2 q; uniform float uSize; void main(){ q = position.xy * 2.; vec3 c = bendWorld((modelMatrix * vec4(0.,0.,0.,1.)).xyz); vec4 mv = viewMatrix * vec4(c, 1.); mv.xyz += vec3(position.xy * uSize, 0.) - normalize(mv.xyz) * .9; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: 'varying vec2 q; uniform float uPow; void main(){ float r = length(q); float a = pow(max(0., 1. - r), 2.6) * .8; gl_FragColor = vec4(vec3(1., .06, .035) * a * uPow, a); }' });
  const h = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m); h.frustumCulled = false; h.renderOrder = 5; h.name = 'noseHalo'; return h;
}

// ---------------------------------------------------------------- hoof sparks: a ring buffer of additive points, all motion in the vertex shader
function makeDust(ctx) {
  const N = 640, g = new THREE.BufferGeometry(), P = new Float32Array(N * 3), V = new Float32Array(N * 3), T = new Float32Array(N * 2).fill(-99); let at = 0, dirty = false, now = 0, seed = 1;
  const pa = new THREE.BufferAttribute(P, 3).setUsage(THREE.DynamicDrawUsage), va = new THREE.BufferAttribute(V, 3).setUsage(THREE.DynamicDrawUsage), ta = new THREE.BufferAttribute(T, 2).setUsage(THREE.DynamicDrawUsage); g.setAttribute('position', pa); g.setAttribute('aVel', va); g.setAttribute('aT', ta);
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uT: { value: 0 }, uH: { value: 900 } },
    vertexShader: `#include <common>
#include <bend_pars>
attribute vec3 aVel; attribute vec2 aT; uniform float uT, uH; varying float vA; varying float vS;
void main(){ float a = uT - aT.x, life = .55 + aT.y * .55, k = a / life; if (a < 0. || k > 1.) { gl_Position = vec4(2., 2., 2., 1.); gl_PointSize = 0.; return; }
vec3 w = position + aVel * (1. - exp(-a * 1.6)) / 1.6 + vec3(sin(uT * 7. + aT.y * 40.) * .05, -1.1 * a * a, 0.); vec4 mv = viewMatrix * vec4(bendWorld(w), 1.); gl_Position = projectionMatrix * mv; vS = aT.y; float tw = .55 + .45 * sin(uT * 38. + aT.y * 90.);
vA = (1. - k) * (1. - k) * tw * smoothstep(0., .04, a); gl_PointSize = clamp((.05 + .09 * fract(aT.y * 7.3)) * projectionMatrix[1][1] * uH * .5 / -mv.z, 2., 15.); }`,
    fragmentShader: `varying float vA; varying float vS; void main(){ vec2 q = gl_PointCoord * 2. - 1.; float r = dot(q, q); if (r > 1.) discard; float c = exp(-r * 7.) + .5 * max(0., 1. - 9. * abs(q.x * q.y)) * exp(-r * 4.); vec3 col = mix(vec3(1., .72, .26), vec3(.72, .86, 1.), step(.72, fract(vS * 13.7))); gl_FragColor = vec4(col * c * vA * 4.2, 1.); }` });
  const mesh = new THREE.Points(g, m); mesh.frustumCulled = false; mesh.name = 'hoofSparks'; mesh.renderOrder = 4;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  return { mesh, emit(p, vel, n, e) { for (let i = 0; i < n; i++) { const k = at * 3; P[k] = p.x + (rnd() - .5) * .08; P[k + 1] = p.y + (rnd() - .5) * .05; P[k + 2] = p.z + (rnd() - .5) * .10; const f = .62 + rnd() * .22; V[k] = vel.x * f + (rnd() - .5) * (1.2 + e * 3); V[k + 1] = (vel.y || 0) * f + (rnd() - .25) * (1 + e * 2); V[k + 2] = vel.z * f + rnd() * 1.5; T[at * 2] = now; T[at * 2 + 1] = rnd(); at = (at + 1) % N; } dirty = true; },
    update(t) { now = t; m.uniforms.uT.value = t; m.uniforms.uH.value = ctx.renderer?.domElement.height || 900; if (dirty) { pa.needsUpdate = va.needsUpdate = ta.needsUpdate = true; dirty = false; } } };
}

// ---------------------------------------------------------------- the gangline: one centre rope, a tug from every animal, two traces to the Nose
function makeLines() {
  const SIDES = 5, runs = []; for (let i = 0; i < 4; i++) runs.push({ t: 'c', n: 7 }); for (let i = 0; i < 8; i++) runs.push({ t: 'tug', n: 6, i }); runs.push({ t: 'nl', n: 8 }, { t: 'nr', n: 8 });
  let vc = 0, ic = 0; for (const r of runs) { r.v = vc; vc += (r.n + 1) * SIDES; ic += r.n * SIDES * 6; }
  const pos = new Float32Array(vc * 3), nor = new Float32Array(vc * 3), idx = new Uint16Array(ic); let k = 0;
  for (const r of runs) for (let i = 0; i < r.n; i++) for (let j = 0; j < SIDES; j++) { const a = r.v + i * SIDES + j, b = r.v + i * SIDES + (j + 1) % SIDES, c = a + SIDES, d = b + SIDES; idx[k++] = a; idx[k++] = c; idx[k++] = b; idx[k++] = b; idx[k++] = c; idx[k++] = d; }
  const g = new THREE.BufferGeometry(); const pa = new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage), na = new THREE.BufferAttribute(nor, 3).setUsage(THREE.DynamicDrawUsage); g.setAttribute('position', pa); g.setAttribute('normal', na); g.setIndex(new THREE.BufferAttribute(idx, 1));
  const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x9c1a1c, roughness: .55, emissive: 0x240305 })); mesh.frustumCulled = false; mesh.castShadow = true; mesh.name = 'gangline';
  const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), cos = [], sin = []; for (let j = 0; j < SIDES; j++) { cos.push(Math.cos(j / SIDES * TAU)); sin.push(Math.sin(j / SIDES * TAU)); }
  function run(r, a, b, sag, rad, t) {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, L = Math.hypot(dx, dy, dz) || 1, tx = dx / L, ty = dy / L, tz = dz / L; let sx = -tz, sz = tx; const sl = Math.hypot(sx, sz) || 1; sx /= sl; sz /= sl; const ux = -sz * ty, uy = sz * tx - sx * tz, uz = sx * ty;
    for (let i = 0; i <= r.n; i++) { const f = i / r.n, s = Math.sin(f * Math.PI), x = a.x + dx * f, y = a.y + dy * f - s * (sag + .03 * Math.sin(t * 13 + r.v)), z = a.z + dz * f; for (let j = 0; j < SIDES; j++) { const q = (r.v + i * SIDES + j) * 3, cx = cos[j] * sx + sin[j] * ux, cyy = sin[j] * uy, cz = cos[j] * sz + sin[j] * uz; nor[q] = cx; nor[q + 1] = cyy; nor[q + 2] = cz; pos[q] = x + cx * rad; pos[q + 1] = y + cyy * rad; pos[q + 2] = z + cz * rad; } }
  }
  return { mesh, update(deer, row, t) {
    for (let i = 0; i < 4; i++) run(runs[i], row[i].k, row[i + 1].k, .05, .026, t);
    for (let i = 0; i < 8; i++) { const D = deer[i]; A.setFromMatrixPosition((D.c.side < 0 ? D.ringR : D.ringL).matrixWorld); run(runs[4 + i], row[D.c.row].k, A, .06, .018, t); }
    A.setFromMatrixPosition(deer[8].ringL.matrixWorld); B.setFromMatrixPosition(deer[8].ringR.matrixWorld); run(runs[12], row[4].k, A, .04, .018, t); run(runs[13], row[4].k, B, .04, .018, t); pa.needsUpdate = na.needsUpdate = true;
  } };
}

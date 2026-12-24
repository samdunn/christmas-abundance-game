// Puts an unlockable sleigh together from its files: src/hero/sleighs/<id>.js (paint, moving parts, behaviour) and assets/sleighs/<id>-q*.bin (shapes, thinned
// offline). It hands hero.js the same things as the classic sleigh, so handling, load physics, seat and reins are the same for all. One skinned mesh, one picture.
//   def = { id, atlas: { w, h, cells }, bones: [[name, parent, [x, y, z]]], swing: { bone: { len, c, max, drag } }, presents(add), papers, anchors, halos, reins,
//           paint(P), build(K) (offline only), react(M, s, dt) }
// Lamps: 31 lights that any piece can carry (K.lamp). M.lamp(n, level, r, g, b): the piece shows its own colour times that. Halos are the soft light around them.
import * as THREE from 'three';
import { air } from '../core/warm.js';
import { SH, SACK_BASE, boneY, heroEnv, loadShapes, lightShadow, presentPaper, grainTexture, ENV_PARS, freeModel } from './sleigh-model.js';
const V3 = THREE.Vector3, M4 = THREE.Matrix4, clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp, LAMPS = 32, FILL = .13;   // lamp 0 = no lamp: a breath of fill light, strongest on what faces the camera behind, because the moon always stands ahead
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));

// what things are made of: metalness, roughness, half the share of reflections. set 0 is drawn with a clear coat on strong machines
export const SURFACES = {
  coat: { mat: [0, .44, .26], set: 0 }, candy: { mat: [.42, .36, .5], set: 0 }, enamel: { mat: [0, .36, .34], set: 0 },
  gold: { mat: [.9, .3, 1], set: 1 }, brass: { mat: [.6, .42, .7], set: 1 }, chrome: { mat: [.96, .18, 1], set: 1 }, steel: { mat: [.8, .42, .8], set: 1 },
  wood: { mat: [0, .62, .2], set: 1 }, leather: { mat: [0, .55, .24], set: 1 }, cloth: { mat: [0, .95, .12], set: 1 }, rubber: { mat: [0, .75, .16], set: 1 }, matte: { mat: [0, .88, .17], set: 1 }, glass: { mat: [0, .14, .6], set: 1 }, bulb: { mat: [0, .3, .3], set: 1 },
};
const smoothOnes = new Set(['candy', 'enamel', 'chrome', 'glass', 'bulb']); export const plain = (s) => smoothOnes.has(s);   // no brush grain on these

function lit(m, key, lamps) {
  m.onBeforeCompile = (s) => { s.uniforms.uLamp = lamps;
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute vec4 aMat; varying vec3 vMat, vLamp; uniform vec3 uLamp[${LAMPS}];`).replace('#include <begin_vertex>', '#include <begin_vertex>\nvMat = aMat.xyw; int li = int(aMat.z * 255. + .5); vLamp = uLamp[li]; if (li == 0) vLamp *= .55 + .75 * max(0., normal.z);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vMat, vLamp;').replace('#include <envmap_physical_pars_fragment>', ENV_PARS('vMat.z')).replace('#include <bumpmap_pars_fragment>', THREE.ShaderChunk.bumpmap_pars_fragment.replaceAll('bumpScale *', 'bumpScale * mix(1.2, .3, vMat.x) *'))
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor *= vMat.y;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vMat.x;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vLamp * diffuseColor.rgb;');
  }; m.customProgramCacheKey = () => 'look-' + key; return m;
}

// seven big parcels, each a third of the body wide: three at the back, three taller ones behind the seat, one on top
function pile(add, { y, yf = y, back, front, w = 1 }) {   // yf: how high the deck is behind the seat
  const z1 = back + .29, z0 = front - .29, hz = Math.min(.38, (z1 - z0) / 4 - .01), X = .735 * w, W = .35 * w, row = (y, z, L) => L.map(([style, h, yaw, pop], i) => add(style, 'deck', [(i - 1) * X, y, z], [W, h, hz], yaw, { pop }));
  row(y, z1 - hz, [[0, .31, .05], [2, .36, -.03], [3, .32, -.06]]); const f = row(yf, z0 + hz, [[4, .37, -.05, true], [1, .31, .04], [0, .35, .06, true]]); add(3, f[1], [.02, .62, 0], [.28 * w, .21, hz * .78], -.22, { pop: true });
}

export async function createLook(ctx, def) {
  const q = clamp(ctx.quality ?? 2, 0, 2) | 0, env = heroEnv(ctx.renderer), aniso = Math.min(q ? 8 : 2, ctx.renderer.capabilities.getMaxAnisotropy()), rng = ctx.rng?.fork ? ctx.rng.fork() : Math.random;
  const tex = (c) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso; return t; };
  const [{ head, A }, picture] = await Promise.all([loadShapes(q, `sleighs/${def.id}`), import('./sleigh-paint.js').then((m) => m.paintLook(def, q ? 1 : .5, air))]);
  const lampV = Array.from({ length: LAMPS }, () => new V3()).map((v, i) => i ? v : v.setScalar(FILL)), lamps = { value: lampV }, map = tex(picture), grain = q ? grainTexture() : null; if (grain) { grain.channel = 1; grain.repeat.multiplyScalar(16); }
  const skin = { color: new THREE.Color(2, 2, 2), vertexColors: true, envMap: env, map, ...(q ? { roughnessMap: grain, bumpMap: grain } : {}) }, mats = { reins: new THREE.MeshStandardMaterial({ color: def.reins ?? 0x9c2b22, roughness: .5, envMap: env, envMapIntensity: .6 }) };
  const rest = lit(new THREE.MeshStandardMaterial({ ...skin, roughness: q ? 1 : .8, envMapIntensity: 2 }), 'all' + q, lamps); mats.all = rest;
  if (q === 2) mats.coat = lit(new THREE.MeshPhysicalMaterial({ ...skin, roughness: 1, bumpScale: .6, clearcoat: .6, clearcoatRoughness: .2, envMapIntensity: 2 }), 'coat', lamps);

  // ---------------------------------------------------------------- one set of points, one skeleton
  const attr = (k) => new THREE.BufferAttribute(A[k].a, A[k].size, A[k].norm), three = (k) => new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(A[k].a, 4), 3, 0, true);
  const P0 = new Float32Array(A.pos.a.length); for (let i = 0; i < P0.length; i++) P0[i] = A.pos.a[i] * 8 / 32767;
  const shared = { position: new THREE.BufferAttribute(P0, 3), normal: three('normal'), color: three('color'), uv: attr('uv'), skinIndex: attr('skinIndex'), skinWeight: attr('skinWeight'), aMat: attr('aMat') }, index = attr('index'); if (grain) shared.uv1 = attr('uv1');
  const root = new THREE.Group(), free = new THREE.Group(), B = { hull: root }; root.name = 'sleigh'; free.name = 'toys';   // 'free' parts ride with the load, not with the hull
  const all = [root]; for (const [name, parent, p, r] of def.bones) { const o = new THREE.Object3D(); o.name = name; o.position.set(...p); if (r) o.rotation.set(...r); (parent === 'free' ? free : B[parent || 'hull']).add(o); B[name] = o; all.push(o); }
  const pendulums = Object.entries(def.swing || {}).map(([k, s]) => ({ node: B[k], pos: B[k].position.clone(), len: .6, c: 1, max: 1, drag: .3, ...s }));
  const skeleton = new THREE.Skeleton(all, all.map(() => new M4())), loadMeshes = [], total = head.main[0] + head.main[1];
  const part = (name, mat, start, count, light) => { const g = new THREE.BufferGeometry(); for (const k in shared) g.setAttribute(k, shared[k]); g.setIndex(index); const m = new THREE.SkinnedMesh(g, mat); m.name = name; m.frustumCulled = false; m.receiveShadow = q > 0; m.bind(skeleton, new M4()); m.userData.lightFrom = total; lightShadow(m, count, light, start); loadMeshes.push(m); };
  if (q === 2) { part('sleigh-coat', mats.coat, 0, head.main[0], 0); part('sleigh', mats.all, head.main[0], head.main[1], head.light); } else part('sleigh', mats.all, 0, total, head.light);

  // ---------------------------------------------------------------- the load: same presents, same physics, lower stacks
  const presents = [], add = (style, parent, home, half, yaw = 0, o = {}) => { presents.push({ style, parent, home, half, yaw, pivot: .92, ...o }); return presents.length - 1; }; def.presents(add, (o) => pile(add, o));
  const wrap = presentPaper(env, tex, def.papers), P = wrap.papers, pg = new THREE.BufferGeometry(); for (const k of ['position', 'normal', 'aTint', 'uv']) pg.setAttribute(k, attr('p.' + k)); pg.setIndex(attr('p.index'));
  const boxes = presents.filter((p) => !p.toy), slot = presents.map((p) => p.toy ? -1 : boxes.indexOf(p)), toys = presents.map((p) => p.toy ? B[p.toy] : null);
  const cell = new Float32Array(boxes.length * 2), rib = new Float32Array(boxes.length * 3), rc = new THREE.Color(); boxes.forEach((p, i) => { cell.set(wrap.cell(p.style), i * 2); rc.set(P[p.style][1]).toArray(rib, i * 3); }); pg.setAttribute('aCell', new THREE.InstancedBufferAttribute(cell, 2)); pg.setAttribute('aRib', new THREE.InstancedBufferAttribute(rib, 3));
  const load = new THREE.InstancedMesh(pg, wrap.mat, boxes.length); load.name = 'load'; load.frustumCulled = false; load.receiveShadow = q > 0; load.instanceMatrix.setUsage(THREE.DynamicDrawUsage); lightShadow(load, head.present[0], head.present[1]); if (boxes.length) loadMeshes.push(load);
  const sM = new M4(), sizes = presents.map((p) => new M4().makeScale(p.half[0] * 2, p.half[1] * 2, p.half[2] * 2));
  const hop = new Float32Array(presents.length), setPresent = (i, m) => { const t = toys[i]; if (t) { m.decompose(t.position, t.quaternion, t.scale); t.position.y += hop[i]; return; } sM.multiplyMatrices(m, sizes[i]); sM.elements[13] += hop[i]; load.setMatrixAt(slot[i], sM); }, commitPresents = () => { load.instanceMatrix.needsUpdate = true; };

  // ---------------------------------------------------------------- light around the lamps, small particles
  const halos = (def.halos || []).slice(0, 16), glow = q && halos.length ? haloMesh(halos, B, lampV) : null; if (glow) loadMeshes.push(glow.mesh);
  const fx = def.fx ? particles(q ? 220 : 90, rng) : null; if (fx) loadMeshes.push(fx.mesh);

  const hitchNodes = [-1, 1].map((s) => { const o = new THREE.Object3D(); const h = def.hitch || [.8, 0, -2.05]; o.position.set(s * h[0], h[1], h[2]); root.add(o); return o; });
  const anchors = { santa: new V3(0, 1.28, -.72), santaScale: 1.22, team: new V3(0, .1, -3.1), scuttle: B.scuttle ? B.scuttle.position.clone().add(new V3(0, .5, 0)) : new V3(-1.7, 1.95, 1.78), hopper: new V3(1.2, 1.9, 1.7), hitchNodes, streamers: [], runners: [new V3(-1, -.78, 2.4), new V3(1, -.78, 2.4)] };
  if (def.anchors) for (const k in def.anchors) anchors[k] = def.anchors[k];

  // ---------------------------------------------------------------- behaviour
  const M = { q, bones: B, time: 0, rng, mem: {}, damp, fx, hop, load: presents,   // hop[i]: extra height of load[i]
     lamp(n, k, r = 1, g = 1, b = 1) { lampV[n + 1].set(k * r, k * g, k * b); }, level: (n) => lampV[n + 1].x,
    // a value that follows its goal and tells how far it got: M.ease('door', on ? 1 : 0, 6, dt)
    ease(k, to, speed, dt) { const v = M.mem[k] ?? 0; return M.mem[k] = damp(v, to, speed, dt); } };
  const J = { s: 0, sv: 0 }, S = { streak: 0, hit: 0, coal: 0, wrong: 0, broke: 0, boost: 0, bank: 0, dive: 0, climb: 0, speed01: 0, acc: new V3() }, once = { hit: 0, coal: 0, wrong: 0, broke: 0 };
  const bus = ctx.bus, off = [bus?.on?.('hit', (e) => { const good = e.verdict === 'cheer' || e.verdict === 'wreck'; if (!good) once.wrong++; else if (e.kind === 'coal') once.coal++; else once.hit++; }), bus?.on?.('combo:lost', () => { once.broke++; })];
  // react({ streak, hit, coal, boost, bank, dive, climb, broke }, dt): called every frame by update(); a picker or a test page can call it with its own values
  const react = (s, dt) => { M.time += dt; def.react?.(M, s, dt); };
  const model = { root, id: def.id, materials: mats, env, quality: q, anchors, sack: { mesh: free, bones: boneY.map(() => new THREE.Object3D()), boneY, height: SH, base: SACK_BASE.clone(), leanZ: 0 }, presents, setPresent, commitPresents, loadMeshes, pendulums, lamps: lampV, react, auto: true, dispose() { off.forEach((f) => f?.()); freeModel(this); },
    afterMatrices() { glow?.follow(); },
    kickScuttle(p) { J.sv += 3 * p; }, kickHopper() {},
    update(dt, o) {
      const n = Math.max(1, Math.ceil(dt * 120)), h = dt / n; for (let i = 0; i < n; i++) { J.sv += (-260 * J.s - 6 * J.sv + o.acc.x * .5) * h; J.s += J.sv * h; } if (B.scuttle) B.scuttle.rotation.z = clamp(J.s, -.3, .3);
      if (model.auto) { const R = ctx.run, F = R.sleigh, p = F.pitch || 0; S.streak = R.active ? R.combo || 0 : 99;   /* on the title, in the picker and at sunrise everything is lit */ for (const k in once) { S[k] = once[k]; once[k] = 0; } S.boost = o.boost; S.bank = F.bank || 0; S.dive = clamp(-p * 3, 0, 1); S.climb = clamp(p * 3, 0, 1); S.speed01 = o.speed01; S.acc.copy(o.acc); react(S, dt); }
      fx?.update(dt, o);
    } };
  react(S, 1 / 60); return model;
}

// ------------------------------------------------------------------ halos: one soft disc per lamp, coloured by it. [bone, [x, y, z], lamp, size, '#colour']
function haloMesh(list, B, lampV) {
  const n = list.length, p = new Float32Array(n * 12), c = new Float32Array(n * 12), t = new Float32Array(n * 12), idx = [], col = list.map((h) => new THREE.Color(h[4])), off = list.map((h) => new V3(...h[1]));
  list.forEach((h, i) => { [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([x, y], k) => { c.set([x, y, h[3]], (i * 4 + k) * 3); }); const o = i * 4; idx.push(o, o + 1, o + 2, o, o + 2, o + 3); });
  const g = new THREE.BufferGeometry(), a = new THREE.BufferAttribute(p, 3).setUsage(THREE.DynamicDrawUsage), b = new THREE.BufferAttribute(t, 3).setUsage(THREE.DynamicDrawUsage); g.setAttribute('position', a); g.setAttribute('corner', new THREE.BufferAttribute(c, 3)); g.setAttribute('tint', b); g.setIndex(idx);
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: 'attribute vec3 corner, tint; varying vec2 q; varying vec3 vT;\n#include <bend_pars>\nvoid main(){ q = corner.xy; vT = tint; vec4 v = viewMatrix * vec4(bendWorld(position), 1.); v.xy += corner.xy * corner.z; v.z += .15; gl_Position = projectionMatrix * v; }', fragmentShader: 'varying vec2 q; varying vec3 vT; void main(){ float r = min(1., length(q)), a = mix(mix(1., .4, smoothstep(0., .22, r)), 0., smoothstep(.15, 1., r)); a *= a; gl_FragColor = vec4(vT * a, a); }' });
  const mesh = new THREE.Mesh(g, m); mesh.name = 'lamp-glow'; mesh.frustumCulled = false; mesh.renderOrder = 2; const v = new V3();
  return { mesh, follow() { for (let i = 0; i < n; i++) { const h = list[i], L = lampV[h[2] + 1], C = col[i]; v.copy(off[i]).applyMatrix4(B[h[0]].matrixWorld); for (let k = 0; k < 4; k++) { const o = (i * 4 + k) * 3; p[o] = v.x; p[o + 1] = v.y; p[o + 2] = v.z; t[o] = C.r * L.x * .16; t[o + 1] = C.g * L.y * .16; t[o + 2] = C.b * L.z * .16; } } a.needsUpdate = b.needsUpdate = true; } };
}

// ------------------------------------------------------------------ paper squares, soot, spray, steam: a ring of small cards, born on the sleigh, left behind in the air. Not drawn while there are none
function particles(N, rng) {
  const born = new Float32Array(N * 16), vel = new Float32Array(N * 16), look = new Float32Array(N * 16), corner = new Float32Array(N * 8), idx = []; born.fill(-99);
  for (let i = 0; i < N; i++) { corner.set([-1, -1, 1, -1, 1, 1, -1, 1], i * 8); const o = i * 4; idx.push(o, o + 1, o + 2, o, o + 2, o + 3); }
  const g = new THREE.BufferGeometry(), at = (a, n) => { const b = new THREE.BufferAttribute(a, n).setUsage(THREE.DynamicDrawUsage); return b; }, a0 = at(born, 4), a1 = at(vel, 4), a2 = at(look, 4); g.setAttribute('aP', a0); g.setAttribute('aV', a1); g.setAttribute('aL', a2); g.setAttribute('corner', new THREE.BufferAttribute(corner, 2)); g.setIndex(idx);
  // aP: where it was born (group space at that moment) and when; aV: speed and how long it lives; aL: colour and kind (0 paper, 1 cloud) + size
  const U = { uT: { value: 0 }, uO: { value: new V3() } }, m = new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: 'attribute vec4 aP, aV, aL; attribute vec2 corner; uniform float uT; uniform vec3 uO; varying vec4 vC; varying vec3 vQ;\n#include <bend_pars>\nvoid main(){ float t = uT - aP.w, l = aV.w, k = clamp(t / l, 0., 1.), kind = floor(aL.w), sz = fract(aL.w), s = fract(aP.w * 91.7 + aP.x * 13.1); vec3 p = aP.xyz - uO; float dr = kind > .5 ? 2.2 : 1.1; p += aV.xyz * (1. - exp(-dr * t)) / dr; p.y -= kind > .5 ? -.35 * t : 1.5 * t * t; float r = sz * (kind > .5 ? .6 + 2.4 * k : 1.) * step(0., t) * step(t, l); vec4 w = modelMatrix * vec4(p, 1.); vec4 v = viewMatrix * vec4(bendWorld(w.xyz), 1.); float a = s * 6.3 + t * (kind > .5 ? .6 : 9. * (s - .5)), f = kind > .5 ? 1. : .25 + .75 * abs(cos(t * (7. + 6. * s) + s * 20.)); vec2 q = mat2(cos(a), sin(a), -sin(a), cos(a)) * (corner * vec2(1., f)); v.xy += q * r; gl_Position = projectionMatrix * v; vQ = vec3(corner, kind); vC = vec4(aL.rgb * (kind > .5 ? 1. : .55 + .6 * f), kind > .5 ? (1. - k) * (1. - k) * .75 : 1. - smoothstep(.8, 1., k)); }',
    fragmentShader: 'varying vec4 vC; varying vec3 vQ; void main(){ float a = vQ.z > .5 ? smoothstep(1., .1, length(vQ.xy)) : 1.; gl_FragColor = vec4(vC.rgb, vC.a * a); if (gl_FragColor.a < .01) discard; }' });
  const mesh = new THREE.Mesh(g, m); mesh.name = 'sleigh-fx'; mesh.frustumCulled = false; mesh.renderOrder = 3; mesh.visible = false; const C = new THREE.Color(), d = new V3(), org = new V3(), gp = new V3(); let head = 0, last = -9, t = 0, dirty = false, vz = null;
  return { mesh, U,
    // kind 'paper' or 'cloud'; from in sleigh space; dir = speed relative to the sleigh; keep = how much of the sleigh's own speed it keeps
    spray(kind, n, from, dir, spread, { colors, size = .07, life = 1, keep = .6, jitter = .1 }) { if (!vz) return; for (let i = 0; i < n; i++) { d.copy(from); d.x += (rng() - .5) * jitter * 2; d.y += (rng() - .5) * jitter * 2; d.z += (rng() - .5) * jitter * 2; d.applyQuaternion(vz.bq).add(vz.bp).add(gp).sub(org); const L = life * (.7 + rng() * .6), z = Math.min(.95, size * (.6 + rng() * .8)) + (kind === 'paper' ? 0 : 1); C.set(colors[rng() * colors.length | 0]); const vx = dir.x + (rng() - .5) * spread + vz.vel.x * keep, vy = dir.y + (rng() - .5) * spread + vz.vel.y * keep, vw = dir.z + (rng() - .5) * spread + vz.vel.z * keep; for (let k = 0; k < 4; k++) { const o = (head * 4 + k) * 4; born[o] = d.x; born[o + 1] = d.y; born[o + 2] = d.z; born[o + 3] = t; vel[o] = vx; vel[o + 1] = vy; vel[o + 2] = vw; vel[o + 3] = L; look[o] = C.r; look[o + 1] = C.g; look[o + 2] = C.b; look[o + 3] = z; } head = (head + 1) % N; last = Math.max(last, t + L); } dirty = true; },
    update(dt, o) { vz = o; t += dt; gp.copy(o.group.position); if (!mesh.visible && !dirty) org.copy(gp); U.uT.value = t; U.uO.value.copy(gp).sub(org); if (dirty) { a0.needsUpdate = a1.needsUpdate = a2.needsUpdate = true; dirty = false; } mesh.visible = t < last; } };
}

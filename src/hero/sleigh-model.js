// The sleigh, the sack and the load. hero.js moves it. Local space: +X right, +Y up, -Z forward, origin = control position.
// The shapes are built by sleigh-build.js and thinned offline for each quality level (tools/hero-lod.mjs -> assets/sleigh-q*.bin); this file paints them and
// puts them together as ONE skinned mesh: hull, lanterns, bells, sign, scuttle, canes, rope and sack are bones of the same skeleton.
import * as THREE from 'three';
import { grab } from '../core/pack.js';
import { air } from '../core/warm.js';
import { GAME } from '../core/name.js';
import { shadowKind } from '../core/still.js';
const V3 = THREE.Vector3, M4 = THREE.Matrix4, C = (h) => new THREE.Color(h);
const PI = Math.PI, TAU = PI * 2, clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const hash = (x, y = 0) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };

// ------------------------------------------------------------------ silhouette: two curves in the (z, y) plane, rear -> front
const spline = (pts) => { const c = new THREE.CatmullRomCurve3(pts.map(([z, y]) => new V3(0, y, z)), false, 'centripetal'); c.arcLengthDivisions = 400; return (u) => c.getPointAt(clamp(u, 0, 1)); };
export const RIM = spline([[2.66, 1.92], [2.34, 1.80], [1.86, 1.62], [1.26, 1.32], [.66, .96], [.05, .72], [-.55, .64], [-1.1, .74], [-1.6, 1.0], [-2.05, 1.32], [-2.48, 1.62]]);
export const KEEL = spline([[2.66, 1.92], [2.47, 1.36], [2.24, .78], [1.88, .24], [1.3, -.16], [.5, -.33], [-.4, -.35], [-1.2, -.22], [-1.75, .08], [-2.14, .56], [-2.38, 1.1], [-2.48, 1.62]]);
export function halfW(z, y) {                                      // half width of the tub at a point of its side
  const w = 1.34 - .055 * Math.pow(Math.abs(z - .9), 1.7) * (z < .9 ? 1 : .7), v = clamp((y + .35) / 1.25, 0, 1);
  return w * (.76 + .24 * smooth(0, 1, v)) + .06 * Math.sin(PI * v);
}
const Z0 = -3, Z1 = 3.1, Y0 = -.55, Y1 = 2.05;                     // what the side paintings cover

// ------------------------------------------------------------------ what the builder, the thinning tool and the game agree on
export const SH = 1.82, SACK_BASE = new V3(-.05, .04, 1.1), boneY = [0, .2, .4, .6, .8, 1];
export const LANTERNS = [[-1.3, 1.62, -2.72], [1.3, 1.62, -2.72], [-1.42, 1.9, 2.9], [1.42, 1.9, 2.9]];
export const BELLS = [[1.2, .1, .16], [1.55, .13, .3], [1.95, .1, .2], [-.4, .09, .15], [3.4, .1, .18]];   // angle round the neck, radius, length of string
// bones: 0 hull, 1 scuttle, 2 its shovel, 3 canes, 4-7 lanterns, 8 sign, 9-13 bells, 14-19 sack
// every point carries its surface: metalness, roughness, glow, half its share of the reflections
export const SURFACE = { sideR: [0, .46, 0, .25], sideL: [0, .46, 0, .25], tail: [0, .46, 0, .25], strip: [0, .46, 0, .25], sign: [0, .6, 0, .25], gold: [.92, .4, 0, .95], misc: [0, .88, 0, .175], glow: [0, 1, 1, 0], sack: [0, 1, 0, .125] };
// all painted panels share one picture
export const ATLAS = { w: 2048, h: 3392, white: [1760, 2960], cells: { sideR: [0, 0, 2048, 873], sideL: [0, 873, 2048, 873], tail: [0, 1746, 1536, 1392], strip: [1536, 1746, 512, 1024], sign: [16, 3178, 768, 200] } };

async function paintAtlas(k, d) { // one panel at a time, so the loading screen keeps going
  const cv = document.createElement('canvas'); cv.width = ATLAS.w * k; cv.height = ATLAS.h * k; const x = cv.getContext('2d', { willReadFrequently: true }), c = ATLAS.cells; x.scale(k, k); x.imageSmoothingQuality = 'high'; x.fillStyle = '#520a1c'; x.fillRect(0, 0, ATLAS.w, ATLAS.h);
  const put = (n, p) => { const [a, b, w, h] = c[n]; x.drawImage(p, a, b, w, h); return p; }; put('sideR', paintSide(1)); await air(); put('sideL', paintSide(-1)); await air(); put('strip', paintStrip()); await air(); const t = put('tail', paintTail(d)); await air(); x.drawImage(t, 0, t.height - 6, t.width, 6, 0, 3138, 1536, 34); put('sign', paintSign());
  x.fillStyle = '#fff'; x.fillRect(1620, 2830, 280, 260); return cv;
}
const lettering_ = async () => { try { const r = await fetch(new URL('../../' + GAME.lettering, import.meta.url)); const s = await r.text(), d = /<path[^>]*\sd="([^"]+)"/.exec(s)?.[1], v = /viewBox="([^"]+)"/.exec(s)?.[1].split(/[\s,]+/).map(Number); return d && v ? { d, v } : null; } catch { return null; } };

const canUnzip = () => typeof DecompressionStream === 'function';   // browsers from before spring 2023 cannot: they get quality 0 and its plain copy
export async function loadShapes(q, name = 'sleigh') {
  const zip = canUnzip(), r = await grab(new URL(zip ? `../../assets/${name}-q${q}.bin` : '../../assets/sleigh-q0-plain.bin', import.meta.url)); if (!r.ok) throw Error('sleigh shapes ' + r.status);
  const buf = await (zip ? new Response(r.body.pipeThrough(new DecompressionStream('gzip'))) : r).arrayBuffer(), n = new DataView(buf).getUint32(4, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, n))), A = {}, TYPE = { Int8Array, Uint8Array, Int16Array, Uint16Array, Uint32Array, Float32Array };
  for (const [k, type, off, len, size, norm] of head.bufs) A[k] = { a: new TYPE[type](buf, 8 + n + off, len), size, norm: !!norm }; return { head, A };
}
// swaps in the light list of triangles while the shadow is drawn
export function lightShadow(mesh, main, light, start = 0) { const g = mesh.geometry; g.setDrawRange(start, main); mesh.castShadow = light > 0; if (light) shadowKind(mesh); const from = mesh.userData.lightFrom ?? start + main; mesh.onBeforeShadow = () => { g.setDrawRange(from, light); }; mesh.onAfterShadow = () => { g.setDrawRange(start, main); }; }

export const ENV_PARS = (share = 'vMat.w') => THREE.ShaderChunk.envmap_physical_pars_fragment.replaceAll('* envMapIntensity', '* envMapIntensity * ' + share);
function surfaced(m, key) {                                        // metalness, roughness, glow and reflections come from the points
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aMat; varying vec4 vMat;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvMat = aMat;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vMat;').replace('#include <envmap_physical_pars_fragment>', ENV_PARS()).replace('#include <bumpmap_pars_fragment>', THREE.ShaderChunk.bumpmap_pars_fragment.replaceAll('bumpScale *', 'bumpScale * mix(1.2, .5, vMat.x) *'))
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor *= vMat.y;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vMat.x;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vMat.z * vec3(3.4, 1.59, .22);');
  }; m.customProgramCacheKey = () => 'sleigh-' + key; return m;
}

// id: 'classic' (this file) or one of the unlockable ones in sleighs/index.js, which come with their own files and are put together by sleigh-look.js
// strict: throws when that one does not load, instead of handing out the classic
export async function createSleighModel(ctx, id = 'classic', { strict = false } = {}) {
  if (id !== 'classic' && canUnzip()) try { const [L, S] = await Promise.all([import('./sleigh-look.js'), import('./sleighs/index.js').then((m) => m.sleighOf(id).load?.())]); if (S) return await L.createLook(ctx, S.default); if (strict) throw Error('no sleigh called ' + id); } catch (e) { if (strict) throw e; console.warn('[sleigh] ' + id + ' did not load, flying the classic one:', e); }
  const q = canUnzip() ? clamp(ctx.quality ?? 2, 0, 2) | 0 : 0, env = heroEnv(ctx.renderer), aniso = Math.min(q ? 8 : 2, ctx.renderer.capabilities.getMaxAnisotropy());
  const [shapes, words] = await Promise.all([loadShapes(q), lettering_()]), { head, A } = shapes;
  const tex = (c) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso; return t; };
  const map = tex(await paintAtlas(q ? 1 : .5, words)), grain = q ? grainTexture() : null; if (grain) { grain.channel = 1; grain.repeat.multiplyScalar(16); } const two = new THREE.Color(2, 2, 2);   // colours are stored at half strength
  const skin = { color: two, vertexColors: true, envMap: env, ...(q ? { roughnessMap: grain, bumpMap: grain } : {}) }, mats = { reins: new THREE.MeshStandardMaterial({ color: 0x9c2b22, roughness: .5, envMap: env, envMapIntensity: .6 }) };
  if (q === 2) {
    mats.paint = new THREE.MeshPhysicalMaterial({ ...skin, map, roughness: .46, bumpScale: .6, clearcoat: .6, clearcoatRoughness: .22, envMapIntensity: .5 });
    mats.metal = surfaced(new THREE.MeshStandardMaterial({ ...skin, roughness: 1, bumpScale: 1, envMapIntensity: 2 }), 'metal');
    mats.velvet = new THREE.MeshPhysicalMaterial({ ...skin, roughnessMap: null, roughness: .88, bumpScale: 2, sheen: 1, sheenRoughness: .38, sheenColor: C(0xff6a58), envMapIntensity: .25 });
  } else mats.all = surfaced(new THREE.MeshStandardMaterial({ ...skin, map, roughness: q ? 1 : .8, bumpScale: 1, envMapIntensity: 2 }), 'all' + q);

  // ---------------------------------------------------------------- one set of points, one skeleton
  const attr = (k) => new THREE.BufferAttribute(A[k].a, A[k].size, A[k].norm), three = (k) => new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(A[k].a, 4), 3, 0, true);
  const P0 = new Float32Array(A.pos.a.length); for (let i = 0; i < P0.length; i++) P0[i] = A.pos.a[i] * 8 / 32767;
  const shared = { position: new THREE.BufferAttribute(P0, 3), normal: three('normal'), color: three('color'), uv: attr('uv'), uv1: attr('uv1'), skinIndex: attr('skinIndex'), skinWeight: attr('skinWeight'), aMat: attr('aMat') }, index = attr('index');
  if (!grain) delete shared.uv1;
  const node = (parent, p) => { const o = new THREE.Object3D(); if (p) o.position.set(...p); parent.add(o); return o; }, root = new THREE.Group(); root.name = 'sleigh';
  const scuttle = node(root, [-1.66, 1.42, 1.78]), shovel = node(scuttle, [-.1, .35, .22]), canes = node(root, [0, -.5, .55]); shovel.rotation.set(.3, 0, .5);
  const sack = new THREE.Group(); sack.name = 'sack'; const bones = boneY.map(() => node(sack)), pendulums = [];
  const lant = LANTERNS.map((p) => { const n = node(root, p); pendulums.push({ node: n, pos: new V3(...p), len: .5, c: 1.2, max: 1.0, drag: .5 }); return n; });
  const sign = node(root, [0, .1, 1.98]); pendulums.push({ node: sign, pos: new V3(0, .1, 1.98), len: .8, c: 1.0, max: .8, drag: .25 });
  const bells = BELLS.map(([a, r, l]) => { const pos = new V3(Math.cos(a) * .63, .02, Math.sin(a) * .52), n = node(bones[4], pos.toArray()); pendulums.push({ node: n, pos, bone: 4, len: l + r * 2, c: 1.0, max: 1.3, drag: .5 }); return n; });
  const all = [root, scuttle, shovel, canes, ...lant, sign, ...bells, ...bones], skeleton = new THREE.Skeleton(all, all.map((_, i) => i < 14 ? new M4() : new M4().makeTranslation(0, -boneY[i - 14] * SH, 0)));
  const loadMeshes = [], total = head.main[0] + head.main[1] + head.main[2]; const part = (name, mat, start, count, light) => { const g = new THREE.BufferGeometry(); for (const k in shared) g.setAttribute(k, shared[k]); g.setIndex(index); const m = new THREE.SkinnedMesh(g, mat); m.name = name; m.frustumCulled = false; m.receiveShadow = q > 0; m.bind(skeleton, new M4()); m.userData.lightFrom = total; lightShadow(m, count, light, start); loadMeshes.push(m); };
  if (q === 2) { part('sleigh-paint', mats.paint, 0, head.main[0], 0); part('sleigh-metal', mats.metal, head.main[0], head.main[1], head.light); part('sack-velvet', mats.velvet, head.main[0] + head.main[1], head.main[2], 0); } else part('sleigh', mats.all, 0, total, head.light);

  // ---------------------------------------------------------------- presents: one shape, one draw, five papers
  const presents = layoutPresents(), wrap = presentPaper(env, tex), pg = new THREE.BufferGeometry(); for (const k of ['position', 'normal', 'aTint', 'uv']) pg.setAttribute(k, attr('p.' + k)); pg.setIndex(attr('p.index'));
  const cell = new Float32Array(presents.length * 2), rib = new Float32Array(presents.length * 3), rc = new THREE.Color(); presents.forEach((p, i) => { cell.set(wrap.cell(p.style), i * 2); rc.set(PAPERS[p.style][1]).toArray(rib, i * 3); }); pg.setAttribute('aCell', new THREE.InstancedBufferAttribute(cell, 2)); pg.setAttribute('aRib', new THREE.InstancedBufferAttribute(rib, 3));
  const load = new THREE.InstancedMesh(pg, wrap.mat, presents.length); load.name = 'load'; load.frustumCulled = false; load.receiveShadow = q > 0; load.instanceMatrix.setUsage(THREE.DynamicDrawUsage); lightShadow(load, head.present[0], head.present[1]); loadMeshes.push(load);
  const sM = new M4(), sizes = presents.map((p) => new M4().makeScale(p.half[0] * 2, p.half[1] * 2, p.half[2] * 2)); const setPresent = (i, m) => { sM.multiplyMatrices(m, sizes[i]); load.setMatrixAt(i, sM); }, commitPresents = () => { load.instanceMatrix.needsUpdate = true; };

  // ---------------------------------------------------------------- the light around the four lanterns
  let glow = null; if (q) { glow = lanternGlow(); loadMeshes.push(glow.mesh); }

  // ---------------------------------------------------------------- anchors
  const hitchNodes = [-1, 1].map((s) => { const o = new THREE.Object3D(); o.position.set(s * .8, .0, -2.05); root.add(o); return o; });
  const streamers = [-1, 1].map((s) => new V3(s * 1.36, 2.02, 2.78));
  const anchors = { santa: new V3(0, 1.28, -.72), santaScale: 1.22, team: new V3(0, .1, -3.1), scuttle: new V3(-1.7, 1.95, 1.78), hopper: new V3(1.52, 2.1, 1.92), hitchNodes, streamers, runners: [new V3(-1, -1.1, 2.4), new V3(1, -1.1, 2.4)] };
  const J = { s: 0, sv: 0, c: 0, cv: 0 };
  return { root, id: 'classic', materials: mats, env, quality: q, dispose() { freeModel(this); }, anchors, sack: { mesh: sack, bones, boneY, height: SH, base: SACK_BASE.clone(), leanZ: .13 }, presents, setPresent, commitPresents, loadMeshes, pendulums, afterMatrices() { if (glow) glow.follow(lant); },
    kickScuttle(p) { J.sv += 3 * p; J.cv += 1.4 * p; }, kickHopper(p) { J.cv += 2 * p; },
    update(dt, o) { const n = Math.max(1, Math.ceil(dt * 120)), h = dt / n; for (let i = 0; i < n; i++) { J.sv += (-260 * J.s - 6 * J.sv + o.acc.x * .5) * h; J.s += J.sv * h; J.cv += (-420 * J.c - 7 * J.cv - o.acc.x * .5) * h; J.c += J.cv * h; } scuttle.rotation.z = clamp(J.s, -.3, .3); canes.rotation.z = clamp(J.c * .25, -.05, .05); canes.position.y = -.5 + clamp(J.c * .3, -.05, .05); } };
}

// gives back everything a model put on the graphics card, except what they all share (reflections, shadow materials)
export function freeModel(m) {
  const mats = new Set(Object.values(m.materials)), rest = new Set(); m.root.removeFromParent(); m.sack.mesh?.removeFromParent();
  for (const o of m.loadMeshes) { o.removeFromParent(); rest.add(o.geometry); if (o.skeleton) rest.add(o.skeleton); if (o.isInstancedMesh) rest.add(o); mats.add(o.material); }
  for (const a of mats) { rest.add(a); for (const k in a) if (a[k]?.isTexture && a[k] !== m.env) rest.add(a[k]); } for (const x of rest) x.dispose();
}

function lanternGlow() {
  const p = new Float32Array(48), c = new Float32Array(48), idx = []; const g = new THREE.BufferGeometry(), a = new THREE.BufferAttribute(p, 3).setUsage(THREE.DynamicDrawUsage); for (let i = 0; i < 4; i++) { [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([x, y], k) => { c[(i * 4 + k) * 3] = x; c[(i * 4 + k) * 3 + 1] = y; }); const o = i * 4; idx.push(o, o + 1, o + 2, o, o + 2, o + 3); } g.setAttribute('position', a); g.setAttribute('corner', new THREE.BufferAttribute(c, 3)); g.setIndex(idx);
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: 'attribute vec3 corner; varying vec2 q;\n#include <bend_pars>\nvoid main(){ q = corner.xy; vec4 v = viewMatrix * vec4(bendWorld(position), 1.); v.xy += corner.xy * .675; gl_Position = projectionMatrix * v; }', fragmentShader: 'varying vec2 q; void main(){ float r = min(1., length(q)), a = mix(mix(1., .4, smoothstep(0., .22, r)), 0., smoothstep(.15, 1., r)); a *= a; gl_FragColor = vec4(vec3(1., .33, .03) * a * .5, a); }' });
  const mesh = new THREE.Mesh(g, m); mesh.name = 'lantern-glow'; mesh.frustumCulled = false; mesh.renderOrder = 2; const v = new V3(); return { mesh, follow(l) { for (let i = 0; i < 4; i++) { v.set(0, -.36, 0).applyMatrix4(l[i].matrixWorld); for (let k = 0; k < 4; k++) { const o = (i * 4 + k) * 3; p[o] = v.x; p[o + 1] = v.y; p[o + 2] = v.z; } } a.needsUpdate = true; } };
}

export function layoutPresents() {                                        // home slots. parent: 'deck' | 'bone<k>' | index of the present below
  const S = []; const add = (style, parent, home, half, yaw, o = {}) => { S.push({ style, parent, home, half, yaw, pivot: .92, ...o }); return S.length - 1; };
  // two teetering towers on the cargo deck, either side of the sack
  let a = add(1, 'deck', [-.8, .52, 1.66], [.28, .29, .26], -.16); a = add(3, a, [.03, .58, -.02], [.25, .24, .25], .4); a = add(0, a, [-.03, .48, .02], [.21, .2, .21], -.5); add(2, a, [.03, .4, 0], [.16, .15, .16], .75, { pop: true });
  let b = add(0, 'deck', [.74, .52, 1.66], [.27, .27, .26], .18); b = add(4, b, [-.02, .54, .0], [.23, .21, .23], -.3); add(1, b, [.03, .42, .02], [.17, .16, .17], .6, { pop: true });
  // low ones packed around
  add(2, 'deck', [-.02, 1.24, 2.02], [.31, .22, .17], .05); add(3, 'deck', [1.0, .42, .82], [.17, .26, .22], .5); add(4, 'deck', [-1.0, .42, .86], [.17, .24, .22], -.4);
  // bursting out of the mouth
  const N = [[-.27, -.12, .14, .26, .22, .24, .4, 1], [.26, -.1, .08, .24, .26, .23, -.5, 0], [.02, -.06, -.24, .23, .2, .22, .2, 2], [.03, -.1, .34, .24, .2, .2, 1.0, 3]], top = []; for (const [x, y, z, hx, hy, hz, yaw, st] of N) top.push(add(st, 'bone5', [x, y, z], [hx, hy, hz], yaw, { tilt: [z * .7, -x * .8] }));
  add(4, top[0], [.05, .43, .02], [.18, .16, .18], .9, { pop: true }); add(0, top[3], [.06, .4, -.03], [.16, .15, .16], -.4, { pop: true });
  // hopper, heaped
  add(3, 'deck', [1.42, 1.72, 1.8], [.17, .16, .17], .5); add(0, 'deck', [1.66, 1.74, 2.05], [.16, .16, .16], -.2, { pop: true }); add(1, 'deck', [1.6, 1.8, 1.72], [.13, .13, .13], .9); add(2, 'deck', [1.42, 1.78, 2.1], [.13, .13, .13], .2);
  return S;
}

// ------------------------------------------------------------------ five papers in one painted picture
const PAPERS = [['#c9161f', '#ffc24a', 'flake', '#f7d9b0'], ['#17684a', '#e33a34', 'tree', '#e2b64a'], ['#6b2cae', '#ffc24a', 'star', '#ffd36b'], ['#f2e6cd', '#cf1a23', 'dots', '#d8323a'], ['#12788f', '#f7e8cc', 'stripe', '#1f9bb0']];
export function presentPaper(env, tex, PAPERS_ = PAPERS) {
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 1024; const x = cv.getContext('2d', { willReadFrequently: true }); const styles = PAPERS_;
  const S = 340; styles.forEach(([paper, , pat, ink], i) => { const X = (i % 3) * S, Y = (i / 3 | 0) * S; x.save(); x.beginPath(); x.rect(X, Y, S, S); x.clip(); x.fillStyle = paper; x.fillRect(X, Y, S, S); const g = x.createLinearGradient(0, Y, 0, Y + S); g.addColorStop(0, 'rgba(255,240,210,.20)'); g.addColorStop(1, 'rgba(20,0,50,.30)'); x.fillStyle = g; x.fillRect(X, Y, S, S); x.fillStyle = x.strokeStyle = ink; x.globalAlpha = .92;
    if (pat === 'stripe') { x.globalAlpha = .6; for (let k = -6; k < 12; k++) { x.beginPath(); x.moveTo(X + k * 60, Y); x.lineTo(X + k * 60 + 28, Y); x.lineTo(X + k * 60 + 28 + S, Y + S); x.lineTo(X + k * 60 + S, Y + S); x.fill(); } } else for (let r = 0; r < 5; r++) for (let c = 0; c < 5; c++) { const px = X + 34 + c * 70 + (r % 2) * 34, py = Y + 34 + r * 70; x.save(); x.translate(px, py); x.rotate(hash(r, c) * .6 - .3); if (pat === 'dots') { x.beginPath(); x.arc(0, 0, 13, 0, 7); x.fill(); } else if (pat === 'tree') { for (let k = 0; k < 3; k++) { x.beginPath(); x.moveTo(0, -24 + k * 13); x.lineTo(9 + k * 5, -4 + k * 13); x.lineTo(-9 - k * 5, -4 + k * 13); x.fill(); } } else if (pat === 'star') { x.beginPath(); for (let k = 0; k < 10; k++) { const a = k / 10 * TAU - PI / 2, q = k % 2 ? 8 : 19; x.lineTo(Math.cos(a) * q, Math.sin(a) * q); } x.fill(); } else snow(x, 0, 0, 20, 4); x.restore(); }
    x.globalAlpha = 1; for (let k = 0; k < 90; k++) { x.strokeStyle = k % 2 ? 'rgba(255,255,255,.06)' : 'rgba(0,0,30,.07)'; x.lineWidth = 6 + hash(k) * 16; const a = X + hash(k, 1) * S, b = Y + hash(k, 2) * S; x.beginPath(); x.moveTo(a, b); x.lineTo(a + 60 * (hash(k, 3) - .3), b + 14 * (hash(k, 4) - .5)); x.stroke(); } x.restore(); });
  x.fillStyle = '#fff'; x.fillRect(2 * S, S, S, S);
  const mat = new THREE.MeshStandardMaterial({ map: tex(cv), roughness: .46, envMap: env, envMapIntensity: .55 });
  mat.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aTint, aCell; attribute vec3 aRib; varying vec3 vTint;').replace('#include <uv_vertex>', `#include <uv_vertex>\nvMapUv = mix(aCell + uv * ${((S - 8) / 1024).toFixed(5)}, vec2(${(2.5 * S / 1024).toFixed(5)}, ${(1 - 1.5 * S / 1024).toFixed(5)}), aTint.y); vTint = aTint.x * mix(vec3(1.), aRib, aTint.y);`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vTint;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vTint;'); }; mat.customProgramCacheKey = () => 'sleigh-present';
  return { mat, papers: PAPERS_, cell: (i) => [((i % 3) * S + 4) / 1024, 1 - ((i / 3 | 0) * S + S - 4) / 1024] };
}

// ------------------------------------------------------------------ painting
export function snow(x, cx, cy, R, w) { x.save(); x.translate(cx, cy); x.lineWidth = w; x.lineCap = 'round'; for (let i = 0; i < 6; i++) { x.rotate(TAU / 6); x.beginPath(); x.moveTo(0, 0); x.lineTo(0, -R); for (const t of [.42, .7]) { const q = R * .36 * (1.25 - t * .6); x.moveTo(-q * .8, -R * t - q * .6); x.lineTo(0, -R * t); x.lineTo(q * .8, -R * t - q * .6); } x.stroke(); } x.restore(); }
const RND = (s) => { let i = s; return () => hash(++i, s * 1.37); };
function brushRed(x, W, H, rnd, dir = 0) {                         // layered brushwork: warm light on top, cool wine below
  const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#d42a26'); g.addColorStop(.35, '#bb161d'); g.addColorStop(.75, '#8a0d1a'); g.addColorStop(1, '#520a1c'); x.fillStyle = g; x.fillRect(0, 0, W, H); x.lineCap = 'round';
  for (let i = 0; i < 620; i++) { const y = rnd() * H, t = y / H, l = 60 + rnd() * 260; x.globalAlpha = .05 + rnd() * .10; x.strokeStyle = [t < .5 ? '#ff5a3c' : '#c21a30', '#6e0716', '#e2322a', '#3f0a24'][rnd() * 4 | 0]; x.lineWidth = 4 + rnd() * 20; const px = rnd() * W; x.beginPath(); if (dir) { x.moveTo(px, y); x.quadraticCurveTo(px + 10 * (rnd() - .5), y + l * .3, px + 16 * (rnd() - .5), y + l * .6); } else { x.moveTo(px, y); x.quadraticCurveTo(px + l * .5, y + 22 * (rnd() - .5), px + l, y + 18 * (rnd() - .5)); } x.stroke(); } x.globalAlpha = 1;
}
function chips(x, pts, rnd, n, spread, size) { for (let i = 0; i < n; i++) { const p = pts[rnd() * pts.length | 0], a = rnd() * TAU, d = spread * Math.pow(rnd(), 2), px = p[0] + Math.cos(a) * d, py = p[1] + Math.sin(a) * d, r = size * (.25 + Math.pow(rnd(), 3)); const blob = (k, c) => { x.fillStyle = c; x.beginPath(); for (let j = 0; j < 8; j++) { const b = j / 8 * TAU, q = r * k * (.6 + .6 * hash(i * 9 + j, 3)); x.lineTo(px + Math.cos(b) * q * 1.6, py + Math.sin(b) * q); } x.fill(); }; blob(1.35, 'rgba(255,190,150,.55)'); blob(1, rnd() < .55 ? '#c9a06a' : '#4b2a1c'); if (r > size * .5) blob(.55, '#3a2018'); } }
function lettering(x, s, cx, cy, px, font, fill, shade, squash = 1, tr = 0) { x.save(); x.translate(cx, cy); x.scale(squash, 1); x.font = font.replace('$', px); x.textAlign = 'center'; x.textBaseline = 'middle'; if ('letterSpacing' in x) x.letterSpacing = tr + 'px'; x.lineJoin = 'round'; x.fillStyle = x.strokeStyle = shade; x.lineWidth = px * .12; for (let i = 6; i >= 1; i--) { x.globalAlpha = .9; x.fillText(s, i * px * .014, i * px * .018); } x.strokeText(s, px * .02, px * .03); x.globalAlpha = 1; const g = x.createLinearGradient(0, -px * .5, 0, px * .5); fill.forEach((c, i) => g.addColorStop(i / (fill.length - 1), c)); x.fillStyle = g; x.fillText(s, 0, 0); x.lineWidth = Math.max(1, px * .018); x.strokeStyle = 'rgba(255,250,225,.75)'; x.strokeText(s, 0, 0); x.restore(); }
const LEAF = ['#fff3c4', '#ffd36b', '#d98f26', '#ffe08a', '#b06a18'], SERIF = '900 $px Georgia, "Times New Roman", serif', SLAB = '900 $px Impact, "Arial Black", "Arial Narrow", sans-serif';

function paintSide(s) {                                            // s = +1: right side, nose points to the right of the picture
  const W = 2048, H = 873, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const x = cv.getContext('2d', { willReadFrequently: true }), rnd = RND(s > 0 ? 11 : 47), X = (z) => (s > 0 ? (Z1 - z) : (z - Z0)) / (Z1 - Z0) * W, Y = (y) => (Y1 - y) / (Y1 - Y0) * H, U = W / (Z1 - Z0); brushRed(x, W, H, rnd);
  const rim = [], keel = []; for (let i = 0; i <= 120; i++) { const a = RIM(i / 120), b = KEEL(i / 120); rim.push([X(a.z), Y(a.y)]); keel.push([X(b.z), Y(b.y)]); }
  // light rolls off the shoulder, gloom gathers at the keel
  x.save(); x.lineCap = 'round'; for (const [pts, c, w] of [[rim, 'rgba(255,130,80,.10)', 150], [rim, 'rgba(255,150,90,.12)', 80], [keel, 'rgba(30,4,40,.16)', 190], [keel, 'rgba(30,4,40,.2)', 100]]) { x.strokeStyle = c; x.lineWidth = w; x.beginPath(); pts.forEach((p) => x.lineTo(p[0], p[1])); x.stroke(); } x.restore();
  // pinstripes that follow the outline
  const inset = (k) => { const o = []; for (let i = 0; i <= 120; i++) { const u = .05 + .9 * i / 120, a = KEEL(u), b = RIM(u); o.push([X(lerp(a.z, b.z, k)), Y(lerp(a.y, b.y, k))]); } return o; }; for (const [k, w, c] of [[.11, 7, '#e9b04a'], [.145, 2.5, '#ffe3a0'], [.88, 7, '#e9b04a'], [.85, 2.5, '#ffe3a0']]) { x.strokeStyle = 'rgba(50,5,15,.6)'; x.lineWidth = w + 3; x.beginPath(); inset(k).forEach((p) => x.lineTo(p[0], p[1] + 3)); x.stroke(); x.strokeStyle = c; x.lineWidth = w; x.beginPath(); inset(k).forEach((p) => x.lineTo(p[0], p[1])); x.stroke(); }
  // snowflake crest near the nose
  { const cx = X(-1.5), cy = Y(.62), R = U * .3; x.fillStyle = 'rgba(40,0,15,.45)'; x.beginPath(); x.arc(cx + 6, cy + 9, R * 1.12, 0, 7); x.fill(); const g = x.createRadialGradient(cx - R * .3, cy - R * .4, 0, cx, cy, R * 1.2); g.addColorStop(0, '#2e8a62'); g.addColorStop(1, '#0c3a2c'); x.fillStyle = g; x.beginPath(); x.arc(cx, cy, R * 1.1, 0, 7); x.fill(); x.strokeStyle = '#e9b04a'; x.lineWidth = 10; x.stroke(); x.strokeStyle = '#ffe3a0'; x.lineWidth = 3; x.stroke(); x.strokeStyle = 'rgba(0,20,20,.5)'; snow(x, cx + 3, cy + 5, R * .85, 15); x.strokeStyle = '#fff6e2'; snow(x, cx, cy, R * .85, 11); }
  gingerbread(x, X(1.12), Y(.74), U * .43, s);
  // tally: one little chimney per delivery, in white stencil
  x.save(); x.fillStyle = 'rgba(255,244,226,.92)'; let k = 0; for (let r = 0; r < 3; r++) for (let c = 0; c < 9 - r; c++) { const zz = lerp(.2, -.88, (c + r * .5) / 8), px = X(zz), py = Y(.56 - r * .155 - .02 * hash(c, r)), h = U * .042; x.save(); x.translate(px, py); x.rotate((hash(k, 4) - .5) * .14); x.globalAlpha = .75 + .25 * hash(k, 8); x.fillRect(-h, -h * .9, h * 2, h * 2.1); x.fillRect(-h * 1.35, -h * 1.45, h * 2.7, h * .7); x.fillStyle = 'rgba(150,15,24,.8)'; x.fillRect(-h, -h * .15, h * 2, 2); x.fillRect(-h, h * .55, h * 2, 2); x.fillStyle = 'rgba(255,244,226,.92)'; x.beginPath(); x.arc(h * .3, -h * 2.0, h * .35, 0, 7); x.arc(h * .8, -h * 2.6, h * .45, 0, 7); x.fill(); if (k % 11 === 7) { x.strokeStyle = '#ffcf5a'; x.lineWidth = 3; x.beginPath(); x.moveTo(-h * 1.6, h * 1.2); x.lineTo(h * 1.6, -h * 1.6); x.stroke(); } x.restore(); k++; } x.restore();
  x.save(); x.font = `700 ${U * .062}px "Arial Narrow", Impact, sans-serif`; x.fillStyle = 'rgba(255,238,210,.75)'; x.textAlign = 'center'; x.fillText('NO STEP', X(-1.0), Y(.12)); x.fillText(s > 0 ? 'GIFTS THIS SIDE' : 'COAL THIS SIDE', X(1.98), Y(.86)); x.restore();
  chips(x, rim, rnd, 210, 26, 7); chips(x, keel, rnd, 260, 30, 8); chips(x, keel.concat(rim), rnd, 40, 160, 5);
  for (let i = 0; i < 70; i++) { const a = rnd() * W, b = rnd() * H, l = 20 + rnd() * 130; x.strokeStyle = rnd() < .5 ? 'rgba(255,210,180,.28)' : 'rgba(40,0,10,.35)'; x.lineWidth = .8 + rnd() * 1.8; x.beginPath(); x.moveTo(a, b); x.lineTo(a + l, b + (rnd() - .5) * 34); x.stroke(); }
  return cv;
}
function gingerbread(x, cx, cy, R, s) {                            // nose art: she winks, somebody already took a bite
  x.save(); x.translate(cx, cy); x.rotate(-.12 * s); const limb = (pts, w, c) => { x.strokeStyle = c; x.lineWidth = w; x.lineCap = x.lineJoin = 'round'; x.beginPath(); pts.forEach((p) => x.lineTo(p[0] * R, p[1] * R)); x.stroke(); };
  // cane she is riding
  const cane = [[-1.05, .62], [-.4, .5], [.4, .36], [.95, .26]]; limb(cane.map(([a, b]) => [a + .02, b + .05]), R * .24, 'rgba(40,0,15,.5)'); limb(cane, R * .22, '#fff4e6'); x.save(); x.strokeStyle = '#d3131f'; x.lineWidth = R * .1; for (let i = 0; i < 9; i++) { const t = i / 8, a = lerp(-1.02, .92, t) * R, b = lerp(.61, .265, t) * R; x.beginPath(); x.moveTo(a - R * .05, b + R * .11); x.lineTo(a + R * .05, b - R * .11); x.stroke(); } x.restore(); limb([[.95, .26], [1.12, .16], [1.14, -.02], [1.0, -.1]], R * .22, '#fff4e6'); limb([[1.1, .14], [1.14, .02]], R * .22, '#d3131f');
  x.fillStyle = 'rgba(255,190,70,.9)'; for (let i = 0; i < 3; i++) { x.beginPath(); x.moveTo(-1.08 * R, (.55 + i * .06) * R); x.lineTo((-1.5 - .2 * (i % 2)) * R, (.62 + i * .1) * R); x.lineTo(-1.1 * R, (.68 + i * .03) * R); x.fill(); }
  const figure = (g, c) => { limb([[0, -.05], [0, .3]], R * (.44 + g), c); limb([[-.04, .3], [-.32, .62]], R * (.25 + g), c); limb([[.06, .3], [.42, .56]], R * (.25 + g), c); limb([[-.05, -.08], [-.46, -.3]], R * (.22 + g), c); limb([[.05, -.08], [.44, -.02], [.5, -.3]], R * (.2 + g), c); x.fillStyle = c; x.beginPath(); x.arc(0, -.48 * R, R * (.36 + g * .5), 0, 7); x.fill(); }; x.save(); x.translate(R * .04, R * .06); figure(.06, 'rgba(40,0,15,.55)'); x.restore(); figure(.07, '#5a2a10'); figure(0, '#c47a34'); x.save(); x.globalAlpha = .5; x.fillStyle = '#e9a655'; x.beginPath(); x.ellipse(-.08 * R, -.58 * R, R * .24, R * .15, -.3, 0, 7); x.fill(); x.restore();
  const ice = '#fff8ea'; limb([[-.4, -.2], [-.36, -.32]], R * .045, ice); limb([[.42, -.24], [.58, -.24]], R * .045, ice); limb([[-.34, .5], [-.22, .6]], R * .045, ice); x.strokeStyle = ice; x.lineWidth = R * .05; x.beginPath(); x.arc(.13 * R, -.5 * R, R * .075, 0, 7); x.fillStyle = '#2a1208'; x.fill(); x.fillStyle = '#fff'; x.beginPath(); x.arc(.155 * R, -.525 * R, R * .026, 0, 7); x.fill(); limb([[-.21, -.5], [-.13, -.53], [-.05, -.49]], R * .045, '#2a1208'); limb([[-.2, -.66], [-.08, -.68]], R * .035, ice); limb([[.06, -.68], [.2, -.7]], R * .035, ice); x.strokeStyle = '#c4121f'; x.lineWidth = R * .055; x.beginPath(); x.arc(.02 * R, -.42 * R, R * .16, .25, 2.7); x.stroke(); x.fillStyle = 'rgba(255,110,90,.6)'; for (const a of [-.24, .27]) { x.beginPath(); x.arc(a * R, -.38 * R, R * .06, 0, 7); x.fill(); } for (const [b, c] of [[-.02, '#d8232a'], [.13, '#2e8a62'], [.28, '#d8232a']]) { x.fillStyle = c; x.beginPath(); x.arc(0, b * R, R * .05, 0, 7); x.fill(); x.strokeStyle = ice; x.lineWidth = 2; x.stroke(); }
  x.fillStyle = '#2e8a62'; x.strokeStyle = '#0c3a2c'; x.lineWidth = 3; for (const q of [-1, 1]) { x.beginPath(); x.moveTo(0, -.17 * R); x.lineTo(q * .2 * R, -.27 * R); x.lineTo(q * .2 * R, -.08 * R); x.closePath(); x.fill(); x.stroke(); } x.fillStyle = '#a5131d'; x.beginPath(); x.arc(-.36 * R, .66 * R, R * .1, 0, 7); x.arc(-.45 * R, .58 * R, R * .08, 0, 7); x.fill(); x.restore();
  lettering(x, 'GINGER SNAP', cx + R * .02 * s, cy + R * .98, R * .34, 'italic ' + SERIF, LEAF, '#3a0612', 1);
}
function paintStrip() {                                            // belly and dash: plain worn paint
  const W = 512, H = 1024, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const x = cv.getContext('2d', { willReadFrequently: true }), rnd = RND(83); brushRed(x, W, H, rnd); x.fillStyle = 'rgba(50,4,40,.45)'; x.fillRect(0, 0, W, H * .62); const edge = []; for (let i = 0; i <= 80; i++) edge.push([16 + hash(i) * 8, i / 80 * H], [W - 16 - hash(i, 2) * 8, i / 80 * H]); chips(x, edge, rnd, 160, 16, 4); return cv;
}
function paintTail(art) {                                          // the tailgate: the game's name in the approved brush lettering, cream on red
  const W = 1536, H = 1392, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const x = cv.getContext('2d', { willReadFrequently: true }), rnd = RND(29); brushRed(x, W, H, rnd, 1); const g0 = x.createRadialGradient(W / 2, H * .3, 40, W / 2, H * .36, W * .62); g0.addColorStop(0, 'rgba(255,96,58,.34)'); g0.addColorStop(.55, 'rgba(180,10,20,.1)'); g0.addColorStop(1, 'rgba(44,2,30,.62)'); x.fillStyle = g0; x.fillRect(0, 0, W, H);
  const T0 = 126, B0 = 918, half = (y) => { const p = KEEL(y / H * .36); return (halfW(p.z, p.y) - .02) / 2.9 * W; };   // the panel narrows towards the belly
  const frame = (o, w, c) => { x.strokeStyle = c; x.lineWidth = w; x.lineJoin = 'round'; x.beginPath(); const t = T0 + o, b = B0 - o, q = 74, m = W / 2, l = (y) => half(y) - 58 - o; x.moveTo(m - l(t) + q, t); x.lineTo(m + l(t) - q, t); x.quadraticCurveTo(m + l(t) - q, t + q, m + l(t), t + q); for (let i = 0; i <= 10; i++) { const y = lerp(t + q, b - q, i / 10); x.lineTo(m + l(y), y); } x.quadraticCurveTo(m + l(b) - q, b - q, m + l(b) - q, b); x.lineTo(m - l(b) + q, b); x.quadraticCurveTo(m - l(b) + q, b - q, m - l(b - q), b - q); for (let i = 10; i >= 0; i--) { const y = lerp(t + q, b - q, i / 10); x.lineTo(m - l(y), y); } x.quadraticCurveTo(m - l(t) + q, t + q, m - l(t) + q, t); x.closePath(); x.stroke(); };
  x.save(); x.translate(4, 7); frame(0, 20, 'rgba(40,2,14,.65)'); x.restore(); frame(0, 15, '#d99a34'); frame(-3, 4, '#fff0bd'); frame(28, 4, '#e9b04a');
  if (art) sprayed(x, art, W / 2, (T0 + B0) / 2, (half(lerp(T0, B0, .5)) - 104) * 2, (B0 - T0) - 124, rnd); else { const words = GAME.words, n = words.length, rowH = (B0 - T0 - 116) / n; words.forEach((w, i) => { const cy = T0 + 60 + rowH * (i + .5), room = (half(cy + rowH * .4) - 122) * 2; fitted(x, w, W / 2, cy, room, rowH * 1.08); }); }
  const edge = []; for (let i = 0; i <= 90; i++) { const y = i / 90 * H; edge.push([W / 2 - half(y) + 12, y], [W / 2 + half(y) - 12, y]); } for (let i = 0; i < 70; i++) edge.push([lerp(90, W - 90, i / 69), 44]); chips(x, edge, rnd, 230, 30, 9); for (let i = 0; i < 46; i++) { const a = rnd() * W, b = B0 - 60 + rnd() * 380; x.strokeStyle = 'rgba(255,215,190,.22)'; x.lineWidth = 1 + rnd() * 2; x.beginPath(); x.moveTo(a, b); x.lineTo(a + (rnd() - .5) * 70, b + 30 + rnd() * 110); x.stroke(); }
  return cv;
}
// The drawing is stretched a little upwards: the panel leans away from the camera, so on screen the letters come out in their true proportions.
function sprayed(x, art, cx, cy, w, h, rnd) {
  const [vx, vy, vw, vh] = art.v, k = w / vw, ky = Math.min(k * 1.24, h / vh), W = Math.ceil(vw * k), H = Math.ceil(vh * ky), cv = document.createElement('canvas'); cv.width = W; cv.height = H; const c = cv.getContext('2d', { willReadFrequently: true }), p = new Path2D(art.d);
  c.save(); c.scale(k, ky); c.translate(-vx, -vy); c.fillStyle = '#fff3dc'; c.fill(p, 'evenodd');
  c.globalCompositeOperation = 'destination-out'; c.lineWidth = 5; c.lineCap = 'round'; for (const [d, o] of [[[3, 34, 9, 71, 2, 52], 0], [[6, 88, 2, 41], 30]]) { c.setLineDash(d); c.lineDashOffset = o; c.stroke(p); } c.restore();      // paint has lifted here and there along the edges
  c.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 260; i++) { c.globalAlpha = .25 + rnd() * .6; c.beginPath(); c.ellipse(rnd() * W, rnd() * H, .6 + rnd() * 2.6, .5 + rnd() * 1.4, rnd() * 3, 0, 7); c.fill(); } for (let i = 0; i < 26; i++) { c.globalAlpha = .18 + rnd() * .25; c.lineWidth = .8 + rnd() * 1.6; const a = rnd() * W, b = rnd() * H; c.beginPath(); c.moveTo(a, b); c.lineTo(a + 20 + rnd() * 90, b + (rnd() - .5) * 26); c.stroke(); }
  x.drawImage(cv, cx - W / 2, cy - H / 2);
}
// plain painted letters, only if the drawing cannot be read
function fitted(x, s, cx, cy, width, h) { const px = 200; x.save(); x.font = SERIF.replace('$', px); const mw = x.measureText(s).width, cap = px * .70; x.translate(cx, cy); x.scale(width / mw, h * .80 / cap); x.textAlign = 'center'; x.textBaseline = 'alphabetic'; x.fillStyle = '#fff3dc'; x.fillText(s, 0, cap / 2); x.restore(); }
function paintSign() { const W = 768, H = 200, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const x = cv.getContext('2d', { willReadFrequently: true }), rnd = RND(5); x.fillStyle = '#f7efdc'; x.fillRect(0, 0, W, H); for (let i = 0; i < 90; i++) { x.fillStyle = `rgba(${160 + rnd() * 60 | 0},${130 + rnd() * 50 | 0},90,.10)`; x.fillRect(rnd() * W, rnd() * H, 60 + rnd() * 160, 5 + rnd() * 20); } x.strokeStyle = '#1b5c43'; x.lineWidth = 12; x.strokeRect(12, 12, W - 24, H - 24); x.fillStyle = '#b3121b'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = '900 68px "Arial Black", Impact, sans-serif'; x.fillText("HOW'S MY SLEIGHING?", W / 2, 74, W - 60); x.fillStyle = '#1b3a5c'; x.font = '900 56px "Arial Black", Impact, sans-serif'; x.fillText('1-800-HO-HO-HO', W / 2, 142, W - 120); for (const [a, b] of [[34, 34], [W - 34, 34], [34, H - 34], [W - 34, H - 34]]) { x.fillStyle = '#7a6a4a'; x.beginPath(); x.arc(a, b, 8, 0, 7); x.fill(); } return cv; }
export function grainTexture() { const N = 256, cv = document.createElement('canvas'); cv.width = cv.height = N; const x = cv.getContext('2d', { willReadFrequently: true }), rnd = RND(3); x.fillStyle = '#c8c8c8'; x.fillRect(0, 0, N, N); for (let i = 0; i < 900; i++) { const v = 150 + rnd() * 105 | 0; x.strokeStyle = `rgba(${v},${v},${v},.35)`; x.lineWidth = 1 + rnd() * 5; const a = rnd() * N, b = rnd() * N; for (const [ox, oy] of [[0, 0], [N, 0], [-N, 0], [0, N], [0, -N]]) { x.beginPath(); x.moveTo(a + ox, b + oy); x.lineTo(a + ox + 10 + rnd() * 34, b + oy + (rnd() - .5) * 8); x.stroke(); } } const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, 2); return t; }

// A tiny painted night: deep sky, big moon, a warm street below. Gives the gold something to reflect.
let ENV = null; export function heroEnv(renderer) {
  if (ENV) return ENV; const s = new THREE.Scene(), g = new THREE.SphereGeometry(20, 64, 48), n = g.attributes.position.count, c = new Float32Array(n * 3), k = new THREE.Color(), v = new V3();
  for (let i = 0; i < n; i++) { v.fromBufferAttribute(g.attributes.position, i).normalize(); const y = v.y; if (y > 0) k.setRGB(.03 + .10 * Math.pow(1 - y, 3), .06 + .20 * Math.pow(1 - y, 3), .20 + .5 * Math.pow(1 - y, 3)); else { const w = smooth(0, -.8, y); k.setRGB(lerp(.16, .62, w), lerp(.17, .42, w), lerp(.34, .30, w)); } const a = Math.atan2(v.z, v.x), st = Math.max(0, 1 - Math.abs(y + .1) * 9) * (.35 + .65 * Math.pow(.5 + .5 * Math.sin(a * 5 + 1), 3)); k.r += st * 3.4; k.g += st * 2.2; k.b += st * 1.1; c[i * 3] = k.r; c[i * 3 + 1] = k.g; c[i * 3 + 2] = k.b; }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3)); s.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false }))); const ball = (r, col, x, y, z, i) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), new THREE.MeshBasicMaterial({ color: C(col).multiplyScalar(i), fog: false })); m.position.set(x, y, z); s.add(m); };
  ball(2.4, 0xeef2ff, -10, 14, 6, 20); ball(3.2, 0xffe9c8, 2, 9, 17, 3.2); ball(2.6, 0xffdba8, -3, 5, -18, 3); ball(1.3, 0xdfeaff, 5, 16, 9, 9); ball(1.4, 0xffc070, 13, 2, -7, 12); ball(1.2, 0xffb050, -14, 0, -5, 10); ball(1.5, 0xffd9a0, 9, 4, 13, 7); ball(1, 0xff6a50, -9, -4, 11, 6);
  const p = new THREE.PMREMGenerator(renderer); ENV = p.fromScene(s, .02, .1, 60).texture; p.dispose(); return ENV;
}

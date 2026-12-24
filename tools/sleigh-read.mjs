// Finished sleighs from Blender (tools/blender/sleigh_export.py) as pieces for a sleigh's build(K): readSleigh(file) -> the pieces, dress(K, model) -> K.model({ ... }), used by tools/hero-lod.mjs.
//   K.model({ fit(point, normal, piece), looks: { '<material>': look }, part(piece, island) -> bone name | null to leave it out, tune(piece) -> look changes, rest: { bone: [x, y, z] } })
//   look = { surface, lamp, cell, color(c, p, n, w) , vary, brush, wear: [colour, amount], dirt, care, light: false }   see DRESS below for what they mean
// A model keeps its own shapes and colours (its painted vertex colours). What is added is the paint of our other sleighs: brush strokes, rubbed edges, dark creases, every loose lump its own tone.
import fs from 'node:fs';
import * as THREE from 'three';
const V3 = THREE.Vector3, clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp, smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const hash = (x, y = 0, z = 0) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };
// soft random hills, 0..1
export const hills = (x, y, z) => { const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), f = (t) => t * t * (3 - 2 * t), u = f(x - i), v = f(y - j), w = f(z - k), h = (a, b, c) => hash(i + a, j + b, k + c); return lerp(lerp(lerp(h(0, 0, 0), h(1, 0, 0), u), lerp(h(0, 1, 0), h(1, 1, 0), u), v), lerp(lerp(h(0, 0, 1), h(1, 0, 1), u), lerp(h(0, 1, 1), h(1, 1, 1), u), v), w); };

export function readSleigh(file) {
  const b = fs.readFileSync(file), n = b.readUInt32LE(0), head = JSON.parse(b.subarray(4, 4 + n).toString()); let o = 4 + n; const take = (C, k) => { const a = new C(b.buffer.slice(b.byteOffset + o, b.byteOffset + o + k * 4)); o += k * 4; return a; };
  for (const p of head.pieces) { p.pos = take(Float32Array, p.points * 3); p.nor = take(Float32Array, p.points * 3); p.col = take(Float32Array, p.points * 3); p.tri = take(Uint32Array, p.triangles * 3); } return head;
}

// a piece often holds several lumps (both lamps, every rivet). -> for each point the number of its lump, and each lump with its box
export function islands(p) {
  const n = p.points, up = new Int32Array(n).map((_, i) => i), find = (i) => { while (up[i] !== i) { up[i] = up[up[i]]; i = up[i]; } return i; }, join = (a, b) => { a = find(a); b = find(b); if (a !== b) up[a] = b; }, spot = new Map(), place = new Int32Array(n);
  for (let i = 0; i < n; i++) { const k = [0, 1, 2].map((q) => Math.round(p.pos[i * 3 + q] * 2e4)).join(); const j = spot.get(k); if (j === undefined) { spot.set(k, i); place[i] = i; } else { place[i] = j; join(i, j); } } for (let t = 0; t < p.tri.length; t += 3) { join(p.tri[t], p.tri[t + 1]); join(p.tri[t], p.tri[t + 2]); }
  const of = new Int32Array(n), list = [], num = new Map(); for (let i = 0; i < n; i++) { const r = find(i); let k = num.get(r); if (k === undefined) { k = list.length; num.set(r, k); list.push({ id: k, box: new THREE.Box3(), points: 0 }); } of[i] = k; list[k].box.expandByPoint(new V3().fromArray(p.pos, i * 3)); list[k].points++; }
  for (const l of list) { l.at = l.box.getCenter(new V3()); l.size = l.box.getSize(new V3()); } return { of, list, place };
}
// how sharply the surface bends at each point, outwards + and inwards -, in 1/metres
function bend(p, place) {
  const s = new Float32Array(p.points), w = new Float32Array(p.points), N = new Float32Array(p.points * 3); for (let i = 0; i < p.points; i++) for (let k = 0; k < 3; k++) N[place[i] * 3 + k] += p.nor[i * 3 + k]; for (let i = 0; i < p.points; i++) { const l = Math.hypot(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]) || 1; for (let k = 0; k < 3; k++) N[i * 3 + k] /= l; }
  for (let t = 0; t < p.tri.length; t += 3) for (let e = 0; e < 3; e++) { const a = place[p.tri[t + e]], b = place[p.tri[t + (e + 1) % 3]]; let d = 0, l = 0; for (let k = 0; k < 3; k++) { const v = p.pos[b * 3 + k] - p.pos[a * 3 + k]; d += v * (N[b * 3 + k] - N[a * 3 + k]); l += v * v; } if (l < 1e-10) continue; const L = Math.sqrt(l); s[a] += d / L; w[a] += L; s[b] += d / L; w[b] += L; }
  const r = new Float32Array(p.points); for (let i = 0; i < p.points; i++) { const a = place[i]; r[i] = w[a] ? s[a] / w[a] : 0; } return r;
}

export function dress(K, source) {
  const C = new THREE.Color(), W = new THREE.Color();
  return function model({ fit = () => {}, looks, part = () => 'hull', tune = () => null, rest = {} }) {   // fit(p, n, piece) moves a point (and its normal) from the model's place into ours
    const miss = new Set(), q = new V3(), m1 = new V3(); for (const k in rest) K.rest[k] = new THREE.Matrix4().makeTranslation(...rest[k]);
    for (const src of source.pieces) {
      const look = { vary: .1, brush: .16, dirt: .3, care: 1, ...looks[src.material], ...tune(src) }; if (!looks[src.material]) miss.add(src.material); if (look.drop) continue;
      const p = { ...src, pos: src.pos.slice(), nor: src.nor.slice() }; for (let i = 0; i < p.points; i++) { q.fromArray(p.pos, i * 3); m1.fromArray(p.nor, i * 3); fit(q, m1, src); q.toArray(p.pos, i * 3); m1.normalize().toArray(p.nor, i * 3); } const I = islands(p), E = bend(p, I.place), bones = I.list.map((l) => part(src, l)), seeds = I.list.map((l) => hash(l.at.x * 9.1, l.at.y * 7.3, l.at.z * 5.7)), wearC = look.wear ? new THREE.Color(look.wear[0]) : null;
      const lamps = I.list.map((l) => typeof look.lamp === 'function' ? look.lamp(l) : look.lamp), keys = bones.map((b, i) => b == null ? null : b + '|' + lamps[i]);   // lamp: a number, or lump -> number
      for (const key of new Set(keys)) { if (key === null) continue; const nr = keys.indexOf(key), bone = bones[nr], lamp = lamps[nr], plainUv = look.cell && !look.wrap;   // wrap: every side of every lump shows the whole cell, as paper round a box
        // grain runs over the piece from the side it is seen from: a point on the border between two sides is stored once for each
        const map = new Map(), from = [], axis = [], idx = []; for (let t = 0; t < p.tri.length; t += 3) { if (keys[I.of[p.tri[t]]] !== key) continue; let q = 0; if (!plainUv) { const s = [0, 0, 0]; for (let e = 0; e < 3; e++) for (let k = 0; k < 3; k++) s[k] += p.nor[p.tri[t + e] * 3 + k]; const a = s.map(Math.abs); q = a[0] >= a[1] && a[0] >= a[2] ? 0 : a[1] >= a[2] ? 1 : 2; } for (let e = 0; e < 3; e++) { const v = p.tri[t + e], k = v * 3 + q; let i = map.get(k); if (i === undefined) { i = from.length; map.set(k, i); from.push(v); axis.push(q); } idx.push(i); } }
        const n = from.length, pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3), uv = new Float32Array(n * 2), P = new V3(), N = new V3();
        from.forEach((v, i) => { P.fromArray(p.pos, v * 3); N.fromArray(p.nor, v * 3).normalize(); const e = E[v], seed = seeds[I.of[v]], isl = I.list[I.of[v]]; if (look.cell) C.setRGB(1, 1, 1); else C.setRGB(p.col[v * 3], p.col[v * 3 + 1], p.col[v * 3 + 2]);
          const w = { edge: smooth(9, 34, e), dent: smooth(4, 26, -e), seed, isl, i: v }; look.color?.(C, P, N, w);
          if (look.light !== false) {
            // DRESS  vary: tone of each lump   brush: long uneven strokes   dirt: dark where it bends inwards   wear: rubbed through where it bends outwards, more on top, never evenly
            const s = hills(P.x * 5 + seed * 40, P.y * 9, P.z * 2.2), f = hills(P.x * 17, P.y * 19 + 7, P.z * 11), k = (1 + look.vary * (seed - .5) * 2) * (1 + look.brush * (s * .65 + f * .35 - .5) * 2) * (1 - look.dirt * w.dent); C.multiplyScalar(k); C.b *= 1 + look.brush * .5 * (.5 - s); C.r *= 1 + look.brush * .3 * (s - .5);
            if (wearC) { const a = look.wear[1] * w.edge * smooth(.25, .62, f * .6 + s * .4 + .16 * N.y); W.copy(wearC).multiplyScalar(.85 + .3 * f); C.lerp(W, a); } }
          pos.set([P.x, P.y, P.z], i * 3); nor.set([N.x, N.y, N.z], i * 3); col.set([C.r, C.g, C.b], i * 3); const a = axis[i], B = isl.box, S = isl.size, L = Math.max(S.x, S.y, S.z); if (look.wrap) uv.set(a === 0 ? [(P.z - B.min.z) / L, (P.y - B.min.y) / L] : a === 1 ? [(P.x - B.min.x) / L, (P.z - B.min.z) / L] : [(P.x - B.min.x) / L, (P.y - B.min.y) / L], i * 2); else uv.set(a === 0 ? [P.z * .7, P.y * .7] : a === 1 ? [P.z * .7, P.x * .7] : [P.x * .7, P.y * .7], i * 2); });
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx);
        const lampOn = lamp !== undefined, extra = { care: look.care, ...(lampOn && !look.cell ? { lamp: lamp + 1, ao: false } : {}), ...(look.ao === false ? { ao: false } : {}) };
        K.on(bone, () => { const b = K.rest[bone]; const m = b ? b.clone().invert() : null; if (look.cell) { K.panel(look.cell, g, null, { surface: look.surface, shade: look.shade || 'none', color: 0xffffff, ...(lampOn ? { lamp, ao: false } : {}), ...extra }); if (m) g.applyMatrix4(m); } else K.put(look.surface, g, 0xffffff, m, look.shade || (lampOn ? 'none' : null), extra); }); } }
    if (miss.size) console.log('  no look for', [...miss].join(', '));
  };
}
// where each bone stands when nothing moves
export function restOf(def) { const R = {}; for (const [name, parent, p, r] of def.bones) { const m = new THREE.Matrix4().compose(new V3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...(r || [0, 0, 0]))), new V3(1, 1, 1)); R[name] = parent && parent !== 'free' && parent !== 'hull' ? R[parent].clone().multiply(m) : m; } return R; }

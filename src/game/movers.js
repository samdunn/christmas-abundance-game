// What drives and flies through a run besides houses: shapes only, built once each, a few milliseconds a piece. extras.js moves them.
//   shape(type) -> { solid, lit, sign: [w, h, x, y, z, ry, text], size }      front of a car: -Z for the ones that run away, +Z for the ones that come toward him
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const C = new THREE.Color(), TAU = Math.PI * 2, RED = 0xe3202b, CREAM = 0xfff3dc, GOLD = 0xffc64a, GREEN = 0x1f8a4c, DARK = 0x1b1c28, SNOW = 0xdfe8ff, WRAP = [0xe3202b, 0x1f8a4c, 0xffc64a, 0x2a7de0, 0x9b3fc4, 0xf0479c];
let LOW = false; export const simple = (v) => { LOW = v; }; // phones: the same shapes with fewer triangles
class Kit {
  constructor() { this.solid = []; this.lit = []; }
  // everything is painted: darker toward the ground, a touch lighter on top
  put(g, col, x = 0, y = 0, z = 0, { rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1, lit = 0 } = {}) {
    if (g.index) g = g.toNonIndexed(); for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k); g.scale(sx, sy, sz); if (rx || ry || rz) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ'))); g.translate(x, y, z);
    const P = g.attributes.position, N = g.attributes.normal, c = new Float32Array(P.count * 3); C.set(col); for (let i = 0; i < P.count; i++) { const Y = P.getY(i), k = lit || (.62 + .38 * Math.min(1, Math.max(0, Y / 2.6))) * (N.getY(i) > .5 ? 1.12 : N.getY(i) < -.5 ? .6 : 1) * (.97 + .06 * ((i * 7919 % 13) / 13)); c[i * 3] = C.r * k; c[i * 3 + 1] = C.g * k; c[i * 3 + 2] = C.b * k; }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3)); (lit ? this.lit : this.solid).push(g); return this;
  }
  box(w, h, d, col, x, y, z, o = {}) { return this.put(new RoundedBoxGeometry(w, h, d, LOW ? 1 : o.n || 2, Math.min(o.r ?? .12, w / 2.01, h / 2.01, d / 2.01)), col, x, y, z, o); }
  ball(r, col, x, y, z, o = {}) { return this.put(new THREE.SphereGeometry(r, LOW ? Math.max(6, (o.a || 14) * .6 | 0) : o.a || 14, LOW ? Math.max(4, (o.b || 10) * .6 | 0) : o.b || 10), col, x, y, z, o); }
  rod(r0, r1, h, col, x, y, z, o = {}) { return this.put(new THREE.CylinderGeometry(r1, r0, h, LOW ? Math.max(5, (o.a || 12) * .7 | 0) : o.a || 12), col, x, y, z, o); }
  ring(r, t, col, x, y, z, o = {}) { return this.put(new THREE.TorusGeometry(r, t, LOW ? 5 : o.a || 8, LOW ? 12 : o.b || 22, o.arc || TAU), col, x, y, z, o); }
  wheel(x, z, r = .42) { return this.rod(r, r, .34, 0x14151c, x, r, z, { rz: Math.PI / 2, a: 16 }).rod(r * .5, r * .5, .38, 0xaab3c4, x, r, z, { rz: Math.PI / 2, a: 10 }); }
  gift(s, i, x, y, z, ry = 0, rz = 0) { const w = WRAP[i % 6], b = i % 6 === 2 ? RED : i % 2 ? CREAM : GOLD, c = Math.cos(ry), n = Math.sin(ry); this.box(s, s * .86, s, w, x, y + s * .43, z, { ry, rz, r: s * .06, n: 1 }).box(s * .2, s * .9, s * 1.03, b, x, y + s * .43, z, { ry, rz, r: .02, n: 1 }).box(s * 1.03, s * .9, s * .2, b, x, y + s * .43, z, { ry, rz, r: .02, n: 1 }); for (const q of [-1, 1]) this.ball(s * .17, b, x + q * s * .16 * c, y + s * .96, z - q * s * .16 * n, { sx: 1.25, sy: .7, sz: .8, a: 8, b: 6 }); return this; }
  // candy cane: straight, then a hook, red and white in turns
  cane(h, x, y, z, rz = 0, ry = 0) { const n = 9, r = h * .17, pts = []; for (let i = 0; i <= n; i++) { const t = i / n * (h + r * Math.PI); if (t < h) pts.push([0, t]); else { const a = (t - h) / r; pts.push([r - Math.cos(a) * r, h + Math.sin(a) * r]); } }
    for (let i = 0; i < n; i++) { const a = pts[i], b = pts[i + 1], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy), g = new THREE.CylinderGeometry(h * .055, h * .055, L * 1.06, 8), m = new THREE.Matrix4().makeRotationZ(-Math.atan2(dx, dy)); m.setPosition((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0); g.applyMatrix4(m); this.put(g, i % 2 ? CREAM : RED, x, y, z, { rz, ry }); } return this; }
  wreath(r, x, y, z, o = {}) { this.ring(r, r * .26, 0x1c6b3a, x, y, z, o); for (let i = 0; i < 9; i++) { const a = i / 9 * TAU; this.ball(r * .1, i % 3 ? RED : GOLD, x + Math.cos(a) * r, y + Math.sin(a) * r, z + r * .22, { a: 7, b: 5 }); } for (const q of [-1, 1]) this.ball(r * .3, RED, x + q * r * .3, y - r, z + r * .24, { sx: 1.2, sy: .7, sz: .5, a: 9, b: 6 }); return this; }
  snowman(x, y, z, s = 1, rx = 0) { return this.ball(.62 * s, 0xf2f6ff, x, y + .5 * s, z, { rx }).ball(.45 * s, 0xf2f6ff, x, y + 1.3 * s, z, { rx }).ball(.33 * s, 0xf7faff, x, y + 1.95 * s, z, { rx }).rod(.13 * s, .01, .5 * s, 0xf08a2a, x, y + 1.95 * s, z + .5 * s, { rx: Math.PI / 2, a: 8 }).rod(.44 * s, .44 * s, .07 * s, DARK, x, y + 2.2 * s, z).rod(.28 * s, .28 * s, .5 * s, DARK, x, y + 2.45 * s, z).rod(.29 * s, .29 * s, .12 * s, RED, x, y + 2.3 * s, z).ring(.4 * s, .1 * s, RED, x, y + 1.62 * s, z, { rx: Math.PI / 2 }).ball(.05 * s, DARK, x - .12 * s, y + 2.05 * s, z + .3 * s, { a: 6, b: 5 }).ball(.05 * s, DARK, x + .12 * s, y + 2.05 * s, z + .3 * s, { a: 6, b: 5 }); }
  // everything here flies, whether it can or not: on the street it would be hidden behind the sleigh
  balloons(y, z = 0) { for (const [x, h, dz, r, c] of [[-1.25, 4.3, .2, 1.35, RED], [1.3, 4.9, -.3, 1.45, GREEN], [.05, 6.6, .1, 1.6, GOLD]]) { this.ball(r, c, x, y + h, z + dz, { sy: 1.14, a: 18, b: 13 }).rod(.26, .16, .3, 0xd9dfec, x, y + h + r * 1.14 + .1, z + dz, { a: 8 }).ring(r * .985, .09, CREAM, x, y + h, z + dz, { rx: Math.PI / 2, a: 5, b: 24 }); const L = h - r * 1.1; this.rod(.05, .05, Math.hypot(L, x * .55), DARK, x * .72, y + L / 2, z + dz * .5, { rz: -Math.atan2(x * .55, L), a: 5 }); } return this; }
  wings(y, z, col, front = 1) { for (const s of [-1, 1]) this.box(3.6, .22, 1.7, col, s * 2.9, y, z, { r: .1, rz: s * .1 }).box(.9, .24, 1.74, RED, s * 4.3, y + .15, z, { r: .1, rz: s * .1 }).box(.14, .95, .14, 0x9aa3b4, s * 2.6, y - .5, z, { r: .04, rz: s * .7 }); return this.rod(.34, .12, .55, RED, 0, y - .65, front, { rx: Math.PI / 2, a: 12 }); }
  done(more) { const m = (l) => l.length ? mergeGeometries(l) : null, solid = m(this.solid), lit = m(this.lit); for (const g of [solid, lit]) g?.computeBoundingSphere(); return { solid, lit, ...more }; }
}

const SHAPES = {
  // the neighbours' decorations, all of them, on their way out of town
  van(tint = 0x6d2f4c) {
    const k = new Kit(); k.box(2.6, 1.15, 5.8, tint, 0, .98, 0, { r: .32, n: 3 }).box(2.25, 1.1, 4.1, tint, 0, 1.95, .5, { r: .34, n: 3 }).box(2.3, .56, 3.3, 0x141a30, 0, 2.02, .45, { r: .1 }).box(1.8, .6, .12, 0x1a2344, 0, 2.03, 2.52, { r: .08, rx: -.06 }).box(2.66, .26, 5.6, 0x2a1622, 0, .5, 0, { r: .1 });
    for (const s of [-1, 1]) k.wheel(s * 1.18, -1.85).wheel(s * 1.18, 1.75).box(.34, .5, .12, 0xff3020, s * 1.05, 1.15, 2.92, { lit: 5, r: .06 }).box(.4, .26, .12, 0xfff0c0, s * .9, 1.05, -2.92, { lit: 4, r: .06 }).box(.08, .1, 3.6, 0x9aa3b4, s * .9, 2.58, .5, { r: .03 });
    k.snowman(-.45, 2.45, .9, .92).gift(1.05, 0, .62, 2.55, 1.6, .3).gift(.85, 3, .6, 3.4, 1.5, -.4).gift(.95, 4, .55, 2.55, .3, .15).gift(.8, 5, -.5, 2.55, -.5, .5).gift(.7, 1, .5, 3.35, .35, .2).gift(.62, 2, .62, 4.12, 1.45, .7).cane(2.3, .95, 2.4, 2.35, -.35).cane(2.1, -1.0, 2.4, 2.2, .3, Math.PI).wreath(.62, 0, 1.45, 3.0);
    k.ball(.55, 0x8a5a34, .1, 3.0, -1.0, { sx: .8, sy: .8, sz: 1.5 }); for (const [x, z] of [[-.2, -1.5], [.4, -1.5], [-.2, -.5], [.4, -.5]]) k.rod(.09, .07, .95, 0x6d4526, x, 3.75, z, { rz: x * .3, a: 7 }); // a plastic reindeer, upside down
    for (const z of [-.2, 1.2]) k.box(2.4, .07, .1, 0x2b2230, 0, 3.05, z, { r: .02 }); for (let i = 0; i < 12; i++) k.ball(.13, [0xff2d2d, 0x2dff62, 0xffc02d, 0x2dd8ff, 0xff3dd0][i % 5], Math.sin(i * 1.3) * .5 + .3, .7 - Math.min(.55, i * .12), 3.1 + i * .42, { lit: 4, a: 7, b: 5 });
    k.balloons(2.6); return k.done({ sign: [.95, .36, 0, .72, 3.0, 0, 'N0T M1NE'], size: 2.2 });
  },
  // works tonight, of all nights
  truck(tint = CREAM) {
    const k = new Kit(); k.box(2.7, 2.55, 4.9, tint, 0, 2.05, -.5, { r: .24, n: 3 }).box(2.74, .42, 4.95, RED, 0, 1.42, -.5, { r: .08 }).box(2.76, .16, 4.96, 0x2a5fae, 0, 1.08, -.5, { r: .05 }).box(2.45, 1.2, 1.5, tint, 0, 1.2, 2.4, { r: .28, n: 3 }).box(2.2, .95, .14, 0x18223f, 0, 2.35, 1.97, { r: .1 }).box(1.5, .5, .12, 0x3a4254, 0, 1.1, 3.14, { r: .08 }).box(2.7, .24, .3, 0x9aa3b4, 0, .62, 3.1, { r: .08 }).box(2.6, .3, 4.7, SNOW, 0, 3.42, -.5, { r: .15, n: 3 });
    for (const s of [-1, 1]) k.wheel(s * 1.2, 2.2, .48).wheel(s * 1.2, -1.9, .48).ball(.24, 0xfff2c8, s * .92, 1.25, 3.1, { lit: 7, sz: .5, a: 10, b: 7 }).rod(.05, .05, .8, 0x9aa3b4, s * 1.5, 2.3, 2.0, { rz: s * -.6, a: 6 }).box(.1, .5, .34, DARK, s * 1.72, 2.5, 2.0, { r: .04 });
    k.wreath(.52, 0, 1.75, 3.2).gift(1.3, 1, -.5, 3.5, -.9, .3).gift(1.05, 0, .65, 3.5, -.2, -.3).gift(.9, 3, .3, 3.5, -1.9, .6).gift(.8, 2, -.4, 4.55, -.8, .1);
    k.wings(2.7, .6, CREAM, 3.35); return k.done({ sign: [2.1, .55, 0, 3.0, 2.06, 0, 'AIR MAIL'], size: 2.4, rotors: [[0, 2.05, 3.66]], spin: 'z' });
  },
  // somebody ordered a present. Somebody else's
  drone(tint = 0x2b2f42) {
    const k = new Kit(); k.box(1.7, .55, 1.7, tint, 0, 1.55, 0, { r: .24, n: 3 }).ball(.62, 0x3a4058, 0, 1.8, 0, { sy: .55 }).ball(.27, 0xff2418, 0, 1.55, .9, { lit: 8, a: 10, b: 8 }).ring(.3, .07, 0x9aa3b4, 0, 1.55, .86);
    for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.rod(.1, .1, 1.7, 0x4a5068, x * .95, 1.68, z * .95, { rz: Math.PI / 2, ry: x * z > 0 ? -Math.PI / 4 : Math.PI / 4, a: 8 }).ring(.78, .08, RED, x * 1.55, 1.85, z * 1.55, { rx: Math.PI / 2 }).rod(.13, .1, .4, 0x9aa3b4, x * 1.55, 1.85, z * 1.55, { a: 8 }).ball(.1, z > 0 ? 0x2dff62 : 0xff2d2d, x * 1.55, 1.58, z * 1.55, { lit: 6, a: 7, b: 5 });
    for (let i = 0; i < 3; i++) { const a = i / 3 * TAU + .5; k.rod(.05, .05, .75, 0x9aa3b4, Math.sin(a) * .62, 1.05, Math.cos(a) * .62, { rx: Math.cos(a) * -.25, rz: Math.sin(a) * .25, a: 6 }); } k.gift(1.35, 0, 0, -.35, 0, .25);
    return k.done({ sign: [1.2, .34, 0, 1.36, 1.02, 0, 'FINDERS KEEPERS'], size: 2.2, rotors: [[-1.55, 1.9, -1.55], [1.55, 1.9, -1.55], [-1.55, 1.9, 1.55], [1.55, 1.9, 1.55]] });
  },
  // Hell. It is always summer
  icecream() {
    const k = new Kit(); k.box(2.7, 2.5, 5, 0xff9fb8, 0, 2.05, -.5, { r: .26, n: 3 }).box(2.74, .6, 5.05, CREAM, 0, 1.35, -.5, { r: .1 }).box(2.45, 1.2, 1.5, 0xff9fb8, 0, 1.2, 2.4, { r: .28, n: 3 }).box(2.2, .95, .14, 0x2a1018, 0, 2.35, 1.97, { r: .1 }).box(2.7, .24, .3, 0x9aa3b4, 0, .62, 3.1, { r: .08 });
    for (const s of [-1, 1]) k.wheel(s * 1.2, 2.2, .48).wheel(s * 1.2, -1.9, .48).ball(.24, 0xffe0a0, s * .92, 1.25, 3.1, { lit: 7, sz: .5, a: 10, b: 7 }); k.rod(.1, .85, 2, 0xd9934a, 0, 4.3, -.5, { a: 12 }); k.ball(.95, 0xff6a9a, 0, 5.6, -.5).ball(.74, CREAM, .1, 6.6, -.5).ball(.24, RED, .1, 7.4, -.5); for (let i = 0; i < 7; i++) k.ball(.26, 0xff6a9a, Math.sin(i / 7 * TAU) * .84, 5.05 - (i % 3) * .16, -.5 + Math.cos(i / 7 * TAU) * .84, { sy: 1.6, a: 8, b: 6 });
    k.balloons(3.2, -.5); return k.done({ sign: [2.1, .52, 0, 3.02, 2.02, 0, 'STILL MELTING'], size: 2.4 });
  },
  // the Moon: a commuter, and one that took something home
  saucer(gift) {
    const k = new Kit(), hull = gift ? 0x7fd0c4 : 0x8d7bd8; k.ball(2.5, hull, 0, 1.6, 0, { sy: .24, a: 26, b: 12 }).ball(1.9, 0x4a5578, 0, 1.2, 0, { sy: .22, a: 22, b: 10 }).ball(1.05, 0x24304c, 0, 1.95, 0, { sy: .9, a: 18, b: 12 }).ring(2.42, .11, GOLD, 0, 1.62, 0, { rx: Math.PI / 2, b: 32 }); for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; k.ball(.17, [0xff2d2d, 0x2dff62, 0xffc02d, 0x2dd8ff][i % 4], Math.sin(a) * 2.1, 1.36, Math.cos(a) * 2.1, { lit: 6, a: 7, b: 5 }); }
    k.ball(.42, 0x9be86a, 0, 2.1, .72, { sy: 1.15 }).ball(.1, DARK, -.16, 2.2, 1.1, { sy: 1.5, a: 8, b: 6 }).ball(.1, DARK, .16, 2.2, 1.1, { sy: 1.5, a: 8, b: 6 }).rod(.02, .02, .7, 0x9aa3b4, 0, 3.1, 0, { a: 6 }).ball(.12, 0xff4fd0, 0, 3.5, 0, { lit: 6, a: 8, b: 6 }); if (!gift) k.gift(1.3, 0, 0, -.9, 0, .3).rod(1.1, .5, 1.6, 0x9be8ff, 0, .3, 0, { lit: .7, a: 16 });
    return k.done({ size: 2.6 });
  },
  // Heaven keeps its promises: they do fly here
  pig() {
    const k = new Kit(), P = 0xff9db4, D = 0xf27d9a; k.ball(1.25, P, 0, 1.5, 0, { sz: 1.35, a: 20, b: 14 }).ball(.85, P, 0, 1.85, 1.6, { a: 16, b: 12 }).rod(.36, .4, .4, D, 0, 1.75, 2.45, { rx: Math.PI / 2, a: 14 }); for (const s of [-1, 1]) { k.ball(.07, 0x7a2c44, s * .14, 1.78, 2.66, { a: 6, b: 5 }).ball(.1, DARK, s * .36, 2.15, 2.3, { a: 8, b: 6 }).rod(.26, .02, .5, D, s * .5, 2.65, 1.5, { rz: s * -.35, rx: .3, a: 8 }); for (const z of [-.8, .8]) k.rod(.24, .28, .8, D, s * .6, .5, z, { a: 10 }); for (let i = 0; i < 5; i++) k.ball(.5, 0xffffff, s * (1.3 + i * .34), 2.3 + i * .26 - (i > 3 ? .2 : 0), -.1 - i * .12, { sx: .9, sy: .3, sz: 1.25 - i * .14, rz: s * .5, a: 10, b: 7 }); }
    k.ring(.28, .07, D, 0, 1.9, -1.75, { a: 6, b: 14 }).ring(.62, .08, GOLD, 0, 3.15, 1.6, { rx: Math.PI / 2 + .2, lit: 2.2, b: 24 }).ring(.72, .12, RED, 0, 1.6, 1.05, { a: 7 }).ball(.2, GOLD, 0, .95, 1.4, { a: 10, b: 8 });
    return k.done({ size: 2.3 });
  },
  // Elf Village: nobody admits to winding it up
  train() {
    const k = new Kit(); k.box(2.2, .5, 5, GREEN, 0, .8, 0, { r: .14 }).rod(.95, .95, 2.9, RED, 0, 1.95, -.7, { rx: Math.PI / 2, a: 20 }).rod(.98, .98, .3, GOLD, 0, 1.95, -1.9, { rx: Math.PI / 2, a: 20 }).rod(.98, .98, .3, GOLD, 0, 1.95, -.4, { rx: Math.PI / 2, a: 20 }).box(2.2, 2.4, 1.7, 0x2a7de0, 0, 2.2, 1.5, { r: .2 }).box(2.5, .26, 2.1, RED, 0, 3.5, 1.5, { r: .1 }).box(1.5, .8, .1, 0x18223f, 0, 2.6, 2.36, { r: .08 }).rod(.28, .46, 1.1, DARK, 0, 3.3, -1.5, { a: 14 }).ball(.42, GOLD, 0, 2.95, -.5);
    for (const s of [-1, 1]) for (const [z, r] of [[-1.6, .55], [-.3, .55], [1.5, .75]]) k.rod(r, r, .28, CREAM, s * 1.15, r, z, { rz: Math.PI / 2, a: 18 }).rod(r * .4, r * .4, .34, RED, s * 1.15, r, z, { rz: Math.PI / 2, a: 12 }); k.ring(.42, .12, GOLD, -.5, 1.9, 2.9, { ry: 0 }).ring(.42, .12, GOLD, .5, 1.9, 2.9).rod(.09, .09, .7, 0x9aa3b4, 0, 1.9, 2.6, { rx: Math.PI / 2, a: 8 });
    k.wings(2.6, -.2, CREAM, -2.3); return k.done({ sign: [1.7, .42, 0, 1.2, 2.56, 0, 'ON BREAK'], size: 2.2 });
  },
};
const made = {};
export function shape(type, tint) { const id = type + (tint ?? ''); return made[id] ||= SHAPES[type](tint); }

// one picture with every sign on it, painted flat
const TEXTS = ['N0T M1NE', 'AIR MAIL', 'FINDERS KEEPERS', 'STILL MELTING', 'ON BREAK'];
export function signs() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 128 * TEXTS.length; const g = c.getContext('2d'); g.textAlign = 'center'; g.textBaseline = 'middle';
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const paint = () => { TEXTS.forEach((t, i) => { g.fillStyle = i === 1 ? '#e3202b' : i === 4 ? '#ffc64a' : '#fff3dc'; g.fillRect(0, i * 128, 512, 128); g.fillStyle = i === 1 ? '#fff3dc' : '#2b130c'; let s = 104; do g.font = `400 ${s}px ${getComputedStyle(document.documentElement).getPropertyValue('--disp') || 'sans-serif'}`; while (g.measureText(t).width > 470 && (s -= 4) > 20); g.fillText(t, 256, i * 128 + 70); }); tex.needsUpdate = true; }; paint(); document.fonts?.ready?.then(paint);
  const plane = (o) => { const [w, h, x, y, z, ry, t] = o, i = TEXTS.indexOf(t), p = new THREE.PlaneGeometry(w, h), u = p.attributes.uv; for (let q = 0; q < u.count; q++) u.setY(q, 1 - (i + 1 - u.getY(q)) / TEXTS.length); p.rotateY(ry); p.translate(x, y, z); return p; };
  return { tex, plane };
}

// CHEER: every fireball is glitter, confetti, ribbon and wrapping paper. MANDATORY ABUNDANCE.
// Each call writes a slice of a few ring buffers once; the GPU does all the motion from ctx.time (see fx/cheer/systems.js).
import * as THREE from 'three';
import { uWinH, uClr } from './window.js';
import { C, PAL, bakeNoise, bakePuffs, usePack, useClockB, rnd, rr, pick } from './cheer/lib.js';
import { Confetti, Glitter, Ribbons, Bulbs, Comets, Puffs, Glows, Rings, Blobs, Solids, starGeometry } from './cheer/systems.js';

const TAU = Math.PI * 2;
const FEST = [C.red, C.red, C.green, C.green, C.gold, C.gold, C.gold, C.cyan, C.magenta, C.white, C.purple, C.pink, C.lime, C.orange, C.blue];
const GOLDS = [C.gold, C.gold, C.gold, C.pale, C.pale, C.amber];
const LIGHTS = [C.red, C.green, C.gold, C.cyan, C.magenta];
const WRAP = [[C.red, C.white], [C.white, C.red], [C.green, C.gold], [C.green, C.white], [C.purple, C.gold], [C.red, C.gold], [C.cyan, C.white], [C.gold, C.red], [C.magenta, C.white]];

export function createCheer(ctx) {
  const Q0 = Math.max(0, Math.min(2, ctx.quality ?? 2)); const root = new THREE.Group(); root.name = 'cheer'; root.matrixAutoUpdate = false; ctx.scene.add(root);
  const shared = { uTime: { value: 0 }, uClr /* 1 while flying: paper in front of the lens shrinks away so the next house stays readable, 0 in hero shots */, uTimeB: { value: 0 }, uGrav: { value: 1 }, uViewH: uWinH, uPal: { value: PAL }, uWind: { value: new THREE.Vector2(.55, .3) }, uNoise: { value: bakeNoise() },
    uMoon: { value: new THREE.Vector3(-.5, .8, .33).normalize() }, uMoonC: { value: new THREE.Color(.62, .78, 1.25) }, uAmb: { value: new THREE.Color(.20, .26, .48) } };
  const pickQ = (a) => a[Q0]; usePack(Q0 === 0);
  const S = {
    blobs: new Blobs(root, shared, pickQ([21, 30, 40]), ...pickQ([[56, 34], [80, 48], [104, 60]]), Q0 === 0),
    tree: new Blobs(root, shared, 9, ...pickQ([[56, 34], [80, 48], [104, 60]]), Q0 === 0), // its own nine slots, or ten cheered houses overwrite the big tree
    confetti: new Confetti(root, shared, pickQ([12000, 30000, 60000])),
    ribbons: new Ribbons(root, shared, pickQ([260, 520, 1000]), pickQ([14, 18, 22])),
    solids: new Solids(root, shared, 96, new THREE.SphereGeometry(1, 20, 14), false),
    star: new Solids(root, shared, 6, starGeometry(), true),
    rings: new Rings(root, shared, 24),
    puffs: new Puffs(root, shared, pickQ([90, 180, 320]), bakePuffs(Q0 ? 160 : 128)),
    glows: new Glows(root, shared, pickQ([32, 48, 64]), pickQ([.42, .55, .70])),
    comets: new Comets(root, shared, pickQ([420, 800, 1400])),
    glitter: new Glitter(root, shared, pickQ([8000, 18000, 36000])),
    bulbs: new Bulbs(root, shared, pickQ([500, 1000, 2000])),
  };
  let clockB = 0; const list = Object.values(S); const vp = new THREE.Vector2();
  S.confetti.mesh.onBeforeRender = (r) => { const rt = r.getRenderTarget(); shared.uViewH.value = rt ? rt.height : r.getDrawingBufferSize(vp).y; };
  const airy = () => .3 + .7 * Math.min(1, ctx.route?.place?.gravity ?? 1); // where things hang in the air longer, fewer of them make the same picture
  const amt = () => [.4, .78, 1][Math.max(0, Math.min(2, ctx.quality ?? Q0))] * (ctx.settings?.glitter ?? 1) * (1 - .18 * (ctx.shed || 0)) * (Q0 ? airy() : 1); // how much to throw; capacity is fixed at creation
  let thin = 1, thinT = -9; const N = (n) => Math.max(1, Math.round(n * amt() * (Math.abs((ctx.realTime ?? 0) - thinT) < .5 ? thin : 1)));
  // many bursts at once (the big one, the comet, a street of cheer) get thinner one by one, so the sum stays what a phone can draw
  const liveQ = (a) => a[Math.max(0, Math.min(2, ctx.quality ?? Q0))]; // the safety net may lower the quality during play
  const recent = []; const crowd = () => { const t = ctx.realTime ?? ctx.time; while (recent.length && !(t - recent[0] < 2.4)) recent.shift(); recent.push(t); return recent.length - 1; };
  const colorIndex = (c, d) => { if (c === undefined || c === null) return d; const k = new THREE.Color(c); let b = d, m = 9; for (let i = 0; i < PAL.length; i++) { const e = (PAL[i].x - k.r) ** 2 + (PAL[i].y - k.g) ** 2 + (PAL[i].z - k.b) ** 2; if (e < m) { m = e; b = i; } } return b; };

  // random direction in a cone around (dx,dy,dz); result in v
  const v = new THREE.Vector3(), ax = new THREE.Vector3(), b1 = new THREE.Vector3(), b2 = new THREE.Vector3();
  const aim = (d) => { ax.copy(d).normalize(); b1.set(Math.abs(ax.y) > .9 ? 1 : 0, Math.abs(ax.y) > .9 ? 0 : 1, 0).cross(ax).normalize(); b2.crossVectors(ax, b1); };
  const cone = (spread, speed) => { const a = rnd() * TAU, r = spread * Math.sqrt(rnd()), s = Math.sin(r) * speed, c = Math.cos(r) * speed, p = Math.cos(a) * s, q = Math.sin(a) * s; v.set(ax.x * c + b1.x * p + b2.x * q, ax.y * c + b1.y * p + b2.y * q, ax.z * c + b1.z * p + b2.z * q); return v; };
  const UP = new THREE.Vector3(0, 1, 0);
  const confKind = () => { const k = rnd(); return k < .44 ? 0 : k < .62 ? 1 : k < .82 ? 2 : k < .93 ? 3 : 4; };
  const confSize = (k, s) => (k === 3 ? rr(.4, .72) : rr(.28, .62)) * s;
  // drifts pile up around the house: pieces landing close by lie higher
  const pile = (x, z, px, pz, fl) => { const r2 = (x - px) ** 2 + (z - pz) ** 2; return fl + .04 + rnd() * (.06 + .55 * Math.exp(-r2 / 60)); };

  function shockwave(pos, { radius = 22, color, power = 1 } = {}) {
    const t = ctx.time, c = colorIndex(color, C.gold), y = pos.y; S.rings.add(pos.x, y, pos.z, t, radius, .9 + .5 * power, .85 + radius * .018, c);
    const n = N(40 + radius * 5); for (let i = 0; i < n; i++) { const a = rnd() * TAU, sp = radius * rr(1.1, 2.1); S.glitter.add(pos.x + Math.cos(a) * 2, y + .1, pos.z + Math.sin(a) * 2, t + rnd() * .06, Math.cos(a) * sp, 0, Math.sin(a) * sp, rr(.6, 1.5), rr(.09, .2), 3, pick(GOLDS), y, rr(3, 6)); }
    const m = Math.min(pickQ([4, 8, 12]), 3 + (radius / 4 | 0)); for (let i = 0; i < m; i++) { const a = (i + rnd()) / m * TAU, sp = radius * rr(1.5, 2.1); S.puffs.add(pos.x + Math.cos(a) * 2, y + .5, pos.z + Math.sin(a) * 2, t + .03, Math.cos(a) * sp, rr(.5, 1.6), Math.sin(a) * sp, 2.6, 1.1, rr(2.2, 3.6) * (.7 + radius * .02), rr(.9, 1.5), 0, C.white, .55, y, .4); }
  }

  function flash(pos, { power = 1, color } = {}) {
    const t = ctx.time, c = colorIndex(color, C.pale), s = Math.sqrt(power);
    S.glows.add(pos.x, pos.y, pos.z, t, 0, 0, 0, 1, 7 * s, .34, 0, c, 3.2 * power, 1.5, .015, 2.2, 4); S.glows.add(pos.x, pos.y, pos.z, t, 0, 0, 0, 1, 22 * s, .42, 2, C.pale, 1.6 * power, 1.25, .015, 2.4, 5);
  }

  function sparkle(pos, { n = 40, color } = {}) {
    const t = ctx.time, m = N(n); aim(UP); for (let i = 0; i < m; i++) { cone(2.6, rr(1.5, 6)); S.glitter.add(pos.x, pos.y, pos.z, t + rnd() * .15, v.x, v.y + 2, v.z, rr(.6, 1.7), rr(.08, .2), 1, color === undefined ? (rnd() < .7 ? pick(GOLDS) : pick(LIGHTS)) : colorIndex(color, 0), -1e3, rr(3, 7)); }
  }

  function snowPuff(pos, { radius = 3, power = 1 } = {}) {
    const t = ctx.time, n = Math.round(Math.min(pickQ([5, 8, 11]), 3 + radius * .8)), fl = pos.y - .4;
    for (let i = 0; i < n; i++) { const a = (i + rnd()) / n * TAU, sp = radius * rr(1.2, 2.6); S.puffs.add(pos.x + Math.cos(a) * radius * .25, pos.y + radius * .12, pos.z + Math.sin(a) * radius * .25, t + rnd() * .05, Math.cos(a) * sp, radius * rr(.3, 1.1), Math.sin(a) * sp, 3, radius * .28, radius * rr(.6, .95), rr(.8, 1.5), 0, C.white, Math.min(.85, .5 + .25 * power), fl, .25); }
    const m = N(10 + radius * 9 * power); aim(UP); for (let i = 0; i < m; i++) { cone(1.3, radius * rr(1, 3.4)); S.glitter.add(pos.x, pos.y + .1, pos.z, t, v.x, v.y, v.z, rr(.5, 1.3), rr(.07, .16), 0, C.ice, fl, rr(1.2, 2.6)); }
  }

  function strings(x, y, z, t, n, sp, floor, dir, spread, len0 = 7, len1 = 11) {
    aim(dir); for (let i = 0; i < n; i++) { const len = rr(len0, len1), b = t + rnd() * .22; cone(spread, sp * rr(.7, 1.15)); const vx = v.x, vy = v.y, vz = v.z; S.ribbons.add(x, y, z, b, vx, vy, vz, len, .05, 1, C.spruce, 0, floor, 14); const m = Math.round(len * 1.25), sd = S.ribbons.seed, tl = S.ribbons.tl, off = (rnd() * 5) | 0; for (let k = 0; k < m; k++) S.bulbs.add(x, y, z, b, vx, vy, vz, tl, len, (k + .5) / m, sd, LIGHTS[(k + off) % 5], floor, 14, .2); }
  }
  function ribbons(x, y, z, t, n, sp, floor, dir, spread, s = 1) { aim(dir); for (let i = 0; i < n; i++) { cone(spread, sp * rr(.55, 1.2)); const c = pick(FEST); S.ribbons.add(x, y, z, t + rnd() * .3, v.x, v.y, v.z, rr(3.2, 6.8) * s, rr(.24, .44) * s, 0, c, pick([C.gold, C.white, C.pale]), floor, rr(14, 20)); } }
  function paper(x, y, z, t, n, sp, floor, dir, spread, s = 1) { aim(dir); for (let i = 0; i < n; i++) { cone(spread, sp * rr(.5, 1.15)); const w = pick(WRAP); S.ribbons.add(x, y, z, t + rnd() * .3, v.x, v.y, v.z, rr(2, 4) * s, rr(.8, 1.5) * s, 2, w[0], w[1], floor, rr(16, 24)); } }

  // One hit is a full explosion. In a row of hits every next one is smaller, thinner and sooner gone, so the street ahead can be seen while the sum still looks like too much.
  // full: the great moments (Christmas Abundance, sunrise), where everything may go gold
  function cheerBurst(pos, { power = 1, dir = null, floorY = 0, full = false } = {}) {
    const crowdN = crowd(), row = full ? 0 : crowdN; thinT = -9; const t = ctx.time, s = Math.pow(Math.max(.2, power), .55) * Math.max(.6, 1 - .1 * row), LL = Math.max(.42, 1 - .17 * row), R = 11.6 * s, H = 17.5 * s, x = pos.x, y = pos.y, z = pos.z, fl = floorY, g = Math.min(1.5, Math.pow(power, .6));
    const lx = (dir ? dir.x * 7 : 0) + rr(-1.6, 1.6) * s, lz = (dir ? dir.z * 7 : 0) + rr(-1.6, 1.6) * s; const less = full ? (crowdN < 3 ? 1 : crowdN < 6 ? .6 : .35) : Math.max(.13, 1 / (1 + .95 * row)), rich = full ? crowdN < liveQ([2, 4, 6]) : row < 2;
    // body
    if (crowdN < liveQ([6, 9, 12])) { S.blobs.add(x, y, z, t, 4.3 * s, 2, 1.0); S.blobs.add(x, y, z, t, R, 1, 3.3 * LL, H, lx, lz); S.blobs.add(x, y, z, t, R, 0, 3.6 * LL, H, lx, lz); }
    // light
    S.glows.add(x, y + 1, z, t, 0, 0, 0, 1, 12 * s, .40, 0, C.pale, 5, 1.5, .012, 2, 5); if (rich) { S.glows.add(x, y + 1, z, t, 0, 0, 0, 1, 40 * s, .55, 2, C.pale, 3.2, 1.2, .012, 2.6, 7); S.glows.add(x, y + 1, z, t, 0, 0, 0, 1, 13 * s, .32, 1, C.white, 3, 1.5, .012, 1.6, 7);
    S.glows.add(x, y + 1, z, t + .02, lx, H, lz, 3.9, 11 * s, 3.1, 0, C.amber, .62, 2.1, .12, 1.4); }
    if (crowdN < 6) S.rings.add(x, fl, z, t, 30 * s, -.95, 2.8, C.amber);
    if (rich && y - fl < 22) { S.rings.add(x, fl, z, t + .04, 25 * s, 1.35, 1.35, C.gold); S.rings.add(x, fl, z, t + .2, 17 * s, .7, 1.2, C.amber); }
    // blown snow and, late, rosy sparkle smoke
    const m = Math.ceil(liveQ([4, 7, 9]) * less); for (let i = 0; i < m; i++) { const a = (i + rnd()) / m * TAU, sp = 25 * s * rr(1.3, 1.9); S.puffs.add(x + Math.cos(a) * 4, fl + .6, z + Math.sin(a) * 4, t + .05, Math.cos(a) * sp, rr(.6, 1.8), Math.sin(a) * sp, 2.5, 1.3 * s, rr(2.8, 4.4) * s, rr(1, 1.6), 0, C.white, .6, fl, .4); }
    const m2 = rich ? liveQ([3, 5, 7]) : 0; for (let i = 0; i < m2; i++) { const a = (i + rnd()) / m2 * TAU, q = R * rr(.2, .8); S.puffs.add(x + lx + Math.cos(a) * q, y + H * 1.1 + rr(-.2, .35) * R, z + lz + Math.sin(a) * q, t + 1.5 + rnd() * .8, Math.cos(a) * 2, rr(0, 1.5), Math.sin(a) * 2, 1, 2.6 * s, rr(4, 6) * s, rr(1.5, 2.3), 1, pick([C.pink, C.amber, C.gold]), .2, -1e3, .5); }
    // confetti: geyser, a fat ring over the garden, then rain out of the cap
    const nc = N(4200 * g * less), rs = Math.sqrt(s), RR = 25 * s; aim(UP);
    for (let i = 0; i < nc; i++) {
      const u = i / nc, k = confKind(), size = confSize(k, .9 + .15 * s); let px = x, py = y, pz = z, b = t;
      if (u < .30) { cone(.75, rr(16, 58) * rs); v.x += lx * .7; v.z += lz * .7; b += rnd() * rnd() * .42; px += rr(-.6, .6); pz += rr(-.6, .6); } // out of the chimney
      else if (u < .46) { const a = rnd() * TAU, sp = rr(12, 48) * rs, e = rr(-.1, .85); v.set(Math.cos(a) * sp * Math.cos(e), sp * Math.sin(e), Math.sin(a) * sp * Math.cos(e)); b += rnd() * .1; } // sideways over the garden
      else if (u < .76) { const a = rnd() * TAU, q = RR * (.12 + .92 * Math.pow(rnd(), .8)); px += Math.cos(a) * q; pz += Math.sin(a) * q; py = fl + .1; b += .05 + 1.35 * (1 - Math.pow(Math.max(0, 1 - q / RR), .385)); v.set(Math.cos(a) * rr(2, 9), rr(4, 17), Math.sin(a) * rr(2, 9)); } // thrown up by the shock ring, down again within a second
      else { const a = rnd() * TAU, q = R * Math.sqrt(rnd()) * 1.05; b += .35 + rnd() * 1.5; px += lx + Math.cos(a) * q; pz += lz + Math.sin(a) * q; py += H * (.85 + .1 * (b - t)) + rr(-.35, .5) * R * .6; v.set(Math.cos(a) * rr(2, 14), rr(-2, 9), Math.sin(a) * rr(2, 14)); } // rain out of the cap
      const kx = 1 / 1.95; S.confetti.add(px, py, pz, b, v.x, v.y, v.z, size, k, k === 2 ? (rnd() < .5 ? pick(GOLDS) : pick(FEST)) : pick(FEST), rr(18, 30), pile(px + v.x * kx, pz + v.z * kx, x, z, fl));
    }
    // glitter
    const ng = N(3000 * g * less); for (let i = 0; i < ng; i++) {
      const u = i / ng, c = rnd() < .8 ? pick(GOLDS) : pick(LIGHTS);
      if (u < .34) { cone(.55, rr(14, 58) * rs); S.glitter.add(x, y, z, t + rnd() * rnd() * .5, v.x, v.y, v.z, rr(1.2, 3.2), rr(.06, .17), 0, c, fl, rr(4, 9)); }
      else if (u < .66) S.glitter.add(x + lx * .9, y, z + lz * .9, t, rnd() * TAU, rnd(), rnd() * rnd(), rr(2.4, 3.9) * LL, rr(.06, .20), 2, c, -1e3, rr(4, 10), R, H);
      else if (u < .90) { const a = rnd() * TAU, q = R * Math.sqrt(rnd()) * 1.15; S.glitter.add(x + lx + Math.cos(a) * q, y + H * .95 + rr(-.3, .6) * R * .7, z + lz + Math.sin(a) * q, t + .4 + rnd() * 2, Math.cos(a) * rr(1, 9), rr(-3, 4), Math.sin(a) * rr(1, 9), rr(2, 4.5) * LL, rr(.06, .17), 1, c, fl, rr(4, 9)); }
      else { const a = rnd() * TAU, sp = 25 * s * rr(1, 2); S.glitter.add(x + Math.cos(a) * 3, fl + .1, z + Math.sin(a) * 3, t + rnd() * .1, Math.cos(a) * sp, 0, Math.sin(a) * sp, rr(.7, 1.6), rr(.1, .2), 3, pick(GOLDS), fl, rr(3, 6)); }
    }
    aim(UP); const nk = N(46 * g * less); for (let i = 0; i < nk; i++) { cone(rnd() < .3 ? 1.25 : .7, rr(20, 46) * rs); S.comets.add(x, y, z, t + rnd() * rnd() * .3, v.x, v.y, v.z, rr(1, 2), rr(.10, .20), rr(.16, .34), 0, rnd() < .45 ? pick(GOLDS) : pick(LIGHTS)); }
    ribbons(x, y, z, t, N(44 * g * less), 27 * rs, fl, UP, .85); paper(x, y, z, t, N(34 * g * less), 24 * rs, fl, UP, .9); strings(x, y, z, t, N(7 * g * less), 25 * rs, fl, UP, .8); thin = less; thinT = ctx.realTime ?? 0; // what the windows blow out follows in a moment and gets as thin
  }

  function glitterJet(pos, dir, { power = 1, dur = 1, parent = null, floorY = 0 } = {}) {
    const t = ctx.time, x = pos.x, y = pos.y, z = pos.z, sp = 9 + 11 * power, f = Math.min(floorY, y - .2); aim(dir); const nc = N(230 * power * dur), ng = N(210 * power * dur);
    for (let i = 0; i < nc; i++) { const b = i / nc; cone(.30, sp * rr(.5, 1.25) * (1 - .55 * b)); const k = confKind(); S.confetti.add(x, y, z, t + b * dur, v.x, v.y, v.z, confSize(k, .72), k, pick(FEST), rr(16, 26), f + .04 + rnd() * .3); }
    for (let i = 0; i < ng; i++) { const b = i / ng; cone(.22, sp * rr(.6, 1.5) * (1 - .5 * b)); S.glitter.add(x, y, z, t + b * dur, v.x, v.y, v.z, rr(.5, 1.3), rr(.08, .2), 0, rnd() < .8 ? pick(GOLDS) : pick(LIGHTS), f, rr(3, 7)); }
    const nk = N(9 * power * dur); for (let i = 0; i < nk; i++) { cone(.35, sp * rr(1, 1.7)); S.comets.add(x, y, z, t + rnd() * dur * .8, v.x, v.y, v.z, rr(.5, 1.1), rr(.06, .12), rr(.1, .2), 0, rnd() < .6 ? pick(GOLDS) : pick(LIGHTS)); }
    S.glows.add(x, y, z, t, dir.x * 1.6, dir.y * 1.6, dir.z * 1.6, 8, 2.6 * Math.sqrt(power), dur * 1.1, 0, C.gold, 1.5, 1.3, .03, 1, .6);
    const k = Math.max(1, Math.round(3 * power * dur * amt())); ribbons(x, y, z, t, k, sp * .9, f, dir, .4, .6); paper(x, y, z, t, k, sp * .9, f, dir, .4, .6);
  }

  // The tree always fits the shot: at most 88 m tall, smaller when the camera is close, so the star never leaves the frame.
  function fitTree(pos, scale) {
    const c = ctx.camera, e = c.matrixWorld.elements, d = Math.hypot(pos.x - e[12], pos.z - e[14]) + 15, up = Math.asin(Math.max(-1, Math.min(1, -e[9]))) + c.fov * Math.PI / 360;
    const facing = -(e[8] * (pos.x - e[12]) + e[10] * (pos.z - e[14])) / d; if (facing < .5) return scale; // looking somewhere else
    const top = e[13] - pos.y + d * Math.tan(Math.max(.1, Math.min(1.3, up))) * .93; return Math.max(.42, Math.min(scale, top / 91));
  }
  function treeCloud(pos, { scale = 1, fit = true } = {}) { useClockB(true); try { tree(pos, fit ? fitTree(pos, scale) : scale); } finally { useClockB(false); } }
  function tree(pos, k) {
    const t = clockB, x = pos.x, z = pos.z, y = pos.y, fl = y; const n = 6, tiers = []; const LIFE = 7.2, TS = 1.95, ts0 = t + TS; // the star lights up at TS
    S.tree.add(x, y, z, t, 13 * k, 2, 1.3); S.tree.add(x, y, z, t, 6.2 * k, 5, LIFE - .6, 17 * k); S.tree.add(x, y, z, t + .05, 34 * k, 4, 2.2);
    for (let i = 0; i < n; i++) { const u = i / (n - 1), R = (25 * (1 - u) + 6.2) * k, yy = (12 + 51 * Math.pow(u, .95)) * k, h = (17 - 3.5 * u) * k, b = t + .14 + i * .15; tiers.push({ R, y: yy, h, b }); S.tree.add(x, y + yy, z, b, R, 3, LIFE - (b - t) + u * .3, h, 0, 0, 12 * k); }
    // light
    S.glows.add(x, y + 6 * k, z, t, 0, 0, 0, 1, 44 * k, .7, 0, C.pale, 5, 1.5, .02, 2, 10); S.glows.add(x, y + 6 * k, z, t, 0, 0, 0, 1, 130 * k, .9, 2, C.pale, 3, 1.2, .02, 2.4, 10);
    S.rings.add(x, fl, z, t, 105 * k, -.9, 7.5, C.amber); S.glows.add(x, y + 30 * k, z, t, 0, 0, 0, 1, 60 * k, 1.6, 0, C.amber, .5, 1.2, .1, 1.4); S.glows.add(x, y + 38 * k, z, t + .5, 0, 0, 0, 1, 52 * k, 6.2, 0, C.lime, .16, 1.2, .8, 1.1);
    S.rings.add(x, fl, z, t + .05, 95 * k, 1.6, 2.6, C.gold); S.rings.add(x, fl, z, t + .3, 62 * k, 1, 2.2, C.amber); S.rings.add(x, fl, z, ts0, 80 * k, 1, 2, C.pale);
    // garlands: the light runs up the tree, one swag per tier
    for (let i = 0; i < n; i++) { const T = tiers[i], m = Math.round((22 + 58 * T.R / (31 * k)) * (Q0 ? 1 : .8)); for (let j = 0; j < m; j++) { const a = j / m * TAU + i * 1.1, w = .5 + .5 * Math.cos(a * 9), q = .80 + .05 * w, hh = Math.pow(1 - Math.pow(q, 1.18), 1.5) * T.h - w * T.R * .06 + .09 * T.R; S.glitter.add(x + Math.cos(a) * T.R * 1.10 * q, y + T.y + hh, z + Math.sin(a) * T.R * 1.10 * q, t + .85 + i * .15 + j / m * .22, 0, 0, 0, LIFE - 2 - rnd() * .5, .62 * k * (.8 + .4 * T.R / (32 * k)), 4, LIGHTS[(j + i) % 5], -1e3, 8, .10); } }
    // ornaments
    for (let i = 0; i < n - 1; i++) { const T = tiers[i], m = Math.max(4, Math.round(9 - i)); for (let j = 0; j < m; j++) { const a = (j + .5 * (i % 2)) / m * TAU + rnd() * .2, q = .97; S.solids.add(x + Math.cos(a) * T.R * 1.08 * q, y + T.y - T.R * .06, z + Math.sin(a) * T.R * 1.08 * q, t + 1 + i * .14 + rnd() * .22, (1.15 + .8 * T.R / (32 * k)) * k, pick([C.red, C.gold, C.red, C.cyan, C.magenta, C.gold, C.purple]), LIFE - 2.3 - rnd() * .4); } }
    // the star
    const ts = t + TS, sy = y + 81 * k, sl = LIFE - TS - .2; S.star.add(x, sy, z, ts, 7.4 * k, C.gold, sl);
    S.glows.add(x, sy, z, ts, 0, 0, 0, 1, 40 * k, .7, 0, C.white, 5, 1.4, .02, 2, 4); S.glows.add(x, sy, z, ts, 0, 0, 0, 1, 24 * k, sl, 0, C.gold, .42, 1.05, .1, .7, -3); S.glows.add(x, sy, z, ts, 0, 0, 0, 1, 130 * k, sl, 2, C.pale, 1.5, 1.15, .05, .8, 4); S.glows.add(x, sy, z, ts, 0, 0, 0, 1, 42 * k, sl, 1, C.pale, 1.9, 1.15, .05, .8, -2);
    // everything else that a neighbourhood can be covered in
    const nc = N(5200), rs = Math.sqrt(k); aim(UP); for (let i = 0; i < nc; i++) { const kd = confKind(), size = confSize(kd, 1.7); let px = x, py = y + 2, pz = z, b = t;
      if (i < nc * .45) { cone(.9, rr(25, 120) * rs); b += rnd() * rnd() * .5; } else { const T = tiers[(rnd() * rnd() * n) | 0], a = rnd() * TAU; px += Math.cos(a) * T.R; pz += Math.sin(a) * T.R; py += T.y; b = T.b + .3 + rnd() * 4.5; v.set(Math.cos(a) * rr(4, 30), rr(0, 16), Math.sin(a) * rr(4, 30)); }
      S.confetti.add(px, py, pz, b, v.x, v.y, v.z, size, kd, pick(FEST), rr(24, 36), fl + .05 + rnd() * .4); }
    const ng = N(4600); for (let i = 0; i < ng; i++) { const u = i / ng, c = rnd() < .62 ? pick(GOLDS) : pick([C.green, C.lime, C.red, C.cyan, C.magenta]);
      if (u < .3) { cone(.8, rr(30, 150) * rs); S.glitter.add(x, y + 2, z, t + rnd() * .5, v.x, v.y, v.z, rr(1.5, 4), rr(.25, .6), 0, c, fl, rr(3, 7)); }
      else { const T = tiers[Math.min(n - 1, (Math.pow(rnd(), 1.5) * n) | 0)], a = rnd() * TAU, q = T.R * rr(.98, 1.4); S.glitter.add(x + Math.cos(a) * q, y + T.y + rr(-.1, .5) * T.h, z + Math.sin(a) * q, T.b + .2 + rnd() * (u < .65 ? 1 : 5), Math.cos(a) * rr(1, 14), rr(-2, 8), Math.sin(a) * rr(1, 14), rr(2, 4.5), rr(.22, .55), 1, c, fl, rr(3, 7)); } }
    aim(UP); const nk = N(150); for (let i = 0; i < nk; i++) { cone(1.1, rr(40, 105) * rs); S.comets.add(x, y + 3, z, t + rnd() * .5, v.x, v.y, v.z, rr(1.5, 3), rr(.3, .6), rr(.2, .4), 0, rnd() < .4 ? pick(GOLDS) : pick(LIGHTS)); }
    for (let i = 0, q = N(90); i < q; i++) { cone(1.6, rr(20, 60)); S.comets.add(x, sy, z, ts + .02, v.x, v.y, v.z, rr(1, 2), rr(.25, .45), rr(.2, .35), 0, rnd() < .6 ? pick(GOLDS) : C.white); }
    ribbons(x, y + 3, z, t, N(110), 62 * rs, fl, UP, 1.05, 2); paper(x, y + 3, z, t, N(80), 56 * rs, fl, UP, 1.05, 1.9); strings(x, y + 3, z, t, N(14), 55 * rs, fl, UP, 1, 14, 22);
    const m = pickQ([6, 10, 14]); for (let i = 0; i < m; i++) { const a = (i + rnd()) / m * TAU, sp = 95 * k * rr(1, 1.6); S.puffs.add(x + Math.cos(a) * 9 * k, fl + 1.4, z + Math.sin(a) * 9 * k, t + .06, Math.cos(a) * sp, 2, Math.sin(a) * sp, 1.8, 4 * k, rr(8, 12) * k, rr(1.8, 2.8), 0, C.white, .6, fl, .5); }
  }

  function trail(kind = 'gift') {
    const big = kind === 'big', last = new THREE.Vector3(); let has = false, lt = 0, acc = 0; const w = big ? 1.5 : .30, col = big ? C.pale : C.gold;
    return {
      move(p) {
        const t = ctx.time; if (!has) { last.copy(p); lt = t; has = true; return; } const d = last.distanceTo(p); if (d < .15 || t <= lt) return;
        S.comets.add(last.x, last.y, last.z, t, p.x - last.x, p.y - last.y, p.z - last.z, big ? .9 : .62, w, Math.min(.1, t - lt), 1, col);
        acc += d * (big ? 11 : 7.5) * amt(); while (acc >= 1) { acc--; const f = rnd(), j = big ? 1.6 : .3; S.glitter.add(last.x + (p.x - last.x) * f + rr(-j, j), last.y + (p.y - last.y) * f + rr(-j, j), last.z + (p.z - last.z) * f + rr(-j, j), t, rr(-1.6, 1.6), rr(-1, 2), rr(-1.6, 1.6), rr(.5, 1.5), big ? rr(.14, .4) : rr(.07, .19), 1, rnd() < .72 ? pick(GOLDS) : pick(LIGHTS), -1e3, rr(3, 7)); }
        last.copy(p); lt = t;
      },
      end() { if (has) sparkle(last, { n: big ? 60 : 14 }); has = false; },
    };
  }

  const night = new THREE.Color(.20, .26, .48), sunup = new THREE.Color(.62, .50, .50);
  function update() { { const w = ctx.chase?.hero?.on || ctx.run?.big ? 0 : 1; shared.uClr.value += (w - shared.uClr.value) * Math.min(1, (ctx.realDt || .016) * 5); }
    const dt = ctx.dt || 0; clockB += dt + Math.max(0, (ctx.realDt || dt) - dt) * .85; // clock B hardly notices slow motion
    shared.uTime.value = ctx.time; shared.uTimeB.value = clockB; shared.uGrav.value = .6 + .4 * (ctx.route?.place?.gravity ?? 1); shared.uAmb.value.copy(night).lerp(sunup, Math.min(1, ctx.run?.dawn || 0)); for (const s of list) s.update(ctx.time, clockB);
  }
  { const real = ctx.time; ctx.time = -5e4; const o = new THREE.Vector3(0, 9, 0); for (let i = 0; i < 3; i++) { cheerBurst(o); glitterJet(o, UP); shockwave(o); snowPuff(o); sparkle(o); } ctx.time = real; recent.length = 0; for (const s of list) s.ring.forget(); }
  update();
  return { cheerBurst, glitterJet, treeCloud, shockwave, sparkle, trail, flash, snowPuff, update, systems: S, root };
}

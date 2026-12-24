// What makes a street more than a row of houses:
//   chain reactions   two or three houses on the same string. Lights between the nice ones, firecrackers between the naughty ones: one good throw and the rest goes by itself
//   moving targets    a getaway minivan, a mail truck, a drone with somebody else's present. They are a bonus, not on the list: missing one costs nothing
// ctx.extras = { live: the moving targets that can be hit now, targets(): everything that can be aimed at, hit(mover, kind), update(dt) }
import * as THREE from 'three';
import { shape, signs, simple } from './movers.js';
const BIG = 1.65; // the size of everything that flies: seen from 60 m a real one is a dot
const V = THREE.Vector3, clamp = THREE.MathUtils.clamp, UP = new V(0, 1, 0);

/* what comes by and when: r.at 2, 4 and 6 (a block is 132 m). way: how it moves; want: gift or coal */
const TRUCK = { type: 'truck', way: 'toward', gift: true, name: 'The Mailman', reason: 'Works tonight.' }, VAN = { type: 'van', way: 'away', name: 'The Getaway Van', reason: 'Took the decorations. All of them.' }, DRONE = { type: 'drone', way: 'across', name: 'The Drone', reason: 'Finders keepers.' };
const SHOW = {
  hell: [{ type: 'icecream', way: 'toward', name: 'The Ice Cream Truck', reason: 'Never sold one.' }, VAN, DRONE],
  heaven: [{ ...TRUCK, tint: 0xffffff }, { type: 'pig', way: 'away', gift: true, name: 'A Flying Pig', reason: 'You said it would never happen.' }, { type: 'pig', way: 'across', gift: true, name: 'Another Flying Pig', reason: 'They kept their promise too.' }],
  moon: [{ type: 'saucer', tint: 1, way: 'across', gift: true, name: 'A Commuter', reason: 'First present ever.' }, { type: 'saucer', way: 'away', name: 'The Saucer', reason: 'Beamed up a present.' }, DRONE],
  elfvillage: [{ type: 'train', way: 'toward', gift: true, name: 'The Toy Train', reason: 'Nobody admits to winding it up.' }, VAN, DRONE],
};
const showOf = (id) => SHOW[id] || [TRUCK, VAN, DRONE], AT = [2, 4, 6], WORTH = 10000;

export function createExtras(ctx, run) {
  const r = ctx.run, S = r.sleigh, low = !ctx.quality, bus = ctx.bus; simple(low); const rng = () => ctx.rng();
  const _a = new V(), _b = new V(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new V(), _c = new THREE.Color();

  /* ---------- strings ---------- */
  const STR = low ? 8 : 12, N = 11, cap = STR * N, paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .55, metalness: 0 }), hot = new THREE.MeshBasicMaterial({ vertexColors: true });
  // what flies carries its own light, or the night swallows it
  const vivid = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .5, metalness: 0 }); vivid.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += diffuseColor.rgb * .42;'); }; vivid.customProgramCacheKey = () => 'vivid';
  const inst = (g, m, n) => { const o = new THREE.InstancedMesh(g, m, n); o.frustumCulled = false; o.count = 0; o.instanceMatrix.setUsage(THREE.DynamicDrawUsage); ctx.scene.add(o); return o; };
  const plain = (g, col) => { const n = g.attributes.position.count, c = new Float32Array(n * 3); _c.set(col); for (let i = 0; i < n; i++) { c[i * 3] = _c.r; c[i * 3 + 1] = _c.g; c[i * 3 + 2] = _c.b; } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g; };
  const cord = inst(plain(new THREE.CylinderGeometry(.13, .13, 1, 5, 1, true), 0x14281d), paint, cap), bulbs = inst(plain(new THREE.SphereGeometry(.72, low ? 8 : 12, low ? 6 : 9).scale(1, 1.25, 1), 0xffffff), hot, cap), sticks = inst(cracker(), paint, cap);
  bulbs.setColorAt(0, _c.set(1, 1, 1)); bulbs.instanceColor.setUsage(THREE.DynamicDrawUsage); const BULB = [0xff2d2d, 0x2dff62, 0xffc02d, 0x2dd8ff, 0xff3dd0].map((c) => new THREE.Color(c));
  function cracker() { const g = new THREE.LatheGeometry([[0, -.62], [.2, -.62], [.2, -.5], [.215, -.5], [.215, -.36], [.2, -.36], [.2, .36], [.215, .36], [.215, .5], [.2, .5], [.2, .62], [.03, .62], [.03, .9], [0, .9]].map(([x, y]) => new THREE.Vector2(x, y)), low ? 7 : 10), p = g.attributes.position, c = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { _c.set(p.getY(i) > .63 ? 0x3a2a20 : Math.hypot(p.getX(i), p.getZ(i)) > .209 ? 0xffc64a : 0xe3202b); c.set([_c.r, _c.g, _c.b], i * 3); } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g; }
  const links = []; let dirty = true, clock = 0; // the lights chase each other along the string: that is what says they belong together
  // a chunk gets one string at most: neighbours who want the same thing, close enough to share a cord
  function tie(c) {
    c.linked = true; if (links.length > 5 || rng() > (ctx.route.place?.chains ?? .6)) return; const free = c.houses.filter((h) => h.mark && !h.served && !h.pending && !h.gone && !h.link), near = (a, b) => a.chimney.distanceTo(b.chimney); let best = null, bd = 34;
    for (const a of free) for (const b of free) if (a !== b && a.info.naughty === b.info.naughty) { const d = near(a, b); if (d < bd && d > 6) { bd = d; best = [a, b]; } } if (!best) return;
    let more = null, md = 31, front = false; for (const h of free) if (!best.includes(h) && h.info.naughty === best[0].info.naughty) for (const e of [0, 1]) { const d = near(best[e], h); if (d < md && d > 6) { md = d; more = h; front = !e; } } if (more) front ? best.unshift(more) : best.push(more);
    if (links.length * N + (best.length - 1) * N > cap) return; const L = { houses: best, naughty: !!best[0].info.naughty, fired: false, dead: false, edges: [] }; for (const h of best) h.link = L;
    for (let i = 1; i < best.length; i++) { const a = best[i - 1].chimney, b = best[i].chimney, sag = .8 + a.distanceTo(b) * .07, pts = []; for (let k = 0; k <= N; k++) { const u = k / N; pts.push(new V().lerpVectors(a, b, u).setY(a.y + (b.y - a.y) * u - sag * 4 * u * (1 - u) + 2.6)); } L.edges.push({ pts, from: -1, u: 0, phase: rng() * 9 }); } links.push(L); dirty = true;
  }
  function draw() {
    dirty = false; let nc = 0, nb = 0, ns = 0; for (const L of links) for (const e of L.edges) for (let k = 0; k < N; k++) {
      const gone = e.from < 0 ? false : e.from === 0 ? k / N < e.u : k / N > 1 - e.u; if (gone || nc >= cap) continue; const p = e.pts[k], q = e.pts[k + 1]; _a.subVectors(q, p); const d = _a.length(); _q.setFromUnitVectors(UP, _a.divideScalar(d)); _m.compose(_b.lerpVectors(p, q, .5), _q, _s.set(1, d * 1.02, 1)); cord.setMatrixAt(nc++, _m); if (!k) continue;
      if (L.naughty) { for (const t of [-.5, .5]) if (ns < cap && (t < 0 || k % 2)) { _q.setFromAxisAngle(_a.set(_a.z, 0, -_a.x).normalize(), Math.PI + t * 1.1); sticks.setMatrixAt(ns++, _m.compose(_b.copy(p).addScaledVector(UP, -1.2), _q, _s.setScalar(2.1))); } }
      else { bulbs.setMatrixAt(nb, _m.makeTranslation(p.x, p.y - .8, p.z)); bulbs.setColorAt(nb++, _c.copy(BULB[k % 5]).multiplyScalar(1.5 + 3.5 * Math.max(0, Math.sin(clock * 9 - k * 1.1 + e.phase)) ** 3)); }
    } cord.count = nc; bulbs.count = nb; sticks.count = ns; cord.instanceMatrix.needsUpdate = bulbs.instanceMatrix.needsUpdate = sticks.instanceMatrix.needsUpdate = true; bulbs.instanceColor.needsUpdate = true;
  }
  // the spark that runs along
  const glowT = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, '#fff'); g.addColorStop(.25, '#ffe9a8'); g.addColorStop(.6, 'rgba(255,170,60,.35)'); g.addColorStop(1, 'rgba(255,120,20,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
  const sparks = Array.from({ length: 4 }, () => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowT, color: new THREE.Color(5, 3.6, 1.8), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false })); s.visible = false; ctx.scene.add(s); return s; });
  const HOP = .3, WORD = ['', 'CHAIN REACTION', 'STILL GOING']; const going = [];
  function fire(L, h, kind) {
    if (L.fired) return; L.fired = true; const at = L.houses.indexOf(h); let any = 0;
    for (const dir of [1, -1]) for (let i = at + dir, n = 1; i >= 0 && i < L.houses.length; i += dir, n++) { const o = L.houses[i], e = L.edges[dir > 0 ? i - 1 : i], ok = !o.served && !o.pending && !o.gone; if (ok) { o.pending = 1; any++; if (r.lock === o) { r.lock = null; bus.emit('lock', { house: null }); } } going.push({ L, e, o: ok ? o : null, kind, t: -(n - 1) * HOP, n: any, dir, spark: null, on: false }); }
    if (any) run.talk('chain', { n: any + 1 });
  }
  function burn(dt) {
    for (let i = going.length - 1; i >= 0; i--) { const g = going[i]; g.t += dt; if (g.t < 0) continue; if (!g.on) { g.on = true; g.e.from = g.dir > 0 ? 0 : 1; g.spark = sparks.find((s) => !s.visible) || null; if (g.spark) g.spark.visible = true; ctx.audio?.sfx?.('whistle', { pos: g.o?.chimney, T: HOP, gain: .7, pitch: 1.3 + g.n * .15 }); }
      const u = Math.min(1, g.t / HOP); g.e.u = u; dirty = true; if (g.spark) { const w = (g.dir > 0 ? u : 1 - u) * N, k = Math.min(N - 1, Math.floor(w)); g.spark.position.lerpVectors(g.e.pts[k], g.e.pts[k + 1], w - k); g.spark.scale.setScalar(4.4 + rng() * 2.4); }
      if (u < 1) continue; going.splice(i, 1); if (g.spark) g.spark.visible = false; if (!g.o) continue;
      if (r.active) { ctx.audio?.sfx?.('bell', { flat: true, pitch: 1.12 ** (g.n * 2 + 1), gain: .9 }); run.resolve(g.o, g.kind, { quiet: true, chain: g.n, word: WORD[Math.min(2, g.n)] }); ctx.chase?.shake?.(.24); } else g.o.pending = 0; }
  }
  bus.on('hit', ({ house: h, verdict, kind }) => { if (kind !== 'big' && h?.link && !h.link.fired && (verdict === 'cheer' || verdict === 'wreck')) fire(h.link, h, kind); });

  /* ---------- moving targets ---------- */
  const sign = signs(), board = new THREE.MeshStandardMaterial({ map: sign.tex, roughness: .7, emissive: 0xffffff, emissiveMap: sign.tex, emissiveIntensity: .5 }), blurM = new THREE.MeshBasicMaterial({ color: 0xcfd8ff, transparent: true, opacity: .22, depthWrite: false, side: THREE.DoubleSide }), stock = new Map(), live = []; let place = null, set = [], due = 0;
  function build(def) {
    const id = def.type + (def.tint ?? ''); if (stock.has(id)) return stock.get(id); const q = shape(def.type, def.tint), g = new THREE.Group(), add = (geo, m, cast) => { const o = new THREE.Mesh(geo, m); o.castShadow = !!cast; o.frustumCulled = false; g.add(o); return o; }; g.scale.setScalar(BIG);
    if (q.solid) add(q.solid, vivid, !low); if (q.lit) add(q.lit, hot); if (q.sign) add(sign.plane(q.sign), board); if (q.rotors) { const m = new THREE.InstancedMesh(q.spin ? new THREE.CircleGeometry(1.5, 22) : new THREE.CircleGeometry(.74, 18).rotateX(-Math.PI / 2), blurM, q.rotors.length); q.rotors.forEach((p, i) => m.setMatrixAt(i, _m.makeTranslation(...p))); m.frustumCulled = false; g.add(m); }
    g.visible = false; ctx.scene.add(g); const it = { g, q, busy: false }; stock.set(id, it); return it;
  }
  function stage() { place = ctx.route.place; set = showOf(place?.id); for (const d of set) build(d); }
  // They fly next to him, over the first row of roofs: straight ahead the sleigh is in the way. A phone sees less to the sides
  const aside = () => innerWidth < innerHeight * .85 ? 9.5 : 15.5;
  function spawn(def) {
    const it = build(def); if (it.busy) return; it.busy = true; it.g.visible = true; const side = S.pos.x > 0 ? -1 : 1, z = S.pos.z - ({ toward: 215, away: 122, across: 100 })[def.way];
    const o = { mover: true, def, it, info: { name: def.name, reason: def.reason, naughty: !def.gift }, mark: { extra: true }, chimney: new V(), pos: new V(S.pos.x * .5 + side * (def.way === 'across' ? 46 : aside()), 14, z), vel: new V(), side, t: 0, ry: 0, spin: 0, vy: 0, up: 0, tilt: 0, served: false, pending: 0, gone: 0, out: 0 };
    live.push(o); move(o, 1e-4); ctx.audio?.sfx?.(def.way === 'toward' ? 'partyHorn' : 'whoosh', { pos: o.pos, gain: 1.4 }); run.talk('mover:' + def.type + (def.gift && def.type === 'saucer' ? 'Gift' : ''), { name: def.name }, true); bus.emit('mover', { mover: o });
  }
  function move(o, dt) {
    const d = o.def, v = r.speed * (r.slowBy ?? 1), P = o.pos, before = P.x; o.t += dt;
    if (o.served && o.right && !d.gift) { // coal: that was that. The driver is fine, they always are
      o.out += dt; o.vel.multiplyScalar(Math.exp(-1.3 * dt)); o.vy -= 24 * dt; P.y += o.vy * dt; if (P.y < 0 && o.vy < 0) { P.y = 0; if (o.vy < -7) { ctx.fx?.snowPuff?.(P, { radius: 5, power: 1.1 }); ctx.audio?.sfx?.('thud', { pos: P }); } o.vy *= -.28; o.spin *= .55; } o.spin *= Math.exp(-.7 * dt); o.ry += o.spin * dt; P.addScaledVector(o.vel, dt); o.tilt = damp(o.tilt, .3, 3, dt);
    } else {
      if (d.way === 'across') { o.vel.set(-o.side * (o.t > 7 ? 16 : 12.5), 0, -v * .74); P.x += o.vel.x * dt; }
      else { if (Math.abs(S.pos.x) > 3) o.side = S.pos.x > 0 ? -1 : 1; o.vel.set(0, 0, d.way === 'toward' ? 9 : -v * (o.served ? .9 : .6)); P.x = damp(P.x, clamp(S.pos.x * .5 + o.side * aside(), -24, 24), 2.2, dt) + Math.sin(o.t * 2.2) * 2.6 * dt; }
      if (o.served) o.up += dt * (4 + o.up); /* so happy that it leaves upward */ P.y = 14 + Math.sin(o.t * 2.1) * .9 + o.up; P.z += o.vel.z * dt; const vx = dt > .001 ? (P.x - before) / dt : 0, face = d.way === 'toward' || d.type === 'van' ? 0 : Math.PI; o.ry = damp(o.ry, face + clamp(vx * (d.way === 'toward' ? .04 : -.04), -.7, .7), 8, dt); if (o.t < .1) o.ry = face; o.tilt = clamp(vx * .02, -.35, .35) + Math.sin(o.t * 1.7) * .06;
    }
    const g = o.it.g; g.position.copy(P); g.rotation.set(0, o.ry, o.tilt, 'YXZ'); o.chimney.set(P.x, P.y + o.it.q.size * BIG * .8, P.z);
  }
  const damp = THREE.MathUtils.damp;
  // a delivery that arrives. Right or wrong, nobody loses a combo over a drone
  const GOT = { gift: ['SIGNED FOR', 'OVERTIME: PAID', 'SPECIAL DELIVERY', 'MOVING GIFT'], coal: ['PULLED OVER', 'RETURN TO SENDER', 'STOLEN GOODS: LUMPY', 'NO LONGER MOVING'], wrong: ['CLOSE ENOUGH', 'NOT WHAT THEY ORDERED'] };
  function hit(o, kind) {
    if (o.served) return; o.pending = 0; o.served = true; if (r.lock === o) r.lock = null; const right = kind === 'big' || (kind === 'gift') === !!o.def.gift, pos = o.chimney.clone(), coal = kind === 'coal' || kind === 'big' && !o.def.gift; o.right = right; const points = right && r.active ? run.bonus(WORTH) : 50; if (!right) r.score += 50;
    if (coal) { ctx.fx?.coalBlast?.(pos, { power: 1.05, floorY: 0 }); if (right) { o.vy = 9; o.spin = 8 * (rng() < .5 ? 1 : -1); if (o.def.type !== 'icecream') ctx.fx?.burst?.('present', pos, { n: low ? 6 : 14, speed: 13 }); } } else { ctx.fx?.cheerBurst?.(pos, { power: right ? 1.35 : .8, floorY: 0, full: right }); ctx.fx?.burst?.('present', pos, { n: low ? 5 : 11, speed: 10 }); }
    bus.emit('shock', { pos, radius: 20, strength: 1, kind: coal ? 'coal' : 'cheer' }); ctx.audio?.sfx?.(coal ? 'deflate' : 'partyHorn', { pos, gain: 1.2 }); ctx.chase?.shake?.(.34); if (right) ctx.slow?.(.5, .1);
    const list = GOT[right ? kind === 'big' ? o.def.gift ? 'gift' : 'coal' : kind : 'wrong']; bus.emit('mover:hit', { house: o, kind, verdict: right ? coal ? 'wreck' : 'cheer' : coal ? 'wrongCoal' : 'wrongGift', right, pos, points, combo: r.combo, power: 1, word: list[Math.floor(rng() * list.length)] }); run.talk(right ? 'caught:' + (o.def.gift ? 'gift' : 'coal') : 'wrong' + (coal ? 'Coal' : 'Gift'), { name: o.info.name, reason: o.info.reason });
  }
  bus.on('big:boom', ({ pos }) => { for (const o of live) if (!o.served && Math.abs(o.pos.z - pos.z) < 80) hit(o, 'big'); });
  const away = (o) => { o.it.g.visible = false; o.it.busy = false; o.gone = 1; if (r.lock === o) r.lock = null; const i = live.indexOf(o); if (i >= 0) live.splice(i, 1); };
  function clear() { while (live.length) away(live[0]); for (const L of links) for (const h of L.houses) h.link = null; links.length = going.length = 0; for (const s of sparks) s.visible = false; for (const c of ctx.route.chunks) c.linked = false; due = 0; dirty = true; }
  bus.on('run:start', clear); bus.on('run:end', clear);

  function update(dt) {
    if (ctx.route.place !== place) { stage(); clear(); } const on = r.active && ctx.route.plan.on;
    if (on) { for (const c of ctx.route.chunks) if (!c.linked && c.block >= 1 && c.houses.length && c.z0 < S.pos.z - 95) tie(c); while (due < AT.length && r.at >= AT[due]) { const d = set[due++]; if (d && !r.big && r.tally.done < r.tally.total - 8) spawn(d); } }
    for (let i = links.length - 1; i >= 0; i--) { const L = links[i]; if (L.houses.every((h) => h.chimney.z > S.pos.z + 22 || !ctx.route.houses.includes(h)) && !going.some((g) => g.L === L)) { for (const h of L.houses) h.link = null; links.splice(i, 1); dirty = true; } }
    burn(dt); for (let i = live.length - 1; i >= 0; i--) { const o = live[i]; move(o, dt); const z = S.pos.z - o.pos.z; if (!o.served && !o.pending && !o.gone && (z < 11 || Math.abs(o.pos.x) > 50)) { o.gone = 1; } if (z < -30 || z > 260 || Math.abs(o.pos.x) > 70 || o.out > 6) away(o); }
    clock += dt; if (dirty || bulbs.count) draw();
  }
  stage(); const none = []; draw();
  return { live, links, update, hit, spawn, set: () => set, targets: () => live.length ? ctx.route.houses.concat(live) : ctx.route.houses, guides: () => live.length ? live.filter((o) => !o.served && !o.gone && S.pos.z - o.pos.z < 125 && Math.abs(o.pos.x) < 40) : none };
}

// The hero assembly: sleigh, load, Santa, team, reins. Steering state (ctx.run.sleigh) is read-only and crisp; everything you SEE is
// derived from it by a chain of coupled springs: team (instant) -> reins -> sleigh body -> sack -> presents -> bells, lanterns, ribbons.
// All secondary physics runs in `group` space: a non-rotating frame that rides on the control position, so distance never costs precision.
import * as THREE from 'three';
import { createSleighModel } from './sleigh-model.js';
import { sleighId } from './sleighs/index.js';
import { santaId } from './santas.js';
import { createWarmer, air } from '../core/warm.js';
import { quiet, hideBones } from '../core/still.js';

const V3 = THREE.Vector3, Q4 = THREE.Quaternion, M4 = THREE.Matrix4;
const TAU = Math.PI * 2, G = 9.81;
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
const sat = (x, m) => m * Math.tanh(x / m);                       // soft limiter: big inputs never throw anything out
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));

// Damped spring, semi-implicit Euler. f in Hz, z = damping ratio. `a` keeps the last acceleration so the next link can feel it.
class Spring {
  constructor(f, z, x = 0) { this.k = (TAU * f) ** 2; this.c = 2 * z * TAU * f; this.x = x; this.v = 0; this.a = 0; }
  step(h, target, force) { this.a = -this.k * (this.x - target) - this.c * this.v + force; this.v += this.a * h; this.x += this.v * h; }
}

const T = {                                                       // tuning, all in one place
  accGain: .5, accMax: 34,                                        // steering can pull 10 g; the visuals see a softened version of it
  swing: .2, swingRoll: .16, squat: .05, surge: .05, bank: .88, yaw: .7, maxRoll: .6, maxYaw: .6, maxPitch: .35, upright: .62,    // sleigh body: yaw slip, outward roll kick, pitch from vertical and forward g
  feel: .85, feelMax: 26,                                          // how much of the ride the load notices, and the most it ever notices
  sackTilt: .46, neck: .8, mouth: 2.0, squash: .85, slosh: .22,
  pFeel: .5, pFeelMax: 15, pLift: .5, pLiftMax: 21, whip: .30,               // same for the presents
  loose: .6,                                                      // < 1 makes presents tip earlier than real boxes would
  popEvery: 2.6,
};

export async function createHero(ctx) {
  const group = new THREE.Group(); group.name = 'hero';
  let model = await createSleighModel(ctx, sleighId(ctx));
  const body = new THREE.Group(); body.name = 'sleighBody'; group.add(body);
  const mount = () => { body.add(model.root); if (model.sack.mesh) group.add(model.sack.mesh); for (const m of model.loadMeshes) group.add(m); }; mount();

  let santa = placeholderSanta(), team = placeholderTeam();
  let santaReal = false, teamReal = false;
  try { const m = await import('./santa.js'); santa = await m.createSanta(ctx); santaReal = true; } catch (e) { console.info('santa placeholder:', String(e).slice(0, 160)); }
  try { const m = await import('./reindeer.js'); team = await m.createTeam(ctx); teamReal = true; } catch (e) { console.info('team placeholder:', String(e).slice(0, 160)); }
  let A0 = model.anchors;
  const seat = new THREE.Group(); const SIZE = { up: .34, scale: 1.50 }; seat.position.copy(A0.santa); seat.scale.setScalar(santaReal ? SIZE.scale : 1); if (santaReal) seat.position.y += SIZE.up; body.add(seat); seat.add(santa.group);   // up on the step, over the load and the sign: this is how most people see him
  const teamPivot = new THREE.Group(); teamPivot.position.copy(A0.team); group.add(teamPivot); if (teamReal) group.add(team.group); else teamPivot.add(team.group);   // the real team steers itself in world space

  // ---------------------------------------------------------------- state
  const B = { x: new Spring(1.35, .42), y: new Spring(1.75, .28), z: new Spring(1.2, .5), yaw: new Spring(1.2, .52), roll: new Spring(1.7, .5), pitch: new Spring(1.35, .28) };
  const K = { tx: new Spring(.82, .19), tz: new Spring(.9, .2), nx: new Spring(1.35, .15), nz: new Spring(1.45, .16), mx: new Spring(2.15, .12), mz: new Spring(2.3, .13),
    q: new Spring(1.7, .17), w: new Spring(1.05, .17), sx: new Spring(1.5, .5), sz: new Spring(1.5, .5) };
  const L = { lean: new Spring(1.7, .55), pitch: new Spring(1.6, .6), yaw: new Spring(4, .8), bank: new Spring(3.6, .7), tpitch: new Spring(3.2, .7), heave: new Spring(1.5, .4) };
  const acc = new V3(), velPrev = new V3(), aS = new V3(); let haveVel = false, speed01 = 0, wind = 0, brace = 0, grabCd = 0, popCd = 1, armed = 0, t = 0, reinsT = .5;
  const PIVOT = new V3(0, .35, -1.7);                              // the body swings around a point near the hitch, so the tail does the travelling
  const bq = new Q4(), bp = new V3(), be = new THREE.Euler(0, 0, 0, 'YXZ');
  const rng = ctx.rng?.fork ? ctx.rng.fork() : Math.random;

  // presents
  const boxes = () => { const P = model.presents.map((d, i) => ({ d, i, H: new V3(), Hp: new V3(), Vp: new V3(), aF: new V3(), init: false,
    sx: 0, sz: 0, vx: 0, vz: 0, lx: 0, lz: 0, wlx: 0, wlz: 0, lvl: 0, rx: 0, rz: 0, wx: 0, wz: 0, y: 0, vy: 0, tw: 0, vt: 0, flip: 0, flipT: 1, flipN: 1, flipAx: new V3(1, 0, 0), arc: 0,
    qf: new Q4(), pf: new V3(), hq: new Q4().setFromEuler(new THREE.Euler(d.tilt?.[0] || 0, d.yaw || 0, d.tilt?.[1] || 0, 'YXZ')), ci: (i % 2 ? 1 : -1) * (.6 + (i * .37 % 1) * .8), hit: 0, m: new M4() }));
    for (const p of P) p.lvl = typeof p.d.parent === 'number' ? P[p.d.parent].lvl + 1 : 0; return P; }; let P = boxes();
  // pendulums: lanterns, bells, the sign under the tail, candy canes in the rack
  const hangers = () => (model.pendulums || []).map((d) => ({ d, ax: 0, az: 0, vx: 0, vz: 0, H: new V3(), Hp: new V3(), Vp: new V3(), init: false })); let pend = hangers();

  // ---------------------------------------------------------------- scratch
  const _v = new V3(), _w = new V3(), _r = new V3(), _a = new V3(), _q = new Q4(), _q2 = new Q4(), _iq = new Q4(), _pp = new V3(), _pq = new Q4(), _s1 = new V3(1, 1, 1), _om = new V3(), _al = new V3(), _m = new M4(), _pq2 = new Q4();
  const X = new V3(1, 0, 0), Y = new V3(0, 1, 0), Zax = new V3(0, 0, 1);
  const bones = model.sack.bones.map(() => ({ p: new V3(), q: new Q4(), s: new V3(1, 1, 1) }));

  const noise = (s, f) => Math.sin(t * f + s) * .5 + Math.sin(t * f * 1.73 + s * 2.1) * .3 + Math.sin(t * f * 2.9 + s * 3.7) * .2;

  function stepBody(h, S) {
    const ax = aS.x, ay = aS.y, az = aS.z, turb = .35 + speed01 * .9 + (S.boost || 0) * 1.2;
    B.x.step(h, 0, -ax * .85 + noise(1, 3.1) * 1.4 * turb);
    B.y.step(h, 0, -ay * .85 + noise(4, 4.3) * 3.6 * turb);
    B.z.step(h, 0, -az * .8);
    // yaw: nose follows the team, tail keeps going where it was going
    B.yaw.step(h, (S.yaw || 0) * T.yaw, -ax * T.swing + noise(7, 2.3) * .5 * turb);
    // roll: weight shifts outward first, then the bank catches it and overshoots; the sack leaning out pulls the sleigh with it
    B.roll.step(h, (S.bank || 0) * T.bank, ax * T.swingRoll * .5 - K.tx.x * 5 + noise(11, 2.9) * 1.1 * turb);
    B.pitch.step(h, S.pitch || 0, ay * T.squat * 1.6 - az * T.surge * 1.6 + K.tz.x * 4 + noise(17, 3.7) * .9 * turb);
    be.set(sat(B.pitch.x, T.maxPitch), sat(B.yaw.x, T.maxYaw), sat(B.roll.x, T.maxRoll)); bq.setFromEuler(be);
    _v.copy(PIVOT).applyQuaternion(bq); bp.copy(PIVOT).sub(_v); bp.x += B.x.x; bp.y += B.y.x; bp.z += B.z.x;
    _om.set(B.pitch.v, B.yaw.v, B.roll.v); _al.set(B.pitch.a, B.yaw.a, B.roll.a);
  }
  // acceleration felt at a sleigh-local point, in sleigh-local axes (gravity included)
  function feltAt(local, out) {
    _r.copy(local).sub(PIVOT).applyQuaternion(bq);
    out.copy(_al).cross(_r); _w.copy(_om).cross(_r); _w.crossVectors(_om, _w); out.add(_w);
    out.x += aS.x + B.x.a; out.y += aS.y + B.y.a; out.z += aS.z + B.z.a;
    out.multiplyScalar(-T.feel); out.x = sat(out.x, T.feelMax); out.z = sat(out.z, T.feelMax); out.y = sat(out.y, T.feelMax) - G;
    return out.applyQuaternion(_iq.copy(bq).invert());
  }

  function stepSack(h) {
    const D = model.sack; feltAt(D.base, _a); const fx = _a.x, fy = _a.y + G, fz = _a.z;
    const stiff = (s) => -90 * s.x * s.x * s.x;
    K.tx.step(h, 0, fx * T.sackTilt + stiff(K.tx)); K.tz.step(h, D.leanZ || 0, fz * T.sackTilt + stiff(K.tz));
    K.nx.step(h, 0, fx * T.neck - K.tx.a * .55 + stiff(K.nx)); K.nz.step(h, 0, fz * T.neck - K.tz.a * .55 + stiff(K.nz));
    K.mx.step(h, 0, fx * T.mouth - K.nx.a * .5 + stiff(K.mx)); K.mz.step(h, 0, fz * T.mouth - K.nz.a * .5 + stiff(K.mz));
    K.q.step(h, 0, fy * T.squash - 260 * K.q.x ** 3 * 10); K.w.step(h, 0, -B.yaw.a * .8);
    K.sx.step(h, 0, fx * .32); K.sz.step(h, 0, fz * .28);
    // bend the axis: integrate the lean angle up the sack
    const n = bones.length, H = D.height; _pp.copy(D.base); _pp.x += clamp(K.sx.x, -.08, .08); _pp.z += clamp(K.sz.x, -.1, .03);
    const q = clamp(K.q.x, -.24, .26), fat = 1 / Math.sqrt(1 + q);
    let yPrev = 0;
    for (let i = 0; i < n; i++) {
      const u = D.boneY[i], s1 = smooth(-.1, .4, u), s2 = smooth(.42, .78, u), s3 = smooth(.72, 1, u);
      const lx = K.tx.x * s1 + K.nx.x * s2 * .8 + K.mx.x * s3 * .8, lz = K.tz.x * s1 + K.nz.x * s2 * .8 + K.mz.x * s3 * .8;
      const dy = (u - yPrev) * H * (1 + q); yPrev = u;
      _pp.x += Math.sin(lx) * dy; _pp.z += Math.sin(lz) * dy; _pp.y += Math.cos(lx) * Math.cos(lz) * dy;
      const b = bones[i], belly = Math.sin(Math.PI * clamp(u * 1.15, 0, 1));
      _q.setFromAxisAngle(Zax, -lx); _q2.setFromAxisAngle(X, lz); _q.multiply(_q2); _q2.setFromAxisAngle(Y, K.w.x * u); _q.multiply(_q2);
      _v.copy(_pp); _v.x += K.tx.x * belly * T.slosh; _v.z += K.tz.x * belly * T.slosh; { const room = smooth(.5, .95, u) * 1.5; _v.z = Math.min(_v.z, D.base.z + .05 + room); _v.x = clamp(_v.x, D.base.x - .1 - room, D.base.x + .1 + room); }   // walls of the tub
      b.p.copy(_v).applyQuaternion(bq).add(bp); b.q.copy(bq).multiply(_q);
      const wob = Math.sin(t * 9 + u * 5) * .008 * (1 + speed01);
      b.s.set(fat * (1 + wob + Math.abs(K.tx.x) * .05 * belly), 1 + q, fat * (1 - wob));
    }
  }

  function parentPose(p) {                                         // -> _pp, _pq
    const par = p.d.parent;
    if (par === 'deck') { _pp.copy(bp); _pq.copy(bq); }
    else if (typeof par === 'string') { const b = bones[+par.slice(4)]; _pp.copy(b.p); _pq.copy(b.q); }
    else { const o = P[par]; _pp.copy(o.pf); _pq.copy(o.qf); }
  }

  function rock(p, ax, h, f, gn, half, hy) {                       // rocking block: tips over its lower edge past a threshold, clatters back
    const rk = ax === 0 ? 'rx' : 'rz', wk = ax === 0 ? 'wx' : 'wz';
    let r = p[rk], w = p[wk]; const al = clamp(Math.atan2(half, hy), .3, .85), R = Math.hypot(half, hy), Kq = .75 / Math.max(R, .32);
    const s = r !== 0 ? Math.sign(r) : Math.sign(f), m = Math.abs(r);
    const drive = f * Math.cos(al - m) * Kq, hold = gn * Math.sin(Math.max(al - m, .12)) * Kq * T.loose;
    if (r === 0 && w === 0 && Math.abs(drive) < hold) return;
    let a = drive - s * hold - w * .9; const soft0 = p.lvl ? .1 : .2; if (m > soft0) a -= s * (m - soft0) * 230 + w * 3;
    w += a * h; const nr = r + w * h;
    if (r !== 0 && nr * r <= 0 || r === 0 && nr * s < 0) { const v = Math.abs(w); p.hit = Math.max(p.hit, v); w = v > .55 ? w * .42 : 0; r = v > .55 ? Math.sign(w) * 1e-4 : 0; } else r = nr;
    p[rk] = clamp(r, -.42, .42); p[wk] = clamp(w, -9, 9);
  }

  function stepPresent(p, h) {
    const d = p.d; parentPose(p);
    p.H.set(d.home[0], d.home[1], d.home[2]).applyQuaternion(_pq).add(_pp);
    if (!p.init) { p.Hp.copy(p.H); p.Vp.set(0, 0, 0); p.aF.set(0, 0, 0); p.init = true; }
    _v.copy(p.H).sub(p.Hp).multiplyScalar(1 / h); p.Hp.copy(p.H);
    _a.copy(_v).sub(p.Vp).multiplyScalar(1 / h); p.Vp.copy(_v);
    _a.x = clamp(_a.x, -70, 70); _a.y = clamp(_a.y, -70, 70); _a.z = clamp(_a.z, -70, 70);
    p.aF.lerp(_a, 1 - Math.exp(-h * 70));                          // the hit from below arrives a hair late
    _w.set(sat((-aS.x - p.aF.x) * T.pFeel, T.pFeelMax), sat((-aS.y - p.aF.y) * T.pLift, T.pLiftMax) - G, sat((-aS.z - p.aF.z) * T.pFeel, T.pFeelMax)).applyQuaternion(_iq.copy(_pq).invert());
    const hx = d.half[0], hy = d.half[1], hz = d.half[2];
    // vertical: free flight or resting
    if (p.y > 0 || p.vy > 0 || _w.y > 0) {
      p.vy += (_w.y - (p.flip ? 3 : 0)) * h; p.y += p.vy * h;
      if (!p.flip && p.y > .16) p.vy -= (p.y - .16) * 160 * h; if (p.y > 1.6) { p.y = 1.6; p.vy = Math.min(p.vy, 0); }
      if (p.y <= 0) {
        const v = -p.vy; p.y = 0; p.vy = v > 1.1 ? v * .34 : 0;
        if (v > .8) { p.wx += (p.ci) * v * .5; p.wz += (p.ci > 0 ? -1 : 1) * v * .35; p.hit = Math.max(p.hit, v * .8);
          if (typeof d.parent === 'string' && d.parent !== 'deck') K.q.v -= v * .09; else B.y.v -= v * .015; }
        if (p.flip) { p.flip = 0; p.wlx += Math.sign(p.arc) * -1.6; let q = p; while (typeof q.d.parent === 'number') { q = P[q.d.parent]; q.wlx += Math.sign(p.arc) * -1.1; q.hit = 2.2; } K.q.v -= .5; }
      }
    }
    const gn = Math.max(1.2, -_w.y), air = p.y > .02 ? 1 : 0;
    if (!air) { rock(p, 0, h, _w.x, gn, hx, hy); rock(p, 1, h, _w.z, gn, hz, hy); } else { p.rx *= 1 - 3 * h; p.rz *= 1 - 3 * h; }
    // slide with a spring back to its slot
    const k = air ? 60 : 105, c = air ? 9 : 6.4;
    p.vx += (_w.x * .55 - k * p.sx - c * p.vx) * h; p.vz += (_w.z * .55 - k * p.sz - c * p.vz) * h; p.sx = clamp(p.sx + p.vx * h, -.3, .3); p.sz = clamp(p.sz + p.vz * h, -.3, .3);
    p.vt += (-62 * p.tw - 3 * p.vt + _w.x * p.ci * .16) * h; p.tw = clamp(p.tw + p.vt * h, -.5, .5);
    // tower whip: each storey leans on the one below with its own slow, barely damped spring, so the lean arrives late and overshoots
    { const f = 9.6 - p.lvl * 1.15, k2 = f * f, cw = .17 * 2 * f, gw = T.whip * (1 + p.lvl * .35); p.wlx += (_w.x * gw - k2 * p.lx - 2600 * p.lx ** 3 - cw * p.wlx) * h; p.lx += p.wlx * h; p.wlz += (_w.z * gw - k2 * p.lz - 2600 * p.lz ** 3 - cw * p.wlz) * h; p.lz += p.wlz * h; }
    // pose of the box base
    _q.setFromAxisAngle(Zax, -p.rx - p.lx); _q2.setFromAxisAngle(X, p.rz + p.lz); _q.multiply(_q2);
    const ex = p.rx === 0 ? 0 : Math.sign(p.rx) * hx * d.pivot, ez = p.rz === 0 ? 0 : Math.sign(p.rz) * hz * d.pivot;
    _v.set(-ex, 0, -ez).applyQuaternion(_q); _v.x += ex + p.sx + d.home[0]; _v.y += p.y + d.home[1]; _v.z += ez + p.sz + d.home[2]; if (p.flip) { const e = Math.sin(Math.PI * clamp(p.flip / p.flipT, 0, 1)); _v.x += p.arc * e; _v.z += .18 * e; }
    _q2.setFromAxisAngle(Y, p.tw); _q.multiply(_q2);
    p.pf.copy(_v).applyQuaternion(_pq).add(_pp); p.qf.copy(_pq).multiply(_q);
    if (p.flip) p.flip = Math.min(p.flipT, p.flip + h);
  }

  function stepPend(p, h) {
    const d = p.d; if (d.bone != null) { const b = bones[d.bone]; p.H.copy(d.pos).applyQuaternion(b.q).add(b.p); _pq.copy(b.q); } else { p.H.copy(d.pos).applyQuaternion(bq).add(bp); _pq.copy(bq); }
    if (!p.init) { p.Hp.copy(p.H); p.init = true; }
    _v.copy(p.H).sub(p.Hp).multiplyScalar(1 / h); p.Hp.copy(p.H); _a.copy(_v).sub(p.Vp).multiplyScalar(1 / h); p.Vp.copy(_v);
    const fx = sat((-aS.x - _a.x) * .7, 26), fy = -G + sat((-aS.y - _a.y) * .7, 18), fz = sat((-aS.z - _a.z) * .7, 26) + (d.drag || 0) * speed01 * 5;
    // angles are measured from the world vertical, limited by a soft stop
    const gl = Math.max(2, -fy) / d.len, lim = d.max || 1.2;
    p.vx += (fx / d.len * Math.cos(p.ax) - gl * Math.sin(p.ax) - d.c * p.vx - (Math.abs(p.ax) > lim ? (p.ax - Math.sign(p.ax) * lim) * 400 : 0)) * h; p.ax += p.vx * h;
    p.vz += (fz / d.len * Math.cos(p.az) - gl * Math.sin(p.az) - d.c * p.vz - (Math.abs(p.az) > lim ? (p.az - Math.sign(p.az) * lim) * 400 : 0)) * h; p.az += p.vz * h;
  }

  function hop(str, spread = 1) { for (const p of P) { if (p.flip) continue; const top = p.d.pop ? 1 : .55; p.vy = Math.max(p.vy, str * (1.1 + rng() * 1.6) * top); p.wx += (rng() - .5) * 5 * str * spread; p.wz += (rng() - .5) * 5 * str * spread; p.vt += (rng() - .5) * 5 * str; } }
  function popOne(power = 1, side = 0) {
    if (popCd > 0) return; let best = null, bs = -1; for (const p of P) if (p.d.pop && !p.flip) { const s = rng(); if (s > bs) { bs = s; best = p; } } if (!best) return;
    popCd = T.popEvery + rng() * 2; const v = 4.6 + power * 1.3; best.vy = v; best.flip = 1e-4; best.flipT = 2 * v / (G + 3); best.flipN = rng() < .25 ? 2 : 1; best.arc = (side || (rng() < .5 ? -1 : 1)) * (.35 + rng() * .3); best.flipAx.set(rng() - .5, (rng() - .5) * .5, -Math.sign(best.arc) * 1.2).normalize();
  }

  const up = { r: 0, p: 0, y: 0, step2(dt, r, p, y) { this.r = damp(this.r, r, 13, dt); this.p = damp(this.p, p, 10, dt); this.y = damp(this.y, y, 9, dt); } };
  const reins = createReins(ctx, group, model.materials, model.quality), scarves = (a) => a.streamers.length ? createRibbons(ctx, group, a.streamers) : { update() {}, dispose() {} };
  let ribbons = scarves(A0); const wake = createWake(ctx, group, A0.runners);

  // ---------------------------------------------------------------- public
  const hero = { group, santa, team, body, model, setSleigh, setSanta, tune: T, springs: B,
    nose(out) { return team.nose(out); },
    muzzle(kind, out) {
      const hand = santaReal && santa.muzzle?.(kind === 'coal' ? 'coal' : 'gift'); if (hand) { hand.updateWorldMatrix(true, false); out.setFromMatrixPosition(hand.matrixWorld); }
      else if (kind === 'coal') out.copy(A0.scuttle).applyQuaternion(bq).add(bp).add(group.position);
      else if (santaReal || santa.handR) { santa.handR.updateWorldMatrix(true, false); out.setFromMatrixPosition(santa.handR.matrixWorld); }
      else out.copy(A0.hopper).applyQuaternion(bq).add(bp).add(group.position);
      return out;
    },
    toss(kind, to) {
      const pw = kind === 'coal' ? 1.5 : kind === 'big' ? 3 : 1; _v.set(0, -.2, -1); if (to) { _v.copy(to).sub(group.position); _v.normalize(); }
      santa.play?.(kind === 'coal' ? 'tossCoal' : 'tossGift', { yaw: Math.atan2(-_v.x, -_v.z) }); tossT = 0;
      B.x.v -= _v.x * 1.5 * pw; B.y.v += kind === 'coal' ? -2.1 : .75 * pw;   // coal goes down with his whole weight behind it
      B.z.v += 1.1 * pw; B.roll.v += _v.x * .62 * pw; B.yaw.v += _v.x * .5 * pw; B.pitch.v += .34 * pw;
      K.q.v += .8 * pw; K.tx.v -= _v.x * 1.1 * pw; K.nz.v += 1.3 * pw; hop(.32 * pw, .7); if (kind === 'coal') model.kickScuttle?.(1); else model.kickHopper?.(1);
    },
    near(kind, strength = 1) {
      const s = clamp(strength, 0, 3), side = rng() < .5 ? -1 : 1;
      B.y.v += 1.7 * s; B.roll.v += side * 1.25 * s; B.pitch.v += (rng() - .3) * .8 * s; B.yaw.v += side * .5 * s; K.q.v -= 1.5 * s; K.nx.v += side * 2 * s; K.mx.v += side * 3 * s;
      hop(.8 * s); if (s > .55) popOne(s); model.kickScuttle?.(.6 * s); model.kickHopper?.(.6 * s);
    },
    play(name) { santa.play?.(name); }, pop: popOne,
    update, probe() { let y = 0, r = 0; for (const p of P) { if (!p.flip) y = Math.max(y, p.y); r = Math.max(r, Math.abs(p.rx), Math.abs(p.rz)); } let tw = 0; for (let q = P[3]; q; q = typeof q.d.parent === 'number' ? P[q.d.parent] : null) tw += q.lx + q.rx; return { roll: sat(B.roll.x, T.maxRoll), yaw: sat(B.yaw.x, T.maxYaw), pitch: sat(B.pitch.x, T.maxPitch), tower: tw, flip: P.some((q) => q.flip) ? 1 : 0, x: B.x.x, y: B.y.x, tilt: K.tx.x, neck: K.nx.x, mouth: K.mx.x, tz: K.tz.x, sq: K.q.x, lift: y, rock: r, lant: pend[0]?.ax || 0 }; },
  };

  let shotOn = false; ctx.bus?.on?.('hero:shot', (e) => { shotOn = !!e?.on; });   // the camera sits where the rear pair gallops
  const io = { t: 0, bq, bp, acc: aS, speed01: 0, boost: 0, sway: 0, bank: 0, vel: null, reinsT: .5, santa, team, body, model, group };      // one object for every follower: nothing is allocated per frame
  const sIn = { lean: 0, pitch: 0, speed01: 0, brace: 0, look: { yaw: 0, pitch: 0 }, reins: .5, ready: null, near: 0, aim: 0 }; let tossT = 9, idle = 9, cheer = 0; ctx.bus?.on?.('medal', (e) => { if ((e?.tier || 0) >= 2) cheer = Math.max(.02, .5 - tossT); });
  function update(dt) {
    const S = ctx.run.sleigh; dt = Math.min(dt, .1); group.position.copy(S.pos);
    if (dt <= 0) return;
    if (S.acc) acc.copy(S.acc); else { if (haveVel) acc.copy(S.vel).sub(velPrev).multiplyScalar(1 / dt); velPrev.copy(S.vel); haveVel = true; }
    aS.set(sat(acc.x * T.accGain, T.accMax), sat(acc.y * T.accGain, T.accMax * .7), sat(acc.z * T.accGain, T.accMax * .5));
    const sp = Math.abs(S.vel.z); speed01 = damp(speed01, clamp((sp - 14) / 46, 0, 1), 3, dt); wind = speed01 + (S.boost || 0) * .5;
    popCd -= dt; grabCd -= dt;

    const n = Math.max(1, Math.ceil(dt * (ctx.quality ? 240 : 120) - 1e-6)), h = dt / n;
    for (let i = 0; i < n; i++) {
      t += h; stepBody(h, S); stepSack(h);
      for (let k = 0; k < P.length; k++) stepPresent(P[k], h);
      for (let k = 0; k < pend.length; k++) stepPend(pend[k], h);
      L.yaw.step(h, (S.yaw || 0) * 1.25 - aS.x * .0035, 0); L.bank.step(h, (S.bank || 0) * 1.05, 0); L.tpitch.step(h, (S.pitch || 0) * 1.1, 0); L.heave.step(h, 0, -aS.y * .3 + noise(23, 2.6) * 1.2);
      L.lean.step(h, clamp(aS.x / 26 - (S.bank || 0) * .4, -1, 1), 0); L.pitch.step(h, clamp(-aS.y / 40 + aS.z / 40, -1, 1), 0);
    }

    // sleigh
    body.position.copy(bp); body.quaternion.copy(bq);
    // team: leads the turn
    teamPivot.rotation.set(L.tpitch.x * .8, L.yaw.x, L.bank.x * .55, 'YXZ'); teamPivot.position.copy(A0.team); teamPivot.position.y += L.heave.x * .5; teamPivot.position.x += -L.yaw.x * .4;
    team.group.visible = !shotOn; team.update?.(dt);
    // santa: rides the hull like a sailor, hips give way and the shoulders stay level
    up.step2(dt, sat(B.roll.x, T.maxRoll), sat(B.pitch.x, T.maxPitch), sat(B.yaw.x, T.maxYaw)); seat.rotation.set(-up.p * .55, -up.y * .35, -up.r * T.upright, 'YXZ');
    const hard = clamp((Math.abs(acc.x) + Math.abs(acc.y) * .6) / 42, 0, 1); brace = damp(brace, hard, hard > brace ? 14 : 3, dt); reinsT = damp(reinsT, clamp(.35 + brace * .8, 0, 1), 9, dt);
    sIn.lean = clamp(L.lean.x, -1, 1); sIn.pitch = clamp(L.pitch.x, -1, 1); sIn.speed01 = speed01; sIn.brace = brace; sIn.reins = reinsT; sIn.look.yaw = damp(sIn.look.yaw, clamp((S.yaw || 0) * 1.6, -.9, .9), 8, dt); sIn.look.pitch = damp(sIn.look.pitch, -.12 + (S.pitch || 0) * .5, 6, dt);
    // the house in the ring decides what he holds ready; the closer it is, the tighter he winds up
    { const h = ctx.run.lock, want = h && h.info && ctx.run.active && !ctx.run.over && !shotOn ? (h.info.naughty ? 'coal' : 'gift') : null; tossT += dt; if (want) { sIn.ready = want; idle = 0; const dx = h.chimney.x - S.pos.x, dz = S.pos.z - h.chimney.z; sIn.aim = damp(sIn.aim, Math.atan2(-dx, Math.max(6, dz)), 10, dt); sIn.near = clamp(1.25 - dz / 90, 0, 1); } else if ((idle += dt) > .45) { sIn.ready = null; sIn.near = 0; }
      if (cheer > 0 && (cheer -= dt) <= 0) santa.play?.('fistPump'); }
    // the hard part of a turn throws the top present; it comes back down on its tower while everything is still swaying
    if (hard > .5) armed = Math.min(1, armed + dt * 4); else if (armed > .6) { popOne(.55, Math.sign(aS.x || 1)); armed = 0; } else armed = Math.max(0, armed - dt);
    if (hard > .82 && grabCd <= 0 && !sIn.ready && tossT > .8) { santa.play?.('grabBag'); grabCd = 3.5 + rng() * 2; }
    santa.update?.(dt, sIn);

    // load
    for (let i = 0; i < bones.length; i++) { const b = bones[i], o = model.sack.bones[i]; o.position.copy(b.p); o.quaternion.copy(b.q); o.scale.copy(b.s); }
    let clatter = 0;
    for (let k = 0; k < P.length; k++) { const p = P[k];
      _q.copy(p.qf).multiply(p.hq);
      _v.set(0, p.d.half[1], 0).applyQuaternion(p.qf).add(p.pf);   // centre
      if (p.flip) { const e = clamp(p.flip / p.flipT, 0, 1); _q2.setFromAxisAngle(p.flipAx, TAU * p.flipN * (e * e * (3 - 2 * e) * .35 + e * .65)); _q.premultiply(_q2); }
      p.m.compose(_v, _q, _s1); model.setPresent(p.i, p.m); clatter = Math.max(clatter, p.hit); p.hit = 0;
    }
    model.commitPresents();
    if (clatter > 1.6 && popCd < T.popEvery - .4 && ctx.audio?.sfx && !(ctx.time - (hero._lastClat || -9) < .22)) { hero._lastClat = ctx.time; ctx.audio.sfx('clatter', { pos: group.position, power: clamp(clatter / 6, .1, 1) }); }
    // hard slams of the body throw a present now and then
    if (Math.abs(B.y.a) + Math.abs(B.roll.a) * 1.2 > 34 && popCd <= 0) popOne(.7);
    for (let k = 0; k < pend.length; k++) { const p = pend[k], o = p.d.node; _q.setFromAxisAngle(Zax, p.ax); _q2.setFromAxisAngle(X, -p.az); _q.multiply(_q2); _q2.setFromAxisAngle(Y, sat(B.yaw.x, T.maxYaw)); _q.multiply(_q2); if (p.d.parentIsGroup) { o.position.copy(p.H); o.quaternion.copy(_q); } else o.quaternion.copy(_iq.copy(bq).invert()).multiply(_q); }
    io.t = t; io.speed01 = speed01; io.boost = S.boost || 0; io.sway = B.x.v; io.bank = Math.abs(B.roll.x); io.vel = S.vel; io.reinsT = reinsT;
    model.update?.(dt, io);

    ribbons.update(dt, io);
    wake.update(dt, io);
    // reins and traces
    group.fresh(false); group.updateMatrixWorld(true); group.fresh();
    model.afterMatrices?.(); reins.update(dt, io);
  }

  // Another sleigh on the running page: await setSleigh(id) -> true when it is the one you see, false when it did not load (the old one stays), null when a later call overtook it.
  // Everything slow happens while the old one still flies: files, painting, shaders, pictures. The change itself is one step between two frames.
  let wanted = model.id, line = Promise.resolve();
  function setSleigh(id) { wanted = id; return line = line.then(async () => {
    if (id !== wanted) return null; if (id === model.id) return true; let next = null, sash = null; const drop = () => { next?.dispose(); sash?.dispose(); };
    try { next = await createSleighModel(ctx, id, { strict: true }); sash = scarves(next.anchors); if (sash.mesh) sash.mesh.visible = false; await ready(next, sash.mesh); } catch (e) { console.warn('[sleigh] ' + id + ' did not load, keeping ' + model.id + ':', e); drop(); return false; }
    if (id !== wanted) { drop(); return null; }
    const old = model, was = ribbons; model = next; A0 = model.anchors; mount(); old.dispose(); was.dispose(); ribbons = sash; if (sash.mesh) sash.mesh.visible = true;
    hero.model = io.model = model; P = boxes(); pend = hangers(); seat.position.copy(A0.santa); if (santaReal) seat.position.y += SIZE.up; wake.from(A0.runners); reins.fit(model.materials);
    // the load settles on a sleigh that holds still, then the ride goes on where it was
    { const all = Object.values(B), keep = all.map((q) => [q.v, q.a]); for (const q of all) q.v = q.a = 0; _om.set(0, 0, 0); _al.set(0, 0, 0); aS.set(0, 0, 0); for (const q of Object.values(K)) q.x = q.v = q.a = 0; for (let i = 0; i < 480; i++) { stepSack(1 / 240); for (const p of P) stepPresent(p, 1 / 240); for (const p of pend) stepPend(p, 1 / 240); } all.forEach((q, i) => { [q.v, q.a] = keep[i]; }); }
    update(1 / 240); for (let i = 0; i < 90; i++) reins.update(1 / 60, io); hideBones(group); return true;
  }).catch((e) => { console.error('[sleigh]', e); return false; }); }
  // Another Santa, the same way and with the same answers: await setSanta(id). The two lines wait for each other, so the reins always find both hands and the sleigh
  let wantedS = santaReal ? santa.id : '';
  function setSanta(id) { wantedS = id; return line = line.then(async () => {
    if (id !== wantedS) return null; if (!santaReal) return false; if (id === santa.id) return true; let next = null;
    try { next = await (await import('./santa.js')).createSanta(ctx, id, true); if (ctx.renderer.info.programs && ctx.scene) { const w = createWarmer(Object.assign(Object.create(ctx), { debug: {} })); await w.link(next.group); await w.ready(); } } catch (e) { console.warn('[santa] ' + id + ' did not load, keeping ' + santa.id + ':', e); next?.dispose(); return false; }
    if (id !== wantedS) { next.dispose(); return null; }
    const old = santa; seat.remove(old.group); seat.add(next.group); santa = hero.santa = io.santa = next; old.dispose(); reins.fit(model.materials); update(1 / 240); for (let i = 0; i < 90; i++) reins.update(1 / 60, io); hideBones(group); return true;
  }).catch((e) => { console.error('[santa]', e); return false; }); }
  // shaders and pictures of something that is not on the screen yet
  async function ready(m, ...more) {
    const R = ctx.renderer, all = new THREE.Group(); all.children = [...m.loadMeshes, new THREE.Mesh(m.loadMeshes[0].geometry, m.materials.reins), ...more.filter(Boolean)];
    if (R.info.programs && ctx.scene) { const w = createWarmer(Object.assign(Object.create(ctx), { debug: {} })); await w.link(all); await w.ready(); }
    const seen = new Set(); for (const o of all.children) for (const k in o.material) { const t = o.material[k]; if (t?.isTexture && t !== m.env && !seen.has(t)) { seen.add(t); R.initTexture(t); await air(); } }
  }

  // let everything find its rest pose before the first frame
  { const S = ctx.run.sleigh, keep = S.acc; group.position.copy(S.pos); const st = { yaw: 0, bank: 0, pitch: 0, boost: 0 }; for (let i = 0; i < 480; i++) { t += 1 / 240; stepBody(1 / 240, st); stepSack(1 / 240); for (const p of P) stepPresent(p, 1 / 240); for (const p of pend) stepPend(p, 1 / 240); } void keep; }
  quiet(group); update(1 / 60); hideBones(group);
  return hero;
}

// ------------------------------------------------------------------ reins: modal strings. Each line carries three standing-wave modes,
// each one a damped spring driven by the same accelerations, so lines whip when the team jerks and hang when the hands come forward.
function createReins(ctx, group, mats, Q) {
  const SEG = [9, 14, 18][Q], RAD = [3, 4, 5][Q], lines = []; let geo = null, mesh = null, lastKey = -1; const NONE = [];
  const a = new V3(), b = new V3(), d = new V3(), p = new V3(), tan = new V3(), n1 = new V3(), n2 = new V3(), pPrev = new V3(), inv = new M4();
  const pts = Array.from({ length: SEG + 1 }, () => new V3());
  function build(n) {
    if (mesh) { group.remove(mesh); geo.dispose(); }
    geo = new THREE.BufferGeometry(); const vc = n * (SEG + 1) * RAD; geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(vc * 3), 3).setUsage(THREE.DynamicDrawUsage)); geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(vc * 3), 3).setUsage(THREE.DynamicDrawUsage));
    const idx = []; for (let l = 0; l < n; l++) for (let i = 0; i < SEG; i++) for (let j = 0; j < RAD; j++) { const o = l * (SEG + 1) * RAD, A = o + i * RAD + j, Bq = o + i * RAD + (j + 1) % RAD, C = A + RAD, D = Bq + RAD; idx.push(A, C, Bq, Bq, C, D); }
    geo.setIndex(idx); mesh = new THREE.Mesh(geo, mats.reins); mesh.frustumCulled = false; mesh.castShadow = false; mesh.name = 'reins'; group.add(mesh);
  }
  function line(from, to, r0, r1, sag, side, other) { const m = []; for (let i = 0; i < 3; i++) m.push({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 }); lines.push({ from, other, to, r0, r1, sag, side, m, slack: 0, vs: 0 }); }
  const wp = (o, out) => { out.setFromMatrixPosition(o.matrixWorld).applyMatrix4(inv); return out; };
  return { fit(m) { mats = m; lastKey = -1; }, update(dt, s) {
    inv.copy(group.matrixWorld).invert(); const T = s.team, bits = T.bits || NONE, key = bits.length * 2 + (s.santa.handL ? 1 : 0);
    if (key !== lastKey) { lastKey = key; lines.length = 0;
      for (const bit of bits) { wp(bit, p); const L = p.x < -.05, C = Math.abs(p.x) <= .05; if (C) { line(s.santa.handL, bit, .016, .02, .05, -1, s.santa.handR); line(s.santa.handR, bit, .016, .02, .05, 1, s.santa.handL); } else line(L ? s.santa.handL : s.santa.handR, bit, .018, .022, .055, L ? -1 : 1, L ? s.santa.handR : s.santa.handL); }
      for (const h of s.model.anchors.hitchNodes) if (T.hitch) line(h, T.hitch, .032, .032, .035, Math.sign(h.position.x) || 0);
      build(Math.max(1, lines.length)); }
    if (!lines.length) return;
    const pos = geo.attributes.position.array, nor = geo.attributes.normal.array; let o = 0; const h = Math.min(dt, .05), sub = Math.max(1, Math.ceil(h * 120)), hh = h / sub;
    for (let n = 0; n < lines.length; n++) { const l = lines[n];
      if (!l.from || !l.to) { o += (SEG + 1) * RAD * 3; continue; }
      wp(l.from, a); { const mine = (l.side < 0 ? s.santa.busyL : s.santa.busyR) || 0, his = (l.side < 0 ? s.santa.busyR : s.santa.busyL) || 0, k = mine * (1 - his); if (k > .01 && l.other) { wp(l.other, b); a.lerp(b, k); } }   /* a hand that throws passes its reins to the other one */ wp(l.to, b); d.copy(b).sub(a); const len = Math.max(.01, d.length());
      // outside rein pulls taut, inside rein goes slack
      const turn = clamp(s.acc.x / 30, -1, 1) * l.side, want = clamp(1.25 - s.reinsT * 1.15 - turn * .75, .06, 1.9);
      for (let k = 0; k < sub; k++) {
        l.vs += ((want - l.slack) * 160 - l.vs * 9) * hh; l.slack += l.vs * hh; const tens = 1.6 - Math.min(1.2, Math.max(0, l.slack) * .75), w1 = (6 + 9 * tens);
        for (let i = 0; i < 3; i++) { const q = l.m[i], w = w1 * (i + 1), w2 = w * w, c = .16 * 2 * w, drive = (i === 0 ? 1 : i === 1 ? .35 : .22), fl = s.speed01 * (2.2 + l.slack * 2) * Math.sin(s.t * (9 + i * 6) + l.side * 2 + i * 1.7 + len);
          const sagF = i === 0 ? -l.sag * len * Math.max(.05, l.slack) * w2 : 0;
          q.vx += (-w2 * q.x - c * q.vx - s.acc.x * drive * .5 + fl * drive * 3) * hh; q.vy += (-w2 * q.y - c * q.vy + sagF - s.acc.y * drive * .4 + fl * drive * 4 + l.vs * (i === 1 ? 3 : 0)) * hh; q.x += q.vx * hh; q.y += q.vy * hh; }
      }
      for (let i = 0; i <= SEG; i++) { const u = i / SEG, s1 = Math.sin(Math.PI * u), s2 = Math.sin(2 * Math.PI * u), s3 = Math.sin(3 * Math.PI * u); const m = l.m; pts[i].copy(a).addScaledVector(d, u); pts[i].x += m[0].x * s1 + m[1].x * s2 + m[2].x * s3; pts[i].y += m[0].y * s1 + m[1].y * s2 + m[2].y * s3; }
      for (let i = 0; i <= SEG; i++) {
        tan.copy(pts[Math.min(SEG, i + 1)]).sub(pts[Math.max(0, i - 1)]).normalize(); n1.set(0, 1, 0).addScaledVector(tan, -tan.y).normalize(); n2.crossVectors(tan, n1); const r = l.r0 + (l.r1 - l.r0) * (i / SEG);
        for (let j = 0; j < RAD; j++) { const an = j / RAD * TAU, c = Math.cos(an) * .7, sn = Math.sin(an) * 1.25; const nx = n1.x * c + n2.x * sn, ny = n1.y * c + n2.y * sn, nz = n1.z * c + n2.z * sn; pos[o] = pts[i].x + nx * r; pos[o + 1] = pts[i].y + ny * r; pos[o + 2] = pts[i].z + nz * r; nor[o] = nx; nor[o + 1] = ny; nor[o + 2] = nz; o += 3; }
      }
    }
    geo.attributes.position.needsUpdate = true; geo.attributes.normal.needsUpdate = true;
  } };
}

// ------------------------------------------------------------------ scarves tied to the tail posts: rope of masses, dragged by the wind
function createRibbons(ctx, group, roots) {
  const N = 14, SEG = .105, W = .085, L = roots.map((r, k) => ({ r, k, p: Array.from({ length: N }, () => new V3()), v: Array.from({ length: N }, () => new V3()), init: false }));
  const vc = L.length * N * 2, pos = new Float32Array(vc * 3), nor = new Float32Array(vc * 3), col = new Float32Array(vc * 3), idx = [], c = new THREE.Color(); const g = new THREE.BufferGeometry();
  for (let l = 0; l < L.length; l++) for (let i = 0; i < N; i++) { const s = i < 1 ? 0xd9a650 : i > N - 2 ? 0xfff2dc : (i >> 1) % 2 ? 0xd9c8a4 : 0xb01219; c.set(s).multiplyScalar(.8); for (let q = 0; q < 2; q++) { const o = ((l * N + i) * 2 + q) * 3; col[o] = c.r; col[o + 1] = c.g; col[o + 2] = c.b; } if (i < N - 1) { const a = (l * N + i) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setIndex(idx);
  const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .85, side: THREE.DoubleSide, emissive: 0x240808, emissiveIntensity: .3 })); mesh.frustumCulled = false; mesh.castShadow = ctx.quality > 1; mesh.name = 'scarves'; group.add(mesh);
  const a = new V3(), d = new V3(), w = new V3(), n = new V3(), tn = new V3();
  return { mesh, dispose() { mesh.removeFromParent(); g.dispose(); mesh.material.dispose(); }, update(dt, s) {
    const sub = Math.max(1, Math.ceil(dt * 120)), h = dt / sub, wind = 15 + s.speed01 * 26 + s.boost * 14;
    for (let m = 0; m < L.length; m++) { const l = L[m]; a.copy(l.r).applyQuaternion(s.bq).add(s.bp); if (!l.init) { l.p.forEach((p, i) => p.copy(a).add(w.set(0, -i * .02, i * SEG))); l.init = true; }
      for (let k = 0; k < sub; k++) { const T = s.t + k * h; l.p[0].copy(a); l.v[0].set(0, 0, 0);
        for (let i = 1; i < N; i++) { const p = l.p[i], v = l.v[i], u = i / N, fl = 7 + s.speed01 * 10; // travelling wave gives the snap, inertia gives the swing
          v.x += (-s.acc.x * .75 + Math.sin(T * 13 - i * .62 + l.k * 2) * fl * u - v.x * 3.2) * h; v.y += (-5.5 - s.acc.y * .6 + Math.sin(T * 9.5 - i * .5 + l.k * 4 + 1) * fl * .9 * u - v.y * 3.2) * h; v.z += (wind - v.z * 3.2) * h; w.copy(p); p.addScaledVector(v, h); d.copy(p).sub(l.p[i - 1]); const len = d.length() || 1; p.copy(l.p[i - 1]).addScaledVector(d, SEG / len); v.copy(p).sub(w).multiplyScalar(1 / h); if (v.lengthSq() > 900) v.setLength(30); } }
      for (let i = 0; i < N; i++) { const p = l.p[i]; tn.copy(l.p[Math.min(N - 1, i + 1)]).sub(l.p[Math.max(0, i - 1)]).normalize(); const tw = Math.sin(s.t * 5 - i * .5 + l.k) * .5; w.set(Math.sin(tw) * .6, Math.cos(tw), 0).addScaledVector(tn, -w.dot(tn)).normalize(); n.crossVectors(tn, w).normalize(); const hw = W * (.55 + .45 * Math.min(1, i / 4)) ; for (let q = 0; q < 2; q++) { const o = ((l.k * N + i) * 2 + q) * 3, e = q ? hw : -hw; pos[o] = p.x + w.x * e; pos[o + 1] = p.y + w.y * e; pos[o + 2] = p.z + w.z * e; nor[o] = n.x; nor[o + 1] = n.y; nor[o + 2] = n.z; } } }
    g.attributes.position.needsUpdate = true; g.attributes.normal.needsUpdate = true;
  } };
}

// ------------------------------------------------------------------ glitter wake: two light ribbons off the runners plus sparks that hang in the air
function createWake(ctx, group, roots) {
  const N = 26, STEP = 1 / 60, TR = roots.map((r) => ({ r, q: Array.from({ length: N }, () => new V3()), init: false })), wv = new V3(); let acc = 0;
  const vc = TR.length * N * 2, pos = new Float32Array(vc * 3), uv = new Float32Array(vc * 2), idx = []; for (let l = 0; l < TR.length; l++) for (let i = 0; i < N; i++) { for (let q = 0; q < 2; q++) { const o = (l * N + i) * 2 + q; uv[o * 2] = q; uv[o * 2 + 1] = i / (N - 1); } if (i < N - 1) { const a = (l * N + i) * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx);
  const U = { uT: { value: 0 }, uP: { value: 0 } }; const BV = 'varying vec2 vUv; varying vec3 vW; #include <bend_pars>\nvoid main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * vec4(bendWorld(w.xyz), 1.0); }'.replace('; #include', ';\n#include');
  const mat = new THREE.ShaderMaterial({ uniforms: U, vertexShader: BV, fragmentShader: 'varying vec2 vUv; varying vec3 vW; uniform float uT, uP; float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }\nvoid main(){ float e = max(0.0, 1.0 - abs(vUv.x * 2.0 - 1.0)), a = pow(max(0.0, 1.0 - vUv.y), 1.6) * smoothstep(0.0, .06, vUv.y); float n = h(floor(vec2(vUv.x * 7.0, vW.z * 9.0))); float g = step(.82, n) * (.4 + .6 * sin(uT * 30.0 + n * 90.0)); vec3 c = mix(vec3(1.0, .42, .10), vec3(1.0, .82, .42), e); gl_FragColor = vec4(c * (pow(e, 2.0) * 1.5 + max(g, 0.0) * e * 5.0) * a * uP, 1.0); }', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.renderOrder = 3; mesh.name = 'wake'; group.add(mesh);
  // sparks: ring buffer, everything after birth happens in the vertex shader
  const M = 900, sp = new Float32Array(M * 3), sv = new Float32Array(M * 4), sg = new THREE.BufferGeometry(); sv.fill(-99); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3).setUsage(THREE.DynamicDrawUsage)); sg.setAttribute('aS', new THREE.BufferAttribute(sv, 4).setUsage(THREE.DynamicDrawUsage));
  const SU = { uT: U.uT, uO: { value: new V3() }, uH: { value: 900 } }; const sm = new THREE.ShaderMaterial({ uniforms: SU, vertexShader: 'attribute vec4 aS; uniform float uT, uH; uniform vec3 uO; varying float vA; varying float vS;\n#include <bend_pars>\nvoid main(){ float t = uT - aS.x, l = .55 + fract(aS.w * 7.3) * .8, k = clamp(t / l, 0.0, 1.0); vec3 p = position - uO; p.x += aS.y * t + sin(t * 9.0 + aS.w * 40.0) * .08; p.y += aS.z * t - 1.1 * t * t; vA = (1.0 - k) * step(0.0, t) * step(t, l); vS = .55 + .45 * sin(uT * 38.0 + aS.w * 200.0); vec4 w = modelMatrix * vec4(p, 1.0); vec4 m = viewMatrix * vec4(bendWorld(w.xyz), 1.0); gl_Position = projectionMatrix * m; gl_PointSize = vA > 0.0 ? min(26.0, (.05 + .07 * fract(aS.w * 3.1)) * uH / max(.5, -m.z)) : 0.0; }', fragmentShader: 'varying float vA; varying float vS; void main(){ vec2 d = gl_PointCoord - .5; float r = length(d) * 2.0, c = smoothstep(1.0, 0.0, r), x = max(0.0, 1.0 - abs(d.x * d.y) * 60.0) * c; gl_FragColor = vec4(mix(vec3(1.0, .5, .14), vec3(1.0, .9, .6), c) * (c * c * 2.0 + x * 1.2) * vA * vS * 2.4, 1.0); }', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const pts = new THREE.Points(sg, sm); pts.frustumCulled = false; pts.renderOrder = 3; const sparks = ctx.quality > 0; if (sparks) group.add(pts); const org = new V3(), a = new V3(), gp = new V3(); let head = 0, debt = 0; const rnd = ctx.rng?.fork ? ctx.rng.fork() : Math.random;
  return { from(r) { TR.forEach((t, i) => { t.r = r[i]; }); }, update(dt, s) {
    const pw = clamp(.25 + s.speed01 * .75 + s.boost * .9 + s.bank * .3, 0, 2); U.uT.value = s.t; U.uP.value = damp(U.uP.value, pw, 5, dt); SU.uH.value = (ctx.renderer?.domElement?.height || 900) * 1.05; gp.copy(group.position);
    // sparks live in world space; positions are stored relative to a moving origin so they never lose precision
    if (Math.abs(gp.z - org.z) > 400 || Math.abs(gp.x - org.x) > 400) { const dx = gp.x - org.x, dy = gp.y - org.y, dz = gp.z - org.z; for (let i = 0; i < M; i++) { sp[i * 3] -= dx; sp[i * 3 + 1] -= dy; sp[i * 3 + 2] -= dz; } org.copy(gp); }
    if (sparks) { SU.uO.value.copy(gp).sub(org); debt = Math.min(60, debt + dt * (60 + 460 * pw)); let any = false;
    while (debt >= 1) { debt--; const r = TR[head & 1].r; a.copy(r); a.z -= rnd() * 1.2; a.applyQuaternion(s.bq).add(s.bp).add(SU.uO.value); const f = rnd() * dt; a.x += (rnd() - .5) * .16 - s.vel.x * f; a.y += (rnd() - .5) * .1; a.z -= s.vel.z * f; sp[head * 3] = a.x; sp[head * 3 + 1] = a.y; sp[head * 3 + 2] = a.z; sv[head * 4] = s.t - f; sv[head * 4 + 1] = (rnd() - .5) * 1.8 + s.vel.x * .12; sv[head * 4 + 2] = (rnd() - .3) * 1.4; sv[head * 4 + 3] = rnd(); head = (head + 1) % M; any = true; }
    if (any) { sg.attributes.position.needsUpdate = true; sg.attributes.aS.needsUpdate = true; } }
    // ribbons: old points drift back at the speed we leave them
    acc += dt; const sh = Math.min(N, Math.floor(acc / STEP)); acc -= sh * STEP; wv.copy(s.vel).multiplyScalar(-.42);
    for (let l = 0; l < 2; l++) { const tr = TR[l]; a.copy(tr.r).applyQuaternion(s.bq).add(s.bp); if (!tr.init) { for (let i = 0; i < N; i++) tr.q[i].copy(a); tr.init = true; } for (let i = N - 1; i > 0; i--) tr.q[i].addScaledVector(wv, dt); for (let k = 0; k < sh; k++) { for (let i = N - 1; i > 0; i--) tr.q[i].copy(tr.q[i - 1]); } tr.q[0].copy(a);
      for (let i = 0; i < N; i++) { const q = tr.q[i], w = .06 + .24 * (i / N); for (let e = 0; e < 2; e++) { const o = ((l * N + i) * 2 + e) * 3, x = e ? w : -w; pos[o] = q.x + x; pos[o + 1] = q.y + Math.abs(x) * .2; pos[o + 2] = q.z; } } } g.attributes.position.needsUpdate = true;
  } };
}

// ------------------------------------------------------------------ stand-ins until the real ones exist
function placeholderSanta() {
  const g = new THREE.Group(), red = new THREE.MeshStandardMaterial({ color: 0xc81e26, roughness: .8 }), wh = new THREE.MeshStandardMaterial({ color: 0xf4efe6, roughness: 1 }), sk = new THREE.MeshStandardMaterial({ color: 0xe9a582 }), bl = new THREE.MeshStandardMaterial({ color: 0x2a1a16 });
  const add = (geo, m, x, y, z, p = g) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; p.add(o); return o; };
  const torso = new THREE.Group(); g.add(torso); add(new THREE.SphereGeometry(.62, 20, 14), red, 0, .45, 0, torso).scale.set(1.05, 1.05, .85); add(new THREE.TorusGeometry(.58, .09, 8, 24), bl, 0, .18, 0, torso).rotation.x = Math.PI / 2;
  const head = new THREE.Group(); head.position.set(0, 1.18, -.05); torso.add(head); add(new THREE.SphereGeometry(.3, 16, 12), sk, 0, .08, 0, head); add(new THREE.SphereGeometry(.32, 16, 12), wh, 0, -.1, -.1, head).scale.set(1, 1.1, .8); add(new THREE.TorusGeometry(.29, .09, 8, 20), wh, 0, .22, 0, head).rotation.x = Math.PI / 2; add(new THREE.ConeGeometry(.28, .7, 14), red, 0, .5, .12, head).rotation.x = .5; add(new THREE.SphereGeometry(.12, 10, 8), wh, 0, .78, .32, head);
  const hands = []; for (const s of [-1, 1]) { const a = new THREE.Group(); a.position.set(s * .6, .72, -.05); torso.add(a); const m = add(new THREE.CapsuleGeometry(.17, .6, 6, 12), red, 0, -.1, -.42, a); m.rotation.x = 1.2; add(new THREE.SphereGeometry(.17, 10, 8), bl, -s * .1, -.2, -.85, a); const h = new THREE.Object3D(); h.position.set(-s * .1, -.2, -.9); a.add(h); hands.push(h); }
  return { group: g, handL: hands[0], handR: hands[1], head, play() {}, update(dt, s) { torso.rotation.z = -s.lean * .35; torso.rotation.x = -.12 + s.pitch * .2; head.rotation.y = s.look.yaw; } };
}
function placeholderTeam() {
  const g = new THREE.Group(), br = new THREE.MeshStandardMaterial({ color: 0x8a5a36, roughness: .9 }), dk = new THREE.MeshStandardMaterial({ color: 0x4a2e1c, roughness: .9 }), nose = new THREE.MeshStandardMaterial({ color: 0xff2020, emissive: 0xff1010, emissiveIntensity: 5 });
  const bits = [], legs = []; let lead = null;
  for (let i = 0; i < 9; i++) { const row = i === 8 ? 4 : i >> 1, x = i === 8 ? 0 : (i % 2 ? .85 : -.85); const d = new THREE.Group(); d.position.set(x, .15 * row, -1.7 - row * 2.5); g.add(d);
    const m = (geo, mat, px, py, pz, p = d) => { const o = new THREE.Mesh(geo, mat); o.position.set(px, py, pz); o.castShadow = true; p.add(o); return o; };
    m(new THREE.CapsuleGeometry(.33, .95, 6, 12), br, 0, 0, 0).rotation.x = Math.PI / 2; const n = m(new THREE.CapsuleGeometry(.15, .5, 6, 10), br, 0, .42, -.75); n.rotation.x = -.5; m(new THREE.CapsuleGeometry(.14, .28, 6, 10), br, 0, .76, -1.02).rotation.x = 1.3;
    for (const s of [-1, 1]) { const a = m(new THREE.CapsuleGeometry(.025, .55, 4, 6), dk, s * .16, 1.15, -.88); a.rotation.z = -s * .5; const l = m(new THREE.CapsuleGeometry(.06, .55, 4, 8), dk, s * .2, -.5, -.5), l2 = m(new THREE.CapsuleGeometry(.06, .55, 4, 8), dk, s * .2, -.5, .5); legs.push([l, i], [l2, i + 1.5]); }
    const bit = new THREE.Object3D(); bit.position.set(0, .68, -1.12); d.add(bit); bits.push(bit); if (i === 8) lead = m(new THREE.SphereGeometry(.09, 12, 10), nose, 0, .78, -1.3); }
  const hitch = new THREE.Object3D(); hitch.position.set(0, -.05, -1); g.add(hitch); let t = 0;
  return { group: g, bits, hitch, nose(o) { return o.setFromMatrixPosition(lead.matrixWorld); }, flare() {}, update(dt) { t += dt; for (const [l, p] of legs) l.rotation.x = Math.sin(t * 9 + p) * .7; } };
}

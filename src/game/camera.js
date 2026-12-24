// Chase camera with weight, trauma shake, and the slow-motion shot where he does not look back.
import * as THREE from 'three';
import { CURVE } from '../core/bend.js';
const damp = THREE.MathUtils.damp, lerp = THREE.MathUtils.lerp, V = THREE.Vector3;
const noise = (t, s) => Math.sin(t * 1.0 + s * 12.9) * .5 + Math.sin(t * 2.17 + s * 78.2) * .3 + Math.sin(t * 4.31 + s * 37.7) * .2;

export function createChase(ctx) {
  const cam = ctx.camera; const S = ctx.run.sleigh; const pos = new V(0, 22, 14), look = new V(0, 8, -30), v = new V(); let ly = 8, trauma = 0, roll = 0, fov = 58, punch = 0, first = true, x = 0, vx = 0, lookX = 0, tilt = 0;
  const hero = { on: false, t: 0, dur: 0, side: 1, a: new V(), kind: 'pass', focus: 5 }; const st = { portrait: 0 };
  function shape() { const a = innerWidth / innerHeight; return a < 0.8 ? 1 : a < 1.25 ? (1.25 - a) / 0.45 : 0; }
  function update(dt, realDt) {
    const p = shape(); st.portrait = p; const spd01 = THREE.MathUtils.clamp((-S.vel.z - 22) / 34, 0, 1);
    trauma = Math.max(0, trauma - realDt * 1.35); punch = damp(punch, 0, 5, realDt);
    if (hero.on) return heroUpdate(dt, realDt, p);
    // the camera hangs on a softer spring than the sleigh, so turns swing wide and settle
    const back = lerp(12.6, 15.2, p) + spd01 * 1.6 + S.boost * 1.5, up = lerp(5.9, 9.2, p); const tx = S.pos.x * lerp(0.86, 0.97, p), kx = lerp(34, 78, p), cx = lerp(9.2, 15.5, p);
    const n = Math.max(1, Math.ceil(realDt / 0.016)), h = dt / n; for (let i = 0; i < n; i++) { const ax = kx * (tx - x) - cx * vx; vx += ax * h; x += vx * h; }
    lookX = damp(lookX, S.pos.x * lerp(0.72, 0.9, p) + S.vel.x * lerp(0.16, 0.1, p), 7, dt);
    if (first) { x = tx; lookX = S.pos.x; first = false; }
    // the big one: he keeps flying, the camera only looks up at what is growing over the street
    const b = ctx.run.big; tilt = damp(tilt, b && (b.phase !== 'boom' || b.h < 1.7) ? 1 : 0, b ? 3.4 : 2.6, realDt);
    pos.set(x, damp(pos.y, S.pos.y + up - tilt * 1.6, 6, dt), S.pos.z + back + tilt * 3 + S.acc.z * 0.012); ly = damp(ly, lerp(5.2, 2.2, p), 5, dt);
    look.set(lookX + CURVE.c * 3000, ly + tilt * lerp(15, 13, p), S.pos.z - lerp(31, 26, p));
    roll = damp(roll, -S.bank * 0.2 - (x - tx) * 0.012 + CURVE.c * 18, 6, dt);
    fov = damp(fov, lerp(56, 75, p) + spd01 * 7 + S.boost * 9 - punch * 7, 7, realDt);
    apply(realDt, 1);
  }
  function heroUpdate(dt, realDt, p) {
    hero.t += realDt; const u = hero.t / hero.dur; const s = hero.side;
    // chest high, just over the rim of the sleigh, drifting in on his face; the blast is behind him and out of focus (his head: 3.1 up, 1 ahead)
    const e = 1 - (1 - Math.min(1, u)) ** 2, d = lerp(5.6, 4.7, e) + p * 1.7; pos.set(S.pos.x + s * lerp(3.1, 1.55, e) * (1 - p * .3), S.pos.y + lerp(3.55, 3.25, e) + p * .2, S.pos.z - d);
    look.set(S.pos.x - s * lerp(.55, .3, e) * (1 - p), S.pos.y + 2.55 + p * .25, S.pos.z + 1); fov = lerp(50, 44, e) + p * 9; roll = s * lerp(-0.06, 0.015, e); hero.focus = Math.hypot(pos.x - S.pos.x, d - 1);
    apply(realDt, 0.45); if (hero.t >= hero.dur) endHero();
  }
  function apply(realDt, k) {
    const T = trauma * trauma * k, t = ctx.realTime * 22;
    cam.position.copy(pos).add(v.set(noise(t, 1) * T * 1.5, noise(t, 2) * T * 1.2, noise(t, 3) * T * .8)); cam.up.set(0, 1, 0); cam.lookAt(look);
    cam.rotateZ(roll + noise(t, 4) * T * 0.075); cam.rotateX(noise(t, 5) * T * 0.02); if (Math.abs(cam.fov - fov) > .01) { cam.fov = fov; cam.updateProjectionMatrix(); } cam.updateMatrixWorld();
  }
  function endHero() { if (!hero.on) return; hero.on = false; first = true; ly = 8; ctx.bus.emit('hero:shot', { on: false }); }
  return {
    update, shake(a) { trauma = Math.min(1, trauma + a); }, punch(a) { punch = Math.min(1.5, punch + a); }, hero, state: st,
    startHero(dur = 2.6, why = 'big') { if (hero.on) return; hero.on = true; hero.t = 0; hero.dur = dur; hero.side = ctx.rng() < .5 ? -1 : 1; ctx.bus.emit('hero:shot', { on: true, why, dur }); }, endHero, reset() { first = true; },
  };
}

// The crisp part: where the sleigh actually is. Everything wobbly happens in hero.js on top of this.
import * as THREE from 'three';
import { CURVE } from '../core/bend.js';
export const LANE = 20;
const clamp = THREE.MathUtils.clamp, damp = THREE.MathUtils.damp;

export function createFlight(ctx) {
  const S = ctx.run.sleigh; S.acc = new THREE.Vector3(); S.yaw = 0; S.boost = 0;
  let tx = 0, vyT = 0, px = 0; const st = { alt: 15, auto: null, target: 0 };
  function reset() { S.pos.set(0, 15, S.pos.z || 0); S.vel.set(0, 0, -ctx.run.speed); S.acc.set(0, 0, 0); S.bank = S.yaw = S.pitch = 0; tx = 0; }
  function update(dt, input) {
    if (dt <= 0) return; const r = ctx.run;
    // desired x
    const aim = ctx.route?.plan?.on && ctx.aim, turn = r.forks?.steer(false);
    if (turn !== null && turn !== undefined) { tx = damp(tx, turn, 9, dt); input.takeDrag(dt); }
    // he leans after the aim, all the way on a phone, where the picture is too narrow to see both sides of the street
    else if (aim) { tx = aim.tx; input.takeDrag(dt); }
    else if (st.auto) tx = damp(tx, clamp(st.auto(), -LANE, LANE), 3.4, dt);
    else if (input.mode === 'mouse') tx = clamp(input.nx * 1.28, -1, 1) * LANE;
    else if (input.mode === 'touch') tx = clamp(tx + input.takeDrag(dt), -LANE, LANE); // stops at the edge, so turning back answers at once
    else { tx = clamp(S.pos.x + input.key * 9.5 + S.vel.x * 0.04, -LANE, LANE); }
    // position -> wanted sideways speed -> acceleration. Near the target it is a crisp spring (a tenth of a second); far away it carves at a
    // speed that belongs to how fast we fly, so a big swipe is a hard banked turn and never a sideways teleport
    const touch = input.mode === 'touch' && !st.auto, kp = input.mode === 'keys' || input.mode === 'pad' ? 4.4 : touch ? 7.2 : 5.4, ka = touch ? 17 : 12.5, /* a thumb on glass feels every hundredth of a second */ vm = 15 + r.speed * .56, am = 104 + r.speed * .5; const dl = dt / (r.slowBy || 1) /* reins pulled: the street slows down, he does not */, n = Math.max(1, Math.ceil(dl / 0.012)), h = dl / n; let ax = 0;
    for (let i = 0; i < n; i++) { const want = clamp(kp * (tx - S.pos.x), -vm, vm); ax = clamp(ka * (want - S.vel.x), -am, am); S.vel.x += ax * h; S.pos.x += S.vel.x * h; }
    S.acc.x = damp(S.acc.x, ax, 26, dt);
    const spd = r.speed * (1 + S.boost * 0.35 + (r.rush || 0) + (r.active && r.sprint ? 1.1 : 0)); const vz0 = S.vel.z; S.vel.z = damp(S.vel.z, -spd, 3.2, dt); S.acc.z = damp(S.acc.z, (S.vel.z - vz0) / dt, 10, dt); S.pos.z += S.vel.z * dt;
    // height: a slow swell plus a dip into hard turns
    const t = ctx.time, lt = 1 - (ctx.route?.place?.gravity ?? 1) /* less weight: a slow, deep swell instead of a bob */; const y = st.alt + Math.sin(t * 0.9) * 0.45 * (1 - lt) + Math.sin(t * 0.55) * 0.95 * lt + Math.sin(t * 2.3 + 1) * 0.16 - Math.min(1.5, Math.abs(S.vel.x) * 0.034) + S.boost * 1.2;
    const ay = 30 * (y - S.pos.y) - 9 * S.vel.y; S.acc.y = damp(S.acc.y, ay, 20, dt); S.vel.y += ay * dt; S.pos.y += S.vel.y * dt;
    S.bank = damp(S.bank, clamp(-(S.acc.x * 0.0042 + S.vel.x * 0.0125 + CURVE.c * 95), -0.74, 0.74), 12, dt);
    S.yaw = damp(S.yaw, -Math.atan2(S.vel.x, Math.max(18, -S.vel.z)) * 0.6, 11, dt);
    S.pitch = damp(S.pitch, clamp(S.vel.y * 0.035 - S.acc.z * 0.004, -0.4, 0.4), 6, dt);
    S.boost = damp(S.boost, r.boostT > 0 ? 1 : 0, 4, dt);
    r.distance = -S.pos.z - (r.z0 || 0);
  }
  function kick(vx, vy) { S.vel.x += vx || 0; S.vel.y += vy || 0; }
  return { update, reset, kick, state: st, get tx() { return tx; } };
}

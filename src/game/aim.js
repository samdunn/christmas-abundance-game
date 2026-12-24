// The aim: one point that belongs to the player. The mouse or trackpad puts it anywhere on the screen, directly. The stick under a thumb leans it to one of the four rows of houses, a controller and
// the arrows push it across them, and the picture comes along (a phone is too narrow to see all four). It never moves by itself.
// The house under it (with a little goodwill at the edges) is the one the next throw goes to. A house stays chosen until it is served, passed, or the player points
// at another one: houses rushing by never steal the aim. The sleigh leans after the aim (sleigh.js), not the other way around.
//   ctx.aim = { x, y in pixels, nx -1..1, house, free: the spot on the ground when no house is there, pick(kind), update(realDt), auto(realDt, skill, fire) }
import * as THREE from 'three';
import { toScreen } from '../core/bend.js';
const V = THREE.Vector3, clamp = THREE.MathUtils.clamp, REACH = 37, LEAN = 1.18; // metres to the side with the stick all the way over: the rows stand at 16 and 34. The thumb gets there a little before the edge of the stick

export function createAim(ctx) {
  const r = ctx.run, S = r.sleigh, inp = ctx.input, a = { x: innerWidth / 2, y: innerHeight * .42, wx: 0, tx: 0, across: false, house: null, free: new V(), since: 0, own: true }, p = {}, q = {}, base = new V(), dir = new V(); let far = 0, at0 = 0, born = 0, wx0 = 0, was = null, keep = 0, top = 0, mag = 0; const thumb = () => a.across && inp.mode === 'touch' && !inp.auto;
  const goodwill = () => { const W = innerWidth, H = innerHeight; return W < H * .85 ? clamp(Math.min(W / 390, H / 740), .78, 1.7) * 58 : clamp(Math.min(W / 1440, H / 810), .7, 4) * 72; };
  const reach = () => 82 + r.speed * .55 + (inp.mode === 'touch' ? 14 : 0); // slower on a phone, but never fewer houses to choose from
  // how far a house is from the aim: 0 right on it, 1 at the edge of the goodwill. The whole house counts, chimney to doorstep
  function off(h, M) {
    const c = h.chimney, dz = S.pos.z - c.z; if (!h.mark || h.served || h.pending || h.gone || dz < 11.5 || dz > reach()) return 9; const W = innerWidth, H = innerHeight;
    toScreen(c, ctx.camera, W, H, p); if (p.behind || p.x < -8 || p.x > W + 8) return 9; const x0 = p.x, y0 = p.y - 14, half = 4.6 * H / (2 * Math.tan(ctx.camera.fov * Math.PI / 360)) / Math.max(8, p.dist); toScreen(base.set(c.x, 0, c.z), ctx.camera, W, H, q); if (q.behind) return 9;
    const ex = q.x - x0, ey = q.y - y0, k = clamp(((a.x - x0) * ex + (a.y - y0) * ey) / (ex * ex + ey * ey + 1e-6), 0, 1), dx = a.x - x0 - ex * k, dy = (a.y - y0 - ey * k) * .62; return Math.hypot(dx, dy) / (half * .7 + M);
  }
  // the same on the street: metres to the side, and the nearer house first
  const side = (h) => { const d = S.pos.z - h.chimney.z; return !h.mark || h.served || h.pending || h.gone || d < 11.5 || d > reach() ? 9 : Math.abs(h.chimney.x - a.wx) / 10.6; };
  function row(kind) {
    const now = a.house; let best = null, bs = 9; const T = thumb(); if (now && !kind && side(now) < (T ? 2.2 : 1.12) && (T ? Math.abs(a.wx - wx0) < 4.5 : far - at0 < 12)) return now; // a thumb trembles: small moves never lose the house
    for (const h of ctx.extras.targets()) { if (kind && (kind === 'coal') !== !!h.info.naughty) continue; let s = side(h); if (s >= (T && (Math.abs(a.wx) < 5 || a.wx * h.chimney.x > 0) ? 2.1 : 1)) continue; /* under a thumb the ring takes the nearest house on the side it points to, so it is hardly ever empty */ s = s * .9 + (S.pos.z - h.chimney.z) * .011 - (h === now ? .22 : 0); if (s < bs) { bs = s; best = h; } }
    return best;
  }
  function pick(kind) {
    if (a.across) return row(kind); const M = goodwill(), now = a.house; let best = null, bs = 1; const cur = now && !kind ? off(now, M) : 9;
    if (cur < 1.7 && far - at0 < 12) return now; // nobody moved: nothing changes
    for (const h of ctx.extras.targets()) { if (kind && (kind === 'coal') !== !!h.info.naughty) continue; let s = off(h, M); if (s >= 1) continue; s += (S.pos.z - h.chimney.z) * .0012; if (h === now) s = s * .72 - .06; if (s < bs) { bs = s; best = h; } }
    return best || (cur < 1.25 ? now : null);
  }
  function ground() { // through the aim down to the street; above the roofs it means far ahead
    dir.set(a.x / innerWidth * 2 - 1, 1 - a.y / innerHeight * 2, .5).unproject(ctx.camera).sub(ctx.camera.position); const c = ctx.camera.position, k = dir.y < -.01 ? c.y / -dir.y : 1e4, d = clamp(S.pos.z - (c.z + dir.z * k), 26, 92), t = (c.z - S.pos.z + d) / Math.max(1e-4, -dir.z); a.free.set(clamp(c.x + dir.x * t, -36, 36), .3, S.pos.z - d);
  }
  let dep = 42, hgt = 6; const push = (m) => { const n = clamp(a.wx + m, -37, 37); far += Math.abs(n - a.wx) * 7; a.wx = n; };
  const place = (rd) => { const h = a.house, k = 1 - Math.exp(-14 * rd); dep += ((h ? clamp(S.pos.z - h.chimney.z, 14, 90) : 42) - dep) * k; hgt += ((h ? h.chimney.y : 6) - hgt) * k; mag += ((h && thumb() ? (h.chimney.x - a.wx) * .85 : 0) - mag) * k; /* and is seen to sit on it */ toScreen(base.set(a.wx + mag, hgt, S.pos.z - dep), ctx.camera, innerWidth, innerHeight, q); if (!q.behind) { a.x = clamp(q.x, 0, innerWidth); a.y = clamp(q.y, innerHeight * .1, innerHeight * .86); } };
  const set = (x, y) => { const W = innerWidth, H = innerHeight, nx = clamp(x, W * .03, W * .97), ny = clamp(y, H * .12, H * .86); far += Math.hypot(nx - a.x, ny - a.y); a.x = nx; a.y = ny; };
  function update(rd) {
    const W = innerWidth, H = innerHeight;
    const port = W < H * .85, across = inp.auto ? port : inp.mode !== 'mouse'; if (across !== a.across) { a.across = across; if (across) a.wx = a.house ? a.house.chimney.x : clamp(S.pos.x * 1.5, -34, 34); }
    if (across && !inp.auto) { if (inp.mode === 'touch') { const l = inp.stick.lean; if (l === null) was = null; else {
      // a thumb that comes back starts in the middle of the stick: the ring waits where it is until the thumb has caught up with it, crosses to the other side or turns back
      const to = clamp(l * LEAN, -1, 1) * REACH, m = Math.abs(l); if (was === null) { keep = a.wx; top = m; } was = l; top = Math.max(top, m); if (keep && (to * keep <= 0 || Math.abs(to) >= Math.abs(keep) || m < top - .1)) keep = 0; push(((keep || to) - a.wx) * (1 - Math.exp(-28 * rd))); } } else if (inp.key) push(inp.key * (a.house ? 50 : 70) * rd); if (far === born && r.active) { const h = ctx.route.ahead(1)[0]; if (h && S.pos.z - h.chimney.z < 120) a.wx += (h.chimney.x - a.wx) * (1 - Math.exp(-3 * rd)); } } // until the first touch the ring waits on the first house
    else if (!inp.auto) {
      if (inp.mode === 'mouse') { if (inp.moved > (r.t0 || 0)) set(inp.px, inp.py); }
    }
    ctx.camera.updateMatrixWorld(); if (across) place(rd); a.nx = clamp(a.x / W * 2 - 1, -1, 1); a.tx = across ? clamp(a.wx * .74, port ? -25 : -17, port ? 25 : 17) : clamp(a.nx * 1.28, -1, 1) * 13.5; if (!ctx.route?.plan?.on) { a.house = null; return; } const h = pick(); if (h !== a.house) { a.own = far - at0 > 12; a.house = h; a.since = ctx.realTime; at0 = far; wx0 = a.wx; } ground();
  }
  // somebody with quick but human hands, for the tests and the film: sees the next house, needs a moment to get there (Fitts), then presses. Pulls the reins when it gets tight
  let T = null, t = 0, dur = 0, sx = 0, sy = 0, wait = 0;
  function auto(rd, skill, fire) {
    const z = S.pos.z, W = innerWidth, H = innerHeight, ok = (h) => h && h.mark && !h.served && !h.pending && !h.gone && z - h.chimney.z > 13 && z - h.chimney.z < reach() - 4; let left = 0, first = null; for (const h of ctx.extras.targets()) if (ok(h)) { const d = z - h.chimney.z; if (d < 34) left++; if (!first || d < z - first.chimney.z) first = h; }
    inp.rein = !!first && r.reins > .12 && (left > 1 || z - first.chimney.z < 24 || (inp.rein && left > 0));
    if (!ok(T)) { T = first; if (!T) { if (a.across) push(-a.wx * Math.min(1, rd * 3)); else set(a.x + (W / 2 - a.x) * Math.min(1, rd * 3), a.y); return; } toScreen(T.chimney, ctx.camera, W, H, p); sx = a.across ? a.wx : a.x; sy = a.y; t = 0; const D = a.across ? Math.abs(T.chimney.x - sx) * 14 : Math.hypot(p.x - sx, p.y - sy); dur = .09 + .115 * Math.log2(1 + D / goodwill()); wait = .05 + ctx.rng() * .05; }
    toScreen(T.chimney, ctx.camera, W, H, p); t += rd; const u = Math.min(1, t / dur), e = u * u * (3 - 2 * u), ty = p.y + H * .02; if (a.across) push(sx + (T.chimney.x - sx) * e - a.wx); else set(sx + (p.x - sx) * e, sy + (ty - sy) * e);
    if (u >= 1 && a.house === T && (wait -= rd) <= 0) { const right = ctx.rng() < skill; fire(T.info.naughty === right ? 'coal' : 'gift'); T = null; } else if (u >= 1 && t > dur + .5) T = null;
  }
  ctx.bus.on('run:start', () => { set(innerWidth / 2, innerHeight * .42); a.wx = wx0 = mag = 0; was = null; born = far; a.house = null; T = null; if (inp.stick) inp.stick.lean = null; });
  return Object.assign(a, { pick, update, auto, set, reach });
}

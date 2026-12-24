// Keeps the flight fluent on slow machines. The time between two pictures says IF it is slow; then it matters WHO is slow:
//   the graphics card -> a smaller picture. Its own finishing time says how much smaller, one jump goes to the size that fits.
//   the page itself   -> a smaller picture would only be blurry. The size stays (or comes back) and work is left out instead: ctx.shed 1, 2, 3 (quality 0 only; see below).
//   neither           -> the browser holds the frame rate (low power mode): nothing is changed at all.
// const steer = createSteer({ size, resize(s), cpu, period, low, shed(n) })   size/cpu/period/low are functions
//   steer.frame(t0) at the start of a picture -> true: please measure how long the card takes, steer.busy.push(ms from t0)     steer.sent = ms from t0 until everything was handed to the card
// What ctx.shed leaves out: fewer flakes and bodies per burst (fx/cheer.js, fx/bodies.js), small things in the distance (world/props.js, world/places/crowd.js), residents (world/residents.js),
// sound updates every second picture (main.js), from 2 on the shadow map every third picture instead of every second (world/sky.js).
export const FLOOR = .6, MOST = 3;
export function createSteer({ size, resize, cpu, period, low, shed }) {
  const med = (a) => a.length > 2 ? a.slice().sort((x, y) => x - y)[a.length >> 1] : NaN;
  const S = { last: 0, sum: 0, hold: 2, cool: 6, win: [], busy: [], sent: 0, open: 0, keep: 0, hush: 0, helps: 0, from: null, capped: false, level: 0, ms: 0, work: NaN, shed: 0, rest: 0, own: false };
  const clear = () => { S.win.length = S.busy.length = 0; S.sum = 0; }, setShed = (n) => { if (n === S.shed) return; S.shed = n; S.hold = .7; shed(n); };
  const more = () => { if (!low() || S.shed >= MOST) return false; S.rest = S.tried ? 40 : 10; S.tried = false; setShed(S.shed + 1); return true; }; S.clear = clear;
  S.restart = () => { S.hold = 1.2; S.from = null; S.level = 0; S.rest = S.keep = S.hush = S.helps = 0; S.own = false; clear(); setShed(0); }; // another quality starts at its full size with everything in it
  // frames of a sixth of a second and more: act at once
  S.relief = (gap, page) => { if (page > gap * .6 && low()) { setShed(MOST); S.rest = 40; } else resize(FLOOR); };
  S.frame = (t0) => {
    const gap = t0 - S.last; S.last = t0; if (!(gap > 0) || gap > 250) { clear(); return false; }
    const P = period(), LATE = P * 1.23, GOAL = P * .81, scale = size(); if (S.hold > 0) { S.hold -= gap / 1000; clear(); return false; }
    S.win.push(gap); S.sum += gap; S.cool -= gap / 1000; S.rest -= gap / 1000; S.keep -= gap / 1000; S.hush -= gap / 1000; S.helps -= gap / 1000; const ask = gap > LATE || (scale < .99 && S.cool < .6); if (S.sum < 450 || S.win.length < 5) return ask;
    const a = S.win.slice().sort((x, y) => x - y), n = Math.max(1, Math.floor(a.length * .9)); let ms = 0; for (let i = 0; i < n; i++) ms += a[i] / n; // without the odd hiccup
    const work = Math.min(ms, med(S.busy)), page = cpu(), slow = ms > LATE, steady = Math.abs(ms - 33.3) < 1.6 && a[a.length * .8 | 0] - a[a.length * .2 | 0] < 5; clear(); S.ms = ms; S.work = work; if (S.capped && (ms > 38 || !slow)) S.capped = false; // the cap is gone, or the phone got hot
    const f = S.from; S.from = null; const fits = (v) => scale * Math.sqrt(Math.max(.05, (GOAL - .2 * v) / (.8 * v))); // about a fifth of a frame does not depend on the resolution
    const tail = work - S.sent, own = S.own = slow && S.helps <= 0 && page > P * .8 && (page > ms * .55 || tail < Math.max(4, ms * .35)); // the page alone needs all the time there is, and it is busy most of the time or the card is done soon after it (a busy page hears late from the card, so a long tail alone proves nothing)
    if (own && !S.capped) {
      // every new size is a small hitch, so what did not help is not tried again soon (hush), and a size that was too much does not come back soon (keep)
      if (f) { if (ms > f.ms * .82) { resize(f.s); S.hush = 120; S.level = more() ? 1 : 3; } else { S.helps = 60; S.level = 1; } } // the test below: no better, so back to the sharp picture; or it was the card after all
      else if (scale < .99 && S.keep <= 0) { resize(Math.min(1, scale * 1.25)); S.up = true; S.level = more() ? 1 : 3; }
      else if (more()) S.level = 1;
      else if (S.hush <= 0 && scale > FLOOR + .005) { S.from = { s: scale, ms }; resize(FLOOR); S.level = 1; } // everything is left out and it is still slow: some browsers let the page wait for the card, so try for half a second whether a smaller picture helps
      else S.level = 3; return ask;
    }
    // a cap (low power mode: 30 frames whatever we do): the card is done early, or a big step down changed nothing
    if (slow && !S.capped && page < GOAL && (work < 15 || (f && ms > f.ms * .9 && (steady || !(work > 16))))) { S.capped = true; if (f) resize(f.s); }
    else if (slow && !S.capped) { if (S.hush > 0 && page > ms * .5) { S.level = 3; more(); } else if (scale > FLOOR + .005) { if (S.up) S.keep = 45; const s = Math.max(FLOOR, Math.min(scale * .92, fits(work > 0 ? work : ms))); if (s < scale * .88) S.from = { s: scale, ms }; S.cool = S.up ? 40 : 10; S.up = false; resize(s); S.level = size() <= FLOOR + .05 ? 2 : 1; } else S.level = 3; return ask; }
    else if (!slow && scale < .99 && S.cool <= 0) { const s = work > 0 ? fits(work * 1.12) : scale * 1.1; if (s > scale * 1.05) { S.up = true; resize(Math.min(1, s)); } S.cool = 8; }
    else if (!slow && S.shed && S.rest <= 0 && page < P * .66) { S.tried = true; S.rest = 8; setShed(S.shed - 1); } // some of it comes back
    S.level = size() > .99 ? 0 : size() <= FLOOR + .05 ? 2 : 1; return ask;
  };
  return S;
}

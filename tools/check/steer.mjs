// node tools/check/steer.mjs   src/core/steer.js against made-up phones: does it shrink the picture only when the graphics card is the slow part? No browser needed.
import { createSteer } from '../../src/core/steer.js';
let bad = 0;
// deaf: a busy page hears late from the card. waits: the browser lets the page wait for the card, so the page looks busy although the card is slow
// page: ms of page work at full load (every step of shed takes 9% off), card: ms of the card at full size, hz: what the screen or the browser allows
function run(name, { page, card, hz = 60, secs = 40, quality = 0, then = null, deaf = false, waits = false }, test) {
  let t = 0, scale = 1, shed = 0, cpu = page, moves = 0, cardFree = 0; const low = () => quality === 0;
  const S = createSteer({ size: () => scale, resize: (s) => { s = Math.min(1, Math.max(.4, s)); if (Math.abs(s - scale) < .005) return; scale = s; moves++; if (process.env.LOG) console.log("   size", s.toFixed(2), "at", (t / 1000).toFixed(1), "own", S.own, "page", cpu.toFixed(1), "ms", S.ms.toFixed(1), "work", (S.work || 0).toFixed(1), "sent", S.sent.toFixed(1)); S.hold = Math.max(S.hold, .15); }, cpu: () => cpu, period: () => 1000 / 60, low, shed: (n) => { shed = n; moves++; if (process.env.LOG) console.log("   shed", n, "at", (t / 1000).toFixed(1), "page", cpu.toFixed(1), "ms", S.ms.toFixed(1)); } });
  let gaps = [], late = 0, prev = 0; const v = 1000 / hz; while (t < secs * 1000) {
    if (then && t > secs * 500) { page = then.page ?? page; card = then.card ?? card; } const p = page * (1 - .09 * shed) * (.94 + .12 * Math.random()), c = card * (.2 + .8 * scale * scale) * (.94 + .12 * Math.random()); cpu += ((waits ? Math.max(p, c * .9) : p) - cpu) * .1;
    const t0 = t + p * .45, ask = S.frame(t0); S.sent = p * .55; const done = Math.max(cardFree, t0 + p * .2) + c; cardFree = done; const seen = deaf ? Math.max(done, t + p * 1.9) : Math.max(done, t + p + 1); if (ask && Math.random() < .5) S.busy.push(seen - t0);
    if (prev) { gaps.push(t - prev); } prev = t; t = Math.max(Math.ceil((t + p) / v - .02), Math.ceil((cardFree - v) / v), t / v + 1) * v; if (Math.abs(t / v - Math.round(t / v)) < 1e-6) t = Math.round(t / v) * v; }
  const end = gaps.slice(-120), ms = end.reduce((a, b) => a + b, 0) / end.length, r = { scale: +scale.toFixed(2), shed, capped: S.capped, level: S.level, ms: +ms.toFixed(1), moves }; const ok = test(r); if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'BAD '} ${name.padEnd(52)} ${JSON.stringify(r)}`);
}
run('everything fast', { page: 6, card: 8 }, (r) => r.scale === 1 && !r.shed);
run('page 39 ms, card 6: keep it sharp', { page: 39, card: 6 }, (r) => r.scale === 1 && r.shed === 3);
run('page 19 ms, card 6: shed until it fits', { page: 19, card: 6 }, (r) => r.scale === 1 && r.shed > 0 && r.moves < 12);
run('page 5 ms, card 30: a smaller picture', { page: 5, card: 30 }, (r) => r.scale < .8 && !r.shed);
run('page 8 ms, card 24', { page: 8, card: 24 }, (r) => r.scale < .9 && !r.shed);
run('page 30 ms, card 30: a small picture alone is no help', { page: 30, card: 30, secs: 80 }, (r) => r.shed === 3 && r.moves < 10);
run('page 12 ms, card 40', { page: 12, card: 40 }, (r) => r.scale < .8 && r.moves < 10);
run('page 33 ms, card 6, hears late from the card', { page: 33, card: 6, deaf: true, secs: 80 }, (r) => r.scale === 1 && r.shed > 1 && r.moves < 10);
run('page 45 ms, card 6, hears late from the card', { page: 45, card: 6, deaf: true, secs: 80 }, (r) => r.scale === 1 && r.shed === 3 && r.moves < 10);
run('page 6 ms, card 34, the page waits for the card', { page: 6, card: 34, waits: true, secs: 60 }, (r) => r.scale < .8 && r.ms < 20 && r.moves < 14);
run('low power mode, page 11 ms', { page: 11, card: 10, hz: 30 }, (r) => r.scale === 1 && !r.shed && r.capped);
run('low power mode, 30 a second', { page: 6, card: 8, hz: 30 }, (r) => r.scale === 1 && !r.shed && r.capped);
run('page 39 ms for a while, then 8', { page: 39, card: 6, secs: 120, then: { page: 8 } }, (r) => r.scale === 1 && r.shed === 0);
run('card 30 ms for a while, then page 39', { page: 6, card: 30, secs: 80, then: { page: 39, card: 6 } }, (r) => r.scale > .95 && r.shed === 3);
run('quality 1, page 39 ms: ask for a lower quality', { page: 39, card: 6, quality: 1 }, (r) => r.scale === 1 && !r.shed && r.level === 3);
process.exit(bad ? 1 : 0);

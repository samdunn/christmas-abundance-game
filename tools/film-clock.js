// Goes into the page before its own scripts (tools/film.mjs). While the game loads, everything runs on the real clock. From __film.begin() on, every clock in the page
// is the film's: performance.now, Date.now, setTimeout, setInterval, requestAnimationFrame, CSS and element animations, and the sound (an offline context that waits
// at every frame). __film.frame() moves all of them on by exactly 1/60 s, with the game's own loop drawing the picture.
(() => {
  const F = window.__film = { on: false, vt: 0, n: 0, fps: 60, secs: 60, seed: 1, log: [], moves: [], every: null, busy: 0 }, real = performance.now.bind(performance), date = Date.now.bind(Date), D0 = date() - real();
  performance.now = () => F.on ? F.vt : real(); Date.now = () => F.on ? Math.round(D0 + F.vt) : date();
  // ---- chance: the same every time
  let s = 77; F.reseed = (n) => { s = n | 0; }; Math.random = () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  // ---- timers
  const T0 = window.setTimeout.bind(window), C0 = window.clearTimeout.bind(window), R0 = window.requestAnimationFrame.bind(window), Q = new Map(); let id = 1e6;
  const call = (q) => { try { typeof q.fn === 'function' ? q.fn(...q.args) : (0, eval)(q.fn); } catch (e) { console.error('[timer]', e); } };
  const arm = (k, q) => { q.native = T0(() => fire(k, q), Math.max(0, q.due - real())); };
  function fire(k, q) { if (!Q.has(k)) return; if (q.every == null) Q.delete(k); else { q.due = Math.max(q.due + q.every, F.on ? 0 : real()); if (!F.on) arm(k, q); } call(q); }
  const add = (fn, ms, args, rep) => { const k = ++id, d = Math.max(rep ? 4 : 0, +ms || 0), q = { fn, args, due: performance.now() + d, every: rep ? d : null, k }; Q.set(k, q); if (!F.on) arm(k, q); return k; };
  window.setTimeout = (fn, ms, ...a) => add(fn, ms, a, false); window.setInterval = (fn, ms, ...a) => add(fn, ms, a, true);
  window.clearTimeout = window.clearInterval = (k) => { const q = Q.get(k); if (q) { C0(q.native); Q.delete(k); } };
  function timers(to) { for (let i = 0; i < 4000; i++) { let best = null; for (const [k, q] of Q) if (q.due <= to && (!best || q.due < best[1].due || (q.due === best[1].due && k < best[0]))) best = [k, q]; if (!best) return; F.vt = Math.max(F.vt, best[1].due); fire(...best); } }
  let rafs = new Map(), asked = false; const pump = (t) => { asked = false; if (F.on) return; flush(t); };
  const flush = (t) => { const now = rafs; rafs = new Map(); for (const f of now.values()) { try { f(t); } catch (e) { console.error('[raf]', e); } } };
  window.requestAnimationFrame = (f) => { const k = ++id; rafs.set(k, f); if (!F.on && !asked) { asked = true; R0(pump); } return k; }; window.cancelAnimationFrame = (k) => { rafs.delete(k); };
  // ---- CSS animations, transitions, element.animate: held, and put where the film's clock says
  const A = new WeakMap();
  function animations(first) {
    for (const a of document.getAnimations()) {
      const ps = a.playState; if (ps === 'finished' || ps === 'idle') { A.delete(a); continue; } let r = A.get(a);
      if (!r || ps === 'running') { if (!r && ps === 'paused') continue; r = { t0: F.vt, c0: first ? +a.currentTime || 0 : r ? +a.currentTime || 0 : a.__from ?? 0 }; A.set(a, r); a.pause(); }
      const t = r.c0 + (F.vt - r.t0) * a.playbackRate, end = +a.effect.getComputedTiming().endTime; if (t >= end) { A.delete(a); try { a.finish(); } catch { a.currentTime = t; } } else a.currentTime = t;
    }
  }
  const ct = Object.getOwnPropertyDescriptor(Animation.prototype, 'currentTime'); // somebody starts an animation in the middle (the logo does)
  Object.defineProperty(Animation.prototype, 'currentTime', { ...ct, set(v) { if (F.on && !A.has(this)) this.__from = +v || 0; ct.set.call(this, v); } });
  // ---- sound: the game asks for a live context and gets an offline one
  const OAC = window.OfflineAudioContext, P = OAC.prototype, start0 = P.startRendering, dec0 = BaseAudioContext.prototype.decodeAudioData;
  const wait = (p) => { F.busy++; const f = () => { F.busy--; }; p.then(f, f); return p; };
  BaseAudioContext.prototype.decodeAudioData = function (...a) { return wait(dec0.apply(this, a)); }; P.startRendering = function () { return wait(start0.call(this)); };
  window.AudioContext = window.webkitAudioContext = function () {
    const ac = new OAC(2, Math.ceil(F.secs * 48000), 48000), still = () => Promise.resolve(); F.ac = ac; F.stop = P.suspend.bind(ac); F.go = P.resume.bind(ac); F.render = () => start0.call(ac);
    Object.defineProperties(ac, { state: { get: () => 'running' }, resume: { value: still }, suspend: { value: still }, close: { value: still }, baseLatency: { value: .005 }, outputLatency: { value: 0 } }); return ac;
  };
  // ---- the game holds still until the film begins
  let g; Object.defineProperty(window, 'game', { configurable: true, get: () => g, set(v) { g = v; v.debug.hold = true; const e0 = v.bus.emit; v.bus.emit = function (n, p) { if (F.on && !/^(gesture|key)$/.test(n)) F.log.push([+(F.n / F.fps).toFixed(3), n, tell(n, p || {})]); return e0.call(this, n, p); }; } });
  const tell = (n, p) => n === 'hit' ? { v: p.verdict, c: p.combo, pts: p.points, who: p.house?.info?.name, x: +p.pos?.x.toFixed(1), d: +(g.run.sleigh.pos.z - p.pos?.z).toFixed(0) } : n === 'say' ? { who: p.who, text: p.text } : n === 'medal' ? { tier: p.tier, text: p.text } : n === 'lock' ? { who: p.house?.info?.name || null, naughty: p.house?.info?.naughty } : n === 'combo' ? { n: p.n } : n === 'toss' ? { kind: p.kind, T: +(p.T || 0).toFixed(2) } : n === 'shock' ? { kind: p.kind, s: p.strength } : n === 'hero:shot' ? { on: p.on, why: p.why } : n === 'splat' ? { what: p.what, kind: p.kind } : n === 'input' ? { ...p } : {};
  F.steer = (x) => { g.flight.state.auto = typeof x === 'function' ? x : x == null ? null : () => x; };
  F.begin = () => { F.reseed(F.seed * 31 + 5); const now = real(); for (const q of Q.values()) C0(q.native); F.vt = F.v0 = now; F.on = true; animations(true); flush(now - 1000 / F.fps); /* so that the first step is exactly one frame long */ g.debug.hold = false; F.n = 0; };
  F.quiet = async () => { const t = real(); await new Promise((r) => { chan.port1.onmessage = r; chan.port2.postMessage(0); }); while (F.busy > 0 && real() - t < 4000) await new Promise((r) => T0(r, 1)); }; const chan = new MessageChannel();
  F.frame = async (last) => {
    if (F.n) await F.quiet(); const to = F.v0 + F.n * 1000 / F.fps, t = F.n / F.fps; timers(to); F.vt = to;
    while (F.moves.length && F.moves[0][0] <= t + 1e-6) { const m = F.moves.shift(); try { (0, eval)('(' + m[1] + ')')(g, F, t); } catch (e) { console.error('[move ' + m[0] + ']', e); } } if (F.every) F.every(g, F, t);
    flush(to); animations(); F.n++;
    if (F.ac) { if (last) { if (F.n === 1) F.out = F.render(); else F.go(); F.buf = await F.out; } else { const p = F.stop(F.n / F.fps); if (F.n === 1) F.out = F.render(); else F.go(); await p; } }
  };
  F.run = async (n) => { const t = real(); for (let i = 0; i < n && real() - t < 12000; i++) { await F.frame(); if (i % 6 === 5) await new Promise((r) => R0(r)); } return F.n; };
  F.sound = (from, to) => { const b = F.buf, i0 = Math.round(from * 48000), i1 = Math.min(b.length, Math.round(to * 48000)), o = new Float32Array((i1 - i0) * 2), l = b.getChannelData(0), r = b.getChannelData(1); for (let i = i0; i < i1; i++) { o[(i - i0) * 2] = l[i]; o[(i - i0) * 2 + 1] = r[i]; } const u = new Uint8Array(o.buffer); let q = ''; for (let i = 0; i < u.length; i += 32768) q += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(q); };
  F.state = () => { const r = g.run; return { n: F.n, x: +r.sleigh.pos.x.toFixed(3), z: +r.sleigh.pos.z.toFixed(2), score: r.score, combo: r.combo, left: +r.timeLeft.toFixed(2), spirit: +r.spirit.toFixed(2), scale: g.post?.scale, q: g.quality, w: g.renderer.domElement.width, h: g.renderer.domElement.height, audio: +(F.ac?.currentTime || 0).toFixed(4), errors: Object.entries(g.debug.errors || {}).map(([k, v]) => k + ': ' + v.first.slice(0, 160)) }; };
})();

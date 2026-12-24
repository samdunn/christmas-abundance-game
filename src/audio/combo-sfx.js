// Combo + medal sounds, all synthesised. createComboSfx(audioCtx, dest) -> { hit(n), medal(tier, at?), low(b), lost(n), land() }
// hit: thump + bell on a major pentatonic ladder. medal: slam, brass, sleigh bells, choir, each tier with more layers.
const MAJOR = [0, 2, 4, 7, 9], MINOR = [0, 3, 5, 7, 10];
// Seconds after the event when the medal lands, then each word. The picture (ui/combo.js) reads the same table, so what you see is what you hear.
export const MEDAL_BEATS = [[], [.1, .2, .3], [.105, .21, .335], [.11, .225, .36], [.11, .225, .36], [.11, .225, .36], [.11, .215, .315, .43], [.11, .2, .28, .38, .5]];
// The music sits in G. Anyone who knows its key can set this: semis = transpose, minor = the ladder for minor sections.
export const tuning = { semis: 0, minor: false };

export function createComboSfx(ac, dest, { root = 392, level = 1, lite = false } = {}) {
  // a big medal is a hundred little parts. A phone makes them a few at a time over the next frames, each before its moment comes
  let nth = 0; const then = (f, b = bus) => { if (!lite) return f(); setTimeout(() => { if (ac.state === 'closed') return; const keep = bus; bus = b; try { f(); } finally { bus = keep; } }, 36 * ++nth); };
  const lim = ac.createDynamicsCompressor(); lim.threshold.value = -12; lim.knee.value = 6; lim.ratio.value = 14; lim.attack.value = .002; lim.release.value = .12;
  const out = ac.createGain(); out.gain.value = .62 * level; lim.connect(out); out.connect(dest || ac.destination);
  // one short bright room for everything
  const wet = ac.createGain(); wet.gain.value = .22; const rev = ac.createConvolver(); rev.buffer = room(1.5); wet.connect(rev); rev.connect(lim);
  const main = ac.createGain(); main.connect(lim); main.connect(wet);
  // every tier is a step louder as well as bigger; plain hits have their own level
  const mix = [1.45, .36, .62, .92, 1.02, 1.12, 1.22, 1.34].map((v) => { const g = ac.createGain(); g.gain.value = v; g.connect(main); return g; }); let bus = mix[0];
  const noise = noiseBuf(1.6), crackle = crackleBuf(2.2); let seed = 77, fuse = null;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  function noiseBuf(s) { const b = ac.createBuffer(1, ac.sampleRate * s, ac.sampleRate), d = b.getChannelData(0); let x = 9; for (let i = 0; i < d.length; i++) { x = (x * 16807) % 2147483647; d[i] = x / 1073741823 - 1; } return b; }
  function crackleBuf(s) {
    const n = Math.floor(ac.sampleRate * s), b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0); let x = 5; const r = () => (x = (x * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < n; i++) d[i] = (r() * 2 - 1) * .11;
    for (let k = 0; k < s * 62; k++) { const at = Math.floor(r() * (n - 700)), a = .2 + r() * r() * .5, len = 40 + r() * 420; for (let i = 0; i < len; i++) d[at + i] += (r() * 2 - 1) * a * Math.exp(-i / (len * .22)); }
    return b;
  }
  function room(s) { const n = Math.floor(ac.sampleRate * s), b = ac.createBuffer(2, n, ac.sampleRate); let x = 31; for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < n; i++) { x = (x * 16807) % 2147483647; d[i] = (x / 1073741823 - 1) * Math.pow(1 - i / n, 2.6) * (i < 90 ? i / 90 : 1); } } return b; }
  const env = (t, a, peak, d) => { const g = ac.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(.0004, t + a + d); g.connect(bus); return g; };
  function osc(type, f, t, dur, to) { const o = ac.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); o.connect(to); o.start(t); o.stop(t + dur); return o; }
  function hiss(t, dur, peak, type, f, q = .8, f2) { const s = ac.createBufferSource(); s.buffer = noise; s.loop = true; const b = ac.createBiquadFilter(); b.type = type; b.frequency.setValueAtTime(f, t); if (f2) b.frequency.exponentialRampToValueAtTime(f2, t + dur); b.Q.value = q; const g = env(t, .001, peak, dur); s.connect(b); b.connect(g); s.start(t, rnd() * 1.2); s.stop(t + dur + .05); }
  function thump(t, f0, f1, dur, peak) { const g = env(t, .002, peak, dur); const o = osc('sine', f0, t, dur + .05, g); o.frequency.exponentialRampToValueAtTime(f1, t + dur * .55); }
  function bell(t, f, peak, dur) { const p = [1, 2.01, 2.76, 5.4, 8.1], a = [1, .35, .42, .2, .08]; for (let i = 0; i < 5; i++) if (f * p[i] < 15000) osc('sine', f * p[i], t, dur + .05, env(t, .001, peak * a[i], dur / (1 + i * .7))); }
  function jingle(t, n, peak, span = .16) { for (let i = 0; i < n; i++) { const at = t + i * span / n + rnd() * .008; hiss(at, .05 + rnd() * .05, peak * (.6 + rnd() * .5), 'bandpass', 6200 + rnd() * 3600, 5); osc('sine', 5200 + rnd() * 2400, at, .09, env(at, .001, peak * .1, .07)); } }
  function brass(t, freqs, peak, dur) { const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 1.4; f.frequency.setValueAtTime(420, t); f.frequency.exponentialRampToValueAtTime(3600, t + .045); f.frequency.exponentialRampToValueAtTime(700, t + dur); const g = env(t, .012, peak, dur); f.connect(g); for (const q of freqs) for (const d of [-7, 6]) { const o = osc('sawtooth', q * .985, t, dur + .05, f); o.detune.value = d; o.frequency.linearRampToValueAtTime(q, t + .04); } }
  function choir(t, freqs, peak, dur) {
    const g = ac.createGain(); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(peak, t + .07); g.gain.setValueAtTime(peak, t + dur * .45); g.gain.exponentialRampToValueAtTime(.0004, t + dur); g.connect(bus);
    const src = ac.createGain(); for (const [f, q, a] of [[760, 7, 1], [1180, 9, .6], [2700, 11, .28]]) { const b = ac.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q; const k = ac.createGain(); k.gain.value = a * 3; src.connect(b); b.connect(k); k.connect(g); }
    for (const q of freqs) for (const d of [-11, 0, 9]) { const o = osc('sawtooth', q, t, dur + .05, src); o.detune.value = d; const l = ac.createOscillator(), lg = ac.createGain(); l.frequency.value = 5 + d * .05; lg.gain.value = 7; l.connect(lg); lg.connect(o.detune); l.start(t); l.stop(t + dur); }
  }
  const st = (n) => Math.pow(2, n / 12);

  function hit(n = 1) {
    if (ac.state === 'closed') return; bus = mix[0]; const PENTA = tuning.minor ? MINOR : MAJOR, t = ac.currentTime + .001; const i = n <= 13 ? n - 1 : 10 + (n % 4); const f = root * st(PENTA[i % 5] + 12 * Math.floor(i / 5) + tuning.semis) * st((rnd() - .5) * .14); const k = Math.min(1, n / 16);
    thump(t, 165 + k * 30, 46, .13, .5 + k * .14); hiss(t, .022, .26 + k * .1, 'highpass', 3000); hiss(t, .06, .14, 'bandpass', 900, 1); bell(t, f, .23, .42 + k * .2); nth = 0; if (n >= 6) then(() => bell(Math.max(t + .012, ac.currentTime), f * 1.5, .08, .3)); if (n >= 10) then(() => { const q = Math.max(t + .055, ac.currentTime); bell(q, f * 2, .075, .4); jingle(lite ? q : t, 3, .06, .07); });
  }
  // default contact times match the slam choreography in ui/combo.js
  function medal(tier = 1, at) {
    if (ac.state === 'closed') return; const PENTA = MAJOR, T = Math.max(1, Math.min(7, tier)), t = ac.currentTime + .001; bus = mix[T]; const c = at && at.length ? at : MEDAL_BEATS[T]; const base = 98 * st([0, 0, 0, 0, 2, 3, 5, 7][T] + tuning.semis);
    const chord = T < 3 ? [2, 3, 4] : [2, 2.5198, 2.9966, 4]; const t0 = t + c[0];
    nth = 0; if (T === 1) { thump(t0, 120, 52, .3, .55); hiss(t0, .09, .16, 'lowpass', 900); jingle(t0, 6, .1); bell(t0, root * 2, .12, 1.1); bell(t + c[1], root * 1.5, .11, .7); bell(t + (c[2] || c[1] + .1), root * 2.52, .13, 1.2); return; }
    hiss(t, c[0], .05 + T * .012, 'bandpass', 500, 1.2, 5200); // the air it pushes ahead of it
    for (let i = 0; i < c.length; i++) then(() => { const last = i === c.length - 1, a = last ? 1 : i ? .78 : .7, q = t + c[i]; thump(q, 150 + T * 9, 38, .16 + T * .035, (.5 + T * .05) * a); hiss(q, .07 + T * .012, (.26 + T * .03) * a, 'lowpass', 2400, .7, 260); hiss(q, .018, .3 * a, 'highpass', 2600); if (i) brass(q, chord.map((x) => base * x * (last ? 1 : .8909)), (.085 + T * .008) * a, last ? .34 + T * .07 : .13); });
    const e = t + c[c.length - 1]; then(() => { jingle(e, 5 + T * 2, .075 + T * .008, .2 + T * .03); bell(e, root * 2, .1, 1.2); });
    if (T >= 3) { then(() => { hiss(e, .75 + T * .14, .13 + T * .012, 'highpass', 4200, .5, 7600); choir(e - .03, [2, 2.5198, 2.9966, 4].map((x) => base * x), .16 + T * .012, 1 + T * .13); }); then(() => { for (let i = 0; i < 4 + T; i++) bell(e + .05 + i * .045, root * st(PENTA[i % 5] + 12 * Math.floor(i / 5)), .055, .5); }); }
    if (T >= 4) then(() => { thump(e, 74, 27, .7, .5); brass(e + .13, chord.map((x) => base * x * 1.1225), .09, .45); });
    if (T === 5) for (let i = 0; i < 4; i++) { const q = t + c[0] + i * .15, o = osc('square', i % 2 ? 660 : 880, q, .14, env(q, .01, .035, .12)); o.detune.value = 5; }
    if (T >= 6) then(() => { choir(e + .02, [1, 5.0397, 5.9932].map((x) => base * x), .13, 1.7); thump(e + .2, 60, 24, .8, .4); });
    if (T === 7) for (let i = 0; i < 3; i++) { bell(e + i * .22, 196, .2, 1.6); thump(e + i * .22, 98, 40, .3, .3); }
  }
  function land() { bus = mix[0]; const t = ac.currentTime + .001; bell(t, root * 4 * st(tuning.semis), .17, .3); hiss(t, .02, .16, 'highpass', 4000); }
  function low(b) {
    const t = ac.currentTime; if (b && !fuse) { const s = ac.createBufferSource(); s.buffer = crackle; s.loop = true; const f = ac.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 1500; const g = ac.createGain(); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(.24, t + .07); s.connect(f); f.connect(g); g.connect(lim); s.start(t, rnd() * 2); fuse = { s, g }; }
    else if (!b && fuse) { fuse.g.gain.cancelScheduledValues(t); fuse.g.gain.setValueAtTime(fuse.g.gain.value, t); fuse.g.gain.linearRampToValueAtTime(.0001, t + .05); fuse.s.stop(t + .07); fuse = null; }
  }
  function lost(n = 5) {
    if (ac.state === 'closed') return; low(false); bus = mix[0]; const t = ac.currentTime + .001, k = Math.min(1, n / 20); hiss(t, .05, .5, 'highpass', 2200); hiss(t + .004, .28 + k * .2, .24, 'highpass', 5200); thump(t, 210, 62, .12, .4);
    for (let i = 0; i < 14 + k * 12; i++) { const at = t + .01 + Math.pow(rnd(), 1.7) * (.42 + k * .25), f = 2100 + rnd() * 5200; osc('sine', f, at, .22, env(at, .001, .035 + rnd() * .05, .05 + rnd() * .13)); }
    const q = t + .3; thump(q, 98, 92, .3, .3); osc('triangle', 196, q, .4, env(q, .004, .12, .32)).frequency.exponentialRampToValueAtTime(146, q + .3); // the disappointed one
  }
  return { hit, medal, low, lost, land, out };
}

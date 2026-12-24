// Audio: mixer, adaptive score, effects, event wiring. The lead calls createAudio(ctx), unlock() on the first gesture and
// update(dt); everything obvious wires itself to the bus. Nothing in here may ever break the game: missing modules fall back quietly.
import { GAME } from '../core/name.js';
import { Bank, Kit, RECIPES, SR, VOWEL, clamp, db, driveCurve, noiseBuffer, rngOf, shown, game } from './sfx.js';

const KEY = GAME.slug + ':audio';
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
const save = (o) => { try { localStorage.setItem(KEY, JSON.stringify(o)); } catch { /* private mode */ } };
const now = () => performance.now() / 1000;

// Concert-hall impulse: early slaps, then a tail that darkens as it decays
export function hallImpulse(sr = SR, secs = 2.6, seed = 21) {
  const n = Math.floor(sr * secs), b = new AudioBuffer({ length: n, sampleRate: sr, numberOfChannels: 2 }); const r = rngOf(seed);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c); let lp = 0, hp = 0, e = 0;
    for (let i = 0; i < n; i++) { const t = i / sr, k = Math.exp(-6.4 * t / secs), cut = .1 + .62 * Math.exp(-t * 2.6); lp += ((r() * 2 - 1) - lp) * cut; hp += (lp - hp) * .012; const v = (lp - hp) * k * Math.min(1, t / .018); d[i] = v; e += v * v; }
    for (let j = 0; j < 9; j++) { const i = Math.floor(sr * (.011 + .008 * j + r() * .007)); d[i] += (r() < .5 ? -1 : 1) * .5 * Math.exp(-j * .28); }
    const g = 1 / Math.sqrt(e); for (let i = 0; i < n; i++) d[i] *= g;
  }
  return b;
}

// The mixer, on any BaseAudioContext, so tools/render-audio.mjs measures exactly what players hear
export function buildGraph(ac) {
  const G = (v, to) => { const g = ac.createGain(); g.gain.value = v; if (to) g.connect(to); return g; };
  const F = (type, f, q, to) => { const n = ac.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; n.connect(to); return n; };
  const C = (t, k, r, a, rel, to) => { const c = ac.createDynamicsCompressor(); c.threshold.value = t; c.knee.value = k; c.ratio.value = r; c.attack.value = a; c.release.value = rel; c.connect(to); return c; };
  const vol = G(1, ac.destination); const clip = ac.createWaveShaper(); const cv = new Float32Array(4097); for (let i = 0; i < 4097; i++) { const x = (i / 2048 - 1) * 2, a = Math.abs(x); cv[i] = a < .8 ? x : Math.sign(x) * (.8 + .16 * Math.tanh((a - .8) / .16)); } clip.curve = cv; clip.connect(vol);
  const limIn = G(.5, clip); const lim = C(-6, 3, 20, .002, .11, limIn); const glue = C(-17, 12, 2.2, .012, .2, lim); const master = G(.62, F('highpass', 24, .6, glue));
  const world = G(1, master); // everything except voices: the half second of silence before THE BIG ONE lives here
  const wet = ac.createConvolver(); wet.normalize = false; wet.buffer = hallImpulse(ac.sampleRate); wet.connect(G(.5, world)); const rev = F('highpass', 190, .5, wet);
  const sfxLp = F('lowpass', 20000, .3, world); const sfxIn = G(1, sfxLp); const sfxRev = G(1, rev); const uiIn = G(1, master), comboIn = G(.8, master);
  const musicBoomDuck = G(1, world), musicVoiceDuck = G(1, musicBoomDuck), musicDuck = G(1, musicVoiceDuck), musicLp = F('lowpass', 20000, .4, musicDuck), musicIn = G(.5, musicLp); const musicRev = G(.5, rev);
  const vC = C(-20, 8, 3.2, .004, .16, G(.8, master)); const vP = F('peaking', 2700, .9, vC); vP.gain.value = 3; const voiceIn = G(1, F('highpass', 75, .7, vP)); voiceIn.connect(G(.07, rev));
  const rDrive = ac.createWaveShaper(); rDrive.curve = driveCurve(2.4); rDrive.connect(vC); const radioIn = G(1.1, F('highpass', 420, .8, F('lowpass', 3400, .9, rDrive)));
  return { ctx: ac, master, world, vol, sfxIn, sfxRev, sfxLp, uiIn, comboIn, musicIn, musicRev, musicLp, musicDuck, musicVoiceDuck, musicBoomDuck, voiceIn, radioIn, rev };
}

export function createAudio(ctx) {
  const phone = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches; const rnd = rngOf(4321); const st = { volume: 1, muted: false, ...load() };
  let ac = null, g = null, unlocked = false, voice = null, combo = null, score = null; const bank = new Bank(); const last = {}, turn = {}; let voices = []; let mods = null; let pend = []; let soon = [];
  const T = () => ac ? ac.currentTime : 0;

  // ---- the effects are made as soon as the title is up. Music, voices and combo sounds are fetched when the first flight begins: the title has to be there first
  let go; const begun = new Promise((r) => { go = r; }); if (game()) ctx.bus?.on('run:start', () => go()); else go();
  const get = (f) => f().catch((e) => { console.info('[audio] a part is not available', String(e).slice(0, 160)); return null; }); // the paths are spelled out below so the build can find them
  const boot = () => mods ||= { music: get(() => import('./music.js')).then(async (m) => { if (!m) return null; const i = new m.Instruments(); i.load({ lite: phone }); return { m, i }; }), voice: get(() => import('./voice.js')), combo: get(() => import('./combo-sfx.js')) };
  const idle = (f) => typeof requestIdleCallback === 'function' ? requestIdleCallback(f, { timeout: 1200 }) : setTimeout(f, 200);
  if (typeof OfflineAudioContext !== 'undefined') shown().then(() => idle(() => { bank.load({ lite: phone }).catch((e) => console.error('[audio]', e)).then(() => { if (phone) boot(); }); })); /* a phone makes the instruments while the title is up as well, so a flight does not have to */ begun.then(() => boot());

  function applyVolume(at = .03) { if (g) g.vol.gain.setTargetAtTime(st.muted ? 0 : st.volume * st.volume, T(), at); }
  let iced = false; const freeze = (b) => { iced = !!b; if (ac) (iced ? ac.suspend() : ac.resume()).catch(() => {}); }; // the pause menu
  function unlock() {
    if (iced) return Promise.resolve(false);
    try {
      if (!ac) {
        const AC = globalThis.AudioContext || globalThis.webkitAudioContext; if (!AC) return Promise.resolve(false); try { ac = new AC({ sampleRate: SR, latencyHint: 'interactive' }); } catch { ac = new AC(); }
        g = buildGraph(ac); audio.graph = g; g.vol.gain.value = 0; applyVolume(.25); startBeds(); begun.then(() => { boot();
        mods.music.then((r) => { if (r) { score = new r.m.Music(ac, { out: g.musicIn, rev: g.musicRev, lp: g.musicLp, inst: r.i, lite: phone }); audio.score = score; score.set(want); } }).catch((e) => console.error('[audio] music', e));
        mods.voice.then(async (m) => { if (m?.createVoice) voice = await m.createVoice(ctx, g); }).catch((e) => console.error('[audio] voice', e));
        mods.combo.then(async (m) => { if (m?.createComboSfx && !ctx.combo?.setAudio) { combo = await m.createComboSfx(ac, g.comboIn); } }).catch((e) => console.error('[audio] combo', e)); });
      }
      unlocked = true; if (ac.state !== 'running' && !document.hidden) return ac.resume().then(() => true, () => false); return Promise.resolve(true);
    } catch (e) { console.error('[audio] unlock', e); return Promise.resolve(false); }
  }
  // iOS only accepts some gestures and can interrupt the context (calls, alarms): keep trying on every tap until it runs
  if (typeof addEventListener === 'function') { for (const ev of ['pointerup', 'touchend', 'click', 'keydown']) addEventListener(ev, () => { if (!ac || (ac.state !== 'running' && !document.hidden)) unlock(); }, { passive: true }); }
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (!ac) return; if (document.hidden) ac.suspend().catch(() => {}); else if (unlocked && !iced) ac.resume().catch(() => {}); });

  // ---- continuous beds: wind by speed
  let wind = null;
  function startBeds() {
    const mk = (kind, type, f, q, pan) => { const s = ac.createBufferSource(); s.buffer = noiseBuffer(kind); s.loop = true; const b = ac.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; const v = ac.createGain(); v.gain.value = 0; const p = ac.createStereoPanner(); p.pan.value = pan; s.connect(b); b.connect(v); v.connect(p); p.connect(g.sfxIn); s.start(0, rnd() * 3); return { s, b, v, p }; };
    wind = { low: mk('pink', 'bandpass', 320, .7, 0), hi: mk('white', 'bandpass', 1500, 1.1, .2), t: 0 };
  }

  // ---- one-shots
  const slowRate = () => { const s = clamp(ctx.timeScale ?? 1, .05, 1); return s > .97 ? 1 : .46 + .54 * s; };
  function spatial(pos, ref) {
    if (!pos || !ctx.camera) return null; const e = ctx.camera.matrixWorldInverse.elements, x = e[0] * pos.x + e[4] * pos.y + e[8] * pos.z + e[12], y = e[1] * pos.x + e[5] * pos.y + e[9] * pos.z + e[13], z = e[2] * pos.x + e[6] * pos.y + e[10] * pos.z + e[14];
    const d = Math.hypot(x, y, z); return { g: (1 + Math.max(0, d - 14) / ref) ** -1.3, pan: clamp(x / (Math.abs(z) * .55 + 14), -.85, .85), cut: Math.max(1400, 19000 * Math.exp(-Math.max(0, d - 20) / 120)), wet: Math.min(.45, d / 220), d };
  }
  const ALIAS = { glass: 'glassWindow', bark: 'dogBark', horn: 'partyHorn', yay: 'crowdYay', ooh: 'crowdOoh', trombone: 'wrongCoal', crunch: 'carCrunch', puff: 'snowPuff', gulp: 'chimneyGulp', rooster: 'sunriseWarning', click: 'uiClick', hover: 'uiHover', pop: 'thud', bells: 'jingle' };
  const REF = { cheerBoom: 85, coalBoom: 85, bigBoom: 400, bigDrop: 200, carAlarm: 40, sunriseWarning: 300 };
  function sfx(name, o = {}) {
    if (!ac || ac.state === 'closed') return 0; const r = RECIPES[name] || (name === 'lock' ? RECIPES[o.naughty ? 'lockNaughty' : 'lockNice'] : name === 'wrongBuzz' ? RECIPES[rnd() < .5 ? 'wrongGift' : 'wrongCoal'] : name === 'combo' ? (comboStep(o.n || 1), null) : RECIPES[ALIAS[name]]); if (!r) return 0;
    if (r.name === 'bigBoom' && !o.now) return bigBoom(o); const t0 = T() + (o.delay || 0); if (t0 - (last[r.name] ?? -9) < r.gap) return 0; if (voices.length > 46 && !r.pri) return 0; last[r.name] = t0;
    const got = bank.count(r.name); if (!got && !r.live && game()) { bank.first(r.name); return 0; } // not made yet: building it live costs a dropped frame, and it is ready in a moment
    try {
      const n = Math.max(1, got); let v = o.v ?? (turn[r.name] = ((turn[r.name] ?? Math.floor(rnd() * n)) + 1 + (n > 2 && rnd() < .4 ? 1 : 0)) % n); const pw = o.power ?? 1; const s = spatial(o.pos, REF[r.name] || 34); const flat = r.dry || o.flat;
      const hero = r.name === 'bigBoom'; const base = (o.pitch ?? 1) * (flat || o.exact || hero ? 1 : (1 + (rnd() - .5) * .07) * (pw > 1 ? 1 - Math.min(.16, (pw - 1) * .09) : 1)); const rate = base * (flat || hero ? 1 : slowRate());
      const amp = ac.createGain(); amp.gain.value = (o.gain ?? 1) * (s ? s.g : 1) * clamp(.55 + .45 * pw, .3, 1.45); let node = amp; const bus = hero ? g.world : flat ? g.uiIn : g.sfxIn;
      if (s && s.cut < 15000) { const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = s.cut; lp.Q.value = .4; node.connect(lp); node = lp; } const pan = s ? s.pan : o.pan; if (pan) { const p = ac.createStereoPanner(); p.pan.value = pan; node.connect(p); node = p; } node.connect(bus);
      const w = r.rev * (o.wet ?? 1) + (s ? s.wet : 0); if (w > .01) { const sd = ac.createGain(); sd.gain.value = w; amp.connect(sd); sd.connect(g.rev); }
      const buf = bank.get(r.name, v); let dur = r.dur / rate;
      if (buf) { const src = ac.createBufferSource(); src.buffer = buf; src.playbackRate.value = rate; src.connect(amp); src.start(t0); const vo = { src, base: flat || hero ? 0 : base, end: t0 + dur + .1 }; voices.push(vo); src.onended = () => { vo.end = 0; amp.disconnect(); }; }
      else { const lv = ac.createGain(); lv.gain.value = db(r.lvl) * (r.live ? 3.4 : 2.2); lv.connect(amp); r.fn(new Kit(ac, lv, t0, rnd), 0, o); if (o.T) dur = o.T; setTimeout(() => { try { amp.disconnect(); } catch { /* gone */ } }, (dur + 1.5 + (o.delay || 0)) * 1000); }
      return dur;
    } catch (e) { console.error('[audio] sfx ' + name, e); return 0; }
  }
  const later = (s, f) => soon.push({ t: now() + s, f });

  // ---- ducking and silence
  const dip = (p, v, a, hold, rel) => { if (!ac) return; const t = T(); p.cancelScheduledValues(t); p.setTargetAtTime(v, t, a); p.setTargetAtTime(1, t + hold, rel); };
  function duck(amount = .5, dur = .5) { if (g) dip(g.musicDuck.gain, 1 - clamp(amount, 0, 1), .03, dur, .25); }
  let hushEnd = 0, hushFrom = -9;
  function hush(dur = .5) { if (!ac) return; const t = T(), p = g.world.gain; hushFrom = t; hushEnd = t + dur; p.cancelScheduledValues(t); p.setTargetAtTime(0, t, .012); p.setValueAtTime(0, t + dur - .01); p.linearRampToValueAtTime(1, t + dur + .004); }
  function bigBoom(o) { // the game holds its breath first (hero:shot). If nobody did, take the half second here
    const t = T(); let wait = .5; if (t < hushEnd && t - hushFrom > .3) { wait = 0; const p = g.world.gain; p.cancelScheduledValues(t); p.setValueAtTime(1, t + .003); hushEnd = t; } else hush(.5);
    sfx('bigBoom', { ...o, now: true, delay: wait }); later(wait, () => { dip(g.musicBoomDuck.gain, .5, .02, .9, .7); score?.drop?.(); }); return wait + 8;
  }

  // ---- combo: the combo module owns it; these are stand-ins until it exists
  const comboStep = (n) => { const deg = [0, 2, 3, 5, 7, 8, 10], sc = score?.scale?.() || deg, i = Math.max(0, n - 1) % 21, semi = sc[i % sc.length] + 12 * Math.floor(i / sc.length) - 12 + (score?.key || 0); sfx('bell', { pitch: 2 ** (semi / 12), exact: true, gain: .8 + Math.min(.5, n * .03) }); };

  // ---- speech
  let speech = { end: 0, pri: 0, text: '', at: -9 };
  function mumble({ who = 'santa', text = '' }) { // no voice module yet: grown-ups on the phone in a cartoon
    const f = { santa: 92, mrs: 205, elf: 320, announcer: 70 }[who] || 120, n = clamp(Math.round(text.length / 4.5), 2, 12), step = .17, t = T() + .02; const k = new Kit(ac, who === 'mrs' || who === 'elf' ? g.radioIn : g.voiceIn, t, rnd); const V = Object.values(VOWEL); const sh = []; for (let i = 0; i <= n; i++) sh.push([i * step, V[Math.floor(rnd() * V.length)]]);
    const o = k.formants(sh, 0, 6, [1.4, .9, .4], k.out, who === 'elf' ? 1.35 : who === 'mrs' ? 1.12 : .92); for (let i = 0; i < n; i++) { const p = f * (1 + (rnd() - .4) * .35) * (i === n - 1 ? .82 : 1); k.osc({ type: 'sawtooth', path: [[0, p * 1.08], [step, p * .94]], t: i * step, a: .02, h: step * .45, d: step * .5, v: .42, out: o }); } return n * step + .1;
  }
  const speak = (line) => phone ? new Promise((ok) => setTimeout(() => ok(say(line)), 20)) : say(line); // on a phone just after the frame that asked: a hit is enough work for one
  async function say(line) {
    if (!ac || !line?.text || st.muted) return 0; const who = line.who || 'santa', pri = line.pri ?? 1, t = now(); if (line.text === speech.text && t - speech.at < 1.2) return speech.p || 0; const solo = who === 'announcer';
    if (!solo) { if (speech.end > t + .15 && pri < speech.pri) return 0; if (speech.end > t + .15) voice?.stop?.(); speech = { end: t + 1, pri, text: line.text, at: t }; }
    const run = (async () => { let s = 0; const radio = (who === 'mrs' || who === 'elf') && !voice?.radio; try { if (voice) s = +(await voice.say(line)) || 0; else s = mumble(line); if (s > 0 && radio) sfx('radioIn', { gain: .8 }); } catch (e) { console.error('[audio] voice', e); } if (s > 0) { dip(g.musicVoiceDuck.gain, solo ? .55 : .42, .05, s + .05, .22); if (!solo) speech.end = now() + s; if (radio) sfx('radioOut', { delay: s + .06 }); } return s; })();
    if (!solo) speech.p = run; return run;
  }

  // ---- music control. Without instructions from the game the score follows ctx.run by itself
  const want = { intensity: .3, mode: 'title' }; let told = { t: -9 };
  function music(o = {}) { told = { t: now(), ...o }; if (o.mode) want.mode = o.mode; if (o.intensity != null) want.intensity = clamp(o.intensity, 0, 1); if (o.place) score?.next?.(); score?.set(want); }

  // ---- bus wiring
  const on = (n, f) => ctx.bus?.on(n, (p) => { if (ac) try { f(p || {}); } catch (e) { console.error('[audio] ' + n, e); } }); let lastLock = null, nextAlarm = 0, sunArmed = true;
  const life = (pos, near) => { const t = now(); if (t > nextAlarm && rnd() < .3 * near) { nextAlarm = t + 9; later(.35 + rnd() * .5, () => sfx('carAlarm', { pos })); } if (rnd() < .28 * near) later(.5 + rnd() * .9, () => sfx('dogBark', { pos })); };
  const cheer = (pos, power) => { sfx('cheerBoom', { pos, power }); dip(g.musicBoomDuck.gain, .62, .012, .16, .3); score?.hit?.(); life(pos, 1); };
  const wreck = (pos, power) => { sfx('coalBoom', { pos, power }); dip(g.musicBoomDuck.gain, .5, .012, .22, .36); if (rnd() < .7) sfx('glassWindow', { pos, delay: .05 + rnd() * .1 }); life(pos, 1); };
  let bigUntil = -9, startT = -9; const crash = (kind, p, strength) => { if (now() < bigUntil) { sfx(kind === 'coal' ? 'coalBoom' : 'cheerBoom', { pos: p, gain: .4 }); return; } if (kind === 'coal') wreck(p, strength); else cheer(p, strength); };
  on('toss', ({ kind, to, T: F = .7 }) => { if (kind === 'big') return; const pan = to && ctx.camera ? (spatial(to, 60)?.pan || 0) * .6 : 0; sfx(kind === 'coal' ? 'tossCoal' : 'tossGift', { pan }); if (F > .42) sfx('whistle', { pan, T: F / slowRate(), delay: .03, gain: kind === 'coal' ? .8 : .55 }); });
  // houseBase.js: cheer = gulp, inhale (.13 s), BOOM with a shock (.31 s). wreck = thud with a small shock, a creak (.3 s), then the real one (.5 s)
  on('hit', ({ verdict, pos, power = 1, kind }) => { if (!pos || kind === 'big') return; if (verdict === 'wreck' && ctx.route?.place?.coalIsJoy) verdict = 'cheer'; /* they wanted the coal */ const p = { x: pos.x, y: pos.y, z: pos.z }, ts = clamp(ctx.timeScale || 1, .2, 1); if (verdict === 'cheer') { sfx('chimneyGulp', { pos: p, gain: 1.6 }); sfx('inhale', { pos: p, gain: 1.5, delay: .11 / ts }); } else if (verdict === 'wrongGift') { sfx('chimneyGulp', { pos: p, gain: 1.6 }); sfx('wrongGift', { flat: true, delay: .22 }); } else { sfx('thud', { pos: p, gain: 1.7, pitch: .8 }); sfx('creak', { pos: p, gain: 1.7, delay: .3 / ts }); if (verdict === 'wrongCoal') sfx('wrongCoal', { flat: true, delay: 1.15 }); } pend.push({ t: now() + .8 / ts, kind: verdict === 'cheer' ? 'cheer' : verdict === 'wrongGift' ? null : 'coal', pos: p, power }); });
  on('shock', ({ pos, strength = 1, kind, house }) => { if (!pos || kind === 'big') return; const p = { x: pos.x, y: pos.y, z: pos.z }; if (house && strength < .9) return; if (!house && strength < 1) { sfx(kind === 'coal' ? 'coalBoom' : 'cheerBoom', { pos: p, power: .4, gain: strength * .7, pitch: 1.12 }); return; } const same = pend.find((q) => Math.hypot(q.pos.x - p.x, q.pos.z - p.z) < 14); if (same) { if (same.done === kind) return; same.kind = null; same.done = kind; } crash(kind, p, strength); });
  on('splat', ({ pos, what = 'yard', kind }) => { const p = pos && { x: pos.x, y: pos.y, z: pos.z }, coal = kind === 'coal'; if (what === 'car') { sfx('carCrunch', { pos: p, gain: 1.4 }); sfx('carAlarm', { pos: p, delay: .5, gain: 1.3 }); } else if (what === 'tree') { sfx('treeShake', { pos: p, gain: 1.4 }); sfx('snowPuff', { pos: p, delay: .1 }); } else if (what === 'snowman') { sfx('snowPuff', { pos: p, gain: 1.6 }); sfx('boing', { pos: p, delay: .06, gain: 1.4 }); } else if (what === 'street' || what === 'roof') { sfx('thud', { pos: p, gain: 1.5 }); if (!coal) sfx('boing', { pos: p, delay: .05 }); } else { sfx('snowPuff', { pos: p, gain: 1.5 }); if (rnd() < .3) sfx('boing', { pos: p, delay: .07, gain: .8 }); } });
  on('lock', ({ house }) => { if (house && house !== lastLock && ctx.run?.active !== false) sfx(house.info?.naughty ? 'lockNaughty' : 'lockNice'); lastLock = house || null; });
  const uiCombo = () => !!(ctx.combo?.sfx || ctx.hud?.combo?.sfx); // the combo UI fires these itself, in step with its letters, once setAudio() gave it a context
  on('combo', ({ n = 1 }) => { if (uiCombo()) return; if (combo?.hit) combo.hit(n); else comboStep(n); }); on('medal', (p) => { dip(g.musicBoomDuck.gain, .6, .02, .35, .4); if (!uiCombo()) combo?.medal?.(p.tier ?? 1); if (voice) dip(g.musicVoiceDuck.gain, .5, .05, 1.1, .25); }); on('combo:lost', ({ n = 0 }) => { if (uiCombo()) return; if (combo?.lost) combo.lost(n); else if (n > 1) sfx('comboLost'); });
  on('spirit:full', () => sfx('spiritFull')); on('big:start', () => { want.mode = 'big'; score?.set(want); sfx('bigDrop', { exact: true }); }); on('hero:shot', ({ on: b, why, dur = 2.5 }) => { if (!b) return; if (why === 'big') hush(1.3); else { sfx('whoosh', { gain: 2, exact: true, pitch: .8 }); [.08, .34, .72].forEach((d, i) => later(d, () => sfx('cheerBoom', { gain: .75 - i * .12, pan: [-.4, .45, 0][i] }))); if (dur > 1) later(.5, () => sfx('crowdYay', { gain: 1.2 })); } }); on('big:boom', ({ pos }) => { bigUntil = now() + 4; sfx('bigBoom', { pos: null, power: 1 }); later(1.4, () => { sfx('carAlarm', { gain: .7 }); sfx('dogBark', { gain: .6, delay: .7 }); }); if (pos) nextAlarm = now() + 12; }); on('big:end', () => { if (want.mode === 'big') { want.mode = 'run'; score?.set(want); } });
  on('list:flip', () => sfx('flip', { delay: .1 })); on('place', () => { if (now() - startT < 4) return; sfx('whoosh', { gain: 1.3 }); score?.next?.(); }); on('say', (l) => { say(l); });
  on('run:start', () => { sunArmed = true; startT = now(); pend = []; want.mode = 'run'; score?.set(want); sfx('whoosh', { gain: 1.4 }); sfx('jingle', { delay: .1, gain: 1.4 }); }); on('run:end', () => { want.mode = 'end'; score?.set(want); });

  // ---- per frame
  let bellT = 0, bellI = 0, slowAmt = -1, frame = 0, lowOn = false;
  function update(dt = .016) {
    if (!ac) return; const t = T(), n = now(), run = ctx.run || {}, ts = clamp(ctx.timeScale ?? 1, .05, 1); frame++;
    if (pend.length) { for (const p of pend) if (p.kind && n > p.t) { const k = p.kind; p.kind = null; p.done = k; crash(k, p.pos, p.power); } if (pend[0].t < n - 1.5) pend.shift(); }
    if (soon.length) soon = soon.filter((s) => { if (n < s.t) return true; try { s.f(); } catch (e) { console.error('[audio]', e); } return false; });
    const sr = slowRate(); if (Math.abs(sr - slowAmt) > .004) { slowAmt = sr; for (const v of voices) if (v.end && v.base) v.src.playbackRate.setTargetAtTime(v.base * sr, t, .04); g.sfxLp.frequency.setTargetAtTime(sr > .97 ? 20000 : 1500 + 9000 * (sr - .46) / .54, t, .08); } if (score) score.slow(sr > .97 || score.dropped || want.mode === 'big' ? 0 : clamp(Math.round((1 - ts) * 12.5) / 10, 0, 1)); // THE BIG ONE keeps its orchestra wide open
    if (frame % 20 === 0 && voices.length) voices = voices.filter((v) => v.end > t);
    const sp = clamp(((run.speed || 0) - 14) / 52, 0, 1), act = run.active ? 1 : 0;
    if (wind && frame % 4 === 0) { const gust = .75 + .25 * Math.sin(n * .9) * Math.sin(n * .37 + 1), a = act * (.25 + .75 * sp) * gust * (.35 + .65 * ts); wind.low.v.gain.setTargetAtTime(.1 * a, t, .15); wind.low.b.frequency.setTargetAtTime((240 + 520 * sp) * (.6 + .4 * ts), t, .2); wind.hi.v.gain.setTargetAtTime(.034 * a * sp, t, .15); wind.hi.b.frequency.setTargetAtTime((900 + 2300 * sp) * (.6 + .4 * ts), t, .2); const b = clamp(-(run.sleigh?.bank || 0), -.7, .7); wind.low.p.pan.setTargetAtTime(b * .6, t, .1); wind.hi.p.pan.setTargetAtTime(clamp(.15 + b, -1, 1), t, .1); }
    if (act) { // harness bells gallop in triplets, locked to the score when it plays
      const beat = (score?.beat || .47) / Math.max(.3, ts); if (bellT < t) { bellT = score?.nextBeat?.(t) || t + .02; bellI = 0; } while (bellT < t + .12) { const acc = bellI % 3 === 0; sfx('jingle', { delay: Math.max(0, bellT - t) + rnd() * .008, gain: (acc ? .34 : .17) * (.55 + .6 * sp), pan: (rnd() - .5) * .5, pitch: .94 + rnd() * .1, wet: .3 }); bellT += beat / 3; bellI++; }
      if (run.timeLeft != null) { if (sunArmed && run.timeLeft < 8 && run.timeLeft > 0) { sunArmed = false; sfx('sunriseWarning'); } else if (!sunArmed && run.timeLeft > 15) sunArmed = true; }
    }
    if (frame % 45 === 1 && ac.currentTime > .8 && ctx.combo?.setAudio && !ctx.combo.sfx) /* not in the frame of the first tap */ ctx.combo.setAudio(ac, g.comboIn);
    if (combo?.low && !uiCombo()) { const low = !!(act && run.combo > 1 && run.comboT > 0 && run.comboT < .3); if (low !== lowOn) combo.low(lowOn = low); }
    if (score) { if (n - told.t > .6 && act && want.mode === 'run') want.intensity = clamp(.2 + .5 * sp + .035 * Math.min(12, run.combo || 0), 0, 1); score.speed = act ? clamp(((run.speed || 22) - 22) / 32, 0, 1) : 0; score.set(want); score.pump(); }
  }
  // keep the score alive if the game loop stalls for a moment
  setInterval(() => { if (ac && ac.state === 'running') score?.pump?.(); }, 90);

  const audio = { graph: null, score: null, bank, unlock, freeze, sfx, music, say: speak, duck, update, hush, mute(b = !st.muted) { st.muted = !!b; save(st); applyVolume(); if (b) voice?.stop?.(); return st.muted; }, setVolume(v) { st.volume = clamp(v, 0, 1); save(st); applyVolume(); }, get muted() { return st.muted; }, get volume() { return st.volume; }, get ready() { return bank.ready; }, names: Object.keys(RECIPES) };
  return audio;
}

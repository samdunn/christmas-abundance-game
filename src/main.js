import { curveCamera, toScreen } from './core/bend.js';
import { createAim } from './game/aim.js';
import * as THREE from 'three';
import { makeCtx } from './core/ctx.js';
import { createInput } from './core/input.js';
import { envSize } from './core/env.js';
import { createFlight } from './game/sleigh.js';
import { createChase } from './game/camera.js';
import { createRun } from './game/run.js';
import { createGarage } from './game/garage.js';
import { santaId, santaOf } from './hero/santas.js';
import { createToss } from './game/toss.js';
import { createExtras } from './game/extras.js';
import { createRoute } from './world/route.js';
import { stubHouses } from './world/stub-houses.js';
import { GAME } from './core/name.js';
import { createSettings } from './core/settings.js';
import { updateWindow } from './fx/window.js';
import { createPause } from './ui/pause.js';
import { createGuard, guess, sorry } from './core/guard.js';
import { createPace } from './core/pace.js';
import { warm, createWarmer } from './core/warm.js';
import { startBakery } from './core/bakery.js';
document.title = GAME.name; GAME.words.forEach((w, i) => { const e = document.querySelector('#load .w' + (i + 1)); if (e && !e.textContent) e.textContent = w; });

const Q = new URLSearchParams(location.search), stage = document.getElementById('stage');
const coarse = matchMedia('(pointer: coarse)').matches || Math.min(screen.width, screen.height) < 520;
const renderer = (() => { try { return new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance', stencil: false }); } catch (e) { sorry('This browser has no 3D graphics switched on.<br>Santa needs them. Please try another one.'); throw e; } })(); stage.appendChild(renderer.domElement);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.info.autoReset = false; renderer.debug.checkShaderErrors = /^(localhost|127\.)/.test(location.hostname) && !Q.has('perf'); // asking for errors makes the page wait for the driver
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x0b1536); scene.fog = new THREE.FogExp2(0x16245c, 0.0062);
const camera = new THREE.PerspectiveCamera(58, 1, 0.3, 1400);
const ctx = makeCtx({ renderer, scene, camera, seed: +(Q.get('seed') || (Date.now() % 1e6)) }); curveCamera(camera); window.game = ctx; ctx.THREE = THREE; ctx.settings = createSettings();

// how strong is this machine
const guard = createGuard({ quality: Q.has('q') ? +Q.get('q') : guess(renderer.getContext(), coarse), forced: Q.has('q') }); ctx.quality = guard.quality; envSize(ctx.quality ? 256 : 128); guard.watch(renderer.domElement); ctx.guard = guard;
let cap = Q.has('dpr') ? +Q.get('dpr') : [1.6, 1.5, 2][ctx.quality], scaleNow = 1;

const errs = {}; ctx.debug.errors = errs;
const safe = (name, fn) => { const e = errs[name]; if (e && e.n > 40) return; try { return fn(); } catch (x) { const o = errs[name] || (errs[name] = { n: 0, first: String(x.stack || x) }); if (o.n++ === 0) console.error('[' + name + ']', x); } };
const opt = async (name, imp, make) => { try { const m = await imp(); return make ? await make(m) : m; } catch (e) { console.warn('[missing ' + name + ']', String(e).slice(0, 300)); return null; } };

// slow motion: the lowest active request wins, eased in and out on real time
const slows = []; ctx.slow = (scale, dur, ease = .06) => { slows.push({ scale, t: 0, dur, ease }); };
function timeScale(rd) { let s = 1; for (let i = slows.length - 1; i >= 0; i--) { const q = slows[i]; q.t += rd; if (q.t > q.dur) { slows.splice(i, 1); continue; } const k = Math.min(1, q.t / q.ease, (q.dur - q.t) / Math.max(q.ease, .16)); s = Math.min(s, 1 + (q.scale - 1) * k); } return s; }

const input = createInput(ctx, renderer.domElement); ctx.input = input; const flight = createFlight(ctx); ctx.flight = flight; const chase = createChase(ctx); ctx.chase = chase;
let run, toss, route, title, endcard, briefing, mode = 'load', pick = 'suburbia'; ctx.name = GAME;
// a frame of air between heavy steps, so the loading screen never stops moving
const STEPS = { post: [.04, 'sky'], sky: [.13], ground: [.22, 'cheer'], cheer: [.36], coal: [.42, 'bodies'], bodies: [.52, 'props'], props: [.68, 'models'], hero: [.74, 'houses'], houses: [.82, 'route'], route: [.86], residents: [.9, 'powers'], powers: [.92], audio: [.94, 'hud'], hud: [.97], screens: [.98], street: [1], shaders: [1] }; // how far along the building work is, and what comes next (the lines are in index.html)
const breathe = () => new Promise((r) => setTimeout(r, 0)); const T0 = performance.now(), marks = []; ctx.debug.marks = marks; const mark = async (n) => { marks.push([n, Math.round(performance.now() - T0)]); window.__load?.step(STEPS[n]?.[0] ?? 0, STEPS[n]?.[1]); await breathe(); if (ctx.warmer && n !== 'shaders') { await ctx.warmer.link(scene); await breathe(); } };
const white = document.createElement('div'); white.id = 'whiteout'; white.style.cssText = 'position:fixed;inset:0;background:#eef4ff;opacity:0;pointer-events:none;transition:opacity .5s ease;z-index:60'; document.body.appendChild(white);

function resize() { const w = innerWidth, h = innerHeight; const dpr = Math.min(devicePixelRatio || 1, cap) * scaleNow; renderer.setPixelRatio(dpr); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); safe('post', () => ctx.post?.setSize?.(w, h, dpr)); }
addEventListener('resize', resize);

// the autopilot flies the title screen (and the tests): reads the house, mostly gets it right
const auto = { on: false, next: 0, skill: 1 };
function autopilot(dt) { if (mode === 'run' && ctx.route.plan.on) return; auto.next -= dt; const h = ctx.run.lock; if (h && auto.next <= 0) { const d = ctx.run.sleigh.pos.z - h.chimney.z; if (d < 72 && (mode === 'run' || !h.info.naughty)) { /* the title only shows joy */ const right = ctx.rng() < auto.skill; toss.toss((h.info.naughty !== right) ? 'gift' : 'coal'); auto.next = .32 + ctx.rng() * .3; } } }
function autoSteer() { const z = ctx.run.sleigh.pos.z; if (ctx.route.plan.on) { let n = 0, s = 0; for (const h of ctx.route.houses) { const d = z - h.chimney.z; if (!h.mark || h.served || h.pending || d < 18 || d > 72) continue; const w = (h.row ? .7 : 1) * (Math.sign(h.chimney.x) === Math.sign(ctx.run.sleigh.pos.x) ? 1.35 : 1); n += w; s += h.chimney.x * w; } return n ? THREE.MathUtils.clamp(s / n * .7, -17, 17) : 0; } let best = null, bd = 1e9; for (const h of ctx.route.houses) { if (h.served || h.pending || (ctx.route.plan.on && !h.mark)) continue; const d = z - h.chimney.z; if (d > 26 && d < bd) { bd = d; best = h; } } return best ? THREE.MathUtils.clamp(best.chimney.x * .62, -19, 19) : 0; }
function setAuto(on, skill = 1) { auto.on = on; auto.skill = skill; input.auto = on; flight.state.auto = on ? autoSteer : null; }

async function boot() {
  startBakery(); ctx.garage = createGarage(ctx); window.__load?.models(ctx.quality); for (const m of [santaOf(santaId(ctx)).file + `-q${ctx.quality}`, `reindeer-q${ctx.quality}`, 'residents' + ['-q0', '-q1', ''][ctx.quality]]) ctx.assets.load(new URL('../assets/' + m + '.glb', import.meta.url).href).catch(() => {}); // on their way while the code is still coming in
  resize(); for (const go of [() => import('./game/lines.js'), () => import('./fx/post.js'), () => import('./world/sky.js'), () => import('./world/ground.js'), () => import('./world/houses.js'), () => import('./fx/cheer.js'), () => import('./fx/coal.js'), () => import('./fx/bodies.js'), () => import('./world/props.js'), () => import('./hero/hero.js'), () => import('./world/residents.js'), () => import('./game/powers.js'), () => import('./ui/hud.js'), () => import('./ui/title.js'), () => import('./ui/combo.js')]) go().catch(() => {});
  const L = await opt('lines', () => import('./game/lines.js')) || {}; const makePerson = L.makePerson || ((rng, n) => ({ name: 'Gary', reason: n ? 'Replies all.' : 'Waves at trains.', naughty: n }));
  ctx.fx = {}; ctx.post = await opt('post', () => import('./fx/post.js'), (m) => m.createPost(ctx)); if (!ctx.post) renderer.toneMapping = THREE.ACESFilmicToneMapping; resize(); await mark('post');
  ctx.sky = await opt('sky', () => import('./world/sky.js'), (m) => m.createSky(ctx)); if (!ctx.sky) { scene.add(new THREE.HemisphereLight(0x7f9cf0, 0x26304f, 1.2)); const d = new THREE.DirectionalLight(0xbdd2ff, 2.4); d.position.set(-20, 40, 20); scene.add(d); }
  ctx.warmer = createWarmer(ctx); ctx.warmer.linkPost(); await mark('sky');
  ctx.ground = await opt('ground', () => import('./world/ground.js'), (m) => m.createGround(ctx)); if (!ctx.ground) { const g = new THREE.Mesh(new THREE.PlaneGeometry(500, 500, 100, 100).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xb9ccf5, roughness: .95 })); g.frustumCulled = false; g.receiveShadow = true; scene.add(g); ctx.ground = { update() { g.position.set(0, 0, Math.round(ctx.run.sleigh.pos.z / 5) * 5 - 120); } }; }
  await mark('ground');
  const heroP = opt('hero', () => import('./hero/hero.js'), (m) => m.createHero(ctx));
  const housesP = opt('houses', () => import('./world/houses.js'), (m) => m.createHouses(ctx)); // built by the worker (core/bakery.js) while everything else goes on
  const cheer = await opt('cheer', () => import('./fx/cheer.js'), (m) => m.createCheer(ctx)); await mark('cheer');
  const coal = await opt('coal', () => import('./fx/coal.js'), (m) => m.createCoal(ctx)); await mark('coal');
  const bodies = await opt('bodies', () => import('./fx/bodies.js'), (m) => m.createBodies(ctx)); await mark('bodies');
  const props = await opt('props', () => import('./world/props.js'), (m) => m.createProps(ctx)); await mark('props');
  const hero = await heroP; await mark('hero'); const houses = await housesP; await mark('houses');
  const fxs = [cheer, coal, bodies].filter(Boolean); for (const f of fxs) for (const k of Object.keys(f)) if (k !== 'update' && !(k in ctx.fx)) ctx.fx[k] = typeof f[k] === 'function' ? f[k].bind(f) : f[k]; ctx.fx.parts = { cheer, coal, bodies };
  ctx.props = props; ctx.hero = hero; if (hero?.group && !hero.group.parent) scene.add(hero.group);
  if (!hero) { const m = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.6, 4.6), new THREE.MeshStandardMaterial({ color: 0xc81e24, roughness: .4 })); m.castShadow = true; scene.add(m); ctx.hero = { update() { const S = ctx.run.sleigh; m.position.copy(S.pos); m.rotation.set(S.pitch, S.yaw, S.bank); }, stub: true }; }
  route = ctx.route = await createRoute(ctx, { makePerson, suburb: houses || stubHouses }); route.behind = 46; await mark('route');
  ctx.residents = await opt('residents', () => import('./world/residents.js'), (m) => m.createResidents(ctx)); await mark('residents');
  run = ctx.game = createRun(ctx, { line: L.line, makePerson, labels: L.COMBO_LABELS, words: L.HIT_WORDS, chase, slow: ctx.slow }); ctx.aim = createAim(ctx); toss = ctx.toss = createToss(ctx, run); ctx.extras = createExtras(ctx, run);
  ctx.powers = await opt('powers', () => import('./game/powers.js'), (m) => m.createPowers(ctx)); await mark('powers');
  ctx.audio = await opt('audio', () => import('./audio/audio.js'), (m) => m.createAudio(ctx)); await mark('audio'); ctx.hud = await opt('hud', () => import('./ui/hud.js'), (m) => m.createHud(ctx)); ctx.combo = await opt('combo', () => import('./ui/combo.js'), (m) => m.createCombo(ctx)); await mark('hud');
  ctx.forks = Q.get('forks') !== '0'; title = await opt('title', () => import('./ui/title.js'), (m) => m.createTitle(ctx, { onStart: () => { const n = run.onward(pick); if (n) openBriefing(n); else start(); } })); ctx.bus.on('run:start', () => { if (!later) { later = true; safe('blur', () => ctx.warmer?.linkPost(true)); setTimeout(() => ctx.warmer?.drawPost(true).catch((e) => console.warn('blur', e)), 1100); setTimeout(() => loadEndcard().then(() => loadBriefing()).then((b) => b?.warm?.()), 4000); } });
  ctx.bus.on('gesture', () => safe('unlock', () => ctx.audio?.unlock?.())); ctx.bus.on('say', (l) => safe('say', () => ctx.audio?.say?.(l)));
  ctx.bus.on('run:end', ({ summary }) => { mode = 'end'; setAuto(true, 1); safe('hud', () => ctx.hud?.show?.(false)); safe('combo', () => ctx.combo?.show?.(false)); const won = ctx.garage.fresh.splice(0); /* a new sleigh, a new Santa: handed over before the report */ loadEndcard().then(async () => { for (const w of won) if (mode === 'end') await ctx.openGarage({ kind: w.kind, prize: w.id }).catch((e) => console.error('garage', e)); if (mode === 'end') safe('endcard', () => endcard?.show?.(summary)); }); });
  ctx.bus.on('key', ({ code }) => { if (code === 'KeyP' || code === 'Escape') { if (mode === 'run') hold(!ctx.paused); else if (mode === 'end' && code === 'Escape') toTitle(); } if (mode === 'title' && (code === 'Space' || code === 'Enter') && !title) start(); });
  if (!title) renderer.domElement.addEventListener('pointerdown', () => { if (mode !== 'run') start(); });
  await mark('screens'); if (Q.has('place')) { pick = Q.get('place'); await addPlaces(); await route.load(pick).catch((e) => console.error('place', e)); } route.reset(+(Q.get('seed') || (Math.random() * 1e6 | 0) + 1), pick); await mark('street'); toTitle();
  try { ctx.hero?.update?.(1 / 60); chase.update(1 / 60, 1 / 60); await Promise.all([warm(ctx, { onProgress: (k) => window.__load?.warm(k) }), ctx.hud?.rehearse?.(ctx.quality ? 5 : 3), ctx.combo?.rehearse?.()]); } catch (e) { console.warn('warm', e); } await mark('shaders'); last = performance.now();
  if (Q.has('auto') || Q.has('play')) { start(); if (Q.has('auto')) setAuto(true, +(Q.get('skill') || 1)); }
  const skip = +(Q.get('t') || 0); if (skip) { for (let i = 0; i < skip * 60; i++) step(1 / 60); } frozen = Q.has('freeze');
  if (!Q.has('place')) ctx.calm().then(() => route.finale.load(route.places[0], 10)); // the other stops build theirs behind the white snow
  window.__ready = true; requestAnimationFrame(loop); requestAnimationFrame(() => requestAnimationFrame(() => window.__load?.done()));
}
const idle = (fn) => (window.requestIdleCallback ? requestIdleCallback(fn, { timeout: 6000 }) : setTimeout(fn, 2500));
// the other neighbourhoods: their code comes after the first flight has begun, and a place is only built when it is picked
let placesP = null; const addPlaces = () => placesP ||= opt('places', () => import('./world/places/index.js')).then((P) => { for (const p of P?.PLACES || []) if (!route.places.some((q) => q.id === p.id)) route.places.push(p); });
// for work that can wait: goes on only while nobody is flying, in a quiet moment of the page
ctx.calm = () => new Promise((r) => { const go = () => (mode === 'title' || mode === 'end') && !document.hidden && window.__shown ? (window.requestIdleCallback ? requestIdleCallback(() => r(), { timeout: 1500 }) : setTimeout(r, 60)) : setTimeout(go, 500); go(); });
let later = false, endP = null; const loadEndcard = () => endP ||= opt('endcard', () => import('./ui/endcard.js'), (m) => m.createEndcard(ctx, { onAgain: () => start() })).then((e) => (endcard = e));
let briefP = null; const loadBriefing = () => briefP ||= addPlaces().then(() => opt('briefing', () => import('./ui/briefing.js'), (m) => m.createBriefing(ctx, { onPick: deliver, onBack: () => { briefing?.hide?.(); toTitle(); } }))).then((b) => (ctx.globe = briefing = b));
// pause: the world stands still, the menu lies on top of the last picture
Object.defineProperty(ctx, 'mode', { get: () => mode, configurable: true }); let halted = false; const pauseMenu = createPause(ctx, { onResume: () => hold(false), onRestart: () => { hold(false, true); mode = 'title'; start(); }, onPlaces: () => { hold(false, true); openBriefing('pause'); }, onQuit: () => { hold(false, true); toTitle(); } });
function hold(b, quiet) { if (b === !!ctx.paused || (b && (mode !== 'run' || ctx.run.over))) return; ctx.paused = b; halted = false; if (b) { pauseMenu.show(); ctx.audio?.freeze?.(true); } else { pauseMenu.hide(); ctx.audio?.freeze?.(false); input.takeDrag(); if (!quiet) ctx.slow(.12, 1.5, .45); } }
ctx.hold = hold; ctx.away = () => { if (!auto.on && !Q.has('play')) hold(true); }; addEventListener('resize', () => { halted = false; });
let garageP = null; ctx.openGarage = (o) => (garageP ||= import('./ui/garage.js').then((m) => m.createGarageScreen(ctx))).then((g) => g.open(o));
async function openBriefing(from) { if (mode === 'brief') { if (from) briefing?.show?.(from); return; } const b = await loadBriefing(); if (!b) return start(); ctx.run.active = false; route.rest(); mode = 'brief'; safe('title', () => title?.hide?.()); safe('endcard', () => endcard?.hide?.()); safe('hud', () => ctx.hud?.show?.(false)); safe('combo', () => ctx.combo?.show?.(false)); b.show(from); }
ctx.openBriefing = openBriefing; ctx.deliver = deliver;
// the globe has gone white: build the place behind the snow, then let it clear
async function deliver(id) { white.style.transition = 'none'; white.style.opacity = 1; try { await addPlaces(); await route.load(id); pick = id; } catch (e) { console.error('place', e); } briefing?.hide?.(); await breathe(); ctx.run.sleigh.pos.x = 0; route.reset((Math.random() * 1e6 | 0) + 1, pick); await breathe(); try { chase.reset(); step(1 / 60); await warm(ctx); route.forget(); } catch (e) { console.warn(e); } mode = 'white'; start(); requestAnimationFrame(() => requestAnimationFrame(() => { white.style.transition = 'opacity .7s ease'; white.style.opacity = 0; })); }
function toTitle() { mode = 'title'; route.rest(); setAuto(true, 1); safe('endcard', () => endcard?.hide?.()); ctx.run.active = false; ctx.run.over = false; safe('hud', () => ctx.hud?.show?.(false)); safe('combo', () => ctx.combo?.show?.(false)); safe('title', () => title?.show?.()); }
function start() { if (mode === 'run') return; mode = 'run'; ctx.paused = false; safe('title', () => title?.hide?.()); safe('endcard', () => endcard?.hide?.()); setAuto(false); input.takeDrag(); chase.endHero(); slows.length = 0; ctx.run.summary = null; ctx.run.ended = false; ctx.run.over = false; route.behind = 46; if (route.place?.id !== pick) route.reset((Math.random() * 1e6 | 0) + 1, pick); safe('hud', () => ctx.hud?.show?.(true)); safe('combo', () => ctx.combo?.show?.(true)); safe('unlock', () => ctx.audio?.unlock?.()); run.start(); }
ctx.start = start; ctx.toTitle = toTitle; ctx.setAuto = setAuto;

let last = 0, frozen = false, acc = 0, slowFrames = 0, fastFrames = 0; const ft = { avg: 16, cpu: 0 }; ctx.debug.ft = ft; const pace = ctx.debug.pace = createPace(coarse || Q.has('pace')); let odd = false; /* phones and tablets: 60 pictures a second are enough */ ctx.debug.step = (rd) => step(rd); ctx.debug.screen = (v) => toScreen(v, camera, innerWidth, innerHeight, {}); /* tools/bench.mjs flies the game by hand: hold = true, then step() */
function step(rd) {
  const ts = timeScale(rd) * (mode === 'run' ? ctx.settings.pace * (ctx.run.slowBy || 1) : 1); ctx.timeScale = ts; const dt = rd * ts; ctx.dt = dt; ctx.realDt = rd; ctx.time += dt; ctx.realTime += rd;
  input.poll?.(); if (auto.on && (mode !== 'end')) safe('auto', () => attractToss(dt));
  safe('run', () => run.update(dt, rd)); safe('flight', () => flight.update(dt, input)); safe('route', () => route.update(dt)); safe('extras', () => ctx.extras.update(dt)); safe('aim', () => { ctx.aim.update(rd); if (auto.on && mode === 'run' && ctx.route.plan.on) ctx.aim.auto(rd, auto.skill, (k) => toss.toss(k)); }); safe('toss', () => toss.update(dt, input)); safe('powers', () => ctx.powers?.update?.(dt));
  safe('hero', () => ctx.hero?.update?.(dt)); safe('camera', () => chase.update(dt, rd)); safe('window', () => updateWindow(ctx, rd)); safe('sky', () => ctx.sky?.update?.(dt, ctx)); safe('ground', () => ctx.ground?.update?.(dt)); safe('props', () => ctx.props?.update?.(dt)); safe('residents', () => ctx.residents?.update?.(dt));
  for (const k in ctx.fx.parts) safe('fx.' + k, () => ctx.fx.parts[k]?.update?.(dt)); odd = !odd; if (!ctx.shed) safe('audio', () => ctx.audio?.update?.(dt)); else if (odd) safe('audio', () => ctx.audio?.update?.(dt * 2)); safe('hud', () => ctx.hud?.update?.(dt)); safe('combo', () => ctx.combo?.update?.(rd)); safe('title', () => title?.update?.(dt)); safe('endcard', () => endcard?.update?.(dt));
  safe('mood', () => ctx.post?.mood?.({ bay: Math.min(1, ctx.run.combo / 14 + (ctx.run.big ? .6 : 0)), dawn: ctx.run.dawn, slow: 1 - ts, speed: THREE.MathUtils.clamp((ctx.run.speed - 24) / 30, 0, 1) + ctx.run.sleigh.boost * .5, dof: chase.hero.on ? 1 : 0, focus: chase.hero.focus }));
}
// on the title screen deliveries happen without scoring
function attractToss(dt) { if (mode === 'run') return autopilot(dt); ctx.run.active = true; try { autopilot(dt); } finally { ctx.run.active = false; } }
function loop(now) {
  requestAnimationFrame(loop); if (!pace.due(now)) return; const raw = (now - last) / 1000; last = now; if (document.hidden || ctx.debug.hold) return; const rd = Math.min(.05, Math.max(0, raw)); const c0 = performance.now(); if (mode === 'brief' && briefing?.active) { safe('briefing', () => { briefing.update?.(rd); renderer.info.reset(); briefing.render?.(renderer, rd); }); safe('audio', () => ctx.audio?.update?.(rd)); return; } if (ctx.paused) { if (halted) return; halted = true; ctx.post?.still?.(); } else if (!frozen) step(rd);
  renderer.info.reset(); const ok = ctx.post && !(errs.render?.n > 3) ? safe('render', () => { ctx.post.render(rd); return true; }) : false; if (!ok) { renderer.setRenderTarget(null); renderer.render(scene, camera); } safe('after', () => endcard?.afterRender?.());
  ft.last = performance.now() - c0; ft.cpu += (ft.last - ft.cpu) * .1; if (raw < .2) ft.avg += (raw * 1000 - ft.avg) * .06;
  if (!frozen && !Q.has('dpr')) guard.frame(raw, ctx); // resolution itself is steered in post.js
}
boot().catch((e) => { console.error('boot', e); window.__ready = true; window.__load?.lost(e); });

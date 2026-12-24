// The war room: one big snow globe on Santa's desk. Shake it and another neighborhood is standing inside.
// createBriefing(ctx, {onPick, onBack}) -> { active, show(from), hide(), update(realDt), render(renderer, realDt), warm() }
// While active the lead draws nothing else. Two scenes: the room (desk, base, glass) and the inside of the ball (town, flakes), which the glass samples through a lens.
import * as THREE from 'three';
import { GAME } from '../core/name.js';
import { ORDER, SECRET, dossierFor, LOCKED, STRETCH, NAG, status } from './briefing/data.js';
import * as paint from './briefing/paint.js';
import { Clay, paintMaterial, paintUniforms } from './briefing/clay.js';
import { TOWNS, buildTown, FLOOR } from './briefing/towns.js';
import { FAR } from '../game/run.js';
import { CY, baseGeometry, plateGeometry, glassMaterial, skyMaterial, glowMaterial, createFlakes, createBody } from './briefing/globe.js';
import { roomProps, clothMesh } from './briefing/room.js';
import { createPipe } from './briefing/pipe.js';

const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t, ease = (t) => { t = clamp(t); return t * t * (3 - 2 * t); };
const el = (tag, cls, parent, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; if (parent) parent.appendChild(e); return e; };
const css = (e, o) => Object.assign(e.style, o);

export async function createBriefing(ctx, { onPick, onBack } = {}) {
  if (!document.querySelector('link[data-briefing]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.dataset.briefing = 1; l.href = new URL('./briefing.css', import.meta.url).href; document.head.appendChild(l); }
  const ART = new URL('../../assets/ui/', import.meta.url).href, still = matchMedia('(prefers-reduced-motion: reduce)').matches; const emit = (name) => ctx.bus?.emit('ui', { name });
  let G = null, active = false, idx = 0, list = [], recs = {}, shown = null; const vis = { id: null }; let t = 0, storm = 0, stormTo = 0, hold = 0, swapTo = null, intro = 9, dive = -1, picked = null, shakes = 0, lampOn = 0, dropY = 0, plateA = 0, plateV = 0, plateTo = null, jolt = 0, W = 1, H = 1, view = null, white = 0, lastDir = 1, tease = 0;

  // ---------------------------------------------------------------- places
  const read = () => { try { recs = JSON.parse(localStorage.getItem(GAME.slug + ':places') || '{}') || {}; } catch { recs = {}; } };
  const done = (id) => (recs[id]?.cheered || 0) > 0; const KEY = GAME.slug + ':secret'; let asked = 0, bribed = false; const opened = () => { if (!bribed) try { bribed = localStorage.getItem(KEY) === '1'; } catch { /* private window */ } return bribed; };
  function refresh() { read(); const got = new Map((ctx.route?.places || []).filter((p) => p && p.id).map((p) => [p.id, p])); const ids = [...ORDER.filter((i) => i !== SECRET), ...[...got.keys()].filter((i) => !ORDER.includes(i)), SECRET]; const rest = [...got.keys()].filter((i) => i !== SECRET);
    list = ids.map((id) => { const p = got.get(id); const locked = id === SECRET && !(p && (opened() || (rest.length && rest.every((q) => FAR.includes(q) || done(q))))); return { id, p, state: locked ? 'locked' : p ? 'open' : 'stretch', rec: recs[id] || null }; }); }
  const cur = () => list[idx]; const label = (e) => e.state === 'locked' ? 'CLASSIFIED' : e.state === 'stretch' ? 'SANTA IS STRETCHING' : dossierFor(e.id, e.p).name.toUpperCase();

  // ---------------------------------------------------------------- 3D, built on first use
  function* make() {
    const q = ctx.quality ?? 1; const U = { ...paintUniforms(), uPx: { value: 1 } }; const tx = (c, srgb = true, rep = false) => { const x = new THREE.CanvasTexture(c); if (srgb) x.colorSpace = THREE.SRGBColorSpace; if (rep) x.wrapS = x.wrapT = THREE.RepeatWrapping; x.anisotropy = q ? 4 : 2; return x; };
    const roomT = tx(paint.roomCanvas()); roomT.wrapS = THREE.RepeatWrapping; U.tRoom.value = roomT; yield; const stormT = tx(paint.stormCanvas(256), false, true); yield;
    const room = new THREE.Scene(), inner = new THREE.Scene(), cam = new THREE.PerspectiveCamera(30, 1, .1, 60), body = new THREE.Group(); body.rotation.order = 'YXZ'; room.add(body);
    const set = roomProps(U, q, tx); for (const m of set.meshes) room.add(m); yield;
    const base = new THREE.Mesh(baseGeometry(q).build(), paintMaterial(U, { key: 'base' })); body.add(base); yield;
    const plate = new THREE.Mesh(plateGeometry(), paintMaterial(U, { map: tx(paint.plateCanvas(' ')), key: 'plate' })); const pv = new THREE.Group(); pv.position.set(0, .29, .955); pv.add(plate); body.add(pv);
    const rosette = new THREE.Mesh(new THREE.PlaneGeometry(.34, .51), new THREE.ShaderMaterial({ transparent: true, side: THREE.DoubleSide, uniforms: { ...U, tMap: { value: tx(paint.rosetteCanvas()) } }, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying vec2 vUv; uniform sampler2D tMap; void main(){ vec4 c = texture2D(tMap, vUv); gl_FragColor = vec4(c.rgb*1.25, c.a); }' })); const rv = new THREE.Group(); rv.position.set(.62, .5, .74); rv.rotation.y = .62; rosette.position.y = -.12; rv.add(rosette); rv.visible = false; rv.renderOrder = 3; body.add(rv); yield;
    const sky = new THREE.Mesh(new THREE.SphereGeometry(.985, 28, 18), skyMaterial({ uTime: U.uTime, tStorm: { value: stormT } })); sky.renderOrder = -1; const root = new THREE.Group(); root.matrixAutoUpdate = false; inner.add(root); root.add(sky);
    const TU = { ...paintUniforms(), uTime: U.uTime, tRoom: U.tRoom, uLampP: { value: new THREE.Vector3() } }; const townM = paintMaterial(TU, { side: THREE.DoubleSide, key: 'town' }), glowM = glowMaterial({ uPx: U.uPx, uTime: U.uTime });
    const flakes = createFlakes({ uPx: U.uPx, uTime: U.uTime }, [420, 900, 1500][q] ?? 900); const ball = new THREE.Group(); ball.add(flakes.mesh); inner.add(ball); yield;
    const g = { q, U, TU, tx, room, inner, cam, body, root, ball, plate, pv, rv, sky, flakes, set, towns: new Map(), townM, glowM, glass: null, cloth: null, pipe: null, bodyS: createBody((n, v) => { if (n === 'thud' && v > .8) { emit('click'); jolt = Math.max(jolt, Math.min(.5, v * .12)); } }) };
    g.gu = { tRoom: U.tRoom, tIn: { value: null }, tStorm: { value: stormT }, uVP: { value: new THREE.Matrix4() }, uC: { value: new THREE.Vector3() }, uTime: U.uTime, uStorm: { value: 0 }, uSwirl: { value: 0 }, uShear: { value: 0 }, uGlass: { value: 1 }, uMag: { value: 1 }, uFlow: { value: 0 }, uLampOn: U.uLampOn, uGold: { value: 1 }, uStLo: { value: new THREE.Color(.2, .32, .78) }, uStHi: { value: new THREE.Color(.95, 1.02, 1.2) }, uGlowC: { value: new THREE.Color(1, .55, .2) } };
    g.glass = new THREE.Mesh(new THREE.SphereGeometry(1, q ? 72 : 48, q ? 48 : 32), glassMaterial(g.gu, q)); g.glass.renderOrder = 2; room.add(g.glass); g.pipe = createPipe(q, stormT); yield; g.cloth = clothMesh(U, q, tx); g.cloth.visible = false; body.add(g.cloth); yield;
    // the town of the place on the desk first, neighbours later
    G = g; g.town = (id) => { if (g.towns.has(id)) return g.towns.get(id); const b = TOWNS[id] ? buildTown(id) : null; let o = null; if (b) { const grp = new THREE.Group(), m = new THREE.Mesh(b.geometry, townM); grp.add(m); const n = b.glow.length, gg = new THREE.BufferGeometry(), p = new Float32Array(n * 3), c = new Float32Array(n * 4); b.glow.forEach((e, i) => { p.set(e.slice(0, 3), i * 3); c.set([e[3], e[4], e[5], e[6]], i * 4); }); gg.setAttribute('position', new THREE.BufferAttribute(p, 3)); gg.setAttribute('aC', new THREE.BufferAttribute(c, 4)); gg.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1.4); const pts = new THREE.Points(gg, glowM); pts.renderOrder = 3; grp.add(pts); grp.visible = false; root.add(grp); o = { ...b, grp }; b.geometry = null; } g.towns.set(id, o); return o; };
    return g;
  }
  let maker = null; const finish = () => { if (G) return G; maker ||= make(); while (!G) { if (maker.next().done) break; } return G; };
  async function warm() { const calm = ctx.calm || (() => new Promise((r) => setTimeout(r))); try { await calm(); maker ||= make(); while (!G) { if (maker.next().done) break; await calm(); } refresh(); for (const e of [cur() || list[0], ...list]) { if (e && e.state !== 'locked') G.town(e.id); await calm(); if (active) return; } const r = ctx.renderer; if (r?.compileAsync) { const first = [...G.towns.values()].find(Boolean); if (first) first.grp.visible = true; await r.compileAsync(G.room, G.cam); await r.compileAsync(G.inner, G.cam); if (first && !active) first.grp.visible = false; } } catch (e) { console.warn('[briefing warm]', e); } }

  // ---------------------------------------------------------------- what stands in the ball right now
  function reveal(e) {
    const g = G; for (const o of g.towns.values()) if (o) o.grp.visible = false; const show = e.state === 'open'; const T = show ? g.town(e.id) || g.town('suburbia') : null; if (T) T.grp.visible = true; vis.id = e.id; vis.state = e.state; vis.town = T; const sk = T?.sky || [0x0d1c52, 0x3a5cb8, 0x9cb8f0], u = g.sky.material.uniforms; u.uTop.value.set(sk[0]); u.uMid.value.set(sk[1]); u.uLow.value.set(sk[2]); u.uDay.value = T?.day ? 1 : 0; u.uAur.value = T?.aurora ? 1 : 0;
    const day = !!T?.day, U = g.TU; U.uLampC.value.setRGB(1, .6, .3).multiplyScalar(day ? 1.25 : .62); U.uWinC.value.setRGB(day ? .95 : .42, day ? .85 : .58, day ? .7 : 1.1).multiplyScalar(day ? .75 : .5); U.uSkyC.value.setRGB(day ? .34 : .11, day ? .42 : .15, day ? .55 : .36); U.uGndC.value.setRGB(day ? .26 : .07, day ? .2 : .06, day ? .13 : .13); U.uRimC.value.setRGB(.35, .55, 1.2).multiplyScalar(day ? .2 : .5); g.flakes.mat.uniforms.uSand.value = T?.flakes === 'sand' ? 1 : 0;
    g.cloth.visible = e.state === 'locked'; g.rv.visible = show && done(e.id);
  }
  const setPlate = (e) => { plateTo = { text: label(e), dim: e.state !== 'open' }; };
  function plateTick(dt) { // turns edge-on, swaps the engraving, swings back and rattles
    if (!G) return; if (plateTo) { plateV += 58 * dt; plateA += plateV * dt; if (plateA > Math.PI / 2) { const c = paint.plateCanvas(plateTo.text, plateTo); const old = G.plate.material.uniforms.tMap.value; G.plate.material.uniforms.tMap.value = G.tx(c); old?.dispose(); plateTo = null; plateA -= Math.PI; plateV = Math.max(plateV, 9); emit('pin'); } } else { plateV += (-190 * plateA - 11 * plateV) * dt; plateA += plateV * dt; } G.pv.rotation.x = plateA;
  }
  function go(to, dir = 1, power = 1) {
    if (dive >= 0 || !list.length) return; idx = (to + list.length) % list.length; const e = cur(); lastDir = dir; swapTo = e; stormTo = 1; hold = .16; setPlate(e); write(e, true); emit('whoosh'); if (G) { if (!still) G.bodyS.shake(dir, .92 * power); G.bodyS.E = Math.max(G.bodyS.E, 1.05); G.flakes.kick(); if (G.cloth.visible && e.state !== 'locked') G.cloth.userData.fly = 1; }
  }
  const step = (d) => go(idx + d, d);

  // ---------------------------------------------------------------- DOM
  const ui = document.getElementById('ui') || document.body; const root = el('div', 'br', ui); root.setAttribute('role', 'dialog'); root.setAttribute('aria-label', 'Pick a neighborhood'); root.tabIndex = -1;
  const radio = el('div', 'br-radio', root, `<img src="${ART}mrs-0.webp" alt="Mrs. Claus"><p></p>`), radioT = radio.querySelector('p'), radioI = radio.querySelector('img'); radioI.onerror = () => radio.classList.add('noart');
  const back = el('button', 'br-back', root, '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 4 7 12l8 8"/></svg>'); back.setAttribute('aria-label', 'Back');
  const doc = el('div', 'br-doc', root), sheet = el('div', 'br-sheet', doc); const bar = el('div', 'br-bar', root), prev = el('button', 'br-arrow', bar, '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15.5 3.5 7 12l8.5 8.5"/></svg>'), goB = el('button', 'br-go', bar, '<span>DELIVER</span>'), next = el('button', 'br-arrow', bar, '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8.500 3.500 17 12l-8.5 8.5"/></svg>'); prev.setAttribute('aria-label', 'Previous neighborhood'); next.setAttribute('aria-label', 'Next neighborhood');
  try { paint.sheetCanvas().toBlob((b) => { if (b) root.style.setProperty('--sheet', `url(${URL.createObjectURL(b)})`); }); } catch { /* plain paper */ }
  // what this stop gives away: the sleigh as a shadow until it is his. Opens the picker
  const notes = ['santa', 'sleigh'].map((kind) => { const b = el('button', 'br-prize ' + kind, root, '<img alt="" draggable="false"><span></span>'); b.addEventListener('click', () => { if (dive < 0) ctx.openGarage?.({ kind, at: cur()?.id }).then(() => { if (active) { prize(cur()); root.focus({ preventScroll: true }); } }); }); return [kind, b]; });
  function prize(e) { for (const [kind, b] of notes) { const p = e?.state === 'open' && ctx.garage?.[kind].prize(e.id), T = kind === 'santa' ? ['Santa won', 'New Santa: ', 'Finish it'] : ['Sleigh won', 'New sleigh: ']; b.hidden = !p; if (!p) continue; b.classList.toggle('won', p.won); b.firstChild.src = `${ART}../${kind}s/${p.id}.webp`; b.lastChild.textContent = p.won ? T[0] : T[2] || p.how; b.setAttribute('aria-label', p.won ? p.name + ', yours' : T[1] + p.how); } }
  const dots = el('div', 'br-dots', root); let stampC = null;
  function write(e, anim) {
    const D = e.state === 'locked' ? LOCKED : e.state === 'stretch' ? { ...STRETCH, name: dossierFor(e.id, e.p).name } : dossierFor(e.id, e.p), r = e.rec; shown = e; const old = sheet.firstChild; const p = el('div', 'br-paper'); const n = list.indexOf(e) + 1;
    const rec = e.state === 'open' ? `<div class="br-rec"><b>${r?.perfect ? 'Everyone served' : status(r)}</b>${r?.runs ? `<span>Best ${Math.round(r.best || 0).toLocaleString('en-US')}</span><span>${(r.cheered || 0).toLocaleString('en-US')} homes cheered</span>` : '<span>No complaints yet</span>'}</div>` : '';
    p.innerHTML = `<i class="br-clip"></i><div class="br-top"><div><div class="br-kick">Stop ${n} of ${list.length}</div><h2>${D.name}</h2></div><p class="br-ink">${D.santa}</p></div><p class="br-line">${D.line}</p><dl>${D.facts.map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('')}</dl>${rec}`; if (e.state === 'open' && done(e.id)) p.classList.add('cheered');
    if (old) { old.classList.add('out'); old.style.setProperty('--d', lastDir); setTimeout(() => old.remove(), anim ? 260 : 0); } p.style.setProperty('--d', lastDir); p.classList.add(anim ? 'in' : 'rest'); sheet.prepend(p); const h = p.querySelector('h2'); if (D.name.length > 9) h.classList.add('long'); fitRec(p);
    prize(e); asked = 0; radioT.textContent = D.mrs; radio.classList.remove('pop'); void radio.offsetWidth; radio.classList.add('pop'); mouth = 1.5; goB.classList.toggle('off', e.state !== 'open'); goB.firstChild.textContent = e.state === 'open' ? 'DELIVER' : e.state === 'locked' ? 'CLASSIFIED' : 'STRETCHING'; dots.innerHTML = list.map((x, i) => `<i class="${i === n - 1 ? 'on' : ''} ${x.state} ${done(x.id) ? 'done' : ''}"></i>`).join('');
  }
  let mouth = 0, mouthI = 0; function talk(dt) { if (mouth <= 0) return; mouth -= dt; const i = mouth <= 0 ? 0 : [0, 1, 2, 1][Math.floor(mouth * 9) % 4]; if (i !== mouthI) { mouthI = i; radioI.src = `${ART}mrs-${i}.webp`; } }

  // ---------------------------------------------------------------- layout: the globe gets every pixel the paper and the button leave over
  // the line at the foot has to fit whatever the player has done there: first the homes go, then the verdict gets smaller, last of all the score goes
  function fitRec(p) { const R = p?.querySelector('.br-rec'); if (!R) return; const [b, ...n] = R.children, over = () => R.scrollWidth > R.clientWidth + 1; b.style.fontSize = b.style.letterSpacing = ''; n.forEach((e) => { e.hidden = false; }); if (n[1] && over()) n[1].hidden = true; for (let z = parseFloat(getComputedStyle(b).fontSize) - 1; z >= 12 && over(); z--) { b.style.fontSize = z + 'px'; b.style.letterSpacing = 0; } if (n[0] && over()) { n[0].hidden = true; b.style.fontSize = ''; for (let z = parseFloat(getComputedStyle(b).fontSize) - 1; z >= 11 && over(); z--) b.style.fontSize = z + 'px'; } }
  function layout() {
    W = innerWidth; H = innerHeight; const wide = W / H > 1.15; root.classList.toggle('wide', wide); root.classList.toggle('low', wide && H < 560); const d = doc.getBoundingClientRect(); let x0, y0, x1, y1; const sl = parseFloat(getComputedStyle(back).left) || 0; /* where the notch lets things begin */ if (wide) { x0 = Math.max(W * .02, H < 560 ? sl - 6 : 0); x1 = Math.max(W * .42, d.left - W * .01); y0 = H * .035; y1 = H * .975; } else { x0 = W * .012; x1 = W * .988; y0 = 40; y1 = d.top - 4; }
    const pw = 2.06, ph = 2.4, ppu = Math.min((x1 - x0) / pw, (y1 - y0) / ph); view = { cx: (x0 + x1) / 2, cy: (wide ? (y0 + y1) / 2 : y1 - ph * ppu / 2) - .12 * ppu, ppu, D: 6.6, pitch: 13.5 * Math.PI / 180 }; fitRec(sheet.firstChild);
  }
  function camera() {
    const g = G, c = g.cam, v = view, tY = 1.1; let D = v.D, vh = H / v.ppu, cx = v.cx, cy = v.cy, p = v.pitch, ty = tY; const k = dive > 0 ? clamp(dive) : 0, z = k * k * k * (k * .35 + .65); if (k) { ty = lerp(tY, CY - .12, ease(k * 1.6)); cx = lerp(cx, W / 2, ease(k * 1.4)); cy = lerp(cy, H / 2, ease(k * 1.4)); D = lerp(D, 1.3, z); vh = lerp(vh, Math.max(1.05, H / W * .62), Math.pow(k, 2.1)) * 1; }
    const sway = still ? 0 : .012; const yaw = Math.sin(t * .35) * sway + (k ? 0 : 0), pit = p + Math.sin(t * .27) * sway * .5; c.position.set(Math.sin(yaw) * Math.cos(pit) * D, ty + Math.sin(pit) * D, Math.cos(yaw) * Math.cos(pit) * D); c.lookAt(0, ty, 0); const j = jolt; if (j > .001) { c.position.x += Math.sin(t * 91) * j * .03; c.position.y += Math.cos(t * 83) * j * .035; }
    c.fov = 2 * Math.atan(vh / 2 / D) * 180 / Math.PI; c.aspect = W / H; c.near = Math.max(.02, D * .03); c.far = 40; c.setViewOffset(W, H, W / 2 - cx, H / 2 - cy, W, H); c.updateProjectionMatrix(); c.updateMatrixWorld();
  }

  // ---------------------------------------------------------------- one frame of life
  function update(rd) {
    if (!active || !G) return; const dt = Math.min(.05, rd || 0), g = G, B = g.bodyS; t += dt; g.U.uTime.value = t; intro += dt; jolt *= Math.exp(-dt * 9); talk(dt);
    // opening: click, drop, wobble
    lampOn = intro < .05 ? 0 : intro < .09 ? .8 : intro < .13 ? .25 : Math.min(1, .7 + (intro - .13) * 2); g.U.uLampOn.value = lampOn;
    if (dive >= 0) { dive += dt / .9; white = ease((dive - .56) / .32); if (dive >= 1 && !picked.sent) { picked.sent = true; white = 1; try { onPick?.(picked.id); } catch (e) { console.error('[briefing pick]', e); } } if (dive > 6) { active && hide(); return; } }
    if (drag && drag.on) { B.held = true; B.tx = clamp(drag.dx / view.ppu, -.62, .62); B.ty = clamp(.07 - drag.dy / view.ppu * .8, .05, .5); }
    B.update(dt);
    // storm: rises to hide the swap, falls when the new town is standing
    const kick = clamp((B.E - .3) * 1.05) * .82; if (stormTo > 0) { storm = Math.min(1, storm + dt / .2); if (storm >= 1) { if (swapTo) { reveal(swapTo); swapTo = null; } hold -= dt; if (hold <= 0 && !B.prog && !(drag && drag.on)) stormTo = 0; } } else { const base = vis.state === 'stretch' ? .62 : 0; const to = Math.max(base, kick); storm += (to - storm) * (1 - Math.exp(-dt * (to > storm ? 7 : 1.7))); }
    g.gu.uStorm.value = vis.state === 'locked' && !swapTo ? 0 : storm; g.gu.uSwirl.value = B.swirl; g.gu.uShear.value = B.shear; g.gu.uGold.value = vis.town?.day ? 1.3 : 1;
    const drop = intro < .52 ? Math.pow(1 - clamp((intro - .06) / .3), 2) : 0; if (intro < .5 && !B.landed && intro >= .36) { B.landed = true; B.vy = -.1; B.wz = .9; B.wx = .6; B.E = Math.max(B.E, .75); jolt = .55; emit('click'); }
    g.body.position.set(B.x, B.y + drop * 3.1, B.z); g.body.rotation.set(B.rx, B.ry, B.rz); g.body.updateMatrixWorld(true); g.U.uLift.value = B.y + drop * 2; g.root.matrix.copy(g.body.matrixWorld).multiply(_t.makeTranslation(0, CY, 0)); g.root.matrixWorldNeedsUpdate = true; _c.setFromMatrixPosition(g.root.matrix); g.ball.position.copy(_c); g.glass.position.copy(_c); g.gu.uC.value.copy(_c); g.U.uBall.value.set(_c.x, _c.y, _c.z, 1); _b.set(0, .3, 0).applyMatrix4(g.body.matrixWorld); g.U.uBase.value.copy(_b); g.TU.uLampP.value.set(_c.x - 1.5, _c.y + 1.25, _c.z + 1.2);
    g.flakes.update(dt, t, B.liq, Math.max(B.E, storm * .7 * (stormTo > 0 ? 1 : .55), .012) * 1.1, B.acc, vis.town?.ground || flat); g.flakes.mesh.visible = vis.state !== 'locked' || !!swapTo;
    plateTick(Math.min(dt, .03)); const S = g.rv; S.rotation.z = -B.rz * 1.7 - B.vx * .12 + Math.sin(t * 1.3) * .015; g.cloth.userData.tick(dt, B); g.set.tick?.(t, dt);
    if (vis.state === 'locked') { tease += dt; if (tease > 3.6 && !B.prog && !still) { tease = 0; B.wz += .9; B.wy += .7; } } camera();
  }
  const flat = () => FLOOR + .02, _t = new THREE.Matrix4(), _c = new THREE.Vector3(), _b = new THREE.Vector3();
  function render(renderer) { if (!G || !active) return; const g = G; g.pipe.render(renderer, { room: g.room, inner: g.inner, cam: g.cam, gu: g.gu, W, H, px: g.U.uPx, t, white, lamp: lampOn, dive: Math.max(0, dive) }); }

  // ---------------------------------------------------------------- in and out
  function show(from) {
    finish(); refresh(); active = true; dive = -1; white = 0; picked = null; swapTo = null; stormTo = 0; intro = 0; t = t % 1000; drag = null; root.classList.remove('gone', 'press'); root.classList.add('on'); css(root, { opacity: '' });
    const want = typeof from === 'string' && list.some((e) => e.id === from) ? from : from?.id || null; let i = want ? list.findIndex((e) => e.id === want) : -1; if (i < 0) i = list.findIndex((e) => e.state === 'open' && !done(e.id)); idx = Math.max(0, i); const e = cur(); sheet.textContent = ''; lastDir = 1; write(e, false); layout(); reveal(e); storm = e.state === 'open' ? .75 : .6; const B = G.bodyS; Object.assign(B, { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, rx: 0, rz: 0, ry: 0, wx: 0, wz: 0, wy: 0, held: false, prog: null, E: .9, landed: false, twist: 0 }); G.flakes.kick();
    const c = paint.plateCanvas(label(e), { dim: e.state !== 'open' }); G.plate.material.uniforms.tMap.value?.dispose(); G.plate.material.uniforms.tMap.value = G.tx(c); plateA = 0; plateV = 0; plateTo = null; root.classList.remove('play'); void root.offsetWidth; root.classList.add('play'); emit('click'); update(0); try { root.focus({ preventScroll: true }); } catch { /* old browser */ }
    // the next towns, one per idle moment
    const rest = list.filter((x) => x.state === 'open' && !G.towns.has(x.id)); const more = () => { const x = rest.shift(); if (x && active) { G.town(x.id); setTimeout(more, 260); } }; setTimeout(more, 900);
  }
  function hide() { active = false; drag = null; root.classList.remove('on', 'play', 'press'); G?.pipe?.targets.forEach((t) => { t.twin?.dispose(); t.dispose(); }); } // about 70 MB on a phone, made again when the globe opens
  // ten times CLASSIFIED: she gives up, the cloth comes off, and it stays open on this device
  function nag(n) {
    const [says, b] = NAG[Math.min(n, NAG.length) - 1]; if (n >= NAG.length && list[idx].p) { bribed = true; asked = 0; try { localStorage.setItem(KEY, '1'); } catch { /* open for this visit */ } refresh(); go(idx, 1, 1.5); emit('stamp'); jolt = 1; }
    radioT.textContent = says; radio.classList.remove('pop'); void radio.offsetWidth; radio.classList.add('pop'); mouth = 1.5; if (b && asked) goB.firstChild.textContent = b;
  }
  function deliver() {
    const e = cur(); if (!active || dive >= 0) return; if (!e || e.state !== 'open') { emit('click'); goB.classList.remove('no'); void goB.offsetWidth; goB.classList.add('no'); const n = e?.state === 'locked' ? ++asked : 0; if (G) { G.bodyS.wz += .8 + n * .22; G.bodyS.vy = Math.max(G.bodyS.vy, .5 + n * .06); } if (n) nag(n); return; }
    if (swapTo) { reveal(swapTo); swapTo = null; } stormTo = 0; storm = Math.min(storm, .3); picked = { id: e.id }; dive = 0; G.bodyS.prog = null; G.bodyS.held = false; G.bodyS.tx = 0; drag = null; stampC ||= paint.stampCanvas(['APPROVED', 'BY ME']); stampC.className = 'br-stamp'; (sheet.firstChild || sheet).appendChild(stampC); root.classList.add('press'); setTimeout(() => { emit('stamp'); jolt = 1; }, 110); setTimeout(() => emit('whoosh'), 260); setTimeout(() => root.classList.add('gone'), 260);
  }

  // ---------------------------------------------------------------- hands
  let drag = null; const isBtn = (e) => e.target.closest?.('button');
  root.addEventListener('pointerdown', (e) => { ctx.bus?.emit('gesture', {}); if (isBtn(e) || dive >= 0) return; drag = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0, on: false, turns: 0, sx: 0, lx: e.clientX, t0: performance.now(), path: 0 }; try { root.setPointerCapture(e.pointerId); } catch { /* fine */ } });
  root.addEventListener('pointermove', (e) => { const d = drag; if (!d || e.pointerId !== d.id) return; d.dx = e.clientX - d.x; d.dy = e.clientY - d.y; if (!d.on && Math.hypot(d.dx, d.dy) > 7) { d.on = true; root.classList.add('grab'); } const m = e.clientX - d.lx; if (Math.abs(m) > 9) { const s = Math.sign(m); if (d.sx && s !== d.sx) d.turns++; d.sx = s; d.path += Math.abs(m); d.lx = e.clientX; if (d.turns >= 3 && !swapTo && stormTo === 0 && storm < .9) { d.turns = 0; d.did = true; const to = (idx + 1) % list.length; idx = to; const n = cur(); lastDir = s; swapTo = n; stormTo = 1; hold = .1; setPlate(n); write(n, true); emit('whoosh'); G.flakes.kick(); G.bodyS.spin = s; } } });
  const up = (e) => { const d = drag; if (!d || e.pointerId !== d.id) return; drag = null; root.classList.remove('grab'); if (!G) return; const B = G.bodyS; if (d.on) { B.held = false; B.tx = B.tz = B.ty = 0; const fast = Math.abs(d.dx) / Math.max(60, performance.now() - d.t0); if (!d.did && Math.abs(d.dx) > Math.abs(d.dy) * 1.1 && (Math.abs(d.dx) > 46 || fast > .45)) step(d.dx < 0 ? 1 : -1); } else { B.wz += (e.clientX < view.cx ? 1 : -1) * 1.1; B.vy = .5; B.E = Math.max(B.E, .42); emit('pin'); } };
  root.addEventListener('pointerup', up); root.addEventListener('pointercancel', up); root.addEventListener('contextmenu', (e) => e.preventDefault()); root.addEventListener('wheel', (e) => { const n = performance.now(); if (n - wheelT < 420 || Math.abs(e.deltaY) + Math.abs(e.deltaX) < 8) return; wheelT = n; step((Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) > 0 ? 1 : -1); }, { passive: true }); let wheelT = 0;
  const tap = (b, f) => b.addEventListener('click', (e) => { e.stopPropagation(); if (active) f(); }); tap(prev, () => step(-1)); tap(next, () => step(1)); tap(goB, deliver); tap(back, () => { if (dive < 0) { emit('click'); onBack?.(); } });
  addEventListener('keydown', (e) => { if (!active || e.metaKey || e.ctrlKey) return; const k = e.code, L = k === 'ArrowLeft' || k === 'KeyA', Rr = k === 'ArrowRight' || k === 'KeyD', ok = k === 'Enter' || k === 'NumpadEnter' || k === 'Space', esc = k === 'Escape' || k === 'Backspace'; if (!L && !Rr && !ok && !esc) return; const a = document.activeElement; if (ok && a && a !== goB && a.matches?.('.br button:focus-visible')) return; e.preventDefault(); e.stopPropagation(); ctx.bus?.emit('gesture', {}); if (e.repeat) return; if (L) step(-1); else if (Rr) step(1); else if (ok) deliver(); else if (dive < 0) onBack?.(); }, true);
  addEventListener('resize', () => { if (active) layout(); });
  return { get active() { return active; }, show, hide, update, render, warm, get dom() { return root; }, _dbg: () => ({ G, list, idx, storm, vis, dive }) , step, deliver };
}

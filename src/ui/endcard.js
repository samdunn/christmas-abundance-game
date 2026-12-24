// The end card: how the run went, on one official report (poster.js) made with the best frame of the flight. Then the next place, sharing, and quietly the rest.
// createEndcard(ctx, {onAgain}) -> { show(summary), hide(), capture(weight, caption, delay?), afterRender(), visible }
// The lead calls afterRender() right after post.render(): the frame is grabbed there (one drawImage, no readback) because the drawing buffer is
// not preserved. If nobody calls it, capture() draws one frame itself. Nothing is generated before the run ends.
import { GAME } from '../core/name.js';
import { IOS, NO_DOWNLOAD } from './snap.js';
import { renderPosterSoon, flatten, verdictOf, inWords, norm, shareText, ready, TEMPLATES, SIZES } from './poster.js';

const GLOBE = '<svg class="ec-globe" viewBox="0 0 32 32" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.8"><circle cx="16" cy="16" r="12.6"/><ellipse cx="16" cy="16" rx="5.4" ry="12.6"/><path d="M3.4 16h25.2M5.5 9.7h21M5.5 22.3h21"/></svg>';
const HOLD = 'Hold the picture to save it.';

export function createEndcard(ctx, { onAgain } = {}) {
  if (!document.querySelector('link[data-endcard]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.dataset.endcard = 1; l.href = new URL('./endcard.css', import.meta.url).href; document.head.appendChild(l); }
  const el = (tag, cls, parent, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html) e.innerHTML = html; if (parent) parent.appendChild(e); return e; };
  const phone = matchMedia('(pointer:coarse)').matches || (navigator.maxTouchPoints > 0 && Math.min(screen.width, screen.height) < 700); const KEEP = phone ? 2 : 4, WIDE = phone ? 720 : 1280, GAP = phone ? 2600 : 1000, BUDGET = phone ? 2.8e5 : 5e5;
  const root = el('div', 'ec', document.body); root.setAttribute('role', 'dialog'); root.setAttribute('aria-label', 'Delivery report');
  el('div', 'ec-dim', root); const box = el('div', 'ec-in', root), head = el('div', 'ec-head', box), endEl = el('div', 'ec-end', head), jokeEl = el('p', 'ec-joke', head), wordsEl = el('p', 'ec-words', head), stage = el('div', 'ec-stage', box), card = el('div', 'ec-card', stage), toastEl = el('div', 'ec-toast', stage), bar = el('div', 'ec-bar', box), fx = el('canvas', 'ec-fx', root); toastEl.setAttribute('role', 'status');
  const quiet = el('div', 'ec-quiet', bar), bAgain = el('button', 'ec-link', quiet, 'Fly it again'), bSave = el('button', 'ec-link', quiet, 'Save picture'), bMix = el('button', 'ec-link', quiet, 'Print another'), duo = el('div', 'ec-duo', bar), bAll = el('button', 'ec-btn ec-share ec-all', duo, '<span>All neighborhoods</span>'), bShare = el('button', 'ec-btn ec-share', duo, '<span>Share</span>'), bNext = el('button', 'ec-btn ec-next', bar, GLOBE + '<span></span>'), nextEl = bNext.lastElementChild;

  // ---------------------------------------------------------------- best moments
  const pool = []; let spare = [], queue = [], lastAfter = -1e9, lastAuto = -1e9; const now = () => performance.now();
  function grab(weight, caption) {
    const src = ctx.renderer?.domElement; if (!src || !src.width) return; const t = now(), near = pool.find((p) => Math.abs(p.t - t) < 900); if (near ? near.weight >= weight : pool.length >= KEEP && pool[pool.length - 1].weight >= weight) return;
    const k = Math.min(1, WIDE / src.width), w = Math.round(src.width * k), h = Math.round(src.height * k); const c = spare.pop() || document.createElement('canvas'); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    try { c.getContext('2d').drawImage(src, 0, 0, w, h); } catch { spare.push(c); return; }
    if (near) { spare.push(near.c); pool.splice(pool.indexOf(near), 1); } pool.push({ c, weight, caption: caption || '', t }); pool.sort((a, b) => b.weight - a.weight); while (pool.length > KEEP) spare.push(pool.pop().c); if (spare.length > 1) spare.length = 1;
  }
  // delay in seconds of real time; the grab happens in the next afterRender()
  function capture(weight = 1, caption = '', delay = 0) { if (shown) return; queue.push({ at: now() + delay * 1000, weight, caption }); if (now() - lastAfter > 500) setTimeout(selfGrab, delay * 1000 + 20); }
  function take() { const t = now(); let best = null; queue = queue.filter((q) => { if (q.at > t) return true; if (!best || q.weight > best.weight) best = q; return false; }); return best; }
  function afterRender() { lastAfter = now(); if (queue.length && !shown) { const q = take(); if (q) grab(q.weight, q.caption); } }
  function selfGrab() { if (now() - lastAfter < 500 || shown) return; const q = take(); if (!q) return; try { if (ctx.post?.render) ctx.post.render(0); else ctx.renderer?.render?.(ctx.scene, ctx.camera); } catch { /* grab whatever is there */ } grab(q.weight, q.caption); }
  const auto = (weight, caption, delay) => { const t = now() + delay * 1000; if (t - lastAuto < GAP || (pool.length >= KEEP && pool[pool.length - 1].weight >= weight)) return; lastAuto = t; capture(weight, caption, delay); };
  const bus = ctx.bus;
  bus?.on('run:start', () => { ready(); /* 50 KB: lettering and logo, so the card never opens in the wrong type */ spare.push(...pool.map((p) => p.c)); spare.length = Math.min(1, spare.length); pool.length = 0; queue.length = 0; lastAuto = -1e9; });
  bus?.on('hit', (e) => { const big = e.verdict === 'cheer' ? 1.6 : e.verdict === 'wreck' ? 1.5 : 1; auto(big + Math.min(3, (e.combo || 0) * .08) + (e.power || 1) * .4, e.house?.info?.name || '', .85); }); // the flash of a hit is at its whitest a third of a second in, and gone half a second later
  bus?.on('big:boom', () => { capture(9, 'THE BIG ONE', .95); capture(10, 'THE BIG ONE', 1.9); });
  bus?.on('hero:shot', (e) => { if (e?.on) capture(7, e.why || '', 1.1); });
  const heroFrame = (skip = 0) => { // best frame that is neither black nor blown out by a flash; only runs once the game has stopped
    const t = document.createElement('canvas'); t.width = 32; t.height = 18; const g = t.getContext('2d', { willReadFrequently: true });
    const seen = pool.map((p) => { g.drawImage(p.c, 0, 0, 32, 18); const d = g.getImageData(0, 0, 32, 18).data, n = d.length / 4; let sum = 0, white = 0; for (let i = 0; i < d.length; i += 4) { sum += (d[i] + d[i + 1] + d[i + 2]) / 3; if (Math.min(d[i], d[i + 1]) > 210) white++; } return { c: p.c, light: sum / n, white: white / n }; }).filter((p) => p.light > 6);
    const ok = seen.filter((p) => p.light < 172 && p.white < .5); /* a normal frame is about 125, Santa's beard up close brings a third of white */ return ok.length ? ok[skip % ok.length].c : null; // none: the painted key art
  };

  // ---------------------------------------------------------------- the reveal
  let shown = false, S = null, seed = 1, tpl = 0, skip = 0, out = null, size = 'portrait', timers = [], raf = 0, shownAt = 0, forced = null, file = null, job = 0;
  const later = (f, ms) => timers.push(setTimeout(f, ms)); const sfx = (n, o) => { try { ctx.audio?.sfx?.(n, o || {}); } catch { /* silent card */ } };
  const room = () => [stage.clientWidth - 8, stage.clientHeight - 12]; const wantSize = () => { if (forced) return forced; const [w, h] = room(); return (innerHeight <= 560 ? Math.min(w / 1080, h / 1350) * 1.27 > Math.min(w / 1200, h / 675) : w / h < 1.35) ? 'portrait' : 'landscape'; };
  const zoom = () => { const [w, h] = SIZES[size], [a, b] = room(); return Math.max(.05, Math.min(a / w, b / h, 1.35)); };
  function place() { const k = zoom(); card.style.width = Math.round(SIZES[size][0] * k) + 'px'; card.style.height = Math.round(SIZES[size][1] * k) + 'px'; }
  // painted in the background, a few milliseconds at a time: the buttons answer the whole while. A newer job or hide() drops it
  async function print(slam) {
    const id = ++job, on = () => shown && id === job; await Promise.race([ready(), new Promise((ok) => setTimeout(ok, 900))]); if (!on()) return;
    size = wantSize(); const [w, h] = SIZES[size], dpr = Math.min(2, window.devicePixelRatio || 1), hero = heroFrame(skip); let o = null;
    try { o = await renderPosterSoon({ template: tpl, size, summary: S, hero, seed, scale: phone ? 1 : Math.min(2, Math.max(1, zoom() * dpr)), deferStamp: true, budget: BUDGET }, on); } catch (e) { console.error('[endcard]', e); } if (!o || !on()) return;
    out = o; file = null; clear(); card.className = 'ec-card'; card.appendChild(out.canvas); place(); void card.offsetWidth; card.classList.add(slam ? 'slam' : 'still');
    const st = out.stamps[0]; if (st) { const p = el('div', 'ec-press', card), c = st.layer.c; c.className = 'ec-stamp'; Object.assign(c.style, { left: st.x / w * 100 + '%', top: st.y / h * 100 + '%', width: st.layer.w / w * 100 + '%', height: st.layer.h / h * 100 + '%' }); Object.assign(p.style, { transformOrigin: `${(st.x + st.layer.w / 2) / w * 100}% ${(st.y + st.layer.h / 2) / h * 100}%`, transform: `rotate(${st.rot}rad)`, mixBlendMode: st.mode === 'multiply' ? 'multiply' : 'normal' }); p.appendChild(c); later(() => { c.classList.add('hit'); later(() => { jolt(); sfx('thud', { flat: true, pitch: 1.5, gain: 1.6 }); }, 290); }, slam ? 780 : 200); }
    if (slam) later(() => { jolt(); burst(); sfx('thud', { flat: true, gain: 2, pitch: .8 }); sfx('partyHorn', { flat: true, delay: .12, gain: .7 }); }, 320);
    later(() => { if (on()) prepare(); }, 1100); // the PNG has to exist before the thumb lands on Share
  }
  const jolt = () => { stage.classList.remove('jolt'); void stage.offsetWidth; stage.classList.add('jolt'); };
  function show(summary) {
    hide(true); S = summary || {}; shown = true; shownAt = now(); queue.length = 0; const N = norm(S); seed = (Math.floor(N.score * 7.31) ^ Math.floor(N.time * 1000) ^ Math.floor(now())) >>> 0; tpl = 0; skip = 0; out = null; file = null; clear();
    const [end, joke] = verdictOf(S, seed), go = canGo(); endEl.textContent = end; jokeEl.textContent = joke; wordsEl.textContent = inWords(S); root.style.setProperty('--n', end.length); nextEl.textContent = !go ? 'Fly it again' : N.next ? `Next: ${N.next.name || N.next.id}` : 'Next neighborhood'; bNext.classList.toggle('long', nextEl.textContent.length > 12); root.classList.toggle('world', go); root.classList.add('on');
    later(() => root.classList.add('ready'), 600); // the buttons sit where the toss buttons were: they arrive once the thumbs have stopped, and work from the moment they can be seen
    later(() => print(true), 60);
  }
  function hide(quiet) { timers.forEach(clearTimeout); timers = []; cancelAnimationFrame(raf); bits.length = 0; job++; root.classList.remove('on', 'ready'); stage.classList.remove('jolt'); toastEl.classList.remove('on'); shown = false; if (!quiet) { clear(); out = null; file = null; } }

  // glitter thrown up by the landing
  const bits = []; let lastT = 0; const G = fx.getContext('2d'); const GL = ['#ffc64a', '#fff3dc', '#e3202b', '#ffc64a', '#fff3dc', '#1f6b4a'];
  function burst() { const W = fx.width = innerWidth, H = fx.height = innerHeight, b = card.getBoundingClientRect(), q = Math.min(1, W / 900) * .5 + .5; for (let i = 0; i < (phone ? 90 : 170); i++) { const e = Math.floor(Math.random() * 4), t = Math.random(); const x = e < 2 ? b.left + t * b.width : e === 2 ? b.left : b.right, y = e === 0 ? b.top : e === 1 ? b.bottom : b.top + t * b.height; const a = Math.atan2(y - b.top - b.height / 2, x - W / 2) + (Math.random() - .5) * .9, v = (260 + Math.random() * 820) * q; bits.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 260 * q, r: Math.random() * 6.3, w: (Math.random() - .5) * 16, s: (3 + Math.random() * 7) * q, c: GL[i % GL.length], f: Math.random() * 6 }); } lastT = now(); cancelAnimationFrame(raf); raf = requestAnimationFrame(tick); }
  function tick() { const t = now(), dt = Math.min(.04, (t - lastT) / 1000); lastT = t; G.setTransform(1, 0, 0, 1, 0, 0); G.clearRect(0, 0, fx.width, fx.height); const d = Math.exp(-2.1 * dt); for (let i = bits.length - 1; i >= 0; i--) { const p = bits[i]; p.vx *= d; p.vy = p.vy * d + 520 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.r += p.w * dt; p.f += dt * 9; if (p.y > fx.height + 20) { bits.splice(i, 1); continue; } const c = Math.cos(p.r), s = Math.sin(p.r), k = Math.abs(Math.cos(p.f)) * .9 + .1; G.setTransform(c, s, -s * k, c * k, p.x, p.y); G.fillStyle = p.c; G.fillRect(-p.s, -p.s * .55, p.s * 2, p.s * 1.1); } if (bits.length) raf = requestAnimationFrame(tick); }

  // ---------------------------------------------------------------- buttons
  const fileName = () => { const N = norm(S || {}); return `${GAME.slug}-${N.place.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-${N.served}-of-${N.total}.png`; };
  // The finished PNG lies on top of the painted one as a real <img>: hold it, and the phone itself offers to save or share it, also inside other apps
  let held = ''; const clear = () => { card.textContent = ''; if (held) URL.revokeObjectURL(held); held = ''; };
  function lay(f, o) {
    if (!shown || out !== o || held) return; const i = new Image(), u = held = URL.createObjectURL(f); i.className = 'ec-hold'; i.alt = `${GAME.name}. ${wordsEl.textContent}`; if (o.canvas.width > o.w * 1.1) i.style.opacity = .01; // a sharper canvas stays the one you see
    i.src = u; const put = () => { if (held === u) card.appendChild(i); }; i.decode().then(put, put);
  }
  function prepare() { if (file) return file; const o = out; if (!o) return Promise.reject(new Error('still printing')); const p = new Promise((ok, no) => flatten(o).toBlob((b) => b ? ok(new File([b], fileName(), { type: 'image/png' })) : no(new Error('no image')), 'image/png')); p.then((f) => { p.ready = f; lay(f, o); }, () => { if (file === p) file = null; }); return file = p; }
  let toastT = 0; const toast = (t, ms = 2300) => { toastEl.textContent = t; toastEl.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => toastEl.classList.remove('on'), ms); };
  const picture = () => { const p = prepare(); return p.ready || p; };
  async function download() {
    if (NO_DOWNLOAD) { prepare().catch(() => {}); return toast(HOLD, 5200); }
    try { const u = URL.createObjectURL(await picture()), a = document.createElement('a'); a.href = u; a.download = fileName(); document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 8000); toast(phone ? 'Saved. Not there? Hold the picture.' : 'Saved. Evidence secured.', phone ? 4200 : 2300); } catch (e) { console.error('[endcard save]', e); toast(held ? HOLD : 'The printer is on fire. Try again.', 4200); }
  }
  // the phone's own share sheet with the picture in it. true = it opened, also when the player closed it again
  async function sheet(extra, thanks) { try { const f = picture(), d = { files: [f instanceof File ? f : await f], ...extra }; if (!navigator.share || !navigator.canShare?.(d)) return false; await navigator.share(d); toast(thanks); return true; } catch (e) { return e?.name === 'AbortError'; } }
  // on a computer without a share sheet the picture goes to the clipboard, ready to paste into a post. The promise goes in unopened: Safari wants the write to begin inside the click
  async function copy() { if (phone || NO_DOWNLOAD || !navigator.clipboard?.write || typeof ClipboardItem === 'undefined') return false; try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': Promise.resolve(picture()) })]); toast('Picture copied. Paste it somewhere loud.', 3600); return true; } catch { return false; } }
  async function share() { if (!out) return toast('Still printing.'); if (!await sheet({ text: shareText(S), title: GAME.name }, 'Shared. No take-backs.') && !await copy()) return download(); }
  // an iPhone keeps downloads in Files, its share sheet puts the picture with the other photos
  async function save() { if (!out) return toast('Still printing.'); if (!(IOS || NO_DOWNLOAD) || !await sheet({}, 'Evidence secured.')) return download(); }
  const live = () => shown && root.classList.contains('ready'); const canGo = () => typeof ctx.openBriefing === 'function'; const again = () => { if (!live()) return; hide(); onAgain?.(); };
  // the snow globe opens with the next place already in it
  const next = () => { if (!live()) return; if (!canGo()) return again(); ctx.openBriefing(norm(S).next?.id || 'end'); };
  const all = () => { if (live() && canGo()) ctx.openBriefing('all'); };
  const reprint = () => { if (!live()) return; tpl = (tpl + 1) % TEMPLATES.length; skip++; seed = (seed * 1664525 + 1013904223) >>> 0; timers.forEach(clearTimeout); timers = []; print(true); };
  for (const [b, f] of [[bSave, save], [bShare, share], [bMix, reprint], [bAgain, again]]) b.addEventListener('click', (e) => { e.stopPropagation(); if (live()) f(); });
  // NEXT answers the finger itself, not the click made from it: this also works while the other thumb is still on the glass, and no late click falls through to the next screen
  for (const [b, f] of [[bNext, next], [bAll, all]]) {
    let id = null, done = -1e9; b.addEventListener('pointerdown', (e) => { id = e.pointerId; }); b.addEventListener('pointercancel', () => { id = null; }); b.addEventListener('touchend', (e) => { if (e.cancelable) e.preventDefault(); });
    b.addEventListener('pointerup', (e) => { if (e.pointerType === 'mouse' || e.pointerId !== id) return; id = null; const q = b.getBoundingClientRect(); if (e.clientX < q.left - 12 || e.clientX > q.right + 12 || e.clientY < q.top - 12 || e.clientY > q.bottom + 12) return; done = now(); f(); });
    b.addEventListener('click', (e) => { e.stopPropagation(); if (now() - done > 600) f(); });
  }
  for (const n of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'wheel']) root.addEventListener(n, (e) => e.stopPropagation(), { passive: true }); root.addEventListener('contextmenu', (e) => { if (!card.contains(e.target)) e.preventDefault(); e.stopPropagation(); });
  addEventListener('keydown', (e) => { if (!shown) return; if (now() - shownAt < 900) { if (/^(Space|Enter|NumpadEnter|Key[NPRS])$/.test(e.code)) { e.preventDefault(); e.stopPropagation(); } return; } const k = e.code, a = document.activeElement, go = k === 'Enter' || k === 'Space' || k === 'NumpadEnter'; if (go && a && a !== bNext && bar.contains(a) && a.matches(':focus-visible')) return; if (e.metaKey || e.ctrlKey || e.altKey) return; const f = go || k === 'KeyN' ? next : k === 'KeyR' ? again : k === 'KeyS' ? share : k === 'KeyP' || k === 'ArrowRight' ? reprint : null; if (!f) return; e.preventDefault(); e.stopPropagation(); if (!e.repeat && live()) f(); }, true);
  let rs = 0; addEventListener('resize', () => { if (!shown || !out) return; place(); clearTimeout(rs); rs = setTimeout(() => { if (shown && out && wantSize() !== size) print(false); }, 250); });

  return { show, hide: () => hide(false), capture, afterRender, update() {}, get visible() { return shown; }, get frames() { return pool; }, el: root,
    _force(o) { if (o.template != null) tpl = o.template; if (o.size) forced = o.size; if (o.seed != null) seed = o.seed; if (shown && out) print(!!o.slam); }, _add(c, weight, caption) { pool.push({ c, weight, caption, t: now() - 1e6 * (pool.length + 1) }); pool.sort((a, b) => b.weight - a.weight); }, _file: () => prepare() };
}

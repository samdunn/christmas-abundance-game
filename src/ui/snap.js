// "Save picture" of a paused moment: the 3D frame plus everything of the interface that is on screen, as one JPEG at the screen's own resolution.
// createSnap(ctx) -> { save(), share(), closed }   both resolve to 'shared' | 'copied' | 'saved' | 'failed'. closed = the last 'failed' was only the player closing the share sheet.
// How: one frame is drawn again with no time passing and read in the same task; in that task the visible HUD is also written down as plain elements with their computed styles
// (so running animations stand exactly where they were). Fonts and images are filled in afterwards, the lot goes through an SVG foreignObject. A browser that cannot draw
// that (or draws it wrong: it is checked) still gives the frame, the medals, the caption and the logo. Nothing is built or loaded before the first use.
import { GAME } from '../core/name.js';

export const UA = navigator.userAgent, IOS = /iP(hone|ad|od)/.test(UA) || (/Macintosh/.test(UA) && navigator.maxTouchPoints > 1);
// The browsers built into other apps ignore download links without a word. On an iPhone they leave "Safari" out of their name, on Android they say "wv"
export const NO_DOWNLOAD = !('download' in HTMLAnchorElement.prototype) || /; wv\)|FBA[NV]\/|Instagram|TikTok|musical_ly|Bytedance|Snapchat|Twitter|LinkedInApp|Pinterest\/|\bLine\/|MicroMessenger/i.test(UA) || (/AppleWebKit\//.test(UA) && !/Safari\//.test(UA));

const SITE = 'samdunn.org/santa', FILE = GAME.slug + '.jpg', QUALITY = .92, WHITE = '#fff3dc', SKIP = '.h-pad, .h-stick, .h-big, .h-snd, .h-pause, .h-marks .cap, .pz';
const at = (p) => new URL('../../' + p, import.meta.url).href, FONTS = [['AbundanceBrush', at('assets/ui/brush.ttf')], ['Abundance', at('assets/ui/abundance.ttf')]];
const SAFARI = /AppleWebKit\//.test(UA) && !/Chrome\/|Chromium\/|Android/.test(UA), wait = (ms) => new Promise((r) => setTimeout(r, ms)), sheet2d = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
const xml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');

/* ---------- the interface, written down as it stands ---------- */
// [property, value that needs no writing]
const BOX = [['display', ''], ['box-sizing', 'content-box'], ['float', 'none'], ['width', 'auto'], ['height', 'auto'], ['z-index', 'auto'], ['vertical-align', 'baseline'], ['overflow-x', 'visible'], ['overflow-y', 'visible'],
  ...['top', 'right', 'bottom', 'left'].flatMap((s) => [['margin-' + s, '0px'], ['padding-' + s, '0px']]), ...['top-left', 'top-right', 'bottom-right', 'bottom-left'].map((s) => [`border-${s}-radius`, '0px']),
  ['opacity', '1'], ['translate', 'none'], ['rotate', 'none'], ['scale', 'none'], ['clip-path', 'none'], ['filter', 'none'], ['mix-blend-mode', 'normal'], ['box-shadow', 'none'], ['background-color', 'rgba(0, 0, 0, 0)'], ['object-fit', 'fill'], ['object-position', '50% 50%'], ['text-decoration-line', 'none'],
  ['flex-direction', 'row'], ['flex-wrap', 'nowrap'], ['flex-grow', '0'], ['flex-shrink', '1'], ['flex-basis', 'auto'], ['align-items', 'normal'], ['align-content', 'normal'], ['align-self', 'auto'], ['justify-content', 'normal'], ['justify-items', 'normal'], ['justify-self', 'auto'], ['row-gap', 'normal'], ['column-gap', 'normal'], ['grid-template-columns', 'none'], ['grid-template-rows', 'none'], ['order', '0']];
const TEXT = ['color', 'font-family', 'font-size', 'font-weight', 'font-style', 'line-height', 'letter-spacing', 'text-align', 'text-transform', 'text-shadow', 'visibility'];
const DRAWN = [['display', 'inline'], ['visibility', 'visible'], ['opacity', '1'], ['fill', ''], ['stroke', 'none'], ['stroke-width', '1px'], ['stroke-linecap', 'butt'], ['stroke-linejoin', 'miter'], ['stroke-dasharray', 'none'], ['stroke-dashoffset', '0px'], ['fill-rule', 'nonzero'], ['fill-opacity', '1'], ['stroke-opacity', '1'], ['stop-color', 'rgb(0, 0, 0)'], ['stop-opacity', '1'], ['vector-effect', 'none'], ['mix-blend-mode', 'normal'], ['clip-path', 'none'], ['mask-image', 'none']];
function writer() {
  const need = new Map(), token = (u) => { if (!need.has(u)) need.set(u, `@@${need.size}@@`); return need.get(u); };
  const urls = (v) => v.replace(/url\((["']?)(.*?)\1\)/g, (m, q, u) => { const here = u.lastIndexOf('#'); if (here === 0 || (here > 0 && u.slice(0, here) === location.href.split('#')[0])) return `url(${u.slice(here)})`; return u.startsWith('data:') ? `url('${u}')` : `url('${token(new URL(u, location.href).href)}')`; });
  const some = (cs, list) => { let o = ''; for (const [p, d] of list) { const v = cs.getPropertyValue(p); if (v && v !== d) o += `${p}:${v.includes('url(') ? urls(v) : v};`; } return o; };
  const turned = (cs) => { const v = cs.transform; return v && v !== 'none' ? `transform:${v};transform-origin:${cs.transformOrigin};` : ''; };
  function look(cs) {
    let o = some(cs, BOX) + turned(cs); for (const p of TEXT) o += `${p}:${cs.getPropertyValue(p)};`; const ws = cs.whiteSpace; o += `white-space:${/^pre|break-spaces/.test(ws) ? ws : 'nowrap'};`; // where lines break is written down too, see flow
    if (cs.position !== 'static') o += `position:${cs.position === 'fixed' ? 'absolute' : cs.position};left:${cs.left};top:${cs.top};`;
    for (const s of ['top', 'right', 'bottom', 'left']) if (parseFloat(cs.getPropertyValue(`border-${s}-width`)) > 0) o += `border-${s}:${cs.getPropertyValue(`border-${s}-width`)} ${cs.getPropertyValue(`border-${s}-style`)} ${cs.getPropertyValue(`border-${s}-color`)};`;
    if (cs.backgroundImage !== 'none') o += `background-image:${urls(cs.backgroundImage)};background-size:${cs.backgroundSize};background-position:${cs.backgroundPosition};background-repeat:${cs.backgroundRepeat};`; return o;
  }
  // a line ended wherever the next word stands left of the end of the one before; the picture breaks at the same words, whatever its own rounding
  const step = (flow, r) => { if (!r) return ''; const cut = r.left < flow.x - Math.max(2, r.height * .2); flow.x = r.right; return cut ? '<br/>' : ''; }, range = document.createRange();
  const block = (flow, e) => { if (!(e instanceof HTMLElement)) return ''; const l = e.offsetLeft, cut = l < flow.o - 2; flow.o = l + e.offsetWidth; return cut ? '<br/>' : ''; }; // words that are still popping in are measured where they will stand
  function words(n, flow, free) { const s = n.data; if (!free) return xml(s); let o = ''; for (const m of s.matchAll(/\s+|\S+/g)) { if (m[0].trim()) { range.setStart(n, m.index); range.setEnd(n, m.index + m[0].length); o += step(flow, range.getClientRects()[0]); } o += xml(m[0]); } return o; }
  function extra(e, which) { const cs = getComputedStyle(e, which), c = cs.content; if (!c || c === 'none' || c === 'normal' || cs.display === 'none' || +cs.opacity < .01) return ''; return `<span style="${xml(look(cs))}">${xml((c.match(/^"((?:[^"\\]|\\.)*)"/)?.[1] || '').replace(/\\(.)/g, '$1'))}</span>`; }
  function shape(e, top) {
    const cs = getComputedStyle(e); if (cs.display === 'none' && !/^(defs|mask|clipPath|linearGradient|radialGradient|stop|symbol)$/.test(e.localName)) return ''; let a = ''; for (const { name, value } of e.attributes) if (!/^(style|class|xmlns.*|on.*)$/.test(name)) a += ` ${name}="${xml(value)}"`;
    let s = top ? look(cs) + some(cs, DRAWN.filter(([p]) => p !== 'display' && p !== 'opacity' && p !== 'visibility')) : some(cs, DRAWN) + (e.hasAttribute('transform') ? '' : turned(cs)); if (top) s += `overflow:${cs.overflow};`;
    let inner = ''; for (const n of e.childNodes) inner += n.nodeType === 1 ? shape(n, false) : n.nodeType === 3 ? xml(n.data) : ''; return `<${e.localName}${top ? ' xmlns="http://www.w3.org/2000/svg"' : ''}${a} style="${xml(s)}">${inner}</${e.localName}>`;
  }
  function item(e, flow) {
    if (e.matches(SKIP)) return ''; if (e.localName === 'br') { flow.x = flow.o = -1e9; return '<br/>'; } const cs = getComputedStyle(e); if (cs.display === 'none') return '';
    const out = cs.position === 'absolute' || cs.position === 'fixed', gone = +cs.opacity < .01; if (gone && out) return ''; const inl = cs.display === 'inline', pre = !out && !inl && cs.display.startsWith('inline') ? block(flow, e) : '';
    if (e instanceof SVGElement) return pre + shape(e, true); if (e.localName === 'img') { const u = e.currentSrc || e.src; return !u ? '' : `${pre}<img src="${u.startsWith('data:') ? xml(u) : token(u)}" style="${xml(look(cs))}"/>`; }
    const f = inl ? flow : { x: -1e9, o: -1e9 }, free = !/nowrap|^pre$/.test(cs.whiteSpace); let inner = ''; if (!gone) { inner = extra(e, '::before'); for (const n of e.childNodes) inner += n.nodeType === 1 ? item(n, f) : n.nodeType === 3 ? words(n, f, free) : ''; inner += extra(e, '::after'); }
    return `${pre}<div style="${xml(look(cs))}">${inner}</div>`;
  }
  return { need, write: (e) => item(e, { x: -1e9, o: -1e9 }) };
}

/* ---------- things from the server, once, as data ---------- */
const kept = new Map(); const load = (u) => { let p = kept.get(u); if (!p) kept.set(u, p = fetch(u).then((r) => { if (!r.ok) throw new Error(r.status + ' ' + u); return r.blob(); }).then((b) => new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(f.result); f.onerror = no; f.readAsDataURL(b); }))); p.catch(() => kept.delete(u)); return p; };
async function drawing(svg) { const i = new Image(); i.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); await i.decode(); return i; }

export function createSnap(ctx) {
  const phone = matchMedia('(pointer:coarse)').matches || (navigator.maxTouchPoints > 0 && Math.min(screen.width, screen.height) < 700); let last = null, key = '', closed = false;

  // everything that has to be read while the moment stands: no await in here
  function read() {
    const src = ctx.renderer.domElement, W = innerWidth, H = innerHeight; let S = Math.min(3, window.devicePixelRatio || 1); S = Math.min(S, Math.sqrt(16e6 / (W * H))); // iPhones stop at 16.7 million pixels
    const base = sheet2d(W * S, H * S), g = base.getContext('2d'), put = (q, c) => { const r = c.getBoundingClientRect(); q.drawImage(c, r.left * S, r.top * S, r.width * S, r.height * S); };
    try { if (ctx.post?.render) ctx.post.render(0); else { ctx.renderer.setRenderTarget(null); ctx.renderer.render(ctx.scene, ctx.camera); } } catch (e) { console.warn('[snap] frame', e); } g.imageSmoothingQuality = 'high'; put(g, src);
    const seen = (e) => { const cs = getComputedStyle(e); return cs.display !== 'none' && cs.visibility !== 'hidden' && +cs.opacity >= .01; }, w = writer();
    const sky = [...document.querySelectorAll('.cmb-sky')].find((e) => e.firstElementChild && seen(e)), flat = [...document.querySelectorAll('canvas.cmb')].filter((c) => seen(c) && c.width > 1).sort((a, b) => (+getComputedStyle(a).zIndex || 0) - (+getComputedStyle(b).zIndex || 0));
    let mid = base; if (sky) mid = sheet2d(W * S, H * S); const mg = mid.getContext('2d'); for (const c of flat) { mg.globalAlpha = +getComputedStyle(c).opacity; put(mg, c); mg.globalAlpha = 1; }
    const hud = document.querySelector('.hud'), up = hud && seen(hud); const shot = { W, H, S, base, g, mid: sky ? mid : null, sky: sky ? w.write(sky) : '', hud: up ? w.write(hud) : '', need: w.need, probes: [], cap: null, block: [] };
    if (up) { const main = hud.querySelector('.h-main'), open = !main || seen(main), box = (q) => { const e = hud.querySelector(q); if (!e || !seen(e) || !e.textContent.trim() && !e.querySelector('img, .fill')) return null; const r = e.getBoundingClientRect(); return r.width > 2 && r.height > 2 && r.right > 0 && r.left < W && r.bottom > 0 && r.top < H ? r : null; };
      shot.probes = [open && box('.h-score .num'), open && box('.h-time'), box('.h-cap')].filter(Boolean); shot.block = [open && box('.h-cane'), box('.h-cap'), open && box('.h-radio'), box('.h-form')].filter(Boolean);
      const cap = hud.querySelector('.h-cap'), say = open && box('.h-radio') && hud.querySelector('.h-say'); if (box('.h-cap')) shot.cap = { x: W / 2, lines: [...(cap.querySelectorAll('.ln').length ? cap.querySelectorAll('.ln') : [cap])].map((e) => { const r = e.getBoundingClientRect(), w = [...e.querySelectorAll('.w')]; return { t: (w.length ? w.filter(seen).map((q) => q.textContent.trim()).join(' ') : e.textContent).trim(), x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, z: parseFloat(getComputedStyle(e).fontSize), gold: e.classList.contains('k') }; }) }; else if (say) shot.say = { t: say.textContent.trim(), r: hud.querySelector('.h-talk').getBoundingClientRect(), z: parseFloat(getComputedStyle(say).fontSize) }; }
    return shot;
  }

  async function layer(shot, body, size) {
    const { W, H, S, need } = shot, fonts = await Promise.all(FONTS.map(async ([n, u]) => `@font-face{font-family:${n};src:url('${await load(u)}') format('truetype');font-weight:100 900}`)); const all = [...need]; const data = await Promise.all(all.map(([u]) => load(u).catch((e) => { console.warn('[snap]', e); return 'data:,'; }))); let s = body; all.forEach(([, t], i) => { s = s.split(t).join(data[i]); });
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.round(W * size)}" height="${Math.round(H * size)}" viewBox="0 0 ${W} ${H}"><style>${fonts.join('')}</style><foreignObject x="0" y="0" width="${W}" height="${H}"><div xmlns="http://www.w3.org/1999/xhtml" style="position:absolute;left:0;top:0;width:${W}px;height:${H}px;overflow:hidden">${s}</div></foreignObject></svg>`;
    const i = await drawing(svg), c = sheet2d(W * S, H * S), g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(i, 0, 0, c.width, c.height); if (SAFARI) for (const ms of [120, 260]) { await wait(ms); g.clearRect(0, 0, c.width, c.height); g.drawImage(i, 0, 0, c.width, c.height); } // Safari says it is done before the images and fonts inside are
    return c;
  }
  // is the lettering where it was on the screen? Also throws when the browser locks the picture
  function honest(c, { W, H, probes }) { const k = 4, t = sheet2d(W / k, H / k), g = t.getContext('2d', { willReadFrequently: true }); g.drawImage(c, 0, 0, t.width, t.height); for (const r of probes) { const x = Math.max(0, r.left / k | 0), y = Math.max(0, r.top / k | 0), d = g.getImageData(x, y, Math.max(1, Math.min(t.width - x, r.width / k)) | 0, Math.max(1, Math.min(t.height - y, r.height / k)) | 0).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 90) n++; if (n < 3) throw new Error('the interface came out empty'); } if (!probes.length) g.getImageData(0, 0, 1, 1); return c; }

  const shade = (g, S, b = 12) => { g.shadowColor = 'rgba(8,12,40,.75)'; g.shadowBlur = b * S; g.shadowOffsetY = 1.5 * S; };
  // by hand, for browsers that cannot draw the interface: the line that is being said
  function speak({ g, S, cap, say }) {
    g.save(); g.scale(S, S); g.textAlign = 'center'; g.textBaseline = 'middle'; if (cap) { shade(g, S); for (const l of cap.lines) { g.save(); g.translate(l.x, l.y); g.rotate(-3 * Math.PI / 180); g.font = `400 ${l.z}px AbundanceBrush, Abundance, Impact, sans-serif`; g.fillStyle = l.gold ? '#ffc64a' : WHITE; const w = g.measureText(l.t).width, k = Math.min(1, l.w * 1.02 / w); if (k < .7) { const a = l.t.split(/\s+/), h = Math.ceil(a.length / 2); [a.slice(0, h), a.slice(h)].forEach((p, i) => g.fillText(p.join(' '), 0, (i - .5) * l.z, l.w)); } else g.fillText(l.t, 0, 0, l.w * 1.02); g.restore(); } }
    if (say) { const { r, z } = say; g.fillStyle = '#f3e2b8'; g.fillRect(r.left, r.top, r.width, r.height); g.fillStyle = '#2b130c'; g.textAlign = 'left'; g.font = `700 ${z}px Georgia, serif`; const L = ['']; for (const w of say.t.split(/\s+/)) { const n = (L[L.length - 1] + ' ' + w).trim(); if (g.measureText(n).width > r.width - 28) L.push(w); else L[L.length - 1] = n; } L.forEach((t, i) => g.fillText(t, r.left + 14, r.top + r.height / 2 + (i - (L.length - 1) / 2) * z * 1.15)); } g.restore();
  }
  // bottom right, or just above whatever already stands there
  async function sign(shot) {
    const { g, S, W, H, block } = shot, w = Math.max(92, Math.min(168, Math.min(W, H * 1.4) * .15)), z = w * .118, pad = Math.max(12, w * .13); let logo = null; try { const t = await (await fetch(at(GAME.logo))).text(), b = t.match(/viewBox="([^"]+)"/)[1].split(/[ ,]+/).map(Number), h = w * b[3] / b[2]; const i = await drawing(t.replace('<svg', `<svg width="${Math.round(w * S)}" height="${Math.round(h * S)}"`)); logo = sheet2d(w * S, h * S); const q = logo.getContext('2d'); q.drawImage(i, 0, 0, logo.width, logo.height); q.globalCompositeOperation = 'source-in'; q.fillStyle = WHITE; q.fillRect(0, 0, logo.width, logo.height); logo.h = h; } catch (e) { console.warn('[snap] logo', e); }
    const lh = logo ? logo.h : z * 1.6, all = lh + z * 1.5; let y = H - pad - all; const x = W - pad - w; for (const r of block.slice().sort((a, b) => b.bottom - a.bottom)) if (r.right > x - 6 && r.left < x + w && r.bottom > y - 4 && r.top < y + all + 4) y = r.top - all - 8;
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); shade(g, S); if (logo) g.drawImage(logo, x * S, y * S); g.scale(S, S); g.fillStyle = WHITE; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; if (!logo) { g.font = `400 ${z * 1.5}px AbundanceBrush, Impact, sans-serif`; g.fillText(GAME.name, x + w / 2, y + z * 1.4, w); } g.font = `700 ${z}px Georgia, 'Times New Roman', serif`; g.fillText(SITE, x + w / 2, y + lh + z * 1.2, w); g.restore();
  }

  async function make() {
    const shot = read(), { g, S, base } = shot, lay = (c) => { g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(c, 0, 0); c.width = c.height = 1; }; const inTime = (p) => Promise.race([p, wait(6000).then(() => { throw new Error('took too long'); })]);
    if (shot.mid) { try { lay(await inTime(layer(shot, shot.sky, S))); } catch (e) { console.warn('[snap] cloud', e); } lay(shot.mid); }
    if (shot.hud) { let c = null; for (const size of S === 1 ? [1] : [S, 1]) { try { c = honest(await inTime(layer(shot, shot.hud, size)), shot); break; } catch (e) { console.warn('[snap] interface', e); } } if (c) lay(c); else speak(shot); }
    await sign(shot); const b = await new Promise((ok) => base.toBlob(ok, 'image/jpeg', QUALITY)); base.width = base.height = 1; if (!b) throw new Error('no picture'); return new File([b], FILE, { type: 'image/jpeg' });
  }
  // the same frozen moment is only made once: a second press answers at once
  function picture() { const k = [ctx.time, ctx.realTime, innerWidth, innerHeight].join(); if (last && k === key) return last; key = k; const p = last = make(); p.then((f) => { p.file = f; }, (e) => { console.error('[snap]', e); if (last === p) last = null; }); return p; }
  async function png(p) { const b = await createImageBitmap(await p), c = sheet2d(b.width, b.height); c.getContext('2d').drawImage(b, 0, 0); b.close?.(); return new Promise((ok, no) => c.toBlob((o) => { c.width = c.height = 1; o ? ok(o) : no(new Error('no png')); }, 'image/png')); }

  const canSheet = () => { try { return !!navigator.share && !!navigator.canShare?.({ files: [new File([new Uint8Array(4)], FILE, { type: 'image/jpeg' })] }); } catch { return false; } };
  // some in-app browsers never say that their sheet was closed: the first touch on the game afterwards says it for them
  const touched = () => new Promise((r) => setTimeout(() => addEventListener('pointerdown', () => r(true), { once: true, capture: true }), 700));
  async function sheet(p) { try { const files = [p.file || await p]; if (await Promise.race([navigator.share({ files }), touched()])) { closed = true; return 'failed'; } return 'shared'; } catch (e) { if (e?.name === 'AbortError') { closed = true; return 'failed'; } console.warn('[snap] share', e); return null; } }
  // the promise goes in unopened: Safari wants the write to begin inside the click
  async function copy(p) { if (phone || NO_DOWNLOAD || !navigator.clipboard?.write || typeof ClipboardItem === 'undefined') return null; try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': png(p) })]); return 'copied'; } catch (e) { console.warn('[snap] copy', e); return null; } }
  async function download(p) { if (NO_DOWNLOAD) return 'failed'; try { const u = URL.createObjectURL(p.file || await p), a = document.createElement('a'); a.href = u; a.download = FILE; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 8000); return 'saved'; } catch (e) { console.error('[snap] save', e); return 'failed'; } }
  let busy = null; const one = (f) => busy ||= (async () => { closed = false; try { return await f(picture()); } catch (e) { console.error('[snap]', e); return 'failed'; } finally { busy = null; } })();
  return {
    save: () => one(async (p) => (phone && canSheet() && await sheet(p)) || download(p)),
    share: () => one(async (p) => (canSheet() && await sheet(p)) || await copy(p) || download(p)),
    get closed() { return closed; }, _file: () => picture(),
  };
}

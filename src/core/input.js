// Mouse, keyboard, touch and gamepad in, two numbers and three buttons out.
// steer: {mode, nx -1..1 (mouse), key -1..1, takeDrag(dt) metres (touch)}  buttons arrive as bus 'input' {gift|coal|big:true, x, y (only a tap on the street)}
// Touch, made for two thumbs: the left one has GIFT and COAL and only presses, the right one has the stick.
//   - the stick stands wherever the thumb lands. How far it leans is where the ring points across the street (aim.js): half way the near houses, all the way the far ones
//   - putting the thumb down changes nothing yet, letting go leaves the ring where it is; a thumb that wanders off takes the stick along, so turning back answers at once
//   - unless the player picks for himself (settings.own) the two are one big button, and whatever is pressed, toss.js throws what the house has coming
//   - a quick tap on a house is a GIFT for it (toss.js), like the left mouse button; a tap that barely misses a button is that button; a tap at the stick is nothing
import { createPad } from './pad.js';
import { calmResize, calmGestures, onReturn, buzz } from './phone.js';

const M_PER_PX = .25;                              // 120 px, one easy swipe of the thumb, carries the sleigh from one row of houses to the other (30 m)
const HOLD = 170;                                  // ms: a button that stays pressed pulls the reins
const DEAD = 5, TAP_PX = 12, TAP_MS = 240, MISS = 46; // px before a thumb on the stick means it; what still counts as a tap; how far beside a button still is that button
const BUTTONS = '.h-btn,.h-big';

export function createInput(ctx, el) {
  const s = { mode: 'mouse', nx: 0, ny: 0, px: 0, py: 0, key: 0, keyY: 0, dragging: false, seen: false, coarse: matchMedia('(pointer: coarse)').matches };
  if (s.coarse) s.mode = 'touch';
  const keys = new Set(); const fire = (k) => ctx.bus.emit('input', { [k]: true });
  const setMouse = (e) => { s.px = e.clientX; s.py = e.clientY; s.nx = (e.clientX / innerWidth) * 2 - 1; s.ny = (e.clientY / innerHeight) * 2 - 1; };
  calmResize(() => ctx.run?.active); calmGestures((t) => t === el || !!t?.closest?.(BUTTONS));

  /* ---------- touch ---------- */
  const fingers = new Map(); let owed = 0, space = false; // metres asked for and not flown yet
  // on: a thumb is on it. x, y: where it stands. dx, dy: how far the thumb leans it, r at most. lean: -1..1, null until the thumb has said something. home: its place on screen, set by hud.js, null without one
  const stick = s.stick = { on: false, id: null, x: 0, y: 0, dx: 0, dy: 0, r: 50, lean: null, home: null }, drop = () => { stick.on = false; stick.id = stick.lean = null; stick.dx = stick.dy = 0; };
  const gain = () => M_PER_PX / Math.min(1.5, Math.max(1, Math.min(innerWidth, innerHeight) / 480)); // the same thumb on every phone, a wider swipe on a tablet
  // capture: seen before a button can keep it for itself
  addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse') return; const btn = !!e.target?.closest?.(BUTTONS); if (e.target !== el && !btn) return;
    if (e.isPrimary) { fingers.clear(); drop(); } // first finger on the glass: whatever is still in the list was lost on the way
    s.seen = true; s.mode = 'touch'; s.dragging = true; fingers.set(e.pointerId, { btn, x0: e.clientX, y0: e.clientY, x: e.clientX, t: e.timeStamp, now: performance.now(), far: 0 });
    if (!btn && (!fingers.has(stick.id) || (e.clientX > innerWidth / 2 && fingers.get(stick.id).x0 < innerWidth / 2))) { drop(); stick.on = true; stick.id = e.pointerId; stick.x = e.clientX; stick.y = e.clientY; } // the right thumb takes it from a left one that only rests on the glass
    if (!btn) { ctx.bus.emit('gesture', {}); try { el.setPointerCapture(e.pointerId); } catch {} }
  }, true);
  const touchMove = (e) => {
    const f = fingers.get(e.pointerId); if (!f) return; f.far = Math.max(f.far, Math.hypot(e.clientX - f.x0, e.clientY - f.y0));
    if (e.pointerId !== stick.id) return; owed += (e.clientX - f.x) * gain(); f.x = e.clientX; const r = stick.r; let dx = e.clientX - stick.x, dy = e.clientY - stick.y; const d = Math.hypot(dx, dy); if (d > r * 1.15) { const k = 1 - r * 1.15 / d; stick.x += dx * k; stick.y += dy * k; dx -= dx * k; dy -= dy * k; }
    const k = Math.min(1, r / Math.max(1, d)); stick.dx = dx * k; stick.dy = dy * k; if (stick.lean !== null || Math.abs(dx) > DEAD) stick.lean = Math.max(-1, Math.min(1, dx / r));
  };
  const touchUp = (e) => {
    const f = fingers.get(e.pointerId); if (!f) return; fingers.delete(e.pointerId); s.dragging = fingers.size > 0; if (e.pointerId === stick.id) drop();
    if (e.type === 'pointerup' && !f.btn && f.far < TAP_PX && e.timeStamp - f.t < TAP_MS) tap(f.x0, f.y0);
  };
  let quiet = 0; ctx.bus.on('run:start', () => { quiet = performance.now() + 600; }); // the second half of a double tap on the title is not a toss
  function tap(x, y) {
    if (performance.now() < quiet) return;
    let best = null, bd = MISS; for (const k of ['gift', 'coal', 'big']) { const b = document.querySelector(k === 'big' ? '.hud.ready .h-big' : '.h-btn.' + k)?.getBoundingClientRect(); if (!b?.width) continue; const d = Math.hypot(Math.max(b.left - x, 0, x - b.right), Math.max(b.top - y, 0, y - b.bottom)); if (d < bd) { bd = d; best = k; } }
    const q = stick.home; if (best) fire(best); else if (q && x > innerWidth / 2 && y > q.y - stick.r * 2.6) return; else ctx.bus.emit('input', { gift: true, x, y }); if (ctx.run.active) buzz(ctx, 10);
  }
  addEventListener('pointerup', touchUp, true); addEventListener('pointercancel', touchUp, true);
  // the few hundredths of a second in here take the stepping out of a finger; the spring in sleigh.js does the rest. Without dt: hand over everything
  s.takeDrag = (dt) => { const d = dt ? owed * (1 - Math.exp(-45 * dt)) : owed; owed -= d; return d; };
  // the reins: Space, the left trigger, or a thumb that stays on GIFT or COAL
  let auto = false; Object.defineProperty(s, 'rein', { get: () => s.auto ? auto : space || !!s.padRein || [...fingers.values()].some((f) => f.btn && performance.now() - f.now > HOLD), set: (b) => { auto = b; } });
  Object.defineProperty(s, 'drag', { get: () => owed, set() {} }); // steering lives here alone, nobody else adds to it

  /* ---------- mouse ---------- */
  el.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse') return; s.seen = true; ctx.bus.emit('gesture', {}); s.mode = 'mouse'; setMouse(e);
    if (e.buttons === 3) fire('big'); else if (e.button === 0) ctx.bus.emit('input', { gift: true, x: e.clientX, y: e.clientY, mouse: true }); else if (e.button === 2) fire('coal'); else if (e.button === 1) { e.preventDefault(); fire('big'); }
  });
  addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return touchMove(e);
    if (s.mode === 'keys' && Math.abs(e.movementX) + Math.abs(e.movementY) < 3) return; s.mode = 'mouse'; s.moved = performance.now(); setMouse(e);
  }, true);
  addEventListener('contextmenu', (e) => e.preventDefault());

  /* ---------- keyboard ---------- */
  const K = { ArrowLeft: 'l', ArrowRight: 'r', ArrowUp: 'u', ArrowDown: 'd' }; const lean = () => { s.key = (keys.has('r') ? 1 : 0) - (keys.has('l') ? 1 : 0); s.keyY = (keys.has('d') ? 1 : 0) - (keys.has('u') ? 1 : 0); };
  const B = { /* two neighbours under the left hand, the right one steers on the trackpad */ KeyD: 'gift', KeyF: 'coal', /* and what other games would use */ KeyJ: 'gift', KeyZ: 'gift', KeyC: 'coal', KeyK: 'coal', KeyX: 'coal', /* not Shift: it is part of the screenshot keys */ KeyE: 'big', Enter: 'big' };
  addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey) return; s.seen = true; if (e.repeat) { if (B[e.code] || K[e.code] || (e.code === 'Space' && ctx.run?.active)) e.preventDefault(); return; }
    if (ctx.paused) { ctx.bus.emit('key', { code: e.code, el: e.target }); return; } // the pause menu has its own buttons
    ctx.bus.emit('gesture', {}); ctx.bus.emit('key', { code: e.code }); if (ctx.paused) return;
    if (K[e.code]) { keys.add(K[e.code]); s.mode = 'keys'; e.preventDefault(); } if (B[e.code]) { fire(B[e.code]); e.preventDefault(); } if (e.code === 'Space' && ctx.run?.active) { space = true; e.preventDefault(); }
    lean();
  });
  addEventListener('keyup', (e) => { if (K[e.code]) keys.delete(K[e.code]); if (e.code === 'Space') space = false; lean(); });

  /* ---------- leaving and coming back ---------- */
  const letGo = () => { keys.clear(); s.key = s.keyY = 0; space = false; fingers.clear(); drop(); s.dragging = false; owed = 0; };
  addEventListener('blur', () => { letGo(); ctx.away?.(); }); document.addEventListener('visibilitychange', () => { if (document.hidden) ctx.away?.(); });
  // after a call or a message the world starts again slowly, so the thumb can find its place
  onReturn({ gone: letGo, back(away) { letGo(); if (ctx.run?.active && !ctx.paused && away > 1) ctx.slow?.(.12, 1.8, .5); } });

  s.moved = -1e9; s.pad = createPad(ctx, s); // controllers: pad.js
  return s;
}

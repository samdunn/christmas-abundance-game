// Controllers. Flying: stick or D-pad steers, A gift, B or X coal, Y the big one, the right trigger is a gift, the left one pulls the reins, Start pauses.
// Menus: A chooses, B goes back, D-pad or stick moves. Every menu already listens to the keyboard, so the controller presses its keys; up and down walk through its buttons.
// createPad(ctx, input) -> { on, caps: {gift, coal, big, menu} }. Bus out: 'caps' whenever the signs on screen should change between keys and buttons.
const NAMES = { xbox: ['A', 'B', 'X', 'Y', 'Menu'], sony: ['\u2715', '\u25cb', '\u25a1', '\u25b3', 'Options'], nintendo: ['B', 'A', 'Y', 'X', '+'] };
const kind = (id) => /054c|playstation|dualsense|dualshock|^wireless controller/i.test(id) ? 'sony' : /057e|nintendo|joy-?con|pro controller/i.test(id) ? 'nintendo' : 'xbox';
const MENUS = ['.gr', '.pz', '.br', '.ec', '.tt'], KEYS = { gift: 'D', coal: 'F', big: 'E', menu: 'Esc', aim: 'Mouse', slow: 'Space' };

export function createPad(ctx, input) {
  const me = { on: false, caps: KEYS, id: '' }; let raf = 0, was = [], dir = '', nextT = 0, shook = 0, lost = false;
  const seen = (el) => el.checkVisibility ? el.checkVisibility({ visibilityProperty: true, opacityProperty: true }) : el.offsetWidth > 0 && getComputedStyle(el).visibility === 'visible';
  const pads = () => { try { return [...(navigator.getGamepads?.() || [])].filter((p) => p && p.connected); } catch { return []; } };
  const signs = (on, id = '') => {
    if (me.on === on && (!on || me.id === id)) return; me.on = on; me.id = id; const n = NAMES[kind(id)];
    me.caps = on ? { gift: n[0], coal: n[1], big: n[3], menu: n[4], aim: 'Stick', slow: 'LT' } : KEYS; document.documentElement.classList.toggle('pad', on); ctx.bus.emit('caps', me.caps);
  };
  const key = (code) => {
    const t = document.activeElement || document.body;
    t.dispatchEvent(new KeyboardEvent('keydown', { code, key: code, bubbles: true, cancelable: true })); t.dispatchEvent(new KeyboardEvent('keyup', { code, bubbles: true }));
  };
  const menu = () => { for (const q of MENUS) { const el = document.querySelector(q); if (el && seen(el)) return el; } return null; };
  // up and down: the next button in reading order. A then presses the chosen one, or the big one when nothing was chosen
  function walk(root, d) {
    const all = [...root.querySelectorAll('button')].filter(seen); if (!all.length) return; const i = all.indexOf(document.activeElement);
    const main = Math.max(0, all.findIndex((b) => b.matches('.gr-go,.pz-go,.tt-start,.ec-btn')));
    all[i < 0 ? Math.min(all.length - 1, Math.max(0, main + (d > 0 ? 1 : -1))) : (i + d + all.length) % all.length].focus(); ctx.bus.emit('ui', { name: 'pin' });
  }
  function choose(root) { const a = document.activeElement; if (a && a !== root && a.matches?.('button') && root.contains(a)) a.click(); else key('Enter'); }
  function rumble(strong, weak, ms) {
    if (!me.on || ctx.paused) return; const n = performance.now(); if (n < shook) return; shook = n + ms * .6;
    for (const p of pads()) try { p.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: Math.min(1, strong), weakMagnitude: Math.min(1, weak) })?.catch?.(() => {}); } catch { /* no motors */ }
  }

  function frame() {
    raf = requestAnimationFrame(frame); const all = pads(); if (!all.length) return;
    const busy = (g) => g.buttons.some((b) => b.pressed) || Math.abs(g.axes[0] || 0) > .4, p = all.find(busy) || all.find((g) => g.id === me.id) || all[0];
    const b = p.buttons.map((q) => q.pressed || q.value > .5), hit = (i) => b[i] && !was[i], ax = p.axes[0] || 0, ay = p.axes[1] || 0, any = b.some(Boolean) || Math.abs(ax) > .4 || Math.abs(ay) > .6;
    if (any) signs(true, p.id);
    if (ctx.mode === 'run' && ctx.run.active && !ctx.paused) {
      const x = b[14] ? -1 : b[15] ? 1 : Math.abs(ax) > .14 ? Math.sign(ax) * (Math.abs(ax) - .14) / .86 : 0; const y = b[12] ? -1 : b[13] ? 1 : Math.abs(ay) > .14 ? Math.sign(ay) * (Math.abs(ay) - .14) / .86 : 0; if (x || y) input.mode = 'pad'; if (input.mode === 'pad') { input.key = x; input.keyY = y; } input.padRein = b[6];
      const fire = (k) => { input.mode = 'pad'; ctx.bus.emit('gesture', {}); ctx.bus.emit('input', { [k]: true }); };
      if (hit(0) || hit(7) || hit(5)) fire('gift'); if (hit(1) || hit(2) || hit(4)) fire('coal'); if (hit(3)) fire('big');
      if (hit(9)) { input.key = input.keyY = 0; input.padRein = false; ctx.hold?.(true); } dir = 'held';
    } else {
      const d = b[12] || ay < -.6 ? 'u' : b[13] || ay > .6 ? 'd' : b[14] || ax < -.6 || b[4] ? 'l' : b[15] || ax > .6 || b[5] ? 'r' : '', t = performance.now(), root = any || d !== dir ? menu() : null;
      if (d && root && dir !== 'held' && (d !== dir || t > nextT)) {
        nextT = t + (d === dir ? 190 : 420); const globe = root.matches('.br'), fwd = d === 'd' || d === 'r';
        if (!globe) walk(root, fwd ? 1 : -1); else if (d === 'l' || d === 'r') key(fwd ? 'ArrowRight' : 'ArrowLeft');
      }
      if (dir !== 'held' || !d) dir = d; // a stick still leaning from the flight does not move the menu
      if (root && (hit(0) || (hit(9) && !ctx.paused))) { ctx.bus.emit('gesture', {}); choose(root); } else if (root && (hit(1) || hit(9))) { ctx.bus.emit('gesture', {}); key('Escape'); }
    }
    was = b;
  }
  const start = () => { lost = false; if (!raf) raf = requestAnimationFrame(frame); };
  addEventListener('gamepadconnected', start); if (pads().length) start();
  addEventListener('gamepaddisconnected', () => {
    if (pads().length) return; cancelAnimationFrame(raf); raf = 0; was = []; input.key = input.keyY = 0; input.padRein = false; if (me.on) { signs(false); if (!lost) ctx.hold?.(true); } lost = true;
  });
  // back to keys and mouse: the signs follow the hand
  addEventListener('keydown', (e) => { if (e.isTrusted) signs(false); }, true); addEventListener('pointerdown', () => signs(false), true);
  let far = 0; addEventListener('pointermove', (e) => { if (!me.on || !e.isTrusted) return; far += Math.abs(e.movementX) + Math.abs(e.movementY); if (far > 60) { far = 0; signs(false); } }, true);
  ctx.bus.on('hit', (e) => { if (ctx.mode !== 'run' || !ctx.run.active) return; if (e.verdict === 'wreck') rumble(.75, .45, 260); else rumble(.35, .55, 170); });
  ctx.bus.on('medal', (e) => { if (ctx.mode === 'run') rumble(.5 + .12 * (e.tier || 1), .8, 380 + 60 * (e.tier || 1)); });
  ctx.bus.on('shock', (e) => { if (e?.kind === 'big' && ctx.mode === 'run') { shook = 0; rumble(1, 1, 900); } });
  return me;
}

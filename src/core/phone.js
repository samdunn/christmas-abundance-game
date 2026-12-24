// Everything a phone browser does around the game: bars that slide in and out, turning the phone, calls, zoom and swipe gestures.
// Called once from input.js, before anything else listens for 'resize'.

// One calm 'resize' for everybody. Safari fires a burst of them while its bars move or the phone turns, and every one of them would rebuild all
// render targets. They are held back until the size is still, longer when it is only the address bar during a run. (#stage canvas is object-fit: cover, so
// the picture is never stretched meanwhile.)
export function calmResize(busy) {
  let w = innerWidth, h = innerHeight, d = devicePixelRatio, timer = 0, pass = false;
  const tell = () => { if (innerWidth === w && innerHeight === h && devicePixelRatio === d) return; w = innerWidth; h = innerHeight; d = devicePixelRatio; pass = true; try { dispatchEvent(new Event('resize')); } finally { pass = false; } };
  addEventListener('resize', (e) => { if (pass) return; e.stopImmediatePropagation(); const bar = innerWidth === w && Math.abs(innerHeight - h) < 130; clearTimeout(timer); timer = setTimeout(tell, bar && busy() ? 700 : 120); }, true);
  // some in-app browsers report the old size when the phone has just turned, and never correct themselves
  addEventListener('orientationchange', () => { for (const t of [200, 500, 1100]) setTimeout(tell, t); });
}

// No rubber band, pull to refresh, pinch or double-tap zoom, magnifier, long-press menu or swipe back while a finger is on the game. `mine(target)` = part of
// the game itself; everything else (title, end card, globe) keeps its clicks.
export function calmGestures(mine) {
  const typing = (t) => !!t?.closest?.('input,textarea,select,[contenteditable]'), no = (e) => { if (e.cancelable && !typing(e.target)) e.preventDefault(); }, hard = { passive: false, capture: true }; // capture: the end card keeps its touches to itself
  let sx = 0, sy = 0; document.addEventListener('touchstart', (e) => { const t = e.changedTouches[0]; if (t) { sx = t.clientX; sy = t.clientY; } if (mine(e.target)) no(e); }, hard);
  // on title, end card and globe only a real drag is stopped: an iPhone also drops the click of a touch whose move was stopped, and no finger holds perfectly still
  document.addEventListener('touchmove', (e) => { const t = e.changedTouches[0]; if (mine(e.target) || (t && Math.hypot(t.clientX - sx, t.clientY - sy) > 14)) no(e); }, hard);
  for (const n of ['gesturestart', 'gesturechange', 'gestureend', 'dblclick', 'selectstart', 'dragstart']) document.addEventListener(n, no, hard);
}

// back(secondsAway) when the player returns from a call, a message or another tab; gone() when they leave
export function onReturn({ gone, back }) {
  let left = 0; const out = () => { if (!left) left = performance.now(); gone(); }, home = () => { if (!left) return; const s = (performance.now() - left) / 1000; left = 0; back(s); };
  document.addEventListener('visibilitychange', () => (document.hidden ? out() : home())); addEventListener('pagehide', out); addEventListener('pageshow', () => { if (!document.hidden) home(); });
}

// A short tick in the hand. Only where the browser offers it (Android), only for a finger. Sound off means silent, less glitter means softer, reduced motion means none.
const still = matchMedia('(prefers-reduced-motion: reduce)'); let ticked = -1e9;
export function buzz(ctx, ms) {
  if (!navigator.vibrate || ctx.input?.mode !== 'touch' || still.matches || (ctx.audio?.muted ?? ctx.audio?.state?.muted)) return; const now = performance.now(); if (now - ticked < 70) return; ticked = now;
  try { navigator.vibrate(Math.round(ms * (ctx.settings?.glitter < 1 ? .5 : 1))); } catch { /* not allowed here */ }
}

// The safety net: nobody's phone or laptop may ever choke on this game.
//   createGuard({ name, quality, forced }) -> { quality, frame(raw, ctx), watch(canvas) }
// 1. picks the starting quality and remembers what this device could really do last time
// 2. drops a level when what core/steer.js can do does not help, at once when frames are terrible
// 3. survives a lost graphics context: a friendly line, then a reload one level lower (never in an endless loop)
import { GAME } from './name.js';
const K = GAME.slug + ':level', L = GAME.slug + ':lost';
const get = (s, k) => { try { return s.getItem(k); } catch { return null; } }, put = (s, k, v) => { try { s.setItem(k, v); } catch { /* private mode */ } };
const store = () => { try { return localStorage; } catch { return null; } }, sess = () => { try { return sessionStorage; } catch { return null; } };

export function guess(gl, coarse) {
  if (coarse) return 0;
  try { const e = gl.getExtension('WEBGL_debug_renderer_info'), g = e ? String(gl.getParameter(e.UNMASKED_RENDERER_WEBGL)) : '';
    if (/SwiftShader|llvmpipe|Basic Render|Software|UHD|HD Graphics|Mali|Adreno|PowerVR|GT 7\d\d|GeForce MX|Radeon\(TM\) Graphics|Vega [368]\b/i.test(g)) return 0;
    if (/RTX [2-9]\d{3}|RX [67]\d{3}|RX 9\d{3}|Apple M\d+ (Pro|Max|Ultra)|Apple M[3-9]/i.test(g)) return 2;
  } catch { /* fine */ }
  return 1;
}

// one calm full-screen line instead of a broken page
export function sorry(html) {
  const d = document.createElement('div'); d.setAttribute('role', 'alert'); d.style.cssText = 'position:fixed;inset:0;z-index:90;display:grid;place-content:center;gap:18px;text-align:center;padding:24px;background:#0b1536;color:#fff3dc;font:700 22px/1.3 Georgia,serif';
  d.innerHTML = '<div>' + html + '</div>'; document.body.appendChild(d); return d;
}
export function createGuard({ quality, forced }) {
  const st = store(), ss = sess(); const lost = +(get(ss, L) || 0); let q = quality;
  if (!forced) { const m = get(st, K); if (m !== null) { const [lv, when] = m.split('@'); if (Date.now() - +when < 6048e5) q = Math.min(q, +lv); } if (lost) q = Math.max(0, q - lost); }
  const remember = (n) => put(st, K, n + '@' + Date.now());
  let slow = 0, awful = 0, t = 0, still = 4, away = false; // the first seconds after loading do not count
  document.addEventListener('visibilitychange', () => { away = true; }); // coming back from another tab is one long frame, not a slow device
  function lower(ctx, why) { if (forced || ctx.quality <= 0) return false; ctx.quality--; remember(ctx.quality); still = 3; slow = awful = 0; console.info('[guard] quality', ctx.quality, why); ctx.bus?.emit('quality', { q: ctx.quality }); return true; }
  return {
    quality: q, lost,
    frame(raw, ctx) { // raw = seconds between two frames
      if (away || document.hidden) { away = document.hidden; still = Math.max(still, 1); return; } t += raw; if (still > 0) { still -= raw; return; }
      awful = raw > .16 ? awful + (raw > .7 ? 2 : 1) : Math.max(0, awful - raw * .5); if (awful >= 3) { if (!lower(ctx, 'very slow frames')) ctx.post?.relief?.(raw * 1000); awful = 0; return; }
      if (ctx.post?.capped) return; const floor = (ctx.post?.scale ?? 1) <= .66 || ctx.post?.level === 3; slow = raw > .027 && floor ? slow + raw : Math.max(0, slow - raw * 2); if (slow > 2.5) lower(ctx, 'slow, and nothing left to leave out');
    },
    watch(canvas) {
      canvas.addEventListener('webglcontextlost', (e) => {
        e.preventDefault(); window.__lost = true; const n = lost + 1; put(ss, L, n); remember(Math.max(0, q - 1));
        const d = sorry('That was too much Christmas for this device.<br>Santa is packing a lighter sleigh.');
        if (n < 3) setTimeout(() => location.reload(), 1600); else { const b = document.createElement('button'); b.textContent = 'Try again'; b.style.cssText = 'justify-self:center;font:inherit;padding:12px 26px;border:0;border-radius:10px;background:#c4202b;color:#fff3dc'; b.onclick = () => location.reload(); d.appendChild(b); }
      });
      // a run that lasts means this level is fine
      setTimeout(() => { if (!window.__lost) try { ss?.removeItem(L); } catch { /* fine */ } }, 90000);
    },
  };
}

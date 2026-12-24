// What the player chose in the pause menu, kept for next time. ctx.settings = { glitter: how much is thrown, pace: how fast the world runs,
// own: 0 = he throws what the house has coming, gift or coal, whatever is pressed. 1 = the player picks, set(key, value) }
import { GAME } from './name.js';
const KEY = GAME.slug + ':settings', OK = { glitter: [1, .4], pace: [1, .78], own: [0, 1] };
export function createSettings() {
  const s = { glitter: 1, pace: 1, own: 0 }; try { const o = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; for (const k in OK) if (OK[k].includes(o[k])) s[k] = o[k]; } catch { /* private window */ }
  s.set = (k, v) => { if (!OK[k]?.includes(v)) return; s[k] = v; try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(Object.keys(OK).map((q) => [q, s[q]])))); } catch { /* private window */ } };
  if (/[?&]own=1/.test(location.search)) s.own = 1; // for the tests
  return s;
}

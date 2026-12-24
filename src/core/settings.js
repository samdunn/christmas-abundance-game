// What the player chose in the pause menu, kept for next time. ctx.settings = { glitter: how much is thrown, pace: how fast the world runs, set(key, value) }
import { GAME } from './name.js';
const KEY = GAME.slug + ':settings', OK = { glitter: [1, .4], pace: [1, .78] };
export function createSettings() {
  const s = { glitter: 1, pace: 1 }; try { const o = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; for (const k in OK) if (OK[k].includes(o[k])) s[k] = o[k]; } catch { /* private window */ }
  s.set = (k, v) => { if (!OK[k]?.includes(v)) return; s[k] = v; try { localStorage.setItem(KEY, JSON.stringify({ glitter: s.glitter, pace: s.pace })); } catch { /* private window */ } };
  return s;
}

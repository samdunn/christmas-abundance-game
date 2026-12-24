// When is the next picture due? Screens with 90, 120 or 144 Hz ask for one far more often than this game needs: it costs battery and heat, and a phone that cannot keep up stumbles.
//   const pace = createPace(on)   pace.due(now) -> draw now?   pace.period = milliseconds between two pictures when everything is in time
// At most 60 a second and always the same number of refreshes apart: 120 Hz -> every 2nd (60), 90 Hz -> every 2nd (45), 144 Hz -> every 3rd (48). A 60 Hz screen draws at every refresh, always.
// It goes by the clock, not by counting: when the phone itself switches to 60 Hz in the middle of a flight, no picture is lost.
const N = 40, SIXTY = 1000 / 60;
export function createPace(on = true) {
  const win = new Float32Array(N); let n = 0, prev = -1, last = -1e9, asked = 1, wait = 0;
  const api = { period: SIXTY, every: 1, refresh: SIXTY, on, due(now) {
    const d = now - prev; prev = now; if (!api.on) return true;
    if (d > 3 && d < 100) win[n++] = d;
    if (n === N) { n = 0; win.sort(); const lim = win[N * .3 | 0] * 1.4; let v = 0, k = 0; while (k < N && win[k] <= lim) v += win[k++]; v /= k; api.refresh = v; const e = v < 12.6 ? Math.ceil(SIXTY / v - .2) : 1; // slow frames are whole refreshes long, so the short gaps tell what the screen does
      if (e === 1 || e === asked) { api.every = e; api.period = e > 1 ? e * v : SIXTY; wait = (e - .75) * v; } asked = e; } // twice the same answer before anything is left out
    if (api.every > 1 && now - last < wait) return false; last = now; return true;
  } };
  return api;
}

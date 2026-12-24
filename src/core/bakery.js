// Long arithmetic (noise, painted textures, houses) runs in a worker next to the game, so neither the loading screen nor a flight has to wait for it.
//   bake(name, ...args)   a promise of the result, see core/bake-jobs.js. One job after the other, in the order they were asked for
//   fill(promise, put)    for a texture that starts empty: put(result) fills it
//   await filled()        until every one of them is (core/warm.js, before the first picture)
// Without a worker (old browser, blocked, not a canvas in there) the page does the same work itself, in small bites where the job knows how.
const open = new Map(), fills = new Set(), now = () => performance.now(); let W = null, dead = false, hello = false, n = 0, line = Promise.resolve();
function here(j) { line = line.then(async () => { let t = now(); const flying = () => globalThis.game?.run?.active; const pace = { get due() { return now() - t > (flying() ? 2 : 4); }, async rest() { await new Promise((r) => setTimeout(r, flying() ? 24 : 0)); t = now(); } };
  try { await pace.rest(); j.ok(await (await import('./bake-jobs.js')).JOBS[j.name](j.args, pace)); } catch (e) { j.no(e); } }); }
function lost(why) { if (dead) return; dead = true; console.warn('no worker, the page does it:', why); W?.terminate(); W = null; const L = [...open.values()]; open.clear(); L.forEach(here); }
export function startBakery() {
  if (W || dead) return; try { W = new Worker(new URL('./bake-worker.js', import.meta.url), { type: 'module' }); } catch (e) { return lost(e); }
  W.onerror = (e) => { e.preventDefault?.(); lost(e.message || 'did not load'); }; setTimeout(() => { if (!hello) lost('no answer'); }, 15000);
  W.onmessage = ({ data }) => { if (data.hello) { hello = true; return; } const j = open.get(data.id); if (!j) return; open.delete(data.id); if (data.bad) { console.warn('worker, ' + j.name + ':', data.bad); here(j); } else j.ok(data.out); };
}
export function bake(name, ...args) { startBakery(); return new Promise((ok, no) => { const j = { name, args, ok, no }; if (dead) return here(j); const id = ++n; open.set(id, j); W.postMessage({ id, name, args }); }); }
export function fill(p, put) { const f = p.then(put).catch((e) => console.error('bake', e)).finally(() => fills.delete(f)); fills.add(f); return f; }
export async function filled() { while (fills.size) await Promise.all([...fills]); }

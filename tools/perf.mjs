// Repeatable cold-load and play measurement, fresh browser profile every time, no shader cache.
//   node tools/perf.mjs [phone|desktop|both] [--net 1.6] [--secs 15] [--q 0] [--label name] [--cpu load|tap|play] [--alloc] [--base url] [--query "&place=tokyo"] [--programs]
// phone = 390x844 at 3x, touch, processor slowed 4 times, ?q=0      desktop = 1440x900, ?q=1
// --net 1.6 = a slow connection: 1.6 Mbit/s down, 150 ms delay. --film = pictures of the loading screen, shots/film-*.jpg. Site build: --base http://localhost:5321/santa (node tools/site.mjs)
// Prints: first paint (the loader is moving from there on), playable, longest blocks of the page and longest frozen screen while loading,
// programs, transfer, triangles and draw calls in play, frame times, memory. --cpu and --alloc list the functions that cost the most (--tail 1500: only the last 1500 ms of the load).
import fs from 'node:fs'; import path from 'node:path'; import { launch } from './browser.mjs';
const A = process.argv.slice(2), has = (n) => A.includes('--' + n), val = (n, d) => { const i = A.indexOf('--' + n); return i >= 0 ? A[i + 1] : d; };
const which = A[0] && !A[0].startsWith('--') ? A[0] : 'both', secs = +val('secs', 15), base = val('base', process.env.BASE || 'http://localhost:5320/'), extra = val('query', '');
const KINDS = { phone: { w: 390, h: 844, dpr: 3, touch: true, slow: 4, q: 0 }, desktop: { w: 1440, h: 900, dpr: 1, touch: false, slow: 1, q: 1 } };

// runs inside the page before anything else
const WATCH = () => {
  const P = window.__perf = { long: [], gaps: [], paint: 0, go: 0, frames: null };
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) P.long.push([Math.round(e.startTime), Math.round(e.duration)]); }).observe({ type: 'longtask', buffered: true }); } catch {}
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!P.paint) P.paint = Math.round(e.startTime); }).observe({ type: 'paint', buffered: true }); } catch {}
  let last = 0; const tick = (t) => { const n = performance.now(); if (last) { const d = n - last; if (P.frames) P.frames.push(d); else if (!P.go || n < P.go + 1500) { if (d > 80) P.gaps.push([Math.round(last), Math.round(d)]); } } last = n; if (!P.go && window.__shown !== undefined) P.go = Math.round(n); requestAnimationFrame(tick); }; requestAnimationFrame(tick);
};
const pct = (a, p) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * p))]; };
const top = (a, n = 5) => [...a].sort((x, y) => y[1] - x[1]).slice(0, n).map(([t, d]) => `${d}@${(t / 1000).toFixed(1)}s`).join('  ') || 'none';
const short = (u) => (u || '').replace(/^.*?\/\/[^/]+\//, '').replace(/\?.*$/, '');

function cpuTable(prof, n = 28) { // self time and the time of everything below, per function
  const tail = +val('tail', 0) * 1000, by = new Map(prof.nodes.map((x) => [x.id, x])), dt = prof.timeDeltas, self = new Map(); let at = 0; const all = dt.reduce((s, x) => s + x, 0); prof.samples.forEach((id, i) => { at += dt[i] || 0; return (!tail || at > all - tail) && self.set(id, (self.get(id) || 0) + (dt[i] || 0)); });
  const parent = new Map(); for (const x of prof.nodes) for (const c of x.children || []) parent.set(c, x.id); const S = new Map(), T = new Map();
  const key = (x) => `${x.callFrame.functionName || '(anon)'} ${short(x.callFrame.url)}:${x.callFrame.lineNumber + 1}`;
  for (const [id, us] of self) { const x = by.get(id); S.set(key(x), (S.get(key(x)) || 0) + us); const seen = new Set(); for (let p = id; p !== undefined; p = parent.get(p)) { const k = key(by.get(p)); if (!seen.has(k)) { seen.add(k); T.set(k, (T.get(k) || 0) + us); } } }
  const f = (M) => [...M].filter(([k]) => !/^\((root|idle|program)/.test(k)).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => `${(v / 1000).toFixed(0).padStart(7)} ms  ${k}`).join('\n'); return `self time\n${f(S)}\nwith everything below\n${f(T)}`;
}
function allocTable(prof, n = 24) { const M = new Map(); const walk = (x) => { const s = x.selfSize || 0; if (s) { const k = `${x.callFrame.functionName || '(anon)'} ${short(x.callFrame.url)}:${x.callFrame.lineNumber + 1}`; M.set(k, (M.get(k) || 0) + s); } for (const c of x.children) walk(c); }; walk(prof.head); let t = 0; for (const v of M.values()) t += v; return `allocated in play ${(t / 1048576).toFixed(1)} MB (${(t / 1024 / secs).toFixed(0)} KB per second)\n` + [...M].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => `${(v / 1024).toFixed(0).padStart(7)} KB  ${k}`).join('\n'); }

async function one(name) {
  const K = KINDS[name], q = +val('q', K.q), b = await launch(['--enable-precise-memory-info', '--disk-cache-size=104857600'], { cold: true }); const out = {};
  try {
    const c = await b.newContext({ viewport: { width: K.w, height: K.h }, deviceScaleFactor: K.dpr, hasTouch: K.touch, isMobile: K.touch }); const p = await c.newPage(); const cdp = await c.newCDPSession(p); let bad = 0;
    p.on('console', (x) => { const t = x.text(); if (/error|warning/.test(x.type()) && !/404|missing /.test(t) && bad++ < 8) console.log('  [' + x.type() + ']', t.slice(0, 400)); }); p.on('pageerror', (e) => console.log('  [pageerror]', String(e.stack || e).slice(0, 500)));
    let bytes = 0, files = 0; const big = []; const urls = new Map(); await cdp.send('Network.enable'); cdp.on('Network.responseReceived', (e) => urls.set(e.requestId, e.response.url)); cdp.on('Network.loadingFinished', (e) => { bytes += e.encodedDataLength; files++; big.push([short(urls.get(e.requestId)), e.encodedDataLength]); });
    const net = +val('net', 0); if (net) await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: net * 125000, uploadThroughput: 93750 });
    if (K.slow > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: K.slow }); await p.addInitScript(WATCH);
    if (val('cpu') === 'load') { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 500 }); await cdp.send('Profiler.start'); }
    const film = [], t0 = Date.now(); await p.goto(`${base}?${has('tap') ? '' : 'auto=1&'}seed=4&q=${q}&perf=1${extra}`, { waitUntil: 'commit' });
    if (has('film')) (async () => { for (let i = 0; i < 40; i++) { try { if (await Promise.race([p.evaluate('window.__shown'), new Promise((r) => setTimeout(() => r(0), 300))])) break; const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 60, clip: { x: 0, y: 0, width: K.w, height: K.h, scale: .34 } }); fs.writeFileSync(`shots/film-${name}-${String(i).padStart(2, '0')}.jpg`, Buffer.from(data, 'base64')); film.push(((Date.now() - t0) / 1000).toFixed(1)); } catch { break; } await new Promise((r) => setTimeout(r, +val('film', 900) || 900)); } })();
    await p.waitForFunction('window.__perf && window.__perf.go', null, { timeout: 110000, polling: 100 });
    if (val('cpu') === 'load') { const { profile } = await cdp.send('Profiler.stop'); console.log(cpuTable(profile)); }
    const loadBytes = bytes, loadFiles = files; let tap = null; if (has('tap')) { await p.waitForTimeout(+val('tap', 300) || 300); if (val('cpu') === 'tap') { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 500 }); await cdp.send('Profiler.start'); } const t = await p.evaluate('performance.now()'); if (K.touch) await p.touchscreen.tap(K.w / 2, K.h * .6); else await p.mouse.click(K.w / 2, K.h * .6); tap = await p.evaluate((t) => new Promise((ok) => { const f = () => { if (game.run.active) requestAnimationFrame(() => ok([Math.round(performance.now()), Math.round(performance.now() - t)])); else requestAnimationFrame(f); }; f(); }), t); if (val('cpu') === 'tap') console.log(cpuTable((await cdp.send('Profiler.stop')).profile)); await p.evaluate(() => { try { game.setAuto?.(true); } catch {} }); } const L = await p.evaluate(() => ({ ...window.__perf, programs: game.renderer.info.programs.length, marks: game.debug.marks, warm: game.debug.warm || null, gpu: (() => { const g = game.renderer.getContext(), e = g.getExtension('WEBGL_debug_renderer_info'); return e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : ''; })() }));
    await p.waitForTimeout(700); const heap0 = await p.evaluate('performance.memory.usedJSHeapSize');
    if (val('cpu') === 'play') { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 500 }); await cdp.send('Profiler.start'); } if (has('alloc')) await cdp.send('HeapProfiler.startSampling', { samplingInterval: 8192, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true });
    const S = await p.evaluate((ms) => new Promise((ok) => { const P = window.__perf, G = game, T = [], D = [], C = []; const L0 = P.long.length; P.frames = []; const t = performance.now(); (function f() { const r = G.renderer.info.render; T.push(r.triangles); D.push(r.calls); if (G.debug.ft.last) C.push(G.debug.ft.last); if (performance.now() - t < ms) requestAnimationFrame(f); else ok({ frames: P.frames, T, D, C, long: P.long.slice(L0), programs: G.renderer.info.programs.length, dpr: G.renderer.getPixelRatio(), scale: G.post?.scale, heap: performance.memory.usedJSHeapSize, geo: G.renderer.info.memory.geometries, tex: G.renderer.info.memory.textures, errors: Object.entries(G.debug.errors || {}).map(([k, v]) => k + ' x' + v.n + ' ' + v.first.slice(0, 160)) }); })(); }), secs * 1000);
    if (val('cpu') === 'play') { const { profile } = await cdp.send('Profiler.stop'); console.log(cpuTable(profile)); } if (has('alloc')) { const { profile } = await cdp.send('HeapProfiler.stopSampling'); console.log(allocTable(profile)); }
    if (has('programs')) console.log(await p.evaluate(fs.readFileSync(new URL('./owners.js', import.meta.url), 'utf8')));
    if (val('shot')) await p.screenshot({ path: `shots/${val('shot')}-${name}.jpg`, type: 'jpeg', quality: 80, timeout: 45000 });
    const before = L.long.filter(([t]) => t < L.go), kb = (n) => (n / 1024).toFixed(0);
    Object.assign(out, { when: new Date().toISOString(), name, q, paint: L.paint, playable: L.go, blocks: before.length, longest: Math.max(0, ...before.map((x) => x[1])), frozen: Math.max(0, ...L.gaps.map((x) => x[1])), programs: L.programs, programsAfter: S.programs, kb: Math.round(loadBytes / 1024), tris: Math.round(pct(S.T, .5)), trisMax: Math.max(...S.T), calls: pct(S.D, .5), callsMax: Math.max(...S.D), p50: pct(S.frames, .5), p95: pct(S.frames, .95), cpu50: pct(S.C, .5), cpu95: pct(S.C, .95), heap: S.heap });
    console.log(`\n${name.toUpperCase()} quality ${q}, ${K.w}x${K.h}${K.slow > 1 ? ', processor ' + K.slow + 'x slower' : ''}   ${L.gpu.slice(0, 70)}
  first movement    ${L.paint} ms${net ? '   (connection ' + net + ' Mbit/s, 150 ms delay)' : ''}
  title, playable   ${(L.go / 1000).toFixed(1)} s${film.length ? '   pictures at ' + film.join(', ') + ' s' : ''}${tap ? `\n  steerable flight  ${(tap[0] / 1000).toFixed(1)} s   (${tap[1]} ms after the tap)` : ''}
  page blocks       ${before.length} over 50 ms, longest ${top(before)}
  screen frozen     longest ${top(L.gaps)}
  steps             ${(L.marks || []).map(([n, t]) => n + ' ' + (t / 1000).toFixed(1)).join(', ')}
  warm-up           ${L.warm ? JSON.stringify(L.warm) : '-'}
  programs          ${L.programs} at the start, ${S.programs} after ${secs} s
  transfer          ${kb(loadBytes)} KB in ${loadFiles} files before the first flight, ${kb(bytes)} KB ${((Date.now() - t0) / 1000).toFixed(0)} s after opening the page   (${big.sort((a, b) => b[1] - a[1]).slice(0, 6).map(([u, s]) => u.split('/').pop() + ' ' + kb(s)).join(', ')})
  triangles         ${(out.tris / 1e3).toFixed(0)}k typical, ${(out.trisMax / 1e3).toFixed(0)}k highest
  draw calls        ${out.calls} typical, ${out.callsMax} highest     geometries ${S.geo}, textures ${S.tex}, pixel ratio ${S.dpr.toFixed(2)} x ${(S.scale ?? 1).toFixed(2)}
  frame time        ${out.p50.toFixed(1)} ms typical, ${out.p95.toFixed(1)} ms slow ones (95%), worst ${Math.max(...S.frames).toFixed(0)} ms     page work ${out.cpu50.toFixed(1)} / ${out.cpu95.toFixed(1)} ms
  hitches in play   ${top(S.long)}
  memory            ${(S.heap / 1048576).toFixed(0)} MB script heap (${((S.heap - heap0) / 1048576).toFixed(1)} MB change)${S.errors.length ? '\n  ERRORS ' + S.errors.join(' | ') : ''}   [${((Date.now() - t0) / 1000).toFixed(0)} s]`);
  } finally { await b.close(); }
  try { fs.mkdirSync('shots/perf', { recursive: true }); fs.appendFileSync(path.join('shots/perf', 'log.jsonl'), JSON.stringify({ label: val('label', ''), ...out }) + '\n'); } catch {}
  return out;
}
for (const k of which === 'both' ? ['phone', 'desktop'] : [which]) await one(k);
process.exit(0);

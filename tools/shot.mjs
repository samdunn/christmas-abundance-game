// node tools/shot.mjs <url> <out.png> [--w 1600] [--h 900] [--wait 1500] [--eval "js"] [--frames n --every ms] [--dpr 1]
// Screenshots through the installed Chrome with the real GPU. Prints console errors. With --frames it writes out-0.png, out-1.png...
import { launch } from './browser.mjs';
const a = process.argv.slice(2); const url = a[0], out = a[1];
const o = (k, d) => { const i = a.indexOf('--' + k); return i < 0 ? d : a[i + 1]; };
const w = +o('w', 1600), h = +o('h', 900), wait = +o('wait', 1500), frames = +o('frames', 1), every = +o('every', 200), ev = o('eval', ''), dpr = +o('dpr', 1);
const b = await launch();
try {
  const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: dpr });
  let n = 0; p.on('console', (m) => { if ((m.type() === 'error' || m.type() === 'warning') && n++ < 25) console.log('[' + m.type() + ']', m.text().slice(0, 600)); });
  p.on('pageerror', (e) => console.log('[pageerror]', String(e.stack || e).slice(0, 900)));
  p.on('requestfailed', (r) => console.log('[failed]', r.url())); p.on('response', (r) => { if (r.status() >= 400 && !r.url().includes('favicon')) console.log('[' + r.status() + ']', r.url()); });
  await p.goto(url, { waitUntil: 'load', timeout: 45000 });
  await p.waitForTimeout(wait);
  if (ev) { const r = await p.evaluate(ev); if (r !== undefined) console.log('eval:', typeof r === 'string' ? r : JSON.stringify(r)); await p.waitForTimeout(+o('after', 60)); }
  for (let i = 0; i < frames; i++) { const f = frames > 1 ? out.replace(/\.(png|jpe?g)$/, '-' + i + '.$1') : out; await p.screenshot({ path: f, timeout: 45000, ...(/\.jpe?g$/.test(f) ? { type: 'jpeg', quality: 88 } : {}) }); console.log('wrote', f); if (i < frames - 1) await p.waitForTimeout(every); }
} finally { await b.close(); }

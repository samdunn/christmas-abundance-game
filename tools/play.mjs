// node tools/play.mjs '<query>' <w>x<h>[@dpr][t] step step ...   steps: wait:ms  shot:name  eval:js  key:Code  down:Code  up:Code  click:x,y[,right]  drag:x0,y0,x1,y1,ms
import { launch } from './browser.mjs';
const [q, size, ...steps] = process.argv.slice(2); const m = /(\d+)x(\d+)(?:@([\d.]+))?(t?)/.exec(size); const base = process.env.BASE || 'http://localhost:5320/';
const b = await launch();
const c = await b.newContext({ viewport: { width: +m[1], height: +m[2] }, deviceScaleFactor: +(m[3] || 1), hasTouch: !!m[4], isMobile: !!m[4] }); const p = await c.newPage(); let n = 0;
p.on('console', (x) => { const t = x.text(); if ((x.type() === 'error' || x.type() === 'warning') && !/404/.test(t) && n++ < 14) console.log('[' + x.type() + ']', t.slice(0, 700)); }); p.on('pageerror', (e) => console.log('[pageerror]', String(e.stack || e).slice(0, 900)));
try {
  await p.goto(base + (q.startsWith('?') || !q ? q : '?' + q)); await p.waitForFunction('window.__ready', null, { timeout: 40000 });
  for (const s of steps) { const i = s.indexOf(':'), k = s.slice(0, i), v = s.slice(i + 1);
    if (k === 'wait') await p.waitForTimeout(+v); else if (k === 'shot') { await p.screenshot(/\.jpg$/.test(v) ? { path: 'shots/' + v, type: 'jpeg', quality: 88, timeout: 45000 } : { path: 'shots/' + v + '.png', timeout: 45000 }); console.log('shot', v); }
    else if (k === 'eval') { const r = await p.evaluate(v); if (r !== undefined && r !== null) console.log('=', typeof r === 'string' ? r : JSON.stringify(r)); }
    else if (k === 'key') await p.keyboard.press(v); else if (k === 'down') await p.keyboard.down(v); else if (k === 'up') await p.keyboard.up(v);
    else if (k === 'click') { const [x, y, r] = v.split(','); await p.mouse.click(+x, +y, { button: r === 'right' ? 'right' : 'left' }); } else if (k === 'tap') { const [x, y] = v.split(','); await p.touchscreen.tap(+x, +y); }
    else if (k === 'drag') { const [x0, y0, x1, y1, ms] = v.split(',').map(Number); await p.mouse.move(x0, y0); await p.mouse.down(); const N = 12; for (let j = 1; j <= N; j++) { await p.mouse.move(x0 + (x1 - x0) * j / N, y0 + (y1 - y0) * j / N); await p.waitForTimeout((ms || 300) / N); } await p.mouse.up(); } }
} finally { await b.close(); }

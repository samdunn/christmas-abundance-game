// node assets/ui/src/bake.mjs [name ...]   bakes the painted UI art to assets/ui/*.webp (needs the installed Chrome). --png also writes previews to shots/ui-*.png
import { need } from '../../../tools/local.mjs';
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const { chromium } = need('playwright-core');
const here = path.dirname(fileURLToPath(import.meta.url)), out = path.resolve(here, '..'), want = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--mute-audio'] });
try {
  const p = await b.newPage({ viewport: { width: 1200, height: 900 } });
  p.on('console', (m) => console.log('[' + m.type() + ']', m.text().slice(0, 500))); p.on('pageerror', (e) => console.log('[pageerror]', String(e.stack || e).slice(0, 1200)));
  await p.setContent('<!doctype html><body></body>');
  for (const f of ['paint.js', 'art-paper.js', 'art-stamps.js', 'art-portraits.js']) if (fs.existsSync(path.join(here, f))) await p.addScriptTag({ path: path.join(here, f) });
  const names = (await p.evaluate(() => Object.keys(ART))).filter((n) => !want.length || want.some((w) => n === w || n.startsWith(w + '-') || (w.endsWith('*') && n.startsWith(w.slice(0, -1)))));
  for (const n of names) { const r = await p.evaluate(async (n) => { const a = ART[n]; const c = await a.draw(); return encode(c, a.max, a.qMin ?? .1, a.qMax ?? .93, !!a.lossless); }, n);
    const f = path.join(out, n + '.webp'), t = path.join(out, '.' + n + '.tmp'); fs.writeFileSync(t, Buffer.from(r.b64, 'base64')); fs.renameSync(t, f); console.log(n, r.size, 'bytes q', r.q);
    if (process.argv.includes('--png')) { const u = await p.evaluate(() => window.LAST?.toDataURL('image/png')); if (u) fs.writeFileSync(path.resolve(here, '../../../shots/ui-' + n + '.png'), Buffer.from(u.split(',')[1], 'base64')); } }
} finally { await b.close(); }

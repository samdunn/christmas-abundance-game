// The pictures in the sleigh picker: assets/sleighs/<id>.webp, 720 x 450, see-through background, drawn from the game's own models. Run again whenever a look changes.
//   node tools/sleigh-pictures.mjs            all nine
//   node tools/sleigh-pictures.mjs boston,paris [front|right] [folder]
import fs from 'node:fs'; import path from 'node:path'; import { launch } from './browser.mjs';
const [, , ids = 'all', view = 'right', dir = 'assets/sleighs'] = process.argv, root = path.resolve(import.meta.dirname, '..'); const b = await launch();
try {
  const p = await b.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }); p.on('pageerror', (e) => { console.log('[pageerror]', String(e.stack || e).slice(0, 700)); process.exitCode = 1; }); p.on('console', (m) => { if (m.type() === 'warning') console.log(m.text().slice(0, 300)); });
  await p.goto(`http://localhost:5320/dev/sleighs.html?ids=${ids}&views=front&q=2&pictures=${view}`, { waitUntil: 'load', timeout: 45000 }); await p.waitForFunction('window.__sheet', null, { timeout: 60000 });
  for (const [id, u] of Object.entries(await p.evaluate('window.pictures'))) { const d = Buffer.from(u.split(',')[1], 'base64'), f = path.resolve(root, dir, id + '.webp'); fs.writeFileSync(f, d); console.log(id.padEnd(10), (d.length / 1024).toFixed(1) + ' KB'); }
} finally { await b.close(); }

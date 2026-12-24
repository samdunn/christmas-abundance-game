// node tools/publish.mjs [folder of the samdunn.org copy]   puts the finished site build (node tools/build.mjs --site) into its public/santa. Commits and pushes nothing.
// The folder of the version that was live before stays, so pages that are still open can load the rest of their files.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { local } from './local.mjs';
const from = fileURLToPath(new URL('../dist/santa/', import.meta.url)), site = process.argv[2] || local.site || '.', to = path.join(site, 'public', 'santa');
if (!fs.existsSync(path.join(from, 'index.html'))) throw new Error('no build yet: node tools/build.mjs --site'); if (!fs.existsSync(path.join(site, 'next.config.js'))) throw new Error('not the website: ' + site);
const isV = (n) => /^v-[a-z0-9]+$/.test(n), fresh = fs.readdirSync(from).filter(isV), old = fs.existsSync(to) ? fs.readdirSync(to).filter((n) => isV(n) && !fresh.includes(n)) : [];
const live = (fs.existsSync(path.join(to, 'index.html')) && fs.readFileSync(path.join(to, 'index.html'), 'utf8').match(/v-[a-z0-9]+/)?.[0]) || null;
for (const n of old) if (n !== live && !fresh.includes(live)) /* the same version again: the one before stays for open tabs */ fs.rmSync(path.join(to, n), { recursive: true });
fs.cpSync(from, to, { recursive: true }); const files = fs.readdirSync(to, { recursive: true }).map((n) => path.join(to, n)).filter((f) => fs.statSync(f).isFile());
console.log('public/santa:', files.length, 'files,', (files.reduce((s, f) => s + fs.statSync(f).size, 0) / 1e6).toFixed(1), 'MB, new', fresh.join(' '), live && !fresh.includes(live) ? 'kept ' + live : '');

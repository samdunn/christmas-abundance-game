// node tools/build.mjs            -> dist/plain/    works from any folder of any web server
// node tools/build.mjs --site     -> dist/santa/    copy it to public/santa of samdunn.org, which serves it at /santa (no slash at the end)
//   index.html (small, never cached) and one folder v-<hash of what is in it>/ with everything else (safe to cache for a year)
// options: --base /santa/   --out <folder>          try it with: node tools/site.mjs
import { need } from './local.mjs'; import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib'; import crypto from 'node:crypto'; import { fileURLToPath, pathToFileURL } from 'node:url';
const BASE = '/santa/', ORIGIN = 'https://www.samdunn.org';
const args = process.argv.slice(2), arg = (k, d) => { const i = args.indexOf('--' + k); return i < 0 ? d : args[i + 1]; }, site = args.includes('--site');
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), base = arg('base', site ? BASE : './'), out = path.resolve(arg('out', path.join(root, 'dist', site ? 'santa' : 'plain')));
const { pack, unpack } = await import(pathToFileURL(path.join(root, 'src/core/pack.js')).href); const { GAME } = await import(pathToFileURL(path.join(root, 'src/core/name.js')).href), { SANTAS } = await import(pathToFileURL(path.join(root, 'src/hero/santas.js')).href); const unix = (p) => p.replace(/\\/g, '/'), rel = (p) => unix(path.relative(root, p));
const esbuild = need('esbuild');
const files = new Map(); // path inside the version folder -> bytes

// ---------- code: split, so that music, voices, the globe and the other places are fetched when they are needed
// every module keeps its own address (../src/ui/hud.js seen from app/), so `new URL('../../assets/x', import.meta.url)` means the same here as in development
// everything the first flight needs goes into one file: its lazy import()s become plain ones, so a phone asks once instead of forty times
const LATER = /src\/(ui\/(briefing|endcard|garage)|hero\/(sleigh-look|sleigh-paint|sleighs\/(?!index))|audio\/(music|voice|combo-sfx)|world\/places\/|core\/bake-jobs)/;
const early = (file, s) => { if (LATER.test(rel(file))) return s; const L = []; s = s.replace(/import\('(\.[^']+)'\)/g, (all, p) => { if (LATER.test(rel(path.resolve(path.dirname(file), p)))) return all; if (!L.includes(p)) L.push(p); return `Promise.resolve(__early${L.indexOf(p)})`; }); return L.map((p, i) => `import * as __early${i} from '${p}';`).join('') + s; };
const plugin = { name: 'santa', setup(b) {
  b.onResolve({ filter: /^three\/addons\// }, (a) => ({ path: path.join(root, 'vendor/jsm', a.path.slice('three/addons/'.length)) }));
  b.onLoad({ filter: /[\\/]src[\\/].*\.js$/ }, (a) => { const s = early(a.path, fs.readFileSync(a.path, 'utf8')); return { loader: 'js', contents: s.replaceAll('import.meta.url', `new URL('../${rel(a.path)}', import.meta.url).href`) }; });
} };
const r = await esbuild.build({ entryPoints: { main: path.join(root, 'src/main.js') }, bundle: true, splitting: true, format: 'esm', minify: true, target: ['es2022', 'safari15'], absWorkingDir: root, outdir: path.join(root, 'app'), chunkNames: 'c-[hash]', write: false, metafile: true, logLevel: 'warning', legalComments: 'eof', define: { __PACKED__: 'true' }, alias: { three: path.join(root, 'vendor/three.module.js') }, plugins: [plugin] });
for (const f of r.outputFiles) files.set(rel(f.path), Buffer.from(f.contents));
// the worker (src/core/bakery.js) in one file; the same work for browsers without one is a chunk of its own that nobody else fetches
const wk = await esbuild.build({ entryPoints: [path.join(root, 'src/core/bake-worker.js')], bundle: true, format: 'iife', minify: true, target: ['es2022', 'safari15'], outdir: path.join(root, 'src/core'), write: false, absWorkingDir: root, logLevel: 'warning', legalComments: 'eof' }); files.set('src/core/bake-worker.js', Buffer.from(wk.outputFiles[0].contents));
const css = await esbuild.build({ entryPoints: fs.readdirSync(path.join(root, 'src/ui')).filter((f) => f.endsWith('.css')).map((f) => path.join(root, 'src/ui', f)), bundle: false, minify: true, outdir: path.join(root, 'src/ui'), write: false, absWorkingDir: root, logLevel: 'warning', target: ['safari15'] });
for (const f of css.outputFiles) files.set(rel(f.path), Buffer.from(f.contents));

// ---------- pictures, models, voices: only finished files
const has = (p) => fs.existsSync(path.join(root, p)), skip = (p) => (p.endsWith('.glb') && has(p.replace('.glb', '-q2.glb'))) || /\/src\/|_wip\.|\/\.|\.(blend\d?|psd|md|tmp|py|mjs|js|txt|log)$/.test(p) || (/^assets\/ui\/logo[^/]*$/.test(p) && !Object.values(GAME).includes(p));
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((f) => f.isDirectory() ? walk(path.join(d, f.name)) : [path.join(d, f.name)]);
// ... that the game asks for: the folder and the name (without its number or quality) have to be mentioned in the code, the styles or a list
const words = [...walk(path.join(root, 'src')), ...walk(path.join(root, 'assets')).filter((f) => f.endsWith('.json') && f.includes('voice'))].filter((f) => /\.(js|css|json)$/.test(f)).map((f) => fs.readFileSync(f, 'utf8')).join('\n'), left = [];
const used = (p) => { const d = path.posix.dirname(p), n = path.posix.basename(p).replace(/\.\w+$/, '').replace(/-q\d.*$|\d+$/, ''); return /\/(icon|icon-180|santa-preview)\.\w+$/.test(p) || (words.includes(d) && words.includes(n)); };
for (const f of walk(path.join(root, 'assets'))) if (!skip(rel(f))) { if (used(rel(f))) files.set(rel(f), fs.readFileSync(f)); else left.push(rel(f)); }
if (left.length) console.log('not shipped, nothing asks for them: ' + left.join(', '));
// models: a packed copy for every browser that can unzip by itself (all since spring 2023), the plain file stays for the others
for (const [n, b] of [...files]) if (n.endsWith('.glb')) { const p = pack(new Uint8Array(b)); if (!p) continue; const again = pack(new Uint8Array(unpack(p))); if (Buffer.compare(Buffer.from(p), Buffer.from(again))) throw new Error('packing ' + n + ' is not stable'); files.set(n + '.pack', zlib.gzipSync(p, { level: 9 })); if (/-q[12]\.glb$/.test(n) || has(n.replace('.glb', '-q0.glb'))) files.delete(n); } // machines that get quality 1 and 2 all have a current browser

// ---------- the version is the content
const names = [...files.keys()].sort(), h = crypto.createHash('sha256'); for (const n of names) h.update(n).update(files.get(n)); const ver = 'v-' + h.digest('hex').slice(0, 10), at = base + ver + '/';

// ---------- what the first playable frame needs: main.js, what it imports, and the modules it asks for while it starts
const O = r.metafile.outputs, first = new Set();
(function need(p) { if (first.has(p) || !O[p]) return; first.add(p); for (const i of O[p].imports) if (i.kind !== 'dynamic-import' || !LATER.test(O[i.path]?.entryPoint || '')) need(i.path); })('app/main.js');
for (const n of names) if (/\.(css|pack|bin|webp|svg|ttf|woff2|jpg|png)$/.test(n) && !/-q[12]\.|residents\.glb|-plain\.bin|briefing\.css|endcard\.css|garage\.css|\/sleighs\/|\/santas\/|santa-preview|cloud-logo|\/icon[.-]|\/voice\//.test(n)) first.add(n);
first.add('src/core/bake-worker.js'); const still = new Set(); (function chain(p) { if (still.has(p)) return; still.add(p); for (const i of O[p].imports) if (i.kind === 'import-statement') chain(i.path); })('app/main.js');

// ---------- the page
const esc = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'); const page = fs.readFileSync(path.join(root, 'index.html'), 'utf8'); const desc = /name="description" content="([^"]*)"/.exec(page)[1];
const swap = (s, a, b) => { const t = s.replace(a, () => b); if (t === s) throw new Error('index.html has changed, not found: ' + a); return t; };
const icon = files.has('assets/ui/icon.svg') ? '' : `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'><rect width='64' height='64' rx='14' fill='#0b1536'/><path d='M12 27h40v27H12z' fill='#c4202b'/><path d='M9 19h46v11H9z' fill='#e0323c'/><path d='M27 19h10v35H27z' fill='#ffcf5c'/><path d='M32 19C22 19 17 8 24 7s8 12 8 12 1-13 8-12 2 12-8 12z' fill='none' stroke='#ffcf5c' stroke-width='4'/></svg>`;
let head = `<link rel="icon" type="image/svg+xml" href="${icon ? 'data:image/svg+xml,' + encodeURIComponent(icon) : at + 'assets/ui/icon.svg'}">\n${files.has('assets/ui/icon-180.png') ? `<link rel="apple-touch-icon" href="${at}assets/ui/icon-180.png">\n` : ''}<meta property="og:type" content="website">\n<meta property="og:title" content="${esc(GAME.name)}">\n<meta property="og:description" content="${desc}">\n`;
// the link preview. Apps keep old previews by address: a new picture or film gets a new name. X shows the wide picture only with the twitter lines
const SHOT = 'assets/ui/santa-preview.jpg', FILM = 'assets/ui/santa-preview.mp4', ALT = 'Santa in his sleigh, with golden clouds of presents going up behind him';
if (site) { if (files.has(SHOT)) head += `<meta property="og:site_name" content="samdunn.org">\n<meta property="og:image" content="${ORIGIN + at + SHOT}">\n<meta property="og:image:type" content="image/jpeg">\n<meta property="og:image:width" content="1200">\n<meta property="og:image:height" content="630">\n<meta property="og:image:alt" content="${ALT}">\n<meta name="twitter:card" content="summary_large_image">\n<meta name="twitter:title" content="${esc(GAME.name)}">\n<meta name="twitter:description" content="${desc}">\n<meta name="twitter:image" content="${ORIGIN + at + SHOT}">\n<meta name="twitter:image:alt" content="${ALT}">\n`; else console.warn('! ' + SHOT + ' is not there yet: no picture when the link is shared'); if (files.has(FILM)) head += `<meta property="og:video" content="${ORIGIN + at + FILM}">\n<meta property="og:video:secure_url" content="${ORIGIN + at + FILM}">\n<meta property="og:video:type" content="video/mp4">\n<meta property="og:video:width" content="1200">\n<meta property="og:video:height" content="630">\n`; head += '<script defer src="/analytics.js"></script>\n'; }
let html = swap(page, /<script type="importmap">.*?<\/script>\n?/s, ''); html = swap(html, /<title>.*?<\/title>/, `<title>${esc(GAME.name)}</title>`); html = swap(html, '</head>', head + '</head>'); html = swap(html, "import('./src/main.js')", `import('${at}app/main.js')`); html = swap(html, 'href="./src/ui/ui.css"', `href="${at}src/ui/ui.css"`);
// what the loading screen fetches and counts: the code first, then the models for each quality level. [file, bytes, bytes on the way]
const sentAs = (n) => zlib.brotliCompressSync(files.get(n), { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 } }).length;
const sized = (n) => { if (!files.has(n)) throw new Error('missing: ' + n); return [n, files.get(n).length]; };
const list = { at, js: [...still].map((n) => [n, files.get(n).length, sentAs(n)]), q: [0, 1, 2].map((q) => [`assets/sleigh-q${q}.bin`, `assets/santa-q${q}.glb.pack`, `assets/reindeer-q${q}.glb.pack`, `assets/residents${['-q0', '-q1', ''][q]}.glb.pack`].map((n) => sized(n))), santa: Object.fromEntries(SANTAS.slice(1).map((s) => [s.id, [0, 1, 2].map((q) => sized(`assets/${s.file}-q${q}.glb.pack`))])), key: GAME.slug + ':santas' }; // santa: the one this player picked comes instead of the classic one
html = swap(html, '<!--files-->', `<script>window.__files=${JSON.stringify(list)}</script>`);
{ const J = JSON.parse(files.get(GAME.parts)); for (const k of [1, 2]) html = html.replace(new RegExp(`(<path id="w${k}" d=")[^"]*`), (all, a) => a + J['row' + k].map((p) => p.d).join('')); } // the lettering of the loading screen is always the one of the title
html = swap(html, 'role="status"', `role="status" aria-label="${esc(GAME.name)}"`); if (/["'(]\.\//.test(html) && site) throw new Error('index.html still has a relative address');

// ---------- nothing old, nothing private
const bad = [...files, ['index.html', Buffer.from(html)]].filter(([, b]) => /sleigh.?hard/i.test(b.toString('latin1'))).map(([n]) => n); if (bad.length) { console.error('STOP: the old name is still in', bad.join(', ')); process.exit(1); }
if (names.some((n) => n.endsWith('.map'))) throw new Error('source map in the build');

fs.mkdirSync(out, { recursive: true }); for (const f of fs.readdirSync(out)) if (/^v-[0-9a-f]+$/.test(f) || f === 'index.html') fs.rmSync(path.join(out, f), { recursive: true, force: true });
for (const [n, b] of files) { const d = path.join(out, ver, n); fs.mkdirSync(path.dirname(d), { recursive: true }); fs.writeFileSync(d, b); } fs.writeFileSync(path.join(out, 'index.html'), html);

// ---------- sizes. "sent" = after the server's compression (text only)
const kb = (n) => (n / 1024).toFixed(0).padStart(7), sent = (n, b) => /\.(js|css|json|svg|html|ttf)$/.test(n) ? zlib.brotliCompressSync(b, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 } }).length : b.length;
const what = (n) => O[n] ? path.basename(O[n].entryPoint || Object.entries(O[n].inputs).sort((a, b) => b[1].bytesInOutput - a[1].bytesInOutput)[0]?.[0] || '') : ''; const rows = names.map((n) => [n, files.get(n).length, sent(n, files.get(n)), first.has(n)]); rows.push(['index.html', html.length, sent('index.html', Buffer.from(html)), true]);
console.log('   size    sent  first'); for (const [n, a, b, f] of [...rows].sort((x, y) => y[2] - x[2]).filter((x) => x[2] > 12e3)) console.log(kb(a) + ' ' + kb(b) + '   ' + (f ? 'yes' : ' - ') + '   ' + n + (what(n) ? '  (' + what(n) + ')' : ''));
const sum = (L, i) => (L.reduce((s, x) => s + x[i], 0) / 1048576).toFixed(2); const F = rows.filter((x) => x[3]);
console.log(`everything       ${sum(rows, 1)} MB, sent ${sum(rows, 2)} MB, ${rows.length} files\nfirst download   ${sum(F, 1)} MB, sent ${sum(F, 2)} MB, ${F.length} files (until the first playable frame)\nindex.html       ${(html.length / 1024).toFixed(1)} KB\n${unix(out)}/  ->  ${site ? ORIGIN + base.replace(/\/$/, '') : base}   version ${ver}`);

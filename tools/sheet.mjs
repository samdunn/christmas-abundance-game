// node tools/sheet.mjs out a.jpg,b.jpg,... [columns] [width]   -> shots/out.jpg   (no browser needed)
import { need } from './local.mjs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const sharp = need('sharp'), DIR = fileURLToPath(new URL('../shots/', import.meta.url));
const [out, list, cols = '3', width = '1500'] = process.argv.slice(2), files = list.split(',').map((f) => path.join(DIR, /\.\w+$/.test(f) ? f : f + '.jpg')), C = Math.min(+cols, files.length), G = 6, w = Math.floor((+width - G * (C - 1)) / C);
const pics = await Promise.all(files.map((f) => sharp(f).resize(w).jpeg({ quality: 90 }).toBuffer({ resolveWithObject: true })));
const rows = []; for (let i = 0; i < pics.length; i += C) rows.push(Math.max(...pics.slice(i, i + C).map((p) => p.info.height)));
await sharp({ create: { width: w * C + G * (C - 1), height: rows.reduce((a, b) => a + b, 0) + G * (rows.length - 1), channels: 3, background: '#111' } }).composite(pics.map((p, i) => ({ input: p.data, left: (i % C) * (w + G), top: rows.slice(0, i / C | 0).reduce((a, b) => a + b + G, 0) }))).jpeg({ quality: 86 }).toFile(path.join(DIR, out + '.jpg')); console.log('sheet', out);

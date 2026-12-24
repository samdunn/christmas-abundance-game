// node tools/share.mjs <game picture> <logo|lettering|cloud-logo> <x> <y> <width> [zoom] [px 0..1] [py 0..1]  -> assets/ui/santa-preview.jpg  (1200x630, the picture people see when the link is shared)
// x, y, width in pixels of the 1200x630 picture. The result is committed.
import { need } from './local.mjs'; import fs from 'node:fs';
const sharp = need('sharp'); const UI = new URL('../assets/ui/', import.meta.url);
const [src, name = 'logo', xs = '600', ys = '40', ws = '560', zoom = '1', px = '.5', py = '.5'] = process.argv.slice(2), W = 1200, H = 630;
if (src) {
  const logo = fs.readFileSync(new URL(name + '.svg', UI), 'utf8'), vb = logo.match(/viewBox="([^"]+)"/)[1].split(/\s+/).map(Number), lw = +ws, lh = Math.round(lw * vb[3] / vb[2]), x = +xs, y = +ys;
  const mark = await sharp(Buffer.from(logo.replace('<svg ', `<svg width="${lw}" height="${lh}" `))).png().toBuffer();
  // soft dark pool behind the lettering: its own shape, blurred, in night blue
  const alpha = await sharp({ create: { width: W, height: H, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite([{ input: mark, left: x, top: y + 5 }]).png().toBuffer();
  const dark = async (r, k) => { const a = await sharp(alpha).extractChannel('alpha').blur(r).linear(k, 0).raw().toBuffer(); return sharp({ create: { width: W, height: H, channels: 3, background: '#060b26' } }).joinChannel(a, { raw: { width: W, height: H, channels: 1 } }).png().toBuffer(); };
  const m = await sharp(src).metadata(), k = Math.max(W / m.width, H / m.height) * +zoom, bw = Math.ceil(m.width * k), bh = Math.ceil(m.height * k);
  await sharp(await sharp(src).resize(bw, bh).toBuffer()).extract({ left: Math.round((bw - W) * +px), top: Math.round((bh - H) * +py), width: W, height: H }).composite([{ input: await dark(26, .9) }, { input: await dark(8, .7) }, { input: mark, left: x, top: y }]).jpeg({ quality: 86, mozjpeg: true }).toFile(new URL('santa-preview.jpg', UI).pathname.slice(1));
}
console.log('santa-preview.jpg', fs.statSync(new URL('santa-preview.jpg', UI)).size);

// Santa as the player sees him: node tools/check/santa-view.mjs <label> [390x844@2t] [q] [query]
//   -> shots/santa/<label>-play0..3.jpg (whole pictures from the flight), <label>-acts.jpg (cut-outs around him, one row per move, 1/15 s apart)
// The flight is stepped by hand with a fixed seed and drawn at every step, so two versions of him can be laid side by side.
import fs from 'node:fs'; import { launch } from '../browser.mjs';
const [label, size = '390x844@2t', q = '0', extra = ''] = process.argv.slice(2), m = /(\d+)x(\d+)(?:@([\d.]+))?(t?)/.exec(size), base = process.env.BASE || 'http://localhost:5320/', W = +m[1], H = +m[2], only = process.env.ONLY;
const b = await launch(); try {
  const c = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: +(m[3] || 1), hasTouch: !!m[4], isMobile: !!m[4] }), p = await c.newPage(); p.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0, 400))); p.on('console', (x) => { if (x.type() === 'error' && !/404/.test(x.text())) console.log('[error]', x.text().slice(0, 300)); });
  await p.addInitScript('{let s=77;Math.random=()=>{s=(s*16807)%2147483647;return s/2147483647}}'); await p.goto(`${base}?play&seed=11&q=${q}&dpr=${m[3] || 1}&forks=0${extra}`); await p.waitForFunction('window.__ready', null, { timeout: 60000 }); await p.waitForTimeout(1500);
  await p.evaluate(() => { const g = game; g.debug.hold = true; const R = g.renderer.domElement;
    window.go = (s, each) => { for (let i = 0; i < Math.round(s * 60); i++) { each && each(i); g.debug.step(1 / 60); if (i % 2) g.post.render(1 / 30); } g.post.render(1 / 60); };
    window.cut = (sheet, x, y, w, h, zoom) => { const v = g.hero.santa.group.getWorldPosition(new g.THREE.Vector3()); v.y += .7; const s = g.debug.screen(v), k = R.width / innerWidth, a = w / zoom * k, c = h / zoom * k; sheet.drawImage(R, s.x * k - a / 2, s.y * k - c * .55, a, c, x, y, w, h); };
    window.steer = (x) => { const S = g.run.sleigh; if (window.sx === undefined) window.sx = S.pos.x; g.input.x !== undefined; window.want = x; }; });
  const shot = async (n) => fs.writeFileSync(`shots/santa/${label}-play${n}.jpg`, await p.screenshot({ type: 'jpeg', quality: 90 }));
  if (only !== 'acts') {
    await p.evaluate(() => go(3)); await shot(0);                                                                        // straight and quiet
    await p.evaluate(() => { game.setAuto(true, .97); go(2.2); }); await shot(1);                                         // working
    await p.evaluate(() => { game.setAuto(false); go(1.5); const h = game.route.houses.find((h) => game.run.sleigh.pos.z - h.chimney.z > 30); game.hero.toss('gift', h?.chimney); go(.24); }); await shot(2);
    await p.evaluate(() => { go(1.2); const h = game.route.houses.find((h) => game.run.sleigh.pos.z - h.chimney.z > 30); game.hero.toss('coal', h?.chimney); go(.3); }); await shot(3);
  }
  const url = await p.evaluate(async (zoom) => { const g = game, cv = document.createElement('canvas'), cw = 250, ch = 250, cols = 8, acts = ['drive', 'tossGift', 'tossCoal', 'fistPump', 'armsWide', 'steer'].filter((n) => n === 'drive' || n === 'steer' || g.hero.santa.actions.includes(n)); cv.width = cw * cols; cv.height = ch * acts.length; const x = cv.getContext('2d'); x.font = '14px sans-serif'; g.setAuto(false); go(1.5);
    for (let r = 0; r < acts.length; r++) { const n = acts[r]; go(1.1); if (n.startsWith('toss')) { const h = g.route.houses.find((h) => g.run.sleigh.pos.z - h.chimney.z > 30); g.hero.toss(n === 'tossCoal' ? 'coal' : 'gift', h?.chimney); } else if (n !== 'drive' && n !== 'steer') g.hero.play(n);
      for (let i = 0; i < cols; i++) { go(1 / 15, () => { if (n === 'steer') dispatchEvent(new KeyboardEvent(i < 4 ? 'keydown' : 'keyup', { code: 'ArrowRight', key: 'ArrowRight' })); }); cut(x, i * cw, r * ch, cw, ch, zoom); x.fillStyle = '#fff'; x.fillText(n + ' ' + ((i + 1) / 15).toFixed(2), i * cw + 6, r * ch + 16); } }
    return cv.toDataURL('image/jpeg', .9); }, W < H ? 2.6 : 1.9);
  if (only !== 'play') fs.writeFileSync(`shots/santa/${label}-acts.jpg`, Buffer.from(url.split(',')[1], 'base64')); console.log('errors', await p.evaluate('JSON.stringify(game.debug.errors)'));
} finally { await b.close(); } process.exit(0);

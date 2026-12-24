// One shared, queued way to start the test browser: at most SLOTS (one) 3D window at a time on this machine, profiles and temp files in the folder tools/local.mjs names.
// First come, first served. LEAD=1 goes to the front of the queue (only for the person who puts the pieces together).
// FLAT=1 node tools/shot-many.mjs ...  for pages without 3D (logo, fonts, medals, end card): drawn without the graphics card, own queue with two places.
// Compiled shaders are kept between runs (much faster start); COLD=1 or launch(args, { cold: true }) starts like a first visit.
import { TEMP as T, need } from './local.mjs'; import { execFileSync } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path';
const WIN = process.platform === 'win32', S = T + '/slots', FLAT = !!process.env.FLAT, SLOTS = FLAT ? 2 : 1, KIND = FLAT ? 'flat' : '';
try { fs.mkdirSync(T + '/tmp', { recursive: true }); fs.mkdirSync(S, { recursive: true }); process.env.TEMP = process.env.TMP = path.normalize(T + '/tmp'); } catch {}
const { chromium } = need('playwright-core'), CHROME = process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }; // CHROME=<path> for another Chromium
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } }, drop = (f) => { try { fs.unlinkSync(f); } catch {} };
let mine = null, ticket = null; const free = () => { if (ticket) drop(ticket); if (mine) drop(mine); mine = ticket = null; }; process.on('exit', free); for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => { free(); process.exit(1); });
// somebody plays a real game on this PC: our 3D windows wait. Two at once make it stutter, and that is how the graphics card hung on 2026-12-23
const PLAYING = /^"(FortniteClient[^"]*|RocketLeague|cs2|VALORANT[^"]*|r5apex[^"]*|cod|Minecraft[^"]*|GTA5[^"]*|eldenring|Cyberpunk2077)\.exe"/im;
export const busyWithGame = () => { try { return PLAYING.exec(execFileSync('tasklist', ['/FO', 'CSV', '/NH'], { encoding: 'utf8', windowsHide: true }))?.[1] || ''; } catch { return ''; } };
export async function slot() {
  if (!FLAT) { const g = busyWithGame(); if (g) throw new Error('3D TESTS ARE PAUSED: ' + g + ' is open on this PC. Do work without a 3D window and try again later. Never go around this.'); }
  const t0 = Date.now(), pre = `wait${KIND}-`, name = `${pre}${process.env.LEAD ? 0 : 1}-${t0}-${process.pid}`; ticket = `${S}/${name}`; fs.writeFileSync(ticket, '');
  for (;;) {
    const line = fs.readdirSync(S).filter((n) => n.startsWith(pre)).sort().filter((n) => { if (alive(+n.split('-').pop())) return true; drop(`${S}/${n}`); return false; });
    if (line.indexOf(name) < SLOTS) for (let i = 0; i < SLOTS; i++) { const f = `${S}/${KIND}${i}.lock`; try { fs.writeFileSync(f, String(process.pid), { flag: 'wx' }); mine = f; drop(ticket); ticket = null; return; } catch { try { const pid = +fs.readFileSync(f, 'utf8'), age = Date.now() - fs.statSync(f).mtimeMs; if ((pid && !alive(pid)) || age > 150000) drop(f); } catch {} } }
    if (Date.now() - t0 > 300000) throw new Error('the test browser was busy for 5 minutes, try again later'); // never a second 3D window: that is what hung the graphics card
    await new Promise((r) => setTimeout(r, 200 + Math.random() * 150));
  }
}
const GPU = [...(WIN ? ['--use-angle=d3d11'] : []), '--enable-gpu', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader=false', '--autoplay-policy=no-user-gesture-required', '--mute-audio', '--disk-cache-size=1'];
const COLD = ['--disable-gpu-shader-disk-cache'], WARM = ['--gpu-disk-cache-dir=' + path.normalize(T + '/gpucache'), '--gpu-disk-cache-size-kb=262144'], PLAIN = ['--disable-gpu', '--mute-audio', '--autoplay-policy=no-user-gesture-required'];
export async function launch(extra = [], { cold = !!process.env.COLD } = {}) { await slot(); const b = await chromium.launch({ ...CHROME, headless: true, args: FLAT ? [...PLAIN, ...extra] : [...GPU, ...(cold ? COLD : WARM), ...extra] }); try { const cd = await b.newBrowserCDPSession(); await cd.send('Target.setDiscoverTargets', { discover: true }); cd.on('Target.targetCrashed', (e) => console.log('[page crashed] ' + e.status + ' ' + e.errorCode)); } catch { /* only for the reason */ } const close = b.close.bind(b); b.close = async () => { clearTimeout(kill); /* a long take opens the next one in the same process */ try { await close(); } finally { free(); } }; const kill = setTimeout(() => { console.log('browser ran over 140 s, closing it'); b.close().finally(() => process.exit(1)); }, 140000); kill.unref?.(); return b; }

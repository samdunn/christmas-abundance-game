// The packages and folders the tools need. Nothing here is part of the game.
// `npm install` is enough for the build and the browser checks. A machine that keeps things elsewhere says so in tools/local.json (not in git):
// { "modules": ["D:/other-project"],   folders whose node_modules are searched as well
//   "temp": "D:/temp/santa",           screenshots in progress, voice and film work files (default: a folder in the system's temp folder)
//   "ffmpeg": "D:/ffmpeg/bin",         folder of ffmpeg and ffprobe (default: whatever is on the PATH)
//   "kokoro": "D:/kokoro",             folder of the voice model
//   "site": "D:/website" }             where tools/publish.mjs puts the finished build
import { createRequire } from 'node:module'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const file = new URL('./local.json', import.meta.url), unix = (p) => p.replace(/\\/g, '/').replace(/\/$/, '');
export const local = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
export const TEMP = unix(local.temp || path.join(os.tmpdir(), 'christmas-abundance'));
export const program = (name) => (local.ffmpeg ? unix(local.ffmpeg) + '/' : '') + name + (process.platform === 'win32' ? '.exe' : '');
export function need(name) {
  for (const from of [import.meta.url, ...(local.modules || []).map((d) => path.join(d, 'package.json'))]) { const req = createRequire(from); try { req.resolve(name); } catch { continue; } return req(name); }
  throw new Error(`The package "${name}" is missing. Run: npm install` + (name === 'potrace' ? ' --no-save potrace' : ''));
}

// Blender without a window, in the same queue as the 3D test browser, so the two never run at once:  node tools/blend.mjs <blender arguments>
import { slot } from './browser.mjs'; import { spawn } from 'node:child_process';
await slot(); const p = spawn(process.env.BLENDER || 'C:/Program Files/Blender Foundation/Blender 5.1/blender.exe', ['-t', '8', ...process.argv.slice(2)], { stdio: 'inherit', windowsHide: true }); p.on('exit', (c) => process.exit(c ?? 1));

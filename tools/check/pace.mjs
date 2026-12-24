// node tools/check/pace.mjs   src/core/pace.js against made-up screens: how many pictures a second come out, and how even they are. No browser needed.
import { createPace } from '../../src/core/pace.js';
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647; let bad = 0;
// hz: the screen. work: ms the page needs for one picture (a longer one misses refreshes). shake: how far the times are off, ms
function run(name, { hz, work = 4, shake = .3, secs = 20, then = 0 }, want, even = 1.5) {
  const p = createPace(); let t = 0, free = 0, drawn = [], asked = 0; while (t < secs * 1000) { const f = then && t > secs * 500 ? then : hz; t += 1000 / f; if (t < free) continue; asked++; const now = t + (rnd() - .5) * shake; if (p.due(now)) { drawn.push(now); free = t + (typeof work === 'function' ? work(drawn.length) : work); } }
  const late = drawn.filter((x) => x > (then ? secs * 500 + 1500 : 3000)), gaps = late.slice(1).map((x, i) => x - late[i]), fps = 1000 * gaps.length / (late.at(-1) - late[0]), mean = 1000 / fps, off = gaps.filter((g) => Math.abs(g - mean) > even + shake).length / gaps.length;
  let lost = 0; if (then) { const mid = drawn.filter((x) => x > secs * 500 - 100 && x < secs * 500 + 1500); for (let i = 1; i < mid.length; i++) if (mid[i] - mid[i - 1] > 1000 / Math.min(hz, then) * 1.6 && mid[i] - mid[i - 1] > 25) lost++; }
  const ok = Math.abs(fps - want) < 1 && off < .02 && lost < 2; if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'BAD '} ${name.padEnd(44)} ${fps.toFixed(1)} a second (wanted ${want}), uneven ${(off * 100).toFixed(1)}%${then ? ', lost at the switch ' + lost : ''}`);
}
run('60 Hz', { hz: 60 }, 60); run('60 Hz, times off by up to 3 ms', { hz: 60, shake: 6 }, 60); run('59.94 Hz', { hz: 59.94 }, 59.94); run('75 Hz', { hz: 75 }, 75);
run('90 Hz', { hz: 90 }, 45); run('120 Hz', { hz: 120 }, 60); run('120 Hz, times off by up to 1 ms', { hz: 120, shake: 2 }, 60); run('144 Hz', { hz: 144 }, 48); run('165 Hz', { hz: 165 }, 55);
run('120 Hz, 11 ms of work', { hz: 120, work: 11 }, 60); run('60 Hz, 20 ms of work', { hz: 60, work: 20 }, 30); run('120 Hz, a hitch of 60 ms every 50 pictures', { hz: 120, work: (n) => n % 50 ? 6 : 60 }, 57.3, 60);
run('30 Hz (low power)', { hz: 30 }, 30); run('120 Hz, then the phone goes to 60', { hz: 120, then: 60 }, 60); run('60 Hz, then 120', { hz: 60, then: 120 }, 60); run('90 Hz, then 60', { hz: 90, then: 60 }, 60); run('144 Hz, then 60', { hz: 144, then: 60 }, 60); run('120 Hz, then 90', { hz: 120, then: 90 }, 45); run('90 Hz, times off by up to 1 ms', { hz: 90, shake: 2 }, 45); run('60 Hz, up to 3 ms off, 14 ms of work', { hz: 60, shake: 6, work: 14 }, 60);
process.exit(bad ? 1 : 0);

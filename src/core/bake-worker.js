// The other end of core/bakery.js. tools/build.mjs makes one file of it.
import { JOBS } from './bake-jobs.js';
const bytes = (o, L = new Set()) => { if (ArrayBuffer.isView(o)) L.add(o.buffer); else if (o && typeof o === 'object') for (const k in o) bytes(o[k], L); return L; }; // handed over, not copied
let last = Promise.resolve(); postMessage({ hello: 1 });
onmessage = ({ data: { id, name, args } }) => { last = last.then(async () => { try { const out = await JOBS[name](args); postMessage({ id, out }, [...bytes(out)]); } catch (e) { postMessage({ id, bad: String(e) }); } }); };

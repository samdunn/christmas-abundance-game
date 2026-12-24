// Every neighbourhood the player can pick after suburbia, best first. Nobody needs to edit this file: put your place in <id>.js with a
// default export and it shows up here. A file that is missing or broken is skipped, the others still load.
import { here } from '../../core/soon.js';
const FILES = [['paris', () => import('./paris.js')], ['tokyo', () => import('./tokyo.js')], ['santorini', () => import('./santorini.js')], ['australia', () => import('./australia.js')], ['boston', () => import('./boston.js')], ['newyork', () => import('./newyork.js')], ['hell', () => import('./hell.js')], ['heaven', () => import('./heaven.js')], ['moon', () => import('./moon.js')], ['elfvillage', () => import('./elfvillage.js')], ['northpole', () => import('./northpole.js')]];
const load = async ([id, get]) => { try { const m = await get(), p = m.default || m.place || m[id]; if (p && p.id && typeof p.houses === 'function') return p; console.info('place ' + id + ': no usable default export, skipped'); } catch (e) { console.info('place ' + id + ' skipped: ' + String(e).slice(0, 200)); } return null; };
export const PLACES = (await Promise.all(FILES.filter(([id]) => here(id)).map(load))).filter(Boolean);
export default PLACES;

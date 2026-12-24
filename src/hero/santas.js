// Every Santa there is. Looks only: they all throw, steer and score the same. id = the stop that unlocks him, file = his model in assets/ (assets/santas/ for the others), three sizes each.
// The models come from Sam's Codex sculpts (tools/blender/santa_export.py, then tools/hero-lod.mjs santa santa:<file name>). All of them share one skeleton, so src/hero/santa.js moves every one.
export const SANTAS = [
  { id: 'classic', name: 'The Original', file: 'santa' },
  { id: 'suburbia', name: 'Christmas Morning', file: 'santas/suburbia' },
  { id: 'paris', name: 'Père Pâtissier', file: 'santas/paris' },
  { id: 'boston', name: 'The Midnight Rider', file: 'santas/boston' },
  { id: 'tokyo', name: 'Tomorrow Racer', file: 'santas/tokyo' },
  { id: 'santorini', name: 'Captain Claus', file: 'santas/santorini' },
  { id: 'australia', name: 'Jacked Frost', file: 'santas/buff' },
  { id: 'newyork', name: 'Dept. of Cheer', file: 'santas/newyork' },
  { id: 'hell', name: 'Saint Cinder', file: 'santas/hell' },
  { id: 'heaven', name: 'The Nice List', file: 'santas/heaven' },
  { id: 'moon', name: 'First Contact', file: 'santas/moon' },
  { id: 'elfvillage', name: 'Relief Shift', file: 'santas/elfvillage' },
  { id: 'northpole', name: 'The Toymaker', file: 'santas/northpole' },
];
export const santaOf = (id) => SANTAS.find((s) => s.id === id) || SANTAS[0];
// who flies: ?santa=<id> in the address wins (for testing), then the player's choice, then the classic one
export function santaId(ctx) { let id = null; try { id = new URLSearchParams(location.search).get('santa'); } catch { /* no address */ } return santaOf(id && santaOf(id).id === id ? id : ctx.look?.santa).id; }
export const santaUrl = (id, q) => new URL(`../../assets/${santaOf(id).file}-q${q}.glb`, import.meta.url).href;

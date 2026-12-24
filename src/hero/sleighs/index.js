// Every sleigh there is. Looks only: they all fly, carry and score the same. id = the place that unlocks it, load() fetches its shape, paint and behaviour.
export const SLEIGHS = [
  { id: 'classic', name: 'Ginger Snap', load: null },
  { id: 'suburbia', name: 'The Family Wagon', load: () => import('./suburbia.js') },
  { id: 'paris', name: 'The Night Baker', load: () => import('./paris.js') },
  { id: 'tokyo', name: 'Midnight Express', load: () => import('./tokyo.js') },
  { id: 'santorini', name: 'High Tide', load: () => import('./santorini.js') },
  { id: 'australia', name: 'Surf Rescue', load: () => import('./australia.js') },
  { id: 'newyork', name: 'The Overtime Plow', load: () => import('./newyork.js') },
  { id: 'northpole', name: 'The First Sleigh', load: () => import('./northpole.js') },
  { id: 'boston', name: 'The Old North Express', load: () => import('./boston.js') },
];
export const sleighOf = (id) => SLEIGHS.find((s) => s.id === id) || SLEIGHS[0];
// which one to fly: ?sleigh=<id> in the address wins (for testing), then the player's choice, then the classic
export function sleighId(ctx) { let id = null; try { id = new URLSearchParams(location.search).get('sleigh'); } catch { /* no address */ } return sleighOf(id && sleighOf(id).id === id ? id : ctx.look?.sleigh).id; }

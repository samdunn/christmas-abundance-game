// What the worker can do: name -> (arguments, pace). pace is only there when the page does the job itself (core/bakery.js).
import { noise, smoke, noise3, puffs } from './bakers.js';
import { papers } from '../fx/bodies/papers.js';
import { paint, plan } from '../world/house-plan.js';
export const JOBS = {
  noise: () => noise(), smoke: ([size]) => smoke(size), noise3: ([n]) => noise3(n), puffs: ([size]) => puffs(size), papers: () => papers(),
  paint: ([size], pace) => paint(size, pace), plan: ([style, way, q], pace) => plan(style, way, q, pace),
};

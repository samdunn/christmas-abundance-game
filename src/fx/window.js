// A clear window through glitter, paper and smoke around the next house on the list. Only what is in front of that house gives way: the explosions keep
// their size and everything beside and behind it stays. Closed in hero shots and while the whole screen may go gold (run.bliss).
// uWin: centre x, y and radius in picture heights, w = how open. Shaders: WIN_GLSL, then multiply a blended colour by winK(depth), or discard a solid one when winK(depth) < winN().
import * as THREE from 'three';
import { toScreen } from '../core/bend.js';
export const uClr = { value: 1 }; // 1 while flying: whatever drifts in front of the lens shrinks away. 0 in hero shots. Set in cheer.js
export const uWin = { value: new THREE.Vector4(.8, .5, .2, 0) }, uWinD = { value: 60 }, uWinH = { value: 900 }, WINDOW = { uWin, uWinD, uWinH };
export const WIN_GLSL = /* glsl */`
uniform vec4 uWin; uniform float uWinD, uWinH;
float winK(float depth){ if (uWin.w < .01) return 1.; float r = length(gl_FragCoord.xy/uWinH - uWin.xy)/max(uWin.z, .01); return 1. - uWin.w*(1. - smoothstep(.55, 1., r))*(1. - smoothstep(uWinD - 8., uWinD + 1., depth)); }
float winN(){ return .02 + .96*fract(52.9829189*fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))); }
`;
const p = new THREE.Vector3(), sc = {}; let was = null;
export function updateWindow(ctx, rd) {
  const run = ctx.run, h = run.guide, W = innerWidth, H = innerHeight, v = uWin.value; let on = !!h && run.active && !ctx.chase?.hero?.on && !run.big && !(run.bliss > 0);
  if (h) {
    p.copy(h.chimney); p.y -= 3.6; toScreen(p, ctx.camera, W, H, sc); if (sc.behind || sc.dist > 125) on = false;
    if (!sc.behind) { const f = 1 / (2 * Math.tan(ctx.camera.fov * Math.PI / 360)), r = Math.min(.34, Math.max(.15, 12.5 * f / sc.dist)), k = v.w < .05 ? 1 : 1 - Math.exp(-(h === was ? 30 : 13) * rd); v.x += (sc.x / H - v.x) * k; v.y += (1 - sc.y / H - v.y) * k; v.z += (r - v.z) * k; uWinD.value += (sc.dist - uWinD.value) * k; if (Math.hypot(sc.x / H - v.x, 1 - sc.y / H - v.y) < .02) was = h; }
  }
  v.w += ((on ? .94 : 0) - v.w) * (1 - Math.exp(-(on ? 9 : 5) * rd));
}

// The snow globe: carved base with a flipping name plate, thick glass, liquid that lags behind, flakes and glitter, and the spring body that carries it all.
import * as THREE from 'three';
import { Clay, ROOM, paintMaterial, lin } from './clay.js';
import { makeRng } from '../../core/ctx.js';
export const CY = 1.18, R = 1; // height of the ball's centre above the desk, radius
const TAU = Math.PI * 2, clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;

// ------------------------------------------------------------------ base
export function baseGeometry(q) {
  const c = new Clay(), n = q ? 72 : 44, WOOD = 0x5e2416, DARK = 0x3d160d, BR = 0xe6ad4c;
  c.lathe([[.3, 0], [.985, 0], [1.005, .018], [1.005, .07], [.98, .09]], BR, { n, mt: 1, gl: .8, lo: .75, hi: 1.1 });
  c.lathe([[.98, .088], [.955, .1], [.95, .13], [.915, .16], [.885, .22], [.872, .3], [.88, .38], [.91, .44], [.93, .46]], WOOD, { n, gl: .55, lo: .6, hi: 1.2 });
  c.lathe([[.93, .458], [.955, .468], [.96, .492], [.945, .51]], BR, { n, mt: 1, gl: .85, lo: .8, hi: 1.15 }); c.lathe([[.945, .508], [.92, .535], [.88, .556], [.845, .566]], DARK, { n, gl: .5, lo: .8, hi: 1.3 }); c.lathe([[.85, .56], [.848, .59], [.828, .604], [.8, .604], [.785, .57]], BR, { n, mt: 1, gl: 1, lo: .9, hi: 1.2 });
  // brass studs on the foot, carved flutes on the waist, holly under the glass
  const m = q ? 40 : 26; for (let i = 0; i < m; i++) { const a = i / m * TAU; c.ball(.016, 0xffd37a, { at: [Math.sin(a) * 1.0, .046, Math.cos(a) * 1.0], n: 6, mt: 1, gl: 1 }); }
  const f = 28; for (let i = 0; i < f; i++) { const a = (i + .5) / f * TAU; if (Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) < .6) continue; c.push(0, 0, 0, a); c.ball(1, 0x6e2c1a, { at: [0, .3, .868], scl: [.062, .128, .024], n: 10, gl: .5, lo: .5, hi: 1.3 }); c.pop(); }
  const r = makeRng(12), h = q ? 64 : 44; for (let i = 0; i < h; i++) { const a = i / h * TAU + r() * .05; c.push(0, 0, 0, a); c.ball(1, [0x1f6b4a, 0x2e8b5c, 0x18553b][i % 3], { at: [0, .538 + (i % 2) * .016, .915], rot: [-.6, 0, (i % 2 ? 1 : -1) * (.7 + r() * .4)], scl: [.034, .078, .014], n: 6, gl: .5, lo: .8, hi: 1.3 }); if (i % 3 === 0) c.ball(.021, 0xe8262c, { at: [.02, .56, .925], n: 7, gl: .9, lo: .9, hi: 1.2 }); c.pop(); }
  for (const s of [-1, 1]) c.ball(.034, 0xffd37a, { at: [Math.sin(s * .57) * .955, .29, Math.cos(s * .57) * .955], n: 12, mt: 1, gl: 1 });
  return c;
}
export function plateGeometry() { const RR = 1.0, A = .485, h = .218, n = 14, g = new THREE.PlaneGeometry(1, h, n, 1), p = g.attributes.position, N = g.attributes.normal, mid = RR * (1 + Math.cos(A)) / 2; for (let i = 0; i < p.count; i++) { const a = p.getX(i) * 2 * A; p.setXYZ(i, Math.sin(a) * RR, p.getY(i), Math.cos(a) * RR - mid); N.setXYZ(i, Math.sin(a), 0, Math.cos(a)); } const k = p.count; g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(k * 3).fill(1), 3)); const M = new Float32Array(k * 3); for (let i = 0; i < k; i++) { M[i * 3 + 1] = .75; M[i * 3 + 2] = .5; } g.setAttribute('aM', new THREE.BufferAttribute(M, 3)); return g; }

// ------------------------------------------------------------------ glass: samples the inside through a lens, reflects the painted room, hides everything behind the storm
export function glassMaterial(U, q) {
  return new THREE.ShaderMaterial({ defines: { Q: q }, uniforms: { ...U },
    vertexShader: 'varying vec3 vP; void main(){ vec4 w = modelMatrix*vec4(position,1.); vP = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }',
    fragmentShader: /* glsl */`varying vec3 vP; uniform sampler2D tIn, tStorm; uniform mat4 uVP; uniform vec3 uC, uStLo, uStHi, uGlowC; uniform float uTime, uStorm, uSwirl, uShear, uGlass, uMag, uFlow, uLampOn, uGold;
      ${ROOM}
      void main(){
        vec3 V = normalize(cameraPosition - vP), N = normalize(vP - uC), toC = cameraPosition - uC; float D = length(toC); vec3 Z = toC/D, X = normalize(cross(vec3(0.,1.,0.), Z)), Y = cross(Z, X); float nv = clamp(dot(N, V), 0., 1.);
        // where this pixel sits on the visible disc, 0 middle .. 1 rim
        float Rs = D/sqrt(max(.02, D*D - 1.)); vec3 h = cameraPosition - V*(D/max(.05, dot(V, Z))) - uC; vec2 d = vec2(dot(h, X), dot(h, Y))/Rs; float r = min(1., length(d)); vec2 u = d/max(r, 1e-4);
        float bend = mix(.865, 1., smoothstep(.6, 1., r)); bend = mix(1., bend, uMag); 
        #define LOOK(k) (uVP*vec4(uC + (X*u.x + Y*u.y)*(r*(k)*Rs), 1.))
        vec4 a = LOOK(bend); vec2 uv = a.xy/a.w*.5 + .5; vec4 I = texture2D(tIn, uv);
        #if Q > 0
          float ca = .02*smoothstep(.55, 1., r)*uMag; vec4 b = LOOK(bend - ca); I.r = texture2D(tIn, b.xy/b.w*.5 + .5).r; b = LOOK(bend + ca); I.b = texture2D(tIn, b.xy/b.w*.5 + .5).b;
        #endif
        vec3 back = room(refract(-V, N, .7)*vec3(-1., -1., 1.), 3.2)*.55; vec3 c = I.rgb + (1. - clamp(I.a, 0., 1.))*back;
        // the storm
        if (uStorm > .004) { vec2 p = d*(1. + .45*r*r); float s = uSwirl + uShear*(1. - r*r); mat2 M = mat2(cos(s), -sin(s), sin(s), cos(s)); float s2 = uSwirl*.62 - uShear*.7*(1. - r) + 1.7; mat2 M2 = mat2(cos(s2), -sin(s2), sin(s2), cos(s2)); vec2 p1 = M*p, p2 = M2*p;
          float n = texture2D(tStorm, p1*.23 + vec2(.13, uTime*.021)).r*.6 + texture2D(tStorm, p2*.47 + vec2(uTime*.017, .4)).r*.4; vec4 f1 = texture2D(tStorm, p1*.62 + vec2(0., uTime*.05)), f2 = texture2D(tStorm, p2*1.05 + vec2(.3, uTime*.07));
          float cov = clamp((n + uStorm*1.75 - 1.)/.5, 0., 1.); cov = cov*cov*(3. - 2.*cov); float lamp = smoothstep(-1.1, .7, dot(d, normalize(vec2(-.72, .7)))); vec3 sn = mix(uStLo, uStHi, clamp(n*1.25 - .12 + lamp*.28, 0., 1.)); sn += vec3(1., .5, .16)*lamp*lamp*.34*uLampOn; sn *= mix(1., .5, smoothstep(.55, 1.02, r));
          float fl = f1.g*.55 + f2.g*.8; sn += vec3(.75, .85, 1.)*fl*.5; float gk = pow(.5 + .5*sin(uTime*7. + f2.b*50. + f1.b*30.), 5.); vec3 gd = vec3(1.6, .95, .3)*(f2.g*gk*2.6 + f1.g*pow(.5 + .5*sin(uTime*5.3 + f1.b*60.), 7.)*1.8)*uGold;
          c = mix(c, sn, cov) + gd*smoothstep(.0, .35, uStorm)*(.25 + .75*cov); }
        // body of the liquid: deeper towards the rim, one warm crescent where the ball focuses the lamp
        c *= mix(1., .5, smoothstep(.76, .985, r)*uGlass); float cr = smoothstep(.5, .93, dot(d, normalize(vec2(.66, -.75))))*smoothstep(1., .9, r); c += uGlowC*cr*.62*uLampOn*uGlass;
        // reflections: front face, then the fainter upside-down one from the back of the ball
        float F = .042 + .958*pow(1. - nv, 4.6); vec3 e = room(reflect(-V, N), 0.); vec3 Nb = normalize(Z*sqrt(max(0., 1. - r*r)) - X*d.x*.92 - Y*d.y*.92); vec3 e2 = room(reflect(-V, Nb), 1.2);
        c = mix(c, c*(1. - F) + e*F*1.55 + e2*.026, uGlass); float an = atan(d.y, d.x);
        // painted streaks along the glass
        float st = smoothstep(.035, .0, abs(r - .9))*smoothstep(.62, .1, abs(an - 2.42)); st += .6*smoothstep(.016, .0, abs(r - .845))*smoothstep(.34, .05, abs(an - 2.2)); c += vec3(1.5, .92, .46)*st*.62*uLampOn*uGlass; float s2b = smoothstep(.03, .0, abs(r - .915))*smoothstep(.5, .1, abs(an - .35)); c += vec3(.5, .74, 1.3)*s2b*.5*uGlass;
        float rim = pow(r, 26.); c = mix(c, vec3(.02, .025, .05), smoothstep(.95, .985, r)*.5*uGlass); c += rim*(vec3(1.5, .8, .32)*smoothstep(.1, 1., -d.x + d.y*.3)*uLampOn + vec3(.34, .56, 1.15)*smoothstep(-.1, 1., d.x))*.85*uGlass;
        c *= mix(1., mix(.42, 1., smoothstep(.0, .17, vP.y - (uC.y - .6))), uGlass); gl_FragColor = vec4(c, 1.); }` });
}
export function skyMaterial(U) {
  return new THREE.ShaderMaterial({ uniforms: { ...U, uTop: { value: new THREE.Color() }, uMid: { value: new THREE.Color() }, uLow: { value: new THREE.Color() }, uDay: { value: 0 }, uAur: { value: 0 } }, side: THREE.BackSide, depthWrite: false,
    vertexShader: 'varying vec3 vL; void main(){ vL = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: /* glsl */`varying vec3 vL; uniform vec3 uTop, uMid, uLow; uniform float uDay, uAur, uTime; uniform sampler2D tStorm; float h(vec2 p){ return fract(sin(dot(p, vec2(12.99, 78.23)))*43758.5); }
      void main(){ vec3 d = normalize(vL); float br = texture2D(tStorm, vec2(atan(d.x, -d.z)*.55, d.y*.5)).r - .4; float y = d.y + br*.13; vec3 c = mix(uLow, uMid, smoothstep(-.42, -.02, y)); c = mix(c, uTop, smoothstep(.0, .72, y)); c *= mix(.5, .8, uDay);
        vec2 g = vec2(atan(d.x, -d.z)*13., d.y*16.), i = floor(g), f = fract(g) - .5; float s = h(i); vec2 o = vec2(h(i + 3.1), h(i + 7.7))*.6 - .3; float st = smoothstep(.09, .0, length(f - o))*step(.72, s)*smoothstep(-.1, .3, d.y); c += st*(1. - uDay)*vec3(.9, 1., 1.3)*(.7 + .6*sin(uTime*2. + s*40.));
        float m = length(d.xy - vec2(-.4, .45)); if (uDay > .5) c += vec3(1.6, 1.15, .5)*smoothstep(.17, .13, length(d.xy - vec2(-.36, .46))) + vec3(1., .7, .25)*.5*exp(-length(d.xy - vec2(-.36, .46))*4.); else { c = mix(c, vec3(1.25, 1.32, 1.5)*(.9 + br*.5), smoothstep(.108, .098, m)*step(d.z, 0.)); c += vec3(.4, .55, 1.)*.32*exp(-m*6.); }
        float au = texture2D(tStorm, vec2(d.x*.5 + uTime*.01, .3)).r; float w = d.y - .16 - au*.42 - .06*sin(d.x*7. + uTime*.4); c += uAur*(vec3(.12, 1., .55)*smoothstep(.34, .0, abs(w - .12))*step(0., w)*.7 + vec3(.5, .25, 1.)*smoothstep(.3, .0, abs(w - .26))*.35);
        float a = mix(.93, .7, smoothstep(.55, .95, d.y)); gl_FragColor = vec4(c*a, a); }` });
}
// soft lights around windows, lamps and stars
export function glowMaterial(U) { return new THREE.ShaderMaterial({ uniforms: { ...U }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: 'attribute vec4 aC; varying vec3 vC; uniform float uPx, uTime; void main(){ vC = aC.rgb*(.9 + .1*sin(uTime*2.3 + position.x*31.)); vec4 m = modelViewMatrix*vec4(position,1.); m.xyz *= 1. - .05/-m.z; gl_Position = projectionMatrix*m; gl_PointSize = aC.w*uPx/-m.z; }', fragmentShader: 'varying vec3 vC; void main(){ float d = length(gl_PointCoord - .5)*2.; float k = max(0., 1. - d); gl_FragColor = vec4(vC*k*k*.8, 1.); }' }); }

// ------------------------------------------------------------------ flakes: positions relative to the ball's centre, in room axes, so the liquid stays behind when the glass turns
export function createFlakes(U, N) {
  const r = makeRng(99), P = new Float32Array(N * 3), V = new Float32Array(N * 3), A = new Float32Array(N), S = new Float32Array(N * 3), rest = new Uint8Array(N), vs = new Float32Array(N), ever = new Uint8Array(N), thr = new Float32Array(N);
  for (let i = 0; i < N; i++) { const gold = i % 4 === 0; const a = r() * TAU, z = r() * 2 - 1, q = Math.cbrt(r()) * .9, s = Math.sqrt(1 - z * z); P[i * 3] = Math.cos(a) * s * q; P[i * 3 + 1] = z * q; P[i * 3 + 2] = Math.sin(a) * s * q; S[i * 3] = gold ? .016 + r() * .012 : .013 + r() * r() * .022; S[i * 3 + 1] = gold ? 1 : 0; S[i * 3 + 2] = r(); vs[i] = gold ? .05 + r() * .06 : .045 + r() * .075; ever[i] = r() < .16 ? 1 : 0; thr[i] = .12 + r() * .8; A[i] = 1; }
  const g = new THREE.BufferGeometry(); const ap = new THREE.BufferAttribute(P, 3), aa = new THREE.BufferAttribute(A, 1); ap.setUsage(THREE.DynamicDrawUsage); aa.setUsage(THREE.DynamicDrawUsage); g.setAttribute('position', ap); g.setAttribute('aA', aa); g.setAttribute('aS', new THREE.BufferAttribute(S, 3)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1.2);
  const mat = new THREE.ShaderMaterial({ uniforms: { ...U, uSand: { value: 0 } }, transparent: true, depthWrite: false, premultipliedAlpha: true, vertexShader: 'attribute float aA; attribute vec3 aS; varying vec4 vK; varying float vL; uniform float uPx, uTime; void main(){ vec4 m = modelViewMatrix*vec4(position,1.); gl_Position = projectionMatrix*m; gl_PointSize = max(1.5, aS.x*uPx/-m.z); float tw = pow(.5 + .5*sin(uTime*(3. + aS.z*5.) + aS.z*90. + position.x*22. + position.y*17.), 9.); vK = vec4(aS.yz, aA, tw); vL = smoothstep(.9, -.9, position.x - position.y*.4); }',
    fragmentShader: 'varying vec4 vK; varying float vL; uniform float uSand; void main(){ vec2 p = gl_PointCoord - .5; float a; vec3 c; if (vK.x > .5) { a = smoothstep(.5, .3, abs(p.x) + abs(p.y)*.8); c = vec3(1., .66, .22)*(.55 + 5.5*vK.w); } else { a = smoothstep(.5, .22, length(p)); c = mix(mix(vec3(.62, .76, 1.15), vec3(1.25, 1.02, .8), vL), mix(vec3(1.05, .8, .42), vec3(1.3, 1.05, .62), vL), uSand); a *= .94; } a *= vK.z; if (a < .01) discard; gl_FragColor = vec4(c*a, a); }' });
  const mesh = new THREE.Points(g, mat); mesh.renderOrder = 5; mesh.frustumCulled = false; let seed = 1; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  return { mesh, mat, N, kick() { rest.fill(0); }, scatter() { for (let i = 0; i < N; i++) { rest[i] = 0; } },
    // w: liquid spin (rad/s, xyz), E: turbulence, acc: ball acceleration, ground(x, z)
    update(dt, t, w, E, acc, ground) {
      const dr = 1 - Math.exp(-dt * 4.2), am = -dt * .16, e1 = Math.min(1.6, E) * .85, fade = dt * 2.2;
      for (let i = 0, j = 0; i < N; i++, j += 3) {
        if (rest[i]) { if (E > thr[i]) { rest[i] = 0; V[j] = (rnd() - .5) * .6; V[j + 1] = .25 + rnd() * .5; V[j + 2] = (rnd() - .5) * .6; } else { const to = i % 4 === 0 ? .9 : .55; if (A[i] > to) A[i] = Math.max(to, A[i] - fade * .2); continue; } }
        if (A[i] < 1) A[i] = Math.min(1, A[i] + fade); let x = P[j], y = P[j + 1], z = P[j + 2]; const ph = S[j + 2] * 40;
        const tx = Math.sin(y * 4.6 + t * 1.9 + ph) * e1 + Math.sin(z * 9 - t * 2.7) * e1 * .5 + .02 * Math.sin(t * .6 + ph), ty = Math.sin(z * 4.1 - t * 1.6 + ph * 1.3) * e1 + Math.sin(x * 8 + t * 2.3) * e1 * .5 + E * .1, tz = Math.sin(x * 5.2 + t * 2.1 + ph * .7) * e1 + .02 * Math.cos(t * .5 + ph);
        V[j] += (w.y * z - w.z * y + tx - V[j]) * dr + acc.x * am; V[j + 1] += (w.z * x - w.x * z + ty - vs[i] - V[j + 1]) * dr + acc.y * am; V[j + 2] += (w.x * y - w.y * x + tz - V[j + 2]) * dr + acc.z * am;
        x += V[j] * dt; y += V[j + 1] * dt; z += V[j + 2] * dt; const l2 = x * x + y * y + z * z; if (l2 > .865) { const l = Math.sqrt(l2), k = .93 / l, nx = x / l, ny = y / l, nz = z / l, vn = V[j] * nx + V[j + 1] * ny + V[j + 2] * nz; x *= k; y *= k; z *= k; if (vn > 0) { V[j] -= vn * nx; V[j + 1] -= vn * ny; V[j + 2] -= vn * nz; } }
        const gy = ground(x, z) + .008; if (y < gy) { y = gy; if (E < .22) { if (ever[i]) { const a = rnd() * TAU, q = Math.sqrt(rnd()) * .62; x = Math.cos(a) * q; z = Math.sin(a) * q; y = .5 + rnd() * .22; A[i] = 0; V[j] = V[j + 1] = V[j + 2] = 0; } else rest[i] = 1; } else V[j + 1] = Math.abs(V[j + 1]) * .4 + E * .3; }
        P[j] = x; P[j + 1] = y; P[j + 2] = z; }
      ap.needsUpdate = aa.needsUpdate = true; },
  };
}

// ------------------------------------------------------------------ the body: a heavy thing on a desk, sometimes held by a hand
export function createBody(emit) {
  const s = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, rx: 0, rz: 0, ry: 0, wx: 0, wz: 0, wy: 0, held: false, tx: 0, ty: 0, tz: 0, twist: 0, E: 0, acc: new THREE.Vector3(), liq: new THREE.Vector3(), swirl: 0, shear: 0, prog: null };
  const step = (h) => {
    if (s.prog) { const p = s.prog; p.t += h; const u = p.t / p.T; if (u >= 1) { s.prog = null; s.held = false; s.tx = s.tz = s.ty = 0; } else { const e = Math.sin(Math.PI * Math.min(1, u * 1.04)), w = Math.sin(u * TAU * p.n); s.held = true; s.tx = p.dir * w * .25 * p.k * (1 - u * .35); s.ty = .17 * p.k * e + .05 * p.k * Math.abs(Math.sin(u * TAU * p.n * 2)); s.tz = Math.cos(u * TAU * p.n * .5) * .05 * p.k; } }
    const ox = s.vx, oy = s.vy, oz = s.vz, K = s.held ? 420 : 150, C = s.held ? 26 : 9; s.vx += (K * (s.tx - s.x) - C * s.vx) * h; s.vz += (K * (s.tz - s.z) - C * s.vz) * h; if (s.held && s.ty > .001) s.vy += (380 * (s.ty - s.y) - 27 * s.vy) * h; else s.vy -= 15 * h; s.x += s.vx * h; s.y += s.vy * h; s.z += s.vz * h;
    if (s.y < 0) { s.y = 0; if (s.vy < -.35) { const v = -s.vy; emit('thud', v); s.vy = v * .24; s.wz += (s.rz >= 0 ? 1 : -1) * v * .35 + s.vx * .2; s.wx += v * .22; } else s.vy = Math.max(0, s.vy); }
    s.acc.set((s.vx - ox) / h, (s.vy - oy) / h, (s.vz - oz) / h); const air = s.held || s.y > .01; const rzT = air ? clamp(-s.vx * .13, -.5, .5) : 0, rxT = air ? clamp(s.vz * .13 + s.vy * .03, -.3, .3) : 0, k = air ? 120 : 105, d = air ? 9 : 5.2;
    s.wz += (k * (rzT - s.rz) - d * s.wz) * h; s.wx += (k * (rxT - s.rx) - d * s.wx) * h; s.wy += (46 * (s.twist - s.ry) - 5 * s.wy) * h; s.rz += s.wz * h; s.rx += s.wx * h; s.ry += s.wy * h;
    // liquid: dragged along late, thrown around by acceleration, slowly calming
    const L = s.liq, f = h * 2.4; L.z += (s.wz * .8 - L.z) * f * .6 + s.acc.x * h * .1; L.x += (s.wx * .8 - L.x) * f * .6 - s.acc.z * h * .1; L.y += (s.wy * .8 - L.y) * f * .4 + (Math.abs(s.acc.x) * h * .055) * (s.spin || 1); const q = Math.exp(-h * .62); L.multiplyScalar(q); const m = L.length(); if (m > 5.5) L.multiplyScalar(5.5 / m);
    s.swirl += (L.z + L.y * .55) * h * 1.15; s.shear += ((L.y * .9 + L.z * .5) - s.shear) * h * 1.6; const am = Math.hypot(s.acc.x, s.acc.y * .5, s.acc.z); s.E = Math.min(1.5, s.E + Math.max(0, am - 6) * h * .042); s.E *= Math.exp(-h * (s.E > .5 ? .95 : .5)); };
  s.update = (dt) => { if (!(dt > 0)) return; dt = Math.min(dt, .05); const n = Math.max(1, Math.ceil(dt / .0045)); for (let i = 0; i < n; i++) step(dt / n); };
  s.shake = (dir, k = 1, T = .62) => { s.prog = { t: 0, T, dir, k, n: 2 }; s.spin = dir; }; return s;
}

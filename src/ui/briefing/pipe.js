// Render path of the briefing: inside of the ball -> room (with the glass) -> small bloom -> film grade on the canvas. Leaves the renderer as it found it.
import * as THREE from 'three';
const VS = 'varying vec2 vUv; void main(){ vUv = position.xy*.5 + .5; gl_Position = vec4(position.xy, 0., 1.); }';
export function createPipe(q, tStorm) {
  const rt = (o = {}) => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, ...o }); const inn = rt({ depthBuffer: true, samples: q ? 4 : 2 }), room = rt({ depthBuffer: true, samples: q ? 4 : 2 }), b1 = rt(), b2 = rt(), b3 = rt(), b4 = rt(); const all = [inn, room, b1, b2, b3, b4];
  const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); const cam = new THREE.Camera(), sc = new THREE.Scene(), quad = new THREE.Mesh(tri); quad.frustumCulled = false; sc.add(quad);
  const mat = (fs, u) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms: u, depthTest: false, depthWrite: false, toneMapped: false });
  const down = mat('varying vec2 vUv; uniform sampler2D t0; uniform vec2 px; uniform float cut; void main(){ vec3 c = texture2D(t0, vUv).rgb*4. + texture2D(t0, vUv + px).rgb + texture2D(t0, vUv - px).rgb + texture2D(t0, vUv + vec2(px.x, -px.y)).rgb + texture2D(t0, vUv + vec2(-px.x, px.y)).rgb; c = min(c/8., vec3(9.)); float l = max(c.r, max(c.g, c.b)); c *= mix(1., smoothstep(.95, 2.4, l), cut); gl_FragColor = vec4(c, 1.); }', { t0: { value: null }, px: { value: new THREE.Vector2() }, cut: { value: 0 } });
  const up = mat('varying vec2 vUv; uniform sampler2D t0, t1; uniform vec2 px; uniform float k; void main(){ vec3 c = texture2D(t0, vUv + vec2(px.x, 0.)).rgb + texture2D(t0, vUv - vec2(px.x, 0.)).rgb + texture2D(t0, vUv + vec2(0., px.y)).rgb + texture2D(t0, vUv - vec2(0., px.y)).rgb + 2.*(texture2D(t0, vUv + px*.5).rgb + texture2D(t0, vUv - px*.5).rgb + texture2D(t0, vUv + vec2(px.x, -px.y)*.5).rgb + texture2D(t0, vUv + vec2(-px.x, px.y)*.5).rgb); gl_FragColor = vec4(texture2D(t1, vUv).rgb + c/12.*k, 1.); }', { t0: { value: null }, t1: { value: null }, px: { value: new THREE.Vector2() }, k: { value: 1 } });
  const film = mat(/* glsl */`varying vec2 vUv; uniform sampler2D t0, t1, tStorm; uniform float uT, uWhite, uAsp, uDive, uLamp;
    vec3 curve(vec3 x){ x = max(vec3(0.), x)*.92; return clamp((x*(2.51*x + .03))/(x*(2.43*x + .59) + .14), 0., 1.); }
    void main(){ vec2 p = vUv - .5; vec2 uv = vUv; if (uDive > 0.) uv = .5 + p*(1. - .02*uDive); vec3 c = texture2D(t0, uv).rgb;
      if (uDive > .25) { float k = (uDive - .25)*.055; for (int i = 1; i < 5; i++) c += texture2D(t0, .5 + p*(1. - k*float(i))).rgb; c /= 5.; }
      c += texture2D(t1, uv).rgb*.3; float v = dot(p*vec2(min(1., uAsp)*1.1 + .25, 1.05), p*vec2(min(1., uAsp)*1.1 + .25, 1.05)); c *= 1. - v*1.05; c = curve(c); float l = dot(c, vec3(.3, .59, .11)); c = mix(vec3(l), c, 1.1); c = mix(c, c*vec3(.94, .98, 1.09) + vec3(.0, .004, .02), (1. - l)*.5);
      // snow rushing past, then nothing but white
      if (uWhite > 0.) { vec2 q = p*vec2(uAsp, 1.); float r = length(q), a = atan(q.y, q.x); float s = texture2D(tStorm, vec2(a*.95493, .18*log(r + .03) - uDive*1.3)).g + texture2D(tStorm, vec2(a*1.90986 + .3, .3*log(r + .03) - uDive*2.1)).g*.7; float w = clamp(uWhite*1.5 - .5 + s*uWhite*1.4 + (r - .25)*uWhite*.8*(1. - uWhite), 0., 1.); c = mix(c, vec3(.95, .975, 1.), max(w, smoothstep(.8, 1., uWhite))); }
      c = mix(c*12.92, 1.055*pow(max(c, vec3(1e-5)), vec3(1./2.4)) - .055, step(.0031308, c)); float n = fract(sin(dot(gl_FragCoord.xy + fract(uT)*61., vec2(12.9898, 78.233)))*43758.5453); gl_FragColor = vec4(c + (n - .5)*.018, 1.); }`, { t0: { value: null }, t1: { value: null }, tStorm: { value: tStorm }, uT: { value: 0 }, uWhite: { value: 0 }, uAsp: { value: 1 }, uDive: { value: 0 }, uLamp: { value: 1 } });
  const cc = new THREE.Color(), size = new THREE.Vector2(); let w = 0, h = 0;
  const pass = (R, m, target) => { quad.material = m; R.setRenderTarget(target); R.render(sc, cam); };
  return { targets: all,
    render(R, o) {
      R.getDrawingBufferSize(size); const s = { t: R.getRenderTarget(), ac: R.autoClear, a: R.getClearAlpha(), tm: R.toneMapping, sh: R.shadowMap.enabled }; R.getClearColor(cc);
      if (size.x !== w || size.y !== h) { w = size.x; h = size.y; inn.setSize(w, h); room.setSize(w, h); [b1, b2, b3, b4].forEach((b, i) => b.setSize(Math.max(2, w >> (i + 2)), Math.max(2, h >> (i + 2)))); }
      R.autoClear = true; R.toneMapping = THREE.NoToneMapping; R.shadowMap.enabled = false; o.px.value = h / (2 * Math.tan(o.cam.fov * Math.PI / 360)); o.gu.uVP.value.multiplyMatrices(o.cam.projectionMatrix, o.cam.matrixWorldInverse);
      o.gu.tIn.value = null; R.setClearColor(0, 0); R.setRenderTarget(inn); R.render(o.inner, o.cam); o.gu.tIn.value = inn.texture; R.setClearColor(0x0b0608, 1); R.setRenderTarget(room); R.render(o.room, o.cam);
      const D = (a, b, cut) => { down.uniforms.t0.value = a.texture; down.uniforms.px.value.set(1 / a.width, 1 / a.height).multiplyScalar(cut ? 1.5 : 1); down.uniforms.cut.value = cut; pass(R, down, b); }; D(room, b1, 1); D(b1, b2, 0); D(b2, b3, 0); D(b3, b4, 0);
      film.uniforms.t1.value = b4.texture; const Up = (a, b, dst, k) => { up.uniforms.t0.value = a.texture; up.uniforms.t1.value = b.texture; up.uniforms.px.value.set(1 / a.width, 1 / a.height).multiplyScalar(1.4); up.uniforms.k.value = k; pass(R, up, dst); };
      Up(b4, b3, tmp(b3), 1); Up(tmp(b3), b2, tmp(b2), 1); Up(tmp(b2), b1, tmp(b1), 1); const u = film.uniforms; u.t0.value = room.texture; u.t1.value = tmp(b1).texture; u.uT.value = o.t; u.uWhite.value = o.white; u.uAsp.value = w / h; u.uDive.value = o.dive; pass(R, film, null);
      R.setRenderTarget(s.t); R.autoClear = s.ac; R.setClearColor(cc, s.a); R.toneMapping = s.tm; R.shadowMap.enabled = s.sh;
    },
  };
  function tmp(b) { b.twin ||= rt(); if (b.twin.width !== b.width || b.twin.height !== b.height) b.twin.setSize(b.width, b.height); return b.twin; }
}

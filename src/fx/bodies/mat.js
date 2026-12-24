// Materials for the tumbling things: MeshStandardMaterial (so they take the moon, the shadows, the fog and the world bend) with painted paper,
// foil ribbon, ember cracks, a cheap procedural reflection, and up to four explosion "flash lights" that warm whatever is near them.
import * as THREE from 'three';
import { uClr } from '../window.js';
import { bake, fill } from '../../core/bakery.js';

const SZ = 256;
export const PAPERS = 6;
// one DataArrayTexture: 6 wrapping papers (alpha = foil print) + layer 6 = brush noise (r broad strokes, g fine strokes, b blotches)
let _tex = null;
export function paperTexture() {
  if (_tex) return _tex; const t = _tex = new THREE.DataArrayTexture(null, SZ, SZ, 7); t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4;
  fill(bake('papers'), (d) => { t.image.data = d; t.needsUpdate = true; }); return t;
}

export const RIBBONS = [0xffb022, 0xd2121e, 0x1a8a4c, 0xf0479c, 0xdbe8ff, 0x8a3fe0].map((c) => new THREE.Color(c));
export function makeUniforms(quality) {
  return { uClr, uTime: { value: 0 }, uFl: { value: Array.from({ length: 4 }, () => new THREE.Vector4(0, -999, 0, 1)) }, uFlC: { value: Array.from({ length: 4 }, () => new THREE.Vector3()) }, uMoonD: { value: new THREE.Vector3(-.5, .8, .32).normalize() },
    uEnvK: { value: 1 }, uPaper: { value: paperTexture() }, uRib: { value: RIBBONS.map((c) => new THREE.Vector3(c.r, c.g, c.b)) } };
}
const COMMON = /* glsl */`
uniform float uTime; uniform vec4 uFl[4]; uniform vec3 uFlC[4]; uniform vec3 uMoonD; uniform float uEnvK; uniform mediump sampler2DArray uPaper; uniform vec3 uRib[6]; varying vec3 vWp;
vec3 fxEnv(vec3 r){ // what a shiny thing sees on Christmas Eve: moon, blue sky, warm windows round the horizon, snow below
  vec3 c = mix(vec3(.05,.07,.17), vec3(.12,.2,.55), smoothstep(.0,.8,r.y)); c = mix(c, vec3(.34,.44,.86)*.8, smoothstep(.02,-.55,r.y));
  float w = .5+.5*sin(atan(r.x,r.z)*5.+1.); c += vec3(1.7,.8,.26)*smoothstep(.3,.0,abs(r.y-.03))*(.35+.9*w*w);
  return c + vec3(2.6,3.1,4.2)*smoothstep(.93,.985,dot(r,uMoonD)); }
vec3 fxFlash(vec3 n){ vec3 s = vec3(0.); for(int i=0;i<4;i++){ vec3 d = uFl[i].xyz-vWp; float a = max(0., 1.-dot(d,d)/(uFl[i].w*uFl[i].w)); s += uFlC[i]*a*a*(.3+.7*max(0.,dot(n,normalize(d)))); } return s; }
`;
const LIGHTS = /* glsl */`
{ vec3 wn = inverseTransformDirection(normal, viewMatrix); vec3 vd = normalize(vWp-cameraPosition); float fr = pow(max(0., 1.-max(0.,dot(-vd,wn))), 4.);
  vec3 f0 = mix(vec3(.04), diffuseColor.rgb, metalnessFactor); vec3 rr = reflect(vd, wn); float gl = (1.-roughnessFactor); gl *= gl;
  totalEmissiveRadiance += fxEnv(rr)*(f0+(1.-f0)*fr*.6)*gl*uEnvK*1.25 + fxFlash(wn)*diffuseColor.rgb*(1.-metalnessFactor*.4) + vec3(.10,.16,.38)*fr*.35; totalEmissiveRadiance += fxGlow; }
`;
const GROUND_AO = 'diffuseColor.rgb *= mix(.5, 1., smoothstep(-.05, .8, vWp.y));';

function patch(mat, U, key, vPars, vNormal, vBegin, fPars, fMap) {
  mat.onBeforeCompile = (s) => { Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;\n' + vPars).replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n' + vNormal).replace('#include <begin_vertex>', vBegin)
      .replace('#include <project_vertex>', `#include <project_vertex>\n{ vec4 w_ = vec4(transformed,1.);\n#ifdef USE_BATCHING\n w_ = batchingMatrix*w_;\n#endif\n#ifdef USE_INSTANCING\n w_ = instanceMatrix*w_;\n#endif\n vWp = (modelMatrix*w_).xyz; }`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + COMMON + fPars).replace('#include <map_fragment>', '').replace('#include <color_fragment>', '#include <color_fragment>\nfloat fxRough=.6, fxMetal=0.; vec3 fxGlow=vec3(0.);\n' + fMap + GROUND_AO)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = fxRough;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = fxMetal;').replace('#include <emissivemap_fragment>', LIGHTS); };
  mat.customProgramCacheKey = () => key; return mat;
}

const SLICE = 'vec3 transformed = position*aDim.xyz + aOff*aDim.w;';
export function presentMaterials(U) {
  const mat = patch(new THREE.MeshStandardMaterial({ color: 0xffffff, side: THREE.DoubleSide }), U, 'fx-present',
    'uniform float uClr; attribute vec3 aOff; attribute vec4 aInfo; attribute vec4 aDim; attribute vec4 aSkin; varying vec4 vInfo; varying vec3 vQ; varying vec3 vDm; varying vec2 vPuv; flat varying vec4 vSkin;', '',
    SLICE + `vInfo = aInfo; vSkin = aSkin; vQ = transformed/aDim.w; vDm = aDim.xyz/aDim.w; { float a = aInfo.y; vec3 q = vQ*.5*(1.+aSkin.w); vPuv = a<.5 ? q.zy : a<1.5 ? q.xz : a<2.5 ? q.xy : vec2(atan(position.z,position.x)*.95493*(1.+aSkin.w), q.y); vPuv.y = -vPuv.y; }
#ifdef USE_INSTANCING
 transformed *= mix(1., smoothstep(5., 15., distance((modelMatrix*instanceMatrix*vec4(0.,0.,0.,1.)).xyz, cameraPosition)), uClr); // a parcel in front of the lens would hide the street
#endif
`,
    'varying vec4 vInfo; varying vec3 vQ; varying vec3 vDm; varying vec2 vPuv; flat varying vec4 vSkin;', /* glsl */`
    { float ax = vInfo.y; vec4 bn = texture(uPaper, vec3(vPuv*.31+vSkin.z*7.3, 6.)); vec3 alb;
      if (vInfo.x < .5) { vec4 pt = texture(uPaper, vec3(vPuv+vSkin.z*3.7, floor(vSkin.x+.5))); vec3 e = vDm-abs(vQ); float d = ax<.5 ? min(e.y,e.z) : ax<1.5 ? min(e.x,e.z) : ax<2.5 ? min(e.x,e.y) : e.y;
        float ra = min(ax>1.5 && ax<2.5 ? 9. : abs(vQ.z)-.19, ax<.5 ? 9. : abs(vQ.x)-.19); if (ax>2.5) ra = min(abs(vQ.x), abs(vQ.z))-.19;
        alb = pt.rgb*(.72+1.1*bn.r); alb = mix(alb*1.28+.01, alb, smoothstep(.0,.13,d)); alb *= mix(.42, 1., smoothstep(-.03,.17,ra)); fxRough = mix(.56,.28,pt.a); fxMetal = pt.a*.4; alb *= vInfo.z; fxGlow = alb*mix(vec3(.24,.17,.15), vec3(.5,.36,.2), pt.a); }
      else { alb = uRib[int(vSkin.y+.5)]; bool bow = vInfo.x > 1.5; float sd = bow ? vInfo.y : vInfo.z; float ao = bow ? vInfo.z : 1.; alb *= (.8+.6*bn.g)*mix(.4,1.12,ao)*(1.22-.5*sd*sd); alb *= gl_FrontFacing || !bow ? 1. : .62; alb *= .86; fxRough = .22; fxMetal = .45; fxGlow = alb*vec3(.26,.19,.13); }
      diffuseColor.rgb = alb; }`);
  const depth = new THREE.MeshDepthMaterial(); depth.side = THREE.DoubleSide; depth.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aOff; attribute vec4 aDim;').replace('#include <begin_vertex>', SLICE); }; depth.customProgramCacheKey = () => 'fx-present-depth';
  return { mat, depth };
}

export function paintedMaterial(U) {
  return patch(new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true }), U, 'fx-painted',
    'attribute vec4 aPbr; attribute vec4 aX; varying vec4 vPbr; varying vec4 vX; flat varying float vBorn; varying vec3 vLn;', 'vLn = normal;',
    '#include <begin_vertex>\nvPbr = aPbr; vX = aX;\n#ifdef USE_BATCHING_COLOR\n{ vec4 bc = getBatchingColor(getIndirectIndex(gl_DrawID)); vColor = vec4(color.rgb*mix(vec3(1.), bc.rgb, aPbr.z), 1.); vBorn = bc.a; }\n#else\nvBorn = -99.;\n#endif',
    'varying vec4 vPbr; varying vec4 vX; flat varying float vBorn; varying vec3 vLn;', /* glsl */`
    { fxRough = vPbr.x; fxMetal = vPbr.y; float pt = floor(vPbr.w+.5); vec3 an = abs(vLn); vec2 q = an.y>an.x && an.y>an.z ? vX.xz : an.x>an.z ? vX.zy : vX.xy; vec4 bn = texture(uPaper, vec3(q*(pt==1. ? .0 : .6)+.13*floor(vBorn*7.), 6.));
      vec3 c = diffuseColor.rgb;
      if (pt == 1.) { // coal: near-black facets, embers in the cracks that cool down
        float hot = exp(-max(0., uTime-vBorn)*.45); float e = min(vX.x, min(vX.y, vX.z)); vec4 b2 = texture(uPaper, vec3(vWp.xz*.0+q*.0+vX.ww*3.+vX.xy*.4, 6.)); float w = .025+.075*b2.r;
        float cr = smoothstep(w, w*.2, e), hz = smoothstep(.24, .0, e); c *= .35+2.6*vX.w*vX.w; c = mix(c, vec3(.004), cr*.85); fxRough = .2+.3*b2.g; float fl = .75+.25*sin(uTime*9.+vX.w*40.);
        fxGlow = (vec3(4.6,1.0,.09)*cr*cr + vec3(.75,.09,.006)*hz*hz*hz)*hot*fl; c = mix(c, vec3(.11,.1,.12), (1.-hot)*.35); }
      else if (pt == 2.) { float s = fract(vX.x), a = fwidth(vX.x)+.02, b = smoothstep(0.,a,s)*smoothstep(.5+a,.5,s), t = smoothstep(.62,.62+a,s)*smoothstep(.72+a,.72,s); c = mix(c, vec3(.72,.012,.02), b) ; c = mix(c, vec3(.02,.32,.12), t); c *= .8+.4*bn.g; }
      else if (pt == 3.) { float g = texture(uPaper, vec3(vX.x*.18+vBorn, vX.z*2.6, 6.)).g; c *= .55+.95*g; c *= .82+.4*bn.r; }
      else if (pt == 4.) c *= .6+.85*bn.r;
      else if (pt == 5.) { float y = vX.y, z = abs(fract(atan(vX.x,vX.z)*1.9099)-.5)*2.; float band = smoothstep(.36,.33,abs(y))*smoothstep(.0,.05,abs(abs(y)-.3)); float zig = smoothstep(.07,.04,abs(y-(z-.5)*.34)); vec3 gold = vec3(1.,.55,.09); float gm = max(smoothstep(.05,.03,abs(abs(y)-.33)), zig); c = mix(c, gold*.9, gm); fxMetal = mix(fxMetal,.8,gm); fxRough = mix(fxRough,.3,gm); }
      else if (pt == 6.) fxGlow = c*2.2;
      else c *= .74+.55*bn.r;
      if (pt != 1. && pt != 6.) fxGlow = c*vec3(.2,.15,.13);
      diffuseColor.rgb = c; }`);
}

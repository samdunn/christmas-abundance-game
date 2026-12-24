// Shared pieces of the coal smoke: one small tileable "cauliflower" texture baked at start (rg normal, b height, a soft noise) and the shader that turns a
// flat quad into a lit, rolling, lumpy ball of soot. No noise is computed per pixel.
import * as THREE from 'three';
import { bake, fill } from '../../core/bakery.js';

let _t = null;
export function smokeTexture(size = 256) {
  if (_t) return _t; const t = _t = new THREE.DataTexture(null, size, size, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true;
  fill(bake('smoke', size), (d) => { t.image.data = d; t.needsUpdate = true; }); return t;
}

export const PUFF = /* glsl */`
uniform mediump sampler2D uCaul;
vec3 ember(float x){ return vec3(.5,.035,.006)*x + vec3(3.1,.56,.045)*x*x + vec3(5.,3.4,.9)*pow(max(0.,x-.6),2.)*3.; }
// p: position in the ball (-1..1), er: 0 solid .. 1 eaten away, heat: glow in the creases and on the side that faces the fire
vec4 puff(vec2 p, float seed, vec2 roll, float er, float heat, vec3 Lm, vec3 Lh, float shade){
  float r = length(p), z = sqrt(max(0., 1.-min(1., r*r*.9))); float ca = cos(seed*6.283), sa = sin(seed*6.283); mat2 R = mat2(ca,sa,-sa,ca);
  vec2 q = R*(p/(.64+z*.6) - roll); vec4 d = texture2D(uCaul, q*.3+vec2(seed*3.71, seed*9.13)); vec2 dn = (d.rg*2.-1.)*R;
  float e = 1.- r + (d.b-.64)*.72; float a = smoothstep(er, er+.12+.2*er, e+(d.a-.5)*(.14+er*1.1)); if (a < .004) discard;
  vec3 n = normalize(vec3(p*.95+dn*.8, z*.9+.2)); float lam = dot(n,Lm)*.5+.5+(d.a-.5)*.24; float hgt = smoothstep(.1,.85,d.b);
  vec3 c = mix(vec3(.005,.0042,.0085), vec3(.024,.0205,.034), smoothstep(.34,.58,lam)); c = mix(c, vec3(.085,.095,.175), smoothstep(.62,.92,lam)*(.25+.75*hgt)); c *= mix(.35,1.,hgt)*shade; c += (vec3(.011,.0135,.029)*(.3+.7*smoothstep(-.6,.9,n.y))*(.15+.85*hgt) + vec3(.012,.019,.052)*(1.-z)*(1.-z)*(.45+.55*lam))*shade;
  float w = max(0., dot(n,Lh)*.62+.38); float x = heat*(w*w*w*.95 + (1.-hgt)*(1.-hgt)*(.25+w)*1.25*heat); return vec4((c + ember(x))*a, a); }
`;
export const FOGPM = /* glsl */`
uniform vec3 fogColor; uniform float fogDensity; varying float vFd;
vec4 fogPM(vec4 c){ float f = 1.-exp(-fogDensity*fogDensity*vFd*vFd); return vec4(mix(c.rgb, fogColor*c.a, f), c.a*1.); }
`;

// Big smoke: every explosion and every smoking chimney is one "slot" (three vec4 uniforms). The instances never change, the vertex shader works out
// where each ball of soot is from the time since the slot was lit. One draw call for all of them.
export const cloudVert = (S, most = .4) => /* glsl */`
attribute vec4 aA; attribute vec4 aB; attribute float aN; uniform vec4 uA[${S}]; uniform vec4 uB[${S}]; uniform vec4 uC[${S}]; uniform float uTime, uFat; uniform vec3 uMoonD, uWind;
varying vec2 vP; varying vec4 vK; varying vec2 vRoll; varying vec3 vLm; varying vec3 vLh; varying float vFd; varying float vSh; flat varying float vRole;
#include <common>
#include <bend_pars>
void main(){
  int s = int(aA.x+.5); vec4 A = uA[s], B = uB[s], C = uC[s]; float T = (uTime-A.w)*(B.w < 1.5 ? 1.3 : 1.), role = aA.y, u = aA.z; gl_Position = vec4(2.,2.,2.,1.); if (B.w < .5 || T < 0.) return;
  vec3 c = A.xyz, up = vec3(0.,1.,0.), core = c; float size = 1., er = 0., heat = 0., al = 1., sh = 1.; vec2 roll = vec2(0.); vec3 rollW = vec3(0.); float k = B.x; vRole = role;
  if (B.w < 1.5) { // explosion: flash, crown, stem, rolling cap, scowl
    float th = aA.w + C.w; vec3 rad = vec3(sin(th),0.,cos(th)); float g = 1.-exp(-1.45*T), H = k*(2.6+10.6*g)+.42*T, Rr = k*(1.+4.9*(1.-exp(-1.9*T)))+.2*T, rt = k*(.9+1.8*(1.-exp(-1.7*T))); vec3 cap = c+up*H+uWind*T*T*.06+vec3(C.x,0.,C.y)*g*g; core = c+up*H*.62;
    if (role < .5) { float d = k*(5.+3.6*aB.y)*(1.-exp(-4.6*T)); c += rad*d+up*(d*(.12+.42*aB.x)+T*.9); size = k*(1.+2.1*(1.-exp(-5.5*T)))*(.8+.45*aB.z); float L = 1.9+1.1*aB.w; er = smoothstep(.28,1.,T/L); al = step(T,L); heat = exp(-T*2.3)*1.15; core = A.xyz; rollW = rad*T*.7; }
    else if (role < 1.5) { float v = fract(u+.30*T); c = mix(A.xyz-up*1.2, cap, v)+vec3(sin(aB.x*6.3+T*.7),0.,cos(aB.y*6.3+T*.9))*k*(.5+.5*aB.w); size = k*(1.75+1.25*pow(abs(v*2.-1.),1.8)+.12*T)*(.72+.6*aB.z)*min(1.,.4+T*2.6); er = max(smoothstep(2.6,5.4,T+aB.w*.8), smoothstep(.12,.0,v)*.7); er = max(er, smoothstep(.9,1.,v)*.6); heat = exp(-T*.45)*(1.2-v*.55); core = c-up*2.+rad; rollW = -up*T*.55; al = step(T,6.2); sh = .8; }
    else if (role < 2.5) { float ph = 1.9+aB.x*1.5-3.1*(1.-exp(-.75*T))-.38*T; c = cap+rad*(Rr+rt*cos(ph))+up*rt*sin(ph)*.82; size = k*(1.1+2.35*(1.-exp(-2.3*T))+.1*T)*(.84+.32*aB.y); float L = 5.+1.4*aB.z; er = smoothstep(.42,1.,T/L); al = step(T,L); heat = exp(-T*.36)*1.14; rollW = (rad*-sin(ph)*-1.+up*cos(ph)*-1.)*T*.5; rollW = rad*T*.55; core = cap-up*rt*2.2; sh = .72+.28*smoothstep(-1.,1.,sin(ph)); }
    else if (role < 3.5) { c = cap+up*rt*(.75+.35*aB.x)+rad*Rr*.42*aB.y; size = k*(1.3+2.7*(1.-exp(-2.*T))+.12*T)*(.9+.25*aB.z); float L = 5.6+aB.w; er = smoothstep(.45,1.,T/L); al = step(T,L); heat = exp(-T*.8)*.9; core = cap-up*rt*3.; rollW = -up*T*.4; }
    else if (role < 4.5) { if (T > .26) return; c += up*1.2*k; size = k*12.*(.55+.45*min(1.,T*14.)); heat = T/.26; }
    else { if (T < .34 || T > 3.3) return; vec3 to = normalize(cameraPosition-cap); to.y *= .3; c = cap+normalize(to)*(Rr+rt*1.25+size*k*1.2)+up*rt*.1; size = Rr*1.06; al = smoothstep(.34,.7,T)*smoothstep(3.3,2.6,T); heat = T; }
    if (role < 3.5) { size *= uFat; er = max(er, .02); }
  } else { // a smoking hole: puffs climb in a loop and lean with the wind
    if (aN > C.x-.5) return; vRole = 0.; role = 0.; float L = C.z, a = fract(T/L+aN/C.x), tb = T-a*L; if (tb < 0. || tb > C.y) return; float sz = B.x; c += up*(sz*7.2*pow(max(a,0.),.80))+uWind*sz*4.4*a*a+vec3(sin(aB.y*6.3+a*4.),0.,cos(aB.z*6.3+a*3.))*sz*.45*a; size = sz*(.36+1.42*pow(max(a,0.),.75))*(.8+.45*aB.w); er = max(smoothstep(.10,.0,a)*.5, smoothstep(.45,1.,a)); heat = exp(-a*7.)*(.9+.2*sin(T*7.+aN*4.)); core = c-up*2.; rollW = -up*a*2.; sh = 1.05; }
  if (al <= 0. || er >= 1.) return; vec4 mv = viewMatrix*vec4(bendWorld(c),1.); float dist = -mv.z, nf = B.w < 1.5 ? smoothstep(8., 28., dist-size*.4) : smoothstep(4., 15., dist-size*.4); al *= smoothstep(.04,.85,nf); if (al <= 0.) return; er = max(er, .92*(1.-nf)); // the sleigh tears it open as it gets close, so the next house is never hidden
  if (role < 3.5) size = min(size, dist*${most.toFixed(3)}); float ext = role > 3.5 ? 1. : 1.28; vP = position.xy*ext; mv.xy += position.xy*ext*size; vFd = dist; vLm = normalize((viewMatrix*vec4(uMoonD,0.)).xyz+vec3(0.,.55,.5)); vLh = normalize((viewMatrix*vec4(core-c+vec3(1e-3),0.)).xyz); vRoll = (viewMatrix*vec4(rollW,0.)).xy; vK = vec4(fract(aB.x*7.7+aB.y*3.3+B.z), er, clamp(heat,0.,4.), al); vSh = sh; gl_Position = projectionMatrix*mv; }
`;
export const cloudFrag = /* glsl */`
varying vec2 vP; varying vec4 vK; varying vec2 vRoll; varying vec3 vLm; varying vec3 vLh; varying float vSh; flat varying float vRole;
${PUFF}${FOGPM}
void main(){ vec4 o;
  if (vRole < 3.5) o = puff(vP, vK.x, vRoll, vK.y, vK.z, vLm, vLh, vSh)*vK.w;
  else if (vRole < 4.5) { // the flash: a black star with fire in it
    float r = length(vP), a = atan(vP.y,vP.x)+vK.x*6.; float s = .5+.5*cos(a*9.), s2 = .5+.5*cos(a*5.+1.7); float R = .36+.36*s*s+.27*s2*s2; float t = vK.z; float blk = smoothstep(R,R-.05,r), fire = smoothstep(R*.70,R*.54,r), hot = smoothstep(R*.44,R*.14,r); vec3 c = vec3(6.5,1.5,.12)*fire+vec3(9.,7.,3.)*hot; float f = 1.-t*t; o = vec4(c*f, blk*(1.-t*.5)); if (blk < .01) discard; o.rgb *= blk; }
  else { // the scowl, burning through the soot
    vec4 d = texture2D(uCaul, vP*.35+vK.x); vec2 p = vP+(d.rg-.5)*.075; float ax = abs(p.x), T = vK.z, sq = .5+.5*smoothstep(.7,1.3,T); float br = .02+.62*(ax-.16)+.05*(1.-sq); vec2 e = (p-vec2(sign(p.x)*.38,.13))/vec2(.23,.19); float eye = smoothstep(1.,.8,length(e))*smoothstep(br+.015,br-.03,p.y-.1); float pu = smoothstep(.055,.075,length(p-vec2(sign(p.x)*.33,.10)));
    float tw = abs(fract(p.x*4.5)-.5)*.10; float m1 = -.26-.95*p.x*p.x-tw, m2 = -.44-1.25*p.x*p.x+tw; float mo = smoothstep(m1+.02,m1-.02,p.y)*smoothstep(m2-.02,m2+.02,p.y)*smoothstep(.48,.40,ax); float g = max(eye*pu, mo)*smoothstep(.02,.5,d.b+.18)*(.6+.45*d.b); float brow = smoothstep(br+.10,br+.14,p.y)*smoothstep(br+.36,br+.28,p.y)*smoothstep(.70,.6,ax)*smoothstep(.05,.12,ax);
    float al = max(g, brow*.85)*vK.w; vec3 c = ember(g*1.02)*vec3(1.,.8,.7); o = vec4(c*vK.w*(.88+.12*sin(T*23.)), al); if (al < .01) discard; }
  gl_FragColor = fogPM(o); }
`;

// Dust skirt that races out over the snow: one ring mesh per slot, all in one draw
export const ringVert = (S) => /* glsl */`
attribute vec3 aR; uniform vec4 uA[${S}]; uniform vec4 uB[${S}]; uniform float uTime; uniform vec4 uDust; uniform mediump sampler2D uCaul; varying vec2 vU; varying vec4 vK; varying vec3 vN; varying float vFd;
#include <common>
#include <bend_pars>
void main(){ int s = int(aR.x+.5); vec4 A = uA[s], B = uB[s]; float T = (uTime-A.w-.05)/(1.+uDust.w*.9); gl_Position = vec4(2.,2.,2.,1.); if (B.w < .5 || B.w > 1.5 || T < 0. || T > 2.4) return; // light dust: slower, wider, higher
  float k = B.x, g = 1.-exp(-2.7*T), R = 2.+k*23.*g*(1.+uDust.w*.2), w = 3.+(7.5-4.*uDust.w)*g, v = aR.z, th = aR.y*6.28318; vec4 d = textureLod(uCaul, vec2(aR.y*3.+B.z, .37+B.z-T*.12), 0.); vec4 d2 = textureLod(uCaul, vec2(aR.y*9.+B.z, .7), 0.);
  float h = k*(.7+1.5*sin(min(1.,T*1.6)*3.14159*.62))*(.15+.95*d.b+.55*d2.b)*exp(-T*.5)*(1.+uDust.w*.7); float pr = pow(max(0.,sin(pow(max(v,0.),2.2)*3.14159)),.8); float r = R+(v-.85)*w+(d.b-.5)*4.2*g+(d2.b-.5)*1.6*g; vec3 rad = vec3(sin(th),0.,cos(th)); vec3 c = vec3(A.x,B.y,A.z)+rad*r+vec3(0.,h*pr+.05,0.);
  float sl = cos(pow(max(v,0.),2.2)*3.14159); vN = normalize(rad*(-sl)*1.1+vec3(0.,.55+.45*pr,0.)); vU = vec2(aR.y*7.+B.z, v*.5-T*.16); vK = vec4(v, T, exp(-T*4.2), 1.); vec4 mv = viewMatrix*vec4(bendWorld(c),1.); vFd = -mv.z; vK.w = smoothstep(5.,20.,vFd); gl_Position = projectionMatrix*mv; }
`;
export const ringFrag = /* glsl */`
varying vec2 vU; varying vec4 vK; varying vec3 vN; uniform vec3 uMoonD; uniform vec4 uDust; ${PUFF}${FOGPM}
void main(){ vec4 d = texture2D(uCaul, vU*vec2(1.,.8)); vec4 d2 = texture2D(uCaul, vU*vec2(2.,1.7)+.4); float v = vK.x, er = .30+.62*smoothstep(.25,2.1,vK.y); float e = pow(max(v,0.),.8)*smoothstep(1.,.86,v)*(.42+.8*d.b)+(d2.b-.5)*.45+(d.a-.5)*.35; float a = smoothstep(er, er+.34, e)*vK.w; if (a < .005) discard;
  vec3 n = normalize(vN+vec3((d.rg-.5)*1.3,0.).xzy); float lam = dot(n,uMoonD)*.5+.5; vec3 c = mix(vec3(.004,.0035,.006), vec3(.017,.015,.024), smoothstep(.35,.6,lam)); c = mix(c, vec3(.05,.058,.11), smoothstep(.7,.95,lam)*d.b); c *= mix(.4,1.,d.b); if (uDust.w > 0.) { c = uDust.rgb*mix(vec3(.16,.13,.34), vec3(.92,.88,.90), smoothstep(.32,.85,lam))*(.42+.62*d.b); a *= (.30+.75*d.b)*(1.-.45*smoothstep(.9,2.2,vK.y)); } c += ember(vK.z*(1.15-v)*(.5+.7*(1.-d.b))); gl_FragColor = fogPM(vec4(c*a, a)); }
`;

// Small stuff from a ring buffer: ember streaks (0), little soot balls (1), snow puffs (2)
export const bitVert = /* glsl */`
attribute vec4 aP; attribute vec4 aV; attribute vec4 aS; uniform float uTime; uniform vec3 uMoonD, uWind; varying vec2 vP; varying vec4 vK; varying vec3 vLm; varying vec3 vLh; varying vec2 vRoll; varying float vFd; flat varying float vKind;
#include <common>
#include <bend_pars>
void main(){ float t = uTime-aP.w, L = aV.w; gl_Position = vec4(2.,2.,2.,1.); if (t < 0. || t > L) return; float kind = aS.y, sd = aS.z, a = t/L; vKind = kind; vec3 v = aV.xyz, p = aP.xyz;
  float dr = kind < .5 ? .75 : 2.6, ex = (1.-exp(-dr*t))/dr; p += v*ex; vec3 vel = v*exp(-dr*t); if (kind < .5) { float g = aS.w; p.y -= .5*g*t*t/(1.+.35*t); vel.y -= g*t/(1.+.35*t); vec3 w = vec3(sin(t*3.1+sd*40.),.5*sin(t*2.3+sd*70.),cos(t*2.7+sd*55.)); p += w*t*.55; vel += w*1.2; p += uWind*t*t*.25; } else { p.y += aS.w*t; p += uWind*t*t*.35; }
  vec4 mv = viewMatrix*vec4(bendWorld(p),1.); vFd = -mv.z; float nf = kind < .5 ? smoothstep(3.,13.,vFd) : smoothstep(3.,9.,vFd); if (nf <= 0.) return;
  if (kind < .5) { vec3 vv = (viewMatrix*vec4(vel,0.)).xyz; vec2 d = vv.xy; float sp = length(d); d = sp > .01 ? d/sp : vec2(0.,1.); float w = aS.x*(1.-.5*a)*max(1.,vFd*.016), l = w+min(1.6,sp*.075); mv.xy += d*position.y*l+vec2(-d.y,d.x)*position.x*w; vP = position.xy; float fl = .7+.3*sin(t*(18.+sd*20.)+sd*90.); vK = vec4(a, l/w, fl, nf); vLm = vLh = vec3(0.,0.,1.); vRoll = vec2(0.); }
  else { float s = aS.x*(.35+.95*(1.-exp(-5.*a))+.25*a); mv.xy += position.xy*1.28*s; vP = position.xy*1.28; vLm = normalize((viewMatrix*vec4(uMoonD,0.)).xyz+vec3(0.,.55,.5)); vLh = normalize((viewMatrix*vec4(-v+vec3(0.,-2.,0.),0.)).xyz); vRoll = vec2(0.,-a*.6); vK = vec4(sd, max(.17,smoothstep(.12,1.,a)), exp(-t*5.)*.9*step(kind,1.5), nf); }
  gl_Position = projectionMatrix*mv; }
`;
export const bitFrag = /* glsl */`
varying vec2 vP; varying vec4 vK; varying vec3 vLm; varying vec3 vLh; varying vec2 vRoll; flat varying float vKind; ${PUFF}${FOGPM}
void main(){ vec4 o; if (vKind < .5) { float x = abs(vP.x), y = vP.y, tail = smoothstep(-1.,.75,y), w = mix(.12,1.,tail); float c = smoothstep(w,w*.15,x)*tail*smoothstep(1.,.72,y); float a = vK.x; vec3 col = mix(vec3(9.,5.2,1.6), vec3(6.,1.35,.12), smoothstep(0.,.3,a)); col = mix(col, vec3(1.6,.12,.01), smoothstep(.45,1.,a)); o = vec4(col*c*vK.z*vK.w*smoothstep(1.,.8,a), 0.); if (c < .01) discard; }
  else { o = puff(vP, vK.x, vRoll, vK.y, vK.z, vLm, vLh, 1.15)*vK.w; if (vKind > 1.5) o.rgb = o.a*mix(vec3(.16,.25,.62), vec3(.72,.85,1.25), clamp(o.r/max(o.a,.01)*9.,0.,1.)); }
  gl_FragColor = fogPM(o); }
`;

// Flat things on the snow: soot stains (0), and the light the fire throws (1)
export const decVert = /* glsl */`
attribute vec4 aP; attribute vec4 aS; uniform float uTime; varying vec2 vP; varying vec4 vK; varying float vFd;
#include <common>
#include <bend_pars>
void main(){ float t = uTime-aS.x; gl_Position = vec4(2.,2.,2.,1.); if (t < 0. || aP.w <= 0.) return; float k = aS.z, a = 1.; if (k > .5) { a = t/aS.w; if (a > 1.) return; } float ca = cos(aS.y*6.283), sa = sin(aS.y*6.283); float r = aP.w*(k > .5 ? 1. : .35+.65*(1.-exp(-t*7.))); vec2 q = mat2(ca,sa,-sa,ca)*position.xy*r; vec3 w = aP.xyz+vec3(q.x,.05,q.y); vP = position.xy; vK = vec4(k, aS.y, t, a);
  vec4 mv = viewMatrix*vec4(bendWorld(w),1.); vFd = -mv.z; vec4 c = projectionMatrix*mv, n = projectionMatrix*vec4(mv.xy, min(mv.z+.45,-.31), 1.); gl_Position = vec4(c.xy, n.z/n.w*c.w, c.w); }
`;
export const decFrag = /* glsl */`
varying vec2 vP; varying vec4 vK; ${PUFF}${FOGPM}
void main(){ float r = length(vP); if (r > 1.) discard; vec4 o; if (vK.x > .5) { float f = (1.-vK.w)*(1.-vK.w), g = 1.-r; float q = g*g*f; o = vec4(vec3(2.1,.62,.05)*q*1.25, min(.8,q*1.2)); }
  else { vec2 dir = vP/max(r,1e-3); float s = vK.y; vec4 a = texture2D(uCaul, dir*.42+s*7.), b = texture2D(uCaul, vP*.55+s*3.), c = texture2D(uCaul, dir*1.3+s*2.+r*.05); float edge = .60+.62*(a.a-.32)+.42*(c.b-.5); float m = smoothstep(edge, edge*.22, r); m *= .8+.45*(a.b-.4); float sp = smoothstep(.74,.84,b.b)*smoothstep(1.,.6,r)*.8; float al = clamp(max(m*(.56+.4*b.b), sp),0.,.84)*smoothstep(1.,.9,r); float hot = smoothstep(.55,.0,r)*exp(-vK.z*.55)*pow(max(0.,1.-b.b),3.)*3.; o = vec4(vec3(.012,.010,.016)*al+ember(hot)*al, al); }
  if (o.a+o.r < .004) discard; gl_FragColor = fogPM(o); }
`;

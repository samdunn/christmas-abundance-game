// Shared test stage. In dev/<yours>.html:
//   <script type="importmap">{"imports":{"three":"../vendor/three.module.js","three/addons/":"../vendor/jsm/"}}</script>
//   <script type="module"> import {stage} from './harness.js'; const S = await stage({cam:[0,20,28], look:[0,5,0]}); S.onUpdate((dt,t)=>{...}); </script>
// S = {ctx, scene, camera, onUpdate, THREE, params}. Drag to orbit, wheel to zoom. ?t=2.5 fast-forwards the clock before the first frame,
// ?freeze=1 stops time after that, ?yaw=30&pitch=20&dist=30 set the orbit in degrees and metres.
import * as THREE from 'three';
import { makeCtx } from '../src/core/ctx.js';

export async function stage({ cam = [0, 14, 24], look = [0, 4, 0], fov = 50, ground = true, lights = true, post = true, bg = 0x0b1536, fog = 0.006, sky = false } = {}) {
  const params = new URLSearchParams(location.search);
  document.documentElement.style.cssText = 'margin:0;height:100%;background:#000'; document.body.style.cssText = 'margin:0;height:100%;overflow:hidden';
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setSize(innerWidth, innerHeight); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  document.body.appendChild(renderer.domElement);
  const scene = new THREE.Scene(); scene.background = new THREE.Color(bg); if (fog) scene.fog = new THREE.FogExp2(bg, fog);
  const camera = new THREE.PerspectiveCamera(fov, innerWidth / innerHeight, 0.3, 900);
  const ctx = makeCtx({ renderer, scene, camera, seed: +(params.get('seed') || 7) });
  const target = new THREE.Vector3(...look); const off = new THREE.Vector3(...cam).sub(target); const sph = new THREE.Spherical().setFromVector3(off);
  if (params.has('yaw')) sph.theta = +params.get('yaw') * Math.PI / 180; if (params.has('pitch')) sph.phi = Math.PI / 2 - +params.get('pitch') * Math.PI / 180; if (params.has('dist')) sph.radius = +params.get('dist');
  const place = () => { camera.position.setFromSpherical(sph).add(target); camera.lookAt(target); camera.updateMatrixWorld(); }; place();
  const fns = []; const S = { ctx, scene, camera, THREE, params, onUpdate: (f) => fns.push(f), target, place, noOrbit: false };
  let drag = false; renderer.domElement.addEventListener('pointerdown', () => { drag = !S.noOrbit; }); addEventListener('pointerup', () => drag = false);
  addEventListener('pointermove', (e) => { if (!drag) return; sph.theta -= e.movementX * .006; sph.phi = Math.min(1.55, Math.max(.05, sph.phi - e.movementY * .006)); place(); });
  addEventListener('wheel', (e) => { sph.radius *= 1 + Math.sign(e.deltaY) * .08; place(); }, { passive: true });
  if (lights) {
    const hemi = new THREE.HemisphereLight(0x7f9cf0, 0x26304f, 1.1); scene.add(hemi);
    const moon = new THREE.DirectionalLight(0xbdd2ff, 2.4); moon.position.set(-28, 46, 18); moon.castShadow = true; moon.shadow.mapSize.set(2048, 2048);
    const c = moon.shadow.camera; c.left = c.bottom = -40; c.right = c.top = 40; c.far = 140; moon.shadow.bias = -0.0006; moon.shadow.normalBias = 0.05; scene.add(moon);
  }
  if (ground) { const g = new THREE.Mesh(new THREE.PlaneGeometry(400, 400, 80, 80), new THREE.MeshStandardMaterial({ color: 0xb9ccf5, roughness: .95 })); g.rotation.x = -Math.PI / 2; g.receiveShadow = true; scene.add(g); }
  let P = null;
  if (post) { try { const m = await import('../src/fx/post.js'); P = m.createPost(ctx); ctx.post = P; P.setSize?.(innerWidth, innerHeight, renderer.getPixelRatio()); } catch (e) { console.info('post not available, plain render', String(e).slice(0, 200)); P = null; } }
  if (!P) { renderer.toneMapping = THREE.ACESFilmicToneMapping; }
  if (sky) { try { const m = await import('../src/world/sky.js'); ctx.sky = await m.createSky(ctx); } catch (e) { console.info('sky not available', String(e).slice(0, 200)); } }
  addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); P?.setSize?.(innerWidth, innerHeight, renderer.getPixelRatio()); });
  const step = (dt) => { ctx.dt = dt; ctx.realDt = dt; ctx.time += dt; ctx.realTime += dt; for (const f of fns) f(dt, ctx.time); ctx.sky?.update?.(dt, ctx); };
  let ff = +(params.get('t') || 0), last = performance.now(); const freeze = params.has('freeze'); let ran = false;
  const loop = () => { requestAnimationFrame(loop); const n = performance.now(); const dt = Math.min(.05, (n - last) / 1000); last = n;
    if (!ran && ff > 0) { const k = Math.round(ff * 60); for (let i = 0; i < k; i++) step(1 / 60); ran = true; } else if (!(freeze && ran)) { step(freeze ? 1 / 60 : dt); ran = true; }
    if (P) P.render(dt); else renderer.render(scene, camera); window.__ready = true; };
  // start one tick later so the page can register onUpdate first
  setTimeout(() => requestAnimationFrame(loop), 0); window.S = S; return S;
}

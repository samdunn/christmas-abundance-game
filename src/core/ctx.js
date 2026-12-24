import * as THREE from 'three';
import './bend.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { fetchPacked } from './pack.js';
import { makeRng } from './rng.js';
export { makeRng };

export function makeBus() {
  const m = new Map();
  return {
    on(n, fn) { if (!m.has(n)) m.set(n, new Set()); m.get(n).add(fn); return () => m.get(n).delete(fn); },
    off(n, fn) { m.get(n)?.delete(fn); },
    emit(n, p = {}) { const s = m.get(n); if (s) for (const fn of [...s]) { try { fn(p); } catch (e) { console.error('[bus ' + n + ']', e); } } },
  };
}


export function makeAssets() {
  const loader = new GLTFLoader(); const cache = new Map();
  const packed = typeof __PACKED__ !== 'undefined' && typeof DecompressionStream === 'function', get = (url) => packed ? fetchPacked(url + '.pack').then((b) => loader.parseAsync(b, '')).catch((e) => { console.warn('[pack]', e); return loader.loadAsync(url); }) : loader.loadAsync(url); // the site build sets __PACKED__
  return { load(url) { if (!cache.has(url)) cache.set(url, get(url)); return cache.get(url); }, drop(url) { cache.delete(url); } };
}

export function makeRunState() {
  return { active: false, score: 0, best: 0, combo: 0, comboT: 0, bestCombo: 0, timeLeft: 60, dawn: 0, speed: 26, distance: 0,
    cheered: 0, wrecked: 0, wrong: 0, presents: 0, spirit: 0, place: 'suburbia', placeName: '', clockLabel: '11:42 PM', lock: null,
    sleigh: { pos: new THREE.Vector3(0, 15, 0), vel: new THREE.Vector3(0, 0, -26), bank: 0, pitch: 0 }, aim: { x: 0, y: 0 }, input: {} };
}

export function makeCtx({ renderer, scene, camera, seed = 7 }) {
  return { THREE, scene, camera, renderer, bus: makeBus(), rng: makeRng(seed), time: 0, realTime: 0, dt: 0, realDt: 0, timeScale: 1,
    run: makeRunState(), quality: 2, shed: 0, assets: makeAssets(), debug: {}, fx: null, audio: null, hud: null, hero: null, route: null, props: null,
    residents: null, post: null, sky: null };
}

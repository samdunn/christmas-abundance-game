// Grey-box houses, only used until (or if) the real ones fail to load.
import * as THREE from 'three';
const box = new THREE.BoxGeometry(1, 1, 1), M = (c, e = 0, ei = 1) => new THREE.MeshStandardMaterial({ color: c, roughness: .9, emissive: e, emissiveIntensity: ei });
const roofG = (() => { const g = new THREE.CylinderGeometry(0.001, 1, 1, 4, 1); g.rotateY(Math.PI / 4); return g; })();
const mats = { n: M(0xb8624a), g: M(0x4a4f5c), rn: M(0xe8f0ff), rg: M(0x8a90a0), ch: M(0x7a3b30), wn: M(0x332200, 0xffb040, 2.4), wg: M(0x101418, 0x4a7a40, .5) };
export const stubHouses = { make({ naughty, info }) {
  const g = new THREE.Group(); const b = new THREE.Mesh(box, naughty ? mats.g : mats.n); b.scale.set(9, 5.5, 8); b.position.y = 2.75; b.castShadow = b.receiveShadow = true; g.add(b);
  const r = new THREE.Mesh(roofG, naughty ? mats.rg : mats.rn); r.scale.set(8, 3.4, 7.4); r.position.y = 7.1; r.castShadow = true; g.add(r); const c = new THREE.Mesh(box, mats.ch); c.scale.set(1.5, 3.4, 1.5); c.position.set(2.4, 8, 0); c.castShadow = true; g.add(c);
  for (const x of [-2.6, 2.6]) { const w = new THREE.Mesh(box, naughty ? mats.wg : mats.wn); w.scale.set(1.7, 1.7, .2); w.position.set(x, 3, 4.05); g.add(w); }
  const h = { group: g, info, parts: { chimneyTop: new THREE.Vector3(2.4, 9.8, 0) }, t: -1, incoming() {}, setNaughty(n) { b.material = n ? mats.g : mats.n; r.material = n ? mats.rg : mats.rn; }, hit() { h.t = 0; }, shock() {},
    update(dt) { if (h.t < 0) return; h.t += dt; const s = Math.exp(-h.t * 3) * Math.sin(h.t * 18) * .3; g.scale.set(1 + s, 1 - s, 1 + s); if (h.t > 2) { h.t = -1; g.scale.setScalar(1); } } }; return h; } };

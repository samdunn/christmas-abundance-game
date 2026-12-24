// Reflection maps without the wait. Four modules each make a PMREMGenerator, and each one built the same three filter shaders again with the page
// standing still (about a second in all). Importing this file changes fromScene(): the texture comes back at once and can go on a material; it is painted a
// moment later by one shared generator, when its shaders are ready, a few passes at a time. The scene handed in may be thrown away or changed right after.
//   await envsReady()      the first mood of the sky and the hero's maps are painted (the later moods of the sky follow while the game runs)
import * as THREE from 'three';
const nap = (ms) => new Promise((r) => setTimeout(r, ms)), proto = THREE.PMREMGenerator.prototype, paint = proto.fromScene, pass = proto._renderCube; let pm = null, R = null, busy = null, seen = null, SIZE = 256; const jobs = [];
// pixels along a cube face. Nothing in the game is as smooth as a mirror: at roughness .3 the shader reads a level of about 25 pixels anyway, so phones get 128, a quarter of the memory
export const envSize = (n) => { SIZE = n; };

const link = (f) => { const back = R.getRenderTarget(); R.setRenderTarget(pm._sourceTarget, 0); try { f(); } finally { R.setRenderTarget(back); } };
function maker(renderer) {
  if (pm && R === renderer) return pm; R = renderer; pm = new THREE.PMREMGenerator(renderer); pm.shared = true; pm._setSize = function () { this._cubeSize = SIZE; }; pm._setSize(); pm._getSourceTarget(true); // three itself never goes below 256, its filter steps work from 64 up
  const none = { texture: { mipmaps: Array.from({ length: Math.log2(SIZE) - 2 }, (_, i) => i) } }; pm._renderCube = () => {}; pm._blur(none, .02); pm._applyPMREM(none); delete pm._renderCube; // makes the filter materials, draws nothing
  link(() => { for (const m of filters()) pm._compileMaterial(m); }); return pm;
}
const filters = () => [pm._blurMaterial, pm._ggxMaterial, pm._integrationMaterial];
const ready = (m) => { const p = R.properties.get(m).currentProgram; return !p || p.isReady(); };
const copy = (scene) => { const s = new THREE.Scene(); scene.updateMatrixWorld(true); scene.traverse((o) => { if (!o.isMesh) return; const m = new THREE.Mesh(o.geometry, o.material.clone()); m.matrixAutoUpdate = false; m.matrix.copy(o.matrixWorld); s.add(m); }); return s; };

proto.fromScene = function (scene, sigma = 0, near = .1, far = 100, opt = {}) {
  if (this.shared || scene.background || opt.size || opt.position) return paint.call(this, scene, sigma, near, far, opt);
  const P = maker(this._renderer), target = P._allocateTarget(), s = copy(scene), later = seen === this; seen = this; link(() => R.compile(s, new THREE.PerspectiveCamera(90, 1, near, far))); // a second map from the same generator = a later mood of the sky
  jobs.push({ s, sigma, near, far, target, later }); busy ||= nap(0).then(work); return target;
};
async function work() {
  while (jobs.length) {
    const i = Math.max(0, jobs.findIndex((j) => !j.later)), j = jobs[i]; if (j.later && typeof window !== 'undefined' && window.__load && !window.__shown) { await nap(200); continue; } // not while the loader is up
    if (![...filters(), ...j.s.children.map((o) => o.material)].every(ready)) { await nap(10); continue; }
    // three's own recipe, but the filter passes go into a list and are drawn one by one
    const steps = []; pm._allocateTarget = () => j.target; pm._renderCube = (t, lod, m) => { const v = Object.entries(m.uniforms).map(([k, u]) => [k, u.value]); steps.push(() => { for (const [k, x] of v) m.uniforms[k].value = x; pass.call(pm, t, lod, m); }); };
    try { paint.call(pm, j.s, j.sigma, j.near, j.far); } catch (e) { console.warn('env', e); } delete pm._allocateTarget; delete pm._renderCube;
    for (const f of steps) { await nap(j.later ? 40 : 0); f(); } jobs.splice(jobs.indexOf(j), 1); for (const o of j.s.children) { o.geometry.dispose(); o.material.dispose(); }
  }
  busy = null; setTimeout(() => { if (!busy && !jobs.length && pm) { pm.dispose(); pm = null; } }, 2000); // its cube picture takes 5 MB; the next map brings a new generator
}
export async function envsReady() { while (jobs.some((j) => !j.later)) await nap(12); }

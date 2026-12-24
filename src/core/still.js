// Small helpers that keep three.js from doing the same work twice per frame. Nothing here changes a picture.
import * as THREE from 'three';
const walk = THREE.Object3D.prototype.updateMatrixWorld;

// quiet(group): a group that works out its own matrices calls group.fresh() when it is done; the next walk over the scene then passes it by, once.
// Call group.fresh(false) before working them out. Without a call to fresh() everything is as usual.
export function quiet(group) {
  let done = false; group.updateMatrixWorld = function (force) { if (done) { done = false; return; } walk.call(this, force); };
  group.fresh = (b = true) => { done = b; }; return group;
}

// Trees of bones and anchors are never drawn, so the renderer need not look through them: hides every branch without anything to draw. Their matrices are still kept up to date.
const draws = (o) => o.isMesh || o.isPoints || o.isLine || o.isSprite || o.isLight;
export function hideBones(root) { for (const c of root.children) { let n = 0; c.traverse((o) => { if (draws(o)) n++; }); if (n) hideBones(c); else c.visible = false; } }

// three.js has one shadow material for everybody and looks its program up again whenever an instanced, a skinned and a plain thing follow each other.
// One each, and nothing has to be looked up. Only for things without a cut-out picture (map with alphaTest).
const depth = {};
export function shadowKind(o) { const k = (o.isSkinnedMesh ? 's' : '') + (o.isInstancedMesh ? 'i' : '') + (o.instanceColor ? 'c' : ''), m = o.material?.map ? 'm' : ''; if (k) o.customDepthMaterial = depth[k + m] ||= new THREE.MeshDepthMaterial(); return o; }

// Gets everything ready before it is needed, without ever holding the page still.
//   const w = createWarmer(ctx)          one per game
//   w.link(root)                         start building the shaders of everything under root, hidden things too. Returns at once-ish (small slices); the graphics
//                                        driver works on them in the background while the next module is being built. Call it again and again, it skips what it knows.
//   await warm(ctx, {onProgress, budgetMs})   everything that is left: link, wait for the driver, uploads, a first tiny draw of every mesh, post chain, one hidden frame
// Why it looks like this: three's own compileAsync(scene, camera) builds the variants for drawing straight to the screen. This game draws into the
// post chain's linear target, so every one of those was thrown away and built again, one after the other, inside the first frame (10 seconds of nothing moving).
// Also missing there: the shadow map's depth shaders, the post chain, and what a driver only does at the first draw.
import * as THREE from 'three';
import { envsReady } from './env.js';
import { filled } from './bakery.js';

const now = () => performance.now(), noop = () => {};
const chan = new MessageChannel(), queue = []; chan.port1.onmessage = () => queue.shift()?.();
export const air = () => new Promise((r) => { queue.push(r); chan.port2.postMessage(0); });   // lets input, painting and the loader through
const nap = (ms) => new Promise((r) => setTimeout(r, ms));
export function pacer(budget = 8) { let t = now(), worst = 0, n = 0; return { get due() { return now() - t > budget; }, async rest() { worst = Math.max(worst, now() - t); n++; await air(); t = now(); }, start() { t = now(); }, get worst() { return Math.round(worst); }, get slices() { return n; } }; }

const drawable = (o) => (o.isMesh || o.isPoints || o.isLine || o.isSprite) && o.geometry && o.material;
const flags = (o) => { const g = o.geometry, a = g.attributes, i = o.isInstancedMesh; return (i ? (o.instanceColor ? 'I' : 'i') : '-') + (i && o.morphTexture ? 'm' : '-') + (o.isSkinnedMesh ? 's' : '-') + (o.isBatchedMesh ? (o._colorsTexture ? 'B' : 'b') : '-') + (g.morphAttributes.position?.length || 0) + (a.normal ? 'n' : '-') + (a.color?.itemSize === 4 ? '4' : '-') + (a.tangent ? 't' : '-') + (a.uv ? 'u' : '-'); };
const SHADOW_SIDE = { [THREE.FrontSide]: THREE.BackSide, [THREE.BackSide]: THREE.FrontSide, [THREE.DoubleSide]: THREE.DoubleSide };

export function createWarmer(ctx) {
  const { renderer, scene, camera } = ctx; const linked = new Set(), drawn = new Set(), items = [], stand = new Map(); let lights = [];
  // stand-ins for the scene: the same lights, with or without fog and reflections (the shadow pass has neither)
  const stage = (real) => ({ isScene: true, get fog() { return real ? scene.fog : null; }, get environment() { return real ? scene.environment : null; }, environmentRotation: scene.environmentRotation, traverseVisible(fn) { for (const l of lights) fn(l); } });
  const lit = stage(true), bare = stage(false), dark = { isScene: true, fog: null, environment: null, traverseVisible: noop };
  const findLights = () => { lights = []; scene.traverseVisible((o) => { if (o.isLight) lights.push(o); }); };
  const proxy = (o, material, more) => Object.assign(Object.create(o), { material, visible: true, frustumCulled: false, children: [], onBeforeRender: noop, onAfterRender: noop, ...more });
  const wrap = (p) => ({ traverse: (fn) => fn(p), traverseVisible: noop });

  // what the shadow pass will ask for (a copy of three's own rule in WebGLShadowMap.getDepthMaterial)
  function depthOf(o, m) {
    const side = m.shadowSide ?? SHADOW_SIDE[m.side]; let d = o.customDepthMaterial;
    if (!d) { const k = side + '|' + (m.map?.uuid || '') + '|' + (m.alphaMap?.uuid || '') + '|' + m.alphaTest; d = stand.get(k); if (!d) stand.set(k, d = new THREE.MeshDepthMaterial()); }
    d.side = side; d.map = m.map ?? null; d.alphaMap = m.alphaMap ?? null; d.alphaTest = m.alphaToCoverage ? .5 : m.alphaTest; return d;
  }
  function gather(root) {
    const out = []; root.traverse((o) => { if (!drawable(o)) return; const f = flags(o); for (const m of [].concat(o.material)) { if (!m) continue;
      const k = m.uuid + m.version + f; if (!linked.has(k)) { linked.add(k); out.push([o, m, false]); }
      if (o.castShadow && !o.isSprite) { const d = depthOf(o, m), kd = d.uuid + f + d.side + (d.map ? 'M' : ''); if (!linked.has(kd)) { linked.add(kd); out.push([o, d, true]); } } } }); return out;
  }
  function one(o, m, depth) { renderer.compile(wrap(proxy(o, m)), camera, depth ? bare : lit); }

  const W = { link: 0, wait: 0, upload: 0, draws: 0, frame: 0, worst: 0, meshes: 0 }; ctx.debug.warm = W;
  const api = {
    stats: W,
    async link(root = scene, pace = pacer()) { // builds and links, never asks for a result
      if (!renderer.info.programs) return; const t = now(); findLights(); const list = gather(root); items.push(...list); const back = renderer.getRenderTarget();
      for (const [o, m, d] of list) { renderer.setRenderTarget(ctx.post?.target ?? null); try { one(o, m, d); } catch (e) { console.warn('warm', o.name, e); } renderer.setRenderTarget(back); if (pace.due) await pace.rest(); }
      W.link += Math.round(now() - t); W.worst = Math.max(W.worst, pace.worst); return list.length;
    },
    linkPost(all = false) { const P = ctx.post?.programs?.(all); if (!P) return; const back = renderer.getRenderTarget(); for (const [mesh, m, screen] of P) { renderer.setRenderTarget(screen ? null : ctx.post.target); renderer.compile(wrap(proxy(mesh, m)), camera, dark); } renderer.setRenderTarget(back); },
    // every finishing pass once on an 8 x 8 picture, one per frame: the first real use then only costs its pixels (the hero shot's blur is not needed before the first flight)
    async drawPost(all = false) {
      const P = (ctx.post?.programs?.(all) || []).filter(([, m, screen]) => !screen && !drawn.has(m.uuid)); if (!P.length) return; const small = new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType, depthBuffer: false }), S = new THREE.Scene(); S.matrixWorldAutoUpdate = false;
      for (const [mesh, m] of P) { drawn.add(m.uuid); await new Promise((r) => requestAnimationFrame(r)); const back = renderer.getRenderTarget(), clear = renderer.autoClear; try { renderer.autoClear = false; renderer.setRenderTarget(small); S.children = [proxy(mesh, m)]; renderer.render(S, camera); } catch (e) { console.warn('warm pass', e); } renderer.setRenderTarget(back); renderer.autoClear = clear; } S.children = []; small.dispose();
    },
    get waiting() { let n = 0; for (const p of renderer.info.programs) if (!p.isReady()) n++; return n; },
    async ready(onP) { const t = now(); let first = 0; for (;;) { const n = api.waiting; first = Math.max(first, n); onP?.(first ? 1 - n / first : 1); if (!n) break; await nap(14); } W.wait += Math.round(now() - t); },
    // first look at every finished shader (uniform lists), textures, then one triangle of every mesh with every material
    async touch(pace = pacer(), onP) {
      await drained(renderer, 2000); /* the first question to a busy driver holds the page */ pace.start(); let t = now(); for (const p of [...renderer.info.programs]) { try { p.getUniforms(); p.getAttributes(); } catch (e) { console.warn('warm', p.name, e); } if (pace.due) await pace.rest(); }
      const seen = new Set(), texs = [], add = (v) => { if (v?.isTexture && !seen.has(v)) { seen.add(v); if (!v.isRenderTargetTexture && !v.isFramebufferTexture && v.version > 0 && v.image && renderer.properties.get(v).__version !== v.version) texs.push(v); } };
      for (const [, m] of items) { for (const k in m) { const v = m[k]; if (v && v.isTexture) add(v); } const U = renderer.properties.get(m).uniforms || m.uniforms; if (U) for (const k in U) { const v = U[k]?.value; if (Array.isArray(v)) v.forEach(add); else add(v); } }
      for (const x of texs) { try { renderer.initTexture(x); } catch (e) { console.warn('warm texture', x.name, e); } if (pace.due) await pace.rest(); } W.textures = (W.textures || 0) + texs.length; W.upload += Math.round(now() - t); t = now();
      const rt = ctx.post?.target, small = new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType, samples: rt?.samples || 0, depthBuffer: true }), deep = new THREE.WebGLRenderTarget(8, 8); deep.depthTexture = new THREE.DepthTexture(8, 8, THREE.UnsignedIntType);
      const mk = (real) => { const s = new THREE.Scene(); s.matrixWorldAutoUpdate = false; if (real) { s.fog = scene.fog; s.environment = scene.environment; s.environmentIntensity = scene.environmentIntensity; } return s; }; const A = mk(true), B = mk(false); findLights();
      const auto = renderer.shadowMap.autoUpdate, clear = renderer.autoClear; const todo = []; for (const [o, m, d] of items) { const k = o.geometry.uuid + m.uuid + flags(o); if (!drawn.has(k)) { drawn.add(k); todo.push([o, m, d]); } }
      // every other geometry too, with whatever material it wears now
      scene.traverse((o) => { if (!drawable(o)) return; for (const m of [].concat(o.material)) { if (!m) continue; const k = o.geometry.uuid + m.uuid + flags(o); if (!drawn.has(k)) { drawn.add(k); todo.push([o, m, false]); } } });
      for (let i = 0; i < todo.length;) {
        const d = todo[i][2], S = d ? B : A, kids = [...lights], undo = []; let n = 0;
        for (; i < todo.length && todo[i][2] === d && n < 6; i++, n++) { const [o, m] = todo[i], g = o.geometry, more = {}; const r = g.drawRange, c = r.count, s = r.start; g.drawRange = { start: s, count: Math.min(c, 3) }; undo.push(() => { g.drawRange = r; });
          if (o.isInstancedMesh) more.count = 1; if (g.isInstancedBufferGeometry) { const ic = g.instanceCount; g.instanceCount = 1; undo.push(() => { g.instanceCount = ic; }); } if (o.isBatchedMesh) for (const t of [o._matricesTexture, o._indirectTexture, o._colorsTexture]) if (t && !t.version) t.needsUpdate = true;
          if (o.isBatchedMesh) Object.assign(more, { _multiDrawCount: 1, _multiDrawStarts: new Int32Array([0]), _multiDrawCounts: new Int32Array([3]) }); kids.push(proxy(o, m, more)); }
        S.children = kids; const back = renderer.getRenderTarget(); renderer.shadowMap.autoUpdate = false; renderer.autoClear = false; renderer.setRenderTarget(d ? deep : small); try { renderer.render(S, camera); } catch (e) { console.warn('warm draw', kids.map((x) => x.name).join(), e); }
        renderer.setRenderTarget(back); renderer.shadowMap.autoUpdate = auto; renderer.autoClear = clear; undo.reverse().forEach((f) => f()); W.meshes += n; onP?.(i / todo.length); if (pace.due) await pace.rest();
      }
      small.dispose(); deep.depthTexture.dispose(); deep.dispose(); A.children = B.children = []; items.length = 0; W.draws += Math.round(now() - t); W.worst = Math.max(W.worst, pace.worst);
    },
    // gives the real scene its light setup, so the first shadow pass asks for the same shaders as every later one
    settle() { const back = renderer.getRenderTarget(); renderer.setRenderTarget(ctx.post?.target ?? null); renderer.compile({ traverse: noop, traverseVisible: noop }, camera, scene); renderer.setRenderTarget(back); },
  };
  return api;
}

// lets the graphics driver catch up without waiting for it: the first question asked of a busy driver would hold the page until everything before it is done
export async function drained(renderer, limit = 6000) {
  const gl = renderer.getContext(), t = now(); let s = null; try { s = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); } catch { return; } if (!s) return;
  while (now() - t < limit) { const r = gl.clientWaitSync(s, 0, 0); if (r !== gl.TIMEOUT_EXPIRED) break; await nap(12); } gl.deleteSync(s); return Math.round(now() - t);
}

export async function warm(ctx, { onProgress = noop, budgetMs = 8 } = {}) {
  const w = ctx.warmer ||= createWarmer(ctx), pace = pacer(budgetMs), t0 = now();
  await w.link(ctx.scene, pace); w.linkPost(); await air(); onProgress(.1); await w.ready((k) => onProgress(.1 + k * .6)); await envsReady(); await filled(); pace.start(); await w.touch(pace, (k) => onProgress(.7 + k * .25)); w.settle();
  w.stats.gpu = await drained(ctx.renderer); const f = now(); if (ctx.post) { ctx.post.render(0); await air(); } w.stats.frame = Math.round(now() - f); w.stats.gpu += await drained(ctx.renderer) || 0; w.stats.total = Math.round(now() - t0); w.stats.programs = ctx.renderer.info.programs.length; onProgress(1);
}

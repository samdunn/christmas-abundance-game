// The Nose picks a chimney, Santa throws, physics agrees.
import * as THREE from 'three';
import { toScreen } from '../core/bend.js';
const V = THREE.Vector3, clamp = THREE.MathUtils.clamp;

export function createToss(ctx, run) {
  const light = () => 1 - (ctx.route?.place?.gravity ?? 1); // 0 on Earth. On the moon (.6) a throw takes a third longer, goes twice as high and hangs at the top; it lands on the same house all the same
  const r = ctx.run, S = r.sleigh, fly = []; const scr = {}, tmp = new V(), nose = new V(), aim = new V(); let cool = 0, hold = 0;
  // laser from the Nose: a thin hot core and a soft glow, plus a dot where it lands
  const L = new THREE.Group(); const mk = (rad, col, op) => { const g = new THREE.CylinderGeometry(rad, rad, 1, 6, 24, true); g.translate(0, .5, 0); g.rotateX(-Math.PI / 2); const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); m.frustumCulled = false; L.add(m); return m; };
  const core = mk(.045, new THREE.Color(7, .35, .3), .95), glow = mk(.17, new THREE.Color(2.2, .08, .06), .28); ctx.scene.add(L);
  const dotT = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, '#fff'); g.addColorStop(.18, '#ff8a7a'); g.addColorStop(.5, 'rgba(255,30,20,.35)'); g.addColorStop(1, 'rgba(255,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
  const dot = new THREE.Sprite(new THREE.SpriteMaterial({ map: dotT, color: new THREE.Color(5, 1.2, 1), blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, transparent: true, fog: false })); dot.frustumCulled = false; ctx.scene.add(dot);
  // where the next one lands: slides over the street as he steers, and sits on a house as soon as one is close
  const ringT = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'); x.translate(64, 64); x.lineCap = 'round'; for (let i = 0; i < 3; i++) { x.strokeStyle = '#fff'; x.lineWidth = 11; x.beginPath(); x.arc(0, 0, 50, i * 2.094 + .16, i * 2.094 + 1.94); x.stroke(); } x.fillStyle = '#fff'; x.beginPath(); x.arc(0, 0, 9, 0, 7); x.fill(); return new THREE.CanvasTexture(c); })();
  const ring = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 4, 4).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: ringT, transparent: true, depthWrite: false, depthTest: false, fog: false })); ring.frustumCulled = false; ring.renderOrder = 8; ctx.scene.add(ring); const RING = { free: new THREE.Color(1.5, 1.4, 1.2), gift: new THREE.Color(2.4, 1.5, .32), coal: new THREE.Color(2.6, .16, .16) };
  const spot = new V(), aimAt = (o) => o.copy(ctx.aim.free); let lockedAt = 0;
  const near = 15, far = () => 84 + r.speed * .5; let slip = null, slipT = 0; // slip: the house that lost the lock a blink ago without a toss

  function pick(input) {
    if (ctx.route.plan.on) return ctx.aim.house && !ctx.aim.house.pending && !ctx.aim.house.served ? ctx.aim.house : null;
    const W = innerWidth, H = innerHeight; let best = null, bs = 1e9; const lead = S.pos.x + S.vel.x * .22; const mouse = input.mode === 'mouse' && !input.auto;
    // a phone shows a narrow slice of the street and nobody points at a house, so the lock itself has to give people time to read: it takes houses early (about 1.4 s
    // before they leave the picture, at any speed), then stays with one until it is served, out of sight or clearly steered away from
    const touch = input.mode === 'touch', best0 = touch ? 34 + r.speed * 1.2 : 36;
    for (const h of ctx.route.houses) {
      if (h.served || h.pending) continue; const c = h.chimney, dz = S.pos.z - c.z; if (dz < near || dz > far()) continue; const dx = Math.abs(c.x - lead); let s;
      if (mouse) { toScreen(c, ctx.camera, W, H, scr); if (scr.behind) continue; const d = Math.hypot(scr.x - input.px, (scr.y - input.py) * .8) / H; if (dx > 27) continue; s = d * 100 + Math.max(0, dx - 14) * 1.2 + dz * .06; if (d > .42) continue; }
      else { if (dx > (touch && h === r.lock ? 22.5 : 17.5)) continue; s = dx * 1.15 + Math.abs(dz - best0) * .32 + (dz < 24 ? 5 : 0); }
      let keep = mouse ? 6 : 9; if (touch) { toScreen(c, ctx.camera, W, H, scr); if (scr.behind || scr.x < 4 || scr.x > W - 4) s += 14; else keep = 40; }
      if (h === r.lock) s -= keep; if (s < bs) { bs = s; best = h; }
    }
    return best;
  }
  // a tap on a house means that house, wall or chimney, as long as the sleigh can reach it
  function under(x, y) {
    const W = innerWidth, H = innerHeight, f = H / (2 * Math.tan(ctx.camera.fov * Math.PI / 360)); let best = null, bs = 1e9;
    for (const h of ctx.extras.targets()) {
      if (h.served || h.pending) continue; const c = h.chimney, dz = S.pos.z - c.z; if (dz < near - 3 || dz > far() + 10 || Math.abs(c.x - S.pos.x) > 27) continue;
      toScreen(c, ctx.camera, W, H, scr); if (scr.behind) continue; const x0 = scr.x, y0 = scr.y, half = 5 * f / scr.dist; tmp.copy(c).setY(0); toScreen(tmp, ctx.camera, W, H, scr); if (scr.behind) continue;
      const ex = scr.x - x0, ey = scr.y - y0, k = clamp(((x - x0) * ex + (y - y0) * ey) / (ex * ex + ey * ey + 1e-6), 0, 1), d = Math.hypot(x - x0 - ex * k, y - y0 - ey * k); if (d > half + 26) continue; const s = d / half + dz * .004; if (s < bs) /* nearest to the middle of a house, so a small one behind a big one can be hit too */ { bs = s; best = h; }
    }
    return best;
  }
  function visual(kind) {
    let p = null; try { p = ctx.fx?.payload?.(kind); } catch (e) { console.error('payload', e); } if (p) return p;
    const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: kind === 'coal' ? 0x15151c : 0xd8232a, roughness: .5, emissive: kind === 'coal' ? 0x441100 : 0x330000 })); m.scale.setScalar(kind === 'big' ? 9 : 1.6); m.castShadow = true; ctx.scene.add(m); let a = 0; return { move(q) { m.position.copy(q); a += .2; m.rotation.set(a, a * .7, 0); }, end() { m.removeFromParent(); } };
  }
  function launch(kind, to, house, T) {
    const from = new V(); if (ctx.hero?.muzzle) ctx.hero.muzzle(kind, from); if (!from.lengthSq() || Math.abs(from.z - S.pos.z) > 30) from.copy(S.pos).add(tmp.set(0, 1.5, 0));
    let tr = null; try { tr = ctx.fx?.trail?.(kind); } catch {} const o = { kind, from, to: to.clone(), house, T, t: 0, arc: kind === 'big' ? 9 : (2.6 + from.distanceTo(to) * .05) * (1 + light() * 1.7), hang: kind === 'big' ? 0 : light() * .11, vis: visual(kind), tr, pos: from.clone(), prev: from.clone() }; fly.push(o); ctx.bus.emit('toss', { kind, from, to: o.to, house, T }); return o;
  }
  // Unless the player wants to pick for himself (settings.own), every button throws what the house has coming. at: {x, y} of a tap on the street
  const easy = () => !ctx.settings?.own;
  function toss(kind, at) {
    if (!r.active || r.over || ctx.chase.hero.on) return; if (kind === 'big') return run.big(); if (cool > 0) return; cool = .09;
    // nobody reacts within a fifth of a second: a toss right after the lock moved on was meant for the house before
    // a tap or a click on the marker itself is always the right delivery
    const M = r.markAt, on = at && !at.mouse && M && r.lock && Math.hypot(at.x - M.x, at.y - M.y) < M.r ? r.lock : null; if (on) kind = on.info.naughty ? 'coal' : 'gift';
    let h = on || (at && !at.mouse && under(at.x, at.y)) || (slipT > 0 && slip && !slip.served && !slip.pending && S.pos.z - slip.chimney.z > 7 && (easy() || (kind === 'coal') === !!slip.info.naughty) ? slip : r.lock); slip = null;
    // the marker jumped to this house a blink ago and it wants the other thing: nobody can have meant that, so the throw finds somebody who does
    if (!easy() && h && h === r.lock && !on && ctx.route.plan.on && !ctx.aim.own && ctx.realTime - lockedAt < .2 && (kind === 'coal') !== !!h.info.naughty) h = ctx.aim.pick(kind); if (easy()) { const all = h ? !!h.info.naughty : ctx.route.place?.naughty?.(); /* nobody there: in a place where all get the same it is that */ if (all != null) kind = all ? 'coal' : 'gift'; } else if (h && ctx.powers?.fixKind) kind = ctx.powers.fixKind(h, kind) || kind;
    if (h) { const d = S.pos.distanceTo(h.chimney); const T = (ctx.route.plan.on ? clamp(d / 160, .3, .55) : clamp(d / (64 + r.speed * .55), .36, .82)) * (1 + light() * .55); h.pending = 1; try { h.incoming?.(kind, T); } catch (e) { console.error(e); } launch(kind, h.chimney, h, T); if (r.lock === h || !r.lock) { r.lock = null; ctx.bus.emit('lock', { house: null }); } }
    else { aimAt(aim); let p = null; try { p = ctx.props?.hitTest?.(aim, 13); } catch (e) { console.error(e); } if (p) aim.set(p.x, Math.min(2, p.h * .6), p.z); launch(kind, aim, null, .42); } // no house there: a snowman, a car, a tree, and if there is really nothing the street far ahead, never the ground below him
    ctx.hero?.toss?.(kind, h ? h.chimney : aim);
  }
  ctx.bus.on('input', (e) => { if (e.big) toss('big'); else if (e.gift) toss('gift', e.x == null ? null : e); else if (e.coal) toss('coal'); });
  ctx.bus.on('big:start', ({ target }) => { const o = launch('big', target.clone().setY(4.4), null, 1.05); o.big = true; });
  function land(o) {
    o.vis.end?.(); o.tr?.end?.();
    if (o.big) { if (r.big) { r.big.landed = true; bigBox(o.to); } return; }
    if (o.house?.mover) { ctx.extras.hit(o.house, o.kind); return; } if (o.house) { run.resolve(o.house, o.kind); return; }
    let prop = null; try { prop = ctx.props?.hitTest?.(o.to, 3.4); } catch (e) { console.error(e); } const what = prop?.what || prop?.kind || (Math.abs(o.to.x) < 6 ? 'street' : 'yard');
    if (prop) { try { ctx.props.smash(prop, o.kind, tmp.set(S.vel.x * .2, 4, -r.speed * .5)); } catch (e) { console.error(e); } } const p = o.to.clone();
    if (o.kind === 'gift') { ctx.fx?.cheerBurst?.(p, { power: .55, floorY: 0 }); ctx.fx?.burst?.('present', p, { n: 5, speed: 8 }); } else { ctx.fx?.coalBlast?.(p, { power: .5, floorY: 0 }); }
    ctx.bus.emit('shock', { pos: p, radius: 13, strength: .7, kind: o.kind === 'gift' ? 'cheer' : 'coal' }); if (!prop) ctx.bus.emit('splat', { kind: o.kind, pos: p, what }); ctx.chase.shake(.14);
  }
  // the big one sits in the street, enormous, until it does not
  let boxVis = null; function bigBox(p) { boxVis?.end?.(); boxVis = visual('big'); boxVis.move(p, 1); boxVis.pos = p.clone(); } ctx.bus.on('big:boom', () => { boxVis?.end?.(); boxVis = null; }); ctx.bus.on('run:start', () => { boxVis?.end?.(); boxVis = null; for (const o of fly) { o.vis.end?.(); o.tr?.end?.(); if (o.house) o.house.pending = 0; } fly.length = 0; });
  function update(dt, input) {
    cool -= dt; hold -= dt; slipT -= dt; const prev = r.lock; if (r.active && !r.over) r.lock = hold > 0 && !ctx.route.plan.on ? r.lock : pick(input); else r.lock = input.auto ? pick(input) : null; if (r.lock !== prev) { lockedAt = ctx.realTime; if (prev && input.mode === 'touch' && !ctx.route.plan.on) { slip = prev; slipT = .2; } hold = ctx.route.plan.on ? 0 : .05; ctx.bus.emit('lock', { house: r.lock }); }
    if (r.lock && cool < -.1 && ctx.route.plan.on && easy() && ctx.powers?.active?.('vixen') > 0 && ctx.realTime - lockedAt > .1) toss('gift'); // Vixen has the list and nobody has to pick any more: she throws as well
    for (let i = fly.length - 1; i >= 0; i--) { const o = fly[i]; o.t += dt; const u0 = Math.min(1, o.t / o.T), u = u0 + o.hang * Math.sin(u0 * 6.2832); if (o.house?.mover) o.to.copy(o.house.chimney); /* it drives on, the throw goes after it */ o.prev.copy(o.pos); o.pos.lerpVectors(o.from, o.to, o.kind === 'big' ? u : u * (.55 + .45 * u)); const e = o.kind === 'big' ? u : u; o.pos.y = THREE.MathUtils.lerp(o.from.y, o.to.y, e * e * .55 + e * .45) + o.arc * 4 * e * (1 - e); o.vis.move(o.pos, u); o.tr?.move?.(o.pos); if (u0 >= 1) { fly.splice(i, 1); land(o); } }
    if (boxVis?.pos) boxVis.move(boxVis.pos, 1);
    ring.visible = r.active && !r.over && ctx.route.plan.on && !ctx.chase.hero.on; if (ring.visible) { const h = r.lock; if (h) spot.copy(h.chimney).setY(h.chimney.y + .7); else aimAt(spot); if (ring.position.distanceToSquared(spot) > 6400) ring.position.copy(spot); ring.position.lerp(spot, 1 - Math.exp(-(h ? 24 : 40) * dt)); const s = (h ? 5.6 : 8) * (1 + Math.sin(ctx.realTime * 9) * .05); ring.scale.setScalar(s); ring.rotation.y = ctx.realTime * 1.6; ring.material.depthTest = !h; ring.material.color.lerp(h ? h.info.naughty ? RING.coal : RING.gift : RING.free, 1 - Math.exp(-20 * dt)); }
    const h = r.lock, on = !!h && !ctx.chase.hero.on; L.visible = on; dot.visible = on; if (on) { if (ctx.hero?.nose) ctx.hero.nose(nose); else nose.copy(S.pos).add(tmp.set(0, -1, -14)); const d = nose.distanceTo(h.chimney); L.position.copy(nose); L.lookAt(h.chimney); L.rotateY(Math.PI); const f = .8 + Math.sin(ctx.realTime * 50) * .2; core.scale.set(1, 1, d); glow.scale.set(1.2 + f * .4, 1.2 + f * .4, d); core.material.opacity = .75 + f * .2; dot.position.copy(h.chimney); dot.scale.setScalar(2.2 + f * .8); }
  }
  return { update, toss, fly, pick, under };
}

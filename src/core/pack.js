// Models in the site build travel packed, at a third of their size: numbers rounded to what the eye can see, the bytes sorted by their place in the number,
// each one written as the difference to the one before, then gzip. tools/build.mjs packs, the browser unpacks in a few milliseconds. In development the plain .glb is used.
//   pack(glb: Uint8Array) -> Uint8Array (not yet gzipped)     unpack(bytes) -> ArrayBuffer of a normal .glb
const SIZE = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 }, WIDTH = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };
export function pack(glb) {
  const dv = new DataView(glb.buffer, glb.byteOffset, glb.length), jl = dv.getUint32(12, true), gltf = JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + jl))), size = dv.getUint32(20 + jl, true), bin = glb.slice(28 + jl, 28 + jl + size); if (gltf.images || gltf.buffers.length !== 1) return null;
  const role = {}; for (const m of gltf.meshes) for (const p of m.primitives) { for (const k in p.attributes) role[p.attributes[k]] = k; role[p.indices] = 'INDEX'; } const parts = [], data = [], seen = new Set();
  gltf.accessors.forEach((a, i) => {
    const v = gltf.bufferViews[a.bufferView], w = WIDTH[a.type], c = SIZE[a.componentType], e = c * w, st = v.byteStride || e, off = (v.byteOffset || 0) + (a.byteOffset || 0), key = off + '/' + e; if (seen.has(key)) return; seen.add(key); const n = a.count, k = role[i];
    if (a.componentType === 5126 && k) { const b = new DataView(bin.buffer); for (let j = 0; j < w; j++) { let top = 0; for (let q = 0; q < n; q++) top = Math.max(top, Math.abs(b.getFloat32(off + q * st + j * 4, true))); const step = k === 'NORMAL' ? 1 / 128 : 2 ** (Math.ceil(Math.log2(top || 1)) - (k === 'POSITION' ? 14 : 15)); for (let q = 0; q < n; q++) { const at = off + q * st + j * 4; b.setFloat32(at, Math.round(b.getFloat32(at, true) / step) * step, true); } } }
    const out = new Uint8Array(e * n); data.push(out);
    if (k === 'INDEX' && c > 1) { parts.push([off, n, e, st, 1]); let p = 0; for (let q = 0; q < n; q++) { let x = 0; for (let j = 0; j < c; j++) x |= bin[off + q * st + j] << (8 * j); const d = x - p; p = x; const z = (d << 1) ^ (d >> 31); for (let j = 0; j < c; j++) out[j * n + q] = z >>> (8 * j); } }
    else { parts.push([off, n, e, st, 0]); for (let j = 0; j < e; j++) { let p = 0; for (let q = 0; q < n; q++) { const x = bin[off + q * st + j]; out[j * n + q] = x - p; p = x; } } }
  });
  const head = new TextEncoder().encode(JSON.stringify({ gltf, size, parts })), all = new Uint8Array(4 + head.length + data.reduce((s, x) => s + x.length, 0)); new DataView(all.buffer).setUint32(0, head.length, true); all.set(head, 4); let p = 4 + head.length; for (const d of data) { all.set(d, p); p += d.length; } return all;
}
export function unpack(raw) {
  const hl = new DataView(raw.buffer, raw.byteOffset).getUint32(0, true), H = JSON.parse(new TextDecoder().decode(raw.subarray(4, 4 + hl))), js = new TextEncoder().encode(JSON.stringify(H.gltf)), jl = js.length + 3 & ~3, bl = H.size + 3 & ~3, out = new Uint8Array(28 + jl + bl), o = new DataView(out.buffer), bin = 28 + jl;
  [0x46546c67, 2, out.length, jl, 0x4e4f534a].forEach((x, i) => o.setUint32(i * 4, x, true)); out.fill(32, 20, 20 + jl); out.set(js, 20); o.setUint32(20 + jl, bl, true); o.setUint32(24 + jl, 0x004e4942, true); let p = 4 + hl;
  for (const [off, n, e, st, kind] of H.parts) {
    if (kind) { let x = 0; for (let q = 0; q < n; q++) { let z = raw[p + q] | raw[p + n + q] << 8; if (e === 4) z |= raw[p + 2 * n + q] << 16 | raw[p + 3 * n + q] << 24; x = x + (z >>> 1 ^ -(z & 1)) | 0; if (e === 2) o.setUint16(bin + off + q * st, x, true); else o.setUint32(bin + off + q * st, x, true); } p += e * n; }
    else for (let j = 0; j < e; j++) { let v = 0, w = bin + off + j; for (let q = 0; q < n; q++, w += st) out[w] = v = v + raw[p++] & 255; }
  }
  return out.buffer;
}
// what the loading screen has already fetched (it counts the bytes) is handed over instead of being asked for again
export async function grab(url) { const got = typeof window !== 'undefined' && window.__load?.got, k = got && new URL(url, location.href).pathname, e = got?.[k]; if (e) try { delete got[k]; return new Response(await e); } catch { /* ask again */ } return fetch(url); }
export async function fetchPacked(url) { const r = await grab(url); if (!r.ok) throw new Error(r.status + ' ' + url); return unpack(new Uint8Array(await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())); }

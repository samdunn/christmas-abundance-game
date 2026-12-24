// The handful of vector sums the worker needs, with the same formulas as three.js: without this it would have to download and read all of three (25 KB more).
export class Vector3 {
  constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
  set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
  copy(v) { return this.set(v.x, v.y, v.z); }
  clone() { return new Vector3(this.x, this.y, this.z); }
  add(v) { this.x += v.x; this.y += v.y; this.z += v.z; return this; }
  addScaledVector(v, s) { this.x += v.x * s; this.y += v.y * s; this.z += v.z * s; return this; }
  dot(v) { return this.x * v.x + this.y * v.y + this.z * v.z; }
  length() { return Math.sqrt(this.x * this.x + this.y * this.y + this.z * this.z); }
  multiplyScalar(s) { this.x *= s; this.y *= s; this.z *= s; return this; }
  normalize() { return this.multiplyScalar(1 / (this.length() || 1)); }
  crossVectors(a, b) { return this.set(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x); }
  applyMatrix4(m) { const { x, y, z } = this, e = m.elements, w = 1 / (e[3] * x + e[7] * y + e[11] * z + e[15]); return this.set((e[0] * x + e[4] * y + e[8] * z + e[12]) * w, (e[1] * x + e[5] * y + e[9] * z + e[13]) * w, (e[2] * x + e[6] * y + e[10] * z + e[14]) * w); }
  transformDirection(m) { const { x, y, z } = this, e = m.elements; return this.set(e[0] * x + e[4] * y + e[8] * z, e[1] * x + e[5] * y + e[9] * z, e[2] * x + e[6] * y + e[10] * z).normalize(); }
}
export class Matrix4 {
  constructor() { this.elements = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; }
  clone() { const m = new Matrix4(); m.elements = this.elements.slice(); return m; }
  multiply(m) { const a = this.elements, b = m.elements, t = new Array(16); for (let c = 0; c < 16; c += 4) for (let r = 0; r < 4; r++) t[c + r] = a[r] * b[c] + a[4 + r] * b[c + 1] + a[8 + r] * b[c + 2] + a[12 + r] * b[c + 3]; this.elements = t; return this; }
  // place, turn (first z, then x, then y: three's order 'YXZ'), size
  pose(px, py, pz, rx, ry, rz, sx, sy, sz) {
    const c1 = Math.cos(rx / 2), c2 = Math.cos(ry / 2), c3 = Math.cos(rz / 2), s1 = Math.sin(rx / 2), s2 = Math.sin(ry / 2), s3 = Math.sin(rz / 2), x = s1 * c2 * c3 + c1 * s2 * s3, y = c1 * s2 * c3 - s1 * c2 * s3, z = c1 * c2 * s3 - s1 * s2 * c3, w = c1 * c2 * c3 + s1 * s2 * s3;
    const x2 = x + x, y2 = y + y, z2 = z + z, xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2, wx = w * x2, wy = w * y2, wz = w * z2;
    this.elements = [(1 - (yy + zz)) * sx, (xy + wz) * sx, (xz - wy) * sx, 0, (xy - wz) * sy, (1 - (xx + zz)) * sy, (yz + wx) * sy, 0, (xz + wy) * sz, (yz - wx) * sz, (1 - (xx + yy)) * sz, 0, px, py, pz, 1]; return this;
  }
}
const lin = (c) => c < .04045 ? c * .0773993808 : Math.pow(c * .9478672986 + .0521327014, 2.4);
export class Color {
  constructor(c) { this.r = this.g = this.b = 1; if (c !== undefined) this.set(c); }
  set(c) { if (typeof c === 'string') c = parseInt(c.slice(1), 16); if (typeof c === 'number') { this.r = lin((c >> 16 & 255) / 255); this.g = lin((c >> 8 & 255) / 255); this.b = lin((c & 255) / 255); } else { this.r = c.r; this.g = c.g; this.b = c.b; } return this; }
}

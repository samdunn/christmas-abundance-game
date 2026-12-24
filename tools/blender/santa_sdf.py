# Tiny signed-distance-field sculpting kit used by santa.py (numpy + the OpenVDB that ships with Blender).
import bpy, math, time
import numpy as np
import openvdb as vdb
F = np.float32
def V(*a): return np.array(a, dtype=F)
def ln(v): return np.sqrt((v * v).sum(-1))
def nz(v): v = np.asarray(v, dtype=F); return v / np.maximum(np.sqrt((v * v).sum(-1, keepdims=True)), 1e-9)
def sat(x): return np.clip(x, 0, 1)
def ss(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def mix(a, b, t): return a + (b - a) * t
def rot(axis, deg):
    a = nz(V(*axis)); t = math.radians(deg); c, s = math.cos(t), math.sin(t); x, y, z = a
    return np.array([[c+x*x*(1-c), x*y*(1-c)-z*s, x*z*(1-c)+y*s], [y*x*(1-c)+z*s, c+y*y*(1-c), y*z*(1-c)-x*s], [z*x*(1-c)-y*s, z*y*(1-c)+x*s, c+z*z*(1-c)]], dtype=F)
# --- primitives (P is Nx3)
def sphere(P, c, r): return ln(P - V(*c)) - r
def ellip(P, c, r, R=None):
    q = P - V(*c)
    if R is not None: q = q @ R
    r = V(*r); k0 = ln(q / r); k1 = ln(q / (r * r)); return k0 * (k0 - 1) / np.maximum(k1, 1e-5)
def cone(P, a, b, ra, rb):
    a = V(*a); b = V(*b); ab = b - a; t = np.clip(((P - a) @ ab) / (ab @ ab), 0, 1); return ln(P - a - t[:, None] * ab) - (ra + (rb - ra) * t)
def rbox(P, c, h, r, R=None):
    q = P - V(*c)
    if R is not None: q = q @ R
    q = np.abs(q) - (V(*h) - r); return ln(np.maximum(q, 0)) + np.minimum(q.max(-1), 0) - r
def smin(a, b, k): h = np.clip(.5 + .5 * (b - a) / k, 0, 1); return b + (a - b) * h - k * h * (1 - h)
def smax(a, b, k): return -smin(-a, -b, k)
def tube(P, pts, rad, k=.02):
    d = None
    for i in range(len(pts) - 1):
        e = cone(P, pts[i], pts[i + 1], rad[i], rad[i + 1]); d = e if d is None else smin(d, e, k)
    return d
def ring(P, c, rx, ry, r, R=None):   # elliptical torus lying in local xy; returns (distance, angle)
    q = P - V(*c)
    if R is not None: q = q @ R
    s = V(rx, ry); u = q[:, :2] / s; l = np.maximum(ln(u), 1e-6); a = np.arctan2(u[:, 1], u[:, 0])
    on = np.stack([np.cos(a) * rx, np.sin(a) * ry], -1)
    dr = np.sign(l - 1) * ln(q[:, :2] - on); return np.sqrt(dr * dr + q[:, 2] ** 2) - r, a
# --- noise
def _h(i, j, k, s):
    with np.errstate(over='ignore'):
        n = (i.astype(np.uint32) * np.uint32(374761393)) ^ (j.astype(np.uint32) * np.uint32(668265263)) ^ (k.astype(np.uint32) * np.uint32(2246822519)) ^ np.uint32((s * 3266489917) & 0xffffffff)
        n = (n ^ (n >> np.uint32(13))) * np.uint32(1274126177); n = (n ^ (n >> np.uint32(15))) * np.uint32(2654435761); return (n ^ (n >> np.uint32(16))).astype(F) / F(4294967296.)
def noise(P, s=0):
    i = np.floor(P).astype(np.int32); f = (P - i).astype(F); f = f * f * (3 - 2 * f); r = 0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                w = (f[:, 0] if dx else 1 - f[:, 0]) * (f[:, 1] if dy else 1 - f[:, 1]) * (f[:, 2] if dz else 1 - f[:, 2])
                r = r + w * _h(i[:, 0] + dx, i[:, 1] + dy, i[:, 2] + dz, s)
    return r
def fbm(P, o=3, s=0):
    r = 0; a = .5; t = 0
    for k in range(o): r = r + a * noise(P * F(2 ** k) + F(k * 7.3), s + k); t += a; a *= .5
    return r / t
def worley(P, s=0):
    i = np.floor(P).astype(np.int32); f = (P - i).astype(F); b = np.full(len(P), 9., F)
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            for dz in (-1, 0, 1):
                a, bb, c = i[:, 0] + dx, i[:, 1] + dy, i[:, 2] + dz
                vx = dx + .1 + .8 * _h(a, bb, c, s) - f[:, 0]; vy = dy + .1 + .8 * _h(a, bb, c, s + 1) - f[:, 1]; vz = dz + .1 + .8 * _h(a, bb, c, s + 2) - f[:, 2]
                b = np.minimum(b, vx * vx + vy * vy + vz * vz)
    return np.sqrt(b)
def tufts(P, scale, amp, s=0, stretch=(1, 1, .62)):  # pointy fur clumps, 0..amp
    q = P * F(1. / scale) * V(*stretch); q = q + .35 * np.stack([noise(q * 1.3, 91), noise(q * 1.3, 92), noise(q * 1.3, 93)], -1)
    a = sat(1 - worley(q, s)); b = sat(1 - worley(q * 2.1, s + 5)); return amp * (.75 * a ** 1.3 + .3 * b)
# --- meshing
def grad(f, P, e):
    g = np.empty_like(P)
    for a in range(3):
        o = np.zeros(3, F); o[a] = e; g[:, a] = f(P + o) - f(P - o)
    return nz(g)
def polygonise(f, lo, hi, vox, B=8, pad=.03):   # only samples the blocks the surface can pass through
    lo = V(*lo); hi = V(*hi); nb = np.ceil(((hi - lo) / vox + 1) / B).astype(int); I = np.stack(np.meshgrid(*[np.arange(k) for k in nb], indexing='ij'), -1).reshape(-1, 3)
    run = lambda Q_: np.concatenate([f(Q_[i:i + 400000]) for i in range(0, len(Q_), 400000)]).astype(F)
    d = run((lo + (I * B + (B - 1) / 2) * vox).astype(F)); act = np.abs(d) < (B - 1) / 2 * vox * 1.7321 * 1.25 + pad; K = np.empty((len(I), B * B * B), F); K[:] = (np.sign(d) * 9)[:, None]
    o = np.stack(np.meshgrid(*[np.arange(B)] * 3, indexing='ij'), -1).reshape(-1, 3); K[act] = (run((lo + (I[act][:, None] * B + o[None]).reshape(-1, 3) * vox).astype(F)) / vox).reshape(-1, B * B * B)
    out = K.reshape(*nb, B, B, B).transpose(0, 3, 1, 4, 2, 5).reshape(*(nb * B)); g = vdb.FloatGrid(9.0); g.copyFromArray(np.ascontiguousarray(out)); p, t, q = g.convertToPolygons(0., 0.)
    if len(q): t = np.concatenate([t.reshape(-1, 3), q[:, [0, 1, 2]], q[:, [0, 2, 3]]])
    return lo + p.astype(F) * vox, t.astype(np.int64)
def decimate(P, T, tris):
    if len(T) <= tris: return P, T
    me = bpy.data.meshes.new('t'); me.vertices.add(len(P)); me.vertices.foreach_set('co', P.ravel()); me.loops.add(len(T) * 3); me.loops.foreach_set('vertex_index', T.ravel().astype(np.int32))
    me.polygons.add(len(T)); me.polygons.foreach_set('loop_start', np.arange(0, len(T) * 3, 3, dtype=np.int32)); me.update(calc_edges=True); me.validate()
    ob = bpy.data.objects.new('t', me); bpy.context.collection.objects.link(ob); m = ob.modifiers.new('d', 'DECIMATE'); m.ratio = tris / len(T); m.use_collapse_triangulate = True
    ev = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()); d = ev.to_mesh(); d.calc_loop_triangles()
    p = np.empty(len(d.vertices) * 3, F); d.vertices.foreach_get('co', p); t = np.empty(len(d.loop_triangles) * 3, np.int32); d.loop_triangles.foreach_get('vertices', t)
    ev.to_mesh_clear(); bpy.data.objects.remove(ob); bpy.data.meshes.remove(me); return p.reshape(-1, 3), t.reshape(-1, 3).astype(np.int64)
def sculpt(f, lo, hi, vox, tris, eps=None):
    """field -> (P, N, T): polygonised, decimated, snapped back to the field, normals from the field itself"""
    P, T = polygonise(f, lo, hi, vox); P, T = decimate(P, T, tris); e = eps or vox * .8
    N = grad(f, P, e); P = P - N * np.clip(f(P), -vox, vox)[:, None] * .8; N = grad(f, P, e)
    fn = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]); s = (fn * N[T].mean(1)).sum(-1)
    if (s > 0).mean() < .5: T = T[:, ::-1]; fn = -fn; s = -s
    ok = ln(fn) > 1e-10; return P, N, T[ok]
def occl(f, P, N, R):
    a = 0; t = 0; w = 1.
    for k in range(1, 6):
        d = R * k / 5; a = a + w * np.clip(d - f(P + N * d), 0, None) / d; t += w; w *= .8
    return 1 - sat(a / t)
def curv(f, P, h):  # >0 on ridges, <0 in creases (1/m)
    s = -6 * f(P)
    for a in range(3):
        o = np.zeros(3, F); o[a] = h; s = s + f(P + o) + f(P - o)
    return s / (h * h)
# --- swept shapes
def bez(p, n):
    t = np.linspace(0, 1, n, dtype=F)[:, None]; p = np.asarray(p, F); return (1-t)**3*p[0] + 3*(1-t)**2*t*p[1] + 3*(1-t)*t*t*p[2] + t**3*p[3]
def catmull(p, n, closed=False):
    p = np.asarray(p, F); m = len(p); out = []
    segs = m if closed else m - 1; g = lambda i: p[i % m] if closed else p[min(max(i, 0), m - 1)]
    for u in np.linspace(0, segs, n, endpoint=not closed):
        i = min(int(u), segs - 1); t = u - i; a, b, c, d = g(i - 1), g(i), g(i + 1), g(i + 2)
        out.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return np.asarray(out, F)
def sweep(path, w, h, up, sides=6, closed=False, ridge=0., power=2., caps=True, twist=0.):
    """tapered tube along path. w/h half-width/half-height per point, up = outward vector(s). -> P, N, T, along(0..1), around(cos,sin)"""
    path = np.asarray(path, F); n = len(path); w = np.broadcast_to(np.asarray(w, F), (n,)); h = np.broadcast_to(np.asarray(h, F), (n,)); up = np.broadcast_to(np.asarray(up, F), (n, 3))
    tan = nz(np.roll(path, -1, 0) - np.roll(path, 1, 0)) if closed else nz(np.gradient(path, axis=0))
    U = nz(up - tan * (up * tan).sum(-1, keepdims=True)); S = np.cross(tan, U)
    if twist: tw = np.linspace(0, twist, n)[:, None]; U, S = U * np.cos(tw) + S * np.sin(tw), S * np.cos(tw) - U * np.sin(tw)
    a = np.arange(sides) * 2 * math.pi / sides + (math.pi / sides if power > 2 else 0); c, s = np.cos(a), np.sin(a)
    c = np.sign(c) * np.abs(c) ** (2 / power); s = np.sign(s) * np.abs(s) ** (2 / power)
    r = np.where(s > 0, s * (1 + ridge), s)
    P = path[:, None] + S[:, None] * (c[None, :, None] * w[:, None, None]) + U[:, None] * (r[None, :, None] * h[:, None, None])
    N = S[:, None] * (c[None, :, None] * np.maximum(h, 1e-5)[:, None, None]) + U[:, None] * (s[None, :, None] * np.maximum(w, 1e-5)[:, None, None])
    P = P.reshape(-1, 3); N = nz(N.reshape(-1, 3)); T = []; m = n if closed else n - 1
    for i in range(m):
        for j in range(sides):
            a0 = i * sides + j; a1 = i * sides + (j + 1) % sides; b0 = ((i + 1) % n) * sides + j; b1 = ((i + 1) % n) * sides + (j + 1) % sides; T += [(a0, b0, a1), (a1, b0, b1)]
    along = np.repeat(np.linspace(0, 1, n), sides); ar = np.tile(np.stack([c, s], -1), (n, 1))
    if caps and not closed:
        k = len(P); P = np.concatenate([P, path[[0, -1]]]); N = np.concatenate([N, -tan[[0]], tan[[-1]]]); along = np.concatenate([along, [0, 1]]); ar = np.concatenate([ar, [[0, 0], [0, 0]]])
        for j in range(sides): T += [(k, j, (j + 1) % sides), (k + 1, (n - 1) * sides + (j + 1) % sides, (n - 1) * sides + j)]
    T = np.asarray(T, np.int64); fn = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]); s_ = (fn * N[T].mean(1)).sum(-1)
    if (s_ > 0).mean() < .5: T = T[:, ::-1]
    return P.astype(F), N.astype(F), T, along.astype(F), ar.astype(F)
def hexc(h): h = h.lstrip('#'); return np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)], F)
def lin(c): return np.where(c <= .04045, c / 12.92, ((np.maximum(c, 0) + .055) / 1.055) ** 2.4)

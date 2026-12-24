# Small SDF modelling kit used by residents.py: soft shapes -> surface nets -> Blender decimate -> painted vertex data -> GLB
import bpy, numpy as np, json, struct, math
np.seterr(all='ignore')
A = lambda *v: np.array(v[0] if len(v) == 1 else v, float)


def ln(v): return np.sqrt((v * v).sum(-1))


def smin(a, b, k):
    if k <= 0: return np.minimum(a, b)
    h = np.clip(.5 + .5 * (b - a) / k, 0, 1)
    return b * (1 - h) + a * h - k * h * (1 - h)


def smax(a, b, k): return -smin(-a, -b, k)


def rotm(rx=0, ry=0, rz=0):
    x, y, z = map(math.radians, (rx, ry, rz))
    X = A([[1, 0, 0], [0, math.cos(x), -math.sin(x)], [0, math.sin(x), math.cos(x)]])
    Y = A([[math.cos(y), 0, math.sin(y)], [0, 1, 0], [-math.sin(y), 0, math.cos(y)]])
    Z = A([[math.cos(z), -math.sin(z), 0], [math.sin(z), math.cos(z), 0], [0, 0, 1]])
    return Z @ Y @ X


def ell(c, r, rot=None):
    c = A(c); r = A(r); R = rotm(*rot) if rot else None
    def f(p):
        q = p - c
        if R is not None: q = q @ R
        k0 = ln(q / r); k1 = ln(q / (r * r)) + 1e-9
        return np.where(k0 < 1e-4, -r.min(), k0 * (k0 - 1) / k1)
    return f


def sph(c, r): return lambda p: ln(p - A(c)) - r


def cap(a, b, ra, rb=None):
    a = A(a); b = A(b); rb = ra if rb is None else rb; ba = b - a; bb = (ba * ba).sum() + 1e-9
    def f(p):
        t = np.clip(((p - a) @ ba) / bb, 0, 1)
        return ln(p - a - t[:, None] * ba) - (ra + (rb - ra) * t)
    return f


def flat(f, c, s):
    # squash space around c (s = scale of each axis), keeps distances conservative
    c = A(c); s = A(s); m = s.min()
    return lambda p: f((p - c) / s + c) * m


def chain(pts, rs, k=.02):
    fs = [cap(pts[i], pts[i + 1], rs[i], rs[i + 1]) for i in range(len(pts) - 1)]
    def f(p):
        d = fs[0](p)
        for g in fs[1:]: d = smin(d, g(p), k)
        return d
    return f


def box(c, b, r=.02, rot=None):
    c = A(c); b = A(b) - r; R = rotm(*rot) if rot else None
    def f(p):
        q = p - c
        if R is not None: q = q @ R
        q = np.abs(q) - b
        return ln(np.maximum(q, 0)) + np.minimum(q.max(-1), 0) - r
    return f


def tor(c, R0, r, rot=None, sc=(1, 1, 1)):
    c = A(c); R = rotm(*rot) if rot else None; sc = A(sc)
    def f(p):
        q = p - c
        if R is not None: q = q @ R
        q = q / sc
        return np.hypot(np.hypot(q[:, 0], q[:, 2]) - R0, q[:, 1]) * sc.min() - r
    return f


def plane(c, n):
    c = A(c); n = A(n); n = n / np.linalg.norm(n)
    return lambda p: (p - c) @ n


class S:
    """SDF made of ordered ops. add = smooth union, cut = smooth subtraction, clip = intersection."""
    def __init__(s): s.ops = []; s.disp = None
    def add(s, f, k=.04): s.ops.append(('u', f, k)); return s
    def cut(s, f, k=.02): s.ops.append(('s', f, k)); return s
    def clip(s, f, k=.02): s.ops.append(('i', f, k)); return s
    def both(s, mk, k=.04, op='u'):
        for sx in (1, -1): s.ops.append((op, mk(sx), k))
        return s
    def displace(s, f): s.disp = f; return s
    def __call__(s, p):
        d = None
        for o, f, k in s.ops:
            v = f(p)
            if d is None: d = v
            elif o == 'u': d = smin(d, v, k)
            elif o == 's': d = smax(d, -v, k)
            else: d = smax(d, v, k)
        if s.disp is not None: d = d + s.disp(p)
        return d


def grad(f, p, e=.004):
    g = np.zeros_like(p)
    for i in range(3):
        o = np.zeros(3); o[i] = e
        g[:, i] = f(p + o) - f(p - o)
    n = ln(g)[:, None]
    return g / np.maximum(n, 1e-9)


def nets(f, lo, hi, h):
    lo = A(lo) - 2 * h; hi = A(hi) + 2 * h
    n = np.ceil((hi - lo) / h).astype(int) + 1
    ax = [lo[i] + h * np.arange(n[i]) for i in range(3)]
    s = np.empty(n, bool); gy, gz = np.meshgrid(ax[1], ax[2], indexing='ij')
    for i0 in range(0, n[0], 6):  # a few slices at a time keeps memory small
        xs = ax[0][i0:i0 + 6]; G = np.empty((len(xs) * gy.size, 3)); G[:, 0] = np.repeat(xs, gy.size); G[:, 1] = np.tile(gy.ravel(), len(xs)); G[:, 2] = np.tile(gz.ravel(), len(xs)); s[i0:i0 + 6] = (f(G) < 0).reshape(len(xs), n[1], n[2])
    cs = [s[i:n[0] - 1 + i, j:n[1] - 1 + j, k:n[2] - 1 + k] for i in (0, 1) for j in (0, 1) for k in (0, 1)]
    cnt = sum(c.astype(np.int8) for c in cs); act = (cnt > 0) & (cnt < 8)
    idx = -np.ones(act.shape, int); idx[act] = np.arange(act.sum()); cell = np.argwhere(act)
    V = lo + h * (cell + .5); F = []
    for a in range(3):
        b = (a + 1) % 3; c = (a + 2) % 3
        s0 = s.take(np.arange(0, n[a] - 1), axis=a); s1 = s.take(np.arange(1, n[a]), axis=a)
        e = np.argwhere(s0 != s1)
        e = e[(e[:, b] > 0) & (e[:, c] > 0) & (e[:, b] < n[b] - 1) & (e[:, c] < n[c] - 1)]
        if not len(e): continue
        inside = s0[tuple(e.T)]
        def ci(db, dc):
            q = e.copy(); q[:, b] -= db; q[:, c] -= dc
            return idx[tuple(q.T)]
        q = np.stack([ci(1, 1), ci(0, 1), ci(0, 0), ci(1, 0)], 1)
        q[~inside] = q[~inside][:, ::-1]; F.append(q)
    F = np.concatenate(F)
    for _ in range(4): V = V - np.clip(f(V), -h, h)[:, None] * grad(f, V) * .9
    return V, F


def decimate(V, F, tris):
    me = bpy.data.meshes.new('t'); me.from_pydata(V.tolist(), [], F.tolist()); me.update()
    ob = bpy.data.objects.new('t', me); bpy.context.scene.collection.objects.link(ob)
    total = len(F) * (2 if F.shape[1] == 4 else 1)
    if tris < total:
        m = ob.modifiers.new('d', 'DECIMATE'); m.ratio = tris / total; m.use_collapse_triangulate = True
    else:
        ob.modifiers.new('t', 'TRIANGULATE')
    ev = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()); m2 = ev.to_mesh(); m2.calc_loop_triangles()
    v = np.empty(len(m2.vertices) * 3); m2.vertices.foreach_get('co', v)
    t = np.empty(len(m2.loop_triangles) * 3, int); m2.loop_triangles.foreach_get('vertices', t)
    ev.to_mesh_clear(); bpy.data.objects.remove(ob); bpy.data.meshes.remove(me)
    return v.reshape(-1, 3), t.reshape(-1, 3)


def mesh(f, lo, hi, h, tris):
    V0, F0 = nets(f, lo, hi, h); out = []
    for t in tris:
        V, F = decimate(V0, F0, t)
        for _ in range(3): V = V - np.clip(f(V), -h, h)[:, None] * grad(f, V) * .9
        out.append((V, grad(f, V), F))
    return out


def ao(f, V, N, reach=.22):
    o = np.zeros(len(V)); w = 0
    for i, t in enumerate((.12, .3, .6, 1.)):
        d = reach * t; k = .75 ** i
        o += k * np.clip(f(V + N * d + 1e-4) / d, 0, 1); w += k
    return o / w


def hash3(p, s):
    q = np.floor(p * s).astype(np.int64)
    h = (q[:, 0] * 374761393 + q[:, 1] * 668265263 + q[:, 2] * 2147483647) & 0xffffffff
    h = ((h ^ (h >> 13)) * 1274126177) & 0xffffffff
    return ((h ^ (h >> 16)) & 0xffff) / 65535.


def noise(p, s):
    q = p * s; i = np.floor(q); f = q - i; f = f * f * (3 - 2 * f); r = 0
    for a in (0, 1):
        for b in (0, 1):
            for c in (0, 1):
                w = (f[:, 0] if a else 1 - f[:, 0]) * (f[:, 1] if b else 1 - f[:, 1]) * (f[:, 2] if c else 1 - f[:, 2])
                r = r + w * hash3(i + A(a, b, c) + .5, 1)
    return r


def hexc(h):
    c = A([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)])
    return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)


class Char:
    def __init__(s, name, joints, extras=None):
        s.name = name; s.J = joints; s.x = extras or {}; s.L = [dict(V=[], N=[], F=[], B=[], P=[], C=[], n=0) for _ in range(2)]; s.solids = []

    # lod 0: both versions, 1: near only, 2: far only
    def raw(s, V, N, F, B, P, C, lod=0):
        for i, q in enumerate(s.L):
            if lod and lod != i + 1: continue
            for k, v in zip('VNBPC', (V, N, B, P, C)): q[k].append(v)
            q['F'].append(F + q['n']); q['n'] += len(V)

    # f: sdf, box lo/hi, h cell, tris budget, mat id, bones(V)->(b0,b1,w), albedo(V,N)->rgb linear or shade, pat(V)->vec4, hem(V)->0..1
    def part(s, f, lo, hi, h, tris, mat, bones, albedo=None, pat=None, hem=None, solid=True, bright=False, occl=None, far=.27):
        ms = mesh(f, lo, hi, h, [tris] + ([max(20, int(tris * far))] if far else []))
        for i, m in enumerate(ms): s._paint(f, m, i + 1, mat, bones, albedo, pat, hem, bright, occl)
        return f

    def _paint(s, f, m, lod, mat, bones, albedo, pat, hem, bright, occl):
        V, N, F = m
        o = ao(f, V, N, .2)
        if occl is not None:
            for g, amt in occl: o = o * (1 - amt * (1 - np.clip(ao(g, V, N, .25), 0, 1)))
        y0, y1 = V[:, 1].min(), V[:, 1].max(); hgt = (V[:, 1] - y0) / max(1e-3, y1 - y0)
        up = N[:, 1] * .5 + .5
        warm = A(1.10, 1.03, .94); cool = A(.62, .66, .86)
        g = np.clip(.18 + .52 * up + .30 * hgt, 0, 1)[:, None]
        shade = cool * (1 - g) + warm * g
        shade = shade * (.42 + .58 * o)[:, None] * (.93 + .14 * noise(V, 9.))[:, None]
        if mat == 1 or bright: shade = shade * .40 + .60 * (A(.96, .88, .86) * (1 - g) + A(1.12, 1.06, 1.0) * g) * (.50 + .50 * o)[:, None]
        c = shade if albedo is None else shade * (albedo(V, N) if callable(albedo) else albedo)
        b0, b1, w = bones(V) if callable(bones) else (bones, bones, 0)
        B = np.zeros((len(V), 4)); B[:, 0] = b0; B[:, 1] = b1; B[:, 2] = np.clip(w, 0, 1) * 255; B[:, 3] = mat
        P = pat(V) if pat is not None else np.concatenate([V, np.zeros((len(V), 1))], 1)
        C = np.concatenate([c, (hem(V) if hem is not None else np.zeros(len(V)))[:, None]], 1)
        s.raw(V, N, F, B, P, C, lod)


def write_glb(path, chars):
    bin_ = bytearray(); views = []; acc = []; meshes = []; nodes = []
    def put(arr, comp, typ, target, norm=False, mm=False):
        while len(bin_) % 4: bin_.append(0)
        b = arr.tobytes(); views.append(dict(buffer=0, byteOffset=len(bin_), byteLength=len(b), target=target)); bin_.extend(b)
        a = dict(bufferView=len(views) - 1, componentType=comp, count=len(arr), type=typ)
        if norm: a['normalized'] = True
        if mm: a['min'] = arr.min(0).tolist(); a['max'] = arr.max(0).tolist()
        acc.append(a); return len(acc) - 1
    for c, lod in [(c, l) for c in chars for l in (0, 1)]:
        q = c.L[lod]
        V = np.concatenate(q['V']).astype('<f4'); N = np.concatenate(q['N']); N = (N / np.maximum(ln(N)[:, None], 1e-6)).astype('<f4')
        F = np.concatenate(q['F']).astype('<u2').reshape(-1); B = np.round(np.concatenate(q['B'])).clip(0, 255).astype('u1')
        P = np.concatenate(q['P']).astype('<f4'); C = np.round(np.sqrt(np.concatenate(q['C']).clip(0, 1.56) / 1.56) * 255).astype('u1')
        at = dict(POSITION=put(V, 5126, 'VEC3', 34962, mm=True), NORMAL=put(N, 5126, 'VEC3', 34962), _BONE=put(B, 5121, 'VEC4', 34962),
                  _PAT=put(P, 5126, 'VEC4', 34962), _COL=put(C, 5121, 'VEC4', 34962, norm=True))
        meshes.append(dict(name=c.name + ('_far' if lod else ''), primitives=[dict(attributes=at, indices=put(F, 5123, 'SCALAR', 34963))]))
        nodes.append(dict(name=c.name + ('_far' if lod else ''), mesh=len(meshes) - 1, extras=dict(far=lod, J={k: [round(float(x), 4) for x in v] for k, v in c.J.items()}, **c.x)))
        print('%-8s %d verts %5d tris %5d' % (c.name, lod, len(V), len(F) // 3))
    while len(bin_) % 4: bin_.append(0)
    js = json.dumps(dict(asset=dict(version='2.0', generator='christmas-abundance residents'), scene=0, scenes=[dict(nodes=list(range(len(nodes))))], nodes=nodes,
                         meshes=meshes, accessors=acc, bufferViews=views, buffers=[dict(byteLength=len(bin_))]), separators=(',', ':')).encode()
    while len(js) % 4: js += b' '
    with open(path, 'wb') as fh:
        fh.write(struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(bin_)))
        fh.write(struct.pack('<II', len(js), 0x4E4F534A)); fh.write(js); fh.write(struct.pack('<II', len(bin_), 0x004E4942)); fh.write(bin_)
    print('wrote', path, 12 + 16 + len(js) + len(bin_), 'bytes')

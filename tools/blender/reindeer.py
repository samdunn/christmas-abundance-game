# The reindeer: sculpted as signed distance fields in numpy, meshed with OpenVDB, decimated by Blender,
# painted and skinned analytically, written straight to assets/reindeer.glb (Y up, faces -Z, metres).
#   "/c/Program Files/Blender Foundation/Blender 5.1/blender.exe" -b --factory-startup -P tools/blender/reindeer.py
import bpy, os, math, json, struct, time
import numpy as np, openvdb as vdb
T0 = time.time()
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, '..', '..', 'assets', 'reindeer.glb')
rng = np.random.default_rng(12)
def log(*a): print('[deer %.1fs]' % (time.time() - T0), *a, flush=True)
def V(*a): return np.array(a, float)
def nrm(v): return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)
def sstep(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def mix(a, b, t): return a + (b - a) * (t[..., None] if isinstance(t, np.ndarray) and t.ndim == np.ndim(a) - 1 + (np.ndim(a) == 1) else t)
def hexlin(h): c = np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)]) / 255; return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)

# ---------------------------------------------------------------- distance fields
def rcone(p, a, b, r1, r2, sc=None):
    if sc is not None: s = np.array(sc, np.float32); p = p / s; a = a / s; b = b / s
    a = a.astype(np.float32); b = b.astype(np.float32); ba = b - a; l2 = float(ba @ ba)
    if l2 < 1e-10: d = np.linalg.norm(p - a, axis=1) - max(r1, r2)
    else:
        rr = r1 - r2; a2 = l2 - rr * rr; il2 = 1 / l2; pa = p - a; y = pa @ ba; z = y - l2; q = pa * l2 - y[:, None] * ba; x2 = np.einsum('ij,ij->i', q, q)
        y2 = y * y * l2; z2 = z * z * l2; k = np.sign(rr) * rr * rr * x2
        d = (np.sqrt(x2 * a2 * il2) + y * rr) * il2 - r1
        d = np.where(np.sign(y) * a2 * y2 < k, np.sqrt(x2 + y2) * il2 - r1, d); d = np.where(np.sign(z) * a2 * z2 > k, np.sqrt(x2 + z2) * il2 - r2, d)
    return d * (min(sc) if sc is not None else 1)
def smin(a, b, k): h = np.clip(.5 + .5 * (b - a) / k, 0, 1); return b * (1 - h) + a * h - k * h * (1 - h)
def smax(a, b, k): return -smin(-a, -b, k)
MX = np.array([-1, 1, 1], np.float32)
class Field:
    def __init__(s): s.ops = []
    def add(s, a, b, r1, r2=None, k=.05, sc=None, pair=False, cut=False): s.ops.append((V(*a), V(*(b if b is not None else a)), r1, r1 if r2 is None else r2, k, sc, pair, cut)); return s
    def __call__(s, P):
        P = P.astype(np.float32); out = np.full(len(P), 9., np.float32); M = P * MX
        for a, b, r1, r2, k, sc, pair, cut in s.ops:
            for q in ((P, M) if pair else (P,)):
                d = rcone(q, a, b, r1, r2, sc); out = smax(out, -d, k) if cut else (smin(out, d, k) if k > 0 else np.minimum(out, d))
        return out
def grad(f, P, e=.004):
    g = np.stack([f(P + V(e, 0, 0)) - f(P - V(e, 0, 0)), f(P + V(0, e, 0)) - f(P - V(0, e, 0)), f(P + V(0, 0, e)) - f(P - V(0, 0, e))], 1); return nrm(g.astype(float))
def mesh_field(f, lo, hi, h, tris, sym=True, keep=None):
    lo, hi = np.array(lo, float), np.array(hi, float); n = np.ceil((hi - lo) / h).astype(int) + 1
    ax = [lo[i] + np.arange(n[i]) * h for i in range(3)]; G = np.stack(np.meshgrid(*ax, indexing='ij'), -1).reshape(-1, 3)
    D = np.concatenate([f(c) for c in np.array_split(G, max(1, len(G) // 400000))]).reshape(n)
    D = np.clip(D, -4 * h, 4 * h); D[0], D[-1], D[:, 0], D[:, -1], D[:, :, 0], D[:, :, -1] = (4 * h,) * 6
    g = vdb.FloatGrid(4 * h); g.copyFromArray(D.astype(np.float32)); vs, qs = g.convertToQuads(0.0); vs = vs * h + lo
    me = bpy.data.meshes.new('m'); me.from_pydata(vs.tolist(), [], qs.tolist()); ob = bpy.data.objects.new('m', me); bpy.context.collection.objects.link(ob)
    m = ob.modifiers.new('t', 'TRIANGULATE'); m = ob.modifiers.new('d', 'DECIMATE'); m.ratio = min(1, tris / (2 * len(qs))); m.use_collapse_triangulate = True
    if sym: m.use_symmetry = True; m.symmetry_axis = 'X'
    ev = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()); em = ev.to_mesh(); em.calc_loop_triangles()
    P = np.zeros(len(em.vertices) * 3); em.vertices.foreach_get('co', P); P = P.reshape(-1, 3); F = np.zeros(len(em.loop_triangles) * 3, int); em.loop_triangles.foreach_get('vertices', F); F = F.reshape(-1, 3)
    ev.to_mesh_clear(); bpy.data.objects.remove(ob)
    for _ in range(3): P = P - grad(f, P) * np.clip(f(P), -h, h)[:, None].astype(float) * .8
    N = grad(f, P); fn = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])
    if np.mean(np.einsum('ij,ij->i', fn, N[F[:, 0]])) < 0: F = F[:, ::-1]
    if keep is not None: ok = keep(P)[F].any(1); F = F[ok]; u, inv = np.unique(F, return_inverse=True); P, N, F = P[u], N[u], inv.reshape(-1, 3)
    return P, N, F

# ---------------------------------------------------------------- anatomy (right side x > 0, `pair` mirrors)
FX, HX = .185, .165
J = dict(root=(0, 0, 0), hips=(0, .06, .26), chest=(0, .06, -.16), neck1=(0, .20, -.50), neck2=(0, .43, -.76), head=(0, .665, -.955), jaw=(0, .62, -1.03), tail1=(0, .20, .70), tail2=(0, .20, .80))
for s, x in (('L', -1), ('R', 1)):
    J['ear' + s] = (x * .105, .775, -.945)
    J['f1' + s] = (x * FX, .04, -.40); J['f2' + s] = (x * FX, -.24, -.34); J['f3' + s] = (x * FX, -.575, -.395); J['f4' + s] = (x * FX, -.885, -.385)
    J['h1' + s] = (x * HX, .08, .42); J['h2' + s] = (x * HX, -.22, .33); J['h3' + s] = (x * HX, -.52, .60); J['h4' + s] = (x * HX, -.865, .555)
PARENT = dict(hips='root', chest='root', neck1='chest', neck2='neck1', head='neck2', jaw='head', tail1='hips', tail2='tail1')
for s in 'LR':
    PARENT['ear' + s] = 'head'; PARENT['f1' + s] = 'chest'; PARENT['h1' + s] = 'hips'
    for i in '234': PARENT['f' + i + s] = 'f%d' % (int(i) - 1) + s; PARENT['h' + i + s] = 'h%d' % (int(i) - 1) + s
BONES = list(J); BI = {n: i for i, n in enumerate(BONES)}; J = {k: V(*v) for k, v in J.items()}

torso = Field()
torso.add((0, .04, -.30), (0, .02, .02), .335, .30, sc=(.95, 1.02, 1)).add((0, .02, .02), (0, .07, .34), .295, .245, k=.10, sc=(.93, 1, 1)).add((0, .07, .34), (0, .07, .50), .262, .235, k=.10)
torso.add((0, .28, -.30), (0, .25, 0), .115, .07, k=.14).add((0, -.05, -.50), None, .20, k=.14)
legs = Field()
def legset(f):
    f.add((.185, .12, -.42), (.195, -.14, -.40), .135, .105, k=.10, pair=True).add((FX, -.18, -.355), (FX, -.555, -.39), .098, .050, k=.07, pair=True)
    f.add((FX, -.575, -.398), None, .056, k=.03, pair=True).add((FX, -.58, -.392), (FX, -.87, -.385), .043, .037, k=.03, pair=True).add((FX, -.885, -.38), None, .049, k=.03, pair=True).add((FX, -.89, -.39), (FX, -.95, -.415), .043, .046, k=.02, pair=True)
    f.add((.145, .10, .43), (.170, -.18, .37), .20, .125, k=.09, pair=True).add((HX, -.19, .35), (HX, -.50, .585), .118, .053, k=.07, pair=True)
    f.add((HX, -.53, .605), None, .054, k=.03, pair=True).add((HX, -.49, .635), (HX, -.53, .625), .026, .034, k=.035, pair=True).add((HX, -.54, .60), (HX, -.85, .555), .045, .038, k=.03, pair=True).add((HX, -.865, .56), None, .050, k=.03, pair=True).add((HX, -.875, .545), (HX, -.935, .52), .043, .046, k=.02, pair=True)
neckF = lambda f: f.add((0, .13, -.46), (0, .42, -.74), .235, .165, k=.12, sc=(.92, 1, 1)).add((0, .42, -.74), (0, .63, -.91), .165, .125, k=.08).add((0, .02, -.60), (0, .40, -.86), .165, .085, k=.12)
def headF(f):
    f.add((0, .705, -.985), None, .128, k=.07, sc=(.95, 1, 1.05)).add((0, .680, -1.04), (0, .618, -1.285), .110, .082, k=.06, sc=(1, 1, 1)).add((.052, .640, -1.00), (.048, .60, -1.10), .084, .062, k=.05, pair=True)
    f.add((.036, .604, -1.285), (.032, .592, -1.325), .066, .058, k=.035, pair=True).add((0, .580, -1.04), (0, .534, -1.262), .066, .052, k=.022)
    f.add((.034, .786, -1.105), (.112, .806, -1.040), .030, .036, k=.030, pair=True).add((0, .80, -.94), None, .07, k=.06)
    f.add((.108, .728, -1.090), None, .047, k=.02, pair=True, cut=True)
    f.add((.0, .560, -1.41), (.082, .562, -1.325), .009, .009, k=.012, pair=True, cut=True).add((.082, .562, -1.325), (.108, .592, -1.17), .009, .005, k=.012, pair=True, cut=True)
body = Field(); body.ops += torso.ops; legset(body); neckF(body); headF(body)
bodyNoLegs = Field(); bodyNoLegs.ops += torso.ops; neckF(bodyNoLegs)
NP, NN = V(0, .50, -.80), nrm(V(0, .62, -.52))        # the seam plane across the neck
inHead = lambda P: (P - NP) @ NN

# ---------------------------------------------------------------- skinning
def seg(P, a, b, ra, rb): return rcone(P.astype(np.float32), a, b, ra, rb).astype(float)
def weights(P, force=None):
    n = len(P); W = np.zeros((n, len(BONES)))
    if force: W[:, BI[force]] = 1; return W
    dT = np.minimum(torso(P), 9).astype(float); z = P[:, 2]
    wh = sstep(.02, .42, z); wc = 1 - sstep(-.34, .02, z); base = np.zeros_like(W); base[:, BI['hips']] = wh; base[:, BI['chest']] = wc; base[:, BI['root']] = np.clip(1 - wh - wc, 0, 1)
    tl = sstep(.66, .78, z) * sstep(.02, .10, P[:, 1]); base *= (1 - tl)[:, None]; base[:, BI['tail1']] += tl
    def chain(names, w):       # smooth hand-over at every joint plane
        out = np.zeros_like(W); acc = np.ones(n)
        for i, nm in enumerate(names):
            if i + 1 < len(names):
                a, b = J[names[i]], J[names[i + 1]]; c = J[names[i + 2]] if i + 2 < len(names) else b + (b - a); t = nrm(nrm(b - a) + nrm(c - b)); s = sstep(-w[i], w[i], (P - b) @ t); out[:, BI[nm]] = acc * (1 - s); acc = acc * s
            else: out[:, BI[nm]] = acc
        return out
    best = np.full(n, 9.); limb = np.zeros(n); LW = np.zeros_like(W)
    for s in 'LR':
        for k in 'fh':
            ch = [k + i + s for i in '1234']; d = np.minimum.reduce([seg(P, J[ch[0]], J[ch[1]], .12, .10), seg(P, J[ch[1]], J[ch[2]], .09, .05), seg(P, J[ch[2]], J[ch[3]], .045, .04), seg(P, J[ch[3]], J[ch[3]] + V(0, -.10, -.03), .045, .05)])
            cw = chain(ch, (.10, .055, .04)); m = d < best; best = np.where(m, d, best); LW[m] = cw[m]
    infl = sstep(-.07, .07, dT - best) * (1 - sstep(.10, .24, P[:, 1])); infl = np.where(P[:, 1] < -.36, 1, infl)
    W = base * (1 - infl)[:, None] + LW * infl[:, None]
    nk = sstep(-.10, .10, (P - J['neck1']) @ nrm(V(0, .62, -.78))) * (P[:, 1] > -.3) * (z < -.3) * (1 - infl)
    s2 = sstep(-.10, .10, (P - J['neck2']) @ nrm(V(0, .7, -.7))); s3 = sstep(-.055, .055, (P - J['head']) @ nrm(V(0, .45, -.9)))
    W *= (1 - nk)[:, None]; W[:, BI['neck1']] += nk * (1 - s2); W[:, BI['neck2']] += nk * s2 * (1 - s3); W[:, BI['head']] += nk * s2 * s3
    return W / W.sum(1, keepdims=True)

# ---------------------------------------------------------------- paint (rest-pose position -> linear colour)
C = {k: hexlin(v) for k, v in dict(back='#5b3417', side='#9a5d2c', warm='#c78745', belly='#e6bd80', cream='#fbe8c6', leg='#4d2d18', sock='#35200f', muzzle='#eccd9c', nose='#241712', red='#b5161c', redD='#6f0b12', gold='#f0b545', horn='#7a563a', hornT='#d9bd92', hoof='#17110f', pink='#b87560', eye='#1a0d08').items()}
MAT = dict(fur=0, leather=1, brass=2, horn=3, hoof=4, eye=5, nose=6, bulb=7, lens=8, cloth=9, carrot=10)
def ao_of(P, N, f=body, reach=.22):
    o = np.zeros(len(P)); w = 0
    for h, k in ((.02, .8), (.05, .8), (.10, .7), (reach, .6)): o += k * np.clip((h - f(P + N * h)) / h, 0, 1.4); w += k
    return np.clip(1 - .72 * o / w, .22, 1)
def noise(P, s): # cheap smooth value noise
    q = P * s; i = np.floor(q).astype(int); f = q - i; f = f * f * (3 - 2 * f); o = 0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                h = ((i[:, 0] + dx) * 73856093 ^ (i[:, 1] + dy) * 19349663 ^ (i[:, 2] + dz) * 83492791) & 0xffff; o = o + ((h * 40503 & 0xffff) / 65535.) * np.where(dx, f[:, 0], 1 - f[:, 0]) * np.where(dy, f[:, 1], 1 - f[:, 1]) * np.where(dz, f[:, 2], 1 - f[:, 2])
    return o
def paint_body(P, N):
    x, y, z = P.T; ax = np.abs(x); br = noise(P, 9) - .5; br2 = noise(P * V(1, 1, .35), 26) - .5
    up = y + N[:, 1] * .10 + br * .10
    c = mix(np.tile(C['belly'], (len(P), 1)), C['warm'], sstep(-.30, -.10, up)); c = mix(c, C['side'], sstep(-.08, .12, up)); c = mix(c, C['back'], sstep(.16, .40, up) * .92)
    leg = np.clip(sstep(-.24, -.50, y + br * .12), 0, 1); c = mix(c, C['leg'], leg); c = mix(c, C['sock'], sstep(-.62, -.86, y)); fet = np.exp(-((y + .86) / .05) ** 2) * (np.abs(N[:, 1]) < .9); c = mix(c, C['warm'], fet * .35)
    rump = sstep(.62, .72, z + N[:, 2] * .12 - np.abs(y + .02) * .30 + br * .09) * sstep(-.42, -.22, y); c = mix(c, C['cream'], rump)
    ruff = sstep(-.52, -.70, z - .30 * np.maximum(0, y - .1) + br * .06 + .10 * N[:, 2]) * sstep(-.34, -.12, y); hd = sstep(.44, .56, y + br * .05)
    nk = ruff * (1 - hd); c = mix(c, C['cream'] * V(.97, .93, .86), nk * .92)
    h = inHead(P); inh = sstep(.02, .14, h); face = mix(np.tile(C['side'], (len(P), 1)), C['back'], sstep(.68, .80, y + br * .04) * .8)
    mz = sstep(-1.14, -1.25, z + br * .05); face = mix(face, C['muzzle'], np.clip(mz + sstep(.60, .53, y) * .8, 0, 1)); eyeR = np.linalg.norm((np.stack([ax, y, z], 1) - V(.108, .728, -1.088)) * V(1, 1.15, .9), axis=1); face = mix(face, C['cream'], np.exp(-(eyeR / .062) ** 2) * .55); face = mix(face, C['sock'], np.exp(-(eyeR / .040) ** 4) * .9)
    c = mix(c, face, inh); mouth = np.exp(-((y - .561) / .007) ** 2) * sstep(-1.16, -1.26, z) ; c = mix(c, C['sock'], mouth * .8 * (N[:, 2] < .6))
    c = c * (1 + br * .26 + br2 * .22)[:, None]
    ao = ao_of(P, N); shade = ao * (.80 + .20 * sstep(-1, .7, N[:, 1])); tint = mix(np.tile(V(.55, .50, .62), (len(P), 1)), V(1, 1, 1), shade)
    return np.clip(c * tint * (.45 + .55 * ao)[:, None], 0, 1)

# ---------------------------------------------------------------- mesh bag
class Bag:
    def __init__(s): s.P, s.N, s.F, s.C, s.U, s.W, s.n = [], [], [], [], [], [], 0
    def put(s, P, N, F, col, mat, uv=None, W=None, force=None):
        P = np.asarray(P, float); n = len(P); col = np.tile(col, (n, 1)) if np.ndim(col) == 1 else col
        s.P.append(P); s.N.append(nrm(np.asarray(N, float))); s.F.append(np.asarray(F, int) + s.n); s.C.append(np.concatenate([np.clip(col, 0, 1), np.full((n, 1), MAT[mat] / 15 if isinstance(mat, str) else 0)], 1))
        s.U.append(np.zeros((n, 2)) if uv is None else np.asarray(uv, float)); s.W.append(weights(P, force) if W is None else W); s.n += n; return s
    def tris(s): return sum(len(f) for f in s.F)
def sphere(c, r, seg=8, rings=5, axis=V(0, 1, 0), angs=None, sc=None):
    a = nrm(axis); u = nrm(np.cross(a, V(0, 0, 1) if abs(a[2]) < .9 else V(1, 0, 0))); v = np.cross(a, u); th = np.radians(angs) if angs is not None else np.linspace(0, math.pi, rings + 1); P, N, F = [], [], []
    for t in th:
        for j in range(seg): ph = 2 * math.pi * j / seg; n = a * math.cos(t) + (u * math.cos(ph) + v * math.sin(ph)) * math.sin(t); N.append(n)
    N = np.array(N); P = N * r * (V(*sc) if sc is not None else 1) + c
    for i in range(len(th) - 1):
        for j in range(seg):
            A, B, D, E = i * seg + j, i * seg + (j + 1) % seg, (i + 1) * seg + j, (i + 1) * seg + (j + 1) % seg
            if th[i] > 1e-4: F.append((A, B, E))
            if abs(th[i + 1] - math.pi) > 1e-4: F.append((A, E, D))
    F = np.array(F); fn = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])
    if np.mean(np.einsum('ij,ij->i', fn, N[F[:, 0]])) < 0: F = F[:, ::-1]
    return P, N, F, np.repeat(np.degrees(th), seg)
def lathe(c, a, prof, seg=16):       # rings of (height along a, radius), smooth normals from the profile
    a = nrm(a); u = nrm(np.cross(a, V(0, 1, 0))); v = np.cross(a, u); pr = np.array(prof, float); d = np.gradient(pr, axis=0); P, N, F = [], [], []
    for i, (h, r) in enumerate(pr):
        for j in range(seg): ph = 2 * math.pi * j / seg; o = u * math.cos(ph) + v * math.sin(ph); P.append(c + a * h + o * r); N.append(nrm(o * d[i][0] - a * d[i][1]))
    for i in range(len(pr) - 1):
        for j in range(seg): A, B, D, E = i * seg + j, i * seg + (j + 1) % seg, (i + 1) * seg + j, (i + 1) * seg + (j + 1) % seg; F += [(A, B, E), (A, E, D)]
    P = np.array(P); N = np.array(N); F = np.array(F); fn = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]]); fl = np.einsum('ij,ij->i', fn, N[F[:, 0]] + N[F[:, 1]] + N[F[:, 2]]) < 0; F[fl] = F[fl][:, ::-1]
    F = F[np.linalg.norm(fn, axis=1) > 1e-9]; return P, N, F, np.repeat(pr[:, 1], seg), np.tile(np.arange(seg) * 2 * math.pi / seg, len(pr))
def tube(pts, rad, seg=6, cap=True):
    pts = np.array(pts, float); n = len(pts); t = nrm(np.gradient(pts, axis=0)); ref = V(0, 1, 0) if abs(t[0][1]) < .9 else V(1, 0, 0); P, N, F = [], [], []; u = nrm(np.cross(t[0], ref))
    for i in range(n):
        u = nrm(u - t[i] * (u @ t[i])); v = np.cross(t[i], u)
        for j in range(seg): a = 2 * math.pi * j / seg; d = u * math.cos(a) + v * math.sin(a); N.append(d); P.append(pts[i] + d * (rad[i] if np.ndim(rad) else rad))
    for i in range(n - 1):
        for j in range(seg): A, B, D, E = i * seg + j, i * seg + (j + 1) % seg, (i + 1) * seg + j, (i + 1) * seg + (j + 1) % seg; F += [(A, E, B), (A, D, E)]
    if cap:
        for i, sg in ((0, -1), (n - 1, 1)):
            k = len(P); P.append(pts[i] + t[i] * sg * (rad[i] if np.ndim(rad) else rad) * .5); N.append(t[i] * sg)
            for j in range(seg): A, B = i * seg + j, i * seg + (j + 1) % seg; F.append((A, B, k) if sg > 0 else (A, k, B))
    F = np.array(F); P = np.array(P); N = np.array(N); fn = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])
    if np.mean(np.einsum('ij,ij->i', fn, N[F[:, 0]])) < 0: F = F[:, ::-1]
    return P, N, F

# ---------------------------------------------------------------- straps that hug the body
def ring_points(f, c, u, v, angs, rmax=.62):
    d = np.cos(angs)[:, None] * u + np.sin(angs)[:, None] * v; r = np.full(len(angs), rmax)
    for _ in range(48): r = r - np.clip(f(c + d * r[:, None]), -.05, .05).astype(float) * .85
    P = c + d * r[:, None]; return P, grad(f, P, .01)
def strap(bag, f, c, axis, up, width, th, n=36, a0=0, a1=2 * math.pi, prof=None, col=None, mat='leather', rmax=.62, edge=None, force=None):
    axis = nrm(axis); u = nrm(up - axis * (up @ axis)); v = np.cross(axis, u); closed = abs(a1 - a0) > 6.28; angs = np.linspace(a0, a1, n + 1); prof = prof or [(-1, -.2), (-.94, .75), (-.5, 1), (.5, 1), (.94, .75), (1, -.2)]
    rows = []; col = C['red'] if col is None else col; edge = C['redD'] if edge is None else edge
    for o, h in prof: P, N = ring_points(f, c + axis * o * width / 2, u, v, angs, rmax); rows.append((P + N * th * h, N, o, h))
    L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(rows[len(rows) // 2][0], axis=0), axis=1))]); m = len(rows); P = np.concatenate([r[0] for r in rows]); uv = np.concatenate([np.stack([L, np.full(n + 1, r[2])], 1) for r in rows])
    N = np.concatenate([nrm(r[1] + axis * (0 if abs(r[2]) < .6 else np.sign(r[2]) * .9)) for r in rows]); cl = np.concatenate([np.tile(edge if abs(r[2]) > .96 else col, (n + 1, 1)) for r in rows]); F = []
    for i in range(m - 1):
        for j in range(n): A, B, D, E = i * (n + 1) + j, i * (n + 1) + j + 1, (i + 1) * (n + 1) + j, (i + 1) * (n + 1) + j + 1; F += [(A, B, E), (A, E, D)]
    F = np.array(F); fn = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])
    if np.mean(np.einsum('ij,ij->i', fn, N[F[:, 0]])) < 0: F = F[:, ::-1]
    ao = ao_of(P, N, f, .12)[:, None] * .35 + .65; bag.put(P, N, F, cl * ao, mat, uv, force=force); mid = rows[m // 2]; return ring_points(f, c, u, v, angs, rmax)
def bell(bag, p, n, r=.034, force=None):
    c = p + n * r * .9; P, N, F, a = sphere(c, r, 8, 4, axis=-V(0, 1, 0) * .8 + n * .4); col = np.where((a < 20)[:, None], C['gold'] * .12, C['gold']); bag.put(P, N, F, col, 'brass', force=force)

# ---------------------------------------------------------------- fur clumps
def clumps(bag, pts, nor, flow, length, width, lift, cA, cB, curl=.25, force=None, seg=3):
    for i in range(len(pts)):
        p, n = pts[i], nor[i]; d = nrm(flow[i] - n * (flow[i] @ n)); s = np.cross(d, n); L = length[i]; w = width[i]; lf_ = lift[i] if np.ndim(lift) else lift; P, N, F, cl = [], [], [], []
        for k in range(seg):
            t = k / seg; q = p - n * .012 + d * L * t + n * L * (lf_ * t - curl * t * t); ww = w * (1 - t) ** .75 * (1 if k else .85); T = nrm(d + n * (lf_ - 2 * curl * t)); up = nrm(np.cross(s, T)); up = up if up @ n > 0 else -up
            for sd in (-1, 0, 1): P.append(q + s * sd * ww * .5 + up * (0 if sd else ww * .30)); N.append(nrm(up * .5 + s * sd * .45 + n * .9)); cl.append(mix(cA[i], cB[i], t ** .8) * (1 if sd == 0 else .90))
        P.append(p + d * L + n * L * (lf_ - curl)); N.append(n); cl.append(cB[i] * 1.05)
        for k in range(seg - 1):
            for m in (0, 1): A, B, D, E = k * 3 + m, k * 3 + m + 1, k * 3 + 3 + m, k * 3 + 4 + m; F += [(A, B, E), (A, E, D)]
        F += [((seg - 1) * 3, (seg - 1) * 3 + 1, seg * 3), ((seg - 1) * 3 + 1, (seg - 1) * 3 + 2, seg * 3)]; P = np.array(P); N = np.array(N); F = np.array(F); fn = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])
        if np.mean(np.einsum('ij,ij->i', fn, np.tile(n, (len(F), 1)))) < 0: F = F[:, ::-1]
        W = np.repeat(weights(p[None], force), len(P), 0); bag.put(P, N, F, np.array(cl), 'fur', W=W)
def scatter(f, c, half, cond, n, rad, tries=9000):
    P = c + (rng.random((tries, 3)) * 2 - 1) * half
    for _ in range(8): P = P - grad(f, P, .01) * np.clip(f(P), -.06, .06)[:, None].astype(float)
    N = grad(f, P, .01); ok = cond(P, N) & (np.abs(f(P)) < .01); P, N = P[ok], N[ok]; keep = []
    for i in range(len(P)):
        if all(np.linalg.norm(P[i] - P[j]) > rad for j in keep): keep.append(i)
        if len(keep) >= n: break
    return P[keep], N[keep]

# ================================================================ build
B = Bag()
P, N, F = mesh_field(body, (-.42, -.985, -.98), (.42, .66, .80), .0135, 2800, keep=lambda P: inHead(P) < .012); B.put(P, N, F, paint_body(P, N), 'fur'); log('body', len(F))
P, N, F = mesh_field(body, (-.22, .38, -1.43), (.22, .92, -.74), .0068, 1450, keep=lambda P: inHead(P) > -.012); B.put(P, N, F, paint_body(P, N), 'fur'); log('head', len(F))

# hooves: two dark toes each, dew claws
for s, sx in (('L', -1), ('R', 1)):
    for k, base in (('f4', V(FX, -.945, -.41)), ('h4', V(HX, -.93, .515))):
        for t in (-1, 1):
            o = base * V(sx, 1, 1) + V(t * .023, .0, .004); pts = [o + V(0, .034, .006), o + V(0, .012, .002), o + V(t * .003, -.050, -.012)]
            P, N, F = tube(pts, [.026, .031, .037], 8); P = o + (P - o) * V(.80, 1, 1.42); low = P[:, 1] < o[1] - .035; P[low, 1] = o[1] - .052 + (P[low, 2] - o[2]) * .10; fr = low & (P[:, 2] < o[2] - .02); P[fr, 0] = o[0] - t * .004 + (P[fr, 0] - o[0]) * .72; g = sstep(.03, -.06, P[:, 1] - o[1])[:, None]; B.put(P, N, F, C['hoof'] * (2.6 - g * 1.4), 'hoof', force=k + s)

# ears: leaf shells
for s, sx in (('L', -1), ('R', 1)):
    base = J['ear' + s]; d = nrm(V(sx * .92, .38, .22)); fw = nrm(V(sx * .28, -.05, -1)); fw = nrm(fw - d * (fw @ d)); w = np.cross(d, fw); rows = 6
    for side in (0, 1):
        P, N, cl = [], [], []
        for i in range(rows + 1):
            t = i / rows; ww = .058 * math.sin(math.pi * min(1, .16 + t * .86)) ** .8 + .002; c0 = base + d * .205 * t + V(0, -.03 * t * t, 0)
            for j in range(5): a = (j / 4 - .5) * 2; q = c0 + w * a * ww + fw * (-.028 * (1 - a * a) * (1 - t * .6) - side * .012 * (1 - abs(a) ** 4)); P.append(q); N.append(nrm((fw if side == 0 else -fw) + w * a * (.5 if side else -.5))); cl.append(mix(C['pink'] * .8, C['cream'], np.float64(abs(a) ** 1.5 * .8 + t * .2)) if side == 0 else mix(C['side'], C['back'], np.float64(t)))
        F = [];
        for i in range(rows):
            for j in range(4): A, Bb, D, E = i * 5 + j, i * 5 + j + 1, (i + 1) * 5 + j, (i + 1) * 5 + j + 1; F += [(A, Bb, E), (A, E, D)]
        P = np.array(P); N = np.array(N); F = np.array(F); fn = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])
        if np.mean(np.einsum('ij,ij->i', fn, N[F[:, 0]])) < 0: F = F[:, ::-1]
        B.put(P, N, F, np.array(cl), 'fur', force='ear' + s)

# eyes with white, iris, pupil, and a heavy determined lid
for sx in (-1, 1):
    c = V(sx * .086, .728, -1.078); ax = nrm(V(sx * .66, -.02, -.75)); P, N, F, a = sphere(c, .050, 14, axis=ax, angs=[0, 26, 30, 52, 57, 84, 112]); col = np.where((a <= 26)[:, None], V(.004, .003, .003), np.where((a <= 52)[:, None], hexlin('#8a4614'), hexlin('#f4ece0'))); B.put(P, N, F, col, 'eye', force='head')
    lid = nrm(V(sx * -.34, .93, -.06)); P, N, F, a = sphere(c, .0540, 14, axis=lid, angs=[0, 26, 48, 60, 65]); B.put(P, N, F, np.where((a > 62)[:, None], C['sock'] * .6, C['side'] * .8), 'fur', force='head')
    cl_ = c + nrm(ax + V(-.10, .28, 0)) * .0475; P, N, F, a = sphere(cl_, .0075, 7, 4); B.put(P, N, F, V(1, 1, 1), 'lens', force='head')

def bez_pt(p, t): f = t * (len(p) - 1); i = min(int(f), len(p) - 2); return p[i] + (p[i + 1] - p[i]) * (f - i)
# tail: a stubby bright flag
tp, tn, tf, tL, tW, lf, cA, cB_ = [], [], [], [], [], [], [], []
tl = [V(0, .185, .715), V(0, .225, .775), V(0, .285, .825), V(0, .345, .845), V(0, .395, .840)]; P, N, F = tube(tl, [.040, .058, .060, .044, .014], 9); P[:, 0] *= 1.12; under = sstep(.25, -.35, N @ nrm(V(0, .55, -.8)) * 1.0); B.put(P, N, F, mix(np.tile(C['back'] * 1.15, (len(P), 1)), C['cream'], under), 'fur', W=np.stack([np.where(np.arange(len(BONES)) == BI['tail2'], t_, np.where(np.arange(len(BONES)) == BI['tail1'], 1 - t_, 0)) for t_ in sstep(.22, .30, P[:, 1])]))
for i in range(16):
    t = .30 + .62 * (i % 4) / 3; a = (i // 4 + (i % 4) * .37) * math.pi / 2 + .3; q0 = tl[0] * 0 + bez_pt(tl, t); n = nrm(V(math.cos(a), math.sin(a) * .5, math.sin(a) * .8)); dk = n @ V(0, .55, -.8) > .1; tp.append(q0 + n * .040 * (1.2 - t)); tn.append(n); tf.append(V(0, .8, .25 - t * .3) + n * .35); tL.append(.115 + .03 * rng.random()); tW.append(.056); cA.append(C['back'] * 1.1 if dk else C['cream'] * .8); cB_.append(C['side'] if dk else C['cream'])
clumps(B, np.array(tp), np.array(tn), np.array(tf), tL, tW, .16, cA, cB_, .22, 'tail2')

# chest and neck ruff, rump fringe, cheek tufts, elbow and hock feathers
bf = bodyNoLegs
P, N = scatter(bf, V(0, .10, -.66), V(.34, .46, .34), lambda P, N: (N[:, 2] < .15) & (P[:, 1] > -.30) & (inHead(P) < -.01) & (P[:, 2] < -.52 + .35 * -np.minimum(0, P[:, 1] - .20)) & (N[:, 1] < .55), 112, .062)
o = np.argsort(P[:, 1]); P, N = P[o], N[o]; k = np.clip(sstep(.30, -.1, N[:, 1] + (P[:, 2] + .72) * .6), 0, 1); lo = paint_body(P, N) * .86; hi = np.clip(mix(paint_body(P, N) * 1.25, C['cream'], k * .8), 0, 1); front = sstep(.2, -.8, N[:, 2]); low = sstep(.40, -.15, P[:, 1])
clumps(B, P, N, np.stack([P[:, 0] * .5, np.full(len(P), -1.), .42 - .30 * front], 1) + rng.normal(0, .13, (len(P), 3)), .13 + .10 * front * low + .06 * rng.random(len(P)), .058 + .030 * rng.random(len(P)), .22 + .10 * low, lo, hi, .16); nr = len(P)
P, N = scatter(body, V(0, .0, .62), V(.32, .34, .20), lambda P, N: (P[:, 2] + N[:, 2] * .10 > .60) & (P[:, 1] > -.28) & (P[:, 1] < .22) & (np.abs(P[:, 0]) > .02), 56, .066)
edge = sstep(.66, .80, P[:, 2] + N[:, 2] * .10); lo = paint_body(P, N) * .88; hi = np.clip(mix(paint_body(P, N) * 1.2, C['cream'], edge), 0, 1); clumps(B, P, N, np.stack([np.sign(P[:, 0]) * .30, np.full(len(P), -1.), np.full(len(P), .28)], 1) + rng.normal(0, .15, (len(P), 3)), .11 + .06 * rng.random(len(P)), .062 + .028 * rng.random(len(P)), .22, lo, hi, .16); log('clumps', nr, len(P))
P, N = scatter(bf, V(0, -.28, -.08), V(.16, .10, .42), lambda P, N: (N[:, 1] < -.55), 22, .085); clumps(B, P, N, np.tile(V(0, -.25, 1), (len(P), 1)) + rng.normal(0, .1, (len(P), 3)), .08 + .03 * rng.random(len(P)), np.full(len(P), .075), .16, np.tile(C['belly'] * .6, (len(P), 1)), np.tile(C['cream'], (len(P), 1)), .15)
for sx in (-1, 1):
    pp = np.array([V(sx * FX, -.30, -.27), V(sx * FX, -.37, -.29), V(sx * (FX + .02), -.24, -.25)]); clumps(B, pp, np.tile(V(sx * .2, .1, 1.), (3, 1)) / 1.02, np.tile(V(0, -1, .5), (3, 1)), [.12, .10, .12], [.07, .06, .07], .3, np.tile(C['side'] * .8, (3, 1)), np.tile(C['belly'], (3, 1)), .2)
    pp = np.array([V(sx * .118, .655, -.955), V(sx * .112, .61, -.985), V(sx * .115, .70, -.93)]); clumps(B, pp, np.tile(V(sx, 0, 0.), (3, 1)), np.tile(V(sx * .1, -.6, 1), (3, 1)), [.12, .11, .10], [.07, .07, .06], .35, np.tile(C['side'], (3, 1)), np.tile(C['cream'], (3, 1)), .2, 'head')
P = np.array([V(x, .815 + .01 * (abs(x) < .02), z) for x, z in ((-.035, -.97), (0, -.99), (.035, -.97), (-.018, -.945), (.018, -.945))]); clumps(B, P, np.tile(nrm(V(0, 1, -.35)), (5, 1)), np.array([V(-.5, .2, -1), V(0, .2, -1), V(.5, .2, -1), V(-.2, .3, -1), V(.2, .3, -1)]), [.10, .13, .10, .11, .11], [.05] * 5, .5, np.tile(C['back'], (5, 1)), np.tile(C['warm'], (5, 1)), .45, 'head')

# ---- harness
f = body
cP, cN = strap(B, bf, V(0, .10, -.44), V(0, -.30, -.95), V(0, 1, 0), .105, .034, 40, prof=[(-1, -.1), (-.86, .62), (-.45, 1), (0, 1.08), (.45, 1), (.86, .62), (1, -.1)])
strap(B, bf, V(0, .10, -.44) + nrm(V(0, -.30, -.95)) * .062, V(0, -.30, -.95), V(0, 1, 0), .018, .026, 30, -2.25, 2.25, prof=[(-1, 0), (0, 1), (1, 0)], col=C['gold'], mat='brass', edge=C['gold'])
gP, gN = strap(B, torso, V(0, .04, -.02), V(0, 0, 1), V(0, 1, 0), .075, .016, 36)
strap(B, torso, V(0, .04, -.05), V(0, 0, 1), V(0, 1, 0), .24, .022, 14, -1.02, 1.02, col=C['redD'] * 1.5, mat='cloth'); strap(B, torso, V(0, .04, -.17), V(0, 0, 1), V(0, 1, 0), .02, .028, 14, -1.02, 1.02, prof=[(-1, 0), (0, 1), (1, 0)], col=C['gold'], mat='brass', edge=C['gold']); strap(B, torso, V(0, .04, .07), V(0, 0, 1), V(0, 1, 0), .02, .028, 14, -1.02, 1.02, prof=[(-1, 0), (0, 1), (1, 0)], col=C['gold'], mat='brass', edge=C['gold'])
for i in range(3, 38, 2):
    if cP[i][1] < .33 and (i < 16 or i > 24): bell(B, cP[i] + cN[i] * .030, cN[i], .030)
for i in (6, 30, 11, 25): bell(B, gP[i] + gN[i] * .012, gN[i], .025)
def lace(p0, p1, w, th, n=10, off=.010, fld=torso):      # a flat strap laid along the flank between two points
    t = np.linspace(0, 1, n)[:, None]; Q = p0 * (1 - t) + p1 * t
    for _ in range(14): Q = Q - grad(fld, Q, .01) * np.clip(fld(Q), -.05, .05)[:, None].astype(float)
    N = grad(fld, Q, .01); T = nrm(np.gradient(Q, axis=0)); S = np.cross(T, N); L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(Q, axis=0), axis=1))]); P_, N_, U_, c_, F_ = [], [], [], [], []
    for o, h in ((-1, 0), (-.8, 1), (.8, 1), (1, 0)): P_ += list(Q + S * o * w / 2 + N * (off * 0 + th * h)); N_ += list(nrm(N + S * o * .7)); U_ += [(l, o) for l in L]; c_ += [C['red'] if abs(o) < .9 else C['redD']] * n
    for i in range(3):
        for j in range(n - 1): A, b_, D, E = i * n + j, i * n + j + 1, (i + 1) * n + j, (i + 1) * n + j + 1; F_ += [(A, b_, E), (A, E, D)]
    P_, N_, F_ = np.array(P_), np.array(N_), np.array(F_); fn = np.cross(P_[F_[:, 1]] - P_[F_[:, 0]], P_[F_[:, 2]] - P_[F_[:, 0]])
    if np.mean(np.einsum('ij,ij->i', fn, N_[F_[:, 0]])) < 0: F_ = F_[:, ::-1]
    B.put(P_, N_, F_, np.array(c_), 'leather', U_)
for sx in (-1, 1):
    lace(V(sx * .30, .07, -.42), V(sx * .30, .05, .0), .055, .016); lace(V(sx * .30, .05, .0), V(sx * .27, .06, .46), .050, .015, 12, fld=body); P, N, F, a = sphere(V(sx * .318, .05, -.02), .040, 8, 4, axis=V(sx, 0, 0), sc=(.35, 1, 1)); B.put(P, N, F, C['gold'], 'brass')
# ---- bridle
hb = Field(); headF(hb); nose_c, nose_a = V(0, .600, -1.205), nrm(V(0, -.24, -1))
strap(B, hb, nose_c, nose_a, V(0, 1, 0), .034, .010, 20, rmax=.2, force='head'); strap(B, hb, V(0, .69, -.965), nrm(V(0, -.55, -.9)), V(0, 1, 0), .032, .010, 22, rmax=.24, force='head')
def lace_h(p0, p1, w): global body; n0 = B.n; lace(p0, p1, w, .010, 7, fld=hb); W = np.zeros((B.n - n0, len(BONES))); W[:, BI['head']] = 1; B.W[-1] = W
for sx in (-1, 1):
    lace_h(V(sx * .118, .640, -.99), V(sx * .098, .60, -1.205), .028); P, N, F, a = sphere(V(sx * .106, .590, -1.205), .024, 8, 4, axis=V(sx, 0, 0), sc=(.5, 1, 1)); B.put(P, N, F, C['gold'], 'brass', force='head')
log('base tris', B.tris())

# ================================================================ heads up: noses, antlers, accessories
def noseMesh():
    b = Bag(); P, N, F, a = sphere(V(0, .640, -1.368), .050, 12, 7, axis=V(0, .2, -1), sc=(1.25, .80, .72)); b.put(P, N, F, C['nose'] * (1 + .8 * np.clip(N[:, 1:2], 0, 1)), 'nose', force='head'); return b
def bulbMesh():
    b = Bag(); P, N, F, a = sphere(V(0, .650, -1.398), .084, 18, 12, axis=V(0, .2, -1), sc=(1.04, 1, 1)); b.put(P, N, F, V(1, .02, .01), 'bulb', force='head'); return b
def bez(p, n): p = np.array(p, float); t = np.linspace(0, 1, n)[:, None]; k = len(p) - 1; return sum(math.comb(k, i) * (1 - t) ** (k - i) * t ** i * p[i] for i in range(k + 1))
def antlers(beam, tines, r0=.040, r1=.024, tr=.027, tris=540, cutL=None, sc=1.0, palm=0):
    bp = bez(beam, 14); f = Field(); n = len(bp)
    for i in range(n - 1): a, b = i / (n - 1), (i + 1) / (n - 1); f.add(bp[i], bp[i + 1], r0 + (r1 - r0) * a, r0 + (r1 - r0) * b, k=.012)
    f.add(bp[0], None, r0 * 1.45, k=.03)
    for t, ctrl, rs in tines:
        s = bp[int(round(t * (n - 1)))]; tp = bez([s] + [s + V(*c) for c in ctrl], 8)
        for i in range(7): a, b = i / 7, (i + 1) / 7; f.add(tp[i], tp[i + 1], tr * rs * (1 - .62 * a), tr * rs * (1 - .62 * b), k=.030 if i == 0 else .012)
    lo = V(0.0, .74, -1.40); hi = V(.80, 1.95, -.30); P, N, F = mesh_field(f, lo, hi, .0105, tris, sym=False); bag = Bag()
    def paint(P, N): h = sstep(.85, 1.55, P[:, 1]); d = f(P); tip = sstep(.028, .012, -f(P - N * .03) + 0 * d); c = mix(np.tile(C['horn'] * .72, (len(P), 1)), C['horn'] * 1.25, h); c = mix(c, C['hornT'], np.clip(sstep(.018, .008, -f(P - N * .022)), 0, 1) * .9); g = 1 + .35 * (noise(P * V(1, .25, 1), 60) - .5); return c * (ao_of(P, N, f, .10) * .6 + .4)[:, None] * g[:, None]
    for sx in (1, -1):
        Q, M, G, cc = P * V(sx, 1, 1), N * V(sx, 1, 1), (F if sx > 0 else F[:, ::-1]), paint(P, N)
        if sx < 0 and cutL is not None: ok = (Q[G] @ cutL[1] < cutL[0]).all(1); G = G[ok]; u, inv = np.unique(G, return_inverse=True); Q, M, cc, G = Q[u], M[u], cc[u], inv.reshape(-1, 3)
        bag.put(Q, M, G, cc, 'horn', force='head')
    return bag
base = (.052, .785, -.945)
A = {
 'antlerA': antlers([base, (.20, .95, -.78), (.46, 1.16, -.60), (.50, 1.42, -.72), (.36, 1.66, -.90)], [(.04, [(.0, .08, -.10), (.02, .13, -.24), (-.03, .22, -.28)], 1.05), (.28, [(.04, .05, -.14), (.05, .16, -.24), (.02, .28, -.26)], 1.0), (.52, [(.10, .02, .09), (.16, .10, .14)], .85), (.68, [(.10, .06, .06), (.16, .20, .06)], .95), (.82, [(.08, .10, .06), (.08, .24, .04)], .9)]),
 'antlerB': antlers([base, (.13, 1.02, -.74), (.34, 1.26, -.62), (.34, 1.58, -.72), (.20, 1.84, -.84)], [(.05, [(.02, .06, -.12), (.03, .16, -.22)], .95), (.30, [(.05, .06, -.13), (.05, .18, -.20)], .95), (.50, [(.10, .05, .04), (.18, .16, .02)], .9), (.66, [(.10, .08, .04), (.13, .24, .0)], .9), (.80, [(.07, .10, .06), (.05, .24, .06)], .85), (.62, [(-.02, .06, -.10), (-.05, .18, -.16)], .8)]),
 'antlerC': antlers([base, (.24, .90, -.80), (.52, 1.02, -.66), (.62, 1.24, -.74), (.54, 1.44, -.86)], [(.05, [(.03, .05, -.12), (.05, .12, -.26), (.0, .22, -.32)], 1.2), (.34, [(.02, .10, -.08), (.0, .26, -.12)], 1.15), (.50, [(.02, .12, .0), (.0, .30, .02)], 1.2), (.64, [(.05, .13, .02), (.06, .32, .02)], 1.2), (.80, [(.08, .10, .02), (.14, .26, .0)], 1.1)], r0=.046, r1=.030, tr=.031),
 'antlerD': antlers([base, (.20, .95, -.78), (.44, 1.18, -.62), (.46, 1.46, -.74), (.30, 1.66, -.92)], [(.05, [(.02, .06, -.12), (.02, .16, -.22)], 1.0), (.30, [(.05, .05, -.13), (.06, .17, -.22)], 1.0), (.56, [(.10, .03, .08), (.17, .13, .12)], .9), (.76, [(.09, .08, .06), (.12, .22, .05)], .95)], cutL=(1.235, nrm(V(-.35, 1, .1)))),
}
def gogglesMesh():
    b = Bag(); hx = hb
    strap(b, hx, V(0, .735, -1.0), nrm(V(0, .16, -1)) * 0 + nrm(V(0, .98, .12)), V(0, 0, -1), .040, .012, 22, rmax=.26, col=hexlin('#3a2416'), edge=hexlin('#1d110b'), force='head')
    for sx in (-1, 1):
        c = V(sx * .094, .734, -1.098); a = nrm(V(sx * .58, .10, -.80)); P, N, F, r_, ph_ = lathe(c, a, [(-.034, .070), (.010, .076), (.032, .077), (.043, .071), (.042, .062), (.022, .056)], 18); b.put(P, N, F, C['gold'] * .9, 'brass', force='head'); P, N, F, r_, ph_ = lathe(c, a, [(.020, .061), (.031, .050), (.040, .034), (.045, .016), (.046, .0005)], 18); b.put(P, N, F, hexlin('#d9620c'), 'lens', force='head')
    P, N, F = tube([V(-.05, .752, -1.135), V(0, .765, -1.150), V(.05, .752, -1.135)], .012, 6, False); b.put(P, N, F, C['gold'] * .9, 'brass', force='head'); return b
def patchMesh():
    b = Bag(); sx = 1; c = V(sx * .090, .728, -1.080); a = nrm(V(sx * .72, .05, -.69)); P, N, F, r_, ph_ = lathe(c, a, [(-.012, .062), (.024, .070), (.034, .068), (.047, .056), (.057, .038), (.062, .018), (.063, .0005)], 18); b.put(P, N, F, np.where((r_ > .066)[:, None], hexlin('#0a0807'), hexlin('#1c1513')), 'leather', np.stack([ph_ * .061, (r_ / .068) ** 1.5], 1), force='head')
    strap(b, hb, V(0, .735, -1.02), nrm(V(.42, 1, .10)), V(0, 0, -1), .020, .010, 22, rmax=.26, col=hexlin('#15100f'), edge=hexlin('#0a0807'), force='head')
    t = [V(-.02, .80, -1.10), V(-.055, .765, -1.135), V(-.085, .70, -1.15), V(-.095, .64, -1.14)]; P, N, F = tube([p * V(1, 1, 1) for p in t], .009, 5); b.put(P, N, F, hexlin('#e7a99a'), 'fur', force='head'); return b
def carrotMesh():
    b = Bag(); a = V(.055, .560, -1.330); d = nrm(V(.62, .10, -.78)); P, N, F = tube([a - d * .05, a, a + d * .10, a + d * .17, a + d * .205], [.014, .021, .029, .032, .020], 9); g = 1 + .25 * np.sin(((P - a) @ d) * 160); b.put(P, N, F, hexlin('#f07a1a') * g[:, None], 'carrot', force='jaw')
    for i in range(5): an = i * 1.256; o = V(math.cos(an) * .5, .55 + .3 * math.sin(an), math.sin(an) * .4); e = a + d * .20; P, N, F = tube([e, e + (d + o) * .05, e + (d * .8 + o * 1.4) * .10], [.007, .009, .003], 5); b.put(P, N, F, hexlin('#3f8f35'), 'carrot', force='jaw')
    return b
def scarfMesh():
    b = Bag(); strap(b, bf, V(0, .37, -.71), nrm(V(0, .72, -.70)), V(0, 0, -1), .12, .040, 26, prof=[(-1, 0), (-.7, .9), (0, 1.1), (.7, .9), (1, 0)], col=hexlin('#1f6b4a'), edge=hexlin('#0f3a28'), mat='cloth'); return b
parts = {'base': B, 'noseDark': noseMesh(), 'noseBulb': bulbMesh(), **A, 'goggles': gogglesMesh(), 'patch': patchMesh(), 'carrot': carrotMesh(), 'scarf': scarfMesh()}
for k, b in parts.items(): log(k, b.tris(), 'tris', b.n, 'verts')

# ================================================================ glTF writer (skin with translation-only joints)
buf = bytearray(); views, accs, meshes, nodes = [], [], [], []
def acc(a, ct, typ, target=None, norm=False, mm=False):
    global buf
    while len(buf) % 4: buf += b'\0'
    raw = a.tobytes(); views.append({'buffer': 0, 'byteOffset': len(buf), 'byteLength': len(raw), **({'target': target} if target else {})}); buf += raw
    d = {'bufferView': len(views) - 1, 'componentType': ct, 'count': len(a), 'type': typ}
    if norm: d['normalized'] = True
    if mm: d['min'] = a.min(0).tolist(); d['max'] = a.max(0).tolist()
    accs.append(d); return len(accs) - 1
for i, n in enumerate(BONES): p = J[n] - (J[PARENT[n]] if n in PARENT else 0); nodes.append({'name': n, 'translation': [round(float(v), 5) for v in p]})
for i, n in enumerate(BONES): ch = [BI[c] for c in BONES if PARENT.get(c) == n]; nodes[i].update({'children': ch} if ch else {})
ibm = np.tile(np.eye(4, dtype=np.float32), (len(BONES), 1, 1));
for i, n in enumerate(BONES): ibm[i, 3, :3] = -J[n]
skin = {'joints': list(range(len(BONES))), 'inverseBindMatrices': acc(ibm.reshape(-1, 16), 5126, 'MAT4'), 'skeleton': 0}
top = [0]
for name, b in parts.items():
    P, N, F, Cc, U, W = (np.concatenate(x) for x in (b.P, b.N, b.F, b.C, b.U, b.W)); idx = np.argsort(-W, 1)[:, :4]; w = np.take_along_axis(W, idx, 1); w /= w.sum(1, keepdims=True); wq = np.round(w * 255).astype(int); wq[:, 0] += 255 - wq.sum(1)
    at = {'POSITION': acc(P.astype(np.float32), 5126, 'VEC3', 34962, mm=True), 'NORMAL': acc(N.astype(np.float32), 5126, 'VEC3', 34962), 'COLOR_0': acc(np.round(Cc * 65535).astype(np.uint16), 5123, 'VEC4', 34962, True), 'TEXCOORD_0': acc(U.astype(np.float32), 5126, 'VEC2', 34962), 'JOINTS_0': acc(np.where(wq > 0, idx, 0).astype(np.uint8), 5121, 'VEC4', 34962), 'WEIGHTS_0': acc(wq.astype(np.uint8), 5121, 'VEC4', 34962, True)}
    meshes.append({'name': name, 'primitives': [{'attributes': at, 'indices': acc(F.reshape(-1).astype(np.uint16 if len(P) < 65535 else np.uint32), 5123 if len(P) < 65535 else 5125, 'SCALAR', 34963), 'material': 0}]}); nodes.append({'name': name, 'mesh': len(meshes) - 1, 'skin': 0}); top.append(len(nodes) - 1)
while len(buf) % 4: buf += b'\0'
g = {'asset': {'version': '2.0', 'generator': 'reindeer.py'}, 'scene': 0, 'scenes': [{'nodes': top}], 'nodes': nodes, 'meshes': meshes, 'skins': [skin], 'materials': [{'name': 'reindeer', 'pbrMetallicRoughness': {'metallicFactor': 0, 'roughnessFactor': .9}}], 'accessors': accs, 'bufferViews': views, 'buffers': [{'byteLength': len(buf)}]}
js = json.dumps(g, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4); tmp = OUT + '.tmp'
with open(tmp, 'wb') as fh: fh.write(struct.pack('<III', 0x46546C67, 2, 28 + len(js) + len(buf)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(buf), 0x004E4942) + buf)
os.replace(tmp, OUT); log('wrote', OUT, os.path.getsize(OUT) // 1024, 'KB')

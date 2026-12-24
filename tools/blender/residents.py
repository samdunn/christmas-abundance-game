# blender -b --factory-startup -P tools/blender/residents.py   -> assets/residents.glb
import sys, os, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from resident_sdf import *

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
ONLY = [a for a in sys.argv[sys.argv.index('--') + 1:]] if '--' in sys.argv else []
BONES = ['root', 'hips', 'chest', 'head', 'uaL', 'faL', 'haL', 'uaR', 'faR', 'haR', 'thL', 'shL', 'ftL', 'thR', 'shR', 'ftR', 'eyeL', 'eyeR', 'lidL', 'lidR',
         'browL', 'browR', 'mT', 'mB', 'mL', 'mR', 'hair', 'hairB', 'hem', 'tail', 'pet', 'acc']
BI = {n: i for i, n in enumerate(BONES)}
PLAIN, SKIN, HAIR, CLOTH, TRIM, EYE, MOUTH, FLUFF = range(8)


def ss(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)


def cyl(cx, cz, cell, r):
    n = max(1, round(2 * math.pi * r / cell))
    def f(V):
        q = np.stack([V[:, 0] - cx, V[:, 2] - cz], 1); q = q / np.maximum(ln(q)[:, None], 1e-4)
        return np.stack([q[:, 0], q[:, 1], V[:, 1] / cell, np.full(len(V), n, float)], 1)
    return f


def blend(b0, b1, y0, y1):  # b0 above y1, b1 below y0
    return lambda V: (BI[b0], BI[b1], 1 - ss(y0, y1, V[:, 1]))


def front(f, x, y, z0=1.2):
    p = np.stack([np.asarray(x, float), np.asarray(y, float), np.full(len(x), z0)], 1)
    for _ in range(80): p[:, 2] -= np.clip(f(p), -.02, .1) * .85
    miss = np.abs(f(p)) > .012
    if miss.any() and not miss.all(): p[miss, 2] = p[~miss, 2].min() - .02
    return p[:, 2]


def blast(c, r, n, length, seed, thick=.05, up=.5, back=.35, lo=-.1, P=None, hc=None):
    # hair blown straight out: spikes leaving the scalp
    rs = np.random.RandomState(seed); s = S(); s.add(ell(c, A(r) * .97), .02); (s.add(scalp(P, hc, .03, .20, .02, ear=.105 if P.get('headw') else 0), .02) if P else None); i = 0; g = math.pi * (3 - math.sqrt(5)); k = 0
    while k < n and i < n * 6:
        y = 1 - (i + .5) / (n * 1.25) * 1.45; a = i * g; i += 1
        d = A(math.cos(a) * math.sqrt(max(0, 1 - y * y)), y, math.sin(a) * math.sqrt(max(0, 1 - y * y)))
        if y < lo or (d[2] > .55 and y < .62): continue
        k += 1
        b = c + d * r; o = d * .9 + A(0, up, -back) + rs.normal(size=3) * .12; o /= np.linalg.norm(o); L = length * rs.uniform(.7, 1.15)
        m = b + o * L * .5 + rs.normal(size=3) * .012
        s.add(chain([b - d * .05, m, b + o * L], [thick, thick * .62, .008], .01), .022)
    return s


def hand(c, sx, s=1., tone=None):
    c = A(c); f = S()
    f.add(ell(c + A(0, -.075, 0) * s, A(.048, .085, .078) * s), 0)
    for i, z in enumerate((.052, .0, -.052)):
        l = (.105, .118, .1)[i]
        a = c + A(0, -.125, z) * s; b = a + A(-.012 * sx, -l * .55, z * .18) * s; e = b + A(-.03 * sx, -l * .45, z * .05) * s
        f.add(chain([a, b, e], [.034 * s, .033 * s, .029 * s], .01), .016)
    a = c + A(-.01 * sx, -.05, .06) * s; f.add(chain([a, a + A(-.012 * sx, -.045, .055) * s, a + A(-.02 * sx, -.095, .07) * s], [.034 * s, .034 * s, .028 * s], .01), .025)
    f.add(cap(c + A(0, .03, 0) * s, c + A(0, -.03, 0) * s, .045 * s), .03)
    return f


def eyeball(c, e, r, bone, tone=None, pw=None, seg=((14, 7), (8, 3)), ang=112):
    for lod, (nu, nv) in enumerate(seg):
        t = np.radians(ang) * np.arange(1, nv + 1) / nv; a = 2 * math.pi * np.arange(nu) / nu; T, B_ = np.meshgrid(t, a, indexing='ij')
        N = np.concatenate([[A(0, 0, 1)], np.stack([np.sin(T) * np.cos(B_), np.sin(T) * np.sin(B_), np.cos(T)], -1).reshape(-1, 3)]); V = e + r * N; F = [(0, 1 + k, 1 + (k + 1) % nu) for k in range(nu)]
        for i in range(nv - 1):
            for k in range(nu): p, q = 1 + i * nu + k, 1 + i * nu + (k + 1) % nu; F += [(p, p + nu, q + nu), (p, q + nu, q)]
        sd = .74 + .26 * np.clip(N[:, 1] * -.9 + .75, 0, 1); n = len(V)
        c.raw(V, N, np.array(F), np.tile(A(BI[bone], 0, 0, EYE), (n, 1)), np.concatenate([N, np.full((n, 1), pw or r)], 1), np.concatenate([np.repeat(sd[:, None], 3, 1), np.zeros((n, 1))], 1), lod + 1)


def human(name, P):
    G = lambda k, d=None: P.get(k, d)
    hip, knee, ank, lx = P['hip'], P['knee'], G('ank', .1), P['lx']; sh, sx, ua, fa = P['sh'], P['sx'], P['ua'], P['fa']; neck = P['neck']; hc = A(P['hc'])
    ex, ey, ez, er = P['eye']; ec = {1: hc + A(ex, ey, ez), -1: hc + A(-ex, ey, ez)}; armz = G('armz', 0.)
    J = dict(root=(0, 0, 0), hips=(0, hip, 0), chest=(0, hip + (sh - hip) * .42, 0), head=(0, neck, G('neckz', 0)), hem=(0, hip + .06, 0), hair=hc, hairB=hc,
             tail=G('tail', tuple(hc)), pet=G('pet', (0, sh - .3, .25)), acc=G('acc', tuple(hc)))
    for s, q in ((1, 'L'), (-1, 'R')):
        J['ua' + q] = (s * sx, sh, armz); J['fa' + q] = (s * sx, sh - ua, armz); J['ha' + q] = (s * sx, sh - ua - fa, armz)
        J['th' + q] = (s * lx, hip, 0); J['sh' + q] = (s * lx, knee, 0); J['ft' + q] = (s * lx, ank, 0)
        J['eye' + q] = J['lid' + q] = tuple(ec[s])
    c = Char(name, J)
    # ---- head
    H = P['head'](hc, P); hs = G('headsize', .42)
    for s in (1, -1): H.cut(sph(ec[s] + A(0, 0, .012), er * .93), .035)
    P['_H'] = H
    blush = G('blush', .5); stub = G('stubble', 0); mask = G('mask')
    my = hc[1] + P['mouth'][0]; mr = P['mouth'][1]
    def skin(V, N):
        q = V - hc; a = np.ones((len(V), 3))
        b = np.exp(-((np.abs(q[:, 0]) - .17) ** 2 + (q[:, 1] + .09) ** 2) / .008) * (q[:, 2] > .05) + .9 * np.exp(-(q[:, 0] ** 2 + (q[:, 1] + .05) ** 2) / .003) * (q[:, 2] > ez + .04)
        b = b + .8 * np.exp(-((np.abs(q[:, 0]) - .33) ** 2 + (q[:, 1] + .02) ** 2) / .008)
        a = a * (1 - (b * blush)[:, None].clip(0, 1) * A(.02, .34, .36))
        if stub:
            m = ss(-.02, -.14, q[:, 1]) * ss(-.12, .06, q[:, 2]) * (1 - np.exp(-(q[:, 0] ** 2 / .012 + (V[:, 1] - my) ** 2 / .005)) * .75); a = a * (1 - (m * stub)[:, None] * A(.50, .46, .36))
        for s in (1, -1):
            d = ln((V - ec[s]) * A(1, 1.1, 1)); a = a * (1 - (np.exp(-((d - er) / .03) ** 2) * .28)[:, None] * A(.5, .9, .8))
        return a
    nk = lambda V: (BI['head'], BI['chest'], 1 - ss(neck - .06, neck + .08, V[:, 1]))
    lo, hi = hc - A(hs + .06, hs + .16, hs + .04), hc + A(hs + .06, hs + .1, hs + .16)
    def clean(V):
        e = np.minimum(ln((V - ec[1]) * A(1, .92, .6)), ln((V - ec[-1]) * A(1, .92, .6))); return np.maximum(ss(er * 1.62, er * 1.30, e), .8 * ss(mr * 1.9, mr * 1.3, ln((V - A(0, my, 0)) * A(1, 1.1, 0))) * (V[:, 2] > hc[2] + .1))
    if mask is not None:
        def alb(V, N):
            q = V - hc; e = np.minimum(ln((V - ec[1]) * A(1, 1.05, 1)), ln((V - ec[-1]) * A(1, 1.05, 1))); mm = ln((V - A(0, my, hc[1] * 0 + V[:, 2].max() * 0)) * A(.8, 1.15, 0))
            face = ss(-.02, .06, q[:, 2]) * ss(er * 1.18, er * 1.32, e) * ss(mr * 1.35, mr * 1.6, mm) * ss(-.34, -.28, q[:, 1])
            return skin(V, N) * hexc(P['skin']) * (1 - face[:, None]) + face[:, None] * mask * (.9 + .2 * noise(V, 14))[:, None]
        c.part(H, lo, hi, .021, G('headtris', 1000), PLAIN, nk, alb, bright=True, hem=clean)
    else: c.part(H, lo, hi, .021, G('headtris', 1000), SKIN, nk, skin, hem=clean)
    # eyes, lids
    for s, q in ((1, 'L'), (-1, 'R')):
        e = ec[s]; r = er; eyeball(c, e, r, 'eye' + q)
        def lune(phis, rads, bone, tone, nt=8, lod=1):
            V = []; N = []
            for ph, rr in zip(phis, rads):
                p = math.radians(ph)
                for i in range(nt + 1):
                    t = math.radians(4) + math.radians(172) * i / nt; d = A(-math.cos(t), math.sin(t) * math.sin(p), math.sin(t) * math.cos(p)); V.append(e + d * r * rr); N.append(d)
            F = []
            for j in range(len(phis) - 1):
                for i in range(nt): a = j * (nt + 1) + i; F += [(a, a + 1, a + nt + 2), (a, a + nt + 2, a + nt + 1)]
            V = np.array(V); N = np.array(N); mt = PLAIN if mask is not None else SKIN; col = (hexc(P['skin']) if mask is not None else A(1, 1, 1)) * tone
            sd = (.72 + .28 * (N[:, 1] * .5 + .5))[:, None] * col; sd[: nt + 1] *= .55
            c.raw(V, N, np.array(F), np.tile(A(BI[bone], 0, 0, mt), (len(V), 1)), np.concatenate([V, np.zeros((len(V), 1))], 1), np.concatenate([sd, np.full((len(V), 1), .92)], 1), lod)
        lune([-3, -4, 4, 25, 55, 90, 130], [1.0, 1.10, 1.12, 1.11, 1.10, 1.09, 1.04], 'lid' + q, A(.92, .74, .70)); lune([-3, 5, 60, 125], [1.03, 1.14, 1.12, 1.04], 'lid' + q, A(.92, .74, .70), 5, 2)
        lune([-46, -45, -53, -75, -105, -135], [1.0, 1.07, 1.09, 1.08, 1.06, 1.0], 'head', A(.90, .70, .66)); lune([-45, -60, -125], [1.02, 1.10, 1.02], 'head', A(.90, .70, .66), 5, 2)
        # brow
        bw, br, bdy = G('brow', (.085, .022, .05)); by = e[1] + er + bdy; xs = A(-1, -.35, .35, 1) * bw + e[0]; ys = by + A(-.3, .5, .55, -.15)[::1 if s < 0 else 1] * bw * .32 * 1.
        if s < 0: ys = by + A(-.15, .55, .5, -.3) * bw * .32
        zs = front(H, xs, ys) + .006; pts = [A(xs[i], ys[i], zs[i]) for i in range(4)]; J['brow' + q] = tuple((pts[1] + pts[2]) / 2)
        t = [br * .9, br * 1.15, br * 1.1, br * .5]; t = t if s > 0 else t[::-1]
        c.part(chain(pts, t, .015), A(min(xs), min(ys), min(zs)) - .06, A(max(xs), max(ys), max(zs)) + .06, .011, 90, HAIR, BI['brow' + q], solid=False)
    # mouth disc: rides on the face, four bones pull it into any shape
    for lod, ns, rings in ((2, 9, [(0, .012), (.86, .014), (1.12, .024), (1.36, -.008)]), (1, 18, [(0, .004), (.5, .005), (.84, .006), (.93, .012), (1.08, .020), (1.24, .010), (1.36, -.012)])):
      V = []; Pp = []; B = []
      for r0, off in rings:
          for k in range(1 if r0 == 0 else ns):
              a = 2 * math.pi * k / ns; x, y = r0 * math.cos(a), r0 * math.sin(a); V.append((mr * x, my + mr * y, off)); Pp.append((x, y, r0, 0))
              w = y * y / max(r0 * r0, 1e-6) if r0 else 1; B.append((BI['mL'] if x >= 0 else BI['mR'], BI['mT'] if (y >= 0) else BI['mB'], w * 255, MOUTH))
      B[0] = (BI['mT'], BI['mB'], 127, MOUTH); V = np.array(V); zf = front(H, V[:, 0], V[:, 1]); V[:, 2] += np.maximum(zf, zf[0] - .075); F = [(0, 1 + k, 1 + (k + 1) % ns) for k in range(ns)]
      for i in range(len(rings) - 2):
          for k in range(ns): a, b = 1 + i * ns + k, 1 + i * ns + (k + 1) % ns; F += [(a, a + ns, b + ns), (a, b + ns, b)]
      N = np.tile(A(0, 0, 1.), (len(V), 1)); q = np.array(Pp); rr = q[:, 2]; nr = np.interp(rr, [0, .84, .95, 1.08, 1.24, 1.36], [0, 0, -.6, 0, .7, 1.]); N[:, :2] = q[:, :2] / np.maximum(rr, 1e-3)[:, None] * nr[:, None]; N /= ln(N)[:, None]
      lipc = np.ones((len(V), 3)); c.raw(V, N, np.array(F), np.array(B, float), q, np.concatenate([lipc, np.zeros((len(V), 1))], 1), lod)
    gx, gy = np.meshgrid(np.linspace(-mr * 2, mr * 2, 9), np.linspace(my - mr * 1.7, my + mr * 1.4, 9)); gx = gx.ravel(); gy = gy.ravel(); gz = np.maximum(front(H, gx, gy), float(front(H, [0.], [my])[0]) - .16); dy = gy - my
    M = np.stack([np.ones_like(gx), dy, dy * dy, gx * gx], 1); fit = np.linalg.lstsq(M, gz, rcond=None)[0]
    z0 = float(front(H, [0.], [my])[0]); J['mT'] = (0, my + mr, z0); J['mB'] = (0, my - mr, z0); J['mL'] = (mr, my, z0); J['mR'] = (-mr, my, z0)
    # ---- hair
    if G('hair'):
        f = P['hair'](hc, P); c.part(f, hc - A(.55, G('hairlo', .55), .6), hc + A(.55, .62, .55), G('hairh', .024), G('hairtris', 520), HAIR, BI['hair'], occl=[(H, .5)], solid=False)
    f = P['hairB'](hc, P); c.part(f, hc - A(.7, .5, .8), hc + A(.7, .95, .6), .026, G('hairBtris', 480), HAIR, BI['hairB'], occl=[(H, .4)], solid=False)
    # ---- torso
    T = P['torso'](P); robe = G('robe', 0); ch = J['chest'][1]
    if robe:
        def tb(V):
            up = V[:, 1] > hip; b0 = np.where(up, BI['chest'], BI['hips']); b1 = np.where(up, BI['hips'], BI['hem'])
            return b0, b1, np.where(up, 1 - ss(hip + .02, ch + .12, V[:, 1]), 1 - ss(robe + (hip - robe) * .25, hip, V[:, 1]))
        ylo = robe - .06
    else: tb = blend('chest', 'hips', hip + .02, ch + .15); ylo = hip - .25
    wT = P['wT']; hem = lambda V: ss(ylo + .20, ylo + .05, V[:, 1])
    c.part(T, A(-wT, ylo, -wT), A(wT, sh + .22, wT), .028, G('torsotris', 560), G('torsomat', CLOTH), tb, P.get('torsocol'), cyl(0, 0, G('cell', .085), G('tr', .3)), hem)
    if G('trim'): f = P['trim'](P, T); c.part(f, A(-wT, ylo, -wT), A(wT, neck + .25, wT + .05), .022, G('trimtris', 380), G('trimmat', TRIM), tb, G('trimcol'), hem=hem, solid=False)
    # ---- arms, hands
    ar, wr = P['ar']; sl = G('sleeve', 1.)
    for s, q in ((1, 'L'), (-1, 'R')):
        x = s * sx; a = A(x, sh, armz); el = A(x, sh - ua, armz); wy = sh - ua - fa * sl + .035; w = A(x, wy, armz)
        f = S().add(sph(a - A(s * .016, .014, 0), ar * .98)).add(cap(a - A(s * .016, .02, 0), el, ar * .98, (ar + wr) / 2), .05).add(cap(el, w, (ar + wr) / 2 * 1.03, wr), .05).add(tor(w, wr * .86, .024), .02).cut(cap(w - A(0, .02, 0), w - A(0, .2, 0), wr * .72), .01)
        f.displace(lambda V, sg=s: .0065 * np.sin((V[:, 1] - sh) * 62 + V[:, 0] * 25 * sg + V[:, 2] * 20) * np.exp(-((V[:, 1] - (sh - ua)) / .12) ** 2))
        bb = max(ar, wr) + .05
        c.part(f, A(x - bb, wy - .08, armz - bb), A(x + bb, sh + ar + .05, armz + bb), .02, G('armtris', 210), G('armmat', G('torsomat', CLOTH)), blend('ua' + q, 'fa' + q, sh - ua - .07, sh - ua + .07), P.get('armcol'), cyl(x, armz, G('cell', .085), ar), lambda V, y=wy: ss(y + .12, y, V[:, 1]), occl=[(T, .25)])
        h = P.get('hand', 1.); f = hand((x, sh - ua - fa, armz), s, h); y = sh - ua - fa
        c.part(f, A(x - .12 * h, y - .29 * h, armz - .12 * h), A(x + .12 * h, y + .09, armz + .17 * h), .0145, G('handtris', 230), SKIN if not G('mitt') else TRIM, BI['ha' + q], lambda V, N, y=y: 1 - ss(y - .1, y - .24, V[:, 1])[:, None] * A(.02, .16, .16))
        lr, la = P['lr']; k = A(s * lx, knee, .0); f = S().add(cap((s * lx, hip, 0), k, lr, (lr + la) / 2)).add(cap(k, (s * lx, ank + .06, -.01), (lr + la) / 2, la), .05)
        if G('bare'): f = S().add(cap((s * lx, hip, 0), k, lr, lr * .8)).add(sph(k + A(0, 0, .012), lr * .92), .03).add(chain([k, (s * lx, (knee + ank) * .52, -.02), (s * lx, ank, 0)], [lr * .8, lr * .92, lr * .6], .03), .03)
        else: f.add(tor((s * lx, ank + .075, 0), la * .88, .026), .02); f.displace(lambda V: .006 * np.sin(V[:, 1] * 55 + V[:, 0] * 18) * np.exp(-((V[:, 1] - ank - .16) / .13) ** 2))
        bb = max(lr, la) + .05
        c.part(f, A(s * lx - bb, ank - .02, -bb), A(s * lx + bb, hip + lr * .7, bb), .024, G('legtris', 150), SKIN if G('bare') else G('legmat', CLOTH), blend('th' + q, 'sh' + q, knee - .08, knee + .08), G('legcol'), cyl(s * lx, 0, G('cell', .085), lr), lambda V: ss(ank + .2, ank + .06, V[:, 1]), occl=[(T, .5)])
        f, col, mt = P['foot'](A(s * lx, 0, 0), s, P); c.part(f, A(s * lx - .2, -.02, -.2), A(s * lx + .2, .42, .42), .02, G('foottris', 180), mt, blend('sh' + q, 'ft' + q, ank + .02, ank + .12), col)
    for fn in G('extra', []): fn(c, P, hc, H, T)
    c.x.update(mz=[float(v) for v in fit], my=float(my), mr=mr, er=er, H=float(hc[1] + hs), kind=name, robe=float(robe), hc=[float(v) for v in hc], hs=hs, skin=P['skin'], hair=G('haircol', '#4a2f22'))
    return c


# ------------------------------------------------------------------ shared pieces
def face(hc, P, w=.27, h=.33, d=.27, jw=.20, jy=-.17, jh=.20, jz=.05, cheek=.10, chin=.07, chy=-.30, nose=(.05, .06, .075), ny=-.05, nz=.29, ears=.10, neckr=.10, brow=.03):
    s = S(); s.add(ell(hc + A(0, .05, -.03), (w, h, d))); s.add(ell(hc + A(0, jy, jz), (jw, jh, d * .86)), .10)
    s.both(lambda k: sph(hc + A(.135 * k, -.10, .155), cheek), .07); s.add(sph(hc + A(0, chy, .13), chin), .07)
    s.both(lambda k: cap(hc + A(.05 * k, .15, .20), hc + A(.17 * k, .14, .15), brow), .06)
    if neckr: s.add(cap(hc + A(0, -.2, -.05), (0, P['neck'] - .10, -.02), neckr, neckr * 1.08), .05)
    nr = nose; s.add(cap(hc + A(0, .07, .22), hc + A(0, ny, nz - nr[2] * .4), .03, nr[0] * .8), .04); s.add(ell(hc + A(0, ny, nz), nr), .025)
    s.both(lambda k: sph(hc + A(nr[0] * .85 * k, ny - .012, nz - .012), nr[0] * .55), .018)
    if ears:
        def ear(k):
            e = S(); o = hc + A((w + .035) * k, -.015, -.02); e.add(ell(o, (.034, ears, ears * .72), (0, 28 * k, -10 * k))); e.cut(ell(o + A(.022 * k, .005, .02), (.022, ears * .66, ears * .44), (0, 28 * k, -10 * k)), .02); return e
        s.both(ear, .02)
    return s


def pj_top(P, chest=.24, belly=.27, bz=.06, by=None, waist=.24, dep=.8, slope=.05):
    hip, sh, sx = P['hip'], P['sh'], P['sx']; by = hip + .18 if by is None else by; s = S()
    s.add(ell((0, sh - .16, -.01), (chest, .24, chest * dep))); s.add(ell((0, by, bz), (belly, .25, belly * dep)), .12)
    s.both(lambda k: cap((.05 * k, P['neck'] - .075, -.015), (sx * .80 * k, sh - .03, 0), .085, .09), .07); s.add(cap((0, hip + .10, 0), (0, hip - .06, 0), waist, waist * 1.08), .10)
    s.cut(ell((0, hip - .26, 0), (waist * 1.02, .18, waist * .95)), .03)
    s.displace(lambda V: .007 * np.sin(V[:, 1] * 34 + np.abs(V[:, 0]) * 22 + V[:, 2] * 9) * ss(sh - .1, sh - .45, V[:, 1]))
    return s


def collar(P, T, r=.13, buttons=3, open_=.10):
    def f(P_, T_):
        sh = P['sh']; s = S(); n = P['neck']
        s.add(tor((0, n - .045, -.005), r, .030, (14, 0, 0), (1, 1, .92)))
        return s
    return f


def slipper(c, s, P, col='#7a4a34', sole='#d8c7a8', w=.085, l=.15, fluff=False):
    f = S().add(ell(c + A(0, .075, .06), (w, .075, l))).add(ell(c + A(0, .10, .10), (w * .98, .07, l * .72)), .05).add(cap(c + A(0, .16, -.01), c + A(0, .09, -.01), .062, .07), .03).add(ell(c + A(0, .035, .058), (w * 1.03, .042, l * 1.02)), .02).clip(plane(c + A(0, .004, 0), (0, -1, 0)), .008)
    a, b = hexc(col), hexc(sole)
    return f, (lambda V, N: np.where((V[:, 1] < .036)[:, None], b, a)), PLAIN


def bunny(c, s, P):
    f = S().add(ell(c + A(0, .095, .07), (.115, .10, .19))).add(sph(c + A(0, .15, .19), .10), .05).add(cap(c + A(0, .2, -.01), c + A(0, .1, -.01), .085), .04)
    for k in (1, -1): f.add(cap(c + A(.045 * k, .23, .15), c + A(.075 * k, .37, .07), .032, .026), .02)
    f.add(sph(c + A(0, .15, .295), .02), .006)
    def col(V, N):
        q = V - c; a = np.tile(hexc('#f7dfe8'), (len(V), 1)); a[ln(q - A(0, .15, .295)) < .03] = hexc('#e0607f')
        for k in (1, -1): a[ln(q - A(.045 * k, .185, .27)) < .026] = hexc('#17131c'); a[(np.abs(q[:, 0] - .062 * k) < .017) & (q[:, 1] > .26) & (N[:, 2] > .3)] = hexc('#e88aa5')
        return a
    return f, col, PLAIN


def socks(col, toe): return lambda c, s, P: (S().add(ell(c + A(0, .06, .05), (.07, .062, .125))).add(cap(c + A(0, .2, -.01), c + A(0, .07, -.01), .055, .06), .03),
                                             (lambda V, N: np.where((V[:, 2] > .115)[:, None], hexc(toe), hexc(col))), PLAIN)


def shell(T, t, region, k=.012, front=True):
    # a layer of thickness t lying on T, cut to a 2D region(x, y) seen from the front
    return lambda p: smax(smax(T(p) - t, -(T(p) + t * 1.5), .004), np.maximum(region(p[:, 0], p[:, 1], p[:, 2]), -p[:, 2] if front else -9.), k)


def r2(cx, cy, hx, hy, r=.01, rot=0.):
    ca, sa = math.cos(math.radians(rot)), math.sin(math.radians(rot))
    def f(x, y, z=None):
        u, v = x - cx, y - cy; u, v = u * ca + v * sa, v * ca - u * sa; a, b = np.abs(u) - hx + r, np.abs(v) - hy + r
        return np.hypot(np.maximum(a, 0), np.maximum(b, 0)) + np.minimum(np.maximum(a, b), 0) - r
    return f


def un(*fs):
    def f(x, y, z=None):
        d = fs[0](x, y, z)
        for g in fs[1:]: d = np.minimum(d, g(x, y, z))
        return d
    return f


def scalp(P, hc, t=.03, front=.17, side=-.02, back=-.24, burn=-.06, ear=.105, wave=.012):
    H = P['_H']; w = P.get('headw', .27)
    def f(p):
        q = p - hc; z = q[:, 2]; line = back + (side - back) * ss(-.20, -.06, z) + (front - side) * ss(.05, .17, z) + wave * np.sin(q[:, 0] * 46) * ss(.05, .2, z)
        line = line - np.maximum(0, side - burn) * np.exp(-((z - .055) / .035) ** 2)
        d = smax(H(p) - t * (.75 + .5 * ss(-.1, .3, q[:, 1])), line - q[:, 1], .025)
        if ear:
            for k in (1, -1): d = smax(d, -(ln((p - (hc + A((w + .05) * k, -.02, -.01))) * A(.8, 1, 1.15)) - ear), .015)
        return d
    return f


def pajama_bits(c, P, hc, H, T):
    # placket, collar wings, chest pocket, buttons: all hugging the top
    n, hip = P['neck'], P['hip']; bx = P.get('bits', 1.)
    wing = lambda k: un(r2(.082 * k * bx, n - .118, .078 * bx, .040, .014, -38 * k), r2(.105 * k * bx, n - .150, .034 * bx, .034, .008, -38 * k))
    rb = P.get('robe'); ys = np.linspace(n - .20, n - .40, 3) if rb else np.linspace(n - .20, hip + .03, 4)
    fc = shell(T, .021, un(wing(1), wing(-1)), .008); tb = blend('chest', 'hips', P['hip'] + .02, P['hip'] + (P['sh'] - P['hip']) * .42 + .15); wT = P['wT']
    c.part(fc, A(-.24, n - .27, 0), A(.24, n + .03, wT), .0125, 300, TRIM, BI["chest"], solid=False)
    reg = un(r2(0, n - .27, .024, .19, .01)) if rb else un(r2(0, (n + hip) / 2 - .10, .024, (n - hip) / 2 + .02, .006), r2(.135 * bx, n - .33, .062 * bx, .062 * bx, .016))
    f = shell(T, .013, reg); wT = P['wT']; tb = blend('chest', 'hips', P['hip'] + .02, P['hip'] + (P['sh'] - P['hip']) * .42 + .15)
    c.part(f, A(-wT, P['hip'] - .12, 0), A(wT, n + .02, wT), .0145, 260, TRIM, tb, solid=False, hem=lambda V: ss(P['hip'] + .02, P['hip'] - .06, V[:, 1]) * .8)
    zs = front(T, np.zeros(len(ys)), ys) + .017; g = S()
    for y, z in zip(ys, zs): g.add(ell((0, y, z), (.021, .021, .012)), 0)
    solid(c, g, (-.05, hip - .02, 0), (.05, n, wT), .0115, 130, '#2b2a3a' if not P.get('btn') else P['btn'], tb)


def solid(c, f, lo, hi, h, tris, col, bone, mat=PLAIN, **k): c.part(f, A(lo), A(hi), h, tris, mat, bone if callable(bone) else BI[bone], (lambda V, N: np.tile(hexc(col), (len(V), 1))) if isinstance(col, str) else col, solid=False, **k)


def glasses(c, P, hc, H, T):
    ex, ey, ez, er = P['eye']; f = S(); r = er * 1.16
    for k in (1, -1): f.add(tor(hc + A(ex * k * 1.06, ey - .015, ez + er * .55), r, .011, (90, 0, 0)), 0); f.add(cap(hc + A((ex * 1.06 + r) * k, ey, ez + er * .5), hc + A(.30 * k, ey + .01, -.02), .009), .01)
    f.add(cap(hc + A(-.02, ey, ez + er * .72), hc + A(.02, ey, ez + er * .72), .011), .01)
    solid(c, f, hc - A(.40, .2, .1), hc + A(.40, .22, .42), .0095, 420, P.get('specs', '#c9962e'), 'head')


# ------------------------------------------------------------------ the cast
def dad():
    def hair(hc, P):
        s = S().add(scalp(P, hc, .034, .185, .02, burn=-.09))
        for i, (x, y, z, dx, dy, dz) in enumerate([(-.12, .33, .10, .08, .10, .10), (.02, .37, .10, -.10, .09, .11), (.14, .32, .09, .09, .08, .08), (-.02, .40, -.04, .06, .12, .02), (-.18, .30, -.05, -.09, .10, .02), (.18, .30, -.08, .11, .08, -.02), (.05, .34, -.2, .04, .10, -.10), (-.1, .32, -.2, -.07, .07, -.1)]):
            a = hc + A(x, y, z); s.add(chain([a, a + A(dx, dy, dz) * .6, a + A(dx * 1.6, dy * .75, dz * 1.1)], [.075, .055, .012]), .03)
        return s
    P = dict(headw=.245, hip=.98, knee=.54, lx=.135, sh=1.55, sx=.315, ua=.385, fa=.365, neck=1.70, hc=(0, 2.06, .05), eye=(.103, .04, .19, .108), mouth=(-.200, .094), wT=.5, skin='#e8ac86', haircol='#4b2c1c', stubble=.62,
             head=lambda hc, P: face(hc, P, w=.245, h=.33, d=.265, jw=.185, jy=-.20, jh=.21, chin=.085, chy=-.345, nose=(.058, .062, .105), nz=.335, ny=-.06, ears=.115), hair=hair, hairB=lambda hc, P: blast(hc + A(0, .08, -.05), (.26, .28, .25), 38, .36, 3, thick=.058, P=P, hc=hc),
             torso=lambda P: pj_top(P, chest=.245, belly=.285, bz=.085, by=1.17, waist=.25), trim=collar(None, None) if False else None, ar=(.098, .085), lr=(.128, .118), foot=lambda c, s, P: slipper(c, s, P, '#8a5636'), hand=1.12, tr=.27, brow=(.09, .026, .05))
    P['extra'] = [pajama_bits]; return human('dad', P)


def mum():
    curls = [(0, .34, .10, 0), (-.15, .29, .09, 14), (.15, .29, .09, -14), (0, .39, -.06, 0), (-.18, .32, -.07, 25), (.18, .32, -.07, -25), (0, .33, -.22, 0), (-.2, .16, -.17, 60), (.2, .16, -.17, -60), (-.255, .12, .0, 72), (.255, .12, .0, -72)]
    def hair(hc, P):
        s = S().add(scalp(P, hc, .034, .165, .02))
        for x, y, z, rz in curls:
            a = hc + A(x, y, z); R = rotm(0, 0, rz); u = R @ A(1, 0, 0); s.add(cap(a - u * .028, a + u * .028, .076), .02)
        return s
    def curlers(c, P, hc, H, T):
        cols = ['#ff5fa2', '#ffd23f', '#58c7f3']
        for i, (x, y, z, rz) in enumerate(curls):
            a = hc + A(x, y, z); u = rotm(0, 0, rz) @ A(1, 0, 0); f = S().add(cap(a - u * .085, a + u * .085, .05)).add(cap(a - u * .10, a - u * .098, .056), .004).add(cap(a + u * .098, a + u * .10, .056), .004)
            solid(c, f, a - .19, a + .19, .017, 90, cols[i % 3], 'hair')
    def lapel(P, T):
        s = S(); n = P['neck']; s.add(tor((0, n - .04, -.03), .15, .05, (16, 0, 0)))
        for k in (1, -1): s.add(chain([(.13 * k, n - .06, .10), (.085 * k, n - .24, .235), (.0, n - .46, .275)], [.05, .052, .045]), .02)
        s.add(chain([(0, n - .46, .27), (.012, .7, .305), (.02, .42, .34)], [.04, .036, .036]), .02); s.add(tor((0, .405, 0), .335, .042, None, (1, 1, 1)), .03); return s
    def belt(c, P, hc, H, T):
        f = S().add(tor((0, 1.055, .012), .262, .032, None, (1, 1.3, .92))).add(sph((.03, 1.05, .275), .045), .02).add(chain([(.03, 1.04, .28), (.07, .9, .31), (.06, .78, .33)], [.026, .024, .03]), .02).add(chain([(.02, 1.04, .28), (-.03, .92, .31), (-.02, .84, .33)], [.026, .024, .03]), .02)
        solid(c, f, (-.36, .7, -.36), (.36, 1.15, .42), .019, 260, '#ffd9ec', 'hips')
    def torso(P):
        s = S().add(ell((0, 1.36, 0), (.225, .24, .18))).add(ell((0, 1.32, .07), (.2, .13, .16)), .08).add(cap((0, 1.1, 0), (0, 1.0, 0), .225), .12)
        s.both(lambda k: cap((.05 * k, 1.475, -.015), (.22 * k, 1.385, 0), .075, .085), .07); s.add(cap((0, .98, 0), (0, .42, 0), .26, .345), .10); s.clip(plane((0, .40, 0), (0, -1, 0)), .02)
        s.displace(lambda V: .014 * np.sin(np.arctan2(V[:, 0], V[:, 2]) * 9) * ss(1.0, .5, V[:, 1])); return s
    P = dict(headw=.255, hip=.92, knee=.5, lx=.12, sh=1.405, sx=.275, ua=.345, fa=.335, neck=1.555, hc=(0, 1.90, .05), eye=(.105, .035, .185, .112), mouth=(-.180, .086), wT=.52, skin='#f0bc9c', haircol='#a5512a', mask=hexc('#8fd3a4'), robe=.40,
             head=lambda hc, P: face(hc, P, w=.255, h=.31, d=.265, jw=.185, jy=-.15, jh=.18, chin=.055, chy=-.285, nose=(.036, .036, .055), nz=.285, ny=-.055, ears=.08, neckr=.075, brow=.02), hair=hair, hairB=lambda hc, P: blast(hc + A(0, .07, -.05), (.265, .275, .255), 38, .40, 5, thick=.058, P=P, hc=hc),
             hairtris=620, torso=torso, trim=lapel, trimmat=FLUFF, trimtris=520, ar=(.098, .115), sleeve=.94, lr=(.10, .085), bare=1, foot=lambda c, s, P: (slipper(c, s, P, '#ff7eb6', '#ffe3ef', w=.10)), extra=[curlers, belt], tr=.29, brow=(.075, .014, .055), blush=.2, torsotris=640)
    return human('mum', P)


def grandpa():
    def hair(hc, P):
        s = S();
        for k in (1, -1): s.add(ell(hc + A(.25 * k, .0, -.07), (.075, .12, .13)), .02); s.add(sph(hc + A(.27 * k, -.06, -.13), .075), .04); s.add(sph(hc + A(.30 * k, .06, -.06), .06), .04)
        s.add(ell(hc + A(0, -.02, -.22), (.2, .12, .09)), .05); return s
    def stache(c, P, hc, H, T):
        f = S()
        for k in (1, -1): f.add(chain([hc + A(.02 * k, -.128, .325), hc + A(.11 * k, -.155, .30), hc + A(.205 * k, -.13, .225), hc + A(.245 * k, -.085, .20)], [.05, .058, .038, .012], .02), .02)
        f.displace(lambda V: .005 * np.sin(np.abs(V[:, 0]) * 95 + V[:, 1] * 40)); c.part(f, hc + A(-.32, -.26, .1), hc + A(.32, 0, .42), .016, 260, HAIR, BI['mT'], solid=False)
    def cap_(c, P, hc, H, T):
        f = S().add(ell(hc + A(0, .17, -.05), (.285, .235, .285))).clip(plane(hc + A(0, .13, 0), (0, -1, -.12)), .02).add(tor(hc + A(0, .145, -.04), .262, .052, (-7, 0, 0)), .02)
        def fb(V): q = V - hc; return BI['hair'], BI['tail'], ss(.30, .46, q[:, 1] - q[:, 2] * .25)
        f.add(chain([hc + A(0, .28, -.08), hc + A(.0, .46, -.16), hc + A(.0, .62, -.22), hc + A(0, .80, -.26)], [.20, .13, .085, .045], .04), .06)
        c.part(f, hc + A(-.42, .05, -.5), hc + A(.42, .95, .34), .025, 440, CLOTH, fb, None, cyl(0, hc[2] - .1, .085, .24), solid=False)
        g = sph(hc + A(0, .84, -.27), .092); c.part(g, hc + A(-.12, .7, -.4), hc + A(.12, .98, -.12), .022, 110, FLUFF, BI['tail'], solid=False)
        g = tor(hc + A(0, .145, -.04), .275, .05, (-7, 0, 0)); c.part(g, hc + A(-.4, .02, -.42), hc + A(.4, .26, .36), .022, 230, FLUFF, BI['hair'], solid=False)
    def torso(P):
        s = S().add(ell((0, 1.24, -.02), (.215, .23, .175))).add(ell((0, 1.0, .055), (.235, .2, .2)), .10); s.both(lambda k: cap((.05 * k, 1.345, -.01), (.215 * k, 1.255, 0), .075, .083), .07)
        s.add(cap((0, .95, .01), (0, .45, 0), .24, .325), .10); s.clip(plane((0, .43, 0), (0, -1, 0)), .02); s.displace(lambda V: .013 * np.sin(np.arctan2(V[:, 0], V[:, 2]) * 7 + 1) * ss(.95, .5, V[:, 1])); return s
    hc = (0, 1.735, .10)
    P = dict(hip=.86, knee=.46, lx=.115, sh=1.275, sx=.27, ua=.325, fa=.315, neck=1.42, neckz=.03, hc=hc, eye=(.10, .035, .195, .10), mouth=(-.222, .076), wT=.5, skin='#f0b79a', haircol='#eef0f4', robe=.43, tail=(0, hc[1] + .34, hc[2] - .10),
             head=lambda hc, P: face(hc, P, w=.25, h=.30, d=.26, jw=.19, jy=-.16, jh=.18, chin=.07, chy=-.30, nose=(.066, .066, .09), nz=.33, ny=-.045, ears=.13, neckr=.08), hair=hair, hairB=lambda hc, P: blast(hc + A(0, .06, -.05), (.25, .26, .25), 26, .30, 9, thick=.04, lo=-.35),
             torso=torso, trim=collar(None, None), ar=(.092, .10), lr=(.075, .06), bare=1, foot=lambda c, s, P: slipper(c, s, P, '#3f5f8f', '#c9d6ee'), extra=[stache, cap_, glasses, pajama_bits], tr=.28, brow=(.085, .032, .035), blush=.8, handtris=240)
    P['trim'] = None; return human('grandpa', P)


def grandma():
    def hair(hc, P):
        s = S().add(scalp(P, hc, .036, .16, .0)); s.add(sph(hc + A(0, .39, -.10), .135), .03)
        for k in (1, -1): s.add(sph(hc + A(.20 * k, .20, .12), .085), .04); s.add(sph(hc + A(.08 * k, .27, .14), .085), .04); s.add(sph(hc + A(.27 * k, .06, .04), .075), .04)
        s.displace(lambda V: .006 * np.sin(V[:, 0] * 70) * np.cos(V[:, 1] * 60)); return s
    def torso(P):
        s = S().add(ell((0, 1.0, .0), (.255, .24, .215))).add(ell((0, .97, .12), (.25, .15, .17)), .08).add(ell((0, .72, .05), (.31, .28, .27)), .12); s.both(lambda k: cap((.05 * k, 1.105, -.01), (.235 * k, 1.02, 0), .08, .09), .07)
        s.add(cap((0, .7, .01), (0, .24, 0), .30, .37), .12); s.clip(plane((0, .20, 0), (0, -1, 0)), .02); s.displace(lambda V: .013 * np.sin(np.arctan2(V[:, 0], V[:, 2]) * 9) * ss(.7, .3, V[:, 1])); return s
    def cat(c, P, hc, H, T):
        o = A(0, .93, .36); f = S().add(ell(o + A(0, -.05, 0), (.13, .20, .115))).add(ell(o + A(0, .19, .03), (.135, .115, .115)), .03)
        for k in (1, -1): f.add(cap(o + A(.085 * k, .26, .02), o + A(.115 * k, .36, .01), .042, .008), .015); f.add(cap(o + A(.09 * k, .04, .06), o + A(.17 * k, -.03, .14), .038, .034), .02); f.add(cap(o + A(.07 * k, -.18, .04), o + A(.10 * k, -.36, .08), .044, .036), .02); f.add(sph(o + A(.035 * k, .155, .125), .036), .015)
        f.add(chain([o + A(.05, -.2, -.02), o + A(.2, -.33, .02), o + A(.27, -.24, .06), o + A(.25, -.12, .08)], [.034, .034, .032, .022]), .02)
        def col(V, N):
            q = V - o; a = np.tile(hexc('#e58a35'), (len(V), 1)); st = (np.sin(q[:, 1] * 62 + np.abs(q[:, 0]) * 18) > .45) & (N[:, 2] < .75); a[st] = hexc('#a8521d'); a[(np.abs(q[:, 0]) < .075) & (q[:, 2] > .05) & (q[:, 1] < .06)] = hexc('#fff0d8')
            a[ln((q - A(0, .15, .14)) * A(1, 1.2, 1)) < .06] = hexc('#fff0d8'); a[ln(q - A(0, .175, .155)) < .018] = hexc('#d85f73'); return a
        solid(c, f, o - A(.24, .44, .2), o + A(.34, .42, .24), .018, 760, col, 'pet')
        for k in (1, -1):
            eyeball(c, o + A(.056 * k, .215, .105), .040, 'pet', pw=.05, seg=((10, 4), (6, 2)), ang=97)
    hc = (0, 1.50, .06)
    P = dict(headw=.265, hip=.62, knee=.36, lx=.12, sh=1.045, sx=.29, ua=.28, fa=.27, neck=1.18, neckz=.02, hc=hc, eye=(.108, .025, .185, .108), mouth=(-.168, .082), wT=.52, skin='#eeb497', haircol='#b9b3c9', robe=.20, pet=(0, .93, .30),
             head=lambda hc, P: face(hc, P, w=.265, h=.285, d=.265, jw=.215, jy=-.13, jh=.17, chin=.055, chy=-.26, nose=(.045, .042, .06), nz=.29, ny=-.05, ears=.095, neckr=.09, cheek=.115), hair=hair, hairB=lambda hc, P: blast(hc + A(0, .06, -.05), (.275, .27, .26), 40, .34, 12, thick=.056, P=P, hc=hc),
             torso=torso, trim=collar(None, None), trimmat=FLUFF, ar=(.10, .09), lr=(.09, .075), bare=1, foot=lambda c, s, P: slipper(c, s, P, '#8d5fc0', '#e7d7ff', w=.10), extra=[cat, glasses], specs='#c23a6b', tr=.32, brow=(.07, .017, .055), blush=.9, handtris=230, hand=.92)
    P['trim'] = collar(P, None, r=.13); return human('grandma', P)


def burly():
    def hair(hc, P):
        s = S().add(scalp(P, hc, .034, .19, .02, burn=-.12))
        for k in (1, -1): s.add(chain([hc + A(.0, .33, .12), hc + A(.13 * k, .36, .10), hc + A(.25 * k, .27, .02)], [.06, .07, .045]), .03)
        s.add(chain([hc + A(0, .16, -.30), hc + A(0, .10, -.40), hc + A(0, -.06, -.42)], [.07, .075, .02]), .03); s.displace(lambda V: .006 * np.sin(V[:, 0] * 75 + V[:, 1] * 20)); return s
    def beard(c, P, hc, H, T):
        f = S().add(ell(hc + A(0, -.255, .12), (.255, .20, .20))); f.both(lambda k: cap(hc + A(.265 * k, .02, .03), hc + A(.24 * k, -.16, .09), .045, .085), .06); f.add(ell(hc + A(0, -.44, .15), (.17, .16, .11)), .08)
        for k in (1, -1): f.add(chain([hc + A(.02 * k, -.118, .335), hc + A(.10 * k, -.15, .315), hc + A(.17 * k, -.19, .25)], [.045, .05, .03]), .025)
        my = P['mouth'][0]; f.cut(ell(hc + A(0, my - .005, .36), (.110, .080, .12)), .02); f.cut(ell(hc + A(0, .04, .18), (.215, .13, .3)), .04)
        f.displace(lambda V: .008 * np.sin(V[:, 0] * 60 + np.sin(V[:, 1] * 18) * 2.2));
        def bb(V): q = V - hc; return BI['head'], BI['mB'], np.where(q[:, 1] < my, .55 * ss(.24, .08, np.abs(q[:, 0])) * ss(.0, .2, q[:, 2]), 0)
        c.part(f, hc - A(.36, .66, .1), hc + A(.36, .1, .44), .023, 640, HAIR, bb, solid=False)
    def torso(P):
        s = S().add(ell((0, 1.40, -.01), (.36, .27, .25))).add(ell((0, 1.12, .10), (.345, .28, .30)), .12); s.both(lambda k: cap((.07 * k, 1.555, -.02), (.35 * k, 1.45, 0), .115, .13), .08)
        s.add(cap((0, 1.0, .02), (0, .58, .02), .35, .40), .12); s.clip(plane((0, .54, 0), (0, -1, 0)), .02)
        # robe hangs open in front: a V down to the belt
        s.cut(ell((0, 1.62, .36), (.10, .34, .20)), .03); s.displace(lambda V: .014 * np.sin(np.arctan2(V[:, 0], V[:, 2]) * 9 + 2) * ss(1.0, .6, V[:, 1])); return s
    def lapel(P, T):
        s = S(); n = P['neck']; s.add(tor((0, n - .03, -.04), .175, .06, (16, 0, 0)))
        for k in (1, -1): s.add(chain([(.17 * k, n - .06, .10), (.155 * k, n - .24, .245), (.04 * k, n - .50, .395)], [.062, .066, .055]), .02)
        s.add(chain([(.02, n - .5, .39), (.03, .8, .405), (.04, .56, .43)], [.05, .046, .046]), .02); s.add(tor((0, .555, .02), .405, .05, None, (1, 1, 1)), .03); return s
    def belly(c, P, hc, H, T):
        f = S().add(ell((0, 1.36, .02), (.23, .28, .215)));
        def col(V, N):
            a = np.tile(hexc('#f2ede2'), (len(V), 1)); ch = np.exp(-((V[:, 0]) ** 2 / .006 + (V[:, 1] - 1.53) ** 2 / .006)); return a * (1 - ch[:, None] * A(.35, .5, .6))
        solid(c, f, (-.3, 1.0, -.3), (.3, 1.7, .32), .03, 180, col, 'chest')
        f = S().add(tor((0, 1.06, .05), .365, .036, None, (1, 1.35, .95))).add(sph((.06, 1.06, .40), .06), .02).add(chain([(.06, 1.05, .41), (.13, .88, .44), (.12, .74, .45)], [.034, .032, .038]), .02).add(chain([(.05, 1.05, .41), (-.02, .9, .44), (.0, .8, .45)], [.034, .032, .038]), .02)
        solid(c, f, (-.48, .62, -.42), (.48, 1.2, .56), .023, 300, '#ffc4de', 'hips')
    hc = (0, 2.00, .07)
    P = dict(headw=.285, hip=.92, knee=.50, lx=.165, sh=1.465, sx=.42, ua=.375, fa=.365, neck=1.655, neckz=.02, hc=hc, eye=(.105, .045, .205, .10), mouth=(-.212, .084), wT=.6, skin='#dd9a72', haircol='#7a3517', robe=.54,
             head=lambda hc, P: face(hc, P, w=.285, h=.31, d=.285, jw=.25, jy=-.16, jh=.20, chin=.09, chy=-.30, nose=(.068, .058, .08), nz=.335, ny=-.045, ears=.095, neckr=.15), hair=hair, hairB=lambda hc, P: blast(hc + A(0, .08, -.05), (.29, .285, .275), 42, .33, 21, thick=.062, P=P, hc=hc),
             torso=torso, trim=lapel, trimmat=FLUFF, trimtris=560, ar=(.145, .125), lr=(.12, .10), bare=1, foot=bunny, foottris=420, extra=[beard, belly], tr=.38, brow=(.10, .036, .04), blush=.7, hand=1.32, torsotris=640, armtris=240)
    return human('burly', P)


def teen():
    def hair(hc, P):
        s = S().add(scalp(P, hc, .040, .15, -.02, ear=0))
        for x, a, l in ((.16, .10, .95), (.06, .13, 1.1), (-.05, .15, 1.2), (-.14, .13, 1.2), (.24, .02, .8)): s.add(chain([hc + A(x + .06, .31, .12), hc + A(x - .03, .20, .27), hc + A(x - .10 * l, .20 - .20 * l, .285 - abs(x - .1) * .25)], [.075, .062, .012]), .03)
        for k in (1, -1): s.add(chain([hc + A(.27 * k, .15, .0), hc + A(.30 * k, -.05, .03), hc + A(.285 * k, -.20, .07)], [.07, .055, .012]), .03)
        s.add(ell(hc + A(0, -.05, -.20), (.23, .24, .13)), .05); s.displace(lambda V: .006 * np.sin(V[:, 0] * 80 + V[:, 1] * 28)); return s
    def phones(c, P, hc, H, T):
        f = S().add(tor(hc + A(0, .02, -.03), .345, .026, (90, 0, 0), (1, 1.4, 1.12))); f.clip(plane(hc + A(0, .06, 0), (0, -1, 0)), .02)
        for k in (1, -1): f.add(cap(hc + A(.30 * k, -.0, -.02), hc + A(.375 * k, -.0, -.02), .095), .015)
        def col(V, N): q = V - hc; a = np.tile(hexc('#22252f'), (len(V), 1)); a[np.abs(q[:, 0]) > .375 + .062] = hexc('#ff3d6e'); a[(np.abs(q[:, 0]) < .325) & (q[:, 1] < .12)] = hexc('#3a3f4d'); return a
        solid(c, f, hc - A(.52, .16, .2), hc + A(.52, .48, .16), .02, 420, col, 'head')
    def hood(P, T):
        s = S(); n = P['neck']; s.add(tor((0, n - .035, -.05), .165, .07, (20, 0, 0), (1.05, 1, 1.05))); s.add(ell((0, n - .10, -.21), (.18, .17, .10)), .06)
        for k in (1, -1): s.add(cap((.05 * k, n - .13, .175), (.055 * k, n - .33, .215), .011, .012), .005)
        return s
    def torso(P):
        s = pj_top(P, chest=.25, belly=.245, bz=.03, waist=.255); s.add(tor((0, P['hip'] - .015, 0), .238, .045), .03); s.add(ell((0, P['hip'] + .19, .20), (.17, .10, .06)), .02); return s
    P = dict(hip=.93, knee=.51, lx=.125, sh=1.43, sx=.295, ua=.37, fa=.36, neck=1.585, neckz=.03, hc=(0, 1.93, .09), eye=(.105, .03, .19, .106), mouth=(-.185, .082), wT=.5, skin='#c98a62', haircol='#1d1a26',
             head=lambda hc, P: face(hc, P, w=.25, h=.32, d=.265, jw=.18, jy=-.16, jh=.19, chin=.06, chy=-.305, nose=(.042, .042, .066), nz=.30, ny=-.055, ears=0, neckr=.082), hair=hair, hairB=lambda hc, P: blast(hc + A(0, .07, -.05), (.27, .28, .265), 40, .42, 31, thick=.06, P=P, hc=hc), hairtris=620,
             torso=torso, torsomat=TRIM, trim=hood, trimmat=TRIM, trimtris=360, ar=(.105, .10), lr=(.135, .135), foot=socks('#f4f1e6', '#e2453c'), extra=[phones], tr=.29, brow=(.085, .021, .04), blush=.35, hand=1.05)
    return human('teen', P)


def onesie(name, dino):
    hh = 1.02 if dino else .94; hc = (0, hh, .05)
    def head(hc, P): return face(hc, P, w=.265, h=.275, d=.265, jw=.225, jy=-.10, jh=.165, chin=.05, chy=-.235, nose=(.034, .032, .042), nz=.285, ny=-.045, ears=0 if dino else .08, neckr=.09, cheek=.115, brow=.02)
    def hair(hc, P):
        s = S()
        if dino:
            for x, dx in ((-.1, -.05), (0, .03), (.09, .07)): s.add(chain([hc + A(x, .25, .16), hc + A(x + dx * .5, .20, .255), hc + A(x + dx, .13, .275)], [.055, .045, .012]), .02)
            return s
        s.add(scalp(P, hc, .036, .13, .0))
        for x in (-.16, -.05, .07, .17): s.add(chain([hc + A(x * .8, .30, .12), hc + A(x, .20, .245), hc + A(x * 1.15, .11, .26 - abs(x) * .3)], [.07, .06, .02]), .03)
        for k in (1, -1): s.add(chain([hc + A(.26 * k, .14, -.10), hc + A(.40 * k, .20, -.10), hc + A(.47 * k, .02, -.08), hc + A(.44 * k, -.13, -.05)], [.05, .10, .085, .015]), .03)
        return s
    def hood(c, P, hc, H, T):
        f = S().add(ell(hc + A(0, .045, -.06), (.345, .345, .33))); f.cut(ell(hc + A(0, -.015, .27), (.265, .275, .30)), .03); f.add(tor(hc + A(0, -.015, .115), .272, .03, (90, 0, 0), (1, 1, 1.03)), .02)
        f.add(ell(hc + A(0, .33, .09), (.19, .10, .19)), .06)
        for k in (1, -1): f.add(sph(hc + A(.115 * k, .43, .05), .075), .02)
        c.part(f, hc - A(.42, .38, .46), hc + A(.42, .56, .36), .026, 700, CLOTH, BI['hair'], None, cyl(0, hc[2] - .06, .085, .33), solid=False)
        g = S()
        for i, (y, z, r) in enumerate(((.44, -.08, .07), (.36, -.24, .08), (.20, -.37, .085), (.0, -.42, .08))): g.add(cap(hc + A(0, y, z) * .93, hc + A(0, y, z) * 1.02 + A(0, .10, -.09), r * .8, .012), .005)
        g.ops.append(('i', lambda p: np.abs(p[:, 0]) - .035, .02)); c.part(g, hc + A(-.1, -.12, -.62), hc + A(.1, .66, .06), .02, 190, TRIM, BI['hair'], solid=False)
        t = S()
        for i in range(7): x = (i - 3) * .072; t.add(cap(hc + A(x, .285 - abs(x) * .25, .262 - abs(x) * .3), hc + A(x, .225 - abs(x) * .30, .285 - abs(x) * .3), .026, .006), 0)
        c.part(t, hc + A(-.3, .1, .1), hc + A(.3, .36, .36), .0125, 170, PLAIN, BI['hair'], A(1.0, .97, .88), solid=False)
        for k in (1, -1):
            e = hc + A(.115 * k, .445, .085); c.part(sph(e, .052), e - .07, e + .07, .018, 60, PLAIN, BI['hair'], (lambda V, N, e=e: np.where(((ln((V - e) * A(1, 1, 0)) < .03) & (V[:, 2] > e[2]))[:, None], hexc('#15131c'), hexc('#fff7da'))), solid=False)
    def tail(c, P, hc, H, T):
        f = chain([(0, .42, -.16), (0, .30, -.36), (0, .22, -.56), (0, .27, -.76)], [.15, .115, .07, .02], .03); c.part(f, (-.2, .05, -.85), (.2, .62, 0), .026, 210, CLOTH, BI['tail'], None, cyl(0, -.3, .085, .12), solid=False)
        g = S()
        for y, z, r in ((.52, -.27, .07), (.42, -.42, .06), (.32, -.58, .05)): g.add(cap((0, y - .06, z), (0, y + .05, z - .05), r, .01), .005)
        g.ops.append(('i', lambda p: np.abs(p[:, 0]) - .03, .02)); c.part(g, (-.1, .24, -.75), (.1, .7, -.12), .02, 130, TRIM, BI['tail'], solid=False)
        b = ell((0, .46, .115), (.155, .20, .10)); c.part(b, (-.2, .2, 0), (.2, .7, .26), .025, 130, TRIM, blend('chest', 'hips', .36, .6), solid=False)
    def bits(c, P, hc, H, T):
        f = S()
        for k in (1, -1): f.add(sph(hc + A(.285 * k, .155, -.10), .042), 0)
        solid(c, f, hc + A(-.36, .08, -.18), hc + A(.36, .24, 0), .018, 110, '#ffd23f', 'hair')
    def torso(P):
        s = S().add(ell((0, .50, .015), (.20, .24, .175))).add(ell((0, .37, .02), (.20, .15, .18)), .06); s.both(lambda k: cap((.03 * k, .635, -.01), (.16 * k, .59, 0), .07, .076), .05); return s
    P = dict(headw=.265, hip=.33, knee=.20, ank=.07, lx=.10, sh=.60, sx=.20, ua=.185, fa=.17, neck=.74 if dino else .69, hc=hc, eye=(.103, .02, .18, .112), mouth=(-.148, .084), wT=.42, skin='#f3bd9d' if dino else '#a9673f', haircol='#c9822e' if dino else '#2a1a17', headtris=820,
             head=head, hair=hair, hairB=(lambda hc, P: blast(hc + A(0, .08, -.04), (.26, .26, .25), 36, .36, 41, thick=.056, P=P, hc=hc)), hairtris=150 if dino else 640, torso=torso, torsotris=360, ar=(.082, .078), lr=(.098, .092), legtris=110, armtris=150,
             foot=(lambda c, s, P: (S().add(ell(c + A(0, .06, .04), (.10, .07, .14))).both(lambda k: sph(c + A(.05 * k, .045, .16), .036), .015).add(sph(c + A(0, .045, .175), .036), .015), (lambda V, N: np.where((V[:, 2] > .165)[:, None], A(1.6, 1.4, 1.1), A(1, 1, 1))), CLOTH)) if dino else (lambda c, s, P: (S().add(ell(c + A(0, .06, .04), (.088, .066, .125))), None, CLOTH)),
             extra=[hood, tail] if dino else [bits], tr=.2, cell=.085, brow=(.07, .017, .05), blush=1., hand=.80, handtris=190, headsize=.36, tail=(0, .42, -.12), foottris=130)
    return human(name, P)


def dog():
    # same bone names, different animal: ua/fa = front legs, th/sh = hind legs, acc = floppy ears, tail = tail
    hc = A(0, .80, .40); J = dict(root=(0, 0, 0), hips=(0, .50, -.22), chest=(0, .52, .05), head=(0, .62, .24), hem=(0, .5, 0), hair=hc, hairB=hc, tail=(0, .58, -.42), pet=(0, .5, 0), acc=hc)
    for s, q in ((1, 'L'), (-1, 'R')):
        J.update({'ua' + q: (.115 * s, .46, .14), 'fa' + q: (.115 * s, .24, .14), 'ha' + q: (.115 * s, .07, .14), 'th' + q: (.12 * s, .46, -.28), 'sh' + q: (.12 * s, .24, -.28), 'ft' + q: (.12 * s, .07, -.28)})
    c = Char('dog', J); er = .082; ec = {k: hc + A(.083 * k, .075, .125) for k in (1, -1)}
    H = S().add(ell(hc + A(0, .03, -.01), (.205, .20, .19))).add(ell(hc + A(0, -.06, .19), (.115, .095, .15)), .06).add(ell(hc + A(0, -.115, .15), (.09, .06, .13)), .03); H.both(lambda k: sph(hc + A(.055 * k, -.075, .27), .062), .03).add(cap(hc + A(0, -.05, -.05), (0, .56, .16), .13, .15), .08)
    for k in (1, -1): H.cut(sph(ec[k] + A(0, 0, .01), er * .93), .03)
    tan, wh, br = hexc('#c98544'), hexc('#fff3df'), hexc('#6b3a1d')
    def col(V, N):
        q = V - hc; a = np.tile(tan, (len(V), 1)); m = ss(.05, .015, np.abs(q[:, 0]) - .035 * ss(.0, .2, q[:, 2])) * ss(-.0, .1, q[:, 2]); m = np.maximum(m, ss(.0, -.06, q[:, 1]) * ss(.08, .16, q[:, 2])); a = a * (1 - m[:, None]) + wh * m[:, None]
        p = np.exp(-ln((V - ec[1]) * A(1, 1, .5)) ** 2 / .018)[:, None].clip(0, 1); return a * (1 - p) + br * p
    c.part(H, hc - A(.28, .36, .34), hc + A(.28, .28, .42), .02, 760, PLAIN, lambda V: (BI['head'], BI['chest'], ss(.72, .55, V[:, 1]) * ss(.36, .2, V[:, 2])), col)
    n = ell(hc + A(0, -.015, .345), (.052, .040, .038)); solid(c, n, hc + A(-.08, -.08, .28), hc + A(.08, .05, .40), .013, 80, '#17131a', 'head')
    for s, q in ((1, 'L'), (-1, 'R')):
        f = chain([hc + A(.15 * s, .16, -.02), hc + A(.25 * s, .13, -.0), hc + A(.29 * s, -.03, .02), hc + A(.27 * s, -.14, .03)], [.05, .062, .075, .04], .03); f = flat(f, hc + A(.24 * s, 0, 0), (.75, 1, 1))
        c.part(f, hc + A(.24 * s - .19, -.3, -.2), hc + A(.24 * s + .19, .3, .2), .02, 170, PLAIN, lambda V: (BI['head'], BI['hair'], ss(.20, .27, np.abs(V[:, 0]))), lambda V, N: np.tile(br, (len(V), 1)), solid=False); J['hair'] = tuple(hc + A(0, .16, -.02))
        e = ec[s]; eyeball(c, e, er, 'eye' + q, seg=((12, 6), (8, 3))); J['eye' + q] = J['lid' + q] = tuple(e)
        V = []; N = []; F = []; nt = 8; rads = [1., 1.1, 1.12, 1.11, 1.1, 1.04]; phis = [-3, -4, 6, 35, 80, 130]
        for ph, rr in zip(phis, rads):
            p = math.radians(ph)
            for i in range(nt + 1): t = math.radians(4 + 172 * i / nt); d = A(-math.cos(t), math.sin(t) * math.sin(p), math.sin(t) * math.cos(p)); V.append(e + d * er * rr); N.append(d)
        for j in range(5):
            for i in range(nt): a = j * (nt + 1) + i; F += [(a, a + 1, a + nt + 2), (a, a + nt + 2, a + nt + 1)]
        c.raw(np.array(V), np.array(N), np.array(F), np.tile(A(BI['lid' + q], 0, 0, PLAIN), (len(V), 1)), np.zeros((len(V), 4)), np.concatenate([np.tile((br if s > 0 else tan) * .9, (len(V), 1)), np.zeros((len(V), 1))], 1))
        bz = front(H, [ec[s][0]], [ec[s][1] + .11])[0]; b = A(ec[s][0], ec[s][1] + .11, bz); J['brow' + q] = tuple(b); solid(c, cap(b - A(.03, .004 * s, 0), b + A(.03, -.004 * s, 0), .016), b - .07, b + .07, .011, 60, '#5a3017', 'brow' + q)
        for (x, z, ub, fb, hb) in ((.115 * s, .14, 'ua', 'fa', 'ha'), (.12 * s, -.28, 'th', 'sh', 'ft')):
            f = S().add(cap((x, .46, z), (x, .22, z), .085, .055)).add(cap((x, .22, z), (x, .07, z), .052, .05), .03).add(ell((x, .045, z + .03), (.062, .046, .085)), .03)
            c.part(f, (x - .12, -.02, z - .14), (x + .12, .58, z + .16), .02, 150, PLAIN, blend(ub + q, fb + q, .18, .30), lambda V, N: np.where((V[:, 1] < .15)[:, None], wh, tan))
    B = S().add(ell((0, .52, .06), (.18, .19, .21))).add(ell((0, .52, -.22), (.155, .165, .21)), .10)
    c.part(B, (-.25, .25, -.5), (.25, .78, .34), .025, 420, PLAIN, lambda V: (BI['chest'], BI['hips'], ss(.02, -.18, V[:, 2])), lambda V, N: np.where((V[:, 1] < .42)[:, None], wh, tan) * (1 - .55 * np.exp(-((V[:, 0]) ** 2 / .02 + (V[:, 2] + .12) ** 2 / .012 + (V[:, 1] - .7) ** 2 / .02))[:, None] * A(.5, .6, .65)))
    f = chain([(0, .58, -.40), (0, .70, -.52), (0, .84, -.56), (0, .94, -.52)], [.05, .052, .045, .012], .03); c.part(f, (-.1, .5, -.68), (.1, 1.02, -.32), .02, 130, PLAIN, BI['tail'], lambda V, N: np.where((V[:, 1] > .86)[:, None], wh, tan))
    f = tor((0, .625, .205), .145, .024, (-52, 0, 0)); solid(c, f, (-.24, .4, .0), (.24, .82, .42), .018, 170, '#d8232a', 'chest')
    t = ell(hc + A(0, -.165, .22), (.045, .02, .09), (22, 0, 0)); solid(c, t, hc + A(-.08, -.27, .1), hc + A(.08, -.08, .36), .014, 90, '#ec5f74', 'mB'); J['mB'] = tuple(hc + A(0, -.13, .12)); J['mT'] = J['mL'] = J['mR'] = J['mB']
    c.x.update(mz=[0, 0, 0, 0], my=0, mr=.05, er=er, H=1.1, kind='dog', robe=0., hc=[float(v) for v in hc], hs=.25, skin='#c98544', hair='#6b3a1d'); return c


CAST = dict(dad=dad, mum=mum, grandpa=grandpa, grandma=grandma, burly=burly, teen=teen, kid=lambda: onesie('kid', True), girl=lambda: onesie('girl', False), dog=dog)
names = [n for n in CAST if not ONLY or n in ONLY]
out = os.path.join(ROOT, 'assets', 'residents.glb' if not ONLY else 'residents-test.glb'); tmp = out + '.tmp'
write_glb(tmp, [CAST[n]() for n in names]); os.replace(tmp, out)

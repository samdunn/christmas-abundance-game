# RETIRED 2026-12-24: the Santa in the game is Classic-Santa-r01 (see santa_export.py). Running this overwrites assets/santa.glb with the old one.
# Sculpts, paints and skins Santa entirely in code -> assets/santa.glb   (Blender space: x right, y FORWARD, z up; exported Y-up facing -Z)
#   blender.exe -b --factory-startup -P tools/blender/santa.py [-- --q 0.6 --out assets/santa.glb]
# Target: Sam's model sheets. Measured off the front view: 1 px = .0029, soles at -.88, belt at .09, cap at 1.31.
import sys, os, json, struct, time, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from santa_sdf import *
ARG = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
opt = lambda k, d: ARG[ARG.index('--' + k) + 1] if '--' + k in ARG else d
Q = float(opt('q', 1)); ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')); OUT = os.path.join(ROOT, opt('out', 'assets/santa.glb'))
T0 = time.time(); R_ = np.random.default_rng(12)

# ------------------------------------------------------------------ skeleton (identity rest rotations)
S = V(.405, -.02, .605); UA, FA = .34, .33; E = S + V(UA, 0, 0); W = E + V(FA, 0, 0)
HAT = np.array([(0, -.02, 1.18), (0, -.165, 1.235), (0, -.30, 1.200), (0, -.405, 1.115), (0, -.48, 1.015), (0, -.535, .915)], F)
HATR = [.180, .155, .122, .092, .066, .046]
FING = [(.052, .108, .0295), (.018, .120, .0305), (-.017, .112, .0295), (-.050, .090, .0270)]   # y, length, radius
BONES = {}
def bone(n, p, pos): BONES[n] = (p, np.asarray(pos, F))
bone('hips', None, (0, 0, 0)); bone('spine', 'hips', (0, 0, .12)); bone('belly', 'spine', (0, .10, .20)); bone('chest', 'spine', (0, -.02, .36)); bone('head', 'chest', (0, .0, .80))
bone('jaw', 'head', (0, .06, .895)); bone('glasses', 'head', (0, .24, 1.005)); bone('hair', 'head', (0, -.12, 1.0))
for s, n in ((-1, 'L'), (1, 'R')):
    bone('brow' + n, 'head', (s * .078, .25, 1.065)); bone('must' + n, 'head', (s * .02, .30, .915))
    bone('armU' + n, 'chest', S * V(s, 1, 1)); bone('armF' + n, 'armU' + n, E * V(s, 1, 1)); bone('hand' + n, 'armF' + n, W * V(s, 1, 1))
    for i, (y, l, r) in enumerate(FING):
        bone(f'f{i}a{n}', 'hand' + n, (W + V(.135, y, 0)) * V(s, 1, 1)); bone(f'f{i}b{n}', f'f{i}a{n}', (W + V(.135 + l * .5, y * 1.08, 0)) * V(s, 1, 1))
    bone('ta' + n, 'hand' + n, (W + V(.045, .055, -.006)) * V(s, 1, 1)); bone('tb' + n, 'ta' + n, (W + V(.092, .112, -.012)) * V(s, 1, 1))
    bone('thigh' + n, 'hips', (s * .17, .0, -.12)); bone('shin' + n, 'thigh' + n, (s * .23, .03, -.40)); bone('tail' + n, 'hips', (s * .16, -.24, .04))
for i in range(1, 5): bone(f'hat{i}', 'head' if i == 1 else f'hat{i-1}', HAT[i])
bone('pom', 'hat4', HAT[5]); PR = W + V(.150, .010, -.215); PL = PR * V(-1, 1, 1); bone('propR', 'handR', PR); bone('propL', 'handL', PL)   # what he is about to throw
BU = [-.92, -.46, 0, .46, .92]

# ------------------------------------------------------------------ fields
def wave(x, k=.07): return np.sqrt(np.sin(x) ** 2 + k) ** .8   # rounded folds: heavy cloth has no sharp creases
# the coat: height, half width, front, back. A squared barrel, cinched at the belt
BT = np.array([(-.40, .480, .455, -.340), (-.27, .462, .450, -.322), (-.10, .428, .440, -.282), (.02, .408, .432, -.258), (.09, .400, .432, -.250), (.20, .410, .452, -.265), (.33, .424, .458, -.285), (.46, .432, .425, -.300), (.58, .430, .350, -.300), (.68, .385, .262, -.268), (.76, .290, .185, -.205), (.84, .180, .125, -.140), (.94, .120, .100, -.105)], F)
BF = catmull(BT, 97)
def torso(z): return [np.interp(z, BF[:, 0], BF[:, k]).astype(F) for k in (1, 2, 3)]
def shell_d(P, p=2.45):   # signed distance to the coat's skin, no folds
    rx, f, b = torso(P[:, 2]); ry = (f - b) / 2; y0 = (f + b) / 2; return ((np.abs(P[:, 0] / rx) ** p + np.abs((P[:, 1] - y0) / ry) ** p) ** (1 / p) - 1) * np.minimum(rx, ry) * .92
def body_raw(P): return shell_d(P)
def body(P):
    d = shell_d(P); z = P[:, 2]; th = np.arctan2(P[:, 0], P[:, 1] - .08)
    d = d + .014 * np.exp(-((z - .09) / .085) ** 2)
    d = d - .016 * ss(.05, -.30, z) * (wave(th * 4.5 + 1.2 * np.sin(th * 2 + 1) + 1.6 * noise(P * V(2, 2, .8), 4), .12) - .62)          # skirt
    d = d - .010 * ss(.13, .20, z) * (1 - ss(.24, .42, z)) * (wave(th * 7 + 2 * noise(P * V(3, 3, 1.2), 8), .15) - .6)                     # gathered over the belt
    ax = np.abs(P[:, 0]); d = d - .012 * np.exp(-((ax - .30 - .25 * (z - .5)) / .10) ** 2) * ss(.30, .48, z) * (1 - ss(.60, .72, z)) * (wave((z * 1.0 + ax * .9) / .115 * math.pi + 1.2 * noise(P * 4, 3), .15) - .6)   # pulled from the armpit
    d = smax(d, -.335 - z, .02); return d - .0025 * (fbm(P * 14, 2, 2) - .5)
def sleeve_raw(P):   # arm along +x, local to S
    d = smin(sphere(P, (-.03, 0, -.005), .172), cone(P, (.02, 0, 0), (UA * .6, 0, -.004), .168, .160), .06); d = smin(d, cone(P, (UA * .6, 0, -.004), (UA, 0, 0), .160, .150), .05); return smin(d, cone(P, (UA, 0, 0), (UA + FA - .02, 0, 0), .150, .136), .05)
def sleeve(P):
    x, y, z = P[:, 0], P[:, 1], P[:, 2]; d = sleeve_raw(P); a = np.arctan2(z, y)
    ph = x / .105 + .8 * np.sin(a + .6) + .4 * np.sin(2 * a + 1) + 1.6 * noise(P * 3.2, 5); e = .9 * np.exp(-((x - UA) / .10) ** 2) * (.7 + .5 * np.cos(a)) + np.exp(-((x - UA - FA + .15) / .07) ** 2) + .35 * np.exp(-((x - .12) / .08) ** 2)
    d = d - .026 * e * (wave(math.pi * ph, .12) - .55); return smax(d, x - (UA + FA - .01), .02) - .0025 * (fbm(P * 14, 2, 6) - .5)
def with_arms(P, b, s, k):
    q = P.copy(); q[:, 0] = np.abs(q[:, 0]); d = np.full(len(P), 9., F); near = q[:, 0] > .12; d[near] = s(q[near] - S); m = q[:, 0] < .80; e = np.full(len(P), 9., F); e[m] = b(P[m]); return smin(e, d, k)
def coat(P): return with_arms(P, body, sleeve, .075)
def coat_raw(P): return with_arms(P, shell_d, sleeve_raw, .075)
def boucle(P, sc=.046, amp=.0095, s=0):   # shearling: small round curls, no spikes
    q = P * F(1 / sc); q = q + .30 * np.stack([noise(q * .9, 91), noise(q * .9, 92), noise(q * .9, 93)], -1); return amp * (1 - sat(worley(q, s) / .78) ** 2) - amp * .5
def roll(s, z, b, r): return np.sqrt(s * s + np.maximum(np.abs(z) - b, 0) ** 2) - r   # a fat band: s = distance from its core surface, z along it
def hat(P):
    d = ellip(P, (0, .030, 1.150), (.196, .222, .165)); t = tube(P, HAT, HATR, .03); d = smin(d, t, .07); al = P @ nz(V(0, -.8, -.25)); e = ss(-.02, -.20, P[:, 1])
    d = d - .012 * sat(e) * (wave(al * 17 + 1.6 * noise(P * 4, 9) + 1.2 * P[:, 0] * 8, .12) - .55) - .007 * np.exp(-((P[:, 2] - 1.20) / .035) ** 2) * (wave(np.arctan2(P[:, 0], P[:, 1]) * 5, .15) - .55)
    return smax(d, 1.06 + .22 * P[:, 1] - P[:, 2] - 4 * np.maximum(-.24 - P[:, 1], 0), .01) - .0025 * (fbm(P * 18, 2, 3) - .5)
def head(P):
    P = P + V(0, 0, .036); A = np.stack([np.abs(P[:, 0]), P[:, 1], P[:, 2]], -1)
    d = ellip(P, (0, .045, 1.045), (.176, .198, .185)); d = smin(d, rbox(P, (0, .095, .915), (.145, .125, .115), .075), .06)
    d = smin(d, sphere(A, (.100, .200, .966), .064), .035); d = smin(d, ellip(P, (0, .185, .880), (.140, .112, .075)), .03); d = smin(d, cone(A, (0, .212, 1.088), (.10, .180, 1.092), .034, .03), .03)
    d = smin(d, cone(P, (0, .232, 1.07), (0, .272, .99), .024, .036), .028); d = smin(d, ellip(P, (0, .326, .970), (.066, .068, .062)), .016); d = smin(d, sphere(A, (.055, .284, .950), .031), .014)
    d = smin(d, ellip(A, (.188, .010, 1.0), (.022, .046, .062)), .015); d = smax(d, -ellip(A, (.206, .019, 1.0), (.012, .028, .040)), .012)
    d = smax(d, -cone(A, (.066, .258, .962), (.122, .200, .902), .008, .012), .02)     # smile line
    for k, dz in ((0, .012), (1, -.012)): d = smax(d, -cone(A, (.150, .150, 1.03 + dz), (.172, .108, 1.035 + dz * 3), .004, .003), .008)     # crow's feet
    d = d - .004 * np.exp(-((A[:, 2] - 1.112) / .006) ** 2) * (A[:, 1] > .1)
    return smin(d, cone(P, (0, 0, .74), (0, .03, .92), .12, .12), .04)
def glove(P):    # right hand from the wrist along +x, palm -z, thumb +y
    d = rbox(P, (.078, 0, 0), (.072, .075, .040), .036); d = smin(d, ellip(P, (.035, .035, -.016), (.05, .036, .032)), .025); d = smin(d, cone(P, (-.07, 0, 0), (.02, 0, 0), .070, .054), .03)
    fg = None
    for i, (y, l, r) in enumerate(FING):
        e = tube(P, [(.125, y * .98, .004), (.135 + l * .5, y * 1.08, .002), (.135 + l, y * 1.14, -.004)], [r * 1.02, r * 1.04, r * .92], .008); e = smin(e, sphere(P, (.137, y, .010), r * 1.02), .012)
        fg = e if fg is None else smin(fg, e, .006)
    d = smin(d, fg, .018); th = tube(P, [(.040, .050, -.008), (.092, .112, -.012), (.146, .146, -.012)], [.038, .036, .031], .01); d = smin(d, th, .022)
    for y in (-.032, .001, .034): d = d - .0026 * np.exp(-((P[:, 1] - y - (P[:, 0] - .05) * .1) / .0045) ** 2) * ss(.01, .04, P[:, 0]) * (1 - ss(.115, .135, P[:, 0])) * (P[:, 2] > 0)
    d = d - .004 * np.exp(-((P[:, 0] - .012) / .006) ** 2) * (P[:, 2] > -.02); return d - .0025 * (fbm(P * 30, 2, 7) - .5)
def leg(P):      # right leg, standing
    d = smin(cone(P, (.165, .0, -.14), (.225, .025, -.40), .178, .168), cone(P, (.225, .025, -.40), (.275, .015, -.52), .165, .140), .04); a = np.arctan2(P[:, 1], P[:, 0] - .23)
    return d - .014 * ss(-.32, -.42, P[:, 2]) * (wave(P[:, 2] * 44 + 1.2 * np.sin(a) + 2 * noise(P * 6, 3), .12) - .55)
BX = .300
def boot(P):
    d = cone(P, (BX - .008, .0, -.55), (BX - .002, .005, -.72), .128, .112); toe = ellip(P, (BX + .012, .205, -.748), (.162, .195, .112)); d = smin(d, toe, .06); d = smin(d, ellip(P, (BX, -.02, -.755), (.128, .122, .095)), .04)
    cap = np.abs(ellip(P, (BX + .012, .165, -.752), (.3, .115, .3)) * 1.) ; d = d - .004 * np.exp(-((P[:, 1] - .175 - .25 * (P[:, 2] + .75)) / .007) ** 2) * (P[:, 2] > -.80)       # toe cap seam
    d = d - .006 * np.exp(-((P[:, 2] + .640 - .10 * P[:, 1]) / .012) ** 2) * ss(.0, .05, P[:, 1])                                                                                  # strap over the instep
    return smax(d, -.800 - P[:, 2], .012)
def outline(P, gx, gy0, gy1):   # sole outline, seen from below
    y = P[:, 1]; c = (gy0 + gy1) / 2; h = (gy1 - gy0) / 2; w = gx * (.90 + .14 * ss(-.05, .2, y) - .10 * np.exp(-((y - .045) / .05) ** 2)); return ((np.abs((P[:, 0] - BX - .008) / w) ** 2.6 + np.abs((y - c) / h) ** 2.6) ** (1 / 2.6) - 1) * gx * .9
def sole(P):
    o = outline(P, .150, -.150, .352); z = P[:, 2]; d = smax(o, np.abs(z + .835) - .042, .010); tr = np.abs(((P[:, 1] * 17) % 1) - .5) - .17; notch = np.maximum(np.maximum(-tr * .05, z + .846), -(o + .030)); return smax(d, -notch, .004)
def welt(P): o = outline(P, .152, -.152, .354); return np.sqrt(np.maximum(np.abs(o + .002) - .004, 0) ** 2 + np.maximum(np.abs(P[:, 2] + .796) - .004, 0) ** 2) - .010

# ------------------------------------------------------------------ paint
def ramp(x, st):
    p = [s[0] for s in st]; c = np.stack([hexc(s[1]) for s in st]); return np.stack([np.interp(x, p, c[:, i]) for i in range(3)], -1).astype(F)
def tint(c, h, a): return mix(c, hexc(h)[None], np.asarray(a, F)[..., None])
def pbr(n, r, m=0., fz=0., fl=0.): return np.stack([np.broadcast_to(np.asarray(v, F), (n,)) for v in (r, m, fz, fl)], -1).copy()
RED = [(0, '#24030f'), (.22, '#4a0714'), (.45, '#7d0c18'), (.68, '#a5121e'), (.86, '#c01e28'), (1, '#d5343a')]
def velvet(f, P, N, R=.15, bias=0.):
    ao = occl(f, P, N, R); cv = curv(f, P, .010); up = N[:, 2] * .5 + .5; br = fbm(P * V(16, 16, 5), 3, 11); big = fbm(P * 4, 2, 12)
    v = .16 + .30 * up + .46 * ao ** 1.6 + .18 * (br - .5) + .14 * (big - .5) - .04 + bias + .20 * sat(cv * .014) - .14 * sat(-cv * .012)
    c = ramp(v, RED); c = tint(c, '#ff6a4a', .08 * sat(cv * .016) * up); c = tint(c, '#4a1550', .14 * sat(1 - ao) * (1 - up))
    return c, pbr(len(P), .96, 0, .55)
WOOL = [(0, '#5e4a4c'), (.25, '#a88c7e'), (.5, '#d9c3b0'), (.75, '#f3e5d4'), (1, '#fff8ec')]
def woolly(f, P, N, sc=.046, s=0, R=.05):
    ao = occl(f, P, N, R); up = N[:, 2] * .5 + .5; q = P * F(1 / sc); q = q + .30 * np.stack([noise(q * .9, 91), noise(q * .9, 92), noise(q * .9, 93)], -1); w = sat(worley(q, s) / .9); br = fbm(P * 34, 2, 21)
    return ramp(.24 + .24 * up + .40 * ao ** 1.2 + .20 * (.5 - w ** 1.5) + .16 * (br - .5), WOOL), pbr(len(P), .97, 0, .9)
LEA = [(0, '#120a08'), (.3, '#2a1710'), (.55, '#4a2a1a'), (.8, '#74462a'), (1, '#a86d42')]
BLK = [(0, '#07070b'), (.4, '#15141a'), (.7, '#2b2a33'), (1, '#5a5a6a')]
def leather(f, P, N, pal=LEA, R=.05, rough=.42):
    ao = occl(f, P, N, R); cv = curv(f, P, .006); up = N[:, 2] * .5 + .5; br = fbm(P * 26, 3, 31); v = .05 + .28 * up + .34 * ao + .3 * (br - .5) + .34 * sat(cv * .008) - .3 * sat(-cv * .008)
    sc = ss(.55, .72, fbm(P * V(34, 34, 12), 3, 33)) * .5 + .8 * ss(.35, 1., sat(cv * .009)) * ss(.35, .6, br); c = tint(ramp(v, pal), '#b98d62' if pal is LEA else '#8d7f78', .55 * sat(sc)); return c, pbr(len(P), rough + .12 + .25 * (br - .5) + .2 * sat(sc), 0, .1)
BRASS = [(0, '#4a2608'), (.3, '#8a5312'), (.6, '#d79a2c'), (.85, '#ffd266'), (1, '#fff0b0')]

# ------------------------------------------------------------------ parts, skinning
PARTS = {'velvet': [], 'fur': [], 'skin': [], 'gear': [], 'wool': []}; NAMES = list(BONES); IX = {n: i for i, n in enumerate(NAMES)}
def wts(n, *pairs):  # pairs of (bone, weight array)
    I = np.zeros((n, 4), np.int32); Wt = np.zeros((n, 4), F); M = np.stack([np.broadcast_to(np.asarray(w, F), (n,)) for _, w in pairs], -1); idx = np.array([IX[b] for b, _ in pairs])
    k = min(4, len(pairs)); o = np.argsort(-M, -1)[:, :k]; Wt[:, :k] = np.take_along_axis(M, o, -1); I[:, :k] = idx[o]; return I, Wt / np.maximum(Wt.sum(-1, keepdims=True), 1e-6)
def add(mat, P, N, T, C, X, SK, tag='', mirror=False):
    PARTS[mat].append((np.asarray(P, F), np.asarray(N, F), T, np.asarray(C, F), X, SK[0], SK[1])); print(f'  {tag:<12}{mat:<7}{len(T):>6} tris  {time.time()-T0:5.1f}s', flush=True)
    if mirror:
        m = V(-1, 1, 1); sw = np.array([IX[n[:-1] + ('L' if n[-1] == 'R' else 'R')] if n[-1] in 'LR' and n[:-1] + ('L' if n[-1] == 'R' else 'R') in IX else IX[n] for n in NAMES])
        PARTS[mat].append((P * m, N * m, T[:, ::-1], np.asarray(C, F), X, sw[SK[0]], SK[1]))
def w_body(P):
    z = P[:, 2]; hp = 1 - ss(.02, .20, z); ch = ss(.24, .46, z); sp = np.clip(1 - hp - ch, 0, 1); be = .85 * np.exp(-((z - .22) / .12) ** 2) * ss(.02, .28, P[:, 1]); g = 1 - be
    tl = .8 * ss(.03, -.16, z) * ss(.02, -.2, P[:, 1]); sd = ss(-.1, .1, P[:, 0]); hp2 = hp * (1 - tl)
    return wts(len(P), ('hips', hp2 * g), ('spine', sp * g), ('chest', ch * g), ('belly', be), ('tailL', hp * tl * (1 - sd)), ('tailR', hp * tl * sd))
def tris(n): return max(12, int(n * Q))
BLK = [(0, '#090707'), (.4, '#1a1716'), (.7, '#322c29'), (1, '#665b54')]
VX = .0085 if Q >= .9 else .013

# --- coat, cap, trousers, boots
def w_coat(P):   # torso weights, blending into the arm chain across the shoulder
    I, Wt = w_body(P); x = np.abs(P[:, 0]); z = P[:, 2]; a = ss(.27, .46, x) * np.maximum(ss(.34, .50, z), ss(.48, .58, x)); k = ss(S[0] + UA - .08, S[0] + UA + .08, x); n = len(P); D_ = np.zeros((n, len(NAMES)), F); np.put_along_axis(D_, I, Wt * (1 - a)[:, None], 1)
    L_ = P[:, 0] < 0
    for nm, w in (('armU', a * (1 - k)), ('armF', a * k)): D_[:, IX[nm + 'L']] += w * L_; D_[:, IX[nm + 'R']] += w * ~L_
    o = np.argsort(-D_, -1)[:, :4]; w = np.take_along_axis(D_, o, -1); return o.astype(np.int32), w / w.sum(-1, keepdims=True)
P, N, T = sculpt(coat, (-1.22, -.46, -.40), (1.22, .56, 1.0), VX, tris(11000)); C, X = velvet(coat, P, N); add('velvet', P, N, T, C, X, w_coat(P), 'coat')
P, N, T = sculpt(hat, (-.26, -.74, .74), (.26, .32, 1.44), VX, tris(3000)); C, X = velvet(hat, P, N)
def hat_w(P):
    b = ['head', 'hat1', 'hat2', 'hat3', 'hat4', 'pom']; D = np.stack([((P - HAT[i]) @ nz(HAT[min(i + 1, 5)] - HAT[max(i - 1, 0)])) for i in range(6)], -1); w = []; far = ss(.02, -.10, P[:, 1])
    c = [np.ones(len(P), F)] + [ss(-.045, .045, D[:, i]) * far for i in range(1, 5)]
    for i in range(5): w.append(c[i] * (1 - c[i + 1]) if i < 4 else c[4])
    return wts(len(P), *[(b[i], w[i]) for i in range(5)])
add('velvet', P, N, T, C, X, hat_w(P), 'hat')
P, N, T = sculpt(leg, (-.04, -.22, -.60), (.46, .26, -.02), VX * 1.2, tris(800)); C, X = velvet(leg, P, N); k = ss(-.46, -.34, P[:, 2]); add('velvet', P, N, T, C, X, wts(len(P), ('shinR', 1 - k), ('thighR', k)), 'leg', True)
BOOT = [(0, '#090706'), (.4, '#1b1715'), (.7, '#362e2a'), (1, '#6e625a')]; SOLE = [(0, '#0c0807'), (.4, '#251b18'), (.7, '#41322c'), (1, '#6d574b')]; shin = lambda P: wts(len(P), ('shinR', 1))
P, N, T = sculpt(boot, (.10, -.17, -.83), (.50, .43, -.52), VX, tris(1100)); C, X = leather(boot, P, N, BOOT, rough=.40); C = tint(C, '#8f8a96', .30 * np.exp(-(ln(P - V(BX + .05, .25, -.66)) / .06) ** 2)); add('gear', P, N, T, C, X, shin(P), 'boot', True)
def outl(n, gx=.160, y0=-.148, y1=.404):
    a = np.linspace(0, 2 * math.pi, n, endpoint=False); e = 2 / 2.6; x = np.sign(np.cos(a)) * np.abs(np.cos(a)) ** e; y = (y0 + y1) / 2 + (y1 - y0) / 2 * np.sign(np.sin(a)) * np.abs(np.sin(a)) ** e
    w = gx * (.90 + .14 * ss(-.05, .2, y) - .10 * np.exp(-((y - .045) / .05) ** 2)); return np.stack([BX + .008 + w * x, y], -1)
def sole():
    n = 72; o = outl(n); c = np.array([BX + .008, .10]); lug = (np.arange(n) % 6) < 4; rings = [(.985, -.792), (1.03, -.800), (1.03, -.842), (1.0, -.846)]; P = [np.concatenate([c + (o - c) * s, np.full((n, 1), z)], 1) for s, z in rings]; P.append(np.concatenate([c + (o - c) * np.where(lug, 1.02, .95)[:, None], np.where(lug, -.880, -.860)[:, None]], 1)); P.append(np.tile([*c, -.866], (n, 1)))
    P = np.concatenate(P).astype(F); T = np.array([t for k in range(5) for i in range(n) for t in ((k * n + i, (k + 1) * n + i, k * n + (i + 1) % n), (k * n + (i + 1) % n, (k + 1) * n + i, (k + 1) * n + (i + 1) % n))]); fn = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]); N = np.zeros_like(P); [np.add.at(N, T[:, i], fn) for i in range(3)]; N = nz(N)
    if (N[2 * n:3 * n, :2] * (P[2 * n:3 * n, :2] - c)).sum() < 0: N = -N; T = T[:, ::-1]
    v = .30 + .30 * (N[:, 2] * .5 + .5) + .25 * (fbm(P * 24, 2, 44) - .5) - .30 * np.concatenate([np.zeros(4 * n), np.where(lug, 0, 1.), np.ones(n)]); return P, N, T, ramp(v, SOLE)
P, N, T, C = sole(); add('gear', P, N, T, C, pbr(len(P), .62), shin(P), 'sole', True)
o = outl(40, .163, -.151, .407); P, N, T, al, ar = sweep(np.concatenate([o, np.full((40, 1), -.794)], 1), .0095, .0085, (0, 0, 1), 6, closed=True); add('gear', P, N, T, ramp(.45 + .3 * N[:, 2] + .3 * (fbm(P * 30, 2, 45) - .5), [(0, '#2a130a'), (.5, '#5c2f19'), (1, '#96582f')]), pbr(len(P), .5), shin(P), 'welt', True)

# --- shearling
def wool_part(f, lo, hi, n, tag, w, mirror=False, s=0, at=None, sc=.046):
    P, N, T = sculpt(f, lo, hi, VX * .85, tris(n)); C, X = woolly(f, P, N, sc, s); P = P if at is None else P + at; add('wool', P, N, T, C, X, w(P), tag, mirror)
Rt = rot((1, 0, 0), 13)
def ring_s(P, c, rx, ry, R=None):   # distance to an upright elliptical tube wall, height along it
    q = P - V(*c); q = q if R is None else q @ R; return (np.sqrt((q[:, 0] / rx) ** 2 + (q[:, 1] / ry) ** 2) - 1) * min(rx, ry), q[:, 2]
def band(P): s, z = ring_s(P, (0, .040, 1.110), .186, .212, Rt); return roll(s, z, .034, .054) - boucle(P, s=1)
wool_part(band, (-.32, -.28, .96), (.32, .36, 1.28), 2600, 'hatband', lambda P: wts(len(P), ('head', 1)), s=1)
PB = HAT[5] + V(0, -.045, -.075); pom = lambda P: sphere(P, PB, .088) - boucle(P, s=3)
wool_part(pom, (-.15, PB[1] - .15, PB[2] - .15), (.15, PB[1] + .15, PB[2] + .15), 900, 'pompom', lambda P: wts(len(P), ('pom', 1)), s=3)
def collar(P): s, z = ring_s(P, (0, .000, .768), .272, .228, rot((1, 0, 0), 3)); return roll(s, z, .020, .048) - boucle(P, s=4)
wool_part(collar, (-.38, -.36, .60), (.38, .34, .94), 1100, 'collar', lambda P: wts(len(P), ('chest', 1)), s=4)
def hem(P): return roll(shell_d(P) - .008, P[:, 2] + .275, .036, .044) - boucle(P, s=6)
wool_part(hem, (-.62, -.48, -.40), (.62, .58, -.14), 2600, 'hem', w_body, s=6)
def front(P): z = P[:, 2]; s = shell_d(P); d = np.sqrt(np.maximum(np.abs(P[:, 0]) - (.054 - .014 * ss(.05, .15, z)), 0) ** 2 + (s - .002) ** 2) - .032; d = smax(d, .05 - P[:, 1], .02); d = smax(smax(d, z - .50, .02), -.31 - z, .02); return smax(d, .118 - np.abs(z - .087), .02) - boucle(P, amp=.013, s=8)
wool_part(front, (-.15, .2, -.36), (.15, .56, .54), 1300, 'front', w_body, s=8)
def cuff(P): r = np.sqrt(P[:, 1] ** 2 + P[:, 2] ** 2); return roll(r - .128, P[:, 0] - (UA + FA - .062), .072, .054) - boucle(P, s=9)
wool_part(cuff, (UA + FA - .24, -.24, -.24), (UA + FA + .12, .24, .24), 1900, 'cuff', lambda P: wts(len(P), ('armFR', 1)), True, 9, at=S)
def btrim(P): r = np.sqrt((P[:, 0] - BX + .008) ** 2 + (P[:, 1] - .008) ** 2); return roll(r - .142, P[:, 2] + .530, .036, .048) - boucle(P, s=12)
wool_part(btrim, (.02, -.25, -.65), (.52, .27, -.40), 1200, 'boottrim', shin, True, 12)

# --- gloves
P, N, T = sculpt(glove, (-.08, -.12, -.080), (.31, .21, .080), .0055 if Q >= .9 else .009, tris(2700)); C, X = leather(glove, P, N, [(0, '#0c0504'), (.3, '#1f0f0a'), (.55, '#371e14'), (.8, '#573424'), (1, '#83573f')], rough=.42)
yy = P[:, 1]; th = ss(.062, .078, yy) * (P[:, 0] < .175) * (P[:, 0] > .02); ta = sat(th * ss(.03, .075, P[:, 0] * .6 + P[:, 1] * .6)); tb = ta * ss(-.012, .012, (P - V(.092, .112, -.012)) @ nz(V(.6, .5, 0)))
fr = 1 - ta; edges = [.036, .0005, -.034]; prs = []
for i, (y, l, r) in enumerate(FING):
    hi = 1 if i == 0 else 1 - ss(-.006, .006, P[:, 1] - edges[i - 1]); lo = 1 if i == 3 else ss(-.006, .006, P[:, 1] - edges[i]); m = hi * lo * fr; a = ss(.118, .150, P[:, 0]); b = ss(-.014, .014, P[:, 0] - (.135 + l * .5)); prs += [(f'f{i}aR', m * a * (1 - b)), (f'f{i}bR', m * a * b)]
prs = [('handR', fr * (1 - ss(.118, .150, P[:, 0])) + 1e-5), ('taR', ta * (1 - tb)), ('tbR', tb)] + prs; add('gear', P + W, N, T, C, X, wts(len(P), *prs), 'glove', True)

# --- head
P, N, T = sculpt(head, (-.25, -.18, .76), (.25, .41, 1.24), .0065 if Q >= .9 else .01, tris(5200)); keep = (P[T][:, :, 2].min(1) < 1.15) & (P[T][:, :, 2].max(1) > .775); T = T[keep]
def full_head(P): return np.minimum(head(P), band(P))
ao = occl(full_head, P, N, .05); cv = curv(head, P, .007); up = N[:, 2] * .5 + .5; br = fbm(P * 22, 3, 41)
C = ramp(.10 + .30 * up + .46 * ao + .20 * (br - .5) + .25 * sat(cv * .006) - .5 * sat(-cv * .008), [(0, '#7d332c'), (.3, '#c56f56'), (.55, '#ee9f7d'), (.8, '#fbc29c'), (1, '#ffdebc')])
A = np.stack([np.abs(P[:, 0]), P[:, 1], P[:, 2]], -1); g = lambda c, r: np.exp(-(ln(A - V(*c)) / r) ** 2)
C = tint(C, '#e0503f', .60 * g((.105, .230, .935), .058)); C = tint(C, '#d8372c', .86 * g((0, .366, .932), .078)); C = tint(C, '#d9574a', .5 * g((.20, .015, .965), .055)); C = tint(C, '#8a3f3a', .35 * g((.085, .22, 1.010), .04)); C = tint(C, '#ffe9d0', .55 * g((.016, .388, .962), .015))
add('skin', P, N, T, C, pbr(len(P), .46 - .12 * g((0, .34, .935), .06), 0, .35), wts(len(P), ('head', 1)), 'head')

# --- mouth: dark gap, teeth, lips
def strip(zu, zl, hw, y0, ky, nx, nz_, col, pb, bulge=0., tag='', bone_='head', mat='skin'):
    xs = np.linspace(-hw, hw, nx); P = []; N = []; C = []
    for x in xs:
        for j in range(nz_):
            t = j / (nz_ - 1); z = mix(zl(x), zu(x), t); P.append((x, y0 - ky * x * x + bulge * math.sin(math.pi * t), z)); N.append((2 * ky * x, 1, (t - .5) * bulge * 40)); C.append(col(x, t))
    T = [t for i in range(nx - 1) for j in range(nz_ - 1) for t in ((i * nz_ + j, i * nz_ + j + 1, (i + 1) * nz_ + j), ((i + 1) * nz_ + j, i * nz_ + j + 1, (i + 1) * nz_ + j + 1))]
    P = np.array(P, F); add(mat, P, nz(np.array(N, F)), np.array(T), np.array(C, F), pbr(len(P), *pb), wts(len(P), (bone_, 1)), tag)
zu = lambda x: .862 + 1.0 * x * x; zl = lambda x: .818 + 4.2 * x * x
strip(lambda x: zu(x) + .006, lambda x: zl(x) - .012, .112, .2975, 1.9, 19, 3, lambda x, t: hexc('#3a0a10') * (.6 + .4 * t), (.5,), .0, 'mouth')
for i in range(8):   # eight clean teeth, each its own tile, so the light versions keep the gaps
    x0, x1 = -.098 + i * .0245 + .0014, -.098 + (i + 1) * .0245 - .0014; q = []; o = []
    for x in (x0, (x0 + x1) / 2, x1):
        for t in (0, 1): zt = zu(x) + .003; zb = max(zl(x) + .004, zt - .046); q.append((x, .3070 - 1.95 * x * x + .004 * (1 - abs(x - (x0 + x1) / 2) / (x1 - x0)), mix(zb, zt, t))); o.append((3.9 * x + (x - (x0 + x1) / 2) * 30, 1, .15 - .3 * (1 - t)))
    q = np.array(q, F); add('gear', q, nz(np.array(o, F)), np.array([(0, 1, 2), (2, 1, 3), (2, 3, 4), (4, 3, 5)]), np.tile(hexc('#fffaf0') * (1 - .30 * (abs(x0 + x1) / .2) ** 3), (6, 1)), pbr(6, .16), wts(6, ('head', 1)), 'tooth')
for zz, r, b in ((zu, .0060, 'head'), (zl, .0150, 'jaw')):
    xs = np.linspace(-.112, .112, 17); pth = np.stack([xs, .305 - 1.9 * xs ** 2, np.array([zz(x) for x in xs]) + (.005 if zz is zu else -.009)], -1); P, N, T, al, ar = sweep(pth, r * np.sin(np.linspace(.25, math.pi - .25, 17)) ** .6, r * 1.1, (0, 1, 0), 6)
    add('skin', P, N, T, tint(np.tile(hexc('#c4604e'), (len(P), 1)), '#f4a68c', sat(N[:, 2]) * .5), pbr(len(P), .35, 0, .2), wts(len(P), (b, 1)), 'lip')

# --- beard, moustache, hair, brows: broad carved locks, drawn over the sheet and laid on the face one over the other
HAIR = [(0, '#6a7099'), (.2, '#9a9fc0'), (.42, '#c8cade'), (.62, '#e8e7ef'), (.82, '#faf8f6'), (1, '#ffffff')]
def lock(path, w, hh, out, ph=0., shade=0., n=17, blunt=1.7, root=.55, dark=.30):   # a leaf: broad, ridged, ends in a point
    p = catmull(path, n); t = np.linspace(0, 1, n); o = nz(np.asarray(out(p) if callable(out) else np.broadcast_to(out, p.shape), F)); tan = nz(np.gradient(p, axis=0)); o = nz(o - tan * (o * tan).sum(-1, keepdims=True)); sd = np.cross(tan, o)
    tp = np.clip((t - .42) / .58, 0, 1); taper = np.maximum(1 - tp ** blunt, 0) * .97 + .03 * (1 - tp); st = .15 + .85 * np.sqrt(np.clip(t / .11, 0, 1)); W_ = st * w * (root + (1 - root) * ss(0, .32, t)) * taper; H_ = st * hh * (.55 + .45 * ss(0, .3, t)) * taper ** .8
    u = np.linspace(-1, 1, 9); r = np.maximum(1 - np.abs(u) ** 2.6, 0) ** .62; gr = .5 + .5 * np.cos(3 * math.pi * u + ph * .35 + math.pi); hgt = r * (1 - .20 * gr ** 2); K = 11
    ring = np.concatenate([p[:, None] + sd[:, None] * (u[None, :, None] * W_[:, None, None]) + o[:, None] * (hgt[None, :, None] * H_[:, None, None]), p[:, None] + sd[:, None] * (np.array([.62, -.62])[None, :, None] * W_[:, None, None]) - o[:, None] * (.45 * H_[:, None, None])], 1).astype(F)
    P = np.concatenate([ring.reshape(-1, 3), p[[0]] - o[[0]] * .2 * H_[0], p[[-1]] + tan[[-1]] * w * .10]).astype(F); T = [q for i in range(n - 1) for j in range(K) for q in ((i * K + j, (i + 1) * K + j, i * K + (j + 1) % K), (i * K + (j + 1) % K, (i + 1) * K + j, (i + 1) * K + (j + 1) % K))] + [(n * K, j, (j + 1) % K) for j in range(K)] + [(n * K + 1, (n - 1) * K + (j + 1) % K, (n - 1) * K + j) for j in range(K)]; T = np.array(T)
    fn = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]); N = np.zeros_like(P); [np.add.at(N, T[:, i], fn) for i in range(3)]; N = nz(N); mid = np.arange(n) * K + 4
    if (N[mid] * o).sum() < 0: N = -N; T = T[:, ::-1]
    tv = np.concatenate([np.repeat(t, K), [0, 1]]); uv = np.concatenate([np.tile(np.concatenate([u, [1, -1]]), n), [0, 0]]); gv = np.concatenate([np.tile(np.concatenate([gr, [.5, .5]]), n), [0, 0]]); under = np.concatenate([np.tile(np.concatenate([np.zeros(9), [1, 1]]), n), [1, 0]])
    v = .70 + .20 * (N[:, 2]) - .20 * gv ** 2 * (1 - .6 * tv) - .26 * np.abs(uv) ** 5 - dark * (1 - ss(0, .30, tv)) + .06 * ss(.6, 1, tv) - .40 * under + .07 * (fbm(P * 26, 2, int(abs(ph) * 7) + 3) - .5) - shade; return P, N, T, v.astype(F), tv.astype(F)
def pile(L, tag, w_fn, fl=(0, .4), mirror=False):
    o = 0; A_ = [[], [], [], [], []]
    for l in L:
        for x, y in zip(A_, (l[0], l[1], l[2] + o, l[3], l[4])): x.append(y)
        o += len(l[0])
    P, N, T, v, t = [np.concatenate(x) for x in A_]; add('fur', P, N, T, ramp(v, HAIR), pbr(len(P), .70, 0, .8, mix(fl[0], fl[1], t ** 1.6)), w_fn(P, t), tag, mirror)
fx = lambda c: (568 - c) * .000725; fz_ = lambda c: 1.353 - c * .000725   # the sheet's front view, four times enlarged
YZ = np.array([(.30, .485), (.36, .515), (.425, .557), (.54, .586), (.60, .579), (.71, .528), (.795, .425), (.835, .325), (.88, .270), (.97, .245)], F); yc = lambda z: np.interp(z, YZ[:, 0], YZ[:, 1])
def b_y(x, z): return yc(z) - 2.55 * np.asarray(x) ** 2
def b_out(p): e = .01; return np.stack([-(b_y(p[:, 0] + e, p[:, 2]) - b_y(p[:, 0] - e, p[:, 2])) / (2 * e), np.ones(len(p)), -(b_y(p[:, 0], p[:, 2] + e) - b_y(p[:, 0], p[:, 2] - e)) / (2 * e)], -1)
def push(p, clear):
    p = np.asarray(p, F).copy()
    for _ in range(6): d = coat_raw(p) - clear; g_ = grad(coat_raw, p, .01); g_[:, 2] *= .25; p = p + nz(g_) * np.clip(-d, 0, None)[:, None]
    return p.astype(F)
def b_lock(pts, w, rank, ph, flip=False, hk=.62, curl=0., **k):
    q = catmull([(x, 0, y) for x, y in pts], 17); x = fx(q[:, 0]); z = fz_(q[:, 2]); x = -x + .003 if flip else x; w = w * .000725; p = np.stack([x, b_y(x, z) - .030 + rank * .0095, z], -1); p = push(p, .012 + rank * .0095); t = np.linspace(0, 1, 17); p[:, 1] += .035 * curl * np.clip((t - .75) / .25, 0, 1); return lock(p, w, w * hk, b_out, ph, **k)
BRT = lambda u: .800 + .15 * np.abs(u) ** 2; BTP = lambda u: .345 + .10 * np.abs(u) + .335 * np.abs(u) ** 3
def beard_w(P, t=None):
    n = len(P); u = np.clip(P[:, 0] / .39, -1, 1); t = np.clip((BRT(u) - P[:, 2]) / (BRT(u) - BTP(u)), 0, 1); f = np.clip((u + .92) / .46, 0, 3.999); i = f.astype(int); fr_ = ss(0, 1, f - i); b0 = 1 - ss(.02, .18, t); b1 = ss(.02, .18, t) * (1 - ss(.30, .48, t)); b2 = ss(.30, .48, t) * (1 - ss(.62, .80, t)); b3 = ss(.62, .80, t); prs = [('jaw', b0)]
    for c in range(5):
        wc = np.where(i == c, 1 - fr_, 0) + np.where(i + 1 == c, fr_, 0); prs += [(f'beard{c}{k}', wc * b) for k, b in enumerate((b1, b2, b3))]
    return wts(n, *prs)
for c, u in enumerate(BU):
    for k, t in enumerate((.10, .39, .71, 1.)): z = mix(BRT(u), BTP(u), t); x = .39 * u * (.72 + .28 * t); bone(f'beard{c}{k}', 'jaw' if k == 0 else f'beard{c}{k-1}', (x, float(b_y(x, z)) - .02, z))
NAMES[:] = list(BONES); IX.update({n: i for i, n in enumerate(NAMES)})
def b_mass(P): d = P[:, 1] - (b_y(P[:, 0], P[:, 2]) - .032); ax = np.abs(P[:, 0]); zb = .47 + 1.05 * ax ** 1.7; e = np.maximum(zb - P[:, 2], P[:, 2] - (.80 + .30 * ax)); return smax(smax(smax(d * .55, e, .03), ax - .255, .03), .02 - P[:, 1], .02)
P, N, T = sculpt(b_mass, (-.40, -.02, .40), (.40, .64, 1.02), .012, tris(900)); add('fur', P, N, T, ramp(.42 + .2 * N[:, 2] + .1 * N[:, 1], HAIR), pbr(len(P), .75, 0, .6, 0), beard_w(P), 'beard mass')
SIDE = [([(300, 640), (180, 660), (95, 715), (30, 787)], 40, 0), ([(330, 655), (190, 715), (105, 790), (58, 838)], 44, .6), ([(350, 680), (185, 775), (88, 880), (100, 1000)], 58, 1.2), ([(395, 700), (225, 810), (125, 950), (135, 1060), (192, 1130)], 62, 2.0), ([(440, 712), (300, 850), (212, 1000), (245, 1150), (320, 1243)], 64, 2.8)]
BL = [b_lock(p, w, r, i * 1.3) for i, (p, w, r) in enumerate(SIDE)] + [b_lock([(568 * 2 - x + 6 * math.sin(i * 2 + y * .01), y - 14 * (i % 2) - (60 if i > 3 and y > 900 else 0)) for x, y in p], w, r, i * 1.7 + 3) for i, (p, w, r) in enumerate(SIDE)]
BL += [b_lock(p, w, r, ph, curl=cu) for p, w, r, ph, cu in [
    ([(675, 750), (770, 830), (815, 965), (760, 1085), (650, 1170), (618, 1288)], 66, 3.4, 4.1, 0), ([(478, 757), (395, 860), (358, 1010), (385, 1150), (450, 1290)], 62, 3.6, 5.2, 0),
    ([(640, 770), (715, 870), (712, 1000), (630, 1130), (585, 1250), (530, 1360)], 66, 4.2, 6.3, 0), ([(520, 770), (450, 880), (425, 1040), (470, 1190), (505, 1290), (480, 1370)], 64, 4.4, 7.4, 0),
    ([(575, 767), (580, 880), (560, 1040), (555, 1190), (545, 1310), (478, 1392), (405, 1380), (386, 1308)], 70, 5.2, 8.0, .3)]]
pile(BL, 'beard', beard_w, (0, .35))
def m_lock(pts, w, off, ph, y0=.352, k2=2.35, hk=.75, **k):
    q = catmull([(x, 0, y) for x, y in pts], 15); x = fx(q[:, 0]); p = np.stack([x, y0 + off - k2 * x ** 2, fz_(q[:, 2])], -1); return lock(p, w * .000725, w * .000725 * hk, lambda p: np.stack([2 * k2 * p[:, 0], np.ones(len(p)), np.full(len(p), .15)], -1), ph, n=15, root=.45, **k)
ML = [m_lock([(556, 648), (478, 664), (380, 682), (268, 658), (205, 606)], 31, -.004, 1, dark=.22), m_lock([(520, 606), (430, 600), (330, 612), (240, 602), (196, 556)], 28, -.012, 2, dark=.22), m_lock([(568, 630), (478, 630), (375, 648), (258, 640), (188, 597), (168, 540)], 38, .008, 3, dark=.10)]
pile(ML, 'moustache', lambda P, t: wts(len(P), ('head', 1 - ss(.0, .5, np.abs(P[:, 0]) / .2)), ('mustR', ss(.0, .5, np.abs(P[:, 0]) / .2))), (0, .15), True)
def brow(pts, w, ph, lift=0.): q = catmull([(x, 0, y) for x, y in pts], 13); x = fx(q[:, 0]); p = np.stack([x, .322 + lift - 4.0 * x ** 2, fz_(q[:, 2])], -1); return lock(p, w * .000725, w * .000725 * .80, lambda p: np.stack([8 * p[:, 0], np.ones(len(p)), np.full(len(p), .25)], -1), ph, n=13, root=.80, blunt=2.6, dark=.05)
pile([brow([(352, 432), (368, 392), (420, 380), (490, 412), (520, 428), (546, 410)], 31, 1.)], 'browR', lambda P, t: wts(len(P), ('browR', 1)), (0, 0)); pile([brow([(785, 392), (786, 345), (735, 318), (670, 352), (608, 408)], 33, 2., .012)], 'browL', lambda P, t: wts(len(P), ('browL', 1)), (0, 0))
HL = []; bx = lambda c: (c - 615) * .000725
for s in (-1, 1):
    for i, (pts, w, r) in enumerate([([(690, 440), (675, 600), (715, 715), (775, 752)], 44, 0), ([(740, 440), (725, 610), (775, 715), (856, 706)], 46, .010), ([(790, 440), (775, 600), (835, 690), (912, 690)], 42, .003), ([(830, 440), (850, 570), (930, 648), (1012, 612)], 46, .014), ([(860, 440), (885, 545), (965, 590), (1037, 528)], 42, .024)]):
        q = catmull([(x, 0, y + (10 * math.sin(i * 3 + 2) if s < 0 else 0)) for x, y in pts], 15); x = bx(q[:, 0]); t = np.linspace(0, 1, 15); y = -(.198 * np.sqrt(np.maximum(1 - (x / .262) ** 2, 0)) + .018 + r + .105 * t ** 1.6); w_ = w * .000725; HL.append(lock(np.stack([s * x, y, fz_(q[:, 2])], -1), w_, w_ * .62, lambda p: np.stack([p[:, 0] * 1.2, p[:, 1] - .03, np.full(len(p), .06)], -1), i * 1.9 + s, n=15, shade=.05))
    for i, (p, w) in enumerate([([(.165, .125, 1.035), (.212, .080, .992), (.250, .040, 1.000), (.268, .005, 1.050)], .024), ([(.172, .120, 1.020), (.196, .085, .985), (.200, .070, .950), (.196, .085, .915)], .024), ([(.172, .010, 1.02), (.205, -.074, .957), (.225, -.160, .918), (.245, -.240, .950)], .036), ([(.172, -.010, .965), (.200, -.088, .897), (.205, -.180, .848), (.205, -.268, .884)], .040), ([(.165, -.040, .915), (.180, -.115, .838), (.165, -.185, .802), (.150, -.245, .832)], .036)]): HL.append(lock(np.array(p, F) * V(s, 1, 1), w, w * .7, lambda p: np.stack([np.full(len(p), float(s)), p[:, 1] * .8, np.full(len(p), .1)], -1), i + 5 * s, n=11))
def h_mass(P): return smax(smax(ellip(P, (0, .000, .960), (.196, .192, .150)), P[:, 1] + .02 - .0 * P[:, 2], .05), P[:, 2] - 1.08, .02)
P, N, T = sculpt(h_mass, (-.24, -.24, .78), (.24, .02, 1.12), .012, tris(420)); add('fur', P, N, T, ramp(.36 + .2 * N[:, 2], HAIR), pbr(len(P), .75, 0, .6, 0), wts(len(P), ('head', 1)), 'hair mass')
pile(HL, 'hair', lambda P, t: wts(len(P), ('head', 1 - ss(.25, .85, t)), ('hair', ss(.25, .85, t))), (0, .35))

# --- aviators
OUTL = np.array([(.017, .010), (.024, .038), (.065, .050), (.118, .045), (.148, .020), (.144, -.022), (.112, -.054), (.074, -.058), (.036, -.034)], F) * V(1.17, 1.12)
loop = catmull(OUTL, 30, True); GC = V(.097, -.002); gy = lambda x: .300 - 1.30 * x * x; GZ = .984
for s in (-1, 1):
    P = [V(s * GC[0], gy(GC[0]) + .013, GZ + GC[1])]; rg = [.35, .62, .84, 1.]
    for r in rg:
        for q in loop: x, z = GC + (q - GC) * r; P.append(V(s * x, gy(x) + .013 * (1 - r * r) , GZ + z))
    P = np.array(P, F); n = 30; T = [(0, 1 + j, 1 + (j + 1) % n) for j in range(n)]
    for k in range(3):
        for j in range(n): a, b = 1 + k * n + j, 1 + k * n + (j + 1) % n; T += [(a, a + n, b), (b, a + n, b + n)]
    T = np.array(T); fn = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]); T = np.where((fn[:, 1] < 0)[:, None], T[:, ::-1], T); q = np.stack([P[:, 0] * s - GC[0], P[:, 2] - GZ - GC[1]], -1)
    N = nz(np.stack([s * (2.6 * P[:, 0] * s + q[:, 0] * 5.), np.ones(len(P)), q[:, 1] * 6.], -1)); t = sat((P[:, 2] - GZ + .064) / .118)
    add('gear', P, N, T, ramp(t, [(0, '#ff9c1a'), (.30, '#e0730f'), (.60, '#6e2a07'), (1, '#25100a')]), pbr(len(P), .10, .30, 0), wts(len(P), ('glasses', 1)), 'lens')
    pth = np.stack([s * loop[:, 0], gy(loop[:, 0]) + .002, GZ + loop[:, 1]], -1); P, N, T, al, ar = sweep(pth, .0065, .0075, (0, 1, 0), 6, closed=True); add('gear', P, N, T, ramp(.55 + .4 * N[:, 2], BRASS), pbr(len(P), .24, .78), wts(len(P), ('glasses', 1)), 'frame')
    P, N, T, al, ar = sweep(catmull([(s * .170, gy(.170), GZ + .026), (s * .192, .19, GZ + .024), (s * .198, .08, GZ + .012), (s * .196, .0, GZ - .008)], 9), .0055, .0055, (0, 0, 1), 5); add('gear', P, N, T, ramp(.55 + .4 * N[:, 2], BRASS), pbr(len(P), .24, .78), wts(len(P), ('glasses', 1)), 'temple')
for z, x in ((.044, .040), (.016, .022)):
    P, N, T, al, ar = sweep(catmull([(-x, gy(x), GZ + z), (0, gy(0) + .012, GZ + z + .006), (x, gy(x), GZ + z)], 7), .0052, .0052, (0, 0, 1), 5); add('gear', P, N, T, ramp(.6 + .35 * N[:, 2], BRASS), pbr(len(P), .24, .78), wts(len(P), ('glasses', 1)), 'bridge')

# --- belt, bandolier (rays from an axis onto the coat)
def cast(c, d, f=coat_raw, r0=.80):
    r = np.full(len(d), r0, F)
    for _ in range(46): r = r - np.clip(f(np.asarray(c + d * r[:, None], F)), -.02, .05) * .9
    return c + d * r[:, None]
def band_loop(c, e1, e2, n, hw, thick, lift, prof_=((-1, 0), (-.94, 1), (-.80, .74), (0, .82), (.80, .74), (.94, 1), (1, 0))):
    a = np.linspace(0, 2 * math.pi, n, endpoint=False); d = np.cos(a)[:, None] * e1 + np.sin(a)[:, None] * e2; ax = nz(np.cross(e1, e2)); m = cast(c, d.astype(F)); P = []; k = len(prof_); wl = (lambda q: lift) if not callable(lift) else lift
    for (s, h) in prof_: q = cast(c + ax * hw * s, d.astype(F)); g_ = grad(coat_raw, q, .03); P.append(q + g_ * (np.broadcast_to(wl(q), (len(q),)) + thick * h)[:, None])
    P = np.stack(P, 1); T = [t for i in range(n) for j in range(k - 1) for t in ((i * k + j, ((i + 1) % n) * k + j, i * k + j + 1), (i * k + j + 1, ((i + 1) % n) * k + j, ((i + 1) % n) * k + j + 1))]; P = P.reshape(-1, 3); T = np.array(T)
    fn = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]); N = np.zeros_like(P); [np.add.at(N, T[:, i], fn) for i in range(3)]; N = nz(N); out = nz(P - c)
    if (N * out).sum() < 0: N = -N; T = T[:, ::-1]
    return P.astype(F), N.astype(F), T, np.tile(np.array([p[0] for p in prof_], F), n), m, nz(grad(coat_raw, m, .02)), ax
P, N, T, s_, m, g_, ax = band_loop(V(0, .09, .092), V(1, 0, 0), V(0, 1, 0), 56, .074, .016, .004); C = ramp(.42 + .30 * (N[:, 2] * .5 + .5) + .22 * (np.abs(s_) > .85) + .22 * (fbm(P * 22, 2, 51) - .5), BLK); add('gear', P, N, T, C, pbr(len(P), .34, 0, .1), w_body(P), 'belt')
STRAP = [(0, '#160906'), (.3, '#30170d'), (.55, '#512b1a'), (.8, '#74462f'), (1, '#a27050')]
def onto(q, k=8):
    q = np.asarray(q, F).copy()
    for _ in range(k): q = q - nz(grad(coat_raw, q, .02)) * coat_raw(q)[:, None]
    return q.astype(F)
def band_path(ctrl, n, hw, thick, lift, prof_):   # a strap along a drawn line, pressed onto the coat
    m = onto(catmull(ctrl, n, True)); 
    for _ in range(3): m = onto((np.roll(m, 1, 0) + 2 * m + np.roll(m, -1, 0)) / 4)
    g_ = nz(grad(coat_raw, m, .03)); ax = np.cross(nz(np.roll(m, -1, 0) - np.roll(m, 1, 0)), g_); P = []; k = len(prof_)
    for s, h in prof_: q = onto(m + ax * hw * s); P.append(q + nz(grad(coat_raw, q, .03)) * (lift(q) + thick * h)[:, None])
    P = np.stack(P, 1).reshape(-1, 3); T = np.array([t for i in range(n) for j in range(k - 1) for t in ((i * k + j, ((i + 1) % n) * k + j, i * k + j + 1), (i * k + j + 1, ((i + 1) % n) * k + j, ((i + 1) % n) * k + j + 1))]); fn = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]); N = np.zeros_like(P); [np.add.at(N, T[:, i], fn) for i in range(3)]; N = nz(N)
    if (N * np.repeat(g_, k, 0)).sum() < 0: N = -N; T = T[:, ::-1]
    return P.astype(F), N.astype(F), T, np.tile(np.array([p[0] for p in prof_], F), n), m
SC = [(-.275, .00, .80), (-.318, .17, .69), (-.330, .33, .535), (-.226, .41, .4395), (-.112, .45, .354), (.02, .45, .258), (.20, .42, .118), (.36, .28, .00), (.42, .06, -.02), (.40, -.10, .07), (.30, -.25, .19), (.10, -.28, .39), (-.10, -.28, .57), (-.215, -.22, .71)]
slift = lambda q: .013 + .022 * np.exp(-((q[:, 2] - .07) / .10) ** 2) * np.where(q[:, 1] > .02, 1, -1.9)
P, N, T, s_, sm = band_path(SC, 84, .050, .012, slift, ((-1, 0), (-.94, 1), (-.80, .74), (0, .82), (.80, .74), (.94, 1), (1, 0))); C = ramp(.36 + .26 * (N[:, 2] * .5 + .5) + .20 * (np.abs(s_) > .85) + .28 * (fbm(P * 20, 2, 52) - .5), STRAP); add('gear', P, N, T, C, pbr(len(P), .5, 0, .1), w_coat(P), 'strap')
L = []; up0 = V(0, 0, 1)
def flush(L, tag, mat):
    o = 0; A_ = [[], [], [], [], [], [], []]
    for P, N, T, C, X, (I, Wt) in L:
        for a, b in zip(A_, (P, N, T + o, C, X, I, Wt)): a.append(b)
        o += len(P)
    A_ = [np.concatenate(a) for a in A_]; add(mat, A_[0], A_[1], A_[2], A_[3], A_[4], (A_[5], A_[6]), tag)
for x, z in ((-.330, .532), (-.226, .4395), (-.112, .354)):   # three candy canes, in loops with a brass stud
    e1 = nz(V(.115, 0, -.088)); c = cast(V(x, .0, z), V(0, 1, 0)[None])[0].astype(F); g1 = grad(coat_raw, c[None], .02)[0]; c = c + g1 * .046; up_ = nz(up0 - g1 * (up0 @ g1)); sd = np.cross(up_, g1); sd = sd if sd[0] < 0 else -sd; r = .0165; H = .032
    pth = np.concatenate([np.stack([c + up_ * z_ for z_ in np.linspace(-.118, .078, 13)]), np.stack([c + up_ * (.078 + H * math.sin(t)) + sd * H * (1 - math.cos(t)) for t in np.linspace(.35, math.pi * 1.10, 9)])]); P, N, T, al, ar = sweep(pth, r, r, g1, 8); ang = np.arctan2(ar[:, 1], ar[:, 0]) / (2 * math.pi); st = ((al * 7.0 + ang) % 1) < .5
    C = np.where(st[:, None], hexc('#d81a26'), hexc('#fff6ec')) * (.74 + .26 * sat((N @ g1) * .6 + .5))[:, None]; w0 = w_body(c[None]); rep = lambda P: (np.repeat(w0[0], len(P), 0), np.repeat(w0[1], len(P), 0)); L.append((P, N, T, C, pbr(len(P), .22, 0, .1), rep(P)))
    e_ = nz(e1 - g1 * (e1 @ g1)); P, N, T, al, ar = sweep(np.stack([c + e_ * t for t in np.linspace(-.044, .044, 7)]) + g1 * np.array([-.030, -.012, .014, .020, .014, -.012, -.030])[:, None], .026, .006, g1, 4, power=4); L.append((P, N, T, ramp(.58 + .3 * (N @ g1), STRAP), pbr(len(P), .5, 0, .1), rep(P)))
    b_ = c + e_ * .047 - g1 * .022; P, N, T, al, ar = sweep(np.stack([b_, b_ + g1 * .010, b_ + g1 * .016]), [.0115, .0105, .003], [.0115, .0105, .003], up_, 7); L.append((P, N, T, ramp(.6 + .3 * N[:, 2], BRASS), pbr(len(P), .25, 1., 0), rep(P)))
flush(L, 'canes', 'gear')
yb = cast(V(0, .09, .085), V(0, 1, 0)[None])[0, 1] + .050; BC = V(0, yb, .085); bk = lambda x, z, o: V(x, o - .95 * x * x, z) + BC; WB = w_body(np.array([[0, .43, .085]], F)); w_b = lambda P: (np.repeat(WB[0], len(P), 0), np.repeat(WB[1], len(P), 0))
a = np.linspace(0, 2 * math.pi, 40, endpoint=False); P = [bk(0, 0, .010)] + [bk(.162 * s * math.sin(t), .122 * s * math.cos(t), .010 + d) for s, d in ((.5, 0), (.92, 0), (1.05, -.02)) for t in a]; P = np.array(P, F); T = [(0, 1 + j, 1 + (j + 1) % 40) for j in range(40)] + [t for k in range(2) for j in range(40) for t in ((1 + k * 40 + j, 41 + k * 40 + j, 1 + k * 40 + (j + 1) % 40), (1 + k * 40 + (j + 1) % 40, 41 + k * 40 + j, 41 + k * 40 + (j + 1) % 40))]; T = np.array(T); fn = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]); T = np.where((fn[:, 1] < 0)[:, None], T[:, ::-1], T); N = nz(np.stack([1.9 * P[:, 0], np.ones(len(P)), np.zeros(len(P))], -1).astype(F))
rr = np.sqrt((P[:, 0] / .162) ** 2 + ((P[:, 2] - .085) / .122) ** 2); add('gear', P, N, T, ramp(.55 + .25 * (P[:, 2] - .085) / .122 - .35 * ss(.6, 1, rr) + .2 * (fbm(P * 40, 2, 62) - .5), [(0, '#160a05'), (.5, '#3e2010'), (1, '#74441f')]), pbr(len(P), .5, .2, 0), w_b(P), 'plate')
GOLD = lambda P, N: ramp(.34 + .40 * (N[:, 2] * .5 + .5) + .22 * N[:, 1].clip(0) + .16 * (fbm(P * 40, 2, 61) - .5), BRASS)
P, N, T, al, ar = sweep(np.stack([bk(.160 * math.sin(t), .121 * math.cos(t), .014) for t in a]), .0165, .0165, (0, 1, 0), 8, closed=True); add('gear', P, N, T, GOLD(P, N), pbr(len(P), .28, .78, 0), w_b(P), 'rim')
L = []; arm_ = lambda p0, p1, w: sweep(np.stack([bk(*(np.array(p0) + (np.array(p1) - np.array(p0)) * t), .015) for t in (0, .5, 1)]), w, .011, (0, 1, 0), 6, power=3.)
for i in range(6):
    t = i * math.pi / 3; u = np.array([math.sin(t), math.cos(t)]); s = np.array([u[1], -u[0]]); r1 = .098 if i % 3 == 0 else .108
    for p0, p1, w in ((u * .004, u * r1, .0100), (u * .052, u * .082 + s * .034, .0080), (u * .052, u * .082 - s * .034, .0080)): P, N, T, al, ar = arm_(p0, p1, w); L.append((P, N, T, GOLD(P, N), pbr(len(P), .28, .78, 0), w_b(P)))
flush(L, 'snowflake', 'gear')
# the long seam down his back
zs = np.linspace(.70, .20, 18); q = np.concatenate([cast(V(0, -.0, z), V(0, -1, 0)[None]) for z in zs]).astype(F); P, N, T, al, ar = sweep(q + V(0, .001, 0), .0045, .004, (0, -1, 0), 4); add('velvet', P, N, T, np.tile(hexc('#3c0610'), (len(P), 1)), pbr(len(P), .96, 0, .2), w_body(P), 'seam')
# --- in his hands: a present (right) and a lump of coal (left)
def flat(mat, P, T, C, X, bn, tag):   # hard-edged little solids
    P = np.asarray(P, F); T = np.asarray(T); p = P[T].reshape(-1, 3); fn = nz(np.cross(p[1::3] - p[0::3], p[2::3] - p[0::3])); n = np.repeat(fn, 3, 0); c = np.repeat(np.asarray(C, F), 3, 0); add(mat, p, n, np.arange(len(p)).reshape(-1, 3), c, pbr(len(p), *X), wts(len(p), (bn, 1)), tag)
def box(c, h):
    q = np.array([(x, y, z) for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)], F) * V(*h) + V(*c); f = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]; return q, np.array([t for a, b, c_, d in f for t in ((a, b, c_), (a, c_, d))])
h = .150; Rg = rot((0, 0, 1), 20)
for c, hh, col, top in (((0, 0, -.02), (h, h, h * .86), '#3f1f7c', '#5b32a6'), ((0, 0, h * .78), (h * 1.07, h * 1.07, h * .24), '#4a2590', '#6d3fc0'), ((0, 0, -.01), (h * .22, h * 1.09, h * 1.03), '#e8a52c', '#ffd878'), ((0, 0, -.01), (h * 1.09, h * .22, h * 1.03), '#e8a52c', '#ffd878')):
    q, t = box(c, hh); q = q @ Rg.T; fz = np.abs(nz(np.cross(q[t[:, 1]] - q[t[:, 0]], q[t[:, 2]] - q[t[:, 0]]))[:, 2]); flat('gear', q + PR, t, mix(hexc(col)[None], hexc(top)[None], fz[:, None]), (.5, 0, .3), 'propR', 'gift')
for a, l_ in ((0, .115), (math.pi, .115), (math.pi / 2, .10), (-math.pi / 2, .10)):   # a real bow
    o = V(math.cos(a), math.sin(a), 0); sd = V(-o[1], o[0], 0); t = np.linspace(.15, 2 * math.pi - .15, 11); q = V(0, 0, h * 1.03) + np.stack([o * (l_ * .5 * (1 - math.cos(x))) + V(0, 0, .052 * math.sin(x) * (1 if x < math.pi else .15) + .010) for x in t]); q = q @ Rg.T; P, N, T, al, ar = sweep(q + PR, .030, .0045, np.stack([-(o @ Rg.T) * math.cos(x) + V(0, 0, math.sin(x)) for x in t]), 4, power=5)
    add('gear', P, N, T, ramp(.55 + .4 * N[:, 2], [(0, '#8a5312'), (.5, '#e8a52c'), (1, '#ffe08a')]), pbr(len(P), .42, .2, .3), wts(len(P), ('propR', 1)), 'bow')
t_ = (1 + math.sqrt(5)) / 2; ic = nz(np.array([(-1, t_, 0), (1, t_, 0), (-1, -t_, 0), (1, -t_, 0), (0, -1, t_), (0, 1, t_), (0, -1, -t_), (0, 1, -t_), (t_, 0, -1), (t_, 0, 1), (-t_, 0, -1), (-t_, 0, 1)], F)) * R_.uniform(.140, .205, (12, 1)).astype(F)
it = np.array([(0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11), (1, 5, 9), (5, 11, 4), (11, 10, 2), (10, 7, 6), (7, 1, 8), (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9), (4, 9, 5), (2, 4, 11), (6, 2, 10), (8, 6, 7), (9, 8, 1)])
flat('gear', ic + PL, it, np.stack([hexc('#15141c') * R_.uniform(.7, 2.3) for _ in it]), (.38, 0, .5), 'propL', 'coal')
for a, b in ((0, 5), (5, 9), (9, 3), (0, 7), (7, 8), (11, 2), (1, 8)):   # glowing seams
    e = ic[b] - ic[a]; o = nz(ic[a] + ic[b]); sd = nz(np.cross(e, o)) * .011; q = np.stack([ic[a] * 1.01 - sd, ic[a] * 1.01 + sd, ic[b] * 1.01 + sd, ic[b] * 1.01 - sd]); flat('gear', q + PL, np.array([(0, 2, 1), (0, 3, 2)]) if (np.cross(q[2] - q[0], q[1] - q[0]) @ o) > 0 else np.array([(0, 1, 2), (0, 2, 3)]), np.stack([hexc('#ff9a2a')] * 2), (.6, 0, 1.), 'propL', 'seam')

# ------------------------------------------------------------------ GLB
def cv3(p): return np.stack([p[..., 0], p[..., 2], -p[..., 1]], -1).astype(F)
buf = bytearray(); views = []; acc = []
def put(a, ct, ty, norm=False, tgt=34962, mm=False):
    while len(buf) % 4: buf.append(0)
    v = {'buffer': 0, 'byteOffset': len(buf), 'byteLength': a.nbytes}
    if tgt: v['target'] = tgt
    st = a.dtype.itemsize * (a.shape[1] if a.ndim > 1 else 1)
    n_ = {'SCALAR': 1, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}[ty]
    if tgt == 34962 and a.dtype.itemsize * n_ != st: v['byteStride'] = st
    buf.extend(a.tobytes()); views.append(v); d = {'bufferView': len(views) - 1, 'componentType': ct, 'count': len(a), 'type': ty}
    if norm: d['normalized'] = True
    if mm: d['min'] = a.min(0).tolist(); d['max'] = a.max(0).tolist()
    acc.append(d); return len(acc) - 1
meshes = []; nodes = []; mats = []; tot = 0
for i, n in enumerate(NAMES):
    p, pos = BONES[n]; o = cv3(pos - (BONES[p][1] if p else 0)); nodes.append({'name': n, 'translation': [round(float(x), 5) for x in o]})
    if p: nodes[IX[p]].setdefault('children', []).append(i)
ibm = np.tile(np.eye(4, dtype=F), (len(NAMES), 1, 1))
for i, n in enumerate(NAMES): ibm[i, 3, :3] = -cv3(BONES[n][1])
top = [0]
for k, (mat, L) in enumerate(PARTS.items()):
    o = 0; A_ = [[] for _ in range(7)]
    for part in L:
        for a, b in zip(A_, (part[0], part[1], part[2] + o, part[3], part[4], part[5], part[6])): a.append(b)
        o += len(part[0])
    P, N, T, C, X, I, Wt = [np.concatenate(a) for a in A_]; tot += len(T); w8 = np.round(Wt * 255).astype(np.int32); w8[np.arange(len(w8)), w8.argmax(1)] += 255 - w8.sum(1)
    n8 = np.concatenate([np.round(cv3(N) * 127).astype(np.int8), np.zeros((len(N), 1), np.int8)], 1); c16 = np.concatenate([np.round(sat(lin(sat(C))) * 65535), np.full((len(C), 1), 65535)], 1).astype(np.uint16)
    pr = {'attributes': {'POSITION': put(cv3(P), 5126, 'VEC3', mm=True), 'NORMAL': put(n8, 5120, 'VEC3', True), 'COLOR_0': put(c16, 5123, 'VEC4', True), '_PBR': put(np.round(sat(X) * 255).astype(np.uint8), 5121, 'VEC4', True), 'JOINTS_0': put(I.astype(np.uint8), 5121, 'VEC4'), 'WEIGHTS_0': put(w8.astype(np.uint8), 5121, 'VEC4', True)}, 'material': k}
    ii = T.ravel().astype(np.uint32 if len(P) > 65535 else np.uint16); pr['indices'] = put(ii, 5125 if ii.dtype == np.uint32 else 5123, 'SCALAR', tgt=34963)
    mats.append({'name': mat, 'pbrMetallicRoughness': {'metallicFactor': 0, 'roughnessFactor': .8}}); meshes.append({'name': mat, 'primitives': [pr]}); nodes.append({'name': 'santa_' + mat, 'mesh': k, 'skin': 0}); top.append(len(nodes) - 1); print(f'{mat}: {len(P)} verts {len(T)} tris')
sk = {'joints': list(range(len(NAMES))), 'skeleton': 0, 'inverseBindMatrices': put(ibm.reshape(-1, 16), 5126, 'MAT4', tgt=None)}
g = {'asset': {'version': '2.0', 'generator': 'santa.py'}, 'extensionsUsed': ['KHR_mesh_quantization'], 'extensionsRequired': ['KHR_mesh_quantization'], 'scene': 0, 'scenes': [{'nodes': top}], 'nodes': nodes, 'meshes': meshes, 'materials': mats, 'skins': [sk], 'accessors': acc, 'bufferViews': views, 'buffers': [{'byteLength': len(buf)}]}
j = json.dumps(g, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4)
while len(buf) % 4: buf.append(0)
data = struct.pack('<III', 0x46546C67, 2, 28 + len(j) + len(buf)) + struct.pack('<II', len(j), 0x4E4F534A) + j + struct.pack('<II', len(buf), 0x004E4942) + bytes(buf)
open(OUT + '.tmp', 'wb').write(data); os.replace(OUT + '.tmp', OUT); print(f'TOTAL {tot} tris, {len(NAMES)} bones, {len(data)/1e6:.2f} MB, {time.time()-T0:.1f}s ->', OUT)

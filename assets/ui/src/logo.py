# The game's logo: two stacked words in hand-made block letters, rendered in Cycles.
# Another name is one line (words come from the command line, everything else fits itself):
#   blender -b --factory-startup -P assets/ui/src/logo.py -- words=CHRISTMAS/ABUNDANCE out=assets/ui/logo.webp js=assets/ui/logo.js q=78 samples=128
# logo.js holds where the words sit and a clip path between them, so a page can slam them in one after the other from the single picture.
# Tests: layer=1|2 one word alone, res=700x380 samples=24 quick, props=0 letters only, dev=cpu when the graphics card is busy.
# icons with the same builders and light: add icon=gift|coal|big res=512x512
import bpy, bmesh, sys, math, random, time, json
import numpy as np
from mathutils import Vector, Matrix, noise
T0 = time.time()
def log(*a): print('[%.1fs]' % (time.time() - T0), *a, flush=True)

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
O = dict(a.split('=', 1) for a in argv)
WORDS = [w for w in O.get('words', 'CHRISTMAS/ABUNDANCE').upper().split('/')][:2]
if len(WORDS) == 1: WORDS = ['', WORDS[0]]
ICON = O.get('icon', ''); LAYER = O.get('layer', 'both'); OUT = O.get('out', 'logo.png'); SAMPLES = int(O.get('samples', 64))
RX, RY = [int(v) for v in O.get('res', '1400x760').split('x')]
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
U = 0.02                                   # one unit in Blender units
SH = math.tan(math.radians(11)); RK = math.radians(3.4)
S, C = 30, 11                              # stem, corner cut (cap height 100)
WIDTH, GAP, KY = 452.0, 15.0, float(O.get('tall', 1.30))   # KY stretches the letters upward

# ---------------------------------------------------------------- letterforms, cap height 100
def box(w, c=C * 1.25): return [(c,100),(w-c,100),(w,100-c),(w,c),(w-c,0),(c,0),(0,c),(0,100-c)]
def hole(w, y0=24, y1=76, s=S): return [(s,y0),(w-s,y0),(w-s,y1),(s,y1)]
def G():
    s, c = S, C; g = {}
    w = 84; m = w / 2; g['A'] = (w, [[(0,0),(s-2,0),(s,24),(w-s,24),(w-s+2,0),(w,0),(w-4,61),(m+12,105),(m-12,105),(4,61)], [(m-10,45),(m-10,64),(m,76),(m+10,64),(m+10,45)]])
    w = 72; g['B'] = (w, [[(0,100),(w-c,100),(w,100-c),(w,60),(w-7,50.5),(w,41),(w,c),(w-c,0),(0,0)], hole(w,60,77), hole(w,23,41)])
    w = 71; g['C'] = (w, [[(c,100),(w-c,100),(w,100-c),(w,65),(w-s,65),(w-s,76),(s,76),(s,24),(w-s,24),(w-s,35),(w,35),(w,c),(w-c,0),(c,0),(0,c),(0,100-c)]])
    w = 72; k = c*1.35; g['D'] = (w, [[(0,100),(w-k,100),(w,100-k),(w,k),(w-k,0),(0,0)], hole(w)])
    w = 59; g['E'] = (w, [[(0,100),(w,100),(w,76),(s,76),(s,62),(w-5,62),(w-5,38),(s,38),(s,24),(w,24),(w,0),(0,0)]])
    g['F'] = (w, [[(0,100),(w,100),(w,76),(s,76),(s,60),(w-5,60),(w-5,36),(s,36),(s,0),(0,0)]])
    w = 73; g['G'] = (w, [[(c,100),(w-c,100),(w,100-c),(w,69),(w-s,69),(w-s,76),(s,76),(s,24),(w-s,24),(w-s,37),(w-s-6,37),(w-s-6,57),(w,57),(w,c),(w-c,0),(c,0),(0,c),(0,100-c)]])
    w = 74; g['H'] = (w, [[(0,100),(s,100),(s,63),(w-s,63),(w-s,100),(w,100),(w,0),(w-s,0),(w-s,38),(s,38),(s,0),(0,0)]])
    g['I'] = (s, [[(0,100),(s,100),(s,0),(0,0)]])
    w = 63; g['J'] = (w, [[(w-s,100),(w,100),(w,c),(w-c,0),(c,0),(0,c),(0,34),(s-3,34),(s-3,24),(w-s,24)]])
    w = 78; g['K'] = (w, [[(0,100),(s,100),(s,64),(45,100),(w,100),(w-22,52),(w,0),(45,0),(s,38),(s,0),(0,0)]])
    w = 57; g['L'] = (w, [[(0,100),(s,100),(s,25),(w,25),(w,0),(0,0)]])
    w = 96; g['M'] = (w, [[(0,0),(0,100),(32,100),(48,57),(64,100),(96,100),(96,0),(68,0),(68,47),(56,15),(40,15),(28,47),(28,0)]])
    w = 77; g['N'] = (w, [[(0,0),(0,100),(29,100),(49,49),(49,100),(77,100),(77,0),(48,0),(28,51),(28,0)]])
    w = 74; g['O'] = (w, [box(w), hole(w)]); g['0'] = g['O']
    w = 71; g['P'] = (w, [[(0,100),(w-c,100),(w,100-c),(w,46),(w-c,35),(s,35),(s,0),(0,0)], hole(w,57,77)])
    w = 74; g['Q'] = (w, [[(c,100),(w-c,100),(w,100-c),(w,18),(w+6,8),(w-9,-9),(w-19,0),(c,0),(0,c),(0,100-c)], hole(w)])
    w = 74; g['R'] = (w, [[(0,100),(w-c,100),(w,100-c),(w,57),(w-8,47),(w,39),(w,0),(w-s,0),(w-s,35),(s,35),(s,0),(0,0)], hole(w,57,77)])
    w = 72; g['S'] = (w, [[(c,100),(w-c,100),(w,100-c),(w,71),(w-s,71),(w-s,76),(s,76),(s,62),(w-c,62),(w,62-c),(w,c),(w-c,0),(c,0),(0,c),(0,29),(s,29),(s,24),(w-s,24),(w-s,38),(c,38),(0,38+c),(0,100-c)]])
    w = 66; g['T'] = (w, [[(0,100),(w,100),(w,75),(48,75),(48,0),(18,0),(18,75),(0,75)]])
    w = 74; g['U'] = (w, [[(0,100),(s,100),(s,24),(w-s,24),(w-s,100),(w,100),(w,c),(w-c,0),(c,0),(0,c)]])
    w = 80; g['V'] = (w, [[(0,100),(31,100),(40,42),(49,100),(80,100),(58,0),(22,0)]])
    w = 114; g['W'] = (w, [[(0,100),(29,100),(36,42),(46,92),(68,92),(78,42),(85,100),(114,100),(96,0),(65,0),(57,46),(49,0),(18,0)]])
    w = 82; g['X'] = (w, [[(0,100),(32,100),(41,74),(50,100),(82,100),(60,51),(82,0),(50,0),(41,27),(32,0),(0,0),(22,51)]])
    w = 80; g['Y'] = (w, [[(0,100),(31,100),(40,67),(49,100),(80,100),(55,42),(55,0),(25,0),(25,42)]])
    w = 66; g['Z'] = (w, [[(0,100),(w,100),(w,74),(33,24),(w,24),(w,0),(0,0),(0,26),(33,76),(0,76)]])
    g['!'] = (32, [[(0,100),(32,100),(27,33),(5,33)], [(3,24),(29,24),(29,0),(3,0)]]); g['-'] = (36, [[(0,61),(36,61),(36,38),(0,38)]])
    g['1'] = (46, [[(16,100),(46,100),(46,0),(16,0),(16,70),(0,64),(0,86)]]); g["'"] = (20, [[(0,100),(20,100),(15,66),(3,66)]])
    return g
GL = G(); SP = 6.5
KERN = {'AT': -9, 'TA': -9, 'TO': -3, 'RY': -7, 'AY': -9, 'YA': -9, 'LY': -9, 'LT': -8, 'AV': -8, 'VA': -8, 'DA': -1, 'AN': 0, 'FA': -8, 'PA': -7, 'TT': 0, 'AS': -3, 'MA': -2, 'AB': -1, 'RI': 0, 'ST': -2, 'TM': -2}
def blunt(poly, cut=8.0):
    """cut very sharp corners back, or the inset faces shoot out of them"""
    out = []; n = len(poly)
    for i, p in enumerate(poly):
        a, b_ = Vector(poly[i - 1]) - Vector(p), Vector(poly[(i + 1) % n]) - Vector(p)
        if a.angle(b_) < math.radians(42): q = min(cut, a.length * .4, b_.length * .4); out += [tuple(Vector(p) + a.normalized() * q), tuple(Vector(p) + b_.normalized() * q)]
        else: out.append(p)
    return out
def layout(word):
    x, out, prev = 0.0, [], ''
    for ch in word:
        if ch == ' ': x += 30; prev = ''; continue
        w, ps = GL.get(ch, GL['I']); ps = [blunt(q) for q in ps]; x += KERN.get(prev + ch, 0); out.append((ch, x, w, ps)); x += w + SP; prev = ch
    return out, max(1.0, x - SP)
L1, n1 = layout(WORDS[0]); L2, n2 = layout(WORDS[1])
K1 = min(1.25, WIDTH * .985 / n1) if L1 else 0; K2 = min(1.62, WIDTH / n2); BIG2 = K2 > K1 * 1.25
Y2 = 0.0; Y1 = 100 * K2 * KY + GAP; TOP = Y1 + 100 * K1 * KY; X1 = (n2 * K2 - n1 * K1) * .5; X2 = 0.0; W2 = n2 * K2
log('words', WORDS, 'scale', round(K1, 3), round(K2, 3))

cR, sR = math.cos(RK), math.sin(RK)
def W(x, y): xx = x + y * SH; return Vector((xx * cR - y * sR, xx * sR + y * cR))
def inv_y(X, Y): return -X * sR + Y * cR
def inv_x(p): return p.x * cR + p.y * sR - inv_y(p.x, p.y) * SH
UP = Vector((-sR, cR)); ALONG = Vector((cR, sR))

# ---------------------------------------------------------------- materials
def mat(name):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree
    return m, nt, next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
def put(b, **kw):
    for k, v in kw.items(): b.inputs[k.replace('_', ' ')].default_value = v
def ramp(nt, stops, src):
    rp = nt.nodes.new('ShaderNodeValToRGB'); cr = rp.color_ramp; nt.links.new(src, rp.inputs['Fac'])
    cr.elements[0].position, cr.elements[0].color = stops[0][0], (*stops[0][1], 1); cr.elements[1].position, cr.elements[1].color = stops[-1][0], (*stops[-1][1], 1)
    for p, c in stops[1:-1]: q = cr.elements.new(p); q.color = (*c, 1)
    return rp.outputs['Color']
def attr(nt, n='ly'): a = nt.nodes.new('ShaderNodeAttribute'); a.attribute_name = n; return a.outputs['Fac']
def tilt(nt, k, radius):
    """flat faces mirror a whole horizon, as in airbrushed chrome lettering, and edges get a small rounding"""
    L = nt.links.new; bev = nt.nodes.new('ShaderNodeBevel'); bev.samples = 4; bev.inputs['Radius'].default_value = radius * U
    mm = nt.nodes.new('ShaderNodeMapRange'); mm.clamp = False; mm.inputs['To Min'].default_value = -k; mm.inputs['To Max'].default_value = k; L(attr(nt), mm.inputs['Value'])
    cb = nt.nodes.new('ShaderNodeCombineXYZ'); L(mm.outputs['Result'], cb.inputs['Y'])
    ad = nt.nodes.new('ShaderNodeVectorMath'); ad.operation = 'ADD'; L(bev.outputs['Normal'], ad.inputs[0]); L(cb.outputs['Vector'], ad.inputs[1])
    no = nt.nodes.new('ShaderNodeVectorMath'); no.operation = 'NORMALIZE'; L(ad.outputs['Vector'], no.inputs[0]); return no.outputs['Vector']
def stripes(nt, src, a, b_):
    m = nt.nodes.new('ShaderNodeMath'); m.operation = 'FRACT'; nt.links.new(src, m.inputs[0])
    return ramp(nt, [(0, a), (.46, a), (.50, b_), (.96, b_), (1, a)], m.outputs[0])
def gold(name, rough, k, col, radius):
    m, nt, b = mat(name); put(b, Base_Color=(*col, 1), Metallic=1.0, Roughness=rough); nt.links.new(tilt(nt, k, radius), b.inputs['Normal']); return m
GOLD = gold('gold', .12, .50, (1.0, .67, .23), .8); RIM = gold('rim', .15, .16, (1.0, .65, .21), .9)
RED, nt, b = mat('red'); put(b, Roughness=.44, Coat_Weight=.42, Coat_Roughness=.05, Specular_IOR_Level=.25); nt.links.new(tilt(nt, .34, 1.6), b.inputs['Coat Normal'])
nt.links.new(ramp(nt, [(0, (1.0, .036, .006)), (.45, (.90, .008, .012)), (1, (.56, .0, .020))], attr(nt)), b.inputs['Base Color'])
DARK, nt, b = mat('dark'); put(b, Base_Color=(.045, .0, .006, 1), Roughness=.55, Specular_IOR_Level=.18)
DSIDE, nt, b = mat('dside'); put(b, Base_Color=(.24, .004, .012, 1), Roughness=.30, Coat_Weight=.8, Coat_Roughness=.12)
CANDY, nt, b = mat('candy'); put(b, Roughness=.28, Coat_Weight=1.0, Coat_Roughness=.06)
geo = nt.nodes.new('ShaderNodeNewGeometry'); dt = nt.nodes.new('ShaderNodeVectorMath'); dt.operation = 'DOT_PRODUCT'; nt.links.new(geo.outputs['Position'], dt.inputs[0]); q = 1 / (19 * U); dt.inputs[1].default_value = (q, q, q)
nt.links.new(stripes(nt, dt.outputs['Value'], (.66, .008, .016), (.92, .88, .84)), b.inputs['Base Color'])
CANE, nt, b = mat('cane'); put(b, Roughness=.22, Coat_Weight=1.0, Coat_Roughness=.03, Subsurface_Weight=.15, Subsurface_Scale=.04); nt.links.new(stripes(nt, attr(nt, 'u'), (.80, .010, .018), (.96, .93, .90)), b.inputs['Base Color'])
SNOW, nt, b = mat('snow'); put(b, Roughness=.6, Subsurface_Weight=.3, Subsurface_Scale=.05, Specular_IOR_Level=.3)
geo = nt.nodes.new('ShaderNodeNewGeometry'); sx = nt.nodes.new('ShaderNodeSeparateXYZ'); nt.links.new(geo.outputs['Normal'], sx.inputs[0])
mr = nt.nodes.new('ShaderNodeMapRange'); mr.inputs['From Min'].default_value = -.8; mr.inputs['From Max'].default_value = .5; nt.links.new(sx.outputs['Y'], mr.inputs['Value'])
sc_ = ramp(nt, [(0, (.10, .22, .80)), (.40, (.50, .68, 1)), (.72, (.97, .985, 1)), (1, (1, 1, 1))], mr.outputs['Result']); nt.links.new(sc_, b.inputs['Base Color']); nt.links.new(sc_, b.inputs['Emission Color']); put(b, Emission_Strength=.20)
ICE, nt, b = mat('ice'); put(b, Base_Color=(.62, .82, 1, 1), Roughness=.07, Coat_Weight=1.0, Subsurface_Weight=.5, Subsurface_Scale=.05)
WIN, nt, b = mat('window'); put(b, Base_Color=(0, 0, 0, 1), Emission_Color=(1, .42, .05, 1), Emission_Strength=3.6)
WOOD, nt, b = mat('wood'); put(b, Base_Color=(.09, .022, .01, 1), Roughness=.5)
BRICK, nt, b = mat('brick'); put(b, Base_Color=(.36, .065, .035, 1), Roughness=.7)

# ---------------------------------------------------------------- builders
def link(ob, layer): sc.collection.objects.link(ob); ob['layer'] = layer; return ob
def fattr(me, name, vals): a = me.attributes.new(name, 'FLOAT', 'POINT'); a.data.foreach_set('value', np.asarray(vals, dtype=np.float32))
def solid(name, polys, z0, z1, bevel, inset, layer, mats, y0, cap):
    cu = bpy.data.curves.new(name, 'CURVE'); cu.dimensions = '2D'; cu.fill_mode = 'BOTH'
    for poly in polys:
        sp = cu.splines.new('POLY'); sp.points.add(len(poly) - 1); sp.use_cyclic_u = True
        for p, v in zip(sp.points, poly): p.co = (v.x * U, v.y * U, 0, 1)
    cu.bevel_depth = bevel * U; cu.bevel_resolution = 0; cu.extrude = max(0.0, (z1 - z0) / 2 - bevel) * U; cu.offset = -(bevel + inset) * U
    ob = bpy.data.objects.new(name, cu); sc.collection.objects.link(ob); dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg)); bpy.data.objects.remove(ob)
    ob = link(bpy.data.objects.new(name, me), layer); ob.location.z = (z0 + z1) / 2 * U; me.materials.clear()
    for m in mats: me.materials.append(m)
    for p in me.polygons: n = p.normal; p.use_smooth = False; p.material_index = 0 if n.z > .97 else (1 if n.z > .2 else 2)
    fattr(me, 'ly', [(inv_y(v.co.x / U, v.co.y / U) - y0) / cap for v in me.vertices]); return ob
def hull(pts):
    pts = sorted(set((round(x, 4), round(y, 4)) for x, y in pts)); cr = lambda o, a, b: (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]); lo = []; up_ = []
    for p in pts:
        while len(lo) > 1 and cr(lo[-2], lo[-1], p) <= 0: lo.pop()
        lo.append(p)
    for p in reversed(pts):
        while len(up_) > 1 and cr(up_[-2], up_[-1], p) <= 0: up_.pop()
        up_.append(p)
    return (lo[:-1] + up_[:-1])[::-1]
def inside(p, polys):
    r = False
    for poly in polys:
        for (x0, y0), (x1, y1) in zip(poly, poly[1:] + poly[:1]):
            if (y0 > p[1]) != (y1 > p[1]) and p[0] < (x1 - x0) * (p[1] - y0) / (y1 - y0) + x0: r = not r
    return r

EDGES = {'1': [], '2': []}
def word(items, x0, y0, k, depth, layer, zf, big):
    zb = zf - depth
    for li, (ch, gx, w, polys) in enumerate(items):
        f = lambda x, y: W(x0 + (gx + x) * k, y0 + y * k * KY); P = [[f(x, y) for x, y in poly] for poly in polys]
        solid('back', [[f(x, y) for x, y in hull([q for poly in polys for q in poly])]], zb - 5 - li * .06, zb + 7 - li * .06, 1.5, -7.2, layer, (DARK, DARK, DARK), y0, 100 * k * KY)
        if big:
            e = 4.0 if k > .9 else 3.0; solid(ch, P, zb, zf, e, 0, layer, (RIM, RIM, CANDY), y0, 100 * k * KY); solid(ch + 'pad', P, zf - 5, zf + 3.6, e * .7, e * 1.1, layer, (RED, RED, RED), y0, 100 * k * KY)
        else: solid(ch, P, zb, zf, 3.6, 0, layer, (GOLD, GOLD, DSIDE), y0, 100 * k * KY)
        for poly in polys[:1]:
            for a, b_ in zip(poly, poly[1:] + poly[:1]):
                d = (b_[0] - a[0], b_[1] - a[1]); ln = math.hypot(*d); n = (-d[1] / ln, d[0] / ln); mid = ((a[0] + b_[0]) / 2, (a[1] + b_[1]) / 2)
                if inside((mid[0] + n[0] * .5, mid[1] + n[1] * .5), polys): n = (-n[0], -n[1])
                if n[1] < .42 or ln < 17: continue
                if any(inside((mid[0], mid[1] + h), polys) for h in range(2, 34, 4)): continue
                p, q = (a, b_) if a[0] < b_[0] else (b_, a); EDGES[layer].append((f(*p), f(*q), k, zb, zf + (3.6 if big else 0), .8 if mid[1] < 50 else (.80 if ch == 'A' and abs(n[0]) > .3 else 1.0)))
        if ch == 'A':
            m = w / 2; q = [f(m - 12, 43), f(m + 12, 43), f(m + 12, 66), f(m, 79), f(m - 12, 66)]; me = bpy.data.meshes.new('win')
            me.from_pydata([(p.x * U, p.y * U, (zf - 8) * U) for p in q], [], [(0, 1, 2, 3, 4)]); me.materials.append(WIN); link(bpy.data.objects.new('win', me), layer)
            for p, q in ((f(m, 43), f(m, 78)), (f(m - 11, 58), f(m + 11, 58))):
                p3, q3 = Vector((p.x, p.y, zf - 5)) * U, Vector((q.x, q.y, zf - 5)) * U; d = q3 - p3
                bpy.ops.mesh.primitive_cylinder_add(radius=1.7 * k * U, depth=d.length, location=(p3 + q3) / 2, rotation=d.to_track_quat('Z', 'Y').to_euler()); ob = bpy.context.object; ob.data.materials.append(WOOD); ob['layer'] = layer
            if layer == '2' and not BIG2: continue
            cx, top = m + 24, 119
            for hw, y1, y2, dp in ((7.5, 62, top - 7, 22), (9.8, top - 8, top, 26)):
                bm = bmesh.new(); vs = []
                for z in (zf - 5 - dp, zf - 5):
                    for dx, yy in ((-hw, y1), (hw, y1), (hw, y2), (-hw, y2)): p = f(cx, yy) + ALONG * dx * k; vs.append(bm.verts.new((p.x * U, p.y * U, z * U)))
                for q in ((4, 5, 6, 7), (3, 2, 1, 0), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)): bm.faces.new([vs[i] for i in q])
                me = bpy.data.meshes.new('chim'); bm.to_mesh(me); bm.free(); me.materials.append(BRICK); ob = link(bpy.data.objects.new('chim', me), layer)
                md = ob.modifiers.new('b', 'BEVEL'); md.width = .8 * U; md.segments = 2
            c0 = f(cx, top); EDGES[layer].append((c0 - ALONG * 11 * k, c0 + ALONG * 11 * k, k, zf - 32, zf - 4, 1.0))
if L1 and not ICON: word(L1, X1, Y1, K1, 30, '1', 0, False)
if not ICON: word(L2, X2, Y2, K2, 42, '2', 10, True)
log('letters')

def ico():
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1); v = np.array([x.co[:] for x in bm.verts], np.float32); f = np.array([[x.index for x in p.verts] for p in bm.faces], np.int32); bm.free(); return v, f
IV, IF = ico()
def make_snow(layer, seed, base):
    rnd = random.Random(seed); B = []; ice = bmesh.new()
    def ball(p, z, r, sy=.86): B.append((p.x, p.y, z, r * 1.12, r * sy, r * 1.05))
    for p0, p1, k, zb, zf, amt in EDGES[layer]:
        d = p1 - p0; L = d.length; d = d / L; nrm = Vector((-d.y, d.x)); up = (nrm * .6 + Vector((0, 1)) * .4).normalized(); n = max(4, int(L / 2.6)); ph = rnd.random() * 50; kk = base * amt
        for i in range(n + 1):
            s = L * i / n; e_ = min(s, L - s); tp = min(1.0, .45 + e_ / 14); hump = .82 + .55 * noise.noise((s * .05 + ph, 1.7, 0)) + .2 * noise.noise((s * .14 + ph, 9.1, 0))
            r = max(2.0, 7.0 * kk * tp * hump); p = p0 + d * s; zz = zb + 2
            while zz < zf + 1.2: ball(p + up * (r * .28 + .8), zz + rnd.uniform(-1, 1), r * rnd.uniform(.92, 1.08)); zz += r * .9
            lobe = max(0.0, noise.noise((s * .09 + ph * 2, 4.4, 0)) * 1.7 + .32) * kk * tp; rr = max(1.8, r * .56)
            for j in range(5): ball(p - up * (lobe * 9.0 * j / 4 - .8), zf + 1.0 - .15 * j, rr * (1 - .09 * j), 1.0)
            if lobe > .55 * base and rnd.random() < .16 and e_ > 3:
                h_ = rnd.uniform(9, 17) * kk; q = p - up * (lobe * 9.0); cone = bmesh.ops.create_cone(ice, segments=10, radius1=1.9 * base * U, radius2=.05 * U, depth=h_ * U)
                M = Matrix.Translation((q.x * U, (q.y - h_ / 2) * U, (zf + 1.0) * U)) @ Matrix.Rotation(math.radians(90), 4, 'X'); bmesh.ops.transform(ice, matrix=M, verts=cone['verts'])
    A = np.array(B, np.float32); n = len(A); V = (IV[None] * A[:, None, 3:6] + A[:, None, 0:3]).reshape(-1, 3) * U; F = (IF[None] + (np.arange(n) * len(IV))[:, None, None]).reshape(-1, 3)
    me = bpy.data.meshes.new('snow'); me.vertices.add(len(V)); me.vertices.foreach_set('co', V.ravel()); me.loops.add(F.size); me.loops.foreach_set('vertex_index', F.ravel().astype(np.int32))
    me.polygons.add(len(F)); me.polygons.foreach_set('loop_start', np.arange(len(F), dtype=np.int32) * 3); me.update(calc_edges=True); me.materials.append(SNOW); ob = link(bpy.data.objects.new('snow_' + layer, me), layer)
    md = ob.modifiers.new('r', 'REMESH'); md.mode = 'VOXEL'; md.voxel_size = .8 * U; md.use_smooth_shade = True; md = ob.modifiers.new('s', 'SMOOTH'); md.factor = .5; md.iterations = 6
    me = bpy.data.meshes.new('ice'); ice.to_mesh(me); ice.free(); me.materials.append(ICE)
    for p in me.polygons: p.use_smooth = True
    link(bpy.data.objects.new('ice_' + layer, me), layer); log('snow', layer, n, 'balls')
if L1 and not ICON: make_snow('1', int(O.get('seed', 5)), .86)
if not ICON: make_snow('2', int(O.get('seed', 5)) + 7, 1.22)

# ---------------------------------------------------------------- too much of everything
def lac(name, col, rough=.30, metal=0.0, coat=.8):
    m, nt, b = mat(name); put(b, Base_Color=(*col, 1), Roughness=rough, Metallic=metal, Coat_Weight=coat, Coat_Roughness=.08); return m
PAPER = [lac('p_red', (.62, .003, .010), .38, 0, .32), lac('p_green', (.004, .19, .045), .38, 0, .32), lac('p_blue', (.010, .070, .56), .38, 0, .32), lac('p_purple', (.20, .008, .46), .38, 0, .32), lac('p_white', (.80, .77, .72), .4, 0, .3), lac('p_teal', (.0, .27, .33), .38, 0, .32)]
FOIL = lac('foil', (1.0, .62, .16), .20, 1.0, .0); SILK = lac('silk', (.74, .010, .02), .28, 0.0, .9); BALLS = [lac('b' + str(i), c, .10, .85, 1.0) for i, c in enumerate([(.80, .012, .02), (.02, .42, .12), (.05, .22, .85), (.52, .05, .80), (1.0, .58, .12), (.0, .55, .62)])]
def smooth(me, deg=32):
    for p in me.polygons: p.use_smooth = True
    me.set_sharp_from_angle(angle=math.radians(deg))
def put_mesh(bm, name, m, M, layer, deg=32):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); me.materials.append(m); smooth(me, deg); ob = link(bpy.data.objects.new(name, me), layer); ob.matrix_world = M; return ob
def cube(sx, sy, sz, bev, name, m, M, layer):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1); bmesh.ops.scale(bm, vec=(sx, sy, sz), verts=bm.verts); bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bev, segments=3, profile=.6, affect='EDGES'); return put_mesh(bm, name, m, M, layer)
def bow(R_, m, M, layer, loops=6):
    """fat ribbon loops around +Y, plus two tails"""
    bm = bmesh.new(); NT = 18
    def strip(fn, wid):
        prev = None
        for i in range(NT + 1):
            p, side, hw = fn(i / NT); a = bm.verts.new(p + side * hw * wid); b_ = bm.verts.new(p - side * hw * wid)
            if prev: bm.faces.new((prev[0], a, b_, prev[1]))
            prev = (a, b_)
    for l in range(loops):
        ph = l / loops * 2 * math.pi + .3; e = Vector((math.cos(ph), 0, math.sin(ph))); sd = Vector((-e.z, 0, e.x)); big = 1.0 if l % 2 == 0 else .80
        strip(lambda t: (e * R_ * big * (math.sin(math.pi * t) ** .85) + Vector((0, 1, 0)) * R_ * (.52 * math.sin(math.pi * t) + .34 * math.sin(2 * math.pi * t)), sd, .30 + .70 * math.sin(math.pi * t)), R_ * .30)
    bmesh.ops.create_icosphere(bm, subdivisions=3, radius=R_ * .26, matrix=Matrix.Translation((0, R_ * .26, 0)))
    ob = put_mesh(bm, 'bow', m, M, layer, 60); md = ob.modifiers.new('s', 'SOLIDIFY'); md.thickness = R_ * .055; md.offset = 0; return ob
def present(x, y, z, sz, tilt_, yaw, pi, layer='2', asp=(1, .82, 1), ribbon=None, pitch=.32):
    c = W(x, y); B = Matrix.Translation((c.x * U, c.y * U, z * U)) @ Matrix.Rotation(tilt_ + RK, 4, 'Z') @ Matrix.Rotation(pitch, 4, 'X') @ Matrix.Rotation(yaw, 4, 'Y'); s_ = sz * U; sx, sy, sz_ = asp[0] * s_, asp[1] * s_, asp[2] * s_
    rib = ribbon or (SILK if pi in (4,) else FOIL); up_ = lambda v: Matrix.Translation((0, v, 0))
    cube(sx, sy, sz_, s_ * .035, 'box', PAPER[pi], B, layer); cube(sx * 1.07, sy * .24, sz_ * 1.07, s_ * .03, 'lid', PAPER[pi], B @ up_(sy * .42), layer)
    for a_, b_ in ((.20, 1.09), (1.09, .20)): cube(sx * a_, sy * 1.115, sz_ * b_, s_ * .012, 'rib', rib, B @ up_(sy * .01), layer)
    bow(s_ * .40, rib, B @ up_(sy * .55), layer)
def ornament(x, y, z, r, i, layer='2', tilt_=0.0):
    c = W(x, y); M = Matrix.Translation((c.x * U, c.y * U, z * U)) @ Matrix.Rotation(tilt_, 4, 'Z'); bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=40, v_segments=24, radius=r * U); put_mesh(bm, 'orn', BALLS[i], M, layer, 180)
    bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=20, radius1=r * .30 * U, radius2=r * .27 * U, depth=r * .34 * U); put_mesh(bm, 'cap', FOIL, M @ Matrix.Translation((0, r * 1.06 * U, 0)) @ Matrix.Rotation(math.radians(-90), 4, 'X'), layer)
def tube(path, R_, m, layer, z, period=30.0):
    bm = bmesh.new(); NS = 22; rings = []; us = []; s_ = 0.0; N = len(path)
    for i, p in enumerate(path):
        t = (path[min(N - 1, i + 1)] - path[max(0, i - 1)]).normalized(); nn = Vector((-t.y, t.x)); s_ += (p - path[i - 1]).length if i else 0; row = []; rr = R_ * min(1.0, .35 + min(i, N - 1 - i) * .33)
        for j in range(NS + 1): a = j / NS * 2 * math.pi; row.append(bm.verts.new(((p.x + nn.x * math.cos(a) * rr) * U, (p.y + nn.y * math.cos(a) * rr) * U, (z + math.sin(a) * rr) * U))); us.append(s_ / period + j / NS)
        rings.append(row)
    for a, b_ in zip(rings, rings[1:]):
        for j in range(NS): bm.faces.new((a[j], a[j + 1], b_[j + 1], b_[j]))
    me = bpy.data.meshes.new('cane'); bm.to_mesh(me); bm.free(); me.materials.append(m); fattr(me, 'u', us)
    for p in me.polygons: p.use_smooth = True
    return link(bpy.data.objects.new('cane', me), layer)
def cane(x, y, z, ln, ang, R_=7.0, flip=1, layer='2'):
    """x,y is the foot; it leans by ang (radians from straight up) and hooks to the side of flip"""
    d = Vector((math.sin(ang), math.cos(ang))); sd = Vector((d.y, -d.x)) * flip; p0 = W(x, y); r_ = R_ * 2.35; pts = [p0 + d * ln * i / 24 for i in range(25)]; c = pts[-1] + sd * r_
    pts += [c + (-sd * math.cos(t) + d * math.sin(t)) * r_ for t in [math.pi * 1.12 * i / 26 for i in range(1, 27)]]; tube(pts, R_, CANE, layer, z, R_ * 4.0)
rnd = random.Random(int(O.get('pseed', 4)))
def props():
    w_ = WIDTH
    # a big star and candy canes stand behind everything
    st = [W(w_ * .485, TOP + 21) + Vector((math.sin(a) * r, math.cos(a) * r)) for a, r in [(i * math.pi / 5 + .06, 47 if i % 2 == 0 else 23) for i in range(10)]]
    solid('star', [st], -66, -46, 8, 0, '1', (GOLD, GOLD, DSIDE), TOP - 40, 110)
    for x, y, z, ln, an, fl in ((16, TOP - 60, -52, 62, -.42, -1), (w_ - 6, TOP - 66, -52, 66, .36, 1), (w_ * .245, TOP - 40, -56, 62, -.14, -1), (w_ * .745, TOP - 44, -58, 66, .16, 1), (2, 22, -46, 30, -1.05, -1), (w_ + 2, 30, -46, 26, 1.1, 1)): cane(x, y, z, ln, an, 7.4, fl, '1' if y > Y1 else '2')
    # presents thrown up behind the top word
    for i, (x, dy, sz, tl) in enumerate(((56, 10, 42, .30), (96, 2, 34, -.18), (150, 12, 44, .14), (290, 14, 42, -.16), (330, 2, 34, .22), (384, 14, 46, -.26), (424, 0, 34, .20), (6, -8, 36, .46), (468, -16, 38, -.40))):
        present(x, TOP + dy, -58 - (i % 3) * 7, sz, tl, .6 + i * .7, (1, 3, 0, 2, 1, 0, 5, 2, 3)[i], '1', (1, .86 + .1 * (i % 2), 1))
    for i, (x, dy, r) in enumerate(((122, 16, 12), (186, 6, 11), (258, 18, 12), (356, 20, 12), (30, 16, 10), (448, 14, 11))): ornament(x, TOP + dy, -44, r, (4, 0, 2, 4, 5, 1)[i], '1', -.3 + .12 * i)
    # sides
    for i, (x, y, sz, tl) in enumerate(((-9, 92, 34, .55), (-15, 42, 36, .30), (w_ + 15, 106, 36, -.5), (w_ + 14, 58, 38, -.3))): present(x, y, -46, sz, tl, .5 + i, (3, 0, 1, 5)[i], '2')
    # the heap under the bottom word
    xs = [-14, 26, 62, 102, 140, 180, 220, 258, 298, 338, 376, 416, 456]
    for i, x in enumerate(xs): present(x + rnd.uniform(-5, 5), -15 + rnd.uniform(-4, 3), -26 + (i % 2) * 14, 36 + rnd.uniform(-3, 8), rnd.uniform(-.22, .22), rnd.uniform(0, 6), (1, 0, 3, 2, 1, 4, 0, 5, 3, 1, 0, 2, 3)[i], '2')
    for i, x in enumerate((4, 82, 122, 202, 240, 318, 358, 436)): ornament(x, -21 + 3 * (i % 2), 12, 9.5 + (i % 3) * 1.4, (4, 2, 0, 4, 1, 3, 4, 0)[i], '2', .25 * (-1) ** i)
    present(-10, -13, 24, 44, .16, .62, 1, '2'); present(w_ + 3, -9, 22, 42, -.14, .95, 0, '2', (1.05, .8, 1))
    # glitter, thrown outward from the middle
    gm, nt, b = mat('glit'); put(b, Base_Color=(1, .62, .16, 1), Metallic=1, Roughness=.2, Emission_Color=(1, .56, .10, 1), Emission_Strength=1.6); bm = bmesh.new(); cm = [bmesh.new() for _ in PAPER]
    for i in range(430):
        a = rnd.uniform(0, 2 * math.pi); q = rnd.random() ** 1.7; ex = (w_ * .5 + 18 + 26 * q) * math.cos(a) ; ey = (TOP * .5 + 26 + 34 * q) * math.sin(a); k_ = abs(math.cos(a)) ** 4
        p = W(w_ * .5, TOP * .5) + Vector((ex * (1 + .06 * k_), ey * (1 + .10 * abs(math.cos(a))))); r = rnd.uniform(.8, 2.4) * (1.15 - .6 * q) * U
        M = Matrix.Translation((p.x * U, p.y * U, (rnd.uniform(-90, -62) if -14 < inv_x(p) < w_ + 12 and -4 < inv_y(p.x, p.y) < TOP + 6 else rnd.uniform(-60, 22)) * U)) @ Matrix.Rotation(rnd.uniform(0, 6), 4, (rnd.random(), rnd.random(), rnd.random() + .1)) @ Matrix.Diagonal((r, r * rnd.uniform(.5, 1), r * .22, 1))
        if i % 6 == 0: M = M @ Matrix.Scale(2.1, 4); bmesh.ops.create_cube(cm[(i // 6) % len(PAPER)], size=2, matrix=M)
        else: bmesh.ops.create_cube(bm, size=2, matrix=M)
    put_mesh(bm, 'glitter', gm, Matrix(), '2', 1)
    for c, m in zip(cm, PAPER): put_mesh(c, 'confetti', m, Matrix(), '2', 1)
def icon(kind):
    if kind == 'gift': present(0, 0, 0, 100, -.16, .62, 0, '2', (1, .80, 1), None, .50)
    if kind == 'coal':
        r_ = random.Random(11); bm = bmesh.new()
        for i in range(34):
            y = 1 - 2 * (i + .5) / 34; a = i * 2.39996; q = math.sqrt(1 - y * y); k_ = r_.uniform(.84, 1.10); bm.verts.new((math.cos(a) * q * 60 * k_ * 1.08, y * 57 * k_, math.sin(a) * q * 54 * k_))
        res = bmesh.ops.convex_hull(bm, input=bm.verts[:]); bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS'); bmesh.ops.dissolve_limit(bm, angle_limit=math.radians(17), verts=bm.verts[:], edges=bm.edges[:]); bm.normal_update()
        rock, nt, b = mat('rock'); put(b, Base_Color=(.012, .013, .020, 1), Roughness=.46, Coat_Weight=.22, Coat_Roughness=.22, Specular_IOR_Level=.4); emb, nt, b = mat('ember'); put(b, Base_Color=(0, 0, 0, 1), Emission_Color=(1, .17, .008, 1), Emission_Strength=4.4)
        out = bmesh.new()
        for fc in bm.faces:
            c = fc.calc_center_median(); g_ = r_.choice((.03, .05, .08, .12)); top = [out.verts.new((c + (v.co - c) * (1 - g_)) * U) for v in fc.verts]; low = [out.verts.new((c + (v.co - c) * (1 - g_ * 1.4)) * .80 * U) for v in fc.verts]; n = len(top); out.faces.new(top)
            for i in range(n): out.faces.new((top[i], low[i], low[(i + 1) % n], top[(i + 1) % n]))
        M = Matrix.Rotation(-.18, 4, 'Z') @ Matrix.Rotation(.3, 4, 'X'); ob = put_mesh(out, 'rock', rock, M, '2', 5); md = ob.modifiers.new('b', 'BEVEL'); md.width = 1.6 * U; md.segments = 2; md.limit_method = 'ANGLE'
        bmesh.ops.scale(bm, vec=(.90 * U,) * 3, verts=bm.verts); put_mesh(bm, 'core', emb, M, '2', 5)
    if kind == 'big':
        B = Matrix.Rotation(-.10, 4, 'Z') @ Matrix.Rotation(.42, 4, 'X') @ Matrix.Rotation(.66, 4, 'Y'); up_ = lambda v: Matrix.Translation((0, v * U, 0)); q = 100 * U; hot = lac('hot', (0, 0, 0)); b = next(n for n in hot.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'); put(b, Emission_Color=(1, .36, .025, 1), Emission_Strength=2.1)
        def fat(ob, k_): md = ob.modifiers.new('sub', 'SUBSURF'); md.subdivision_type = 'SIMPLE'; md.levels = md.render_levels = 4; md = ob.modifiers.new('c', 'CAST'); md.factor = k_; md.size = q * .62; md.use_radius_as_size = False
        fat(cube(q, q * .72, q, 3 * U, 'box', PAPER[1], B @ up_(-10), '2'), .24); cube(q * 1.0, q * .20, q * 1.0, 2 * U, 'glow', hot, B @ up_(33), '2')
        L_ = B @ up_(50) @ Matrix.Rotation(-.13, 4, 'Z') @ Matrix.Rotation(-.07, 4, 'X'); cube(q * 1.12, q * .22, q * 1.12, 4 * U, 'lid', PAPER[1], L_, '2')
        for a_, b_ in ((.22, 1.145), (1.145, .22)): cube(q * a_, q * .245, q * b_, 1.5 * U, 'rib', FOIL, L_, '2')
        for a_, b_ in ((.22, 1.16), (1.16, .22)): fat(cube(q * a_, q * .73, q * b_, 1.5 * U, 'rib', FOIL, B @ up_(-10), '2'), .24)
        bow(44 * U, FOIL, L_ @ up_(14), '2', 6)
        rope = lac('rope', (.80, .66, .42), .8, 0, 0); pts = [Vector((10 + 34 * t + 9 * math.sin(t * 5), 78 + 56 * t - 14 * t * t)) for t in [i / 24 for i in range(25)]]; tube(pts, 3.6, rope, '2', 10); e_ = pts[-1]; bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=2, radius=6.5 * U); r_ = random.Random(3)
        for i in range(15):
            a = i / 15 * 2 * math.pi; ln = (30 if i % 3 == 0 else 17) * r_.uniform(.8, 1.1); bmesh.ops.create_cone(bm, segments=6, radius1=2.3 * U, radius2=.05 * U, depth=ln * U, matrix=Matrix.Rotation(a, 4, 'Z') @ Matrix.Translation((ln * .5 * U, 0, 0)) @ Matrix.Rotation(math.radians(90), 4, 'Y'))
        sp = lac('spark', (0, 0, 0)); b = next(n for n in sp.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'); put(b, Emission_Color=(1, .62, .12, 1), Emission_Strength=2.2); put_mesh(bm, 'spark', sp, Matrix.Translation((e_.x * U, e_.y * U, 14 * U)), '2')
if ICON: icon(ICON)
elif O.get('props', '1') == '1': props()
log('props')

# ---------------------------------------------------------------- light
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; nt = w.node_tree; L = nt.links.new; bg = next(n for n in nt.nodes if n.type == 'BACKGROUND')
tc = nt.nodes.new('ShaderNodeTexCoord'); sx = nt.nodes.new('ShaderNodeSeparateXYZ'); L(tc.outputs['Generated'], sx.inputs[0]); mr = nt.nodes.new('ShaderNodeMapRange'); mr.inputs['From Min'].default_value = -1; L(sx.outputs['Y'], mr.inputs['Value'])
L(ramp(nt, [(0, (1.0, .66, .30)), (.20, (.95, .46, .13)), (.36, (.40, .12, .03)), (.485, (.05, .014, .006)), (.497, (.03, .008, .005)), (.506, (1, 1, .94)), (.57, (1, .92, .72)), (.70, (.92, .62, .34)), (.86, (.72, .50, .34)), (1, (.62, .68, .90))], mr.outputs['Result']), bg.inputs['Color'])
lp = nt.nodes.new('ShaderNodeLightPath'); mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'FLOAT'; L(lp.outputs['Is Glossy Ray'], mx.inputs[0]); mx.inputs[2].default_value = .25; mx.inputs[3].default_value = float(O.get('env', .55 if ICON == 'coal' else 1.6)); L(mx.outputs[0], bg.inputs['Strength'])

# frame everything automatically
sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = RX, RY, 100
bpy.context.view_layer.update(); dg = bpy.context.evaluated_depsgraph_get(); cl = []
for ob in sc.objects:
    if ob.type == 'MESH': cl += [ob.matrix_world @ Vector(c) for c in ob.evaluated_get(dg).bound_box]
lo = Vector([min(c[i] for c in cl) for i in range(3)]); hi = Vector([max(c[i] for c in cl) for i in range(3)]); mid = (lo + hi) / 2
cam = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', cam); sc.collection.objects.link(co); sc.camera = co; cam.lens = 85; cam.sensor_width = 36
vd = Vector((0, .10, 1) if ICON else (-.16, -.21, 1)).normalized(); xa = Vector((0, 1, 0)).cross(vd).normalized(); ya = vd.cross(xa); co.rotation_euler = Matrix((xa, ya, vd)).transposed().to_euler(); co.location = mid + vd * 20; bpy.context.view_layer.update()
from bpy_extras.object_utils import world_to_camera_view as w2c
pts = []
for ob in sc.objects:
    if ob.type == 'MESH' and ob.name[:4] not in ('glit', 'conf'): ev = ob.evaluated_get(dg); m_ = ev.to_mesh(); a = np.empty(len(m_.vertices) * 3, np.float32); m_.vertices.foreach_get('co', a); a = a.reshape(-1, 3)[::max(1, len(m_.vertices) // 900)]; pts += [ob.matrix_world @ Vector(v) for v in a]; ev.to_mesh_clear()
for _ in range(6):
    q = [w2c(sc, co, p) for p in pts]; x0, x1 = min(p.x for p in q), max(p.x for p in q); y0, y1 = min(p.y for p in q), max(p.y for p in q)
    dist = (co.location - mid).dot(vd); h = 2 * dist * math.tan(cam.angle_x / 2); v = h * RY / RX
    co.location += (co.matrix_world.to_3x3() @ Vector((((x0 + x1) / 2 - .5) * h, ((y0 + y1) / 2 - .5) * v, 0))); s_ = max(x1 - x0, y1 - y0) / float(O.get('fill', .968)); co.location += vd * dist * (s_ - 1); bpy.context.view_layer.update()
log('framed', [round(v, 3) for v in (x0, x1, y0, y1)])
ctr = Vector((mid.x, mid.y, 0))
def area(loc, size, energy, col):
    li = bpy.data.lights.new('a', 'AREA'); li.energy = energy; li.color = col; li.shape = 'RECTANGLE'; li.size, li.size_y = size; ob = bpy.data.objects.new('a', li); sc.collection.objects.link(ob); ob.location = ctr + Vector(loc); ob.rotation_euler = (ctr - ob.location).to_track_quat('-Z', 'Y').to_euler()
area((-7, -5.5, 6), (3.5, 3.5), float(O.get('key', 60 if ICON == 'coal' else 200 if ICON else 480)), (1, .50, .18)); area((1, 3.5, 9), (7, 4), 330, (1, .95, .90)); area((6.5, 7, -2.5), (6, 3), 1500, (.36, .56, 1)); area((-4, 8, 2.5), (6, 2), 380, (.70, .84, 1))

for ob in sc.objects:
    if 'layer' in ob and LAYER != 'both' and ob['layer'] != LAYER: ob.visible_camera = False
sc.render.engine = 'CYCLES'; cy = sc.cycles; cy.samples = SAMPLES; cy.use_denoising = True; cy.denoiser = 'OPENIMAGEDENOISE'; cy.denoising_input_passes = 'RGB_ALBEDO'; cy.denoising_prefilter = 'ACCURATE'; cy.use_adaptive_sampling = O.get('dev') == 'cpu'; cy.adaptive_threshold = .03; cy.max_bounces = 6; cy.sample_clamp_indirect = 6
pr = bpy.context.preferences.addons['cycles'].preferences
for t in (() if O.get('dev') == 'cpu' else ('OPTIX', 'CUDA')):
    try:
        pr.compute_device_type = t; pr.get_devices(); ds = [d for d in pr.devices if d.type == t]
        if ds:
            for d in pr.devices: d.use = d.type == t
            cy.device = 'GPU'; log('device', t); break
    except Exception as ex: log('no', t, ex)
sc.render.film_transparent = True; sc.view_settings.view_transform = O.get('view', 'Standard')
try: sc.view_settings.look = O.get('look', 'None')
except Exception as ex: log(ex)
sc.view_settings.exposure = float(O.get('exp', 0)); sc.render.image_settings.file_format = 'WEBP' if OUT.endswith('webp') else 'PNG'; sc.render.image_settings.color_mode = 'RGBA'; sc.render.image_settings.quality = int(O.get('q', 96)); sc.render.filepath = OUT
bpy.ops.render.render(write_still=True); log('DONE', OUT)

if 'js' in O:                              # where things are, in percent of the picture
    def box_of(vs): q = [w2c(sc, co, v) for v in vs]; return [round(100 * min(p.x for p in q), 1), round(100 - 100 * max(p.y for p in q), 1), round(100 * max(p.x for p in q), 1), round(100 - 100 * min(p.y for p in q), 1)]
    V3 = lambda p, z=0: Vector((p.x * U, p.y * U, z * U)); t1 = [V3(W(X1 + x, y)) for x in (0, n1 * K1) for y in (Y1, TOP)]; t2 = [V3(W(x, y), 10) for x in (0, W2) for y in (0, 100 * K2 * KY)]
    for ob in sc.objects:
        if ob.get('layer') == '1' or ob.name[:4] in ('glit', 'conf'): ob.visible_camera = False
    import os, tempfile
    w_, h_ = 280, round(280 * RY / RX); sc.render.resolution_x, sc.render.resolution_y = w_, h_; cy.samples = 6; cy.use_denoising = False; tmp = os.path.join(tempfile.gettempdir(), 'logo-split-%d.png' % os.getpid()); sc.render.filepath = tmp; sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGBA'
    bpy.ops.render.render(write_still=True); im = bpy.data.images.load(tmp); al = np.array(im.pixels[:], np.float32).reshape(h_, w_, 4)[::-1, :, 3] > .5; os.remove(tmp)
    line = []; last = None
    for x in range(0, w_ + 1, 7):
        col = al[:, max(0, x - 1):min(w_, x + 2)].any(axis=1); y = int(np.argmax(col)) if col.any() else None; line.append([x / w_ * 100, None if y is None else y / h_ * 100])
    known = [q for q in line if q[1] is not None]
    for q in line:
        if q[1] is None: q[1] = min(known, key=lambda k: abs(k[0] - q[0]))[1]
    pt = ', '.join('%.1f%% %.1f%%' % (x, y) for x, y in line); rv = ', '.join('%.1f%% %.1f%%' % (x, y) for x, y in reversed(line))
    js = '// Written by assets/ui/src/logo.py together with logo.webp. Boxes are [left, top, right, bottom] in percent of the picture.\nexport const LOGO = {\n  words: %s, w: %d, h: %d,\n  top: %s, bottom: %s,            // the lettering of each line\n  clipTop: \'polygon(0%% 0%%, 100%% 0%%, %s)\',\n  clipBottom: \'polygon(0%% 100%%, %s, 100%% 100%%)\',\n};\n' % (json.dumps(WORDS), RX, RY, box_of(t1), box_of(t2), rv, pt)
    open(O['js'] + '.tmp', 'w', encoding='utf8', newline='\n').write(js); os.replace(O['js'] + '.tmp', O['js']); log('wrote', O['js'])

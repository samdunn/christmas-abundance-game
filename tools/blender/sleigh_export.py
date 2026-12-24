# Takes a finished sleigh out of a Blender file for tools/hero-lod.mjs:  node tools/blend.mjs -b "<file>.blend" --python-exit-code 1 -P tools/blender/sleigh_export.py -- "<name of its empty>" <out.sleigh> [loose=<regular expression>] ...
# Everything below that empty is written piece by piece: position, normal, painted colour ("Pigment"), name and material, in the game's axes (x right, y up, -z ahead), metres of the source.
# Triangles nobody can ever see are left out (raw=...: not looked at, for pieces with very many triangles). A piece that moves in the game is named with loose=...: it hides nothing of the rest and nothing hides it. The file is only read, never saved.
# File: uint32 length of the JSON, JSON { name, pieces: [{ name, material, points, triangles, at }], materials }, then per piece float32 position, normal, colour (3 each) and uint32 corners.
import bpy, sys, re, json, struct, math
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

args = sys.argv[sys.argv.index('--') + 1:]; root = bpy.data.objects[args[0]]; out = args[1]; loose = [re.compile(a[6:]) for a in args[2:] if a.startswith('loose=')]; raw = [re.compile(a[4:]) for a in args[2:] if a.startswith('raw=')]
AX = np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0]], dtype=np.float64)   # Blender (x, y, z up) -> game (x, y up, z back)

def local(o):   # where a piece stands in its sleigh. The empty itself is parked and shrunk, so never the world matrix
    m = Matrix.Identity(4)
    while o is not None and o != root: m = o.matrix_parent_inverse @ o.matrix_basis @ m; o = o.parent
    return m
def below(o):
    for c in o.children: yield c; yield from below(c)

def looks(m):   # what the material says about itself
    r = {'name': m.name}; 
    if not m.node_tree: return r
    for n in m.node_tree.nodes:
        if n.type == 'BSDF_PRINCIPLED':
            for key, name in (('base', 'Base Color'), ('metal', 'Metallic'), ('rough', 'Roughness'), ('glow', 'Emission Color'), ('power', 'Emission Strength'), ('coat', 'Coat Weight'), ('clear', 'Transmission Weight'), ('sheen', 'Sheen Weight')):
                s = n.inputs.get(name)
                if s is None: continue
                v = s.default_value; r[key] = [round(x, 4) for x in v][:3] if hasattr(v, '__len__') else round(v, 4)
                if s.is_linked: r[key + '_from'] = s.links[0].from_node.type + ':' + s.links[0].from_socket.name
        elif n.type in ('TEX_NOISE', 'TEX_VORONOI', 'TEX_WAVE', 'TEX_BRICK', 'VALTORGB', 'MIX', 'BUMP', 'EMISSION', 'ATTRIBUTE', 'VERTEX_COLOR', 'MAPPING'):
            d = {i.name: ([round(x, 3) for x in i.default_value] if hasattr(i.default_value, '__len__') else round(i.default_value, 3)) for i in n.inputs if hasattr(i, 'default_value') and not i.is_linked and i.enabled and not isinstance(i.default_value, str)}
            if n.type == 'VALTORGB': d = [[round(e.position, 3)] + [round(x, 3) for x in e.color][:3] for e in n.color_ramp.elements]
            r.setdefault('nodes', []).append([n.type, d])
    return r

pieces, mats = [], {}
for o in sorted((c for c in below(root) if c.type == 'MESH'), key=lambda o: o.name):
    me = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh() if o.modifiers else o.data
    me.calc_loop_triangles(); m = local(o); M = np.array(m); n, nt = len(me.loops), len(me.loop_triangles)
    if not nt: continue
    P = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', P); P = P.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]
    N = np.empty(n * 3); me.corner_normals.foreach_get('vector', N); N = N.reshape(-1, 3) @ np.linalg.inv(M[:3, :3]); N /= np.maximum(1e-9, np.linalg.norm(N, axis=1, keepdims=True))
    V = np.empty(n, dtype=np.int32); me.loops.foreach_get('vertex_index', V); T = np.empty(nt * 3, dtype=np.int32); me.loop_triangles.foreach_get('loops', T)
    a = me.color_attributes.get('Pigment'); C = np.ones((n, 3))
    if a: c = np.empty(len(a.data) * 4); a.data.foreach_get('color', c); c = c.reshape(-1, 4)[:, :3]; C = c if a.domain == 'CORNER' else c[V]
    mi = np.empty(nt, dtype=np.int32); me.loop_triangles.foreach_get('material_index', mi)
    if np.linalg.det(M[:3, :3]) < 0: T = T.reshape(-1, 3)[:, [0, 2, 1]].ravel()
    for k in np.unique(mi):   # one piece for each material
        mt = o.material_slots[k].material if k < len(o.material_slots) else None; name = mt.name if mt else 'none'
        if mt and name not in mats: mats[name] = looks(mt)
        t = T.reshape(-1, 3)[mi == k].ravel(); rows = np.concatenate([P[V] @ AX.T, N @ AX.T, C], axis=1)[t]; key = np.round(np.concatenate([rows[:, :3] * 2e4, rows[:, 3:6] * 60, rows[:, 6:] * 200], axis=1)).astype(np.int64)
        _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); g = -1 if any(r.search(o.name) for r in raw) else next((i + 1 for i, r in enumerate(loose) if r.search(o.name)), 0)
        pieces.append({'name': o.name, 'material': name, 'group': g, 'rows': rows[first], 'tri': inv.reshape(-1, 3).astype(np.uint32)})

# what is buried under other pieces goes. Rays leave each triangle in all directions; if every one hits something, nobody sees it from anywhere
dirs = []
for i in range(48): u = (i + .5) / 48; r = math.sqrt(u); a = i * 2.39996; dirs.append((math.cos(a) * r, math.sin(a) * r, math.sqrt(max(0, 1 - u * .97))))
gone = 0
for g in sorted({p['group'] for p in pieces} - {-1}):
    L = [p for p in pieces if p['group'] == g]; vs, fs, o = [], [], 0
    for p in L: vs.append(p['rows'][:, :3]); fs.append(p['tri'].astype(np.int64) + o); o += len(p['rows'])
    tree = BVHTree.FromPolygons(np.concatenate(vs).tolist(), np.concatenate(fs).tolist(), all_triangles=True)
    for p in L:
        R, keep = p['rows'], np.ones(len(p['tri']), dtype=bool)
        for t, (i, j, k) in enumerate(p['tri']):
            a, b, c = Vector(R[i, :3]), Vector(R[j, :3]), Vector(R[k, :3]); n = (b - a).cross(c - a)
            if n.length < 1e-12: keep[t] = False; continue
            n.normalize(); x = n.orthogonal().normalized(); y = n.cross(x); m = (a + b + c) / 3; seen = False
            for s in (m, m.lerp(a, .8), m.lerp(b, .8), m.lerp(c, .8), m.lerp(a, .4), m.lerp(b, .4), m.lerp(c, .4), a.lerp(b, .5).lerp(m, .1), b.lerp(c, .5).lerp(m, .1), c.lerp(a, .5).lerp(m, .1)):   # long triangles are often only seen at one end
                s = s + n * 6e-4
                for d in dirs:
                    if tree.ray_cast(s, x * d[0] + y * d[1] + n * d[2], 30)[0] is None: seen = True; break
                if seen: break
            keep[t] = seen
        gone += int((~keep).sum()); p['tri'] = p['tri'][keep]

head = {'name': root.name, 'pieces': [], 'materials': mats}; body = []
for p in pieces:
    used, inv = np.unique(p['tri'], return_inverse=True); R = p['rows'][used] if len(used) else p['rows'][:0]
    if not len(used): continue
    lo, hi = R[:, :3].min(0), R[:, :3].max(0); head['pieces'].append({'name': p['name'], 'material': p['material'], 'points': len(R), 'triangles': len(p['tri']), 'at': [[round(float(x), 3) for x in lo], [round(float(x), 3) for x in hi]]})
    for a in (R[:, :3], R[:, 3:6], R[:, 6:]): body.append(a.astype('<f4').tobytes())
    body.append(inv.astype('<u4').tobytes())
J = json.dumps(head).encode(); J += b' ' * (-len(J) % 4)
with open(out, 'wb') as f: f.write(struct.pack('<I', len(J))); f.write(J); [f.write(b) for b in body]
print('SLEIGH', root.name, len(head['pieces']), 'pieces', sum(p['triangles'] for p in head['pieces']), 'triangles,', gone, 'hidden ones left out ->', out)

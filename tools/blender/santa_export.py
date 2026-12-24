"""The Santas: from the Blender file to the game. The models are not made here: they are Classic-Santa-r01, Buff-Santa-r01 and World-Tour-Santas-r01 (the .blend files are not in the repo), this only decides how their
materials look in the game's light, bakes the soft contact shadows and packs the .glb. Adapted from the export_game.py that came with each model.
  blender -b "Classic Santa.blend" --python-exit-code 1 -P tools/blender/santa_export.py -- --out <game>/assets/santa.glb     then: node tools/hero-lod.mjs santa
  blender -b "Buff Santa.blend" --python-exit-code 1 -P tools/blender/santa_export.py -- --out <game>/assets/santas/buff.glb           then: node tools/hero-lod.mjs santa:buff
  blender -b "Saint Cinder + The Coal Express.blend" --python-exit-code 1 -P tools/blender/santa_export.py -- --out <game>/assets/santas/hell.glb     then: node tools/hero-lod.mjs santa:hell   (Special-Deliveries-r01, also moon, elfvillage, heaven)
  blender -b "Boston Santa.blend" --python-exit-code 1 -P tools/blender/santa_export.py -- --out <game>/assets/santas/boston.glb      then: node tools/hero-lod.mjs santa:boston   (the same for the other six)
"""
import bpy, numpy as np, json, struct, time, os, sys
from pathlib import Path
from mathutils.bvhtree import BVHTree
from mathutils import Vector
T0=time.time()
F=np.float32
sat=lambda v:np.clip(v,0.,1.)
lin=lambda c:c
if 'skeleton' not in globals():
    ROOT=Path(bpy.data.filepath).parent
    rig=bpy.data.objects['Santa']
    meshes=[o for o in bpy.data.objects if o.type=='MESH' and o.parent==rig and not o.get('Presentation')]
    # Special-Deliveries-r01 (hell, moon, elfvillage, heaven) comes without that table: the materials it shares with the others are in santa_palette.json, its own are here:
    # shader family, roughness, metal, rim light, then for gear how much it glows (the other families keep the wind in that place)
    special=not rig.get('Game materials')
    palette=json.loads(rig['Game materials']) if not special else json.loads((Path(__file__).parent/'santa_palette.json').read_text())
    if special:
        for k,v in {'Apron':('gear',.58,0,.14),'Black horn':('gear',.34,.2,.3),'Coal red':('velvet',.8,0,.36),'Embers':('gear',.6,0,0,1.),'Ginger':('gear',.58,0,.16),'Hide edge':('gear',.6,0,.12),'Oxblood':('velvet',.8,0,.36),'Patina':('gear',.38,.65,.2),
            'Silver':('gear',.21,.9,.22),'Aqua':('gear',.2,0,0,.85),'Berry':('gear',.2,0,0,.85),'Brushed':('gear',.3,.8,.2),'Bubble':('glass',.06,0,0),'Canvas':('velvet',.81,0,.3),'Iron':('gear',.43,.7,.16),'Pressure':('velvet',.79,0,.3),'Ribbon red':('gear',.33,.1,.2),
            'Bell':('gear',.25,.9,.24),'Fir':('velvet',.8,0,.4),'Hemlock':('velvet',.62,0,.36),'Jet':('gear',.31,.1,.1),'Rosewood':('gear',.45,.05,.18),'Silk':('gear',.34,.08,.2),'Satin':('gear',.34,.08,.2),
            'Seraph':('velvet',.81,0,.4),'Blue velvet':('velvet',.8,0,.4),'Polar':('gear',.6,0,.3),'Moonstone':('gear',.52,0,.3),'Lapis':('gear',.3,.18,.22),'Soft suede':('gear',.59,.01,.2),'Starlight':('gear',.33,.1,0,.9),'Halo':('gear',.24,.85,.1,.16),
            'Aurora':('gear',.24,.15,.18,.05),'Bloom':('gear',.3,.1,.18),'Butter':('gear',.3,.1,.18),'Cornflower':('gear',.3,.1,.18),'Grape':('gear',.3,.1,.18),'Mint':('gear',.3,.1,.18),'Sky blue':('gear',.28,.1,.18),'Tangerine peel':('gear',.3,.1,.18)}.items():palette[k]=(v[0],'',v[1],v[2],v[3],v[4] if len(v)>4 else 0)
        for o in meshes:   # anything nobody wrote down: read from its own shader
            mt=o.data.materials[0]
            if mt.name not in palette:
                s=next(n for n in mt.node_tree.nodes if n.type=='BSDF_PRINCIPLED').inputs;val=lambda n,d:d if s[n].is_linked else s[n].default_value
                palette[mt.name]=('velvet' if val('Sheen Weight',0)>.05 else 'gear','',val('Roughness',.5),val('Metallic',0),.2,0);print('NOT IN THE TABLE:',mt.name,palette[mt.name],o.name)
    skeleton={b.name:(b.parent.name if b.parent else None,np.array(b.head_local,F)) for b in [rig.data.bones[n] for n in json.loads(rig['Joint order'])]}
OUT=sys.argv[sys.argv.index('--out')+1] if '--out' in sys.argv else str(ROOT/'assets'/'santa.glb')
# material: shader family (None: as painted), colour gain, what else changes (r roughness, m metal, s rim light, w wind), ao how deep the contact shadows go
LOOK={'Shearling':('wool',(1.04,1.03,1.02),dict(r=.95,s=.6),.62),'Snow':('wool',(1.0,1.0,1.0),dict(r=.93,s=.66),.6),
'Claret velvet':(None,(1.34,1.2,1.12),dict(s=.5),.9),'Cap velvet':(None,(1.12,1.05,1.0),{},.9),'Trousers':(None,(1.3,1.2,1.12),{},.9),'Welt':(None,(1.05,1.0,1.0),dict(s=0.),.9),
'Pearl':(None,(1.02,1.02,1.02),{},.8),'Glacier':(None,(1.05,1.05,1.03),{},.8),'Ivory':(None,(1.03,1.03,1.03),{},.75),
'Gold':(None,(1.05,1.0,.94),dict(r=.22,m=.9),.8),'Brass':(None,(1.05,1.0,.92),dict(r=.26,m=.8),.8),'Antique':(None,(1.1,1.05,1.0),dict(m=.7),.8),'Amber':(None,(1.15,1.05,1.0),dict(r=.10,m=.42),.5),
'Enamel':(None,(1.22,1.24,1.3),{},.5),'Wrapping':(None,(.74,.66,.80),dict(m=0.,s=.12),.8),'Sable':(None,(.92,.92,1.0),dict(r=.6),.7),'Boot':(None,(1.1,1.1,1.16),dict(r=.36),.9),'Edge':(None,(1.05,1.0,1.0),dict(s=0.),.9),'Linen':(None,(1.05,1.0,1.0),dict(s=0.),.6)}
# only on the buff one: skin with a little more life in the light, leather that is not black, silver hair
LOOK.update({'Tan':(None,(1.0,1.03,1.10),dict(r=.47,s=.42),1.),'Fingertips':(None,(1.02,1.0,1.0),dict(r=.5),.8),'Cordovan':(None,(1.2,1.12,1.05),dict(r=.44),.8),'Chestnut':(None,(1.15,1.08,1.0),dict(r=.5),.8),'Silver':(None,(1.0,1.0,1.05),dict(s=.3),.3),'Smoke':(None,(1.08,1.12,1.2),dict(s=.35),.35)})
# the world tour outfits: dark cloth keeps enough colour to read at night, white cloth keeps its folds, tape and enamel shine
LOOK.update({k:(None,(g,g,g),dict(s=.42),.85) for k,g in {'Marine':1.3,'Midnight':1.75,'Damson':1.5,'Mulberry':1.5,'Ink':1.6,'Chocolate':1.45,'Highland':1.3,'Workshop':1.3,'Cardinal':1.2,'Scarlet':1.2,'Rubine':1.2,'Tangerine':1.12,'Raspberry':1.12,'Lagoon':1.1,'Wheat':1.1}.items()})
LOOK.update({k:('wool',(g,g,g),dict(r=.93,s=.5),.6) for k,g in {'Fleece red':1.15,'Punk':1.1,'Orange bobble':1.1}.items()})   # the bobbles
LOOK.update({'Chef white':(None,(1.06,1.05,1.04),dict(s=.3),.72),'Cotton':(None,(1.06,1.05,1.04),dict(s=.3),.72)})
LOOK.update({k:(None,(g,g,g),dict(r=r,s=.2),.85) for k,(g,r) in {'Onyx':(1.35,.42),'Racing':(1.45,.42),'Plum':(1.25,.4),'Deck':(1.5,.36),'Graphite':(1.4,.45),'Licorice':(1.4,.5),'Mahogany':(1.25,.42),'Russet':(1.2,.45),'Caramel':(1.15,.46),'Hide':(1.12,.5),'Honey':(1.08,.46),'Garnet':(1.15,.45)}.items()})
LOOK.update({'Nitro':(None,(1.5,1.4,1.4),dict(r=.2,m=.35,s=.3),.6),'Neon':(None,(1.1,1.1,1.1),dict(r=.24,m=.1),.4),'Ice':(None,(1.1,1.1,1.1),dict(r=.24,m=.1),.4),'Orchid':(None,(1.1,1.1,1.1),{},.5),'Arctic':(None,(1.1,1.1,1.1),{},.5),'Porcelain':(None,(1.1,1.05,1.05),dict(r=.18),.5),
'Reflector':(None,(.84,.86,.9),dict(r=.32,m=.6,s=.05),.6),'Safety':(None,(.86,.84,.8),dict(s=.05),.6),'Steel':(None,(1.05,1.05,1.05),dict(r=.26,m=.85),.7),'Chrome':(None,(1.05,1.05,1.05),dict(r=.22,m=.8),.6),'Bolt':(None,(1.2,1.2,1.2),{},.8),'Deer':(None,(1.25,1.2,1.15),dict(s=.35),.7),'Muzzle':(None,(1.05,1.04,1.02),dict(s=.35),.7)})
if special:
    LOOK={k:v for k,v in LOOK.items() if k not in('Silver','Cherry','Chestnut','Cordovan')}   # the same names mean something else here
    LOOK.update({'Coal red':(None,(1.25,1.12,1.08),dict(s=.46),.9),'Oxblood':(None,(1.45,1.25,1.2),dict(s=.42),.9),'Apron':(None,(1.3,1.22,1.18),{},.85),'Black horn':(None,(1.5,1.4,1.45),{},.7),'Ginger':(None,(1.08,1.04,1.0),{},.8),'Embers':(None,(1.25,1.0,.8),{},.12),
        'Pressure':(None,(1.05,1.05,1.06),{},.75),'Canvas':(None,(1.05,1.04,1.03),{},.75),'Fir':(None,(1.35,1.35,1.3),{},.85),'Hemlock':(None,(1.4,1.4,1.35),{},.85),'Jet':(None,(1.3,1.3,1.35),{},.7),'Aqua':(None,(1.,1.,1.),{},.1),'Berry':(None,(1.,1.,1.),{},.1),'Bubble':(None,(1.,1.,1.),{},0.),
        'Seraph':(None,(1.03,1.03,1.04),dict(s=.36),.8),'Polar':(None,(1.02,1.02,1.03),{},.95),'Moonstone':(None,(1.02,1.02,1.04),{},.95),'Lapis':(None,(1.3,1.3,1.3),{},.8),'Starlight':(None,(1.,1.,1.),{},0.),'Halo':(None,(1.08,1.02,.94),{},.1)})
BONES=skeleton;NAMES=list(BONES);IX={k:j for j,k in enumerate(NAMES)}
tour=special or any(o.get('Presentation') for o in bpy.data.objects)   # one of the world tour outfits
STRIPES=('Sleeve ','Peppermint twist','Stocking','Sash','Rainbow')
PARTS={k:[] for k in ['velvet','fur','skin','gear','wool','glass']}
occluders=[];polys=[]
for ob in meshes:
    me=ob.data
    mat='Halo' if special and ob.name in('Gilded halo','Inner edge') else me.materials[0].name;kind,h,r,m,soft,wind=palette[mat]
    kind2,gain,ch,deep=LOOK.get(mat,(None,(1.,1.,1.),{},1.));kind=kind2 or kind;r=ch.get('r',r);m=ch.get('m',m);soft=ch.get('s',soft);wind=ch.get('w',wind)
    count=len(me.vertices)
    P=np.empty((count,3),F);me.vertices.foreach_get('co',P.ravel())
    N=np.empty_like(P);me.vertices.foreach_get('normal',N.ravel())
    me.calc_loop_triangles()
    T=np.empty((len(me.loop_triangles),3),np.int32);me.loop_triangles.foreach_get('vertices',T.ravel())
    C=np.ones((count,4),F);me.color_attributes['Pigment'].data.foreach_get('color',C.ravel())
    C[:,:3]*=np.array(gain,F)
    if mat=='Embers':   # the glowing coal: the cracks live in a procedural texture there, here every other corner is hot
        hot=np.random.default_rng(7).random(count)<.5;C[:,:3]=np.where(hot[:,None],np.array([1.,.33,.045],F),np.array([.10,.03,.03],F))
    X=np.tile(np.array([r,m,soft,wind],F),(count,1))
    J=np.zeros((count,4),np.uint8);Wt=np.zeros((count,4),F)
    ix=[IX[g.name] for g in ob.vertex_groups]
    for j,v in enumerate(me.vertices):
        for k,e in enumerate(sorted(v.groups,key=lambda g:-g.weight)[:4]):
            J[j,k]=ix[e.group];Wt[j,k]=e.weight
    assert min(Wt.sum(1))>.95,ob.name
    Wt/=Wt.sum(1)[:,None]
    # Retain regular cross sections in patterned fabrics. The texture follows
    # the original ring order, so this path only applies to the supplied topology.
    tart=me.materials[0].name=='Highland' and ob.name.startswith(('Tailored body','Sleeve '))
    checker=me.materials[0].name=='Chef white' and ob.name.startswith('Trousers ')
    striped=me.materials[0].name=='Cotton' and ob.name.startswith('Trousers ')
    sleeve=ob.name.startswith('Sleeve ')
    nc=128 if checker or striped else 112 if sleeve else 228
    nr=109 if checker else 49 if striped else 81 if sleeve else 121
    if (tart or checker or striped) and len(P)==nc*nr:
        def repeat(n,off):return (np.arange(n)[:,None]+np.array(off)[None,:]).ravel()/n
        if tart:
            a=repeat(4 if sleeve else 10,[0,.35,.395,.57,.614,.658,.70,.956])
            b=repeat(3 if sleeve else 5,[0,.35,.395,.57,.614,.658,.70,.956])
            if '--phone' in sys.argv:a=repeat(3 if sleeve else 7,[0,.40,.50,.60,.90]);b=repeat(2 if sleeve else 4,[0,.40,.50,.60,.90])   # few enough points to keep every one
            b=np.r_[b,1]
        else:
            a=repeat(8 if checker else 9,[0,.48,.50,.98])
            b=np.r_[repeat(6,[0,.475,.50,.975]),1] if checker else np.linspace(0,1,20)
        rr=np.rint(b*(nr-1)).astype(int)
        cc=np.rint(a*nc).astype(int)%nc
        if tart or checker:
            # Spread crossings evenly along the cloth instead of along the dense rolled hem.
            body=P.reshape(nr,nc,3).mean(axis=1)
            vals=abs(body[:,0]) if sleeve else -body[:,2]
            rr=np.rint(np.interp(b, (vals-vals[0])/(vals[-1]-vals[0]), np.arange(nr))).astype(int)
            for i in range(1,len(rr)):rr[i]=max(rr[i],rr[i-1]+1)
            rr[-1]=nr-1
            for i in reversed(range(len(rr)-1)):rr[i]=min(rr[i],rr[i+1]-1)
        if tart:
            # points of our own between the rows, so every line is as wide as it was drawn (the rows are far apart where the skirt flares)
            up=np.maximum.accumulate(vals+np.arange(nr)*1e-6);at=np.interp(b,(up-up[0])/(up[-1]-up[0]),np.arange(nr));lo=np.minimum(at.astype(int),nr-2);mix=(at-lo)[:,None,None].astype(F)
            P0,N0=[q.reshape(nr,nc,3)[lo][:,cc]*(1-mix)+q.reshape(nr,nc,3)[lo+1][:,cc]*mix for q in (P,N)]
            rr=np.rint(at).astype(int)
        keep=(rr[:,None]*nc+cc).ravel()
        P,N,C,X,J,Wt=[q[keep].copy() for q in (P,N,C,X,J,Wt)]
        if tart:P=P0.reshape(-1,3).astype(F);N=N0.reshape(-1,3);N=(N/np.maximum(np.linalg.norm(N,axis=1,keepdims=True),1e-9)).astype(F)
        # Reserve a single 8-bit step of the finish channel to keep the weave crossings during reduction.
        X[:,0]=210/255
        rows,cols=len(rr),len(cc)
        x,y=np.meshgrid(np.arange(cols),np.arange(rows))
        def dye(rgb):return (np.array(list(bytes.fromhex(rgb)))/255.)**2.2
        if tart:
            z=np.array([1,1,2,0,0] if '--phone' in sys.argv else [1,1,0,0,2,2,0,0])
            u=z[x%len(z)];v=z[y%len(z)]
            rgb=np.where(((u==1)|(v==1))[...,None],dye('8b2421'),dye('153421'))
            rgb=np.where(((u==1)&(v==1))[...,None],dye('c13220'),rgb)
            rgb=np.where(((u==2)|(v==2))[...,None],dye('b4934d'),rgb)
        else:rgb=np.where((((x//2+(y//2 if checker else 0))%2)==0)[...,None],dye('302632' if checker else 'bf1021'),dye('ffebce'))
        C[:,:3]=rgb.reshape(-1,3)*np.array(gain,F)
        ii=np.arange(len(keep)).reshape(rows,cols)
        i=ii[:-1].ravel();j=np.roll(ii[:-1],-1,axis=1).ravel()
        tris=[np.stack([i,j,j+cols],-1),np.stack([i,j+cols,i+cols],-1)]
        for line in [ii[0,::-1],ii[-1]]:
            tris.append(np.stack([line[1:-1]*0+line[0],line[1:-1],line[2:]],-1))
        T=np.concatenate(tris).astype(np.int32)
        p0,p1,p2=P[T].transpose(1,0,2)
        if (np.cross(p1-p0,p2-p0)*N[T[:,0]]).sum()<0:T=T[:,::-1]
        print('Woven',ob.name,len(P),flush=True)
    if special and kind=='velvet' and ob.name.startswith(STRIPES) and C[:,:3].std(0).max()>.1:X[:,0]=209/255;print('Stripes',ob.name,flush=True)
    if ob.name.startswith(('Bistro apron','Apron pocket','Cable knit stocking')) and C[:,1].std()>.12:X[:,0]=209/255   # stripes: hero-lod keeps their edges
    # chest and arm hair (Buff-Santa-r01): fewer, broader tufts that survive the distance, and some silver in the skin below them
    if not special and ob.name.startswith('Silver ') and mat!='Reflector' and count%20==0:
        chosen=np.arange(0,count//20,7 if 'forearm' in ob.name else 6)
        keep=(chosen[:,None]*20+np.arange(20)).ravel()
        remap=np.full(count,-1,dtype=np.int32);remap[keep]=np.arange(len(keep))
        T=remap[T];T=T[(T>=0).all(axis=1)]
        P,N,C,X,J,Wt=[z[keep].copy() for z in [P,N,C,X,J,Wt]]
        rings=P.reshape(-1,5,4,3);mid=rings.mean(axis=2,keepdims=True)
        rings[:]=mid+3.05*(rings-mid)
        C[:,:3]=np.array([.90,.80,.77])
    elif mat=='Tan':
        x,d,y=(np.abs(P[:,0])*330,920+330*P[:,1],506-330*P[:,2])
        fade=lambda v:np.clip(v,0.,1.)
        if ob.name.startswith('Forearm'):
            brush=fade((x-252)/26)*fade((330-x)/17)*fade((272-y)/27)*.24
        elif ob.name.startswith('Torso'):
            brush=fade((x-12)/20)*fade((102-x)/24)*fade((d-988)/42)*np.exp(-((y-305+.40*x)/13)**2)*.16
        else:brush=np.zeros(len(P))
        C[:,:3]*=np.array([.87,.81,.91])
        C[:,:3]+=brush[:,None]*(np.array([.99,.87,.81])-C[:,:3])
    if kind!='glass' and not (ob.name.startswith('Silver ') and mat!='Reflector') and not any(i.startswith('prop') for i in [g.name for g in ob.vertex_groups]):
        polys.extend((T+len(occluders)).tolist());occluders.extend(P.tolist())
    PARTS[kind].append((P,N,T,C[:,:3],X,J,Wt,deep));print(ob.name,'|',mat,'|',kind,len(T))
# Transfer soft contact shading into game colours. Studio shaders stay editable.
ao_samples=int(sys.argv[sys.argv.index('--ao')+1]) if '--ao' in sys.argv else 24
if ao_samples:
    tree=BVHTree.FromPolygons(occluders,polys,all_triangles=True)
    for mk,group in PARTS.items():
        for P,N,T,C,X,J,Wt,deep in group:
            n=len(P)
            u=np.cross(N,np.where(abs(N[:,2:3])<.82,[0,0,1],[0,1,0]))
            u/=np.maximum(np.linalg.norm(u,axis=1,keepdims=True),1.e-10)
            v=np.cross(N,u)
            occ=np.zeros(n);origins=[Vector(x) for x in P+N*.0015]
            for j in range(ao_samples):
                r=((j+.5)/ao_samples)**.5;theta=2.39996*j
                rays=N*(1-r*r)**.5+r*(u*np.cos(theta)+v*np.sin(theta))
                for ii,(pos,d) in enumerate(zip(origins,rays.tolist())):
                    hit=tree.ray_cast(pos,Vector(d),.14)[3]
                    if hit!=None:occ[ii]+=(1.-hit/.14)**.78
            occ/=ao_samples
            for _ in range(2):
                idx=T.ravel();sums=np.bincount(idx,weights=np.repeat(occ[T].mean(1),3),minlength=n)
                occ=.55*occ+.45*sums/np.maximum(1,np.bincount(idx,minlength=n))
            if tour and mk=='velvet':deep=deep*(1-.6*sat(C.min(1)))[:,None]   # pale cloth throws the light back: a white coat is not grey under the beard
            C*=((1-.64*deep*occ[:,None])**1.68)
            if mk in('fur','wool'):C*=np.array([.85,.83,.86])
            if mk=='velvet':C*=.85
            if mk=='skin':C*=1.04
            if mk=='gear' and X[0,0]<.18:C*=1.24
    del tree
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
PARTS={k:L for k,L in PARTS.items() if L}   # an outfit without wool has four materials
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
g = {'asset': {'version': '2.0', 'generator': Path(bpy.data.filepath).stem + ' | Christmas Abundance / Blender'}, 'extensionsUsed': ['KHR_mesh_quantization'], 'extensionsRequired': ['KHR_mesh_quantization'], 'scene': 0, 'scenes': [{'nodes': top}], 'nodes': nodes, 'meshes': meshes, 'materials': mats, 'skins': [sk], 'accessors': acc, 'bufferViews': views, 'buffers': [{'byteLength': len(buf)}]}
j = json.dumps(g, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4)
while len(buf) % 4: buf.append(0)
data = struct.pack('<III', 0x46546C67, 2, 28 + len(j) + len(buf)) + struct.pack('<II', len(j), 0x4E4F534A) + j + struct.pack('<II', len(buf), 0x004E4942) + bytes(buf)
open(OUT + '.tmp', 'wb').write(data); os.replace(OUT + '.tmp', OUT); print(f'TOTAL {tot} tris, {len(NAMES)} bones, {len(data)/1e6:.2f} MB, {time.time()-T0:.1f}s ->', OUT)


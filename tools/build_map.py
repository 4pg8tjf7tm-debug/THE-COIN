#!/usr/bin/env python3
"""Construye el paquete local de Valladolid a partir de Overture Maps / OpenStreetMap.
Entrada: directorio con *.parquet (ver fetch_map.py). Salida: public/data/valladolid.bin + places.json
Formato: [uint32 LE longitud cabecera][cabecera JSON utf-8][relleno a 4][cuerpo binario]
Coordenadas en decímetros, relativas a la esquina SO de cada tesela (ENU local)."""
import sys, json, math, struct, collections
import numpy as np, pyarrow.parquet as pq, shapely, shapely.wkb
from shapely.geometry import box, Polygon, MultiPolygon, LineString, Point
from shapely.ops import unary_union
from shapely.strtree import STRtree
import mapbox_earcut as earcut
SRC, OUT = sys.argv[1], sys.argv[2]
LAT0, LON0 = 41.65230, -4.72450          # Plaza Mayor
R = math.radians
MLAT = 111132.92 - 559.82*math.cos(2*R(LAT0)) + 1.175*math.cos(4*R(LAT0))
MLON = 111412.84*math.cos(R(LAT0)) - 93.5*math.cos(3*R(LAT0))
TILE = 500.0
X0, Y0, X1, Y1 = -8500, -8500, 4500, 6000    # límites del área jugable (m)
AREA = box(X0, Y0, X1, Y1)
def load(t):
    tb = pq.read_table(f'{SRC}/{t}.parquet'); rows = tb.to_pylist(); out = []
    for r in rows:
        g = shapely.wkb.loads(r['geometry'])
        g = shapely.transform(g, lambda a: np.column_stack(((a[:,0]-LON0)*MLON, (a[:,1]-LAT0)*MLAT)))
        if not g.is_valid: g = g.buffer(0) if g.geom_type.endswith('Polygon') else g
        if g.intersects(AREA): r['g'] = g; r['src'] = (r['sources'] or [{}])[0].get('dataset'); out.append(r)
    return out
def name(r): return ((r.get('names') or {}).get('primary')) or None
seg = [r for r in load('segment') if r['src'] == 'OpenStreetMap']
lu, wat, land, infra, bld = (load(t) for t in ('land_use','water','land','infrastructure','building'))
print('segments', len(seg), 'buildings', len(bld), flush=True)

# --- Clasificación viaria -------------------------------------------------
W = dict(motorway=15, trunk=13, primary=11, secondary=10, tertiary=8.5, residential=6.5, unclassified=6,
         living_street=5.5, service=4, unknown=4, pedestrian=5, footway=2.2, path=1.8, cycleway=2.2, steps=2.4, track=3)
MAJOR = {'motorway','trunk','primary','secondary'}; MINOR = {'tertiary','residential','unclassified','living_street','service'}
PED = {'pedestrian','footway','path','steps'}
def denied(r):
    for a in r.get('access_restrictions') or []:
        if a.get('access_type') == 'denied' and not a.get('between'):
            w = a.get('when') or {}
            m = w.get('mode'); 
            if (not m or 'foot' in m) and not w.get('heading') and not w.get('using') and not w.get('during'): return True
    return False
def tunnel(r):
    for f in r.get('road_flags') or []:
        if 'is_tunnel' in (f.get('values') or []): return True
    return False
roads = [r for r in seg if r['subtype']=='road' and r['g'].geom_type=='LineString']
rails = [r for r in seg if r['subtype']=='rail']
def polys(g):
    if g.is_empty: return []
    if g.geom_type=='Polygon': return [g]
    if hasattr(g,'geoms'): return [p for q in g.geoms for p in polys(q)]
    return []
def grp(pred, extra=0, res=3):
    return [r['g'].buffer(W.get(r['class'],4)/2+extra, quad_segs=res) for r in roads if pred(r) and not tunnel(r)]
L = collections.OrderedDict()
isarea = lambda r: r['g'].geom_type.endswith('Polygon')
def lus(cls): return [r['g'] for r in lu if isarea(r) and r['class'] in cls]
waterpoly = [r['g'] for r in wat if isarea(r) and r['class'] not in ('swimming_pool','wastewater','spring')]
waterline = [r['g'].buffer({'river':12,'canal':5,'stream':2}.get(r['class'],1.2)) for r in wat if r['g'].geom_type.endswith('LineString') and r['class'] in ('canal','stream','river','ditch','drain')]
# las líneas de río que ya tienen superficie no deben ensancharla
wp = unary_union(waterpoly)
L['urban']  = lus({'residential','retail','commercial','industrial','school','college','university','hospital','clinic','kindergarten','garages'})
L['farm']   = lus({'farmland','orchard','meadow','plant_nursery','allotments','farmyard'})
L['scrub']  = [r['g'] for r in land if isarea(r) and r['class'] in ('scrub','heath','grassland','sand')]
L['wood']   = [r['g'] for r in land if isarea(r) and r['class'] in ('forest',)]
L['grass']  = lus({'grass','garden','greenfield','cemetery','golf_course','recreation_ground','flowerbed'}) + [r['g'] for r in land if isarea(r) and r['class']=='grass']
L['park']   = lus({'park','dog_park'})
L['pitch']  = lus({'pitch','playground','track','stadium'})
L['water']  = waterpoly + [g.difference(wp.buffer(3)) for g in waterline]
L['plaza']  = lus({'pedestrian','plaza'})
L['paths']  = grp(lambda r: r['class'] in ('footway','path','steps','cycleway','track') and r['subclass'] not in ('crosswalk','cycle_crossing'), 0, 1)
L['minorC'] = grp(lambda r: r['class'] in MINOR|{'pedestrian'}, 0.9)
L['majorC'] = grp(lambda r: r['class'] in MAJOR, 1.2)
L['minor']  = grp(lambda r: r['class'] in MINOR)
L['pedst']  = grp(lambda r: r['class']=='pedestrian')
L['major']  = grp(lambda r: r['class'] in MAJOR)
L['rail']   = [r['g'].buffer(1.3, cap_style='flat', quad_segs=1) for r in rails]
body = bytearray()
def put(arr):
    while len(body)%4: body.append(0)
    o = len(body); body.extend(arr.tobytes()); return o
def tri(ps, ox, oy, simp=0.0):
    V=[];I=[];n=0
    for p in ps:
        if simp: p = p.simplify(simp)
        for q in polys(p):
            if q.area < 1.0: continue
            rings=[np.asarray(q.exterior.coords)[:-1]]+[np.asarray(h.coords)[:-1] for h in q.interiors if len(h.coords)>3]
            v=np.vstack(rings); v=np.round((v-[ox,oy])*10)
            ends=np.cumsum([len(r) for r in rings]).astype(np.uint32)
            t=earcut.triangulate_float64(v, ends)
            V.append(v); I.append(t.astype(np.int64)+n); n+=len(v)
    if not n: return None
    return np.vstack(V), np.concatenate(I)
def putmesh(m):
    v,i=m; v=v.astype(np.int16)
    i=i.astype(np.uint16 if len(v)<65536 else np.uint32)
    return [put(v.ravel()), len(v), put(i), len(i), i.itemsize]
nx, ny = int((X1-X0)/TILE), int((Y1-Y0)/TILE)
tiles = {f'{ix},{iy}':{'l':{}} for ix in range(nx) for iy in range(ny)}
overview={}
for k,gs in L.items():
    gs=[g for g in gs if not g.is_empty]; tree=STRtree(gs)
    simp = 0.35 if k in ('minor','major','pedst','minorC','majorC','paths','rail') else 0.5
    for ix in range(nx):
        for iy in range(ny):
            b=box(X0+ix*TILE,Y0+iy*TILE,X0+(ix+1)*TILE,Y0+(iy+1)*TILE)
            idx=tree.query(b)
            if not len(idx): continue
            u=unary_union([gs[i].intersection(b) for i in idx])
            m=tri(polys(u.simplify(simp)),X0+ix*TILE,Y0+iy*TILE)
            if m: tiles[f'{ix},{iy}']['l'][k]=putmesh(m)
    if k in ('urban','farm','wood','park','grass','water','scrub'):
        u=unary_union([g.buffer(1) for g in gs]).simplify(6).intersection(AREA)
        ps=[p for p in polys(u) if p.area>900]
        overview[k]=ps
    print(k,len(gs),flush=True)
def ovroads(cls,w): return polys(unary_union([r['g'].simplify(5).buffer(w,quad_segs=1) for r in roads if r['class'] in cls and not tunnel(r)]).simplify(2).intersection(AREA))
overview['minor']=ovroads({'tertiary'},7)+ovroads({'residential','unclassified','living_street'},4); overview['major']=ovroads(MAJOR,12); 
overview['rail']=polys(unary_union([r['g'].simplify(4).buffer(3,quad_segs=1) for r in rails]).intersection(AREA))
OV={}
for k,ps in overview.items():        # coordenadas en metros
    m=tri([shapely.transform(p,lambda a:a/10) for p in ps],0,0)
    if m: OV[k]=putmesh(m)
# --- Edificios -------------------------------------------------------------
byt=collections.defaultdict(list); real=simple=0
for r in bld:
    if not isarea(r) or r.get('is_underground') or r['src']=='Microsoft ML Buildings': continue
    h=r.get('height'); est=0
    if not h and r.get('num_floors'): h=r['num_floors']*3.1+0.6
    if not h:
        est=1; a=r['g'].area
        h={'industrial':8,'warehouse':8,'shed':3,'garage':3,'garages':3,'carport':3,'roof':4,'house':6.5,'detached':6.5,'terrace':7,'church':14,'apartments':15,'school':9}.get(r['class'], 4 if a<40 else 9)
    real+=1-est; simple+=est
    for p in polys(r['g'].simplify(0.3)):
        if p.area<8: continue
        c=p.representative_point(); ix,iy=int((c.x-X0)//TILE),int((c.y-Y0)//TILE)
        if 0<=ix<nx and 0<=iy<ny: byt[f'{ix},{iy}'].append((p,min(h,63),est,r.get('subtype')))
CAT={'industrial':1,'religious':2,'education':3,'civic':3,'medical':3,'entertainment':3}
for k,bs in byt.items():
    ix,iy=map(int,k.split(',')); ox,oy=X0+ix*TILE,Y0+iy*TILE
    V=[];rl=[];meta=[];I=[];n=0
    for p,h,est,st in bs:
        p=shapely.geometry.polygon.orient(p)
        rings=[np.asarray(p.exterior.coords)[:-1]]+[np.asarray(q.coords)[:-1] for q in p.interiors if len(q.coords)>3]
        v=np.round((np.vstack(rings)-[ox,oy])*10); 
        if np.abs(v).max()>32000: continue
        t=earcut.triangulate_float64(v,np.cumsum([len(r) for r in rings]).astype(np.uint32))
        V.append(v);I.append(t.astype(np.int64)+n)
        for j,rr in enumerate(rings): rl.append(len(rr)); meta += [int(h*4), (est<<7)|((1 if j else 0)<<6)|CAT.get(st,0)]
        n+=len(v)
    v=np.vstack(V).astype(np.int16);i=np.concatenate(I);i=i.astype(np.uint16 if n<65536 else np.uint32)
    tiles[k]['b']=[put(v.ravel()),n,put(i),len(i),i.itemsize,put(np.array(rl,np.uint16)),len(rl),put(np.array(meta,np.uint8))]
print('buildings real/simpl',real,simple)
trees=collections.defaultdict(list)
for r in land:
    if r['class']=='tree' and r['g'].geom_type=='Point':
        ix,iy=int((r['g'].x-X0)//TILE),int((r['g'].y-Y0)//TILE)
        trees[f'{ix},{iy}'].append((round((r['g'].x-X0-ix*TILE)*10),round((r['g'].y-Y0-iy*TILE)*10)))
for k,t in trees.items():
    if k in tiles: tiles[k]['t']=[put(np.array(t,np.int16).ravel()),len(t)]
# --- Rótulos ---------------------------------------------------------------
labels=[]
PR=dict(motorway=2,trunk=2,primary=2,secondary=2,tertiary=3,residential=4,living_street=4,pedestrian=3,unclassified=4)
bys=collections.defaultdict(list)
for r in roads:
    if name(r) and r['class'] in PR and not tunnel(r): bys[name(r)].append(r)
for nm,rs in bys.items():
    ls=shapely.line_merge(unary_union([r['g'] for r in rs])); ls=list(ls.geoms) if hasattr(ls,'geoms') else [ls]
    pr=min(PR[r['class']] for r in rs); placed=[]
    for l in sorted(ls,key=lambda g:-g.length):
        if l.length<28: continue
        n=max(1,int(l.length//320))
        for q in range(n):
            d=l.length*(q+.5)/n; p=l.interpolate(d); 
            if any(p.distance(o)<170 for o in placed): continue
            a=l.interpolate(max(0,d-12)); b=l.interpolate(min(l.length,d+12)); placed.append(p)
            labels.append([nm,round(p.x,1),round(p.y,1),round(math.atan2(b.y-a.y,b.x-a.x),3),pr,round(min(l.length,400))])
seen=set()
def plab(rows,pr,mina=0):
    for r in sorted(rows,key=lambda r:-r['g'].area):
        nm=name(r)
        if nm and nm not in seen and r['g'].area>=mina: seen.add(nm); c=r['g'].representative_point(); labels.append([nm,round(c.x,1),round(c.y,1),None,pr,round(r['g'].area**.5)])
plab([r for r in lu if isarea(r) and r['class'] in ('park',)],1,600)
plab([r for r in lu if isarea(r) and r['class'] in ('plaza','pedestrian')],1)
plab([r for r in wat if isarea(r) and r['class'] in ('river','water','pond')],5,2000)
plab([r for r in bld if isarea(r) and r.get('subtype') in ('religious','civic','education','entertainment','transportation','medical')],6,250)
for r in pq.read_table(f'{SRC}/division_area.parquet').to_pylist():
    if r['subtype'] in('microhood','macrohood','locality') and name(r):
        g=shapely.wkb.loads(r['geometry']).representative_point(); x,y=(g.x-LON0)*MLON,(g.y-LAT0)*MLAT
        if X0<x<X1 and Y0<y<Y1: labels.append([name(r),round(x,1),round(y,1),None,0 if r['subtype']!='microhood' else 7,300])
hdr=dict(v=1,origin=[LAT0,LON0],m=[MLAT,MLON],tile=TILE,x0=X0,y0=Y0,nx=nx,ny=ny,tiles={k:t for k,t in tiles.items() if len(t)>1 or t['l']},ov=OV,
         stats=dict(segments=len(seg),buildings=real+simple,heights_real=real,heights_simplified=simple,trees=sum(map(len,trees.values())),labels=len(labels)),
         source='Overture Maps 2026-12-16.0 (OpenStreetMap ODbL 1.0; edificios IGN España CC BY 4.0)')
h=json.dumps(hdr,separators=(',',':')).encode(); h+=b' '*((4-(len(h)+4)%4)%4)
open(f'{OUT}/valladolid.bin','wb').write(struct.pack('<I',len(h))+h+bytes(body))
json.dump(labels,open(f'{OUT}/labels.json','w'),ensure_ascii=False,separators=(',',':'))
print('size',(len(h)+len(body))/1e6,'MB  labels',len(labels), hdr['stats'])

# --- Puntos seguros para tesoros ---------------------------------------------
DANGER=[]
for r in roads:
    c=r['class']; hw=W.get(c,4)/2
    if c in MAJOR: DANGER.append(r['g'].buffer(hw+7,quad_segs=2))
    elif c in ('tertiary','residential','unclassified','unknown'): DANGER.append(r['g'].buffer(hw+4.5,quad_segs=2))
    elif c in ('service','living_street'): DANGER.append(r['g'].buffer(hw+2.5,quad_segs=2))
    elif c in ('cycleway',): DANGER.append(r['g'].buffer(2.5,quad_segs=2))
    elif c=='steps' or r['subclass'] in ('crosswalk','cycle_crossing'): DANGER.append(r['g'].buffer(3,quad_segs=2))
DANGER+=[r['g'].buffer(18,quad_segs=2) for r in rails]
DANGER+=[g.buffer(9,quad_segs=2) for g in waterpoly]+[g.buffer(6,quad_segs=2) for g in waterline]
DANGER+=[r['g'].buffer(4,quad_segs=2) for r in wat if r['class'] in('swimming_pool','wastewater')]
DANGER+=[r['g'].buffer(2.5,quad_segs=2) for r in bld if isarea(r)]
BADLU={'school','kindergarten','college','university','hospital','clinic','military','industrial','construction','cemetery','quarry','landfill','railway','pitch','playground','track','stadium','farmland','farmyard','orchard','greenhouse_horticulture','plant_nursery','allotments','golf_course','driving_range','works','garages','brownfield','greenfield','traffic_island','flowerbed','driving_school','religious','education'}
DANGER+=[r['g'].buffer(2) for r in lu if isarea(r) and r['class'] in BADLU]
DANGER+=[r['g'].buffer(3,quad_segs=2) for r in infra if r['class'] in ('parking','parking_space','bridge','generator','transformer','storage_tank','power_tower','silo','substation','fountain','wall','fence')]
DANGER+=[r['g'].buffer(2) for r in roads if denied(r)]
dt=STRtree(DANGER); shapely.prepare(DANGER)
def okpt(ps):
    pts=shapely.points(ps); bad=np.unique(dt.query(pts,predicate='intersects')[0]); m=np.ones(len(ps),bool); m[bad]=False; return m
cands=[]   # (x,y,tipo) 0 parque 1 plaza 2 calle peatonal 3 senda
def grid(polyset,kind,step):
    u=unary_union(polyset).intersection(AREA)
    for p in polys(u):
        a,b,c,d=p.bounds; xs=np.arange(math.ceil(a/step)*step,c,step); ys=np.arange(math.ceil(b/step)*step,d,step)
        if not len(xs) or not len(ys): continue
        g=np.stack(np.meshgrid(xs,ys),-1).reshape(-1,2); g=g+ (np.random.default_rng(int(abs(a*7+b*13))).random(g.shape)-.5)*step*.7
        shapely.prepare(p); g=g[shapely.contains_xy(p,g[:,0],g[:,1])]
        if len(g): g=g[okpt(g)]; cands.extend((x,y,kind) for x,y in g)
parks=[r['g'].buffer(-2) for r in lu if isarea(r) and r['class']=='park']
pu=unary_union(parks); shapely.prepare(pu)
grid(parks,0,9)
grid([r['g'].buffer(-1.5) for r in lu if isarea(r) and r['class'] in('pedestrian','plaza')],1,6)
grid([r['g'].buffer(1.8,cap_style='flat') for r in roads if r['class']=='pedestrian' and not denied(r) and not tunnel(r)],2,5)
grid([r['g'].buffer(1.2,cap_style='flat') for r in roads if r['class'] in('footway','path') and r['subclass'] is None and not denied(r) and not tunnel(r)],3,7)
seen=set();C=[]
for x,y,k in cands:
    q=(int(x//4),int(y//4))
    if q in seen or not(X0<x<X1 and Y0<y<Y1): continue
    seen.add(q);C.append((x,y,k))
C=np.array(C); CELL=200.0
key=((C[:,0]-X0)//CELL).astype(int)*1000+((C[:,1]-Y0)//CELL).astype(int); order=np.lexsort((C[:,1],C[:,0],key)); C=C[order]; key=key[order]
rng=np.random.default_rng(7); cells={}; pts=[]
for k in np.unique(key):
    s=C[key==k]
    if len(s)<3: continue
    if len(s)>120: s=s[np.sort(rng.choice(len(s),120,replace=False))]
    cells[int(k)]=[len(pts),len(s)]
    pts+= [(int(round((x-X0)*10/2)),int(round((y-Y0)*10/2)),int(t)) for x,y,t in s]
P=np.array(pts); xy=P[:,:2].astype(np.uint32)   # unidades de 0,2 m
cb=xy.astype(np.uint32)
json.dump(dict(v=1,cell=CELL,x0=X0,y0=Y0,unit=.2,cells=cells,n=len(P)),open(f'{OUT}/safe.json','w'),separators=(',',':'))
rec=np.zeros((len(P),3),np.uint32); rec[:,:2]=cb; rec[:,2]=P[:,2]
packed=(rec[:,0]&0x1FFFF).astype(np.uint64)|((rec[:,1]&0x1FFFF).astype(np.uint64)<<17)|(rec[:,2].astype(np.uint64)<<34)
packed.astype('<u8').tofile(f'{OUT}/safe.bin')
print('safe points',len(P),'cells',len(cells),collections.Counter(P[:,2].tolist()))

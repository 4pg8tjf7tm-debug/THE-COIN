#!/usr/bin/env python3
"""Niveles de conjunto del mapa: 1 = comarca (0,16 x 0,20), 2 = región (0,64 x 0,80) y 3 = España entera. Mismo formato que las teselas de detalle.
Uso: general.py <salida> [procesos] [nivel ...]"""
import sys, os, math, json, time, collections, traceback
import numpy as np, shapely, pyarrow.parquet as pq
from shapely.strtree import STRtree
import teselas as T
from teselas import D, LAT0, LON0, Escritor, Q, anillos, partes, lineas, CLS, POLY
N1 = dict(n=1, th=.16, tw=.20, simp=7, area=2600, seg=5, w=['motorway','trunk','primary','secondary','tertiary','residential','unclassified','living_street','rail'])
N2 = dict(n=2, th=.64, tw=.80, simp=45, area=120000, seg=35, w=['motorway','trunk','primary','secondary'])
def cortar(g, tx, ty, w, h, n):
    '''Parte los polígonos por una cuadrícula: trozos pequeños se triangulan en un instante en el móvil.'''
    if n < 2 or not len(g): return g
    t = STRtree(g); o = []
    for i in range(n):
        for j in range(n):
            b = (tx+w*i/n, ty+h*j/n, tx+w*(i+1)/n, ty+h*(j+1)/n); k = t.query(shapely.box(*b))
            if len(k): r = partes(shapely.clip_by_rect(g[k], *b)); o.append(r[shapely.area(r) > 0] if len(r) else r)
    return np.concatenate(o) if o else g[:0]
def escribir(polys, vias, rot, tx, ty, w, h, simp, amin, seg, n=4):
    q = lambda c: np.round((c-[tx,ty])/[w,h]*Q).astype(np.int64); E = Escritor(); E.n(1); algo = False
    for k in POLY:
        g = polys.get(k); p = np.zeros(0,object)
        if g is not None and len(g):
            g = shapely.clip_by_rect(g, tx, ty, tx+w, ty+h); g = g[~shapely.is_empty(g)]
            if len(g): g = partes(np.array([shapely.simplify(shapely.union_all(shapely.buffer(partes(g), simp*.35, quad_segs=1)), simp)])); g = partes(shapely.clip_by_rect(g, tx, ty, tx+w, ty+h)); p = cortar(g[shapely.area(g) > amin], tx, ty, w, h, n) if len(g) else g
        if len(p): l, c, _ = anillos(p, q); E.n(len(l)); E.a(l); E.xy(c); algo = True
        else: E.n(0)
    C, G = [], []
    for k, g in vias:
        g = lineas(shapely.clip_by_rect(g, tx-w*.004, ty-h*.004, tx+w*1.004, ty+h*1.004))
        if not len(g): continue
        g = lineas(np.array([shapely.line_merge(shapely.multilinestrings(g))])); g = shapely.simplify(g, seg, preserve_topology=False); g = g[shapely.length(g) > seg*1.5]; C += [k]*len(g); G += list(g)
    if G: c, ci = shapely.get_coordinates(np.array(G,object), return_index=True); c = q(c); E.n(len(G)); E.a(C); E.a(np.bincount(ci, minlength=len(G))); E.xy(c); algo = True
    else: E.n(0)
    E.n(0); E.n(0); L = sorted([r for r in rot if tx <= r[1] < tx+w and ty <= r[2] < ty+h], key=lambda r: -r[4])[:900]; txt = '\n'.join(r[0] for r in L).encode(); E.n(len(L))
    if L: E.a(np.clip(q(np.array([[r[1],r[2]] for r in L])),0,Q-1)); E.a([0]*len(L)); E.a([r[3] for r in L]); E.a([min(4000,int(max(r[4],0)**.5)) for r in L]); E.n(len(txt)); E.a(np.frombuffer(txt,np.uint8)); algo = True
    E.n(0); E.n(0); return E.bytes() if algo else None
def proj(lon, lat, h): la = math.radians(lat+h/2); return 111412.84*math.cos(la)-93.5*math.cos(3*la), 111132.92-559.82*math.cos(2*la)+1.175*math.cos(4*la)
def capa(t, blks, lon, lat, MX, MY, cols):
    G = []; K = {c: [] for c in cols}
    for b in blks:
        tb = T.leer(t, b)
        if tb is None: continue
        g = T.geoms(tb); G.append(shapely.transform(g, lambda a: (a-[lon,lat])*[MX,MY]))
        for c in cols: K[c].append(T.col(tb, c))
    if not G: return np.zeros(0,object), {c: np.zeros(0,object) for c in cols}
    return np.concatenate(G), {c: np.concatenate(v) for c, v in K.items()}
def val(g): b = ~shapely.is_valid(g); g[b] = shapely.make_valid(g[b]); return g
def nivel1(blk):
    """Un bloque de detalle son 2 x 2 teselas de comarca."""
    t0 = time.time(); n = by = 0
    try:
        bx, yy = divmod(blk, 1000); lon, lat = LON0+bx*.4, LAT0+yy*.32; MX, MY = proj(lon, lat, .32); ar = lambda g: np.isin(shapely.get_type_id(g),(3,6)); BB = [-200,-200,.4*MX+200,.32*MY+200]
        lg, lk = capa('land_use',[blk],lon,lat,MX,MY,['class']); dg, dk = capa('land',[blk],lon,lat,MX,MY,['class']); wg, wk = capa('water',[blk],lon,lat,MX,MY,['class']); sg, sk = capa('segment',[blk],lon,lat,MX,MY,['class','subtype','rf'])
        P = {}; mal = ['swimming_pool','sewage','spring','fish_pass','reflecting_pool','bay','strait','hot_spring']
        for k in POLY:
            if k in ('plaza','pitch'): continue
            l = [g[ar(g) & np.isin(c['class'], list(S.get(k,())))] for g, c, S in ((lg,lk,T.LU),(dg,dk,T.LAND)) if len(g)] if k != 'water' else ([wg[ar(wg) & ~np.isin(wk['class'], mal)], shapely.buffer(wg[~ar(wg) & np.isin(wk['class'],['river','canal'])], 9, quad_segs=1)] if len(wg) else [])
            if not l: continue
            g = np.concatenate(l); g = shapely.clip_by_rect(val(g), *BB); g = shapely.simplify(g[(shapely.area(g) > 500)], 3, preserve_topology=True); P[k] = val(g)
        cl = np.where(sk['subtype']=='rail','rail',sk['class']) if len(sg) else np.zeros(0,object); tun = np.array([bool(r) and 'is_tunnel' in r for r in sk['rf']],bool) if len(sg) else np.zeros(0,bool); li = shapely.get_type_id(sg)==1 if len(sg) else np.zeros(0,bool)
        for i in range(2):
            for j in range(2):
                X, Y = bx*2+i, yy*2+j
                if (X,Y) not in MASK1: continue
                V = [(CLS.index(c), sg[li & ~tun & (cl==c)]) for c in N1['w']] if len(sg) else []; w, h = .2*MX, .16*MY; d = escribir(P, V, [(a,(x-lon)*MX,(y-lat)*MY,p,z) for a,x,y,p,z in LUG if p<8 and lon-.01<x<lon+.41 and lat-.01<y<lat+.33], i*w, j*h, w, h, N1['simp'], N1['area'], N1['seg'])
                if d: os.makedirs(f'{OUT}/c/{X}', exist_ok=True); open(f'{OUT}/c/{X}/{Y}.bin','wb').write(d); n += 1; by += len(d)
    except Exception: print('FALLO', blk, traceback.format_exc()[-900:], flush=True)
    return blk, n, by, time.time()-t0
def nivel2(XY):
    t0 = time.time(); X, Y = XY; by = 0
    try:
        lon, lat = LON0+X*.8, LAT0+Y*.64; MX, MY = proj(lon, lat, .64); w, h = .8*MX, .64*MY; b = [int((X*2+i)*1000+Y*2+j) for i in range(2) for j in range(2)]; pr = lambda g: shapely.transform(g, lambda a: (a-[lon,lat])*[MX,MY]); caja = shapely.box(lon,lat,lon+.8,lat+.64); ar = lambda g: np.isin(shapely.get_type_id(g),(3,6))
        P = {}
        for k, ks in (('urban',('urban',)),('wood',('forest',)),('farm',('crop',)),('scrub',('shrub',))):
            tb = COV.get(X*1000+Y); 
            if tb is None: continue
            m = np.isin(tb[0], ks); g = pr(tb[1][m]); g = shapely.simplify(val(shapely.clip_by_rect(g,-300,-300,w+300,h+300)), 25); P[k] = val(g[shapely.area(g) > (15000 if k=='urban' else 60000)])
        wg, wk = capa('water', b, lon, lat, MX, MY, ['class']); 
        if len(wg): g = wg[ar(wg) & ~np.isin(wk['class'],['swimming_pool','sewage','spring','fish_pass','reflecting_pool','bay','strait','hot_spring'])]; g = val(shapely.clip_by_rect(g,-300,-300,w+300,h+300)); P['water'] = g[shapely.area(g) > 25000]
        sg, sk = capa('segment', b, lon, lat, MX, MY, ['class','subtype','rf']); V = []
        if len(sg): li = (shapely.get_type_id(sg)==1) & (sk['subtype']=='road'); V = [(CLS.index(c), sg[li & (sk['class']==c)]) for c in N2['w']]
        d = escribir(P, V, [(a,(x-lon)*MX,(y-lat)*MY,p,z) for a,x,y,p,z in LUG if z>=700 and lon<=x<lon+.8 and lat<=y<lat+.64], 0, 0, w, h, N2['simp'], N2['area'], N2['seg'])
        if d: os.makedirs(f'{OUT}/r/{X}', exist_ok=True); open(f'{OUT}/r/{X}/{Y}.bin','wb').write(d); by = len(d)
    except Exception: print('FALLO', XY, traceback.format_exc()[-900:], flush=True)
    return XY, 1, by, time.time()-t0
if __name__ == '__main__':
    import duckdb, multiprocessing as mp
    OUT = sys.argv[1]; N = int(sys.argv[2]); niv = [int(x) for x in sys.argv[3:]] or [1,2,3]; os.makedirs(OUT, exist_ok=True); c = duckdb.connect(); c.execute('set threads=2'); one = lambda s: shapely.from_wkb(c.sql(s).fetchall()[0][0])
    es0 = one(f"select ST_AsWKB(geometry) g from '{D}/division_area/*.parquet' where country='ES' and subtype='country' and is_land"); es = es0.simplify(.0005).buffer(.0015); shapely.prepare(es); m2 = lambda tw, th, nx, ny: (lambda g: [tuple(map(int,x)) for x in g[shapely.intersects(es, shapely.box(LON0+g[:,0]*tw, LAT0+g[:,1]*th, LON0+(g[:,0]+1)*tw, LAT0+(g[:,1]+1)*th))]])(np.array([(i,j) for i in range(nx) for j in range(ny)]))
    # Lugares: (nombre, lon, lat, prioridad, población)
    LUG = [(n,x,y,0 if st=='locality' else 7,(p or 0) if (p or 0)>0 else {'city':60000,'town':6000,'village':300}.get(k,40)) for n,x,y,st,k,p in c.sql(f"select names.primary,(bbox.xmin+bbox.xmax)/2,(bbox.ymin+bbox.ymax)/2,subtype,class,population from '{D}/division/*.parquet' where country='ES' and names.primary is not null and ((subtype='locality' and class in ('city','town','village')) or subtype in('macrohood'))").fetchall()]
    print(len(LUG),'lugares',flush=True); MASK1 = set(m2(.2,.16,125,108)); json.dump(dict(c=sorted(MASK1), r=m2(.8,.64,32,27)), open(f'{OUT}/mascara.json','w')); t0 = time.time(); tot = 0
    if 1 in niv:
        blks = sorted({(x//2)*1000+y//2 for x,y in MASK1})
        with mp.Pool(N, maxtasksperchild=6) as P:
            for k,(b,n,by,s) in enumerate(P.imap_unordered(nivel1, blks)):
                tot += by
                if k%20==0: print('n1',k,len(blks),b,n,round(by/1e6,2),'MB',round(s,1),'s | total',round(tot/1e6),'MB',round(time.time()-t0),'s',flush=True)
    if 2 in niv:
        cv = c.sql(f"select subtype, ST_AsWKB(geometry) g, bbox.xmin x0,bbox.ymin y0,bbox.xmax x1,bbox.ymax y1 from '{D}/land_cover/*.parquet' where cartography.min_zoom=8 and subtype in('urban','forest','crop','shrub') and (bbox.xmax-bbox.xmin)>.0008").to_arrow_table(); st = np.array(cv['subtype'].to_pylist(),object); g = shapely.from_wkb(cv['g'].to_numpy(zero_copy_only=False)); g = shapely.simplify(g,.00025,preserve_topology=True); tr = STRtree(g); COV = {}; print('cobertura',len(g),flush=True)
        for X,Y in m2(.8,.64,32,27): i = tr.query(shapely.box(LON0+X*.8,LAT0+Y*.64,LON0+(X+1)*.8,LAT0+(Y+1)*.64)); COV[X*1000+Y] = (st[i], g[i])
        tot = 0
        with mp.Pool(min(N,2), maxtasksperchild=8) as P:
            for k,(b,n,by,s) in enumerate(P.imap_unordered(nivel2, m2(.8,.64,32,27))):
                tot += by
                if k%20==0: print('n2',k,b,round(by/1e6,2),'MB',round(s,1),'s | total',round(tot/1e6),'MB',round(time.time()-t0),'s',flush=True)
    if 3 in niv:
        lon, lat, TW, TH = -19.2, 27.0, 24.0, 17.6; q = lambda x: x   # en grados: España entera cabe en una tesela
        land = [one(f"select ST_AsWKB(geometry) g from '{D}/division_area/*.parquet' where country='{k}' and subtype='country' and is_land") for k in ('ES','PT','FR','AD','MA','DZ')]; gb = shapely.from_wkb(np.array([r[0] for r in c.sql(f"select ST_AsWKB(geometry) g from '{D}/division_area/*.parquet' where subtype='county' and country='ES'").fetchall()],object))
        caja = shapely.box(lon,lat,lon+TW,lat+TH); mar = caja.difference(shapely.union_all([l.simplify(.004).buffer(.0005) for l in land])); fuera = shapely.union_all([l.simplify(.004) for l in land[1:]]).intersection(caja)
        wt = c.sql(f"select ST_AsWKB(geometry) g from '{D}/water/*.parquet' where class in('lake','reservoir','lagoon','river','water') and (bbox.xmax-bbox.xmin)*(bbox.ymax-bbox.ymin)>.0006 and ST_GeometryType(geometry)::varchar ilike '%polygon%'").fetchall() if False else []
        cv = c.sql(f"select subtype, ST_AsWKB(geometry) g from '{D}/land_cover/*.parquet' where cartography.min_zoom=8 and subtype in('urban','forest') and (bbox.xmax-bbox.xmin)>(case when subtype='urban' then .02 else .06 end)").to_arrow_table(); st = np.array(cv['subtype'].to_pylist(),object); g = val(shapely.simplify(shapely.from_wkb(cv['g'].to_numpy(zero_copy_only=False)),.005)); esm = es0.simplify(.002); shapely.prepare(esm); ok = shapely.intersects(esm, g); st, g = st[ok], g[ok]
        agua = [shapely.from_wkb(r[0]) for r in c.sql(f"select ST_AsWKB(geometry) g from '{D}/water/*.parquet' where class in('lake','reservoir','lagoon','river','water') and (bbox.xmax-bbox.xmin)*(bbox.ymax-bbox.ymin)>.0005").fetchall()]; agua = np.array([a for a in agua if a.geom_type in('Polygon','MultiPolygon')],object); agua = agua[shapely.intersects(esm, agua)]
        R = collections.defaultdict(list)
        for f in sorted(os.listdir(f'{D}/b_segment')):
            tb = pq.ParquetDataset(f'{D}/b_segment/{f}').read(columns=['class','g']); k = np.array(tb['class'].to_pylist(),object); m = np.isin(k,['motorway','trunk'])
            if m.any():
                gg = shapely.from_wkb(tb['g'].to_numpy(zero_copy_only=False)[m]); gg = shapely.simplify(gg,.0008)
                for z in ('motorway','trunk'): R[z] += list(gg[k[m]==z])
        V = [(CLS.index(z), (lambda a: a[shapely.intersects(esm, a)])(np.array(R[z],object))) for z in ('trunk','motorway')] + [(CLS.index('rail'), np.array([shapely.boundary(shapely.simplify(x,.004)) for x in gb],object))]
        d = escribir({'water': np.concatenate([[mar], shapely.simplify(agua,.002)]), 'wood': g[st=='forest'], 'urban': g[st=='urban'], 'farm': np.array([fuera],object)}, V, [(a,x,y,p,z) for a,x,y,p,z in LUG if p==0 and z>=9000], lon, lat, TW, TH, .005, .00025, .004, 24)
        open(f'{OUT}/es.bin','wb').write(d); print('n3',len(d)/1e6,'MB',round(time.time()-t0),'s',flush=True)

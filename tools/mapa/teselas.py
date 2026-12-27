#!/usr/bin/env python3
"""Teselas de detalle de toda España (0,04 x 0,05 grados) a partir de Overture Maps / OpenStreetMap, con sus puntos de búsqueda seguros.
Uso: teselas.py <salida> [procesos] [bloque ...]. Entrada: directorios b_* (ver partir.py). Formato: ver `Escritor`."""
import glob, sys, os, math, json, zlib, time, collections, traceback
import numpy as np, pyarrow.parquet as pq, shapely
from shapely.strtree import STRtree
D = '../es-datos'; LAT0, LON0, TH, TW, Q = 27.0, -20.0, .04, .05, 16384
CY, CX = 22, 20                      # celdas por tesela: unos 200 m de lado
POLY = ['urban','farm','scrub','wood','grass','park','pitch','water','plaza']
CLS = ['motorway','trunk','primary','secondary','tertiary','residential','unclassified','living_street','service','pedestrian','footway','path','steps','cycleway','track','rail']
W = dict(motorway=15, trunk=13, primary=11, secondary=10, tertiary=8.5, residential=6.5, unclassified=6, living_street=5.5, service=4, unknown=4, pedestrian=5, footway=2.2, path=1.8, cycleway=2.2, steps=2.4, track=3, bridleway=2, busway=6)
MAJOR = {'motorway','trunk','primary','secondary'}
LU = dict(urban={'residential','retail','commercial','industrial','school','college','university','hospital','clinic','kindergarten','garages'}, farm={'farmland','orchard','meadow','plant_nursery','allotments','farmyard','vineyard','greenhouse_horticulture'},
          grass={'grass','garden','greenfield','cemetery','golf_course','recreation_ground','flowerbed','village_green','fairway','green','grave_yard'}, park={'park','dog_park'}, pitch={'pitch','playground','track','stadium'}, plaza={'pedestrian','plaza'})
LAND = dict(scrub={'scrub','heath','grassland','sand','shrubbery','fell','bare_rock','shingle','beach'}, wood={'forest','wood'}, grass={'grass'})
BADLU = {'school','kindergarten','college','university','hospital','clinic','military','industrial','construction','cemetery','grave_yard','quarry','landfill','railway','pitch','playground','track','stadium','farmland','farmyard','orchard','vineyard','greenhouse_horticulture','plant_nursery','allotments','golf_course','driving_range','fairway','green','tee','bunker','rough','works','garages','brownfield','greenfield','traffic_island','flowerbed','driving_school','religious','education','aquaculture','salt_pond','water_park','theme_park','zoo','marina','resort','camp_site','animal_keeping','downhill','archaeological_site'}
BADINF = {'parking','parking_space','bridge','generator','transformer','storage_tank','power_tower','silo','substation','fountain','wall','fence','pier','quay','breakwater'}
CAT = {'industrial':1,'religious':2,'education':3,'civic':3,'medical':3,'entertainment':3}
HEI = {'industrial':8,'warehouse':8,'shed':3,'garage':3,'garages':3,'carport':3,'roof':4,'house':6.5,'detached':6.5,'terrace':7,'church':14,'cathedral':22,'apartments':15,'school':9}
class Escritor:
    """Todo son enteros de longitud variable (LEB128), comprimidos con deflate. Coordenadas: 1/16384 de tesela, en diferencias."""
    def __init__(s): s.p = []
    def n(s, *v): s.p.append(np.asarray(v, np.int64))
    def a(s, v): s.p.append(np.asarray(v, np.int64).ravel())
    def xy(s, c):
        if len(c): d = np.diff(c, axis=0, prepend=np.zeros((1,2),np.int64)); s.a(np.where(d<0, -d*2-1, d*2))
    def bytes(s):
        v = np.concatenate(s.p).astype(np.uint64); k = np.ones(len(v), np.int64)
        for b in (7,14,21,28,35): k += v >= (1<<b)
        o = np.concatenate([[0], np.cumsum(k)]); out = np.zeros(o[-1], np.uint8)
        for i in range(6):
            m = k > i
            if not m.any(): break
            out[o[:-1][m]+i] = ((v[m] >> np.uint64(7*i)) & np.uint64(127)).astype(np.uint8) | np.where(k[m] > i+1, 128, 0).astype(np.uint8)
        z = zlib.compressobj(9, zlib.DEFLATED, -15); return z.compress(out.tobytes()) + z.flush()
def geoms(tab):
    g = shapely.from_wkb(tab['g'].to_numpy(zero_copy_only=False)); return g
def leer(t, blk):
    p = f'{D}/b_{t}/blk={blk}'
    return pq.ParquetDataset(p).read() if os.path.isdir(p) else None
def col(t, k): return np.array(t[k].to_pylist(), object)
def partes(g):
    """Polígonos sueltos de una lista de geometrías cualesquiera."""
    if not len(g): return g
    p, _ = shapely.get_parts(g, return_index=True); t = shapely.get_type_id(p)
    if ((t==7)|(t==6)).any(): q = shapely.get_parts(p[(t==7)|(t==6)]); p = np.concatenate([p[(t!=7)&(t!=6)], q]); t = shapely.get_type_id(p)
    return p[t==3]
def lineas(g):
    if not len(g): return g
    p = shapely.get_parts(g); return p[shapely.get_type_id(p)==1]
def anillos(p, q):
    """Anillos → (longitudes con marca de hueco, coordenadas enteras, índice de polígono)."""
    r, ix = shapely.get_rings(p, return_index=True); hole = np.concatenate([[0], (ix[1:]==ix[:-1]).astype(int)]) if len(ix) else np.zeros(0,int)
    c, ci = shapely.get_coordinates(r, return_index=True); c = q(c); n = len(r)
    last = np.concatenate([ci[1:]!=ci[:-1],[True]]) if len(ci) else np.zeros(0,bool); keep = ~last       # el último punto repite el primero
    c, ci = c[keep], ci[keep]; dup = np.concatenate([[False], (np.abs(np.diff(c,axis=0)).sum(1)==0)&(ci[1:]==ci[:-1])]) if len(ci) else np.zeros(0,bool); c, ci = c[~dup], ci[~dup]
    ln = np.bincount(ci, minlength=n) if len(ci) else np.zeros(n,int); bad = ln < 3
    # si cae el contorno exterior caen también sus huecos
    dead = np.zeros((ix.max()+1) if n else 0, bool)
    if n: dead[ix[bad & (hole==0)]] = True; bad |= dead[ix]
    c = c[~bad[ci]] if n else c; return (ln[~bad]*2+hole[~bad]).astype(np.int64), c, ix[~bad]
def tesela(B, tx, ty, w, h):
    """B: capas del bloque ya en metros. (tx,ty): esquina de la tesela en metros; w,h: tamaño."""
    q = lambda c: np.round((c-[tx,ty])/[w,h]*Q).astype(np.int64); E = Escritor(); E.n(1); caja = shapely.box(tx,ty,tx+w,ty+h); hay = lambda t: t.query(caja)
    clip = lambda g, m=0: shapely.clip_by_rect(g, tx-m, ty-m, tx+w+m, ty+h+m); vacia = True
    for k in POLY:
        t, g = B['poly'][k]; i = np.sort(hay(t)); p = partes(clip(g[i])) if len(i) else g[:0]
        if len(p): p = p[shapely.area(p) > 6]
        if len(p): l, c, _ = anillos(p, q); E.n(len(l)); E.a(l); E.xy(c); vacia = False
        else: E.n(0)
    # --- vías
    i = np.sort(hay(B['rt'])); g = B['rg'][i]; cl = B['rc'][i]; ok = ~B['rtun'][i]; C, S, G = [], [], []
    for k, name in enumerate(CLS):
        m = ok & (cl == name) if name != 'unclassified' else ok & np.isin(cl, ['unclassified','busway','unknown'])
        if not m.any(): continue
        l = lineas(np.array([shapely.line_merge(shapely.multilinestrings(lineas(clip(g[m], 14))))])); l = shapely.simplify(l, .35, preserve_topology=False)
        for z in range(0, 1): C += [k]*len(l); G += list(l)
    if G:
        c, ci = shapely.get_coordinates(np.array(G,object), return_index=True); c = q(c); ln = np.bincount(ci, minlength=len(G)); E.n(len(G)); E.a(C); E.a(ln); E.xy(c); vacia = False
    else: E.n(0)
    # --- edificios
    i = np.sort(hay(B['bt'])); i = i[(B['bx'][i]>=tx)&(B['bx'][i]<tx+w)&(B['by'][i]>=ty)&(B['by'][i]<ty+h)]
    if len(i):
        p, ix = shapely.get_parts(B['bg'][i], return_index=True); m = (shapely.get_type_id(p)==3) & (shapely.area(p) > 14); p, ix = p[m], ix[m]
        o = np.lexsort((q(np.column_stack((shapely.get_x(shapely.centroid(p)),shapely.get_y(shapely.centroid(p)))))[:,0]//512, q(np.column_stack((shapely.get_x(shapely.centroid(p)),shapely.get_y(shapely.centroid(p)))))[:,1]//512)) if len(p) else np.zeros(0,int); p, ix = p[o], ix[o]
    else: p = np.zeros(0,object)
    if len(p):
        l, c, pi = anillos(p, q); ext = (l&1)==0; j = i[ix[pi[ext]]]; E.n(len(l)); E.a(l); E.a(np.clip(np.round(B['bh'][j]*2),2,250)); E.a(B['bc'][j]); E.xy(c); vacia = False
    else: E.n(0)
    # --- árboles
    i = hay(B['tt']); c = q(shapely.get_coordinates(B['tg'][i])) if len(i) else np.zeros((0,2),np.int64); c = c[((c>=0)&(c<Q)).all(1)]
    if len(c): c = c[np.lexsort((c[:,0], c[:,1]//700))]
    E.n(len(c)); E.xy(c)
    # --- rótulos
    L = []; rn = B['rn'][i2] if len(i2 := np.sort(hay(B['rt']))) else np.zeros(0,object); PR = dict(motorway=2,trunk=2,primary=2,secondary=2,tertiary=3,residential=4,living_street=4,pedestrian=3,unclassified=4)
    by = collections.defaultdict(list)
    for a, n in zip(i2, rn):
        if n and B['rc'][a] in PR and not B['rtun'][a]: by[n].append(a)
    for n, l in by.items():
        g = lineas(np.array([shapely.line_merge(shapely.multilinestrings(lineas(clip(B['rg'][l]))))])) if len(lineas(clip(B['rg'][l]))) else []
        pr = min(PR[B['rc'][a]] for a in l); put = []
        for z in sorted(g, key=lambda z: -z.length):
            if z.length < 28: continue
            k = max(1, int(z.length//320))
            for u in range(k):
                d = z.length*(u+.5)/k; P = z.interpolate(d)
                if any(math.hypot(P.x-o[0], P.y-o[1]) < 170 for o in put): continue
                a, b = z.interpolate(max(0,d-12)), z.interpolate(min(z.length,d+12)); put.append((P.x,P.y)); L.append((n, P.x, P.y, math.atan2(b.y-a.y,b.x-a.x) % math.pi, pr, min(z.length,400)))
    seen = set()
    for key, pr, mina in (('lpark',1,600),('lplaza',1,0),('lwater',5,2000),('lbuild',6,250)):
        t, g, n = B[key]; i = hay(t)
        for a in sorted(i, key=lambda a: -shapely.area(g[a])):
            if n[a] in seen or shapely.area(g[a]) < mina: continue
            c = shapely.point_on_surface(g[a])
            if tx <= c.x < tx+w and ty <= c.y < ty+h: seen.add(n[a]); L.append((n[a], c.x, c.y, None, pr, shapely.area(g[a])**.5))
    for n, x, y, pr in B['sitios']:
        if tx <= x < tx+w and ty <= y < ty+h: L.append((n, x, y, None, pr, 300))
    L.sort(key=lambda l: (l[4], -l[5])); L = L[:1400]; txt = '\n'.join(l[0].replace('\n',' ') for l in L).encode()
    E.n(len(L))
    if L: c = q(np.array([[l[1],l[2]] for l in L])); E.a(np.clip(c,0,Q-1)); E.a([0 if l[3] is None else 1+int(round(l[3]/math.pi*180))%180 for l in L]); E.a([l[4] for l in L]); E.a([min(4000,round(l[5])) for l in L]); E.n(len(txt)); E.a(np.frombuffer(txt,np.uint8)); vacia = False
    ns, nst = seguros(B, tx, ty, w, h, caja, q, E)
    return (None if vacia else E.bytes()), ns, nst
def seguros(B, tx, ty, w, h, caja, q, E):
    big = shapely.box(tx-30,ty-30,tx+w+30,ty+h+30); D1 = B['dg'][np.sort(B['dt'].query(big))]; D2 = B['eg'][np.sort(B['et'].query(big))]; t1, t2 = D1, D2
    def libre(t, pts):
        m = np.ones(len(pts), bool)
        # se pregunta desde los polígonos, que sí se preparan: con riberas y carreteras largas es decenas de veces más rápido
        if len(pts) and len(t): m[np.unique(STRtree(shapely.points(pts)).query(t, predicate='intersects')[1])] = False
        return m
    P = []; rng = np.random.default_rng(int(abs(tx*7+ty*13)) & 0xffffffff)
    for key, kind, step in (('spark',0,11),('splaza',1,7),('sped',2,6),('sfoot',3,9),('splaya',5,22)):
        t, g = B[key]; i = np.sort(t.query(caja))
        if not len(i): continue
        p = partes(shapely.clip_by_rect(g[i], tx, ty, tx+w, ty+h))
        if not len(p): continue
        b = shapely.bounds(p); a = [];  shapely.prepare(p)
        # un camino largo ocupa poco de su recuadro: se parte en cuadros de 160 m antes de sembrar
        g2, b2 = [], []
        for z, (x0,y0,x1,y1) in zip(p, b):
            if (x1-x0)*(y1-y0) < 60000 or (x1-x0)*(y1-y0) < 6*shapely.area(z): g2.append(z); b2.append((x0,y0,x1,y1)); continue
            G = np.array([(X,Y) for X in np.arange(math.floor(x0/160)*160, x1, 160) for Y in np.arange(math.floor(y0/160)*160, y1, 160)]); G = G[shapely.intersects(z, shapely.box(G[:,0],G[:,1],G[:,0]+160,G[:,1]+160))]
            for X, Y in G:
                k = shapely.clip_by_rect(z, X, Y, X+160, Y+160)
                if shapely.area(k) > 1: g2.append(k); b2.append(shapely.bounds(k))
        for z, (x0,y0,x1,y1) in zip(g2, b2):
            xs = np.arange(math.ceil(x0/step)*step, x1, step); ys = np.arange(math.ceil(y0/step)*step, y1, step)
            if not len(xs) or not len(ys): continue
            c = np.stack(np.meshgrid(xs,ys),-1).reshape(-1,2); c = c+(rng.random(c.shape)-.5)*step*.7; c = c[shapely.contains_xy(z, c[:,0], c[:,1])]
            if len(c): a.append(c)
        if a: a = np.concatenate(a); a = a[libre(t1, a)]; P.append(np.column_stack((a, np.full(len(a), kind))))
    out = 0; rec = []
    if P:
        P = np.concatenate(P); k = np.floor(P[:,0]/4).astype(np.int64)*4000037+np.floor(P[:,1]/4).astype(np.int64); P = P[np.sort(np.unique(k, return_index=True)[1])]
        c = q(P[:,:2]); m = ((c>=0)&(c<Q)).all(1); c, kd = c[m], P[m,2].astype(int); cell = (c[:,1]*CY//Q)*CX+(c[:,0]*CX//Q); o = np.lexsort((c[:,0],c[:,1],cell)); c, kd, cell = c[o], kd[o], cell[o]
        for u in np.unique(cell):
            s = np.nonzero(cell==u)[0]
            if len(s) < 3: continue
            if len(s) > 64: s = np.sort(rng.choice(s, 64, replace=False))
            rec.append((u, c[s], kd[s]))
    E.n(len(rec))
    if rec: E.a(np.diff([r[0] for r in rec], prepend=0)); E.a([len(r[1]) for r in rec]); E.xy(np.concatenate([r[1] for r in rec])); E.a(np.concatenate([r[2] for r in rec])); out = sum(len(r[1]) for r in rec)
    # --- aceras de cada calle con nombre
    i = np.sort(B['rt'].query(caja)); SC = {'residential','living_street','pedestrian','tertiary','secondary','primary','unclassified','footway','path','trunk'}
    i = np.array([a for a in i if B['rn'][a] and B['rc'][a] in SC and B['rs'][a] in (None,'sidewalk') and not B['rmal'][a]], int); calles = []
    if len(i):
        g = shapely.clip_by_rect(B['rg'][i], tx, ty, tx+w, ty+h); m = (shapely.length(g) > 6) & (shapely.get_type_id(g)==1); i, g = i[m], g[m]
    if len(i):
        L = shapely.length(g); n = np.maximum(1, (L//11).astype(int)); si = np.repeat(np.arange(len(g)), n); k = np.arange(len(si))-np.repeat(np.concatenate([[0],np.cumsum(n)[:-1]]), n); d = L[si]*(k+.5)/n[si]
        xy = lambda dd: shapely.get_coordinates(shapely.line_interpolate_point(g[si], dd)); O = xy(d); T = xy(np.minimum(L[si],d+1))-xy(np.maximum(0,d-1)); T /= np.maximum(1e-6, np.hypot(T[:,0],T[:,1]))[:,None]
        cl = B['rc'][i][si]; hw = np.array([(4 if c=='living_street' else W.get(c,4))/2 for c in cl]); ped = np.isin(cl, ['pedestrian','footway','path']); R = []
        for s in (-1,1):
            V = np.column_stack((-T[:,1],T[:,0]))*s; off = np.where(cl=='pedestrian',1.2,.5)
            R.append((np.nonzero(ped)[0], (O+V*off[:,None])[ped], np.where(cl[ped]=='pedestrian',2,3)))
            z = np.nonzero(~ped)[0]
            if not len(z): continue
            ray = shapely.linestrings(np.stack((O[z]+V[z]*(hw[z]+.6)[:,None], O[z]+V[z]*(hw[z]+13)[:,None]),1)); best = np.full(len(z), np.inf); pt = np.zeros((len(z),2))
            a, b = B['wt'].query(ray, predicate='intersects')
            if len(a):
                x = shapely.intersection(B['wg'][b], ray[a]); pp, pi = shapely.get_parts(x, return_index=True); mm = shapely.get_type_id(pp)==0; pp, pi = pp[mm], a[pi[mm]]; c = shapely.get_coordinates(pp); dd = np.hypot(*(c-O[z][pi]).T)
                for u in np.argsort(-dd): best[pi[u]] = dd[u]; pt[pi[u]] = c[u]
            far = ~np.isfinite(best); f = np.full(len(z), np.inf)
            if far.any():
                fz = np.nonzero(far)[0]; r2 = shapely.linestrings(np.stack((O[z][fz], O[z][fz]+V[z][fz]*22),1)); a, b = B['bt'].query(r2, predicate='intersects')
                if len(a): dd = shapely.distance(shapely.points(O[z][fz][a]), shapely.intersection(B['bg'][b], r2[a])); np.minimum.at(f, fz[a], dd)
                hz = hw[z]; ww = np.minimum(f-1.0, hz+2.4); good = far & np.isfinite(f) & (ww > hz+np.where(np.isin(cl[z], list(MAJOR)),1.5,.55)); pt[good] = O[z][good]+V[z][good]*ww[good][:,None]; best[good] = 1
            mm = np.isfinite(best); R.append((z[mm], pt[mm], np.full(mm.sum(), 4)))
        ix = np.concatenate([r[0] for r in R]); pt = np.concatenate([r[1] for r in R]); kd = np.concatenate([r[2] for r in R]); m = libre(t2, pt); ix, pt, kd = ix[m], pt[m], kd[m]; seg = si[ix]
        # tramos contiguos (menos de 60 m) con el mismo nombre = una calle
        nm = B['rn'][i]; par = np.arange(len(i)); 
        def raiz(a):
            while par[a] != a: par[a] = par[par[a]]; a = par[a]
            return a
        porn = collections.defaultdict(list)
        for a, u in enumerate(nm): porn[u].append(a)
        for u, l in porn.items():
            if len(l) > 1:
                tt = STRtree(g[l]); a, b = tt.query(g[l], predicate='dwithin', distance=60)
                for c, e in zip(a, b):
                    if c < e: par[raiz(l[c])] = raiz(l[e])
        gr = np.array([raiz(a) for a in range(len(i))]); base = np.zeros(len(i)); 
        for u in np.unique(gr):
            l = np.nonzero(gr==u)[0]; c = shapely.centroid(g[l]); o = l[np.lexsort((np.round(shapely.get_y(c),1), np.round(shapely.get_x(c),1)))]; base[o] = np.concatenate([[0], np.cumsum(L[o])[:-1]])
        pg = gr[seg]; pos = base[seg]+d[ix]; o = np.lexsort((pos, pg)); ix, pt, kd, pg = ix[o], pt[o], kd[o], pg[o]
        for u in np.unique(pg):
            m = pg==u; est = len(np.unique(ix[m]))*11
            if est < 18 or m.sum() < 2: continue
            c = q(pt[m]); z = ((c>=0)&(c<Q)).all(1)
            if z.sum() < 2: continue
            c = c[z]; ce = c.mean(0); calles.append((zlib.crc32(f"{nm[u]}|{int(ce[0]//150)}|{int(ce[1]//150)}|{int(tx//w)}|{int(ty//h)}".encode()), est, c, kd[m][z]))
    vistos = set(); calles = [c for c in calles if not (c[0] in vistos or vistos.add(c[0])) and len(c[2]) < 30000]
    E.n(len(calles))
    if calles: E.a([c[0] for c in calles]); E.a([c[1] for c in calles]); E.a([len(c[2]) for c in calles]); E.xy(np.concatenate([c[2] for c in calles])); E.a(np.concatenate([c[3] for c in calles]))
    return out, sum(len(c[2]) for c in calles)
def trozos(g, n=12):
    """Líneas largas en trozos de pocos vértices: las consultas dejan de recorrer la línea entera."""
    if not len(g): return g
    c, i = shapely.get_coordinates(g, return_index=True); L, I = [], []; e = np.nonzero(np.diff(i, prepend=-1))[0]; e = np.append(e, len(i)); k = 0
    for a, b in zip(e[:-1], e[1:]):
        for s in range(a, b-1, n): f = min(b, s+n+1); L.append(c[s:f]); I.append(np.full(f-s, k)); k += 1
    return shapely.linestrings(np.concatenate(L), indices=np.concatenate(I))
def cargar(blk):
    bx, by = divmod(blk, 1000); lonB, latB = LON0+bx*TW*8, LAT0+by*TH*8; la = math.radians(latB+TH*4); MY = 111132.92-559.82*math.cos(2*la)+1.175*math.cos(4*la); MX = 111412.84*math.cos(la)-93.5*math.cos(3*la)
    pr = lambda g: shapely.transform(g, lambda a: (a-[lonB,latB])*[MX,MY]); ar = lambda g: np.isin(shapely.get_type_id(g), (3,6)); BB = shapely.box(-60,-60,TW*8*MX+60,TH*8*MY+60)
    def capa(t):
        tb = leer(t, blk)
        if tb is None: return None, np.zeros(0,object)
        g = pr(geoms(tb)); bad = ~shapely.is_valid(g) & ar(g)
        if bad.any(): g[bad] = shapely.make_valid(g[bad])
        return tb, g
    B = {'poly':{}}; vac = np.zeros(0,object); S = lambda g: (STRtree(g), g)
    recorta = lambda g: shapely.clip_by_rect(g, -60, -60, TW*8*MX+60, TH*8*MY+60)
    lt, lg = capa('land_use'); lc = col(lt,'class') if lt else vac; la_ = ar(lg) if len(lg) else np.zeros(0,bool); ln = col(lt,'nm') if lt else vac
    dt, dg = capa('land'); dc = col(dt,'class') if dt else vac; da = ar(dg) if len(dg) else np.zeros(0,bool); wt, wg = capa('water'); wc = col(wt,'class') if wt else vac; wa = ar(wg) if len(wg) else np.zeros(0,bool); wn = col(wt,'nm') if wt else vac
    sel = lambda g, c, a, s: g[a & np.isin(c, list(s))] if len(g) else vac
    wpoly = wg[wa & ~np.isin(wc, ['swimming_pool','sewage','spring','fish_pass','reflecting_pool','bay','strait','hot_spring'])] if len(wg) else vac
    wl = ~wa & np.isin(wc, ['canal','stream','river','ditch','drain']) & np.isin(shapely.get_type_id(wg),(1,5)) if len(wg) else np.zeros(0,bool); wline = shapely.buffer(wg[wl], np.array([{'river':6,'canal':4,'stream':1.4}.get(c,1) for c in wc[wl]]), quad_segs=2) if wl.any() else vac
    for k in POLY:
        g = np.concatenate([sel(lg,lc,la_,LU.get(k,())), sel(dg,dc,da,LAND.get(k,()))]) if k != 'water' else np.concatenate([wpoly, wline])
        if len(g): g = recorta(g); g = g[~shapely.is_empty(g)]; g = shapely.simplify(g, .7, preserve_topology=True)
        B['poly'][k] = S(g)
    st, sg = capa('segment')
    if st is not None:
        sub = col(st,'subtype'); cl = col(st,'class'); ss = col(st,'subclass'); rf = col(st,'rf'); acc = col(st,'ar'); nm = col(st,'nm'); li = shapely.get_type_id(sg)==1; road = (sub=='road')&li; rail = (sub=='rail')&li; cl = np.where(rail,'rail',cl); keep = road|rail
        sg, cl, ss, rf, acc, nm, rail = sg[keep], cl[keep], ss[keep], rf[keep], acc[keep], nm[keep], rail[keep]
    else: sg = cl = ss = rf = acc = nm = vac; rail = np.zeros(0,bool)
    has = lambda f: np.array([bool(r) and f in r for r in rf], bool)
    def denied(a):
        if not a or 'denied' not in a: return False
        for r in json.loads(a):
            if r.get('access_type')=='denied' and not r.get('between'):
                w = r.get('when') or {}
                if (not w.get('mode') or 'foot' in w['mode']) and not w.get('heading') and not w.get('using') and not w.get('during'): return True
        return False
    tun, bri, den = has('is_tunnel'), has('is_bridge'), np.array([denied(a) for a in acc], bool)
    B.update(rg=sg, rc=cl, rs=ss, rn=nm, rtun=tun, rmal=tun|bri|den|rail, rt=STRtree(sg))
    walk = np.isin(cl,['footway','pedestrian']) & np.array([s in (None,'sidewalk') for s in ss],bool) & ~den & ~tun; B['wg'] = trozos(sg[walk]); B['wt'] = STRtree(B['wg'])
    bt, bg = capa('building')
    if bt is not None:
        src = col(bt,'src'); m = ar(bg) & (~np.isin(src, ['Microsoft ML Buildings','Google Open Buildings']) | (shapely.area(bg) > 60)); bg = bg[m]; h = bt['height'].to_numpy(zero_copy_only=False).astype(float)[m]; nf = bt['num_floors'].to_numpy(zero_copy_only=False).astype(float)[m]; bc = col(bt,'class')[m]; bs = col(bt,'subtype')[m]; bn = col(bt,'nm')[m]; bg = shapely.simplify(bg, .4, preserve_topology=True); A = shapely.area(bg)
        h = np.where(np.isnan(h)|(h<=0), nf*3.1+.6, h); est = np.array([HEI.get(c, 4 if a<40 else 9) for c,a in zip(bc,A)]) if len(bc) else np.zeros(0); h = np.where(np.isnan(h), est, h); b = shapely.bounds(bg) if len(bg) else np.zeros((0,4))
        B.update(bg=bg, bh=h, bc=np.array([CAT.get(s,0) for s in bs],int), bx=(b[:,0]+b[:,2])/2, by=(b[:,1]+b[:,3])/2, bt=STRtree(bg)); m = np.array([bool(n) and s in ('religious','civic','education','entertainment','transportation','medical') for n,s in zip(bn,bs)],bool) if len(bn) else np.zeros(0,bool); B['lbuild'] = (STRtree(bg[m]), bg[m], bn[m])
    else: B.update(bg=vac, bh=np.zeros(0), bc=np.zeros(0,int), bx=np.zeros(0), by=np.zeros(0), bt=STRtree(vac), lbuild=(STRtree(vac),vac,vac))
    tr = dg[(dc=='tree') & (shapely.get_type_id(dg)==0)] if len(dg) else vac; B['tg'] = tr; B['tt'] = STRtree(tr); nn = lambda n: np.array([bool(x) for x in n], bool)
    def lab(g, c, a, n, s): m = a & np.isin(c, list(s)) & nn(n) if len(g) else np.zeros(0,bool); return STRtree(g[m]), g[m], n[m]
    B['lpark'] = lab(lg,lc,la_,ln,{'park'}); B['lplaza'] = lab(lg,lc,la_,ln,{'plaza','pedestrian'}); B['lwater'] = lab(wg,wc,wa,wn,{'river','water','pond','lake','reservoir','lagoon'})
    B['sitios'] = [(n,(x-lonB)*MX,(y-latB)*MY,p) for n,x,y,p in SITIOS.get(blk,())]
    it, ig = capa('infrastructure'); ic = col(it,'class') if it else vac
    # --- zonas prohibidas: DG para parques, plazas y paseos (márgenes amplios); EG para aceras (márgenes de acera)
    r1 = np.zeros(len(cl)); r2 = np.zeros(len(cl)); cruce = np.isin(ss.astype(str), ['crosswalk','cycle_crossing']) if len(ss) else np.zeros(0,bool)
    for k, c in enumerate(cl):
        hw = W.get(c,4)/2
        if c=='rail': r1[k], r2[k] = 18, 14
        elif c in MAJOR: r1[k], r2[k] = hw+7, hw+1.4
        elif c in ('tertiary','residential','unclassified','unknown','busway'): r1[k], r2[k] = hw+4.5, hw+.5
        elif c=='service': r1[k], r2[k] = hw+2.5, hw+.6
        elif c=='living_street': r1[k], r2[k] = hw+2.5, 1.2
        elif c=='cycleway': r1[k], r2[k] = 2.5, 1.7
        elif c=='steps' or cruce[k]: r1[k], r2[k] = 3, 3
        if den[k]: r1[k] = max(r1[k],3); r2[k] = max(r2[k],hw+3)
        if bri[k] or tun[k]: r2[k] = max(r2[k],hw+3); r1[k] = max(r1[k],hw+2)
    f = lambda g, r, s=2: shapely.buffer(g, r, quad_segs=s) if len(g) else vac; badlu = sel(lg,lc,la_,BADLU); inf = ig[np.isin(ic, list(BADINF))] if len(ig) else vac; muro = np.isin(ic[np.isin(ic, list(BADINF))], ['fence','wall']) if len(ig) else np.zeros(0,bool); inf = np.where(muro & ar(inf), shapely.boundary(inf), inf) if len(inf) else inf; cliff = dg[dc=='cliff'] if len(dg) else vac; pool = wg[np.isin(wc,['swimming_pool','sewage'])] if len(wg) else vac
    B['dg'] = np.concatenate([f(sg[r1>0], r1[r1>0]), f(wpoly,9), f(wline,6), f(pool,4), f(B['bg'],2.5), f(badlu,2,1), f(inf,3), f(cliff,16)]); B['dt'] = STRtree(B['dg'])
    B['eg'] = np.concatenate([f(sg[r2>0], r2[r2>0]), f(wpoly,7), f(wline,4), f(B['bg'],.5,1), f(badlu,1,1), f(inf,1.5), f(cliff,12)]); B['et'] = STRtree(B['eg'])
    pk = sel(lg,lc,la_,{'park','village_green'}); pz = sel(lg,lc,la_,LU['plaza']); pl = sel(dg,dc,da,{'beach'})
    fit = lambda g: (lambda x: x[~shapely.is_empty(x)])(partes(recorta(g))) if len(g) else vac
    B['spark'] = S(fit(f(pk,-2))); B['splaza'] = S(fit(f(pz,-1.5))); B['splaya'] = S(fit(f(pl,-4))); ped = (cl=='pedestrian')&~den&~tun&~bri; foot = np.isin(cl,['footway','path'])&np.array([s is None for s in ss],bool)&~den&~tun&~bri
    # un sendero de monte sin nombre ni pueblo cerca no es sitio para buscar: solo cuentan los que pasan a menos de 250 m de un edificio
    if foot.any() and len(B['bg']): ff = np.nonzero(foot)[0]; near = np.unique(B['bt'].query(sg[ff], predicate='dwithin', distance=120)[0]); foot = np.zeros(len(cl),bool); foot[ff[near]] = True
    else: foot = np.zeros(len(cl),bool)
    fl = lambda g, r: shapely.buffer(g, r, cap_style='flat', quad_segs=2) if len(g) else vac
    B['sped'] = S(fit(fl(sg[ped],1.8))); B['sfoot'] = S(fit(fl(sg[foot],1.2))); return B, MX, MY
SITIOS = {}; OUT = ''; TODO = {}
def bloque(blk):
    t0 = time.time(); r = []
    try:
        B, MX, MY = cargar(blk); w, h = TW*MX, TH*MY; bx, by = divmod(blk,1000)
        for ix, iy in TODO[blk]:
            try: d, ns, nst = tesela(B, (ix-bx*8)*w, (iy-by*8)*h, w, h)
            except Exception: print('FALLO', ix, iy, traceback.format_exc()[-700:], flush=True); continue
            if d: os.makedirs(f'{OUT}/d/{ix}', exist_ok=True); open(f'{OUT}/d/{ix}/{iy}.bin','wb').write(d); r.append((ix,iy,len(d),ns,nst))
        open(f'{OUT}/hecho/{blk}.json','w').write(json.dumps(r))
    except Exception: print('FALLO BLOQUE', blk, traceback.format_exc()[-900:], flush=True)
    return blk, len(r), sum(x[2] for x in r), sum(x[3]+x[4] for x in r), time.time()-t0
if __name__ == '__main__':
    import duckdb, multiprocessing as mp
    OUT = sys.argv[1]; N = int(sys.argv[2]); solo = [int(b) for b in sys.argv[3:]]; os.makedirs(f'{OUT}/hecho', exist_ok=True); c = duckdb.connect()
    es = shapely.from_wkb(c.sql(f"select ST_AsWKB(geometry) g from '{D}/division_area/*.parquet' where country='ES' and subtype='country' and is_land").fetchall()[0][0]); es = es.simplify(.0005).buffer(.0015); shapely.prepare(es)
    for n, x, y, st, cla, pop in c.sql(f"select names.primary,(bbox.xmin+bbox.xmax)/2,(bbox.ymin+bbox.ymax)/2,subtype,class,population from '{D}/division/*.parquet' where country='ES' and names.primary is not null and (subtype in('macrohood','neighborhood','microhood') or (subtype='locality' and class is not null))").fetchall():
        SITIOS.setdefault(int((x-LON0)//(TW*8))*1000+int((y-LAT0)//(TH*8)), []).append((n, x, y, 0 if st=='locality' and cla!='hamlet' else 7))
    X = np.arange(0, 500); Y = np.arange(0, 430); g = np.array([(i,j) for i in X for j in Y]); bb = shapely.box(LON0+g[:,0]*TW, LAT0+g[:,1]*TH, LON0+(g[:,0]+1)*TW, LAT0+(g[:,1]+1)*TH); m = shapely.intersects(es, bb)
    for i, j in g[m]: TODO.setdefault(int(i//8)*1000+int(j//8), []).append((int(i),int(j)))
    todo = [b for b in (solo or TODO) if solo or not os.path.exists(f'{OUT}/hecho/{b}.json')]; todo.sort(key=lambda b: -sum(os.path.getsize(p) for p in glob.glob(f'{D}/b_building/blk={b}/*')))
    print('teselas', int(m.sum()), 'bloques', len(todo), flush=True); t0 = time.time(); tot = 0; k = 0
    # los bloques pesados se alternan con los ligeros para no llenar la memoria
    if not solo: a, b = todo[:len(todo)//2], todo[len(todo)//2:]; todo = [x for p in zip(a, b[::-1]) for x in p]+todo[2*(len(todo)//2):] if len(b)==len(a) else todo
    with mp.Pool(N, maxtasksperchild=4) as P:
        for blk, n, by, pts, s in P.imap_unordered(bloque, todo): tot += by; k += 1; print(k, len(todo), blk, n, 'teselas', round(by/1e6,2), 'MB', pts, 'puntos', round(s,1), 's | total', round(tot/1e6), 'MB', round(time.time()-t0), 's', flush=True)

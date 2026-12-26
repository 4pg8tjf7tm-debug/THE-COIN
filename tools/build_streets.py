#!/usr/bin/env python3
"""Puntos de búsqueda en las aceras de cada calle con nombre, a partir de Overture Maps / OpenStreetMap.
Uso: build_streets.py <directorio con *.parquet> <public/data>. Salida: streets.json + streets.bin

De dónde sale cada punto, por orden de preferencia:
 1. aceras, andenes y calles peatonales dibujados en el mapa;
 2. si la acera no está dibujada, la franja entre la calzada y la fachada más próxima (a un metro de la pared).
Se descarta todo lo que caiga en calzada, cruce, carril bici, vía de tren, agua, aparcamiento, edificio, recinto
restringido (colegio, hospital, obra, polígono industrial…) o tramo sin frente edificado."""
import sys, json, math, zlib, collections
import numpy as np, pyarrow.parquet as pq, shapely, shapely.wkb
from shapely.geometry import box, LineString
from shapely.ops import unary_union, linemerge
from shapely.strtree import STRtree
SRC, OUT = sys.argv[1], sys.argv[2]
LAT0, LON0 = 41.65230, -4.72450; R = math.radians
MLAT = 111132.92 - 559.82*math.cos(2*R(LAT0)) + 1.175*math.cos(4*R(LAT0)); MLON = 111412.84*math.cos(R(LAT0)) - 93.5*math.cos(3*R(LAT0))
X0, Y0, X1, Y1 = -8500, -8500, 4500, 6000; AREA = box(X0, Y0, X1, Y1); STEP = 9.0
def load(t):
    out = []
    for r in pq.read_table(f'{SRC}/{t}.parquet').to_pylist():
        g = shapely.wkb.loads(r['geometry']); g = shapely.transform(g, lambda a: np.column_stack(((a[:,0]-LON0)*MLON, (a[:,1]-LAT0)*MLAT)))
        if not g.is_valid: g = g.buffer(0) if g.geom_type.endswith('Polygon') else g
        if g.intersects(AREA): r['g'] = g; r['src'] = (r['sources'] or [{}])[0].get('dataset'); out.append(r)
    return out
seg = [r for r in load('segment') if r['src'] == 'OpenStreetMap']; lu, wat, infra, bld = (load(t) for t in ('land_use','water','infrastructure','building'))
W = dict(motorway=15, trunk=13, primary=11, secondary=10, tertiary=8.5, residential=6.5, unclassified=6, living_street=4, service=4, unknown=4, pedestrian=5, footway=2.2, path=1.8, cycleway=2.2, steps=2.4, track=3)
MAJOR = {'motorway','trunk','primary','secondary'}; area = lambda r: r['g'].geom_type.endswith('Polygon')
def denied(r): return any(a.get('access_type') == 'denied' and not a.get('between') and (lambda w: (not w.get('mode') or 'foot' in w['mode']) and not w.get('heading') and not w.get('using') and not w.get('during'))(a.get('when') or {}) for a in r.get('access_restrictions') or [])
def flag(r, f): return any(f in (x.get('values') or []) for x in r.get('road_flags') or [])
roads = [r for r in seg if r['subtype'] == 'road' and r['g'].geom_type == 'LineString']; rails = [r for r in seg if r['subtype'] == 'rail']
# --- zonas prohibidas -------------------------------------------------------
D = []
for r in roads:
    c = r['class']; hw = W.get(c, 4)/2
    if c in MAJOR: D.append(r['g'].buffer(hw+1.4, quad_segs=2))
    elif c in ('tertiary','residential','unclassified','unknown'): D.append(r['g'].buffer(hw+.5, quad_segs=2))
    elif c in ('service',): D.append(r['g'].buffer(hw+.6, quad_segs=2))
    elif c == 'living_street': D.append(r['g'].buffer(1.2, quad_segs=2))
    elif c == 'cycleway': D.append(r['g'].buffer(1.7, quad_segs=2))
    elif c == 'steps' or r['subclass'] in ('crosswalk','cycle_crossing'): D.append(r['g'].buffer(3, quad_segs=2))
    if denied(r) or flag(r, 'is_bridge') or flag(r, 'is_tunnel'): D.append(r['g'].buffer(hw+3, quad_segs=2))
D += [r['g'].buffer(14, quad_segs=2) for r in rails] + [r['g'].buffer(7, quad_segs=2) for r in wat if r['class'] != 'swimming_pool'] + [r['g'].buffer(.5, quad_segs=1) for r in bld if area(r)]
BAD = {'school','kindergarten','college','university','hospital','clinic','military','industrial','construction','cemetery','quarry','landfill','railway','pitch','playground','track','stadium','farmland','farmyard','orchard','greenhouse_horticulture','plant_nursery','allotments','golf_course','driving_range','works','garages','brownfield','greenfield','traffic_island','flowerbed','driving_school','religious','education'}
D += [r['g'].buffer(1) for r in lu if area(r) and r['class'] in BAD]
D += [r['g'].buffer(1.5, quad_segs=2) for r in infra if r['class'] in ('parking','parking_space','bridge','generator','transformer','storage_tank','power_tower','silo','substation','fountain','wall','fence')]
dt = STRtree(D); shapely.prepare(D)
def clear(ps): pts = shapely.points(ps); m = np.ones(len(ps), bool); m[np.unique(dt.query(pts, predicate='intersects')[0])] = False; return m
# --- frentes edificados y paseos dibujados ----------------------------------
B = [r['g'] for r in bld if area(r) and r['g'].area > 12]; bt = STRtree(B)
walk = [r for r in roads if (r['class'] in ('footway','pedestrian') and r['subclass'] in (None, 'sidewalk')) and not denied(r) and not flag(r, 'is_tunnel')]; WG = [r['g'] for r in walk]; wt = STRtree(WG)
def facade(a, b):
    l = LineString([a, b]); o = shapely.points(a); d = [o.distance(B[i].intersection(l)) for i in bt.query(l, predicate='intersects')]; return min(d) if d else None
# --- calles: mismo nombre y tramos contiguos ---------------------------------
CLS = {'residential','living_street','pedestrian','tertiary','secondary','primary','unclassified','footway','path','trunk'}; by = collections.defaultdict(list)
for r in roads:
    n = (r.get('names') or {}).get('primary')
    if n and r['class'] in CLS and r['subclass'] in (None, 'sidewalk') and not flag(r, 'is_tunnel') and not flag(r, 'is_bridge') and not denied(r): by[n].append(r)
streets = []; P = []; km = 0; src = collections.Counter()
for n, rs in sorted(by.items()):
    left = list(range(len(rs)))
    while left:                                   # grupos separados más de 60 m son calles distintas (pueblos vecinos)
        grp = [left.pop(0)]; k = 0
        while k < len(grp):
            near = [j for j in left if rs[j]['g'].distance(rs[grp[k]]['g']) < 60]; grp += near; left = [j for j in left if j not in near]; k += 1
        G = [rs[j] for j in grp]; cand = []; base = 0.0; stations = 0
        for r in sorted(G, key=lambda r: (round(r['g'].centroid.x, 2), round(r['g'].centroid.y, 2))):
            l, c = r['g'], r['class']; hw = W.get(c, 4)/2; L = l.length; m = max(1, int(L//STEP))
            for q in range(m):
                d = L*(q+.5)/m; p = l.interpolate(d); a = l.interpolate(max(0, d-1)); b = l.interpolate(min(L, d+1)); t = np.array([b.x-a.x, b.y-a.y]); t /= (np.hypot(*t) or 1); o = np.array([p.x, p.y]); got = []
                for s in (-1, 1):
                    v = np.array([-t[1], t[0]])*s
                    if c in ('pedestrian','footway','path'): got.append((o+v*(1.2 if c == 'pedestrian' else .5), 2 if c == 'pedestrian' else 3)); src['peatonal'] += 1; continue
                    ray = LineString([o+v*(hw+.6), o+v*(hw+13)]); hit = []
                    for i in wt.query(ray, predicate='intersects'): x = WG[i].intersection(ray); hit += [np.array(z.coords[0]) for z in (x.geoms if hasattr(x, 'geoms') else [x]) if z.geom_type == 'Point']
                    if hit: got.append((min(hit, key=lambda z: np.hypot(*(z-o))), 4)); src['acera dibujada'] += 1; continue
                    F = facade(o, o+v*22)
                    if F is None: continue
                    w = F-1.0 if F-1.0 < hw+2.4 else hw+2.4
                    if w > hw+(1.5 if c in MAJOR else .55): got.append((o+v*w, 4)); src['acera estimada'] += 1
                if got:
                    ok = clear(np.array([g[0] for g in got])); got = [(base+d, g[0], g[1]) for g, y in zip(got, ok) if y and X0 < g[0][0] < X1 and Y0 < g[0][1] < Y1]
                    if got: stations += 1; cand += got
            base += L
        L = stations*STEP
        if L < 18 or len(cand) < 2: continue
        cand.sort(key=lambda z: z[0]); u = unary_union([r['g'] for r in G]).centroid; km += L/1000
        streets.append((zlib.crc32(f"{n}|{round(u.x/40)}|{round(u.y/40)}".encode()), len(P), len(cand), round(L), n)); P += [(z[1][0], z[1][1], z[2]) for z in cand]
ids = [s[0] for s in streets]; assert len(set(ids)) == len(ids)
rec = np.array([[round((x-X0)*5), round((y-Y0)*5), t] for x, y, t in P], np.uint64)
(rec[:,0] | (rec[:,1] << np.uint64(17)) | (rec[:,2] << np.uint64(34))).astype('<u8').tofile(f'{OUT}/streets.bin')
json.dump(dict(v=1, x0=X0, y0=Y0, unit=.2, id=ids, n=[s[2] for s in streets], len=[s[3] for s in streets]), open(f'{OUT}/streets.json', 'w'), separators=(',', ':'))
if len(sys.argv) > 3: json.dump([[s[4], s[3], s[1], s[2]] for s in streets], open(sys.argv[3], 'w'), ensure_ascii=False)
print('calles', len(streets), 'puntos', len(P), 'km de acera útiles', round(km, 1), dict(src), 'tipos', collections.Counter(p[2] for p in P))

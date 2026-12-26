"""Une euros (fichas del BCE), series históricas curadas y tipos del Smithsonian en un único catálogo.
Uso: python3 -I build.py catalogo_bce.json tipos_smithsonian.json salida.json [fotos.json]"""
import json, re, sys, hashlib, unicodedata, collections, os
H = os.path.dirname(os.path.abspath(__file__)); out = []
def rows(f): return [l.rstrip('\n').split('|') for l in open(os.path.join(H, f)) if l.strip() and l[0] != '#']
def h(s): return int(hashlib.md5(s.encode()).hexdigest()[:8], 16)
def plain(s): return re.sub(r'[\W_]+', ' ', ''.join(c for c in unicodedata.normalize('NFD', s) if not unicodedata.combining(c)).upper().replace('Ø', 'O')).strip()
CN = dict(AD='Andorra', AT='Austria', BE='Bélgica', BG='Bulgaria', CY='Chipre', DE='Alemania', EE='Estonia', ES='España', FI='Finlandia', FR='Francia', GR='Grecia', HR='Croacia', IE='Irlanda', IT='Italia', LT='Lituania', LU='Luxemburgo', LV='Letonia', MC='Mónaco', MT='Malta', NL='Países Bajos', PT='Portugal', SI='Eslovenia', SK='Eslovaquia', SM='San Marino', VA='Ciudad del Vaticano')
OWN = dict(AD='ANDORRA', AT='REPUBLIK ÖSTERREICH', BE='BE', CY='ΚΥΠΡΟΣ KIBRIS', DE='D', EE='EESTI', ES='ESPAÑA', FI='FI', FR='RF', GR='ΕΛΛΗΝΙΚΗ ΔΗΜΟΚΡΑΤΙΑ', HR='HRVATSKA', IE='ÉIRE', IT='RI', LT='LIETUVA', LU='LËTZEBUERG', LV='LATVIJA', MC='MONACO', MT='MALTA', NL='NEDERLAND', PT='PORTUGAL', SI='SLOVENIJA', SK='SLOVENSKO', SM='SAN MARINO', VA='CITTÀ DEL VATICANO', BG='БЪЛГАРИЯ')
DEN = {200: ('2 euros', 'CuNi', 'NG', 25.75, 8.5, None), 100: ('1 euro', 'NG', 'CuNi', 23.25, 7.5, None), 50: ('50 céntimos', 'NG', None, 24.25, 7.8, None), 20: ('20 céntimos', 'NG', None, 22.25, 5.74, 'span'), 10: ('10 céntimos', 'NG', None, 19.75, 4.1, None), 5: ('5 céntimos', 'CuFe', None, 21.25, 3.92, None), 2: ('2 céntimos', 'CuFe', None, 18.75, 3.06, None), 1: ('1 céntimo', 'CuFe', None, 16.25, 2.3, None)}
def common(v, y):
    n = v // 100 if v >= 100 else v
    d = ('Cara común: mapa de Europa' + (' con los Estados de la UE de 15 miembros' if y < 2007 else ' sin fronteras (diseño de 2007)') if v >= 10 else 'Cara común: el globo con Europa resaltada, África y Asia') + ', de Luc Luycx'
    return dict(v=f"{n}|{'EURO' if v >= 100 else 'EURO CENT'}", m='europe', d=d)
def add(**k):
    k = {a: b for a, b in k.items() if b not in (None, '', [])}
    for s in 'ab': k[s] = {a: b for a, b in k.get(s, {}).items() if b not in (None, '')}
    out.append(k)
MICRO = {'MC', 'SM', 'VA', 'AD'}
# --- 1. euros de circulación
STD = {200: (2, 4), 100: (1, 2.5), 50: (.5, 1.5), 20: (.2, 1), 10: (.1, .8), 5: (.05, .6), 2: (.02, .5), 1: (.01, .5)}
SP = {'VA1': (12, 45), 'VA2': (15, 60), 'VA3': (6, 25), 'VA4': (6, 25), 'VA5': (6, 22), 'MC1': (4, 18), 'MC2': (3, 18), 'MC3': (6, 25), 'SM1': (1.5, 12), 'SM2': (2, 12), 'AD1': (1, 7)}
SER = {'ES3': 'Felipe VI', 'BE3': 'rey Felipe', 'NL2': 'Guillermo Alejandro'}
for c, s, y, vs, t, m, l in rows('euro_circ.txt'):
    y = int(y)
    for v in map(int, vs.split(',')):
        nm, k, k2, dm, w, sh = DEN[v]; lo, hi = STD[v]; key = c + s
        if key in SP: a, b = SP[key]; lo, hi = max(lo, a * (1 if v < 50 or v == 200 else .8)), b * (1.2 if v == 200 else 1)
        elif c == 'FI' and v <= 2: lo, hi = .5, 3
        r = 3 if key in ('VA1', 'VA2') else 2 if c in MICRO and c != 'AD' else 1 if c == 'AD' or (c == 'FI' and v <= 2) else 0
        ns = [r2 for r2 in rows('euro_circ.txt') if r2[0] == c and int(r2[1]) == int(s) + 1 and str(v) in r2[3].split(',')]
        ye = f"{y}–{int(ns[0][2]) - 1}" if ns else f'desde {y}'
        if key == 'VA2': ye = '2005'
        add(id=f'eu-{c}{s}-{v}', n=f'{nm} de {CN[c]}', c=CN[c], y=ye, yn=y, k=k, k2=k2, dm=dm, w=w, sh=sh, r=r, f=3 if not r else 1, nom=nm, e=[round(lo, 2), round(hi, 2)], eb='t' if c in MICRO else 'f', eg='MBC–SC',
            t=f"{t}. " + ('Emisión de tirada corta, casi siempre en carteras para coleccionistas.' if c in MICRO and c != 'AD' else 'Moneda de curso legal en toda la zona del euro.'),
            a=dict(l=(l + '/' if l else '') + str(y if y > 1999 or c not in('AT','DE') else y), d=t, m=m), b=common(v, y if key not in ('ES2','FI2') else 2007), src='BCE', era='Euro', tg='euro')
# --- 2. conmemorativas de 2 €
bce = {o['id'].replace('-CC-20', '').replace('-0', '.'): o for o in json.load(open(sys.argv[1]))['coins'] if o['type'] != 'Circulation'}
VAL = {'VA04.1': (100, 180), 'VA05.1': (150, 250), 'VA06.1': (60, 110), 'VA07.1': (40, 80), 'VA08.1': (30, 60), 'SM04.1': (120, 210), 'SM05.1': (60, 120), 'SM06.1': (45, 90), 'SM07.1': (35, 70), 'FI04.1': (30, 60), 'MC07.1': (1800, 3500), 'MC11.1': (35, 65), 'MC12.1': (70, 130), 'MC13.1': (12, 30), 'AD14.1': (35, 70), 'AT05.1': (3, 8), 'GR04.1': (2.5, 6), 'LU04.1': (5, 12), 'MC15.1': (700, 1300)}
DEFV = {'MC': (200, 420), 'VA': (15, 45), 'SM': (14, 40), 'AD': (14, 35), 'MT': (3, 12), 'LU': (3, 9), 'SI': (2.5, 6), 'CY': (3, 8), 'EE': (2.5, 6), 'LV': (2.5, 6), 'LT': (2.5, 6)}
unver = 0; own_l = {plain(v) for v in OWN.values()}
for f in ('euro_cc_a.txt', 'euro_cc_b.txt', 'euro_cc_c.txt'):
    for i, t, m, l in rows(f):
        c, y = i[:2], 2000 + int(i[2:4]); o = bce.get(i); full = plain(o['description']['en'] + ' ' + o['title']['en']).split() if o else []; bag = set(full); keep = []
        for p in [q for q in l.split('/') if q]:
            w = plain(p).split()
            if plain(p) in own_l or (w and sum(x in bag for x in w) / len(w) >= .8): keep.append(p)
            else: unver += 1
        if not any(plain(OWN[c]) in plain(k) for k in keep): keep.append(OWN[c])
        if not any(str(y) in k for k in keep): keep.append(str(y))
        lo, hi = VAL.get(i, DEFV.get(c, (2.2, 5))); r = 5 if i == 'MC07.1' else 4 if c == 'MC' and lo >= 200 else 3 if lo >= 35 else 2 if lo >= 10 else 1 if h(i) % 5 < 2 else 0
        add(id='cc-' + i, n='2 euros: ' + t.split(':')[-1].strip() if len(t) > 58 and ':' in t else '2 euros: ' + t, c=CN[c], y=str(y), yn=y, k='CuNi', k2='NG', dm=25.75, w=8.5, r=r, f=1.5 if r < 2 else 1, nom='2 euros', e=[lo, hi], eb='t' if hi > 6 else 'f', eg='SC', t=f'{t}. Conmemorativa de 2 € emitida por {CN[c]} en {y}.',
            a=dict(l='/'.join(keep), d=t, m=m), b=common(200, y), src='BCE' if o else 'Catálogos 2026', ref=i.replace('.', '-'), era='Euro', tg='euro,conmemorativa')
J = [(2007, 'AT BE DE ES FI FR GR IE IT LU NL PT SI', '50 años del Tratado de Roma', 'open-book', 'El documento firmado en 1957 sobre el pavimento de la plaza del Capitolio, de Miguel Ángel'),
     (2009, 'AT BE CY DE ES FI FR GR IE IT LU MT NL PT SI SK', '10 años de la Unión Económica y Monetaria', 'person', 'Figura humana de trazo primitivo que se funde con el símbolo del euro, de George Stamatopoulos'),
     (2012, 'AT BE CY DE EE ES FI FR GR IE IT LU MT NL PT SI SK', '10 años de billetes y monedas en euros', 'world', 'El mundo en forma de símbolo del euro rodeado de personas, comercio, industria y energía, de Helmut Andexlinger'),
     (2015, 'AT BE CY DE EE ES FI FR GR IE IT LT LU LV MT NL PT SI SK', '30 años de la bandera de la Unión Europea', 'flying-flag', 'Doce estrellas que se transforman en figuras humanas junto a la bandera, de George Stamatopoulos'),
     (2022, 'AT BE CY DE EE ES FI FR GR IE IT LT LU LV MT NL PT SI SK', '35 años del programa Erasmus', 'p-man', 'Efigie de Erasmo cruzada por haces de luz que simbolizan los intercambios de estudiantes')]
SPAN = {2009: '1999-2009', 2012: '2002-2012', 2015: '1985-2015', 2022: '1987-2022', 2007: '2007'}
for y, cs, t, m, d in J:
    for c in cs.split():
        lo, hi = DEFV.get(c, (2.2, 5)); lo, hi = min(lo, 3), min(hi, 9)
        if (y, c) in ((2007, 'SI'), (2007, 'IE')): lo, hi = 3, 9
        add(id=f'cj-{c}{y}', n=f'2 euros: {t}', c=CN[c], y=str(y), yn=y, k='CuNi', k2='NG', dm=25.75, w=8.5, r=0 if h(c + str(y)) % 3 else 1, f=1.5, nom='2 euros', e=[lo, hi], eb='f', eg='SC', t=f'{t}. Emisión conjunta de la zona del euro, con el mismo diseño en {len(cs.split())} países; esta es la de {CN[c]}.',
            a=dict(l=f'{OWN[c]}/{SPAN[y]}', d=d, m=m), b=common(200, y), src='BCE', ref=f'Emisión conjunta {y}', era='Euro', tg='euro,conmemorativa,conjunta')
nE = len(out)
# --- 3. series curadas
PF = {'mu-dolar-flowing-hair-de-1794': 'dolar1794'}; EB = {'t': 't', 'm': 'm', 'a': 'a', 'f': 'f'}
for f, pre in (('antiguas.txt', 'an'), ('hispanicas.txt', 'hi'), ('mundo.txt', 'mu'), ('fotos.txt', 'ph')):
    seen = collections.Counter()
    for r in rows(f):
        if pre == 'ph': PF['ph-' + r[0]] = r[0]; key0 = r[0]; r = r[1:]
        n, c, y, yn, k, dm, w, sh, ra, nom, e, eb, eg, t, al, ad, am, av, bl, bd, bm, bv, era, ref = r
        s = re.sub(r'[^a-z0-9]+', '-', plain(n).lower())[:40].strip('-'); seen[s] += 1; s += f'-{seen[s]}' if seen[s] > 1 else ''
        k, _, k2 = k.partition('/'); lo, hi = map(float, e.split('-')); ra = int(ra)
        FQ = 2.2 if era in ('Peseta',) and ra == 0 else 1.3 if ra < 2 else 1
        cas = '寶' in al
        add(id=f'{pre}-{s}' if pre != 'ph' else 'ph-' + key0, n=n, c=c, y=y, yn=int(yn), k=k, k2=k2, dm=float(dm), w=float(w) if w else None, sh=None if sh == 'r' else sh, hole='sq' if cas and '金' not in al else 'rd' if 'agujero' in (ad + bd + n + t).lower() and 'cuadrado' not in t else None, r=ra, f=FQ, nom=nom, e=[lo, hi], eb=eb, eg=eg, t=t,
            a=dict(l=al, d=ad, m=am, v=av), b=dict(l=bl, d=bd, m=bm, v=bv), src='Curada', ref=(ref if ref not in ('', 'AC', 'AB', 'KM', 'Price', 'Cru') else {'AC': 'Áureo & Calicó', 'AB': 'Álvarez Burgos', 'Cru': 'Crusafont', 'Price': 'Price (Alejandro)'}.get(ref)), era=era, tg='espana' if pre == 'hi' or era.startswith('Hispania') else None)
nC = len(out) - nE
# --- 4. Smithsonian
FINE = {'Au': .9, 'Ag': .9}; EUR_G = {'Au': 109.2, 'Ag': 1.28, 'Pt': 39.5}; DENS = dict(Au=18, Ag=10.3, El=13, Pt=21)
UST = rows('us.txt'); CTX = rows('contexto.txt')
def mass(o):
    if o['w'] and .3 < o['w'] < 200: return o['w']
    d = o['dm']; th = {'Au': .058, 'Ag': .062}.get(o['k'], .065) * d
    return 3.1416 * (d / 20) ** 2 * th / 10 * DENS.get(o['k'], 8.8) * .92
FX = {'USD': .934, 'JPY': .0058, 'GBP': 1.195, 'CHF': 1.076, 'CAD': .647, 'AUD': .604, 'NZD': .52, 'SEK': .09, 'DKK': .134, 'NOK': .085, 'CNY': .13, 'HKD': .12, 'MXN': .05}
FACE = {'Estados Unidos': ('USD', 1965, {'centavo': .01, 'dólar': 1}), 'Japón': ('JPY', 1950, {'yen': 1}), 'Reino Unido': ('GBP', 1971, {'penique': .01, 'libra': 1}), 'Suiza': ('CHF', 1968, {'franco': 1}), 'Canadá': ('CAD', 1968, {'centavo': .01, 'dólar': 1}), 'Australia': ('AUD', 1966, {'centavo': .01, 'dólar': 1}), 'Nueva Zelanda': ('NZD', 1990, {'centavo': .01, 'dólar': 1}), 'Suecia': ('SEK', 2016, {'corona': 1}), 'Dinamarca': ('DKK', 1989, {'corona': 1}), 'Noruega': ('NOK', 1995, {'corona': 1}), 'China': ('CNY', 1991, {'yuan': 1}), 'Hong Kong': ('HKD', 1993, {'dólar': 1}), 'México': ('MXN', 1992, {'peso': 1})}
def face(c, nom, y):
    f = FACE.get(c); m = re.match(r'^([\d.]*)([½¼]?) (\S+)', nom or '')
    if not f or y < f[1] or not m: return 0
    w = m.group(3); u = next((v for k, v in f[2].items() if w.startswith(k) or (k == 'dólar' and w.startswith('dólar'))), 0)
    return (float(m.group(1).replace('.', '') or 0) + {'½': .5, '¼': .25, '': 0}[m.group(2)]) * u * FX[f[0]]
GOLD = {'100 dólares': 34.5, '50 dólares': 33.93, '25 dólares': 17.3, '20 dólares': 33.4, '10 dólares': 17, '5 dólares': 8.36, '2½ dólares': 4.18, '1 dólar': 1.67, '8 escudos': 27, '4 escudos': 13.5, '2 escudos': 6.75, '1 escudo': 3.38, '1 soberano': 7.99, '½ soberano': 3.99, '1 pond': 7.99, '1 sólido': 4.4, '1 rand': 3.99, '2 rand': 7.99}
SILV = {'1 dólar': 26.73, '50 centavos': 12.5, '½ dólar': 12.5, '25 centavos': 6.25, '10 centavos': 2.5, '8 reales': 27.07, '4 reales': 13.5, '2 reales': 6.7, '1 real': 3.3, '½ real': 1.7}
def value(o, y):
    k = o['k']; asia = o['h'] and o['c'] in ('China', 'Corea', 'Japón', 'Annam (Vietnam)'); q = h(o['rec']) % 100 / 100
    if asia and y < 1912:
        base = (15, 60) if y < 0 else (4, 25) if y < 960 else (2, 12) if y < 1279 else (12, 70) if y < 1368 else (5, 30) if y < 1644 else (2, 10)
        big = o['dm'] > 29; rare = 1 + (3 if o['cnt'] <= 1 else 1 if o['cnt'] <= 4 else 0) * .8
        return round(base[0] * (2 if big else 1) * (rare ** .5)), round(base[1] * (3 if big else 1) * rare), 't'
    if k == 'Pt': return 31.1 * 39.5 * 1.03, 31.1 * 39.5 * 1.35, 'm'
    if k in ('Au', 'Ag', 'El'):
        g = (GOLD if k == 'Au' else SILV).get(o['n']) if not o['w'] else None
        if k == 'Ag' and o['c'] not in ('Estados Unidos', 'México', 'Perú', 'Guatemala', 'Bolivia', 'Chile', 'España', 'Colombia', 'China', 'Filipinas (EE. UU.)'): g = None
        g = g or mass(o); melt = g * .9 * EUR_G.get(k, 45)
        if o['c'] == 'Imperio bizantino' and k == 'Au': melt = g * .97 * 109.2
        a, b = ((1.03, 1.25) if y >= 1950 else (1.05, 1.5) if y >= 1870 else (1.15, 2.6) if y >= 1800 else (1.25, 4) if y >= 1600 else (1.3, 4)) if k == 'Au' else ((1.1, 1.9) if y >= 1965 else (1.2, 4) if y >= 1900 else (1.6, 8) if y >= 1840 else (2.5, 14) if y >= 1700 else (8, 45))
        lo, hi = melt * a, melt * b
        if k == 'Ag' and y < 1700: lo, hi = max(lo, 30), max(hi, 150)
        return lo, hi, 'm' if y >= 1900 else 't'
    b = (.1, 2) if y >= 1970 else (.3, 5) if y >= 1945 else (1, 14) if y >= 1900 else (3, 40) if y >= 1800 else (10, 120) if y >= 1700 else (15, 110)
    s = (o['dm'] / 24) ** .7; return b[0] * s * (.8 + q * .5), b[1] * s * (.7 + q * .7), 't'
def nice(x): 
    if x >= 100: p = 10 ** (len(str(int(x))) - 2); return round(x / p) * p
    return round(x) if x >= 10 else round(x * 2) / 2 if x >= 1 else round(x, 2)
STOCK = re.compile(r'^(ONE CENT.*|HALF CENT.*|\d[ .]\d+.*|.*AMERI|ONE DOLLAR.*|TEN DOLLARS.*|TWENTY D.*|FIVE D.*|COMPOSER.*|AND BRITANNIA|LIBERTY|IN GOD WE TRUST|E PLURIBUS UNUM|UNITED STATES( OF AMERICA)?|OF AMERICA|.*(HALF|QUARTER|ONE|TWO|FIVE|TEN|TWENTY|SILVER).*(DOLLARS?|CENTS?|EAGLE)|HALF|QUAR\.? DOL\.?|\$?\d+( ?(DOLLARS?|CENTS?|D\.))?|[A-Z]{1,3}( [A-Z]{1,3})?|.*OZ.*|.*FINE GOLD.*|\d{4}.*|.*MMX.*|.*MCM.*)$')
def theme(o):
    c = []
    for l in (o['lb'], o['la']):
        for s in (l or '').split('/'):
            u = re.sub(r'\b(E PLURIBUS UNUM|IN GOD WE TRUST|UNITED STATES OF AMERICA|LIBERTY|USA|(?<!LET )US)\b', '', s).strip(' .*-,~'); u = re.sub(r'\s+[A-Z]{1,3}$', '', u) if len(u) > 14 else u
            if len(u) > 4 and not STOCK.match(u.upper()) and re.search('[A-Za-z]{4}', u): c.append(u)
    if not c: return None
    b = max(c[:3], key=len); b = b if len(b) <= 46 else b[:46].rsplit(' ', 1)[0].rstrip(' ,.') + '…'; b = b.title() if b.isupper() else b
    return re.sub(r"\b(Of|The|And|To|In|For|A|By)\b", lambda m: m.group(1).lower(), re.sub(r"'([ST])\b", lambda m: "'" + m.group(1).lower(), re.sub(r'\b(I{2,3}|Iv|Vi{0,3}|Ix)\b'.replace('I{2,3}', 'Ii|Iii'), lambda m: m.group(1).upper(), b))).strip(' "').strip()
_th = theme
def theme(o):
    q = [s.strip() for s in (o['ti'] or '').split(',')]   # «50 Cents, Mt. Rushmore, United States, 1990» → el programa oficial
    if (o['y'][0] >= 1982 or len(_th(o) or '') >= 43) and len(q) == 4 and q[2] == 'United States' and len(q[1]) > 4 and not re.search(r'proof|pattern|uncirc|frosted|specimen|\bset\b', q[1], re.I): return q[1].replace('Mt.', 'Mount')
    t = _th(o); t = re.sub(r'(\d)(Th|St|Nd|Rd)\b', lambda m: m.group(1) + m.group(2).lower(), re.sub(r'\bX[xiv]+\b', lambda m: m.group(0).upper(), t)) if t else t
    return t[0].upper() + t[1:] if t else None
def theme_ok(t): return t and not re.search(r'unknown|\bW\b.*\bW\b', t)
types = json.load(open(sys.argv[2])); named = {}; res = []
# Errores de la ficha del museo, contrastados con otras fuentes (docs/FUENTES.md)
SI_FIX = {'nmah_1148371': dict(k='CuNi'), 'nmah_1148357': dict(k='CuNi', y=[1991, 1991]), 'nmah_1148348': dict(k='CuNi'), 'nmah_1155179': dict(k='Au')}
SI_DUP = {'nmah_1083001', 'nmah_1083084'}   # fechadas en 1974 y 1975 por error: son «Liberty Head» de 1874 y 1875, ya catalogadas
types = [{**o, **SI_FIX.get(o['rec'], {})} for o in types if o['rec'] not in SI_DUP]
for o in types:
    y0, y1 = o['y']
    if y0 > y1: y0, y1 = y1, y0
    if y0 == 100 or (o['c'].startswith('Estados Unidos') and y0 < 1600): y0 = y1
    if o['c'].startswith('Estados Unidos') and o['n'] == '1 centavo' and o['k'] == 'Ag': continue
    if re.search(r'\bEURO?\b|ΕΥΡΩ|ΛΕΠΤ', (o['la'] or '') + ' ' + (o['lb'] or '')) and y1 >= 1999: continue
    o['y'] = [y0, y1]; tag = None
    priv = o['c'].startswith('Estados Unidos') and (re.search(r'mormon|moffat|assay|bechtler|& ?co\b|reid|deseret|oregon|clark|gruber|parsons|conway|baldwin|pikes|dubosq|wass|kellogg|norris|miners|massachusetts and', ' '.join(map(str, (o['ti'], o['oa'], o['ob'], o['la'], o['lb']))).lower()) or '(Utah-Mormon)' in str(o['ti'])) and o['k'] == 'Au' and y1 < 1862
    if priv and re.search('mormon|deseret|holiness', ' '.join(map(str, (o['ti'], o['oa'], o['ob'], o['la'], o['lb']))).lower()): continue
    if not priv and o['c'] in ('Estados Unidos', 'Estados Unidos (Colorado)'):
        blob = plain((o['da'] or '') + ' ' + (o['ia'] or '') + ' ' + (o['db'] or '') + ' ' + (o['ib'] or '') + ' ' + (o['la'] or '')).lower()
        comm = y0 == y1 and y0 >= 1892 and re.search(r'anniversary|centennial|exposition|memorial|tercent|sesqui|bicent|commemor|columbian|pilgrim|half dollar.*(18|19)\d\d.*(18|19)\d\d|olymp|1[5-9]\d\d.{0,4}1[89]\d\d', plain((o['oa'] or '') + ' ' + (o['ob'] or '') + ' ' + (o['ia'] or '')).lower())
        for v, a, b, k, bus, nm, e, g, ra in UST:
            if o['n'] == v and (o['k'] == k or {o['k'], k} == {'Cu', 'Br'}) and int(a) <= (y0 + y1) // 2 <= int(b) and (not bus or re.search(bus, blob)) and not (comm and 'Isabel' not in nm and v in ('50 centavos', '1 dólar', '5 dólares', '10 dólares', '25 centavos', '2½ dólares', '50 dólares')): tag = (nm, e, g, int(ra)); break
        if not tag and o['n'] == '25 centavos' and 1999 <= y0: tag = None
    if tag:
        y0 = max(y0, int(a)); y1 = max(y0, min(y1, int(b))); o['y'] = [y0, y1]; o['k'] = k
        q = named.get(tag[0])
        if q:
            q['y'] = [min(q['y'][0], y0), max(q['y'][1], y1)]; q['cnt'] += o['cnt']; q['recs'] += o['recs']
            if len(o['la'] or '') + len(o['lb'] or '') > len(q['la'] or '') + len(q['lb'] or ''): 
                for z in ('la', 'lb', 'da', 'db', 'ma', 'mb', 'rec', 'dm'): q[z] = o[z]
            continue
        named[tag[0]] = o; o['tag'] = tag
    res.append(o)
BYZ = [(685, 695, 'Justiniano II'), (698, 705, 'Tiberio III'), (711, 713, 'Filípico Bardanes'), (713, 715, 'Anastasio II'), (802, 811, 'Nicéforo I'), (813, 820, 'León V'), (820, 829, 'Miguel II'), (829, 842, 'Teófilo'), (919, 921, 'Romano I'), (920, 944, 'Romano I'), (1282, 1328, 'Andrónico II'), (1391, 1425, 'Manuel II'), (641, 685, 'la dinastía heráclida'), (491, 518, 'Anastasio I'), (518, 527, 'Justino I'), (527, 565, 'Justiniano I'), (565, 578, 'Justino II'), (578, 582, 'Tiberio II'), (582, 602, 'Mauricio'), (602, 610, 'Focas'), (610, 641, 'Heraclio'), (641, 668, 'Constante II'), (668, 685, 'Constantino IV'), (685, 711, 'Justiniano II'), (717, 741, 'León III'), (741, 775, 'Constantino V'), (842, 867, 'Miguel III'), (867, 886, 'Basilio I'), (886, 912, 'León VI'), (913, 959, 'Constantino VII'), (963, 969, 'Nicéforo II Focas'), (969, 976, 'Juan I Tzimisces'), (976, 1025, 'Basilio II'), (1028, 1034, 'Romano III'), (1034, 1041, 'Miguel IV'), (1042, 1055, 'Constantino IX'), (1059, 1067, 'Constantino X'), (1068, 1071, 'Romano IV'), (1071, 1078, 'Miguel VII'), (1078, 1081, 'Nicéforo III'), (1081, 1118, 'Alejo I Comneno'), (1118, 1143, 'Juan II Comneno'), (1143, 1180, 'Manuel I Comneno'), (1183, 1185, 'Andrónico I'), (1185, 1195, 'Isaac II Ángelo'), (1195, 1203, 'Alejo III Ángelo')]
NUM = {'½': '½', '¼': '¼'}
ERA = lambda c, y: ('Bizancio' if c == 'Imperio bizantino' or 'Trebisonda' in c or 'Nicea' in c else 'China imperial' if c == 'China' and y < 1912 else 'Japón y Corea' if c in ('Japón', 'Corea', 'Corea del Sur') else 'América colonial' if y < 1825 and c in ('México', 'Perú', 'Colombia', 'Guatemala', 'Chile', 'Bolivia', 'Nueva Granada', 'Brasil') else 'Estados Unidos' if c.startswith('Estados Unidos') or 'Colonia' in c or c in ('Connecticut', 'Nueva Jersey', 'República de Vermont', 'Nueva York', 'Reino de Hawái') else 'Edad Media europea' if y < 1492 else 'Europa moderna' if y < 1800 and c in ('Reino Unido', 'Inglaterra', 'Francia', 'España', 'Rusia', 'Alemania', 'Países Bajos', 'Holanda', 'Escocia', 'Irlanda', 'Suecia', 'Dinamarca', 'Austria', 'Italia', 'Sacro Imperio') else None)
AF = {'Sudáfrica', 'República Sudafricana (Transvaal)', 'África Occidental Británica', 'Camerún', 'Ghana', 'Guinea Portuguesa', 'Santo Tomé y Príncipe', 'Cabo Verde', 'Gambia', 'Sierra Leona', 'Unión Monetaria de África Occidental', 'Liberia', 'Zambia', 'Tanzania', 'África Occidental Francesa', 'Nigeria', 'Malí', 'Togo', 'Kenia', 'Guinea', 'Uganda', 'África Ecuatorial Francesa', 'Egipto', 'Estados del África Ecuatorial', 'Ruanda', 'Madagascar', 'Etiopía', 'Zimbabue', 'Zanzíbar', 'Costa de Oro', 'Mauricio', 'Comoras', 'Yibuti', 'Marruecos'}
AS = {'China', 'India', 'India Británica', 'Filipinas', 'Filipinas (EE. UU.)', 'Malasia', 'Tailandia', 'Hong Kong', 'Taiwán', 'Israel', 'Arabia Saudí', 'Emiratos Árabes Unidos', 'Mongolia', 'India Francesa', 'Annam (Vietnam)', 'Macao', 'Bangladés', 'Omán', 'Irak', 'Indias Orientales Neerlandesas', 'Mengjiang', 'Manchukuo', 'China (ocupación japonesa)', 'Compañía Neerlandesa de las Indias'}
OC = {'Australia', 'Nueva Zelanda', 'Fiyi', 'Nueva Guinea Alemana'}
EU = {'Reino Unido', 'Inglaterra', 'Escocia', 'Francia', 'Rusia', 'Alemania', 'España', 'Italia', 'Chipre', 'Bélgica', 'Austria', 'Países Bajos', 'Suecia', 'Dinamarca', 'Irlanda', 'Grecia', 'Malta', 'Croacia', 'Noruega', 'Portugal', 'Bosnia y Herzegovina', 'Checoslovaquia', 'Suiza', 'Polonia', 'República Checa', 'Sacro Imperio', 'Hungría', 'Holanda', 'Islandia', 'Finlandia', 'Turquía', 'Bulgaria', 'Mónaco', 'Gibraltar', 'Sajonia-Meiningen', 'Baden', 'Luxemburgo', 'Guernsey', 'Islas Jónicas', 'Prusia'}
def era(c, y): return ERA(c, y) or ('África contemporánea' if c in AF else 'Asia contemporánea' if c in AS else 'Oceanía' if c in OC else 'Europa contemporánea' if c in EU else 'América contemporánea')
ys = lambda a, b: f"{-a} a. C.–{b} d. C." if a < 0 < b else f"{-a}–{-b} a. C." if b < 0 and a != b else f"{-a} a. C." if b < 0 else str(a) if a == b else f'{a}–{b}'
def pinyin(n):
    A = [("ts'", 'c'), ("tz'", 'c'), ('ts', 'z'), ('tz', 'z'), ("ch'", 'q?'), ('ch', 'j?'), ("k'", 'k'), ("p'", 'p'), ("t'", 't'), ('hs', 'x'), ('sh', 'sh'), ('k', 'g'), ('p', 'b'), ('t', 'd'), ('j', 'r')]
    F = {'ung': 'ong', 'ieh': 'ie', 'ien': 'ian', 'ih': 'i', 'ou': 'ou', 'eh': 'e', 'uei': 'ui', 'o': 'uo', 'iung': 'iong', 'ueh': 'ue', 'erh': 'er', 'ssu': 'si'}
    def one(w):
        l = w.lower().replace('ü', 'u'); i = ''
        for a, b in A:
            if l.startswith(a): i, l = b, l[len(a):]; break
        else:
            m = re.match(r'[^aeiou]*', l); i, l = m.group(0), l[m.end():]
        if i in ('q?', 'j?'): pal = l.startswith('i') and l != 'ih' or l in ('uan', 'un', 'u', 'ueh') and False; i = (i[0] if pal else {'q': 'ch', 'j': 'zh'}[i[0]])
        l = F.get(l, l) if not (l == 'o' and i in ('b', 'p', 'm', 'f', 'w')) else 'o'
        if i in ('g', 'k', 'h') and l == 'uo' and False: l = 'e'
        if i == 'y' and l == 'en': l = 'an'
        return (i + l).capitalize()
    return ' '.join(one(w) if re.match(r"^[A-Za-zü']+$", w) else w for w in n.split())
import difflib
sys.path.append(os.environ.get('PYPINYIN', '')); from pypinyin import lazy_pinyin
def hz(t): return ' '.join({'重': 'Zhong', '樂': 'Le'}.get(ch, lazy_pinyin(ch)[0].capitalize()) for ch in t)
nms = collections.Counter(); S = []; incoh = 0
for o in res:
    y0, y1 = o['y']; c = o['c']; tag = o.get('tag'); n = o['n']; k = o['k']
    cash = bool(o['h']) and len(o['h']) in (2, 4) and (c in ('China', 'Corea', 'Annam (Vietnam)') or (c == 'Japón' and y0 < 1870)) and k not in ('Ag', 'Au')
    if c == 'Corea' and '常' in (o['h'] or ''): n = 'Sang Pyong Tong Bo'
    if tag: n = tag[0]; lo, hi = map(float, tag[1].split('-')); eb = 't'; g = tag[2]; r = tag[3]
    else:
        lo, hi, eb = value(o, (y0 + y1) // 2 if y1 > 0 else y0); g = 'MBC' if y1 < 1950 else 'MBC–SC'
        if c == 'Colonia de Massachusetts': lo, hi, eb = 900, 6000, 't'
        elif c.startswith('Estados Unidos') and y1 < 1792 or c in ('Connecticut', 'Nueva Jersey', 'República de Vermont', 'Nueva York', 'Colonia de Maryland', 'Colonia de Virginia', 'Colonias británicas de Norteamérica', 'Islas Somers (Bermudas)'): lo, hi, eb = (60, 500, 't') if k != 'Ag' else (900, 6000, 't')
        elif c.startswith('Estados Unidos') and k == 'Au' and y1 < 1862 and re.search(r'& ?CO|ASSAY|BECHTLER|BALDWIN|MOFFAT|CLARK|PIKES|MINERS|CALIFORNIA|GEORGIA|CAROLINA|MORMON|SALT LAKE|OREGON', plain((o['oa'] or '') + ' ' + (o['ob'] or ''))+' '+(o['oa'] or '').upper()): lo, hi, eb = max(lo, 3000), max(hi, 45000), 't'
        q = h(o['rec']) % 10
        r = 0 if hi <= 6 else (0 if q < 5 else 1) if hi <= 25 else (1 if q < 6 else 2) if hi <= 90 else (2 if q < 6 else 1 if q < 8 else 3) if hi <= 450 else (3 if q < 7 else 2) if hi <= 1500 else (4 if q < 8 else 3) if hi <= 6000 else 5
        if y0 == y1 and o['cnt'] == 1 and r < 2 and q < 3: r += 1
    fv = face(c, o['n'], y1)
    if fv and k not in ('Au', 'Ag', 'Pt'):
        if '50 centavos' == o['n'] and y0 >= 1986 and not tag: lo, hi, eb = 6, 20, 't'
        elif hi < fv * 1.6: hi = fv * 1.6 + .3
        lo = max(lo, round(fv * .98, 2)); hi = max(hi, lo * 1.3)
    if c == 'Estados Unidos' and not tag and k == 'Au' and 1903 <= y0 <= 1926 and o['n'] == '1 dólar': lo, hi, eb = 330, 800, 't'
    if c == 'Estados Unidos' and not tag and k == 'Ag' and 1892 <= y0 <= 1954 and o['n'] == '50 centavos': lo, hi, eb = 25, 230, 't'
    if c == 'Estados Unidos' and k == 'Au' and y0 == 1904 and o['n'] == '50 centavos': continue
    lo, hi = nice(lo), nice(max(hi, lo * 1.15))
    sub = None
    if c.startswith('Estados Unidos') and not tag:
        t = theme(o); sub = t if theme_ok(t) else None
        if sub: n = f'{n} «{sub}»'
    if cash and c == 'China':
        n = pinyin(re.sub(r'\s+', ' ', n).replace(' Coin', '').replace('’', "'").replace('-', ' '))
        if re.match(r'^[\u3400-\u9fff]{2,4}$', o['h']):
            z = hz(o['h']); q = difflib.SequenceMatcher(None, n.lower()[:len(z) * 2], z.lower()).ratio()
            if q < .62: incoh += 1; continue
            n = z if len(n.split()) <= 4 else n
    if c == 'Imperio bizantino':
        e = next((z for a, b, z in BYZ if abs(a - y0) <= 1 and abs(b - y1) <= 1), None)
        if e: n = f'{n} de {e}'
        n = n[0].upper() + n[1:] if not n[0].isdigit() else n
    n = re.sub(r'^1 (sólido|tremís|semís|follis|Follis|hiperpirón|miliaresion|hexagrama|decanummium|pentanummium|aspro)', lambda m: m.group(1).capitalize(), n)
    ctx = next((x[3] for x in CTX if x[0] == c.split(' (Col')[0] and int(x[1]) <= y0 <= int(x[2])), None)
    # el contexto habla de la moneda corriente: las piezas de oro y plata llevan el suyo
    if c == 'Estados Unidos' and y0 >= 1965 and k == 'Au': ctx = 'Pieza de colección acuñada en oro, un metal que la moneda corriente estadounidense abandonó en 1933.'
    if c == 'Estados Unidos' and y0 >= 1965 and k == 'Ag': ctx = 'Pieza de colección acuñada en plata cuando la calderilla estadounidense ya era de cuproníquel.'
    if c == 'México' and 1535 <= y0 <= 1820 and k == 'Au': ctx = 'Oro de la Nueva España: la ceca de México labró escudos además de los célebres reales de plata.'
    if c == 'Inglaterra' and y0 >= 1344 and k == 'Au': ctx = 'Oro inglés: desde Eduardo III, en 1344, los nobles y sus sucesores acompañaron al penique de plata.'
    if cash: ta = dict(l=o['h'], d='Cuatro caracteres alrededor del orificio cuadrado' if len(o['h']) == 4 else 'Dos caracteres junto al orificio cuadrado'); tb = dict(d=o['db'] if o['mb'] else 'Reverso liso o con marca de ceca')
    else:
        l = o['la']; 
        if o['h'] and not l: l = o['h']
        ta = dict(l=l, d=o['da'], m=o['ma']); tb = dict(l=o['lb'], d=o['db'], m=o['mb'])
        if not ta['d'] and not ta['l']: ta['d'] = 'Diseño sin transcribir en la ficha del museo'
        if not tb['d'] and not tb['l']: tb['d'] = 'Diseño sin transcribir en la ficha del museo'
        for F in (ta, tb):
            if not F.get('m'):
                m = re.match(r'^([\d.]+½?|½|¼|⅛|¾)\s', o['n']); 
                if m and F is tb: F['v'] = m.group(1).replace('.', ' ') if len(m.group(1)) < 6 else m.group(1); F['l'] = '/'.join(s for s in (F['l'] or '').split('/') if s.strip() != F['v']); F['m'] = 'laurels' if re.search('wreath|laurel', o['ib'] or '', re.I) else None; F['d'] = F['d'] or 'Indicación del valor'
    tx = ctx or ''
    if o['k'] in ('Au',) and not ctx: tx = 'Moneda de oro.'
    if not tx: tx = f"{dict(Ag='Plata', Cu='Cobre', Br='Bronce', CuNi='Cuproníquel', Ni='Níquel', Al='Aluminio', Fe='Acero', Bs='Latón', AlBr='Bronce-aluminio', Bi='Vellón', El='Electro', Zn='Zinc', CuFe='Acero recubierto', NG='Oro nórdico', Pt='Platino', Pb='Plomo').get(k, 'Moneda')} de {c}, " + (f'con fecha de {ys(y0, y1)}.' if y0 == y1 else 'de un tipo fechado entre ' + ys(y0, y1).replace('–', ' y ') + '.')
    if o['cnt'] > 1: tx += f" El Smithsonian conserva {o['cnt']} piezas de este tipo."
    if cash and k in ('Cu', 'Bs', 'Br'): k = 'Br' if y0 < 1500 else 'Bs'
    fq = 1.4 if r < 2 and not cash else 1
    if c == 'China' and cash: fq = .45
    S.append(dict(id='si-' + o['rec'].split('_')[1], n=n, c=c, y=ys(y0, y1), yn=y0, k=k, dm=o['dm'], w=o['w'], hole='sq' if cash else None, r=r, f=fq, nom=o['n'] if not cash else None, e=[lo, hi], eb=eb, eg=g, t=tx, a=ta, b=tb, src='SI', ref=o['rec'].replace('_', '-').upper().replace('NMAH-', 'NMAH '), era=era(c, y0), _r=o['recs'] + [o['rec']]))
# evita nombres idénticos dentro del mismo emisor y fecha
S = [s for s in S if not (s['c'].startswith('Estados Unidos') and s['k'] == 'Ag' and s['yn'] >= 1999 and s['nom'] == '25 centavos')] + []
rep = collections.Counter((s['c'], s['n'], s['y']) for s in S)
for s in S:
    if rep[(s['c'], s['n'], s['y'])] > 1: s['n'] += f" ({str(s['dm']).replace('.', ',').removesuffix(',0')} mm)"
rep = collections.Counter((s['c'], s['n'], s['y']) for s in S); no = collections.Counter()
for s in S:
    q = (s['c'], s['n'], s['y'])
    if rep[q] > 1: no[q] += 1; s['n'] += f", tipo {'ABCDEFGH'[no[q] - 1]}"
sig = {}; FI = json.load(open(sys.argv[4])) if len(sys.argv) > 4 else {}; NAMEF = {'1078308': 'Dólar de oro'}; FOT = [q for q in FI if q not in PF.values()]
for s in S:
    key = (s['c'], s['n'], s['y'], s['k'], s['a'].get('d'), s['b'].get('d'))
    if key in sig: continue
    sig[key] = 1; rr = s.pop('_r'); f = next((q for q in FOT if 'nmah_' + q in rr or NAMEF.get(q) == s['n']), None)
    if f and f not in PF.values(): PF[s['id']] = f; s['ref'] = 'NMAH ' + f
    add(**s)
nS = len(out) - nE - nC
for o in out:
    if o['id'] in PF and PF[o['id']] in FI: f = PF[o['id']]; o.update(pf=f, **FI[f]); o['ref'] = o.get('ref') or ('NMAH ' + (f if f.isdigit() else {'dolar1794': '1083516', 'brasher': '1081186'}.get(f, '')) if f.isdigit() else 'Smithsonian, NNC')
print('sin enlazar', [q for q in FI if q not in [o.get('pf') for o in out]])
# Correcciones a mano tras revisar fichas antiguas agrupadas por programa
out = [o for o in out if o['id'] != 'si-1874324']   # la descripción automática no corresponde a un follis de Constantino
for o in out:
    if o['id'] == 'si-1874528': o.update(n='Bronce de Antioquía', c='Imperio romano', era='Crisis del siglo III', t='Bronce provincial de Antioquía de Siria, a nombre de Filipo I el Árabe (244–249), con leyendas griegas.')
    if o['id'] == 'si-1154605': o['era'] = 'Grecia clásica'
    assert not (o['yn'] < 476 and o['era'] == 'Edad Media europea'), o
    for k in ('t',): o[k] = re.sub(r'C\.\.(?!\.)', 'C.', o[k])
ids = collections.Counter(o['id'] for o in out); assert max(ids.values()) == 1, [i for i, n in ids.items() if n > 1][:5]
for o in out: assert o['e'][0] <= o['e'][1] and 0 <= o['r'] <= 6 and 8 <= o['dm'] <= 80, o
out.sort(key=lambda o: (o['yn'], o['c'], o['n'])); json.dump(dict(v=1, coins=out), open(sys.argv[3], 'w'), ensure_ascii=False, separators=(',', ':'))
print('euros', nE, 'curadas', nC, 'smithsonian', nS, 'fotos', sum('pf' in o for o in out), 'TOTAL', len(out), 'leyendas no confirmadas omitidas', unver, os.path.getsize(sys.argv[3]) // 1024, 'kB')
print('fichas chinas contradictorias descartadas', incoh); print('rarezas', sorted(collections.Counter(o['r'] for o in out).items())); print('emisores', len({o['c'] for o in out})); print(collections.Counter(o['era'] for o in out))
mot = {o[s].get('m') for o in out for s in 'ab'} - {None}; json.dump(sorted(mot), open(os.path.join(H, 'motivos.json'), 'w')); print(len(mot), 'motivos')

"""Recorta las fotografías CC0 del Smithsonian (National Numismatic Collection) y calcula el contorno real de cada pieza.
Uso: python3 -I build_photos.py CARPETA_JPG public/coins salida.json"""
import sys, json, os, numpy as np
from PIL import Image
from scipy import ndimage as nd
from concurrent.futures import ProcessPoolExecutor
Image.MAX_IMAGE_PIXELS = None; S, D, J = sys.argv[1:4]
A = lambda i: (f'NMAH-AHB{i}-001', f'NMAH-AHB{i}-002'); G = 'NMAH-JN2026-00022-000001'
W = {'1075522': A('1075522'), '1078308': A('1078308'), '1101960': A('1101960'), '1102332': ('NMAH-2005-30049', 'NMAH-2005-30050'), '1102349': ('NMAH-2005-30051', 'NMAH-2005-30052'),
     '1102399': ('NMAH-AHB2025q002660', 'NMAH-AHB2025q002661'), '1102402': ('NMAH-AHB2025q002664', 'NMAH-AHB2025q002665'), '1102351': ('NMAH-AHB2025q002650', 'NMAH-AHB2025q002651'), '1102420': ('NMAH-AHB2025q002672', 'NMAH-AHB2025q002673'),
     '1251769': A('1251769'), '1799683': A('1799683'), '946418': A('946418'), '1272598': A('1272598'), '835244': ('NMAH-AHB2025q001319', 'NMAH-AHB2025q001320'), '1099874': ('NMAH-AHB2024q005855', 'NMAH-AHB2024q005856'),
     '1083512': ('NMAH-AHB2025q019135', 'NMAH-AHB2025q019136'), '835250': ('NMAH-AHB2025q005472', 'NMAH-AHB2025q005473'), '1076256': ('NMAH-2005-33494', 'NMAH-2005-33495'), '1082231': ('NMAH-RWS2010-01822-002', 'NMAH-RWS2010-01823-002'),
     '835287': ('NMAH-AHB2025q013291', 'NMAH-AHB2025q013292'), '1111924': ('NMAH-JN2014-3905', 'NMAH-JN2014-3906'),
     # fotografía de grupo: solo anverso; caja relativa (1500×1125)
     '1096636': (G, (280, 720, 580, 1022)), '835251': (G, (944, 772, 1180, 1010)), '1081184': (G, (42, 438, 310, 714)), '1099121': (G, (926, 118, 1118, 306)), '835232': (G, (300, 55, 604, 358)), 'dolar1794': (G, (545, 333, 960, 748)), 'brasher': (G, (1110, 355, 1448, 682))}
def load(k, box=None):
    im = Image.open(f'{S}/{k}.jpg'); w = im.size[0]
    if box: f = w / 1500; return im.convert('RGB').crop([int(v * f) for v in box])
    if max(im.size) > 2600: im.draft('RGB', (2400, 2400))
    return im.convert('RGB')
IRR = {'1251769', '1799683', '946418', '1081184', 'brasher', '835232', '1111924'}; GOLD = {'1075522', '1078308', '1101960', '1102332', '1102349', '1102399', '1102402', '1102351', '1102420', '1251769', '1799683', '946418', '1272598', '1076256', 'brasher'}
def mask(im, gold):
    s = 700 / max(im.size); a = np.asarray(im.resize((round(im.width * s), round(im.height * s)), Image.LANCZOS)).astype(float)
    b = np.concatenate([a[:6].reshape(-1, 3), a[-6:].reshape(-1, 3), a[:, :6].reshape(-1, 3), a[:, -6:].reshape(-1, 3)]); bg = np.median(b, 0); sd = np.percentile(np.abs(b - bg).max(1), 90); d = np.abs(a - bg)
    m = d.max(2) > max(22, sd * 1.6)
    if gold:  # el oro se separa por color: ni el papel ni su sombra lo tienen
        c = (a[..., 0] - a[..., 2]) - (bg[0] - bg[2]); m = c > (26 if bg.mean() > 90 else 40 if bg.mean() > 25 else 16)
    elif bg.mean() > 150: m = d.max(2) > 60
    m = nd.binary_fill_holes(nd.binary_closing(nd.binary_opening(m, iterations=2), iterations=6)); l, n = nd.label(m); c = 1 + np.argmax([(l == i).sum() for i in range(1, n + 1)]); m = nd.binary_opening(l == c, iterations=8); return m, s
def radii(m, n=256):
    ys, xs = np.where(m); cx, cy = (xs.min() + xs.max()) / 2, (ys.min() + ys.max()) / 2; r = []
    for i in range(n):
        t = i / n * 2 * np.pi; R = np.arange(20, 520, .5); X = np.clip((cx + np.cos(t) * R).round().astype(int), 0, m.shape[1] - 1); Y = np.clip((cy + np.sin(t) * R).round().astype(int), 0, m.shape[0] - 1); o = np.where(m[Y, X])[0]; r.append(R[o[-1]] if len(o) else 0)
    r = np.array(r); return cx, cy, nd.gaussian_filter1d(nd.median_filter(r, 7, mode='wrap'), 1.6, mode='wrap')
def circle(cx, cy, r):
    t = np.arange(256) / 256 * 2 * np.pi; X, Y = cx + np.cos(t) * r, cy + np.sin(t) * r; w = np.ones(256, bool)
    for _ in range(12):
        A = np.c_[2 * X[w], 2 * Y[w], np.ones(w.sum())]; a, b, c = np.linalg.lstsq(A, X[w] ** 2 + Y[w] ** 2, rcond=None)[0]; R = np.sqrt(c + a * a + b * b); e = np.abs(np.hypot(X - a, Y - b) - R); w = e <= max(1.2, np.percentile(e, 70))
    return a, b, np.full(256, R * .994)
def warp(im, cx, cy, own, tgt, s, N):
    y, x = np.mgrid[0:N, 0:N]; u, v = (x + .5) / N * 2 - 1, (y + .5) / N * 2 - 1; r = np.hypot(u, v); t = (np.arctan2(v, u) % (2 * np.pi)) / (2 * np.pi) * 256; i = np.floor(t).astype(int) % 256; f = t - np.floor(t)
    q = lambda a: a[i] * (1 - f) + a[(i + 1) % 256] * f; R = r / q(tgt) * q(own) * .988 / s; k = max(1, own.max() * 2 / s / N); a = np.asarray(im).astype(np.float32)
    if k > 1.3: a = nd.gaussian_filter(a, (k * .4, k * .4, 0))
    c = np.stack([nd.map_coordinates(a[..., j], [cy / s + R * np.where(r > 0, v / np.maximum(r, 1e-6), 0), cx / s + R * np.where(r > 0, u / np.maximum(r, 1e-6), 0)], order=1, mode='nearest') for j in range(3)], -1)
    al = np.clip((q(tgt) - r) * N / 2 + .5, 0, 1) * 255; return Image.fromarray(np.dstack([c, al]).clip(0, 255).astype(np.uint8), 'RGBA')
def one(kv):
    i, p = kv; grp = isinstance(p[1], tuple); a = load(p[0], p[1] if grp else None); go = i in GOLD; ma, sa = mask(a, go); cx, cy, ra = radii(ma); irr = i in IRR; cx, cy, ra = (cx, cy, ra) if irr else circle(cx, cy, ra); n = ra / ra.max(); tgt = n if irr else np.ones(256); info = {'ph': 2 if grp else 1}
    if irr: info['con'] = [int(round(v * 100)) for v in tgt[::4]]
    def put(im, sd):
        im.save(f'{D}/{i}_{sd}.webp', quality=88, method=5); im.resize((192, 192), Image.LANCZOS).save(f'{D}/t/{i}_{sd}.webp', quality=82)
    put(warp(a, cx, cy, ra, tgt, sa, 768), 'a')
    if not grp: b = load(p[1]); mb, sb = mask(b, go); bx, by, rb = radii(mb); bx, by, rb = (bx, by, rb) if irr else circle(bx, by, rb); put(warp(b, bx, by, rb, tgt[(128 - np.arange(256)) % 256], sb, 768), 'b')
    return i, info
if __name__ == '__main__':
    os.makedirs(D + '/t', exist_ok=True)
    with ProcessPoolExecutor(4) as ex: R = dict(ex.map(one, W.items()))
    json.dump(R, open(J, 'w')); print(len(R), sum('con' in v for v in R.values()), 'irregulares')

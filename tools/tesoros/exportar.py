"""Lista legible de los tesoros históricos con su valor, su justificación y sus fuentes → docs/tesoros.csv"""
import csv, json
d = json.load(open('public/data/tesoros.json')); K = {'R': 'Inspirado en una pieza real', 'P': 'Recreación plausible', 'T': 'Pieza de época', 'L': 'De leyenda'}
with open('docs/tesoros.csv', 'w', newline='') as f:
    w = csv.writer(f); w.writerow(['id', 'nombre', 'época', 'localidad', 'zona', 'lat', 'lon', 'tamaño real (mm)', 'valor en el juego (€)', 'qué es', 'historia', 'fuente histórica', 'enlace', 'comparable del valor', 'enlace del comparable', 'consulta'])
    for i, n, era, city, place, lat, lon, spec, mx, v, k, story, src, url, c in d['t']:
        q = d['comp'].get(c); w.writerow([i, n, era, city, place, lat, lon, mx, v, K[k], story, src, url, q[0] if q else 'Valor virtual: pieza única o sin ventas comparables', q[1] if q else '', d['fecha']])
print(len(d['t']), 'tesoros')

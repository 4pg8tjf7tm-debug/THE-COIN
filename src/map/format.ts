/**
 * Teselas del mapa de España (OpenStreetMap a través de Overture Maps). Las genera tools/mapa; aquí se leen.
 * Cada tesela mide 0,04° × 0,05° (unos 4,4 × 4,2 km) y va en enteros de longitud variable comprimidos: nada se pide a servidores de terceros.
 */
export const TILE = { d: { h: .04, w: .05 }, c: { h: .16, w: .2 }, r: { h: .64, w: .8 }, es: { h: 17.6, w: 24 } } as const;
export type Level = keyof typeof TILE; export const LAT0 = 27, LON0 = -20, ES = { lat: 27, lon: -19.2 }, Q = 16384;
/** Celdas de búsqueda de una tesela de detalle: unos 200 m de lado. */ export const CX = 20, CY = 22;
export const POLY = ['urban', 'farm', 'scrub', 'wood', 'grass', 'park', 'pitch', 'water', 'plaza'] as const;
export const ROADS = ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'residential', 'unclassified', 'living_street', 'service', 'pedestrian', 'footway', 'path', 'steps', 'cycleway', 'track', 'rail'] as const;
export const keyOf = (ix: number, iy: number) => ix * 1000 + iy; export const tileAt = (lat: number, lon: number, l: 'd' | 'c' | 'r' = 'd') => { const T = TILE[l]; return keyOf(Math.floor((lon - LON0) / T.w + 1e-9), Math.floor((lat - LAT0) / T.h + 1e-9)); };
export const cornerOf = (l: Level, key: number) => l === 'es' ? ES : { lat: LAT0 + key % 1000 * TILE[l].h, lon: LON0 + Math.floor(key / 1000) * TILE[l].w };
export interface Rings { /** puntos de cada anillo × 2, +1 si es un hueco */ len: Float64Array; xy: Int32Array; }
export interface Points { id: Float64Array; n: Float64Array; xy: Int32Array; kind: Uint8Array; }
export interface TileData {
  poly: Rings[]; line: { cls: Uint8Array; n: Float64Array; xy: Int32Array }; build: Rings & { h: Float64Array; cat: Float64Array }; trees: Int32Array;
  labels: { xy: Float64Array; ang: Float64Array; pri: Float64Array; len: Float64Array; text: string[] }; /** puntos de parques, plazas y paseos por celdas */ safe: Points; /** aceras por calles */ streets: Points & { len: Float64Array };
}
export class Reader {
  private i = 0; constructor(private b: Uint8Array) {}
  n(): number { const b = this.b; let v = 0, m = 1, c: number; do { c = b[this.i++]!; v += (c & 127) * m; m *= 128; } while (c > 127); return v; }
  a(k: number) { const o = new Float64Array(k); for (let i = 0; i < k; i++) o[i] = this.n(); return o; }
  xy(k: number) { const o = new Int32Array(k * 2); let x = 0, y = 0; for (let i = 0; i < k * 2; i += 2) { const a = this.n(), b = this.n(); x += a & 1 ? -(a + 1) / 2 : a / 2; y += b & 1 ? -(b + 1) / 2 : b / 2; o[i] = x; o[i + 1] = y; } return o; }
  text(k: number) { return new TextDecoder().decode(Uint8Array.from(this.a(k))); }
  get done() { return this.i === this.b.length; }
}
const sum = (a: ArrayLike<number>) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i]!; return s; };
export function decode(raw: Uint8Array): TileData {
  const r = new Reader(raw); if (r.n() !== 1) throw new Error('tesela de otra versión'); const half = (l: Float64Array) => { let s = 0; for (const v of l) s += v >>> 1; return s; };
  const poly = POLY.map((): Rings => { const len = r.a(r.n()); return { len, xy: r.xy(half(len)) }; }); let n = r.n(); const cls = Uint8Array.from(r.a(n)), ln = r.a(n), line = { cls, n: ln, xy: r.xy(sum(ln)) };
  const bl = r.a(r.n()); let ext = 0; for (const v of bl) if (!(v & 1)) ext++; const h = r.a(ext), cat = r.a(ext), build = { len: bl, h, cat, xy: r.xy(half(bl)) }, trees = r.xy(r.n()); n = r.n();
  const labels = { xy: r.a(n * 2), ang: r.a(n), pri: r.a(n), len: r.a(n), text: [] as string[] }; if (n) labels.text = r.text(r.n()).split('\n');
  n = r.n(); const id = r.a(n); for (let i = 1; i < n; i++) id[i]! += id[i - 1]!; const sn = r.a(n), m = sum(sn), safe: Points = { id, n: sn, xy: r.xy(m), kind: Uint8Array.from(r.a(m)) };
  n = r.n(); const sid = r.a(n), len = r.a(n), tn = r.a(n), k = sum(tn), streets = { id: sid, len, n: tn, xy: r.xy(k), kind: Uint8Array.from(r.a(k)) }; if (!r.done) throw new Error('tesela dañada'); return { poly, line, build, trees, labels, safe, streets };
}
/** Qué teselas existen: un bit por tesela y nivel, para no pedir nunca el mar. */
export class TileIndex {
  constructor(private b: Uint8Array) {} static readonly SIZE = { d: [500, 450], c: [125, 113], r: [32, 29] } as const;
  has(l: Level, key: number): boolean { if (l === 'es') return true; const x = Math.floor(key / 1000), y = key % 1000, [w, h] = TileIndex.SIZE[l]; if (x < 0 || y < 0 || x >= w || y >= h) return false; let o = 0; if (l !== 'd') o += 500 * 450; if (l === 'r') o += 125 * 113; const i = o + y * w + x; return !!(this.b[i >> 3]! >> (i & 7) & 1); }
}

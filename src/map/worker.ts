/** Trabajador del mapa: descarga, descomprime y convierte las teselas en geometría lista para la tarjeta gráfica, sin parar la pantalla. */
import { inflateSync } from 'fflate';
import Earcut from 'three/src/extras/lib/earcut.js';
import { decode, POLY, Q, ROADS, type Level, type Rings, type TileData } from './format';
export const CH = 8; const earcut = Earcut as (d: ArrayLike<number>, holes: number[] | null, dim: number) => number[];
/** ancho real (m), color (índice de capa) y orden de pintado de cada clase de vía */
const W: Record<string, [number, number, number]> = { motorway: [15, 14, 5], trunk: [13, 14, 5], primary: [11, 14, 5], secondary: [10, 14, 4], tertiary: [8.5, 12, 3], residential: [6.5, 12, 2], unclassified: [6, 12, 2], living_street: [5.5, 12, 2], service: [4, 12, 1], pedestrian: [5, 13, 3], footway: [2.2, 9, 0], path: [1.8, 9, 0], steps: [2.4, 9, 0], cycleway: [2.2, 9, 0], track: [3, 9, 0], rail: [2.2, 15, 6] }, RW = ROADS.map(k => W[k]!);
export interface Flat { p: Int16Array; i: Uint16Array | Uint32Array; } export interface Road { p: Int16Array; n: Int8Array; i: Uint16Array | Uint32Array; } export interface Built { p: Int16Array; n: Int8Array; b: Uint8Array; i: Uint16Array | Uint32Array; top: number; }
export interface Chunk { road: Road | null; build: Built | null; trees: Int16Array | null; }
export type Ask = { id: number; do: 'tile'; url: string; key: string; level: Level } | { id: number; do: 'chunk'; key: string; c: number; asp: number } | { do: 'forget'; key: string };
export interface TileHead { land: Flat | null; road: Road | null; wet: boolean; chunks: Uint8Array; labels: { x: number; y: number; a: number | null; p: number; l: number; t: string }[]; safe: TileData['safe'] | null; streets: TileData['streets'] | null; }
/** color de fondo de la tesela: tierra */ const POLY_LAND = 16;
type Kept = { d: TileData; line: Map<number, number[]>; build: Map<number, number[]>; tree: Map<number, number[]>; lo: Uint32Array; bo: Uint32Array };
const kept = new Map<string, Kept>(), IX = (nv: number, a: number[] | Uint32Array) => nv < 65536 ? Uint16Array.from(a) : Uint32Array.from(a);
export function land(poly: Rings[]): Flat | null {
  const P: number[] = [0, 0, POLY_LAND, Q, 0, POLY_LAND, Q, Q, POLY_LAND, 0, Q, POLY_LAND], I: number[] = [0, 1, 2, 0, 2, 3]; poly.forEach((r, k) => { let o = 0; const n = r.len.length; for (let a = 0; a < n;) { let b = a + 1; while (b < n && r.len[b]! & 1) b++; const s = o; let m = 0; const holes: number[] = []; for (let j = a; j < b; j++) { if (j > a) holes.push(m); m += r.len[j]! >>> 1; } o += m; const v = r.xy.subarray(s * 2, o * 2), base = P.length / 3; for (let j = 0; j < v.length; j += 2) P.push(v[j]!, v[j + 1]!, k); for (const t of earcut(v, holes.length ? holes : null, 2)) I.push(base + t); a = b; } });
  const p = new Int16Array(P.length / 3 * 4); for (let i = 0, j = 0; i < P.length; i += 3, j += 4) { p[j] = P[i]!; p[j + 1] = P[i + 1]!; p[j + 2] = P[i + 2]!; } return { p, i: IX(p.length / 4, I) };
}
/** Cintas con la normal guardada aparte: el ancho lo pone la tarjeta gráfica, y así las calles nunca se quedan en menos de un píxel. */
export function roads(d: TileData, lo: Uint32Array, ids: number[], asp: number): Road | null {
  const P: number[] = [], N: number[] = [], I: number[] = [], cls = d.line.cls, xy = d.line.xy; ids = [...ids].sort((a, b) => RW[cls[a]!]![2] - RW[cls[b]!]![2]);
  for (const l of ids) { const n = d.line.n[l]!, o = lo[l]!, [w, col] = RW[cls[l]!]!, pts: [number, number][] = []; for (let i = 0; i < n; i++) { const x = xy[(o + i) * 2]!, y = xy[(o + i) * 2 + 1]!, q = pts[pts.length - 1]; if (!q || q[0] !== x || q[1] !== y) pts.push([x, y]); } const m = pts.length; if (m < 2) continue; const wq = Math.round(w * 4);
    const dir = (i: number) => { const a = pts[i]!, b = pts[i + 1]!, dx = (b[0] - a[0]) * asp, dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1; return [dx / L, dy / L] as const; }, put = (i: number, nx: number, ny: number) => { P.push(pts[i]![0], pts[i]![1], col, wq); N.push(Math.round(nx * 60), Math.round(ny * 60)); return P.length / 4 - 1; };
    let a = -1, b = -1; for (let i = 0; i < m; i++) { const e = dir(Math.min(i, m - 2)), p = dir(Math.max(0, i - 1)); let nx = -(e[1] + p[1]), ny = e[0] + p[0]; const L = Math.hypot(nx, ny); if (L < .5) { nx = -e[1]; ny = e[0]; } else { const k = Math.min(1.9, 2 / L) / L; nx *= k; ny *= k; }
      if (i === 0 || i === m - 1) { const s = i ? 1 : -1, c = put(i, 0, 0), l0 = put(i, nx, ny), r0 = put(i, -nx, -ny), t = put(i, e[0] * s, e[1] * s), u = put(i, (nx + e[0] * s) * .7071, (ny + e[1] * s) * .7071), v = put(i, (-nx + e[0] * s) * .7071, (-ny + e[1] * s) * .7071); I.push(c, l0, u, c, u, t, c, t, v, c, v, r0); if (i) I.push(a, b, l0, b, r0, l0); a = l0; b = r0; }
      else { const l0 = put(i, nx, ny), r0 = put(i, -nx, -ny); I.push(a, b, l0, b, r0, l0); a = l0; b = r0; } } }
  return I.length ? { p: Int16Array.from(P), n: Int8Array.from(N), i: IX(P.length / 4, I) } : null;
}
/** Tejados y fachadas en enteros de 16 bits. */
export function buildings(d: TileData, bo: Uint32Array, ids: number[], asp: number): Built | null {
  const B = d.build, v = B.xy; let nv = 0, tri: number[][] = []; const span = ids.map(e => { let j = bo[e * 2]!, o = bo[e * 2 + 1]!, m = 0; const holes: number[] = [], rings: [number, number][] = []; do { if (m) holes.push(m); const n = B.len[j]! >>> 1; rings.push([o + m, n]); m += n; j++; } while (j < B.len.length && B.len[j]! & 1); nv += m; tri.push(earcut(v.subarray(o * 2, (o + m) * 2), holes.length ? holes : null, 2)); return { e, o, m, rings }; }); if (!nv) return null;
  const N = nv * 5, P = new Int16Array(N * 4), Z = new Int8Array(N * 4), M = new Uint8Array(N * 4); let ni = nv * 6; for (const t of tri) ni += t.length; const I = N < 65536 ? new Uint16Array(ni) : new Uint32Array(ni); let at = 0, q = 0, w = nv, top = 0; const put = (i: number, x: number, y: number, h: number, nx: number, ny: number, nz: number, id: number, cat: number, hh: number) => { i *= 4; P[i] = x; P[i + 1] = y; P[i + 2] = h; Z[i] = nx; Z[i + 1] = ny; Z[i + 2] = nz; M[i] = id; M[i + 1] = cat; M[i + 2] = hh; };
  // Se guardan como (este, norte, altura); el sombreador las pone de pie
  span.forEach(({ e, o, m, rings }, s) => { const hh = Math.min(255, B.h[e]! * 2), h = Math.round(B.h[e]! * 5), id = (v[o * 2]! * 73 + v[o * 2 + 1]! * 151) & 255, cat = B.cat[e]! & 63; if (h > top) top = h; for (let i = 0; i < m; i++) put(at + i, v[(o + i) * 2]!, v[(o + i) * 2 + 1]!, h, 0, 127, 0, id, cat, hh); for (const t of tri[s]!) I[q++] = at + t; at += m;
    for (const [a, n] of rings) for (let i = 0; i < n; i++) { const c = a + i, f = a + (i + 1) % n, x0 = v[c * 2]!, y0 = v[c * 2 + 1]!, x1 = v[f * 2]!, y1 = v[f * 2 + 1]!, dx = (x1 - x0) * asp, dy = y1 - y0, L = Math.hypot(dx, dy) || 1, nx = dy / L * 127, nz = dx / L * 127; put(w, x0, y0, h, nx, 0, nz, id, cat, hh); put(w + 1, x0, y0, 0, nx, 0, nz, id, cat, hh); put(w + 2, x1, y1, 0, nx, 0, nz, id, cat, hh); put(w + 3, x1, y1, h, nx, 0, nz, id, cat, hh); I[q++] = w; I[q++] = w + 1; I[q++] = w + 2; I[q++] = w; I[q++] = w + 2; I[q++] = w + 3; w += 4; } });
  return { p: P, n: Z, b: M, i: I, top };
}
const cellOf = (x: number, y: number) => Math.min(CH - 1, Math.max(0, Math.floor(y / Q * CH))) * CH + Math.min(CH - 1, Math.max(0, Math.floor(x / Q * CH))), into = (m: Map<number, number[]>, k: number, v: number) => { const l = m.get(k); if (l) l.push(v); else m.set(k, [v]); };
export function open(d: TileData): Kept {
  const lo = new Uint32Array(d.line.n.length), line = new Map<number, number[]>(), build = new Map<number, number[]>(), tree = new Map<number, number[]>(); let o = 0; d.line.n.forEach((n, i) => { lo[i] = o; const m = o + (n >> 1); into(line, cellOf(d.line.xy[m * 2]!, d.line.xy[m * 2 + 1]!), i); o += n; });
  const bo = new Uint32Array(d.build.h.length * 2); let e = -1; o = 0; d.build.len.forEach((l, j) => { if (!(l & 1)) { e++; bo[e * 2] = j; bo[e * 2 + 1] = o; into(build, cellOf(d.build.xy[o * 2]!, d.build.xy[o * 2 + 1]!), e); } o += l >>> 1; }); for (let i = 0; i < d.trees.length / 2; i++) into(tree, cellOf(d.trees[i * 2]!, d.trees[i * 2 + 1]!), i); return { d, line, build, tree, lo, bo };
}
const bufs = (o: unknown, s = new Set<ArrayBuffer>()): ArrayBuffer[] => { if (ArrayBuffer.isView(o)) s.add(o.buffer as ArrayBuffer); else if (o && typeof o === 'object') for (const v of Object.values(o)) bufs(v, s); return [...s]; };
self.onmessage = async (e: MessageEvent<Ask>) => {
  const m = e.data; if (m.do === 'forget') { kept.delete(m.key); return; }
  try {
    if (m.do === 'tile') {
      const r = await fetch(m.url); if (!r.ok) throw new Error(String(r.status)); const d = decode(inflateSync(new Uint8Array(await r.arrayBuffer()))), k = open(d), L = d.labels, head: TileHead = { land: land(d.poly), road: null, wet: d.poly[POLY.indexOf('water')]!.len.length > 0, chunks: new Uint8Array(CH * CH), labels: L.text.map((t, i) => ({ t, x: L.xy[i * 2]!, y: L.xy[i * 2 + 1]!, a: L.ang[i] ? (L.ang[i]! - 1) * Math.PI / 180 : null, p: L.pri[i]!, l: L.len[i]! })), safe: null, streets: null };
      if (m.level === 'd') { kept.set(m.key, k); for (const s of [k.line, k.build, k.tree]) for (const c of s.keys()) head.chunks[c] = 1; head.safe = structuredClone(d.safe); head.streets = structuredClone(d.streets); } else head.road = roads(d, k.lo, d.line.n.reduce<number[]>((a, _, i) => (a.push(i), a), []), 1); (self as unknown as Worker).postMessage({ id: m.id, ok: head }, { transfer: bufs(head) });
    } else {
      const k = kept.get(m.key); if (!k) throw new Error('olvidada'); const T = k.tree.get(m.c), out: Chunk = { road: roads(k.d, k.lo, k.line.get(m.c) ?? [], m.asp), build: buildings(k.d, k.bo, k.build.get(m.c) ?? [], m.asp), trees: T ? Int16Array.from(T.flatMap(i => [k.d.trees[i * 2]!, k.d.trees[i * 2 + 1]!])) : null }; (self as unknown as Worker).postMessage({ id: m.id, ok: out }, { transfer: bufs(out) });
    }
  } catch (x) { postMessage({ id: m.id, no: String((x as Error).message ?? x) }); }
};

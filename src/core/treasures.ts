/**
 * Generación espacial persistente, en cuatro capas independientes que comparten reglas:
 *  - zonas: celdas de 200 m con entre 1 y 4 tesoros en parques, plazas y paseos (los de la primera versión, sin tocar);
 *  - calles: alrededor de una moneda por calle, y más cuanto más larga es, repartidas a lo largo de sus aceras;
 *  - refuerzo: hasta 4 más en las celdas con mucho parque;
 *  - segunda ronda por las calles: otra tanda en los huecos que deja la primera.
 * Cada capa se añadió sin mover las anteriores: lo que un jugador ya encontró sigue siendo lo mismo.
 * El identificador (región:lugar:oleada:n) es la clave de todo: un tesoro reclamado queda anotado para siempre y no
 * puede volver a salir de su escondite. Más monedas no cambia cuáles salen: cada una se sortea con las mismas probabilidades.
 */
import { hash32, hashStr, mulberry } from './rng';
import { dist, type Region, type XY } from './geo';
export type Place = 0 | 1 | 2 | 3 | 4;        // parque, plaza, calle peatonal, senda, acera
export const PLACE_NAME = ['un parque', 'una plaza', 'una calle peatonal', 'un paseo', 'una acera'] as const;
export interface Treasure { id: string; x: number; y: number; coin: string; seed: number; place: Place; own?: boolean; note?: string; }
export interface SafeIndex { cell: number; x0: number; y0: number; unit: number; cells: Record<string, [number, number]>; n: number; }
type Grid = { x0: number; y0: number; unit: number };
const unpack = (d: Uint32Array, g: Grid, i: number): XY & { place: Place } => { const lo = d[i * 2]!, hi = d[i * 2 + 1]!; return { x: g.x0 + (lo & 0x1ffff) * g.unit, y: g.y0 + (((lo >>> 17) | (hi << 15)) & 0x1ffff) * g.unit, place: ((hi >>> 2) & 7) as Place }; };
const pair = async <T>(u: string) => { const get = async (e: string) => { const r = await fetch(u + e); if (!r.ok) throw new Error(u + e); return r; }; const [i, b] = await Promise.all([get('.json').then(r => r.json() as Promise<T>), get('.bin').then(r => r.arrayBuffer())]); return [i, new Uint32Array(b)] as const; };
export interface StreetIndex extends Grid { /** identidad estable de cada calle */ id: number[]; /** puntos de cada una, ordenados de punta a punta */ n: number[]; /** metros con acera útil */ len: number[]; }
/** Puntos de acera de cada calle con nombre, con un índice por celdas para saber cuáles pasan cerca. */
export class StreetPoints {
  readonly start: number[] = []; private near = new Map<number, number[]>(); static CELL = 200;
  constructor(readonly ix: StreetIndex, private readonly d: Uint32Array) {
    let o = 0; ix.n.forEach((n, s) => { this.start.push(o); let last = NaN; for (let i = 0; i < n; i++) { const q = this.at(o + i), k = this.key(q); if (k === last) continue; last = k; const l = this.near.get(k); if (!l) this.near.set(k, [s]); else if (l[l.length - 1] !== s) l.push(s); } o += n; });
  }
  static async load(region: Region, base = '') { const [i, d] = await pair<StreetIndex>(base + region.streets); return new StreetPoints(i, d); }
  at(i: number) { return unpack(this.d, this.ix, i); }
  private key(p: XY) { return Math.floor((p.x - this.ix.x0) / StreetPoints.CELL) * 1000 + Math.floor((p.y - this.ix.y0) / StreetPoints.CELL); }
  around(p: XY, radius: number): Set<number> { const out = new Set<number>(), r = Math.ceil(radius / StreetPoints.CELL), k = this.key(p); for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) for (const s of this.near.get(k + dx * 1000 + dy) ?? []) out.add(s); return out; }
}
export class SafePoints {
  constructor(readonly ix: SafeIndex, private readonly d: Uint32Array) {}
  static async load(region: Region, base = ''): Promise<SafePoints> { const [i, d] = await pair<SafeIndex>(base + region.safe); return new SafePoints(i, d); }
  at(i: number) { return unpack(this.d, this.ix, i); }
  cellOf(p: XY) { return Math.floor((p.x - this.ix.x0) / this.ix.cell) * 1000 + Math.floor((p.y - this.ix.y0) / this.ix.cell); }
  cell(k: number): [number, number] | undefined { return this.ix.cells[k]; }
  /** Punto seguro más cercano: valida escondites del jugador. */
  nearest(p: XY, max = 40): (XY & { place: Place; d: number }) | null {
    let best: (XY & { place: Place; d: number }) | null = null; const c = this.cellOf(p);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) { const s = this.cell(c + dx * 1000 + dy); if (s) for (let i = s[0]; i < s[0] + s[1]; i++) { const q = this.at(i), d = dist(p, q); if (d <= max && (!best || d < best.d)) best = { ...q, d }; } }
    return best;
  }
}
export const WAVE_MS = 86400e3;                // un lugar vaciado se repone al día siguiente, en otros puntos y con otros ids
export interface CellState { w: number; /** instante en que se vació */ t?: number; }
/** Metros de acera por moneda: una calle corriente tiene una; una avenida de 1 km, cinco o seis. Ninguna se queda sin moneda. */
export const STREET_M = 190, STREET2_M = 120;
/** Un «lugar» es una celda (número), una celda con refuerzo (`x…`), una calle (`s…`) o su segunda ronda (`t…`). También es su clave en la partida guardada. */
type Spot = number | string;
export class TreasureField {
  private cache = new Map<string, Treasure[]>();
  constructor(readonly region: Region, readonly safe: SafePoints, readonly playerSeed: number, private readonly pick: (u: number) => string, readonly streets: StreetPoints | null = null) {}
  private keep(key: string, l: Treasure[]) { this.cache.set(key, l); if (this.cache.size > 1600) this.cache.delete(this.cache.keys().next().value!); return l; }
  /** Reparto a lo largo de la calle: se divide en tramos iguales y cada uno esconde una moneda en un punto al azar. */
  private street(s: number, wave: number): Treasure[] {
    const S = this.streets!, id = S.ix.id[s]!, key = `s${id}:${wave}`, c = this.cache.get(key); if (c) return c; const rng = mulberry(hash32(this.playerSeed, hashStr(this.region.id), id, wave ^ 0x5ca1e)), m = S.ix.n[s]!, n = Math.max(1, Math.round(S.ix.len[s]! / STREET_M + (rng() - .5) * .8)), out: Treasure[] = [];
    for (let k = 0; k < n; k++) { let q = S.at(S.start[s]!); for (let t = 0; t < 8; t++) { q = S.at(S.start[s]! + Math.min(m - 1, Math.floor((k + rng()) * m / n))); if (out.every(o => dist(o, q) > 30)) break; } if (out.every(o => dist(o, q) > 14)) out.push({ id: `${this.region.id}:s${id.toString(36)}:${wave}:${k}`, x: q.x, y: q.y, place: q.place, coin: this.pick(rng()), seed: hash32(this.playerSeed, id, wave, k) }); }
    return this.keep(key, out);
  }
  /** Segunda ronda: tramos de 120 m y siempre a más de 22 m de las monedas de la primera, para que cada una se busque por separado. */
  private second(s: number, wave: number): Treasure[] {
    const S = this.streets!, id = S.ix.id[s]!, key = `t${id}:${wave}`, c = this.cache.get(key); if (c) return c; const rng = mulberry(hash32(this.playerSeed, hashStr(this.region.id), id, wave ^ 0x2d0ab1e)), m = S.ix.n[s]!, n = Math.max(1, Math.round(S.ix.len[s]! / STREET2_M)), first = this.street(s, 0), out: Treasure[] = [];
    for (let k = 0; k < n; k++) for (let t = 0; t < 10; t++) { const q = S.at(S.start[s]! + Math.min(m - 1, Math.floor((k + rng()) * m / n))); if (!first.every(o => dist(o, q) > 22) || !out.every(o => dist(o, q) > 26)) continue; out.push({ id: `${this.region.id}:t${id.toString(36)}:${wave}:${k}`, x: q.x, y: q.y, place: q.place, coin: this.pick(rng()), seed: hash32(this.playerSeed, id, wave, k + 500) }); break; }
    return this.keep(key, out);
  }
  private extra(cell: number, wave: number): Treasure[] {
    const key = `x${cell}:${wave}`, c = this.cache.get(key); if (c) return c; const s = this.safe.cell(cell), out: Treasure[] = [], n = s ? Math.floor(s[1] / 30) : 0; if (!s || !n) return out; const rng = mulberry(hash32(this.playerSeed, hashStr(this.region.id), cell, wave ^ 0xb0b0));
    for (let k = 0; k < n; k++) for (let t = 0; t < 10; t++) { const q = this.safe.at(s[0] + Math.floor(rng() * s[1])); if (!out.every(o => dist(o, q) > 34)) continue; out.push({ id: `${this.region.id}:x${cell}:${wave}:${k}`, x: q.x, y: q.y, place: q.place, coin: this.pick(rng()), seed: hash32(this.playerSeed, cell, wave, k + 100) }); break; }
    return this.keep(key, out);
  }
  private list(p: Spot, wave: number) { return typeof p === 'number' ? this.gen(p, wave) : p[0] === 'x' ? this.extra(+p.slice(1), wave) : p[0] === 't' ? this.second(+p.slice(1), wave) : this.street(+p.slice(1), wave); }
  private stateKey(p: Spot) { return typeof p === 'string' && p[0] !== 'x' ? `${p[0]}${this.streets!.ix.id[+p.slice(1)]!.toString(36)}` : String(p); }
  private gen(cell: number, wave: number): Treasure[] {
    const key = `${cell}:${wave}`, c = this.cache.get(key); if (c) return c;
    const s = this.safe.cell(cell), out: Treasure[] = []; if (!s) return out;
    const rng = mulberry(hash32(this.playerSeed, hashStr(this.region.id), cell, wave)), n = Math.min(4, 1 + Math.floor(Math.sqrt(s[1]) / 4.2 + rng() * 0.9));
    for (let k = 0; k < n; k++) {
      let q = this.safe.at(s[0]);
      for (let t = 0; t < 12; t++) { q = this.safe.at(s[0] + Math.floor(rng() * s[1])); if (out.every(o => dist(o, q) > 32)) break; }
      if (!out.every(o => dist(o, q) > 14)) continue;
      out.push({ id: `${this.region.id}:${cell}:${wave}:${k}`, x: q.x, y: q.y, place: q.place, coin: this.pick(rng()), seed: hash32(this.playerSeed, cell, wave, k) });
    }
    return this.keep(key, out);
  }
  /** Tesoros vivos del lugar. Actualiza la oleada si toca reponer. */
  cell(p: Spot, st: Record<string, CellState>, claimed: (id: string) => boolean, now: number): Treasure[] {
    const k = this.stateKey(p); let s = st[k]; const list = this.list(p, s?.w ?? 0), live = list.filter(t => !claimed(t.id)); if (live.length || !list.length) return live;
    if (!s) s = st[k] = { w: 0 }; if (!s.t) { s.t = now; return []; }
    if (now - s.t >= WAVE_MS) { st[k] = { w: s.w + 1 }; return this.list(p, s.w + 1).filter(t => !claimed(t.id)); } return [];
  }
  near(p: XY, radius: number, st: Record<string, CellState>, claimed: (id: string) => boolean, now: number): Treasure[] {
    const out: Treasure[] = [], c = this.safe.ix.cell, r = Math.ceil(radius / c), k = this.safe.cellOf(p), add = (s: Spot) => { for (const t of this.cell(s, st, claimed, now)) if (dist(p, t) <= radius) out.push(t); };
    for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) { const q = k + dx * 1000 + dy; add(q); add(`x${q}`); }
    if (this.streets) for (const s of this.streets.around(p, radius)) { add(`s${s}`); add(`t${s}`); }
    return out;
  }
}

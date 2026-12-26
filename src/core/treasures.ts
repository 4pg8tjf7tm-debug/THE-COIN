/**
 * Generación espacial persistente, en cuatro capas independientes que comparten reglas:
 *  - zonas: celdas de 200 m con entre 1 y 4 tesoros en parques, plazas y paseos (los de la primera versión, sin tocar);
 *  - calles: alrededor de una moneda por calle, y más cuanto más larga es, repartidas a lo largo de sus aceras;
 *  - refuerzo: hasta 4 más en las celdas con mucho parque;
 *  - segunda ronda por las calles: otra tanda en los huecos que deja la primera.
 * Cada capa se añadió sin mover las anteriores: lo que un jugador ya encontró sigue siendo lo mismo.
 * El identificador (región:lugar:oleada:n) es la clave de todo: un tesoro reclamado queda anotado para siempre y no
 * puede volver a salir de su escondite. Más monedas no cambia cuáles salen: cada una se sortea con las mismas probabilidades.
 *
 * Reposición: las capas de un mismo sitio forman una «zona» (una celda, o un tramo de calle). Tres horas después de recoger más de la
 * mitad de sus monedas, la zona entera pasa a la oleada siguiente: monedas nuevas en otros puntos. El instante sale de las fechas
 * de los hallazgos, así que cuenta igual con la aplicación cerrada.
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
  /** Punto seguro más cercano. */
  nearest(p: XY, max = 40): (XY & { place: Place; d: number }) | null {
    let best: (XY & { place: Place; d: number }) | null = null; const c = this.cellOf(p);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) { const s = this.cell(c + dx * 1000 + dy); if (s) for (let i = s[0]; i < s[0] + s[1]; i++) { const q = this.at(i), d = dist(p, q); if (d <= max && (!best || d < best.d)) best = { ...q, d }; } }
    return best;
  }
}
/** Espera desde que se recoge la mayoría de una zona hasta que se repone. */ export const REFILL_MS = 3 * 3600e3;
/** Cuántas hay que recoger para que la zona empiece a contar: más de la mitad. */ export const majority = (n: number) => Math.floor(n / 2) + 1;
export interface CellState { w: number; /** lo escribían las versiones hasta la 1.2.0; ya no se usa */ t?: number; }
/** Metros de acera por moneda: una calle corriente tiene una; una avenida de 1 km, cinco o seis. Ninguna se queda sin moneda. */
export const STREET_M = 190, STREET2_M = 120;
/** Las calles largas se reponen por tramos de unos 600 m: nadie tiene que vaciar una avenida entera para que vuelva a tener monedas. */
export const STRETCH_M = 600;
/** Separación que se busca entre una moneda nueva y las que hubo antes en esa zona. */ const AWAY = 20;
/** Cuándo se recogió un tesoro, o undefined si sigue enterrado. */ export type ClaimedAt = (id: string) => number | undefined;
type Pt = XY & { place: Place };
export class TreasureField {
  private cache = new Map<string, Treasure[]>(); /** Tesoro que el jugador tiene ahora bajo el detector: su zona no se repone mientras. */ hold: (id: string) => boolean = () => false;
  constructor(readonly region: Region, readonly safe: SafePoints, readonly playerSeed: number, private readonly pick: (u: number) => string, readonly streets: StreetPoints | null = null) {}
  private keep(key: string, l: Treasure[]) { this.cache.set(key, l); if (this.cache.size > 1600) this.cache.delete(this.cache.keys().next().value!); return l; }
  /** Punto al azar para una oleada nueva: separado de sus compañeras y, mientras haya sitio, lejos de donde estaban las anteriores. */
  private spot(draw: () => Pt, peers: Treasure[], gap: number, old: Treasure[], wide = draw): Pt | null {
    let best: Pt | null = null, bd = -1; for (let t = 0; t < 48; t++) { if (t > 23 && bd > AWAY / 2) break; const q = t < 24 ? draw() : wide(); if (!peers.every(o => dist(o, q) > gap)) continue; let d = Infinity; for (const o of old) d = Math.min(d, dist(o, q)); if (d > bd) { best = q; bd = d; } if (bd > AWAY) break; } return best;
  }
  private onStreet(s: number, wave: number) { return wave < 0 ? [] : [...this.street(s, wave), ...this.second(s, wave)]; }
  private inCell(c: number, wave: number) { return wave < 0 ? [] : [...this.gen(c, wave), ...this.extra(c, wave)]; }
  /** Reparto a lo largo de la calle: se divide en tramos iguales y cada uno esconde una moneda en un punto al azar. */
  street(s: number, wave: number): Treasure[] {
    const S = this.streets!, id = S.ix.id[s]!, key = `s${id}:${wave}`, c = this.cache.get(key); if (c) return c; const rng = mulberry(hash32(this.playerSeed, hashStr(this.region.id), id, wave ^ 0x5ca1e)), m = S.ix.n[s]!, n = Math.max(1, Math.round(S.ix.len[s]! / STREET_M + (rng() - .5) * .8)), out: Treasure[] = [], old = this.onStreet(s, wave - 1);
    for (let k = 0; k < n; k++) { const draw = () => S.at(S.start[s]! + Math.min(m - 1, Math.floor((k + rng()) * m / n))), any = () => S.at(S.start[s]! + Math.floor(rng() * m)); let q: Pt | null = S.at(S.start[s]!); if (wave) q = this.spot(draw, out, 14, old, S.ix.len[s]! < STRETCH_M ? any : draw); else for (let t = 0; t < 8; t++) { q = draw(); if (out.every(o => dist(o, q!) > 30)) break; } if (q && out.every(o => dist(o, q!) > 14)) out.push({ id: `${this.region.id}:s${id.toString(36)}:${wave}:${k}`, x: q.x, y: q.y, place: q.place, coin: this.pick(rng()), seed: hash32(this.playerSeed, id, wave, k) }); }
    return this.keep(key, out);
  }
  /** Segunda ronda: tramos de 120 m y siempre a más de 22 m de las monedas de la primera, para que cada una se busque por separado. */
  second(s: number, wave: number): Treasure[] {
    const S = this.streets!, id = S.ix.id[s]!, key = `t${id}:${wave}`, c = this.cache.get(key); if (c) return c; const rng = mulberry(hash32(this.playerSeed, hashStr(this.region.id), id, wave ^ 0x2d0ab1e)), m = S.ix.n[s]!, n = Math.max(1, Math.round(S.ix.len[s]! / STREET2_M)), first = this.street(s, wave), old = this.onStreet(s, wave - 1), out: Treasure[] = [];
    for (let k = 0; k < n; k++) { const draw = () => S.at(S.start[s]! + Math.min(m - 1, Math.floor((k + rng()) * m / n))), any = () => S.at(S.start[s]! + Math.floor(rng() * m)); let q: Pt | null = null; if (wave) q = this.spot(draw, [...first, ...out], 22, old, S.ix.len[s]! < STRETCH_M ? any : draw); else for (let t = 0; t < 10 && !q; t++) { const p = draw(); if (first.every(o => dist(o, p) > 22) && out.every(o => dist(o, p) > 26)) q = p; } if (q) out.push({ id: `${this.region.id}:t${id.toString(36)}:${wave}:${k}`, x: q.x, y: q.y, place: q.place, coin: this.pick(rng()), seed: hash32(this.playerSeed, id, wave, k + 500) }); }
    return this.keep(key, out);
  }
  private extra(cell: number, wave: number): Treasure[] {
    const key = `x${cell}:${wave}`, c = this.cache.get(key); if (c) return c; const s = this.safe.cell(cell), out: Treasure[] = [], n = s ? Math.floor(s[1] / 30) : 0; if (!s || !n) return out; const rng = mulberry(hash32(this.playerSeed, hashStr(this.region.id), cell, wave ^ 0xb0b0)), draw = () => this.safe.at(s[0] + Math.floor(rng() * s[1])), first = wave ? this.gen(cell, wave) : [], old = this.inCell(cell, wave - 1);
    for (let k = 0; k < n; k++) { let q: Pt | null = null; if (wave) q = this.spot(draw, [...first, ...out], 22, old); else for (let t = 0; t < 10 && !q; t++) { const p = draw(); if (out.every(o => dist(o, p) > 34)) q = p; } if (q) out.push({ id: `${this.region.id}:x${cell}:${wave}:${k}`, x: q.x, y: q.y, place: q.place, coin: this.pick(rng()), seed: hash32(this.playerSeed, cell, wave, k + 100) }); }
    return this.keep(key, out);
  }
  private gen(cell: number, wave: number): Treasure[] {
    const key = `${cell}:${wave}`, c = this.cache.get(key); if (c) return c;
    const s = this.safe.cell(cell), out: Treasure[] = []; if (!s) return out;
    const rng = mulberry(hash32(this.playerSeed, hashStr(this.region.id), cell, wave)), n = Math.min(4, 1 + Math.floor(Math.sqrt(s[1]) / 4.2 + rng() * 0.9)), draw = () => this.safe.at(s[0] + Math.floor(rng() * s[1])), old = this.inCell(cell, wave - 1);
    for (let k = 0; k < n; k++) {
      let q: Pt | null = this.safe.at(s[0]);
      if (wave) q = this.spot(draw, out, 14, old); else for (let t = 0; t < 12; t++) { q = draw(); if (out.every(o => dist(o, q!) > 32)) break; }
      if (!q || !out.every(o => dist(o, q!) > 14)) continue;
      out.push({ id: `${this.region.id}:${cell}:${wave}:${k}`, x: q.x, y: q.y, place: q.place, coin: this.pick(rng()), seed: hash32(this.playerSeed, cell, wave, k) });
    }
    return this.keep(key, out);
  }
  /** Tesoros vivos de una zona. Si le toca, la pasa a la oleada siguiente. `keys[0]` es su clave en la partida; las demás, las que usaban versiones anteriores. */
  private zone(keys: string[], list: (wave: number) => Treasure[], st: Record<string, CellState>, at: ClaimedAt, now: number): Treasure[] {
    const w = Math.max(0, ...keys.map(k => st[k]?.w ?? 0)), l = list(w), live: Treasure[] = [], got: number[] = []; for (const t of l) { const c = at(t.id); if (c === undefined) live.push(t); else got.push(c); }
    const need = majority(l.length); if (!l.length || got.length < need) return live; const since = now - got.sort((a, b) => a - b)[need - 1]!;
    // una fecha futura es un reloj que se ha corregido: no puede dejar la zona vacía para siempre
    if ((since < REFILL_MS && since > -60e3) || live.some(t => this.hold(t.id))) return live; st[keys[0]!] = { w: w + 1 }; return list(w + 1).filter(t => at(t.id) === undefined);
  }
  /** Parques, plazas y paseos de una celda de 200 m. */
  cell(c: number, st: Record<string, CellState>, at: ClaimedAt, now: number) { return this.zone([String(c), `x${c}`], w => this.inCell(c, w), st, at, now); }
  /** Una calle, tramo a tramo. */
  along(s: number, st: Record<string, CellState>, at: ClaimedAt, now: number): Treasure[] {
    const S = this.streets!, id = S.ix.id[s]!.toString(36), len = S.ix.len[s]!, n = Math.max(1, Math.round(len / STRETCH_M)), old = [`s${id}`, `t${id}`]; if (n === 1) return this.zone(old, w => this.onStreet(s, w), st, at, now);
    const out: Treasure[] = []; for (let j = 0; j < n; j++) out.push(...this.zone([`s${id}.${j}`, ...old], w => { const cut = (l: Treasure[], slots: number) => l.filter(t => Math.min(n - 1, Math.floor((+t.id.slice(t.id.lastIndexOf(':') + 1) + .5) / slots * n)) === j); const a = this.street(s, w), b = this.second(s, w); return [...cut(a, Math.max(1, Math.round(len / STREET_M))), ...cut(b, Math.max(1, Math.round(len / STREET2_M)))]; }, st, at, now)); return out;
  }
  near(p: XY, radius: number, st: Record<string, CellState>, at: ClaimedAt, now: number): Treasure[] {
    const out: Treasure[] = [], c = this.safe.ix.cell, r = Math.ceil(radius / c), k = this.safe.cellOf(p), add = (l: Treasure[]) => { for (const t of l) if (dist(p, t) <= radius) out.push(t); };
    for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) add(this.cell(k + dx * 1000 + dy, st, at, now));
    if (this.streets) for (const s of this.streets.around(p, radius)) add(this.along(s, st, at, now));
    return out;
  }
}

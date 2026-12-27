/**
 * El terreno de juego: toda España. Cada tesela del mapa es un campo de tesoros independiente con sus parques, plazas, paseos, playas y aceras;
 * solo se cargan las que rodean al jugador. El identificador lleva la tesela delante, así que ningún tesoro se repite en otro sitio.
 */
import { HERE, metersLat, metersLon, type LatLon, type XY } from './geo';
import { hash32, mulberry } from './rng';
import { SafePoints, StreetPoints, TreasureField, type CellState, type ClaimedAt, type Place, type Treasure } from './treasures';
import { cornerOf, CX, CY, keyOf, LAT0, LON0, Q, TILE, type Points } from '../map/format';
export interface Heads { has(l: 'd', key: number): boolean; tile(l: 'd', key: number): Promise<{ safe: Points | null; streets: (Points & { len: Float64Array }) | null }>; pin?(keys: number[]): void; }
export interface Spot extends LatLon { place: Place; }
interface Plot { f: TreasureField; lat: number; lon: number; mx: number; my: number; used: number; }
const T = TILE.d; export const tileKey = (p: LatLon) => keyOf(Math.floor((p.lon - LON0) / T.w + 1e-9), Math.floor((p.lat - LAT0) / T.h + 1e-9));
export function plotOf(key: number, h: { safe: Points | null; streets: (Points & { len: Float64Array }) | null }, seed: number, pick: (u: number) => string): Plot {
  const { lat, lon } = cornerOf('d', key), mid = lat + T.h / 2, mx = metersLon(mid), my = metersLat(mid), sx = T.w * mx / Q, sy = T.h * my / Q, id = key.toString(36), s = h.safe!, t = h.streets!;
  return { f: new TreasureField({ id: 'es' + id }, new SafePoints({ xy: s.xy, kind: s.kind, sx, sy }, s.id, s.n, T.w * mx / CX, T.h * my / CY, CX), seed, pick, new StreetPoints({ xy: t.xy, kind: t.kind, sx, sy }, t.id, t.n, t.len), id + '/'), lat, lon, mx, my, used: 0 };
}
export class World {
  private plots = new Map<number, Plot>(); private asked = new Set<number>(); hold: (id: string) => boolean = () => false; onReady: () => void = () => {}; private n = 0;
  constructor(readonly heads: Heads, private seed: number, private pickAt: (p: LatLon) => (u: number) => string) {}
  /** Teselas a menos de r metros. */
  private keys(p: LatLon, r: number): number[] { const dy = r / metersLat(p.lat), dx = r / metersLon(p.lat), out = new Set<number>(); for (const a of [-dy, 0, dy]) for (const b of [-dx, 0, dx]) { const k = tileKey({ lat: p.lat + a, lon: p.lon + b }); if (this.heads.has('d', k)) out.add(k); } return [...out]; }
  /** ¿Hay terreno de juego aquí? */ covers(p: LatLon) { return this.heads.has('d', tileKey(p)); }
  private async plot(k: number): Promise<Plot> { let q = this.plots.get(k); if (!q) { const h = await this.heads.tile('d', k); q = this.plots.get(k); if (!q) { const c = cornerOf('d', k); q = plotOf(k, h, this.seed, this.pickAt({ lat: c.lat + T.h / 2, lon: c.lon + T.w / 2 })); q.f.hold = id => this.hold(id); this.plots.set(k, q); } } q.used = ++this.n; if (this.plots.size > 12) { const old = [...this.plots].sort((a, b) => a[1].used - b[1].used)[0]!; this.plots.delete(old[0]); } return q; }
  /** Prepara lo que rodea al jugador. Se puede llamar a menudo: solo trabaja al cambiar de tesela. */
  follow(p: LatLon) { const ks = this.keys(p, 500); this.heads.pin?.(ks); for (const k of ks) if (!this.plots.has(k) && !this.asked.has(k)) { this.asked.add(k); void this.plot(k).then(() => this.onReady(), () => {}).finally(() => setTimeout(() => this.asked.delete(k), 4000)); } }
  ready(p: LatLon, r = 95) { return this.keys(p, r).every(k => this.plots.has(k)); }
  private local(q: Plot, p: XY): XY { const g = HERE.ll(p); return { x: (g.lon - q.lon) * q.mx, y: (g.lat - q.lat) * q.my }; }
  private back(q: Plot, p: XY): LatLon { return { lat: q.lat + p.y / q.my, lon: q.lon + p.x / q.mx }; }
  /** Tesoros vivos alrededor, en metros del marco del jugador. */
  near(p: XY, radius: number, st: Record<string, CellState>, at: ClaimedAt, now: number): Treasure[] { const out: Treasure[] = []; for (const k of this.keys(HERE.ll(p), radius)) { const q = this.plots.get(k); if (!q) continue; q.used = ++this.n; for (const t of q.f.near(this.local(q, p), radius, st, at, now)) out.push({ ...t, ...HERE.xy(this.back(q, t)) }); } return out; }
  /** Punto pisable más cercano y qué clase de sitio es. */
  nearest(p: XY, max = 60): (Spot & { d: number }) | null { let b: (Spot & { d: number }) | null = null; for (const k of this.keys(HERE.ll(p), max)) { const q = this.plots.get(k); if (!q) continue; const l = this.local(q, p), s = q.f.safe.nearest(l, max); if (s && (!b || s.d < b.d)) b = { ...this.back(q, s), place: s.place, d: s.d }; for (const i of q.f.streets!.around(l, max)) { const S = q.f.streets!; for (let j = S.start[i]!, e = j + S.n[i]!; j < e; j++) { const t = S.at(j), d = Math.hypot(t.x - l.x, t.y - l.y); if (d <= max && (!b || d < b.d)) b = { ...this.back(q, t), place: t.place, d }; } } } return b; }
  /** Aquí no pasan coches: parque, plaza, calle peatonal, paseo o playa, y lejos de cualquier acera de calle con tráfico. */
  quiet(p: XY, acc: number) { let near = false; for (const k of this.keys(HERE.ll(p), 60)) { const q = this.plots.get(k); if (!q) return false; const l = this.local(q, p), S = q.f.streets!, lim = 9 + Math.min(20, acc); for (const i of S.around(l, 60)) for (let j = S.start[i]!, e = j + S.n[i]!; j < e; j++) { const t = S.at(j); if (t.place === 4 && Math.hypot(t.x - l.x, t.y - l.y) < lim) return false; } if (q.f.safe.nearest(l, 14)) near = true; } return near; }
  /**
   * Un punto público y accesible entre dos distancias de un centro, siempre el mismo para la misma semilla. Prefiere parques, plazas y paseos;
   * si no los hay, una acera. null = en ese círculo no hay ningún sitio público donde buscar.
   */
  async spot(c: LatLon, r0: number, r1: number, seed: number, ok: (p: LatLon) => boolean = () => true): Promise<Spot | null> {
    const open: Spot[] = [], side: Spot[] = []; for (const k of this.keys(c, r1).sort((a, b) => a - b)) { const q = await this.plot(k), l = { x: (c.lon - q.lon) * q.mx, y: (c.lat - q.lat) * q.my }, add = (t: XY & { place: Place }, o: Spot[]) => { const d = Math.hypot(t.x - l.x, t.y - l.y); if (d < r0 || d > r1) return; const g = this.back(q, t); if (ok(g)) o.push({ ...g, place: t.place }); }; const S = q.f.safe, W = q.f.streets!; for (let i = 0; i < S.count; i++) add(S.at(i), open); for (let i = 0; i < W.g.kind.length; i++) { const t = W.at(i); add(t, t.place === 4 ? side : open); } }
    const l = open.length >= 6 ? open : [...open, ...side]; if (!l.length) return null; const g = mulberry(hash32(seed, 0x7e50)); return l[Math.floor(g() * l.length)]!;
  }
}

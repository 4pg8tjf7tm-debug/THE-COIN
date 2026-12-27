import type { LatLon } from '../core/geo';
import { Lottery, TOTAL } from '../core/probability';
import { inZone, zonesOf } from './origins';
import type { Coin } from './types';
export const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
/** Dentro de una rareza hay monedas algo más frecuentes que otras, pero nunca tanto como para saltar a la rareza vecina. */
export const spread = (f: number) => Math.min(1.22, Math.max(.84, f ** .2));
/**
 * Calderilla: lo que de verdad se le cae a la gente. Los euros salen a menudo, pero sin acaparar: su parte la reparten con las monedas de otros países y
 * épocas. Que en España abunden los euros españoles y las pesetas ya no se fuerza aquí: sale del origen de cada moneda.
 */
const NEAR = new Set(['Francia', 'Portugal', 'Italia', 'Alemania']);
export const change = (c: Coin) => c.r !== 0 ? 1 : c.tg === 'euro' ? c.c === 'España' ? 3.6 : NEAR.has(c.c) ? 1.7 : 1 : c.tg?.startsWith('euro') ? .74 : c.era === 'Peseta' ? 1.15 : 1;
/** El sorteo que se aplica en un sitio concreto: el que decide la moneda y el que se enseña en su ficha. */
export interface Draw { lottery: Lottery; /** monedas que están en su zona de origen */ home: Uint8Array; }
export class Catalog {
  readonly ix = new Map<string, number>(); readonly lottery: Lottery; private hay: string[] | null = null; private zones: string[]; private of: number[][]; private draws = new Map<string, Draw>(); private far: Draw;
  constructor(readonly coins: Coin[]) { coins.forEach((c, i) => this.ix.set(c.id, i)); this.lottery = Lottery.of(coins.map(c => ({ rarity: c.r, f: Math.max(c.r ? 0 : 1, spread(c.f ?? 1)) * change(c) }))); const z = new Map<string, number>(); this.of = coins.map(c => zonesOf(c).map(k => { let i = z.get(k); if (i === undefined) z.set(k, i = z.size); return i; })); this.zones = [...z.keys()]; this.far = { lottery: this.lottery, home: new Uint8Array(coins.length) }; }
  /** Sorteo en un punto del mundo. Sin ubicación, el reparto general. */
  at(p: LatLon | null, iso: string | null): Draw { if (!p) return this.far; const on = this.zones.map(z => inZone(z, p, iso)), k = on.map(v => v ? 1 : 0).join(''); let d = this.draws.get(k); if (!d) { const home = Uint8Array.from(this.of, l => l.some(i => on[i]) ? 1 : 0); this.draws.set(k, d = { home, lottery: this.lottery.boost(home) }); } return d; }
  static async load(base = ''): Promise<Catalog> { const r = await fetch(`${base}data/coins.json`); if (!r.ok) throw new Error('catálogo'); const j = await r.json() as { v: number; coins: Coin[] }; return new Catalog(j.coins); }
  get(id: string): Coin | undefined { const i = this.ix.get(id); return i === undefined ? undefined : this.coins[i]; }
  pick(u: number, d: Draw = this.far) { return this.coins[d.lottery.pick(u)]!.id; }
  /** Probabilidad exacta: la misma cifra que usa el sorteo en ese sitio. */ p(id: string, d: Draw = this.far) { const i = this.ix.get(id); return i === undefined ? 0 : d.lottery.w[i]! / TOTAL; }
  oneIn(id: string, d?: Draw) { const p = this.p(id, d); return p ? 1 / p : Infinity; }
  isHome(id: string, d: Draw) { const i = this.ix.get(id); return i !== undefined && !!d.home[i]; }
  search(q: string): number[] { this.hay ??= this.coins.map(c => plain(`${c.n} ${c.c} ${c.y} ${c.era} ${c.nom ?? ''} ${c.a.l ?? ''} ${c.b.l ?? ''}`)); const t = plain(q).split(/\s+/).filter(Boolean), o: number[] = []; this.hay.forEach((h, i) => { if (t.every(w => h.includes(w))) o.push(i); }); return o; }
}

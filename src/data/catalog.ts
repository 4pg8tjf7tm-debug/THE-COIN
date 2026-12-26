import { Lottery, TOTAL } from '../core/probability';
import type { Coin } from './types';
export const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
/** Dentro de una rareza hay monedas algo más frecuentes que otras, pero nunca tanto como para saltar a la rareza vecina. */
export const spread = (f: number) => Math.min(1.22, Math.max(.84, f ** .2));
/**
 * Calderilla: lo que de verdad se le cae a la gente por aquí. Sale a menudo y por eso se repite. Solo reparte de otra manera
 * el hueco de las comunes: el porcentaje de cada rareza no cambia, y cualquier común sigue saliendo más que la mejor poco común.
 */
const NEAR = new Set(['Francia', 'Portugal', 'Italia', 'Alemania']);
export const change = (c: Coin) => c.r !== 0 ? 1 : c.tg === 'euro' ? c.c === 'España' ? 20 : NEAR.has(c.c) ? 1.9 : 1 : c.era === 'Peseta' ? 1.9 : 1;
export class Catalog {
  readonly ix = new Map<string, number>(); readonly lottery: Lottery; private hay: string[] | null = null;
  constructor(readonly coins: Coin[]) { coins.forEach((c, i) => this.ix.set(c.id, i)); this.lottery = new Lottery(coins.map(c => ({ rarity: c.r, f: Math.max(c.r ? 0 : 1, spread(c.f ?? 1)) * change(c) }))); }
  static async load(base = ''): Promise<Catalog> { const r = await fetch(`${base}data/coins.json`); if (!r.ok) throw new Error('catálogo'); const j = await r.json() as { v: number; coins: Coin[] }; return new Catalog(j.coins); }
  get(id: string): Coin | undefined { const i = this.ix.get(id); return i === undefined ? undefined : this.coins[i]; }
  pick = (u: number) => this.coins[this.lottery.pick(u)]!.id;
  /** Probabilidad exacta configurada: la misma cifra que usa el sorteo. */ p(id: string) { const i = this.ix.get(id); return i === undefined ? 0 : this.lottery.w[i]! / TOTAL; }
  oneIn(id: string) { const p = this.p(id); return p ? 1 / p : Infinity; }
  search(q: string): number[] { this.hay ??= this.coins.map(c => plain(`${c.n} ${c.c} ${c.y} ${c.era} ${c.nom ?? ''} ${c.a.l ?? ''} ${c.b.l ?? ''}`)); const t = plain(q).split(/\s+/).filter(Boolean), o: number[] = []; this.hay.forEach((h, i) => { if (t.every(w => h.includes(w))) o.push(i); }); return o; }
}

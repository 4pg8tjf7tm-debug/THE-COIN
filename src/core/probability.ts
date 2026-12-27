/**
 * Probabilidades de aparición. Cada moneda tiene un peso ENTERO y el total es fijo, así que la suma es exactamente
 * el 100 % y «1 entre N» sale del mismo número que usa el sorteo: no hay una cifra para enseñar y otra para jugar.
 */
export type Rarity = 0 | 1 | 2 | 3 | 4 | 5 | 6;
export const RARITY = [
  { key: 'comun', name: 'Común', budget: 0.6 }, { key: 'poco-comun', name: 'Poco común', budget: 0.245 }, { key: 'rara', name: 'Rara', budget: 0.11 },
  { key: 'epica', name: 'Épica', budget: 0.029 }, { key: 'legendaria', name: 'Legendaria', budget: 0.012 }, { key: 'mitica', name: 'Mítica', budget: 0.0038 }, { key: 'extraordinaria', name: 'Extraordinaria', budget: 0.0002 },
] as const;
export const TOTAL = 1_000_000_000;
export interface Weighted { rarity: Rarity; /** frecuencia relativa dentro de su rareza (1 = normal) */ f?: number; }
/** Lo que se multiplica el peso de una moneda cuando el jugador está en su zona de origen. */ export const HOME_BONUS = 3;
export class Lottery {
  readonly w: Uint32Array; private readonly cum: Float64Array;
  /** De pesos cualesquiera a enteros que suman exactamente TOTAL. */
  constructor(readonly raw: Float64Array) {
    let sum = 0; for (const v of raw) sum += v; this.w = new Uint32Array(raw.length); let tot = 0, top = 0; for (let i = 0; i < raw.length; i++) { const v = Math.max(1, Math.floor(TOTAL * raw[i]! / sum)); this.w[i] = v; tot += v; if (raw[i]! > raw[top]!) top = i; }
    if (raw.length) this.w[top]! += TOTAL - tot;   // el resto de redondeo va a la más común
    this.cum = new Float64Array(raw.length); let a = 0; for (let i = 0; i < raw.length; i++) { a += this.w[i]!; this.cum[i] = a; }
  }
  /** Reparto de partida: cada rareza tiene su parte fija y dentro de ella mandan las frecuencias. */
  static of(items: readonly Weighted[]): Lottery { const sums = new Array(7).fill(0); for (const c of items) sums[c.rarity] += c.f ?? 1; return new Lottery(Float64Array.from(items, c => RARITY[c.rarity]!.budget * (c.f ?? 1) / sums[c.rarity])); }
  /** El mismo sorteo con algunas monedas en casa: su peso se multiplica y después se vuelve a repartir el 100 % entre todas. */
  boost(on: ArrayLike<number | boolean>, k = HOME_BONUS): Lottery { return new Lottery(this.raw.map((v, i) => on[i] ? v * k : v)); }
  pick(u: number): number { const t = Math.min(TOTAL - 1, Math.floor(u * TOTAL)); let lo = 0, hi = this.cum.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (this.cum[m]! > t) hi = m; else lo = m + 1; } return lo; }
  p(i: number) { return this.w[i]! / TOTAL; }
  oneIn(i: number) { return TOTAL / this.w[i]!; }
}
/** «1 entre 1.817»: el mismo número del sorteo, redondeado solo a la unidad. */
export const fmtOneIn = (n: number): string => Number.isFinite(n) ? `1 entre ${fmtInt(Math.max(1, n))}` : 'No aparece al azar';
export const fmtInt = (n: number) => Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');

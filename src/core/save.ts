/** Partida: documento único versionado. La colección se DERIVA de `finds`, indexado por id de tesoro → imposible duplicar. */
import type { CellState, Treasure } from './treasures';
export const SAVE_VERSION = 3;
export interface Find { /** id de moneda */ c: string; /** instante */ t: number; /** lugar genérico, nunca coordenadas */ p?: string; own?: 1; }
export interface PendingDig { tid: string; coin: string; seed: number; own?: boolean; note?: string; place?: number; sand?: { s: string; t: string }; at: number; }
export interface OwnTreasure extends Treasure { created: number; found?: number; owner: 'local'; share: 'private'; }
export interface Settings { sound: number; music: boolean; haptics: boolean; quality: 'auto' | 'alta' | 'media' | 'baja'; reduceMotion: boolean; units: 'm'; precise: boolean; keepAwake: boolean; /** seguimiento preferido */ track: 'auto' | 'camara' | 'giro' | 'webxr'; /** ajuste del ángulo cómodo */ calib: { pitch: number }; }
export interface Save {
  v: number; rev: number; id: string; seed: number; created: number; updated: number;
  finds: Record<string, Find>; cells: Record<string, CellState>; explored: number[]; own: OwnTreasure[]; dig: PendingDig | null; seen: string[];
  stats: { digs: number; meters: number; seconds: number; best: string | null }; settings: Settings; tutorial: boolean; ui: { showExplored: boolean; camExplained?: boolean };
}
export const defaults = (): Settings => ({ sound: 0.8, music: true, haptics: true, quality: 'auto', reduceMotion: false, units: 'm', precise: true, keepAwake: true, track: 'auto', calib: { pitch: 0 } });
export function fresh(seed = (Math.random() * 2 ** 32) >>> 0): Save {
  const t = Date.now(); return { v: SAVE_VERSION, rev: 0, id: `${t.toString(36)}-${seed.toString(36)}`, seed, created: t, updated: t, finds: {}, cells: {}, explored: [], own: [], dig: null, seen: [], stats: { digs: 0, meters: 0, seconds: 0, best: null }, settings: defaults(), tutorial: false, ui: { showExplored: false } };
}
const isObj = (o: unknown): o is Record<string, any> => !!o && typeof o === 'object' && !Array.isArray(o);
/** Acepta cualquier versión anterior y completa lo que falte; nunca descarta progreso reconocible. */
export function migrate(raw: unknown): Save {
  if (!isObj(raw) || typeof raw.v !== 'number') throw new Error('El archivo no es una partida de The Coin.');
  if (raw.v > SAVE_VERSION) throw new Error('Esta partida es de una versión más nueva del juego. Actualízalo para abrirla.');
  const d: any = structuredClone(raw), b = fresh(Number.isFinite(d.seed) ? d.seed >>> 0 : undefined);
  if (d.v < 2 && Array.isArray(d.coins)) { d.finds = {}; d.coins.forEach((c: any, i: number) => { d.finds[c.tid ?? `v1:${i}`] = { c: c.id, t: c.t ?? 0 }; }); }
  if (d.v < 3 && Array.isArray(d.own)) d.own.forEach((o: any) => { o.owner = 'local'; o.share = 'private'; });
  const finds: Record<string, Find> = {}; if (isObj(d.finds)) for (const [k, f] of Object.entries(d.finds)) if (isObj(f) && typeof f.c === 'string') finds[k] = { c: f.c, t: +f.t || 0, ...(f.p ? { p: String(f.p).slice(0, 40) } : {}), ...(f.own ? { own: 1 as const } : {}) };
  return { ...b, ...d, v: SAVE_VERSION, finds, cells: isObj(d.cells) ? d.cells : {}, explored: Array.isArray(d.explored) ? d.explored.filter((n: any) => Number.isInteger(n) && n >= 0) : [], own: Array.isArray(d.own) ? d.own.filter((o: any) => isObj(o) && typeof o.id === 'string' && Number.isFinite(o.x) && Number.isFinite(o.y)) : [], seen: Array.isArray(d.seen) ? d.seen : [], dig: isObj(d.dig) && d.dig.tid && !finds[d.dig.tid] ? d.dig as PendingDig : null,
    stats: { ...b.stats, ...(isObj(d.stats) ? d.stats : {}) }, settings: { ...b.settings, ...(isObj(d.settings) ? d.settings : {}) }, ui: { ...b.ui, ...(isObj(d.ui) ? d.ui : {}) } };
}
/** Importar no pisa: une ambas partidas. Las monedas de un mismo tesoro cuentan una sola vez. */
export function merge(a: Save, b: Save): Save {
  const cells: Record<string, CellState> = { ...a.cells };
  if (a.seed === b.seed) for (const [k, s] of Object.entries(b.cells)) if (!cells[k] || s.w > cells[k]!.w) cells[k] = s;
  const own = new Map(a.own.map(o => [o.id, o])); for (const o of b.own) { const p = own.get(o.id); own.set(o.id, p ? { ...p, ...(o.found ? { found: o.found } : {}) } : o); }
  const cellsSet = new Set<number>(); for (const e of [a.explored, b.explored]) { let p = 0; for (const v of e) { p += v; cellsSet.add(p); } }
  let p = 0; const explored = [...cellsSet].sort((x, y) => x - y).map(v => { const d = v - p; p = v; return d; });
  const finds = { ...b.finds, ...a.finds }, dig = [a.dig, b.dig].find(d => d && !finds[d.tid]) ?? null;
  return { ...a, finds, cells, own: [...own.values()], explored, dig, seen: [...new Set([...a.seen, ...b.seen])], tutorial: a.tutorial || b.tutorial, stats: { digs: Math.max(a.stats.digs, b.stats.digs), meters: Math.max(a.stats.meters, b.stats.meters), seconds: Math.max(a.stats.seconds, b.stats.seconds), best: a.stats.best ?? b.stats.best } };
}
export function tally(s: Save): Map<string, { n: number; first: number }> { const m = new Map<string, { n: number; first: number }>(); for (const f of Object.values(s.finds)) { const e = m.get(f.c); if (e) { e.n++; e.first = Math.min(e.first, f.t); } else m.set(f.c, { n: 1, first: f.t }); } return m; }

/** Una cifra por moneda: el centro de su intervalo estimado. Sumadas dan el valor del botín. */
export const worth = (e: readonly [number, number]) => (e[0] + e[1]) / 2;
/** Valor del botín: cada ejemplar suma, también los repetidos. */
export function loot(T: Map<string, { n: number }>, of: (id: string) => { e: [number, number] } | undefined): { pieces: number; repeats: number; lo: number; hi: number; value: number } { const o = { pieces: 0, repeats: 0, lo: 0, hi: 0, value: 0 }; for (const [id, t] of T) { const c = of(id); if (!c) continue; o.pieces += t.n; o.repeats += t.n - 1; o.lo += c.e[0] * t.n; o.hi += c.e[1] * t.n; o.value += worth(c.e) * t.n; } return o; }
/** La moneda del tutorial se queda en la colección, una sola vez por partida. */ export const GIFT = 'tutorial';

export interface Backend { read(slot: string): Promise<string | null>; write(slot: string, data: string): Promise<void>; /** guardado síncrono de emergencia al cerrar */ flush?(slot: string, data: string): void; }
/** Guarda en dos ranuras alternas: si el proceso muere a mitad de una escritura, la otra sigue siendo válida. */
export class SaveStore {
  data: Save = fresh(); private timer = 0; private chain: Promise<void> = Promise.resolve(); onError: (e: unknown) => void = () => {};
  constructor(private readonly be: Backend, readonly slot: string) {}
  async load(): Promise<Save> {
    let best: Save | null = null;
    for (const k of ['a', 'b', 'x']) try { const r = await this.be.read(`${this.slot}.${k}`); if (r) { const s = migrate(JSON.parse(r)); if (!best || s.rev > best.rev) best = s; } } catch (e) { if (k !== 'x') console.warn('ranura dañada', k, e); }
    if (best) this.data = best; return this.data;
  }
  touch(ms = 250) { if (!this.timer) this.timer = setTimeout(() => { this.timer = 0; void this.commit(); }, ms) as unknown as number; }
  commit(): Promise<void> { const d = this.data; d.rev++; d.updated = Date.now(); const js = JSON.stringify(d), k = `${this.slot}.${d.rev % 2 ? 'a' : 'b'}`; return this.chain = this.chain.then(() => this.be.write(k, js)).catch(e => this.onError(e)); }
  flush() { if (this.timer) { clearTimeout(this.timer); this.timer = 0; } if (this.be.flush) { this.data.rev++; this.data.updated = Date.now(); const { dig, ...rest } = this.data; this.be.flush(`${this.slot}.x`, JSON.stringify({ ...rest, dig: dig ? { ...dig, sand: dig.sand } : null })); } void this.commit(); }
}

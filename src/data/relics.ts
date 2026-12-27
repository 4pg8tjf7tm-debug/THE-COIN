/** Tesoros históricos: fichas, zonas del mapa y rareza. Los modelos 3D se fabrican aparte, solo cuando hacen falta. */
import type { Rarity } from '../core/probability';
export type RelicKind = 'R' | 'P' | 'T' | 'L';
export interface Relic { id: string; n: string; era: string; city: string; place: string; lat: number; lon: number; /** modelo y parámetros de la forja */ spec: string; /** lado mayor real, en mm */ max: number; /** valor aproximado en € */ v: number; kind: RelicKind; story: string; src: string; url: string; ref: { t: string; url: string } | null; r: Rarity; }
export const ZONE_R = 500;
/** Qué hay de histórico y qué de juego en cada pieza. */
export const KIND: Record<RelicKind, { n: string; d: string }> = {
  R: { n: 'Inspirado en una pieza real', d: 'El original existe o existió y no está enterrado aquí. Esta es una recreación del juego.' }, P: { n: 'Recreación plausible', d: 'El personaje y el lugar son reales. El objeto está imaginado a partir de piezas de su época.' },
  T: { n: 'Pieza de época', d: 'Así eran los objetos de este tipo en ese tiempo y lugar. No corresponde a un ejemplar concreto.' }, L: { n: 'De leyenda', d: 'Nace de una tradición, un romance o una novela, no de un hecho probado.' },
};
const STEP = [1000, 3000, 10_000, 40_000, 120_000]; export const relicRarity = (v: number): Rarity => (1 + STEP.filter(s => v >= s).length) as Rarity;
type Row = [string, string, string, string, string, number, number, string, number, number, RelicKind, string, string, string, string];
export class Relics {
  readonly list: Relic[]; private by = new Map<string, Relic>();
  constructor(raw: { fecha: string; comp: Record<string, [string, string]>; t: Row[] }) { this.date = raw.fecha; this.list = raw.t.map(([id, n, era, city, place, lat, lon, spec, max, v, kind, story, src, url, k]) => { const c = raw.comp[k]; return { id, n, era, city, place, lat, lon, spec, max, v, kind, story, src, url, ref: c ? { t: c[0], url: c[1] } : null, r: relicRarity(v) }; }); for (const x of this.list) this.by.set(x.id, x); }
  readonly date: string; get(id: string) { return this.by.get(id); }
}
export const loadRelics = async (base = '') => { const r = await fetch(`${base}data/tesoros.json`); if (!r.ok) throw new Error('tesoros'); return new Relics(await r.json()); };

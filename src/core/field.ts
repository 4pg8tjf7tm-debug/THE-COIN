/**
 * Lo que no es una moneda suelta: el punto exacto de cada tesoro histórico y el del cofre. Ambos salen de los mismos sitios públicos que las monedas,
 * una sola vez por partida, y no se mueven aunque se cierre la aplicación. El mapa solo enseña el círculo; el punto no se dice nunca.
 */
import { distLL, toXY, type LatLon, type XY } from './geo';
import { hash32, hashStr, mulberry } from './rng';
import type { Save } from './save';
import type { Treasure } from './treasures';
import type { Spot, World } from './world';
import { chestId } from './vault';
import { ZONE_R, type Relic } from '../data/relics';
export const CHEST_R = 200;
/** Desplaza un punto unos metros. */ const shift = (p: LatLon, dx: number, dy: number): LatLon => ({ lat: p.lat + dy / 111_320, lon: p.lon + dx / (111_320 * Math.cos(p.lat * Math.PI / 180)) });
export class Field {
  private spots = new Map<string, Spot | 'wait' | number>(); private placing = false; private retry = 0;
  constructor(private world: World, private relics: readonly Relic[], private save: () => Save) {}
  /** Punto de un tesoro. undefined = todavía no se sabe (se está cargando esa parte del mapa). */
  relicSpot(r: Relic): Spot | undefined {
    const s = this.spots.get(r.id); if (s === 'wait' || (typeof s === 'number' && Date.now() < s)) return undefined; if (s && typeof s === 'object') return s;
    this.spots.set(r.id, 'wait'); void this.locate(r).then(p => { this.spots.set(r.id, p ?? Date.now() + 60_000); }, () => { this.spots.set(r.id, Date.now() + 8000); }); return undefined;
  }
  locate(r: Relic) { return this.world.spot(r, 0, ZONE_R - 20, hash32(this.save().seed, hashStr(r.id))); }
  /** Tesoros y cofre a menos de `radius` metros. */
  near(p: LatLon, at: XY, radius: number): Treasure[] {
    const S = this.save(), out: Treasure[] = [], put = (id: string, kind: 'tesoro' | 'cofre', q: { lat: number; lon: number; place: number }) => { const g = toXY(q); if (Math.hypot(g.x - at.x, g.y - at.y) <= radius) out.push({ id, kind, coin: '', seed: hash32(S.seed, hashStr(id)), x: g.x, y: g.y, place: q.place as Treasure['place'] }); };
    for (const r of this.relics) { if (Math.abs(r.lat - p.lat) > .02 || r.id in S.relics || distLL(r, p) > ZONE_R + radius + 60) continue; const q = this.relicSpot(r); if (q) put(`r:${r.id}`, 'tesoro', q); } if (S.chest.at) put(chestId(S), 'cofre', S.chest.at); return out;
  }
  /** Entierra el cofre en un sitio público de los alrededores. El círculo del mapa no está centrado en él. */
  async bury(here: LatLon): Promise<boolean> {
    if (this.placing || this.save().chest.at || Date.now() < this.retry) return false; this.placing = true; const S = this.save(), seed = hash32(S.seed, 0xb0c4, S.chest.n, Math.round(here.lat * 50), Math.round(here.lon * 50));
    try { for (const [a, b] of [[250, 1000], [120, 2600], [60, 6000]] as const) { const q = await this.world.spot(here, a, b, seed); if (!q) continue; if (this.save() !== S || S.chest.at) return false; const g = mulberry(hash32(seed, 9)), t = g() * 6.283, d = Math.sqrt(g()) * (CHEST_R - 55), z = shift(q, Math.cos(t) * d, Math.sin(t) * d); S.chest.at = { lat: q.lat, lon: q.lon, place: q.place, zlat: z.lat, zlon: z.lon }; return true; } this.retry = Date.now() + 30_000; return false; } catch { this.retry = Date.now() + 8000; return false; } finally { this.placing = false; }
  }
}

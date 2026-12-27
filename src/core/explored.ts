/** Zonas exploradas: celdas de unos 20 m, solo en el móvil. No contiene horas ni recorridos ordenados. Se guardan por teselas para que quepa todo el país. */
import { metersLat, metersLon, type LatLon } from './geo';
import { cornerOf, keyOf, LAT0, LON0, TILE } from '../map/format';
const T = TILE.d; /** celdas por tesela */ export const EW = 208, EH = 222;
export type ExploredSave = Record<string, number[]>;
export class Explored {
  readonly tiles = new Map<number, Uint8Array>(); count = 0; version = 0; private m2 = 0;
  private cellArea(key: number) { const la = cornerOf('d', key).lat + T.h / 2; return T.w * metersLon(la) / EW * (T.h * metersLat(la) / EH); }
  private set(gx: number, gy: number): boolean { const ix = Math.floor(gx / EW), iy = Math.floor(gy / EH); if (ix < 0 || iy < 0 || iy > 999) return false; const key = keyOf(ix, iy), i = (gy - iy * EH) * EW + gx - ix * EW; let b = this.tiles.get(key); if (!b) this.tiles.set(key, b = new Uint8Array(EW * EH)); if (b[i]) return false; b[i] = 1; this.count++; this.m2 += this.cellArea(key); return true; }
  visit(p: LatLon, radius = 16): boolean {
    const cw = T.w * metersLon(p.lat) / EW, ch = T.h * metersLat(p.lat) / EH, cx = (p.lon - LON0) / T.w * EW, cy = (p.lat - LAT0) / T.h * EH, rx = radius / cw, ry = radius / ch; let hit = false;
    for (let y = Math.floor(cy - ry); y <= cy + ry; y++) for (let x = Math.floor(cx - rx); x <= cx + rx; x++) if (Math.hypot((x + .5 - cx) * cw, (y + .5 - cy) * ch) <= radius && this.set(x, y)) hit = true;
    if (hit) this.version++; return hit;
  }
  clear() { this.tiles.clear(); this.count = 0; this.m2 = 0; this.version++; }
  /** hectáreas */ get area() { return this.m2 / 1e4; }
  save(): ExploredSave { const o: ExploredSave = {}; for (const [k, b] of this.tiles) { const l: number[] = []; let p = 0; for (let i = 0; i < b.length; i++) if (b[i]) { l.push(i - p); p = i; } if (l.length) o[k.toString(36)] = l; } return o; }
  load(d: ExploredSave | undefined) { this.clear(); for (const [k, l] of Object.entries(d ?? {})) { const key = parseInt(k, 36), b = new Uint8Array(EW * EH); let p = 0, n = 0; for (const v of l) { p += v; if (p >= 0 && p < b.length && !b[p]) { b[p] = 1; n++; } } if (n && Number.isInteger(key)) { this.tiles.set(key, b); this.count += n; this.m2 += n * this.cellArea(key); } } this.version++; }
  /** Hasta la 1.3.0 solo había Valladolid: una cuadrícula de 650 celdas de 20 m de ancho desde (−8500, −8500) m. Cada celda pasa a la que le toca ahora. */
  static fromV3(d: number[]): ExploredSave { const e = new Explored(), lat = 41.6523, lon = -4.7245, mx = metersLon(lat), my = metersLat(lat); let p = 0; for (const v of d) { p += v; const x = -8500 + (p % 650 + .5) * 20, y = -8500 + (Math.floor(p / 650) + .5) * 20; e.set(Math.floor((lon + x / mx - LON0) / T.w * EW), Math.floor((lat + y / my - LAT0) / T.h * EH)); } return e.save(); }
}
/** Une dos historiales. */
export function mergeExplored(a: ExploredSave, b: ExploredSave): ExploredSave { const o = { ...a }; for (const [k, l] of Object.entries(b)) { if (!o[k]) { o[k] = l; continue; } const s = new Set<number>(); for (const q of [o[k]!, l]) { let p = 0; for (const v of q) { p += v; s.add(p); } } let p = 0; o[k] = [...s].sort((x, y) => x - y).map(v => { const r = v - p; p = v; return r; }); } return o; }

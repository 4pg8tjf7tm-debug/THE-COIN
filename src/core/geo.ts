/** Proyección local ENU (metros) alrededor de un punto. Vale para cualquier lugar: el origen se mueve con el jugador o con el mapa. */
export interface LatLon { lat: number; lon: number; }
export interface XY { x: number; y: number; }
const R = Math.PI / 180;
export const metersLat = (lat: number) => 111132.92 - 559.82 * Math.cos(2 * lat * R) + 1.175 * Math.cos(4 * lat * R);
export const metersLon = (lat: number) => 111412.84 * Math.cos(lat * R) - 93.5 * Math.cos(3 * lat * R);
export class Frame {
  lat = 0; lon = 0; mLat = 1; mLon = 1; version = 0;
  constructor(o: LatLon) { this.set(o); }
  set(o: LatLon) { this.lat = o.lat; this.lon = o.lon; this.mLat = metersLat(o.lat); this.mLon = metersLon(o.lat); this.version++; }
  xy(p: LatLon): XY { return { x: (p.lon - this.lon) * this.mLon, y: (p.lat - this.lat) * this.mLat }; }
  ll(p: XY): LatLon { return { lat: this.lat + p.y / this.mLat, lon: this.lon + p.x / this.mLon }; }
}
/** Plaza Mayor de Valladolid: donde empieza el mapa si aún no se sabe dónde está el jugador. */
export const HOME: LatLon = { lat: 41.6523, lon: -4.7245 };
/** Marco del jugador: todo lo que se mide a pie (GPS, tesoros cercanos, detector) va en metros respecto a él. */
export const HERE = new Frame(HOME);
export const toXY = (p: LatLon): XY => HERE.xy(p);
export const toLL = (p: XY): LatLon => HERE.ll(p);
export const dist = (a: XY, b: XY) => Math.hypot(a.x - b.x, a.y - b.y);
/** Metros entre dos puntos geográficos (distancias de juego: hasta decenas de kilómetros). */
export const distLL = (a: LatLon, b: LatLon) => { const m = (a.lat + b.lat) / 2; return Math.hypot((a.lon - b.lon) * metersLon(m), (a.lat - b.lat) * metersLat(m)); };
export const wrapPi = (a: number) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
export const clamp = (v: number, a: number, b: number) => v < a ? a : v > b ? b : v;
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

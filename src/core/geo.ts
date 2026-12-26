/** Proyección local ENU (metros) centrada en la Plaza Mayor. Misma fórmula que tools/build_map.py. */
export interface LatLon { lat: number; lon: number; }
export interface XY { x: number; y: number; }
export const ORIGIN: LatLon = { lat: 41.6523, lon: -4.7245 };
const R = Math.PI / 180, L = ORIGIN.lat * R;
export const M_LAT = 111132.92 - 559.82 * Math.cos(2 * L) + 1.175 * Math.cos(4 * L);
export const M_LON = 111412.84 * Math.cos(L) - 93.5 * Math.cos(3 * L);
export const toXY = (p: LatLon): XY => ({ x: (p.lon - ORIGIN.lon) * M_LON, y: (p.lat - ORIGIN.lat) * M_LAT });
export const toLL = (p: XY): LatLon => ({ lat: ORIGIN.lat + p.y / M_LAT, lon: ORIGIN.lon + p.x / M_LON });
export const dist = (a: XY, b: XY) => Math.hypot(a.x - b.x, a.y - b.y);
/** Área jugable. Para ampliar: añadir otra región con su paquete de mapa y de puntos seguros. */
export interface Region { id: string; name: string; map: string; labels: string; safe: string; streets: string; bounds: [number, number, number, number]; start: XY; }
export const VALLADOLID: Region = { id: 'valladolid', name: 'Valladolid', map: 'data/valladolid.bin', labels: 'data/labels.json', safe: 'data/safe', streets: 'data/streets', bounds: [-8500, -8500, 4500, 6000], start: { x: -60, y: -560 } };
export const inside = (r: Region, p: XY) => p.x >= r.bounds[0] && p.y >= r.bounds[1] && p.x <= r.bounds[2] && p.y <= r.bounds[3];
export const wrapPi = (a: number) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
export const clamp = (v: number, a: number, b: number) => v < a ? a : v > b ? b : v;
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

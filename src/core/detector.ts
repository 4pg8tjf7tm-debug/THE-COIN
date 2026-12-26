/**
 * Modelo de señal del detector.
 *  - Señal lejana: distancia GPS a la zona (orientación general de oído, sin mirar la pantalla).
 *  - Señal media: en cuanto la moneda queda fijada en el espacio local, crece de forma continua desde unos pasos hasta la bobina.
 *  - Señal cercana: distancia bobina-moneda, altura e inclinación de la bobina.
 * Todo lo que sabe el jugador le llega por el oído y la vibración: la pantalla nunca muestra la intensidad.
 * Nunca depende del valor ni de la rareza de la moneda.
 */
import { clamp, smooth, type XY } from './geo';
export interface Coil { x: number; z: number; /** altura sobre el suelo */ h: number; /** 0 = paralela al suelo */ tilt: number; speed: number; }
export const nearField = (d: number, c: Coil) => {
  const wide = 1 / Math.pow(1 + (d / 1.15) ** 2, 1.35), tight = Math.exp(-((d / 0.2) ** 2));
  const h = Math.exp(-Math.max(0, c.h - 0.05) / 0.28), t = Math.max(0, Math.cos(Math.min(1.5, c.tilt))) ** 1.5;
  return clamp((0.62 * wide + 0.38 * tight) * h * t, 0, 1);
};
/** Alcance (m). Con una moneda por calle, uno mayor sonaría siempre y no orientaría. */
export const FAR_RANGE = 45;
export const farField = (d: number) => d > FAR_RANGE ? 0 : 0.016 + 0.144 * (1 - d / FAR_RANGE) ** 1.15;
export const midField = (d: number) => 0.16 + 0.26 * (1 - smooth(0.6, 5.5, d));
/** Distancia GPS (m) a la que una moneda pasa a buscarse en el suelo: tan amplia como impreciso sea el GPS en ese momento. */
export const anchorRange = (acc: number) => clamp(acc * 1.5 + 6, 14, 36);
export type SkyState = 'off' | 'idle' | 'search';
/** Estado según la inclinación de la cámara trasera (rad, negativo = hacia el suelo), con histéresis para no parpadear. */
export class SkyGate {
  state: SkyState = 'idle';
  update(pitch: number): SkyState {
    const d = pitch * 180 / Math.PI;
    if (d > 12) this.state = 'off'; else if (this.state === 'off') { if (d < 4) this.state = 'idle'; }
    if (this.state !== 'off') { if (d < -28) this.state = 'search'; else if (d > -19) this.state = 'idle'; }
    return this.state;
  }
}
export interface Reading { s: number; near: number; far: number; /** la bobina está encima del objetivo ahora mismo */ centred: boolean; locked: boolean; lock: number; target: string | null; d: number; }
export class Detector {
  private sm = 0; private hold = 0; private lastT: string | null = null; private cen = 0; reading: Reading = { s: 0, near: 0, far: 0, centred: false, locked: false, lock: 0, target: null, d: Infinity };
  /**
   * @param targets posiciones locales (m) de los tesoros anclados @param farD distancia GPS al más próximo
   * @param valid seguimiento fiable: si es falso no hay detección de precisión ni bloqueo de objetivo
   */
  update(coil: Coil | null, targets: { id: string; x: number; z: number }[], farD: number, sky: SkyState, valid: boolean, dt: number): Reading {
    let near = 0, id: string | null = null, bd = Infinity, mid = 0;
    if (coil && sky === 'search' && valid) for (const t of targets) { const d = Math.hypot(t.x - coil.x, t.z - coil.z), v = nearField(d, coil); mid = Math.max(mid, midField(d)); if (v > near) { near = v; id = t.id; bd = d; } }
    const far = sky === 'off' ? 0 : farField(farD), goal = Math.max(near > 0.02 ? near : 0, mid, far);
    this.sm += (goal - this.sm) * (1 - Math.exp(-dt * (goal > this.sm ? 14 : 10))); if (this.sm < 0.004) this.sm = 0;
    // «encima» = la moneda queda bajo la bobina (11 × 15 cm), a ras de suelo y sin pasar de largo
    const precise = near > 0.72 && !!coil && coil.speed < 0.5 && bd < 0.17;
    if (id !== this.lastT) { this.hold = 0; this.lastT = id; }
    this.hold = clamp(this.hold + (precise ? dt : near > 0.62 && bd < 0.24 ? 0 : -dt * 2.5), 0, 0.55); this.cen = precise ? 0.12 : Math.max(0, this.cen - dt);
    const locked = this.hold >= 0.5;
    return this.reading = { s: this.sm, near, far, centred: this.cen > 0, locked, lock: Math.min(1, this.hold / 0.5), target: near > 0.02 ? id : null, d: bd };
  }
  reset() { this.sm = 0; this.hold = 0; this.cen = 0; }
}
/** Intervalo entre pitidos (ms) para una intensidad 0..1; Infinity = silencio. Lejos ≈ 1,3 s; al lado ≈ 0,1 s. */
export const beepInterval = (s: number) => s < 0.012 ? Infinity : 1500 * Math.pow(0.042, Math.pow(clamp(s, 0, 1), 0.72));

/**
 * Anclaje GPS → espacio local. El GPS solo dice «es por aquí»; en cuanto empieza la búsqueda se fija UNA vez dónde
 * queda cada moneda en el espacio del seguimiento y ya no se mueve con el ruido del GPS.
 */
export interface Anchored { id: string; x: number; z: number; }
export class LocalAnchor {
  private m = new Map<string, Anchored>();
  get list() { return [...this.m.values()]; }
  get(id: string) { return this.m.get(id); }
  /**
   * @param player posición GPS filtrada @param local posición local actual del móvil @param reach distancia máxima a la que
   * el proveedor permite llegar (≈1,1 m si solo hay orientación; más si hay seguimiento espacial)
   * @param heading rumbo real (rad) correspondiente a −Z local
   * @param front hacia dónde mira el jugador (rad, local) cuando está tan cerca que el GPS ya no distingue la dirección: la moneda
   * queda entonces en el semicírculo que tiene delante, nunca a su espalda. null = la dirección del GPS es fiable.
   */
  anchor(id: string, target: XY, player: XY, local: { x: number; z: number }, reach: number, heading: number, seed: number, front: number | null = null): Anchored {
    const ex = this.m.get(id); if (ex) return ex;
    let e = target.x - player.x, n = target.y - player.y; const d = Math.hypot(e, n);
    if (d > reach) { e *= reach / d; n *= reach / d; }
    if (front !== null) { const r = reach < 1.6 ? .72 + (seed % 77) / 77 * .36 : clamp(d, .8, reach), a = front + ((seed % 1000) / 1000 - .5) * 2.6, p = { id, x: local.x + Math.sin(a) * r, z: local.z - Math.cos(a) * r }; this.m.set(id, p); return p; }
    if (reach < 1.6) { const a = (seed % 1000) / 1000 * Math.PI * 1.1 - Math.PI * 0.55 + Math.atan2(e, n), r = 0.72 + (seed % 77) / 77 * 0.36; e = Math.sin(a) * r; n = Math.cos(a) * r; }
    const c = Math.cos(heading), s = Math.sin(heading), a = { id, x: local.x + e * c - n * s, z: local.z - (n * c + e * s) };   // ENU → local (x derecha, −z delante)
    this.m.set(id, a); return a;
  }
  /** «No puedo llegar»: trae el objetivo a la zona segura inmediata del jugador. */
  bring(id: string, local: { x: number; z: number }, yaw: number, seed: number) { const a = yaw + ((seed % 100) / 100 - .5) * 1.4, r = 0.72 + (seed % 37) / 37 * .36; this.m.set(id, { id, x: local.x + Math.sin(a) * r, z: local.z - Math.cos(a) * r }); }
  drop(id: string) { this.m.delete(id); } clear() { this.m.clear(); }
}

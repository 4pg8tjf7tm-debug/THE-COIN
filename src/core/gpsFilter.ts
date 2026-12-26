/**
 * Filtro de posición GPS: Kalman de 2 estados por eje (posición, velocidad) con
 *  - rechazo de saltos imposibles (puerta de innovación + velocidad máxima peatonal),
 *  - bloqueo en reposo para que el jugador no "camine" estando quieto,
 *  - estado de pérdida de señal explícito: nunca se extrapola más de 2 s,
 *  - silencio del GPS = parado: algunos móviles dejan de mandar lecturas en cuanto te detienes.
 */
import { clamp, type XY } from './geo';
export interface Fix { x: number; y: number; acc: number; t: number; speed?: number | null; }
export type GpsQuality = 'none' | 'poor' | 'ok' | 'good' | 'lost';
export class GpsFilter {
  private X = [0, 0, 0, 0]; private P = [0, 0, 0]; private has = false; private last = 0; private lastFix = 0;
  private rejected = 0; private anchor: XY | null = null; private go = 0; private hist: { x: number; y: number; t: number }[] = [];
  acc = Infinity; moving = false; rejectedTotal = 0;
  push(f: Fix): boolean {
    if (!isFinite(f.x) || !isFinite(f.y) || !(f.acc > 0)) return false;
    const acc = clamp(f.acc, 2, 500);
    if (!this.has || f.t - this.lastFix > 30000) { this.init(f, acc); return true; }
    const dt = clamp((f.t - this.last) / 1000, 0.02, 30), jump = Math.hypot(f.x - this.X[0]!, f.y - this.X[1]!);
    // una lectura claramente peor que la actual, o un salto que ni corriendo es posible, no mueve al jugador
    const maxJump = 7 * dt + 2.2 * Math.max(acc, this.acc) + 4;
    if (jump > maxJump) { this.rejectedTotal++; if (++this.rejected < 5) return false; this.init(f, acc); return true; }
    if (acc > 80 && this.acc < 40) { this.rejectedTotal++; return false; }
    this.rejected = 0;
    const q = 0.2, [p, pv, v] = this.P as [number, number, number], X = this.X as [number, number, number, number];
    const pp = p + 2 * dt * pv + dt * dt * v + q * dt ** 3 / 3, ppv = pv + dt * v + q * dt * dt / 2, vv = v + q * dt, r = acc * acc * 0.5;
    X[0] += X[2] * dt; X[1] += X[3] * dt;
    const k = pp / (pp + r), kv = ppv / (pp + r), ix = f.x - X[0], iy = f.y - X[1];
    X[0] += k * ix; X[1] += k * iy; X[2] += kv * ix; X[3] += kv * iy; this.P = [(1 - k) * pp, (1 - k) * ppv, vv - kv * ppv];
    this.last = this.lastFix = f.t; this.acc += (acc - this.acc) * 0.35;
    // Reposo/movimiento por desplazamiento NETO en una ventana, no por velocidad instantánea (que es puro ruido)
    const h = this.hist; h.push({ x: X[0], y: X[1], t: f.t }); while (h.length > 2 && f.t - h[0]!.t > 9000) h.shift();
    const a = this.anchor!, off = Math.hypot(X[0] - a.x, X[1] - a.y), sensor = f.speed != null && f.speed >= 0 ? f.speed : null; this.sensor = sensor;
    if (!this.moving) { this.go = off > Math.max(5, this.acc * 1.3) || (sensor !== null && sensor > 0.7 && off > 1.5) ? this.go + 1 : 0; if (this.go >= 3) { this.moving = true; this.go = 0; } }
    else {
      const o = h[0]!, net = Math.hypot(X[0] - o.x, X[1] - o.y), span = f.t - o.t;
      if (span > 5000 && net < Math.max(2.2, this.acc * 0.4) && (sensor === null || sensor < 0.5)) { this.moving = false; this.anchor = { x: X[0], y: X[1] }; }
    }
    return true;
  }
  private init(f: Fix, acc: number) { this.X = [f.x, f.y, 0, 0]; this.P = [acc * acc, 0, 1]; this.has = true; this.last = this.lastFix = f.t; this.acc = acc; this.rejected = 0; this.anchor = { x: f.x, y: f.y }; this.go = 0; this.hist = []; this.moving = false; }
  /** Posición a mostrar: anclada si el jugador está quieto. */
  position(now: number): XY | null {
    if (!this.has) return null; if (!this.moving && this.anchor) return this.anchor;
    const dt = clamp((now - this.last) / 1000, 0, 2); return { x: this.X[0]! + this.X[2]! * dt, y: this.X[1]! + this.X[3]! * dt };
  }
  quality(now: number): GpsQuality { if (!this.has) return 'none'; if (now - this.lastFix > 15000) return 'lost'; return this.acc < 12 ? 'good' : this.acc < 30 ? 'ok' : 'poor'; }
  /** ¿Va andando ahora? Con el receptor callado unos segundos se entiende que se ha parado. */
  walking(now: number) { return this.moving && now - this.lastFix < 3500; }
  /** Velocidad filtrada (m/s): la del sensor si la da; si no, la del filtro. */
  get speed() { return this.sensor ?? Math.hypot(this.X[2]!, this.X[3]!); } private sensor: number | null = null;
  reset() { this.has = false; this.sensor = null; this.acc = Infinity; this.moving = false; this.anchor = null; }
}

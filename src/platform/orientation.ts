/**
 * Orientación del móvil → cámara trasera, en un marco local (Y arriba, −Z al frente).
 * El sistema ya fusiona acelerómetro y giroscopio; aquí se corrige la rotación de pantalla, se evita la inversión de
 * ejes trabajando en cuaterniones y se filtra el temblor. La brújula solo sirve para el rumbo del mapa: nunca mueve el detector.
 */
import { Euler, Quaternion, Vector3 } from 'three';
import { OrientationFilter, type Quat } from '../core/oneEuro';
import { native } from './env';
const Q1 = new Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2), ZEE = new Vector3(0, 0, 1), UP = new Vector3(0, 1, 0), D = Math.PI / 180;
export function deviceToCamera(alpha: number, beta: number, gamma: number, screen: number, out = new Quaternion()) { out.setFromEuler(new Euler(beta * D, alpha * D, -gamma * D, 'YXZ')); return out.multiply(Q1).multiply(new Quaternion().setFromAxisAngle(ZEE, -screen * D)); }
export interface Calibration { pitch: number; }
export class Orientation {
  readonly q = new Quaternion(); has = false; /** rumbo respecto al norte, rad en sentido horario, o null */ heading: number | null = null; rate = 0; events = 0; private filter = new OrientationFilter(); private last = 0; private on = false; private yaw0 = 0; private needYaw = true; private raw = new Quaternion(); private prev = new Quaternion(); calib: Calibration = { pitch: 0 }; private hist: number[] = [];
  static async request(): Promise<'granted' | 'denied' | 'unsupported'> {
    if (native) return 'granted'; const O = (window as any).DeviceOrientationEvent; if (!O) return 'unsupported';
    if (typeof O.requestPermission === 'function') try { return (await O.requestPermission()) === 'granted' ? 'granted' : 'denied'; } catch { return 'denied'; } return 'granted';
  }
  start() { if (this.on) return; this.on = true; this.last = 0; this.filter.reset(); if (native) { window.aureo ??= {}; window.aureo.onMotion = (x: number, y: number, z: number, w: number, h: number) => { this.push(this.raw.set(x, y, z, w)); if (h > -900) this.head(h * D); }; native.startMotion(); return; } addEventListener('deviceorientation', this.ev); addEventListener('deviceorientationabsolute' as any, this.abs); }
  stop() { if (!this.on) return; this.on = false; this.has = false; if (native) { native.stopMotion(); return; } removeEventListener('deviceorientation', this.ev); removeEventListener('deviceorientationabsolute' as any, this.abs); }
  private screen() { return (window.screen?.orientation?.angle ?? (window as any).orientation ?? 0) as number; }
  private ev = (e: DeviceOrientationEvent) => { if (e.alpha == null || e.beta == null || e.gamma == null) return; const c = (e as any).webkitCompassHeading; if (typeof c === 'number' && c >= 0) this.head((c + this.screen()) * D); this.push(deviceToCamera(e.alpha, e.beta, e.gamma, this.screen(), this.raw)); };
  private abs = (e: DeviceOrientationEvent) => { if (e.alpha == null || e.beta == null || e.gamma == null) return; const q = deviceToCamera(e.alpha, e.beta, e.gamma, this.screen()), f = new Vector3(0, 0, -1).applyQuaternion(q), u = new Vector3(0, 1, 0).applyQuaternion(q); const v = Math.abs(f.y) > .72 ? u.multiplyScalar(f.y < 0 ? 1 : -1) : f; this.head(Math.atan2(v.x, -v.z)); };
  private head(h: number) { if (this.heading === null) { this.heading = h; return; } let d = h - this.heading; d = Math.atan2(Math.sin(d), Math.cos(d)); this.heading += d * (Math.abs(d) > 1 ? .3 : .12); }
  private push(n: Quaternion) {
    const t = performance.now(), dt = this.last ? (t - this.last) / 1000 : .016; this.last = t; this.events++; const f = this.filter.push([n.x, n.y, n.z, n.w] as Quat, dt), q = this.q.set(f[0], f[1], f[2], f[3]);
    this.rate += (this.prev.angleTo(q) / Math.max(dt, .004) - this.rate) * .3; this.prev.copy(q); const p = pitchOf(q); this.hist.push(p); if (this.hist.length > 45) this.hist.shift();
    if (this.needYaw) { this.yaw0 = yawOf(q); this.needYaw = false; } this.has = true;
  }
  /** Orientación lista para usar: frente recentrado y ángulo cómodo aplicado. */
  pose(out: Quaternion) { out.setFromAxisAngle(UP, -this.yaw0).multiply(this.q); if (this.calib.pitch) out.multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), this.calib.pitch)); return out; }
  recenter() { this.needYaw = true; if (this.has) { this.yaw0 = yawOf(this.q); this.needYaw = false; } }
  /** Desviación del último medio segundo (rad): sirve para saber si el móvil está quieto al calibrar. */
  get jitter() { if (this.hist.length < 20) return Infinity; const m = this.hist.reduce((a, b) => a + b, 0) / this.hist.length; return Math.sqrt(this.hist.reduce((a, b) => a + (b - m) ** 2, 0) / this.hist.length); }
  /** El ángulo en que el jugador sostiene cómodo el móvil pasa a ser el de barrido, con un ajuste máximo de ±16°. */
  calibrate() { const p = pitchOf(this.q); this.calib = { pitch: Math.max(-.28, Math.min(.28, -.9 - p)) }; this.recenter(); return this.calib; }
}
const FW = new Vector3(), UV = new Vector3();
export const pitchOf = (q: Quaternion) => Math.asin(Math.max(-1, Math.min(1, FW.set(0, 0, -1).applyQuaternion(q).y)));
/** Guiñada estable también cuando se mira casi en vertical (usa el borde superior del móvil). */
export const yawOf = (q: Quaternion) => { FW.set(0, 0, -1).applyQuaternion(q); const v = Math.abs(FW.y) > .82 ? UV.set(0, 1, 0).applyQuaternion(q).multiplyScalar(FW.y < 0 ? 1 : -1) : FW; return Math.atan2(-v.x, -v.z); };

/**
 * Orientación del móvil → cámara trasera, en un marco local (Y arriba, −Z al frente).
 *
 * No todos los móviles entregan lo mismo, así que hay varias fuentes y manda la mejor que esté viva en cada momento:
 *  1. `deviceorientation`: el sistema ya fusiona acelerómetro y giroscopio.
 *  2. `deviceorientationabsolute`: la dan algunos móviles sin giroscopio (acelerómetro + brújula).
 *  3. Sensor API (`RelativeOrientationSensor`): navegadores que no emiten los eventos anteriores.
 *  4. `devicemotion`: la gravedad da la inclinación exacta. El giro sale del giroscopio si lo hay; si no, del dedo.
 * Una lectura vale por existir, no por ser distinta de cero; y una lectura nula suelta no apaga nada: puede ser temporal.
 */
import { Euler, Quaternion, Vector3 } from 'three';
import { OrientationFilter, type Quat } from '../core/oneEuro';
import { env, native } from './env';
const Q1 = new Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2), ZEE = new Vector3(0, 0, 1), UP = new Vector3(0, 1, 0), D = Math.PI / 180, num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
export function deviceToCamera(alpha: number, beta: number, gamma: number, screen: number, out = new Quaternion()) { out.setFromEuler(new Euler(beta * D, alpha * D, -gamma * D, 'YXZ')); return out.multiply(Q1).multiply(new Quaternion().setFromAxisAngle(ZEE, -screen * D)); }
export interface Calibration { pitch: number; }
export type Source = 'sistema' | 'absoluta' | 'sensor' | 'gravedad';
const RANK: Source[] = ['sistema', 'absoluta', 'sensor', 'gravedad'];
/** Fuente que se da por callada si no manda nada válido en este tiempo (ms). */ const STALE = 1200;
export type Permission = 'granted' | 'denied' | 'unsupported' | 'unknown';
/** Lo que se sabe de un sensor. `nulo` = llegan avisos, pero vacíos. */
export type Health = 'funciona' | 'nulo' | 'sin-datos' | 'denegado' | 'no-existe' | 'incompatible' | 'sin-pedir';
export interface Probe { /** lecturas válidas */ ok: number; /** lecturas vacías */ nul: number; /** última válida */ at: number; v: number[]; }
const probe = (): Probe => ({ ok: 0, nul: 0, at: -1e9, v: [] });
export class Orientation {
  readonly q = new Quaternion(); has = false; /** rumbo respecto al norte, rad en sentido horario, o null */ heading: number | null = null; rate = 0; events = 0;
  /** de dónde sale ahora la orientación */ source: Source | null = null; /** el móvil no mide el giro horizontal: se hace arrastrando el dedo */ get tiltOnly() { return this.source === 'gravedad' && !this.gyroSeen; }
  permission: Permission = 'unknown'; readonly acc = probe(); readonly gyro = probe(); readonly ori = probe(); readonly comp = probe(); private gyroSeen = false;
  private filter = new OrientationFilter(); private last = 0; private on = false; private yaw0 = 0; private needYaw = true; private raw = new Quaternion(); private prev = new Quaternion(); calib: Calibration = { pitch: 0 }; private hist: number[] = []; private seen: Record<Source, number> = { sistema: -1e9, absoluta: -1e9, sensor: -1e9, gravedad: -1e9 }; private gen: any = null; private started = 0; private wait: ReturnType<typeof setTimeout> | null = null;
  /**
   * Pide permiso, siempre dentro de un toque del jugador. Las dos peticiones salen a la vez: la segunda ya no contaría como toque.
   * Que falle la petición no significa que esté denegado (Chrome también la tiene, y ahí los datos suelen llegar sin pedir nada):
   * solo se da por denegado si el navegador lo dice con todas las letras, y aun así manda que lleguen o no lecturas.
   */
  async request(): Promise<Permission> {
    if (native) return this.permission = 'granted'; const O = (window as any).DeviceOrientationEvent, M = (window as any).DeviceMotionEvent; if (!O && !M) return this.permission = 'unsupported'; const asks = [O, M].filter(x => typeof x?.requestPermission === 'function'); if (!asks.length) return this.permission = 'granted';
    const r: string[] = await Promise.all(asks.map(x => { try { return Promise.resolve(x.requestPermission()).catch(() => 'unknown'); } catch { return 'unknown'; } })); const p: Permission = r.includes('granted') ? 'granted' : r.includes('denied') ? 'denied' : this.permission === 'granted' ? 'granted' : 'unknown'; if (p === 'granted' && this.on) { this.stop(); this.start(); } return this.permission = p;
  }
  /** ¿Hay que pedirlo con un toque? */ static get asks() { return !native && typeof (window as any).DeviceOrientationEvent?.requestPermission === 'function'; }
  start() {
    if (this.on) return; this.on = true; this.last = 0; this.filter.reset(); this.started = performance.now(); for (const s of RANK) this.seen[s] = -1e9; this.source = null; if (native) { window.aureo ??= {}; window.aureo.onMotion = (x: number, y: number, z: number, w: number, h: number) => { this.mark(this.ori, x, y, z); this.push('sistema', this.raw.set(x, y, z, w)); if (h > -900) this.head(h * D); }; native.startMotion(); return; }
    addEventListener('deviceorientation', this.ev); addEventListener('deviceorientationabsolute' as any, this.abs); addEventListener('devicemotion', this.mov);
    // El sensor genérico solo se despierta si los eventos de siempre no han dicho nada en un segundo.
    this.wait = setTimeout(() => { this.wait = null; if (this.on && !this.fresh('sistema') && !this.fresh('absoluta')) this.generic(); }, 1000);
  }
  /** Quita todos los avisos: con la pantalla apagada o en otra vista no se gasta batería ni se duplican. */
  stop() { if (!this.on) return; this.on = false; this.has = false; this.source = null; if (this.wait) clearTimeout(this.wait); this.wait = null; try { this.gen?.stop(); } catch { /* ya parado */ } this.gen = null; if (native) { native.stopMotion(); return; } removeEventListener('deviceorientation', this.ev); removeEventListener('deviceorientationabsolute' as any, this.abs); removeEventListener('devicemotion', this.mov); }
  get running() { return this.on; }
  /** Espera la primera lectura buena. Hay móviles que tardan más de un segundo en despertar el sensor. */
  async ready(ms = 3500): Promise<boolean> { this.start(); if (this.permission === 'denied') ms = Math.min(ms, 600); const t = performance.now(); while (!this.has && performance.now() - t < ms) { await new Promise(r => setTimeout(r, 40)); if (!this.on) return false; } if (this.has) this.permission = 'granted'; return this.has; }
  private fresh(s: Source) { return performance.now() - this.seen[s] < STALE; }
  private mark(p: Probe, ...v: number[]) { p.ok++; p.at = performance.now(); p.v = v; }
  private generic() {
    const C = (window as any).RelativeOrientationSensor ?? (window as any).AbsoluteOrientationSensor; if (!C || this.gen) return;
    try { const s = this.gen = new C({ frequency: 60, referenceFrame: 'screen' }), q = new Quaternion(); s.addEventListener('reading', () => { const v = s.quaternion as number[] | null; if (!v || !v.every(num)) return; this.mark(this.ori, ...v.slice(0, 3)); this.push('sensor', q.set(v[0]!, v[1]!, v[2]!, v[3]!).premultiply(Q1)); }); s.addEventListener('error', () => { this.gen = null; }); s.start(); } catch { this.gen = null; }
  }
  private screen() { return (window.screen?.orientation?.angle ?? (window as any).orientation ?? 0) as number; }
  private ev = (e: DeviceOrientationEvent) => {
    const c = (e as any).webkitCompassHeading; if (num(c) && c >= 0) { this.mark(this.comp, c); this.head((c + this.screen()) * D); }
    // Sin giro horizontal (alpha) la inclinación sigue siendo buena: la pone la fuente de gravedad.
    if (!num(e.beta) || !num(e.gamma) || !num(e.alpha)) { this.ori.nul++; return; } this.mark(this.ori, e.alpha, e.beta, e.gamma); this.push(e.absolute && !env.ios && this.fresh('absoluta') ? 'absoluta' : 'sistema', deviceToCamera(e.alpha, e.beta, e.gamma, this.screen(), this.raw));
  };
  private abs = (e: DeviceOrientationEvent) => { if (!num(e.alpha) || !num(e.beta) || !num(e.gamma)) { this.comp.nul++; return; } const q = deviceToCamera(e.alpha, e.beta, e.gamma, this.screen()), f = new Vector3(0, 0, -1).applyQuaternion(q), u = new Vector3(0, 1, 0).applyQuaternion(q); const v = Math.abs(f.y) > .72 ? u.multiplyScalar(f.y < 0 ? 1 : -1) : f, h = Math.atan2(v.x, -v.z); this.mark(this.comp, (h / D + 360) % 360); this.head(h); this.push('absoluta', q); };
  // --- gravedad: inclinación con el acelerómetro y giro con el giroscopio, si existe
  private g = new Vector3(); private gT = 0; private yaw = 0; private gq = new Quaternion();
  private mov = (e: DeviceMotionEvent) => {
    const a = e.accelerationIncludingGravity, w = e.rotationRate, now = performance.now(), dt = this.gT ? Math.min(.1, (now - this.gT) / 1000) : .016; const okA = !!a && num(a.x) && num(a.y) && num(a.z), okW = !!w && num(w.alpha) && num(w.beta) && num(w.gamma);
    if (okA) this.mark(this.acc, a!.x!, a!.y!, a!.z!); else this.acc.nul++; if (okW) { this.mark(this.gyro, w!.alpha!, w!.beta!, w!.gamma!); this.gyroSeen ||= Math.abs(w!.alpha!) + Math.abs(w!.beta!) + Math.abs(w!.gamma!) > 0; } else this.gyro.nul++; if (!okA) return; this.gT = now;
    const s = env.ios ? -1 : 1, x = a!.x! * s, y = a!.y! * s, z = a!.z! * s, n = Math.hypot(x, y, z); if (n < 2) return; if (this.g.lengthSq() < 1) this.g.set(x, y, z); else { const k = 1 - Math.exp(-dt * (Math.abs(n - 9.81) > 2.5 ? 2 : 9)); this.g.x += (x - this.g.x) * k; this.g.y += (y - this.g.y) * k; this.g.z += (z - this.g.z) * k; }
    if (okW) { const L = this.g.length(); this.yaw += (w!.beta! * this.g.x + w!.gamma! * this.g.y + w!.alpha! * this.g.z) / L * D * dt; }
    this.push('gravedad', fromGravity(this.g, this.yaw, this.screen(), this.gq));
  };
  /** Giro con el dedo, para móviles que no miden el giro horizontal (rad). */ turn(d: number) { this.yaw += d; }
  private head(h: number) { if (this.heading === null) { this.heading = h; return; } let d = h - this.heading; d = Math.atan2(Math.sin(d), Math.cos(d)); this.heading += d * (Math.abs(d) > 1 ? .3 : .12); }
  private push(s: Source, n: Quaternion) {
    const t = performance.now(); this.seen[s] = t; if (this.source !== s) {
      // Una fuente peor solo entra si las mejores callan; durante el primer instante se espera a la buena.
      if (this.source && RANK.indexOf(s) > RANK.indexOf(this.source) && this.fresh(this.source)) return; if (!this.source && s === 'gravedad' && t - this.started < 900) return;
      if (this.source && this.has) { const d = yawOf(n) - yawOf(this.q); this.yaw0 += d; } this.source = s; this.filter.reset(); this.last = 0;
    }
    const dt = this.last ? (t - this.last) / 1000 : .016; this.last = t; this.events++; const f = this.filter.push([n.x, n.y, n.z, n.w] as Quat, dt), q = this.q.set(f[0], f[1], f[2], f[3]);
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
  /** Estado de cada sensor, con palabras distintas para problemas distintos. */
  health(k: 'acc' | 'gyro' | 'ori' | 'comp'): Health {
    if (native) return k === 'ori' || k === 'comp' ? (this[k].ok || this.has ? 'funciona' : 'sin-datos') : 'funciona'; const E = window as any, need = k === 'acc' || k === 'gyro' ? E.DeviceMotionEvent : E.DeviceOrientationEvent; if (!need) return 'incompatible'; if (Orientation.asks && this.permission === 'unknown') return 'sin-pedir'; if (this.permission === 'denied') return 'denegado';
    const p = this[k]; if (k === 'comp' && this.heading !== null) return 'funciona'; if (k === 'gyro' && p.ok > 40 && !this.gyroSeen) return 'no-existe'; if (p.ok) return performance.now() - p.at < 4000 || !this.on ? 'funciona' : 'sin-datos'; if (p.nul > 2) return k === 'acc' ? 'nulo' : 'no-existe'; return 'sin-datos';
  }
}
/** Postura a partir de la gravedad en ejes del móvil y de un giro horizontal que llega de fuera. */
export function fromGravity(g: Vector3, yaw: number, screen: number, out = new Quaternion()) { const u = new Vector3().copy(g).normalize().applyAxisAngle(ZEE, screen * D); out.setFromUnitVectors(u, UP); return out.premultiply(new Quaternion().setFromAxisAngle(UP, yaw - yawOf(out))); }
const FW = new Vector3(), UV = new Vector3();
export const pitchOf = (q: Quaternion) => Math.asin(Math.max(-1, Math.min(1, FW.set(0, 0, -1).applyQuaternion(q).y)));
/** Guiñada estable también cuando se mira casi en vertical (usa el borde superior del móvil). */
export const yawOf = (q: Quaternion) => { FW.set(0, 0, -1).applyQuaternion(q); const v = Math.abs(FW.y) > .82 ? UV.set(0, 1, 0).applyQuaternion(q).multiplyScalar(FW.y < 0 ? 1 : -1) : FW; return Math.atan2(-v.x, -v.z); };

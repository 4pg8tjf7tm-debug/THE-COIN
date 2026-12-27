import { toLL, type LatLon, type XY } from '../core/geo';
/** Lectura del receptor, en grados. */ export interface GeoFix extends LatLon { acc: number; t: number; speed?: number | null; }
import { native } from './env';
export type LocError = 'denied' | 'unavailable' | 'timeout';
export interface LocationSource { readonly kind: 'gps' | 'nativo' | 'prueba'; start(ok: (f: GeoFix) => void, err: (e: LocError) => void): void; stop(): void; }
/** GPS del navegador. Solo con la página visible: nunca en segundo plano. */
export class WebLocation implements LocationSource {
  readonly kind = 'gps'; private id: number | null = null; private nudge: any = null; private last = 0;
  start(ok: (f: GeoFix) => void, err: (e: LocError) => void) {
    if (this.id !== null) return; if (!('geolocation' in navigator)) { err('unavailable'); return; }
    const got = (p: GeolocationPosition) => { if (this.id === null) return; this.last = Date.now(); const c = p.coords; ok({ lat: c.latitude, lon: c.longitude, acc: c.accuracy, t: Date.now(), speed: c.speed }); }; this.last = Date.now();
    // Hay navegadores que callan mientras estás quieto: se pide una lectura para no confundirlo con perder la señal.
    this.nudge = setInterval(() => { if (Date.now() - this.last > 4500 && !document.hidden) navigator.geolocation.getCurrentPosition(got, () => {}, { enableHighAccuracy: true, maximumAge: 0, timeout: 9000 }); }, 5000);
    this.id = navigator.geolocation.watchPosition(got, e => err(e.code === 1 ? 'denied' : e.code === 2 ? 'unavailable' : 'timeout'), { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 });
  }
  stop() { if (this.id !== null) navigator.geolocation.clearWatch(this.id); this.id = null; clearInterval(this.nudge); this.nudge = null; }
}
export class NativeLocation implements LocationSource {
  readonly kind = 'nativo';
  start(ok: (f: GeoFix) => void, err: (e: LocError) => void) { window.aureo ??= {}; window.aureo.onFix = (lat: number, lon: number, acc: number, speed: number) => ok({ lat, lon, acc, t: Date.now(), speed: speed < 0 ? null : speed }); window.aureo.onLocError = (e: LocError) => err(e); native!.startLocation(); }
  stop() { native!.stopLocation(); }
}
/** Posición simulada para las pruebas automáticas del servidor de desarrollo. */
export class SimLocation implements LocationSource {
  readonly kind = 'prueba'; pos: XY; acc = 5; private t: any = null; vx = 0; vy = 0; private cb: ((f: GeoFix) => void) | null = null; failing = false;
  constructor(start: XY) { this.pos = { ...start }; }
  start(ok: (f: GeoFix) => void) { this.cb = ok; if (this.t) return; const go = () => { if (!this.failing) this.cb?.({ ...toLL(this.pos), acc: this.acc, t: Date.now(), speed: Math.hypot(this.vx, this.vy) }); }; go(); this.t = setInterval(go, 250); }
  /** Desplazamiento simulado (m) */ move(dx: number, dy: number, dt: number) { this.pos.x += dx; this.pos.y += dy; const k = Math.min(1, dt * 6); this.vx += (dx / Math.max(dt, 1e-3) - this.vx) * k; this.vy += (dy / Math.max(dt, 1e-3) - this.vy) * k; }
  teleport(p: XY) { this.pos = { ...p }; } stop() { clearInterval(this.t); this.t = null; }
}
export async function geoPermission(): Promise<'granted' | 'prompt' | 'denied' | 'unknown'> { try { return (await navigator.permissions.query({ name: 'geolocation' })).state; } catch { return 'unknown'; } }

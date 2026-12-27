/** Qué puede hacer este dispositivo. Nada se da por hecho: cada capacidad se comprueba. */
export interface NativeBridge {
  info(): string; readSave(slot: string): string | null; writeSave(slot: string, data: string): void; saveLater?(slot: string, data: string, id: number): void; vibrate(pattern: string): void;
  startLocation(): void; stopLocation(): void; startMotion(): void; stopMotion(): void; startTracking(): void; stopTracking(): void;
  keepAwake(on: boolean): void; exportFile(name: string, data: string): void; importFile(): void; openSettings(): void; exit(): void;
}
declare global { interface Window { AureoNative?: NativeBridge; aureo?: any; } }
export const native: NativeBridge | null = typeof window !== 'undefined' ? window.AureoNative ?? null : null;
export interface NativeInfo { arcore: 'yes' | 'no' | 'install'; sdk: number; model: string; version: string; }
export const nativeInfo = (): NativeInfo | null => { try { return native ? JSON.parse(native.info()) : null; } catch { return null; } };
const q = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams();
const UA = typeof navigator !== 'undefined' ? navigator.userAgent : '';
export const env = {
  touch: typeof window !== 'undefined' && (matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 1),
  ios: /iPhone|iPad|iPod/.test(UA) || (/Macintosh/.test(UA) && typeof navigator !== 'undefined' && navigator.maxTouchPoints > 1), android: /Android/.test(UA),
  secure: typeof window !== 'undefined' && window.isSecureContext, framed: typeof window !== 'undefined' && window.self !== window.top,
  standalone: typeof window !== 'undefined' && (matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true), native: !!native,
  /** Posición simulada: solo existe en el servidor de desarrollo, para las pruebas automáticas. La versión compilada no la lleva. */
  forceTest: import.meta.env.DEV && q.get('modo') === 'prueba', debug: q.has('depurar'),
  /** Modo de pruebas: otra partida, con ubicación simulada y atajos. Nunca toca la de verdad. */ trial: q.has('ensayo'),
};
/** Un teléfono de verdad, en su propia pestaña y con conexión segura: solo así hay GPS y sensores para salir a buscar. */
export const isPhone = () => env.native || (env.touch && env.secure && !env.framed && 'geolocation' in navigator);

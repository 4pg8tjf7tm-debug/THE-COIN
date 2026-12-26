/**
 * Seguimiento espacial de precisión. Todos los proveedores entregan lo mismo —una pose local en metros y un estado— y
 * declaran con honestidad qué son: `metric` solo es verdadero si el sistema mide de verdad (ARCore / WebXR).
 */
import { Matrix4, Quaternion, Vector3 } from 'three';
import { PlanarVO, type FlowState } from '../core/flow';
import type { Engine } from '../render/engine';
import { native } from './env';
import { yawOf, type Orientation } from './orientation';
import type { VoIn, VoOut } from './voWorker';
import VoWorker from './voWorker?worker';
const UP = new Vector3(0, 1, 0);
export type TrackState = 'starting' | 'ok' | 'lost';
export interface Tracker {
  readonly kind: 'arcore' | 'webxr' | 'camara' | 'giro' | 'prueba'; readonly label: string; readonly metric: boolean; /** hasta dónde puede colocarse un objetivo (m) */ readonly reach: number;
  state: TrackState; reason: string; x: number; y: number; z: number; readonly q: Quaternion; start(): Promise<void>; stop(): void; update(dt: number): void; onEnd?: () => void; /** a oscuras: la cámara no sirve y se sigue con la orientación y el GPS hasta que vuelva la luz */ blind?: boolean;
}
const base = () => ({ state: 'starting' as TrackState, reason: '', x: 0, y: 1.25, z: 0, q: new Quaternion() });
export const REASON: Record<string, string> = {
  dark: '', plain: 'El suelo es demasiado liso para seguirlo. Muévete a una zona con textura.', fast: 'Demasiado rápido. Mueve el móvil con calma y vuelve a apuntar al suelo.', up: '', start: 'Reconociendo el suelo… mueve el móvil despacio.', camera: 'La cámara no responde.', limited: 'Seguimiento perdido. Apunta al suelo y muévete despacio.', features: 'El suelo tiene poca textura para seguirlo.', motion: 'Demasiado rápido. Mueve el móvil con calma.', gone: 'Se ha interrumpido el seguimiento espacial.',
};
/** Lo que se alcanza girando solo el móvil (m). */ const TURN = 1.15;
/** Brillo medio (0..255) por debajo del cual un suelo que no se puede seguir es falta de luz, y por encima del cual vuelve a haberla. */ const DIM = 40, LIT = 50;
/** Solo orientación: barrido con el giro del móvil desde donde estás. No mide desplazamientos y no lo aparenta. */
export class GyroTracker implements Tracker {
  readonly kind = 'giro'; readonly label = 'Solo orientación'; readonly metric = false; readonly reach = TURN; state; reason; x; y; z; q; constructor(private o: Orientation) { ({ state: this.state, reason: this.reason, x: this.x, y: this.y, z: this.z, q: this.q } = base()); }
  async start() { this.o.start(); } stop() {} update() { if (this.o.has) { this.o.pose(this.q); this.state = 'ok'; } }
}
/**
 * Cámara + orientación: sigue la textura del suelo (aproximado). Nada se graba ni sale del móvil.
 * El análisis corre en un hilo aparte, con un solo fotograma en vuelo: si el móvil va justo se analizan menos, nunca se acumulan.
 */
export class CameraTracker implements Tracker {
  readonly kind = 'camara'; readonly label = 'Cámara (aproximado)'; readonly metric = false; blind = false; get reach() { return this.blind ? TURN : 2; } private darkT = 0; private litT = 0; state; reason; x; y; z; q; vo: PlanarVO | null = null; private pos = { x: 0, y: 1.25, z: 0 }; private v = document.createElement('video'); private st: MediaStream | null = null; private hist: { t: number; q: Quaternion }[] = []; private hi = 0; private last = -1; private m = new Matrix4(); private okT = 0; private lostT = 0; private lastFrame = 0; private lastRun = 0; private wk: Worker | null = null; private fly = 0; private cv: HTMLCanvasElement | null = null; private g: CanvasRenderingContext2D | null = null; /** ms de análisis por imagen */ ms = 0; frames = 0; /** imágenes analizadas por segundo, según el nivel gráfico */ rate = 30;
  constructor(private o: Orientation) { ({ state: this.state, reason: this.reason, x: this.x, y: this.y, z: this.z, q: this.q } = base()); this.v.playsInline = true; this.v.muted = true; this.reason = REASON.start!; }
  static available() { return !!navigator.mediaDevices?.getUserMedia; }
  get threaded() { return !!this.wk; }
  async start() {
    this.o.start(); this.st = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30, max: 30 } } }); this.v.srcObject = this.st; this.st.getVideoTracks()[0]?.addEventListener('ended', () => { this.state = 'lost'; this.reason = REASON.camera!; this.onEnd?.(); }); await this.v.play(); this.lastFrame = performance.now(); this.hire();
  }
  private hire() {
    if (typeof OffscreenCanvas === 'undefined' || typeof createImageBitmap === 'undefined') return;
    try { const w = new VoWorker(); w.onmessage = (e: MessageEvent<VoOut>) => { this.fly = 0; if (e.data.err) { this.fire(); return; } this.accept(e.data.s, e.data, e.data.ms, e.data.luma); }; w.onerror = () => this.fire(); this.wk = w; } catch { this.wk = null; }
  }
  private fire() { this.wk?.terminate(); this.wk = null; this.fly = 0; }
  onEnd?: () => void;
  /** Al salir del modo detector la cámara se apaga de verdad. */ stop() { this.st?.getTracks().forEach(t => t.stop()); this.st = null; this.v.srcObject = null; this.vo?.reset(); this.fire(); this.state = 'starting'; this.blind = false; this.darkT = this.litT = 0; }
  private accept(s: FlowState, p: { x: number; y: number; z: number }, ms: number, luma: number) {
    if (!this.st) return; const now = performance.now(), dt = Math.min(.2, (now - this.lastRun) / 1000); this.lastRun = now; this.frames++; this.ms += (ms - this.ms) * .1; this.pos.x = p.x; this.pos.y = p.y; this.pos.z = p.z;
    if (this.light(s, luma, dt)) return;
    if (s === 'ok') { this.okT += dt; this.lostT = 0; if (this.state !== 'ok' && this.okT > .25) { this.state = 'ok'; this.reason = ''; } } else if (s === 'up') { this.okT = 0; this.reason = ''; } else { this.lostT += dt; this.okT = 0; if (this.lostT > .35) { this.state = 'lost'; this.reason = REASON[s]!; } }
  }
  /** Se queda a oscuras tras un momento sin luz y vuelve a la cámara cuando la luz aguanta un segundo: una sombra al pasar no cambia nada. */
  private light(s: FlowState, luma: number, dt: number): boolean {
    if (this.blind) { this.litT = luma > LIT || s === 'ok' ? this.litT + dt : 0; if (this.litT > 1) { this.blind = false; this.darkT = this.lostT = 0; this.okT = 1; this.state = 'ok'; } return this.blind; }
    if (s === 'up') return false; const dim = s === 'dark' || (s !== 'ok' && luma < DIM); this.darkT = dim ? this.darkT + dt : 0; if (this.darkT > (s === 'dark' ? .8 : 1.5)) { this.blind = true; this.litT = this.okT = 0; this.state = 'ok'; this.reason = ''; } return dim;
  }
  private sent = 0;
  update(dt: number) {
    if (!this.o.has) return; this.o.pose(this.q); const now = performance.now(); if (this.hist.length < 32) this.hist.push({ t: now, q: this.q.clone() }); else { const h = this.hist[this.hi]!; h.t = now; h.q.copy(this.q); } this.hi = (this.hi + 1) % 32; if (!this.st) return;
    if (this.fly && now - this.fly > 1200) this.fire();   // el hilo no contesta: se sigue en el principal
    if (this.v.readyState >= 2 && this.v.currentTime !== this.last && !this.fly && now - this.sent > 1000 / (this.blind ? 12 : this.rate) - 6) {
      this.sent = now; this.last = this.v.currentTime; this.lastFrame = now; const vw = this.v.videoWidth, vh = this.v.videoHeight, port = vh >= vw, W = port ? 120 : 160, H = port ? 160 : 120, k = Math.min(vw / W, vh / H), sx = (vw - W * k) / 2, sy = (vh - H * k) / 2;
      // la imagen llega con unos 45 ms de retraso: se empareja con la orientación de entonces
      const at = now - 45; let h = this.hist[0]!, b = Infinity; for (const e of this.hist) { const d = Math.abs(e.t - at); if (d < b) { b = d; h = e; } } const e = this.m.makeRotationFromQuaternion(h.q).elements, R = [e[0], e[1], e[2], e[4], e[5], e[6], e[8], e[9], e[10]] as number[];
      if (this.wk) { this.fly = now; const wk = this.wk; createImageBitmap(this.v, sx, sy, W * k, H * k, { resizeWidth: W, resizeHeight: H, resizeQuality: 'low' }).then(img => { if (this.wk === wk) wk.postMessage({ img, W, H, R, t: now / 1000 } satisfies VoIn, [img]); else img.close(); }, () => { if (this.wk === wk) this.fire(); }); }
      else {
        if (!this.cv) { this.cv = document.createElement('canvas'); this.g = this.cv.getContext('2d', { willReadFrequently: true }); } if (this.cv.width !== W || this.cv.height !== H) { this.cv.width = W; this.cv.height = H; } if (!this.vo || this.vo.W !== W) { this.vo = new PlanarVO(W, H); this.vo.pos = { ...this.pos }; }
        this.g!.drawImage(this.v, sx, sy, W * k, H * k, 0, 0, W, H); const d = this.g!.getImageData(0, 0, W, H).data, a = new Float32Array(W * H); for (let i = 0; i < a.length; i++) a[i] = d[i * 4]! * .3 + d[i * 4 + 1]! * .59 + d[i * 4 + 2]! * .11; const s = this.vo.process(a, R, now / 1000); this.accept(s, this.vo.pos, performance.now() - now, this.vo.luma);
      }
    } else if (now - this.lastFrame > 1500 && !this.blind) { this.state = 'lost'; this.reason = REASON.camera!; }
    const p = this.pos, a = 1 - Math.exp(-dt * 18); this.x += (p.x - this.x) * a; this.y += (p.y - this.y) * a; this.z += (p.z - this.z) * a;
  }
}
/** WebXR (Chrome en Android con ARCore): seguimiento métrico real dentro del navegador. */
export class WebXRTracker implements Tracker {
  readonly kind = 'webxr'; readonly label = 'Realidad aumentada (WebXR)'; readonly metric = true; readonly reach = 3.2; state; reason; x; y; z; q; private s: XRSession | null = null; private lostT = 0; onEnd?: () => void; private stopping = false;
  constructor(private e: Engine, private root: HTMLElement) { ({ state: this.state, reason: this.reason, x: this.x, y: this.y, z: this.z, q: this.q } = base()); this.reason = REASON.start!; }
  static async available() { try { return !!(await navigator.xr?.isSessionSupported('immersive-ar')); } catch { return false; } }
  async start() {
    this.stopping = false; const s = await navigator.xr!.requestSession('immersive-ar', { requiredFeatures: ['local-floor'], optionalFeatures: ['dom-overlay'], domOverlay: { root: this.root } } as XRSessionInit); this.s = s; const gl = this.e.gl; this.e.stop(); gl.xr.enabled = true; gl.xr.setReferenceSpaceType('local-floor'); await gl.xr.setSession(s);
    s.addEventListener('end', () => { gl.setAnimationLoop(null); gl.xr.enabled = false; this.s = null; this.state = 'lost'; this.reason = REASON.gone!; this.e.resize(); this.e.start(); if (!this.stopping) this.onEnd?.(); }); gl.setAnimationLoop((t, f) => { if (f) this.read(f); this.e.tick(t); });
  }
  private read(f: XRFrame) {
    const rs = this.e.gl.xr.getReferenceSpace(), p = rs && f.getViewerPose(rs); if (!p || (p as any).emulatedPosition) { this.lostT++; if (this.lostT > 12) { this.state = 'lost'; this.reason = REASON.limited!; } return; }
    this.lostT = 0; const a = p.transform.position, o = p.transform.orientation; this.x = a.x; this.y = a.y; this.z = a.z; this.q.set(o.x, o.y, o.z, o.w); this.state = 'ok'; this.reason = '';
  }
  stop() { this.stopping = true; void this.s?.end().catch(() => {}); } update() {}
}
/** Aplicación Android: ARCore corre en nativo y envía la pose. */
export class NativeTracker implements Tracker {
  readonly kind = 'arcore'; readonly label = 'ARCore'; blind = false; get metric() { return !this.blind; } get reach() { return this.blind ? TURN : 3.2; } private darkAt = 0; private litAt = 0; /** giro entre el frente de ARCore y el de los sensores */ private turn = 0; private t = new Quaternion(); state; reason; x; y; z; q; private y0: number | null = null; private last = 0; onEnd?: () => void;
  constructor(private o: Orientation) { ({ state: this.state, reason: this.reason, x: this.x, y: this.y, z: this.z, q: this.q } = base()); this.reason = REASON.start!; }
  async start() {
    this.o.start(); window.aureo ??= {}; await new Promise<void>((ok, no) => { const to = setTimeout(() => no(new Error('ARCore no responde')), 9000);
      window.aureo.onTrackError = (m: string) => { clearTimeout(to); no(new Error(m)); this.state = 'lost'; this.reason = REASON.gone!; this.onEnd?.(); };
      window.aureo.onPose = (x: number, y: number, z: number, qx: number, qy: number, qz: number, qw: number, st: number, why: string, floor: number) => { this.last = performance.now(); clearTimeout(to); ok(); if (st !== 1) { this.litAt = 0; if (why === 'dark') this.darkAt ||= this.last; else if (!this.blind) this.darkAt = 0; if (!this.blind) { this.state = 'lost'; this.reason = REASON[why] ?? REASON.limited!; } return; } this.darkAt = 0; if (this.blind) { this.litAt ||= this.last; if (this.last - this.litAt < 1000) return; this.blind = false; } if (floor > -900) this.y0 = floor; else this.y0 ??= y - 1.25; this.x = x; this.z = z; this.y = Math.max(.2, y - this.y0); this.q.set(qx, qy, qz, qw); this.state = 'ok'; this.reason = ''; }; native!.startTracking(); });
  }
  stop() { native!.stopTracking(); if (window.aureo) window.aureo.onPose = null; } update() {
    if (!this.blind && this.darkAt && this.o.has && performance.now() - this.darkAt > 1000) this.blind = true;
    if (this.o.has) { const p = this.o.pose(this.t); if (this.blind) { this.q.setFromAxisAngle(UP, this.turn).multiply(p); this.state = 'ok'; this.reason = ''; return; } if (this.state === 'ok') this.turn = yawOf(this.q) - yawOf(p); }
    if (this.state === 'ok' && performance.now() - this.last > 900) { this.state = 'lost'; this.reason = REASON.limited!; }
  }
}
/** Escritorio: la orientación y el paso los pone el ratón y el teclado. */
export class SimTracker implements Tracker {
  readonly kind = 'prueba'; readonly label = 'Simulado'; readonly metric = false; readonly reach = 9; state; reason; x; y; z; q; pitch = -.42; yaw = 0; roll = 0; forced: string | null = null;
  constructor() { ({ state: this.state, reason: this.reason, x: this.x, y: this.y, z: this.z, q: this.q } = base()); }
  async start() { this.state = 'ok'; } stop() {} look(dx: number, dy: number) { this.yaw -= dx; this.pitch = Math.max(-1.45, Math.min(1.2, this.pitch - dy)); }
  private t = new Quaternion(); update(dt: number) { this.state = this.forced ? 'lost' : 'ok'; this.reason = this.forced ? REASON[this.forced] ?? '' : ''; const cy = Math.cos(this.yaw / 2), sy = Math.sin(this.yaw / 2), cp = Math.cos(this.pitch / 2), sp = Math.sin(this.pitch / 2); const t = this.t.set(cy * sp, sy * cp, -sy * sp, cy * cp); this.q.slerp(t, 1 - Math.exp(-dt * 26)); }
}

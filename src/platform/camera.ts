/**
 * Cámara trasera compartida: la usan el seguimiento, el reconocimiento del suelo y el fondo del modo de realidad aumentada.
 * Se abre una sola vez, se apaga de verdad al salir y ningún fotograma se guarda ni sale del móvil.
 */
export interface Lens { /** focal / lado largo de la imagen */ k: number; /** retraso de la cámara respecto a los sensores (ms) */ lag: number; }
export const LENS: Lens = { k: .76, lag: 60 };
type RVFC = HTMLVideoElement & { requestVideoFrameCallback?: (f: (now: number) => void) => number; cancelVideoFrameCallback?: (n: number) => void };
export class CameraFeed {
  readonly video = document.createElement('video') as RVFC; private st: MediaStream | null = null; private cb = 0; private last = -1; /** fotogramas recibidos */ seq = 0; /** instante (performance.now) en que se tomó el último fotograma, según los sensores */ at = 0; /** llegada del último fotograma */ seen = 0; onEnd?: () => void; private held = false;
  constructor(public lens: Lens = { ...LENS }) { const v = this.video; v.playsInline = true; v.muted = true; v.setAttribute('playsinline', ''); }
  static available() { return typeof navigator.mediaDevices?.getUserMedia === 'function'; }
  get live() { return !!this.st; } get vw() { return this.video.videoWidth; } get vh() { return this.video.videoHeight; } get ready() { return this.live && this.video.readyState >= 2 && this.vw > 0; }
  async start(w = 640, h = 480) {
    if (this.st) return; const st = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: w }, height: { ideal: h }, frameRate: { ideal: 30, max: 30 } } }); this.st = st; this.video.srcObject = st; st.getVideoTracks()[0]?.addEventListener('ended', () => { if (this.st === st) { this.stop(); this.onEnd?.(); } });
    try { await this.video.play(); } catch (e) { this.stop(); throw e; } this.seen = performance.now(); this.seq = 0; this.last = -1; if ('requestVideoFrameCallback' in this.video) this.listen();
  }
  private listen() { this.held = true; this.cb = this.video.requestVideoFrameCallback!(now => { if (!this.st) return; this.stamp(now); this.listen(); }); }
  private stamp(now: number) { this.seq++; this.seen = now; this.at = now - this.lens.lag; }
  /** Donde el navegador no avisa de cada fotograma, se mira si ha cambiado. */ poll() { if (this.held || !this.ready) return; const t = this.video.currentTime; if (t !== this.last) { this.last = t; this.stamp(performance.now()); } }
  /** Apaga la cámara: se va la luz del testigo. */ stop() { const s = this.st; this.st = null; if (this.held) this.video.cancelVideoFrameCallback?.(this.cb); this.held = false; s?.getTracks().forEach(t => t.stop()); this.video.srcObject = null; }
  /** Focal en proporción del ancho y del alto de la imagen completa. */ get focal() { const L = Math.max(this.vw, this.vh, 1), f = this.lens.k * L; return { fx: f / Math.max(1, this.vw), fy: f / Math.max(1, this.vh) }; }
}

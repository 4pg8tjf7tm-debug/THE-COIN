/**
 * Mira por la cámara y mantiene al día el mapa del suelo. Manda al hilo del reconocedor una imagen cada vez que está libre, a un
 * ritmo que depende del móvil, junto con la postura exacta de esa imagen; lo que vuelve se proyecta sobre el espacio real.
 */
import { Matrix4, Quaternion, Vector3 } from 'three';
import type { Tier } from '../core/pacer';
import type { CameraFeed } from '../platform/camera';
import { CH, GroundMap, judge, type Mask, type Shot, type Verdict } from './ground';
import type { SegIn, SegOut } from './segWorker';
import SegWorker from './segWorker?worker';
export interface Pose { x: number; y: number; z: number; q: Quaternion; }
/** Máscara a la vista: qué tapa el suelo en la última imagen, con la matriz que lleva un punto del mundo a su píxel. */
export interface LiveMask { w: number; h: number; d: Uint8Array; m: Matrix4; at: number; }
export type SenseState = 'off' | 'loading' | 'ready' | 'failed';
let shared: Worker | null = null, ready: Promise<void> | null = null, onMsg: ((m: SegOut) => void) | null = null;
/** El modelo se carga una sola vez por sesión y se queda listo para la próxima salida. */
function worker(url: string) {
  if (ready) return ready; return ready = new Promise<void>((ok, no) => { const drop = (e: unknown) => { shared?.terminate(); shared = null; ready = null; no(e instanceof Error ? e : new Error(String(e))); };
    try { const w = shared = new SegWorker(); const to = setTimeout(() => drop('el reconocedor no responde'), 30000); w.onerror = e => { clearTimeout(to); drop(e.message || 'hilo'); }; w.onmessage = (e: MessageEvent<SegOut>) => { const m = e.data; if ('ready' in m) { clearTimeout(to); ok(); } else if ('err' in m && !onMsg) { clearTimeout(to); drop(m.err); } else onMsg?.(m); }; w.postMessage({ url: new URL(url, location.href).href } satisfies SegIn); } catch (e) { drop(e); } });
}
export class GroundSense {
  readonly map = new GroundMap(); state: SenseState = 'off'; error = ''; /** ms del reconocedor por imagen */ ms = 0; live: LiveMask | null = null; before: LiveMask | null = null; /** color medio del suelo real y de toda la imagen, 0..1 */ readonly tone = { r: .5, g: .5, b: .5, all: .45, n: 0 };
  /** espera máxima por imagen (ms) */ patience = 4000; private busy = 0; private sent = 0; private id = 0; private snap: { c: Shot; rate: number; m: Matrix4 } | null = null; private seq = -1; private acc = 0; private cv = document.createElement('canvas'); private g = this.cv.getContext('2d', { willReadFrequently: true })!; private prevQ = new Quaternion(); private prevT = 0; private rate = 0; private fails = 0; gap = 150; size = 225; private on = false; private V: Verdict = { ok: 0, occ: 0, bad: 0 };
  constructor(private base: string) { this.cv.width = 24; this.cv.height = 32; }
  quality(t: Tier) { this.gap = [260, 170, 110][t]!; this.size = [193, 225, 257][t]!; }
  async start(): Promise<void> { this.on = true; this.state = 'loading'; this.error = ''; onMsg = m => this.back(m); const q = onMsg; onMsg = null; try { await worker(`${this.base}modelo/suelo.bin`); this.state = 'ready'; onMsg = q; } catch (e) { this.state = 'failed'; this.error = String((e as Error)?.message ?? e); throw e; } }
  stop() { this.on = false; this.state = 'off'; onMsg = null; this.busy = 0; this.live = this.before = null; this.snap = null; this.map.clear(); this.tone.n = 0; }
  /** Matriz mundo → (u·w, v·w, ·, w) de una imagen; u hacia la derecha y v hacia abajo, 0..1. */
  static matrix(p: Pose, fx: number, fy: number) { const v = new Matrix4().compose(new Vector3(p.x, p.y, p.z), p.q, new Vector3(1, 1, 1)).invert(), k = new Matrix4().set(fx, 0, -.5, 0, 0, -fy, -.5, 0, 0, 0, 1, 0, 0, 0, -1, 0); return k.multiply(v); }
  /** @param p postura del fotograma que se está viendo */
  tick(feed: CameraFeed, p: Pose, dt: number, tracking: boolean) {
    const now = performance.now(); { const e = (now - this.prevT) / 1000; if (e > .03) { this.rate += (this.prevQ.angleTo(p.q) / e - this.rate) * .5; this.prevQ.copy(p.q); this.prevT = now; } } this.map.centre(p.x, p.z);
    if ((this.acc += dt) > .045) { this.map.settle(this.acc); this.acc = 0; } if (this.state !== 'ready' || !feed.ready || !tracking) return; if (this.busy && now - this.busy > this.patience) { this.busy = 0; if (++this.fails > 3) { this.state = 'failed'; this.error = 'el reconocedor va demasiado lento'; return; } }
    if (this.busy || feed.seq === this.seq || now - this.sent < Math.max(this.gap, this.ms * 1.35)) return;
    // Mirando al cielo o al horizonte no hay suelo que reconocer
    const e = new Vector3(0, 0, -1).applyQuaternion(p.q); if (e.y > .12) return; this.seq = feed.seq; this.sent = this.busy = now; const { vw, vh } = feed, L = this.size, k = (n: number) => Math.max(65, Math.round((L - 1) * n / Math.max(vw, vh) / 8) * 8 + 1), w = k(vw), h = k(vh), { fx, fy } = feed.focal, m = new Matrix4().makeRotationFromQuaternion(p.q).elements;
    this.snap = { c: { R: [m[0], m[1], m[2], m[4], m[5], m[6], m[8], m[9], m[10]], x: p.x, y: p.y, z: p.z, fx, fy }, rate: this.rate, m: GroundSense.matrix(p, fx, fy) }; this.colour(feed.video, vw, vh);
    const id = ++this.id; createImageBitmap(feed.video, { resizeWidth: w, resizeHeight: h, resizeQuality: 'medium' }).then(img => { if (this.on && shared && id === this.id) shared.postMessage({ img, id } satisfies SegIn, [img]); else img.close(); }, () => { this.busy = 0; if (++this.fails > 5) { this.state = 'failed'; this.error = 'no se puede leer la imagen de la cámara'; } });
  }
  /** Imagen que no viene de la cámara propia, sino de WebXR. */ submit(img: ImageBitmap, c: Shot, m: Matrix4, rate: number) { if (!this.on || !shared || this.busy) { img.close(); return; } this.snap = { c, rate, m }; this.busy = this.sent = performance.now(); this.colour(img, img.width, img.height); shared.postMessage({ img, id: ++this.id } satisfies SegIn, [img]); }
  private px: Uint8ClampedArray | null = null;
  /** La imagen se reduce a 24 × 32 puntos solo para saber de qué color es la luz. */
  private colour(v: CanvasImageSource, w: number, h: number) { const a = w > h ? [32, 24] : [24, 32]; if (this.cv.width !== a[0]) { this.cv.width = a[0]!; this.cv.height = a[1]!; } try { this.g.drawImage(v, 0, 0, a[0]!, a[1]!); this.px = this.g.getImageData(0, 0, a[0]!, a[1]!).data; } catch { this.px = null; } }
  private back(m: SegOut) {
    if ('err' in m) { this.busy = 0; if (++this.fails > 3) { this.state = 'failed'; this.error = m.err; } return; } if (!('id' in m) || m.id !== this.id || !this.snap) return; this.busy = 0; this.fails = 0; this.ms += (m.ms - this.ms) * (this.ms ? .2 : 1); this.take({ w: m.w, h: m.h, p: m.p }, this.snap.c, this.snap.m, this.snap.rate);
  }
  /** Incorpora una imagen ya reconocida. */
  take(k: Mask, c: Shot, m: Matrix4, rate: number) {
    this.map.observe(k, c, rate > 3 ? .15 : rate > 1.4 ? .5 : 1); const { w, h, p } = k, d = new Uint8Array(w * h), R = c.R, V = this.V, X = this.px, cw = this.cv.width, ch = this.cv.height; let n = 0, r = 0, g = 0, b = 0, all = 0;
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) { const a = ((x + .5) / w - .5) / c.fx, e = -((y + .5) / h - .5) / c.fy, dy = R[1]! * a + R[4]! * e - R[7]!; judge(p, i * CH, -dy / Math.hypot(a, e, 1), this.map.road, V); d[i] = Math.min(255, (V.occ + V.bad) / Math.max(.02, V.occ + V.bad + V.ok) * 255); }
    if (X) { for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) { const j = (y * cw + x) * 4, l = (X[j]! * .3 + X[j + 1]! * .59 + X[j + 2]! * .11) / 255; all += l; if (d[Math.floor((y + .5) / ch * h) * w + Math.floor((x + .5) / cw * w)]! < 90) { n++; r += X[j]!; g += X[j + 1]!; b += X[j + 2]!; } } const T = this.tone, s = T.n ? .25 : 1; all /= cw * ch; T.all += (all - T.all) * s; if (n > 30) { const q = 255 * n; T.r += (r / q - T.r) * s; T.g += (g / q - T.g) * s; T.b += (b / q - T.b) * s; T.n++; } }
    this.before = this.live; this.live = { w, h, d, m, at: performance.now() };
  }
}

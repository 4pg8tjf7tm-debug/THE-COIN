/** La cámara se analiza en un hilo aparte: el dibujo y los pitidos no esperan por ella. La imagen (160 px, en grises) se descarta al compararla. */
import { PlanarVO } from '../core/flow';
import { LensCal } from '../ar/ground';
export interface VoIn { reset?: boolean; img?: ImageBitmap; W: number; H: number; R: number[]; t: number; /** orientaciones del instante de la imagen para cada retraso posible */ turns?: Float32Array; /** lado largo de la imagen completa, en píxeles de la recortada */ long?: number; k?: number; lag?: number; }
export interface VoOut { k: number; lag: number; cal: number; vx: number; vy: number; vz: number; s: PlanarVO['state']; x: number; y: number; z: number; ms: number; luma: number; err?: boolean; }
let vo: PlanarVO | null = null, cal: LensCal | null = null, cv: OffscreenCanvas | null = null, g: OffscreenCanvasRenderingContext2D | null = null;
self.onmessage = (e: MessageEvent<VoIn>) => {
  const m = e.data; if (m.reset || !m.img) { vo?.reset(); return; }
  try {
    const t0 = performance.now(), { W, H } = m; if (!vo || vo.W !== W || vo.H !== H) { const p = vo?.pos; vo = new PlanarVO(W, H); if (p) vo.pos = p; }
    if (m.long) { cal ??= new LensCal(m.k, m.lag); vo.cal = cal; vo.long = m.long; if (!cal.n) vo.lens(cal.k * m.long); }
    if (!cv || cv.width !== W || cv.height !== H) { cv = new OffscreenCanvas(W, H); g = cv.getContext('2d', { willReadFrequently: true }) as OffscreenCanvasRenderingContext2D; } g!.drawImage(m.img, 0, 0, W, H); m.img.close();
    const s = vo.process(gray(g!.getImageData(0, 0, W, H).data), m.R, m.t, m.turns), v = vo.speed; postMessage({ s, ...vo.pos, vx: v.x, vy: v.y, vz: v.z, k: cal?.k ?? 0, lag: cal?.lag ?? 0, cal: cal?.n ?? 0, ms: performance.now() - t0, luma: vo.luma } satisfies VoOut);
  } catch { postMessage({ s: 'plain', x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, k: 0, lag: 0, cal: 0, ms: 0, luma: 255, err: true } satisfies VoOut); }
};
function gray(d: Uint8ClampedArray) { const a = new Float32Array(d.length >> 2); for (let i = 0, k = 0; i < a.length; i++, k += 4) a[i] = d[k]! * .3 + d[k + 1]! * .59 + d[k + 2]! * .11; return a; }

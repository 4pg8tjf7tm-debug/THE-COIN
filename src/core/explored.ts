/** Historial de zonas exploradas: celdas de 20 m, solo local. No contiene horas ni recorridos ordenados. */
import type { Region, XY } from './geo';
export const EXCELL = 20;
export class Explored {
  readonly w: number; readonly h: number; readonly bits: Uint8Array; count = 0; version = 0;
  constructor(readonly region: Region) { const [a, b, c, d] = region.bounds; this.w = Math.ceil((c - a) / EXCELL); this.h = Math.ceil((d - b) / EXCELL); this.bits = new Uint8Array(this.w * this.h); }
  visit(p: XY, radius = 16): boolean {
    const cx = (p.x - this.region.bounds[0]) / EXCELL, cy = (p.y - this.region.bounds[1]) / EXCELL, r = radius / EXCELL; let ch = false;
    for (let y = Math.floor(cy - r); y <= cy + r; y++) for (let x = Math.floor(cx - r); x <= cx + r; x++) {
      if (x < 0 || y < 0 || x >= this.w || y >= this.h || Math.hypot(x + .5 - cx, y + .5 - cy) > r) continue;
      const i = y * this.w + x; if (!this.bits[i]) { this.bits[i] = 1; this.count++; ch = true; }
    }
    if (ch) this.version++; return ch;
  }
  clear() { this.bits.fill(0); this.count = 0; this.version++; }
  /** hectáreas */ get area() { return this.count * EXCELL * EXCELL / 10000; }
  save(): number[] { const o: number[] = []; let p = 0; for (let i = 0; i < this.bits.length; i++) if (this.bits[i]) { o.push(i - p); p = i; } return o; }
  load(d: number[] | undefined) { this.clear(); let p = 0; for (const v of d ?? []) { p += v; if (p >= 0 && p < this.bits.length && !this.bits[p]) { this.bits[p] = 1; this.count++; } } this.version++; }
}

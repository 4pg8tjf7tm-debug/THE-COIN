/** Filtro One-Euro sobre cuaternión: quita temblor en reposo sin añadir retraso perceptible al mover. */
export type Quat = [number, number, number, number];
export class OrientationFilter {
  q: Quat | null = null; private w = 0; constructor(private readonly minCut = 2.2, private readonly beta = 4.5) {}
  push(n: Quat, dt: number): Quat {
    if (!this.q || dt > 0.5) { this.q = [...n]; this.w = 0; return this.q; }
    const q = this.q; let d = q[0] * n[0] + q[1] * n[1] + q[2] * n[2] + q[3] * n[3]; const s = d < 0 ? -1 : 1; d = Math.min(1, Math.abs(d));   // hemisferio: evita la inversión de ejes
    const ang = 2 * Math.acos(d), v = ang / Math.max(dt, 1e-3); this.w += (v - this.w) * (1 - Math.exp(-dt * 2 * Math.PI * 6));
    const cut = this.minCut + this.beta * this.w, a = 1 - Math.exp(-dt * 2 * Math.PI * cut);
    let l = 0; for (let i = 0; i < 4; i++) { q[i] = q[i]! + (n[i]! * s - q[i]!) * a; l += q[i]! ** 2; } l = Math.sqrt(l); for (let i = 0; i < 4; i++) q[i]! /= l; return q;
  }
  reset() { this.q = null; }
}

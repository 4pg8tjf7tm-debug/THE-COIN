import { LAGS, type LensCal } from '../ar/ground';
/**
 * Odometría visual-inercial plana (sin AR del sistema). La cámara mira al suelo: la orientación la dan los sensores y el
 * desplazamiento se obtiene siguiendo la textura del pavimento entre un fotograma clave y el actual.
 * La escala depende de una altura supuesta del móvil, así que el resultado es APROXIMADO y se declara como tal.
 * Los fotogramas (160 px, grises) solo viven en memoria el tiempo de compararlos.
 */
export type FlowState = 'ok' | 'dark' | 'plain' | 'fast' | 'up';
type M3 = ArrayLike<number>;            // cámara → mundo, por columnas (x der., y arriba, z atrás)
interface Pyr { l: Float32Array[]; w: number[]; h: number[]; }
const WIN = 4, LV = 3;
function pyramid(g: Float32Array, W: number, H: number): Pyr {
  const p: Pyr = { l: [g], w: [W], h: [H] };
  for (let k = 1; k < LV; k++) { const a = p.l[k - 1]!, w = p.w[k - 1]!, h = p.h[k - 1]!, w2 = w >> 1, h2 = h >> 1, o = new Float32Array(w2 * h2); for (let y = 0; y < h2; y++) for (let x = 0; x < w2; x++) { const i = y * 2 * w + x * 2; o[y * w2 + x] = (a[i]! + a[i + 1]! + a[i + w]! + a[i + w + 1]!) / 4; } p.l.push(o); p.w.push(w2); p.h.push(h2); } return p;
}
export class PlanarVO {
  pos = { x: 0, y: 1.25, z: 0 }; state: FlowState = 'plain'; inliers = 0; tracked = 0; luma = 0; texture = 0; rms = 0; private kf: { p: Pyr; R: Float64Array; c: { x: number; y: number; z: number }; f: { x: number; y: number }[] } | null = null; private prev: { p: Pyr; R: Float64Array; c: { x: number; y: number; z: number } } | null = null; private vel = { x: 0, y: 0, z: 0 }; private bad = 0; private rec: FlowState | null = null; private lastT = 0;
  /** focal (px) */ f: number; /** focal nueva, a la espera de un fotograma clave */ private nf = 0; /** calibrado del objetivo y del retraso */ cal: LensCal | null = null; private lp: { p: Pyr; T: ArrayLike<number> } | null = null; /** lado largo de la imagen completa, en píxeles de esta */ long = 0;
  constructor(readonly W: number, readonly H: number, readonly height = 1.25, fovLong = 67) { this.f = Math.max(W, H) / 2 / Math.tan(fovLong * Math.PI / 360); this.pos.y = height; }
  get speed() { return this.vel; }
  /** Cambia la focal; se aplica al estrenar fotograma clave, para no dar un salto. */ lens(f: number) { if (Math.abs(f - this.f) > .004 * this.f) { this.nf = f; if (!this.kf) this.adopt(); } }
  private adopt() { if (this.nf) { this.f = this.nf; this.nf = 0; } }
  reset() { this.lp = null; this.kf = this.prev = null; this.vel = { x: 0, y: 0, z: 0 }; this.bad = 0; }
  private ray(R: M3, u: number, v: number): [number, number, number] { const x = (u - this.W / 2) / this.f, y = -(v - this.H / 2) / this.f; return [R[0]! * x + R[3]! * y - R[6]!, R[1]! * x + R[4]! * y - R[7]!, R[2]! * x + R[5]! * y - R[8]!]; }
  private project(R: M3, dx: number, dy: number, dz: number): [number, number] | null { const x = R[0]! * dx + R[1]! * dy + R[2]! * dz, y = R[3]! * dx + R[4]! * dy + R[5]! * dz, z = R[6]! * dx + R[7]! * dy + R[8]! * dz; if (z > -.05) return null; return [this.W / 2 - x / z * this.f, this.H / 2 + y / z * this.f]; }
  private corners(p: Pyr): { x: number; y: number }[] {
    const { W, H } = this, g = p.l[0]!, out: { x: number; y: number }[] = [], cw = 20, m = 12; let te = 0, nc = 0;
    for (let cy = m; cy + cw <= H - m + 8; cy += cw) for (let cx = m; cx + cw <= W - m + 8; cx += cw) {
      let best = 0, bx = 0, by = 0; for (let y = cy; y < Math.min(H - m, cy + cw); y += 2) for (let x = cx; x < Math.min(W - m, cx + cw); x += 2) { let a = 0, b = 0, c = 0; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const k = (y + j) * W + x + i, dx = g[k + 1]! - g[k - 1]!, dy = g[k + W]! - g[k - W]!; a += dx * dx; b += dx * dy; c += dy * dy; } const e = (a + c) / 2 - Math.sqrt(((a - c) / 2) ** 2 + b * b); if (e > best) { best = e; bx = x; by = y; } }
      te += best; nc++; if (best > 260) out.push({ x: bx, y: by });
    }
    this.texture = te / Math.max(1, nc); return out;
  }
  /** Lucas-Kanade piramidal con compensación de brillo. Devuelve la nueva posición o null si no converge. */
  private lk(a: Pyr, b: Pyr, x: number, y: number, gx: number, gy: number): [number, number] | null {
    let ux = gx - x, uy = gy - y;
    for (let k = LV - 1; k >= 0; k--) {
      const s = 1 / (1 << k), A = a.l[k]!, B = b.l[k]!, w = a.w[k]!, h = a.h[k]!, px = x * s, py = y * s, S = WIN * 2 + 1, T = LK_T, X = LK_X, Y = LK_Y; let vx = ux * s, vy = uy * s, axx = 0, axy = 0, ayy = 0, ma = 0; if (px < WIN + 2 || py < WIN + 2 || px > w - WIN - 3 || py > h - WIN - 3) { if (k) continue; return null; }
      for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const qx = px + i - WIN, qy = py + j - WIN, n = j * S + i, dx = (bil(A, w, qx + 1, qy) - bil(A, w, qx - 1, qy)) / 2, dy = (bil(A, w, qx, qy + 1) - bil(A, w, qx, qy - 1)) / 2; T[n] = bil(A, w, qx, qy); X[n] = dx; Y[n] = dy; axx += dx * dx; axy += dx * dy; ayy += dy * dy; ma += T[n]!; }
      const det = axx * ayy - axy * axy; if (det < 1e-3) { if (k) continue; return null; } ma /= S * S; let err = 0;
      for (let it = 0; it < 8; it++) {
        const ox = px + vx, oy = py + vy; if (ox < WIN + 1 || oy < WIN + 1 || ox > w - WIN - 2 || oy > h - WIN - 2) return null; let mb = 0; const C = LK_C; for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const v = bil(B, w, ox + i - WIN, oy + j - WIN); C[j * S + i] = v; mb += v; } mb /= S * S; let bx = 0, by = 0; err = 0;
        for (let n = 0; n < S * S; n++) { const d = (T[n]! - ma) - (C[n]! - mb); bx += d * X[n]!; by += d * Y[n]!; err += Math.abs(d); } const sx = (ayy * bx - axy * by) / det, sy = (axx * by - axy * bx) / det; vx += sx; vy += sy; if (sx * sx + sy * sy < .0009) break;
      }
      if (!k && err / (S * S) > 16) return null; ux = vx / s; uy = vy / s;
    }
    return [x + ux, y + uy];
  }
  private solve(ref: NonNullable<PlanarVO['kf']>, cur: Pyr, R: Float64Array, guess: { x: number; y: number; z: number }) {
    const rows: [number, number, number, number][] = [], c = ref.c; let tried = 0;   // a2x, a2z, bx, bz
    for (const q of ref.f) {
      const r1 = this.ray(ref.R, q.x, q.y); if (r1[1] > -.22) continue; tried++; const s = c.y / -r1[1], P = [c.x + r1[0] * s, 0, c.z + r1[2] * s] as const; const g = this.project(R, P[0] - guess.x, -guess.y, P[2] - guess.z); if (!g) continue;
      const n = this.lk(ref.p, cur, q.x, q.y, g[0], g[1]); if (!n || n[0] < 6 || n[1] < 6 || n[0] > this.W - 7 || n[1] > this.H - 7) continue; const r2 = this.ray(R, n[0], n[1]); if (r2[1] > -.2) continue; const ax = r2[0] / -r2[1], az = r2[2] / -r2[1]; rows.push([ax, az, P[0] - c.x - ax * c.y, P[2] - c.z - az * c.y]);
    }
    this.tracked = rows.length; if (rows.length < 8) return null; const w = new Float64Array(rows.length).fill(1); let tx = 0, tz = 0, dh = 0, sc = .1; { const md = (k: 2 | 3) => rows.map(r => r[k]).sort((a, b) => a - b)[rows.length >> 1]!; const mx = md(2), mz = md(3); rows.forEach((r, i) => { const e = Math.hypot(r[2] - mx, r[3] - mz); w[i] = 1 / (1 + (e / .04) ** 2); }); }
    for (let it = 0; it < 6; it++) {      // incógnitas tx, tz, dh:  tx + ax·dh = bx ;  tz + az·dh = bz ; mínimos cuadrados robustos
      let W = 1e-9, ax = 0, az = 0, aa = 0, bx = 0, bz = 0, ab = 0; rows.forEach((r, i) => { const v = w[i]!; W += v; ax += v * r[0]; az += v * r[1]; aa += v * (r[0] ** 2 + r[1] ** 2); bx += v * r[2]; bz += v * r[3]; ab += v * (r[0] * r[2] + r[1] * r[3]); });
      dh = (ab - (ax * bx + az * bz) / W) / (aa - (ax * ax + az * az) / W + W * .02); tx = (bx - ax * dh) / W; tz = (bz - az * dh) / W; const e = rows.map(r => Math.hypot(tx + r[0] * dh - r[2], tz + r[1] * dh - r[3])); sc = Math.max(.003, 1.48 * [...e].sort((a, b) => a - b)[e.length >> 1]!); e.forEach((v, i) => { const u = v / (sc * 3); w[i] = u < 1 ? (1 - u * u) ** 2 : 0; });
    }
    this.inliers = w.reduce((a, b) => a + (b > .2 ? 1 : 0), 0); this.rms = sc; return { x: c.x + tx, y: c.y + dh, z: c.z + tz, n: this.inliers, tried };
  }
  /** Lo que está lejos solo se mueve en la imagen porque el móvil gira: comparar ambas cosas da la focal y el retraso de la cámara. */
  private calibrate(p: Pyr, R: Float64Array, T: ArrayLike<number>) {
    const l = this.lp; this.lp = { p, T }; if (!l) return; const c = this.cal!, n = LAGS.length, W: [number, number, number][] = []; let big = 0;
    for (let i = 0; i < n; i++) { const w = turn(l.T, T, i * 4); W.push(w); big = Math.max(big, Math.hypot(w[0], w[1])); } if (big < .007 || big > .16) return; const m = Math.min(n - 1, Math.max(0, Math.round((c.lag - LAGS[0]!) / 20))), g = l.p.l[0]!, { W: w, H: h, f } = this; let k = 0;
    for (let cy = 12; cy < h - 30 && k < 10; cy += 22) for (let cx = 12; cx < w - 30 && k < 10; cx += 24) {
      if (this.ray(R, cx + 9, cy + 9)[1] / Math.hypot(1, (cx + 9 - w / 2) / f, (cy + 9 - h / 2) / f) < -.15) continue; let best = 0, bx = 0, by = 0; for (let y = cy; y < cy + 18; y += 3) for (let x = cx; x < cx + 18; x += 3) { const i = y * w + x, a = Math.abs(g[i + 2]! - g[i - 2]!), b = Math.abs(g[i + 2 * w]! - g[i - 2 * w]!), e = Math.min(a, b) * 2 + a + b; if (e > best) { best = e; bx = x; by = y; } } if (best < 34) continue;
      const X = (bx - w / 2) / f, Y = -(by - h / 2) / f, q = W[m]!, gx = f * (q[1] * (1 + X * X) - q[0] * X * Y + q[2] * Y), gy = f * (q[0] * (1 + Y * Y) - q[1] * X * Y + q[2] * X), r = this.lk(l.p, p, bx, by, bx + gx, by + gy); if (!r) continue; const dx = r[0] - bx, dy = r[1] - by; if (Math.hypot(dx - gx, dy - gy) > 3 + Math.hypot(gx, gy) * .7) continue; k++; const L = this.long || Math.max(w, h);
      // Se quita el balanceo, que no depende de la focal, y se compara cada eje por su lado.
      c.push((dx - f * q[2] * Y) / L, W.map(q => q[1] * (1 + X * X) - q[0] * X * Y)); c.push((dy - f * q[2] * X) / L, W.map(q => q[0] * (1 + Y * Y) - q[1] * X * Y));
    }
    if (k) this.lens(c.k * (this.long || Math.max(w, h)));
  }
  /** @param g grises 0..255 @param R rotación cámara→mundo en el instante de la imagen @param t segundos */
  process(g: Float32Array, R: ArrayLike<number>, t: number, turns?: ArrayLike<number>): FlowState {
    let m = 0; for (let i = 0; i < g.length; i += 7) m += g[i]!; this.luma = m / Math.ceil(g.length / 7); const p = pyramid(g, this.W, this.H), Rc = Float64Array.from(R as ArrayLike<number>); const dt = Math.min(.2, Math.max(.01, t - this.lastT)); this.lastT = t;
    if (this.cal && turns) this.calibrate(p, Rc, turns);
    if (-R[7]! > -.3) { this.fail(); return this.rec = this.state = 'up'; }   // la cámara no ve el suelo
    if (this.luma < 14) { this.fail(); return this.rec = this.state = 'dark'; }
    if (!this.kf) { this.adopt(); const f = this.corners(p); if (f.length < 12) return this.rec = this.state = 'plain'; this.kf = { p, R: Rc, c: { ...this.pos }, f }; this.prev = { p, R: Rc, c: { ...this.pos } }; this.bad = 0; return this.state = this.rec ?? 'ok'; }   // tras una pérdida no se da por bueno hasta confirmar un segundo fotograma
    const gs = { x: this.pos.x + this.vel.x * dt, y: this.pos.y, z: this.pos.z + this.vel.z * dt }; let r = this.solve(this.kf, p, Rc, gs); const okk = (q: typeof r) => !!q && q.n >= 8 && q.n > q.tried * .32 && this.rms < .02;
    if (!okk(r) && this.prev && this.prev.p !== this.kf.p) { const f = this.corners(this.prev.p); this.kf = { ...this.prev, c: { ...this.prev.c }, f }; r = this.solve(this.kf, p, Rc, gs); }
    if (!okk(r)) { if (++this.bad > 4) { const f = this.corners(p); this.kf = null; this.prev = null; this.vel = { x: 0, y: 0, z: 0 }; return this.rec = this.state = f.length < 12 ? 'plain' : 'fast'; } return this.state; }
    this.bad = 0; this.rec = null; const nx = r!.x, nz = r!.z, v = Math.hypot(nx - this.pos.x, nz - this.pos.z) / dt; if (v > 4.5) { this.fail(); return this.rec = this.state = 'fast'; }
    this.vel.x += ((nx - this.pos.x) / dt - this.vel.x) * .5; this.vel.z += ((nz - this.pos.z) / dt - this.vel.z) * .5; this.pos = { x: nx, y: Math.min(this.height * 1.6, Math.max(this.height * .35, r!.y)), z: nz };
    const k = this.kf, dR = Math.acos(Math.min(1, Math.max(-1, (k.R[0]! * R[0]! + k.R[1]! * R[1]! + k.R[2]! * R[2]! + k.R[3]! * R[3]! + k.R[4]! * R[4]! + k.R[5]! * R[5]! + k.R[6]! * R[6]! + k.R[7]! * R[7]! + k.R[8]! * R[8]! - 1) / 2)));
    this.prev = { p, R: Rc, c: { ...this.pos } }; if (r!.n < r!.tried * .55 || dR > .22 || Math.hypot(nx - k.c.x, nz - k.c.z) > .3) { const f = this.corners(p); if (f.length >= 12) { this.adopt(); this.kf = { p, R: Rc, c: { ...this.pos }, f }; this.prev = null; } }
    return this.state = 'ok';
  }
  private fail() { this.kf = this.prev = null; this.vel = { x: 0, y: 0, z: 0 }; }
}
/** Giro pequeño (rad, ejes de la cámara) entre dos cuaterniones guardados en listas. */
const turn = (a: ArrayLike<number>, b: ArrayLike<number>, i: number): [number, number, number] => { const ax = -a[i]!, ay = -a[i + 1]!, az = -a[i + 2]!, aw = a[i + 3]!, bx = b[i]!, by = b[i + 1]!, bz = b[i + 2]!, bw = b[i + 3]!, w = aw * bw - ax * bx - ay * by - az * bz, s = w < 0 ? -2 : 2; return [(aw * bx + ax * bw + ay * bz - az * by) * s, (aw * by - ax * bz + ay * bw + az * bx) * s, (aw * bz + ax * by - ay * bx + az * bw) * s]; };
const SZ = (WIN * 2 + 1) ** 2, LK_T = new Float32Array(SZ), LK_X = new Float32Array(SZ), LK_Y = new Float32Array(SZ), LK_C = new Float32Array(SZ);
const bil = (a: Float32Array, w: number, x: number, y: number) => { const xi = x | 0, yi = y | 0, fx = x - xi, fy = y - yi, i = yi * w + xi; return (a[i]! * (1 - fx) + a[i + 1]! * fx) * (1 - fy) + (a[i + w]! * (1 - fx) + a[i + w + 1]! * fx) * fy; };

/**
 * Mapa del suelo que rodea al jugador, en metros y anclado al espacio real. Es lo que decide dónde hay arena.
 *
 * Dos rejillas circulares (se recorren en bucle: al avanzar no se copia nada): una fina de 12 cm hasta 7,7 m y otra de 50 cm
 * hasta 32 m. Cada celda guarda la confianza en que ahí hay suelo pisable, su altura y si está a la vista de la arena.
 *  - Lo que la cámara no ha visto nunca no tiene arena.
 *  - La confianza sube y baja poco a poco y el borde lleva histéresis: un fotograma malo no abre ni cierra nada.
 *  - Una persona que pasa no borra el suelo que pisa: solo lo tapa.
 */
import { clamp, smooth } from '../core/geo';
/** Cámara: rotación cámara→mundo por columnas, posición y focal en unidades del alto de la imagen. */
export interface Shot { R: ArrayLike<number>; x: number; y: number; z: number; /** focal / ancho y focal / alto */ fx: number; fy: number; }
/** Probabilidades por píxel (0..255): suelo, calzada, peldaños, móviles, plano grande, resto, agua. */
export interface Mask { w: number; h: number; p: Uint8Array; }
export const GRID = 128, CH = 7;
/** Junto al agua no hay arena: ni el borde ni los reflejos lejanos, que de lejos parecen pavimento. */ export const SHORE = [.42, 1] as const;
const DEG = Math.PI / 180;
/** Cuánto manda «se mira casi en vertical»: desde arriba, un pavimento se confunde con una pared o un techo. */
const steep = (down: number) => smooth(.5, .78, down);
export interface Verdict { /** arena permitida */ ok: number; /** algo tapa el suelo */ occ: number; /** peldaño o calzada */ bad: number; }
/** Interpreta un píxel sabiendo hacia dónde mira. @param down seno del ángulo hacia abajo */
export function judge(p: ArrayLike<number>, i: number, down: number, road: boolean, o: Verdict): Verdict {
  const g = p[i]! / 255, r = p[i + 1]! / 255, s = p[i + 2]! / 255, m = p[i + 3]! / 255, v = p[i + 4]! / 255, x = (p[i + 5]! + p[i + 6]!) / 255, k = steep(down) * .92; o.ok = g + v * k + (road ? r : 0); o.bad = s + (road ? 0 : r); o.occ = m + v * (1 - k) + x; return o;
}
export class Layer {
  readonly conf = new Float32Array(GRID * GRID); /** 0..1 suavizado, lo que se dibuja */ readonly show = new Float32Array(GRID * GRID); readonly h = new Float32Array(GRID * GRID); private on = new Uint8Array(GRID * GRID); /** se ha visto alguna vez */ readonly seen = new Uint8Array(GRID * GRID); private hz = new Uint8Array(GRID * GRID); /** celdas dudosas rodeadas de suelo, y el hueco a los pies que la cámara no llega a ver */ private fill = new Uint8Array(GRID * GRID); private mix = new Uint8Array(GRID * GRID); /** agua vista, y todo lo que queda al borde de ella */ private wet = new Uint8Array(GRID * GRID); private bank = new Uint8Array(GRID * GRID); private tmp = new Uint8Array(GRID * GRID); private soaked = false; /** suelo lejano que se deja sin arena: a la orilla del agua o sin camino hasta el jugador */ private cut = new Uint8Array(GRID * GRID); /** celdas a las que se llega andando; aguantan unas imágenes aunque se corte el camino */ private walk = new Uint8Array(GRID * GRID);
  /** confianza | altura | peligro cercano, para la tarjeta gráfica */ readonly tex = new Uint8Array(GRID * GRID * 4); dirty = true; private cx = 0; private cz = 0; private init = false;
  constructor(readonly cell: number) {}
  get span() { return this.cell * GRID; }
  static id(ix: number, iz: number) { return ((iz % GRID + GRID) % GRID) * GRID + (ix % GRID + GRID) % GRID; }
  at(x: number, z: number) { const ix = Math.floor(x / this.cell), iz = Math.floor(z / this.cell); return Math.abs(ix - this.cx) >= GRID / 2 - 1 || Math.abs(iz - this.cz) >= GRID / 2 - 1 ? -1 : Layer.id(ix, iz); }
  private wipe(k: number) { this.conf[k] = this.show[k] = this.h[k] = 0; this.on[k] = this.seen[k] = this.hz[k] = this.fill[k] = this.wet[k] = this.bank[k] = this.cut[k] = this.walk[k] = this.way[k] = this.wall[k] = 0; this.tex[k * 4] = 0; this.tex[k * 4 + 1] = 128; this.tex[k * 4 + 2] = 0; }
  clear() { for (let k = 0; k < this.conf.length; k++) this.wipe(k); this.dirty = true; this.init = false; }
  /** Centra la rejilla en el jugador; las filas y columnas que entran empiezan en blanco. */
  centre(x: number, z: number) {
    const nx = Math.floor(x / this.cell), nz = Math.floor(z / this.cell); if (!this.init) { this.init = true; for (let k = 0; k < this.conf.length; k++) this.wipe(k); this.cx = nx; this.cz = nz; this.dirty = true; return; } const dx = nx - this.cx, dz = nz - this.cz; if (!dx && !dz) return; const H = GRID / 2;
    if (Math.abs(dx) >= GRID || Math.abs(dz) >= GRID) for (let k = 0; k < this.conf.length; k++) this.wipe(k);
    else { for (let s = 0; s < Math.abs(dx); s++) { const ix = dx > 0 ? this.cx + H + s : this.cx - H - 1 - s; for (let j = 0; j < GRID; j++) this.wipe(Layer.id(ix, j)); } for (let s = 0; s < Math.abs(dz); s++) { const iz = dz > 0 ? this.cz + H + s : this.cz - H - 1 - s; for (let i = 0; i < GRID; i++) this.wipe(Layer.id(i, iz)); } }
    this.cx = nx; this.cz = nz; this.dirty = true;
  }
  /** Una imagen analizada: cada celda a la vista busca su píxel. @param gain 0..1, menos si la imagen salió movida */
  observe(m: Mask, c: Shot, gain: number, road: boolean, far: number) {
    const { w, h, p } = m, R = c.R, H = GRID / 2, near = this.cell < .3, V: Verdict = { ok: 0, occ: 0, bad: 0 }, B: Verdict = { ok: 0, occ: 0, bad: 0 }; let n = 0;
    for (let iz = this.cz - H; iz < this.cz + H; iz++) for (let ix = this.cx - H; ix < this.cx + H; ix++) {
      const k = Layer.id(ix, iz), X = (ix + .5) * this.cell, Z = (iz + .5) * this.cell, dx = X - c.x, dz = Z - c.z, d2 = dx * dx + dz * dz; if (d2 > far * far) continue; const dy = this.h[k]! - c.y, zc = R[6]! * dx + R[7]! * dy + R[8]! * dz; if (zc > -.12) continue;
      const u = .5 - (R[0]! * dx + R[1]! * dy + R[2]! * dz) / zc * c.fx, v = .5 + (R[3]! * dx + R[4]! * dy + R[5]! * dz) / zc * c.fy; if (u < .015 || u > .985 || v < .01 || v > .99) continue;
      const L = Math.sqrt(d2 + dy * dy), down = -dy / L, i = (Math.min(h - 1, v * h | 0) * w + Math.min(w - 1, u * w | 0)) * CH; judge(p, i, down, road, V); n++;
      const wgt = gain * (d2 < 16 ? 1 : 16 / d2 * .6 + .4); this.seen[k] = 1; let goal: number, rate: number;
      if (p[i + 3]! > 90) continue;                                    // alguien pasa por delante: ni a favor ni en contra
      { const q = p[i + 6]! / 255; if (q > .5) { this.wet[k] = Math.min(200, this.wet[k]! + 70 * gain * q + 12); this.soaked = true; } else if (this.wet[k] && V.ok > .8) this.wet[k] = Math.max(0, this.wet[k]! - 9 * gain); }
      if (V.bad > .42) { goal = 0; rate = .4; this.hz[k] = Math.min(180, this.hz[k]! + 34 * gain); }
      else if (V.occ > .5) {
        // ¿Es el pie del obstáculo o solo lo que queda escondido detrás? Se mira el suelo 35 cm más cerca de la cámara.
        const l = Math.sqrt(d2) || 1, q = .35 / l, ex = dx * (1 - q), ez = dz * (1 - q), z2 = R[6]! * ex + R[7]! * dy + R[8]! * ez, u2 = .5 - (R[0]! * ex + R[1]! * dy + R[2]! * ez) / z2 * c.fx, v2 = .5 + (R[3]! * ex + R[4]! * dy + R[5]! * ez) / z2 * c.fy; let foot = true;
        if (u2 > 0 && u2 < 1 && v2 > 0 && v2 < 1) { judge(p, ((v2 * h | 0) * w + (u2 * w | 0)) * CH, down, road, B); foot = B.ok > .5; } goal = 0; rate = foot ? .4 : this.on[k] ? .05 : .2;
      } else if (this.way[k] === 2) { goal = 0; rate = .3; } else { /* de lejos un píxel son metros de suelo: se exige más seguridad */ goal = V.ok - .24 * smooth(5, 13, L); rate = near ? .34 : .3; if (this.hz[k]) this.hz[k] = Math.max(0, this.hz[k]! - 14 * gain); }
      this.conf[k]! += (goal - this.conf[k]!) * Math.min(1, rate * wgt);
    }
    this.infill(c.x, c.z); if (this.soaked) this.shore(); return n;
  }
  /** Hasta dónde se puede llegar andando desde aquí por suelo reconocido. Lo que la cámara no ve junto a los pies se da por bueno. */
  paths(px: number, pz: number) {
    const H = GRID / 2, q: number[] = [], W = this.walk, seen = this.mark; seen.fill(0); const go = (ix: number, iz: number) => { if (Math.abs(ix - this.cx) >= H - 1 || Math.abs(iz - this.cz) >= H - 1) return; const k = Layer.id(ix, iz); if (seen[k]) return; const dx = (ix + .5) * this.cell - px, dz = (iz + .5) * this.cell - pz; if (!(this.on[k] || (this.seen[k] ? this.conf[k]! > .42 : dx * dx + dz * dz < 5))) return; seen[k] = 1; q.push(ix, iz); };
    const r = Math.ceil(1.2 / this.cell), cx = Math.floor(px / this.cell), cz = Math.floor(pz / this.cell); for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) go(cx + a, cz + b); while (q.length) { const iz = q.pop()!, ix = q.pop()!; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) if (a || b) go(ix + a, iz + b); } for (let k = 0; k < W.length; k++) W[k] = seen[k] ? 4 : Math.max(0, W[k]! - 1);
  }
  /** A más de cuatro metros y medio solo hay arena si se llega andando y no es la orilla del agua: ni manchas sueltas ni reflejos. */
  trim(px: number, pz: number, far: Layer) { const H = GRID / 2; for (let iz = this.cz - H; iz < this.cz + H; iz++) for (let ix = this.cx - H; ix < this.cx + H; ix++) { const k = Layer.id(ix, iz), x = (ix + .5) * this.cell, z = (iz + .5) * this.cell, d = (x - px) ** 2 + (z - pz) ** 2; if (d < 20) { this.cut[k] = 0; continue; } const f = far.at(x, z); this.cut[k] = this.bank[k] || f < 0 || !far.walk[f] ? 1 : 0; } }
  /** Marca la orilla: medio metro cerca del jugador, un metro a lo lejos. */
  private shore() {
    const N = GRID, r = Math.max(1, Math.round(SHORE[this.cell < .3 ? 0 : 1] / this.cell)), { wet, tmp, bank } = this; let any = false; for (let k = 0; k < wet.length; k++) if (wet[k]! > 60) { any = true; break; } if (!any) { bank.fill(0); this.soaked = false; return; }
    for (let z = 0; z < N; z++) { let run = 0; for (let x = -2 * r; x < N; x++) { if (wet[z * N + (x + r + N) % N]! > 60) run = 2 * r + 1; if (x >= 0) tmp[z * N + x] = run > 0 ? 1 : 0; if (run) run--; } }
    for (let x = 0; x < N; x++) { let run = 0; for (let z = -2 * r; z < N; z++) { if (tmp[(z + r + N) % N * N + x]) run = 2 * r + 1; if (z >= 0) bank[z * N + x] = run > 0 ? 1 : 0; if (run) run--; } }
  }
  /** Una celda dudosa con suelo por casi todo su alrededor es suelo (una sombra, un charco seco). Lo que se ha visto claramente como obstáculo no se rellena. */
  private infill(px: number, pz: number) {
    const H = GRID / 2, D = [2, 4], O = [[1, 0], [-1, 0], [0, 1], [0, -1], [.7, .7], [-.7, .7], [.7, -.7], [-.7, -.7]] as const; this.fill.fill(0); let ring = 0, rn = 0; if (this.cell < .3) for (let a = 0; a < 24; a++) for (const r of [.7, 1, 1.3]) { const k = this.at(px + Math.cos(a / 24 * 6.283) * r, pz + Math.sin(a / 24 * 6.283) * r); if (k >= 0 && this.seen[k]) { rn++; ring += this.on[k]!; } } const feet = rn > 16 && ring / rn > .7;
    for (let iz = this.cz - H + 4; iz < this.cz + H - 4; iz++) for (let ix = this.cx - H + 4; ix < this.cx + H - 4; ix++) {
      const k = Layer.id(ix, iz); if (this.on[k] || this.hz[k]! > 60) continue; const dx = (ix + .5) * this.cell - px, dz = (iz + .5) * this.cell - pz; if (feet && !this.seen[k] && dx * dx + dz * dz < 1.2) { this.fill[k] = 1; continue; } if (!this.seen[k] || this.conf[k]! < .27) continue;
      let c = 0; for (const r of D) for (const [a, b] of O) c += this.on[Layer.id(ix + Math.round(a * r), iz + Math.round(b * r))]!; if (c >= 12) this.fill[k] = 1;
    }
  }
  /** Altura medida (m) de una celda: se mezcla despacio; si el salto con lo de alrededor es de escalón, ahí no hay arena. */
  lift(x: number, z: number, y: number, a = .25) { const k = this.at(x, z); if (k < 0) return; this.h[k]! += (y - this.h[k]!) * (this.seen[k] ? a : 1); this.seen[k] = 1; }
  /** Escalones: compara la altura con la de las celdas vecinas ya medidas. */
  steps(x: number, z: number, max: number) { const k = this.at(x, z); if (k < 0 || !this.seen[k]) return false; let j = 0; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) { const q = this.at(x + a * this.cell, z + b * this.cell); if (q >= 0 && this.seen[q]) j = Math.max(j, Math.abs(this.h[q]! - this.h[k]!)); } if (j > max) { this.conf[k]! *= .5; this.hz[k] = Math.min(255, this.hz[k]! + 50); return true; } return false; }
  /** Solo vale el suelo al que se llega sin subir ni bajar un escalón desde donde está el jugador: así un bordillo separa la acera de la calzada. */
  reachable(x: number, z: number, max: number, per = .012) {
    const s = this.at(x, z); if (s < 0) return; const N = GRID, ok = this.mark, H = this.h; ok.fill(0); const q: number[] = [], push = (k: number) => { if (!ok[k]) { ok[k] = 1; q.push(k); } }, ox = s % N, oz = (s - ox) / N, off = (d: number) => { const e = ((d % N) + N) % N; return e > N / 2 ? e - N : e; }; for (let a = -6; a <= 6; a++) for (let b = -6; b <= 6; b++) { const k = this.at(x + a * this.cell, z + b * this.cell); if (k >= 0) push(k); }
    while (q.length) {
      const k = q.pop()!, i = k % N, j = (k - i) / N, m = max + per * this.cell * Math.hypot(off(i - ox), off(j - oz)); for (const [a, b] of [[1, 0], [N - 1, 0], [0, 1], [0, N - 1]] as const) for (let g = 1; g < 3; g++) { /* a lo lejos las medidas dejan huecos de una celda */
        const n = ((j + b * g) % N) * N + (i + a * g) % N; if (!this.seen[n]) continue; const p = ((j + N - b) % N) * N + (i + N - a) % N; if (!ok[n] && !this.wall[n] && Math.abs(H[n]! - H[k]!) < m && !(ok[p] && this.seen[p] && this.seen[k] && Math.abs(H[n]! - H[p]!) > m + .03 && Math.abs(H[k]! - H[p]!) > .025)) push(n); break; }
    }
    for (let k = 0; k < ok.length; k++) { this.way[k] = ok[k] ? 1 : this.seen[k] ? 2 : 0; if (!ok[k] && this.conf[k]! > 0) this.conf[k]! *= .4; }
  }
  /** Solo con profundidad. `way`: 0 sin comprobar, 1 se llega andando, 2 queda detrás de un escalón o de un obstáculo. `wall`: aquí se levanta algo. */ readonly way = new Uint8Array(GRID * GRID); readonly wall = new Uint8Array(GRID * GRID);
  private mark = new Uint8Array(GRID * GRID);
  /** Pérdida del seguimiento: retira la arena con discreción. */ fade(k: number) { for (let i = 0; i < this.conf.length; i++) this.conf[i]! *= k; }
  /** Histéresis, margen alrededor de lo que no vale y entrada o salida gradual. */
  settle(dt: number) {
    const N = GRID, near = this.cell < .3, kUp = 1 - Math.exp(-dt * 4.5), kDn = 1 - Math.exp(-dt * 7); let ch = false;
    for (let k = 0; k < this.conf.length; k++) { const c = this.conf[k]!; if (this.on[k]) { if (c < .36) this.on[k] = 0; } else if (c > .64) this.on[k] = 1; this.mix[k] = this.cut[k] ? 0 : this.on[k]! | this.fill[k]!; } const on = this.mix;
    for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
      const k = z * N + x, l = z * N + (x + N - 1) % N, r = z * N + (x + 1) % N, u = ((z + N - 1) % N) * N + x, d = ((z + 1) % N) * N + x; let t = on[k]!; if (t && near && on[l]! + on[r]! + on[u]! + on[d]! < 4) t = on[l]! + on[r]! + on[u]! + on[d]! > 2 ? .55 : 0;
      if (t && (this.hz[k]! | this.hz[l]! | this.hz[r]! | this.hz[u]! | this.hz[d]!) > 90) t = 0; const s = this.show[k]!, n = s + (t - s) * (t > s ? kUp : kDn); if (Math.abs(n - s) < .002) { if (s === t || Math.abs(t - s) < .004) { if (s !== t) { this.show[k] = t; this.put(k); ch = true; } continue; } } this.show[k] = n; this.put(k); ch = true;
    }
    if (ch) this.dirty = true;
  }
  private put(k: number) { this.tex[k * 4] = this.show[k]! * 255 + .5; this.tex[k * 4 + 1] = clamp(this.h[k]! / .8 * 127 + 128, 0, 255); this.tex[k * 4 + 2] = this.hz[k]!; this.tex[k * 4 + 3] = 255; }
  /** Suelo firme en este punto y a su alrededor. */
  valid(x: number, z: number, margin = 0) { const q = this.at(x, z); if (q < 0 || this.show[q]! < .6) return false; if (margin) for (let a = 0; a < 6; a++) { const t = this.at(x + Math.cos(a * 60 * DEG) * margin, z + Math.sin(a * 60 * DEG) * margin); if (t < 0 || this.show[t]! < .5) return false; } return true; }
}
export class GroundMap {
  readonly near = new Layer(.12); readonly far = new Layer(.5); /** imágenes analizadas */ shots = 0; /** proporción de la zona cercana a la vista que es suelo */ cover = 0; road = false;
  clear() { this.near.clear(); this.far.clear(); this.shots = 0; this.cover = 0; }
  centre(x: number, z: number) { this.near.centre(x, z); this.far.centre(x, z); }
  observe(m: Mask, c: Shot, gain = 1) { this.centre(c.x, c.z); this.near.observe(m, c, gain, this.road, 7.4); this.far.observe(m, c, gain, this.road, 30); this.far.paths(c.x, c.z); this.near.trim(c.x, c.z, this.far); this.far.trim(c.x, c.z, this.far); this.shots++; let a = 0, n = 0; const N = this.near; for (let k = 0; k < N.conf.length; k += 3) if (N.seen[k]) { n++; a += N.conf[k]!; } this.cover = n ? a / n : 0; }
  settle(dt: number) { this.near.settle(dt); this.far.settle(dt); }
  fade(k: number) { this.near.fade(k); this.far.fade(k); }
  valid(x: number, z: number, margin = 0) { return this.near.valid(x, z, margin); }
  /** Se ha mirado ahí y no es suelo: distinto de «todavía no se sabe». */ refused(x: number, z: number) { const k = this.near.at(x, z); return k >= 0 && !!this.near.seen[k] && this.near.show[k]! < .25 && this.near.conf[k]! < .3; }
  height(x: number, z: number) { const k = this.near.at(x, z); return k < 0 ? 0 : this.near.h[k]!; }
  /** Sitio pisable más próximo al pedido, con margen alrededor. null = aún no se ha reconocido ninguno a esa distancia. */
  place(x: number, z: number, reach = 2.6, margin = .24): { x: number; z: number } | null {
    if (this.valid(x, z, margin)) return { x, z }; for (let r = .2; r <= reach; r += .2) { const n = Math.ceil(r * 10); let b: { x: number; z: number } | null = null; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2 + r * 3, p = { x: x + Math.cos(a) * r, z: z + Math.sin(a) * r }; if (this.valid(p.x, p.z, margin)) { b = p; break; } } if (b) return b; } return null;
  }
}
/**
 * Calibrado de la cámara mientras se juega. Compara lo que gira el móvil con lo que se desplaza la imagen de lo que está lejos:
 * la proporción da la focal y el desfase que mejor casa, el retraso de la cámara. Sin esto la arena resbalaría al girar.
 */
export const LAGS = [10, 30, 50, 70, 90, 110, 130];
export class LensCal {
  private xy = new Float64Array(LAGS.length); private xx = new Float64Array(LAGS.length); private yy = 0; n = 0; /** focal / lado largo */ k: number; lag: number;
  constructor(k = .76, lag = 60) { this.k = k; this.lag = lag; }
  /** @param flow desplazamiento medido en unidades del lado largo @param turn giro del móvil (rad) para cada retraso de LAGS */
  push(flow: number, turn: ArrayLike<number>) {
    const q = .992; for (let i = 0; i < LAGS.length; i++) { this.xy[i] = this.xy[i]! * q + flow * turn[i]!; this.xx[i] = this.xx[i]! * q + turn[i]! ** 2; } this.yy = this.yy * q + flow * flow; this.n++; if (this.n < 24 || this.n % 6) return;
    let b = -1, bc = 0; const cc: number[] = []; for (let i = 0; i < LAGS.length; i++) { const c = this.xy[i]! / Math.sqrt(this.xx[i]! * this.yy + 1e-12); cc.push(c); if (c > bc) { bc = c; b = i; } } if (b < 0 || bc < .93 || this.xx[b]! < .012) return;
    let f = 0; if (b > 0 && b < LAGS.length - 1) { const d = cc[b - 1]! - 2 * cc[b]! + cc[b + 1]!; if (d < -1e-6) f = clamp(.5 * (cc[b - 1]! - cc[b + 1]!) / d, -.5, .5); } this.lag += (LAGS[b]! + f * 20 - this.lag) * .25; this.k += (clamp(this.xy[b]! / this.xx[b]!, .55, 1.25) - this.k) * .2;
  }
}

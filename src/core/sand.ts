/**
 * Física granular de la excavación.
 *
 * Campo de alturas con masa conservada: cada celda guarda una columna de arena `s` (mm) apoyada sobre un
 * suelo sólido `b` (mm) que incluye la moneda. El dedo es una herramienta redondeada que desaloja la arena
 * que ocupa y la DEPOSITA fuera de su huella (delante y a los lados); después las pendientes que superan el
 * ángulo de reposo se desmoronan hacia sus vecinas. Nada se borra: la suma de `s` es constante.
 *
 * No depende de ningún motor gráfico. Unidades: milímetros; paso fijo de 1/60 s.
 */
import { fbm, mulberry, noise2, type Rng } from './rng';

export const CELL = 0.9;              // mm por celda
export const NX = 160, NY = 272;      // 144 × 245 mm
export const DEPTH = 34;              // espesor medio de arena (mm)
export const STEP = 1 / 60;
const TAN_STATIC = Math.tan(40 * Math.PI / 180), TAN_FLOW = Math.tan(34 * Math.PI / 180);
/** Movimiento (mm sumados en un bloque de 8 × 8) por debajo del cual se da por asentado: invisible, una décima de grano. */
const QUIET = 0.05, FLOW = TAN_FLOW * CELL, STAT = TAN_STATIC * CELL;
const BLK = 8, BX = NX / BLK, BY = NY / BLK;

export interface CoinBody { x: number; y: number; z: number; r: number; t: number; nx: number; ny: number; /** contorno r(θ) unitario y giro */ con?: ArrayLike<number>; spin?: number; hole?: number; }
export interface Grain { x: number; y: number; vx: number; vy: number; e: number; }
export interface Stroke { x: number; y: number; vx: number; vy: number; speed: number; moved: number; }
export interface Pebble { x: number; y: number; r: number; z: number; rot: number; kind: number; vx: number; vy: number; }

export class Sand {
  readonly s = new Float32Array(NX * NY);       // columna de arena
  readonly b = new Float32Array(NX * NY);       // suelo sólido (0 o cara superior de la moneda)
  readonly h = new Float32Array(NX * NY);       // altura total s + b, siempre al día: ahorra la mitad de las lecturas
  readonly tone = new Float32Array(NX * NY);    // 0 = superficie seca, 1 = arena profunda y húmeda
  readonly churn = new Float32Array(NX * NY);   // "edad" del grano visible: avanza con la masa que se mueve
  private readonly z0 = new Float32Array(NX * NY); // superficie original, para saber qué estrato aflora
  private readonly mob = new Uint8Array(NX * NY);
  private readonly act = new Uint8Array(BX * BY);
  private readonly act2 = new Uint8Array(BX * BY);
  private flip = 0;
  private rng: Rng;
  /** Pasadas de asentamiento por paso: menos = la arena tarda un poco más en quedarse quieta, pero llega al mismo talud. */ passes = 3; private odd = false;
  coin: CoinBody | null = null; /** cuánto profundiza cada pasada: con objetos grandes se excava a mano llena */ bite = 1;
  pebbles: Pebble[] = [];
  /** masa (mm³) desprendida por gravedad y por la herramienta en el último paso: alimentan sonido y partículas */
  slideRate = 0; pushRate = 0;
  grains: Grain[] = [];
  version = 0; /** zona tocada desde la última consulta (celdas) */ private dx0 = 0; private dy0 = 0; private dx1 = NX - 1; private dy1 = NY - 1;
  private tz = NaN; private lx = 0; private ly = 0; private dirx = 0; private diry = -1; private down = false;

  constructor(public readonly seed: number) {
    this.rng = mulberry(seed ^ 0x5a17);
    const ox = (seed % 997) * 0.37, oy = (seed % 613) * 0.53, ang = (seed % 360) * Math.PI / 180;
    const ca = Math.cos(ang), sa = Math.sin(ang);
    for (let y = 0; y < NY; y++) for (let x = 0; x < NX; x++) {
      const i = y * NX + x, mx = x * CELL, my = y * CELL;
      const w = fbm(mx * 0.018 + ox, my * 0.018 + oy, 3, seed) * 9;                    // dunas suaves
      const u = (mx * ca + my * sa) * 0.21 + fbm(mx * 0.03 + oy, my * 0.03 + ox, 2, seed + 5) * 9;
      const rip = (Math.sin(u) * 0.5 + 0.5) ** 1.5 * 1.5;                               // ondulación eólica
      const pit = Math.max(0, noise2(mx * 0.11 + oy, my * 0.11, seed + 9) - 0.78) * -9;  // pequeñas huellas
      this.s[i] = DEPTH - 5 + w + rip + pit + (noise2(mx * 0.7, my * 0.7, seed + 3) - 0.5) * 0.35;
      this.churn[i] = noise2(mx * 0.035 + ox, my * 0.035 + oy, seed + 21) * 4;
      this.tone[i] = fbm(mx * 0.05, my * 0.05, 2, seed + 31) * 0.14;
    }
    this.z0.set(this.s); this.h.set(this.s);
    this.act.fill(1);
    for (let k = 0; k < 24; k++) this.relax();
    this.z0.set(this.s); this.grains.length = 0; this.slideRate = 0;
    const n = 12 + Math.floor(this.rng() * 7);
    for (let k = 0; k < n; k++) {
      const r = 1.1 + this.rng() ** 2.4 * 3.2, x = 6 + this.rng() * (NX * CELL - 12), y = 6 + this.rng() * (NY * CELL - 12);
      this.pebbles.push({ x, y, r, z: 0, rot: this.rng() * 6.28, kind: Math.floor(this.rng() * 4), vx: 0, vy: 0 });
    }
    for (const p of this.pebbles) p.z = this.height(p.x, p.y) - p.r * 0.25;
  }

  /** Entierra una moneda: sustituye arena por metal (la masa de arena desplazada sube a la superficie local). */
  bury(c: CoinBody): void {
    this.coin = c; const l: number[] = [];
    this.eachCoinCell(c, (i, top) => { l.push(i); const h = this.s[i]!; this.b[i] = top; this.s[i] = Math.max(0, h - top); this.h[i] = this.s[i]! + top; }); this.under = Int32Array.from(l); this.mark();
    this.pebbles = this.pebbles.filter(p => Math.hypot(p.x - c.x, p.y - c.y) > p.r + 2);
  }
  /** Entierra un objeto cualquiera por su relieve visto desde arriba. `top` y `bot`: cara superior e inferior por celda (NaN = ahí no hay objeto). */
  buryMap(top: Float32Array, bot: Float32Array): void {
    let hi = -1e9; const all: number[] = [], near = new Int32Array(NX * NY).fill(-1), q: number[] = []; for (let i = 0; i < top.length; i++) { const x = i % NX, y = (i / NX) | 0, t = top[i]!; if (t > .2 && x > 1 && y > 1 && x < NX - 2 && y < NY - 2) { all.push(i); if (t > hi) hi = t; } else { near[i] = i; } }
    for (const i of all) for (const d of [1, -1, NX, -NX]) if (near[i + d] === i + d) { q.push(i + d); }
    // Cada celda del objeto recuerda la arena libre más cercana: al quedar a la vista, la malla de arena se hunde hasta ahí y no trepa por los costados
    for (let k = 0; k < q.length; k++) { const j = q[k]!; for (const d of [1, -1, NX, -NX]) { const n = j + d; if (n >= 0 && n < near.length && near[n] === -1) { near[n] = near[j]!; q.push(n); } } }
    for (const i of all) { const t = top[i]!, h = this.s[i]!; this.b[i] = t; this.s[i] = Math.max(0, h - t); this.h[i] = this.s[i]! + t; } this.near = near; this.bot = bot; this.solid = true;
    this.under = Int32Array.from(all.filter(i => top[i]! > hi - 22)); this.pebbles = this.pebbles.filter(p => { const i = Math.min(NX * NY - 1, ((p.y / CELL) | 0) * NX + ((p.x / CELL) | 0)); return near[i] === i; }); this.mark();
  }
  private near: Int32Array | null = null; private bot: Float32Array | null = null; private solid = false; get buried() { return this.solid || !!this.coin; }
  private raise(): void { const { near, bot } = this; if (!near || !bot) return; for (let i = 0; i < near.length; i++) if (near[i] !== i) { this.b[i] = Math.max(0, Math.min(this.b[i]!, bot[i]!)); this.h[i] = this.s[i]! + this.b[i]!; this.churn[i]! += 1; this.wakeCell(i); } this.near = this.bot = this.under = null; this.solid = false; this.mark(); this.version++; }
  /** Retira la moneda: queda un hueco que la arena de alrededor rellena sola. */
  unbury(): void {
    if (this.solid) return this.raise(); if (!this.coin) return;
    this.eachCoinCell(this.coin, i => { this.b[i] = 0; this.churn[i]! += 1; this.wakeCell(i); });
    // bajo la moneda había arena compactada: se restituye como suelo firme y deja solo el espesor de la moneda vacío
    this.eachCoinCell(this.coin, (i, top) => { this.b[i] = Math.max(0, top - this.coin!.t); this.h[i] = this.s[i]! + this.b[i]!; });
    this.coin = null; this.under = null; this.mark(); this.version++;
  }
  private eachCoinCell(c: CoinBody, f: (i: number, top: number) => void) {
    const x0 = Math.max(1, Math.floor((c.x - c.r) / CELL)), x1 = Math.min(NX - 2, Math.ceil((c.x + c.r) / CELL));
    const y0 = Math.max(1, Math.floor((c.y - c.r) / CELL)), y1 = Math.min(NY - 2, Math.ceil((c.y + c.r) / CELL));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const dx = x * CELL - c.x, dy = y * CELL - c.y;
      const d2 = dx * dx + dy * dy; if (d2 > c.r * c.r || (c.hole && d2 < c.hole * c.hole)) continue;
      if (c.con) { const n = c.con.length; let a = (Math.atan2(dy, dx) - (c.spin ?? 0)) / 6.283185; a -= Math.floor(a); const q = c.r * c.con[Math.min(n - 1, Math.floor(a * n))]!; if (d2 > q * q) continue; }
      f(y * NX + x, c.z + dx * c.nx + dy * c.ny);
    }
  }
  /** Fracción de la cara de la moneda sin arena encima. */
  exposure(film = 0.35): number {
    const u = this.under; if (!this.buried || !u || !u.length) return 0; let e = 0; for (let k = 0; k < u.length; k++) if (this.s[u[k]!]! < film) e++; return e / u.length;
  }
  private under: Int32Array | null = null;
  private mark(x0 = 0, y0 = 0, x1 = NX - 1, y1 = NY - 1) { if (x0 < this.dx0) this.dx0 = Math.max(0, x0); if (y0 < this.dy0) this.dy0 = Math.max(0, y0); if (x1 > this.dx1) this.dx1 = Math.min(NX - 1, x1); if (y1 > this.dy1) this.dy1 = Math.min(NY - 1, y1); }
  /** Rectángulo cambiado desde la última llamada [x0, y0, x1, y1] (incluidos), o null. Permite rehacer solo ese trozo de las texturas. */
  takeDirty(): [number, number, number, number] | null { const g = this.near ? 3 : 0, r: [number, number, number, number] = [Math.max(0, this.dx0 - g), Math.max(0, this.dy0 - g), Math.min(NX - 1, this.dx1 + g), Math.min(NY - 1, this.dy1 + g)]; this.dx0 = NX; this.dy0 = NY; this.dx1 = this.dy1 = -1; return r[2] - r[0] < 0 || r[0] >= NX - 1 && r[2] <= g ? null : r; }
  /** ¿Queda arena resbalando o por asentarse? */ get settling() { for (let k = 0; k < this.act.length; k++) if (this.act[k]) return true; return false; }
  height(mx: number, my: number): number {
    const x = Math.min(NX - 1.001, Math.max(0, mx / CELL)), y = Math.min(NY - 1.001, Math.max(0, my / CELL));
    const xi = x | 0, yi = y | 0, fx = x - xi, fy = y - yi, i = yi * NX + xi, h = this.h;
    return (h[i]! * (1 - fx) + h[i + 1]! * fx) * (1 - fy) + (h[i + NX]! * (1 - fx) + h[i + NX + 1]! * fx) * fy;
  }
  /**
   * Vuelca a una textura (alturas respecto a DEPTH): altura de la ARENA (bajo el metal descubierto se hunde para que la malla
   * no forme una falda pegada al canto), altura real, tono y desgaste.
   */
  fillTexture(o: Float32Array, r: readonly [number, number, number, number] = [0, 0, NX - 1, NY - 1]): void {
    const { s, b, h, tone, churn, near } = this, coin = !!this.coin; for (let y = r[1]; y <= r[3]; y++) for (let i = y * NX + r[0], e = y * NX + r[2], k = i * 4; i <= e; i++, k += 4) { const v = h[i]! - DEPTH; o[k + 1] = v; o[k] = b[i]! > 0 && s[i]! < 0.3 ? near ? Math.min(h[near[i]!]!, b[i]! - 1.2) - DEPTH : coin ? b[i]! - 1.6 - DEPTH : v : v; o[k + 2] = tone[i]!; o[k + 3] = churn[i]!; }
  }
  /** ¿Hay objeto debajo de aquí? */ on(mx: number, my: number, margin = 0): boolean { const n = this.near; if (!n) return false; for (const [a, b] of [[0, 0], [margin, 0], [-margin, 0], [0, margin], [0, -margin]] as const) { const x = Math.round((mx + a) / CELL), y = Math.round((my + b) / CELL); if (x > 0 && y > 0 && x < NX && y < NY && n[y * NX + x] !== y * NX + x) return true; } return false; }
  /** ¿Y ya está a la vista? */ bare(mx: number, my: number): boolean { const x = Math.min(NX - 1, Math.max(0, Math.round(mx / CELL))), y = Math.min(NY - 1, Math.max(0, Math.round(my / CELL))), i = y * NX + x; return !!this.near && this.near[i] !== i && this.s[i]! < 1.1; }
  mass(): number { let m = 0; const s = this.s; for (let i = 0; i < s.length; i++) m += s[i]!; return m * CELL * CELL; }

  private wake(x: number, y: number) {
    const bx = Math.floor(x / BLK), by = Math.floor(y / BLK);
    for (let j = by - 1; j <= by + 1; j++) for (let i = bx - 1; i <= bx + 1; i++) if (i >= 0 && j >= 0 && i < BX && j < BY) this.act[j * BX + i] = 3;
  }
  private wakeCell(i: number) { this.wake(i % NX, (i / NX) | 0); }

  // ------------------------------------------------------------------ herramienta
  touchStart(mx: number, my: number): void { this.down = true; this.lx = mx; this.ly = my; this.tz = NaN; }
  touchEnd(): void { this.down = false; this.tz = NaN; }
  /**
   * Arrastra el dedo hasta (mx,my). El recorrido se subdivide por DISTANCIA, no por fotogramas, así que un gesto
   * rápido deja un surco continuo igual que uno lento.
   * @param radius radio del contacto (mm) @param pressure 0..1.5 @param dt tiempo desde la muestra anterior
   */
  touchMove(mx: number, my: number, radius: number, pressure: number, dt: number): Stroke {
    if (!this.down) this.touchStart(mx, my);
    const dx = mx - this.lx, dy = my - this.ly, dist = Math.hypot(dx, dy);
    if (dist < 0.05) return { x: mx, y: my, vx: 0, vy: 0, speed: 0, moved: 0 };
    const speed = dist / Math.max(dt, 1 / 240), sp = Math.min(1, speed / 450);
    const n = Math.max(1, Math.ceil(dist / (radius * 0.28))), ds = dist / n;
    let moved = 0;
    for (let k = 1; k <= n; k++) {
      // la dirección gira con suavidad para que los cambios bruscos no dejen aristas
      const ux = dx / dist, uy = dy / dist, a = Math.min(1, ds / (radius * 0.35));
      this.dirx += (ux - this.dirx) * a; this.diry += (uy - this.diry) * a;
      let l = Math.hypot(this.dirx, this.diry); if (l < 1e-3) { this.dirx = ux; this.diry = uy; l = 1; }
      this.dirx /= l; this.diry /= l;
      moved += this.carve(this.lx + dx * k / n, this.ly + dy * k / n, this.dirx, this.diry, ds, radius, pressure, sp);
    }
    this.lx = mx; this.ly = my; this.pushRate += moved; this.version++;
    this.pushPebbles(mx, my, dx / dist, dy / dist, dist, radius);
    return { x: mx, y: my, vx: dx / Math.max(dt, 1 / 240), vy: dy / Math.max(dt, 1 / 240), speed, moved };
  }

  private carve(px: number, py: number, dx: number, dy: number, ds: number, R: number, pressure: number, sp: number): number {
    const { s, b, h, tone, churn, z0, rng } = this; let mx0 = NX, my0 = NY, mx1 = 0, my1 = 0;
    const dig = 6 * pressure * (1 - 0.3 * sp) * this.bite;
    // El dedo flota a `dig` mm bajo la superficie que tiene DELANTE; así cada pasada profundiza un poco más.
    const ahead = Math.min(this.height(px + dx * R * 1.35, py + dy * R * 1.35), this.height(px + dx * R * 2.1, py + dy * R * 2.1));
    const target = Math.max(0.8, ahead - dig);
    if (Number.isNaN(this.tz)) this.tz = this.height(px, py) - dig * 0.25;
    const lim = ds * 0.85; this.tz += Math.max(-lim, Math.min(lim, target - this.tz));
    const tz = this.tz, r = R / CELL, cx = px / CELL, cy = py / CELL, nx = -dy, ny = dx;
    const x0 = Math.max(2, Math.floor(cx - r)), x1 = Math.min(NX - 3, Math.ceil(cx + r)), y0 = Math.max(2, Math.floor(cy - r)), y1 = Math.min(NY - 3, Math.ceil(cy + r));
    let total = 0;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const ex = x - cx, ey = y - cy, q = (ex * ex + ey * ey) / (r * r); if (q >= 1) continue;
      const i = y * NX + x, si = s[i]!; if (si <= 0) continue;
      const bot = tz + q * q * R * 0.42 + q * R * 0.16;           // yema del dedo: fondo plano, borde curvo
      let e = h[i]! - bot; if (e <= 0) continue;
      e = Math.min(e, si); if (e < si * 0.999) e *= 0.8; else if (si < 1.2) e *= 0.62;  // sobre la moneda queda una película de granos
      // Desalojo: hacia delante en el eje, cada vez más lateral hacia los bordes de la huella
      const lat = (ex * nx + ey * ny) / r;
      const th = Math.max(-1.45, Math.min(1.45, lat * 1.75 + (rng() - 0.5) * 0.9)), ct = Math.cos(th), st = Math.sin(th);
      const vx = dx * ct + nx * st, vy = dy * ct + ny * st, along = ex * vx + ey * vy;
      const exit = -along + Math.sqrt(Math.max(0, along * along + r * r * (1 - q)));    // distancia hasta salir de la huella
      // En un hoyo profundo la arena se saca más lejos: la yema la levanta por encima del borde
      const deep = Math.max(0, z0[i]! - bot - 2) / CELL, side = Math.min(1, Math.abs(st) * 1.35);
      const reach = exit + r * (0.05 + rng() * (0.22 + sp * 0.9)) + deep * side * (0.55 + 0.9 * rng());
      let tx = x + vx * reach, ty = y + vy * reach;
      tx = Math.min(NX - 3.01, Math.max(2, tx)); ty = Math.min(NY - 3.01, Math.max(2, ty));
      const xi = tx | 0, yi = ty | 0, fx = tx - xi, fy = ty - yi, j = yi * NX + xi;
      s[i] = si - e; h[i] = s[i]! + b[i]!; total += e; if (xi < mx0) mx0 = xi; if (xi > mx1) mx1 = xi; if (yi < my0) my0 = yi; if (yi > my1) my1 = yi;
      const src = tone[i]!, dep = Math.min(1, Math.max(0, (z0[i]! - h[i]! - 1.5) / 13));
      tone[i] = src + (Math.max(src, dep) - src) * (1 - Math.exp(-e / 1.1)); churn[i]! += e * 0.42;
      this.drop(j, e * (1 - fx) * (1 - fy), src); this.drop(j + 1, e * fx * (1 - fy), src); this.drop(j + NX, e * (1 - fx) * fy, src); this.drop(j + NX + 1, e * fx * fy, src);
      if (this.grains.length < 260 && rng() < e * (0.012 + sp * 0.05)) {
        const v = 25 + sp * 190 * (0.4 + rng());
        this.grains.push({ x: tx * CELL, y: ty * CELL, vx: vx * v + (rng() - 0.5) * 30, vy: vy * v + (rng() - 0.5) * 30, e: 0.25 + sp });
      }
    }
    // La yema alisa lo que pisa y asienta lo que acaba de soltar: sin esto la arena queda con textura de estropajo
    if (mx1 >= mx0) { const ax = Math.max(2, Math.min(x0, mx0)), bx = Math.min(NX - 4, Math.max(x1, mx1 + 1)), ay = Math.max(2, Math.min(y0, my0)), by = Math.min(NY - 4, Math.max(y1, my1 + 1)), r2 = (r * 1.75) ** 2, k = 0.085 * Math.min(1, ds / 2.2); for (let y = ay; y <= by; y++) for (let x = ax, i = y * NX + x; x <= bx; x++, i++) { if ((x - cx) ** 2 + (y - cy) ** 2 > r2) continue; for (let q = 1; q <= NX; q += NX - 1) { const j = i + q, d = (h[i]! - h[j]!) * k; if (d > 0 ? s[i]! > d + 0.5 : s[j]! > 0.5 - d) { s[i] = s[i]! - d; s[j] = s[j]! + d; h[i] = s[i]! + b[i]!; h[j] = s[j]! + b[j]!; } } } }
    this.mark(x0, y0, x1, y1); if (mx1 >= mx0) this.mark(mx0, my0, mx1 + 1, my1 + 1);
    { const bx0 = Math.max(0, (Math.min(x0, mx0) - 2) >> 3), by0 = Math.max(0, (Math.min(y0, my0) - 2) >> 3), bx1 = Math.min(BX - 1, (Math.max(x1, mx1) + 3) >> 3), by1 = Math.min(BY - 1, (Math.max(y1, my1) + 3) >> 3); for (let j = by0; j <= by1; j++) for (let i = bx0; i <= bx1; i++) this.act[j * BX + i] = 1; }
    return total * CELL * CELL;
  }
  private drop(j: number, m: number, src: number) {
    if (m <= 0) return; this.s[j]! += m; this.h[j] = this.s[j]! + this.b[j]!; this.tone[j]! += (src - this.tone[j]!) * (m / (m + 0.9)); this.churn[j]! += m * 0.42; this.mob[j] = 4;
  }

  // ------------------------------------------------------------------ gravedad
  /** Avanza un paso fijo (la arena húmeda del fondo sostiene taludes más verticales que la seca). Devuelve si algo cambió. */
  step(): boolean {
    this.slideRate = 0; let a = 0; for (let k = this.passes + ((this.odd = !this.odd) && this.passes % 1 ? .5 : 0); k >= 1; k--) a += this.relax(); this.slideRate = a * CELL * CELL;
    this.stepPebbles();
    if (a > 1e-4) this.version++;
    return a > 1e-4;
  }
  private relax(): number {
    const { s, b, h, mob, act, act2, tone, churn } = this, ex = EXC; act2.fill(0); let total = 0; this.flip ^= 1; const f = this.flip;
    for (let bj = 0; bj < BY; bj++) for (let bi0 = 0; bi0 < BX; bi0++) {
      const bi = f ? BX - 1 - bi0 : bi0, bj2 = f ? BY - 1 - bj : bj, k = bj2 * BX + bi; if (!act[k]) continue;
      let blockMoved = 0, lx0 = BLK, lx1 = -1, ly0 = BLK, ly1 = -1;
      const xa = bi === 0 ? 1 : bi * BLK, xb = bi === BX - 1 ? NX - 2 : bi * BLK + BLK - 1, ya = bj2 === 0 ? 1 : bj2 * BLK, yb = bj2 === BY - 1 ? NY - 2 : bj2 * BLK + BLK - 1, st = f ? -1 : 1;
      for (let y = f ? yb : ya; y >= ya && y <= yb; y += st) for (let x = f ? xb : xa, i = y * NX + x; x >= xa && x <= xb; x += st, i += st) {
        const si = s[i]!; if (si <= 1e-4) { mob[i] = 0; continue; }
        const hi = h[i]!, m0 = mob[i]!; let tan = m0 ? FLOW : STAT; if (m0) mob[i] = m0 - 1;
        // Casi todas las celdas están en reposo: se descartan con la pendiente mínima antes de mirar la humedad y las diagonales
        const e0 = h[i - 1]!, e1 = h[i + 1]!, e2 = h[i - NX]!, e3 = h[i + NX]!, l0 = hi - tan, l1 = hi - tan * 1.4142; if (e0 >= l0 && e1 >= l0 && e2 >= l0 && e3 >= l0 && h[i - NX - 1]! >= l1 && h[i - NX + 1]! >= l1 && h[i + NX - 1]! >= l1 && h[i + NX + 1]! >= l1) continue;
        tan *= 1 + 0.6 * tone[i]!; const lim = hi - tan, lim2 = hi - tan * 1.4142;
        if (e0 >= lim && e1 >= lim && e2 >= lim && e3 >= lim && h[i - NX - 1]! >= lim2 && h[i - NX + 1]! >= lim2 && h[i + NX - 1]! >= lim2 && h[i + NX + 1]! >= lim2) continue;
        let best = 0, sum = 0; const edge = x < 2 || y < 2 || x > NX - 3 || y > NY - 3;
        for (let n = 0; n < 8; n++) {
          if (edge) { const xn = x + OX[n]!, yn = y + OY[n]!; if (xn < 1 || yn < 1 || xn > NX - 2 || yn > NY - 2) { ex[n] = 0; continue; } }
          const d = (n < 4 ? lim : lim2) - h[i + OD[n]!]!; if (d > 0) { ex[n] = d; sum += d; if (d > best) best = d; } else ex[n] = 0;
        }
        if (best <= 0.015) continue;
        const mv = Math.min(si, best * 0.36); s[i] = si - mv; h[i] = s[i]! + b[i]!; churn[i]! += mv * 0.3; mob[i] = 5; total += mv; blockMoved += mv; { const lx = x - bi * BLK, ly = y - bj2 * BLK; if (lx < lx0) lx0 = lx; if (lx > lx1) lx1 = lx; if (ly < ly0) ly0 = ly; if (ly > ly1) ly1 = ly; }
        const src = tone[i]!;
        for (let n = 0; n < 8; n++) if (ex[n]! > 0) { const j = i + OD[n]!, m = mv * ex[n]! / sum; s[j]! += m; h[j] = s[j]! + b[j]!; tone[j]! += (src - tone[j]!) * (m / (m + 0.9)); churn[j]! += m * 0.3; mob[j] = 5; }
        if (mv > 0.03 && this.grains.length < 260 && this.rng() < mv * 0.1) {
          let n = 0; for (let q = 1; q < 8; q++) if (ex[q]! > ex[n]!) n = q;
          const v = 18 + this.rng() * 32; this.grains.push({ x: x * CELL, y: y * CELL, vx: OX[n]! * v, vy: OY[n]! * v, e: 0.08 });
        }
      }
      if (blockMoved > 0) this.mark(bi * BLK - 1, bj2 * BLK - 1, bi * BLK + BLK, bj2 * BLK + BLK);
      // Sigue despierto el bloque que se mueve, y solo aquellos vecinos a cuya frontera ha llegado el movimiento
      if (blockMoved > QUIET) { const i0 = lx0 < 2 && bi > 0 ? bi - 1 : bi, i1 = lx1 > BLK - 3 && bi < BX - 1 ? bi + 1 : bi, j0 = ly0 < 2 && bj2 > 0 ? bj2 - 1 : bj2, j1 = ly1 > BLK - 3 && bj2 < BY - 1 ? bj2 + 1 : bj2; for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) act2[j * BX + i] = 1; }
    }
    act.set(act2);
    return total;
  }

  // ------------------------------------------------------------------ guijarros
  private pushPebbles(mx: number, my: number, ux: number, uy: number, dist: number, R: number) {
    for (const p of this.pebbles) {
      // distancia al segmento recorrido, para no saltarse guijarros en gestos rápidos
      const ax = mx - ux * dist, ay = my - uy * dist, t = Math.max(0, Math.min(dist, (p.x - ax) * ux + (p.y - ay) * uy));
      const qx = ax + ux * t, qy = ay + uy * t, dx = p.x - qx, dy = p.y - qy, d = Math.hypot(dx, dy), lim = R * 0.85 + p.r;
      if (d < lim && p.z + p.r > this.tz) {
        const l = d || 1, k = lim - d; p.x += (d ? dx / l : -uy) * k + ux * Math.min(dist - t, 4) * 0.8; p.y += (d ? dy / l : ux) * k + uy * Math.min(dist - t, 4) * 0.8; p.rot += k * 0.35; this.clampP(p);
      }
    }
  }
  private stepPebbles() {
    for (const p of this.pebbles) {
      const e = p.r + 1, gx = (this.height(p.x + e, p.y) - this.height(p.x - e, p.y)) / (2 * e), gy = (this.height(p.x, p.y + e) - this.height(p.x, p.y - e)) / (2 * e), g = Math.hypot(gx, gy);
      if (g > 0.5) { p.vx -= gx * 3.2; p.vy -= gy * 3.2; }
      p.vx *= 0.86; p.vy *= 0.86; const v = Math.hypot(p.vx, p.vy);
      if (v > 0.4) { p.x += p.vx * STEP; p.y += p.vy * STEP; p.rot += v * STEP / p.r; this.clampP(p); }
      const zt = this.height(p.x, p.y) - p.r * 0.2; p.z += (zt - p.z) * 0.35;
    }
  }
  private clampP(p: Pebble) { p.x = Math.min(NX * CELL - 5, Math.max(5, p.x)); p.y = Math.min(NY * CELL - 5, Math.max(5, p.y)); }

  // ------------------------------------------------------------------ guardado (≈130 kB por excavación pendiente)
  serialize(): { s: string; t: string } {
    const q = new Uint16Array(NX * NY), t = new Uint8Array(NX * NY);
    for (let i = 0; i < q.length; i++) { q[i] = Math.round(this.s[i]! * 1000); t[i] = Math.round(this.tone[i]! * 255); }
    return { s: b64(new Uint8Array(q.buffer)), t: b64(t) };
  }
  restore(d: { s: string; t: string }): void {
    const q = new Uint16Array(unb64(d.s).buffer), t = unb64(d.t); if (q.length !== NX * NY) return;
    for (let i = 0; i < q.length; i++) { this.s[i] = q[i]! / 1000; this.tone[i] = t[i]! / 255; this.h[i] = this.s[i]! + this.b[i]!; } this.mark(); this.version++;
    for (const p of this.pebbles) p.z = this.height(p.x, p.y) - p.r * 0.2;
  }
}
const EXC = new Float32Array(8), OX = Int8Array.of(1, -1, 0, 0, 1, -1, 1, -1), OY = Int8Array.of(0, 0, 1, -1, 1, -1, -1, 1), OD = Int32Array.from(OX, (x, n) => x + OY[n]! * NX);
export function b64(u: Uint8Array): string { let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); }
export function unb64(s: string): Uint8Array { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }

/**
 * Gobierno del rendimiento. Sin gráficos: recibe intervalos reales entre fotogramas y decide nivel, resolución y objetivo de FPS.
 *  - Objetivo 60; si el móvil no llega ni al mínimo, 30 estables (mejor que 41 a tirones).
 *  - Baja en cuanto se nota (medio segundo) y sube con cautela: una subida que falla tarda cada vez más en volver a intentarse.
 */
export type Tier = 0 | 1 | 2;                    // baja, media, alta
export const TIER_NAME = ['baja', 'media', 'alta'] as const;
export interface Profile { /** tope de densidad de píxeles */ dpr: number; /** resolución mínima antes de bajar de nivel */ floor: number; /** proporción de partículas */ particles: number; }
export const PROFILE: readonly [Profile, Profile, Profile] = [{ dpr: 1.15, floor: .55, particles: .35 }, { dpr: 1.6, floor: .7, particles: .65 }, { dpr: 2.2, floor: .72, particles: 1 }];
export interface Device { memory?: number; cores?: number; gpu?: string; touch: boolean; dpr: number; }
/** Punto de partida prudente según lo que el navegador deja saber; a partir de ahí mandan las medidas. */
export function guessTier(d: Device): Tier {
  const g = (d.gpu ?? '').toLowerCase(); if (/swiftshader|llvmpipe|software|basic render/.test(g)) return 0;
  if (/adreno.*\b[2-5]\d\d\b|adreno.*\b6[01]\d\b|mali-(4|t|g3|g5[127])|powervr|videocore|sgx|vivante|tegra/.test(g)) return 0;
  if (d.touch && ((d.memory ?? 8) <= 3 || (d.cores ?? 8) <= 4) && !/apple/.test(g)) return 0;
  if (/adreno.*\b(7[3-9]\d|8\d\d)\b|mali-g(7[178]|[6-9]1\d|1\d\d)|immortalis|xclipse/.test(g)) return 2;
  return d.touch ? 1 : 2;
}
export class Pacer {
  scale = 1; goal: 60 | 30 = 60; tier: Tier; fps = 60; refresh = 60; /** el jugador ha elegido un nivel fijo: la resolución se sigue adaptando, el nivel no */ fixed = false;
  private n = 0; private t = 0; private long = 0; private ok = 0; private bad = 0; private floorT = 0; private wait = 4; private upAt = -1e9; private clock = 0; private iv: number[] = []; private skip = 0; private since = 0;
  constructor(tier: Tier = 1) { this.tier = tier; }
  get particles() { return PROFILE[this.tier].particles * (this.goal === 30 ? .7 : 1); }
  setTier(t: Tier, fixed: boolean) { if (t === this.tier && fixed === this.fixed) return; this.tier = t; this.fixed = fixed; this.memo.clear(); this.scale = 1; this.goal = 60; this.calm(); this.wait = 4; }
  private memo = new Map<unknown, { tier: Tier; scale: number; goal: 60 | 30; wait: number }>(); private key: unknown = null;
  /** ¿Va justa alguna otra vista en este nivel? Entonces no se sube: al volver a ella habría que rehacerlo todo y bajar otra vez. */
  private get strained() { for (const [k, m] of this.memo) if (k !== this.key && m.tier === this.tier && (m.goal === 30 || m.scale < .95)) return true; return false; }
  /** Cada vista pesa distinto y recuerda su propio equilibrio: que el mapa necesite 30 no condena al detector, que puede ir a 60. */
  enter(k: unknown) {
    if (this.key !== null) this.memo.set(this.key, { tier: this.tier, scale: this.scale, goal: this.goal, wait: this.wait }); this.key = k; const m = this.memo.get(k); this.calm(); this.upAt = -1e9;
    if (m && m.tier === this.tier) { this.scale = m.scale; this.goal = m.goal; this.wait = m.wait; } else { this.goal = 60; this.scale = Math.max(this.scale, .85); this.wait = 4; }
  }
  /** Olvida las medidas en curso: al cambiar de vista o volver de segundo plano no significan nada. */
  calm() { this.n = this.t = this.long = this.ok = this.bad = this.floorT = 0; }
  /** ¿Toca dibujar en este pulso de pantalla? En pantallas de 120 Hz se dibuja uno de cada dos: la mitad de batería. */
  due(ms: number): boolean {
    this.since += ms; if (this.iv.length < 90) { this.iv.push(ms); if (this.iv.length % 30 === 0) { const s = [...this.iv].sort((a, b) => a - b), hz = 1000 / s[Math.floor(s.length * .25)]!; this.refresh = [60, 90, 120, 144].reduce((a, b) => Math.abs(b - hz) < Math.abs(a - hz) ? b : a); } }
    const div = this.goal === 30 ? Math.max(1, Math.round(this.refresh / 30)) : Math.max(1, Math.floor(this.refresh / 60 + .1)); if (++this.skip < div && this.since < 1000 / this.goal * .96) return false; this.skip = 0; this.since = 0; return true;
  }
  /** Anota un fotograma dibujado (s desde el anterior dibujado a ritmo pleno). Devuelve true si hay que rehacer el tamaño o el nivel. */
  frame(dt: number): boolean {
    if (dt > .5) { this.calm(); return false; } this.n++; this.t += dt; this.clock += dt; if (dt > 1.6 / this.goal) this.long++; if (this.t < .5 || this.n < 4) return false;
    const fps = this.n / this.t, rough = this.long / this.n; this.fps = fps; this.n = this.t = this.long = 0; const lowBar = this.goal === 60 ? 50 : 26.5, P = PROFILE[this.tier];
    if (fps < lowBar || rough > .22) {
      this.ok = 0; if (++this.bad < (fps < lowBar * .7 ? 1 : 2)) return false; this.bad = 0; if (this.clock - this.upAt < 6) this.wait = Math.min(120, this.wait * 2.5); this.upAt = -1e9;
      // En «baja» no se pixela para llegar a 60: antes se pasa a 30 estables con buena imagen, y solo si ni así llega se recorta más
      const floor = this.tier === 0 ? (this.goal === 60 ? .76 : PROFILE[0].floor) : this.fixed ? PROFILE[0].floor : P.floor; if (this.scale > floor + .01) { this.scale = Math.max(floor, this.scale * Math.max(.72, Math.min(.92, Math.sqrt(fps / this.goal)))); return true; }
      if (this.tier > 0 && !this.fixed) { this.tier = (this.tier - 1) as Tier; this.scale = Math.min(1, P.dpr * this.scale / PROFILE[this.tier].dpr); return true; }
      if (this.goal === 60 && fps < 46 && ++this.floorT >= 2) { this.goal = 30; this.scale = Math.min(1, Math.max(.76, this.scale * Math.sqrt(fps / 33))); this.floorT = 0; this.wait = Math.max(this.wait, 20); return true; } return false;
    }
    this.bad = 0; this.floorT = 0; if (fps < (this.goal === 60 ? 56 : 29)) { this.ok = 0; return false; } this.ok += .5; if (this.ok < this.wait) return false; this.ok = 0; this.upAt = this.clock;
    if (this.scale < 1) { this.scale = Math.min(1, this.scale * 1.12); return true; }
    if (this.goal === 30) { if (this.wait < 60) { this.wait = 60; return false; } this.goal = 60; return true; }
    if (this.tier < 2 && !this.fixed && this.wait < 100 && !this.strained) { const p = PROFILE[this.tier].dpr; this.tier = (this.tier + 1) as Tier; this.scale = Math.min(1, Math.max(PROFILE[this.tier].floor, p / PROFILE[this.tier].dpr * 1.02)); this.wait = Math.max(this.wait, 10); return true; } return false;
  }
}

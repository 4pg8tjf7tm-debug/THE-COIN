import { describe, it, expect } from 'vitest';
import { Euler, Matrix4, Quaternion } from 'three';
import { GroundMap, LAGS, LensCal, type Mask, type Shot } from '../src/ar/ground';
import { PlanarVO } from '../src/core/flow';
import { mulberry, noise2 } from '../src/core/rng';
import { feedDepth } from '../src/ar/xr';
const R9 = (q: Quaternion) => { const e = new Matrix4().makeRotationFromQuaternion(q).elements; return [e[0], e[1], e[2], e[4], e[5], e[6], e[8], e[9], e[10]] as number[]; };
const MW = 49, MH = 65, F = { fx: 1.0133, fy: .76 };
type Cls = 0 | 1 | 2 | 3 | 4 | 5 | 6;
/** Escena sintética: qué hay en cada punto del suelo y qué volúmenes lo tapan. */
interface Box { x0: number; x1: number; z0: number; z1: number; h: number; c: Cls; }
function shot(yaw: number, pitch: number, floor: (x: number, z: number) => Cls, boxes: Box[] = [], pos = { x: 0, y: 1.3, z: 0 }, noise = 0, rnd = mulberry(3)): [Mask, Shot] {
  const R = R9(new Quaternion().setFromEuler(new Euler(pitch, yaw, 0, 'YXZ'))), p = new Uint8Array(MW * MH * 7); for (let v = 0; v < MH; v++) for (let u = 0; u < MW; u++) {
    const X = ((u + .5) / MW - .5) / F.fx, Y = -((v + .5) / MH - .5) / F.fy, d = [R[0]! * X + R[3]! * Y - R[6]!, R[1]! * X + R[4]! * Y - R[7]!, R[2]! * X + R[5]! * Y - R[8]!] as const; let t = d[1] < -1e-3 ? -pos.y / d[1] : Infinity, c: Cls = 5; if (t < 200) c = floor(pos.x + d[0] * t, pos.z + d[2] * t); else c = 4;
    for (const b of boxes) { let a = 0, e = Infinity; for (const [o, k, l, h] of [[pos.x, d[0], b.x0, b.x1], [pos.y, d[1], 0, b.h], [pos.z, d[2], b.z0, b.z1]] as const) { const m = (l - o) / k, n = (h - o) / k; a = Math.max(a, Math.min(m, n)); e = Math.min(e, Math.max(m, n)); } if (a < e && a < t) { t = a; c = b.c; } }
    if (noise && rnd() < noise) c = Math.floor(rnd() * 6) as Cls; p[(v * MW + u) * 7 + c] = 230; p[(v * MW + u) * 7 + (c + 1) % 6] = 25;
  } return [{ w: MW, h: MH, p }, { R, ...pos, ...F }];
}
const see = (g: GroundMap, n: number, f: (i: number) => [Mask, Shot]) => { for (let i = 0; i < n; i++) { const [m, c] = f(i); g.observe(m, c); for (let k = 0; k < 4; k++) g.settle(.04); } };
describe('suelo real', () => {
  it('cubre el suelo visto y nada de lo que no se ha visto', () => { const g = new GroundMap(); see(g, 12, () => shot(0, -.8, () => 0)); expect(g.valid(0, -1.2, .2)).toBe(true); expect(g.valid(0, 1.5)).toBe(false); expect(g.refused(0, 1.5)).toBe(false); });
  it('un giro completo cubre los 360° y al volver sigue todo en su sitio', () => { const g = new GroundMap(); see(g, 90, i => shot(i / 60 * Math.PI * 2, -.8, () => 0)); for (let a = 0; a < 12; a++) expect(g.valid(Math.sin(a / 2) * 1.6, Math.cos(a / 2) * 1.6)).toBe(true); });
  it('ni calzada, ni peldaños, ni agua, ni paredes; con margen junto a ellos', () => {
    const g = new GroundMap(), fl = (x: number): Cls => x > .35 ? 1 : x < -.4 ? 2 : 0; see(g, 16, () => shot(0, -.75, x => fl(x), [{ x0: -3, x1: 3, z0: -3.2, z1: -2.6, h: 3, c: 4 }])); expect(g.valid(-.02, -1.3, .13)).toBe(true); expect(g.valid(.6, -1.4)).toBe(false); expect(g.valid(-.6, -1.4)).toBe(false); expect(g.valid(.4, -1.4)).toBe(false); expect(g.valid(0, -2.7)).toBe(false); expect(g.valid(0, -3.4)).toBe(false); expect(g.refused(.6, -1.4)).toBe(true);
    g.road = true; see(g, 16, () => shot(0, -.75, x => fl(x))); expect(g.valid(.6, -1.4)).toBe(true); expect(g.valid(-.6, -1.4)).toBe(false); });   // en zona peatonal, el asfalto también vale
  it('ni sobre el agua ni al otro lado de ella: a lo lejos, solo donde se llega andando', () => {
    const g = new GroundMap(); see(g, 18, () => shot(0, -.7, x => x > 1.1 ? 6 : 0)); expect(g.valid(-.5, -1.8)).toBe(true); for (const x of [1.1, 1.3, 2]) expect(g.valid(x, -2.4), String(x)).toBe(false);
    const canal = (w: Cls) => { const g = new GroundMap(); see(g, 18, () => shot(0, -.42, (_, z) => z < -5 && z > -7.5 ? w : 0)); return g; }; expect(canal(6).valid(0, -2.5)).toBe(true); expect(canal(6).far.valid(0, -6)).toBe(false); expect(canal(6).far.valid(0, -9)).toBe(false); expect(canal(0).far.valid(0, -9)).toBe(true); });
  it('de lejos se exige más seguridad que de cerca', () => { const f = new GroundMap(); see(f, 18, () => { const s = shot(0, -.3, () => 0); for (let i = 0; i < s[0].p.length; i += 7) { s[0].p[i] = 178; s[0].p[i + 1] = 0; s[0].p[i + 5] = 70; } return s; }); expect(f.valid(0, -3)).toBe(true); expect(f.far.valid(0, -14)).toBe(false); });
  it('una persona que pasa no borra el suelo', () => { const g = new GroundMap(); see(g, 14, () => shot(0, -.8, () => 0)); see(g, 10, i => shot(0, -.8, () => 0, [{ x0: -.4 + i * .05, x1: .1 + i * .05, z0: -1.6, z1: -1.3, h: 1.7, c: 3 }])); expect(g.valid(0, -1.45)).toBe(true); expect(g.valid(0, -2.2)).toBe(true); });
  it('visto desde arriba, el pavimento que parece pared cuenta como suelo; de frente, no', () => { const g = new GroundMap(); see(g, 14, () => shot(0, -1.3, () => 4)); expect(g.valid(0, -.4)).toBe(true); const h = new GroundMap(); see(h, 14, () => shot(0, -.45, () => 4)); expect(h.valid(0, -2.8)).toBe(false); });
  it('con un 12 % de píxeles equivocados no parpadea', () => { const g = new GroundMap(), r = mulberry(9); see(g, 20, () => shot(0, -.8, () => 0, [], undefined, .12, r)); let flips = 0, last = g.near.show.map(v => v > .5 ? 1 : 0); const n = last.reduce((a, b) => a + b, 0); see(g, 20, () => shot(0, -.8, () => 0, [], undefined, .12, r)); const now = g.near.show.map(v => v > .5 ? 1 : 0); now.forEach((v, i) => { if (v !== last[i]) flips++; }); console.log('celdas', n, 'cambian', flips); expect(flips / n).toBeLessThan(.06); });
  it('al avanzar conserva lo visto y no arrastra arena', () => { const g = new GroundMap(); see(g, 12, () => shot(0, -.8, () => 0)); for (let i = 0; i < 30; i++) g.centre(0, -i * .1); expect(g.valid(0, -1.4)).toBe(true); g.centre(0, -30); expect(g.valid(0, -30)).toBe(false); g.centre(0, 0); expect(g.valid(0, -1.4)).toBe(false); });
  it('recoloca un objetivo en el sitio válido más próximo', () => { const g = new GroundMap(); see(g, 16, () => shot(0, -.75, x => x > .3 ? 1 : 0)); const p = g.place(.8, -1.4)!; expect(p.x).toBeLessThan(.15); expect(Math.hypot(p.x - .8, p.z + 1.4)).toBeLessThan(1.4); expect(new GroundMap().place(0, -1)).toBeNull(); });
  it('con profundidad: hueco de una celda sí se cruza, un escalón no', () => { const g = new GroundMap(); for (let i = -8; i < 20; i++) for (let j = -3; j <= 3; j++) if (i !== 9) { const x = (j + .5) * .12, z = -(i + .5) * .12; for (let n = 0; n < 14; n++) g.near.lift(x, z, i > 14 ? .16 : 0, .5); g.near.conf[g.near.at(x, z)] = 1; } for (let n = 0; n < 12; n++) g.near.reachable(0, 0, .07); const c = (i: number) => g.near.conf[g.near.at(.06, -(i + .5) * .12)]!; expect(c(12)).toBe(1); expect(c(17)).toBeLessThan(.1); });
  it('escalón medido con profundidad: sin arena', () => { const g = new GroundMap(); see(g, 12, () => shot(0, -.8, () => 0)); for (let k = 0; k < 8; k++) for (let x = -5; x < 5; x++) for (let z = -16; z < -6; z++) { const X = (x + .5) * .12, Z = (z + .5) * .12; g.near.lift(X, Z, z < -12 ? .17 : 0, .5); } for (let k = 0; k < 4; k++) for (let x = -4; x < 4; x++) for (let z = -15; z < -7; z++) g.near.steps((x + .5) * .12, (z + .5) * .12, .07); for (let i = 0; i < 20; i++) g.settle(.05); expect(g.valid(.06, -12 * .12 - .02)).toBe(false); expect(g.valid(.06, -.9)).toBe(true); });
});
describe('suelo medido con profundidad (WebXR)', () => {
  /** Un móvil a 1,35 m que mira 48° hacia abajo y mide con un error proporcional a la distancia. */
  const medir = (alto: (x: number, z: number) => number, err: number, veces = 90) => { const G = new GroundMap(), r = mulberry(5), g = () => Math.sqrt(-2 * Math.log(r() + 1e-9)) * Math.cos(6.2832 * r()), P = .84, c = Math.cos(P), s = Math.sin(P); for (let n = 0; n < veces; n++) { const bias = g() * err * .5, pts: [number, number, number, number][] = []; for (let j = 0; j < 160; j += 1) for (let i = 0; i < 90; i++) { const a = ((i + .5) / 90 - .5) * .78, e = -((j + .5) / 160 - .5) * 1.38, D = [a, e * c - s, -e * s - c]; let t = .3; while (t < 7 && 1.35 + D[1]! * t > alto(D[0]! * t, D[2]! * t)) t += .012; if (t >= 7) continue; if (t < 1.6 && (i + j) & 1) continue; const z = t * (1 + g() * err + bias); pts.push([D[0]! * z, 1.35 + D[1]! * z, D[2]! * z, z]); } feedDepth(G, pts, 0, 0, 0, false); if (n % 4 === 3) G.near.reachable(0, 0, .07); for (let k = 0; k < 2; k++) G.settle(.035); } return G; };
  const hay = (G: GroundMap, x: number, z: number) => G.valid(x, z), P: [number, number][] = [[0, -1], [-.2, -1.4], [.2, -1.8], [0, -2.2]];
  it('un suelo llano se cubre aunque la medida tiemble', () => { for (const e of [0, .008, .015]) { const G = medir(() => 0, e, 60); for (const [x, z] of P) expect(hay(G, x, z), `error ${e} en ${z}`).toBe(true); } });
  it('una rampa suave se cubre', () => { const G = medir((_, z) => Math.max(0, -z - .8) * Math.tan(8 * Math.PI / 180), .006, 60); for (const [x, z] of P) expect(hay(G, x, z), String(z)).toBe(true); });
  it('la acera se separa de lo que hay tras un bordillo', () => { const G = medir((_, z) => z < -1.7 ? -.13 : 0, .006, 60); expect(hay(G, 0, -1.2)).toBe(true); expect(hay(G, 0, -1.72)).toBe(false); expect(hay(G, 0, -2.2)).toBe(false); });
  it('un banco no se cubre ni por encima ni por el borde', () => { const G = medir((x, z) => x > .15 && z < -1.2 && z > -1.8 ? .45 : 0, .008, 60); expect(hay(G, -.3, -1.4)).toBe(true); expect(hay(G, .3, -1.4)).toBe(false); expect(hay(G, .16, -1.3)).toBe(false); });
});
describe('objetivo de la cámara', () => {
  it('aprende la focal y el retraso reales mientras se juega', () => {
    const W = 120, H = 160, long = 213, K = .88, LAG = 88, vo = new PlanarVO(W, H), cal = new LensCal(.76, 60); vo.cal = cal; vo.long = long; vo.lens(.76 * long); const ft = K * long, Q = (t: number) => new Quaternion().setFromEuler(new Euler(-.35 + .3 * Math.sin(t * 1.7), .6 * Math.sin(t * 1.1), .04 * Math.sin(t * 2.2), 'YXZ'));
    for (let i = 0; i < 260; i++) { const g = new Float32Array(W * H);
      const cap = i / 25, now = cap + LAG / 1000, R = R9(Q(cap)); for (let v = 0; v < H; v++) for (let u = 0; u < W; u++) { const x = (u - W / 2) / ft, y = -(v - H / 2) / ft, a = R[0]! * x + R[3]! * y - R[6]!, b = R[1]! * x + R[4]! * y - R[7]!, d = R[2]! * x + R[5]! * y - R[8]!, l = Math.hypot(a, b, d); if (b / l < -.08) { const s = 1.25 / -b; g[v * W + u] = 110 + 70 * (noise2(a * s * 14, d * s * 14, 3) - .5) + 60 * (noise2(a * s * 42, d * s * 42, 9) - .5); } else { const A = Math.atan2(a, -d) * 9, B = b / l * 9; g[v * W + u] = 120 + 130 * (noise2(A * 1.6, B * 1.6, 2) - .5) + 60 * (noise2(A * 5, B * 5, 7) - .5); } }
      const T = new Float32Array(LAGS.length * 4); LAGS.forEach((l, k) => { const q = Q(now - l / 1000); T.set([q.x, q.y, q.z, q.w], k * 4); }); vo.process(g, R9(Q(now - cal.lag / 1000)), cap, T);
    }
    console.log('focal', cal.k.toFixed(3), 'de', K, '· retraso', cal.lag.toFixed(0), 'de', LAG, 'ms · muestras', cal.n); expect(Math.abs(cal.k - K)).toBeLessThan(.03); expect(Math.abs(cal.lag - LAG)).toBeLessThan(12); expect(Math.abs(vo.f - ft) / ft).toBeLessThan(.04);
  });
});

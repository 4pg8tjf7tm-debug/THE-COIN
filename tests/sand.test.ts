import { describe, it, expect } from 'vitest';
import { Sand, NX, NY, CELL, DEPTH } from '../src/core/sand';
const W = NX * CELL, H = NY * CELL;
const mk = (seed = 7) => { const s = new Sand(seed); s.bury({ x: W / 2, y: H / 2, z: DEPTH - 10, r: 12, t: 2, nx: 0.05, ny: -0.03 }); return s; };
function drag(s: Sand, pts: [number, number][], per = 1, dt = 1 / 60) {
  s.touchStart(...pts[0]!); for (let k = 1; k < pts.length; k++) for (let q = 1; q <= per; q++) { const a = pts[k - 1]!, b = pts[k]!; s.touchMove(a[0] + (b[0] - a[0]) * q / per, a[1] + (b[1] - a[1]) * q / per, 9.5, 1, dt); s.step(); } s.touchEnd();
}
const settle = (s: Sand, n = 200) => { for (let i = 0; i < n; i++) if (!s.step()) return i; return n; };
const slopeMax = (s: Sand) => { let m = 0; for (let y = 2; y < NY - 2; y++) for (let x = 2; x < NX - 2; x++) { const i = y * NX + x; if (s.s[i]! < 0.05) continue; m = Math.max(m, (s.s[i]! + s.b[i]! - s.s[i + 1]! - s.b[i + 1]!) / CELL, (s.s[i]! + s.b[i]! - s.s[i + NX]! - s.b[i + NX]!) / CELL); } return m; };
const gestures: Record<string, [number, number][]> = {
  lento: Array.from({ length: 80 }, (_, i) => [30 + i, 120]), rapido: [[25, 60], [115, 200]], diagonal: [[30, 40], [60, 90], [100, 150]],
  circular: Array.from({ length: 60 }, (_, i) => [W / 2 + 28 * Math.cos(i / 6), H / 2 + 28 * Math.sin(i / 6)]),
  zigzag: Array.from({ length: 24 }, (_, i) => [i % 2 ? 100 : 40, 60 + i * 5]), repetido: Array.from({ length: 30 }, (_, i) => [i % 2 ? 105 : 38, H / 2]),
  borde: [[2, 2], [140, 3], [142, 240], [3, 242], [2, 2]],
};
describe('arena', () => {
  for (const [n, g] of Object.entries(gestures)) it(`conserva la masa y se estabiliza: ${n}`, () => {
    const s = mk(), m0 = s.mass(); drag(s, g, n === 'rapido' ? 1 : 2); const st = settle(s, 400);
    expect(Math.abs(s.mass() - m0) / m0).toBeLessThan(2e-5); expect(st).toBeLessThan(400); expect(slopeMax(s)).toBeLessThan(1.36); expect(Math.min(...s.s)).toBeGreaterThanOrEqual(0);
  });
  it('acumula montículos a los lados y delante, no borra', () => {
    const s = mk(), a = s.height(72, 60), side = s.height(72, 60 + 14); drag(s, [[30, 60], [115, 60]], 40); settle(s);
    expect(s.height(72, 60)).toBeLessThan(a - 2); expect(Math.max(s.height(72, 73), s.height(72, 47), s.height(72, 75))).toBeGreaterThan(side + 0.3);
  });
  it('un gesto rápido deja un surco continuo (sin huecos)', () => {
    const s = mk(), ref = mk(); s.touchStart(30, 70); s.touchMove(115, 70, 9.5, 1, 1 / 60); s.touchEnd(); settle(s);
    for (let x = 40; x < 108; x += 2) expect(s.height(x, 70)).toBeLessThan(ref.height(x, 70) - 1.0);
  });
  it('si el dedo se para, la arena deja de moverse', () => { const s = mk(); drag(s, [[30, 60], [80, 60]], 20); settle(s); s.touchStart(80, 60); const v = s.version; for (let i = 0; i < 30; i++) { expect(s.touchMove(80, 60, 9.5, 1, 1 / 60).moved).toBe(0); s.step(); } expect(s.version).toBe(v); });
  it('varias pasadas profundizan', () => { const s = mk(); const d: number[] = []; for (let k = 0; k < 7; k++) { drag(s, k % 2 ? [[115, 60], [30, 60]] : [[30, 60], [115, 60]], 40); settle(s); d.push(s.height(72, 60)); } console.log('surco', d.map(v => v.toFixed(1)).join(' ')); for (let k = 1; k < 4; k++) expect(d[k]!).toBeLessThan(d[k - 1]! - 0.6); });
  it('la moneda aparece por partes y solo donde se ha retirado arena', () => {
    const s = mk(); expect(s.exposure()).toBe(0); const e: number[] = [];
    for (let k = 0; k < 16; k++) { drag(s, [[45, H / 2 - 9], [100, H / 2 - 9]], 24); e.push(s.exposure()); } settle(s);
    const part = s.exposure(); expect(part).toBeGreaterThan(0.08); expect(part).toBeLessThan(0.8);
    for (let k = 0; k < 14; k++) for (const o of [-9, -3, 3, 9]) drag(s, [[45, H / 2 + o], [100, H / 2 + o]], 16);
    expect(s.exposure()).toBeGreaterThan(0.8); console.log('exposición', e.map(v => v.toFixed(2)).join(' '), '->', s.exposure().toFixed(2));
  });
  it('guarda y recupera una excavación', () => { const s = mk(); drag(s, gestures.zigzag!, 3); const d = s.serialize(), t = mk(); t.restore(d); expect(Math.abs(t.mass() - s.mass()) / s.mass()).toBeLessThan(1e-4); expect(d.s.length + d.t.length).toBeLessThan(180000); });
  it('coste por paso razonable', () => { const s = mk(); const t0 = performance.now(); let n = 0; s.touchStart(30, 60); for (let k = 0; k < 240; k++) { s.touchMove(72 + 40 * Math.cos(k / 4), 120 + 60 * Math.sin(k / 5), 9.5, 1, 1 / 60); s.step(); n++; } const ms = (performance.now() - t0) / n; console.log('ms/paso', ms.toFixed(2)); expect(ms).toBeLessThan(8); });
});

import { it, expect } from 'vitest';
import { Sand, NX, NY, CELL, DEPTH } from '../src/core/sand';
const W = NX * CELL, H = NY * CELL;
/** Jugador plausible: trazos de ~45 mm hacia fuera desde el centro, y barridos cruzados. */
export function play(depth: number, r: number, mode: 'radial' | 'barrido', max = 90, R = 10.5, seed = 3) {
  const s = new Sand(seed); s.bury({ x: W / 2 + 4, y: H / 2 - 6, z: DEPTH - depth, r, t: 2, nx: 0.05, ny: 0.03 }); const log: string[] = []; let first = -1;
  for (let k = 0; k < max; k++) {
    const a = k * 2.4, c = Math.cos(a), q = Math.sin(a), len = 46, n = 14;
    const p0 = mode === 'radial' ? [W / 2 + 4 - c * 6, H / 2 - 6 - q * 6] : [W / 2 + 4 - c * len * .6, H / 2 - 6 - q * len * .6];
    s.touchStart(p0[0]!, p0[1]!); for (let i = 1; i <= n; i++) { s.touchMove(p0[0]! + c * len * i / n, p0[1]! + q * len * i / n, R, 1, 1 / 60); s.step(); } s.touchEnd(); for (let i = 0; i < 12; i++) s.step();
    const e = s.exposure(); if (e > 0.02 && first < 0) first = k + 1; if (k % 4 === 3) log.push(e.toFixed(2)); if (e > 0.7) return { strokes: k + 1, first, log };
  } return { strokes: 999, first, log };
}
it('un jugador descubre la moneda en un número razonable de trazos', () => {
  for (const [d, r] of [[6, 12], [8, 12], [10, 12], [7, 8], [8, 19]] as const) for (const m of ['radial', 'barrido'] as const) { const x = play(d, r, m); if (m === 'radial') expect(x.strokes).toBeLessThan(50); console.log(d, r, m, x.strokes, 'primer brillo', x.first, x.log.join(' '));  }
}, 60000);

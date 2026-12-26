import { describe, it, expect } from 'vitest';
import { Matrix4, Quaternion, Euler } from 'three';
import { PlanarVO } from '../src/core/flow';
import { noise2, mulberry } from '../src/core/rng';
const W = 120, H = 160;
const tex = (x: number, z: number, k = 1) => 110 + k * (70 * (noise2(x * 14, z * 14, 3) - .5) + 60 * (noise2(x * 42, z * 42, 9) - .5) + 40 * (noise2(x * 110, z * 110, 5) - .5));
const R9 = (q: Quaternion) => { const e = new Matrix4().makeRotationFromQuaternion(q).elements; return [e[0], e[1], e[2], e[4], e[5], e[6], e[8], e[9], e[10]] as number[]; };
function render(vo: PlanarVO, c: { x: number; y: number; z: number }, R: number[], k = 1, gain = 1, r?: () => number) {
  const g = new Float32Array(W * H); for (let v = 0; v < H; v++) for (let u = 0; u < W; u++) { const x = (u - W / 2) / vo.f, y = -(v - H / 2) / vo.f, a = R[0]! * x + R[3]! * y - R[6]!, b = R[1]! * x + R[4]! * y - R[7]!, d = R[2]! * x + R[5]! * y - R[8]!; const s = b < -.05 ? c.y / -b : 20; g[v * W + u] = Math.max(0, Math.min(255, gain * tex(c.x + a * s, c.z + d * s, k) + (r ? (r() - .5) * 8 : 0))); } return g;
}
const pose = (t: number) => ({ c: { x: .55 * Math.sin(t * .9), y: 1.25 + .04 * Math.sin(t * 2.3), z: -.16 * t + .1 * Math.sin(t * 1.7) }, q: new Quaternion().setFromEuler(new Euler(-.95 + .08 * Math.sin(t * 1.3), .2 * Math.sin(t * .8), .05 * Math.sin(t * 2), 'YXZ')) });
describe('seguimiento por cámara (respaldo sin AR)', () => {
  it('reconstruye un barrido de 6 s con error de pocos centímetros', () => {
    const vo = new PlanarVO(W, H), r = mulberry(4), p0 = pose(0); let e = 0, len = 0, last = p0.c, lost = 0; vo.pos = { ...p0.c };
    for (let i = 0; i < 150; i++) { const t = i / 25, p = pose(t), s = vo.process(render(vo, p.c, R9(p.q), 1, 1, r), R9(p.q), t); if (i > 1 && s !== 'ok') lost++; len += Math.hypot(p.c.x - last.x, p.c.z - last.z); last = p.c; e = Math.max(e, Math.hypot(vo.pos.x - p.c.x, vo.pos.z - p.c.z)); }
    console.log('recorrido', len.toFixed(2), 'm · error máx', (e * 100).toFixed(1), 'cm'); expect(lost).toBeLessThan(4); expect(e).toBeLessThan(.09);
  });
  it('quieto no deriva', () => { const vo = new PlanarVO(W, H), r = mulberry(7), p = pose(1); vo.pos = { ...p.c }; for (let i = 0; i < 75; i++) vo.process(render(vo, p.c, R9(p.q), 1, 1, r), R9(p.q), i / 25); expect(Math.hypot(vo.pos.x - p.c.x, vo.pos.z - p.c.z)).toBeLessThan(.006); });
  it('avisa de poca luz, suelo liso, cámara levantada y movimiento brusco; luego se recupera', () => {
    const vo = new PlanarVO(W, H), p = pose(0), f = (k: number, g: number, c = p.c, q = p.q, t = 0) => vo.process(render(vo, c, R9(q), k, g), R9(q), t); f(1, 1); expect(f(1, 1, p.c, p.q, .04)).toBe('ok');
    expect(f(1, .05, p.c, p.q, .08)).toBe('dark'); expect(f(0, 1, p.c, p.q, .12)).toBe('plain'); expect(f(1, 1, p.c, new Quaternion().setFromEuler(new Euler(.4, 0, 0)), .16)).toBe('up'); const at = { ...vo.pos }; expect(f(1, 1, p.c, p.q, .2)).toBe('up'); expect(f(1, 1, p.c, p.q, .24)).toBe('ok'); expect(Math.hypot(vo.pos.x - at.x, vo.pos.z - at.z)).toBeLessThan(1e-3);
    let s = 'ok'; for (let i = 0; i < 8; i++) s = f(1, 1, { ...p.c, x: p.c.x + (i + 1) * 1.7 }, p.q, .28 + i * .04); expect(s).not.toBe('ok');
  });
});

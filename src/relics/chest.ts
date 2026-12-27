/** Cofres: caja y tapa por separado, unidas por sus bisagras. Seis versiones, de la arqueta humilde a la real. */
import * as THREE from 'three';
import { mulberry } from '../core/rng';
import type { Coin } from '../data/types';
import { thickness } from '../data/types';
import { makeCoin, type CoinObj } from '../render/coinMesh';
import { circ, Forge, poly, TAU, type Fin, type Mat } from './forge';
import { makeRelic } from './mesh';
interface Style { n: string; w: number; d: number; h: number; lid: number; wood: Mat | Fin; band: Mat; nail: Mat; cloth: Fin; bands: number; plank: number; rich: 0 | 1 | 2; }
export const CHESTS: readonly Style[] = [
  { n: 'Arqueta de roble', w: 196, d: 124, h: 78, lid: 34, wood: 'wood', band: 'ironBlack', nail: 'iron', cloth: [0x7a6a4c, .95, 0, 9], bands: 2, plank: 3, rich: 0 },
  { n: 'Cofre de cuero claveteado', w: 226, d: 142, h: 90, lid: 46, wood: 'leather', band: 'brassOld', nail: 'brass', cloth: [0x5a2a22, .95, 0, 9], bands: 2, plank: 1, rich: 1 },
  { n: 'Cofre de galeón', w: 256, d: 162, h: 102, lid: 64, wood: 'woodDark', band: 'iron', nail: 'steelOld', cloth: [0x33465a, .95, 0, 9], bands: 3, plank: 4, rich: 0 },
  { n: 'Arca de hierro', w: 284, d: 176, h: 116, lid: 30, wood: [0x4d4a48, .55, 1, 7], band: 'steelOld', nail: 'steel', cloth: [0x5e1f1c, .95, 0, 9], bands: 4, plank: 1, rich: 1 },
  { n: 'Cofre de ébano y plata', w: 306, d: 188, h: 122, lid: 70, wood: 'ebony', band: 'silverOld', nail: 'silver', cloth: [0x2a3f6b, .95, 0, 9], bands: 3, plank: 1, rich: 2 },
  { n: 'Cofre real', w: 340, d: 208, h: 134, lid: 84, wood: [0x5b1420, .5, 0, 3], band: 'goldOld', nail: 'gold', cloth: [0x6d1424, .95, 0, 9], bands: 4, plank: 1, rich: 2 },
];
export interface ChestCoin { o: CoinObj; coin: Coin; home: THREE.Matrix4; }
export interface ChestObj { node: THREE.Group; us: Record<string, THREE.IUniform>[]; size: THREE.Vector3; style: Style; /** 0 cerrado … ~1.95 abierto */ angle: number; turn(a: number): void; fill(c: Coin[], seed: number): Promise<void>; coins: ChestCoin[]; dispose(): void; }
const OPEN = 1.95; export const LID_OPEN = OPEN;
export function makeChest(gl: THREE.WebGLRenderer, level: number, seed: number): ChestObj {
  const S = CHESTS[Math.max(0, Math.min(5, level))]!, { w, d, h, lid } = S, t = 9, f = new Forge('caja' + seed, 1), g = new Forge('tapa' + seed, 1), rnd = mulberry(seed ^ 0xc0f), X = Array.from({ length: S.bands }, (_, i) => (i / (S.bands - 1) - .5) * (w - 46)), bw = S.rich === 2 ? 15 : 18;
  // --- caja
  const wall = (W: number, H: number, z: number, ry: number, k = S.plank) => f.at([0, 0, 0], [0, ry, 0], () => { for (let i = 0; i < k; i++) { const hh = H / k; f.box(W, hh - (k > 1 ? .9 : 0), t, S.wood, [0, hh * (i + .5), z - t / 2 + (rnd() - .5) * .5], 1.4); } });
  wall(w, h, d / 2, 0); wall(w, h, d / 2, 180); wall(d - .5, h, w / 2, 90); wall(d - .5, h, w / 2, -90); f.box(w - 4, t, d - 4, S.wood, [0, t / 2, 0], 1);
  f.box(w + 7, 9, d + 7, S.rich ? S.band : S.wood, [0, 5, 0], 2.5); for (const s of [-1, 1]) for (const z of [-1, 1]) if (S.rich) f.ball(9, S.nail, [s * (w / 2 - 12), -5, z * (d / 2 - 12)], [1, .8, 1], 18); else f.box(20, 7, 20, S.wood, [s * (w / 2 - 14), -3, z * (d / 2 - 14)], 2);
  // forro: telas con pliegues
  const cl = S.cloth, fold = (u: number, v: number) => Math.sin(u * 9 + v * 3) * 1.1 + Math.sin(v * 11 - u * 4) * .8, iw = w - 2 * t, id = d - 2 * t, y0 = h * .47; f.at([0, y0, 0], [-90, 0, 0], () => f.relief(iw, id, (u, v) => fold(u, v) * 1.4 + 9 * Math.max(0, Math.max(Math.abs(u), Math.abs(v)) - .72) ** 1.4 * 5, cl, { n: 40 }));
  for (const [ry, W, z] of [[0, iw, -id / 2], [180, iw, -id / 2], [90, id, -iw / 2], [-90, id, -iw / 2]] as const) f.at([0, 0, 0], [0, ry, 0], () => f.at([0, (h + y0) / 2 - 1, z + .6], null, () => f.relief(W, h - y0 + 2, (u, v) => .5 + .5 * Math.sin(u * W * .11 + v * 1.3), cl, { n: 30 })));
  const strap = (F: Forge, x: number, W: number) => { F.box(W, h, 2.6, S.band, [x, h / 2, d / 2 + 1.2], .8); F.box(W, h, 2.6, S.band, [x, h / 2, -d / 2 - 1.2], .8); for (const y of [.18, .5, .82]) for (const z of [1, -1]) F.ball(3, S.nail, [x, h * y, z * (d / 2 + 2.6)], [1, 1, .7], 12); };
  for (const x of X) strap(f, x, bw); for (const s of [-1, 1]) for (const z of [-1, 1]) { f.box(3, h, 22, S.band, [s * (w / 2 + 1.3), h / 2, z * (d / 2 - 10)], .9); f.box(22, h, 3, S.band, [s * (w / 2 - 10), h / 2, z * (d / 2 + 1.5)], .9); for (const y of [.12, .88]) { f.ball(2.6, S.nail, [s * (w / 2 + 2.8), h * y, z * (d / 2 - 10)], [.7, 1, 1], 10); f.ball(2.6, S.nail, [s * (w / 2 - 10), h * y, z * (d / 2 + 3)], [1, 1, .7], 10); } }
  f.box(w + 2, 5, t + 3, S.band, [0, h - 2.2, d / 2 - t / 2], 1); f.box(w + 2, 5, t + 3, S.band, [0, h - 2.2, -d / 2 + t / 2], 1); for (const s of [-1, 1]) f.box(t + 3, 5, d, S.band, [s * (w / 2 - t / 2), h - 2.2, 0], 1);
  // asas laterales
  for (const s of [-1, 1]) { f.box(4, 13, 50, S.band, [s * (w / 2 + 2), h * .62, 0], 1.4); for (const z of [-17, 17]) f.at([s * (w / 2 + 5), h * .62, z], [0, 0, 0], () => f.ball(5.2, S.band, [0, 0, 0], [1, 1, 1], 14)); f.tube([[s * (w / 2 + 6), h * .62, -17], [s * (w / 2 + 11), h * .62 - 17, -19], [s * (w / 2 + 12), h * .62 - 25, 0], [s * (w / 2 + 11), h * .62 - 17, 19], [s * (w / 2 + 6), h * .62, 17]], 2.9, S.band, { seg: 36, rs: 10 }); }
  // cerradura
  const lw = S.rich ? 48 : 40, lh = S.rich ? 46 : 38, ly = h - lh / 2 - 7; if (S.rich) { const e = poly([[0, lh * .62], [lw * .3, lh * .42], [lw * .5, lh * .3], [lw * .44, 0], [lw * .5, -lh * .28], [lw * .2, -lh * .42], [0, -lh * .66], [-lw * .2, -lh * .42], [-lw * .5, -lh * .28], [-lw * .44, 0], [-lw * .5, lh * .3], [-lw * .3, lh * .42]]); f.at([0, ly, d / 2 + 3], null, () => f.plate(e, 3.4, S.band)); } else f.box(lw, lh, 3.6, S.band, [0, ly, d / 2 + 3], 1.2);
  f.at([0, ly - 4, d / 2 + 5], null, () => { f.plate(poly(circ(6.4, 0, 0, 24)), 1.4, S.nail); f.plate(poly([...circ(2.2, 0, 1.6, 14), [1, -5], [-1, -5]].slice(0, 14) as [number, number][]), 1.9, 'soot'); f.box(1.7, 6, 1.9, 'soot', [0, -2.2, 0], .3); }); for (const x of [-1, 1]) for (const y of [-1, 1]) f.ball(2.4, S.nail, [x * lw * .36, ly + y * lh * .28, d / 2 + 5], [1, 1, .7], 10);
  if (S.rich === 2) for (const s of [-1, 1]) f.at([s * w * .27, h * .5, d / 2 + 2], null, () => { f.at([0, 0, 0], null, () => f.plate(poly(circ(21, 0, 0, 40)), 2.6, S.band), [1, .82, 1]); f.ringBeads(19, 1.5, 26, S.nail, 1.6, 8); f.at([0, 0, 2], null, () => f.cab(9.5, level === 5 ? 'ruby' : 'sapphire', S.nail)); f.around(8, () => f.at([0, 14, 1.8], null, () => f.ball(3, S.nail, [0, 0, 0], [.7, 1.5, .5], 10)), 'z'); });
  if (S.rich === 1) for (let i = 0; i < 22; i++) for (const y of [.16, .86]) f.ball(2.2, S.nail, [(i / 21 - .5) * (w - 26), h * y, d / 2 + .6], [1, 1, .7], 8);
  // bisagras (parte fija)
  const hx = [X[0]!, X[X.length - 1]!]; for (const x of hx) f.at([x, h + .5, -d / 2 - 3.4], [0, 0, 90], () => { f.cyl(4, 4, 5, 13, S.band, 16); f.cyl(4, 4, -13, -5, S.band, 16); f.cyl(1.9, 1.9, -15, 15, S.nail, 12); });
  // --- tapa: duelas curvas entre dos testeros. Origen en el eje de las bisagras.
  const arc = (r0: number, a0: number, a1: number, n: number, dz = 0): [number, number][] => Array.from({ length: n + 1 }, (_, i) => { const a = a0 + (a1 - a0) * i / n; return [Math.cos(a) * (d / 2 + r0) + dz, Math.max(0, Math.sin(a)) * (lid + r0) + 5]; }), slab = (F: Forge, r1: number, r0: number, a0: number, a1: number, x: number, W: number, m: Mat | Fin, n = 10) => F.at([x, 0, 0], [0, -90, 0], () => F.ext(poly([...arc(r1, a0, a1, n), ...arc(r0, a0, a1, n).reverse()]), W - 1, m, { bev: .5, bs: 1, crease: 40 })), hz = d / 2 + 3.4;
  g.at([0, 0, hz], null, () => {
    const st = S.plank > 1 ? 9 : 1; for (let i = 0; i < st; i++) { const p = Math.PI / st, e = st > 1 ? .006 : 0; slab(g, 0, -t, i * p + e, (i + 1) * p - e, 0, w, S.wood, st > 1 ? 5 : 40); } g.box(w, 6, d, cl, [0, 3.2, 0], .5);   // el forro cierra la tapa por dentro
    for (const s of [-1, 1]) g.at([s * (w / 2 - t / 2), 0, 0], [0, -90, 0], () => g.ext(poly([...arc(-1, 0, Math.PI, 40)]), t - 1, S.wood, { bev: .5, bs: 1 })); for (const x of X) { slab(g, 2.8, 0, 0, Math.PI, x, bw, S.band, 40); for (let i = 1; i < 8; i++) { const a = i / 8 * Math.PI; g.ball(3, S.nail, [x, Math.sin(a) * (lid + 3) + 5, Math.cos(a) * (d / 2 + 3)], [1, .8, .8], 10); } }
    for (const s of [-1, 1]) slab(g, 2.4, -1, 0, Math.PI, s * (w / 2 - 6), 14, S.band, 40); for (const z of [-1, 1]) g.box(w + 2, 8, 3, S.band, [0, 5, z * (d / 2 + 1)], 1); for (const s of [-1, 1]) g.box(3, 8, d + 2, S.band, [s * (w / 2 + 1), 5, 0], 1);
    // aldabilla que baja hasta la cerradura
    g.box(16, 15, 3.4, S.nail, [0, 6, d / 2 + 5], 1.2); g.box(13, 17, 3, S.nail, [0, -7, d / 2 + 6.4], 1.2); g.at([0, -12, d / 2 + 9], [0, 90, 0], () => g.torus(3.6, 1.3, S.band, { seg: 20, rs: 8 }));
    if (S.rich === 2) { g.tube([[-22, lid + 6, 0], [-20, lid + 16, 0], [0, lid + 20, 0], [20, lid + 16, 0], [22, lid + 6, 0]], 3.4, S.nail, { seg: 30, rs: 10 }); g.ball(5, S.nail, [-22, lid + 7, 0], [1, 1, 1], 14); g.ball(5, S.nail, [22, lid + 7, 0], [1, 1, 1], 14); for (const s of [-1, 1]) g.at([s * w * .25, Math.sin(1.05) * lid + 6, Math.cos(1.05) * d / 2 + 1], [-38, 0, 0], () => { g.plate(poly(circ(15, 0, 0, 36)), 2.4, S.band); g.ringBeads(13.4, 1.2, 20, S.nail, 1.4, 8); g.at([0, 0, 1.6], null, () => g.cab(6.5, level === 5 ? 'emerald' : 'pearl', S.nail)); }); }
    else if (S.rich === 1) for (let k = 0; k < 3; k++) for (let i = 0; i < 15; i++) { const a = Math.PI * (.22 + k * .28); g.ball(2.2, S.nail, [(i / 14 - .5) * (w - 34), Math.sin(a) * lid + 5.4, Math.cos(a) * d / 2], [1, .7, .7], 8); }
  });
  for (const x of hx) g.at([x, 0, 0], [0, 0, 90], () => { g.cyl(4, 4, -4.6, 4.6, S.band, 16); }); for (const x of hx) g.box(bw - 4, 3, 16, S.band, [x, 3.4, 4], .8);
  const A = makeRelic(gl, f, 0, 28), B = makeRelic(gl, g, 0, 28), node = new THREE.Group(), box = new THREE.Group(), hinge = new THREE.Group(), inner = new THREE.Group(), cy = (h + lid) / 2; A.mesh.position.copy(A.center); B.mesh.position.copy(B.center); hinge.position.set(0, h + .5, -d / 2 - 3.4); hinge.add(B.mesh); box.add(A.mesh, hinge, inner); box.position.y = -cy; node.add(box);
  const coins: ChestCoin[] = [], us: Record<string, THREE.IUniform>[] = [A.u, B.u];
  const C: ChestObj = { node, us, size: new THREE.Vector3(w + 28, h + lid + 14, d + 16), style: S, angle: 0, coins, turn(a) { C.angle = a; hinge.rotation.x = -a; const k = Math.min(1, a / 1.1); inner.visible = a > .01; for (const c of coins) c.o.mesh.material.uniforms.uExpo!.value = .25 + 1.05 * k; },
    /** Las monedas de verdad de este cofre, amontonadas sobre el forro. */
    async fill(list, sd) {
      const r = mulberry(sd ^ 0x71), put: { x: number; z: number; r: number; y: number }[] = []; for (const [i, c] of list.entries()) {
        const o = await makeCoin(c, 256); if (!node.parent && i > 0 && C.angle < 0) { o.dispose(); return; } const R = c.dm / 2, T = thickness(c), s = Math.min(.86, .34 + list.length * .028), a = i * 2.39996 + r(), q = Math.sqrt((i + .4) / list.length) * s, x = Math.cos(a) * q * (iw / 2 - R - 4), z = Math.sin(a) * q * (id / 2 - R - 4); let y = y0 + 3.5; for (const p of put) if (Math.hypot(p.x - x, p.z - z) < (p.r + R) * .92) y = Math.max(y, p.y + T * .7 + 1.1); put.push({ x, z, r: R, y });
        o.mesh.position.set(x, y + T / 2, z); o.mesh.quaternion.setFromEuler(new THREE.Euler((r() - .5) * .5, r() * TAU, (r() - .5) * .5)); if (r() < .4) o.mesh.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI)); o.mesh.userData.skip = 1; o.mesh.updateMatrix(); inner.add(o.mesh); const u = o.mesh.material.uniforms; u.uDig!.value = 0; u.uDust!.value = .25; coins.push({ o, coin: c, home: o.mesh.matrix.clone() }); C.turn(C.angle);
      }
    },
    dispose() { C.angle = -1; node.removeFromParent(); A.dispose(); B.dispose(); for (const c of coins) { c.o.mesh.removeFromParent(); c.o.dispose(); } } };
  inner.visible = false; return C;
}

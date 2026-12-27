/** Cómo descansa un objeto bajo la arena: postura, escala y relieve visto desde arriba. */
import * as THREE from 'three';
import { CELL, NX, NY } from '../core/sand';
import type { Rng } from '../core/rng';
const W = NX * CELL, H = NY * CELL, X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0);
export interface Rest { q: THREE.Quaternion; /** unidades de la escena por milímetro real */ k: number; /** ancho, alto y fondo ya tumbado, en unidades de la escena */ size: THREE.Vector3; }
/** Tumbado sobre su lado más plano, con el frente hacia arriba y lo largo en vertical de pantalla. Los objetos grandes se ven desde más lejos. */
export function rest(size: THREE.Vector3, rng: Rng, upright = false): Rest {
  const min = Math.min(size.x, size.y, size.z), q = new THREE.Quaternion(); let v = size.clone();
  if (!upright) { if (size.z <= min * 1.18) { q.setFromAxisAngle(X, -Math.PI / 2); v.set(size.x, size.z, size.y); } else if (size.y > min * 1.02) { q.setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2); v.set(size.y, size.x, size.z); } else if (size.y > .34 * Math.min(size.x, size.z)) { const a = -.75; q.setFromAxisAngle(X, a); v.set(size.x, Math.abs(size.y * Math.cos(a)) + Math.abs(size.z * Math.sin(a)), Math.abs(size.y * Math.sin(a)) + Math.abs(size.z * Math.cos(a))); } }
  const long = Math.max(v.x, v.z) / Math.min(v.x, v.z), wide = v.x > v.z * 1.12, yaw = (wide ? (rng() < .5 ? 1 : -1) * Math.PI / 2 : 0) + (rng() - .5) * (long < 1.25 ? 1.1 : .5), c = Math.abs(Math.cos(yaw)), s = Math.abs(Math.sin(yaw)), bx = v.x * c + v.z * s, bz = v.x * s + v.z * c, a = rng() * 6.283, tilt = .03 + rng() * .1;
  q.premultiply(new THREE.Quaternion().setFromAxisAngle(Y, yaw)).premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(Math.cos(a), 0, Math.sin(a)), tilt)); const k = 1 / Math.max(1, bz / 148, bx / 88); return { q, k, size: new THREE.Vector3(bx, v.y, bz).multiplyScalar(k) };
}
/** Relieve del objeto en la cuadrícula de arena: cara de arriba y de abajo, celda a celda. NaN donde no hay nada. */
export function raster(parts: { g: THREE.BufferGeometry; m: THREE.Matrix4 }[]): { top: Float32Array; bot: Float32Array } {
  const top = new Float32Array(NX * NY).fill(NaN), bot = new Float32Array(NX * NY).fill(NaN), v = new THREE.Vector3(), put = (i: number, y: number) => { if (!(top[i]! >= y)) top[i] = y; if (!(bot[i]! <= y)) bot[i] = y; };
  for (const { g, m } of parts) {
    const p = g.attributes.position!, n = p.count, P = new Float32Array(n * 3), I = g.index; for (let i = 0; i < n; i++) { v.fromBufferAttribute(p as THREE.BufferAttribute, i).applyMatrix4(m); const x = P[i * 3] = (v.x + W / 2) / CELL, z = P[i * 3 + 2] = (v.z + H / 2) / CELL; P[i * 3 + 1] = v.y; const a = Math.round(x), b = Math.round(z); if (a >= 0 && b >= 0 && a < NX && b < NY) put(b * NX + a, v.y); }
    for (let t = 0, T = I ? I.count : n; t < T; t += 3) {
      const a = (I ? I.getX(t) : t) * 3, b = (I ? I.getX(t + 1) : t + 1) * 3, c = (I ? I.getX(t + 2) : t + 2) * 3, ax = P[a]!, ay = P[a + 2]!, bx = P[b]!, by = P[b + 2]!, cx = P[c]!, cy = P[c + 2]!, D = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay); if (Math.abs(D) < 1e-7) continue;
      const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx))), x1 = Math.min(NX - 1, Math.floor(Math.max(ax, bx, cx))), y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy))), y1 = Math.min(NY - 1, Math.floor(Math.max(ay, by, cy)));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const u = ((x - ax) * (cy - ay) - (cx - ax) * (y - ay)) / D, w = ((bx - ax) * (y - ay) - (x - ax) * (by - ay)) / D; if (u < -1e-4 || w < -1e-4 || u + w > 1.0001) continue; put(y * NX + x, P[a + 1]! * (1 - u - w) + P[b + 1]! * u + P[c + 1]! * w); }
    }
  }
  return { top, bot };
}
/** Alturas y silueta para el sombreado de la arena, con el borde extendido para poder interpolar. */
export function capTexture(top: Float32Array): THREE.DataTexture { const n = NX * NY, d = new Float32Array(n * 2), v = Float32Array.from(top); for (let k = 0; k < 2; k++) { const s = v.slice(); for (let y = 1; y < NY - 1; y++) for (let x = 1; x < NX - 1; x++) { const i = y * NX + x; if (!Number.isNaN(s[i]!)) continue; let a = 0, c = 0; for (const o of [1, -1, NX, -NX]) { const q = s[i + o]!; if (!Number.isNaN(q)) { a += q; c++; } } if (c) v[i] = a / c; } } for (let i = 0; i < n; i++) { d[i * 2] = Number.isNaN(v[i]!) ? 0 : v[i]!; d[i * 2 + 1] = Number.isNaN(top[i]!) ? 0 : 1; } const t = new THREE.DataTexture(d, NX, NY, THREE.RGFormat, THREE.FloatType); t.internalFormat = 'RG16F'; t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t; }

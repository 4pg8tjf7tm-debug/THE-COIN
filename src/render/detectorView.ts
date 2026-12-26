/**
 * Primera persona. El móvil es la empuñadura; de él cuelga el detector sobre un suelo de arena fijo al mundo.
 *
 * Jerarquía: empuñadura (S, fija al móvil) → vástago telescópico (`rig`, apunta a la articulación) → articulación (A) → bobina (`head`).
 *  - La empuñadura queda siempre por debajo del encuadre y a más de 20 cm del ojo: ninguna pieza puede entrar en la cámara.
 *  - El vástago se acorta por su tramo telescópico; nunca sobresale por detrás de la mano ni atraviesa la bobina o el suelo.
 *  - La bobina gira solo en su articulación: plana al tocar el suelo y con un ángulo mínimo respecto al vástago en el aire.
 */
import * as THREE from 'three';
import { clamp, smooth } from '../core/geo';
import type { Coil } from '../core/detector';
import type { Tier } from '../core/pacer';
import { hash32 } from '../core/rng';
import type { View } from './engine';
import { Terrain } from './terrain';
import { bakeShared } from './bake';
import { Kit, kitMaterial } from './kit';
/** Longitud hasta la bobina, altura de barrido, semiejes de la bobina, altura de la articulación sobre ella (m). */
export const ROD = 1.52, GROUND = .045, CA = .15, CB = .115, HINGE = .036;
/** Empuñadura y bobina en el espacio de la cámara; límites del vástago y altura mínima del ojo. */
export const GRIP = new THREE.Vector3(.05, -.21, -.2), TIP = new THREE.Vector3(.004, -.185, -ROD), MIN_ROD = .56, MIN_EYE = .75;
const MAX_LAG = .17, FOLD = .32, X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
export class DetectorView implements View {
  scene = new THREE.Scene(); cam = new THREE.PerspectiveCamera(60, 1, .1, 220); coil: Coil = { x: 0, z: 0, h: 1, tilt: 0, speed: 0 }; active = true; xr = false;
  readonly rig = new THREE.Group(); readonly head = new THREE.Group(); readonly grip = new THREE.Vector3(); readonly tip = new THREE.Vector3(); readonly hinge = new THREE.Vector3(); /** largo del vástago y de su tramo superior */ rod = 1; upper = .6;
  private mat = kitMaterial(); private terrain: Terrain; private up!: THREE.Mesh; private collar!: THREE.Mesh; private low!: THREE.Mesh; private coilM!: THREE.Mesh; private sleeve!: THREE.Mesh; private stones: THREE.InstancedMesh; private stoneKey = ''; private stoneMax = 90; private tier: Tier | -1 = -1;
  private lagQ = new THREE.Quaternion(); private lagV = new THREE.Vector3(); private init = false; private prev = new THREE.Vector3(1e9, 0, 0); private yaw = 0; private camQ = new THREE.Quaternion(); private camP = new THREE.Vector3();
  constructor(private gl: THREE.WebGLRenderer) {
    this.scene.add(this.rig, this.head); this.terrain = new Terrain(gl, CB, CA); this.scene.add(this.terrain.ground, this.terrain.sky);
    const ig = new THREE.IcosahedronGeometry(1, 1); { const p = ig.attributes.position!; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + .18 * Math.sin(x * 3 + z * 2.3) + .1 * Math.sin(y * 5 + x * 4); p.setXYZ(i, x * k * 1.2, y * k * .55, z * k * .9); } ig.computeVertexNormals(); }
    this.stones = new THREE.InstancedMesh(Kit.paint(ig, 0xffffff, .85, 0), this.mat, 150); this.stones.frustumCulled = false; this.stones.renderOrder = 1; this.scene.add(this.stones);
  }
  quality(tier: Tier) { this.terrain.quality(tier); this.stoneMax = [40, 90, 150][tier]!; this.stoneKey = ''; if (tier !== this.tier) { this.tier = tier; this.build(tier); } }
  lost() { this.terrain.stale = true; bakeShared(this.gl, Math.max(0, this.tier) as Tier, true); }
  /** Todo el detector son cinco mallas con un único material: cinco llamadas de dibujo en lugar de treinta. */
  private build(tier: Tier) {
    for (const g of [this.rig, this.head]) for (const c of [...g.children]) { (c as THREE.Mesh).geometry.dispose(); g.remove(c); }
    const q = [.5, .75, 1][tier]!, n = (k: number) => Math.max(8, Math.round(k * q)), TEAL = [0x1f5a55, .3, .75] as const, BRASS = [0xc08a45, .28, 1] as const, LINE = [0xf0a95c, .32, .45] as const, DARK = [0x191b1c, .55, 0] as const, RUBBER = [0x3b342d, .85, 0] as const, SHELL = [0x24312f, .38, .1] as const, GOLD = [0xb98a4c, .36, .85] as const, CARBON = [0xffffff, .34, .35] as const, mesh = (k: Kit) => { const m = new THREE.Mesh(k.done(), this.mat); m.frustumCulled = false; return m; };
    // --- tramo superior: tubo cerrado por los dos extremos y cable en espiral. Largo 1: se escala al que toque.
    { const k = new Kit(); k.tube(.0135, 0, -1, n(24), TEAL); k.sweep(new Helix(-.2, -.985, 6, .0162), n(170), .0025, n(6) > 6 ? 6 : 5, DARK); this.up = mesh(k); }
    // --- manguito de goma de la empuñadura, junto a la mano
    { const k = new Kit(), pr: [number, number][] = [[.0136, .002], [.0192, 0]]; for (let i = 0; i < 9; i++) { const z = .012 + i * .022; pr.push([.0212, z], [.0212, z + .013], [.0191, z + .0155], [.0191, z + .0195]); } pr.push([.0194, .214], [.0136, .216]); k.lathe(pr, n(24), RUBBER); k.tube(.0197, -.217, -.227, n(24), BRASS); this.sleeve = mesh(k); this.sleeve.position.z = -.04; }
    // --- cierre del telescopio
    { const k = new Kit(); k.tube(.0195, .012, -.036, n(24), DARK); k.tube(.0205, .014, .006, n(24), BRASS); k.tube(.0205, -.030, -.038, n(24), BRASS); k.box(.011, .013, .04, .019, .008, -.012, BRASS); this.collar = mesh(k); }
    // --- tramo inferior de fibra de carbono, también de largo 1
    { const k = new Kit(); k.tube(.0105, 0, -1, n(20), CARBON, true); this.low = mesh(k); }
    // --- bobina elíptica DD
    { const k = new Kit(), s = n(76), a = CB - .012, b = CA - .012; k.sweep(new Ell(a, b, 0), s, .0125, n(12), SHELL, true, .92); k.sweep(new Ell(a, b, -.008), s, .0132, n(9), GOLD, true, .62, -.003); k.sweep(new Ell(a, b, .0118), s, .0021, 5, LINE, true);
      const sp = new THREE.Shape(); sp.moveTo(-.019, -CA + .014); sp.quadraticCurveTo(-.030, 0, -.019, CA - .014); sp.lineTo(.019, CA - .014); sp.quadraticCurveTo(.030, 0, .019, -CA + .014); for (const z of [-.082, .082]) { const h = new THREE.Path(); h.absellipse(0, z, .0105, .036, 0, 7, false, 0); sp.holes.push(h); }
      { const g = new THREE.ExtrudeGeometry(sp, { depth: .008, bevelEnabled: tier > 0, bevelSize: .0015, bevelThickness: .0015, bevelSegments: 1, curveSegments: n(20) }); g.rotateX(-Math.PI / 2); g.translate(0, -.004, 0); k.add(g, SHELL); }
      for (const x of [-1, 1]) for (const z of [-.045, .045]) k.box(.078, .008, .007, x * .058, 0, z * 1.1, SHELL, x * z * 7);
      k.disc(.021, .025, .012, .009, n(24), GOLD); k.disc(.0212, .0212, .003, .0165, n(24), BRASS); for (const x of [-1, 1]) k.box(.005, .034, .022, x * .0145, .028, 0, GOLD); k.pin(.0042, .044, 0, HINGE, 10, BRASS); for (const x of [-1, 1]) k.pin(.0085, .006, x * .021, HINGE, 6, BRASS); k.knuckle(.0112, HINGE, n(14), DARK); this.coilM = mesh(k); }
    this.rig.add(this.up, this.sleeve, this.collar, this.low); this.head.add(this.coilM);
  }
  /** Olvida la inercia: la próxima postura se toma tal cual. */ enterPose() { this.init = false; }
  enter() { this.enterPose(); this.terrain.bake(); }
  resize(w: number, h: number) { this.cam.aspect = w / h; this.cam.fov = w / h < .8 ? 62 : 54; this.cam.updateProjectionMatrix(); }
  pace() { return this.active || this.xr ? 0 : 1 / 30; }
  /** Postura del móvil en el espacio local (y = altura sobre el suelo). En WebXR la cámara la gobierna la sesión. */
  setPose(x: number, y: number, z: number, q: THREE.Quaternion) { this.cam.position.set(x, Math.max(MIN_EYE, y), z); this.cam.quaternion.copy(q); }
  private a = new THREE.Vector3(); private b = new THREE.Vector3(); private c = new THREE.Vector3(); private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private q2 = new THREE.Quaternion(); private one = new THREE.Vector3();
  /** Recalcula el detector a partir de la postura. Lo llama el reloj de la señal, no el dibujo: la bobina responde igual a 20 que a 60 FPS. */
  solve(dt: number) {
    const { a, b, c, grip: S, tip: P, hinge: A } = this; if (this.xr) this.gl.xr.getCamera().matrixWorld.decompose(this.camP, this.camQ, this.one); else { this.camP.copy(this.cam.position); this.camQ.copy(this.cam.quaternion); }
    // Inercia de unos 60 ms, con tope: en un giro brusco el vástago se queda atrás unos grados, nunca cruza por delante del ojo.
    if (!this.init) { this.lagQ.copy(this.camQ); this.lagV.copy(this.camP); this.prev.set(1e9, 0, 0); this.init = true; } this.lagQ.slerp(this.camQ, 1 - Math.exp(-dt * 17)); { const g = this.lagQ.angleTo(this.camQ); if (g > MAX_LAG) this.lagQ.slerp(this.camQ, 1 - MAX_LAG / g); } this.lagV.lerp(this.camP, 1 - Math.exp(-dt * 24)); if (this.lagV.distanceToSquared(this.camP) > .01) this.lagV.sub(this.camP).setLength(.1).add(this.camP);
    S.copy(GRIP).applyQuaternion(this.camQ).add(this.camP); S.y = Math.max(.2, S.y); P.copy(TIP).applyQuaternion(this.lagQ).add(this.lagV);
    if (P.y < GROUND) { P.lerpVectors(S, P, (S.y - GROUND) / (S.y - P.y)); P.y = GROUND; }
    // Rumbo: al mirar casi en vertical sale del borde superior del móvil, así no hay saltos en el cenit
    const fw = a.set(0, 0, -1).applyQuaternion(this.lagQ), uv = b.copy(Y).applyQuaternion(this.lagQ), st = clamp(Math.abs(fw.y) * 2.6 - 1.6, 0, 1) * (fw.y < 0 ? 1 : -1), k = 1 - Math.abs(st), hx = fw.x * k + uv.x * st, hz = fw.z * k + uv.z * st, hl = Math.hypot(hx, hz) || 1; if (Math.hypot(hx, hz) > .02) this.yaw = Math.atan2(-hx, -hz);
    // Con el móvil muy bajo el vástago no puede encogerse más: la bobina se desliza hacia delante por el suelo
    const dy = S.y - P.y, dh = Math.hypot(P.x - S.x, P.z - S.z), need = Math.sqrt(Math.max(0, MIN_ROD * MIN_ROD - dy * dy)); if (dh < need) { P.x += hx / hl * (need - dh); P.z += hz / hl * (need - dh); }
    const v = this.prev.x > 1e8 ? 0 : Math.hypot(P.x - this.prev.x, P.z - this.prev.z) / Math.max(dt, .004); this.prev.copy(P); const C = this.coil; C.x = P.x; C.z = P.z; C.h = P.y; C.speed += (v - C.speed) * (1 - Math.exp(-dt * 12));
    // Bobina: en el aire conserva un ángulo mínimo con el vástago; al acercarse al suelo se tumba del todo
    const d = c.subVectors(P, S).normalize(), right = b.copy(X).applyQuaternion(this.lagQ); right.addScaledVector(d, -right.dot(d)).normalize(); this.m.makeBasis(right, a.crossVectors(right, d).negate(), d.clone().negate()); if (this.m.determinant() < 0) this.m.makeBasis(right, a.negate(), d.clone().negate()); this.q.setFromRotationMatrix(this.m);
    const down = Math.asin(clamp(-d.y, -1, 1)), t = down - FOLD, fold = FOLD + (t + Math.sqrt(t * t + .01)) / 2; this.q.multiply(this.q2.setFromAxisAngle(X, Math.min(1.571, fold))); const near = 1 - smooth(.06, .42, P.y); this.head.quaternion.copy(this.q).slerp(this.q2.setFromAxisAngle(Y, this.yaw), near); this.head.position.copy(P); C.tilt = Math.acos(clamp(a.copy(Y).applyQuaternion(this.head.quaternion).y, -1, 1));
    A.set(0, HINGE, 0).applyQuaternion(this.head.quaternion).add(P); this.rod = S.distanceTo(A); this.upper = clamp(this.rod - .22, .3, .7); this.rig.position.copy(S); this.rig.quaternion.setFromUnitVectors(a.copy(Z).negate(), d.subVectors(A, S).normalize()); const r2 = b.copy(X).applyQuaternion(this.camQ); r2.addScaledVector(d, -r2.dot(d)).normalize(); this.m.makeBasis(r2, a.crossVectors(d.clone().negate(), r2), d.clone().negate()); this.rig.quaternion.setFromRotationMatrix(this.m);
    if (this.up) { this.up.scale.z = this.upper; this.collar.position.z = -this.upper; this.low.position.z = .03 - this.upper; this.low.scale.z = this.rod - this.upper + .03; } return C;
  }
  get heading() { return -this.yaw; }
  frame() {
    this.terrain.bake(); this.terrain.update(this.camP, this.coil, this.yaw, this.grip); this.placeStones(); this.gl.render(this.scene, this.cam);
  }
  private placeStones() {
    const g = .55, cx = Math.floor(this.camP.x / g), cz = Math.floor(this.camP.z / g), key = `${cx},${cz}`; if (key === this.stoneKey) return; this.stoneKey = key; const M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), col = new THREE.Color(), pal = [0x8f7d68, 0xc9bba2, 0x6d5140, 0x575452, 0xe6dcc8], R = this.stoneMax < 60 ? 4 : 7; let n = 0;
    for (let j = -R; j <= R; j++) for (let i = -R; i <= R && n < this.stoneMax; i++) { const h = hash32(cx + i, cz + j, 5), r = (s: number) => ((h >>> s) & 255) / 255; if (r(0) > .55) continue; const s = .004 + r(8) ** 4 * .021; M.compose(new THREE.Vector3((cx + i + r(16)) * g, s * .2, (cz + j + r(24)) * g), q.setFromEuler(e.set(r(4) * .5, r(12) * 6.3, r(20) * .5)), new THREE.Vector3(s, s, s)); this.stones.setMatrixAt(n, M); this.stones.setColorAt(n, col.setHex(pal[h % 5]!)); n++; }
    this.stones.count = n; this.stones.instanceMatrix.needsUpdate = true; if (this.stones.instanceColor) this.stones.instanceColor.needsUpdate = true;
  }
}
class Helix extends THREE.Curve<THREE.Vector3> { constructor(private z0: number, private z1: number, private n: number, private r: number) { super(); } override getPoint(t: number, o = new THREE.Vector3()) { const a = t * this.n * 6.283; return o.set(Math.cos(a) * this.r, Math.sin(a) * this.r, this.z0 + (this.z1 - this.z0) * t); } }
class Ell extends THREE.Curve<THREE.Vector3> { constructor(private a: number, private b: number, private y: number) { super(); } override getPoint(t: number, o = new THREE.Vector3()) { const q = t * 6.283185; return o.set(Math.cos(q) * this.a, this.y, Math.sin(q) * this.b); } }

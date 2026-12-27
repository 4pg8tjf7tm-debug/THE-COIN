/** Escaparate: un tesoro o un detector en el aire. Se gira con un dedo en cualquier dirección, se acerca con dos y, si se deja, da vueltas solo. */
import * as THREE from 'three';
import { clamp } from '../core/geo';
import type { Tier } from '../core/pacer';
import { bakeShared } from './bake';
import { FSQ, type View } from './engine';
import { COMMON } from './glsl';
export type Show = { relic: { id: string; spec: string; max: number }; /** todavía sin encontrar: solo se ve la forma */ ghost?: boolean } | { rig: string };
interface Piece { node: THREE.Object3D; us: Record<string, THREE.IUniform>[]; dispose(): void; }
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0);
export class ShowView implements View {
  private scene = new THREE.Scene(); private cam = new THREE.PerspectiveCamera(22, 1, .5, 60); private bg = new THREE.Scene(); private bcam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); private bm: THREE.ShaderMaterial; private piece: Piece | null = null; private turn = new THREE.Group(); private token = 0; private w = 1; private h = 1; private tier: Tier = 1;
  /** centro vertical (0 arriba … 1 abajo) y alto disponible, en proporción de pantalla */ cy = .27; room = .44; reduceMotion = false; busy = false; private q = new THREE.Quaternion(); private dq = new THREE.Quaternion(); private vx = 0; private vy = 0; private zoom = 1; private zoomT = 1; private pt = new Map<number, { x: number; y: number }>(); private pin: { d: number; z: number } | null = null; private tap = { t: 0, m: 0, x: 0, y: 0 }; private appear = 0; private idle = 9; private fit = { x: 1, y: 1 }; private mm: number[] = [];
  constructor(private gl: THREE.WebGLRenderer) {
    this.scene.add(this.turn); this.bm = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, uniforms: { uA: { value: 1 }, uC2: { value: new THREE.Vector2(.5, .3) }, uC: { value: new THREE.Color('#d8b068') } }, vertexShader: 'out vec2 u; void main(){ u = position.xy * .5 + .5; gl_Position = vec4(position.xy, 1., 1.); }', fragmentShader: `${COMMON} in vec2 u; out vec4 o; uniform float uA; uniform vec2 uC2; uniform vec3 uC;
      void main(){ vec2 p = (u - vec2(uC2.x, 1. - uC2.y)) * vec2(uA, 1.); float r = length(p * vec2(1., 1.25)); vec3 c = mix(vec3(.128,.112,.090), vec3(.036,.031,.026), smoothstep(0., .62, r)); c += uC * .075 * exp(-r * r * 12.); c *= 1. + (h21(gl_FragCoord.xy) - .5) * .05; o = vec4(c, 1.); }` }); const m = new THREE.Mesh(FSQ, this.bm); m.frustumCulled = false; this.bg.add(m);
  }
  quality(t: Tier) { this.tier = t; } pace() { return this.piece ? this.tier === 0 && !this.pt.size && this.appear >= 1 ? 1 / 30 : 0 : 1 / 20; }
  resize(w: number, h: number) { this.w = w; this.h = h; this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); this.bm.uniforms.uA!.value = w / h; }
  leave() { this.token++; this.clear(); this.pt.clear(); }
  private clear() { this.piece?.dispose(); this.piece = null; this.turn.clear(); }
  /** @param tint color de rareza del fondo. Devuelve false si se ha pedido otra cosa mientras se forjaba. */
  async show(s: Show, tint = '#d8b068'): Promise<boolean> {
    const k = ++this.token; this.busy = true; bakeShared(this.gl, this.tier); (this.bm.uniforms.uC!.value as THREE.Color).setStyle(tint, THREE.LinearSRGBColorSpace); const q = [.55, .8, 1][this.tier]!, L = await import('../relics'); if (k !== this.token) return false; await new Promise(r => requestAnimationFrame(r)); if (k !== this.token) return false; let p: Piece;
    if ('relic' in s) { const o = L.forge(this.gl, s.relic.id, s.relic.spec, s.relic.max, q); L.pose(o); o.u.uEnv!.value = L.FRONT; o.u.uGhost!.value = s.ghost ? 1 : 0; p = { node: o.mesh, us: [o.u], dispose: () => o.dispose() }; }
    else { const R = await import('../relics/rigs'); if (k !== this.token) return false; let r; if (s.rig === 'clasico') { const [{ classicRig }, { kitMaterial }] = await Promise.all([import('./detectorView'), import('./kit')]); if (k !== this.token) return false; const m = kitMaterial(); m.fragmentShader = m.fragmentShader.replace('* .62)', '* 1.3)'); r = classicRig(this.tier, m, true); } else r = R.makeRig(this.gl, s.rig, q, true); const g = R.stand(r, .72); for (const u of r.u) { u.uEnv!.value = L.FRONT; u.uDig!.value = 0; } { /* la bobina abajo y hacia quien mira; el mango, arriba al fondo */ const z = new THREE.Vector3(.46, .80, -.40).normalize(), y = new THREE.Vector3(.1, .5, 1); y.addScaledVector(z, -y.dot(z)).normalize(); g.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(y.clone().cross(z), y, z)); } p = { node: g, us: r.u, dispose: () => r.dispose() }; }
    this.clear(); const box = new THREE.Box3(), v = new THREE.Vector3(); p.node.updateMatrixWorld(true); const pts: THREE.Vector3[] = []; p.node.traverse(o => { const a = (o as THREE.Mesh).geometry?.attributes.position; if (a) for (let i = 0; i < a.count; i += Math.max(1, Math.floor(a.count / 900))) { v.fromBufferAttribute(a as THREE.BufferAttribute, i).applyMatrix4(o.matrixWorld); pts.push(v.clone()); box.expandByPoint(v); } }); const c = box.getCenter(new THREE.Vector3()), R = Math.sqrt(Math.max(...pts.map(q => q.distanceToSquared(c)))) || 1;
    // Al girar de lado se ve otro ancho: se reserva el del giro completo alrededor de la vertical
    let hx = 0, hy = 0; for (const q of pts) { hx = Math.max(hx, Math.hypot(q.x - c.x, q.z - c.z)); hy = Math.max(hy, Math.abs(q.y - c.y)); } this.fit = { x: hx / R, y: hy / R }; const b = new THREE.Group(); b.scale.setScalar(1 / R); p.node.position.sub(c); b.add(p.node); this.mm = p.us.map(u => u.uMm!.value / R); this.turn.add(b); this.piece = p; this.reset(); this.appear = 0; this.busy = false; return true;
  }
  reset() { this.q.identity(); this.vx = this.vy = 0; this.zoom = this.zoomT = 1; this.idle = 9; }
  wheel(d: number) { this.zoomT = clamp(this.zoomT * Math.exp(-d * .0016), .8, 5); this.idle = 0; }
  pointer(type: 'down' | 'move' | 'up', id: number, x: number, y: number, t: number) {
    this.idle = 0; if (type === 'down') { this.pt.set(id, { x, y }); this.vx = this.vy = 0; if (this.pt.size === 1) { if (t - this.tap.t < 300 && this.tap.m < 12 && Math.hypot(x - this.tap.x, y - this.tap.y) < 30) { this.zoomT = this.zoomT > 1.3 ? 1 : 2.4; this.tap.t = 0; } else this.tap = { t, m: 0, x, y }; } if (this.pt.size === 2) { const [a, b] = [...this.pt.values()] as [{ x: number; y: number }, { x: number; y: number }]; this.pin = { d: Math.hypot(a.x - b.x, a.y - b.y), z: this.zoomT }; } }
    else if (type === 'move') { const p = this.pt.get(id); if (!p) return; const dx = x - p.x, dy = y - p.y; p.x = x; p.y = y; this.tap.m += Math.abs(dx) + Math.abs(dy); if (this.pin && this.pt.size >= 2) { const [a, b] = [...this.pt.values()] as [{ x: number; y: number }, { x: number; y: number }]; this.zoomT = clamp(this.pin.z * Math.hypot(a.x - b.x, a.y - b.y) / Math.max(20, this.pin.d), .8, 5); return; } const k = .0095 / Math.max(1, this.zoom * .8); this.spin(dx * k, dy * k); this.vy = this.vy * .5 + dx * k / .016 * .5; this.vx = this.vx * .5 + dy * k / .016 * .5; }
    else { this.pt.delete(id); if (this.pt.size < 2) this.pin = null; }
  }
  private spin(yaw: number, pitch: number) { this.q.premultiply(this.dq.setFromAxisAngle(Y, yaw)).premultiply(this.dq.setFromAxisAngle(X, pitch)); }
  frame(dt: number) {
    const g = this.gl, land = this.w > this.h * 1.25, ox = land ? .23 : .5, oy = land ? .5 : this.cy, room = land ? .8 : this.room; this.bm.uniforms.uC2!.value.set(ox, oy); g.autoClear = false; g.clear(); g.render(this.bg, this.bcam); if (!this.piece) { g.autoClear = true; return; }
    this.idle += dt; this.zoom += (this.zoomT - this.zoom) * (1 - Math.exp(-dt * 12)); this.appear = Math.min(1, this.appear + dt * 2.2); const e = 1 - (1 - this.appear) ** 3, auto = this.pt.size || this.reduceMotion ? 0 : clamp((this.idle - 1.4) / 1.5, 0, 1); if (!this.pt.size) { this.spin(this.vy * dt + auto * .42 * dt, this.vx * dt); const f = Math.exp(-dt * 2.6); this.vx *= f; this.vy *= f; }
    const D = 9, vh = 2 * Math.tan(this.cam.fov * Math.PI / 360) * D, vw = vh * this.cam.aspect, k = Math.min(vh * room / 2 / Math.max(.3, this.fit.y), vw * (land ? .42 : .9) / 2 / this.fit.x) * .94 * this.zoom * (.8 + .2 * e); this.cam.position.set(0, 0, D); this.cam.lookAt(0, 0, 0); this.turn.position.set((ox - .5) * vw, (.5 - oy) * vh, 0); this.turn.scale.setScalar(k); this.piece.us.forEach((u, i) => { u.uMm!.value = this.mm[i]! * k; }); this.turn.quaternion.copy(this.q); if (e < 1) this.turn.quaternion.premultiply(this.dq.setFromAxisAngle(Y, (1 - e) * -1.4)); g.clearDepth(); g.render(this.scene, this.cam); g.autoClear = true;
  }
}

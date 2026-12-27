/** Visor: la moneda en la mano. Un dedo la gira, dos la acercan; al soltar vuelve sola a mostrar una cara completa. */
import * as THREE from 'three';
import type { Coin } from '../data/types';
import { clamp } from '../core/geo';
import { makeCoin, type CoinObj } from './coinMesh';
import type { Tier } from '../core/pacer';
import { bakeShared } from './bake';
import { FSQ, type View } from './engine';
import { COMMON } from './glsl';
export class CoinView implements View {
  private scene = new THREE.Scene(); private cam = new THREE.PerspectiveCamera(24, 1, 10, 2000); private bg = new THREE.Scene(); private bcam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); private bm: THREE.ShaderMaterial; coin: CoinObj | null = null; private w = 1; private h = 1; private token = 0;
  zoom = 1; private zoomT = 1; private pan = new THREE.Vector2(); private panT = new THREE.Vector2(); private yaw = 0; private pitch = 0; private vy = 0; private flipTo: number | null = null; private pt = new Map<number, { x: number; y: number }>(); private pin: { d: number; z: number; x: number; y: number } | null = null; private tap = { t: 0, x: 0, y: 0, m: 0 }; private appear = 0; reduceMotion = false; onSide: (s: 'a' | 'b') => void = () => {}; private side: 'a' | 'b' = 'a'; /** centro vertical de la moneda (0 arriba … 1 abajo) */ cy = .4; fit = .74;
  constructor(private gl: THREE.WebGLRenderer) {
    this.bm = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, uniforms: { uA: { value: 1 }, uCy: { value: .4 }, uCx: { value: .5 }, uC: { value: new THREE.Color('#d8b068') } }, vertexShader: 'out vec2 u; void main(){ u = position.xy * .5 + .5; gl_Position = vec4(position.xy, 1., 1.); }', fragmentShader: `${COMMON} in vec2 u; out vec4 o; uniform float uA, uCy, uCx; uniform vec3 uC; void main(){ vec2 p = (u - vec2(uCx, 1. - uCy)) * vec2(uA, 1.); float r = length(p); vec3 c = mix(vec3(.128,.112,.090), vec3(.036,.031,.026), smoothstep(0., .75, r)); c += uC * .10 * exp(-r * r * 9.); float n = h21(gl_FragCoord.xy) - .5, w = vnoise(gl_FragCoord.xy * vec2(.9, .22)) - .5; c *= 1. + w * .10 + n * .05; o = vec4(c, 1.); }` }); const m = new THREE.Mesh(FSQ, this.bm); m.frustumCulled = false; this.bg.add(m);
  }
  private tier: Tier = 1; quality(t: Tier) { this.tier = t; }
  /** Parada y sin dedos encima solo se mece: en los móviles modestos bastan 30 por segundo. */ pace() { return !this.coin ? 1 / 30 : this.tier === 0 && !this.pt.size && this.appear >= 1 && this.flipTo === null && Math.abs(this.vy) < .05 && Math.abs(this.zoomT - this.zoom) < .002 ? 1 / 30 : 0; }
  async show(c: Coin, tint = '#d8b068', side: 'a' | 'b' = 'a') { const k = ++this.token; bakeShared(this.gl, this.tier); const o = await makeCoin(c, 768); if (k !== this.token) { o.dispose(); return; } this.clear(); this.coin = o; this.scene.add(o.mesh); this.reset(); this.yaw = side === 'b' ? Math.PI : 0; this.side = side; this.appear = 0; (this.bm.uniforms.uC!.value as THREE.Color).setStyle(tint, THREE.LinearSRGBColorSpace); }
  private clear() { if (this.coin) { this.coin.mesh.removeFromParent(); this.coin.dispose(); this.coin = null; } }
  leave() { this.token++; this.clear(); this.pt.clear(); }
  reset() { this.zoomT = this.zoom = 1; this.panT.set(0, 0); this.pan.set(0, 0); this.pitch = 0; this.vy = 0; this.flipTo = null; }
  flip() { this.flipTo = (Math.round((this.flipTo ?? this.yaw) / Math.PI) + 1) * Math.PI; } get face() { return this.side; }
  resize(w: number, h: number) { this.w = w; this.h = h; this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); this.bm.uniforms.uA!.value = w / h; }
  wheel(d: number, x: number, y: number) { this.zoomAt(this.zoomT * Math.exp(-d * .0016), x, y); }
  private zoomAt(z: number, x: number, y: number) { const o = this.zoomT; z = clamp(z, 1, 7); const cx = (x - this.ox), cy = (y - this.oy); this.panT.x = cx - (cx - this.panT.x) * z / o; this.panT.y = cy - (cy - this.panT.y) * z / o; this.zoomT = z; this.lim(); }
  private get land() { return this.w > this.h * 1.25; } private get ox() { return this.land ? this.w * .23 : this.w / 2; } private get oy() { return this.h * (this.land ? .45 : this.cy); }
  private lim() { const m = Math.min(this.w, this.h) * this.fit / 2 * (this.zoomT - 1) * 1.05; this.panT.x = clamp(this.panT.x, -m, m); this.panT.y = clamp(this.panT.y, -m, m); }
  pointer(type: 'down' | 'move' | 'up', id: number, x: number, y: number, t: number) {
    if (type === 'down') { this.pt.set(id, { x, y }); this.vy = 0; if (this.pt.size === 1) { const dbl = t - this.tap.t < 300 && Math.hypot(x - this.tap.x, y - this.tap.y) < 30 && this.tap.m < 12; this.tap = { t, x, y, m: 0 }; if (dbl) { if (this.zoomT > 1.3) { this.zoomT = 1; this.panT.set(0, 0); } else this.zoomAt(2.8, x, y); this.tap.t = 0; } } if (this.pt.size === 2) { const [a, b] = [...this.pt.values()] as [{ x: number; y: number }, { x: number; y: number }]; this.pin = { d: Math.hypot(a.x - b.x, a.y - b.y), z: this.zoomT, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; } }
    else if (type === 'move') { const p = this.pt.get(id); if (!p) return; const dx = x - p.x, dy = y - p.y; p.x = x; p.y = y; this.tap.m += Math.abs(dx) + Math.abs(dy); if (this.pin && this.pt.size >= 2) { const [a, b] = [...this.pt.values()] as [{ x: number; y: number }, { x: number; y: number }], d = Math.hypot(a.x - b.x, a.y - b.y), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2; this.panT.x += mx - this.pin.x; this.panT.y += my - this.pin.y; this.pin.x = mx; this.pin.y = my; this.zoomAt(this.pin.z * d / Math.max(20, this.pin.d), mx, my); } else if (this.zoomT > 1.25) { this.panT.x += dx; this.panT.y += dy; this.lim(); } else { this.flipTo = null; this.yaw += dx * .0095; this.pitch = clamp(this.pitch + dy * .0075, -1.15, 1.15); this.vy = dx * .0095 / .016; } }
    else { this.pt.delete(id); if (this.pt.size < 2) this.pin = null; }
  }
  frame(dt: number, t: number) {
    const g = this.gl, k = 1 - Math.exp(-dt * 13); this.zoom += (this.zoomT - this.zoom) * k; this.pan.lerp(this.panT, k); this.bm.uniforms.uCy!.value = this.oy / this.h; this.bm.uniforms.uCx!.value = this.ox / this.w; g.autoClear = false; g.clear(); g.render(this.bg, this.bcam);
    if (this.coin) {
      const c = this.coin.coin, tan = Math.tan(this.cam.fov * Math.PI / 360), D = 400, vh = 2 * tan * D, px = vh / this.h, dia = (this.land ? Math.min(this.w * .38, this.h * .66) : Math.min(this.w * this.fit, this.h * .42)) * px * (.8 + .2 * Math.min(1, c.dm / 34)); this.cam.position.set(0, 0, D); this.cam.lookAt(0, 0, 0); if (this.flipTo !== null) { this.yaw += (this.flipTo - this.yaw) * (1 - Math.exp(-dt * (this.reduceMotion ? 30 : 6.5))); if (Math.abs(this.flipTo - this.yaw) < .003) { this.yaw = this.flipTo; this.flipTo = null; } this.pitch *= Math.exp(-dt * 6); }
      else if (!this.pt.size) { this.yaw += this.vy * dt; this.vy *= Math.exp(-dt * 3.2); if (Math.abs(this.vy) < 1.6) { const n = Math.round(this.yaw / Math.PI) * Math.PI; this.yaw += (n - this.yaw) * (1 - Math.exp(-dt * 3.4)); this.vy *= Math.exp(-dt * 9); } this.pitch *= Math.exp(-dt * 3); }
      this.appear = Math.min(1, this.appear + dt * 2.6); const e = 1 - (1 - this.appear) ** 3, idle = this.pt.size || this.zoom > 1.3 || this.reduceMotion ? 0 : 1, m = this.coin.mesh; m.scale.setScalar(dia / c.dm * this.zoom * (.86 + .14 * e)); m.position.set((this.ox - this.w / 2 + this.pan.x) * px, (this.h / 2 - this.oy - this.pan.y) * px, 0);
      m.quaternion.setFromEuler(new THREE.Euler(this.pitch + Math.sin(t * .8) * .07 * idle, this.yaw + Math.sin(t * .55) * .13 * idle - (1 - e) * .9, 0, 'XYZ')).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2)); const s = Math.cos(this.yaw) >= 0 ? 'a' : 'b'; if (s !== this.side) { this.side = s; this.onSide(s); } this.coin.mesh.material.uniforms.uExpo!.value = c.ph ? 1.32 : 1.08; g.render(this.scene, this.cam);
    } g.autoClear = true;
  }
}

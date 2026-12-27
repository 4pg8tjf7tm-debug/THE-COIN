/**
 * Modo de realidad aumentada: junta cámara, seguimiento, reconocimiento del suelo y arena. Es una capa sobre el juego de siempre:
 * no sabe nada de monedas ni de partidas, solo dice dónde hay suelo de verdad y lo cubre de arena.
 *  1. WebXR, si el móvil lo ofrece con profundidad o con imagen de la cámara (sin una de las dos no se distingue lo que tapa el suelo).
 *  2. Si no, la cámara del navegador, los sensores y el reconocedor de suelo que corre en el propio móvil.
 */
import * as THREE from 'three';
import type { Tier } from '../core/pacer';
import { CameraFeed, type Lens } from '../platform/camera';
import type { Orientation } from '../platform/orientation';
import { CameraTracker, type Tracker } from '../platform/tracking';
import { FSQ, type Engine } from '../render/engine';
import type { DetectorView } from '../render/detectorView';
import type { Shot } from './ground';
import { GroundSense } from './sense';
import { WebXRTracker } from './xr';
export type ArEngine = 'auto' | 'camara';
const RES: readonly [number, number][] = [[960, 540], [1280, 720], [1280, 720]];
export class ArMode {
  readonly sense: GroundSense; tracker: Tracker | null = null; feed: CameraFeed | null = null; xr: WebXRTracker | null = null; /** por qué no se ha podido usar WebXR, si procede */ note = ''; private lostT = 0; private badT = 0; private lastQ = new THREE.Quaternion(); private rt: THREE.WebGLRenderTarget | null = null; private cs = new THREE.Scene(); private cm: THREE.ShaderMaterial | null = null; private rd = false; private rdAt = 0;
  constructor(private e: Engine, private det: DetectorView, private ori: Orientation, private lens: Lens, private base: string) { this.sense = new GroundSense(base); void this.base; }
  /** @param onLens guarda el calibrado del objetivo cuando mejora */
  async start(want: ArEngine, xrOk: boolean, root: HTMLElement, onLens: () => void, view: () => void): Promise<Tracker> {
    this.sense.quality(this.e.tier); this.note = ''; this.lostT = this.badT = 0;
    if (want === 'auto' && xrOk) {
      const x = new WebXRTracker(this.e, root, true); try { view(); this.det.xr = true; await x.start(); if (!x.caps.depth && !x.caps.camera) throw new Error('sin profundidad ni imagen'); x.ground = this.sense.map; this.det.setAr(this.sense, null); x.onDepth = d => this.det.ar?.depth(d); if (x.caps.light && this.det.ar) this.det.ar.light = x.light; if (x.caps.camera) await this.sense.start().catch(() => { x.caps.camera = false; }); else this.sense.state = 'ready'; this.xr = x; return this.tracker = x; }
      catch (e) { this.note = (e as Error).message; x.stop(); this.det.xr = false; await new Promise(r => setTimeout(r, 250)); }
    }
    const f = this.feed = new CameraFeed(this.lens), t = new CameraTracker(this.ori, f); t.synced = true; t.onLens = onLens; const [w, h] = RES[this.e.tier]!; this.ori.start(); try { await f.start(w, h); await t.start(); } catch (e) { t.stop(); this.feed = null; throw e; }
    this.det.setAr(this.sense, f); if (this.det.ar) this.det.ar.light = null; void this.sense.start().catch(() => {}); return this.tracker = t;
  }
  stop() { this.sense.stop(); this.det.setAr(null, null); this.det.xr = false; if (this.xr) { this.xr.ground = null; this.xr = null; } this.feed = null; this.tracker = null; this.rd = false; }
  quality(t: Tier) { this.sense.quality(t); }
  /** Un pulso del detector. @param road el mapa dice que aquí no hay tráfico: el asfalto también es pisable @param walking el jugador se desplaza */
  tick(dt: number, road: boolean, walking: boolean) {
    const T = this.tracker; if (!T) return; const S = this.sense; S.map.road = road; const ok = T.state === 'ok' && !T.blind; this.lostT = ok ? 0 : this.lostT + dt;
    // Sin seguimiento: girar en el sitio no estropea nada, pero si además se camina lo anotado ya no está donde dice. Se retira y se vuelve a reconocer.
    if (this.lostT > .6 && walking) S.map.fade(Math.exp(-dt * 2.2)); this.det.arOn = !T.blind && (S.state === 'ready');
    if (this.xr) { S.map.centre(T.x, T.z); this.acc += dt; if (this.acc > .045) { S.map.settle(this.acc); this.acc = 0; } if (this.xr.caps.camera) this.grab(T); } else if (this.feed) S.tick(this.feed, T, dt, T.state !== 'starting');
  }
  private acc = 0;
  /** WebXR con acceso a la cámara: la imagen se reduce en la tarjeta gráfica y pasa por el mismo reconocedor. */
  private grab(T: Tracker) {
    const now = performance.now(), gl = this.e.gl, S = this.sense; if (this.rd || S.state !== 'ready' || now - this.rdAt < Math.max(S.gap, S.ms * 1.35)) return; const cam = gl.xr.getCamera().cameras[0] as (THREE.PerspectiveCamera & { viewport: THREE.Vector4 }) | undefined; if (!cam) return; const X = gl.xr as unknown as { getCameraTexture?: (c: unknown) => THREE.Texture | undefined }, ses = gl.xr.getSession(), rs = gl.xr.getReferenceSpace(), f = gl.xr.getFrame(); const v = ses && rs && f?.getViewerPose(rs)?.views[0] as (XRView & { camera?: { width: number; height: number } }) | undefined, t = v?.camera ? X.getCameraTexture?.(v.camera) : undefined; if (!v || !t) return;
    const L = S.size, a = v.camera!.width / v.camera!.height, k = (n: number) => Math.max(65, Math.round(n / 8) * 8 + 1), w = k(a > 1 ? L : L * a), h = k(a > 1 ? L / a : L); if (!this.rt || this.rt.width !== w || this.rt.height !== h) { this.rt?.dispose(); this.rt = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false }); }
    if (!this.cm) { this.cm = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, uniforms: { t: { value: null } }, vertexShader: 'out vec2 u; void main(){ u = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: 'precision highp float; in vec2 u; out vec4 o; uniform sampler2D t; void main(){ o = vec4(texture(t, vec2(u.x, 1. - u.y)).rgb, 1.); }' }); const q = new THREE.Mesh(FSQ, this.cm); q.frustumCulled = false; this.cs.add(q); }
    this.cm.uniforms.t!.value = t; const xr = gl.xr.enabled, old = gl.getRenderTarget(); gl.xr.enabled = false; gl.setRenderTarget(this.rt); gl.render(this.cs, new THREE.Camera()); gl.setRenderTarget(old); gl.xr.enabled = xr; const P = v.projectionMatrix, fx = P[0]! / 2, fy = P[5]! / 2, m = new THREE.Matrix4().makeRotationFromQuaternion(T.q).elements, c: Shot = { R: [m[0], m[1], m[2], m[4], m[5], m[6], m[8], m[9], m[10]], x: T.x, y: T.y, z: T.z, fx, fy }, M = GroundSense.matrix(T, fx, fy), dt = (now - this.rdAt) / 1000, rate = this.lastQ.angleTo(T.q) / Math.max(.02, dt); this.lastQ.copy(T.q); this.rd = true; this.rdAt = now; const px = new Uint8Array(w * h * 4);
    gl.readRenderTargetPixelsAsync(this.rt, 0, 0, w, h, px).then(() => createImageBitmap(new ImageData(new Uint8ClampedArray(px.buffer), w, h))).then(img => { this.rd = false; S.submit(img, c, M, rate); }, () => { this.rd = false; });
  }
  /** Aviso para el jugador, o cadena vacía si todo va bien. */
  hint(dt: number, sky: boolean): string {
    const S = this.sense; if (S.state === 'loading') return 'Preparando el reconocimiento del suelo…'; if (S.state === 'failed') return 'Este móvil no puede reconocer el suelo. Vuelve al modo clásico en el mapa.'; if (sky || !this.tracker || this.tracker.state !== 'ok') { this.badT = 0; return ''; } this.badT = S.map.shots > 6 && S.map.cover < .12 ? this.badT + dt : 0; return S.map.shots < 3 ? 'Mira despacio a tu alrededor, hacia el suelo.' : this.badT > 2.5 ? 'No distingo suelo despejado. Prueba en una acera ancha, una plaza o un parque.' : '';
  }
}

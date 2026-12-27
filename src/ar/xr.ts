/**
 * WebXR (Chrome en Android con ARCore): seguimiento métrico real dentro del navegador, con el fondo que pone el sistema.
 * Cada capacidad se comprueba por separado y se usa solo si el móvil la concede: apoyo en superficies (hit-test), profundidad,
 * anclas, luz ambiente e imagen de la cámara. Con lo que haya se mantiene el mismo mapa del suelo que en el modo de cámara.
 */
import * as THREE from 'three';
import type { Engine } from '../render/engine';
import { REASON, type TrackState, type Tracker } from '../platform/tracking';
import type { Depth } from '../render/arGround';
import type { GroundMap } from './ground';
export interface XrCaps { hit: boolean; depth: boolean; anchors: boolean; light: boolean; camera: boolean; }
type XF = XRFrame & { getDepthInformation?: (v: XRView) => { width: number; height: number; rawValueToMeters: number; getDepthInMeters(x: number, y: number): number } | null; getLightEstimate?: (p: unknown) => { sphericalHarmonicsCoefficients: Float32Array; primaryLightIntensity: DOMPointReadOnly } | null; createAnchor?: (p: XRRigidTransform, s: XRSpace) => Promise<{ anchorSpace: XRSpace; delete(): void }>; getHitTestResults?: (s: unknown) => { getPose(s: XRSpace): XRPose | null | undefined }[] };
/** Escalón a partir del cual se corta la arena (m) y altura a la que algo ya es un obstáculo. */ const STEP = .07, TALL = .13;
export class WebXRTracker implements Tracker {
  readonly kind = 'webxr'; readonly label = 'Realidad aumentada (WebXR)'; readonly metric = true; readonly reach = 3.2; state: TrackState = 'starting'; reason = REASON.start!; x = 0; y = 1.25; z = 0; readonly q = new THREE.Quaternion(); readonly caps: XrCaps = { hit: false, depth: false, anchors: false, light: false, camera: false }; onEnd?: () => void; /** mapa del suelo que hay que alimentar (modo de realidad aumentada) */ ground: GroundMap | null = null; onDepth?: (d: Depth) => void; readonly light = new THREE.Vector3(1, 1, 1); /** anclas movidas por el sistema */ onAnchor?: (id: string, x: number, z: number) => void;
  private s: XRSession | null = null; private lostT = 0; private stopping = false; private hit: unknown = null; private probe: unknown = null; private floor: number | null = null; private dAt = 0; private fAt = 0; private want = new Map<string, { x: number; z: number }>(); private anchors = new Map<string, { anchorSpace: XRSpace; delete(): void }>(); private buf: Float32Array | null = null;
  constructor(private e: Engine, private root: HTMLElement, private rich = false) {}
  static async available() { try { return !!(await navigator.xr?.isSessionSupported('immersive-ar')); } catch { return false; } }
  async start() {
    this.stopping = false; const init = { requiredFeatures: ['local-floor'], optionalFeatures: this.rich ? ['dom-overlay', 'hit-test', 'anchors', 'depth-sensing', 'light-estimation', 'camera-access'] : ['dom-overlay'], domOverlay: { root: this.root }, ...(this.rich ? { depthSensing: { usagePreference: ['cpu-optimized'], dataFormatPreference: ['luminance-alpha', 'float32'] } } : {}) }; const s = await navigator.xr!.requestSession('immersive-ar', init as unknown as XRSessionInit); this.s = s; const X = s as XRSession & { enabledFeatures?: string[]; requestHitTestSource?: (o: unknown) => Promise<unknown>; requestLightProbe?: () => Promise<unknown>; depthUsage?: string }; const on = (f: string) => X.enabledFeatures ? X.enabledFeatures.includes(f) : false, C = this.caps;
    if (this.rich) { C.anchors = on('anchors'); C.camera = on('camera-access'); try { C.depth = on('depth-sensing') && X.depthUsage === 'cpu-optimized'; } catch { C.depth = false; } try { const v = await s.requestReferenceSpace('viewer'); this.hit = await X.requestHitTestSource?.({ space: v }) ?? null; C.hit = !!this.hit; } catch { this.hit = null; } try { this.probe = await X.requestLightProbe?.() ?? null; C.light = !!this.probe; } catch { this.probe = null; } }
    const gl = this.e.gl; this.e.stop(); gl.xr.enabled = true; gl.xr.setReferenceSpaceType('local-floor'); await gl.xr.setSession(s);
    s.addEventListener('end', () => { gl.setAnimationLoop(null); gl.xr.enabled = false; this.s = null; this.anchors.clear(); this.state = 'lost'; this.reason = REASON.gone!; this.e.resize(); this.e.start(); if (!this.stopping) this.onEnd?.(); }); gl.setAnimationLoop((t, f) => { if (f) this.read(f as XF, t); this.e.tick(t); });
  }
  private read(f: XF, t: number) {
    const rs = this.e.gl.xr.getReferenceSpace(), p = rs && f.getViewerPose(rs); if (!p || p.emulatedPosition) { this.lostT++; if (this.lostT > 12) { this.state = 'lost'; this.reason = REASON.limited!; } return; }
    this.lostT = 0; const a = p.transform.position, o = p.transform.orientation; if (this.hit && rs) for (const h of f.getHitTestResults?.(this.hit) ?? []) { const m = h.getPose(rs)?.transform.matrix; if (m && m[5]! > .94) { const y = m[13]!; if (a.y - y > .5 && a.y - y < 2.2) { this.level(y, .06); } break; } }
    this.x = a.x; this.z = a.z; this.y = Math.max(.2, a.y - (this.floor ?? 0)); this.q.set(o.x, o.y, o.z, o.w); this.state = 'ok'; this.reason = ''; const v = p.views[0];
    if (this.caps.depth && v && t - this.dAt > 70) { this.dAt = t; try { const d = f.getDepthInformation?.(v); if (d) this.depth(d, v, t); } catch { this.caps.depth = false; } }
    if (this.probe) try { const l = f.getLightEstimate?.(this.probe); if (l) this.lit(l.sphericalHarmonicsCoefficients, l.primaryLightIntensity); } catch { this.probe = null; }
    if (rs && this.caps.anchors) { for (const [id, w] of this.want) { this.want.delete(id); f.createAnchor?.(new XRRigidTransform({ x: w.x, y: this.floor ?? 0, z: w.z }), rs).then(k => { if (this.s) this.anchors.set(id, k); }, () => {}); } for (const [id, k] of this.anchors) { const w = f.getPose(k.anchorSpace, rs)?.transform.position; if (w) this.onAnchor?.(id, w.x, w.z); } }
  }
  /** Altura común del suelo: la primera medida se toma tal cual y después se corrige poco a poco, sin saltos. */ private level(y: number, a: number) { this.floor = this.floor === null ? y : Math.abs(y - this.floor) > .45 ? this.floor + (y - this.floor) * .3 : this.floor + (y - this.floor) * a; }
  /** Sujeta un objetivo al espacio real con las anclas del sistema. */ pin(id: string, x: number, z: number) { if (this.caps.anchors) { this.anchors.get(id)?.delete(); this.anchors.delete(id); this.want.set(id, { x, z }); } }
  unpin(id: string) { this.want.delete(id); this.anchors.get(id)?.delete(); this.anchors.delete(id); }
  private lit(sh: Float32Array, p: DOMPointReadOnly) { const q = (i: number, k: number) => Math.min(1.15, Math.max(.3, ((sh[i] ?? 0) * .9 + k * .28) ** .5)); const r = q(0, p.x), g = q(1, p.y), b = q(2, p.z), m = (r + g + b) / 3, s = (c: number) => m * Math.min(1.25, Math.max(.78, (c / m) ** .6)); this.light.set(s(r), s(g), s(b)); }
  /** La profundidad sirve para tres cosas: altura del suelo, escalones y obstáculos, y tapar la arena con lo que está delante. */
  private depth(d: NonNullable<ReturnType<NonNullable<XF['getDepthInformation']>>>, v: XRView, t: number) {
    const W = Math.min(120, d.width), H = Math.round(W * d.height / d.width) || 45, B = this.buf?.length === W * H ? this.buf : this.buf = new Float32Array(W * H), P = v.projectionMatrix, M = v.transform.matrix, G = this.ground, lows: number[] = [], pts: [number, number, number, number][] = [];
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const u = (i + .5) / W, w = (j + .5) / H, z = d.getDepthInMeters(u, w); B[j * W + i] = Number.isFinite(z) && z > 0 ? z : 0; if (!G || !(z > .25 && z < 7) || (z < 1.6 && (i + j) & 1)) continue; const x = ((2 * u - 1) + P[8]!) * z / P[0]!, y = ((1 - 2 * w) + P[9]!) * z / P[5]!, X = M[0]! * x + M[4]! * y - M[8]! * z + M[12]!, Y = M[1]! * x + M[5]! * y - M[9]! * z + M[13]!, Z = M[2]! * x + M[6]! * y - M[10]! * z + M[14]!; pts.push([X, Y, Z, z]); if (z < 3.2) lows.push(Y); }
    this.onDepth?.({ w: W, h: H, d: B }); if (!G) return; if (lows.length > 60) { lows.sort((a, b) => a - b); const y = lows[lows.length >> 2]!; if (M[13]! - y > .6 && M[13]! - y < 2.2) this.level(y, .02); } if (this.floor === null) return; G.shots++; feedDepth(G, pts, this.floor, this.x, this.z, this.caps.camera); if (t - this.fAt > 300) { this.fAt = t; G.near.reachable(this.x, this.z, STEP); }
  }
  stop() { this.stopping = true; void this.s?.end().catch(() => {}); } update() {}
}
/**
 * Puntos medidos → mapa del suelo. @param keep hay además reconocimiento por imagen: la profundidad solo puede quitar arena, no ponerla
 */
export function feedDepth(G: GroundMap, pts: readonly (readonly [number, number, number, number])[], floor: number, px: number, pz: number, keep: boolean) {
  const N = G.near; G.centre(px, pz); const hit = new Map<number, { x: number; z: number; lo: number; hi: number; n: number }>();
  for (const [x, y, z] of pts) { const k = N.at(x, z); if (k < 0) continue; const h = y - floor, e = hit.get(k); if (e) { e.lo = Math.min(e.lo, h); e.hi = Math.max(e.hi, h); e.n++; } else hit.set(k, { x, z, lo: h, hi: h, n: 1 }); }
  for (const [k, e] of hit) {
    const ref = N.seen[k] ? N.h[k]! : 0, d = Math.hypot(e.x - px, e.z - pz), tol = .04 + d * .018;
    if (e.lo > ref + TALL + tol || e.hi - e.lo > STEP + .03 + d * .015) { N.conf[k]! += (0 - N.conf[k]!) * .3; if (!N.seen[k]) N.h[k] = e.lo; N.seen[k] = 1; N.wall[k] = 1; continue; }        // algo se levanta aquí
    if (Math.abs(e.lo) > .05 + d * .36) { N.conf[k]! *= .6; N.wall[k] = 1; continue; }                                                                  // pendiente de más de unos 20°, o un hueco
    N.wall[k] = 0; N.lift(e.x, e.z, Math.max(-.75, Math.min(.75, e.lo)), .22); if (N.steps(e.x, e.z, STEP + .015 + d * .012)) continue; if (N.way[k] === 2 || (N.way[k] === 0 && d > .8)) { N.conf[k]! *= .9; continue; } if (!keep) N.conf[k]! += (1 - N.conf[k]!) * .22;
  }
  let all = 0, good = 0; for (const [k, e] of hit) if (Math.hypot(e.x - px, e.z - pz) < 3) { all++; if (N.conf[k]! > .6) good++; } if (!keep && all > 20) G.cover += (good / all - G.cover) * .2;
}

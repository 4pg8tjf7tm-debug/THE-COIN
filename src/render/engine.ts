/** Un solo contexto WebGL para todo el juego. Cada vista aporta escena y cámara; solo se dibuja la activa, y solo cuando cambia algo. */
import * as THREE from 'three';
import { PROFILE, Pacer, guessTier, type Tier } from '../core/pacer';
export interface View {
  enter?(): void; leave?(): void; resize(w: number, h: number, dpr: number): void; frame(dt: number, t: number): void; /** Lógica de cada pulso, se dibuje o no. */ step?(dt: number): void;
  /** Intervalo de redibujado que necesita ahora mismo (s): 0 = todos los fotogramas, Infinity = nada ha cambiado. */ pace?(): number;
  /** Nivel de detalle y proporción de partículas */ quality?(tier: Tier, particles: number): void;
  /** La tarjeta gráfica ha perdido lo que se había calculado una sola vez */ lost?(): void;
}
export type Quality = 'auto' | 'alta' | 'media' | 'baja';
const FIX: Record<Exclude<Quality, 'auto'>, Tier> = { baja: 0, media: 1, alta: 2 };
export class Engine {
  readonly gl: THREE.WebGLRenderer; view: View | null = null; w = 1; h = 1; dpr = 1; private raf = 0; private last = 0; private drawn = 0; private busy = false; private _q: Quality = 'auto'; readonly pacer: Pacer; readonly gpu: string; onFrame: ((dt: number, t: number) => void) | null = null; paused = false; /** fotogramas dibujados de verdad */ frames = 0; private applied = '';
  constructor(readonly canvas: HTMLCanvasElement, readonly views: () => View[] = () => []) {
    // El suavizado de bordes solo se puede elegir al crear el contexto: en los móviles modestos se prescinde de él.
    const probe = Engine.probe(), nav = navigator as Navigator & { deviceMemory?: number }; this.gpu = probe; const tier = guessTier({ ...(nav.deviceMemory ? { memory: nav.deviceMemory } : {}), cores: nav.hardwareConcurrency, gpu: probe, touch: matchMedia('(pointer: coarse)').matches, dpr: devicePixelRatio }); this.pacer = new Pacer(tier);
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: tier > 0, alpha: true, /* WebXR necesita transparencia; el resto de vistas pinta siempre opaco */ powerPreference: 'high-performance', stencil: true }); this.gl.toneMapping = THREE.NoToneMapping; this.gl.setClearColor(0x0f2927, 1); this.gl.autoClear = true; this.gl.debug.checkShaderErrors = import.meta.env.DEV; this.gl.info.autoReset = false;
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.stop(); }); canvas.addEventListener('webglcontextrestored', () => { this.views().forEach(v => v.lost?.()); this.start(); });
  }
  private static probe() { try { const c = document.createElement('canvas'); c.width = c.height = 1; const g = c.getContext('webgl2') ?? c.getContext('webgl'); if (!g) return ''; const x = g.getExtension('WEBGL_debug_renderer_info'), s = String(g.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : g.RENDERER)); g.getExtension('WEBGL_lose_context')?.loseContext(); return s; } catch { return ''; } }
  get quality() { return this._q; } set quality(q: Quality) { this._q = q; if (q !== 'auto') this.pacer.setTier(FIX[q], true); else if (this.pacer.fixed) this.pacer.setTier(this.pacer.tier, false); }
  get tier() { return this.pacer.tier; } get scale() { return this.pacer.scale; } get fps() { return this.pacer.fps; } get maxDpr() { return Math.min(devicePixelRatio || 1, PROFILE[this.pacer.tier].dpr); }
  /** Cambiar de tamaño borra el lienzo: con el bucle en marcha se deja para el principio del próximo fotograma y así no parpadea. */
  resize() { if (this.raf) { this.redo = true; this.drawn = -1e9; } else this.fit(); } private redo = false;
  private fit() {
    this.redo = false; const p = this.canvas.parentElement!; this.w = Math.max(1, p.clientWidth); this.h = Math.max(1, p.clientHeight); this.dpr = Math.max(.5, this.maxDpr * this.pacer.scale); const k = `${this.pacer.tier}|${this.pacer.particles}`; if (k !== this.applied) { this.applied = k; this.views().forEach(v => v.quality?.(this.pacer.tier, this.pacer.particles)); }
    if (!this.gl.xr.isPresenting) { this.gl.setPixelRatio(this.dpr); this.gl.setSize(this.w, this.h, false); } this.view?.resize(this.w, this.h, this.dpr); this.drawn = -1e9;
  }
  set(v: View | null) { if (this.view === v) return; this.view?.leave?.(); this.view = v; this.busy = false; if (v) { this.pacer.enter(v); v.enter?.(); this.fit(); } this.drawn = -1e9; }
  /** Pide un fotograma aunque la vista esté en reposo. */ wake() { this.drawn = -1e9; }
  start() { if (!this.raf && !this.gl.xr.isPresenting) { this.last = this.pulse = performance.now(); this.pacer.calm(); this.busy = false; this.raf = requestAnimationFrame(this.loop); } }
  stop() { cancelAnimationFrame(this.raf); this.raf = 0; }
  private pulse = 0; private loop = (t: number) => { this.raf = requestAnimationFrame(this.loop); const ms = t - this.pulse; if (ms <= 0) return; this.pulse = t; if (this.pacer.due(ms)) this.tick(t); };
  /** Un paso: lógica siempre; dibujo solo si la vista lo necesita. */
  tick(t: number) {
    const raw = (t - this.last) / 1000, dt = Math.min(.1, Math.max(.001, raw)); this.last = t; if (this.redo) this.fit(); this.onFrame?.(dt, t / 1000); const v = this.view; if (!v || this.paused) { this.busy = false; return; }
    v.step?.(dt); const pace = v.pace?.() ?? 0, gap = (t - this.drawn) / 1000; if (this.drawn >= 0 && pace > 0 && gap < pace - .004) { this.busy = false; return; }
    this.gl.info.reset(); v.frame(Math.min(.25, pace > 0 && gap < 1 ? gap : dt), t / 1000); this.drawn = t; this.frames++;
    // solo cuentan los fotogramas seguidos: los de reposo no dicen nada de lo que el móvil puede dar
    if (this.busy && pace === 0 && this.pacer.frame(raw)) this.resize(); this.busy = pace === 0;
  }
}
export const FSQ = (() => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); return g; })();
export const ease = { out: (t: number) => 1 - (1 - t) ** 3, inout: (t: number) => t < .5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2, back: (t: number) => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2 };

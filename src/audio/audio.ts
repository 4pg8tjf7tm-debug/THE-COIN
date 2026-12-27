/**
 * Sonido 100 % sintetizado (sin archivos ni licencias). La arena es ruido granular continuo gobernado por la velocidad y
 * la masa que mueve el dedo de verdad, no una muestra que se repite.
 */
import { clamp } from '../core/geo';
import type { Voice } from '../data/rigs';
type AC = AudioContext;
export type UiSound = 'tap' | 'tab' | 'step' | 'open' | 'close' | 'on' | 'off' | 'ok' | 'go' | 'miss' | 'note' | 'back';
const UI_RANK: Record<UiSound, number> = { note: 0, tap: 1, back: 1, step: 2, tab: 3, close: 4, open: 5, miss: 6, ok: 7, on: 8, off: 8, go: 9 };
export class GameAudio {
  ctx: AC | null = null; private master!: GainNode; private fx!: GainNode; private amb!: GainNode; private verb!: ConvolverNode; private noise!: AudioBuffer; private grains!: AudioBuffer; volume = .8; private want = 0;
  private sand: { src: AudioBufferSourceNode; bp: BiquadFilterNode; hp: BiquadFilterNode; g: GainNode; g2: GainNode; bp2: BiquadFilterNode; src2: AudioBufferSourceNode } | null = null; private slide: { g: GainNode; f: BiquadFilterNode } | null = null; private ambN: AudioNode[] = []; private musicOn = true; private lastTick = 0;
  /** Debe llamarse desde un gesto: los navegadores no dejan sonar antes. */
  unlock() {
    this.session(); if (this.ctx) { if (this.ctx.state !== 'running') void this.ctx.resume().catch(() => {}); return; } const C = window.AudioContext ?? (window as any).webkitAudioContext; if (!C) return; let c: AC; try { c = this.ctx = new C({ latencyHint: 'interactive' }); } catch { return; }
    const lim = c.createDynamicsCompressor(); lim.threshold.value = -10; lim.ratio.value = 8; lim.attack.value = .003; lim.release.value = .12; lim.connect(c.destination); this.master = c.createGain(); this.master.gain.value = this.volume ** 1.6; this.master.connect(lim); this.fx = c.createGain(); this.fx.connect(this.master); this.amb = c.createGain(); this.amb.gain.value = 0; this.amb.connect(this.master);
    const R = c.sampleRate; this.noise = c.createBuffer(1, R * 4, R); { const d = this.noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
    this.grains = c.createBuffer(1, R * 5, R); { const d = this.grains.getChannelData(0), n = 5200; for (let k = 0; k < n; k++) { const at = Math.floor(Math.random() * (d.length - 700)), L = 40 + Math.random() * 380, a = Math.random() ** 3 * .9 + .08, f = .12 + Math.random() * .5; let y = 0; for (let i = 0; i < L; i++) { y += (Math.random() * 2 - 1 - y) * f; d[at + i]! += y * a * Math.exp(-i / L * 5); } } let m = 0; for (const v of d) m = Math.max(m, Math.abs(v)); for (let i = 0; i < d.length; i++) d[i]! /= m; }
    const ir = c.createBuffer(2, R * 2.2, R); for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); let lp = 0; for (let i = 0; i < d.length; i++) { const t = i / R; lp += ((Math.random() * 2 - 1) - lp) * (.6 * Math.exp(-t * 1.6) + .06); d[i] = lp * Math.exp(-t * 2.9) * (t < .012 ? t / .012 : 1); } } this.verb = c.createConvolver(); this.verb.buffer = ir; const vg = c.createGain(); vg.gain.value = .5; this.verb.connect(vg).connect(this.master); this.startSand(); this.ambient(this.musicOn);
  }
  /** iPhone: con volumen, el juego suena aunque el interruptor de silencio esté puesto; a cero, no corta la música que lleves. */
  private session() { const s = (navigator as any).audioSession; if (s) try { s.type = this.volume > 0 ? 'playback' : 'ambient'; } catch {} }
  setVolume(v: number) { this.volume = v; this.session(); if (this.ctx) this.master.gain.setTargetAtTime(v ** 1.6, this.ctx.currentTime, .03); }
  suspend() { void this.ctx?.suspend().catch(() => {}); } resume() { if (this.ctx?.state === 'suspended') void this.ctx.resume().catch(() => {}); }
  private env(g: GainNode, t: number, a: number, pk: number, d: number) { g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(pk, t + a); g.gain.exponentialRampToValueAtTime(.0001, t + a + d); }
  private tone(f: number, t: number, a: number, pk: number, d: number, type: OscillatorType = 'sine', wet = 0, f2?: number) { const c = this.ctx!, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + a + d); this.env(g, t, a, pk, d); o.connect(g); g.connect(this.fx); if (wet) { const w = c.createGain(); w.gain.value = wet; g.connect(w).connect(this.verb); } o.start(t); o.stop(t + a + d + .05); o.onended = () => { o.disconnect(); g.disconnect(); }; }
  // ---- detector
  /** Reloj del audio, o null si aún no puede sonar (sin desbloquear o suspendido). */ get clock() { return this.ctx && this.ctx.state === 'running' ? this.ctx.currentTime : null; }
  /** Lo que tarda el sonido en salir por el altavoz (s): la vibración espera lo mismo para ir a la par. */ get latency() { const c = this.ctx as (AC & { outputLatency?: number }) | null; return c ? Math.min(.2, c.outputLatency || c.baseLatency || 0) : 0; }
  /**
   * Pitido programado en un instante exacto. Con más señal sube el tono, gana cuerpo y se acorta el ataque; justo encima cambia
   * de timbre: dos notas agudas alternas, imposibles de confundir con la aproximación. No varía con la moneda;
   * el detector equipado solo cambia el timbre.
   */
  beep(at: number, s: number, on = false, alt = false) {
    if (!this.ctx) return; const c = this.ctx, V = this.voice, t = Math.max(at, c.currentTime + .001), k = clamp(s, 0, 1), f = (on ? (alt ? 1568 : 1175) : 420 + 560 * Math.pow(k, .8)) * V.pitch, d = (on ? .1 : .05 + .045 * k) * (.7 + .3 * V.soft), lp = c.createBiquadFilter(), g = c.createGain(), o = c.createOscillator(), part = (m: number, a: number, cents = 0) => { const q = c.createOscillator(), w = c.createGain(); q.frequency.value = f * m; q.detune.value = cents; w.gain.value = a; q.connect(w).connect(lp); q.start(t); q.stop(t + d + .1); };
    o.type = on ? 'square' : 'triangle'; o.frequency.setValueAtTime(f * (on ? 1 : .985), t); if (!on) o.frequency.linearRampToValueAtTime(f, t + .02); part(2.01, (on ? .2 : .12 + k * .26) * V.h2 / .18); if (V.h3 > .01) part(3.01, V.h3 * (on ? 1 : .6 + k), 4); lp.type = 'lowpass'; lp.frequency.value = on ? 3400 : 1500 + k * 2600; this.env(g, t, .005 * V.soft, on ? .15 : .11 + .2 * k, d); o.connect(lp); lp.connect(g).connect(this.fx); o.start(t); o.stop(t + d + .1); o.onended = () => { g.disconnect(); lp.disconnect(); };
  }
  /** Timbre del detector equipado. Cambia el color del sonido, no lo que cuenta. */ voice: Voice = { pitch: 1, h2: .18, h3: .06, soft: 1 };
  /** Muestra del timbre al elegir un detector: cuatro pitidos acercándose y el de encima. */ sample(v: Voice) { if (!this.ctx) return; const old = this.voice, t = this.ctx.currentTime + .03; this.voice = v; [.15, .4, .68, .95].forEach((s, i) => this.beep(t + i * .17, s)); this.beep(t + .7, 1, true); this.beep(t + .82, 1, true, true); this.voice = old; }
  // ---- cofre
  private hingeAt = 0; private hingeN = 0;
  /** Bisagra que chirría: pequeños tirones de metal cuya altura sigue la velocidad de la tapa. */
  hinge(v: number) { if (!this.ctx) return; const c = this.ctx, t = c.currentTime, k = clamp(Math.abs(v) / 2.4, 0, 1); if (k < .03 || t - this.hingeAt < .034 + (1 - k) * .09) return; this.hingeAt = t; this.hingeN = (this.hingeN + 1) % 7; const f = 250 + k * 330 + this.hingeN * 13 + Math.random() * 46, o = c.createOscillator(), b = c.createBiquadFilter(), g = c.createGain(); o.type = 'sawtooth'; o.frequency.setValueAtTime(f, t); o.frequency.linearRampToValueAtTime(f * (1.07 + .1 * Math.random()), t + .07); b.type = 'bandpass'; b.frequency.value = f * 3.1; b.Q.value = 7; this.env(g, t, .008, .13 + .1 * k, .085); o.connect(b).connect(g).connect(this.fx); o.start(t); o.stop(t + .14); o.onended = () => g.disconnect(); if (Math.random() < .3) this.tone(120 + k * 40, t, .004, .05, .07, 'triangle', .1); }
  /** Cerradura que salta, tapa que cae o que llega arriba. */
  lid(k: 'lock' | 'shut' | 'open') { if (!this.ctx) return; const t = this.ctx.currentTime + .002, thump = (d: number, f: number, pk: number) => { this.tone(f, t + d, .002, pk, .2, 'sine', .2, f * .55); this.wood(t + d, .42, pk * .9); }; if (k === 'lock') { this.click(3100, .06, .02); this.tone(1480, t, .001, .08, .09, 'square', .15); this.tone(2210, t + .05, .001, .09, .3, 'triangle', .35); thump(.055, 150, .2); this.clink(t + .06, 1240, .1); } else if (k === 'shut') { thump(0, 92, .34); this.clink(t + .02, 960, .07); this.swish(t, 1500, 500, .2, .08); } else { thump(0, 120, .2); this.swish(t, 2600, 800, .5, .16); } }
  /** Las monedas de un cofre asentándose. */ hoard(n: number) { if (!this.ctx) return; const t = this.ctx.currentTime + .05; for (let i = 0; i < Math.min(26, n * 2); i++) this.clink(t + Math.random() ** 1.7 * 1.1, 1700 + Math.random() * 1900, .02 + Math.random() * .035); }
  lock() { if (!this.ctx) return; const t = this.ctx.currentTime; this.tone(784, t, .005, .16, .16, 'triangle', .2); this.tone(1175, t + .09, .005, .17, .3, 'triangle', .3); }
  power(on: boolean) { if (!this.ctx) return; const t = this.ctx.currentTime; this.tone(on ? 330 : 520, t, .01, .09, .16, 'sine', .1, on ? 560 : 300); }
  lost() { if (!this.ctx) return; const t = this.ctx.currentTime; this.tone(300, t, .01, .09, .18, 'sine', .1, 210); this.tone(240, t + .16, .01, .08, .24, 'sine', .1, 170); }
  // ---- menús
  private uiK: UiSound | null = null; private uiV = 0;
  /**
   * Sonido de la interfaz. Un mismo toque puede pulsar, cerrar una hoja y abrir otra: se piden todos y suena solo el que más dice.
   * Materiales del juego: madera de la bandeja, arena y monedas; nada de pitidos, que son del detector.
   */
  ui(k: UiSound, v = 0) { if (!this.ctx || (k === 'note' && this.clock === null)) return; if (this.uiK) { if (UI_RANK[k] > UI_RANK[this.uiK]) { this.uiK = k; this.uiV = v; } return; } this.uiK = k; this.uiV = v; setTimeout(() => { const s = this.uiK!, x = this.uiV; this.uiK = null; this.playUi(s, x); }, 0); }
  private playUi(k: UiSound, v: number) {
    const c = this.ctx; if (!c) return; const t = c.currentTime + .004, n = (f: number, d: number, pk: number, l = .16, w = .22) => { this.tone(f, t + d, .003, pk, l, 'triangle', w); this.tone(f * 2.76, t + d, .001, pk * .22, l * .4, 'sine', w); };
    switch (k) {
      case 'tap': this.wood(t, 1, .11); break; case 'tab': this.wood(t, 1.12 * 2 ** ([0, 2, 4, 7, 9, 12, 14][v % 7]! / 12), .11); break; case 'step': this.wood(t, .9 + v * .7, .07); break;
      case 'open': this.swish(t, 700, 2600, .16, .1); n(392, .01, .06); n(587.3, .075, .07, .3, .35); break;
      case 'close': this.swish(t, 2300, 650, .15, .085); n(523.3, 0, .055, .12); n(349.2, .065, .06, .2, .3); break;
      case 'on': this.wood(t, 1.2, .1); n(587.3, .02, .065); n(880, .085, .075, .26, .35); break; case 'off': this.wood(t, .85, .1); n(587.3, .02, .06); n(392, .085, .06, .2, .3); break;
      case 'ok': this.wood(t, .8, .14); this.clink(t + .012, 2350, .085); n(659.3, .02, .06, .22, .35); break;
      case 'go': this.wood(t, .7, .15); this.swish(t, 500, 3000, .34, .1); [293.7, 440, 587.3, 880].forEach((f, i) => n(f, .03 + i * .06, .055 + i * .008, .3, .4)); break;
      case 'miss': this.wood(t, .55, .16); this.tone(196, t + .01, .004, .09, .16, 'sine', .15, 147); break;
      case 'note': n(784, 0, .05, .22, .4); n(1046.5, .08, .045, .34, .5); break;
      case 'back': this.wood(t, .8, .1); break;
    }
  }
  /** Golpe seco de madera: ruido filtrado y un cuerpo grave que cae. */
  private wood(t: number, k: number, pk: number) { const c = this.ctx!, s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; b.type = 'bandpass'; b.frequency.value = 1900 * k; b.Q.value = 2.2; this.env(g, t, .001, pk * 3.2, .032); s.connect(b).connect(g).connect(this.fx); s.start(t, Math.random() * 3, .1); s.onended = () => g.disconnect(); this.tone(430 * k, t, .001, pk, .06, 'sine', .08, 250 * k); }
  /** Arena que corre bajo una hoja al abrirse o cerrarse. */
  private swish(t: number, f0: number, f1: number, d: number, pk: number) { const c = this.ctx!, s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.grains; s.playbackRate.value = 1.2; b.type = 'bandpass'; b.Q.value = .8; b.frequency.setValueAtTime(f0, t); b.frequency.exponentialRampToValueAtTime(f1, t + d); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(pk * 3, t + d * .4); g.gain.exponentialRampToValueAtTime(.0001, t + d * 1.7); s.connect(b).connect(g).connect(this.fx); s.start(t, Math.random() * 4, d * 1.8); s.onended = () => g.disconnect(); }
  /** Dos monedas que se tocan. */
  private clink(t: number, f: number, pk: number) { [[1, 1, .5], [1.483, .6, .36], [2.31, .45, .24], [3.17, .3, .15]].forEach(([m, a, d]) => this.tone(f * m!, t, .001, pk * a!, d!, 'sine', .3)); }
  /** El botín cayendo en la bandeja: más monedas cuanto más tienes, hasta ocho. */
  coins(n: number) { if (!this.ctx) return; const t = this.ctx.currentTime + .12, k = Math.min(8, Math.max(1, Math.round(Math.sqrt(n) * 1.6))); for (let i = 0; i < k; i++) this.clink(t + i * .075 + Math.random() * .03, 1900 + Math.random() * 1500, .045 + .02 * (i === k - 1 ? 1 : Math.random())); }
  /** Entrada al juego: la moneda cae a los `fall` s y suena el acorde de la casa. */
  intro(fall = 1.18) {
    if (!this.ctx) return; const t = this.ctx.currentTime + .02; this.swish(t, 380, 3200, .3, .2); this.tone(196, t + .08, .02, .1, .42, 'sine', .2, 587); const n = 9; for (let i = 0; i < n; i++) { const u = i / (n - 1); this.tone(2100 + 900 * Math.sin(u * Math.PI), t + .16 + u * (fall - .28), .004, .016 + .022 * Math.sin(u * Math.PI), .09, 'sine', .5); }
    const L = t + fall; this.clink(L, 1980, .17); this.clink(L + .012, 2790, .09); this.wood(L, .5, .2); this.swish(L, 2600, 700, .3, .14); this.clink(L + .17, 2130, .07); this.clink(L + .27, 2220, .04);
    [196, 293.66, 392, 493.88, 587.33].forEach((f, i) => { this.tone(f, L + .06 + i * .07, .012, .1 - i * .008, 1.7, 'triangle', .55); this.tone(f * 2, L + .06 + i * .07, .008, .03, 1.2, 'sine', .6); }); this.tone(98, L + .04, .05, .13, 1.8, 'sine', .3); [1174.7, 1568, 1975.5, 2349.3].forEach((f, i) => this.tone(f, L + .5 + i * .085, .004, .024, .8, 'sine', .8));
  }
  tap() { if (!this.ctx) return; const t = performance.now(); if (t - this.lastTick < 40) return; this.lastTick = t; this.click(2600, .035, .05); } private click(f: number, pk: number, d: number) { const c = this.ctx!, t = c.currentTime, s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; b.type = 'bandpass'; b.frequency.value = f; b.Q.value = 3; this.env(g, t, .001, pk * 4, d); s.connect(b).connect(g).connect(this.fx); s.start(t, Math.random() * 3, d + .1); s.onended = () => g.disconnect(); }
  // ---- arena
  private startSand() {
    const c = this.ctx!; const src = c.createBufferSource(), src2 = c.createBufferSource(), hp = c.createBiquadFilter(), bp = c.createBiquadFilter(), bp2 = c.createBiquadFilter(), g = c.createGain(), g2 = c.createGain(); src.buffer = this.grains; src.loop = true; src2.buffer = this.noise; src2.loop = true; hp.type = 'highpass'; hp.frequency.value = 420; bp.type = 'peaking'; bp.frequency.value = 2400; bp.Q.value = .7; bp.gain.value = 7; bp2.type = 'bandpass'; bp2.frequency.value = 2100; bp2.Q.value = .55; g.gain.value = g2.gain.value = 0;
    src.connect(hp).connect(bp).connect(g).connect(this.fx); src2.connect(bp2).connect(g2).connect(this.fx); src.start(0, Math.random() * 4); src2.start(0, Math.random() * 3); this.sand = { src, bp, hp, g, g2, bp2, src2 }; const s3 = c.createBufferSource(), f = c.createBiquadFilter(), g3 = c.createGain(); s3.buffer = this.grains; s3.loop = true; s3.playbackRate.value = .72; f.type = 'lowpass'; f.frequency.value = 2600; g3.gain.value = 0; s3.connect(f).connect(g3).connect(this.fx); s3.start(0, 2.1); this.slide = { g: g3, f };
  }
  /** @param speed mm/s del dedo @param moved mm³ desplazados en este fotograma */
  scrape(speed: number, moved: number) {
    if (!this.ctx || !this.sand) return; const t = this.ctx.currentTime, S = this.sand, v = clamp(speed / 320, 0, 1), m = clamp(moved / 260, 0, 1); this.want = speed <= 0 ? 0 : Math.pow(v, .7) * (.35 + .65 * Math.sqrt(m)); const up = this.want > 0; S.g.gain.setTargetAtTime(this.want * .85, t, up ? .018 : .05); S.g2.gain.setTargetAtTime(this.want * (.045 + .1 * v), t, up ? .02 : .06);
    if (up) { S.src.playbackRate.setTargetAtTime(.62 + v * .85 + Math.random() * .08, t, .05); S.bp.frequency.setTargetAtTime(1500 + v * 2600, t, .05); S.bp2.frequency.setTargetAtTime(1300 + v * 2800, t, .05); S.hp.frequency.setTargetAtTime(280 + v * 420, t, .06); }
  }
  /** Derrumbes de los bordes: cola suave que se apaga sola. */ slides(rate: number) { if (!this.ctx || !this.slide) return; const k = clamp(rate / 900, 0, 1); this.slide.g.gain.setTargetAtTime(k * .3, this.ctx.currentTime, k > 0 ? .05 : .16); }
  /** El dedo toca metal bajo la arena. */ metal(k = 1) { if (!this.ctx) return; const t = this.ctx.currentTime, f = 2300 + Math.random() * 260; [1, 1.62, 2.37].forEach((m, i) => this.tone(f * m, t, .001, .05 * k / (i + 1), .22 / (i + 1), 'sine', .15)); this.click(5200, .03 * k, .03); }
  /** Tintineo según el diámetro: una moneda grande suena más grave. */
  ring(dm: number, k = 1) { if (!this.ctx) return; const t = this.ctx.currentTime, f = 5200 * Math.pow(20 / Math.max(10, dm), .8) * (.97 + Math.random() * .06); [[1, .1, 1.5], [1.51, .055, 1.05], [2.32, .04, .7], [2.98, .025, .45]].forEach(([m, a, d]) => { if (f * m! < 15000) this.tone(f * m! * .5, t, .001, a! * k, d!, 'sine', .35); }); this.click(6000, .05 * k, .025); }
  pour() { if (!this.ctx) return; const c = this.ctx, t = c.currentTime, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.grains; s.playbackRate.value = 1.25; f.type = 'highpass'; f.frequency.setValueAtTime(700, t); f.frequency.linearRampToValueAtTime(2600, t + 1.2); this.env(g, t, .03, .5, 1.3); s.connect(f).connect(g).connect(this.fx); s.start(t, Math.random() * 3, 1.6); s.onended = () => g.disconnect(); }
  /** Descubrimiento: más voces cuanto más rara. */
  reveal(r: number) { if (!this.ctx) return; const t = this.ctx.currentTime + .02, root = [392, 392, 440, 440, 466.16, 466.16, 523.25][r]!, ch = [[1, 1.5], [1, 1.25, 1.5], [1, 1.25, 1.5, 2], [1, 1.26, 1.5, 2, 2.52], [1, 1.19, 1.5, 2, 2.38, 3], [1, 1.26, 1.5, 1.89, 2.52, 3], [1, 1.26, 1.5, 2, 2.52, 3, 4]][r]!; ch.forEach((m, i) => { const at = t + i * (r > 3 ? .11 : .075); this.tone(root * m, at, .01, .11, 1.1 + r * .22, 'triangle', .5); this.tone(root * m * 2, at, .006, .035, .8 + r * .1, 'sine', .6); }); if (r >= 3) { this.tone(root / 2, t, .3, .1, 1.6 + r * .3, 'sine', .4); this.tone(root / 4, t, .4, .1, 1.8 + r * .3, 'triangle', .3); } if (r >= 4) for (let i = 0; i < 10 + r * 4; i++) this.tone(root * [2, 3, 4, 5, 6][i % 5]! * (1 + Math.random() * .004), t + .5 + i * .07 + Math.random() * .05, .004, .018, .5, 'sine', .8); }
  // ---- ambiente
  ambient(on: boolean) {
    this.musicOn = on; if (!this.ctx) return; const c = this.ctx, t = c.currentTime; if (!this.ambN.length && on) { const s = c.createBufferSource(), lp = c.createBiquadFilter(), g = c.createGain(), l = c.createOscillator(), lg = c.createGain(); s.buffer = this.noise; s.loop = true; s.playbackRate.value = .5; lp.type = 'lowpass'; lp.frequency.value = 340; g.gain.value = .11; l.frequency.value = .07; lg.gain.value = .055; l.connect(lg).connect(g.gain); s.connect(lp).connect(g).connect(this.amb); s.start(); l.start(); [98, 146.8, 196, 293.7].forEach((f, i) => { const o = c.createOscillator(), q = c.createGain(), m = c.createOscillator(), mg = c.createGain(); o.type = 'sine'; o.frequency.value = f * (1 + (i % 2 ? .0015 : -.0015)); q.gain.value = .012; m.frequency.value = .031 + i * .017; mg.gain.value = .011; m.connect(mg).connect(q.gain); o.connect(q).connect(this.amb); o.start(); m.start(); this.ambN.push(o, m); }); this.ambN.push(s, l); }
    this.amb.gain.setTargetAtTime(on ? this.duck : 0, t, .8);
  }
  private duck = .8; /** El ambiente se aparta cuando hay que oír el detector o la arena. */ setDuck(k: number) { this.duck = k; if (this.ctx && this.musicOn) this.amb.gain.setTargetAtTime(k, this.ctx.currentTime, .5); }
}

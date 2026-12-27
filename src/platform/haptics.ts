import { env, native } from './env'; import { canThumb, ThumbHaptics } from './thumbHaptics';
export class Haptics {
  on = true; private last = 0; private direct = !!native || (typeof navigator !== 'undefined' && 'vibrate' in navigator);
  /** iPhone en Safari: solo vibra con el pulgar apoyado en la pantalla. */ readonly thumb = !this.direct && canThumb(env.ios) ? new ThumbHaptics() : null; readonly supported = this.direct || !!this.thumb;
  /** Conviene recordar que hay que apoyar el pulgar: aún no lo ha hecho en esta sesión. */ get askThumb() { return !!this.thumb && this.on && this.thumb.used < 3; }
  private go(p: number | number[], gap = 0) { if (!this.on) return; const t = performance.now(); if (t - this.last < gap) return; this.last = t; try { if (this.thumb) this.thumb.play(p); else if (native) native.vibrate(JSON.stringify(Array.isArray(p) ? p : [p])); else navigator.vibrate?.(p); } catch { /* sin motor de vibración */ } }
  /** Golpe de un pitido: de un roce a lo lejos a un golpe pleno al lado; justo encima, casi continuo. */
  static pulse(s: number, on: boolean) { return on ? 85 : Math.round(16 + 36 * Math.min(1, Math.max(0, s)) ** .7); }
  /** @param wait ms hasta que suene el pitido correspondiente */
  beep(s: number, on = false, wait = 0) { const f = () => this.go(Haptics.pulse(s, on), 30); if (wait < 4) f(); else { const id = setTimeout(() => { this.due.delete(id); f(); }, wait); this.due.add(id); } } private due = new Set<ReturnType<typeof setTimeout>>();
  lock() { this.hush(); this.go([45, 45, 45, 45, 130]); this.last += 320; } private hush() { this.due.forEach(clearTimeout); this.due.clear(); } tap() { this.go(7, 30); }
  /** el dedo roza metal bajo la arena */ metal() { this.go([10, 30, 16]); } ready() { this.go([12, 40, 12]); } lift() { this.go(24); }
  /** la tapa del cofre: traqueteo de la bisagra, golpe de la cerradura y del tope */ hinge(v: number) { if (v > .06) this.go(Math.round(5 + v * 7), 70); } lid(k: 'lock' | 'shut' | 'open') { this.go(k === 'lock' ? [18, 40, 34] : k === 'shut' ? 46 : [30, 30, 14]); }
  reveal(r: number) { this.go(r >= 5 ? [30, 50, 40, 50, 70, 60, 120] : r >= 3 ? [24, 50, 34, 50, 60] : [20, 50, 30]); } stop() { this.hush(); this.thumb?.stop(); try { if (!native) navigator.vibrate?.(0); } catch { /* nada */ } }
}

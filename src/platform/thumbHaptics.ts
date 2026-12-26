/**
 * Vibración en Safari para iPhone. No hay `navigator.vibrate`, pero los interruptores del sistema dan un golpe al cambiar de lado:
 *  - con el dedo apoyado encima, cada vez que el dedo queda en la otra mitad. Aquí el que se mueve es el interruptor: se coloca del
 *    revés con cada pitido y el siguiente movimiento del dedo, por mínimo que sea, lo acciona;
 *  - accionado por programa, solo durante el segundo siguiente a un toque (hasta iOS 26.4).
 * No pinta nada (`appearance: none`): el interruptor ocupa toda la zona y redibujarlo con cada golpe costaría fotogramas.
 */
const WARM = 225, /** Un golpe que llega más tarde ya no va con su pitido. */ LATE = 260, TOUCH = 900;
const mk = () => { const s = document.createElement('input'); s.type = 'checkbox'; s.setAttribute('switch', ''); s.setAttribute('aria-hidden', 'true'); s.tabIndex = -1; s.addEventListener('click', e => e.stopPropagation()); return s; };
export const canThumb = (ios: boolean) => ios && typeof document !== 'undefined' && 'switch' in document.createElement('input');
class Pad {
  private sw!: HTMLInputElement; private box = document.createElement('div'); private id: number | null = null; private side = false; private pend = 0; private t0 = 0; private want = false;
  constructor(host: HTMLElement, private p: ThumbHaptics) {
    const b = this.box; b.className = 'hpad'; b.hidden = true; this.renew(); host.append(b);
    b.addEventListener('touchstart', e => { if (e.targetTouches.length !== 1) return; const t = e.changedTouches[0]!; this.id = t.identifier; this.t0 = performance.now(); this.pend = 0; }, { passive: true });
    b.addEventListener('touchmove', e => this.move(e), { passive: true, capture: true });
    for (const k of ['touchend', 'touchcancel'] as const) b.addEventListener(k, e => this.up(e), { passive: false });
  }
  /** Con un dedo encima no se quita ni se cambia: Safari perdería el toque y el juego se quedaría sin saber cuándo se levanta. */
  enable(v: boolean) { this.want = v; if (this.id === null) this.box.hidden = !v; }
  get held() { return this.id !== null; } get time() { return this.id === null ? 0 : (performance.now() - this.t0) / 1000; }
  hit() { if (this.id === null) return false; if (!this.pend) { this.pend = performance.now(); this.place(!this.side); } return true; }
  drop() { if (this.pend) { this.pend = 0; this.place(!this.side); } }
  private place(v: boolean) { this.side = v; this.sw.style.left = v ? '-286%' : '-14%'; this.sw.getBoundingClientRect(); }
  private renew() { const n = mk(); if (this.sw) this.sw.replaceWith(n); else this.box.append(n); this.sw = n; this.side = false; n.style.left = '-14%'; }
  /** Va antes que la respuesta de Safari a este mismo movimiento. */
  private move(e: TouchEvent) { if (this.id === null || ![...e.changedTouches].some(t => t.identifier === this.id)) return; const n = performance.now(); if (n - this.t0 < WARM) return; if (!this.pend) return; if (n - this.pend > LATE) this.drop(); else { this.pend = 0; this.p.hits++; } }
  private up(e: TouchEvent) { if (e.targetTouches.length) { if ([...e.changedTouches].some(t => t.identifier === this.id)) this.pend = 0; return; } if (e.cancelable) e.preventDefault(); if (this.id !== null) this.p.total += this.time; this.id = null; this.pend = 0; setTimeout(() => { if (this.id === null) { this.renew(); this.box.hidden = !this.want; } }, 60); }
}
export class ThumbHaptics {
  private pads: Pad[] = []; private lab: HTMLLabelElement | null = null; private tapped = -1e9; private due = new Set<ReturnType<typeof setTimeout>>();
  /** Golpes dados y segundos con el dedo puesto en esta sesión. */ hits = 0; total = 0; get used() { return this.pads.reduce((s, p) => s + p.time, this.total); }
  constructor() { addEventListener('click', e => { if (e.isTrusted && !this.lab?.contains(e.target as Node)) this.tapped = performance.now(); }, true); }
  attach(...hosts: HTMLElement[]) { for (const h of hosts) this.pads.push(new Pad(h, this)); }
  enable(v: boolean) { for (const p of this.pads) p.enable(v); if (!v) this.stop(); }
  get held() { return this.pads.some(p => p.held); }
  /** Patrón de vibración → un golpe al principio de cada tramo encendido. */
  play(p: number | number[]) { const l = Array.isArray(p) ? p : [p]; let t = 0; for (let i = 0; i < l.length; i += 2) { if (!t) this.tick(); else { const id = setTimeout(() => { this.due.delete(id); this.tick(); }, t); this.due.add(id); } t += l[i]! + (l[i + 1] ?? 0); } }
  stop() { this.due.forEach(clearTimeout); this.due.clear(); for (const p of this.pads) p.drop(); }
  private tick() { for (const p of this.pads) if (p.hit()) return; if (performance.now() - this.tapped > TOUCH) return; if (!this.lab) { const l = this.lab = document.createElement('label'); l.setAttribute('aria-hidden', 'true'); l.style.cssText = 'position:fixed;left:0;top:0;opacity:.01;pointer-events:none'; l.addEventListener('click', e => e.stopPropagation()); l.append(mk()); document.body.append(l); } this.lab.click(); }
}

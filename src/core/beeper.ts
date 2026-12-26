/**
 * Ritmo de los pitidos. Trabaja sobre un reloj continuo (el del audio) y programa por adelantado, así que la cadencia es
 * exacta aunque la pantalla vaya a 20 FPS o un fotograma se atasque. No sabe nada de gráficos ni de temporizadores.
 */
import { beepInterval } from './detector';
export interface Beep { at: number; s: number; /** toque de «justo encima»: cadencia fija y timbre propio */ on: boolean; alt: boolean; }
/** Separación (s) del toque de «justo encima». */
export const ON_TARGET = 0.13;
export class Beeper {
  private last = -Infinity; private n = 0;
  /** @param now instante actual (s) @param ahead cuánto se adelanta la programación (s) */
  plan(now: number, ahead: number, s: number, centred: boolean): Beep[] {
    const iv = centred ? ON_TARGET : beepInterval(s) / 1000, out: Beep[] = []; if (iv === Infinity) return out;
    if (this.last > now + 2) this.last = -Infinity;                       // el reloj ha retrocedido
    for (let k = 0; k < 8; k++) { const at = Math.max(now, this.last + iv); if (at > now + ahead) break; out.push({ at, s, on: centred, alt: this.n++ % 2 === 1 }); this.last = at; }
    return out;
  }
  reset() { this.last = -Infinity; this.n = 0; }
}

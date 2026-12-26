/**
 * Tutorial jugable: menos de un minuto, sin salir de casa. Avanza al hacer, no al leer. La primera vez es obligatorio y su moneda
 * se queda en la colección; quien lo repite por gusto puede salir cuando quiera. Si el aparato no tiene sensores se hace con el dedo.
 */
import type { App, Target } from '../app';
import { DEMO } from '../data/tokens';
import { h } from './dom';
type Ev = 'mapdrag' | 'map' | 'detector' | 'lock' | 'dig' | 'glimpse' | 'ready' | 'lift' | 'reveal' | 'closed';
export class Tutorial {
  step = 0; readonly target: Target = { id: 'demo', x: 0, y: 0, coin: DEMO, seed: 20, place: 0, demo: true }; private el: HTMLElement; private saw = false; private t = 0; private dead = false; /** ya se hizo una vez */ readonly free: boolean;
  constructor(private app: App, private done: () => void) { this.free = app.d.tutorial; this.el = h('div.tut.pop', { role: 'status' }); app.hud.root.insertBefore(this.el, app.hud.veil); app.hud.root.classList.add('withtut'); if (app.mode !== 'map') void app.toMap(); this.go(0); }
  private go(n: number) {
    this.step = n; const drag = this.app.tracker?.kind === 'prueba', S: [string, string, string?][] = [
      ['Tu mapa', 'Valladolid de verdad, para orientarte. Las monedas nunca aparecen aquí: hay que buscarlas.', 'Siguiente'],
      ['Tu detector', 'Vamos a sacar tu primera moneda sin salir de casa. Toca el botón Detector.'],
      ['Apunta al suelo', drag ? 'Aquí se hace con el dedo: arrastra hacia arriba hasta ver el cielo y el detector se apaga. Luego vuelve al suelo.' : 'Levanta el móvil hacia el cielo: se apaga. Bájalo al suelo y se enciende.'],
      ['Escucha', drag ? 'Arrastra despacio a los lados. Pitidos separados: lejos. Seguidos: cerca. En pantalla no verás dónde está.' : 'Barre despacio a los lados. Pitidos separados: lejos. Seguidos: cerca. ' + (this.app.haptics.thumb ? 'Deja el pulgar apoyado en la pantalla para notar la vibración.' : 'La vibración va a la par.')],
      ['La tienes', 'Dos notas agudas que se alternan: está justo bajo la bobina. Toca Excavar.'],
      ['Aparta la arena', 'Con el dedo, en varias pasadas. Más rápido arrastra más; la arena vuelve a caer si amontonas mucho.'],
      ['Recógela', 'Tócala o súbela con el dedo.'],
      !this.app.current?.added ? ['Ya la tenías', 'El tutorial solo la da una vez. En la calle sí te saldrán repetidas, y suman.'] : ['Es tuya', 'Ya está en tu Colección. Las demás te esperan en la calle.']];
    const [t, p, b] = S[n]!, last = S.length - 1; this.el.replaceChildren(h('div.demo', null, 'Tutorial'), h('h3', null, t), h('p', null, p), h('footer', null, ...S.slice(0, last).map((_, i) => h(`i${i <= n ? '.on' : ''}`)), b ? h('button', { type: 'button', onclick: () => { if (this.step === n) this.go(n + 1); } }, b) : this.free && n < last ? h('button', { type: 'button', onclick: () => this.end() }, 'Salir') : null)); this.el.classList.remove('pop'); void this.el.offsetWidth; this.el.classList.add('pop'); this.el.style.display = ''; this.app.audio.ui('note');
  }
  on(e: Ev) {
    if (this.dead) return; const s = this.step; if (e === 'detector' && s < 2) { this.saw = false; this.t = 0; this.go(2); } else if (e === 'lock' && s >= 2 && s < 4) this.go(4); else if (e === 'dig') this.go(5); else if (e === 'ready' && s === 5) this.go(6); else if (e === 'lift') this.el.style.display = 'none'; else if (e === 'reveal') this.go(7); else if (e === 'closed') this.end();
    // Una llamada o cambiar de aplicación devuelve al mapa: se retoma desde el detector, sin quedarse a medias.
    else if (e === 'map' && s > 1 && s < 7) this.go(1);
  }
  tick(dt: number) { if (this.step !== 2 || this.app.mode !== 'detector') return; this.t += dt; if (this.app.skyState === 'off') this.saw = true; else if ((this.saw && this.app.skyState === 'search') || this.t > 14) this.go(3); }
  /** Atrás o Escape: la primera vez no se puede saltar. Devuelve false en el mapa, para que Android minimice el juego. */
  back(): boolean { if (this.free) { this.end(); return true; } if (this.app.mode === 'reveal') { void this.app.afterReveal(); return true; } if (this.app.mode === 'map') return false; this.app.hud.toast('Termina el tutorial: es menos de un minuto y la moneda es para ti.'); return true; }
  end() { if (this.dead) return; this.dead = true; this.el.remove(); this.done(); }
}

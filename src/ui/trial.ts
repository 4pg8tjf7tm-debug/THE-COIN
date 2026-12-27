/** Modo de pruebas: otra partida, con ubicación simulada y atajos. Solo existe con ?ensayo en la dirección. */
import type { App } from '../app';
import { clock } from '../core/clock';
import { DAY, STEPS } from '../core/vault';
import { distLL, toLL, toXY, type LatLon } from '../core/geo';
import { mulberry, hash32 } from '../core/rng';
import { euros, h } from './dom';
import type { Pages } from './pages';
const H = 3_600_000, KEY = 'aureo-ensayo.reloj';
/** El adelanto del reloj se recuerda: si no, al recargar el tiempo iría hacia atrás. */ const skip = (ms: number) => { clock.skip += ms; try { localStorage.setItem(KEY, String(clock.skip)); } catch { /* sin almacenamiento */ } };
export class TrialPanel {
  private a: App; constructor(private P: Pages) { this.a = P.app; try { clock.skip = Math.max(clock.skip, +(localStorage.getItem(KEY) ?? 0) || 0); } catch { /* sin almacenamiento */ } this.a.hud.trialBar(() => this.menu()); }
  /** Un toque en el mapa lleva hasta allí. */
  tap(p: LatLon | null) { if (!p) return; const d = this.a.here ? distLL(this.a.here, p) : 0; if (d < 6) return; this.P.sheet('Ir a este sitio', [`Está a ${d > 2000 ? `${Math.round(d / 1000)} km` : `${Math.round(d)} m`}. Solo se puede en el modo de pruebas.`], [['Ir', () => this.a.teleport(p, Math.min(600, Math.max(150, this.a.map.dist)))], ['Quedarme', null]]); }
  private done(t: string) { const a = this.a; this.P.closeAll(); this.P.refresh(); void a.store.commit(); a.zones(); a.hud.refreshMap(); a.hud.toast(t); a.watch(); }
  /** Deja caer monedas del sorteo hasta sumar un valor. */
  private gift(to: number) { const a = this.a, g = mulberry(hash32(Date.now() & 0x7fffffff)), D = a.d; let n = 0; const top = [...a.cat.coins].sort((x, y) => a.prices.coin(y.id) - a.prices.coin(x.id)); while (a.wealth.historic < to && n < 4000) { const left = to - a.wealth.historic, id = n % 3 && left > 200 ? top.find(c => a.prices.coin(c.id) <= left && g() < .2)?.id ?? a.cat.pick(g()) : a.cat.pick(g(), a.draw); D.finds[`p${Date.now().toString(36)}${n++}`] = { c: id, t: clock.now(), p: 'el modo de pruebas' }; } this.done(`Tu valor histórico es ahora de ${euros(a.wealth.historic)}.`); }
  /** Aparece a unos pasos de un punto. */
  private beside(p: LatLon) { const q = toXY(p); this.a.teleport(toLL({ x: q.x + 1.6, y: q.y + 1.2 }), 220); }
  private async relic() { const a = this.a, p = a.here; if (!p) return; const L = a.relics.list.filter(r => !(r.id in a.d.relics)).sort((x, y) => distLL(x, p) - distLL(y, p)); for (const r of L.slice(0, 5)) { const s = a.field.relicSpot(r) ?? await a.field.locate(r); if (s) { this.beside(s); this.done(`Estás a unos pasos de un tesoro: ${r.n}.`); return; } } a.hud.toast('No hay ninguno por encontrar.'); }
  menu() {
    const a = this.a, P = this.P, D = a.d, o = (ic: string, t: string, s: string, f: () => void) => P.opt(ic, t, s, f), N = STEPS.find(([v]) => a.wealth.historic < v);
    P.page('Modo de pruebas', [h('p.note', null, 'Esta partida es aparte: nada de lo que hagas aquí llega a la tuya. Toca el mapa para moverte y usa estos atajos.'),
      h('div.group', null, h('h3', null, 'Ir a'), o('relic', 'El tesoro más cercano', 'Te deja a unos pasos', () => void this.relic()), D.chest.at ? o('chest', 'El cofre', 'Te deja a unos pasos', () => { this.beside(D.chest.at!); this.done('Estás a unos pasos del cofre.'); }) : null, o('pin', 'Otra ciudad', 'Toledo, Palma, Las Palmas, Ceuta…', () => P.sheet('Ir a otra ciudad', [h('div.seg', { style: 'flex-wrap:wrap;padding:0' }, ...CITY.map(([n, lat, lon]) => h('button', { type: 'button', onclick: () => { P.closeAll(); a.teleport({ lat, lon }, 900); a.hud.toast(n); } }, n)))], []))),
      h('div.group', null, h('h3', null, 'Tiempo y valor'), N ? o('coins', `Subir el valor a ${euros(N[0])}`, `Los cofres traerán ${N[1]} monedas`, () => this.gift(N[0])) : null, o('clock', 'Adelantar 12 horas', 'Llegan ofertas a las subastas', () => { skip(12 * H); this.done('Han pasado 12 horas.'); }), o('clock', 'Adelantar 24 horas', 'Aparece el siguiente cofre', () => { skip(DAY); this.done('Han pasado 24 horas.'); })),
      h('div.group', null, h('h3', null, 'Salir'), o('trash', 'Vaciar esta partida de pruebas', '', () => { void a.wipe(); }), o('back', 'Volver a tu partida', '', () => { a.store.flush(); location.href = location.pathname; }))]);
  }
}
const CITY: [string, number, number][] = [['Valladolid', 41.65205, -4.72855], ['Madrid', 40.41535, -3.70735], ['Barcelona', 41.3829, 2.1771], ['Sevilla', 37.3862, -5.9926], ['Valencia', 39.4753, -.3755], ['Bilbao', 43.2591, -2.9234], ['Santiago', 42.8806, -8.5446], ['Granada', 37.1765, -3.5976], ['Toledo', 39.8578, -4.0241], ['Cartagena', 37.5995, -.9845], ['Manacor', 39.5695, 3.2095], ['Palma', 39.5674, 2.6483], ['Las Palmas', 28.1009, -15.4152], ['Santa Cruz de Tenerife', 28.4672, -16.2475], ['Ceuta', 35.8893, -5.3166], ['Melilla', 35.2925, -2.9385]];

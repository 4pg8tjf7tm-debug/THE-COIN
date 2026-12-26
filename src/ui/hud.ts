/** Interfaz de juego: mapa, detector, excavación y hallazgo. Poca, abajo y al alcance del pulgar. */
import type { App, Target } from '../app';
import { RCOL } from '../app';
import type { SkyState } from '../core/detector';
import type { GpsQuality } from '../core/gpsFilter';
import { RARITY, fmtInt, fmtOneIn } from '../core/probability';
import { loot, tally, worth } from '../core/save';
import type { Coin } from '../data/types';
import type { Tracker } from '../platform/tracking';
import { hasPhoto } from '../render/coinArt';
import { btn, eur, h, icon, range } from './dom';
import { BASIS } from './pages';
type K = 'map' | 'detector' | 'dig' | 'reveal';
/** Lo que la pantalla puede contar del detector. La intensidad y la distancia no están aquí a propósito: solo se oyen y se sienten. */
export interface DetInfo { sky: SkyState; tracker: Tracker; gps: GpsQuality; moving: boolean; pitch: number; anchored: boolean; waited: number; }
export class Hud {
  readonly root = document.querySelector('#ui') as HTMLElement; readonly veil = h('div', { id: 'veil' }); private el: Record<K, HTMLElement>; private chip!: HTMLElement; private pend!: HTMLElement; private exBtn!: HTMLElement; private north!: HTMLElement; private cnt!: HTMLElement; private act!: HTMLElement; private msg!: HTMLElement; private digBtn!: HTMLButtonElement; private reach!: HTMLElement; private dhint!: HTMLElement; private tb: HTMLElement; private card!: HTMLElement; private mt = 0; private cur = ''; private curT = 0; private lastQ = ''; private pickBtn!: HTMLElement; private trk!: HTMLElement; private gyro!: HTMLElement; private lostT = 0;
  constructor(private app: App) {
    this.tb = h('div.toast', { role: 'status', 'aria-live': 'polite' }); this.el = { map: this.mkMap(), detector: this.mkDet(), dig: this.mkDig(), reveal: this.mkReveal() }; this.root.append(...Object.values(this.el), this.veil, this.tb); }
  show(k: K | null) { for (const [n, e] of Object.entries(this.el)) e.classList.toggle('on', n === k); }
  /** Al abrir una pantalla, el aviso anterior ya no viene a cuento. */ hush() { clearTimeout(this.mt); this.tb.replaceChildren(); }
  toast(s: string, ms = 3600) { this.app.audio.ui('note'); const e = h('span', null, s); this.tb.replaceChildren(e); clearTimeout(this.mt); this.mt = setTimeout(() => e.remove(), ms) as unknown as number; }
  // ---- mapa
  private mkMap() {
    const a = this.app; this.chip = h('button.chip', { type: 'button', onclick: () => a.pages.gpsInfo() }); this.pend = h('button.chip', { type: 'button', hidden: true, onclick: () => a.resumeDig() }, icon('dig'), 'Seguir excavando'); this.pend.style.cssText = 'height:44px;background:#d9a955;color:#241606';
    this.exBtn = h('button.ibtn', { type: 'button', 'aria-label': 'Zonas exploradas', title: 'Zonas exploradas', 'aria-pressed': 'false', onclick: () => { const v = a.map.showExplored = a.d.ui.showExplored = !a.map.showExplored; a.store.touch(); this.exState(); this.toast(v ? 'Zonas exploradas: visibles' : 'Zonas exploradas: ocultas', 1800); } }, icon('trail')); this.north = btn('north', 'Orientar al norte', () => a.map.north()); this.cnt = h('span');
    return h('section.hud', { id: 'map', 'aria-label': 'Mapa' }, h('div.tl', null, this.chip, this.pend), h('div.tr', null, this.exBtn, this.north, btn('center', 'Volver a mi posición', () => { if (!a.map.recenter()) this.toast('Aún no conozco tu posición.'); })), h('div.attr.pass', null, '© OpenStreetMap · Overture Maps · Edificios: IGN España'),
      h('nav.dock', null, h('button.dbtn', { type: 'button', onclick: () => a.pages.collection() }, icon('tray'), h('b', null, 'Colección')), h('button.coil', { type: 'button', 'aria-label': 'Abrir el detector', 'data-snd': 'go', onclick: () => void a.toDetector() }, h('span', null, icon('coil'), 'Detector')), h('button.dbtn', { type: 'button', onclick: () => a.pages.menu() }, icon('more'), h('b', null, 'Más'))));
  }
  private exState() { const v = this.app.map.showExplored; this.exBtn.classList.toggle('act', v); this.exBtn.setAttribute('aria-pressed', String(v)); }
  refreshMap() { this.pend.hidden = !this.app.d.dig || !!this.app.tutorial; this.exState(); this.lastQ = ''; }
  private az = 0; private nt: boolean | null = null;
  tickMap(q: GpsQuality) {
    const a = this.app, az = Math.round(-a.map.az * 1800 / Math.PI) / 10, nt = a.map.night > .5; if (nt !== this.nt) { this.nt = nt; this.root.classList.toggle('night', nt); } if (az !== this.az) { this.az = az; (this.north.firstElementChild as HTMLElement).style.transform = `rotate(${az}deg)`; } const L = a.locState, acc = Number.isFinite(a.gps.acc) ? Math.max(1, Math.round(a.gps.acc)) : 0, k = `${L}${q}${acc}${a.away}`; if (k === this.lastQ) return; this.lastQ = k;
    const [c, s] = !a.phone ? ['none', 'Juega en tu móvil'] : L === 'denied' ? ['lost', 'Sin permiso de ubicación'] : L === 'off' ? ['none', 'Activar ubicación'] : L === 'unavailable' ? ['lost', 'Ubicación no disponible'] : q === 'none' ? ['poor', 'Buscando señal GPS'] : q === 'lost' ? ['lost', 'Señal GPS perdida'] : a.away ? ['poor', 'Fuera de Valladolid'] : [q === 'poor' ? 'poor' : '', `GPS ±${acc} m`]; this.chip.replaceChildren(h(`i${c ? '.' + c : ''}`), s!);
  }
  // ---- detector
  private mkDet() {
    const a = this.app;
    this.msg = h('div.dmsg', { role: 'status' }); this.digBtn = h('button.big.pop', { type: 'button', hidden: true, onclick: () => void a.startDig() }, icon('dig'), 'Excavar') as HTMLButtonElement; this.reach = h('button.ghost', { type: 'button', hidden: true, onclick: () => { a.bringCloser(); this.reach.hidden = true; } }, 'No puedo llegar ahí'); this.gyro = h('button.ghost', { type: 'button', hidden: true, onclick: () => { this.gyro.hidden = true; this.lostT = 0; void a.dropToGyro(); } }, 'Seguir solo con el giro'); this.trk = h('button.chip', { type: 'button', onclick: () => a.pages.trackInfo() }); this.act = h('div.act.pass', null, this.reach, this.gyro, this.digBtn);
    return h('section.hud', { id: 'detector', 'aria-label': 'Detector' }, h('div.tl', { style: 'flex-direction:row;align-items:center' }, btn('map', 'Volver al mapa', () => void a.toMap()), this.trk), this.msg, this.act);
  }
  offerDig(on: boolean) { if (this.digBtn.hidden === !on) return; this.digBtn.hidden = !on; if (on) { this.reach.hidden = true; this.digBtn.classList.remove('pop'); void this.digBtn.offsetWidth; this.digBtn.classList.add('pop'); } }
  private say(s: string, dt: number, hold = false) { if (s !== this.cur) { this.cur = s; this.curT = 0; this.msg.textContent = s; this.msg.style.opacity = s ? '1' : '0'; } else if (!hold && (this.curT += dt) > 6) this.msg.style.opacity = '0'; }
  tickDetector(i: DetInfo, dt: number) {
    const a = this.app, tr = i.tracker, L = a.locState, kl = `${tr.kind}${tr.state}`; if (this.trk.dataset.k !== kl) { this.trk.dataset.k = kl; this.trk.replaceChildren(h(`i${tr.state === 'ok' ? '' : tr.state === 'lost' ? '.lost' : '.poor'}`), a.demo ? 'Tutorial' : tr.kind === 'giro' || tr.kind === 'prueba' ? 'Solo orientación' : tr.kind === 'camara' ? 'Cámara: aproximado' : 'Seguimiento AR'); }
    // Los avisos hablan del móvil (postura, GPS, seguimiento) o recuerdan la técnica; ninguno cambia con la cercanía de la moneda.
    let s = '', hold = false; if (tr.state !== 'ok' && i.sky !== 'off' && tr.reason) { s = tr.reason; hold = true; } else if (i.sky === 'off') s = 'En reposo. Baja el detector hacia el suelo.'; else if (a.digTarget) s = 'Objetivo centrado. Ya puedes excavar.'; else if (a.demo) s = 'Barre a los lados, a ras de suelo, y escucha.';
    else if (L === 'denied') s = 'Sin ubicación no puedo saber qué hay cerca.'; else if (i.gps === 'none') s = 'Buscando señal GPS…'; else if (a.away) s = 'Estás fuera de Valladolid: aquí no hay monedas enterradas.'; else if (i.gps === 'lost' && !i.anchored) s = 'Señal GPS perdida. Espera a cielo abierto.'; else if (i.gps === 'poor' && !i.anchored) s = 'El GPS es impreciso aquí. Espera un poco a cielo abierto.'; else if (i.moving) s = 'Mira al frente al caminar: te guía el sonido.'; else if (i.sky === 'search' && a.haptics.askThumb) s = 'Deja el pulgar apoyado en la pantalla: así notarás cada pitido.'; else if (i.sky === 'search') s = 'Barre despacio a los lados desde un sitio seguro. Más seguido, más cerca.'; else s = 'En silencio no hay nada cerca: camina. Con pitidos, cuanto más seguidos, más cerca.';
    if (tr.kind !== 'giro' && tr.kind !== 'prueba' && i.sky !== 'off') this.lostT = tr.state === 'ok' ? Math.max(0, this.lostT - dt * 2) : this.lostT + dt; this.gyro.hidden = !(this.lostT > 6) || !this.digBtn.hidden;
    this.say(s, dt, hold); this.reach.hidden = !(i.anchored && i.waited > 25 && !a.digTarget && !a.demo && i.sky === 'search');
  }
  // ---- excavación
  private mkDig() { const a = this.app; this.dhint = h('div.dmsg'); this.pickBtn = h('button.big.pop', { type: 'button', hidden: true, 'data-snd': 'no', onclick: () => a.dig.lift() }, 'Recoger'); return h('section.hud', { id: 'dig', 'aria-label': 'Excavación' }, h('div.tl', null, btn('back', 'Dejarlo para luego', () => void a.toMap())), this.dhint, h('div.act.pass', null, this.pickBtn)); }
  digReady(on: boolean) { this.pickBtn.hidden = !on; if (this.app.mode === 'dig' || on || this.app.mode === 'detector') { const s = on ? 'Tócala o súbela con el dedo.' : ''; this.dhint.textContent = s; this.dhint.style.opacity = '1'; if (!on && !this.app.tutorial && this.app.d.stats.digs < 2 && this.app.dig.phase === 'dig') { this.dhint.textContent = 'Aparta la arena con el dedo.'; setTimeout(() => { if (this.dhint.textContent === 'Aparta la arena con el dedo.') this.dhint.style.opacity = '0'; }, 4200); } } }
  // ---- hallazgo
  private mkReveal() { this.card = h('div.card'); return h('section.hud', { id: 'reveal', 'aria-label': 'Hallazgo' }, h('div.tr', null, btn('flip', 'Girar la moneda', () => this.app.dig.flip())), this.card); }
  reveal(c: { t: Target; coin: Coin; first: boolean; added?: boolean }) {
    const a = this.app, k = c.coin, own = !!c.t.own, demo = !!c.t.demo, tok = k.id.startsWith('ob-'), T = tally(a.d), n = T.get(k.id)?.n ?? 1, L = loot(T, id => a.cat.get(id)), R = RARITY[k.r]!; this.card.style.setProperty('--rc', RCOL[k.r]!);
    const body = own ? [h('div.rar', { style: '--rc:#d9bd8b' }, 'Tu escondite'), h('h1', null, k.n), c.t.note ? h('p', null, `«${c.t.note}»`) : null, h('div.meta', null, tok ? 'Ficha personal: no cuenta en la colección.' : 'Copia de tu colección: sigue contando una sola vez.')] : [h('div', null, h('span.rar', null, R.name), c.first ? h('span.first', null, icon('star'), 'Primera vez') : h('span.first.rep', null, c.added ? `Repetida: ya tienes ${n}` : 'Ya la tenías')), h('h1', null, k.n), h('div.meta', null, `${k.c}, ${k.y}`), c.added ? h('div.gain', null, icon('tray'), h('span', null, worth(k.e) ? [h('b', null, `+${eur(worth(k.e))}\u00a0€`), ` a tu botín, que ya vale ${eur(L.value)}\u00a0€`] : 'Guardada en tu botín')) : null,
      h('div.facts', null, h('div', null, h('small', null, 'Probabilidad en el juego'), h('b', null, fmtOneIn(a.cat.oneIn(k.id)))), h('div', null, h('small', null, `Valor estimado (${k.eg})`), h(`b${range(k.e).length > 13 ? '.long' : ''}`, null, range(k.e)), h('i', null, BASIS[k.eb] ?? BASIS.t!))), h('p', null, k.t), h('div.src', null, hasPhoto(k, 'a') ? 'Fotografía: Smithsonian (CC0).' : 'Recreación esquemática: no reproduce el diseño exacto.')];
    this.card.replaceChildren(h('div.body.rise', null, ...body), h('div', { style: 'display:flex;gap:10px;padding-top:4px' }, demo ? h('button.big.wide', { type: 'button', onclick: () => void a.afterReveal() }, c.added ? 'Guardar la moneda' : 'Terminar') : [h('button.big', { type: 'button', style: 'flex:1.5;padding:0 12px', onclick: () => void a.keepSearching() }, 'Seguir buscando'), h('button.big.dark', { type: 'button', style: 'flex:1;padding:0 8px;font-size:15.5px', onclick: () => void a.afterReveal() }, 'Al mapa')]));
    this.show('reveal');
  }
}
void fmtInt;

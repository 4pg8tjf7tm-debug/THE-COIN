/** Interfaz de juego: mapa, detector, excavación y hallazgo. Poca, abajo y al alcance del pulgar. */
import type { App, Found } from '../app';
import { RCOL } from '../app';
import type { SkyState } from '../core/detector';
import type { GpsQuality } from '../core/gpsFilter';
import { RARITY, fmtInt, fmtOneIn } from '../core/probability';
import { tally, worth } from '../core/save';
import { chestPhase, fresh, nextStep } from '../core/vault';
import { clock } from '../core/clock';
import { KIND, type Relic } from '../data/relics';
import type { Coin } from '../data/types';
import type { Tracker } from '../platform/tracking';
import { hasPhoto } from '../render/coinArt';
import { btn, eur, euros, h, icon, range } from './dom';
import { BASIS } from './pages';
import { thumb } from './thumbs';
import { env } from '../platform/env';
import { distLL } from '../core/geo';
type K = 'map' | 'detector' | 'dig' | 'reveal';
/** Lo que la pantalla puede contar del detector. La intensidad y la distancia no están aquí a propósito: solo se oyen y se sienten. */
export interface DetInfo { sky: SkyState; tracker: Tracker; gps: GpsQuality; moving: boolean; pitch: number; anchored: boolean; waited: number; /** aviso propio de la realidad aumentada */ ar?: string; }
export class Hud {
  readonly root = document.querySelector('#ui') as HTMLElement; readonly veil = h('div', { id: 'veil' }); private el: Record<K, HTMLElement>; private chip!: HTMLElement; private pend!: HTMLElement; private exBtn!: HTMLElement; private cnt!: HTMLElement; private act!: HTMLElement; private msg!: HTMLElement; private digBtn!: HTMLButtonElement; private reach!: HTMLElement; private dhint!: HTMLElement; private tb: HTMLElement; private card!: HTMLElement; private mt = 0; private cur = ''; private curT = 0; private lastQ = ''; private pickBtn!: HTMLElement; private trk!: HTMLElement; private gyro!: HTMLElement; private lostT = 0;
  constructor(private app: App) {
    this.tb = h('div.toast', { role: 'status', 'aria-live': 'polite' }); this.el = { map: this.mkMap(), detector: this.mkDet(), dig: this.mkDig(), reveal: this.mkReveal() }; this.root.append(...Object.values(this.el), this.veil, this.tb); }
  show(k: K | null) { this.root.dataset.en = k ?? ''; for (const [n, e] of Object.entries(this.el)) e.classList.toggle('on', n === k); }
  /** Al abrir una pantalla, el aviso anterior ya no viene a cuento. */ hush() { clearTimeout(this.mt); this.tb.replaceChildren(); }
  toast(s: string, ms = 3600) { this.app.audio.ui('note'); const e = h('span', null, s); this.tb.replaceChildren(e); clearTimeout(this.mt); this.mt = setTimeout(() => e.remove(), ms) as unknown as number; }
  // ---- mapa
  private chestB!: HTMLElement; private zoneB!: HTMLElement; private auB!: HTMLElement;
  private mkMap() {
    const a = this.app; this.chip = h('button.chip', { type: 'button', onclick: () => a.pages.gpsInfo() }); this.chestB = h('button.chip.prog', { type: 'button', hidden: true, onclick: () => a.pages.chest() }); this.pend = h('button.chip.go', { type: 'button', hidden: true, onclick: () => a.resumeDig() }, icon('dig'), 'Seguir excavando');
    const tog = (ic: string, name: string, get: () => boolean, set: (v: boolean) => void, on: string, off: string) => h('button.ibtn', { type: 'button', 'aria-label': name, title: name, 'aria-pressed': 'false', onclick: () => { const v = !get(); set(v); a.store.touch(); a.engine.wake(); this.exState(); this.toast(v ? on : off, 1800); } }, icon(ic));
    this.exBtn = tog('trail', 'Zonas exploradas', () => a.d.ui.showExplored, v => { a.map.showExplored = a.d.ui.showExplored = v; }, 'Zonas exploradas a la vista', 'Zonas exploradas ocultas'); this.zoneB = tog('relic', 'Tesoros históricos', () => a.d.ui.showZones, v => { a.map.showZones = a.d.ui.showZones = v; }, 'Tesoros históricos a la vista', 'Tesoros históricos ocultos');
    const d = (ic: string, t: string, f: () => void) => h('button.dbtn', { type: 'button', onclick: f }, icon(ic), t); this.auB = d('gavel', 'Subastas', () => a.pages.auctions());
    return h('section.hud', { id: 'map', 'aria-label': 'Mapa' }, h('div.tl', null, this.chip, this.chestB, this.pend), h('div.tr', null, this.zoneB, this.exBtn, btn('center', 'Volver a mi posición', () => { if (!a.map.recenter()) this.toast('Aún no conozco tu posición.'); })), h('div.attr.pass', null, '© OpenStreetMap, Overture, IGN'),
      h('nav.dock', null, d('tray', 'Colección', () => a.pages.collection()), this.auB, h('button.coil', { type: 'button', 'aria-label': 'Explorar con el detector', 'data-snd': 'go', onclick: () => void a.toDetector() }, h('span', null, icon('coil'), 'Explorar')), d('shop', 'Tienda', () => a.pages.shop()), d('gear', 'Ajustes', () => a.pages.settings())));
  }
  private exState() { const D = this.app.d.ui; for (const [b, v] of [[this.exBtn, D.showExplored], [this.zoneB, D.showZones]] as const) { b.classList.toggle('act', v); b.setAttribute('aria-pressed', String(v)); } }
  /** Cofre y ofertas: lo justo para saber cómo van sin abrir nada. */
  badges() {
    const a = this.app, D = a.d, now = clock.now(), W = a.wealth, ph = chestPhase(D, W.historic, now), n = fresh(D, now), k = `${n}`; if (this.auB.dataset.n !== k) { this.auB.dataset.n = k; this.auB.querySelector('u')?.remove(); if (n) this.auB.append(h('u', null, n)); }
    let t = '', p = 0; if (ph.k === 'locked') { if (!Object.keys(D.finds).length) t = ''; else { t = `Cofre: faltan ${euros(Math.ceil(ph.need))}`; p = W.historic / (nextStep(W.historic)?.[0] ?? 500); } } else if (ph.k === 'buried') { t = 'Cofre enterrado cerca'; const c = D.chest.at!, q = a.here; if (q && distLL(q, { lat: c.zlat, lon: c.zlon }) > 4000) t = 'Cofre enterrado'; } else if (ph.k === 'wait') { t = `Cofre en ${left(ph.at - now)}`; p = 1 - (ph.at - now) / 864e5; } else if (a.here && a.world.covers(a.here)) t = 'Preparando un cofre';
    const c = `${t}|${p.toFixed(2)}`; if (this.chestB.dataset.c === c) return; this.chestB.dataset.c = c; this.chestB.hidden = !t; this.chestB.style.setProperty('--p', String(Math.min(1, p))); this.chestB.replaceChildren(icon('chest'), t);
  }
  /** Franja del modo de pruebas: siempre a la vista para no confundirlo con la partida. */
  trialBar(open: () => void) { this.root.append(h('div.trial', null, h('button', { type: 'button', onclick: open }, 'Modo de pruebas'))); }
  /** Cambia el estado de la red del mapa: solo se avisa si lo que se mira está sin descargar. */
  net() { const off = this.app.tiles.offline && !navigator.onLine; if (off && !this.wasOff) this.toast('Sin conexión. Ves lo que ya se había descargado.'); this.wasOff = off; } private wasOff = false;
  refreshMap() { this.pend.hidden = !this.app.d.dig || !!this.app.tutorial; this.exState(); this.lastQ = ''; if (this.app.cat) this.badges(); }
  private nt: boolean | null = null;
  tickMap(q: GpsQuality) {
    const a = this.app, nt = a.map.night > .5; if (nt !== this.nt) { this.nt = nt; this.root.classList.toggle('night', nt); } const L = a.locState, acc = Number.isFinite(a.gps.acc) ? Math.max(1, Math.round(a.gps.acc)) : 0, k = `${L}${q}${acc}${a.away}`; if (k === this.lastQ) return; this.lastQ = k;
    const [c, s] = !a.phone ? ['none', 'Juega en tu móvil'] : L === 'denied' ? ['lost', 'Sin permiso de ubicación'] : L === 'off' ? ['none', 'Activar ubicación'] : L === 'unavailable' ? ['lost', 'Ubicación no disponible'] : q === 'none' ? ['poor', 'Buscando señal GPS'] : q === 'lost' ? ['lost', 'Señal GPS perdida'] : a.away ? ['poor', 'Fuera de España'] : [q === 'poor' ? 'poor' : '', `GPS ±${acc} m`]; this.chip.replaceChildren(h(`i${c ? '.' + c : ''}`), s!);
  }
  // ---- detector
  private arB!: HTMLElement;
  private mkDet() {
    const a = this.app;
    this.arB = btn('ar', 'Realidad aumentada', () => void a.switchView()); this.msg = h('div.dmsg', { role: 'status' }); this.digBtn = h('button.big.pop', { type: 'button', hidden: true, onclick: () => void a.startDig() }, icon('dig'), 'Excavar') as HTMLButtonElement; this.reach = h('button.ghost', { type: 'button', hidden: true, onclick: () => { a.bringCloser(); this.reach.hidden = true; } }, 'No puedo llegar ahí'); this.gyro = h('button.ghost', { type: 'button', hidden: true, onclick: () => { this.gyro.hidden = true; this.lostT = 0; void a.dropToGyro(); } }, 'Seguir solo con el giro'); this.trk = h('button.chip', { type: 'button', onclick: () => a.pages.trackInfo() }); this.act = h('div.act.pass', null, this.reach, this.gyro, this.digBtn);
    return h('section.hud', { id: 'detector', 'aria-label': 'Detector' }, h('div.tl.rowed', null, btn('map', 'Volver al mapa', () => void a.toMap()), this.trk), h('div.tr', null, this.arB), this.msg, this.act);
  }
  offerDig(on: boolean) { if (this.digBtn.hidden === !on) return; this.digBtn.hidden = !on; if (on) { this.reach.hidden = true; this.digBtn.classList.remove('pop'); void this.digBtn.offsetWidth; this.digBtn.classList.add('pop'); } }
  private say(s: string, dt: number, hold = false) { if (s !== this.cur) { this.cur = s; this.curT = 0; this.msg.textContent = s; this.msg.style.opacity = s ? '1' : '0'; } else if (!hold && (this.curT += dt) > 6) this.msg.style.opacity = '0'; }
  tickDetector(i: DetInfo, dt: number) {
    const a = this.app, tr = i.tracker, L = a.locState, kl = `${tr.kind}${tr.state}${tr.blind ? 1 : 0}`; if (this.trk.dataset.k !== kl) { this.trk.dataset.k = kl; this.arB.hidden = !!a.demo || a.test || tr.kind === 'prueba' || tr.kind === 'dedo'; this.arB.classList.toggle('act', a.inAr); this.arB.title = a.inAr ? 'Volver al modo clásico' : 'Realidad aumentada (experimental)'; this.arB.setAttribute('aria-label', this.arB.title); this.trk.replaceChildren(h(`i${tr.state === 'ok' ? '' : tr.state === 'lost' ? '.lost' : '.poor'}`), a.demo ? 'Tutorial' : a.inAr ? 'Realidad aumentada' : tr.kind === 'dedo' ? 'Con el dedo' : tr.blind ? 'Sin luz: ubicación y giro' : tr.kind === 'giro' || tr.kind === 'prueba' ? 'Solo orientación' : tr.kind === 'camara' ? 'Cámara: aproximado' : 'Seguimiento AR'); }
    // Los avisos hablan del móvil (postura, GPS, seguimiento) o recuerdan la técnica; ninguno cambia con la cercanía de la moneda.
    let s = '', hold = false; if (tr.state !== 'ok' && i.sky !== 'off' && tr.reason) { s = tr.reason; hold = true; } else if (i.ar) { s = i.ar; hold = true; } else if (i.sky === 'off') s = 'En reposo. Baja el detector hacia el suelo.'; else if (a.digTarget) s = 'Objetivo centrado. Ya puedes excavar.'; else if (a.demo) s = 'Barre a los lados, a ras de suelo, y escucha.';
    else if (L === 'denied') s = 'Sin ubicación no puedo saber qué hay cerca.'; else if (i.gps === 'none') s = 'Buscando señal GPS…'; else if (a.away) s = 'Estás fuera de España: aquí todavía no hay nada enterrado.'; else if (i.gps === 'lost' && !i.anchored) s = 'Señal GPS perdida. Espera a cielo abierto.'; else if (i.gps === 'poor' && !i.anchored) s = 'El GPS es impreciso aquí. Espera un poco a cielo abierto.'; else if (i.moving) s = 'Mira al frente al caminar: te guía el sonido.'; else if (i.sky === 'search' && a.haptics.askThumb) s = 'Deja el pulgar apoyado en la pantalla: así notarás cada pitido.'; else if (i.sky === 'search') s = 'Barre despacio a los lados desde un sitio seguro. Más seguido, más cerca.'; else s = 'En silencio no hay nada cerca: camina. Con pitidos, cuanto más seguidos, más cerca.';
    if (tr.kind !== 'giro' && tr.kind !== 'prueba' && tr.kind !== 'dedo' && !a.inAr && i.sky !== 'off') this.lostT = tr.state === 'ok' ? Math.max(0, this.lostT - dt * 2) : this.lostT + dt; this.gyro.hidden = !(this.lostT > 6) || !this.digBtn.hidden;
    this.say(s, dt, hold); this.reach.hidden = !(i.anchored && i.waited > 25 && !a.digTarget && !a.demo && i.sky === 'search');
  }
  // ---- excavación
  private mkDig() { const a = this.app; this.dhint = h('div.dmsg'); this.pickBtn = h('button.big.pop', { type: 'button', hidden: true, 'data-snd': 'no', onclick: () => a.dig.lift() }, 'Recoger'); return h('section.hud', { id: 'dig', 'aria-label': 'Excavación' }, h('div.tl', null, btn('back', 'Dejarlo para luego', () => void a.toMap())), this.dhint, h('div.act.pass', null, this.pickBtn)); }
  digReady(on: boolean) { this.pickBtn.hidden = !on; if (this.app.mode === 'dig' || on || this.app.mode === 'detector') { const s = on ? this.app.current?.coin ? 'Tócala o súbela con el dedo.' : 'Tócalo o súbelo con el dedo.' : ''; this.dhint.textContent = s; this.dhint.style.opacity = '1'; if (!on && !this.app.tutorial && this.app.d.stats.digs < 2 && this.app.dig.phase === 'dig') { this.dhint.textContent = 'Aparta la arena con el dedo.'; setTimeout(() => { if (this.dhint.textContent === 'Aparta la arena con el dedo.') this.dhint.style.opacity = '0'; }, 4200); } } }
  // ---- hallazgo
  private hint!: HTMLElement; private flipB!: HTMLElement; private skipB!: HTMLElement;
  private mkReveal() { this.card = h('div.card'); this.hint = h('div.hint.pass', { hidden: true }); this.flipB = btn('flip', 'Dar la vuelta', () => this.app.dig.flip()); this.skipB = h('button.chip', { type: 'button', hidden: true, onclick: () => this.app.chestDone() }, 'Ver todas'); return h('section.hud', { id: 'reveal', 'aria-label': 'Hallazgo' }, h('div.tr', null, this.flipB, this.skipB), this.hint, this.card); }
  private face(card: boolean, flip: boolean) { this.card.hidden = !card; this.card.classList.remove('pass'); this.hint.hidden = true; this.flipB.hidden = !flip; this.skipB.hidden = true; this.el.reveal.classList.toggle('bare', !card); }
  private out(demo?: string) { const a = this.app; return h('div.row', null, demo ? h('button.big', { type: 'button', onclick: () => void a.afterReveal() }, demo) : [h('button.big', { type: 'button', style: 'flex:1.5', onclick: () => void a.keepSearching() }, 'Seguir buscando'), h('button.big.dark', { type: 'button', onclick: () => void a.afterReveal() }, 'Al mapa')]); }
  reveal(c: Found & { coin: Coin }) {
    const a = this.app, k = c.coin, own = !!c.t.own, demo = !!c.t.demo, tok = k.id.startsWith('ob-'), n = tally(a.d).get(k.id)?.have ?? 1, R = RARITY[k.r]!, D = a.draw; this.card.style.setProperty('--rc', RCOL[k.r]!); this.face(true, true);
    const body = own ? [h('div.rar', { style: '--rc:#cdb487' }, 'Tu escondite'), h('h1', null, k.n), c.t.note ? h('p', null, `«${c.t.note}»`) : null, h('div.meta', null, tok ? 'Ficha personal: no cuenta en la colección.' : 'Copia de tu colección: sigue contando una sola vez.')] : [h('div', null, h('span.rar', null, R.name), c.first ? h('span.first', null, icon('star'), 'Primera vez') : h('span.first.rep', null, c.added ? `Ya tienes ${n}` : 'Ya la tenías')), h('h1', null, k.n), h('div.meta', null, `${k.c}, ${k.y}`),
      h('div.facts', null, h('div', null, h('small', null, 'Valor estimado'), h(`b.hot${range(k.e).length > 13 ? '.long' : ''}`, null, range(k.e)), h('i', null, BASIS[k.eb] ?? BASIS.t!)), h('div', null, h('small', null, 'Sale'), h('b', null, fmtOneIn(a.cat.oneIn(k.id, D))), a.cat.isHome(k.id, D) ? h('i', null, 'Aquí es más fácil: estás en su tierra') : null)), h('p', null, k.t), h('div.src', null, hasPhoto(k, 'a') ? 'Fotografía: Smithsonian (CC0).' : 'Recreación esquemática: no reproduce el diseño exacto.')];
    this.card.replaceChildren(h('div.body.rise', null, ...body), this.out(demo ? c.added ? 'Guardar la moneda' : 'Terminar' : undefined)); this.show('reveal');
  }
  revealRelic(c: Found) {
    const r = c.relic!; this.card.style.setProperty('--rc', RCOL[r.r]!); this.face(true, true); this.card.replaceChildren(h('div.body.rise', null, h('div', null, h('span.rar', null, RARITY[r.r]!.name), h('span.first', null, icon('relic'), 'Tesoro histórico')), h('h1', null, r.n), h('div.meta', null, `${r.era}. ${r.place}, ${r.city}`), relicFacts(r), h('p', null, r.story), h('div.src', null, h('b', null, `${KIND[r.kind].n}. `), KIND[r.kind].d)), this.out()); this.show('reveal');
  }
  // ---- cofre
  chestLid() { this.face(false, false); this.hint.hidden = false; this.hint.replaceChildren('Desliza hacia arriba para abrirlo'); this.lidDone = false; this.show('reveal'); } private lidDone = false;
  tickChest() { const k = this.app.current?.chest; if (!k || this.lidDone || !this.app.dig.opened) return; this.lidDone = true; this.skipB.hidden = false; this.hint.replaceChildren('Toca para sacar las monedas', h('small', null, `Hay ${k.coins.length}`)); }
  chestCoin(c: Found, i: number) {
    const k = c.chest!, m = k.coins[i]!, last = i === k.coins.length - 1; this.face(true, false); this.card.classList.add('pass'); this.skipB.hidden = last; this.card.style.setProperty('--rc', RCOL[m.r]!);
    this.card.replaceChildren(h('div.body.rise', null, h('div', null, h('span.rar', null, RARITY[m.r]!.name), k.fresh[i] ? h('span.first', null, icon('star'), 'Primera vez') : null), h('h1', null, m.n), h('div.meta', { style: 'margin-bottom:8px' }, `${m.c}, ${m.y}`), h('div.facts', { style: 'grid-template-columns:auto 1fr;border-bottom:0;margin:0;padding-bottom:0' }, h('b.hot', null, range(m.e)), h('i', { style: 'text-align:right;align-self:center' }, `${i + 1} de ${k.coins.length}. ${last ? 'Toca para terminar' : 'Toca para la siguiente'}`)))); this.show('reveal');
  }
  chestSummary(c: Found) {
    const k = c.chest!, a = this.app, T = k.coins.reduce((s, m) => s + worth(m.e), 0), N = nextStep(a.wealth.historic); this.face(true, false); this.card.replaceChildren(h('div.body.rise', null, h('h1', null, `${k.coins.length} monedas`), h('div.meta', null, `Suman ${euros(T)} a tu valor histórico. El próximo cofre aparecerá en 24 horas${N ? `; con ${euros(N[0])} traerá ${N[1]} monedas` : ''}.`), h('div.pile', null, ...k.coins.map((m, i) => h('button', { type: 'button', 'data-snd': 'no', onclick: () => a.pages.coin(m) }, h('div.well', null, thumb(m)), h('em', { style: `color:${RCOL[m.r]}` }, m.n, h('b', null, euros(worth(m.e)), k.fresh[i] ? ' · nueva' : '')))))), this.out()); this.show('reveal');
  }
}
/** Tiempo que falta, sin segundos: «5 h», «40 min». */ export const left = (ms: number) => { const m = Math.max(1, Math.ceil(ms / 60000)); return m >= 90 ? `${Math.round(m / 60)} h` : m >= 60 ? '1 h' : `${m} min`; };
export const relicFacts = (r: Relic) => h('div.facts', null, h('div', null, h('small', null, r.ref ? 'Valor aproximado' : 'Valor virtual'), h(`b.hot`, null, euros(r.v)), h('i', null, r.ref ? 'Estimado con ventas de piezas parecidas' : 'Pieza sin mercado: es una cifra del juego')), h('div', null, h('small', null, 'Tamaño real'), h('b', null, r.max >= 1000 ? `${(r.max / 1000).toFixed(2).replace('.', ',')} m` : r.max >= 100 ? `${Math.round(r.max / 10)} cm` : `${String(+(r.max / 10).toFixed(1)).replace('.', ',')} cm`)));
void fmtInt; void eur; void env;

/** Subastas y cofre. Los compradores son simulados y así se dice; nada se vende hasta que el jugador acepta. */
import type { App } from '../app';
import { RCOL } from '../app';
import { clock } from '../core/clock';
import { distLL } from '../core/geo';
import { fmtInt } from '../core/probability';
import * as V from '../core/vault';
import { euros, h, icon } from './dom';
import { fdate, relicThumb } from './collection';
import { left } from './hud';
import type { Pages } from './pages';
import { thumb } from './thumbs';
interface Piece { key: string; n: string; sub: string; v: number; r: number; img: () => HTMLElement; sq: boolean; t: number; }
const piece = (a: App, key: string): Piece | null => { if (V.isRelic(key)) { const r = a.relics.get(key.slice(2)), f = a.d.relics[key.slice(2)]; return r && f ? { key, n: r.n, sub: r.city, v: r.v, r: r.r, img: () => relicThumb(a, r.id), sq: true, t: f.t } : null; } const f = a.d.finds[key], c = f && a.cat.get(f.c); return c ? { key, n: c.n, sub: `Encontrada en ${f.p ?? 'un lugar público'}, ${fdate(f.t)}`, v: a.prices.coin(c.id), r: c.r, img: () => thumb(c), sq: false, t: f.t } : null; };
const well = (p: Piece) => h(`div.well${p.sq ? '.sq' : ''}`, null, p.img());
export const purse = (a: App) => h('span.purse', { title: 'Saldo' }, icon('coins'), euros(a.wealth.balance));
export function auctions(P: Pages) {
  const a = P.app, box = h('div'), bal = h('span'), put = () => {
    const D = a.d, now = clock.now(), L = Object.values(D.lots).sort((x, y) => y.t - x.t); bal.replaceChildren(purse(a)); const rows = L.map(l => { const p = piece(a, l.f); if (!p) return null; const o = V.live(l, now), best = Math.max(0, ...o.map(x => x.p)), end = V.closed(l, now), nw = Math.max(0, V.arrived(l, now).length - (l.seen ?? 0)); return h('button.item', { type: 'button', onclick: () => P.lot(l.id) }, well(p), h('span', null, h('b', null, p.n), h('small', null, end ? 'Terminada' : `Termina en ${left(l.t + V.AUCTION - now)}`)), h('em', null, best ? h('span', { style: 'color:var(--gold2)' }, euros(best)) : 'Sin ofertas', h('small', null, o.length ? `${o.length} ${o.length === 1 ? 'oferta' : 'ofertas'}${nw ? `, ${nw} ${nw === 1 ? 'nueva' : 'nuevas'}` : ''}` : end ? '' : 'de momento'))); }).filter(Boolean) as HTMLElement[];
    box.replaceChildren(...rows.length ? [h('p.note', null, 'Los compradores son simulados: no hay otras personas ni dinero real.'), ...rows] : [h('div.empty', null, icon('gavel'), h('h3', null, 'Nada en subasta'), 'Elige una pieza de tu colección y recibirás ofertas durante 48 horas. Tú decides si aceptas alguna. Los compradores son simulados.')]);
  };
  const el = P.page('Subastas', [box], bal, () => { clearInterval(iv); P.live = null; }); el.append(h('div.foot', null, h('button.big', { type: 'button', onclick: () => pick(P) }, icon('plus'), 'Subastar una pieza'))); const iv = setInterval(put, 15_000); P.live = put; put();
}
/** Elegir qué se subasta: una fila por tipo; si hay repetidas, se escoge después el ejemplar. */
function pick(P: Pages) {
  const a = P.app, D = a.d, g = new Map<string, string[]>(); for (const [k, f] of Object.entries(D.finds)) if (!f.s && a.cat.get(f.c) && a.prices.coin(f.c) > 0) (g.get(f.c) ?? g.set(f.c, []).get(f.c)!).push(k); for (const [k, f] of Object.entries(D.relics)) if (!f.s && a.relics.get(k)) g.set(`r:${k}`, [`r:${k}`]);
  const L = [...g.values()].map(k => ({ k, p: piece(a, k[0]!)! })).sort((x, y) => y.p.v - x.p.v), box = h('div'); let n = 0; const more = () => { for (const { k, p } of L.slice(n, n += 40)) box.append(h('button.item', { type: 'button', onclick: () => units(P, k) }, well(p), h('span', null, h('b', null, p.n), h('small', null, k.length > 1 ? `Tienes ${k.length}` : V.lotOf(D, k[0]!) ? 'Ya está en subasta' : p.sub)), h('em', null, euros(p.v)))); }; more();
  const el = P.page('¿Qué quieres subastar?', [L.length ? box : h('div.empty', null, icon('tray'), h('h3', null, 'Todavía no tienes nada'), 'Cuando encuentres monedas o tesoros podrás subastarlos aquí.')]), s = el.querySelector('.scroll')!; s.addEventListener('scroll', () => { if (n < L.length && s.scrollTop + s.clientHeight > s.scrollHeight - 500) more(); }, { passive: true });
}
/** Los ejemplares concretos de una pieza. */
export function units(P: Pages, keys: string[]) {
  const a = P.app, D = a.d, L = keys.filter(k => V.exists(D, k) && !V.saleOf(D, k)).map(k => piece(a, k)!).filter(Boolean).sort((x, y) => x.t - y.t); if (!L.length) return; if (L.length === 1) { const l = V.lotOf(D, L[0]!.key); if (l) P.lot(l.id); else offer(P, L[0]!); return; }
  P.sheet(L[0]!.n, [h('p', null, 'Elige el ejemplar. Los demás se quedan en tu colección.'), h('div', { style: 'max-height:46vh;overflow:auto;margin:0 -4px;padding:0 4px' }, ...L.map((p, i) => { const l = V.lotOf(D, p.key); return h('button.item', { type: 'button', onclick: () => { P.back(); if (l) P.lot(l.id); else offer(P, p); } }, well(p), h('span', null, h('b', null, `Ejemplar ${i + 1}`), h('small', null, p.sub)), l ? h('em', null, h('small', null, 'En subasta')) : icon('next', 'go')); }))], []);
}
function offer(P: Pages, p: Piece) {
  const a = P.app; P.sheet('Poner en subasta', [h('div.item', { style: 'border:0;padding-top:0' }, well(p), h('span', null, h('b', null, p.n), h('small', null, p.sub)), h('em', null, euros(p.v), h('small', null, 'estimado'))), 'Durante 48 horas llegarán ofertas de compradores simulados. No se vende hasta que aceptes una, y puedes retirarla cuando quieras.'], [['Sacar a subasta', () => { const l = V.list(a.d, p.key, p.v, p.r, clock.now()); if (!l) { a.hud.toast('Esa pieza ya no está disponible.'); return; } void a.store.commit(); a.audio.ui('go'); P.refresh(); P.live?.(); a.hud.toast('En subasta. Te avisaré cuando haya ofertas.'); }], ['Ahora no', null]]);
}
export function lot(P: Pages, id: string) {
  const a = P.app, box = h('div'), foot = h('div.foot'); let dead = false; const put = () => {
    const D = a.d, l = D.lots[id], p = l && piece(a, l.f); if (!l || !p) { if (!dead) { dead = true; P.back(); } return; } const now = clock.now(), A = V.arrived(l, now), end = V.closed(l, now), ok = V.live(l, now).length; if ((l.seen ?? 0) !== A.length) { l.seen = A.length; a.store.touch(); a.hud.badges(); }
    const act = (i: number) => { const o = l.o[i]!; P.sheet(`Vender por ${euros(o.p)}`, [`${p.n} saldrá de tu colección y ${euros(o.p)} pasarán a tu saldo. No se puede deshacer.${V.isRelic(l.f) ? ' En el catálogo seguirá marcado como encontrado.' : ''}`], [['Vender', () => { const x = V.accept(a.d, id, i, clock.now()); if (!x) { a.hud.toast('Esa oferta ya no está disponible.'); return; } dead = true; void a.store.commit(); P.refresh(); P.back(); P.live?.(); a.audio.coins(9); a.haptics.ready(); a.hud.badges(); a.hud.toast(`Vendido. Tu saldo es de ${euros(a.wealth.balance)}.`, 4600); }], ['Ahora no', null]]); };
    box.replaceChildren(h('div.item', { style: 'border:0;padding:0 0 14px' }, h(`div.well${p.sq ? '.sq' : ''}`, { style: 'width:92px' }, p.img()), h('span', null, h('b', { style: 'font:400 22px/1.12 var(--disp)' }, p.n), h('small', null, p.sub), h('small', { style: `color:${RCOL[p.r]}` }, `Valor estimado: ${euros(l.v)}`))),
      h('p.note', null, end ? ok ? 'La subasta ha terminado. Las ofertas siguen en pie hasta que decidas.' : 'La subasta ha terminado sin ninguna oferta que quieras. Puedes sacarla otra vez.' : `Termina en ${left(l.t + V.AUCTION - now)}. ${A.length ? 'Pueden llegar más ofertas.' : 'Aún no ha llegado ninguna oferta.'}`),
      ...A.map((o, k) => ({ o, i: l.o.indexOf(o), k })).reverse().map(({ o, i }) => { const d = Math.round((o.p / l.v - 1) * 100); return h(`div.offer${o.no ? '.no' : ''}`, null, h('div', null, h('b', null, euros(o.p)), h('small', { style: 'display:block;margin-top:4px' }, `${V.BUYERS[o.who] ?? 'Comprador'}. ${d === 0 ? 'Lo estimado' : d > 0 ? `${d} % más de lo estimado` : `${-d} % menos de lo estimado`}`)), ...o.no ? [h('small', null, 'Rechazada')] : [h('button.ibtn', { type: 'button', 'aria-label': 'Rechazar', title: 'Rechazar', onclick: () => { V.reject(a.d, id, i, clock.now()); void a.store.commit(); put(); } }, icon('close')), h('button.big', { type: 'button', onclick: () => act(i) }, 'Aceptar')]); }));
    foot.replaceChildren(h('button.big.dark', { type: 'button', onclick: () => { V.withdraw(a.d, id); dead = true; void a.store.commit(); P.refresh(); P.back(); P.live?.(); a.hud.toast('Retirada: sigue en tu colección.'); } }, 'Retirar'), ...end && !ok ? [h('button.big', { type: 'button', onclick: () => { V.withdraw(a.d, id); const n = V.list(a.d, l.f, p.v, p.r, clock.now()); void a.store.commit(); if (n) { id = n.id; put(); P.live?.(); a.hud.toast('Otra vez en subasta.'); } } }, 'Sacar otra vez')] : []);
  }; const prev = P.live, el = P.page('Subasta', [box], purse(a), () => { clearInterval(iv); P.live = prev; prev?.(); }); el.append(foot); const iv = setInterval(put, 15_000); put();
}
// ------------------------------------------------------------------ cofre
export function chest(P: Pages) {
  const a = P.app, D = a.d, now = clock.now(), W = a.wealth, ph = V.chestPhase(D, W.historic, now), lv = V.level(W.historic), N = V.nextStep(W.historic), has = V.STEPS[Math.max(0, lv)]![1], far = D.chest.at && a.here ? distLL(a.here, { lat: D.chest.at.zlat, lon: D.chest.at.zlon }) : 0;
  const line = ph.k === 'locked' ? `Cuando lo que has encontrado valga 500\u00a0€, se enterrará un cofre cerca de ti.` : ph.k === 'buried' ? `Está dentro del círculo del mapa y trae ${has} monedas. Te espera el tiempo que haga falta.` : ph.k === 'wait' ? `Aparecerá otro en ${left(ph.at - now)}, con ${has} monedas.` : 'La pista aparecerá en cuanto estés cerca de calles o parques.';
  P.sheet(ph.k === 'buried' ? 'Hay un cofre enterrado' : ph.k === 'locked' ? 'Tu primer cofre' : 'El próximo cofre', [h('img.hero', { src: `${import.meta.env.BASE_URL}c/${Math.max(0, lv)}.webp`, alt: '' }), line, h('div.steps', { 'aria-hidden': 'true' }, ...V.STEPS.map(([v], i) => { const from = i ? V.STEPS[i - 1]![0] : 0; return h('i', { style: `--p:${Math.max(0, Math.min(1, (W.historic - from) / (v - from)))}` }); })), h('p', { style: 'font-size:14px;color:var(--mute)' }, N ? `Valor histórico: ${euros(W.historic)}. Con ${euros(N[0])}, los cofres traerán ${N[1]} monedas.` : `Valor histórico: ${euros(W.historic)}. Tus cofres ya traen el máximo: ${fmtInt(has)} monedas.`), far > 20_000 ? h('p', null, `Está a ${Math.round(far / 1000)} km de aquí.`) : null],
    ph.k === 'buried' ? [['Ver en el mapa', () => { P.closeAll(); a.map.flyTo({ lat: D.chest.at!.zlat, lon: D.chest.at!.zlon }, 900); a.map.follow = false; }], far > 20_000 ? ['Traerlo a esta zona', () => void a.moveChest()] : ['Cerrar', null]] : [['Entendido', null]]);
}

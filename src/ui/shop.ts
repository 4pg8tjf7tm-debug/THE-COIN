/** Tienda de detectores: se pagan con el saldo de las subastas. Cambian de aspecto y de timbre, no de alcance. */
import { buyRig, ownsRig } from '../core/vault';
import { clock } from '../core/clock';
import { RIGS, rigOf, type Rig } from '../data/rigs';
import { btn, euros, h, icon } from './dom';
import { purse } from './market';
import type { Pages } from './pages';
export function shop(P: Pages) {
  const a = P.app, V = a.showcase, B = import.meta.env.BASE_URL; let cur = rigOf(a.d.rig), tok = 0; V.cy = .27; V.room = .46; const bal = h('div', { style: 'margin-left:auto' }), body = h('div.body', { style: 'flex:1' }), row = h('div.row'), rail = h('div.rail', { role: 'listbox', 'aria-label': 'Detectores' }), wait = h('div.facebar', { style: 'bottom:calc(52% + 12px)', hidden: true }, h('span.chip', null, 'Preparando el detector…'));
  const wear = (r: Rig) => { a.d.rig = r.id; a.equip(); void a.store.commit(); put(); a.hud.toast(`Llevas ${r.n}.`, 2000); };
  const buy = (r: Rig) => { const b = a.wealth.balance; P.sheet(`Comprar ${r.n}`, [`Cuesta ${euros(r.price)} de tu saldo. Te quedarán ${euros(b - r.price)}.`, h('p', { style: 'color:var(--mute);font-size:14px' }, 'Cambia el aspecto y el sonido del detector. Encuentra lo mismo que los demás.')], [['Comprar', () => { const k = buyRig(a.d, r.id, r.price, a.prices, clock.now()); if (k === 'poor') { a.hud.toast('No tienes saldo suficiente.'); return; } a.audio.coins(16); a.haptics.ready(); wear(r); }], ['Ahora no', null]]); };
  const put = () => {
    const own = ownsRig(a.d, cur.id), on = a.d.rig === cur.id, b = a.wealth.balance; bal.replaceChildren(purse(a)); body.replaceChildren(h('span.rar', { style: '--rc:var(--gold)' }, cur.style), h('h1', null, cur.n), h('p', { style: 'margin-bottom:6px' }, cur.d), h('p', { style: 'font-size:14px;color:var(--mute);margin:0' }, own ? on ? 'Es el que llevas ahora.' : 'Ya es tuyo.' : b >= cur.price ? euros(cur.price) : `${euros(cur.price)}. Te faltan ${euros(cur.price - b)}: consigue saldo en las subastas.`));
    row.replaceChildren(h('button.big.dark', { type: 'button', 'data-snd': 'no', style: 'flex:none;width:58px;padding:0', 'aria-label': 'Escuchar cómo suena', title: 'Escuchar cómo suena', onclick: () => a.audio.sample(cur.v) }, icon('sound')), own ? h('button.big', { type: 'button', disabled: on, onclick: () => wear(cur) }, on ? 'Equipado' : 'Equipar') : h('button.big', { type: 'button', disabled: b < cur.price, onclick: () => buy(cur) }, `Comprar por ${euros(cur.price)}`));
    for (const e of rail.children) { const r = rigOf((e as HTMLElement).dataset.id!), o = ownsRig(a.d, r.id); e.classList.toggle('on', r === cur); e.setAttribute('aria-selected', String(r === cur)); const s = e.lastElementChild as HTMLElement; s.className = o ? 'own' : b >= r.price ? 'can' : ''; s.textContent = a.d.rig === r.id ? 'Equipado' : o ? 'Tuyo' : euros(r.price); }
  };
  const see = (r: Rig) => { cur = r; put(); const k = ++tok; wait.hidden = false; void a.openShow({ rig: r.id }, '#dab56d').finally(() => { if (k === tok) wait.hidden = true; }); (rail.querySelector('.on') as HTMLElement | null)?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' }); };
  rail.append(...RIGS.map(r => h('button', { type: 'button', role: 'option', 'data-id': r.id, 'data-snd': 'tab', 'aria-label': r.n, onclick: () => { if (r !== cur) see(r); } }, h('img', { src: `${B}r/${r.id}.webp`, alt: '', loading: 'lazy', decoding: 'async', draggable: false }), h('span'))));
  P.push(h('section.page.viewer', { role: 'dialog', 'aria-label': 'Tienda' }, h('div.top', null, btn('back', 'Volver', () => P.back()), h('h2', null, 'Detectores'), bal), wait, h('div.card', { style: 'top:51%;max-height:none' }, body, rail, row)), () => a.closeViewer()); see(cur);
}

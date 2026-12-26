import type { Coin } from './types';
/** Fichas personales para los escondites. No son monedas: no cuentan en la colección ni en el valor. */
const T = (id: string, n: string, k: Coin['k'], m: string, l: string, r = '', bm = 'star-formation'): Coin => ({ id: `ob-${id}`, n, c: 'Ficha personal', y: '', yn: 2026, k, dm: 34, w: 18, r: 0, e: [0, 0], eb: 'n', eg: '', t: 'Una ficha de The Coin para tus propios escondites. No es una moneda real.', a: { l, m }, b: { l: r || 'THE COIN', m: bm }, src: 'aureo', era: 'Fichas' });
export const TOKENS: Coin[] = [T('ancla', 'Ficha del ancla', 'Bs', 'anchor', 'AQUÍ ME QUEDO'), T('estrella', 'Ficha de la estrella', 'Au', 'polar-star', 'SIGUE BUSCANDO'), T('corazon', 'Ficha del corazón', 'Cu', 'hearts', 'PARA TI'), T('llave', 'Ficha de la llave', 'Br', 'key', 'GUARDA EL SECRETO'), T('trebol', 'Ficha del trébol', 'NG', 'clover', 'BUENA SUERTE'), T('buho', 'Ficha del búho', 'Ag', 'barn-owl', 'LO VI PRIMERO')];
/** La moneda del tutorial: la primera de todos los jugadores, y se queda en la colección. */
export const DEMO = 'ph-1111924';

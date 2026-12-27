/**
 * El patrimonio del jugador: valor de lo encontrado, valor de lo que conserva, saldo de las ventas, cofres y subastas.
 * Nada se apunta dos veces: todo se deriva de los hallazgos, de las ventas anotadas en cada uno y de los detectores comprados.
 * Los compradores son simulados; no interviene nadie más ni hay dinero de verdad.
 */
import { hash32, mulberry } from './rng';
import type { Lot, Offer, Save, Sale } from './save';
export const HOUR = 3_600_000, DAY = 24 * HOUR, AUCTION = 48 * HOUR;
/** Valor histórico acumulado (€) → monedas del siguiente cofre. */
export const STEPS: readonly [value: number, coins: number][] = [[500, 3], [1000, 5], [5000, 8], [25_000, 12], [50_000, 15], [100_000, 20]];
/** Precio de una pieza por su clave de hallazgo. */ export interface Prices { coin(id: string): number; relic(id: string): number; }
export const isRelic = (key: string) => key.startsWith('r:');
export const saleOf = (s: Save, key: string): Sale | undefined => isRelic(key) ? s.relics[key.slice(2)]?.s : s.finds[key]?.s;
export const exists = (s: Save, key: string) => isRelic(key) ? key.slice(2) in s.relics : key in s.finds;
export const priceOf = (s: Save, key: string, P: Prices) => isRelic(key) ? P.relic(key.slice(2)) : P.coin(s.finds[key]?.c ?? '');
export interface Wealth { /** todo lo encontrado alguna vez, vendido o no */ historic: number; /** lo que sigue en la colección */ owned: number; /** saldo virtual */ balance: number; sold: number; }
export function wealth(s: Save, P: Prices): Wealth {
  const w: Wealth = { historic: 0, owned: 0, balance: 0, sold: 0 }, add = (v: number, x?: Sale) => { w.historic += v; if (x) { w.balance += x.p; w.sold++; } else w.owned += v; };
  for (const f of Object.values(s.finds)) add(P.coin(f.c), f.s); for (const [id, f] of Object.entries(s.relics)) add(P.relic(id), f.s); for (const r of Object.values(s.rigs)) w.balance -= r.p; w.balance = Math.round(w.balance * 100) / 100; return w;
}
// ------------------------------------------------------------------ cofres
/** Escalón alcanzado: -1 = aún ninguno. */ export const level = (historic: number) => STEPS.filter(s => historic >= s[0]).length - 1;
export const nextStep = (historic: number) => STEPS[level(historic) + 1] ?? null;
export type ChestPhase = { k: 'locked'; need: number } | { k: 'wait'; at: number } | { k: 'ready' } | { k: 'buried' };
/** En qué punto está el cofre. Si el reloj del móvil se atrasa, la espera nunca pasa de 24 horas. */
export function chestPhase(s: Save, historic: number, now: number): ChestPhase { if (s.chest.at) return { k: 'buried' }; if (level(historic) < 0) return { k: 'locked', need: STEPS[0]![0] - historic }; if (s.chest.n && s.chest.t > now + 60_000) s.chest.t = now; const at = s.chest.t + DAY; return s.chest.n && now < at ? { k: 'wait', at } : { k: 'ready' }; }
export const chestId = (s: Save) => `cofre:${s.seed.toString(36)}:${s.chest.n}`; export const isChest = (tid: string) => tid.startsWith('cofre:');
/** Contenido del cofre número n: siempre el mismo por mucho que se cierre la aplicación o se tarde en abrirlo. */
export function chestCoins(s: Save, lv: number, draw: (u: number) => string): string[] { const g = mulberry(hash32(s.seed, 0xc0f2e, s.chest.n)); return Array.from({ length: STEPS[Math.max(0, lv)]![1] }, () => draw(g())); }
/** Entrega las monedas una sola vez y pone en marcha las 24 horas. Devuelve las claves nuevas. */
export function collectChest(s: Save, coins: readonly string[], where: string, now: number): string[] { if (!s.chest.at) return []; const id = chestId(s), keys: string[] = []; coins.forEach((c, k) => { const key = `${id}:${k}`; if (!(key in s.finds)) { s.finds[key] = { c, t: now, p: where }; keys.push(key); } }); s.chest = { n: s.chest.n + 1, t: now, at: null }; return keys; }
// ------------------------------------------------------------------ subastas
export const BUYERS = ['Coleccionista de Burgos', 'Anticuario de Lisboa', 'Numismático de Valencia', 'Galería de París', 'Coleccionista de Sevilla', 'Casa de Londres', 'Aficionado de Zaragoza', 'Anticuaria de Oviedo', 'Coleccionista de Milán', 'Gabinete de Salamanca', 'Coleccionista de Bogotá', 'Numismática de Viena', 'Anticuario de Palma', 'Coleccionista de Berlín', 'Aficionada de Murcia', 'Museo privado de Bilbao'] as const;
export const lotOf = (s: Save, key: string): Lot | undefined => Object.values(s.lots).find(l => l.f === key);
const nice = (v: number) => { const q = v < 5 ? .05 : v < 50 ? .5 : v < 500 ? 5 : v < 5000 ? 10 : v < 50_000 ? 50 : 500; return Math.max(.01, Math.round(Math.round(v / q) * q * 100) / 100); };
/** De una a cinco ofertas repartidas en 48 horas. Lo raro atrae a más gente y con precios más dispersos. */
export function offers(v: number, rarity: number, now: number, seed: number): Offer[] {
  const g = mulberry(seed), gauss = () => Math.sqrt(-2 * Math.log(1 - g())) * Math.cos(6.283185 * g()), n = Math.max(1, Math.min(5, Math.round(1.6 + rarity * .45 + gauss() * .95))), who: number[] = []; let mood = 1 + gauss() * .07;
  const at = Array.from({ length: n }, () => { const u = g(); return (.012 + .975 * (u < .55 ? u * u / .55 * .9 : u)) * AUCTION; }).sort((a, b) => a - b); return at.map((dt, i) => { let w = Math.floor(g() * BUYERS.length); while (who.includes(w)) w = (w + 1) % BUYERS.length; who.push(w); mood += .02 * i * g(); return { t: Math.round(now + dt), p: nice(v * Math.max(.6, Math.min(1.45, mood * (.95 + gauss() * (.10 + rarity * .015))))), who: w }; });
}
/** Saca a subasta una unidad concreta. null = no está en tu poder o ya se subasta. */
export function list(s: Save, key: string, v: number, rarity: number, now: number, seed = (Math.random() * 2 ** 32) >>> 0): Lot | null { if (!exists(s, key) || saleOf(s, key) || lotOf(s, key) || !(v > 0)) return null; const id = `${now.toString(36)}-${(seed >>> 0).toString(36)}`, l: Lot = { id, f: key, t: now, v, o: offers(v, rarity, now, seed), seen: 0 }; s.lots[id] = l; return l; }
/** Ofertas que ya han llegado, incluidas las rechazadas. */ export const arrived = (l: Lot, now: number) => l.o.filter(o => o.t <= now);
export const live = (l: Lot, now: number) => arrived(l, now).filter(o => !o.no); export const closed = (l: Lot, now: number) => now >= l.t + AUCTION;
export const fresh = (s: Save, now: number) => Object.values(s.lots).reduce((n, l) => n + Math.max(0, arrived(l, now).length - (l.seen ?? 0)), 0);
/** Vende esa unidad al precio de esa oferta. Una sola vez: la venta queda anotada en el propio hallazgo. */
export function accept(s: Save, lot: string, i: number, now: number): Sale | null { const l = s.lots[lot], o = l?.o[i]; if (!l || !o || o.no || o.t > now || !exists(s, l.f) || saleOf(s, l.f)) return null; const x: Sale = { t: now, p: o.p }; if (isRelic(l.f)) s.relics[l.f.slice(2)]!.s = x; else s.finds[l.f]!.s = x; for (const [k, q] of Object.entries(s.lots)) if (q.f === l.f) delete s.lots[k]; return x; }
export function reject(s: Save, lot: string, i: number, now: number): boolean { const o = s.lots[lot]?.o[i]; if (!o || o.t > now || o.no) return false; o.no = 1; return true; }
export const withdraw = (s: Save, lot: string): boolean => { if (!(lot in s.lots)) return false; delete s.lots[lot]; return true; };
// ------------------------------------------------------------------ detectores
export type Buy = 'ok' | 'owned' | 'poor';
export function buyRig(s: Save, id: string, price: number, P: Prices, now: number): Buy { if (id === 'clasico' || id in s.rigs) return 'owned'; if (wealth(s, P).balance + 1e-6 < price) return 'poor'; s.rigs[id] = { t: now, p: price }; return 'ok'; }
export const ownsRig = (s: Save, id: string) => id === 'clasico' || id in s.rigs;

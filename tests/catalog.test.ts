import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { RARITY, TOTAL, fmtOneIn } from '../src/core/probability';
import { Catalog } from '../src/data/catalog';
import { mulberry } from '../src/core/rng';
import { fresh, loot, tally } from '../src/core/save';
import { DEMO, TOKENS } from '../src/data/tokens';
import { METAL, thickness, type Coin } from '../src/data/types';
import motifs from '../src/data/motifs.json';
const C = JSON.parse(readFileSync('public/data/coins.json', 'utf8')).coins as Coin[], K = new Catalog(C), M = motifs as Record<string, string>;
describe('catálogo', () => {
  it('identificadores únicos y campos válidos', () => {
    expect(new Set(C.map(c => c.id)).size).toBe(C.length); const bad: string[] = [];
    for (const c of C) { const ok = c.n && c.c && c.y && Number.isFinite(c.yn) && c.yn >= -700 && c.yn <= 2026 && c.k in METAL && (!c.k2 || c.k2 in METAL) && c.dm >= 5 && c.dm <= 110 && (c.w === undefined || (c.w > .1 && c.w < 1200)) && c.t.length > 10 && c.e[0] >= 0 && c.e[1] >= c.e[0] && c.r >= 0 && c.r <= 6 && ['t', 'm', 'a', 'f', 'n'].includes(c.eb); if (!ok) bad.push(c.id); } expect(bad).toEqual([]);
  });
  it('ninguna ficha repetida (mismo emisor, nombre y fecha)', () => { const s = new Map<string, string>(), dup: string[] = []; for (const c of C) { const k = `${c.n}|${c.c}|${c.y}`; if (s.has(k)) dup.push(`${s.get(k)} = ${c.id}`); s.set(k, c.id); } expect(dup).toEqual([]); });
  it('motivos existentes y espesor razonable', () => { const bad = [...C, ...TOKENS].filter(c => [c.a.m, c.b.m].some(m => m && !(m in M)) || !(thickness(c) >= .5 && thickness(c) < 14)).map(c => c.id); expect(bad).toEqual([]); });
  it('las fotografías anunciadas están incluidas, en grande y en miniatura', () => { for (const c of C) if (c.ph) for (const s of c.ph === 1 ? ['a', 'b'] : ['a']) for (const d of ['', 't/']) expect(existsSync(`public/coins/${d}${c.pf ?? c.id}_${s}.webp`), `${d}${c.id}_${s}`).toBe(true); });
  it('la suma de probabilidades es exactamente el 100 %', () => { let s = 0; for (const w of K.lottery.w) s += w; expect(s).toBe(TOTAL); expect(RARITY.reduce((a, r) => a + r.budget, 0)).toBeCloseTo(1, 12); });
  it('a mayor rareza, menor probabilidad individual, sin solapes', () => { const p = RARITY.map((_, r) => C.filter(c => c.r === r).map(c => K.p(c.id))); for (let r = 0; r < 6; r++) expect(Math.min(...p[r]!), RARITY[r]!.key).toBeGreaterThan(Math.max(...p[r + 1]!)); });
  it('las repetidas salen de verdad: una de cada cincuenta en España, y no la mitad', () => { const es = K.at({ lat: 41.65, lon: -4.72 }, 'ES'); let d = 0; const N = 600; for (let s = 0; s < N; s++) { const r = mulberry(s * 91 + 5), S = new Set<string>(); for (let i = 0; i < 50; i++) S.add(K.pick(r(), es)); d += 50 - S.size; } console.log('repetidas en 50 hallazgos', (d / N).toFixed(2)); expect(d / N).toBeGreaterThan(.6); expect(d / N).toBeLessThan(5); const sp = C.filter(c => c.r === 0 && c.tg === 'euro' && c.c === 'España').reduce((a, c) => a + K.p(c.id, es), 0); expect(sp).toBeGreaterThan(.05); expect(sp).toBeLessThan(.2); });
  it('el botín suma cada ejemplar, también los repetidos', () => { const [a, b] = [C[0]!, C[9]!], s = fresh(1); s.finds = { x: { c: a.id, t: 1 }, y: { c: a.id, t: 2 }, z: { c: b.id, t: 3 }, w: { c: 'no-existe', t: 4 } }; const L = loot(tally(s), id => K.get(id)); expect(L.pieces).toBe(3); expect(L.repeats).toBe(1); expect(L.value).toBeCloseTo(a.e[0] + a.e[1] + (b.e[0] + b.e[1]) / 2, 6); expect(L.lo).toBeCloseTo(2 * a.e[0] + b.e[0], 6); expect(L.value).toBeGreaterThanOrEqual(L.lo); expect(L.value).toBeLessThanOrEqual(L.hi); });
  it('«1 entre N» es la probabilidad del sorteo', () => { for (const c of C) { const n = +fmtOneIn(K.oneIn(c.id)).replace(/\D/g, '').slice(1); expect(Math.abs(n * K.p(c.id) - 1)).toBeLessThan(1 / n + 1e-9); } });
  it('el sorteo reproduce las probabilidades (2 millones de tiradas)', () => { const n = new Array(7).fill(0), N = 2e6; let x = 12345; for (let i = 0; i < N; i++) { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; n[C[K.lottery.pick(x / 2 ** 32)]!.r]++; } RARITY.forEach((r, i) => { const e = r.budget * N, s = Math.sqrt(e); expect(Math.abs(n[i] - e), r.key).toBeLessThan(5 * s); }); });
  it('euros: los 8 valores de cada país y conmemorativas hasta 2026', () => { const E = C.filter(c => c.tg === 'euro'), by = new Map<string, Set<string>>(); for (const c of E) (by.get(c.c) ?? by.set(c.c, new Set()).get(c.c)!).add(c.nom!); expect(by.size).toBe(25); for (const [k, s] of by) expect(s.size, k).toBe(8); const cc = C.filter(c => c.tg?.includes('conmemorativa')); expect(cc.length).toBeGreaterThan(550); expect(Math.max(...cc.map(c => c.yn))).toBe(2026); expect(cc.every(c => c.dm === 25.75 && c.k2)).toBe(true); });
  it('ningún valor por debajo del metal que contiene', () => { const g: Record<string, number> = { Au: 109.2, Ag: 1.28, Pt: 39.5 }, bad: string[] = []; for (const c of C) if (c.w && g[c.k] && !c.k2 && c.eb !== 'n') { const melt = c.w * g[c.k]!; if (c.e[1] < melt * .35) bad.push(`${c.id} ${c.n} ${c.w} g ${c.e} < ${melt.toFixed(0)}`); } expect(bad).toEqual([]); });
  it('la moneda de demostración tiene foto de las dos caras', () => { expect(K.get(DEMO)!.ph).toBe(1); });
  it('búsqueda sin acentos', () => { expect(K.search('aureo adriano').length + K.search('ESPANA 2 euro').length).toBeGreaterThan(0); expect(K.search('zzzz')).toEqual([]); });
  it('ninguna ficha se contradice: metal, fechas y nombres', () => {
    for (const c of C) {
      if (['Au', 'Ag', 'Pt'].includes(c.k)) expect(c.t, c.id).not.toMatch(/cupron[ií]quel sobre|sin plata/);
      expect(c.n + ' ' + c.t, c.id).not.toMatch(/ {2}|« | »|\d(Th|St|Nd|Rd)\b|undefined|None|C\.\.(?!\.)/);
      expect(!!c.a.m && /^busto d(el emperador|e la emperatriz|e dolley)/i.test(c.a.d ?? '') && !c.a.m.startsWith('p-'), c.id).toBe(false);
    }
  });
});

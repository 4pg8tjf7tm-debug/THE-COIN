import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { GpsFilter } from '../src/core/gpsFilter';
import { REFILL_MS, type CellState } from '../src/core/treasures';
import { plotOf, tileKey } from '../src/core/world';
import { decode } from '../src/map/format';
import { inflateSync } from 'fflate';
import { dist, toLL, toXY } from '../src/core/geo';
import { Lottery, TOTAL, RARITY, fmtOneIn } from '../src/core/probability';
import { Detector, SkyGate, nearField, farField, beepInterval, LocalAnchor } from '../src/core/detector';
import { SaveStore, fresh, merge, migrate, tally, type Backend } from '../src/core/save';
import { Explored } from '../src/core/explored';
import { mulberry } from '../src/core/rng';
const gauss = (r: () => number) => Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(2 * Math.PI * r());
describe('GPS', () => {
  it('quieto: el jugador no se desplaza con 8 m de ruido', () => { const f = new GpsFilter(), r = mulberry(1); let t = 0, path = 0, prev: any = null; for (let i = 0; i < 300; i++) { f.push({ x: gauss(r) * 4, y: gauss(r) * 4, acc: 8, t: t += 1000 }); const p = f.position(t)!; if (i > 20 && prev) path += dist(p, prev); prev = { ...p }; } expect(path).toBeLessThan(12); });
  it('andando: sigue el recorrido con error contenido', () => { const f = new GpsFilter(), r = mulberry(2); let t = 0, e = 0; for (let i = 0; i < 200; i++) { const x = i * 1.3; f.push({ x: x + gauss(r) * 3, y: gauss(r) * 3, acc: 6, t: t += 1000 }); if (i > 20) e = Math.max(e, dist(f.position(t)!, { x, y: 0 })); } expect(e).toBeLessThan(9); });
  it('rechaza saltos y se recupera si persisten', () => { const f = new GpsFilter(); let t = 0; for (let i = 0; i < 20; i++) f.push({ x: 0, y: 0, acc: 5, t: t += 1000 }); expect(f.push({ x: 400, y: 0, acc: 8, t: t += 1000 })).toBe(false); expect(Math.abs(f.position(t)!.x)).toBeLessThan(2); for (let i = 0; i < 6; i++) f.push({ x: 400, y: 0, acc: 8, t: t += 1000 }); expect(f.position(t)!.x).toBeGreaterThan(395); });
  it('marca la pérdida de señal y no extrapola', () => { const f = new GpsFilter(); let t = 0; for (let i = 0; i < 20; i++) f.push({ x: i * 1.4, y: 0, acc: 5, t: t += 1000 }); const a = f.position(t + 2000)!, b = f.position(t + 60000)!; expect(f.quality(t + 20000)).toBe('lost'); expect(dist(a, b)).toBeLessThan(0.01); });
  it('el GPS que calla al pararse no deja al jugador «andando»', () => { const f = new GpsFilter(); let t = 0; for (let i = 0; i < 20; i++) f.push({ x: i * 1.4, y: 0, acc: 5, t: t += 1000 }); expect(f.walking(t + 1000)).toBe(true); expect(f.walking(t + 4000)).toBe(false); expect(f.position(t + 9000)!.x).toBeLessThan(31); f.push({ x: 28, y: 0, acc: 5, t: t += 5000 }); expect(f.walking(t)).toBe(true); });
  it('proyección reversible', () => { const p = { x: -812.4, y: 1533.1 }, q = toXY(toLL(p)); expect(dist(p, q)).toBeLessThan(1e-6); });
});
const tile = decode(inflateSync(new Uint8Array(readFileSync('tests/fixtures/mapa/valladolid.bin'))));
describe('tesoros', () => {
  const mk = () => plotOf(tileKey({ lat: 41.652, lon: -4.728 }), tile, 1234, u => `c${Math.floor(u * 50)}`).f, S = mk().safe, none = () => undefined, c0 = { x: 2000, y: 2200 };
  it('persistentes, únicos y en puntos seguros', () => { const a = mk().near(c0, 900, {}, none, 0), b = mk().near(c0, 900, {}, none, 0); expect(a.length).toBeGreaterThan(25); expect(a).toEqual(b); expect(new Set(a.map(t => t.id)).size).toBe(a.length); });
  it('reparto equilibrado entre celdas', () => { const f = mk(), n = S.keys().map(k => f.cell(k, {}, none, 0).length); expect(Math.max(...n)).toBeLessThanOrEqual(8); expect(n.filter(v => v > 0).length / n.length).toBeGreaterThan(0.99); });
  it('un tesoro recogido no vuelve; la oleada nueva usa otros ids', () => { const f = mk(), st: Record<string, CellState> = {}, got = new Map<string, number>(), cl = (i: string) => got.get(i); const k = S.keys().find(k => f.cell(k, {}, none, 0).length > 1)!; const l = f.cell(k, st, cl, 1000); expect(l.length).toBeGreaterThan(0); l.forEach(t => got.set(t.id, 1000)); expect(f.cell(k, st, cl, 2000)).toEqual([]); expect(f.cell(k, st, cl, 1000 + REFILL_MS - 1)).toEqual([]); const n = f.cell(k, st, cl, 1000 + REFILL_MS); expect(n.length).toBeGreaterThan(0); n.forEach(t => expect(got.has(t.id)).toBe(false)); });
});
describe('probabilidades', () => {
  const items = Array.from({ length: 3000 }, (_, i) => ({ rarity: (i < 300 ? 0 : i < 1000 ? 1 : i < 1900 ? 2 : i < 2600 ? 3 : i < 2900 ? 4 : i < 2980 ? 5 : 6) as any, f: 1 + (i % 5) }));
  it('suman exactamente el 100 %', () => { const L = Lottery.of(items); expect(L.w.reduce((a, b) => a + b, 0)).toBe(TOTAL); });
  it('la frecuencia sorteada coincide con la mostrada', () => { const L = Lottery.of(items), r = mulberry(5), n = 2_000_000, tier = new Array(7).fill(0); let c0 = 0; for (let i = 0; i < n; i++) { const k = L.pick(r()); tier[items[k]!.rarity]++; if (k === 4) c0++; } RARITY.forEach((t, i) => { const s = Math.sqrt(t.budget * (1 - t.budget) / n); expect(Math.abs(tier[i] / n - t.budget)).toBeLessThan(5 * s + 1e-6); }); expect(n / c0 / L.oneIn(4)).toBeGreaterThan(0.93); expect(n / c0 / L.oneIn(4)).toBeLessThan(1.07); });
  it('formato', () => { expect(fmtOneIn(20)).toBe('1 entre 20'); expect(fmtOneIn(1249.6)).toBe('1 entre 1.250'); expect(fmtOneIn(100000)).toBe('1 entre 100.000'); });
});
describe('detector', () => {
  const coil = (x: number, h = 0.04, tilt = 0) => ({ x, z: 0, h, tilt, speed: 0.1 });
  it('señal monótona y gradual', () => { let p = 0; for (let d = 12; d >= 0; d -= 0.05) { const v = nearField(d, coil(0)); expect(v).toBeGreaterThanOrEqual(p); expect(v - p).toBeLessThan(0.12); p = v; } expect(p).toBeGreaterThan(0.95); expect(farField(200)).toBe(0); expect(beepInterval(0)).toBe(Infinity); expect(beepInterval(0.05)).toBeGreaterThan(900); expect(beepInterval(1)).toBeLessThan(80); });
  it('levantar o inclinar la bobina debilita', () => { expect(nearField(0, coil(0, 0.5))).toBeLessThan(0.3); expect(nearField(0, coil(0, 0.04, 1.2))).toBeLessThan(0.4); });
  it('exige objetivo, precisión y estabilidad para excavar', () => { const D = new Detector(), T = [{ id: 'a', x: 0, z: 0 }]; let r = D.reading; for (let i = 0; i < 60; i++) r = D.update(coil(0.5), T, 3, 'search', true, 1 / 60); expect(r.locked).toBe(false); for (let i = 0; i < 20; i++) r = D.update(coil(0.02), T, 3, 'search', true, 1 / 60); expect(r.locked).toBe(false); for (let i = 0; i < 40; i++) r = D.update(coil(0.02), T, 3, 'search', true, 1 / 60); expect(r.locked).toBe(true); for (let i = 0; i < 60; i++) r = D.update(coil(0.02), [], 999, 'search', true, 1 / 60); expect(r.locked).toBe(false); expect(r.s).toBeLessThan(0.01); });
  it('cielo = apagado; seguimiento perdido = sin precisión', () => { const D = new Detector(), T = [{ id: 'a', x: 0, z: 0 }]; for (let i = 0; i < 90; i++) D.update(coil(0), T, 2, 'off', true, 1 / 60); expect(D.reading.s).toBe(0); for (let i = 0; i < 90; i++) D.update(coil(0), T, 2, 'search', false, 1 / 60); expect(D.reading.near).toBe(0); expect(D.reading.locked).toBe(false); });
  it('histéresis de orientación', () => { const g = new SkyGate(), d = Math.PI / 180; expect(g.update(-60 * d)).toBe('search'); expect(g.update(-22 * d)).toBe('search'); expect(g.update(-10 * d)).toBe('idle'); expect(g.update(-22 * d)).toBe('idle'); expect(g.update(30 * d)).toBe('off'); expect(g.update(8 * d)).toBe('off'); expect(g.update(-50 * d)).toBe('search'); });
  it('el anclaje respeta el rumbo y no se mueve', () => { const A = new LocalAnchor(); const p = A.anchor('t', { x: 0, y: 5 }, { x: 0, y: 0 }, { x: 0, z: 0 }, 10, 0, 1); expect(p.x).toBeCloseTo(0); expect(p.z).toBeCloseTo(-5); const q = A.anchor('t', { x: 9, y: 9 }, { x: 1, y: 1 }, { x: 0, z: 0 }, 10, 0, 1); expect(q).toBe(p); const e = A.anchor('u', { x: 5, y: 0 }, { x: 0, y: 0 }, { x: 0, z: 0 }, 10, Math.PI / 2, 1); expect(e.x).toBeCloseTo(0); expect(e.z).toBeCloseTo(-5); });
});
describe('guardado', () => {
  const mem = (): Backend & { m: Map<string, string> } => { const m = new Map<string, string>(); return { m, read: async k => m.get(k) ?? null, write: async (k, d) => { m.set(k, d); }, flush: (k, d) => { m.set(k, d); } }; };
  it('persiste entre sesiones', async () => { const b = mem(), s = new SaveStore(b, 'g'); await s.load(); s.data.finds['t1'] = { c: 'x', t: 1 }; await s.commit(); s.data.finds['t2'] = { c: 'x', t: 2 }; s.flush(); await s.commit(); const r = new SaveStore(b, 'g'); await r.load(); expect(tally(r.data).get('x')).toEqual({ n: 2, have: 2, first: 1 }); });
  it('una ranura corrupta no pierde la partida', async () => { const b = mem(), s = new SaveStore(b, 'g'); s.data.finds['t1'] = { c: 'x', t: 1 }; await s.commit(); await s.commit(); b.m.set('g.a', '{"v":3,"fin'); const r = new SaveStore(b, 'g'); await r.load(); expect(Object.keys(r.data.finds)).toEqual(['t1']); });
  it('importar dos veces no duplica', () => { const a = fresh(1), b = fresh(1); a.finds = { t1: { c: 'x', t: 1 } }; b.finds = { t1: { c: 'x', t: 1 }, t2: { c: 'y', t: 2 } }; const m = merge(merge(a, b), b); expect(tally(m).get('x')!.n).toBe(1); expect(tally(m).get('y')!.n).toBe(1); });
  it('migra versiones antiguas y rechaza basura', () => { const s = migrate({ v: 1, seed: 9, coins: [{ id: 'eur', t: 5 }, { id: 'eur', t: 6 }] }); expect(tally(s).get('eur')!.n).toBe(2); expect(s.v).toBe(4); expect(() => migrate({ hola: 1 })).toThrow(); expect(() => migrate({ v: 99 })).toThrow(); });
  it('no reabre una excavación ya recogida', () => { const f = fresh(1); f.finds['t'] = { c: 'x', t: 1 }; f.dig = { tid: 't', coin: 'x', seed: 1, at: 0 }; expect(migrate(f).dig).toBeNull(); });
  it('zonas exploradas ida y vuelta', () => { const e = new Explored(); e.visit(toLL({ x: 0, y: 0 })); e.visit(toLL({ x: 300, y: 50 })); const g = new Explored(); g.load(e.save()); expect(g.count).toBe(e.count); g.clear(); expect(g.count).toBe(0); });
});

/** Miniaturas perezosas con memoria limitada: foto si la hay; si no, relieve esquemático calculado en segundo plano. */
import type { Coin } from '../data/types';
import { bakeThumb, hasPhoto, photo, type Side } from '../render/coinArt';
import ThumbWorker from './thumbWorker?worker';
type Img = ImageBitmap | HTMLCanvasElement | HTMLImageElement; type Job = { k: string; c: Coin; s: Side; ok: (i: Img) => void; alive: () => boolean };
const N = 168, MAX = 420; let W: Worker | null | undefined; const mem = new Map<string, Img>(), q: Job[] = []; let run: Job[] = [];
function worker() { if (W !== undefined) return W; try { if (typeof OffscreenCanvas === 'undefined') throw 0; W = new ThumbWorker(); W.onmessage = e => { const { k, b } = e.data as { k: string; b?: ImageBitmap }, j = run.filter(x => x.k === k); run = run.filter(x => x.k !== k); if (j[0]) { const i = b ?? bakeThumb(j[0].c, j[0].s, N); put(k, i); j.forEach(x => x.ok(i)); } pump(); }; W.onerror = () => { W = null; q.unshift(...run); run = []; pump(); }; } catch { W = null; } return W; }
const put = (k: string, i: Img) => { mem.set(k, i); if (mem.size > MAX) { const f = mem.keys().next().value!, o = mem.get(f)!; mem.delete(f); if ('close' in o) o.close(); } };
let raf = 0;
function pump() { const w = worker(); if (w) { while (run.length < 3 && q.length) { const j = q.pop()!; if (!j.alive()) continue; if (mem.has(j.k)) { j.ok(mem.get(j.k)!); continue; } const dup = run.some(x => x.k === j.k); run.push(j); if (!dup) w.postMessage({ k: j.k, c: j.c, s: j.s, n: N }); } return; }
  if (raf || !q.length) return; raf = requestAnimationFrame(() => { raf = 0; const t = performance.now(); while (q.length && performance.now() - t < 9) { const j = q.pop()!; if (!j.alive()) continue; const i = mem.get(j.k) ?? bakeThumb(j.c, j.s, N); put(j.k, i); j.ok(i); } pump(); }); }
/** Pinta la miniatura en un lienzo propio del hueco (así una imagen compartida puede liberarse). */
export function thumb(c: Coin, s: Side = 'a'): HTMLCanvasElement {
  const e = document.createElement('canvas'); e.width = e.height = N; e.style.opacity = '0'; let born = true; const draw = (i: Img) => { try { e.getContext('2d')!.drawImage(i, 0, 0, N, N); } catch { /* liberada: se repintará */ } e.style.opacity = ''; }, k = `${c.id}${s}`, hit = mem.get(k); if (hit) { mem.delete(k); mem.set(k, hit); draw(hit); return e; }
  const sch = () => { q.push({ k, c, s, ok: draw, alive: () => born || e.isConnected }); setTimeout(() => { born = false; }, 400); pump(); }; if (hasPhoto(c, s)) photo(c, s, true).then(i => draw(i), sch); else sch(); return e;
}

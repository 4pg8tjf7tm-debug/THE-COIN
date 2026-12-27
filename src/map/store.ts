/** Teselas en memoria: se piden al trabajador, se comparten entre el mapa y los tesoros, y las que no se usan se sueltan. */
import { inflateSync } from 'fflate';
import { cornerOf, keyOf, TileIndex, type Level } from './format';
import type { Ask, Chunk, TileHead } from './worker';
export type { Chunk, TileHead } from './worker';
interface Slot { p: Promise<TileHead>; v?: TileHead; used: number; fail?: number; }
export class TileStore {
  private w: Worker | null = null; private n = 0; private wait = new Map<number, { ok: (v: any) => void; no: (e: Error) => void }>(); private slots = new Map<string, Slot>(); index: TileIndex | null = null; /** la última petición de red ha fallado */ offline = false; onChange: () => void = () => {}; private pins = new Set<string>();
  constructor(readonly base = '') {}
  async init() { const r = await fetch(this.base + 'mapa/indice.bin'); if (!r.ok) throw new Error('mapa'); this.index = new TileIndex(inflateSync(new Uint8Array(await r.arrayBuffer()))); this.hire(); }
  private hire() { if (this.w) return this.w; const w = this.w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }); w.onmessage = (e: MessageEvent<{ id: number; ok?: unknown; no?: string }>) => { const q = this.wait.get(e.data.id); this.wait.delete(e.data.id); if (e.data.no !== undefined) q?.no(new Error(e.data.no)); else q?.ok(e.data.ok); }; w.onerror = () => { for (const q of this.wait.values()) q.no(new Error('trabajador')); this.wait.clear(); this.slots.clear(); w.terminate(); this.w = null; }; return w; }
  private ask<T>(a: Ask extends infer A ? A extends { id: number } ? Omit<A, 'id'> : never : never): Promise<T> { return new Promise((ok, no) => { const id = ++this.n; this.wait.set(id, { ok, no }); this.hire().postMessage({ ...a, id }); }); }
  has(l: Level, key: number) { return !!this.index?.has(l, key); }
  static url(l: Level, key: number) { return l === 'es' ? 'mapa/es.bin' : `mapa/${l}/${Math.floor(key / 1000)}/${key % 1000}.bin`; }
  /** Ya está en memoria (o undefined). */ peek(l: Level, key: number): TileHead | undefined { const s = this.slots.get(l + key); if (s?.v) s.used = performance.now(); return s?.v; }
  busy(l: Level, key: number) { const s = this.slots.get(l + key); return !!s && !s.v && !s.fail; }
  tile(l: Level, key: number): Promise<TileHead> {
    const k = l + key, now = performance.now(); let s = this.slots.get(k); if (s && !(s.fail && now - s.fail > 6000)) { s.used = now; return s.p; } if (!this.has(l, key)) return Promise.reject(new Error('no hay mapa ahí')); const p = this.ask<TileHead>({ do: 'tile', url: new URL(this.base + TileStore.url(l, key), location.href).href, key: k, level: l }); const n: Slot = s = { p, used: now }; this.slots.set(k, n); p.then(v => { n.v = v; this.offline = false; this.trim(); this.onChange(); }, () => { n.fail = performance.now(); this.offline = true; this.onChange(); }); return p;
  }
  chunk(key: number, c: number, asp: number) { return this.ask<Chunk>({ do: 'chunk', key: 'd' + key, c, asp }); }
  /** Estas no se sueltan: son las que rodean al jugador. */ pin(keys: number[]) { this.pins = new Set(keys.map(k => 'd' + k)); }
  onDrop: (l: Level, key: number) => void = () => {};
  private trim() { const max = { d: 14, c: 20, r: 24, e: 2 } as Record<string, number>; for (const l of 'dcr') { const list = [...this.slots].filter(([k, s]) => k[0] === l && s.v && !this.pins.has(k)); if (list.length > max[l]!) for (const [k] of list.sort((a, b) => a[1].used - b[1].used).slice(0, list.length - max[l]!)) { this.slots.delete(k); if (l === 'd') this.w?.postMessage({ do: 'forget', key: k }); this.onDrop(l as Level, +k.slice(1)); } } }
}
export { cornerOf, keyOf };

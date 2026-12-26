import type { Backend } from '../core/save';
import { native } from './env';
let saves = 0; const saving = new Map<number, (ok: boolean) => void>();
/** Android: archivos privados de la aplicación (sobreviven a las actualizaciones). */
const nativeBackend = (): Backend => ({ async read(k) { return native!.readSave(k); },
  // El disco de un móvil modesto tarda decenas de ms en confirmar: se escribe en otro hilo y aquí solo se espera el aviso.
  async write(k, d) { const n = native!; if (!n.saveLater) { n.writeSave(k, d); return; } window.aureo ??= {}; window.aureo.onSaved ??= (id: number, ok: boolean) => { const f = saving.get(id); saving.delete(id); f?.(ok); }; const id = ++saves; const ok = await new Promise<boolean>(r => { saving.set(id, r); setTimeout(() => { if (saving.delete(id)) r(false); }, 8000); n.saveLater!(k, d, id); }); if (!ok) throw new Error('No se ha podido guardar la partida'); },
  flush(k, d) { native!.writeSave(k, d); } });
const ls = { get(k: string) { try { return localStorage.getItem(k); } catch { return null; } }, set(k: string, v: string) { try { localStorage.setItem(k, v); return true; } catch { return false; } } };
/** Web: IndexedDB, con copia síncrona en localStorage al cerrar la página (IndexedDB no garantiza terminar a tiempo). */
class WebBackend implements Backend {
  private db: Promise<IDBDatabase> | null = null; volatile = false;
  private open() { return this.db ??= new Promise((ok, no) => { const r = indexedDB.open('aureo', 1); r.onupgradeneeded = () => r.result.createObjectStore('partidas'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); r.onblocked = () => no(new Error('bloqueada')); }); }
  async read(k: string) { if (k.endsWith('.x')) return ls.get(k); try { const d = await this.open(); return await new Promise<string | null>((ok, no) => { const r = d.transaction('partidas').objectStore('partidas').get(k); r.onsuccess = () => ok(r.result ?? null); r.onerror = () => no(r.error); }); } catch { return ls.get(k); } }
  async write(k: string, v: string) { try { const d = await this.open(); await new Promise<void>((ok, no) => { const t = d.transaction('partidas', 'readwrite', { durability: 'strict' } as any); t.objectStore('partidas').put(v, k); t.oncomplete = () => ok(); t.onerror = t.onabort = () => no(t.error); }); } catch (e) { if (!ls.set(k, v)) { this.volatile = true; throw e; } } }
  flush(k: string, v: string) { if (!ls.set(k, v)) { try { const o = JSON.parse(v); if (o.dig) { delete o.dig.sand; ls.set(k, JSON.stringify(o)); } } catch { /* sin espacio: queda la última ranura */ } } }
}
export const backend = (): Backend => native ? nativeBackend() : new WebBackend();
export async function persistStorage() { try { return !!(await navigator.storage?.persist?.()); } catch { return false; } }
/** Copia de seguridad: archivo cuando se puede; si no (visor incrustado), el texto queda para copiarlo a mano. */
export function exportFile(name: string, text: string): 'ok' | 'copy' {
  if (native) { native.exportFile(name, text); return 'ok'; }
  if (window.self !== window.top) return 'copy';
  const a = document.createElement('a'), u = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.href = u; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 4000); return 'ok';
}
export function pickFile(): Promise<string | null> {
  if (native) return new Promise(ok => { window.aureo ??= {}; window.aureo.onImport = (s: string | null) => ok(s); native!.importFile(); });
  return new Promise(ok => { const i = document.createElement('input'); i.type = 'file'; i.accept = '.json,.aureo,application/json'; i.onchange = () => { const f = i.files?.[0]; if (f && f.size < 40e6) f.text().then(ok, () => ok(null)); else ok(null); }; i.addEventListener('cancel', () => ok(null)); i.click(); });
}

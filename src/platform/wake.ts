import { native } from './env';
let lock: any = null, want = false;
/** Mantiene la pantalla encendida solo mientras se busca o se excava. */
export async function keepAwake(on: boolean) { want = on; if (native) { native.keepAwake(on); return; } try { if (on && !lock) { lock = await (navigator as any).wakeLock?.request('screen'); if (lock) lock.addEventListener('release', () => { lock = null; }); if (!want) { lock?.release(); lock = null; } } else if (!on && lock) { const l = lock; lock = null; await l.release(); } } catch { lock = null; } }
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (!document.hidden && want) void keepAwake(true); });

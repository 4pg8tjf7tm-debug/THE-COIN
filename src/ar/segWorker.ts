/** El reconocimiento del suelo corre en su propio hilo. La imagen reducida se descarta en cuanto se analiza. */
import { GroundNet } from './net';
export type SegIn = { url: string } | { img: ImageBitmap; id: number };
export type SegOut = { ready: true } | { err: string } | { id: number; w: number; h: number; p: Uint8Array; ms: number };
let net: GroundNet | null = null; const post = (m: SegOut, t: Transferable[] = []) => (self as unknown as Worker).postMessage(m, t);
self.onmessage = async (e: MessageEvent<SegIn>) => {
  const m = e.data; try {
    if ('url' in m) { net = await GroundNet.load(m.url); post({ ready: true }); return; } if (!net) { m.img.close(); return; }
    const t = performance.now(), r = await net.run(m.img); m.img.close(); post({ id: m.id, ...r, ms: performance.now() - t }, [r.p.buffer as ArrayBuffer]);
  } catch (x) { post({ err: String((x as Error)?.message ?? x) }); }
};

/** Dibuja las miniaturas fuera del hilo principal: la bandeja se desplaza sin tirones. */
import forum from '@fontsource/forum/files/forum-latin-400-normal.woff2?url';
import figtree from '@fontsource-variable/figtree/files/figtree-latin-wght-normal.woff2?url';
import type { Coin } from '../data/types';
import { bakeThumb, type Side } from '../render/coinArt';
const W = self as unknown as { location: Location; fonts: FontFaceSet; onmessage: ((e: MessageEvent) => void) | null; postMessage(m: unknown, t?: Transferable[]): void }, abs = (u: string) => new URL(u, W.location.href).toString();
const fonts = Promise.all([new FontFace('Forum', `url(${abs(forum)})`), new FontFace('Figtree Variable', `url(${abs(figtree)})`, { weight: '300 900' })].map(f => f.load().then(l => { W.fonts.add(l); }))).catch(() => {});
W.onmessage = async (e: MessageEvent<{ k: string; c: Coin; s: Side; n: number }>) => { await fonts; const { k, c, s, n } = e.data; try { const b = (bakeThumb(c, s, n) as unknown as OffscreenCanvas).transferToImageBitmap(); W.postMessage({ k, b }, [b]); } catch { W.postMessage({ k }); } };

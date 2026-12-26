/**
 * Arte de las monedas. Dos orígenes, siempre distinguidos en la ficha:
 *  - fotografía de museo en dominio público (coin.ph), o
 *  - recreación esquemática: relieve generado con las leyendas REALES de la ficha y un motivo simbólico.
 * Produce texturas RGBA: rgb = color del metal, a = altura del relieve.
 */
import motifs from '../data/motifs.json';
import { METAL, type Coin, type Face } from '../data/types';
import { fbm, hashStr, mulberry, noise2 } from '../core/rng';
const M = motifs as Record<string, string>; const P2 = new Map<string, Path2D>();
const path = (m: string) => { let p = P2.get(m); if (!p) P2.set(m, p = new Path2D(M[m] ?? M.shield!)); return p; };
export type Side = 'a' | 'b';
export interface FaceTex { size: number; data: Uint8Array<ArrayBuffer>; h?: Float32Array; }
export let coinBase = ''; export const setCoinBase = (b: string) => { coinBase = b; };

/** Contorno unidad r(θ): redondo, flor española, polígono, cospel irregular… */
export function contour(c: Coin, n = 96): Float32Array {
  const o = new Float32Array(n), rng = mulberry(hashStr(c.id)); const ph = [0, 1, 2, 3, 4].map(() => rng() * 6.283);
  for (let i = 0; i < n; i++) {
    const a = i / n * Math.PI * 2; let r = 1; const s = c.sh ?? 'r';
    if (c.con) { const x = i / n * c.con.length, k = Math.floor(x), f = x - k; r = (c.con[k % c.con.length]! * (1 - f) + c.con[(k + 1) % c.con.length]! * f) / 100; }
    else if (s === 'span') { const q = (a * 7 / (2 * Math.PI)) % 1, e = Math.min(q, 1 - q); r = 1 - .045 * Math.exp(-((e / .045) ** 2)); }
    else if (s[0] === 'p') { const k = +s.slice(1), w = 2 * Math.PI / k, q = ((a + w / 2) % w) - w / 2, poly = Math.cos(w / 2) / Math.cos(q); r = k <= 7 ? poly * .4 + .6 * (1 - (1 - poly) * .5) : poly; }
    else if (s[0] === 's') { const k = +s.slice(1); r = .965 + .035 * Math.cos(a * k); }
    else if (s === 'irr') { r = .955 + .022 * Math.sin(2 * a + ph[0]!) + .014 * Math.sin(3 * a + ph[1]!) + .009 * Math.sin(5 * a + ph[2]!) + .006 * Math.sin(9 * a + ph[3]!); }
    else if (s === 'cob') { r = .86 + .06 * Math.sin(2 * a + ph[0]!) + .045 * Math.sin(3 * a + ph[1]!) + .025 * Math.sin(5 * a + ph[2]!) + .012 * Math.sin(11 * a + ph[3]!); }
    o[i] = Math.min(1, r);
  } return o;
}
function mkCanvas(n: number): HTMLCanvasElement { if (typeof document === 'undefined') return new OffscreenCanvas(n, n) as unknown as HTMLCanvasElement; const c = document.createElement('canvas'); c.width = c.height = n; return c; }
function box(src: Float32Array, n: number, r: number, it = 2): Float32Array {
  let a = Float32Array.from(src), b = new Float32Array(src.length); r = Math.max(1, Math.round(r)); const k = 1 / (2 * r + 1);
  for (let t = 0; t < it; t++) for (let ax = 0; ax < 2; ax++) {
    for (let y = 0; y < n; y++) { let s = 0; for (let x = -r; x <= r; x++) s += a[y * n + Math.min(n - 1, Math.max(0, x))]!; for (let x = 0; x < n; x++) { b[x * n + y] = s * k; s += a[y * n + Math.min(n - 1, x + r + 1)]! - a[y * n + Math.max(0, x - r)]!; } }
    [a, b] = [b, a];                       // cada pasada transpone: dos pasadas = desenfoque 2D
  } return a;
}
const FONT = (w: number, px: number, modern: boolean) => `${w} ${px}px ${modern ? '"Figtree Variable",sans-serif' : '"Forum","Times New Roman",serif'}`;
function arc(g: CanvasRenderingContext2D, txt: string, R: number, mid: number, maxAng: number, px: number, modern: boolean, bottom = false) {
  g.font = FONT(modern ? 700 : 400, px, modern); const ch = [...txt], ws = ch.map(c => g.measureText(c).width + px * .09); let L = ws.reduce((a, b) => a + b, 0), k = 1;
  if (L / R > maxAng) { k = maxAng * R / L; g.font = FONT(modern ? 700 : 400, px * k, modern); L *= k; }
  let a = mid + (bottom ? 1 : -1) * L / R / 2; g.textAlign = 'center'; g.textBaseline = 'middle';
  ch.forEach((c, i) => { const w = ws[i]! * k / R; a += (bottom ? -1 : 1) * w / 2; g.save(); g.rotate(a); g.translate(0, bottom ? R : -R); g.fillText(c, 0, 0); g.restore(); a += (bottom ? -1 : 1) * w / 2; });
}
/** Dibuja la composición: canal R = motivo, G = texto, B = cordón y orla. */
function compose(c: Coin, f: Face, N: number, side: Side): ImageData {
  const cv = mkCanvas(N), g = cv.getContext('2d', { willReadFrequently: true })!, old = c.sh === 'irr' || c.sh === 'cob', modern = c.yn >= 1935, rng = mulberry(hashStr(c.id + side));
  g.fillStyle = '#000'; g.fillRect(0, 0, N, N); g.globalCompositeOperation = 'lighter'; g.save(); g.translate(N / 2, N / 2); g.scale(N / 2, N / 2);
  if (old) { g.rotate((rng() - .5) * .25); g.translate((rng() - .5) * .07, (rng() - .5) * .07); }
  const euro = c.tg?.includes('euro'); const inner = c.k2 ? .73 : 1;
  g.strokeStyle = g.fillStyle = '#00f';
  if (!old) { g.lineWidth = .055; g.beginPath(); g.arc(0, 0, .958, 0, 7); g.stroke(); }
  if (c.k2) { g.strokeStyle = 'rgba(0,0,255,.35)'; g.lineWidth = .012; g.beginPath(); g.arc(0, 0, inner, 0, 7); g.stroke(); }
  if (c.hole) { g.lineWidth = .04; g.strokeStyle = '#00f'; if (c.hole === 'sq') g.strokeRect(-.27, -.27, .54, .54); else { g.beginPath(); g.arc(0, 0, .2, 0, 7); g.stroke(); } }
  const beads = !euro && !c.hole && (c.yn < 1960 || old) && hashStr(c.id) % 4 !== 0; const bn = old ? 56 : 92; let R = old ? .82 : beads ? .8 : .83;
  g.fillStyle = '#00f'; if (beads) for (let i = 0; i < bn; i++) { const a = i / bn * Math.PI * 2; g.beginPath(); g.arc(Math.cos(a) * .9, Math.sin(a) * .9, old ? .021 : .014, 0, 7); g.fill(); }
  if (euro && side === 'a') { g.fillStyle = '#0f0'; for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2 - Math.PI / 2, x = Math.cos(a) * (c.k2 ? .86 : .84), y = Math.sin(a) * (c.k2 ? .86 : .84); g.beginPath(); for (let k = 0; k < 10; k++) { const q = k / 10 * Math.PI * 2 - Math.PI / 2, rr = k % 2 ? .025 : .062; g.lineTo(x + Math.cos(q) * rr, y + Math.sin(q) * rr); } g.fill(); } R = c.k2 ? .62 : .67; }
  // ---- leyendas
  if (c.hole === 'sq') { const q = [...(f.l ?? '').replace(/[\s/]/g, '')].slice(0, 4), P = q.length > 2 ? [[0, -.56], [0, .56], [.56, 0], [-.56, 0]] : [[.56, 0], [-.56, 0]]; g.fillStyle = '#0f0'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.save(); g.scale(.01, .01); g.font = '700 44px "Noto Serif CJK SC","Songti SC","Noto Sans CJK SC",serif'; q.forEach((h, i) => g.fillText(h, P[i]![0]! * 100, P[i]![1]! * 100)); g.restore(); g.restore(); return g.getImageData(0, 0, N, N); }
  g.fillStyle = '#0f0'; const segs = (f.l ?? '').split('/').map(s => s.trim()).filter(s => s && s.length < 90), big = f.v; const year = segs.findIndex(s => /^[\s.*·-]*\d{3,4}([\s-–/]+\d{2,4})?[\s.*·-]*$/.test(s)); let ex = '';
  if (year >= 0 && (segs.length > 1 || f.m || big)) ex = segs.splice(year, 1)[0]!;
  const S = 100; g.save(); g.scale(1 / S, 1 / S); const px = old ? 14 : euro ? 11 : 13.5;
  let mr = .56;     // radio disponible para el motivo
  if (big && f.m === 'europe') {
    const [num, un] = big.split('|') as [string, string], sm = c.k2 ? .82 : 1; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = FONT(800, (num.length > 1 ? 50 : 72) * sm, true); g.fillText(num, -38 * sm, -6); g.font = FONT(800, 15 * sm, true); g.fillText(un, un.length > 5 ? -10 : -26 * sm, 34 * sm);
  } else if (big) {        // cara de valor: cifra grande + texto
    const lines = big.split('|'); const hasIcon = !!f.m; const top = hasIcon ? 10 : 0; g.textAlign = 'center'; g.textBaseline = 'middle';
    const sizes = lines.map((l, i) => { const mx = i === 0 && l.length <= 4 ? 66 : 24; g.font = FONT(modern ? 800 : 400, mx, modern); return Math.min(mx, mx * (c.k2 ? 96 : 118) / Math.max(1, g.measureText(l).width)); });
    const H = sizes.reduce((a, b) => a + b * .86, 0); let y = top - H / 2; lines.forEach((l, i) => { const z = sizes[i]!; g.font = FONT(modern ? 800 : 400, z, modern); y += z * .43; g.fillText(l, 0, y); y += z * .43; });
    mr = .3; const rest = segs.filter(s => !lines.some(l => l.toLowerCase() === s.toLowerCase())); if (rest[0]) arc(g, rest[0], R * S, 0, rest.length > 1 ? 2.7 : 4.6, px, modern); const lo = [rest.slice(1).join(' · '), ex].filter(Boolean).join('  '); if (lo) arc(g, lo, R * S, Math.PI * 0, 2.6, px, modern, true);
  } else if (!f.m) { // solo texto: líneas centradas
    const all = ex ? [...segs, ex] : segs, l = all.slice(0, 7), z = Math.min(30, 118 / Math.max(1.2, l.length)); g.textAlign = 'center'; g.textBaseline = 'middle';
    l.forEach((s, i) => { const y = (i - (l.length - 1) / 2) * z, half = Math.sqrt(Math.max(200, 74 * 74 - (Math.abs(y) + z * .4) ** 2)); g.font = FONT(modern ? 700 : 400, z * .82, modern); const w = g.measureText(s).width, k = Math.min(1, 2 * half / w); g.font = FONT(modern ? 700 : 400, z * .82 * k, modern); g.fillText(s, 0, y); });
  } else {
    const tot = segs.join(' '); if (ex) segs.push(ex);
    if (tot.length > 34 && segs.length < 3 || tot.length > 52) { arc(g, segs.join(old ? ' ' : ' · '), R * S, 0, 5.6, px, modern); mr = .58; }
    else if (segs.length >= 2) { const h = Math.max(1, Math.ceil((segs.length - 1) / 2)); arc(g, segs.slice(0, h).join(' '), R * S, 0, 3.3, px, modern); arc(g, segs.slice(h).join('  '), R * S, 0, 2.4, px, modern, true); mr = .55; }
    else if (segs.length) arc(g, segs[0]!, R * S, 0, 4.4, px, modern); else mr = .68;
  }
  g.restore(); if (euro && side === 'a') mr = c.k2 ? .47 : .5; if (c.k2) mr = Math.min(mr, .5);
  // ---- motivo
  if (f.m && !c.hole) {
    g.fillStyle = '#f00'; g.save(); const eur = f.m === 'europe'; if (big) { if (eur) { g.beginPath(); g.arc(0, 0, c.k2 ? .69 : .86, 0, 7); g.clip(); g.fillStyle = 'rgba(255,0,0,.5)'; } g.translate(eur ? .3 : 0, eur ? -.04 : -.5); mr = eur ? (c.k2 ? .46 : .56) : .26; } const k = mr * 2 / 512; g.scale(k, k); g.translate(-256, -256); g.fill(path(f.m), 'evenodd'); g.restore();
  }
  g.restore(); return g.getImageData(0, 0, N, N);
}
const dither = (i: number) => { const x = Math.imul(i ^ 0x9e37, 0x45d9f3b); return ((x ^ (x >>> 13)) & 255) / 255; };
const lin = (v: number) => Math.round(255 * Math.pow(Math.min(1, Math.max(0, v)), 1 / 2.2));
function schematic(c: Coin, side: Side, N: number): FaceTex {
  const f = side === 'a' ? c.a : c.b, im = compose(c, f, N, side).data, n = N * N, m = new Float32Array(n), t = new Float32Array(n), b = new Float32Array(n);
  for (let i = 0; i < n; i++) { m[i] = im[i * 4]! / 255; t[i] = im[i * 4 + 1]! / 255; b[i] = im[i * 4 + 2]! / 255; }
  const m1 = box(m, N, N * .004), m2 = box(m, N, N * .013), m3 = box(m, N, N * .036), t1 = box(t, N, N * .0028, 1), b1 = box(b, N, N * .006), h = new Float32Array(n), old = c.sh === 'irr' || c.sh === 'cob', seed = hashStr(c.id + side), wear = old ? .55 : c.yn < 1900 ? .8 : 1;
  const pos = (v: number) => Math.max(0, v * 2 - 1);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, u = x / N * 2 - 1, v = y / N * 2 - 1, r2 = u * u + v * v; let z = .26 + (r2 > 2 ? 0 : 0);
    z += wear * (m1[i]! * .1 + m[i]! * (pos(m2[i]!) * .16 + pos(m3[i]!) * .22)) + wear * t1[i]! * .2 + b1[i]! * (c.hole ? .3 : .34);
    if (old) z += (fbm(u * 3.4 + 9, v * 3.4, 2, seed) - .5) * .13 + (noise2(u * 26, v * 26, seed) - .5) * .012; h[i] = z;
  }
  const cav = box(h, N, N * .02), d = new Uint8Array(n * 4), A = METAL[c.k].rgb, B = c.k2 ? METAL[c.k2].rgb : A, patina = c.k === 'BrA' ? .75 : c.k === 'Br' || c.k === 'Cu' ? (c.yn < 1850 ? .35 : .06) : 0, tone = c.k === 'Ag' || c.k === 'Bi' ? (c.yn < 1930 ? .42 : .2) : c.k === 'Au' ? .24 : .26;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, u = x / N * 2 - 1, v = y / N * 2 - 1, k = c.k2 && u * u + v * v < .533 ? B : A, dk = Math.max(0, cav[i]! - h[i]! + .015) * 8, q = fbm(u * 3.1 + 4, v * 3.1, 3, seed + 7), s = (1 - Math.min(.8, tone * 1.5) * Math.min(1, dk + q * .3)) * (.96 + .08 * q), gp = patina * Math.min(1, Math.max(0, q * 2.2 - .75 + dk * .5));
    d[i * 4] = lin((k[0] * (1 - gp) + .2 * gp) * s); d[i * 4 + 1] = lin((k[1] * (1 - gp) + .36 * gp) * s); d[i * 4 + 2] = lin((k[2] * (1 - gp) + .28 * gp) * s * (1 - tone * .15 * dk)); d[i * 4 + 3] = Math.min(255, Math.max(0, h[i]! * 255 + dither(i) - .5));
  } return { size: N, data: d, h };
}
const imgs = new Map<string, Promise<HTMLImageElement>>();
/** ph 1 = fotografía de las dos caras; ph 2 = solo del anverso (el reverso es recreación). */
export const hasPhoto = (c: Coin, side: Side) => c.ph === 1 || (c.ph === 2 && side === 'a');
export function photo(c: Coin, side: Side, small = false): Promise<HTMLImageElement> {
  const u = `${coinBase}coins/${small ? 't/' : ''}${c.pf ?? c.id}_${side}.webp`; let p = imgs.get(u);
  if (!p) { p = new Promise((ok, no) => { const i = new Image(); i.decoding = 'async'; i.onload = () => ok(i); i.onerror = () => { imgs.delete(u); no(new Error(u)); }; i.src = u; }); imgs.set(u, p); if (imgs.size > 260) imgs.delete(imgs.keys().next().value!); } return p;
}
async function photoTex(c: Coin, side: Side, N: number): Promise<FaceTex> {
  const im = await photo(c, side), cv = mkCanvas(N), g = cv.getContext('2d', { willReadFrequently: true })!; g.drawImage(im, 0, 0, N, N); const s = g.getImageData(0, 0, N, N).data, n = N * N, l = new Float32Array(n), d = new Uint8Array(n * 4); let av = 0, na = 0;
  for (let i = 0; i < n; i++) if (s[i * 4 + 3]! > 200) { l[i] = (s[i * 4]! * .3 + s[i * 4 + 1]! * .59 + s[i * 4 + 2]! * .11) / 255; av += l[i]!; na++; } av /= Math.max(1, na); for (let i = 0; i < n; i++) if (s[i * 4 + 3]! <= 200) l[i] = av;
  const b = box(l, N, N * .03), f = box(l, N, 1, 1); for (let i = 0; i < n; i++) { const a = s[i * 4 + 3]! > 90; for (let k = 0; k < 3; k++) d[i * 4 + k] = a ? s[i * 4 + k]! : Math.round(av * 255 * METAL[c.k].rgb[k]!); d[i * 4 + 3] = Math.min(255, Math.max(0, (.5 + (f[i]! - b[i]!) * .55) * 255)); } return { size: N, data: d };
}
const cache = new Map<string, Promise<FaceTex>>();
export function faceTex(c: Coin, side: Side, N = 512): Promise<FaceTex> { const k = `${c.id}${side}${N}`; let p = cache.get(k); if (!p) { p = hasPhoto(c, side) ? photoTex(c, side, N).catch(() => schematic(c, side, N)) : Promise.resolve().then(() => schematic(c, side, N)); cache.set(k, p); if (cache.size > 8) cache.delete(cache.keys().next().value!); } return p; }

/** Miniatura 2D iluminada en CPU (para la cuadrícula; no gasta contexto WebGL). */
export function bakeThumb(c: Coin, side: Side, N: number): HTMLCanvasElement {
  const f = schematic(c, side, N), cv = mkCanvas(N), g = cv.getContext('2d')!, im = g.createImageData(N, N), o = im.data, H = f.h!, h = (x: number, y: number) => H[Math.min(N - 1, Math.max(0, y)) * N + Math.min(N - 1, Math.max(0, x))]!, con = contour(c, 256), K = N * .1;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = (y * N + x) * 4, u = (x + .5) / N * 2 - 1, v = (y + .5) / N * 2 - 1, r = Math.hypot(u, v); let a = Math.atan2(v, u); if (a < 0) a += 6.2832; const q = a / 6.2832 * 256, qi = Math.floor(q), qf = q - qi, R = (con[qi % 256]! * (1 - qf) + con[(qi + 1) % 256]! * qf) * .985; let al = Math.min(1, Math.max(0, (R - r) * N / 2)); if (!al) continue;
    if (c.hole === 'sq') al *= Math.min(1, Math.max(0, (Math.max(Math.abs(u), Math.abs(v)) - .24) * N / 2)); else if (c.hole) al *= Math.min(1, Math.max(0, (r - .17) * N / 2));
    let nx = (h(x - 1, y) - h(x + 1, y)) * K, ny = (h(x, y - 1) - h(x, y + 1)) * K; const e = Math.max(0, r / R - .93) * 9; nx += u * e; ny += v * e; const l = 1 / Math.hypot(nx, ny, 1); nx *= l; ny *= l;
    // entorno metálico analítico: luz clave arriba-izquierda, relleno frío abajo
    const rx = 2 * l * nx, ry = 2 * l * ny, key = Math.max(0, 1 - Math.hypot(rx + .5, ry + .62) * .75), fill = Math.max(0, 1 - Math.hypot(rx - .6, ry - .7) * .9), s = .34 + key * key * 1.5 + fill * .2 - ry * .3 - rx * .16 + (.5 - (u * .5 + v) * .5) * .22;
    for (let k = 0; k < 3; k++) { const q = Math.pow(f.data[i + k]! / 255, 2.2) * s; o[i + k] = lin(q / (1 + q * .22)); } o[i + 3] = al * 255;
  } g.putImageData(im, 0, 0); return cv;
}

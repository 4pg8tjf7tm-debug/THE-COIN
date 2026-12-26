import type { Rarity } from '../core/probability';
export type Metal = 'Au' | 'Ag' | 'Cu' | 'Br' | 'BrA' | 'NG' | 'CuNi' | 'Ni' | 'Al' | 'Fe' | 'Zn' | 'Pb' | 'Bi' | 'El' | 'Pt' | 'AlBr' | 'CuFe' | 'Bs';
export type Shape = 'r' | 'span' | 'irr' | 'cob' | `p${number}` | `s${number}`;
export interface Face { /** leyenda real; «/» separa líneas */ l?: string; /** descripción del diseño */ d?: string; /** motivo esquemático */ m?: string; /** cifra o texto central */ v?: string; }
export interface Coin {
  id: string; n: string; /** emisor */ c: string; /** fecha */ y: string; /** año numérico para ordenar */ yn: number; k: Metal; /** metal del núcleo si es bimetálica */ k2?: Metal;
  dm: number; w?: number; sh?: Shape; hole?: 'sq' | 'rd'; r: Rarity; f?: number;
  /** valor nominal */ nom?: string; /** intervalo estimado en € */ e: [number, number]; /** base de la estimación */ eb: string; /** conservación de referencia */ eg: string;
  t: string; a: Face; b: Face; /** 1 = fotografía CC0 */ ph?: 1 | 2; /** archivo de la fotografía */ pf?: string; con?: number[]; src: string; ref?: string; era: string; tg?: string;
}
export const METAL: Record<Metal, { n: string; rgb: [number, number, number]; rough: number; dens: number }> = {
  Au: { n: 'Oro', rgb: [1, .77, .34], rough: .2, dens: 18 }, Ag: { n: 'Plata', rgb: [.94, .93, .89], rough: .22, dens: 10.3 }, Cu: { n: 'Cobre', rgb: [.86, .5, .35], rough: .34, dens: 8.9 },
  Br: { n: 'Bronce', rgb: [.74, .52, .3], rough: .36, dens: 8.8 }, BrA: { n: 'Bronce antiguo', rgb: [.42, .33, .2], rough: .55, dens: 8.7 }, NG: { n: 'Oro nórdico', rgb: [.93, .77, .42], rough: .26, dens: 7.6 },
  CuNi: { n: 'Cuproníquel', rgb: [.82, .81, .78], rough: .26, dens: 8.9 }, Ni: { n: 'Níquel', rgb: [.8, .79, .75], rough: .26, dens: 8.8 }, Al: { n: 'Aluminio', rgb: [.88, .89, .91], rough: .36, dens: 2.7 },
  Fe: { n: 'Acero', rgb: [.76, .77, .78], rough: .28, dens: 7.8 }, Zn: { n: 'Zinc', rgb: [.6, .62, .65], rough: .46, dens: 7.1 }, Pb: { n: 'Plomo', rgb: [.45, .46, .49], rough: .6, dens: 11.3 },
  Bi: { n: 'Vellón', rgb: [.6, .55, .47], rough: .42, dens: 9.2 }, El: { n: 'Electro', rgb: [.95, .82, .5], rough: .3, dens: 13 }, Pt: { n: 'Platino', rgb: [.85, .86, .87], rough: .22, dens: 21 },
  AlBr: { n: 'Bronce-aluminio', rgb: [.86, .68, .36], rough: .28, dens: 7.7 }, CuFe: { n: 'Acero cobreado', rgb: [.88, .5, .34], rough: .27, dens: 7.8 }, Bs: { n: 'Latón', rgb: [.86, .7, .38], rough: .32, dens: 8.5 },
};
export const thickness = (c: Coin) => { const r = c.dm / 20, v = c.w ? c.w / METAL[c.k].dens / (Math.PI * r * r) * 10 : c.dm * .075; return Math.min(c.dm * .3, Math.max(.8, v * (c.sh === 'irr' ? 1.1 : 1.08))); };

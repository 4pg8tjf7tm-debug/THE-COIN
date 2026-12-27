/** Todos los modelos. Cada pieza del catálogo indica el suyo y sus variantes: «sword type=rapier fuller=1». */
import type * as THREE from 'three';
import { Forge } from './forge';
import { makeRelic } from './mesh';
import { A1, type Model, type Opt } from './m1';
import { A2 } from './m2';
import { A3 } from './m3';
import { A4 } from './m4';
import { A5 } from './m5';
export const MODELS: Record<string, Model> = { ...A1, ...A2, ...A3, ...A4, ...A5 };
export const parseSpec = (s: string): [string, Opt] => { const [n, ...k] = s.split(' '); return [n!, Object.fromEntries(k.map(x => x.split('=') as [string, string]))]; };
/** Forja una pieza. @param max lado mayor real (mm) @param q calidad de las curvas */
export function forge(gl: THREE.WebGLRenderer, id: string, spec: string, max: number, q = 1) { const [n, o] = parseSpec(spec), f = new Forge(id, q), m = MODELS[n]; if (!m) throw new Error(`Modelo sin forjar: ${n}`); m(f, o); return makeRelic(gl, f, max); }
export { extent, pose, shoot } from './shot';
export { FRONT, TOP } from './mesh';
export type { RelicObj } from './mesh';

/**
 * Texturas calculadas una sola vez en la tarjeta gráfica y compartidas por todas las vistas: ruido y granos de arena.
 * Antes el ruido se volvía a calcular en cada píxel de cada fotograma, que era la causa principal de los tirones.
 */
import * as THREE from 'three';
import type { Tier } from '../core/pacer';
import { mulberry } from '../core/rng';
import { FSQ } from './engine';
import { COMMON } from './glsl';
/** Ruido que se repite sin costura: `vp` una capa con P celdas por lado, `fp` cuatro. */
export const NOISE = /* glsl */`
float hp(vec2 i, float P){ return h21(mod(i, P) + .37); }
float vp(vec2 u, float P){ vec2 p = u * P, i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(hp(i, P), hp(i+vec2(1,0), P), f.x), mix(hp(i+vec2(0,1), P), hp(i+vec2(1,1), P), f.x), f.y); }
float fp(vec2 u, float P){ float a = .5, s = 0.; for (int i = 0; i < 4; i++) { s += a * vp(u + float(i) * .1373, P); P *= 2.; a *= .5; } return s; }`;
/** r = manchas (fbm, 8 celdas por lado) · g = grano fino (64) · b = grano muy fino (64 + 128) · a = manchas distintas (16). */
export const noiseU: { value: THREE.Texture | null } = { value: null };
/** Granos: xy = normal, z = altura, w = identidad (color). */
export const grainU: { value: THREE.Texture | null } = { value: null };
const CELLS = 76, VS = 'out vec2 vU; void main(){ vU = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }';
/** Ejecuta un sombreador sobre una textura de destino. */
export function bakePass(gl: THREE.WebGLRenderer, t: THREE.WebGLRenderTarget, fs: string, uniforms: Record<string, THREE.IUniform> = {}) {
  const sc = new THREE.Scene(), m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, uniforms, vertexShader: VS, fragmentShader: `${COMMON}${NOISE} in vec2 vU; out vec4 o; ${fs}` }), q = new THREE.Mesh(FSQ, m); q.frustumCulled = false; sc.add(q); const prev = gl.getRenderTarget(); gl.setRenderTarget(t); gl.render(sc, new THREE.Camera()); gl.setRenderTarget(prev); m.dispose();
}
export const tiled = (n: number, aniso = 1) => new THREE.WebGLRenderTarget(n, n, { depthBuffer: false, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: aniso });
let noise: THREE.WebGLRenderTarget | null = null, grain: THREE.WebGLRenderTarget | null = null;
export function bakeShared(gl: THREE.WebGLRenderer, tier: Tier, lost = false) {
  if (!noise || lost) { noise?.dispose(); noise = tiled(256); bakePass(gl, noise, 'void main(){ o = vec4(fp(vU, 8.), vp(vU, 64.), vp(vU + .3, 64.) * .5 + vp(vU, 128.) * .5, fp(vU + .5, 16.)); }'); noiseU.value = noise.texture; }
  const N = tier === 0 ? 512 : 1024; if (grain && !lost && grain.width >= N) return; grain?.dispose(); grain = tiled(N, tier === 2 ? 4 : 2);
  const G = CELLS * CELLS, rng = mulberry(99), a = new Float32Array(G * 4), b = new Float32Array(G * 4); for (let i = 0; i < G; i++) { a[i * 4] = rng(); a[i * 4 + 1] = rng(); a[i * 4 + 2] = .46 + rng() ** 2 * .5; a[i * 4 + 3] = rng(); b[i * 4] = .72 + rng() * .28; b[i * 4 + 1] = rng() * 6.28; } for (let i = 0; i < G; i++) b[i * 4 + 2] = a[i * 4 + 2]! * (.72 + .4 * a[(i * 7) % G * 4 + 3]!);
  const dt = (d: Float32Array) => { const t = new THREE.DataTexture(d, CELLS, CELLS, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; return t; }, tA = dt(a), tB = dt(b), h = new THREE.WebGLRenderTarget(N, N, { type: THREE.HalfFloatType, depthBuffer: false, magFilter: THREE.NearestFilter, minFilter: THREE.NearestFilter });
  bakePass(gl, h, `uniform sampler2D tA, tB; void main(){ vec2 p = floor(gl_FragCoord.xy) * ${(CELLS / N).toFixed(8)}; ivec2 c = ivec2(floor(p)); float H = 0., I = 0.;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { ivec2 k = c + ivec2(x, y), w = (k + ${CELLS}) % ${CELLS}; vec4 A = texelFetch(tA, w, 0), B = texelFetch(tB, w, 0); vec2 d = p - vec2(k) - A.xy; float C = cos(B.y), S = sin(B.y); vec2 q = vec2(d.x * C + d.y * S, (d.y * C - d.x * S) / B.x); float e = dot(q, q) / (A.z * A.z); if (e < 1.) { float z = sqrt(1. - e) * B.z; if (z > H) { H = z; I = A.w; } } }
    o = vec4(H, I, 0., 1.); }`, { tA: { value: tA }, tB: { value: tB } });
  bakePass(gl, grain, `uniform sampler2D tH; vec2 F(ivec2 p){ return texelFetch(tH, (p + ${N}) % ${N}, 0).xy; } void main(){ ivec2 p = ivec2(gl_FragCoord.xy); vec2 c = F(p); vec3 n = normalize(vec3((F(p - ivec2(1, 0)).x - F(p + ivec2(1, 0)).x) * ${(2.1 * N / 1024).toFixed(3)}, (F(p - ivec2(0, 1)).x - F(p + ivec2(0, 1)).x) * ${(2.1 * N / 1024).toFixed(3)}, 1.)); o = vec4(n.xy * .5 + .5, min(1., c.x * 1.137), c.y); }`, { tH: { value: h.texture } });
  h.dispose(); tA.dispose(); tB.dispose(); grainU.value = grain.texture;
}

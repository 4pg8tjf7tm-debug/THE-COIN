/** Escena de excavación: dibuja la simulación de `core/sand` y traduce los gestos del dedo a movimientos de la herramienta. */
import * as THREE from 'three';
import { CELL, DEPTH, NX, NY, STEP, Sand } from '../core/sand';
import { thickness, type Coin } from '../data/types';
import { hash32, mulberry } from '../core/rng';
import { contour } from './coinArt';
import { makeCoin, type CoinObj } from './coinMesh';
import { ease, FSQ, type View } from './engine';
import { bakeShared, grainU, noiseU } from './bake';
import { COMMON, SAND_GLSL, SUN } from './glsl';
import { clamp } from '../core/geo';
import type { Tier } from '../core/pacer';
const W = NX * CELL, H = NY * CELL, SL = Math.hypot(SUN.x, SUN.z);
/** Alcance (celdas) de lo que una celda puede cambiar a su alrededor: oclusión, suavizado y la sombra que arroja. */
const HALO = 13, CAST = 35;
/** Dos capas de granos que se relevan según la «edad» local: al mover arena cambian los granos visibles, y de paso no hay repetición. */
const GRAINS = /* glsl */`
uniform sampler2D uGrain; uniform float uGrainScale, uLod; uniform vec4 uRot[16];
vec4 grainAt(vec2 p, int k){ vec4 q = uRot[k & 15]; mat2 r = mat2(q.x, -q.y, q.y, q.x); vec4 g = textureLod(uGrain, r * p * uGrainScale + q.zw, uLod); g.xy = (g.xy * 2. - 1.) * r; return g; }
vec4 grains(vec2 p, float phase, out float top){ float k = floor(phase), f = phase - k; vec4 a = grainAt(p, int(k)), b = grainAt(p, int(k) + 1); float w = smoothstep(-.12, .12, (b.z + f * 1.7) - (a.z + (1. - f) * 1.7)); top = k + step(.5, w); return mix(a, b, w); }`;
export interface DigEvents { onScrape(speed: number, moved: number): void; onSlide(rate: number): void; onGlimpse(): void; onExposure(e: number): void; onReady(): void; onLift(): void; onLifted(): void; onDirty(): void; }
interface Pt { x: number; y: number; t: number; p: number; r: number; }
type Phase = 'idle' | 'dig' | 'lift' | 'held';
const MAXG = 900, PASSES = [1.5, 2, 3] as const, VS = 'out vec2 vU; void main(){ vU = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }', vec2 = (x: number, y: number) => `vec2(${x.toFixed(5)}, ${y.toFixed(5)})`;
export class DigView implements View {
  scene = new THREE.Scene(); cam = new THREE.PerspectiveCamera(26, 1, 60, 1400); sand!: Sand; coin: CoinObj | null = null; phase: Phase = 'idle'; ready = false; exposure = 0;
  private raw = new Float32Array(NX * NY * 4); private hTex: THREE.DataTexture; private rtA!: THREE.WebGLRenderTarget; private pass = new THREE.Scene(); private pcam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); private quad: THREE.Mesh; private mA!: THREE.ShaderMaterial; private mat: THREE.ShaderMaterial; private mesh: THREE.Mesh; private tier: Tier | -1 = -1; private maxG = MAXG; private tA: { value: THREE.Texture | null } = { value: null }; private full = true;
  /** Fondo congelado mientras se mira la moneda: la arena ya no cambia, así que se dibuja una vez y se reutiliza. */ private still: THREE.WebGLRenderTarget | null = null; private frozen = false; private stillM: THREE.ShaderMaterial;
  private ver = -1; private acc = 0; private q = new Map<number, Pt[]>(); private active: number | null = null; private lastPt: Pt | null = null; private liftT = 0; private spin = 0; private pick: { id: number; x: number; y: number; t: number } | null = null; private glimpsed = false; private dirtyT = 0; private w = 1; private h = 1;
  private gp = new Float32Array(MAXG * 3); private gv = new Float32Array(MAXG * 3); private gd = new Float32Array(MAXG * 4); private gi = 0; private gGeo = new THREE.BufferGeometry(); private gMat: THREE.ShaderMaterial; private peb: THREE.InstancedMesh; private dust: { p: Float32Array; d: Float32Array; v: Float32Array; i: number; geo: THREE.BufferGeometry; mat: THREE.ShaderMaterial };
  private grainPts!: THREE.Points; private dustPts!: THREE.Points; private ray = new THREE.Raycaster(); private shake = 0; dim = 0; private dimT = 0; private from = new THREE.Vector3(); private qFrom = new THREE.Quaternion(); private startSide = 1; reduceMotion = false;
  private halo!: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>; private haloK = 0;
  heldRot = new THREE.Vector2(0, 0); private heldQ = new THREE.Quaternion();
  constructor(private gl: THREE.WebGLRenderer, private ev: DigEvents) {
    // Alturas en media precisión respecto al nivel medio: se filtran por hardware y el error es de centésimas de milímetro
    this.hTex = new THREE.DataTexture(this.raw, NX, NY, THREE.RGBAFormat, THREE.FloatType); this.hTex.internalFormat = 'RGBA16F'; this.hTex.magFilter = this.hTex.minFilter = THREE.LinearFilter; this.hTex.needsUpdate = true;
    this.quad = new THREE.Mesh(FSQ); this.quad.frustumCulled = false; this.pass.add(this.quad);
    this.stillM = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, uniforms: { t: { value: null } }, vertexShader: VS, fragmentShader: 'precision mediump float; in vec2 vU; out vec4 o; uniform sampler2D t; void main(){ o = vec4(texture(t, vU).rgb, 1.); }' });
    const rnd = mulberry(4242), rot = Array.from({ length: 16 }, (_, k) => { const a = k * 2.399; return new THREE.Vector4(Math.cos(a), Math.sin(a), rnd() * 9, rnd() * 9); });
    this.mat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, defines: { DETAIL: 2 }, uniforms: { uGrain: grainU, tN: noiseU, uGrainScale: { value: 1 / 41 }, uLod: { value: 0 }, uRot: { value: rot }, tA: this.tA, tB: { value: this.hTex }, uC: { value: new THREE.Vector4(0, 0, -999, 0) }, uCn: { value: new THREE.Vector2() }, uDim: { value: 0 }, uFocus: { value: new THREE.Vector2() } },
      vertexShader: `uniform sampler2D tB; out vec2 vG; out vec3 vW; void main(){ vG = uv; vec4 b = textureLod(tB, uv, 0.); vec3 p = vec3(position.x, b.x + ${DEPTH.toFixed(1)}, position.z); vW = p; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`,
      fragmentShader: `${COMMON}${SAND_GLSL}${GRAINS} in vec2 vG; in vec3 vW; out vec4 o; uniform sampler2D tA, tB, tN; uniform vec4 uC; uniform vec2 uCn, uFocus; uniform float uDim;
        void main(){ vec4 a = texture(tA, vG), b = texture(tB, vG); vec2 p = vW.xz; float mac = texture(tN, p * .005625).r, fine = texture(tN, p * .0098).b, ph = b.w + mac * 2.5, top;
          #if DETAIL > 0
            vec4 g = grains(p, ph, top);
          #else
            top = floor(ph + fine - .5); vec4 g = grainAt(p, int(top));
          #endif
          // Película de granos sobre el metal: cada píxel es arena o moneda según la altura de SU grano
          vec2 d = p - uC.xy; float dr = length(d); if (dr < uC.w) { float th = b.x + ${DEPTH.toFixed(1)} - (uC.z + dot(d, uCn)); if (th + (g.z - .62) * .75 < .05) discard; }
          float steep = clamp(length(a.xy) * .8, 0., 1.), gs = mix(1.05, .8, steep); vec3 n = normalize(vec3(-a.x, 1., -a.y)); n = normalize(n + vec3(g.x, 0., g.y) * gs);
          // sombra de unos granos sobre otros
          #if DETAIL > 1
            float t2; vec4 gg = grains(p + ${vec2(SUN.x / SL * .34, SUN.z / SL * .34)}, ph, t2); float selfs = 1. - .55 * smoothstep(.06, .42, gg.z - g.z);
          #elif DETAIL > 0
            float selfs = 1. - .55 * smoothstep(.06, .42, grainAt(p + ${vec2(SUN.x / SL * .34, SUN.z / SL * .34)}, int(top)).z - g.z);
          #else
            float selfs = .88;
          #endif
          vec3 base = grainColor(g.w, b.z * 1.02 + (1. - a.z) * .22, mac * .7 + fine * .3); vec3 v = normalize(cameraPosition - vW);
          float spk = step(.965, g.w) * step(.35, h21(floor(p * 2.))) * 5.; vec3 c = sandLight(base, n, g.z, a.w * selfs, a.z * a.z * .85 + .15 * a.z, b.z, v, g.w, spk);
          float vg = smoothstep(60., 150., length((p - vec2(0., 4.)) * vec2(1.15, .74))); c *= 1. - vg * .5; float lu = dot(c, vec3(.3,.6,.1)); c = mix(c, (mix(vec3(lu), c, .35) * vec3(.045, .075, .078) + vec3(.002,.008,.009)) * (1. + .8 * smoothstep(90., 0., length(p - vec2(0., -30.)))), uDim); o = vec4(outc(c), 1.); }` });
    // La arena se dibuja antes que la moneda: mientras está enterrada, la moneda no cuesta ni un píxel
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = -1; this.scene.add(this.mesh);
    // granos sueltos: impostores esféricos iluminados con la misma luz
    this.gGeo.setAttribute('position', new THREE.BufferAttribute(this.gp, 3).setUsage(THREE.DynamicDrawUsage)); this.gGeo.setAttribute('d', new THREE.BufferAttribute(this.gd, 4).setUsage(THREE.DynamicDrawUsage));
    this.gMat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, transparent: true, uniforms: { uPx: { value: 1 }, uDim: this.mat.uniforms.uDim!, tA: this.tA }, vertexShader: `in vec4 d; out vec4 vD; out float vS; uniform float uPx; uniform sampler2D tA; void main(){ vD = d; vS = mix(.12, 1., textureLod(tA, position.xz / vec2(${W.toFixed(1)}, ${H.toFixed(1)}) + .5, 0.).w); vec4 m = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * m; gl_PointSize = d.z <= 0. ? 0. : max(1.5, d.x * uPx / -m.z); }`,
      fragmentShader: `${COMMON}${SAND_GLSL} in vec4 vD; in float vS; out vec4 o; uniform float uDim; void main(){ vec2 q = gl_PointCoord * 2. - 1.; q.x *= 1. + .35 * fract(vD.y * 7.); float r = dot(q, q); if (r > 1.) discard; vec3 n = normalize(vec3(q.x, sqrt(1. - r) + .15, q.y)); vec3 b = grainColor(fract(vD.y * 13.7), vD.w, .6); vec3 c = b * (max(0., dot(n, SUN)) * vec3(1.,.875,.68) * 1.7 * vS + vec3(.26,.30,.35)); c = mix(c, c * .07, uDim * step(vD.z, 1.41)); o = vec4(outc(c), min(1., vD.z * 4.)); }` });
    const gm = this.grainPts = new THREE.Points(this.gGeo, this.gMat); gm.frustumCulled = false; gm.renderOrder = 4; this.scene.add(gm);
    { const n = 60, p = new Float32Array(n * 3), d = new Float32Array(n * 2), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('d', new THREE.BufferAttribute(d, 2)); const m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, transparent: true, depthWrite: false, uniforms: { uPx: { value: 1 } }, vertexShader: `in vec2 d; out float vA; uniform float uPx; void main(){ vA = d.y; vec4 q = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * q; gl_PointSize = d.y <= 0. ? 0. : d.x * uPx / -q.z; }`, fragmentShader: `in float vA; out vec4 o; void main(){ float r = length(gl_PointCoord - .5) * 2.; o = vec4(.93, .80, .60, vA * (1. - smoothstep(0., 1., r))); }` }); const pts = this.dustPts = new THREE.Points(g, m); pts.frustumCulled = false; pts.renderOrder = 6; this.scene.add(pts); this.dust = { p, d, v: new Float32Array(n * 3), i: 0, geo: g, mat: m }; }
    const ig = new THREE.IcosahedronGeometry(1, 2); { const p = ig.attributes.position!; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + .16 * Math.sin(x * 3.1 + z * 2.3) + .1 * Math.sin(y * 5 + x * 4); p.setXYZ(i, x * k * 1.15, y * k * .62, z * k * .9); } ig.computeVertexNormals(); }
    const pm = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: { tA: this.tA, tN: noiseU, uDim: this.mat.uniforms.uDim! }, vertexShader: `out vec3 vN, vW, vL; flat out float vI; void main(){ mat4 m = modelMatrix * instanceMatrix; vL = position * 3.; vN = normalize(mat3(m) * normal); vec4 w = m * vec4(position, 1.); vW = w.xyz; vI = float(gl_InstanceID); gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `${COMMON} in vec3 vN, vW, vL; flat in float vI; out vec4 o; uniform sampler2D tA, tN; uniform float uDim; void main(){ vec4 g = texture(tA, vW.xz / vec2(${W.toFixed(1)}, ${H.toFixed(1)}) + .5); float k = fract(vI * .618), t = texture(tN, vL.xz * .1625 + vI * .61).r; vec3 b = k < .3 ? vec3(.62,.55,.47) : k < .55 ? vec3(.82,.77,.68) : k < .8 ? vec3(.50,.36,.27) : vec3(.36,.35,.34); b *= .75 + .5 * t; vec3 n = normalize(vN + (vec3(texture(tN, vL.xy * .078).g, .5, texture(tN, vL.yz * .078 + .4).g) - .5) * .35); vec3 v = normalize(cameraPosition - vW); vec3 c = b * (max(0., dot(n, SUN)) * vec3(1.,.885,.70) * 1.9 * g.w + vec3(.30,.35,.40) * g.z * (.5 + .5 * n.y)) + pow(max(0., dot(n, normalize(SUN + v))), 28.) * .14 * g.w; c = mix(c, c * vec3(.05,.07,.075), uDim); o = vec4(outc(c), 1.); }` });
    this.peb = new THREE.InstancedMesh(ig, pm, 24); this.peb.frustumCulled = false; this.peb.renderOrder = 1; this.scene.add(this.peb);
    this.halo = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uT: { value: 0 }, uR: { value: 0 }, uK: { value: 0 }, uCol: { value: new THREE.Color() } }, vertexShader: 'out vec2 u; void main(){ u = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `${COMMON} in vec2 u; out vec4 o; uniform float uT, uR, uK; uniform vec3 uCol; void main(){ float r = length(u), a = atan(u.y, u.x), rr = uR / 6.; float g = exp(-r * r * 5.5) * (.35 + .5 * rr); float n = 9. + uR * 3., s = pow(.5 + .5 * cos(a * n + uT * .16), 10.) * (.5 + .5 * vnoise(vec2(a * 5., uT * .35))) + .7 * pow(.5 + .5 * cos(a * (n * .5 + 1.) - uT * .11 + 1.), 16.); float ray = s * smoothstep(1., .2, r) * smoothstep(.1, .42, r) * smoothstep(1.5, 5., uR) * .55; float w = uT * 1.15, ring = exp(-pow((r - w) * (9. - uR * .6), 2.)) * smoothstep(1., .55, r) * exp(-uT * 1.5) * (.35 + rr); float w2 = max(0., uT - .28), ring2 = uR > 3.5 ? exp(-pow((r - w2 * 1.05) * 10., 2.)) * smoothstep(1., .6, r) * exp(-w2 * 1.6) * .6 * step(.001, w2) : 0.; vec3 c = mix(uCol, vec3(1., .93, .78), .35 * exp(-r * 4.)); o = vec4(c * (g + ray + ring + ring2) * uK, 1.); }` })); this.halo.visible = false; this.halo.frustumCulled = false; this.halo.renderOrder = 7; this.scene.add(this.halo);
  }
  /** Nivel de detalle: tamaño de la malla y del mapa de sombras, capas de granos y presupuesto de partículas. */
  quality(tier: Tier, particles: number) {
    this.maxG = Math.round(MAXG * particles); this.gGeo.setDrawRange(0, this.maxG); for (let i = this.maxG; i < MAXG; i++) this.gd[i * 4 + 2] = 0; this.gi %= this.maxG; if (tier === this.tier) return; this.tier = tier; if (this.sand) { this.sand.passes = PASSES[tier]!; bakeShared(this.gl, tier); this.lod(); }
    // Malla: una celda por vértice donde puede estar la moneda; más separada en el resto
    const line = (n: number, a: number, b: number, k: number) => { const l: number[] = []; for (let i = 0; i < n - 1; i += i >= a && i < b ? 1 : Math.min(k, i < a ? a - i : n - 1 - i)) l.push(i); l.push(n - 1); return l; }, k = [3, 2, 1][tier]!, xs = line(NX, 42, 118, k), ys = line(NY, 86, 186, k), P = new Float32Array(xs.length * ys.length * 3), U = new Float32Array(xs.length * ys.length * 2), I: number[] = []; let n = 0;
    ys.forEach((y, j) => xs.forEach((x, i) => { P[n * 3] = x * CELL - W / 2; P[n * 3 + 2] = y * CELL - H / 2; U[n * 2] = (x + .5) / NX; U[n * 2 + 1] = (y + .5) / NY; if (i && j) { const q = n - xs.length; I.push(q - 1, n - 1, q, q, n - 1, n); } n++; }));
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.BufferAttribute(U, 2)); g.setIndex(I); this.mesh.geometry.dispose(); this.mesh.geometry = g; this.mat.defines!.DETAIL = tier; this.mat.needsUpdate = true;
    // Mapa de relieve: normal suavizada, oclusión por horizonte y sombra arrojada recorriendo el campo de alturas
    const S = tier === 0 ? 1 : 2, dirs = [5, 7, 10][tier]!, steps = [8, 12, 18][tier]!; this.rtA?.dispose(); this.mA?.dispose(); this.rtA = new THREE.WebGLRenderTarget(NX * S, NY * S, { type: THREE.HalfFloatType, depthBuffer: false, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter }); this.tA.value = this.rtA.texture; this.full = true; this.ver = -1; this.frozen = false;
    this.mA = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, uniforms: { tH: { value: this.hTex } }, vertexShader: VS, fragmentShader: `${COMMON} in vec2 vU; out vec4 o; uniform sampler2D tH; const ivec2 SZ = ivec2(${NX}, ${NY}); const float CELL = ${CELL};
      float F(ivec2 p){ return texelFetch(tH, clamp(p, ivec2(0), SZ - 1), 0).y; } float L(vec2 q){ return textureLod(tH, q / vec2(SZ), 0.).y; }
      vec4 wt(float t){ float a = 1. - t; return vec4(a*a*a, 3.*t*t*t - 6.*t*t + 4., 3.*a*a*a - 6.*a*a + 4., t*t*t) / 6.; }
      vec4 dw(float t){ float a = 1. - t; return vec4(-a*a, 3.*t*t - 4.*t, -3.*a*a + 4.*a, t*t) * .5; }
      void main(){ vec2 p = vU * vec2(SZ) - .5; ivec2 i = ivec2(floor(p + .001)); vec2 f = max(vec2(0.), p - vec2(i)); vec4 wx = wt(f.x), wy = wt(f.y), dx = dw(f.x), dy = dw(f.y); float hh = 0., gx = 0., gy = 0.; const int K = ${S === 1 ? 3 : 4};
        for (int b = 0; b < K; b++) for (int a = 0; a < K; a++) { float v = F(i + ivec2(a - 1, b - 1)); hh += v * wx[a] * wy[b]; gx += v * dx[a] * wy[b]; gy += v * wx[a] * dy[b]; }
        vec2 g = vec2(gx, gy) / CELL, q = p + .5; float ao = 0., j = h21(floor(q * ${S}.)) * .6;
        for (int k = 0; k < ${dirs}; k++) { float a = float(k) * ${(6.28318 / dirs).toFixed(5)} + j; vec2 d = vec2(cos(a), sin(a)); float m = max(max((L(q + d * 1.8) - hh) * ${(1 / 1.8 / CELL).toFixed(5)}, (L(q + d * 5.) - hh) * ${(1 / 5 / CELL).toFixed(5)}), (L(q + d * 11.) - hh) * ${(1 / 11 / CELL).toFixed(5)}); m = max(0., m); ao += m / sqrt(1. + m * m); }
        ao = clamp(1. - ao * ${(1.15 / dirs).toFixed(5)}, 0., 1.); float sh = 1.;
        for (int k = 1; k <= ${steps}; k++) { float e = float(k) * ${(18 / steps).toFixed(4)}, l = .8 + e * e * .085 + e * .35; float z = L(q + ${vec2(SUN.x / SL, SUN.z / SL)} * l) - (hh + .12 + l * ${(CELL * SUN.y / SL).toFixed(5)}); sh = min(sh, 1. - smoothstep(-.02 * l, .055 * l + .12, z)); }
        o = vec4(g, ao, sh); }` });
  }
  lost() { this.full = true; this.ver = -1; this.frozen = false; this.hTex.needsUpdate = true; }
  /** Sube a la gráfica solo el trozo de arena que ha cambiado y rehace solo lo que ese trozo puede afectar. */
  private relief() {
    const S = this.sand, g = this.gl, r = S.takeDirty(), all = this.full; if (!r && !all) return; const R = all ? [0, 0, NX - 1, NY - 1] as const : r!; S.fillTexture(this.raw, R);
    const tx = (g.properties.get(this.hTex) as { __webglTexture?: WebGLTexture }).__webglTexture;
    if (all || !tx) this.hTex.needsUpdate = true;
    else { const c = g.getContext() as WebGL2RenderingContext; g.state.activeTexture(c.TEXTURE0); g.state.bindTexture(c.TEXTURE_2D, tx); c.pixelStorei(c.UNPACK_FLIP_Y_WEBGL, false); c.pixelStorei(c.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); c.pixelStorei(c.UNPACK_ALIGNMENT, 4); c.pixelStorei(c.UNPACK_ROW_LENGTH, NX); c.pixelStorei(c.UNPACK_SKIP_PIXELS, R[0]); c.pixelStorei(c.UNPACK_SKIP_ROWS, R[1]); c.texSubImage2D(c.TEXTURE_2D, 0, R[0], R[1], R[2] - R[0] + 1, R[3] - R[1] + 1, c.RGBA, c.FLOAT, this.raw); c.pixelStorei(c.UNPACK_ROW_LENGTH, 0); c.pixelStorei(c.UNPACK_SKIP_PIXELS, 0); c.pixelStorei(c.UNPACK_SKIP_ROWS, 0); g.state.unbindTexture(); }
    const k = this.rtA.width / NX, x0 = clamp(R[0] - HALO, 0, NX), y0 = clamp(R[1] - HALO, 0, NY), x1 = clamp(R[2] + 1 + Math.max(HALO, CAST * -SUN.x / SL), 0, NX), y1 = clamp(R[3] + 1 + Math.max(HALO, CAST * -SUN.z / SL), 0, NY); this.rtA.scissorTest = !all; this.rtA.scissor.set(Math.floor(x0 * k), Math.floor(y0 * k), Math.ceil((x1 - x0) * k) + 1, Math.ceil((y1 - y0) * k) + 1);
    this.quad.material = this.mA; const prev = g.getRenderTarget(), ac = g.autoClear; g.autoClear = false; g.setRenderTarget(this.rtA); g.render(this.pass, this.pcam); g.setRenderTarget(prev); g.autoClear = ac; this.full = false; this.frozen = false;
  }
  /** Resplandor del hallazgo: más rico cuanto más rara, siempre detrás de la moneda. */
  celebrate(rarity: number, color: string) { const u = this.halo.material.uniforms; u.uR!.value = rarity; u.uCol!.value.setStyle(color, THREE.LinearSRGBColorSpace); u.uT!.value = 0; this.haloK = this.reduceMotion ? .5 : 1; this.halo.visible = true; }
  calm() { this.haloK = 0; }
  /** Prepara una excavación determinista: la misma semilla entierra la moneda siempre en el mismo punto y con la misma postura. */
  async load(coin: Coin, seed: number, saved?: { s: string; t: string }) {
    this.unload(); const rng = mulberry(hash32(seed, 77)), r = coin.dm / 2, T = thickness(coin); this.sand = new Sand(seed); if (this.tier < 0) this.quality(1, .65); const q = Math.max(0, this.tier) as Tier; this.sand.passes = PASSES[q]!; bakeShared(this.gl, q); this.lod(); this.full = true; this.frozen = false;
    const deep = r > 15 ? 5.6 + rng() * 1.2 : 6 + rng() * 2.4, x = W / 2 + (rng() - .5) * 26, y = H / 2 + (rng() - .5) * 46, a = rng() * 6.283, tilt = .05 + rng() * .13, nx = Math.cos(a) * tilt, ny = Math.sin(a) * tilt; this.spin = rng() * 6.283; this.startSide = rng() < .5 ? 1 : -1;
    const con = contour(coin, 128), side = this.startSide, spin = this.spin; const c2 = side > 0 ? con : con.map((_, i) => con[(192 - i + 128) % 128]!);   // de cruz: contorno reflejado
    this.sand.bury({ x, y, z: this.sand.height(x, y) - deep, r, t: T, nx, ny, con: c2, spin: -spin, ...(coin.hole ? { hole: r * .24 } : {}) }); if (saved) this.sand.restore(saved);
    this.coin = await makeCoin(coin, 512); const m = this.coin.mesh, u = m.material.uniforms; u.uGeo!.value = this.rtA.texture; u.uArea!.value.set(W, H, 0, 0); u.uDig!.value = 1; u.uDust!.value = 1; this.wipe.fill(255); this.wipeT.needsUpdate = true; u.uWipe!.value = this.wipeT; this.sweep = 9; m.renderOrder = 0; this.scene.add(m); this.placeCoin(); this.placeBed();
    const c = this.sand.coin!; this.mat.uniforms.uC!.value.set(c.x - W / 2, c.y - H / 2, c.z, c.r * 1.01); this.mat.uniforms.uCn!.value.set(c.nx, c.ny); this.phase = 'dig'; this.ver = -1; this.exposure = this.sand.exposure(); this.ready = this.exposure > this.need; this.glimpsed = this.exposure > .01; this.liftT = 0; this.dim = this.dimT = 0; this.gd.fill(0); this.heldRot.set(0, 0); this.ev.onExposure(this.exposure); if (this.ready) this.ev.onReady();
  }
  get need() { return this.coin && this.coin.coin.dm > 30 ? .6 : .68; }
  private placeCoin() { const c = this.sand.coin!, m = this.coin!.mesh, n = new THREE.Vector3(-c.nx, 1, -c.ny).normalize(); m.position.set(c.x - W / 2, c.z, c.y - H / 2).addScaledVector(n, -c.t / 2 - .02); const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), n); m.quaternion.copy(q).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), this.spin)); if (this.startSide < 0) m.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI)); m.scale.setScalar(1); }
  // ---- limpieza de la moneda: cada pasada del dedo sobre el metal a la vista retira su costra
  private wipe = new Uint8Array(64 * 64).fill(255); private wipeT = (() => { const t = new THREE.DataTexture(this.wipe, 64, 64, THREE.RedFormat); t.magFilter = t.minFilter = THREE.LinearFilter; return t; })(); private sweep = 9;
  private rub(ax: number, ay: number, bx: number, by: number) {
    const c = this.sand.coin, m = this.coin?.mesh; if (!c || !m) return; const v = new THREE.Vector3(), n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 2.5)), dm = this.coin!.coin.dm, R = 6.5 / dm * 64; let hit = false;
    for (let k = 1; k <= n; k++) {
      const x = ax + (bx - ax) * k / n, y = ay + (by - ay) * k / n, dx = x - c.x, dy = y - c.y; if (dx * dx + dy * dy > (c.r + 5) ** 2) continue; if (this.sand.height(x, y) - (c.z + dx * c.nx + dy * c.ny) > 1.1) continue;
      m.worldToLocal(v.set(x - W / 2, c.z, y - H / 2)); const u = (v.x / dm + .5) * 64, w = (v.z / dm + .5) * 64; hit = true;
      for (let j = Math.max(0, Math.floor(w - R)); j <= Math.min(63, w + R); j++) for (let i = Math.max(0, Math.floor(u - R)); i <= Math.min(63, u + R); i++) { const d = Math.hypot(i + .5 - u, j + .5 - w) / R; if (d < 1) this.wipe[j * 64 + i]! *= 1 - .30 * (1 - d * d); }
    } if (hit) this.wipeT.needsUpdate = true;
  }
  /** Lecho bajo la moneda: por la rendija del borde se ve arena en sombra, no el vacío. */
  private bed = new THREE.Mesh(new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: { tN: noiseU }, vertexShader: 'out vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }', fragmentShader: `${COMMON} in vec3 vW; out vec4 o; uniform sampler2D tN; void main(){ float g = texture(tN, vW.xz * .043).b; o = vec4(outc(mix(vec3(.13,.085,.045), vec3(.34,.24,.14), g)), 1.); }` }));
  private placeBed() { const c = this.sand.coin!, n = new THREE.Vector3(-c.nx, 1, -c.ny).normalize(); this.bed.position.set(c.x - W / 2, c.z, c.y - H / 2).addScaledVector(n, -Math.min(.9, c.t * .7)); this.bed.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), n); this.bed.scale.setScalar(c.r * 1.06); this.bed.visible = true; if (!this.bed.parent) this.scene.add(this.bed); }
  unload() { this.still?.dispose(); this.still = null; this.frozen = false; this.alive = this.dusty = 0; this.gd.fill(0); this.bed.visible = false; if (this.coin) { this.coin.mesh.removeFromParent(); this.coin.dispose(); this.coin = null; } this.phase = 'idle'; this.haloK = 0; this.q.clear(); this.active = null; this.lastPt = null; }
  resize(w: number, h: number, dpr: number) {
    this.w = w; this.h = h; this.cam.aspect = w / h; const tan = Math.tan(this.cam.fov * Math.PI / 360), dw = 92 / (2 * tan * this.cam.aspect), dh = 175 / (2 * tan), D = Math.min(Math.max(dw, 210), Math.min(dh, 134 / (2 * tan * this.cam.aspect))); const t = .24; this.base.set(0, DEPTH + Math.cos(t) * D, Math.sin(t) * D + 2); this.cam.position.copy(this.base); this.cam.lookAt(0, DEPTH - 4, 2); this.cam.updateProjectionMatrix(); const px = h * dpr / (2 * tan); this.gMat.uniforms.uPx!.value = px; this.dust.mat.uniforms.uPx!.value = px; this.frozen = false;
    // La cámara mira casi en vertical y desde lejos: el nivel de detalle de los granos es el mismo en toda la pantalla
    this.mmPx = D / px; this.lod();
  }
  private base = new THREE.Vector3(); private mmPx = .15; private lod() { this.mat.uniforms.uLod!.value = Math.max(0, Math.log2((((grainU.value?.image as { width: number } | undefined)?.width ?? 1024) / 41) * this.mmPx) - .35); }
  // ------------------------------------------------------------- entrada
  private toSand(x: number, y: number): { x: number; y: number } | null {
    this.ray.setFromCamera(new THREE.Vector2(x / this.w * 2 - 1, -(y / this.h) * 2 + 1), this.cam); const o = this.ray.ray.origin, d = this.ray.ray.direction; let hy = DEPTH, px = 0, pz = 0;
    for (let i = 0; i < 4; i++) { const t = (hy - o.y) / d.y; px = o.x + d.x * t; pz = o.z + d.z * t; hy = this.sand.height(px + W / 2, pz + H / 2) + 1.2; } return { x: Math.min(W - 3, Math.max(3, px + W / 2)), y: Math.min(H - 3, Math.max(3, pz + H / 2)) };
  }
  pointer(type: 'down' | 'move' | 'up', id: number, x: number, y: number, t: number, press: number, contact: number) {
    if (this.phase === 'held') { if (type === 'down') this.pick = { id, x, y, t }; else if (type === 'move' && this.pick?.id === id) { this.heldRot.x += (x - this.pick.x) * .011; this.heldRot.y = Math.max(-1.1, Math.min(1.1, this.heldRot.y + (y - this.pick.y) * .008)); this.pick.x = x; this.pick.y = y; } else if (type === 'up') this.pick = null; return; }
    if (this.phase !== 'dig') return;
    if (type === 'down') {
      if (this.ready && this.overCoin(x, y)) { this.pick = { id, x, y, t }; return; }
      if (this.active !== null) return; this.active = id; const s = this.toSand(x, y); if (!s) return; this.sand.touchStart(s.x, s.y); this.lastPt = { ...s, t, p: press, r: contact }; this.q.set(id, []);
    } else if (type === 'move') {
      if (this.pick?.id === id) { if (this.pick.y - y > 34 || Math.hypot(x - this.pick.x, y - this.pick.y) > 60) { this.pick = null; this.lift(); } return; }
      if (id === this.active) { const s = this.toSand(x, y); if (s) this.q.get(id)?.push({ ...s, t, p: press, r: contact }); }
    } else { if (this.pick?.id === id) { this.pick = null; this.lift(); return; } if (id === this.active) { this.drain(); this.sand.touchEnd(); this.active = null; this.q.delete(id); this.lastPt = null; this.ev.onScrape(0, 0); this.ev.onDirty(); } }
  }
  private overCoin(x: number, y: number) { const s = this.toSand(x, y), c = this.sand.coin; return !!s && !!c && Math.hypot(s.x - c.x, s.y - c.y) < c.r * 1.12 + 2; }
  private idle = 0;
  private drain() {
    if (this.active === null) return; const l = this.q.get(this.active); if (!l) return; let sp = 0, mv = 0;
    for (const p of l) { const a = this.lastPt!, dt = Math.max(.002, (p.t - a.t) / 1000); const pr = p.p > 0 && p.p < 1 && p.p !== .5 ? .8 + p.p * .5 : 1, rad = 10.5 * Math.min(1.25, Math.max(.9, p.r > 6 ? p.r / 24 : 1)); const s = this.sand.touchMove(p.x, p.y, rad, pr, dt); sp = Math.max(sp, s.speed); mv += s.moved; this.rub(a.x, a.y, p.x, p.y); this.lastPt = p; if (s.speed > 170 && s.moved > 60 && Math.random() < .35) this.puff(p.x, p.y, s.vx, s.vy); }
    l.length = 0; if (mv > 0) { this.idle = 0; this.dirtyT = .8; this.ev.onScrape(sp, mv); } else if (++this.idle === 3) this.ev.onScrape(0, 0);
  }
  private puff(x: number, y: number, vx: number, vy: number) { const D = this.dust, i = D.i = (D.i + 1) % 60; D.p.set([x - W / 2, this.sand.height(x, y) + 2, y - H / 2], i * 3); D.v.set([vx * .05 + (Math.random() - .5) * 6, 7 + Math.random() * 6, vy * .05 + (Math.random() - .5) * 6], i * 3); D.d.set([14 + Math.random() * 16, .11], i * 2); this.dusty++; }
  private spawn(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number, tone: number) { const i = this.gi = (this.gi + 1) % this.maxG; this.alive++; this.gp[i * 3] = x; this.gp[i * 3 + 1] = y; this.gp[i * 3 + 2] = z; this.gv[i * 3] = vx; this.gv[i * 3 + 1] = vy; this.gv[i * 3 + 2] = vz; this.gd[i * 4] = size; this.gd[i * 4 + 1] = Math.random(); this.gd[i * 4 + 2] = life; this.gd[i * 4 + 3] = tone; }
  // ------------------------------------------------------------- extracción
  lift() {
    if (this.phase !== 'dig' || !this.ready || !this.coin) return; this.phase = 'lift'; this.liftT = 0; const m = this.coin.mesh, c = this.sand.coin!; this.from.copy(m.position); this.qFrom.copy(m.quaternion); this.active = null; this.q.clear(); this.sand.touchEnd();
    this.bed.visible = false; this.sand.unbury(); this.mat.uniforms.uC!.value.set(0, 0, -999, 0); this.dimT = 1; this.ev.onScrape(0, 0); this.ev.onLift();
    for (let i = 0, n = Math.round(90 * this.maxG / MAXG); i < n; i++) { const a = Math.random() * 6.283, r = Math.sqrt(Math.random()) * c.r; this.spawn(this.from.x + Math.cos(a) * r, this.from.y + 1 + Math.random() * 2, this.from.z + Math.sin(a) * r, (Math.random() - .5) * 26, 30 + Math.random() * 60, (Math.random() - .5) * 26, .45 + Math.random() * .8, 1.6, .25); }
  }
  /** Encuadre de la moneda en mano: centrada en el tercio superior, tamaño aparente según su diámetro real. */
  private heldPose(p: THREE.Vector3) { const d = Math.min(150, this.base.y * .62), dm = this.coin!.coin.dm, tan = Math.tan(this.cam.fov * Math.PI / 360), vw = 2 * tan * d * this.cam.aspect, vh = 2 * tan * d, L = this.cam.aspect > 1.25, want = (L ? Math.min(vw * .34, vh * .68) : Math.min(vw * .60, vh * .36)) * (.78 + .22 * Math.min(1, dm / 34)); const f = new THREE.Vector3(0, 0, -1).applyQuaternion(this.cam.quaternion), up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.cam.quaternion); p.copy(this.base).addScaledVector(f, d); if (L) p.addScaledVector(new THREE.Vector3(1, 0, 0).applyQuaternion(this.cam.quaternion), -vw * .27); else p.addScaledVector(up, vh * .185); return want / dm; }
  flip() { const k = Math.round(this.heldRot.x / Math.PI); this.flipTo = (k + 1) * Math.PI; }
  private flipTo: number | null = null;
  /** Con la arena quieta no hay nada que redibujar; el destello de una moneda a la vista se conforma con 30 por segundo. */
  pace() {
    if (!this.sand || this.phase === 'idle') return Infinity; if (this.phase === 'lift') return 0; if (this.phase === 'held') return this.tier === 0 && !this.pick && this.flipTo === null ? 1 / 30 : 0;
    if (this.active !== null || this.alive || this.dusty || Math.abs(this.dimT - this.dim) > .004 || this.sand.version !== this.ver || this.sand.settling) return 0; return this.dirtyT > 0 || (this.glimpsed && !this.reduceMotion) ? 1 / 30 : Infinity;
  }
  private alive = 0; private dusty = 0; private pebV = -1; private M = new THREE.Matrix4(); private Q = new THREE.Quaternion(); private E = new THREE.Euler(); private V = new THREE.Vector3(); private V2 = new THREE.Vector3();
  frame(dt: number, t: number) {
    if (!this.sand) return; const S = this.sand, { M, Q, E, V, V2 } = this; this.acc = Math.min(this.acc + dt, STEP * 3.99);
    while (this.acc >= STEP) { this.acc -= STEP; this.drain(); S.step(); if (S.slideRate > .4) this.ev.onSlide(S.slideRate); const keep = this.maxG / MAXG;
      for (const g of S.grains) { if (keep < 1 && Math.random() > keep) continue; const x = g.x - W / 2, z = g.y - H / 2; this.spawn(x, S.height(g.x, g.y) + .3, z, g.vx, 12 + g.e * 70 * Math.random(), g.vy, .32 + Math.random() ** 2 * .75, .8 + Math.random() * .5, S.tone[Math.min(NX * NY - 1, Math.max(0, (g.y / CELL | 0) * NX + (g.x / CELL | 0)))]!); } S.grains.length = 0; if (this.alive) this.stepGrains(); }
    if (S.version !== this.ver || this.full) { this.ver = S.version; this.relief();
      if (this.phase === 'dig') { const e = S.exposure(); if (Math.abs(e - this.exposure) > .004) { this.exposure = e; this.ev.onExposure(e); } if (!this.glimpsed && e > .012) { this.glimpsed = true; this.ev.onGlimpse(); } if (!this.ready && e >= this.need) { this.ready = true; this.ev.onReady(); } } }
    if (this.dirtyT > 0 && (this.dirtyT -= dt) <= 0) this.ev.onDirty();
    if (this.pebV !== S.version) { this.pebV = S.version; const n = this.peb.count = Math.min(24, S.pebbles.length); for (let i = 0; i < n; i++) { const p = S.pebbles[i]!; Q.setFromEuler(E.set(p.rot * .5, p.rot, p.rot * .3)); M.compose(V.set(p.x - W / 2, p.z, p.y - H / 2), Q, V2.setScalar(p.r)); this.peb.setMatrixAt(i, M); } this.peb.instanceMatrix.needsUpdate = true; }
    if (this.dusty) { const D = this.dust; this.dusty = 0; for (let i = 0; i < 60; i++) if (D.d[i * 2 + 1]! > 0) { this.dusty++; for (let k = 0; k < 3; k++) D.p[i * 3 + k]! += D.v[i * 3 + k]! * dt; D.d[i * 2]! += dt * 22; D.d[i * 2 + 1]! -= dt * .16; } D.geo.attributes.position!.needsUpdate = D.geo.attributes.d!.needsUpdate = true; } this.dustPts.visible = this.dusty > 0; this.grainPts.visible = this.alive > 0;
    this.dim += (this.dimT - this.dim) * (1 - Math.exp(-dt * 3.2)); if (Math.abs(this.dimT - this.dim) < .003) this.dim = this.dimT; this.mat.uniforms.uDim!.value = this.dim;
    { const u = this.halo.material.uniforms, on = this.phase === 'held' ? this.haloK : 0; u.uK!.value += (on - u.uK!.value) * (1 - Math.exp(-dt * 5)); u.uT!.value += dt; this.halo.visible = u.uK!.value > .004; if (this.halo.visible && this.coin) { const s = this.heldPose(V) * this.coin.coin.dm * 3.1; this.halo.position.copy(V).add(V2.set(0, 0, -1).applyQuaternion(this.cam.quaternion).multiplyScalar(6)); this.halo.quaternion.copy(this.cam.quaternion); this.halo.scale.setScalar(s); } }
    if (this.coin && (this.phase === 'lift' || this.phase === 'held')) this.animCoin(dt, t);
    else if (this.coin) { const u = this.coin.mesh.material.uniforms, k = this.reduceMotion ? 0 : 1; u.uGlow!.value = this.ready ? .05 + .05 * Math.sin(t * 3.4) : 0; u.uLight!.value.set(Math.sin(t * .83) * .16 * k, Math.sin(t * .61 + 1.2) * .13 * k); if (this.glimpsed && k) { this.sweep += dt * 1.1; if (this.sweep > (this.ready ? 3.4 : 5.5)) this.sweep = -.9; } u.uSweep!.value = this.sweep; }
    // Moneda en mano: el fondo de arena en penumbra se dibuja una vez y se reutiliza hasta que algo lo cambie
    const g = this.gl, calm = this.phase === 'held' && this.dim === 1 && !this.alive && !this.dusty && !S.settling; if (!calm) { this.frozen = false; g.render(this.scene, this.cam); return; }
    const set = (back: boolean) => { this.mesh.visible = this.peb.visible = back; if (this.coin) this.coin.mesh.visible = !back; this.halo.visible = !back && this.halo.material.uniforms.uK!.value > .004; }, dw = g.domElement.width, dh = g.domElement.height;
    if (!this.frozen || !this.still || this.still.width !== dw || this.still.height !== dh) { if (!this.still) this.still = new THREE.WebGLRenderTarget(dw, dh, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }); this.still.setSize(dw, dh); set(true); const prev = g.getRenderTarget(); g.setRenderTarget(this.still); g.render(this.scene, this.cam); g.setRenderTarget(prev); this.stillM.uniforms.t!.value = this.still.texture; this.frozen = true; }
    set(false); g.autoClear = false; g.clear(); this.quad.material = this.stillM; g.render(this.pass, this.pcam); g.render(this.scene, this.cam); g.autoClear = true; this.mesh.visible = this.peb.visible = true;
  }
  private animCoin(dt: number, t: number) {
    const m = this.coin!.mesh, u = m.material.uniforms, dur = this.reduceMotion ? .5 : 1.55; const tp = new THREE.Vector3(), s = this.heldPose(tp); this.liftT += dt; const k = Math.min(1, this.liftT / dur), e = ease.inout(k);
    // orientación final: la cara mira a la cámara; Y local → hacia la cámara, −Z local → arriba
    const face = this.cam.quaternion.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2));
    if (this.flipTo !== null) { this.heldRot.x += (this.flipTo - this.heldRot.x) * (1 - Math.exp(-dt * 7)); if (Math.abs(this.flipTo - this.heldRot.x) < .004) { this.heldRot.x = this.flipTo; this.flipTo = null; } }
    else if (!this.pick && this.phase === 'held') { const n = Math.round(this.heldRot.x / Math.PI) * Math.PI; this.heldRot.x += (n - this.heldRot.x) * (1 - Math.exp(-dt * 3)); this.heldRot.y += -this.heldRot.y * (1 - Math.exp(-dt * 3)); }
    const sway = this.reduceMotion ? 0 : 1, yaw = this.heldRot.x + Math.sin(t * .9) * .16 * sway * (this.pick ? 0 : 1) + (1 - e) * -Math.PI * 2 * (this.reduceMotion ? 0 : 1), pit = this.heldRot.y + Math.sin(t * .7 + 1) * .09 * sway;
    this.heldQ.copy(this.cam.quaternion).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(pit, yaw, 0, 'YXZ'))).multiply(this.cam.quaternion.clone().invert()).multiply(face);
    const up = Math.sin(Math.min(1, k * 1.25) * Math.PI) * 16; m.position.lerpVectors(this.from, tp, e); m.position.y += up * (1 - k); m.quaternion.slerpQuaternions(this.qFrom, this.heldQ, Math.min(1, e * 1.15)); m.scale.setScalar(1 + (s - 1) * e);
    u.uDig!.value = Math.max(0, 1 - k * 3); u.uDust!.value = Math.max(0, 1 - Math.max(0, k - .25) * 1.6); u.uExpo!.value = 1 + .12 * e; u.uGlow!.value = 0;
    if (this.phase === 'lift' && k > .1 && k < .85) for (let i = 0; i < 3 * this.maxG / MAXG; i++) { const a = Math.random() * 6.283, r = this.coin!.coin.dm / 2 * m.scale.x * Math.sqrt(Math.random()); this.spawn(m.position.x + Math.cos(a) * r, m.position.y - 1, m.position.z + Math.sin(a) * r * .5, (Math.random() - .5) * 8, -4, (Math.random() - .5) * 8, .4 + Math.random() * .6, 5.9, .1); }
    if (k >= 1 && this.phase === 'lift') { this.phase = 'held'; this.ev.onLifted(); }
  }
  private stepGrains() {
    const { gp, gv, gd } = this, S = this.sand; let alive = 0; for (let i = 0; i < this.maxG; i++) { const l = gd[i * 4 + 2]!; if (l <= 0) continue; alive++; let x = gp[i * 3]!, y = gp[i * 3 + 1]!, z = gp[i * 3 + 2]!; gv[i * 3 + 1]! -= 9.8 * 60 * STEP; x += gv[i * 3]! * STEP; y += gv[i * 3 + 1]! * STEP; z += gv[i * 3 + 2]! * STEP;
      const g = S.height(x + W / 2, z + H / 2) + gd[i * 4]! * .28; let life = l - STEP;
      if (y < g) { y = g; const v = gv[i * 3 + 1]!; gv[i * 3 + 1] = v < -60 ? -v * .22 : 0; const ex = 1.2, sx = (S.height(x + W / 2 + ex, z + H / 2) - S.height(x + W / 2 - ex, z + H / 2)) / (2 * ex), sz = (S.height(x + W / 2, z + H / 2 + ex) - S.height(x + W / 2, z + H / 2 - ex)) / (2 * ex), f = Math.hypot(sx, sz) > .45 ? .97 : .8; gv[i * 3] = gv[i * 3]! * f - sx * 9; gv[i * 3 + 2] = gv[i * 3 + 2]! * f - sz * 9; if (life > 1.4) life = 1.4; }
      gp[i * 3] = x; gp[i * 3 + 1] = y; gp[i * 3 + 2] = z; gd[i * 4 + 2] = Math.max(0, life); }
    this.alive = alive; this.gGeo.attributes.position!.needsUpdate = this.gGeo.attributes.d!.needsUpdate = true;
  }
}

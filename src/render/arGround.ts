/**
 * Arena sobre el suelo real. El fondo es la imagen de la cámara (o la que pone el sistema en WebXR) y encima se dibuja una superficie
 * de arena de verdad: una malla con perspectiva, pegada al espacio y repartida en sectores que se reutilizan al avanzar.
 *  - Todos los sectores de alrededor están listos; solo se dibujan los que caen en pantalla y tienen algo de suelo reconocido.
 *  - Lo que tapa el suelo (piernas, coches, bancos) se recorta con la última máscara, afinada con los bordes de la propia imagen.
 *  - La luz sale de la cámara: tono, intensidad y las sombras reales que ya había en el pavimento.
 */
import * as THREE from 'three';
import type { Tier } from '../core/pacer';
import { GRID } from '../ar/ground';
import type { GroundSense, LiveMask } from '../ar/sense';
import { FSQ } from './engine';
import { COMMON, SAND_GLSL } from './glsl';
import { surfaceGLSL } from './terrain';
/** Lado de un sector y sectores hacia cada lado (m). */ const SEC = 2.4, SIDE = 12, MAX = (SIDE * 2 + 1) ** 2;
const VS = 'out vec2 vU; void main(){ vU = position.xy * .5 + .5; gl_Position = vec4(position.xy, 1., 1.); }';
const tex = (w: number, h: number, d: BufferSource | null, f: THREE.PixelFormat, t: THREE.TextureDataType, filter: THREE.MagnificationTextureFilter = THREE.LinearFilter, wrap: THREE.Wrapping = THREE.ClampToEdgeWrapping) => { const x = new THREE.DataTexture(d as Uint8Array, w, h, f, t); x.magFilter = filter; x.minFilter = filter; x.wrapS = x.wrapT = wrap; x.unpackAlignment = 1; x.needsUpdate = true; return x; };
export interface Depth { w: number; h: number; d: Float32Array; }
export class ArGround {
  readonly scene = new THREE.Scene(); private bg: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>; private sand: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>[] = []; private video: THREE.VideoTexture | null = null; private src: HTMLVideoElement | null = null; private u: Record<string, THREE.IUniform>; private nearT: THREE.DataTexture; private farT: THREE.DataTexture; private m0: LiveMask | null = null; private m1: LiveMask | null = null; private mixT = 1; private low: THREE.WebGLRenderTarget; private lowM: THREE.ShaderMaterial; private lowS = new THREE.Scene(); private dep: THREE.DataTexture | null = null; private off: THREE.InstancedBufferAttribute[] = []; private fr = new THREE.Frustum(); private pm = new THREE.Matrix4(); private box = new THREE.Box3(); private tier: Tier = 1; xr = false; /** 0..1, para retirarla con suavidad */ fade = 0; drawn = 0; private seq = -1;
  constructor(private gl: THREE.WebGLRenderer, private sense: GroundSense, sandU: Record<string, THREE.IUniform>, cb: number, ca: number) {
    this.nearT = tex(GRID, GRID, sense.map.near.tex, THREE.RGBAFormat, THREE.UnsignedByteType, THREE.LinearFilter, THREE.RepeatWrapping); this.farT = tex(GRID, GRID, sense.map.far.tex, THREE.RGBAFormat, THREE.UnsignedByteType, THREE.LinearFilter, THREE.RepeatWrapping); const none = tex(1, 1, new Uint8Array([0]), THREE.RedFormat, THREE.UnsignedByteType), M = () => ({ value: new THREE.Matrix4() });
    this.low = new THREE.WebGLRenderTarget(48, 64, { depthBuffer: false, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter });
    this.u = { ...sandU, tN: { value: this.nearT }, tF: { value: this.farT }, tV: { value: null }, tL: { value: this.low.texture }, tM0: { value: none }, tM1: { value: none }, uM0: M(), uM1: M(), uMix: { value: 1 }, uTx: { value: new THREE.Vector2(1 / 49, 1 / 65) }, uCrop: { value: new THREE.Vector2(1, 1) }, uScr: { value: new THREE.Vector2(1, 1) }, uLight: { value: new THREE.Vector3(1, 1, 1) }, uGl: { value: .5 }, uFade: { value: 0 }, tD: { value: none }, uD: { value: 0 }, uSun: { value: 1 } };
    const crop = 'uniform vec2 uCrop; vec2 vid(vec2 s){ return (s - .5) * uCrop + .5; }';
    this.bg = new THREE.Mesh(FSQ, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, uniforms: this.u, vertexShader: VS, fragmentShader: `precision highp float; in vec2 vU; out vec4 o; uniform sampler2D tV; ${crop} void main(){ o = vec4(texture(tV, vid(vU)).rgb, 1.); }` })); this.bg.frustumCulled = false; this.bg.renderOrder = -10; this.scene.add(this.bg);
    // Copia pequeña y difusa de la imagen: de ahí salen las sombras reales que ya tiene el suelo
    this.lowM = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, uniforms: this.u, vertexShader: VS, fragmentShader: `precision highp float; in vec2 vU; out vec4 o; uniform sampler2D tV; void main(){ vec3 c = vec3(0.); for (int j = 0; j < 4; j++) for (int i = 0; i < 4; i++) c += texture(tV, vU + (vec2(i, j) - 1.5) * vec2(.018, .0135)).rgb; o = vec4(c / 16., 1.); }` }); { const q = new THREE.Mesh(FSQ, this.lowM); q.frustumCulled = false; this.lowS.add(q); }
    const mat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, transparent: true, depthWrite: true, defines: { DETAIL: 1, VIDEO: 1 }, uniforms: this.u,
      vertexShader: `precision highp float; in vec2 iO; out vec3 vW; out float vD; uniform sampler2D tN; void main(){ vec3 w = vec3(position.x * ${SEC.toFixed(2)} + iO.x, 0., position.z * ${SEC.toFixed(2)} + iO.y); float d = length(w.xz - cameraPosition.xz); w.y = (textureLod(tN, w.xz / ${(GRID * .12).toFixed(3)}, 0.).g * 255. - 128.) / 127. * .8 * (1. - smoothstep(5., 6.8, d)); vW = w; vec4 p = viewMatrix * vec4(w, 1.); vD = -p.z; gl_Position = projectionMatrix * p; }`,
      fragmentShader: `${COMMON}${SAND_GLSL} in vec3 vW; in float vD; out vec4 o; ${surfaceGLSL(cb, ca)} ${crop}
        uniform sampler2D tN, tF, tV, tL, tM0, tM1, tD; uniform mat4 uM0, uM1; uniform float uMix, uGl, uFade, uD; uniform vec2 uTx, uScr; uniform vec3 uLight;
        // Qué tapa el suelo en este píxel según una máscara. in01 = dentro de lo que veía aquella imagen
        float cover(mat4 M, sampler2D t, vec2 s, vec3 c0, out float in01){ vec4 q = M * vec4(vW, 1.); in01 = 0.; if (q.w < .05) return 0.; vec2 u = q.xy / q.w; vec2 e = min(u, 1. - u); in01 = smoothstep(-.005, .03, min(e.x, e.y)); if (in01 <= 0.) return 0.;
          #if DETAIL > 0 && defined(VIDEO)
            float a = 0., w = 0.; for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
              #if DETAIL < 2
                if (abs(i) + abs(j) == 1) continue;
              #endif
              vec2 d = vec2(i, j) * uTx * .9; vec3 k = texture(tV, s + vec2(d.x, -d.y)).rgb - c0; float g = exp(-dot(k, k) * 42.) + .015; a += texture(t, u + d).r * g; w += g; } return a / w;
          #else
            return texture(t, u).r;
          #endif
        }
        void main(){ vec2 p = vW.xz; vec3 e = cameraPosition - vW; float dist = length(e); float dh = length(e.xz); vec2 s = vid(gl_FragCoord.xy / uScr);
          float wn = 1. - smoothstep(5.6, 6.9, dh), a = mix(texture(tF, p / ${(GRID * .5).toFixed(1)}).r, texture(tN, p / ${(GRID * .12).toFixed(3)}).r, wn) * (1. - smoothstep(18., 28., dh)); if (a < .02) discard; vec4 g, A; vec3 v = e / dist;
          #ifdef VIDEO
            vec3 c0 = texture(tV, s).rgb; float i0, i1, k0 = cover(uM0, tM0, s, c0, i0), k1 = cover(uM1, tM1, s, c0, i1), w0 = i0 * (1. - uMix), w1 = i1 * uMix, occ = w0 + w1 > .001 ? (k0 * w0 + k1 * w1) / (w0 + w1) : 0.; float vis = 1. - smoothstep(.34, .62, occ) * max(i0, i1);
          #else
            vec3 c0 = vec3(uGl); float vis = 1., i1, k1 = cover(uM1, tM1, s, c0, i1); vis -= smoothstep(.34, .62, k1) * i1;
          #endif
          // Profundidad medida por el móvil (WebXR): lo que está claramente delante de la arena, la tapa
          if (uD > 0.) { vec2 q = vec2(gl_FragCoord.x, uScr.y - gl_FragCoord.y) / uScr, z = vec2(textureSize(tD, 0)); float n = 0.; for (int k = 0; k < 4; k++) { float r = texture(tD, q + (vec2(k & 1, k >> 1) - .5) / z).r; n += r > .05 ? smoothstep(.05 + vD * .035, .12 + vD * .06, vD - r) : 0.; } vis *= 1. - n * .25; }
          if (vis < .01) discard; vec3 col = surface(p, v, dist, g, A);
          // Borde de arena suelta: los granos y los montoncitos deciden dónde acaba, no una línea
          float n = (A.b - .5) * .9 + (g.w - .5) * .55 * (1. - smoothstep(1.5, 6., dist)) + (A.a - .5) * .5, r = smoothstep(.5 - .10, .5 + .10 + dist * .012, a + n * .55 * (1. - abs(2. * a - 1.))); float al = r * vis * uFade; if (al < .004) discard;
          col *= uLight * .86 * mix(.70, 1., smoothstep(.45, .95, a));
          #ifdef VIDEO
            float l = dot(texture(tL, s).rgb, vec3(.3, .59, .11)) / max(.08, uGl); col *= mix(1., clamp(l, .38, 1.35), .72 * (1. - .5 * smoothstep(3., 12., dh)));
          #endif
          vec3 fin = outc(col);
          #ifdef VIDEO
            fin = mix(fin, fin * .8 + c0 * .2, smoothstep(6., 22., dh));
          #endif
          o = vec4(fin, al); }` });
    // Dos mallas: sectores próximos con relieve y lejanos casi planos. La altura es la misma función en ambas, así que no hay escalón entre ellas.
    for (const n of [12, 2]) { const p = new THREE.PlaneGeometry(1, 1, n, n); p.rotateX(-Math.PI / 2); const g = new THREE.InstancedBufferGeometry(); g.index = p.index; g.setAttribute('position', p.attributes.position!); const o = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 2), 2); o.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iO', o); g.instanceCount = 0; this.off.push(o); const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.renderOrder = 5; this.sand.push(m); this.scene.add(m); }
  }
  get mat() { return this.sand[0]!.material; }
  quality(t: Tier) { this.tier = t; const d = this.mat.defines!; if (d.DETAIL !== t) { d.DETAIL = t; this.mat.needsUpdate = true; } }
  /** @param v imagen de la cámara, o null si el fondo lo pone el sistema (WebXR) */
  source(v: HTMLVideoElement | null) {
    this.xr = !v; this.bg.visible = !!v; if (v !== this.src) { this.video?.dispose(); this.video = null; this.src = v; if (v) { const t = this.video = new THREE.VideoTexture(v); t.colorSpace = THREE.NoColorSpace; t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; this.u.tV!.value = t; } } const d = this.mat.defines!, want = !!v; if (('VIDEO' in d) !== want) { if (want) d.VIDEO = 1; else delete d.VIDEO; this.mat.needsUpdate = true; } this.fade = 0; this.m0 = this.m1 = null; this.u.uD!.value = 0;
  }
  private maskTex(k: 'tM0' | 'tM1', m: LiveMask) { const o = this.u[k]!.value as THREE.DataTexture; if (o.image.width === m.w && o.image.height === m.h && o !== this.u[k === 'tM0' ? 'tM1' : 'tM0']!.value) { o.image.data = m.d; o.needsUpdate = true; } else this.u[k]!.value = tex(m.w, m.h, m.d as BufferSource, THREE.RedFormat, THREE.UnsignedByteType); }
  /** Encuadre: qué parte de la imagen cabe en la pantalla y qué ángulo abarca. Devuelve el campo de visión vertical (grados). */
  frameFov(w: number, h: number, vw: number, vh: number, fy: number) { const s = Math.max(w / vw, h / vh); (this.u.uCrop!.value as THREE.Vector2).set(w / vw / s, h / vh / s); return 2 * Math.atan(h / vh / s / 2 / fy) * 180 / Math.PI; }
  depth(d: Depth | null) { if (!d) { this.u.uD!.value = 0; return; } if (!this.dep || this.dep.image.width !== d.w || this.dep.image.height !== d.h) { this.dep?.dispose(); this.dep = tex(d.w, d.h, d.d as BufferSource, THREE.RedFormat, THREE.FloatType, THREE.NearestFilter); this.u.tD!.value = this.dep; } else { this.dep.image.data = d.d; this.dep.needsUpdate = true; } this.u.uD!.value = 1; }
  /** Luz medida por el sistema en WebXR (color, 0..1+). */ light: THREE.Vector3 | null = null;
  update(cam: THREE.PerspectiveCamera, pos: THREE.Vector3, dt: number, on: boolean, W: number, H: number, seq: number) {
    const S = this.sense, N = S.map.near, F = S.map.far, u = this.u; this.fade += ((on ? 1 : 0) - this.fade) * (1 - Math.exp(-dt * (on ? 5 : 8))); u.uFade!.value = this.fade; (u.uScr!.value as THREE.Vector2).set(W, H);
    if (N.dirty) { N.dirty = false; this.nearT.needsUpdate = true; } if (F.dirty) { F.dirty = false; this.farT.needsUpdate = true; }
    if (S.live && S.live !== this.m1) { this.m0 = this.m1 ?? S.live; this.m1 = S.live; const t = u.tM0!.value; u.tM0!.value = u.tM1!.value; u.tM1!.value = t; if (this.m0 === this.m1) this.maskTex('tM0', this.m0); this.maskTex('tM1', this.m1); (u.uM0!.value as THREE.Matrix4).copy(this.m0.m); (u.uM1!.value as THREE.Matrix4).copy(this.m1.m); (u.uTx!.value as THREE.Vector2).set(1 / this.m1.w, 1 / this.m1.h); this.mixT = 0; } this.mixT = Math.min(1, this.mixT + dt / .13); u.uMix!.value = this.m1 ? this.mixT : 1;
    // La luz: la cámara ya compensa la exposición, así que se busca el tono y solo parte de la intensidad
    { const T = S.tone, L = u.uLight!.value as THREE.Vector3, g = Math.max(.05, T.r * .3 + T.g * .59 + T.b * .11); if (this.light) L.lerp(this.light, 1 - Math.exp(-dt * 3)); else if (T.n) { const k = Math.min(1.12, Math.max(.34, (T.all / .43) ** .85)), q = (c: number) => k * Math.min(1.3, Math.max(.72, (c / g) ** .55)); L.lerp(new THREE.Vector3(q(T.r), q(T.g), q(T.b)), 1 - Math.exp(-dt * 3)); u.uGl!.value += (g - u.uGl!.value) * (1 - Math.exp(-dt * 3)); } }
    this.fr.setFromProjectionMatrix(this.pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); const cx = Math.floor(pos.x / SEC), cz = Math.floor(pos.z / SEC), n: [number, number] = [0, 0], R = [7, 10, SIDE][this.tier]!; this.drawn = 0; if (this.fade > .003) for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) {
      const x = (cx + i + .5) * SEC, z = (cz + j + .5) * SEC, d = Math.max(Math.abs(x - pos.x), Math.abs(z - pos.z)); this.box.min.set(x - SEC / 2, -.8, z - SEC / 2); this.box.max.set(x + SEC / 2, .8, z + SEC / 2); if (!this.fr.intersectsBox(this.box) || !this.some(x, z, d < 5.5 ? N : F, d)) continue; const k = d < 7 ? 0 : 1; this.off[k]!.setXY(n[k]++, x, z);
    }
    for (const k of [0, 1] as const) { this.sand[k]!.geometry.instanceCount = n[k]; this.off[k]!.needsUpdate = true; this.sand[k]!.visible = n[k] > 0; this.drawn += n[k]; } this.lowDue = !!this.video && seq !== this.seq; this.seq = seq;
  }
  private lowDue = false;
  /** Antes de dibujar la escena: refresca la copia pequeña de la imagen. */ prepare() { if (!this.lowDue || !this.src || this.src.readyState < 2) return; const p = this.gl.getRenderTarget(); this.gl.setRenderTarget(this.low); this.gl.render(this.lowS, DUMMY); this.gl.setRenderTarget(p); }
  /** ¿Hay algo de suelo reconocido en este sector? */
  private some(x: number, z: number, L: { cell: number; show: Float32Array; at(x: number, z: number): number }, d: number) { const s = L.cell * (d < 5.5 ? 2 : 1), h = SEC / 2 + s; for (let b = -h; b <= h; b += s) for (let a = -h; a <= h; a += s) { const k = L.at(x + a, z + b); if (k >= 0 && L.show[k]! > .04) return true; } return d >= 5.5 && d < 7 && L.cell > .3 ? false : false; }
  dispose() { this.source(null); }
}
const DUMMY = new THREE.Camera();

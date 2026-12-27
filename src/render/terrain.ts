/**
 * Suelo de arena y cielo del detector. El relieve (dunas, ondas, granulado) se calcula UNA vez en dos texturas que se repiten sin
 * costura; cada píxel solo las consulta. Antes se evaluaban unas ochenta capas de ruido por píxel y fotograma.
 */
import * as THREE from 'three';
import type { Coil } from '../core/detector';
import type { Tier } from '../core/pacer';
import { bakePass, bakeShared, grainU, tiled } from './bake';
import { COMMON, SAND_GLSL } from './glsl';
/** Material de arena en un punto del suelo: relieve, granos, luz y sombra del detector. Lo comparten el modo clásico y el de realidad aumentada. */
export const surfaceGLSL = (cb: number, ca: number) => /* glsl */`uniform sampler2D tA, tB, uGrain; uniform float uGrainScale; uniform vec3 uCoil, uStem; uniform vec2 uYaw;
        float seg(vec2 p, vec2 a, vec2 b){ vec2 d = b - a; float t = clamp(dot(p - a, d) / max(1e-5, dot(d, d)), 0., 1.); return length(p - a - d * t); }
        vec3 surface(vec2 p, vec3 v, float dist, out vec4 g, out vec4 A){ A = texture(tA, p / 3.2); vec4 B = texture(tB, p / 23.);
          float gf = 1. - smoothstep(1.2, 5., dist), k = .55 + .9 * B.a; vec2 gr = (A.xy * 2. - 1.) * k + (B.xy * 2. - 1.) * .55; g = vec4(0., 0., .46, .5);
          #if DETAIL > 0
            if (gf > .01) { vec2 q = p + (A.xy - .5) * .05; vec4 s = texture(uGrain, q * uGrainScale); s.xy = s.xy * 2. - 1.;
              #if DETAIL > 1
                vec4 s2 = texture(uGrain, mat2(.8, .6, -.6, .8) * q * uGrainScale * .83 + .37); s2.xy = (s2.xy * 2. - 1.) * mat2(.8, .6, -.6, .8); float w = smoothstep(-.12, .12, s2.z - s.z + (A.b - .5) * 1.6); s = mix(s, s2, w);
              #endif
              g = mix(g, s, gf); g.xy = s.xy * gf; }
          #endif
          vec3 n = normalize(vec3(-gr.x, 1., -gr.y) + vec3(g.x, 0., g.y) * .85);
          // sombra de la bobina y del vástago: analítica, solo cerca
          float sh = 1., ao = 1.; if (dist < 6.) { vec2 sl = SUN.xz / SUN.y; float hh = uCoil.z; vec2 q = p + sl * hh - uCoil.xy; q = vec2(uYaw.x * q.x - uYaw.y * q.y, uYaw.y * q.x + uYaw.x * q.y); float so = .008 + hh * .16, el = length(q / vec2(${cb}, ${ca})), ring = (1. - smoothstep(1. - so * 5., 1. + so * 7., el)) * mix(1., .62, smoothstep(.72 + so, .60 - so, el));
            float ds = seg(p, uCoil.xy - sl * hh, uStem.xy - sl * uStem.z), tS = clamp(length(p - uCoil.xy + sl * hh) / 1.6, 0., 1.), stem = (1. - smoothstep(.012, .02 + tS * .06, ds)) * (1. - tS * .75) * .8; sh = 1. - max(ring * (1. - smoothstep(.25, .9, hh) * .7), stem) * .82; ao = 1. - exp(-max(0., el - .9) * 5. - hh * 9.) * .5; }
          float tone = B.b * .28 + .12 * (1. - A.b); vec3 base = grainColor(g.w, tone, B.a) * mix(.80, 1.05, A.a) * mix(vec3(1.), vec3(.93, .96, 1.02), B.b * .5);
          #if DETAIL > 0
            float spk = step(.97, g.w) * 4. * gf;
          #else
            float spk = 0.;
          #endif
          return sandLight(base, n, g.z, sh, ao, tone, v, g.w, spk) * .80; }`;
export class Terrain {
  readonly ground: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>; readonly sky: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>; stale = true; private a: THREE.WebGLRenderTarget | null = null; private b: THREE.WebGLRenderTarget | null = null; private tier: Tier = 1; /** texturas y sombra, compartidas con la arena del modo de realidad aumentada */ readonly u: Record<string, THREE.IUniform>;
  constructor(private gl: THREE.WebGLRenderer, cb: number, ca: number) {
    const SURFACE = surfaceGLSL(cb, ca); this.u = { uGrain: grainU, uGrainScale: { value: 1 / .075 }, tA: { value: null }, tB: { value: null }, uCoil: { value: new THREE.Vector3(0, 0, 1) }, uYaw: { value: new THREE.Vector2(1, 0) }, uStem: { value: new THREE.Vector3() } };
    const g = new THREE.PlaneGeometry(400, 400); g.rotateX(-Math.PI / 2);
    this.ground = new THREE.Mesh(g, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, defines: { DETAIL: 1 }, uniforms: this.u, vertexShader: `out vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `${COMMON}${SAND_GLSL} in vec3 vW; out vec4 o;
        ${SURFACE}
        void main(){ vec3 e = cameraPosition - vW; float dist = length(e); vec3 v = e / dist; vec4 g, A; vec3 col = surface(vW.xz, v, dist, g, A); float fg = dist / 34.; fg *= sqrt(fg); vec3 fog = .65 * mix(vec3(.80,.66,.48), vec3(1., .82, .58), max(0., -v.x * SUN.x - v.z * SUN.z)); o = vec4(outc(mix(fog, col, exp(-fg))), 1.); }` }));
    this.ground.frustumCulled = false; this.ground.renderOrder = 5;
    // El cielo se dibuja el último, solo donde no hay nada delante
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 12), new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, side: THREE.BackSide, depthWrite: false, uniforms: { tB: this.u.tB! }, vertexShader: `out vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.); gl_Position = p.xyww; }`, fragmentShader: `${COMMON} in vec3 vD; out vec4 o; uniform sampler2D tB; void main(){ vec3 d = normalize(vD); float y = max(0., d.y); vec3 c = mix(.62 * vec3(.80,.66,.48), vec3(.19,.36,.39), smoothstep(0., .42, y)); c = mix(c, vec3(.05,.17,.20), smoothstep(.35, 1., y)); float s = max(0., dot(d, SUN)); float s2 = s * s; s2 *= s2; s2 *= s2; c += vec3(1.,.75,.45) * (s2 * .25 + pow(s2, 50.) * 6.); c *= .96 + .08 * textureLod(tB, d.xz / (y + .15) * .12, 2.).a * smoothstep(.02, .2, y); o = vec4(outc(c * 1.05), 1.); }` })); this.sky.frustumCulled = false; this.sky.renderOrder = 9;
  }
  quality(t: Tier) { if (t !== this.tier) { this.tier = t; this.stale = true; this.ground.material.defines!.DETAIL = t; this.ground.material.needsUpdate = true; } }
  /** Calcula las texturas del terreno. Tarda un instante y solo se repite si cambia la calidad o se pierde el contexto gráfico. */
  bake() {
    if (!this.stale) return; this.stale = false; bakeShared(this.gl, this.tier); this.a?.dispose(); this.b?.dispose(); const an = [2, 4, 8][this.tier]!, N = [512, 512, 1024][this.tier]!; this.a = tiled(N, an); this.b = tiled(256, an);
    // A: 3,2 m — ondas de viento, granulado grueso (normal), cavidades y manchas
    bakePass(this.gl, this.a, `float H(vec2 u){ float w = fp(u, 3.), r = sin(6.283185 * (17. * u.x + 6. * u.y) + w * 9. + fp(u + .3, 10.) * 3.), am = smoothstep(.28, .60, fp(u + .61, 2.)); return pow(r * .5 + .5, 1.6) * .0165 * am + fp(u, 22.) * .020 + fp(u + .17, 99.) * .0036; }
      void main(){ float e = 1. / ${N}.; float h = H(vU); vec2 g = vec2(H(vU + vec2(e, 0.)) - h, H(vU + vec2(0., e)) - h) / (e * 3.2); o = vec4(clamp(g * .5 + .5, 0., 1.), clamp(.5 + (fp(vU, 22.) - .5) * 1.2, 0., 1.), smoothstep(.25, .7, fp(vU + .4, 7.)) * .75 + .25 * smoothstep(.75, .5, fp(vU + .8, 41.))); }`);
    // B: 23 m — dunas (normal), humedad y tono general
    bakePass(this.gl, this.b, `float H(vec2 u){ return fp(u, 20.) * .11; } void main(){ float e = 1. / 256.; float h = H(vU); vec2 g = vec2(H(vU + vec2(e, 0.)) - h, H(vU + vec2(0., e)) - h) / (e * 23.); o = vec4(clamp(g / .55 * .5 + .5, 0., 1.), smoothstep(.58, .78, fp(vU + .2, 18.)), fp(vU + .5, 29.)); }`);
    this.u.tA!.value = this.a.texture; this.u.tB!.value = this.b.texture;
  }
  update(cam: THREE.Vector3, c: Coil, yaw: number, grip: THREE.Vector3) { this.u.uCoil!.value.set(c.x, c.z, c.h); this.u.uYaw!.value.set(Math.cos(yaw), -Math.sin(yaw)); this.u.uStem!.value.set(grip.x, grip.z, grip.y); this.ground.position.set(Math.round(cam.x), 0, Math.round(cam.z)); }
}

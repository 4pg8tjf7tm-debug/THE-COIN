/** Moneda 3D: cospel con su contorno real, canto, agujero y relieve por textura de alturas. */
import * as THREE from 'three';
import { METAL, thickness, type Coin } from '../data/types';
import { noiseU } from './bake';
import { COMMON, METAL_GLSL } from './glsl';
import { contour, faceTex, type FaceTex, hasPhoto } from './coinArt';
export function coinGeometry(c: Coin): THREE.BufferGeometry {
  const n = 128, con = contour(c, n), R = c.dm / 2, T = thickness(c) / 2, bev = Math.min(.35, T * .5), P: number[] = [], N: number[] = [], U: number[] = [], K: number[] = [], I: number[] = [];
  const at = (i: number) => { const a = i / n * Math.PI * 2; return [Math.cos(a), Math.sin(a), con[i % n]!] as const; };
  const hole = (i: number) => { const a = i / n * Math.PI * 2; if (!c.hole) return 0; return c.hole === 'rd' ? .17 : .24 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))); };
  const v = (x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, w: number, k: number) => { P.push(x, y, z); N.push(nx, ny, nz); U.push(u, w); K.push(k); return P.length / 3 - 1; };
  for (const s of [1, -1]) {                       // caras: anillos concéntricos
    const rings = 5; const base = P.length / 3;
    for (let r = 0; r <= rings; r++) for (let i = 0; i <= n; i++) { const [x, z, q] = at(i), h = hole(i), f = h + (q - bev / R - h) * r / rings; v(x * f * R, s * T, z * f * R, 0, s, 0, (s * x * f + 1) / 2, (z * f + 1) / 2, s > 0 ? 0 : 1); }
    for (let r = 0; r < rings; r++) for (let i = 0; i < n; i++) { const a = base + r * (n + 1) + i, b = a + n + 1; if (s > 0) I.push(a, a + 1, b, a + 1, b + 1, b); else I.push(a, b, a + 1, a + 1, b, b + 1); }
  }
  const band = (rf: (i: number) => number, prof: [number, number, number][], out: number) => {
    const base = P.length / 3; prof.forEach(([dr, y, ny]) => { for (let i = 0; i <= n; i++) { const [x, z] = at(i), r = rf(i) * R + dr, l = Math.sqrt(1 - ny * ny) * out; v(x * r, y, z * r, x * l, ny, z * l, i / n, (y / T + 1) / 2, 2); } });
    for (let r = 0; r < prof.length - 1; r++) for (let i = 0; i < n; i++) { const a = base + r * (n + 1) + i, b = a + n + 1; if (out > 0) I.push(a, a + 1, b, a + 1, b + 1, b); else I.push(a, b, a + 1, a + 1, b, b + 1); }
  };
  band(i => con[i % n]!, [[-bev, T, .92], [-bev * .3, T - bev * .3, .7], [0, T - bev, .1], [0, -T + bev, -.1], [-bev * .3, -T + bev * .3, -.7], [-bev, -T, -.92]], 1);
  if (c.hole) band(hole, [[0, T, 0], [0, -T, 0]], -1);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setAttribute('kind', new THREE.Float32BufferAttribute(K, 1)); g.setIndex(I); return g;
}
const tex = (f: FaceTex) => { const t = new THREE.DataTexture(f.data, f.size, f.size, THREE.RGBAFormat); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t; };
/** Luz media de una cara fotografiada: hay piezas con pátina muy oscura que en la arena necesitan más exposición. */
const lum = (f: FaceTex) => { let t = 0, n = 0; for (let i = 0; i < f.data.length; i += 4 * 97) { const x = (i / 4) % f.size / f.size - .5, y = Math.floor(i / 4 / f.size) / f.size - .5; if (x * x + y * y < .18) { t += (.3 * f.data[i]! + .59 * f.data[i + 1]! + .11 * f.data[i + 2]!) / 255; n++; } } return t / Math.max(1, n); };
const CLEAN = new THREE.DataTexture(new Uint8Array([255]), 1, 1, THREE.RedFormat); CLEAN.needsUpdate = true;
export interface CoinObj { mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>; coin: Coin; dispose(): void; }
export async function makeCoin(c: Coin, size = 512): Promise<CoinObj> {
  const [a, b] = await Promise.all([faceTex(c, 'a', size), faceTex(c, 'b', size)]), ta = tex(a), tb = tex(b), g = coinGeometry(c), m = METAL[c.k];
  const reed = c.yn > 1550 && !c.sh ? (hash(c.id) % 5 ? 120 : 0) : 0;
  const mat = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, side: THREE.DoubleSide,
    uniforms: { tA: { value: ta }, tB: { value: tb }, tN: noiseU, uTx: { value: 1 / size }, uCol: { value: new THREE.Color(...m.rgb) }, uRough: { value: m.rough }, uPhoto2: { value: new THREE.Vector2(hasPhoto(c, 'a') ? 1 : 0, hasPhoto(c, 'b') ? 1 : 0) }, uReed: { value: reed }, uDig: { value: 0 }, uGeo: { value: null }, uArea: { value: new THREE.Vector4(1, 1, 0, 0) }, uExpo: { value: 1 }, uGlow: { value: 0 }, uDust: { value: 0 }, uWipe: { value: CLEAN }, uLight: { value: new THREE.Vector2() }, uSweep: { value: 9 }, uPhK: { value: new THREE.Vector2(...[a, b].map(f => Math.min(2.7, Math.max(1, (.57 / Math.max(.05, lum(f))) ** 2.2)))) }, uInvD: { value: 1 / c.dm } },
    vertexShader: `in float kind; out vec2 vU; out vec2 vL; out vec3 vN, vW, vT, vB; flat out float vK; uniform float uDig, uInvD;
      void main(){ vU = uv; vK = kind; vL = position.xz * uInvD + .5; vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; mat3 m = mat3(modelMatrix); vN = m * normal; float s = kind > .5 ? -1. : 1.; vT = m * vec3(s, 0., 0.); vB = m * vec3(0., 0., 1.); gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `${COMMON}${METAL_GLSL}
      in vec2 vU, vL; in vec3 vN, vW, vT, vB; flat in float vK; out vec4 o; uniform sampler2D tA, tB, tN, uGeo, uWipe; uniform vec2 uLight; uniform float uSweep; uniform vec2 uPhK; uniform vec2 uPhoto2; uniform float uTx, uRough, uReed, uDig, uExpo, uGlow, uDust; uniform vec3 uCol; uniform vec4 uArea;
      vec4 T(vec2 u){ return vK < .5 ? texture(tA, u) : texture(tB, u); }
      void main(){
        float uPhoto = vK < .5 ? uPhoto2.x : vK < 1.5 ? uPhoto2.y : 0.; vec3 n = normalize(vN), v = normalize(cameraPosition - vW), alb; float rough = uRough, cav = 1., hR = .5;
        if (vK < 1.5) { vec4 t = T(vU); alb = pow(t.rgb, vec3(2.2)); hR = t.a; float px = max(uTx, length(fwidth(vU)) * .5);
          float hx = T(vU + vec2(px, 0.)).a - T(vU - vec2(px, 0.)).a, hy = T(vU + vec2(0., px)).a - T(vU - vec2(0., px)).a; float k = mix(.05, .042, uPhoto) / px;
          n = normalize(n - (normalize(vT) * hx + normalize(vB) * hy) * k); cav = clamp(.72 + (t.a - .3) * 1.1, .55, 1.08); rough += (1. - cav) * .25;
        } else { alb = uCol; if (uReed > 0. && vK > 1.5) { float r = cos(vU.x * 6.28318 * uReed); vec3 tg = normalize(cross(vec3(0,1,0), vN) + 1e-4); n = normalize(n + tg * sin(vU.x * 6.28318 * uReed) * .55); alb *= .8 + .2 * r; } }
        if (!gl_FrontFacing && vK > 1.5) n = -n;
        float sh = 1., ao = 1.; if (uDig > .001) { vec4 g = texture(uGeo, vec2(vW.x, vW.z) / uArea.xy + .5); sh = mix(1., g.w, uDig); ao = mix(1., g.z, uDig); }
        vec3 r = reflect(-v, n); if (vK < 1.5) { vec2 e = (vU - .5); float br = textureLod(tN, vec2(atan(e.y, e.x) * .223, length(e) * 1.4), 0.).g - .5; r = normalize(r + (normalize(vT) * e.x * (vK < .5 ? 1. : 1.) + normalize(vB) * e.y) * 1.15 + br * .045); } r = normalize(r + vec3(uLight.x, 0., uLight.y) * uDig); float fr = pow(1. - max(0., dot(n, v)), 5.); vec3 F = mix(alb, vec3(1.), fr * .6), env = envMetal(r, rough);
        float nl = max(0., dot(n, SUN)); vec3 met = F * env * cav * mix(.34, 1., sh) * mix(.4, 1., ao) * mix(vec3(1.45), vec3(1.62, 1.44, 1.18), uDig);
        vec3 ph = alb * (.50 + nl * .72 * sh + .22 * n.y) * mix(.5, 1., ao) * 1.25 + alb * env * .30 * sh;
        ph = mix(ph, met * 1.25, .5 * uDig) * mix(1., vK < .5 ? uPhK.x : uPhK.y, uDig);   // a la luz del día la fotografía también tiene que brillar
        vec3 c = mix(met, ph, uPhoto * step(vK, 1.5));
        if (uDig > .003) { float g = pow(max(0., dot(r, SUN)), 70.) * sh; c += mix(alb, vec3(1.), .35) * g * uDig * 1.5; float sw = dot(vL - .5, vec2(.82, .57)) - uSweep; c += alb * exp(-sw * sw * 130.) * .9 * uDig * mix(.35, 1., sh); }
        if (uDust > .003 && vK < 1.5) {   // tierra: costra a rodales que el dedo va limpiando y polvo que se queda al pie del relieve
          float gr = texture(tN, vU * 2.97).g, wp = texture(uWipe, vL).r, q = texture(tN, vU * .4625 + .39).r * .80 + texture(tN, vU * .734).g * .16 + gr * .10 + .16 * smoothstep(.70, 1., length(vU - .5) * 2.), foot = (vK < .5 ? textureLod(tA, vU, 4.).a : textureLod(tB, vU, 4.).a) - hR;
          float film = mix(.03, .22, wp), crust = smoothstep(.50, .64, q) * smoothstep(.12, .8, wp) * .94, rest = smoothstep(.02, .13, foot + (gr - .5) * .06) * mix(.42, .8, wp);
          vec3 dc = mix(vec3(.36,.24,.13), vec3(.74,.56,.35), gr) * (.20 + nl * .85 * sh) * mix(.5, 1., ao); c = mix(c, dc, max(film, max(crust, rest)) * uDust); }
        c += alb * uGlow * (.25 + fr); o = vec4(outc(c * uExpo), 1.);
      }` });
  const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; return { mesh, coin: c, dispose() { g.dispose(); mat.dispose(); ta.dispose(); tb.dispose(); } };
}
const hash = (s: string) => { let h = 7; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h; };

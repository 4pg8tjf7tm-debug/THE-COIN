/** Piezas del detector: geometría con el material pintado en los vértices, para dibujarlo todo con un solo sombreador barato. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { COMMON } from './glsl';
export type Finish = readonly [color: number, rough: number, metal: number];
export class Kit {
  private l: THREE.BufferGeometry[] = [];
  /** Color, rugosidad, metal y (cuarto valor) si lleva trama de carbono. */
  static paint(g: THREE.BufferGeometry, color: number, rough: number, metal: number, weave = 0) { const n = g.attributes.position!.count, c = new THREE.Color(color), a = new Float32Array(n * 3), m = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; m[i * 3] = rough; m[i * 3 + 1] = metal; m[i * 3 + 2] = weave; } g.setAttribute('tint', new THREE.BufferAttribute(a, 3)); g.setAttribute('fin', new THREE.BufferAttribute(m, 3)); if (!g.index) g.setIndex([...Array(n).keys()]); return g; }
  add(g: THREE.BufferGeometry, f: Finish, weave = false) { this.l.push(Kit.paint(g, f[0], f[1], f[2], weave ? 1 : 0)); }
  /** Cilindro macizo (cerrado) entre dos cotas del eje. */
  tube(r: number, z0: number, z1: number, seg: number, f: Finish, weave = false) { const l = Math.abs(z1 - z0), g = new THREE.CylinderGeometry(r, r, l, seg, 1, false); g.rotateX(Math.PI / 2); g.translate(0, 0, (z0 + z1) / 2); this.add(g, f, weave); }
  lathe(p: [r: number, z: number][], seg: number, f: Finish) { const g = new THREE.LatheGeometry(p.map(([r, z]) => new THREE.Vector2(r, z)), seg); g.rotateX(-Math.PI / 2); this.add(g, f); }
  sweep(c: THREE.Curve<THREE.Vector3>, seg: number, r: number, rs: number, f: Finish, closed = false, sy = 1, dy = 0) { const g = new THREE.TubeGeometry(c, seg, r, rs, closed); if (sy !== 1) { g.scale(1, sy, 1); g.computeVertexNormals(); const n = g.attributes.normal!, w = rs + 1; for (let i = 0; i <= seg; i++) { const a = i * w, b = a + rs; n.setXYZ(b, n.getX(a), n.getY(a), n.getZ(a)); } if (closed) for (let j = 0; j < w; j++) { const a = j, b = seg * w + j; n.setXYZ(b, n.getX(a), n.getY(a), n.getZ(a)); } } g.translate(0, dy, 0); this.add(g, f); }
  box(w: number, h: number, d: number, x: number, y: number, z: number, f: Finish, ry = 0) { const g = new THREE.BoxGeometry(w, h, d); g.rotateY(ry); g.translate(x, y, z); this.add(g, f); }
  disc(r0: number, r1: number, h: number, y: number, seg: number, f: Finish) { const g = new THREE.CylinderGeometry(r0, r1, h, seg); g.translate(0, y, 0); this.add(g, f); }
  /** Pasador a lo ancho (eje X). */ pin(r: number, len: number, x: number, y: number, seg: number, f: Finish) { const g = new THREE.CylinderGeometry(r, r, len, seg); g.rotateZ(Math.PI / 2); g.translate(x, y, 0); this.add(g, f); }
  /** Rótula donde termina el vástago: tapa su extremo con cualquier inclinación. */ knuckle(r: number, y: number, seg: number, f: Finish) { const g = new THREE.SphereGeometry(r, seg, Math.max(6, seg >> 1)); g.translate(0, y, 0); this.add(g, f); }
  done() { for (const g of this.l) for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'tint', 'fin'].includes(k)) g.deleteAttribute(k); const g = mergeGeometries(this.l)!; this.l.forEach(x => x.dispose()); this.l = []; return g; }
}
/** Trama de fibra de carbono. */
function weave() { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!; for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { const u = (x + y) % 4 < 2, gr = g.createLinearGradient(x * 8, y * 8, x * 8 + (u ? 8 : 0), y * 8 + (u ? 0 : 8)); gr.addColorStop(0, '#1b1d1e'); gr.addColorStop(.5, '#4a4e50'); gr.addColorStop(1, '#1b1d1e'); g.fillStyle = gr; g.fillRect(x * 8, y * 8, 8, 8); } const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }
/** Metal, goma y plástico con un entorno de exterior analítico (cielo, arena, sol): sin mapas de reflejos ni luces de la escena. */
export function kitMaterial() {
  return new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: { uWeave: { value: weave() } },
    vertexShader: `in vec3 tint, fin; out vec3 vN, vW, vC, vF; out vec2 vU; void main(){
      #ifdef USE_INSTANCING
        mat4 m = modelMatrix * instanceMatrix;
      #else
        mat4 m = modelMatrix;
      #endif
      vC = tint;
      #ifdef USE_INSTANCING_COLOR
        vC *= instanceColor;
      #endif
      vF = fin; vU = uv; vN = mat3(m) * normal; vec4 w = m * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `${COMMON} in vec3 vN, vW, vC, vF; in vec2 vU; out vec4 o; uniform sampler2D uWeave;
      vec3 env(vec3 d, float r){ float e = .06 + r * .5; vec3 up = mix(vec3(.86,.76,.60), vec3(.30,.47,.54), smoothstep(-.05, .6 + r * .4, d.y)), dn = mix(vec3(.56,.41,.25), vec3(.34,.24,.14), smoothstep(0., -.8, d.y)); vec3 c = mix(dn, up, smoothstep(-e, e, d.y)); return c * mix(mix(.55, 1., r), 1., smoothstep(0., .14 + r * .3, abs(d.y))); }
      void main(){ vec3 n = normalize(vN), v = normalize(cameraPosition - vW), c = vC; float ro = vF.x, me = vF.y; if (vF.z > .5) c *= texture(uWeave, vU * vec2(4., 34.)).rgb;
        float nl = max(0., dot(n, SUN)), nv = max(.02, dot(n, v)); vec3 f0 = mix(vec3(.04), c, me), F = f0 + (max(vec3(1. - ro), f0) - f0) * pow(1. - nv, 5.), h = normalize(SUN + v), r = reflect(-v, n);
        float a = ro * ro, a2 = a * a, nh = max(0., dot(n, h)), q = nh * nh * (a2 - 1.) + 1., sp = min(12., a2 / (3.1416 * q * q) * .25 / mix(1., nv, .5)) * nl; vec3 sun = vec3(1., .86, .66) * 2.6, amb = mix(vec3(.46,.34,.21), vec3(.42,.52,.58), n.y * .5 + .5) * 1.15;
        o = vec4(outc((c * (1. - me) * (amb + sun * nl * .85) + F * (env(r, ro) * .82 + sun * sp)) * .62), 1.); }` });
}

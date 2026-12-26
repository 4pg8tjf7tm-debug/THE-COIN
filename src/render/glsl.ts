/** Fragmentos GLSL compartidos: entorno metálico analítico y material de arena. */
import * as THREE from 'three';
export const SUN = new THREE.Vector3(-0.52, 0.62, -0.58).normalize();
export const COMMON = /* glsl */`
precision highp float; precision highp int; precision highp sampler2D;
const vec3 SUN = vec3(${SUN.x.toFixed(4)}, ${SUN.y.toFixed(4)}, ${SUN.z.toFixed(4)});
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec2 h22(vec2 p){ float n = h21(p); return vec2(n, h21(p + n + 7.1)); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float a = .5, s = 0.; for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = p * 2.03 + 11.7; a *= .5; } return s; }
vec3 aces(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14), 0., 1.); }
vec3 outc(vec3 c){ return pow(aces(c), vec3(1./2.2)); }
`;
export const METAL_GLSL = /* glsl */`
// Estudio fotográfico analítico: cielo cálido-frío, banda oscura de horizonte (da contraste al metal), luz clave y tira de relleno
vec3 envMetal(vec3 d, float rough){
  float e = .10 + rough * .8; vec3 c = mix(vec3(.12,.085,.055), vec3(.40,.43,.46), smoothstep(-.35 - e, .75 + e, d.y));
  c *= mix(.42, 1., smoothstep(0., .5 + rough, abs(d.y - .12)));
  float k = max(0., dot(d, SUN)); c += vec3(1., .93, .80) * (pow(k, mix(260., 9., sqrt(rough))) * mix(9., 1.5, sqrt(rough)) + smoothstep(.55 - rough*.3, .98, k) * .8);
  float f = max(0., dot(d, normalize(vec3(.75, .42, .5)))); c += vec3(.55, .66, .74) * smoothstep(.72 - rough*.3, 1., f) * .75; return c;
}`;
export const SAND_GLSL = /* glsl */`
vec3 grainColor(float id, float tone, float mac){
  vec3 c = mix(vec3(.70,.46,.235), vec3(.88,.67,.42), smoothstep(.08, .7, id));     // miel → crema
  c = mix(c, vec3(.95,.86,.70), smoothstep(.84, .93, id));                             // cuarzo claro
  c = mix(c, vec3(.50,.235,.11), smoothstep(.075, .05, id));                           // óxidos
  c = mix(c, vec3(.20,.165,.15), smoothstep(.028, .018, id));                          // minerales oscuros
  c *= mix(.88, 1.08, mac); vec3 wet = c * vec3(.42,.34,.27); return mix(c, wet, clamp(tone, 0., 1.));
}
vec3 sandLight(vec3 base, vec3 n, float gh, float shadow, float ao, float tone, vec3 v, float id, float sparkle){
  float nl = dot(n, SUN), dif = max(0., (nl + .12) / 1.12); vec3 sun = vec3(1.0,.875,.68) * 2.75, sky = vec3(.46,.57,.72) * .62, bounce = vec3(.62,.42,.24) * .30;
  float micro = mix(.52, 1., smoothstep(.08, .62, gh)); vec3 l = sun * dif * shadow * mix(.72, 1., micro) + (sky * (.5 + .5 * n.y) + bounce * (1. - .4 * n.y)) * ao * micro;
  vec3 c = base * l * .60; vec3 h = normalize(SUN + v); float s = max(0., dot(n, h));
  c += vec3(1.,.95,.86) * (pow(s, 22.) * mix(.10, .5, tone) + sparkle * pow(s, 3.)) * shadow; return c;
}`;

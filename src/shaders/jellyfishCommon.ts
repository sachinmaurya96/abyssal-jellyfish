/**
 * Shared GLSL for every jellyfish layer. The bell functions mirror
 * creatures/jellyfish/bell.ts exactly so CPU-anchored appendages stay attached.
 */
export const JELLY_UNIFORMS = /* glsl */ `
uniform float uTime;
uniform float uPhase;      // pulse phase fraction [0,1)
uniform float uPhaseRaw;   // pulse phase in cycles, wrapped to a loop-safe range
uniform float uExpansion;
uniform float uLobes;
uniform float uPacemaker;
uniform float uWob;        // periodic angle, only integer multiples are used
uniform float uGlow;
uniform mat4 uBody;
uniform float uPointScale;
uniform float uSizeScale;
uniform float uAlphaScale;
uniform float uFade;
uniform float uFocus;
uniform float uDof;
uniform float uFogDensity;
uniform vec3 uIce;
uniform vec3 uCyan;
uniform vec3 uTurq;
uniform vec3 uDeep;
uniform vec3 uViolet;
uniform vec3 uAccent;
`;

export const BELL_GLSL = /* glsl */ `
float pulseShape(float p){
  float k = 0.3;
  if(p < k){ float x = sin(1.5707963 * p / k); return x*x; }
  float x = (p - k) / (1.0 - k);
  float s = x*x*(3.0 - 2.0*x);
  return pow(1.0 - s, 1.6);
}
float contractionAt(float a){
  float d = 0.05 * (0.5 - 0.5 * cos(a - uPacemaker));
  return pulseShape(fract(uPhase - d));
}
vec3 bellOuter(float s, float a, float c){
  float thetaMax = mix(1.62, 1.95, c);
  float th = s * thetaMax;
  float width = mix(1.0, 0.8, c) * uExpansion;
  float height = mix(0.62, 0.86, c);
  float r = width * sin(th);
  float y = height * cos(th);
  float m = smoothstep(0.7, 1.0, s);
  float m2 = m*m;
  r += m2 * mix(0.1, -0.07, c);
  y -= m2 * mix(0.03, 0.12, c);
  r *= 1.0 + 0.028 * m * cos(a * uLobes);
  y += 0.018 * m * cos(a * uLobes);
  r *= 1.0 + 0.012 * s * sin(a * 3.0 + uWob);
  return vec3(r * cos(a), y, r * sin(a));
}
float bellThickness(float s, float c){
  return mix(0.2, 0.025, pow(s, 0.8)) * (1.0 - 0.3 * c);
}
vec3 bellPoint(float s, float a, float w, out vec3 N, out float c){
  c = contractionAt(a);
  vec3 P = bellOuter(s, a, c);
  float e = 0.004;
  float se = max(s, 0.02);
  vec3 ds = bellOuter(min(se + e, 1.0), a, c) - bellOuter(max(se - e, 0.0), a, c);
  vec3 da = bellOuter(se, a + e, c) - bellOuter(se, a - e, c);
  N = normalize(cross(da, ds));
  if(dot(N, P) < 0.0) N = -N;
  return P - N * bellThickness(s, c) * w;
}
`;

export const EMIT_GLSL = /* glsl */ `
varying vec3 vColor;
varying float vAlpha;
void emitPoint(vec4 mv, float sizeWorld, vec3 col, float alpha){
  float dist = max(-mv.z, 0.05);
  float px = sizeWorld * uSizeScale * uPointScale / dist;
  // Cheap depth of field: spread out-of-focus points, conserving energy.
  float coc = 1.0 + uDof * abs(dist - uFocus) * 0.3;
  px *= coc;
  alpha /= pow(coc, 1.5);
  if(px < 1.4){ alpha *= px * px / 1.96; px = 1.4; }
  gl_PointSize = min(px, 64.0);
  float fog = exp(-max(dist - 3.0, 0.0) * uFogDensity);
  vColor = mix(uDeep * 0.2, col, fog);
  vAlpha = alpha * fog * uAlphaScale * uFade;
}
`;

export const POINT_FRAG = /* glsl */ `
varying vec3 vColor;
varying float vAlpha;
void main(){
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float d2 = dot(q, q);
  if(d2 > 1.0) discard;
  float core = exp(-d2 * 10.0);
  float halo = exp(-d2 * 3.2) * 0.28;
  float a = (core + halo) * vAlpha;
  // A whisper of white in the very centre keeps cores fine and bright.
  vec3 col = mix(vColor, vec3(1.0), core * core * 0.18);
  gl_FragColor = vec4(col, a);
}
`;

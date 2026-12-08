import { BELL_GLSL, EMIT_GLSL, JELLY_UNIFORMS } from './jellyfishCommon';

/**
 * Region ids
 * 0 exumbrella shell, 1 margin rim, 2 subumbrella, 3 mesoglea volume,
 * 4 gonads, 5 radial + ring canals, 6 rhopalia, 7 oral arms, 8 tentacles
 */
export const BELL_POINTS_VERT = /* glsl */ `
${JELLY_UNIFORMS}
${BELL_GLSL}
${EMIT_GLSL}
attribute vec3 aBell;    // s (apex->margin), azimuth, w (outer->inner)
attribute vec4 aSeed;    // seed, size, phase, intensity
attribute float aRegion;

void main(){
  vec3 N; float c;
  vec3 local = bellPoint(aBell.x, aBell.y, aBell.z, N, c);
  float sd = aSeed.x;
  local += N * 0.004 * sin(uWob * 3.0 + sd * 40.0);
  vec4 world = uBody * vec4(local, 1.0);
  vec3 Nw = normalize(mat3(uBody) * N);
  vec4 mv = viewMatrix * world;
  gl_Position = projectionMatrix * mv;
  vec3 V = normalize(cameraPosition - world.xyz);
  float fres = 1.0 - abs(dot(Nw, V));

  float s = aBell.x;
  float a = aBell.y;
  int r = int(aRegion + 0.5);
  // A ring of light that sweeps from apex to margin after each beat.
  float ringPos = uPhase * 1.5 - 0.25;
  float ring = exp(-pow((s - ringPos) * 6.0, 2.0)) * (1.0 - uPhase);
  float band = 0.5 + 0.5 * sin(a * 2.0 + s * 4.0 - uWob * 2.0);

  vec3 col;
  float alpha;
  float size = aSeed.y;
  if(r == 0){
    col = mix(uDeep, uCyan, smoothstep(0.15, 0.95, fres));
    col = mix(col, uIce, pow(fres, 5.0) * 0.55 + s * s * 0.12);
    col = mix(col, uViolet, 0.22 * band * (1.0 - fres));
    alpha = 0.035 + 0.36 * pow(fres, 2.6) + 0.06 * s * s;
    alpha += ring * 0.22 * uGlow;
    col = mix(col, uIce, ring * 0.35);
  } else if(r == 1){
    col = mix(uCyan, uIce, 0.35 + 0.4 * fres);
    alpha = 0.24 + 0.16 * c + 0.16 * fres + ring * 0.3;
  } else if(r == 2){
    col = mix(uDeep, uViolet, 0.55 + 0.3 * band);
    col = mix(col, uCyan, fres * 0.35);
    alpha = 0.05 + 0.2 * pow(fres, 2.0) + 0.08 * c;
  } else if(r == 3){
    col = mix(uDeep, uTurq, 0.25 + 0.2 * band);
    alpha = 0.05 + 0.04 * c;
  } else if(r == 4){
    float flow = 0.5 + 0.5 * sin(sd * 30.0 + uWob * 4.0);
    col = mix(uAccent, uViolet, 0.25 + 0.3 * flow);
    col = mix(col, uIce, 0.08);
    alpha = 0.24 + 0.12 * flow + 0.1 * ring;
  } else if(r == 5){
    // droplets of light travel down the canals after each beat
    float drop = exp(-pow((s - fract(uPhase * 1.0 + 0.15) * 1.2) * 9.0, 2.0));
    float drift = pow(0.5 + 0.5 * sin(s * 18.0 - uWob * 9.0 + a * 4.0), 12.0);
    col = mix(uTurq, uIce, drop * 0.6 + drift * 0.25);
    alpha = 0.26 + 0.5 * drop * uGlow + 0.18 * drift;
  } else {
    // rhopalia: the pacemaker flash leads each contraction
    float flash = exp(-uPhase * 7.0) + exp(-(1.0 - uPhase) * 20.0);
    col = mix(uCyan, uIce, 0.6 + 0.4 * flash);
    alpha = 0.3 + 0.45 * flash;
  }
  alpha *= aSeed.w;
  emitPoint(mv, size, col * (0.82 + 0.25 * uGlow), alpha);
}
`;

export const CHAIN_POINTS_VERT = /* glsl */ `
${JELLY_UNIFORMS}
${EMIT_GLSL}
uniform sampler2D uChain;
uniform float uK;
uniform float uFrill;
attribute vec4 aChain;   // row, L (0 root .. 1 tip), across (-1..1), root azimuth
attribute vec4 aSeed;
attribute float aRegion;

vec3 fetchP(int k, int row){
  int kk = clamp(k, 0, int(uK) - 1);
  return texelFetch(uChain, ivec2(kk, row), 0).xyz;
}
vec3 chainPos(float L, int row){
  float f = clamp(L, 0.0, 1.0) * (uK - 1.0);
  float fk = floor(min(f, uK - 2.0));
  float t = f - fk;
  int k = int(fk);
  vec3 p0 = fetchP(k - 1, row);
  vec3 p1 = fetchP(k, row);
  vec3 p2 = fetchP(k + 1, row);
  vec3 p3 = fetchP(k + 2, row);
  float t2 = t * t, t3 = t2 * t;
  return 0.5 * ((2.0 * p1) + (-p0 + p2) * t + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * t2 + (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * t3);
}

void main(){
  int row = int(aChain.x + 0.5);
  float L = aChain.y;
  float across = aChain.z;
  float ang = aChain.w;
  float sd = aSeed.x;
  vec3 P = chainPos(L, row);
  vec3 T = chainPos(L + 0.012, row) - chainPos(L - 0.012, row);
  T = normalize(T + vec3(0.0, -1e-5, 0.0));
  vec3 radial = normalize(mat3(uBody) * vec3(cos(ang), 0.0, sin(ang)));
  vec3 B = normalize(cross(T, radial) + vec3(1e-5, 0.0, 0.0));
  vec3 N = cross(B, T);
  int r = int(aRegion + 0.5);
  vec3 col;
  float alpha;
  float size = aSeed.y;
  if(r == 7){
    // Oral arm: a grooved, frilled curtain hanging from the manubrium.
    float w = (0.03 + 0.2 * (1.0 - 0.55 * L) * smoothstep(0.0, 0.12, L));
    float edge = abs(across);
    float grow = 0.35 + 0.65 * smoothstep(0.04, 0.35, L);
    // frills: fine ruffles along the free edge, plus slower billows of the whole curtain
    float ruffle = 0.085 * pow(edge, 1.6) * sin(L * 46.0 + across * uFrill - uWob * 3.0) * grow;
    float billow = 0.05 * edge * sin(L * 11.0 - uWob * 2.0 + ang) * grow;
    float fold = 0.7 * w * across * across;
    float edgeCurl = 0.035 * pow(edge, 3.0) * cos(L * 46.0 + across * uFrill - uWob * 3.0) * grow;
    vec3 off = N * (across * w + sign(across) * edgeCurl) + B * (fold + ruffle + billow);
    P += off;
    float pulse = pow(0.5 + 0.5 * sin(L * 9.0 - uWob * 4.0 + ang * 2.0), 6.0);
    col = mix(uViolet, uTurq, 0.25 + 0.5 * edge);
    col = mix(col, uIce, smoothstep(0.85, 1.0, edge) * 0.35 + pulse * 0.25);
    col = mix(col, uAccent, 0.12 * (1.0 - L) * (1.0 - edge));
    alpha = (0.1 + 0.32 * smoothstep(0.6, 1.0, edge) + 0.2 * pulse) * (1.0 - 0.45 * L);
  } else {
    // Marginal tentacle: a fine filament with nematocyst bands.
    float rad = 0.009 * (1.0 - 0.7 * L) + 0.0015;
    float a2 = sd * 6.2831 + L * 150.0;
    P += rad * (cos(a2) * N + sin(a2) * B);
    float bands = pow(0.5 + 0.5 * sin(L * 95.0 + sd * 0.2), 8.0);
    float wave = pow(0.5 + 0.5 * sin(L * 14.0 - uWob * 6.0 + ang * 3.0), 14.0);
    col = mix(uCyan, uViolet, smoothstep(0.1, 1.0, L));
    col = mix(col, uIce, bands * 0.3 + wave * 0.5);
    alpha = (0.28 + 0.2 * bands + 0.5 * wave * uGlow) * (1.0 - 0.65 * L) * smoothstep(0.0, 0.02, L + 0.01);
  }
  alpha *= aSeed.w;
  vec4 mv = viewMatrix * vec4(P, 1.0);
  gl_Position = projectionMatrix * mv;
  emitPoint(mv, size, col * (0.82 + 0.25 * uGlow), alpha);
}
`;

/** Optional faint membrane: a procedural mesh using the same bell function. */
export const SHELL_VERT = /* glsl */ `
${JELLY_UNIFORMS}
${BELL_GLSL}
attribute vec3 aBell;
varying float vFres;
varying float vS;
varying float vDist;
void main(){
  vec3 N; float c;
  vec3 local = bellPoint(aBell.x, aBell.y, aBell.z, N, c);
  vec4 world = uBody * vec4(local, 1.0);
  vec3 Nw = normalize(mat3(uBody) * N);
  vec3 V = normalize(cameraPosition - world.xyz);
  vFres = 1.0 - abs(dot(Nw, V));
  vS = aBell.x;
  vec4 mv = viewMatrix * world;
  vDist = -mv.z;
  gl_Position = projectionMatrix * mv;
}
`;

export const SHELL_FRAG = /* glsl */ `
uniform vec3 uDeep;
uniform vec3 uCyan;
uniform vec3 uViolet;
uniform float uFade;
uniform float uShell;
uniform float uInner;
uniform float uFogDensity;
varying float vFres;
varying float vS;
varying float vDist;
void main(){
  float f = pow(vFres, 3.0);
  vec3 col = mix(mix(uDeep, uCyan, f), uViolet, uInner * 0.7);
  float a = (0.012 + 0.08 * f + 0.02 * vS * vS) * uShell * uFade * mix(1.0, 0.5, uInner);
  a *= exp(-max(vDist - 3.0, 0.0) * uFogDensity);
  gl_FragColor = vec4(col, a);
}
`;

import * as THREE from 'three';
import { mulberry32 } from '../util/rng';

const BG_VERT = /* glsl */ `
varying vec3 vDir;
void main(){
  vDir = normalize((modelMatrix * vec4(position, 1.0)).xyz - cameraPosition);
  vec4 p = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
  gl_Position = p.xyww;
}`;

const BG_FRAG = /* glsl */ `
uniform vec3 uTop;
uniform vec3 uBottom;
varying vec3 vDir;
void main(){
  vec3 d = normalize(vDir);
  float h = smoothstep(-0.35, 1.0, d.y);
  vec3 col = mix(uBottom, uTop, h * h);
  // faint downwelling from far above, restrained
  col += uTop * 0.6 * pow(max(d.y, 0.0), 8.0);
  gl_FragColor = vec4(col, 1.0);
}`;

const SNOW_VERT = /* glsl */ `
uniform vec3 uCenter;
uniform vec3 uBox;
uniform float uSnowT;   // seconds; life cycles are periodic in uCycle
uniform float uCycle;
uniform float uFall;
uniform float uWob;
uniform float uPointScale;
uniform float uFogDensity;
uniform float uFocus;
uniform float uDof;
attribute vec4 aBase;   // xyz in [0,1], w = seed
attribute vec2 aInfo;   // size, brightness
varying float vAlpha;
void main(){
  float seed = aBase.w;
  float life = fract(uSnowT / uCycle + seed);
  vec3 p = aBase.xyz * uBox;
  p.y -= life * uFall * uCycle;
  p.x += 0.25 * sin(uWob + seed * 31.0);
  p.z += 0.25 * cos(uWob * 2.0 + seed * 17.0);
  vec3 rel = mod(p - uCenter + uBox * 0.5, uBox) - uBox * 0.5;
  vec3 w = uCenter + rel;
  vec3 edge = abs(rel) / (uBox * 0.5);
  float edgeFade = 1.0 - smoothstep(0.75, 1.0, max(max(edge.x, edge.y), edge.z));
  vec4 mv = viewMatrix * vec4(w, 1.0);
  gl_Position = projectionMatrix * mv;
  float dist = max(-mv.z, 0.05);
  float px = aInfo.x * uPointScale / dist;
  float coc = 1.0 + uDof * abs(dist - uFocus) * 0.3;
  px *= coc;
  float a = aInfo.y * sin(3.14159 * life) * edgeFade / pow(coc, 1.5);
  if(px < 1.2){ a *= px * px / 1.44; px = 1.2; }
  gl_PointSize = min(px, 40.0);
  vAlpha = a * exp(-max(dist - 2.0, 0.0) * uFogDensity * 1.4) * step(0.3, dist);
}`;

const SNOW_FRAG = /* glsl */ `
uniform vec3 uColor;
varying float vAlpha;
void main(){
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float d2 = dot(q, q);
  if(d2 > 1.0) discard;
  float a = exp(-d2 * 5.0) * vAlpha;
  gl_FragColor = vec4(uColor, a);
}`;

export class Environment {
  readonly object = new THREE.Group();
  private bg: THREE.Mesh;
  private snow: THREE.Points;
  private snowMat: THREE.ShaderMaterial;
  private bgMat: THREE.ShaderMaterial;

  constructor(count = 3200) {
    this.bgMat = new THREE.ShaderMaterial({
      vertexShader: BG_VERT,
      fragmentShader: BG_FRAG,
      uniforms: {
        uTop: { value: new THREE.Color('#06213f').multiplyScalar(0.55) },
        uBottom: { value: new THREE.Color('#000105') },
      },
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
    });
    this.bg = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), this.bgMat);
    this.bg.renderOrder = -10;
    this.bg.frustumCulled = false;
    this.object.add(this.bg);

    const r = mulberry32(7331);
    const base = new Float32Array(count * 4);
    const info = new Float32Array(count * 2);
    for (let i = 0; i < count; i++) {
      base.set([r(), r(), r(), r()], i * 4);
      const big = r() < 0.06;
      info[i * 2] = big ? 0.03 + r() * 0.03 : 0.008 + r() * 0.012;
      info[i * 2 + 1] = big ? 0.12 + r() * 0.1 : 0.2 + r() * 0.35;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    g.setAttribute('aBase', new THREE.BufferAttribute(base, 4));
    g.setAttribute('aInfo', new THREE.BufferAttribute(info, 2));
    this.snowMat = new THREE.ShaderMaterial({
      vertexShader: SNOW_VERT,
      fragmentShader: SNOW_FRAG,
      uniforms: {
        uCenter: { value: new THREE.Vector3() },
        uBox: { value: new THREE.Vector3(22, 16, 22) },
        uSnowT: { value: 0 },
        uCycle: { value: 30 },
        uFall: { value: 0.07 },
        uWob: { value: 0 },
        uPointScale: { value: 800 },
        uFogDensity: { value: 0.06 },
        uFocus: { value: 6 },
        uDof: { value: 0.35 },
        uColor: { value: new THREE.Color('#9fc8e6').multiplyScalar(0.6) },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.snow = new THREE.Points(g, this.snowMat);
    this.snow.frustumCulled = false;
    this.object.add(this.snow);
  }

  update(t: number, wob: number, camera: THREE.PerspectiveCamera, center: THREE.Vector3, pointScale: number, focus: number, dof: number): void {
    this.bg.position.copy(camera.position);
    const u = this.snowMat.uniforms;
    u.uCenter.value.copy(center);
    u.uSnowT.value = t;
    u.uWob.value = wob;
    u.uPointScale.value = pointScale;
    u.uFocus.value = focus;
    u.uDof.value = dof;
  }

  setSnow(visible: boolean): void {
    this.snow.visible = visible;
  }

  dispose(): void {
    this.bg.geometry.dispose();
    this.bgMat.dispose();
    this.snow.geometry.dispose();
    this.snowMat.dispose();
  }
}

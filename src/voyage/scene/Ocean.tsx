import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { WAVE_GLSL } from './waves';
import type { EnvState } from './env';
import { useSettings, QUALITY_INFO } from '../../settings/settings';

const SIZE = 1400;

const vert = /* glsl */ `
${WAVE_GLSL}
varying vec3 vWorld;
varying vec3 vNormal;
varying float vH;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  float h = waveH(wp.xz);
  float e = 0.6;
  float hx = waveH(wp.xz + vec2(e, 0.0));
  float hz = waveH(wp.xz + vec2(0.0, e));
  vNormal = normalize(vec3(h - hx, e, h - hz));
  wp.y += h;
  vH = h;
  vWorld = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const frag = /* glsl */ `
uniform vec3 uDeep;
uniform vec3 uShallow;
uniform vec3 uSky;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uFogColor;
uniform float uFogDensity;
uniform float uAmp;
uniform float uTime;
varying vec3 vWorld;
varying vec3 vNormal;
varying float vH;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}
void main() {
  vec3 n = normalize(vNormal + vec3(noise(vWorld.xz * 0.35 + uTime * 0.3) - 0.5, 0.0, noise(vWorld.zx * 0.35 - uTime * 0.25) - 0.5) * 0.1);
  vec3 V = normalize(cameraPosition - vWorld);
  float fres = pow(1.0 - max(dot(n, V), 0.0), 4.0);
  float diff = max(dot(n, uSunDir), 0.0);
  vec3 col = mix(uDeep, uShallow, clamp(vH * 0.6 + 0.35, 0.0, 1.0));
  col *= 0.55 + 0.6 * diff * uSunColor;
  col = mix(col, uSky, fres * 0.5);
  vec3 R = reflect(-uSunDir, n);
  float spec = pow(max(dot(R, V), 0.0), 260.0);
  col += uSunColor * spec * 0.45;
  float foam = smoothstep(0.55, 1.0, vH / max(uAmp, 0.01)) * smoothstep(0.35, 0.9, noise(vWorld.xz * 0.9 + uTime));
  col = mix(col, vec3(0.93, 0.97, 1.0), foam * 0.55);
  float d = length(cameraPosition - vWorld);
  float fog = 1.0 - exp(-uFogDensity * uFogDensity * d * d);
  gl_FragColor = vec4(mix(col, uFogColor, clamp(fog, 0.0, 1.0)), 1.0);
}
`;

export function Ocean({ env, follow }: { env: React.MutableRefObject<EnvState>; follow: React.MutableRefObject<THREE.Vector3> }) {
  const mesh = useRef<THREE.Mesh>(null);
  // 畫質越低，海面格子越粗（頂點少很多，手機比較順）
  const SEG = QUALITY_INFO[useSettings().quality].oceanSeg;
  const SNAP = SIZE / SEG;
  const geo = useMemo(() => {
    const g = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG);
    g.rotateX(-Math.PI / 2);
    return g;
  }, [SEG]);
  useEffect(() => () => geo.dispose(), [geo]);
  const { mat } = useMemo(() => {
    const m = new THREE.ShaderMaterial({
      vertexShader: vert,
      fragmentShader: frag,
      uniforms: {
        uTime: { value: 0 },
        uAmp: { value: 1 },
        uDeep: { value: new THREE.Color('#0b3d5c') },
        uShallow: { value: new THREE.Color('#1f7a94') },
        uSky: { value: new THREE.Color('#9fd0ee') },
        uSunDir: { value: new THREE.Vector3(0.4, 0.8, 0.3).normalize() },
        uSunColor: { value: new THREE.Color('#fff2d6') },
        uFogColor: { value: new THREE.Color('#a9d3ee') },
        uFogDensity: { value: 0.004 },
      },
    });
    return { mat: m };
  }, []);

  useFrame(() => {
    const e = env.current;
    const u = mat.uniforms;
    u.uTime.value = e.time;
    u.uAmp.value = e.waveAmp;
    u.uDeep.value.copy(e.deep);
    u.uShallow.value.copy(e.shallow);
    u.uSky.value.copy(e.sky);
    u.uSunDir.value.copy(e.sunDir);
    u.uSunColor.value.copy(e.sunColor);
    u.uFogColor.value.copy(e.fogColor);
    u.uFogDensity.value = e.fogDensity;
    if (mesh.current) {
      mesh.current.position.set(Math.round(follow.current.x / SNAP) * SNAP, 0, Math.round(follow.current.z / SNAP) * SNAP);
    }
  });

  return <mesh ref={mesh} geometry={geo} material={mat} frustumCulled={false} />;
}

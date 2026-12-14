// 海浪：GPU 著色器與 CPU（船身起伏）共用同一組波。
export const WAVES: Array<[number, number, number, number, number]> = [
  // dirX, dirZ, 波長, 振幅, 速度
  [1.0, 0.3, 38, 0.55, 1.0],
  [-0.4, 1.0, 22, 0.35, 1.25],
  [0.7, -0.8, 13, 0.2, 1.6],
  [-1.0, -0.2, 8, 0.1, 2.1],
];

export function waveHeight(x: number, z: number, t: number, amp: number): number {
  let h = 0;
  for (const [dx, dz, L, A, S] of WAVES) {
    const len = Math.hypot(dx, dz);
    const k = (Math.PI * 2) / L;
    h += A * Math.sin(k * ((dx / len) * x + (dz / len) * z) + t * S * 1.4);
  }
  return h * amp;
}

export const WAVE_GLSL = /* glsl */ `
uniform float uTime;
uniform float uAmp;
float waveH(vec2 p) {
  float h = 0.0;
  ${WAVES.map(([dx, dz, L, A, S]) => {
    const len = Math.hypot(dx, dz);
    return `h += ${A.toFixed(3)} * sin(${((Math.PI * 2) / L).toFixed(5)} * dot(vec2(${(dx / len).toFixed(4)}, ${(dz / len).toFixed(4)}), p) + uTime * ${(S * 1.4).toFixed(3)});`;
  }).join('\n  ')}
  return h * uAmp;
}
`;

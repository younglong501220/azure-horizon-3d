// 天空、光線、霧與海浪大小：依「畫面時刻」與天氣平滑變化。
import * as THREE from 'three';
import type { Weather } from '../voyageSim';

export interface EnvState {
  time: number; // 海浪動畫時間（真實秒）
  tod: number; // 一天中的時刻 0..1（0.5 = 正午）
  waveAmp: number;
  fogDensity: number;
  rain: number; // 0..1
  sky: THREE.Color;
  fogColor: THREE.Color;
  deep: THREE.Color;
  shallow: THREE.Color;
  sunDir: THREE.Vector3;
  sunColor: THREE.Color;
  ambient: THREE.Color;
  sunIntensity: number;
  night: number; // 0..1
}

export const makeEnv = (): EnvState => ({
  time: 0,
  tod: 0.38,
  waveAmp: 1,
  fogDensity: 0.003,
  rain: 0,
  sky: new THREE.Color('#9fd0ee'),
  fogColor: new THREE.Color('#a9d3ee'),
  deep: new THREE.Color('#0b3d5c'),
  shallow: new THREE.Color('#1f7a94'),
  sunDir: new THREE.Vector3(0.4, 0.8, 0.3),
  sunColor: new THREE.Color('#fff2d6'),
  ambient: new THREE.Color('#a6cde8'),
  sunIntensity: 2,
  night: 0,
});

const W_TARGET: Record<Weather, { amp: number; fog: number; rain: number; dim: number }> = {
  calm: { amp: 0.45, fog: 0.0028, rain: 0, dim: 0 },
  favorable_wind: { amp: 1.0, fog: 0.0026, rain: 0, dim: 0 },
  headwind: { amp: 1.35, fog: 0.0032, rain: 0, dim: 0.1 },
  fog: { amp: 0.7, fog: 0.012, rain: 0, dim: 0.25 },
  storm: { amp: 2.4, fog: 0.008, rain: 1, dim: 0.55 },
};

const C = (h: string) => new THREE.Color(h);
const SKY = { night: C('#0a1830'), dawn: C('#f0a070'), day: C('#8fc8ee'), dusk: C('#e57a50') };
const SUN = { dawn: C('#ffb070'), day: C('#fff4dc'), dusk: C('#ff8a50'), night: C('#7fa4e0') };
const DEEP_DAY = C('#0b4566'), DEEP_NIGHT = C('#03101f');
const SHAL_DAY = C('#2a8aa3'), SHAL_NIGHT = C('#0a2a40');
const STORM = C('#56687a');
const FOGGY = C('#b9c6d0');
const _c = new THREE.Color();

/** 畫面一天循環的真實秒數（和遊戲日分開，避免快轉時閃爍）。 */
export const VISUAL_DAY_SECONDS = 150;

export function updateEnv(e: EnvState, dt: number, weather: Weather) {
  e.time += dt;
  e.tod = (e.tod + dt / VISUAL_DAY_SECONDS) % 1;
  const t = W_TARGET[weather];
  const k = Math.min(1, dt * 0.6);
  e.waveAmp += (t.amp - e.waveAmp) * k;
  e.fogDensity += (t.fog - e.fogDensity) * k;
  e.rain += (t.rain - e.rain) * k;

  // 太陽角度：tod 0.25 日出、0.5 正午、0.75 日落；夜晚縮短（0.82~0.18 才算夜）
  const ang = (e.tod - 0.25) * Math.PI * 2;
  const elev = Math.sin(ang);
  e.sunDir.set(Math.cos(ang) * 0.8, Math.max(0.08, elev), 0.35).normalize();
  const dayAmt = THREE.MathUtils.smoothstep(elev, -0.15, 0.25);
  const nightAmt = 1 - dayAmt;
  e.night = nightAmt;
  const twilight = Math.max(0, 1 - Math.abs(elev) / 0.3) * (e.tod < 0.5 ? 1 : 0);
  const twilightDusk = Math.max(0, 1 - Math.abs(elev) / 0.3) * (e.tod >= 0.5 ? 1 : 0);

  e.sky.copy(SKY.night).lerp(SKY.day, dayAmt);
  e.sky.lerp(SKY.dawn, twilight * 0.6).lerp(SKY.dusk, twilightDusk * 0.6);
  e.sunColor.copy(SUN.night).lerp(SUN.day, dayAmt).lerp(SUN.dawn, twilight * 0.7).lerp(SUN.dusk, twilightDusk * 0.7);
  e.deep.copy(DEEP_NIGHT).lerp(DEEP_DAY, dayAmt);
  e.shallow.copy(SHAL_NIGHT).lerp(SHAL_DAY, dayAmt);

  const dim = Math.max(e.rain * 0.55, t.dim * (1 - e.rain) + e.rain * 0.55);
  _c.copy(weather === 'fog' ? FOGGY : STORM).multiplyScalar(0.35 + 0.65 * dayAmt);
  e.sky.lerp(_c, dim);
  e.sunColor.lerp(_c, dim * 0.8);
  e.deep.lerp(_c.clone().multiplyScalar(0.35), dim * 0.4);
  e.fogColor.copy(e.sky);
  e.sunIntensity = (0.35 + 2.2 * dayAmt) * (1 - dim * 0.6);
  e.ambient.copy(e.sky).multiplyScalar(0.55 + 0.25 * dayAmt);
}

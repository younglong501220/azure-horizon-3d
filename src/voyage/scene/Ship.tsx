import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { waveHeight } from './waves';
import type { EnvState } from './env';
import type { VoyageSim } from '../voyageSim';

export const SHIP_URL = `${import.meta.env.BASE_URL}models/ship-large.glb`;

/** 各船種的大小（模型本身約 15 單位長）。 */
const SHIP_SCALE: Record<string, number> = {
  caravel: 0.42,
  carrack: 0.5,
  galleon: 0.56,
  frigate: 0.53,
  ship_of_the_line: 0.64,
};
// 模型船首朝向（-x）轉成遊戲的 -z
export const MODEL_YAW = -Math.PI / 2;

/** 各船種的帆布條紋顏色（原模型是海盜紅；我方商船換色） */
export const SAIL_STRIPE: Record<string, string> = {
  caravel: '#2e5f9e',
  carrack: '#2f7a5a',
  galleon: '#7a4a9e',
  frigate: '#1f3f74',
  ship_of_the_line: '#b8912e',
  pirate: '#1d1d22',
};

const texCache: Record<string, THREE.Texture> = {};
/** 調色盤貼圖（32×32，每格一個顏色）：第 (5,0) 格是帆布條紋色。 */
function tintedAtlas(src: THREE.Texture, stripe: string): THREE.Texture {
  if (texCache[stripe]) return texCache[stripe];
  const img = src.image as CanvasImageSource & { width: number; height: number };
  const cv = document.createElement('canvas');
  cv.width = img.width; cv.height = img.height;
  const g = cv.getContext('2d')!;
  g.drawImage(img, 0, 0);
  g.fillStyle = stripe;
  const cell = img.width / 32;
  g.fillRect(5 * cell, 0, cell, cell);
  const t = new THREE.CanvasTexture(cv);
  t.flipY = src.flipY;
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  return (texCache[stripe] = t);
}

export function ShipModel({ shipType, stripe }: { shipType: string; stripe?: string }) {
  const { scene } = useGLTF(SHIP_URL, false, true);
  const color = stripe ?? SAIL_STRIPE[shipType] ?? SAIL_STRIPE.caravel;
  const obj = useMemo(() => {
    const c = scene.clone(true);
    c.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.castShadow = true;
        const mat = (m.material as THREE.MeshStandardMaterial).clone();
        mat.roughness = 0.85;
        if (mat.map) mat.map = tintedAtlas(mat.map, color);
        m.material = mat;
      }
    });
    return c;
  }, [scene, color]);
  const s = SHIP_SCALE[shipType] ?? 0.36;
  return <primitive object={obj} scale={s} rotation={[0, MODEL_YAW, 0]} />;
}

const WAKE_N = 90;

export function PlayerShip({ sim, env, shipType, follow, fx: shipFx }: {
  sim: React.MutableRefObject<VoyageSim>;
  env: React.MutableRefObject<EnvState>;
  shipType: string;
  follow: React.MutableRefObject<THREE.Vector3>;
  fx?: React.MutableRefObject<{ roll: number; shake: number }>;
}) {
  const g = useRef<THREE.Group>(null);
  const wake = useMemo(() => {
    const geo = new THREE.CircleGeometry(1, 20);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    const im = new THREE.InstancedMesh(geo, mat, WAKE_N);
    im.frustumCulled = false;
    const black = new THREE.Color(0, 0, 0);
    for (let i = 0; i < WAKE_N; i++) { im.setColorAt(i, black); im.setMatrixAt(i, new THREE.Matrix4().makeScale(0.001, 0.001, 0.001)); }
    return im;
  }, []);
  const wakeData = useRef(Array.from({ length: WAKE_N }, () => ({ x: 0, z: 0, age: 99, side: 0 })));
  const wakeIdx = useRef(0);
  const wakeTimer = useRef(0);

  useEffect(() => () => { wake.geometry.dispose(); (wake.material as THREE.Material).dispose(); }, [wake]);

  const tmpM = useMemo(() => new THREE.Matrix4(), []);
  const tmpC = useMemo(() => new THREE.Color(), []);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const s = sim.current;
    const t = env.current.time;
    const amp = env.current.waveAmp;
    follow.current.set(s.x, 0, s.z);
    if (g.current) {
      const fx = Math.sin(s.heading), fz = -Math.cos(s.heading);
      const h = waveHeight(s.x, s.z, t, amp);
      const hf = waveHeight(s.x + fx * 2.5, s.z + fz * 2.5, t, amp);
      const hs = waveHeight(s.x + fz * 1.2, s.z - fx * 1.2, t, amp);
      g.current.position.set(s.x, h * 0.85, s.z);
      g.current.rotation.set(0, 0, 0);
      g.current.rotateY(-s.heading);
      g.current.rotateX(Math.atan2(hf - h, 2.5) * 0.9);
      g.current.rotateZ(Math.atan2(hs - h, 1.2) * 0.6 + s.rudder * -0.05 + (shipFx?.current.roll ?? 0));
      if (shipFx && shipFx.current.shake > 0) g.current.position.x += (Math.random() - 0.5) * 0.35 * shipFx.current.shake;
    }
    // 船尾浪花
    const spd = s.speed;
    wakeTimer.current -= dt;
    if (spd > 0.4 && wakeTimer.current <= 0) {
      wakeTimer.current = 0.08;
      for (const side of [-1, 1]) {
        const w = wakeData.current[wakeIdx.current];
        wakeIdx.current = (wakeIdx.current + 1) % WAKE_N;
        const fx = Math.sin(s.heading), fz = -Math.cos(s.heading);
        w.x = s.x - fx * 2.2 + fz * 0.5 * side;
        w.z = s.z - fz * 2.2 - fx * 0.5 * side;
        w.age = 0;
        w.side = side;
      }
    }
    wakeData.current.forEach((w, i) => {
      w.age += dt;
      const life = 1.9;
      if (w.age > life) { tmpM.makeScale(0.001, 0.001, 0.001); wake.setMatrixAt(i, tmpM); return; }
      const k = w.age / life;
      const sc = 0.4 + k * 1.7;
      tmpM.makeScale(sc, 1, sc).setPosition(w.x, waveHeight(w.x, w.z, t, amp) + 0.12, w.z);
      wake.setMatrixAt(i, tmpM);
      tmpC.setScalar((1 - k) * (1 - k) * 0.3);
      wake.setColorAt(i, tmpC);
    });
    wake.instanceMatrix.needsUpdate = true;
    if (wake.instanceColor) wake.instanceColor.needsUpdate = true;
  });

  return (
    <>
      <group ref={g}>
        <ShipModel shipType={shipType} />
      </group>
      <primitive object={wake} />
    </>
  );
}

useGLTF.preload(SHIP_URL, false, true);

/** 編隊位置：第 i 艘護航艦在旗艦後方的距離與左右偏移（V 字隊形） */
export const FORMATION: Array<{ back: number; side: number }> = [
  { back: 10, side: -7 },
  { back: 10, side: 7 },
  { back: 20, side: -12 },
  { back: 20, side: 12 },
];

/**
 * 艦隊其他船：沿著旗艦走過的航跡跟在後面（V 字隊形）。
 * 側邊位置如果是陸地，就慢慢收回航跡正後方，避免開上岸。
 */
export function FleetEscorts({ sim, env, types, isWater }: {
  sim: React.MutableRefObject<VoyageSim>;
  env: React.MutableRefObject<EnvState>;
  types: string[];
  isWater: (x: number, z: number) => boolean;
}) {
  const refs = useRef<Array<THREE.Group | null>>([]);
  // 航跡：每走 1 單位記一個點（最新的在最後）
  const trail = useRef<Array<{ x: number; z: number; h: number }>>([]);
  const lat = useRef(FORMATION.map((f) => f.side));
  const pos = useRef(FORMATION.map(() => ({ x: NaN, z: NaN, h: 0 })));

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const s = sim.current;
    const tr = trail.current;
    const last = tr[tr.length - 1];
    if (!last || Math.hypot(s.x - last.x, s.z - last.z) > 1) {
      tr.push({ x: s.x, z: s.z, h: s.heading });
      if (tr.length > 60) tr.shift();
    }
    const t = env.current.time, amp = env.current.waveAmp;
    types.forEach((_, i) => {
      const g = refs.current[i];
      const f = FORMATION[i];
      if (!g || !f) return;
      // 從旗艦往回沿航跡找距離 back 的點
      let need = f.back, px = s.x, pz = s.z, ph = s.heading;
      for (let k = tr.length - 1; k >= 0 && need > 0; k--) {
        const q = tr[k];
        const d = Math.hypot(px - q.x, pz - q.z);
        if (d >= need) { const u = need / d; px += (q.x - px) * u; pz += (q.z - pz) * u; need = 0; break; }
        need -= d; px = q.x; pz = q.z; ph = q.h;
      }
      if (need > 0) { px -= Math.sin(ph) * need; pz += Math.cos(ph) * need; }
      // 側邊偏移（右手方向 = (cos h, sin h)）
      const rx = Math.cos(ph), rz = Math.sin(ph);
      const ok = isWater(px + rx * f.side * 1.3, pz + rz * f.side * 1.3);
      lat.current[i] += ((ok ? f.side : 0) - lat.current[i]) * Math.min(1, dt * 0.8);
      const tx = px + rx * lat.current[i], tz = pz + rz * lat.current[i];
      const p = pos.current[i];
      if (Number.isNaN(p.x)) { p.x = tx; p.z = tz; p.h = ph; }
      const k = Math.min(1, dt * 3);
      p.x += (tx - p.x) * k; p.z += (tz - p.z) * k;
      let dh = ph - p.h; while (dh > Math.PI) dh -= Math.PI * 2; while (dh < -Math.PI) dh += Math.PI * 2;
      p.h += dh * k;
      const h = waveHeight(p.x, p.z, t, amp);
      g.position.set(p.x, h * 0.85, p.z);
      g.rotation.set(0, 0, 0);
      g.rotateY(-p.h);
      g.rotateZ(Math.sin(t * 0.8 + i * 1.7) * 0.04);
      g.rotateX(Math.sin(t * 0.6 + i) * 0.025);
    });
  });

  return (
    <>
      {types.slice(0, FORMATION.length).map((ty, i) => (
        <group key={i} ref={(el) => { refs.current[i] = el; }}>
          <ShipModel shipType={ty} />
        </group>
      ))}
    </>
  );
}

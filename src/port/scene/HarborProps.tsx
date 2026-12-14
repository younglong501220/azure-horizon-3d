// 碼頭道具（木桶、寶箱、魚桶、大砲、錨）、停泊的其他船、海鷗
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { GROUND_Y, PIER, mat, BOX } from './Town';
import { ShipModel, SAIL_STRIPE } from '../../voyage/scene/Ship';
import { waveHeight } from '../../voyage/scene/waves';
import type { EnvState } from '../../voyage/scene/env';

const B = import.meta.env.BASE_URL;
const PROP_URL = {
  barrel: `${B}models/barrel.glb`,
  chest: `${B}models/chest.glb`,
  fish: `${B}models/bucket-fish.glb`,
  cannon: `${B}models/cannon.glb`,
  anchor: `${B}models/anchor.glb`,
  boat: `${B}models/ship-small.glb`,
};
type PropKind = keyof typeof PROP_URL;

/** 依模型實際大小縮放到指定寬度 */
function Prop({ kind, pos, size, rot = 0 }: { kind: PropKind; pos: [number, number, number]; size: number; rot?: number }) {
  const { scene } = useGLTF(PROP_URL[kind], false, true);
  const obj = useMemo(() => {
    const o = scene.clone(true);
    const b = new THREE.Box3().setFromObject(o);
    const w = Math.max(b.max.x - b.min.x, b.max.z - b.min.z, 0.01);
    o.scale.setScalar(size / w);
    o.position.y = -b.min.y * (size / w);
    return o;
  }, [scene, size]);
  return (
    <group position={pos} rotation={[0, rot, 0]}>
      <primitive object={obj} />
    </group>
  );
}

export function DockProps() {
  const y = GROUND_Y;
  const crates = useMemo(() => {
    const list: Array<[number, number, number]> = [];
    for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) for (let k = 0; k < 2 - j; k++) list.push([-23 + i * 1.3, y + 0.6 + j * 1.2, -2.5 + k * 1.3]);
    return list;
  }, [y]);
  return (
    <group>
      {/* 交易所前的貨物 */}
      {crates.map((p, i) => <mesh key={i} geometry={BOX} material={mat(i % 2 ? '#a8763f' : '#9a6a3a')} position={p} scale={1.2} />)}
      <Prop kind="barrel" pos={[-19, y, -2]} size={1.1} />
      <Prop kind="barrel" pos={[-18, y, -3]} size={1.1} rot={1} />
      <Prop kind="barrel" pos={[-18.4, y + 1.1, -2.4]} size={1.1} />
      <Prop kind="chest" pos={[-7, y, -2.2]} size={1.5} rot={0.4} />
      <Prop kind="fish" pos={[PIER.x - 1.5, PIER.y + 0.2, 5]} size={1.1} />
      <Prop kind="fish" pos={[PIER.x - 1.4, PIER.y + 0.2, 6.6]} size={1.1} rot={1.2} />
      <Prop kind="barrel" pos={[PIER.x - 1.6, PIER.y + 0.2, 28]} size={1.1} />
      <Prop kind="barrel" pos={[PIER.x - 1.6, PIER.y + 0.2, 29.3]} size={1.1} rot={0.6} />
      <Prop kind="cannon" pos={[-40, y, -2]} size={2.2} rot={Math.PI / 2} />
      <Prop kind="cannon" pos={[-28, y, -2]} size={2.2} rot={Math.PI / 2} />
      <Prop kind="anchor" pos={[-10, y, -2.6]} size={1.8} rot={0.3} />
    </group>
  );
}

/** 港內其他船：一艘大船下錨、兩艘小艇 */
export function MooredShips({ env, showBig = true }: { env: React.MutableRefObject<EnvState>; showBig?: boolean }) {
  const big = useRef<THREE.Group>(null);
  const boats = useRef<Array<THREE.Group | null>>([]);
  const boatData = useMemo(() => [
    { x: -10, z: 12, r: 0.4 },
    { x: 32, z: 30, r: -1.1 },
  ], []);
  useFrame(() => {
    const t = env.current.time, a = env.current.waveAmp;
    if (big.current) {
      big.current.position.y = waveHeight(-38, 46, t, a) * 0.7;
      big.current.rotation.z = Math.sin(t * 0.7) * 0.03;
    }
    boats.current.forEach((g, i) => {
      if (!g) return;
      const d = boatData[i];
      g.position.y = waveHeight(d.x, d.z, t, a) * 0.9 + 0.1;
      g.rotation.x = Math.sin(t * 1.3 + i) * 0.05;
    });
  });
  return (
    <group>
      <group ref={big} position={[-38, 0, 46]} rotation={[0, 0.6, 0]} visible={showBig}>
        <group scale={0.82 / 0.56}>
          <ShipModel shipType="galleon" stripe={SAIL_STRIPE.galleon} />
        </group>
      </group>
      {boatData.map((d, i) => (
        <group key={i} ref={(el) => { boats.current[i] = el; }} position={[d.x, 0, d.z]} rotation={[0, d.r, 0]}>
          <Prop kind="boat" pos={[0, -0.6, 0]} size={4.5} />
        </group>
      ))}
    </group>
  );
}

/** 海鷗：在港口上空繞圈 */
export function Gulls() {
  const N = 7;
  const refs = useRef<Array<THREE.Group | null>>([]);
  const wings = useRef<Array<[THREE.Mesh | null, THREE.Mesh | null]>>([]);
  const data = useMemo(() => Array.from({ length: N }, (_, i) => ({ cx: -20 + i * 9, cz: 10 + (i % 3) * 8, r: 8 + (i % 4) * 4, h: 14 + (i % 3) * 4, sp: 0.25 + (i % 5) * 0.05, ph: i * 1.7 })), []);
  const wingGeo = useMemo(() => { const g = new THREE.PlaneGeometry(1.4, 0.4); g.translate(0.7, 0, 0); return g; }, []);
  const wingMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#f4f4f0', side: THREE.DoubleSide }), []);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    data.forEach((d, i) => {
      const g = refs.current[i];
      if (!g) return;
      const a = t * d.sp + d.ph;
      g.position.set(d.cx + Math.cos(a) * d.r, d.h + Math.sin(t * 0.7 + i) * 1.2, d.cz + Math.sin(a) * d.r);
      g.rotation.y = -a;
      const f = Math.sin(t * 7 + i) * 0.5;
      const [l, r] = wings.current[i] ?? [null, null];
      if (l) l.rotation.z = f;
      if (r) r.rotation.z = Math.PI - f;
    });
  });
  return (
    <group>
      {data.map((_, i) => (
        <group key={i} ref={(el) => { refs.current[i] = el; }}>
          <mesh geometry={wingGeo} material={wingMat} ref={(el) => { (wings.current[i] ??= [null, null])[0] = el; }} />
          <mesh geometry={wingGeo} material={wingMat} ref={(el) => { (wings.current[i] ??= [null, null])[1] = el; }} />
        </group>
      ))}
    </group>
  );
}

Object.values(PROP_URL).forEach((u) => useGLTF.preload(u, false, true));

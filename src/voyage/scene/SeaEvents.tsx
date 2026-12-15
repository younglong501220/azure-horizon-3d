// 海上隨機事件的 3D 動畫：暴風、海豚、漂流物、鯊魚、觸手海怪、海盜來襲。
// 事件期間航行時間暫停，鏡頭自動取景；可略過。
import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { clone as skeletonClone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { OrbitControls as OrbitImpl } from 'three-stdlib';
import { waveHeight } from './waves';
import { ShipModel, SAIL_STRIPE } from './Ship';
import type { EnvState } from './env';
import type { VoyageSim } from '../voyageSim';
import { TEST_MODE } from '../../utils/testMode';

export type SeaEventKind = 'storm' | 'dolphins' | 'flotsam' | 'sharks' | 'kraken' | 'pirate';

export const EVENT_INFO: Record<SeaEventKind, { title: string; dur: number; impact: number }> = {
  storm: { title: '⛈ 暴風巨浪', dur: 4.8, impact: 2.3 },
  dolphins: { title: '🐬 海豚伴游', dur: 5, impact: 2.2 },
  flotsam: { title: '📦 打撈漂流物', dur: 4.8, impact: 3.1 },
  sharks: { title: '🦈 鯊魚群', dur: 4.8, impact: 2 },
  kraken: { title: '🐙 觸手海怪', dur: 6.2, impact: 2.6 },
  pirate: { title: '🏴 海盜來襲', dur: 4.6, impact: 4.4 },
};

export interface ShipFx { roll: number; shake: number; flash: number }

const B = import.meta.env.BASE_URL;
const TENTACLE_URL = `${B}models/tentacle.glb`;
const SHARK_URL = `${B}models/shark.glb`;
const BARREL_URL = `${B}models/barrel.glb`;
const CHEST_URL = `${B}models/chest.glb`;

const smooth = (x: number) => { const c = Math.max(0, Math.min(1, x)); return c * c * (3 - 2 * c); };
const _v = new THREE.Vector3(), _w = new THREE.Vector3();

/** 把船身座標（右 = +x、前 = +z）換成世界座標 */
function local(sim: VoyageSim, right: number, fwd: number, out: THREE.Vector3) {
  const fx = Math.sin(sim.heading), fz = -Math.cos(sim.heading);
  return out.set(sim.x + fx * fwd - fz * right, 0, sim.z + fz * fwd + fx * right);
}

interface Props {
  ev: { id: number; kind: SeaEventKind };
  sim: React.MutableRefObject<VoyageSim>;
  env: React.MutableRefObject<EnvState>;
  fx: React.MutableRefObject<ShipFx>;
  skip: React.MutableRefObject<boolean>;
  onImpact: () => void;
  onEnd: () => void;
}

export function SeaEventFX({ ev, sim, env, fx, skip, onImpact, onEnd }: Props) {
  const { camera, controls } = useThree() as unknown as { camera: THREE.PerspectiveCamera; controls: OrbitImpl | null };
  const t = useRef(0);
  const impacted = useRef(false);
  const ended = useRef(false);
  const saved = useRef(new THREE.Vector3());
  const info = EVENT_INFO[ev.kind];

  useEffect(() => {
    saved.current.copy(camera.position).sub(new THREE.Vector3(sim.current.x, 0, sim.current.z));
    t.current = 0; impacted.current = false; ended.current = false;
    return () => {
      fx.current.roll = 0; fx.current.shake = 0; fx.current.flash = 0;
      if (controls) controls.enabled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ev.id]);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const w = window as unknown as Record<string, unknown>;
    if (TEST_MODE && typeof w.__evFreeze === 'number') t.current = w.__evFreeze as number;
    else t.current += dt;
    if (skip.current) { t.current = info.dur; skip.current = false; }
    const T = t.current;
    const s = sim.current;
    if (controls) controls.enabled = false;

    // 鏡頭取景：從原本位置拉到側面，結束時回去
    const ship = _w.set(s.x, 0, s.z);
    const camRight = ev.kind === 'pirate' ? -1 : 1;
    const frame = local(s, camRight * (ev.kind === 'kraken' ? 30 : 24), ev.kind === 'pirate' ? -26 : -12, new THREE.Vector3()).setY(ev.kind === 'kraken' ? 20 : 13);
    const inK = smooth(T / 0.9), outK = smooth((T - (info.dur - 0.8)) / 0.8);
    _v.copy(ship).add(saved.current).lerp(frame, inK * (1 - outK));
    camera.position.copy(_v);
    const look = ev.kind === 'pirate' ? local(s, 18, 40, new THREE.Vector3()).lerp(ship, 0.45) : ship.clone();
    camera.lookAt(look.setY(2));
    if (controls) controls.target.copy(ship);

    // 船身效果
    fx.current.roll = ev.kind === 'storm' ? 0.22 * Math.sin(T * 2.6) * smooth(T / 0.8) * (1 - outK)
      : ev.kind === 'kraken' ? 0.12 * Math.sin(T * 5) * smooth((T - 1.6) / 0.5) * (1 - smooth((T - 4.4) / 0.8)) : 0;
    fx.current.shake = ev.kind === 'kraken' && T > 2.4 && T < 3.2 ? 1 : 0;

    if (!impacted.current && T >= info.impact) { impacted.current = true; onImpact(); }
    if (!ended.current && T >= info.dur) {
      ended.current = true;
      camera.position.copy(ship).add(saved.current);
      if (controls) { controls.target.copy(ship); controls.enabled = true; controls.update(); }
      if (!impacted.current) { impacted.current = true; onImpact(); }
      onEnd();
    }
  });

  return (
    <group>
      {ev.kind === 'storm' && <StormFX sim={sim} env={env} t={t} fx={fx} />}
      {ev.kind === 'dolphins' && <Dolphins sim={sim} env={env} t={t} />}
      {ev.kind === 'flotsam' && <Flotsam sim={sim} env={env} t={t} />}
      {ev.kind === 'sharks' && <Sharks sim={sim} env={env} t={t} />}
      {ev.kind === 'kraken' && <Kraken sim={sim} env={env} t={t} />}
      {ev.kind === 'pirate' && <PirateApproach sim={sim} env={env} t={t} />}
    </group>
  );
}

type FxProps = { sim: React.MutableRefObject<VoyageSim>; env: React.MutableRefObject<EnvState>; t: React.MutableRefObject<number> };

/** 暴風：閃電（白光＋天空的雷）、船首巨浪水花 */
function StormFX({ sim, env, t, fx }: FxProps & { fx: React.MutableRefObject<ShipFx> }) {
  const light = useRef<THREE.PointLight>(null);
  const bolt = useRef<THREE.Mesh>(null);
  const spray = useMemo(() => Array.from({ length: 40 }, (_, i) => ({ a: (i / 40) * Math.PI - Math.PI / 2, v: 6 + Math.random() * 7, up: 7 + Math.random() * 6 })), []);
  const sprayRef = useRef<THREE.InstancedMesh>(null);
  const boltGeo = useMemo(() => {
    const pts: THREE.Vector3[] = [];
    let x = 0, z = 0;
    for (let i = 0; i <= 10; i++) { pts.push(new THREE.Vector3(x, 60 - i * 6, z)); x += (Math.random() - 0.5) * 6; z += (Math.random() - 0.5) * 4; }
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.35, 5, false);
  }, []);
  const m4 = useMemo(() => new THREE.Matrix4(), []);
  useFrame(() => {
    const T = t.current;
    const s = sim.current;
    const strikes = [0.8, 2.3, 3.5];
    let f = 0;
    for (const st of strikes) f = Math.max(f, T > st && T < st + 0.35 ? 1 - (T - st) / 0.35 : 0);
    fx.current.flash = f;
    if (light.current) { light.current.intensity = f * 900; local(s, -30, 40, light.current.position).setY(40); }
    if (bolt.current) { bolt.current.visible = f > 0.3; local(s, -38 + Math.floor(T) * 9, 55, bolt.current.position); }
    env.current.rain = Math.max(env.current.rain, 0.9);
    // 船首浪花（2.3 秒撞上）
    const k = T - 2.2;
    if (sprayRef.current) {
      spray.forEach((p, i) => {
        if (k < 0 || k > 1.4) { m4.makeScale(0.001, 0.001, 0.001); sprayRef.current!.setMatrixAt(i, m4); return; }
        const base = local(s, 0, 3.5, _v);
        const x = base.x + Math.sin(p.a + s.heading) * p.v * k, z = base.z - Math.cos(p.a + s.heading) * p.v * k;
        const y = waveHeight(base.x, base.z, env.current.time, env.current.waveAmp) + p.up * k - 9 * k * k;
        const sc = 0.5 + k * 0.8;
        m4.makeScale(sc, sc, sc).setPosition(x, Math.max(0, y), z);
        sprayRef.current!.setMatrixAt(i, m4);
      });
      sprayRef.current.instanceMatrix.needsUpdate = true;
    }
  });
  return (
    <group>
      <pointLight ref={light} color="#dfe8ff" distance={400} decay={1} intensity={0} />
      <mesh ref={bolt} geometry={boltGeo} visible={false}>
        <meshBasicMaterial color="#f4f8ff" toneMapped={false} />
      </mesh>
      <instancedMesh ref={sprayRef} args={[undefined, undefined, spray.length]} frustumCulled={false}>
        <icosahedronGeometry args={[0.5, 0]} />
        <meshStandardMaterial color="#e8f4ff" transparent opacity={0.85} />
      </instancedMesh>
    </group>
  );
}

/** 程式畫的海豚 */
function DolphinMesh() {
  return (
    <group>
      <mesh scale={[0.45, 0.42, 1.5]}><sphereGeometry args={[1, 12, 8]} /><meshStandardMaterial color="#6c8aa3" roughness={0.4} /></mesh>
      <mesh position={[0, -0.12, 0.2]} scale={[0.36, 0.25, 1.2]}><sphereGeometry args={[1, 10, 6]} /><meshStandardMaterial color="#dfe6ea" roughness={0.5} /></mesh>
      <mesh position={[0, 0.45, 0.1]} rotation={[-0.5, 0, 0]} scale={[0.08, 0.5, 0.35]}><coneGeometry args={[1, 1, 4]} /><meshStandardMaterial color="#5a7891" /></mesh>
      <mesh position={[0, 0, -1.55]} scale={[0.8, 0.06, 0.35]}><boxGeometry args={[1, 1, 1]} /><meshStandardMaterial color="#5a7891" /></mesh>
      <mesh position={[0, 0.02, 1.6]} scale={[0.16, 0.14, 0.4]}><sphereGeometry args={[1, 8, 6]} /><meshStandardMaterial color="#6c8aa3" /></mesh>
    </group>
  );
}

function Dolphins({ sim, env, t }: FxProps) {
  const pod = useMemo(() => Array.from({ length: 7 }, (_, i) => ({ side: i % 2 ? 1 : -1, off: 4 + (i % 3) * 1.8, fwd: -6 + i * 2.3, ph: i * 0.37 })), []);
  const refs = useRef<Array<THREE.Group | null>>([]);
  useFrame(() => {
    const T = t.current, s = sim.current;
    pod.forEach((d, i) => {
      const g = refs.current[i];
      if (!g) return;
      const cyc = ((T * 0.95 + d.ph) % 1.4) / 1.4; // 一次跳躍
      const jump = Math.sin(cyc * Math.PI);
      const base = local(s, d.side * d.off, d.fwd + T * 1.5, _v);
      const h = waveHeight(base.x, base.z, env.current.time, env.current.waveAmp);
      g.position.set(base.x, h - 0.6 + jump * 2.6 * smooth(T / 0.6) * (1 - smooth((T - 4.3) / 0.6)), base.z);
      g.rotation.set(0, -s.heading + Math.PI, 0);
      g.rotateX(-Math.cos(cyc * Math.PI) * 0.9);
      g.visible = T > 0.2;
    });
  });
  return <group>{pod.map((_, i) => <group key={i} ref={(el) => { refs.current[i] = el; }}><DolphinMesh /></group>)}</group>;
}

/** 漂流物：木桶與寶箱漂到船邊，被吊上甲板，冒出金幣光點 */
function Flotsam({ sim, env, t }: FxProps) {
  const barrel = useGLTF(BARREL_URL, false, true).scene;
  const chest = useGLTF(CHEST_URL, false, true).scene;
  const items = useMemo(() => {
    const mk = (src: THREE.Object3D, size: number) => {
      const o = src.clone(true);
      const b = new THREE.Box3().setFromObject(o);
      o.scale.setScalar(size / Math.max(0.01, b.max.x - b.min.x));
      return o;
    };
    return [
      { o: mk(barrel, 1.2), r: 3.2, f: 14 },
      { o: mk(chest, 1.6), r: 4.2, f: 17 },
      { o: mk(barrel, 1.2), r: 2.4, f: 19.5 },
    ];
  }, [barrel, chest]);
  const sparkles = useRef<THREE.Points>(null);
  const sparkGeo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(60 * 3), 3));
    return g;
  }, []);
  useFrame(() => {
    const T = t.current, s = sim.current;
    items.forEach((it, i) => {
      const drift = smooth(T / 2.6);
      const p = local(s, it.r * (1 - drift * 0.55) + 0.8, it.f * (1 - drift) + 1.5 * drift - i * 0.4, _v);
      const lift = smooth((T - 2.6 - i * 0.15) / 0.8);
      const h = waveHeight(p.x, p.z, env.current.time, env.current.waveAmp);
      it.o.position.set(p.x, h - 0.2 + lift * 3.2, p.z);
      it.o.rotation.set(Math.sin(env.current.time + i) * 0.2, i + T * 0.2, 0);
      it.o.visible = T < 3.7;
    });
    if (sparkles.current) {
      const a = sparkGeo.getAttribute('position') as THREE.BufferAttribute;
      const k = T - 3.1;
      sparkles.current.visible = k > 0 && k < 1.6;
      const c = local(s, 0.5, 0, _w);
      for (let i = 0; i < 60; i++) {
        const ang = i * 2.39996, r = 0.4 + (i % 7) * 0.25;
        a.setXYZ(i, c.x + Math.cos(ang) * r * (1 + k), 3 + k * (2 + (i % 5) * 0.6), c.z + Math.sin(ang) * r * (1 + k));
      }
      a.needsUpdate = true;
      (sparkles.current.material as THREE.PointsMaterial).opacity = 1 - smooth((k - 0.8) / 0.8);
    }
  });
  return (
    <group>
      {items.map((it, i) => <primitive key={i} object={it.o} />)}
      <points ref={sparkles} geometry={sparkGeo} frustumCulled={false}>
        <pointsMaterial color="#ffd54a" size={0.45} transparent depthWrite={false} />
      </points>
    </group>
  );
}

function useAnimated(url: string, clip: string, count: number, size: number) {
  const gltf = useGLTF(url, false, true);
  return useMemo(() => Array.from({ length: count }, (_, i) => {
    const o = skeletonClone(gltf.scene) as THREE.Object3D;
    o.traverse((c) => { const m = c as THREE.Mesh; if (m.isMesh) m.frustumCulled = false; });
    const b = new THREE.Box3().setFromObject(o);
    const s = size / Math.max(0.01, b.max.y - b.min.y, b.max.z - b.min.z);
    o.scale.setScalar(s);
    const mixer = new THREE.AnimationMixer(o);
    const c = gltf.animations.find((a) => a.name === clip) ?? gltf.animations[0];
    const act = mixer.clipAction(c);
    act.play();
    act.time = i * 0.37;
    return { o, mixer, minY: b.min.y * s };
  }), [gltf, clip, count, size]);
}

/** 鯊魚：在船邊繞圈，背鰭露出水面 */
function Sharks({ sim, env, t }: FxProps) {
  const sharks = useAnimated(SHARK_URL, 'Swim', 4, 3.4);
  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const T = t.current, s = sim.current;
    sharks.forEach((sh, i) => {
      const a = T * 0.9 + (i * Math.PI) / 2;
      const r = 8 + (i % 2) * 2.5;
      const x = s.x + Math.cos(a) * r, z = s.z + Math.sin(a) * r;
      const h = waveHeight(x, z, env.current.time, env.current.waveAmp);
      const rise = smooth(T / 0.8) * (1 - smooth((T - 4.0) / 0.7));
      sh.o.position.set(x, h - sh.minY - 2.2 + rise * 1.7, z);
      sh.o.rotation.set(0, -a, 0); // 沿圓周前進
      sh.mixer.update(dt);
    });
  });
  return <group>{sharks.map((sh, i) => <primitive key={i} object={sh.o} />)}</group>;
}

/** 觸手海怪：四根觸手從海裡冒出、拍打船身，被砲火擊退後沉回海裡 */
function Kraken({ sim, env, t }: FxProps) {
  const arms = useAnimated(TENTACLE_URL, 'Tentacle_Attack', 4, 9);
  const ring = useRef<THREE.Mesh>(null);
  const flashes = useRef<THREE.Mesh>(null);
  const spots = useMemo(() => [[-5, 3], [5.5, 1], [-4.5, -4], [5, -5]], []);
  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const T = t.current, s = sim.current;
    const up = smooth((T - 0.7) / 0.9) * (1 - smooth((T - 4.4) / 1.0));
    arms.forEach((a, i) => {
      const [r, f] = spots[i];
      const p = local(s, r, f, _v);
      a.o.position.set(p.x, -a.minY - 8.5 + up * 8.5 + waveHeight(p.x, p.z, env.current.time, env.current.waveAmp) - 1.2, p.z);
      a.o.rotation.y = Math.atan2(s.x - p.x, s.z - p.z);
      a.mixer.update(dt);
    });
    if (ring.current) {
      ring.current.position.set(s.x, 0.4, s.z);
      const k = smooth(T / 1.2) * (1 - smooth((T - 4.6) / 1));
      ring.current.scale.setScalar(6 + Math.sin(T * 6) * 0.4);
      (ring.current.material as THREE.MeshBasicMaterial).opacity = 0.55 * k;
    }
    // 3.4～4.4 秒：船上大砲反擊的火光
    if (flashes.current) {
      const k = T - 3.4;
      flashes.current.visible = k > 0 && k < 1 && Math.floor(k * 10) % 3 === 0;
      local(s, (Math.floor(k * 10) % 2 ? 1 : -1) * 2.4, 0, flashes.current.position).setY(2);
    }
  });
  return (
    <group>
      {arms.map((a, i) => <primitive key={i} object={a.o} />)}
      <mesh ref={ring} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.6, 1, 48]} />
        <meshBasicMaterial color="#1a3a4a" transparent opacity={0} depthWrite={false} />
      </mesh>
      <mesh ref={flashes} visible={false}>
        <sphereGeometry args={[1.2, 10, 8]} />
        <meshBasicMaterial color="#ffb347" toneMapped={false} />
      </mesh>
    </group>
  );
}

/** 海盜船從海平線逼近 */
function PirateApproach({ sim, env, t }: FxProps) {
  const g = useRef<THREE.Group>(null);
  useFrame(() => {
    const T = t.current, s = sim.current;
    const k = smooth(T / 4.2);
    const p = local(s, 40 - k * 12, 150 - k * 85, _v);
    if (g.current) {
      g.current.position.set(p.x, waveHeight(p.x, p.z, env.current.time, env.current.waveAmp) * 0.7, p.z);
      g.current.rotation.set(0, -s.heading + Math.PI + 0.35, Math.sin(env.current.time) * 0.03);
    }
  });
  return (
    <group ref={g}>
      <group scale={0.5 / 0.42}>
        <ShipModel shipType="frigate" stripe={SAIL_STRIPE.pirate} />
      </group>
    </group>
  );
}

[TENTACLE_URL, SHARK_URL, BARREL_URL, CHEST_URL].forEach((u) => useGLTF.preload(u, false, true));

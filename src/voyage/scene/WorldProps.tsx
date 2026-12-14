import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Line } from '@react-three/drei';
import * as THREE from 'three';
import { PORTS } from '../../data/gameData';
import { portAnchor } from '../../world/navigation';
import type { EnvState } from './env';
import type { VoyageSim } from '../voyageSim';

/** 每個港口：燈塔、幾棟房子、碼頭，以及名稱標籤。 */
export function PortBeacons({ destination, onPick }: { destination: string; onPick: (id: string) => void }) {
  const items = useMemo(() => Object.keys(PORTS).map((id) => ({ id, a: portAnchor(id) })), []);
  return (
    <group>
      {items.map(({ id, a }) => (
        <PortTown key={id} id={id} a={a} isDest={id === destination} onPick={onPick} />
      ))}
    </group>
  );
}

function PortTown({ id, a, isDest, onPick }: { id: string; a: ReturnType<typeof portAnchor>; isDest: boolean; onPick: (id: string) => void }) {
  const lamp = useRef<THREE.MeshStandardMaterial>(null);
  const ring = useRef<THREE.Mesh>(null);
  // 燈塔放在城鎮和錨地之間、靠岸的位置
  const tx = a.townX * 0.6 + a.x * 0.4, tz = a.townZ * 0.6 + a.z * 0.4;
  const houses = useMemo(() => {
    const r = (n: number) => { const x = Math.sin((n + id.length * 7.3) * 91.7) * 4375.5; return x - Math.floor(x); };
    return Array.from({ length: 9 }, (_, i) => ({
      x: a.townX + (r(i) - 0.5) * 9, z: a.townZ + (r(i + 20) - 0.5) * 9,
      w: 1.4 + r(i + 40) * 1.6, h: 1.4 + r(i + 60) * 2.2, roof: r(i + 80) > 0.5 ? '#b5553a' : '#8c4a32',
    }));
  }, [a, id]);
  const dockYaw = Math.atan2(a.x - a.townX, a.z - a.townZ);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    if (lamp.current) lamp.current.emissiveIntensity = 1.6 + Math.sin(t * 3) * 0.6;
    if (ring.current) {
      const s = 1 + ((t * 0.6) % 1) * 1.6;
      ring.current.scale.set(s, s, s);
      (ring.current.material as THREE.MeshBasicMaterial).opacity = 0.7 * (1 - ((t * 0.6) % 1));
    }
  });
  return (
    <group>
      {houses.map((h, i) => (
        <group key={i} position={[h.x, 1.4, h.z]}>
          <mesh position={[0, h.h / 2, 0]}>
            <boxGeometry args={[h.w, h.h, h.w * 0.9]} />
            <meshStandardMaterial color="#efe4cc" roughness={0.9} />
          </mesh>
          <mesh position={[0, h.h + 0.5, 0]} rotation={[0, Math.PI / 4, 0]}>
            <coneGeometry args={[h.w * 0.8, 1.1, 4]} />
            <meshStandardMaterial color={h.roof} roughness={0.9} flatShading />
          </mesh>
        </group>
      ))}
      {/* 碼頭棧橋 */}
      <mesh position={[(a.x + a.townX) / 2, 0.5, (a.z + a.townZ) / 2]} rotation={[0, dockYaw, 0]}>
        <boxGeometry args={[1.6, 0.3, Math.hypot(a.x - a.townX, a.z - a.townZ) * 0.8]} />
        <meshStandardMaterial color="#7a5232" roughness={1} />
      </mesh>
      {/* 燈塔 */}
      <group position={[tx, 0, tz]} onClick={(e) => { e.stopPropagation(); onPick(id); }}>
        <mesh position={[0, 4, 0]}>
          <cylinderGeometry args={[0.7, 1.1, 8, 10]} />
          <meshStandardMaterial color="#f4efe6" roughness={0.7} />
        </mesh>
        <mesh position={[0, 3, 0]}>
          <cylinderGeometry args={[0.95, 1.0, 1.1, 10]} />
          <meshStandardMaterial color="#b83a2e" />
        </mesh>
        <mesh position={[0, 8.6, 0]}>
          <sphereGeometry args={[0.8, 12, 10]} />
          <meshStandardMaterial ref={lamp} color="#ffe9a8" emissive="#ffc84a" emissiveIntensity={2} />
        </mesh>
        <PortLabel text={`${isDest ? '🎯' : '⚓'} ${PORTS[id].name}`} isDest={isDest} />
      </group>
      {isDest && (
        <mesh ref={ring} position={[a.x, 0.6, a.z]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[4.2, 5, 40]} />
          <meshBasicMaterial color="#ffd166" transparent opacity={0.6} depthWrite={false} />
        </mesh>
      )}
    </group>
  );
}

/** 港口名稱牌（畫在 3D 裡的看板，不用 HTML） */
function PortLabel({ text, isDest }: { text: string; isDest: boolean }) {
  const { tex, aspect } = useMemo(() => {
    const cv = document.createElement('canvas');
    const g = cv.getContext('2d')!;
    const font = 'bold 44px "Plus Jakarta Sans", "Noto Sans TC", sans-serif';
    g.font = font;
    const w = Math.ceil(g.measureText(text).width) + 56;
    cv.width = w; cv.height = 76;
    g.font = font;
    g.fillStyle = isDest ? '#f1c66b' : 'rgba(9,22,33,0.88)';
    g.strokeStyle = isDest ? '#fff3d0' : '#d6b26a';
    g.lineWidth = 4;
    g.beginPath();
    g.roundRect(3, 3, w - 6, 70, 34);
    g.fill(); g.stroke();
    g.fillStyle = isDest ? '#2a1a05' : '#fff3d0';
    g.textBaseline = 'middle';
    g.fillText(text, 28, 40);
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    return { tex: t, aspect: w / 76 };
  }, [text, isDest]);
  useEffect(() => () => tex.dispose(), [tex]);
  return (
    <sprite position={[0, 12.5, 0]} scale={[3.4 * aspect, 3.4, 1]} renderOrder={10}>
      <spriteMaterial map={tex} depthTest={false} transparent fog={false} />
    </sprite>
  );
}

/** 自動航線（金色虛線） */
export function RouteLine({ sim, version }: { sim: React.MutableRefObject<VoyageSim>; version: number }) {
  const pts = useMemo(() => {
    const r = sim.current.route;
    if (!r || sim.current.mode !== 'auto') return null;
    return r.points.map((p) => new THREE.Vector3(p.x, 0.9, p.z));
  }, [sim, version]);
  if (!pts || pts.length < 2) return null;
  return <Line points={pts} color="#ffd166" lineWidth={2} dashed dashSize={3} gapSize={2.5} transparent opacity={0.75} />;
}

/** 暴風雨的雨絲 */
export function Rain({ env }: { env: React.MutableRefObject<EnvState> }) {
  const N = 1400;
  const { geo, mat, base } = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const p = new Float32Array(N * 6);
    const base = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      base[i * 3] = (Math.random() - 0.5) * 120; base[i * 3 + 1] = Math.random() * 50; base[i * 3 + 2] = (Math.random() - 0.5) * 120;
    }
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    const m = new THREE.LineBasicMaterial({ color: '#cfe3f5', transparent: true, opacity: 0, depthWrite: false });
    return { geo: g, mat: m, base };
  }, []);
  const lines = useRef<THREE.LineSegments>(null);
  const { camera } = useThree();
  useEffect(() => () => { geo.dispose(); mat.dispose(); }, [geo, mat]);
  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const r = env.current.rain;
    mat.opacity = r * 0.55;
    if (!lines.current) return;
    lines.current.visible = r > 0.02;
    if (!lines.current.visible) return;
    lines.current.position.set(camera.position.x, 0, camera.position.z);
    const a = geo.getAttribute('position') as THREE.BufferAttribute;
    const arr = a.array as Float32Array;
    for (let i = 0; i < N; i++) {
      let y = base[i * 3 + 1] - dt * 48;
      if (y < 0) y += 50;
      base[i * 3 + 1] = y;
      const x = base[i * 3], z = base[i * 3 + 2];
      arr[i * 6] = x; arr[i * 6 + 1] = y; arr[i * 6 + 2] = z;
      arr[i * 6 + 3] = x + 0.5; arr[i * 6 + 4] = y + 2.2; arr[i * 6 + 5] = z + 0.2;
    }
    a.needsUpdate = true;
  });
  return <lineSegments ref={lines} geometry={geo} material={mat} frustumCulled={false} />;
}

/** 依環境狀態更新燈光、霧、背景色 */
export function Lighting({ env, follow }: { env: React.MutableRefObject<EnvState>; follow: React.MutableRefObject<THREE.Vector3> }) {
  const sun = useRef<THREE.DirectionalLight>(null);
  const amb = useRef<THREE.AmbientLight>(null);
  const { scene } = useThree();
  const fog = useMemo(() => new THREE.FogExp2('#a9d3ee', 0.003), []);
  const bg = useMemo(() => new THREE.Color(), []);
  useEffect(() => {
    scene.fog = fog;
    scene.background = bg;
    return () => { scene.fog = null; scene.background = null; };
  }, [scene, fog, bg]);
  useFrame(() => {
    const e = env.current;
    fog.color.copy(e.fogColor);
    fog.density = e.fogDensity;
    bg.copy(e.sky);
    if (sun.current) {
      sun.current.color.copy(e.sunColor);
      sun.current.intensity = e.sunIntensity;
      sun.current.position.set(follow.current.x + e.sunDir.x * 80, e.sunDir.y * 80, follow.current.z + e.sunDir.z * 80);
      sun.current.target.position.copy(follow.current);
      sun.current.target.updateMatrixWorld();
    }
    if (amb.current) {
      amb.current.color.copy(e.ambient);
      amb.current.intensity = 0.55;
    }
  });
  return (
    <>
      <ambientLight ref={amb} intensity={1} />
      <hemisphereLight args={['#dff4ff', '#1d4f7a', 0.3]} />
      <directionalLight ref={sun} intensity={2} />
    </>
  );
}

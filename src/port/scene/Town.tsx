// 港口城鎮：地面、碼頭、棧橋、設施建築、背景房屋、樹與地標（全部程式繪製）
import { useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { PortStyle, seeded, hashStr, TreeKind } from '../styles';
import { makeLabelTexture } from '../../three/label';

export const GROUND_Y = 1.2;
export const PIER = { x: 10, w: 5, len: 36, y: 1.0 };
export const SHIP_DOCK = { x: 18.6, z: 21 };

export type FacilityKind = 'market' | 'tavern' | 'shipyard' | 'guild' | 'harbor';
export const FACILITIES: Record<FacilityKind, { x: number; z: number; w: number; d: number; h: number; sign: string; door: [number, number] }> = {
  harbor: { x: -34, z: -11, w: 9, d: 8, h: 6.5, sign: '⚓ 港務所・出港', door: [-34, -6.2] },
  market: { x: -15, z: -15, w: 15, d: 10, h: 8, sign: '🏛 交易所', door: [-15, -9.2] },
  tavern: { x: 3, z: -14, w: 10, d: 8, h: 7, sign: '🍺 水手酒館', door: [3, -9.2] },
  guild: { x: 21, z: -16, w: 11, d: 10, h: 9.5, sign: '📜 總督府・公會', door: [21, -10.2] },
  shipyard: { x: 41, z: -5, w: 14, d: 15, h: 8, sign: '🔨 造船廠', door: [41, 2] },
};

// ---------- 共用幾何與材質 ----------
export const BOX = new THREE.BoxGeometry(1, 1, 1);
const HIP = (() => { const g = new THREE.ConeGeometry(1, 1, 4); g.rotateY(Math.PI / 4); g.translate(0, 0.5, 0); return g; })();
const CYL = new THREE.CylinderGeometry(1, 1, 1, 12);
const SPH = new THREE.SphereGeometry(1, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2);
const CONE = (() => { const g = new THREE.ConeGeometry(1, 1, 8); g.translate(0, 0.5, 0); return g; })();
const GABLE = (() => {
  const s = new THREE.Shape([new THREE.Vector2(-0.5, 0), new THREE.Vector2(0.5, 0), new THREE.Vector2(0, 1)]);
  const g = new THREE.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false });
  g.translate(0, 0, -0.5);
  return g;
})();
const matCache = new Map<string, THREE.MeshStandardMaterial>();
export const mat = (c: string, rough = 0.9) => {
  const k = `${c}|${rough}`;
  let m = matCache.get(k);
  if (!m) { m = new THREE.MeshStandardMaterial({ color: c, roughness: rough, flatShading: true }); matCache.set(k, m); }
  return m;
};

function Roof({ style, w, d, h, color }: { style: PortStyle; w: number; d: number; h: number; color: string }) {
  const r = style.roof;
  if (r === 'flat') {
    return (
      <>
        <mesh geometry={BOX} material={mat(color)} position={[0, 0.25, 0]} scale={[w + 0.3, 0.5, d + 0.3]} />
        {style.domes && w > 8 && <mesh geometry={SPH} material={mat('#f1e6cc')} position={[0, 0.5, 0]} scale={[w * 0.28, w * 0.3, w * 0.28]} />}
      </>
    );
  }
  if (r === 'gable') return <mesh geometry={GABLE} material={mat(color)} scale={[w * 1.08, h * 0.55, d * 1.06]} />;
  if (r === 'thatch') return <mesh geometry={HIP} material={mat(color, 1)} scale={[(w * 1.3) / 1.414, h * 0.8, (d * 1.3) / 1.414]} />;
  if (r === 'pagoda') {
    return (
      <>
        <mesh geometry={HIP} material={mat(color)} scale={[(w * 1.45) / 1.414, h * 0.32, (d * 1.45) / 1.414]} />
        <mesh geometry={BOX} material={mat('#efe7d6')} position={[0, h * 0.28, 0]} scale={[w * 0.45, h * 0.18, d * 0.45]} />
        <mesh geometry={HIP} material={mat(color)} position={[0, h * 0.36, 0]} scale={[(w * 0.7) / 1.414, h * 0.25, (d * 0.7) / 1.414]} />
      </>
    );
  }
  return <mesh geometry={HIP} material={mat(color)} scale={[(w * 1.12) / 1.414, h * 0.42, (d * 1.12) / 1.414]} />;
}

/** 一棟房子：牆、門窗、屋頂（依風格）。front 朝 +z。 */
export function House({ x, z, w, d, h, style, wall, roof, rotY = 0 }: {
  x: number; z: number; w: number; d: number; h: number; style: PortStyle; wall: string; roof: string; rotY?: number;
}) {
  const base = style.stilts ? 1.6 : 0;
  const cols = Math.max(1, Math.floor(w / 3));
  const rows = Math.max(1, Math.floor(h / 3.2));
  return (
    <group position={[x, GROUND_Y, z]} rotation={[0, rotY, 0]}>
      {style.stilts && [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz], i) => (
        <mesh key={i} geometry={BOX} material={mat('#5a3e28')} position={[sx * (w / 2 - 0.3), base / 2, sz * (d / 2 - 0.3)]} scale={[0.35, base, 0.35]} />
      ))}
      <mesh geometry={BOX} material={mat(wall)} position={[0, base + h / 2, 0]} scale={[w, h, d]} castShadow />
      {/* 門 */}
      <mesh geometry={BOX} material={mat('#4a2f1d')} position={[0, base + 1.1, d / 2 + 0.03]} scale={[1.3, 2.2, 0.1]} />
      {/* 窗 */}
      {Array.from({ length: rows }).flatMap((_, ri) =>
        Array.from({ length: cols }).map((__, ci) => {
          const wx = -w / 2 + (w / cols) * (ci + 0.5);
          const wy = base + 2.6 + ri * 3.1;
          if (wy > base + h - 0.8 || (ri === 0 && Math.abs(wx) < 1.2)) return null;
          return <mesh key={`${ri}-${ci}`} geometry={BOX} material={mat(style.trim, 0.6)} position={[wx, wy, d / 2 + 0.03]} scale={[0.9, 1.2, 0.1]} />;
        }),
      )}
      <group position={[0, base + h, 0]}>
        <Roof style={style} w={w} d={d} h={h} color={roof} />
      </group>
    </group>
  );
}

/** 設施名稱牌 */
export function Sign({ text, y, variant = 'sign' as const, scale = 3 }: { text: string; y: number; variant?: 'sign' | 'gold' | 'dark'; scale?: number }) {
  const { tex, aspect } = useMemo(() => makeLabelTexture(text, variant), [text, variant]);
  return (
    <sprite position={[0, y, 0]} scale={[scale * aspect, scale, 1]} renderOrder={10}>
      <spriteMaterial map={tex} depthTest={false} transparent fog={false} />
    </sprite>
  );
}

/** 可點的設施（滑過會亮起、上下浮動招牌） */
export function Facility({ kind, style, onPick, active }: { kind: FacilityKind; style: PortStyle; onPick: (k: FacilityKind) => void; active: boolean }) {
  const f = FACILITIES[kind];
  const [hover, setHover] = useState(false);
  const sign = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (sign.current) sign.current.position.y = Math.sin(clock.elapsedTime * 2 + f.x) * 0.25 + (hover || active ? 0.5 : 0);
  });
  const wall = kind === 'guild' ? style.walls[2 % style.walls.length] : style.walls[0];
  const roof = style.roofColors[0];
  const hit = (
    <mesh
      geometry={BOX}
      position={[f.x, GROUND_Y + f.h / 2, f.z]}
      scale={[f.w + 2, f.h + 6, f.d + 3]}
      onClick={(e) => { e.stopPropagation(); onPick(kind); }}
      onPointerOver={(e) => { e.stopPropagation(); setHover(true); document.body.style.cursor = 'pointer'; }}
      onPointerOut={() => { setHover(false); document.body.style.cursor = ''; }}
    >
      <meshBasicMaterial transparent opacity={0} depthWrite={false} />
    </mesh>
  );
  return (
    <group>
      {kind === 'shipyard' ? (
        <Shipyard style={style} />
      ) : (
        <House x={f.x} z={f.z} w={f.w} d={f.d} h={f.h} style={style} wall={wall} roof={roof} />
      )}
      {kind === 'market' && <MarketArcade style={style} />}
      {kind === 'guild' && <GuildTower style={style} />}
      {kind === 'tavern' && <TavernDeco />}
      {kind === 'harbor' && <HarborDeco />}
      <group position={[f.x, GROUND_Y + f.h + (style.roof === 'thatch' ? 7 : 5.5) + (kind === 'guild' ? 5 : 0), f.z]}>
        <group ref={sign}>
          <Sign text={f.sign} y={0} variant={hover || active ? 'gold' : 'sign'} scale={hover || active ? 3.5 : 3} />
        </group>
      </group>
      {(hover || active) && (
        <mesh position={[f.door[0], GROUND_Y + 0.08, f.door[1] + 1]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[1.6, 2.2, 32]} />
          <meshBasicMaterial color="#ffd98a" transparent opacity={0.8} />
        </mesh>
      )}
      {hit}
    </group>
  );
}

function MarketArcade({ style }: { style: PortStyle }) {
  const f = FACILITIES.market;
  return (
    <group position={[f.x, GROUND_Y, f.z + f.d / 2 + 1.6]}>
      {[-6, -3, 0, 3, 6].map((x) => (
        <mesh key={x} geometry={CYL} material={mat('#efe6d2')} position={[x, 2, 0]} scale={[0.35, 4, 0.35]} />
      ))}
      <mesh geometry={BOX} material={mat(style.roofColors[0])} position={[0, 4.2, -0.4]} scale={[14, 0.5, 3.6]} />
      {/* 攤位與布篷 */}
      {[-9.5, 9.5].map((x, i) => (
        <group key={x} position={[x, 0, 1.5]}>
          <mesh geometry={BOX} material={mat('#8a5a32')} position={[0, 0.6, 0]} scale={[3, 1.2, 1.6]} />
          <mesh geometry={BOX} material={mat(i ? '#c0392b' : '#2e6f9e')} position={[0, 2.6, 0]} rotation={[0.25, 0, 0]} scale={[3.4, 0.12, 2]} />
          {[-1, 1].map((sx) => <mesh key={sx} geometry={BOX} material={mat('#5a3e28')} position={[sx * 1.5, 1.4, -0.7]} scale={[0.15, 2.8, 0.15]} />)}
          <mesh geometry={BOX} material={mat(i ? '#e0b040' : '#7aa83a')} position={[0, 1.35, 0]} scale={[2.4, 0.3, 1.1]} />
        </group>
      ))}
    </group>
  );
}

function GuildTower({ style }: { style: PortStyle }) {
  const f = FACILITIES.guild;
  const flag = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => { if (flag.current) flag.current.rotation.y = Math.sin(clock.elapsedTime * 3) * 0.25; });
  return (
    <group position={[f.x + f.w / 2 - 1.5, GROUND_Y, f.z]}>
      <mesh geometry={BOX} material={mat(style.walls[1 % style.walls.length])} position={[0, 7.5, 0]} scale={[3.6, 15, 3.6]} />
      <mesh geometry={HIP} material={mat(style.roofColors[0])} position={[0, 15, 0]} scale={[2.9, 3.5, 2.9]} />
      <mesh geometry={CYL} material={mat('#3a2a1a')} position={[0, 20, 0]} scale={[0.08, 4, 0.08]} />
      <mesh ref={flag} position={[0, 21.2, 0]}>
        <boxGeometry args={[0.05, 1.3, 2.2]} />
        <meshStandardMaterial color="#c9a227" side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}

function TavernDeco() {
  const f = FACILITIES.tavern;
  const sign = useRef<THREE.Group>(null);
  useFrame(({ clock }) => { if (sign.current) sign.current.rotation.x = Math.sin(clock.elapsedTime * 1.7) * 0.12; });
  return (
    <group position={[f.x, GROUND_Y, f.z + f.d / 2]}>
      <mesh geometry={BOX} material={mat('#3a2a1a')} position={[2.6, 4.2, 0.8]} scale={[0.12, 0.12, 1.6]} />
      <group ref={sign} position={[2.6, 4.2, 1.5]}>
        <mesh geometry={BOX} material={mat('#7a4a22')} position={[0, -0.8, 0]} scale={[0.12, 1.3, 1.1]} />
      </group>
      {[[-3.5, 1.2], [-2.6, 1.6], [3.8, 1.4]].map(([x, z], i) => (
        <mesh key={i} geometry={CYL} material={mat('#8a5a32')} position={[x, 0.55, z]} scale={[0.5, 1.1, 0.5]} />
      ))}
      <mesh geometry={BOX} material={mat('#6a4a2a')} position={[-0.5, 0.75, 2.4]} scale={[2.4, 0.15, 1.2]} />
    </group>
  );
}

function HarborDeco() {
  const f = FACILITIES.harbor;
  const bell = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => { if (bell.current) bell.current.rotation.z = Math.sin(clock.elapsedTime * 2.2) * 0.15; });
  return (
    <group position={[f.x + 6.2, GROUND_Y, f.z + 2]}>
      <mesh geometry={CYL} material={mat('#3a2a1a')} position={[0, 6, 0]} scale={[0.12, 12, 0.12]} />
      <mesh geometry={BOX} material={mat('#3a2a1a')} position={[0, 10.5, 0]} scale={[3.5, 0.12, 0.12]} />
      <mesh ref={bell} geometry={CONE} material={mat('#c9a227', 0.4)} position={[-1.3, 9.4, 0]} scale={[0.5, 0.9, 0.5]} />
    </group>
  );
}

/** 造船廠：棚架、船台、還沒完成的船骨 */
function Shipyard({ style }: { style: PortStyle }) {
  const f = FACILITIES.shipyard;
  const ribs = useMemo(() => Array.from({ length: 7 }, (_, i) => i), []);
  return (
    <group position={[f.x, GROUND_Y, f.z]}>
      {[[-1, -1], [1, -1], [-1, 1], [1, 1], [-1, 0], [1, 0]].map(([sx, sz], i) => (
        <mesh key={i} geometry={BOX} material={mat('#5a3e28')} position={[sx * (f.w / 2), f.h / 2, sz * (f.d / 2)]} scale={[0.5, f.h, 0.5]} />
      ))}
      <group position={[0, f.h, 0]} rotation={[0, Math.PI / 2, 0]}>
        <mesh geometry={GABLE} material={mat(style.roofColors[0])} scale={[f.w * 1.12, 3.2, f.d * 1.05]} />
      </group>
      {/* 船台斜坡 */}
      <mesh geometry={BOX} material={mat('#7a5a3a')} position={[0, -0.2, 4]} rotation={[-0.06, 0, 0]} scale={[5, 0.4, f.d + 10]} />
      {/* 龍骨與肋材 */}
      <mesh geometry={BOX} material={mat('#9a6a3a')} position={[0, 0.6, 0]} scale={[0.5, 0.5, 11]} />
      {ribs.map((i) => (
        <mesh key={i} position={[0, 2.6, -4.5 + i * 1.5]} rotation={[0, 0, Math.PI]}>
          <torusGeometry args={[2.3 - Math.abs(i - 3) * 0.25, 0.16, 6, 12, Math.PI]} />
          <meshStandardMaterial color="#a8763f" flatShading />
        </mesh>
      ))}
      {/* 木材堆 */}
      {[0, 1, 2].map((i) => (
        <mesh key={i} geometry={BOX} material={mat('#b0844f')} position={[-5, 0.3 + i * 0.5, -5 + i * 0.15]} scale={[1.5, 0.45, 6]} />
      ))}
    </group>
  );
}

/** 地面、街道、碼頭石牆、棧橋 */
export function Ground({ style }: { style: PortStyle }) {
  return (
    <group>
      <mesh geometry={BOX} material={mat(style.ground, 1)} position={[0, GROUND_Y / 2 - 1.5, -60]} scale={[220, GROUND_Y + 3, 120]} receiveShadow />
      <mesh geometry={BOX} material={mat(style.quay, 1)} position={[0, GROUND_Y + 0.02, -5.5]} scale={[200, 0.06, 9]} />
      <mesh geometry={BOX} material={mat(style.quay, 1)} position={[0, GROUND_Y / 2 - 1.2, 0.3]} scale={[220, GROUND_Y + 2.4, 0.8]} />
      {/* 繫船柱 */}
      {[-40, -26, -12, 24, 30].map((x) => (
        <mesh key={x} geometry={CYL} material={mat('#3a3a3a', 0.5)} position={[x, GROUND_Y + 0.4, 0.2]} scale={[0.3, 0.8, 0.3]} />
      ))}
      {/* 棧橋 */}
      <mesh geometry={BOX} material={mat('#7a5232', 1)} position={[PIER.x, PIER.y, PIER.len / 2]} scale={[PIER.w, 0.4, PIER.len]} />
      {Array.from({ length: 10 }).flatMap((_, i) => [-1, 1].map((s) => (
        <mesh key={`${i}${s}`} geometry={CYL} material={mat('#5a3e28')} position={[PIER.x + s * (PIER.w / 2 - 0.2), PIER.y - 2, 2 + i * 3.7]} scale={[0.25, 4.5, 0.25]} />
      )))}
      {[8, 16, 24, 32].map((z) => (
        <mesh key={z} geometry={CYL} material={mat('#3a3a3a', 0.5)} position={[PIER.x + PIER.w / 2 - 0.4, PIER.y + 0.5, z]} scale={[0.25, 0.7, 0.25]} />
      ))}
    </group>
  );
}

const PALMS = [`${import.meta.env.BASE_URL}models/palm-1.glb`, `${import.meta.env.BASE_URL}models/palm-2.glb`];

function Palm({ x, z, s, v }: { x: number; z: number; s: number; v: number }) {
  const { scene } = useGLTF(PALMS[v], false, true);
  const obj = useMemo(() => scene.clone(true), [scene]);
  return <primitive object={obj} position={[x, GROUND_Y, z]} scale={s * 2.2} rotation={[0, x * 0.37, 0]} />;
}

function Tree({ kind, x, z, s }: { kind: TreeKind; x: number; z: number; s: number }) {
  if (kind === 'palm') return <Palm x={x} z={z} s={s} v={Math.abs(Math.round(x + z)) % 2} />;
  const trunk = <mesh geometry={CYL} material={mat('#5a3e28')} position={[0, 1, 0]} scale={[0.25, 2, 0.25]} />;
  return (
    <group position={[x, GROUND_Y, z]} scale={s}>
      {trunk}
      {kind === 'cypress' && <mesh geometry={CONE} material={mat('#2f5a34')} position={[0, 1.2, 0]} scale={[1, 7, 1]} />}
      {kind === 'pine' && [0, 1, 2].map((i) => <mesh key={i} geometry={CONE} material={mat(i % 2 ? '#2f5a3a' : '#3a6b3f')} position={[0, 2 + i * 1.5, 0]} scale={[2.4 - i * 0.6, 2.6, 2.4 - i * 0.6]} />)}
      {kind === 'oak' && <mesh geometry={SPH} material={mat('#4f7a3a')} position={[0, 2.4, 0]} scale={[2.4, 3, 2.4]} />}
    </group>
  );
}

/** 背景房屋、樹、山丘 */
export function Backdrop({ style, portId }: { style: PortStyle; portId: string }) {
  const items = useMemo(() => {
    const r = seeded(hashStr(portId));
    const houses: Array<{ x: number; z: number; w: number; d: number; h: number; wall: string; roof: string; rot: number }> = [];
    const blocked = (x: number, z: number, w: number) =>
      Object.values(FACILITIES).some((f) => Math.abs(x - f.x) < (f.w + w) / 2 + 2 && Math.abs(z - f.z) < f.d / 2 + 6) || (Math.abs(x) < 10 && z > -42 && z < -28);
    for (let row = 0; row < 5; row++) {
      const z = -26 - row * 11 + (r() - 0.5) * 2;
      for (let x = -78; x < 78; x += 7 + r() * 5) {
        const w = 5 + r() * 4, d = 5 + r() * 3, h = (style.roof === 'thatch' ? 3.5 : 4.5) + r() * (style.roof === 'flat' ? 5 : 4) + row * 0.6;
        if (blocked(x, z, w)) continue;
        houses.push({ x, z, w, d, h, wall: style.walls[Math.floor(r() * style.walls.length)], roof: style.roofColors[Math.floor(r() * style.roofColors.length)], rot: (r() - 0.5) * 0.15 });
      }
    }
    const trees: Array<{ kind: TreeKind; x: number; z: number; s: number }> = [];
    for (let i = 0; i < 26; i++) {
      const x = (r() - 0.5) * 160, z = -8 - r() * 75;
      if (blocked(x, z, 2) || houses.some((h) => Math.abs(h.x - x) < h.w / 2 + 1.5 && Math.abs(h.z - z) < h.d / 2 + 1.5)) continue;
      trees.push({ kind: style.trees[Math.floor(r() * style.trees.length)], x, z, s: 0.8 + r() * 0.6 });
    }
    // 碼頭邊幾棵
    for (const x of [-48, -24, 30, 54]) trees.push({ kind: style.trees[0], x, z: -3.2, s: 0.9 });
    const hills = Array.from({ length: 9 }, (_, i) => ({ x: -110 + i * 28 + (r() - 0.5) * 10, z: -112 - r() * 20, s: 22 + r() * 18, h: 16 + r() * 22 }));
    return { houses, trees, hills };
  }, [portId, style]);
  return (
    <group>
      {items.houses.map((h, i) => <House key={i} x={h.x} z={h.z} w={h.w} d={h.d} h={h.h} style={style} wall={h.wall} roof={h.roof} rotY={h.rot} />)}
      {items.trees.map((t, i) => <Tree key={i} {...t} />)}
      {items.hills.map((h, i) => (
        <mesh key={i} geometry={SPH} material={mat(style.hill, 1)} position={[h.x, -2, h.z]} scale={[h.s * 1.3, h.h, h.s * 0.8]} />
      ))}
      <Landmark style={style} />
    </group>
  );
}

/** 每種風格的地標建築（放在城鎮中央後方） */
function Landmark({ style }: { style: PortStyle }) {
  const z = -35, y = GROUND_Y;
  switch (style.landmark) {
    case 'tower':
      return (
        <group position={[0, y, z]}>
          <mesh geometry={BOX} material={mat('#efe6d2')} position={[0, 8, 0]} scale={[7, 16, 7]} />
          {[-1, 1].flatMap((sx) => [-1, 1].map((sz) => <mesh key={`${sx}${sz}`} geometry={CYL} material={mat('#efe6d2')} position={[sx * 3.5, 17, sz * 3.5]} scale={[0.8, 3, 0.8]} />))}
          <mesh geometry={BOX} material={mat('#e6dcc4')} position={[0, 18, 0]} scale={[4, 4, 4]} />
          <mesh geometry={SPH} material={mat('#c9a227', 0.5)} position={[0, 20, 0]} scale={[1.6, 1.6, 1.6]} />
        </group>
      );
    case 'church':
      return (
        <group position={[0, y, z]}>
          <mesh geometry={BOX} material={mat('#8a8478')} position={[0, 5, -3]} scale={[8, 10, 14]} />
          <mesh geometry={GABLE} material={mat('#3d3a3a')} position={[0, 10, -3]} rotation={[0, Math.PI / 2, 0]} scale={[14.5, 4.5, 8.6]} />
          <mesh geometry={BOX} material={mat('#8a8478')} position={[0, 9, 5]} scale={[5, 18, 5]} />
          <mesh geometry={HIP} material={mat('#3a4a4a')} position={[0, 18, 5]} scale={[3.8, 12, 3.8]} />
        </group>
      );
    case 'campanile':
      return (
        <group position={[0, y, z]}>
          <mesh geometry={BOX} material={mat('#c9876a')} position={[0, 11, 0]} scale={[4.5, 22, 4.5]} />
          <mesh geometry={BOX} material={mat('#efe6d2')} position={[0, 20, 0]} scale={[4.8, 2.5, 4.8]} />
          <mesh geometry={HIP} material={mat('#b5553a')} position={[0, 22, 0]} scale={[3.6, 4, 3.6]} />
          <mesh geometry={BOX} material={mat('#efe6d2')} position={[8, 5, -2]} scale={[10, 10, 12]} />
          <mesh geometry={SPH} material={mat('#c97a4a')} position={[8, 10, -2]} scale={[4.2, 4.2, 4.2]} />
        </group>
      );
    case 'minaret':
      return (
        <group position={[0, y, z]}>
          <mesh geometry={BOX} material={mat('#e8d6ac')} position={[0, 4, 0]} scale={[14, 8, 12]} />
          <mesh geometry={SPH} material={mat('#f1e6cc')} position={[0, 8, 0]} scale={[5.5, 5.5, 5.5]} />
          <mesh geometry={CYL} material={mat('#e8d6ac')} position={[9, 11, 3]} scale={[1.2, 22, 1.2]} />
          <mesh geometry={CYL} material={mat('#d8bf8c')} position={[9, 17, 3]} scale={[1.7, 0.6, 1.7]} />
          <mesh geometry={CONE} material={mat('#2f6f8a')} position={[9, 22, 3]} scale={[1.3, 3, 1.3]} />
        </group>
      );
    case 'temple':
      return (
        <group position={[0, y, z]}>
          {[0, 1, 2, 3, 4].map((i) => <mesh key={i} geometry={BOX} material={mat(i % 2 ? '#c97a3a' : '#d99a5a')} position={[0, 1.6 + i * 3, 0]} scale={[12 - i * 2.2, 3.2, 8 - i * 1.3]} />)}
          <mesh geometry={CYL} material={mat('#c9a227', 0.4)} position={[0, 17, 0]} scale={[0.6, 2, 0.6]} />
        </group>
      );
    case 'stilts':
      return (
        <group position={[0, y, z]}>
          <House x={0} z={0} w={14} d={9} h={5} style={{ ...style, roof: 'thatch' }} wall="#7a4e32" roof="#a3803f" />
        </group>
      );
    case 'pagoda':
      return (
        <group>
          <group position={[0, y, z]}>
            {[0, 1, 2, 3, 4].map((i) => (
              <group key={i} position={[0, i * 3.4, 0]}>
                <mesh geometry={BOX} material={mat('#8a3a2a')} position={[0, 1.4, 0]} scale={[6 - i * 0.8, 2.8, 6 - i * 0.8]} />
                <mesh geometry={HIP} material={mat('#3b3f47')} position={[0, 2.8, 0]} scale={[(7.8 - i * 0.9) / 1.414 * 1.414 / 1.4, 1, (7.8 - i * 0.9) / 1.4]} />
              </group>
            ))}
            <mesh geometry={CYL} material={mat('#c9a227', 0.4)} position={[0, 19, 0]} scale={[0.2, 4, 0.2]} />
          </group>
          {/* 鳥居 */}
          <group position={[-24, y, -4]}>
            {[-2.2, 2.2].map((x) => <mesh key={x} geometry={CYL} material={mat('#c0392b')} position={[x, 3, 0]} scale={[0.35, 6, 0.35]} />)}
            <mesh geometry={BOX} material={mat('#2a2a2a')} position={[0, 6.2, 0]} scale={[6.4, 0.5, 0.7]} />
            <mesh geometry={BOX} material={mat('#c0392b')} position={[0, 5.2, 0]} scale={[5.2, 0.35, 0.4]} />
          </group>
        </group>
      );
    default:
      return null;
  }
}

PALMS.forEach((u) => useGLTF.preload(u, false, true));

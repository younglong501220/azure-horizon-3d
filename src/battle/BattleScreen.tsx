// 即時 3D 海戰：可暫停下指令（齊射／接舷／搶風／撤退）
import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import type { OrbitControls as OrbitImpl } from 'three-stdlib';
import { PlayerState, CombatState } from '../types/game';
import { OFFICERS } from '../data/gameData';
import { shipMaxHp, shipCannons, shipDef, crewShares, officersOnShip, hasRole } from '../fleet/fleet';
import { makeEnv, updateEnv } from '../voyage/scene/env';
import { Ocean } from '../voyage/scene/Ocean';
import { Lighting, Rain } from '../voyage/scene/WorldProps';
import { ShipModel, SAIL_STRIPE } from '../voyage/scene/Ship';
import { waveHeight } from '../voyage/scene/waves';
import type { Weather } from '../voyage/voyageSim';
import { makeLabelTexture } from '../three/label';
import { sound } from '../utils/audio';
import { BattleSim, BShip, Order, BattleResult, WIND, PlayerShipInit } from './battleSim';
import { SystemBar } from '../ui/SystemBar';
import { modalOpen } from '../ui/hooks';
import { useCanvasQuality } from '../ui/canvasQuality';
import { CanvasBoundary } from '../ui/CanvasBoundary';
import '../voyage/voyage.css';
import './battle.css';
import { TEST_MODE } from '../utils/testMode';

export interface BattleEnd extends BattleResult { loot: number; fame: number }

/** 依船長（分艦）或幕僚（旗艦）決定每艘船的海戰加成 */
function shipBonus(roles: string[], isFlag: boolean) {
  const has = (r: string) => roles.includes(r);
  return {
    dmgMul: has('gunner') ? 1.35 : 1,
    hitBonus: has('gunner') ? 0.06 : 0,
    boardMul: has('first_mate') ? 1.25 : 1,
    turnMul: has('navigator') ? 1.2 : 1,
    speedMul: has('navigator') ? 1.08 : 1,
    // 分艦沒有船長：由水手長代理，裝填稍慢
    reloadMul: !isFlag && roles.length === 0 ? 1.15 : 1,
  };
}

interface Props {
  player: PlayerState;
  combat: CombatState;
  weather: Weather;
  onEnd: (r: BattleEnd) => void;
  isMuted: boolean;
  onToggleMute: () => void;
  onOpenGuide: () => void;
  onOpenMenu: () => void;
  /** 說明或選單開著時，海戰自動暫停 */
  paused?: boolean;
}

const ROTATE_TIP_KEY = 'azure-horizon-3d-save-v1:rotateTipBattle';

const SPEEDS = [0, 0.5, 1] as const;
const ORDERS: Array<{ o: Order; key: string; icon: string; label: string; tip: string }> = [
  { o: 'broadside', key: '1', icon: '💥', label: '齊射', tip: '側舷對準敵艦，自動開砲' },
  { o: 'board', key: '2', icon: '⚔️', label: '接舷', tip: '貼近敵艦跳幫肉搏' },
  { o: 'windward', key: '3', icon: '🎯', label: '搶風', tip: '繞到上風處，砲擊加成' },
  { o: 'retreat', key: '4', icon: '💨', label: '撤退', tip: '順風拉開距離脫離' },
];
const SHIP_SCALE = 1.35;

function BattleShip({ ship, sim, env, focused, onPick }: { ship: BShip; sim: React.MutableRefObject<BattleSim>; env: React.MutableRefObject<ReturnType<typeof makeEnv>>; focused: () => boolean; onPick?: () => void }) {
  const g = useRef<THREE.Group>(null);
  const ring = useRef<THREE.Mesh>(null);
  const ringMat = useRef<THREE.MeshBasicMaterial>(null);
  const smoke = useRef<THREE.InstancedMesh>(null);
  const m4 = useMemo(() => new THREE.Matrix4(), []);
  const isPlayer = ship.side === 'player';
  useFrame(() => {
    const s = ship;
    const t = env.current.time, a = env.current.waveAmp;
    if (!g.current) return;
    const sink = s.state === 'sunk' ? 1 : s.state === 'sinking' ? Math.min(1, s.sinkT / 4) : 0;
    g.current.visible = s.state !== 'sunk';
    g.current.position.set(s.x, waveHeight(s.x, s.z, t, a) * 0.7 - sink * 9, s.z);
    g.current.rotation.set(0, 0, 0);
    g.current.rotateY(-s.heading);
    g.current.rotateZ(Math.sin(t * 0.9 + s.id * 1.3) * 0.04 + sink * 0.5 + (s.state === 'captured' ? 0.08 : 0));
    g.current.rotateX(sink * -0.35);
    if (ring.current) {
      ring.current.position.set(s.x, 0.7, s.z);
      const f = focused();
      ring.current.visible = s.state === 'ok' || (s.state === 'sinking' && sink < 0.3);
      ring.current.scale.setScalar((f ? 1.18 : 1) + Math.sin(t * (f ? 6 : 3)) * (f ? 0.07 : 0.04));
      if (ringMat.current) ringMat.current.opacity = f ? 1 : isPlayer ? 0.7 : 0.55;
    }
    // 船體受損冒煙
    if (smoke.current) {
      const dmg = 1 - s.hp / s.maxHp;
      const n = s.state === 'sunk' ? 0 : dmg > 0.45 ? Math.floor(8 + dmg * 14) : 0;
      for (let i = 0; i < 22; i++) {
        if (i >= n) { m4.makeScale(0.001, 0.001, 0.001); smoke.current.setMatrixAt(i, m4); continue; }
        const k = ((sim.current.t * 0.45 + i / n) % 1);
        const sc = 0.6 + k * 2.4;
        m4.makeScale(sc, sc, sc).setPosition(s.x + Math.sin(i * 7.1) * 1.2 + k * 3, 3 + k * 14, s.z + Math.cos(i * 3.3) * 1.2 + k * 2);
        smoke.current.setMatrixAt(i, m4);
      }
      smoke.current.instanceMatrix.needsUpdate = true;
    }
  });
  return (
    <>
      <group ref={g} onClick={onPick ? (e) => { e.stopPropagation(); onPick(); } : undefined}>
        <group scale={SHIP_SCALE}>
          <ShipModel shipType={ship.type} stripe={isPlayer ? undefined : SAIL_STRIPE.pirate} />
        </group>
        {onPick && (
          <mesh position={[0, 3, 0]}>
            <boxGeometry args={[6, 8, 14]} />
            <meshBasicMaterial transparent opacity={0} depthWrite={false} />
          </mesh>
        )}
      </group>
      <mesh ref={ring} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[5.4, 6, 48]} />
        <meshBasicMaterial ref={ringMat} color={isPlayer ? '#ffd166' : '#ff5a3c'} transparent opacity={0.75} depthWrite={false} fog={false} />
      </mesh>
      <instancedMesh ref={smoke} args={[undefined, undefined, 22]} frustumCulled={false}>
        <icosahedronGeometry args={[1, 1]} />
        <meshStandardMaterial color="#3d3d42" transparent opacity={0.55} depthWrite={false} />
      </instancedMesh>
    </>
  );
}

/** 砲彈與特效（火光、硝煙、水柱、木屑、火花、傷害數字）：用物件池，不每幀重建 */
function FxLayer({ sim, env }: { sim: React.MutableRefObject<BattleSim>; env: React.MutableRefObject<ReturnType<typeof makeEnv>> }) {
  const balls = useRef<THREE.InstancedMesh>(null);
  const flash = useRef<THREE.InstancedMesh>(null);
  const smoke = useRef<THREE.InstancedMesh>(null);
  const splash = useRef<THREE.InstancedMesh>(null);
  const debris = useRef<THREE.InstancedMesh>(null);
  const spark = useRef<THREE.InstancedMesh>(null);
  const labels = useRef<Array<THREE.Sprite | null>>([]);
  const m4 = useMemo(() => new THREE.Matrix4(), []);
  const q = useMemo(() => new THREE.Quaternion(), []);
  const lastMuzzle = useRef(-1);
  const N = { balls: 40, flash: 60, smoke: 160, splash: 60, debris: 160, spark: 80, labels: 10 };

  useFrame(() => {
    const s = sim.current;
    const T = s.t;
    const cnt = { balls: 0, flash: 0, smoke: 0, splash: 0, debris: 0, spark: 0, labels: 0 };
    const put = (mesh: THREE.InstancedMesh | null, key: keyof typeof cnt, x: number, y: number, z: number, sx: number, sy = sx, sz = sx, rot = 0) => {
      if (!mesh || cnt[key] >= N[key]) return;
      q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, rot);
      m4.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(sx, sy, sz));
      mesh.setMatrixAt(cnt[key]++, m4);
    };
    for (const b of s.balls) {
      if (b.t < 0 || b.done) continue;
      const k = b.t / b.dur;
      const arc = 2 + b.dur * 3.5;
      put(balls.current, 'balls', b.sx + (b.ex - b.sx) * k, b.sy + (1.2 - b.sy) * k + Math.sin(k * Math.PI) * arc, b.sz + (b.ez - b.sz) * k, 0.32);
    }
    let newMuzzle = false;
    for (const f of s.fx) {
      const age = T - f.at;
      if (f.kind === 'muzzle') {
        if (f.at > lastMuzzle.current) { lastMuzzle.current = f.at; newMuzzle = true; }
        const fx = Math.sin(f.heading), fz = -Math.cos(f.heading), rx = -fz, rz = fx;
        for (let i = 0; i < 5; i++) {
          const along = (i / 4 - 0.5) * 6;
          const x = f.x + fx * along + rx * f.side * (2.6 + age * 3), z = f.z + fz * along + rz * f.side * (2.6 + age * 3);
          if (age < 0.15) put(flash.current, 'flash', x, 2.2, z, 0.45 + age * 3);
          if (age < 2.2) put(smoke.current, 'smoke', x + Math.sin(i * 2.1) * age, 2.2 + age * 1.8, z + Math.cos(i * 1.7) * age, (0.45 + age * 0.9) * (1 - Math.max(0, age - 1.4) / 0.8));
        }
      } else if (f.kind === 'splash') {
        if (age < 1.2) {
          const h = Math.sin(Math.min(1, age / 1.2) * Math.PI) * 3.6;
          put(splash.current, 'splash', f.x, h / 2, f.z, 0.35 + age * 0.6, Math.max(0.01, h), 0.35 + age * 0.6);
        }
      } else if (f.kind === 'hit') {
        if (age < 0.22) put(flash.current, 'flash', f.x, 2.6, f.z, 0.8 + age * 4);
        if (age < 1.6) for (let i = 0; i < 8; i++) {
          const a = i * 0.785 + f.x;
          put(debris.current, 'debris', f.x + Math.cos(a) * age * 5, 2.5 + age * 6 - age * age * 7, f.z + Math.sin(a) * age * 5, 0.35, 0.35, 0.35, age * 6 + i);
        }
        if (age < 2.4) put(smoke.current, 'smoke', f.x, 3 + age * 2, f.z, (0.7 + age * 0.7) * (1 - Math.max(0, age - 1.6) / 0.8));
        if (f.dmg > 0 && age < 1.8) label(`-${f.dmg}`, f.target === 'enemy' ? 'gold' : 'dark', f.x, 6 + age * 2.5, f.z, age);
      } else if (f.kind === 'clash') {
        if (age < 0.5) for (let i = 0; i < 6; i++) {
          const a = i * 1.047;
          put(spark.current, 'spark', f.x + Math.cos(a) * age * 4, 3 + Math.sin(a * 2) * age * 3, f.z + Math.sin(a) * age * 4, 0.25);
        }
      } else if (f.kind === 'text' && age < 2.2) {
        label(f.text, 'dark', f.x, 8 + age * 2, f.z, age);
      }
    }
    function label(text: string, v: 'gold' | 'dark', x: number, y: number, z: number, age: number) {
      const sp = labels.current[cnt.labels];
      if (!sp || cnt.labels >= N.labels) return;
      cnt.labels++;
      const { tex, aspect } = makeLabelTexture(text, v);
      const mat = sp.material as THREE.SpriteMaterial;
      if (mat.map !== tex) { mat.map = tex; mat.needsUpdate = true; }
      sp.visible = true;
      sp.position.set(x, y, z);
      const sc = 2.6 * (age < 0.15 ? 0.6 + age * 3 : 1);
      sp.scale.set(sc * aspect, sc, 1);
      mat.opacity = 1 - Math.max(0, (age - 1.2) / 0.6);
    }
    const fin = (mesh: THREE.InstancedMesh | null, key: keyof typeof cnt) => {
      if (!mesh) return;
      mesh.count = cnt[key];
      mesh.instanceMatrix.needsUpdate = true;
    };
    fin(balls.current, 'balls'); fin(flash.current, 'flash'); fin(smoke.current, 'smoke');
    fin(splash.current, 'splash'); fin(debris.current, 'debris'); fin(spark.current, 'spark');
    labels.current.forEach((sp, i) => { if (sp && i >= cnt.labels) sp.visible = false; });
    if (newMuzzle) sound.playCannon();
    void env;
  });
  const sprites = Array.from({ length: N.labels }, (_, i) => (
    <sprite key={i} ref={(el) => { labels.current[i] = el; }} visible={false} renderOrder={20}>
      <spriteMaterial transparent depthTest={false} fog={false} />
    </sprite>
  ));
  return (
    <group>
      <instancedMesh ref={balls} args={[undefined, undefined, N.balls]} frustumCulled={false}><sphereGeometry args={[1, 8, 6]} /><meshStandardMaterial color="#1c1c1c" metalness={0.6} roughness={0.4} /></instancedMesh>
      <instancedMesh ref={flash} args={[undefined, undefined, N.flash]} frustumCulled={false}><icosahedronGeometry args={[1, 1]} /><meshBasicMaterial color="#ffb347" toneMapped={false} /></instancedMesh>
      <instancedMesh ref={smoke} args={[undefined, undefined, N.smoke]} frustumCulled={false}><icosahedronGeometry args={[1, 2]} /><meshStandardMaterial color="#d8d8d2" transparent opacity={0.45} depthWrite={false} roughness={1} /></instancedMesh>
      <instancedMesh ref={splash} args={[undefined, undefined, N.splash]} frustumCulled={false}><cylinderGeometry args={[0.15, 1, 1, 10, 1, true]} /><meshStandardMaterial color="#eaf6ff" transparent opacity={0.55} side={THREE.DoubleSide} depthWrite={false} /></instancedMesh>
      <instancedMesh ref={debris} args={[undefined, undefined, N.debris]} frustumCulled={false}><boxGeometry args={[1, 0.4, 0.6]} /><meshStandardMaterial color="#7a5232" /></instancedMesh>
      <instancedMesh ref={spark} args={[undefined, undefined, N.spark]} frustumCulled={false}><octahedronGeometry args={[1, 0]} /><meshBasicMaterial color="#ffe066" toneMapped={false} /></instancedMesh>
      {sprites}
    </group>
  );
}

function Driver({ sim, env, speed, weather, onTick }: { sim: React.MutableRefObject<BattleSim>; env: React.MutableRefObject<ReturnType<typeof makeEnv>>; speed: number; weather: Weather; onTick: () => void }) {
  const tick = useRef(0);
  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    updateEnv(env.current, dt, weather);
    sim.current.step(dt * speed);
    tick.current += dt;
    if (tick.current > 0.12) { tick.current = 0; onTick(); }
  });
  return null;
}

function CamFollow({ sim, follow }: { sim: React.MutableRefObject<BattleSim>; follow: React.MutableRefObject<THREE.Vector3> }) {
  const { camera, controls } = useThree() as unknown as { camera: THREE.PerspectiveCamera; controls: OrbitImpl | null };
  const last = useRef<THREE.Vector3 | null>(null);
  useFrame(() => {
    const s = sim.current;
    // 看我方（權重 2）與還在打的敵船的中心
    let x = 0, z = 0, w = 0;
    for (const sh of s.ships) {
      if (sh.state !== 'ok' && sh.state !== 'sinking') continue;
      const k = sh.side === 'player' ? 2 : 1;
      x += sh.x * k; z += sh.z * k; w += k;
    }
    if (w) follow.current.lerp(new THREE.Vector3(x / w, 0, z / w), 0.05);
    if (!last.current) {
      last.current = follow.current.clone();
      const n = Math.max(s.mine.length, s.foes.length);
      const far = (camera.aspect < 1 ? 1.7 : 1) * (1 + (n - 1) * 0.12);
      camera.position.set(follow.current.x - 8 * far, 30 * far, follow.current.z + 40 * far);
      if (controls) { controls.target.copy(follow.current); controls.update(); }
      return;
    }
    const d = follow.current.clone().sub(last.current);
    camera.position.add(d);
    if (controls) controls.target.add(d);
    last.current.copy(follow.current);
  });
  return null;
}

/** 鏡頭只對準沒被 HUD 蓋住的區域（上方或右側的艦隊面板、下方的指令列） */
function HudOffset({ head, ctrl }: { head: React.RefObject<HTMLDivElement | null>; ctrl: React.RefObject<HTMLDivElement | null> }) {
  const { camera, size } = useThree() as unknown as { camera: THREE.PerspectiveCamera; size: { width: number; height: number } };
  const cur = useRef({ x: 0, y: 0 });
  const t = useRef(0);
  const want = useRef({ x: 0, y: 0 });
  useFrame((_, dt) => {
    t.current -= dt;
    if (t.current <= 0) {
      t.current = 0.4;
      const W = size.width, H = size.height;
      const h = head.current?.getBoundingClientRect();
      const c = ctrl.current?.getBoundingClientRect();
      let left = 0, right = W, top = 0, bottom = H;
      if (h && h.width > 0) {
        if (h.left > W * 0.45 && h.width < W * 0.5) right = h.left; // 面板在右邊
        else top = h.bottom;
      }
      if (c && c.height > 0 && c.top > H * 0.4) bottom = c.top;
      const cx = (left + right) / 2, cy = (top + bottom) / 2;
      want.current = { x: W / 2 - cx, y: H / 2 - cy };
    }
    const k = Math.min(1, dt * 4);
    cur.current.x += (want.current.x - cur.current.x) * k;
    cur.current.y += (want.current.y - cur.current.y) * k;
    if (Math.abs(cur.current.x) < 0.5 && Math.abs(cur.current.y) < 0.5) { if (camera.view) camera.clearViewOffset(); return; }
    camera.setViewOffset(size.width, size.height, cur.current.x, cur.current.y, size.width, size.height);
  });
  return null;
}

export default function BattleScreen(p: Props) {
  const { player, combat } = p;
  const sim = useRef<BattleSim>(null as unknown as BattleSim);
  if (!sim.current) {
    const shares = crewShares(player);
    const ships: PlayerShipInit[] = player.fleet.map((sh, i) => {
      const offs = officersOnShip(player, sh.uid);
      const cap = sh.captain ? OFFICERS.find((o) => o.id === sh.captain) : null;
      return {
        uid: sh.uid, name: sh.name, type: sh.type,
        hp: sh.hp, maxHp: shipMaxHp(sh), crew: shares[i], cannons: shipCannons(sh), speed: shipDef(sh).speed,
        captain: i === 0 ? '提督' : cap ? cap.name.replace(/ \(.*\)/, '') : undefined,
        ...shipBonus(offs.map((o) => o.role), i === 0),
      };
    });
    sim.current = new BattleSim({ ships, enemies: combat.enemies });
  }
  const s = sim.current;
  const env = useRef(makeEnv());
  const follow = useRef(new THREE.Vector3((s.lead.x + s.foes[0].x) / 2, 0, (s.lead.z + s.foes[0].z) / 2));
  const [speed, setSpeed] = useState<number>(1);
  const cq = useCanvasQuality();
  const [portrait, setPortrait] = useState(() => window.innerWidth < 641 && window.innerHeight > window.innerWidth);
  const [rotateTip, setRotateTip] = useState(() => { try { return localStorage.getItem(ROTATE_TIP_KEY) !== '1'; } catch { return true; } });
  useEffect(() => {
    const on = () => setPortrait(window.innerWidth < 641 && window.innerHeight > window.innerWidth);
    window.addEventListener('resize', on);
    window.addEventListener('orientationchange', on);
    return () => { window.removeEventListener('resize', on); window.removeEventListener('orientationchange', on); };
  }, []);
  const hideRotateTip = () => { setRotateTip(false); try { localStorage.setItem(ROTATE_TIP_KEY, '1'); } catch { /* 無法存也沒關係 */ } };
  const [, setTick] = useState(0);
  const ended = useRef(false);
  const headEl = useRef<HTMLDivElement>(null);
  const ctrlEl = useRef<HTMLDivElement>(null);
  const hasPurser = hasRole(player, 'purser');
  // 戰利品：每艘擊沉／奪下的敵船各算一份（依敵船大小）
  const lootRoll = useRef(s.foes.map(() => 1200 + Math.floor(Math.random() * 1800)));

  useEffect(() => {
    if (TEST_MODE) (window as unknown as Record<string, unknown>).__battle = s;
  }, [s]);

  const lastSpeed = useRef(1);
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (modalOpen()) return;
      const o = ORDERS.find((x) => x.key === e.key);
      if (o) { s.setOrder(o.o); setTick((t) => t + 1); }
      if (e.key === 't' || e.key === 'T' || e.key === 'Tab') { e.preventDefault(); s.cycleFocus(); setTick((t) => t + 1); }
      if (e.key === ' ') { e.preventDefault(); setSpeed((v) => { if (v) { lastSpeed.current = v; return 0; } return lastSpeed.current; }); }
    };
    window.addEventListener('keydown', down);
    return () => window.removeEventListener('keydown', down);
  }, [s]);

  const done = s.phase === 'done';
  const res = s.result;
  const reward = useMemo(() => {
    if (!res) return { gold: 0, fame: 0 };
    let gold = 0, fame = 0;
    s.foes.forEach((e, i) => {
      const size = Math.max(0.6, e.maxHp / 200);
      if (e.state === 'sinking' || e.state === 'sunk') { gold += Math.floor(lootRoll.current[i] * size); fame += 180; }
      if (e.state === 'captured') { gold += Math.floor(lootRoll.current[i] * size * 1.4); fame += 240; }
    });
    if (res.kind === 'defeat' || res.kind === 'escape') return { gold: 0, fame: 0 };
    return { gold: Math.floor(gold * (hasPurser ? 1.1 : 1)), fame };
  }, [res, s, hasPurser]);
  const finish = () => {
    if (ended.current || !res) return;
    ended.current = true;
    p.onEnd({ ...res, loot: reward.gold, fame: reward.fame });
  };
  useEffect(() => { if (done && res && (res.kind === 'victory' || res.kind === 'capture')) sound.playFanfare(); }, [done, res]);

  const lead = s.lead;
  const reloadPct = Math.max(0, Math.min(1, 1 - lead.reload / lead.reloadTime));
  const paused = speed === 0;
  const effSpeed = p.paused ? 0 : done ? 0.6 : speed;
  const fighting = s.phase === 'fight' || s.phase === 'intro';
  const windDeg = (Math.atan2(WIND.x, -WIND.z) * 180) / Math.PI;
  const pick = (id: number) => { s.setFocus(s.focus === id ? null : id); setTick((t) => t + 1); };
  const stateTag = (sh: BShip) => sh.state === 'sinking' || sh.state === 'sunk' ? '沉沒' : sh.state === 'captured' ? '已奪下' : sh.state === 'fled' ? '逃走' : sh.boardWith !== null ? '接舷中' : '';
  const sunkMine = res ? res.ships.filter((x) => x.sunk).length : 0;
  const logEl = (cls: string, n: number) => (
    <div className={`ahz-panel ahz-bt-log ${cls}`}>
      {s.log.slice(0, n).map((l, i) => <div key={i} className={i === 0 ? 'new' : ''}>{l}</div>)}
    </div>
  );

  return (
    <div className="ahz-battle">
      <CanvasBoundary>
      <Canvas key={cq.quality} className="ahz-canvas" camera={{ fov: 45, near: 0.5, far: 1800, position: [0, 52, 62] }} dpr={cq.dpr} gl={{ antialias: cq.antialias, powerPreference: 'high-performance' }}>
          {cq.monitor}
          <Suspense fallback={null}>
            <Lighting env={env} follow={follow} />
            <Ocean env={env} follow={follow} />
            {s.ships.map((sh) => (
              <BattleShip
                key={sh.id}
                ship={sh}
                sim={sim}
                env={env}
                focused={() => s.focus === sh.id}
                onPick={sh.side === 'enemy' ? () => pick(sh.id) : undefined}
              />
            ))}
            <FxLayer sim={sim} env={env} />
            <Rain env={env} />
            <Driver sim={sim} env={env} speed={effSpeed} weather={p.weather} onTick={() => setTick((t) => (t + 1) % 1e6)} />
            <CamFollow sim={sim} follow={follow} />
            <HudOffset head={headEl} ctrl={ctrlEl} />
          </Suspense>
          <OrbitControls makeDefault enablePan={false} minDistance={18} maxDistance={190} maxPolarAngle={1.35} minPolarAngle={0.2} enableDamping dampingFactor={0.12} />
        </Canvas>
      </CanvasBoundary>

      {/* 上方：雙方艦隊 */}
      <div className="ahz-bt-head" ref={headEl}>
        <div className="ahz-bt-top">
          <div className="ahz-panel ahz-bt-side me">
            <div className="nm"><i className="dot me" />我方艦隊 · {s.mine.filter((x) => x.state === 'ok').length}/{s.mine.length} 艘</div>
            <div className="ahz-bt-ships">
              {s.mine.map((sh, i) => (
                <div key={sh.id} className={`r ${sh.state !== 'ok' ? 'out' : ''}`} title={sh.captain ? `指揮：${sh.captain}` : '水手長代理'}>
                  <span className="n">{i === 0 ? '🚩' : ''}{sh.name}</span>
                  <i className="b"><i style={{ width: `${(sh.hp / sh.maxHp) * 100}%` }} /></i>
                  <span className="c">{stateTag(sh) || `👥${sh.crew}`}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="ahz-bt-vs">VS</div>
          <div className="ahz-panel ahz-bt-side foe">
            <div className="nm">{combat.fleetName}<i className="dot foe" /></div>
            <div className="ahz-bt-ships">
              {s.foes.map((sh) => (
                <button
                  key={sh.id}
                  className={`r ${sh.state !== 'ok' ? 'out' : ''} ${s.focus === sh.id ? 'focus' : ''}`}
                  onClick={() => pick(sh.id)}
                  disabled={sh.state !== 'ok'}
                  aria-label={`集火 ${sh.name}`}
                >
                  <span className="c">{stateTag(sh) || `👥${sh.crew}`}</span>
                  <i className="b"><i style={{ width: `${(sh.hp / sh.maxHp) * 100}%` }} /></i>
                  <span className="n">{s.focus === sh.id ? '🎯' : ''}{sh.name}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className="ahz-panel ahz-bt-wind">
          <span className="arrow" style={{ transform: `rotate(${windDeg}deg)` }}>⬆</span>
          <span>北風（往南吹）</span>
          {s.dist > 0 && <span className="ahz-dim">最近 {Math.round(s.dist)} 碼</span>}
          {s.foes.length > 1 && <span className="ahz-dim">{s.focus !== null ? '🎯 集火中（再點一次取消）' : '點敵船＝集火'}</span>}
          {s.mine.some((x) => x.gauge > 0) && <span className="gauge">🎯 上風加成 {Math.ceil(Math.max(...s.mine.map((x) => x.gauge)))}s</span>}
        </div>
        {logEl('in-head', 2)}
      </div>
      <SystemBar className="ahz-bt-sys" muted={p.isMuted} onToggleMute={p.onToggleMute} onOpenGuide={p.onOpenGuide} onOpenMenu={p.onOpenMenu} />
      {portrait && rotateTip && !done && (
        <div className="ahz-rotate-chip ahz-bt-rotate">
          📱↻ 手機橫放，海面看得更清楚
          <button onClick={hideRotateTip} aria-label="不再提示">✕</button>
        </div>
      )}

      {s.phase === 'intro' && <div className="ahz-bt-banner">⚔ 海戰開始</div>}
      {s.boarding && fighting && <div className="ahz-bt-banner small">🪝 接舷肉搏中…</div>}
      {paused && fighting && <div className="ahz-bt-paused">⏸ 暫停中——可以慢慢選指令、點敵船集火，再按 1x 繼續</div>}

      {logEl('side', 4)}

      {/* 下方：指令與時間 */}
      {!done && (
        <div className="ahz-bt-controls" ref={ctrlEl}>
          <div className="ahz-panel ahz-bt-orders" role="group" aria-label="艦隊指令">
            {ORDERS.map((o) => (
              <button key={o.o} className={s.order === o.o ? 'on' : ''} onClick={() => { s.setOrder(o.o); setTick((t) => t + 1); }} disabled={!fighting} title={o.tip}>
                <span className="ic">{o.icon}</span>
                <span className="lb">{o.label}<kbd>{o.key}</kbd></span>
                <span className="tp">{o.tip}</span>
              </button>
            ))}
          </div>
          <div className="ahz-panel ahz-bt-time">
            <div className="reload" title="旗艦下一輪齊射">
              <i style={{ width: `${reloadPct * 100}%` }} />
              <span>{s.order === 'board' || s.order === 'retreat' ? '砲門關閉' : reloadPct >= 1 ? '旗艦可開砲' : '旗艦裝填中'}</span>
            </div>
            <div className="ahz-seg">
              {SPEEDS.map((v) => (
                <button key={v} className={speed === v ? 'on' : ''} onClick={() => setSpeed(v)}>{v === 0 ? '暫停' : `${v}x`}</button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 結果 */}
      {done && res && (
        <div className="ahz-bt-result">
          <div className={`card k-${res.kind}`}>
            <div className="ahz-kicker">BATTLE RESULT · 海戰結果</div>
            <div className="ttl">
              {res.kind === 'victory' ? '🎉 擊敗海盜！' : res.kind === 'capture' ? '🏴 跳幫奪船！' : res.kind === 'escape' ? '💨 成功脫離' : res.kind === 'enemy_fled' ? '🏳 海盜逃走了' : '☠️ 艦隊全滅'}
            </div>
            {(res.sunk.length > 0 || res.captured.length > 0) && res.kind !== 'escape' && (
              <div className="loot">
                {res.sunk.length > 0 && <span>💥 擊沉 {res.sunk.length} 艘</span>}
                {res.captured.length > 0 && <span>🏴 奪下 {res.captured.length} 艘</span>}
                <span>💰 +{reward.gold.toLocaleString()} G</span>
                <span>⭐ 聲望 +{reward.fame}</span>
                <span>💣 彈藥 +10</span>
              </div>
            )}
            <div className="ahz-dim sub">
              {s.mine.map((sh) => `${sh.name} ${sh.state === 'sinking' || sh.state === 'sunk' ? '沉沒' : `${sh.hp}/${sh.maxHp}`}`).join(' · ')}
              <br />水手合計 {res.playerCrew} 人{sunkMine ? ` · ☠️ 損失 ${sunkMine} 艘` : ''}
            </div>
            <button className="go" onClick={finish} autoFocus>{res.kind === 'defeat' ? '……' : '⛵ 繼續航行'}</button>
          </div>
        </div>
      )}
    </div>
  );
}

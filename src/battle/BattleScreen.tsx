// 即時 3D 海戰：可暫停下指令（齊射／接舷／搶風／撤退）
import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import type { OrbitControls as OrbitImpl } from 'three-stdlib';
import { PlayerState, CombatState } from '../types/game';
import { SHIPS } from '../data/gameData';
import { makeEnv, updateEnv } from '../voyage/scene/env';
import { Ocean } from '../voyage/scene/Ocean';
import { Lighting, Rain } from '../voyage/scene/WorldProps';
import { ShipModel, SAIL_STRIPE } from '../voyage/scene/Ship';
import { waveHeight } from '../voyage/scene/waves';
import type { Weather } from '../voyage/voyageSim';
import { makeLabelTexture } from '../three/label';
import { sound } from '../utils/audio';
import { BattleSim, BShip, Order, BattleResult, WIND } from './battleSim';
import '../voyage/voyage.css';
import './battle.css';

export interface BattleEnd extends BattleResult { loot: number; fame: number }

interface Props {
  player: PlayerState;
  combat: CombatState;
  weather: Weather;
  onEnd: (r: BattleEnd) => void;
  isMuted: boolean;
  onToggleMute: () => void;
}

const SPEEDS = [0, 0.5, 1] as const;
const ORDERS: Array<{ o: Order; key: string; icon: string; label: string; tip: string }> = [
  { o: 'broadside', key: '1', icon: '💥', label: '齊射', tip: '側舷對準敵艦，自動開砲' },
  { o: 'board', key: '2', icon: '⚔️', label: '接舷', tip: '貼近敵艦跳幫肉搏' },
  { o: 'windward', key: '3', icon: '🎯', label: '搶風', tip: '繞到上風處，砲擊加成' },
  { o: 'retreat', key: '4', icon: '💨', label: '撤退', tip: '順風拉開距離脫離' },
];
const SHIP_SCALE = 1.35;

function BattleShip({ ship, sim, env, isPlayer, shipType }: { ship: () => BShip; sim: React.MutableRefObject<BattleSim>; env: React.MutableRefObject<ReturnType<typeof makeEnv>>; isPlayer: boolean; shipType: string }) {
  const g = useRef<THREE.Group>(null);
  const ring = useRef<THREE.Mesh>(null);
  const smoke = useRef<THREE.InstancedMesh>(null);
  const m4 = useMemo(() => new THREE.Matrix4(), []);
  useFrame(() => {
    const s = ship();
    const t = env.current.time, a = env.current.waveAmp;
    if (!g.current) return;
    const sink = Math.min(1, s.sinkT / 4);
    g.current.position.set(s.x, waveHeight(s.x, s.z, t, a) * 0.7 - sink * 9, s.z);
    g.current.rotation.set(0, 0, 0);
    g.current.rotateY(-s.heading);
    g.current.rotateZ(Math.sin(t * 0.9 + (isPlayer ? 0 : 2)) * 0.04 + sink * 0.5);
    g.current.rotateX(sink * -0.35);
    if (ring.current) {
      ring.current.position.set(s.x, 0.7, s.z);
      ring.current.visible = sink < 0.3;
      ring.current.scale.setScalar(1 + Math.sin(t * 3) * 0.04);
    }
    // 船體受損冒煙
    if (smoke.current) {
      const dmg = 1 - s.hp / s.maxHp;
      const n = dmg > 0.45 ? Math.floor(8 + dmg * 14) : 0;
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
      <group ref={g}>
        <group scale={SHIP_SCALE}>
          <ShipModel shipType={isPlayer ? shipType : 'frigate'} stripe={isPlayer ? undefined : SAIL_STRIPE.pirate} />
        </group>
      </group>
      <mesh ref={ring} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[5.4, 6, 48]} />
        <meshBasicMaterial color={isPlayer ? '#ffd166' : '#ff5a3c'} transparent opacity={0.75} depthWrite={false} fog={false} />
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
    const mid = new THREE.Vector3((s.p.x + s.e.x) / 2, 0, (s.p.z + s.e.z) / 2);
    // 太遠時偏向玩家
    if (s.dist > 60) mid.lerp(new THREE.Vector3(s.p.x, 0, s.p.z), 0.4);
    follow.current.lerp(mid, 0.08);
    if (!last.current) {
      last.current = follow.current.clone();
      const far = camera.aspect < 1 ? 1.7 : 1;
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

export default function BattleScreen(p: Props) {
  const { player, combat } = p;
  const ship = SHIPS[player.shipType];
  const maxHp = Math.floor(ship.maxHp * (player.shipRefit.hullReinforced ? 1.25 : 1));
  const sim = useRef<BattleSim>(null as unknown as BattleSim);
  if (!sim.current) {
    sim.current = new BattleSim({
      playerHp: player.shipHp, playerMaxHp: maxHp, playerCrew: player.crew, playerCannons: ship.cannons + player.shipRefit.cannonRefit, playerSpeed: ship.speed,
      enemyHp: combat.enemyHp, enemyMaxHp: combat.enemyMaxHp, enemyCrew: combat.enemyCrew, enemyCannons: combat.enemyCannons,
      hasVasco: player.hiredOfficers.includes('vasco'), hasPedro: player.hiredOfficers.includes('pedro'),
    });
  }
  const s = sim.current;
  const env = useRef(makeEnv());
  const follow = useRef(new THREE.Vector3((s.p.x + s.e.x) / 2, 0, (s.p.z + s.e.z) / 2));
  const [speed, setSpeed] = useState<number>(1);
  const [, setTick] = useState(0);
  const loot = useRef({ gold: 1200 + Math.floor(Math.random() * 1800), fame: 180 });
  const ended = useRef(false);

  useEffect(() => {
    if (import.meta.env.VITE_TEST === '1') (window as unknown as Record<string, unknown>).__battle = s;
  }, [s]);

  const lastSpeed = useRef(1);
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const o = ORDERS.find((x) => x.key === e.key);
      if (o) { s.setOrder(o.o); setTick((t) => t + 1); }
      if (e.key === ' ') { e.preventDefault(); setSpeed((v) => { if (v) { lastSpeed.current = v; return 0; } return lastSpeed.current; }); }
    };
    window.addEventListener('keydown', down);
    return () => window.removeEventListener('keydown', down);
  }, [s]);

  const done = s.phase === 'done';
  const res = s.result;
  const finish = () => {
    if (ended.current || !res) return;
    ended.current = true;
    const capture = res.kind === 'capture';
    p.onEnd({ ...res, loot: res.kind === 'victory' ? loot.current.gold : capture ? Math.floor(loot.current.gold * 1.4) : 0, fame: res.kind === 'victory' ? 180 : capture ? 240 : 0 });
  };
  useEffect(() => { if (done && res && (res.kind === 'victory' || res.kind === 'capture')) sound.playFanfare(); }, [done, res]);

  const pc = s.p, ec = s.e;
  const reloadPct = Math.max(0, Math.min(1, 1 - pc.reload / pc.reloadTime));
  const paused = speed === 0;
  const fighting = s.phase === 'fight' || s.phase === 'intro';
  const windDeg = (Math.atan2(WIND.x, -WIND.z) * 180) / Math.PI;

  return (
    <div className="ahz-battle">
      <Canvas className="ahz-canvas" camera={{ fov: 45, near: 0.5, far: 1800, position: [0, 52, 62] }} dpr={[1, 1.75]}>
        <Suspense fallback={null}>
          <Lighting env={env} follow={follow} />
          <Ocean env={env} follow={follow} />
          <BattleShip ship={() => s.p} sim={sim} env={env} isPlayer shipType={player.shipType} />
          <BattleShip ship={() => s.e} sim={sim} env={env} isPlayer={false} shipType="frigate" />
          <FxLayer sim={sim} env={env} />
          <Rain env={env} />
          <Driver sim={sim} env={env} speed={done ? 0.6 : speed} weather={p.weather} onTick={() => setTick((t) => (t + 1) % 1e6)} />
          <CamFollow sim={sim} follow={follow} />
        </Suspense>
        <OrbitControls makeDefault enablePan={false} minDistance={18} maxDistance={160} maxPolarAngle={1.35} minPolarAngle={0.2} enableDamping dampingFactor={0.12} />
      </Canvas>

      {/* 上方：雙方狀態 */}
      <div className="ahz-bt-top">
        <div className="ahz-panel ahz-bt-side me">
          <div className="nm"><i className="dot me" />我方 · {ship.name}</div>
          <div className="ahz-bar hp"><i style={{ width: `${(pc.hp / pc.maxHp) * 100}%` }} /></div>
          <div className="nums"><span>🛡 {pc.hp}/{pc.maxHp}</span><span>👥 {pc.crew}</span><span>💣 {pc.cannons} 門</span></div>
        </div>
        <div className="ahz-bt-vs">VS</div>
        <div className="ahz-panel ahz-bt-side foe">
          <div className="nm">{combat.enemyName}<i className="dot foe" /></div>
          <div className="ahz-bar foe"><i style={{ width: `${(ec.hp / ec.maxHp) * 100}%` }} /></div>
          <div className="nums"><span>🛡 {ec.hp}/{ec.maxHp}</span><span>👥 {ec.crew}</span><span>💣 {ec.cannons} 門</span></div>
        </div>
      </div>
      <div className="ahz-panel ahz-bt-wind">
        <span className="arrow" style={{ transform: `rotate(${windDeg}deg)` }}>⬆</span>
        <span>風向：北風（往南吹）</span>
        <span className="ahz-dim">距離 {Math.round(s.dist)} 碼</span>
        {pc.gauge > 0 && <span className="gauge">🎯 上風加成 {Math.ceil(pc.gauge)}s</span>}
      </div>
      <button className="ahz-icon ahz-bt-mute" onClick={p.onToggleMute} aria-label="靜音切換">{p.isMuted ? '🔇' : '🔊'}</button>

      {s.phase === 'intro' && <div className="ahz-bt-banner">⚔ 海戰開始</div>}
      {s.phase === 'boarding' && <div className="ahz-bt-banner small">🪝 接舷肉搏中…</div>}
      {paused && fighting && <div className="ahz-bt-paused">⏸ 暫停中——可以慢慢選指令，再按 1x 繼續</div>}

      {/* 戰鬥紀錄 */}
      <div className="ahz-panel ahz-bt-log">
        {s.log.slice(0, 4).map((l, i) => <div key={i} className={i === 0 ? 'new' : ''}>{l}</div>)}
      </div>

      {/* 下方：指令與時間 */}
      {!done && (
        <div className="ahz-bt-controls">
          <div className="ahz-panel ahz-bt-orders" role="group" aria-label="海戰指令">
            {ORDERS.map((o) => (
              <button key={o.o} className={pc.order === o.o ? 'on' : ''} onClick={() => { s.setOrder(o.o); setTick((t) => t + 1); }} disabled={!fighting} title={o.tip}>
                <span className="ic">{o.icon}</span>
                <span className="lb">{o.label}<kbd>{o.key}</kbd></span>
                <span className="tp">{o.tip}</span>
              </button>
            ))}
          </div>
          <div className="ahz-panel ahz-bt-time">
            <div className="reload" title="下一輪齊射">
              <i style={{ width: `${reloadPct * 100}%` }} />
              <span>{pc.order === 'board' || pc.order === 'retreat' ? '砲門關閉' : reloadPct >= 1 ? '可開砲' : '裝填中'}</span>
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
              {res.kind === 'victory' ? '🎉 擊沉敵艦！' : res.kind === 'capture' ? '🏴 奪下海盜船！' : res.kind === 'escape' ? '💨 成功脫離' : res.kind === 'enemy_fled' ? '🏳 海盜逃走了' : '☠️ 旗艦沉沒'}
            </div>
            {(res.kind === 'victory' || res.kind === 'capture') && (
              <div className="loot">
                <span>💰 +{(res.kind === 'victory' ? loot.current.gold : Math.floor(loot.current.gold * 1.4)).toLocaleString()} G</span>
                <span>⭐ 聲望 +{res.kind === 'victory' ? 180 : 240}</span>
                <span>💣 彈藥 +10</span>
              </div>
            )}
            <div className="ahz-dim sub">船體 {pc.hp}/{pc.maxHp} · 船員 {pc.crew} 人</div>
            <button className="go" onClick={finish} autoFocus>{res.kind === 'defeat' ? '……' : '⛵ 繼續航行'}</button>
          </div>
        </div>
      )}
    </div>
  );
}

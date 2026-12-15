// 3D 港口：碼頭場景＋新 HUD；設施用側邊面板打開。含入港／出港動畫（可略過）。
import { ReactNode, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import type { OrbitControls as OrbitImpl } from 'three-stdlib';
import { PlayerState, LogMessage } from '../types/game';
import { PORTS } from '../data/gameData';
import { fleetStats, cargoUsed, rationDays } from '../fleet/fleet';
import type { FleetShip } from '../types/game';
import { makeEnv, updateEnv } from '../voyage/scene/env';
import { Ocean } from '../voyage/scene/Ocean';
import { ShipModel } from '../voyage/scene/Ship';
import { waveHeight } from '../voyage/scene/waves';
import { Lighting } from '../voyage/scene/WorldProps';
import { styleFor } from './styles';
import { Ground, Facility, Backdrop, FacilityKind, FACILITIES, PIER, SHIP_DOCK, GROUND_Y } from './scene/Town';
import { CrewMember, CrewSignal } from './scene/Crew';
import { DockProps, MooredShips, Gulls } from './scene/HarborProps';
import { SystemBar } from '../ui/SystemBar';
import { useCanvasQuality } from '../ui/canvasQuality';
import { CanvasBoundary } from '../ui/CanvasBoundary';
import '../voyage/voyage.css';
import './port.css';
import { TEST_MODE } from '../utils/testMode';

export type PortView = 'none' | FacilityKind | 'map';

const DEF_POS = new THREE.Vector3(40, 30, 66);
const DEF_TARGET = new THREE.Vector3(4, 3, -6);
const PORT_SHIP_SCALE = 2;
export const ARRIVE_T = 7.5;
export const DEPART_T = 6.5;

interface Props {
  player: PlayerState;
  view: PortView;
  onView: (v: PortView) => void;
  panel: ReactNode;
  arrival: boolean;
  onArrivalDone: () => void;
  departing: { dest: string; days: number } | null;
  onDepartDone: () => void;
  logs: LogMessage[];
  isMuted: boolean;
  onToggleMute: () => void;
  onOpenGuide: () => void;
  onOpenMenu: () => void;
  onOpenCaptain: () => void;
}

type Cine = { kind: 'arrive' | 'depart' | 'idle'; t: number };

const smooth = (x: number) => { const c = Math.max(0, Math.min(1, x)); return c * c * (3 - 2 * c); };
const easeOut = (x: number) => 1 - Math.pow(1 - Math.max(0, Math.min(1, x)), 3);
const bez = (p: THREE.Vector3[], u: number, out: THREE.Vector3) => {
  const a = 1 - u;
  return out.set(0, 0, 0)
    .addScaledVector(p[0], a * a * a).addScaledVector(p[1], 3 * a * a * u)
    .addScaledVector(p[2], 3 * a * u * u).addScaledVector(p[3], u * u * u);
};
const bezTan = (p: THREE.Vector3[], u: number, out: THREE.Vector3) => {
  const a = 1 - u;
  return out.set(0, 0, 0)
    .addScaledVector(p[1].clone().sub(p[0]), 3 * a * a)
    .addScaledVector(p[2].clone().sub(p[1]), 6 * a * u)
    .addScaledVector(p[3].clone().sub(p[2]), 3 * u * u);
};
const V = (x: number, z: number) => new THREE.Vector3(x, 0, z);
const ARR_PATH = [V(-34, 165), V(-22, 78), V(SHIP_DOCK.x, 66), V(SHIP_DOCK.x, SHIP_DOCK.z)];
const DEP_PATH = [V(SHIP_DOCK.x, SHIP_DOCK.z), V(36, 12), V(50, 44), V(42, 175)];
const yawOf = (t: THREE.Vector3) => Math.atan2(-t.x, -t.z);

const _p = new THREE.Vector3(), _t = new THREE.Vector3(), _cam = new THREE.Vector3(), _look = new THREE.Vector3(), _off = new THREE.Vector3();

function Director({ cine, ship, env, signal, onEnd, titleEl, fadeEl, flyTo }: {
  cine: React.MutableRefObject<Cine>;
  ship: React.MutableRefObject<THREE.Group | null>;
  env: React.MutableRefObject<ReturnType<typeof makeEnv>>;
  signal: React.MutableRefObject<CrewSignal>;
  onEnd: (k: 'arrive' | 'depart') => void;
  titleEl: React.RefObject<HTMLDivElement | null>;
  fadeEl: React.RefObject<HTMLDivElement | null>;
  flyTo: React.MutableRefObject<{ pos: THREE.Vector3; target: THREE.Vector3; t: number } | null>;
}) {
  const { camera, controls } = useThree() as unknown as { camera: THREE.PerspectiveCamera; controls: OrbitImpl | null };
  const lookCur = useRef(new THREE.Vector3().copy(DEF_TARGET));
  const ended = useRef<string>('');
  useEffect(() => {
    if (controls) { controls.target.copy(DEF_TARGET); controls.update(); }
  }, [controls]);
  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    updateEnv(env.current, dt, 'calm');
    const c = cine.current;
    const w = window as unknown as Record<string, unknown>;
    const frozen = TEST_MODE && typeof w.__cineFreeze === 'number';
    if (c.kind !== 'idle') c.t = frozen ? (w.__cineFreeze as number) : c.t + dt;
    if (TEST_MODE) { w.__cineT = c.t; w.__cam = camera; w.__controls = controls; }
    const g = ship.current;
    const et = env.current.time, amp = env.current.waveAmp;
    if (controls) controls.enabled = c.kind === 'idle' && !flyTo.current;

    if (c.kind === 'arrive') {
      const u = easeOut(c.t / (ARRIVE_T - 1));
      bez(ARR_PATH, u, _p);
      bezTan(ARR_PATH, Math.min(u, 0.999), _t);
      if (g) { g.position.set(_p.x, waveHeight(_p.x, _p.z, et, amp) * 0.6, _p.z); g.rotation.set(0, yawOf(_t), Math.sin(et) * 0.02); }
      // 鏡頭：遠景 → 側跟 → 回到港口全景
      const yaw = yawOf(_t);
      _off.set(-30, 14, 26).applyAxisAngle(THREE.Object3D.DEFAULT_UP, yaw);
      const side = _off.clone().lerp(new THREE.Vector3(30, 9, 12).applyAxisAngle(THREE.Object3D.DEFAULT_UP, yaw), smooth((c.t - 2.6) / 3.2));
      if (c.t < 2.6) _cam.copy(new THREE.Vector3(-78, 44, 228)).lerp(_p.clone().add(_off), smooth(c.t / 2.6));
      else _cam.copy(_p).add(side);
      _look.copy(_p).setY(3);
      const k = smooth((c.t - (ARRIVE_T - 1.6)) / 1.6);
      _cam.lerp(DEF_POS, k);
      _look.lerp(DEF_TARGET, k);
      camera.position.copy(_cam);
      lookCur.current.copy(_look);
      camera.lookAt(_look);
      signal.current.cheer = c.t > 4.6 && c.t < ARRIVE_T;
      signal.current.lookAt.copy(_p);
      if (titleEl.current) titleEl.current.style.opacity = String(smooth((c.t - 0.7) / 0.6) * (1 - smooth((c.t - 5.2) / 0.7)));
      if (c.t >= ARRIVE_T && ended.current !== 'arrive') { ended.current = 'arrive'; endCine('arrive'); }
    } else if (c.kind === 'depart') {
      const u = easeOut(Math.max(0, c.t - 1.1) / (DEPART_T - 1.1)) * 0.85;
      bez(DEP_PATH, u, _p);
      bezTan(DEP_PATH, Math.max(0.001, u), _t);
      const turn = smooth((c.t - 1.1) / 1.2);
      const yaw = THREE.MathUtils.lerp(0, yawOf(_t), turn);
      if (g) { g.position.set(_p.x, waveHeight(_p.x, _p.z, et, amp) * 0.6, _p.z); g.rotation.set(0, yaw, Math.sin(et) * 0.02); }
      // 鏡頭：先看揮手的船員與船，再從船尾後方升高跟著出海
      const behind = new THREE.Vector3(Math.sin(yaw) * 32, 16 + c.t * 2.5, Math.cos(yaw) * 32);
      _cam.copy(DEF_POS).lerp(_p.clone().add(new THREE.Vector3(26, 10, 18)), smooth(c.t / 1.4));
      _cam.lerp(_p.clone().add(behind), smooth((c.t - 1.6) / 2.2));
      _look.copy(_p).setY(3);
      camera.position.copy(_cam);
      camera.lookAt(_look);
      signal.current.cheer = c.t < 4.5;
      signal.current.lookAt.copy(_p);
      if (fadeEl.current) fadeEl.current.style.opacity = String(smooth((c.t - (DEPART_T - 1.2)) / 1.1));
      if (c.t >= DEPART_T && ended.current !== 'depart') { ended.current = 'depart'; endCine('depart'); }
    } else {
      signal.current.cheer = false;
      if (g) {
        g.position.set(SHIP_DOCK.x, waveHeight(SHIP_DOCK.x, SHIP_DOCK.z, et, amp) * 0.45, SHIP_DOCK.z);
        g.rotation.set(Math.sin(et * 0.8) * 0.012, 0, Math.sin(et * 0.6) * 0.02);
      }
      const f = flyTo.current;
      if (f && controls) {
        f.t += dt / 0.9;
        const k = smooth(f.t);
        camera.position.lerp(f.pos, k * 0.25 + 0.02);
        controls.target.lerp(f.target, k * 0.25 + 0.02);
        if (f.t >= 1) flyTo.current = null;
        controls.update();
      }
    }

    function endCine(k: 'arrive' | 'depart') {
      if (k === 'arrive') {
        cine.current = { kind: 'idle', t: 0 };
        camera.position.copy(DEF_POS);
        if (controls) { controls.target.copy(DEF_TARGET); controls.update(); }
      }
      onEnd(k);
    }
  });
  return null;
}

/** 面板打開時，把 3D 畫面中心往左移（看得到被點的建築） */
function ViewOffset({ shift }: { shift: number }) {
  const { camera, size } = useThree() as unknown as { camera: THREE.PerspectiveCamera; size: { width: number; height: number } };
  const cur = useRef(0);
  useFrame((_, dt) => {
    cur.current += (shift - cur.current) * Math.min(1, dt * 6);
    if (Math.abs(cur.current) < 0.5) { if (camera.view) { camera.clearViewOffset(); } return; }
    camera.setViewOffset(size.width, size.height, cur.current, 0, size.width, size.height);
  });
  return null;
}

function PortShip({ shipType, ship }: { shipType: string; ship: React.MutableRefObject<THREE.Group | null> }) {
  return (
    <group ref={ship} position={[SHIP_DOCK.x, 0, SHIP_DOCK.z]}>
      <group scale={PORT_SHIP_SCALE}>
        <ShipModel shipType={shipType} />
      </group>
    </group>
  );
}

/** 艦隊的其他船：在港內下錨（旗艦停在碼頭） */
const ESCORT_SPOTS: Array<[number, number, number]> = [[-2, 31, 1.45], [-19, 22, 1.6], [-36, 16, 1.7], [-40, 33, 1.55]];
function FleetEscorts({ ships, env }: { ships: FleetShip[]; env: React.MutableRefObject<ReturnType<typeof makeEnv>> }) {
  const refs = useRef<Array<THREE.Group | null>>([]);
  useFrame(() => {
    const t = env.current.time, a = env.current.waveAmp;
    refs.current.forEach((g, i) => {
      if (!g) return;
      const [x, z] = ESCORT_SPOTS[i];
      g.position.y = waveHeight(x, z, t, a) * 0.7;
      g.rotation.z = Math.sin(t * 0.7 + i * 1.3) * 0.03;
    });
  });
  return (
    <group>
      {ships.slice(0, ESCORT_SPOTS.length).map((sh, i) => (
        <group key={sh.uid} ref={(el) => { refs.current[i] = el; }} position={[ESCORT_SPOTS[i][0], 0, ESCORT_SPOTS[i][1]]} rotation={[0, ESCORT_SPOTS[i][2], 0]}>
          <group scale={PORT_SHIP_SCALE * 0.85}>
            <ShipModel shipType={sh.type} />
          </group>
        </group>
      ))}
    </group>
  );
}

const FAC_ORDER: Array<{ v: PortView; icon: string; label: string }> = [
  { v: 'market', icon: '🏛', label: '交易所' },
  { v: 'tavern', icon: '🍺', label: '酒館' },
  { v: 'shipyard', icon: '🔨', label: '造船廠' },
  { v: 'guild', icon: '📜', label: '公會' },
  { v: 'harbor', icon: '⚓', label: '出港' },
  { v: 'map', icon: '🗺', label: '海圖' },
];
export const VIEW_TITLE: Record<Exclude<PortView, 'none'>, string> = {
  market: '🏛 交易所',
  tavern: '🍺 水手酒館',
  shipyard: '🔨 造船廠',
  guild: '📜 總督府・公會',
  harbor: '⚓ 港務所・出港',
  map: '🗺 世界海圖',
};

export default function PortScreen(p: Props) {
  const { player } = p;
  const port = PORTS[player.currentPort];
  const style = useMemo(() => styleFor(player.currentPort), [player.currentPort]);
  const env = useRef(makeEnv());
  const follow = useRef(new THREE.Vector3(0, 0, 0));
  const ship = useRef<THREE.Group | null>(null);
  const signal = useRef<CrewSignal>({ cheer: false, lookAt: new THREE.Vector3(SHIP_DOCK.x, 0, SHIP_DOCK.z) });
  const cine = useRef<Cine>({ kind: p.arrival ? 'arrive' : 'idle', t: 0 });
  const [cineKind, setCineKind] = useState<Cine['kind']>(cine.current.kind);
  const titleEl = useRef<HTMLDivElement>(null);
  const fadeEl = useRef<HTMLDivElement>(null);
  const flyTo = useRef<{ pos: THREE.Vector3; target: THREE.Vector3; t: number } | null>(null);
  const [showLog, setShowLog] = useState(false);
  const [wide, setWide] = useState(() => window.innerWidth >= 900 && window.innerHeight > 460);
  const cq = useCanvasQuality();

  useEffect(() => {
    const on = () => setWide(window.innerWidth >= 900 && window.innerHeight > 460);
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);

  // 開始出港動畫
  useEffect(() => {
    if (p.departing && cine.current.kind !== 'depart') {
      cine.current = { kind: 'depart', t: 0 };
      setCineKind('depart');
    }
  }, [p.departing]);

  useEffect(() => {
    if (TEST_MODE) (window as unknown as Record<string, unknown>).__portCine = cine;
  }, []);

  const ended = useRef({ arrive: false, depart: false });
  const onEnd = (k: 'arrive' | 'depart') => {
    if (ended.current[k]) return;
    ended.current[k] = true;
    if (k === 'arrive') { cine.current = { kind: 'idle', t: 0 }; setCineKind('idle'); p.onArrivalDone(); }
    else p.onDepartDone();
  };
  const skip = () => {
    const c = cine.current;
    if (c.kind === 'arrive') c.t = ARRIVE_T;
    else if (c.kind === 'depart') c.t = DEPART_T;
    // 3D 畫面沒在跑（例如開不了 WebGL）時，直接結束動畫
    const k = c.kind;
    if (k !== 'idle') window.setTimeout(() => { if (cine.current.kind === k) onEnd(k); }, 600);
  };
  // 開不了 3D 時，入港／出港動畫自動結束
  const [noGl, setNoGl] = useState(false);
  useEffect(() => {
    if (!noGl || cineKind === 'idle') return;
    const k = cineKind;
    const t = window.setTimeout(() => { if (cine.current.kind === k) onEnd(k); }, 1200);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [noGl, cineKind]);

  const pick = (v: PortView) => {
    if (cine.current.kind !== 'idle') return;
    if (v !== 'none' && v !== 'map') {
      const f = FACILITIES[v];
      const target = new THREE.Vector3(f.x, GROUND_Y + f.h * 0.5, f.z);
      flyTo.current = { pos: target.clone().add(new THREE.Vector3(18, 20, 50)), target, t: 0 };
    }
    p.onView(v === p.view ? 'none' : v);
  };

  const fst = fleetStats(player);
  const maxHp = fst.maxHp;
  const maxCargo = fst.cargo;
  const cargoNow = cargoUsed(player);
  const flag = player.fleet[0];
  const panelOpen = p.view !== 'none' && cineKind === 'idle';
  const inCine = cineKind !== 'idle';

  // 人物路線：[倉庫端, ..., 船端]
  const py = PIER.y + 0.2, gy = GROUND_Y;
  const crew = useMemo(() => [
    { kind: 'henry' as const, path: [[-21, gy, -2.8], [PIER.x, gy, -1.4], [PIER.x, py, 3], [PIER.x + 1, py, 17]] as [number, number, number][], carry: true, phase: 0 },
    { kind: 'mako' as const, path: [[38, gy, -1.2], [PIER.x + 1.2, gy, -1.6], [PIER.x + 1.2, py, 4], [PIER.x + 1.4, py, 24]] as [number, number, number][], carry: true, phase: 2.5 },
    { kind: 'anne' as const, path: [[7.2, gy, -7.2], [7.2, gy, -7.2]] as [number, number, number][], idle: true },
    { kind: 'sharky' as const, path: [[-46, gy, -3.2], [-30, gy, -4.8], [-4, gy, -4.6], [30, gy, -4.2]] as [number, number, number][], phase: 1 },
    { kind: 'henry' as const, path: [[PIER.x - 0.8, py, 12], [PIER.x - 0.8, py, 12]] as [number, number, number][], idle: true },
    { kind: 'anne' as const, path: [[-34, gy, -5], [-15, gy, -7.6], [21, gy, -8.6]] as [number, number, number][], phase: 4 },
  ], [py, gy]);

  return (
    <div className="ahz-port">
      <CanvasBoundary onFail={() => setNoGl(true)}>
      <Canvas key={cq.quality} className="ahz-canvas" camera={{ fov: 45, near: 0.5, far: 1600, position: DEF_POS.toArray() }} dpr={cq.dpr} gl={{ antialias: cq.antialias, powerPreference: 'high-performance' }} shadows={false}>
          {cq.monitor}
          <Suspense fallback={null}>
            <Lighting env={env} follow={follow} />
            <Ocean env={env} follow={follow} />
            <Ground style={style} />
            <Backdrop style={style} portId={player.currentPort} />
            {(['harbor', 'market', 'tavern', 'guild', 'shipyard'] as FacilityKind[]).map((k) => (
              <Facility key={k} kind={k} style={style} onPick={(kk) => pick(kk)} active={p.view === k} />
            ))}
            <DockProps />
            <MooredShips env={env} showBig={player.fleet.length < 5} />
            <Gulls />
            <PortShip shipType={flag.type} ship={ship} />
            <FleetEscorts ships={player.fleet.slice(1)} env={env} />
            {crew.map((c, i) => <CrewMember key={i} {...c} signal={signal} />)}
            <Director cine={cine} ship={ship} env={env} signal={signal} onEnd={onEnd} titleEl={titleEl} fadeEl={fadeEl} flyTo={flyTo} />
            <ViewOffset shift={panelOpen && wide ? Math.min(560, window.innerWidth * 0.46) / 2 : 0} />
          </Suspense>
          <OrbitControls
            makeDefault
            enablePan={false}
            minDistance={22}
            maxDistance={130}
            minPolarAngle={0.35}
            maxPolarAngle={1.32}
            minAzimuthAngle={-1.1}
            maxAzimuthAngle={1.25}
            enableDamping
            dampingFactor={0.12}
          />
        </Canvas>
      </CanvasBoundary>

      {/* 港口名牌 */}
      {!inCine && (
        <div className="ahz-top">
          <div className="ahz-panel ahz-portcard">
            <div className="ahz-kicker">PORT · {port.englishName.toUpperCase()}</div>
            <div className="ahz-portname">⚓ {port.name}</div>
            <div className="ahz-dim ahz-portsub">{style.label} · {player.date.year} 年 {player.date.month} 月 {player.date.day} 日</div>
          </div>
          <div className="ahz-top-right">
            <div className="ahz-panel ahz-gold" title="金幣">💰 {player.gold.toLocaleString()}</div>
            <SystemBar muted={p.isMuted} onToggleMute={p.onToggleMute} onOpenGuide={p.onOpenGuide} onOpenMenu={p.onOpenMenu} />
          </div>
        </div>
      )}

      {!inCine && !(panelOpen && !wide) && (
        <button className="ahz-panel ahz-status ahz-port-status ahz-status-btn" onClick={p.onOpenCaptain} aria-label="提督資料與艦隊詳情">
          <div className="ahz-row"><span>🚩 {flag.name}</span>{player.fleet.length > 1 && <b>艦隊 {player.fleet.length} 艘</b>}</div>
          <div className="ahz-row"><span>🛡 船體</span><b>{fst.hp}/{maxHp}</b></div>
          <div className="ahz-bar small hp"><i style={{ width: `${(fst.hp / maxHp) * 100}%` }} /></div>
          <div className="ahz-row"><span>👥 船員</span><b>{player.crew}</b></div>
          <div className="ahz-row"><span>🎵 士氣</span><b>{player.crewMorale}%</b></div>
          <div className="ahz-row"><span>🍞 糧水</span><b>{rationDays(player)} 天</b></div>
          <div className="ahz-row"><span>📦 貨艙</span><b>{cargoNow}/{maxCargo}</b></div>
          <div className="ahz-more">🧭 提督資料・艦隊 ›</div>
        </button>
      )}

      {/* 下方設施列 */}
      {!inCine && (
        <nav
          className={`ahz-panel ahz-dockbar ${panelOpen ? 'is-open' : ''}`}
          aria-label="港口設施"
          style={panelOpen && wide ? { left: `calc((100vw - min(560px, 46vw) - 20px) / 2)` } : undefined}
        >
          {FAC_ORDER.map((f) => (
            <button key={f.v} className={p.view === f.v ? 'on' : ''} onClick={() => pick(f.v)}>
              <span className="ic">{f.icon}</span>
              <span className="lb">{f.label}</span>
            </button>
          ))}
        </nav>
      )}

      {!inCine && !panelOpen && (
        <div className="ahz-port-hint">點建築或下方按鈕進入設施・拖曳轉視角・滾輪縮放・❓ 看說明</div>
      )}

      {!inCine && wide && !panelOpen && (
        <div className={`ahz-panel ahz-log ahz-port-log ${showLog ? 'open' : ''}`}>
          <button className="ahz-log-head" onClick={() => setShowLog((v) => !v)}>📖 航海日誌 {showLog ? '▾' : '▸'}</button>
          {(showLog ? p.logs.slice(0, 8) : p.logs.slice(0, 1)).map((l) => (
            <div key={l.id} className={`ahz-log-line t-${l.type}`}>{l.text}</div>
          ))}
        </div>
      )}

      {/* 設施面板 */}
      {panelOpen && (
        <section className={`ahz-drawer ${wide ? 'side' : 'sheet'}`} aria-label={VIEW_TITLE[p.view as Exclude<PortView, 'none'>]}>
          <header className="ahz-drawer-head">
            <div className="ahz-drawer-title">
              <b>{VIEW_TITLE[p.view as Exclude<PortView, 'none'>]}</b>
              <span className="ahz-dim">{port.name}・💰 {player.gold.toLocaleString()}</span>
            </div>
            <button className="ahz-icon" onClick={() => p.onView('none')} aria-label="關閉面板">✕</button>
          </header>
          <nav className="ahz-drawer-tabs" aria-label="切換設施">
            {FAC_ORDER.map((f) => (
              <button key={f.v} className={p.view === f.v ? 'on' : ''} onClick={() => { if (p.view !== f.v) pick(f.v); }} aria-label={f.label}>
                <span className="ic">{f.icon}</span><span className="lb">{f.label}</span>
              </button>
            ))}
          </nav>
          <div className="ahz-drawer-body">{p.panel}</div>
        </section>
      )}

      {/* 動畫：字卡、略過、淡出 */}
      {cineKind === 'arrive' && (
        <div ref={titleEl} className="ahz-titlecard" style={{ opacity: 0 }}>
          <div className="ahz-kicker">ARRIVAL · 入港</div>
          <div className="big">{port.name}</div>
          <div className="en">{port.englishName}</div>
          <div className="ahz-dim sub">{style.label}</div>
        </div>
      )}
      {cineKind === 'depart' && p.departing && (
        <div className="ahz-departcard">
          ⛵ 起錨出港 → <b>{PORTS[p.departing.dest].name}</b>
          <span className="ahz-dim">（預估 {p.departing.days} 天）</span>
        </div>
      )}
      {inCine && <div className="ahz-letterbox top" />}
      {inCine && <div className="ahz-letterbox bottom" />}
      {inCine && <button className="ahz-skip" onClick={skip}>略過 ⏭</button>}
      <div ref={fadeEl} className="ahz-fade" style={{ opacity: 0 }} />
    </div>
  );
}

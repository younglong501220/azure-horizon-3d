// 3D 航行畫面：整個畫面是海，HUD 疊在上面（不用捲動）。
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import type { OrbitControls as OrbitImpl } from 'three-stdlib';
import { PlayerState, LogMessage } from '../types/game';
import { PORTS } from '../data/gameData';
import { portAnchor, isWaterWorld } from '../world/navigation';
import { fleetStats, hasRole, rationDays, rationsPerDay } from '../fleet/fleet';
import { toLonLat } from '../world/geo';
import { VoyageSim, NavMode, TIME_SCALES, TimeScale, PORT_PROMPT_RADIUS, Weather } from './voyageSim';
import { makeEnv, updateEnv } from './scene/env';
import { Ocean } from './scene/Ocean';
import { Land } from './scene/Land';
import { PlayerShip, FleetEscorts } from './scene/Ship';
import { PortBeacons, RouteLine, Rain, Lighting } from './scene/WorldProps';
import { SeaEventFX, SeaEventKind, ShipFx, EVENT_INFO } from './scene/SeaEvents';
import { SeaChart } from '../components/SeaChart';
import { SystemBar } from '../ui/SystemBar';
import { modalOpen } from '../ui/hooks';
import { useCanvasQuality } from '../ui/canvasQuality';
import { CanvasBoundary } from '../ui/CanvasBoundary';
import './voyage.css';
import { TEST_MODE } from '../utils/testMode';

export const PREF_TIME = 'azure-horizon-3d-save-v1:timeScale';
export const PREF_MODE = 'azure-horizon-3d-save-v1:navMode';

export interface DayReport {
  days: number;
  x: number;
  z: number;
  heading: number;
  mode: NavMode;
  sail: number;
}

export interface SeaEventState { id: number; kind: SeaEventKind; text: string; impacted: boolean }

interface Props {
  player: PlayerState;
  paused: boolean;
  hidden?: boolean;
  seaEvent: SeaEventState | null;
  onEventImpact: (kind: SeaEventKind) => void;
  onEventEnd: (kind: SeaEventKind) => void;
  eventMessage: string | null;
  logs: LogMessage[];
  onDays: (r: DayReport) => void;
  onArrive: (portId: string, r: DayReport) => void;
  onChangeDestination: (portId: string) => void;
  onOpenCaptain: () => void;
  isMuted: boolean;
  onToggleMute: () => void;
  onOpenGuide: () => void;
  onOpenMenu: () => void;
}

const readPref = <T,>(k: string, ok: (v: unknown) => boolean, d: T): T => {
  try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return ok(v) ? (v as T) : d; } catch { return d; }
};
const writePref = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* 無痕模式 */ } };

const WEATHER_LABEL: Record<Weather, string> = {
  calm: '🌤 無風平靜',
  favorable_wind: '⛵ 順風',
  headwind: '🌬 逆風',
  fog: '🌫 濃霧',
  storm: '⛈ 暴風雨',
};
const SPEED_LABEL = (s: TimeScale) => (s === 0 ? '暫停' : `${s}x`);

function SimDriver({ sim, env, timeScale, paused, weather, onDays, onArrive, onTick }: {
  sim: React.MutableRefObject<VoyageSim>;
  env: React.MutableRefObject<ReturnType<typeof makeEnv>>;
  timeScale: number;
  paused: boolean;
  weather: Weather;
  onDays: (n: number) => void;
  onArrive: () => void;
  onTick: () => void;
}) {
  const tick = useRef(0);
  const arrivedSent = useRef(false);
  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const s = sim.current;
    const w = (TEST_MODE && ((window as unknown as Record<string, Weather | undefined>).__forceWeather)) || weather;
    s.weather = w;
    updateEnv(env.current, dt, w);
    const scale = paused ? 0 : timeScale;
    const days = s.step(dt * scale);
    if (days > 0) onDays(days);
    if (s.arrived && !arrivedSent.current) { arrivedSent.current = true; onArrive(); }
    tick.current += dt;
    if (tick.current > 0.2) { tick.current = 0; onTick(); }
  });
  return null;
}

function FlashDriver({ fx, el }: { fx: React.MutableRefObject<ShipFx>; el: React.RefObject<HTMLDivElement | null> }) {
  useFrame(() => { if (el.current) el.current.style.opacity = String(fx.current.flash * 0.5); });
  return null;
}

function CameraFollow({ follow, initial, fleetSize }: { follow: React.MutableRefObject<THREE.Vector3>; initial: { x: number; z: number; heading: number }; fleetSize: number }) {
  const { camera, controls } = useThree() as unknown as { camera: THREE.PerspectiveCamera; controls: OrbitImpl | null };
  const last = useRef(new THREE.Vector3(initial.x, 0, initial.z));
  useEffect(() => {
    // 艦隊越大，鏡頭拉得越遠（才看得到後面的護航艦）
    const k = 1 + Math.ceil((fleetSize - 1) / 2) * 0.38;
    camera.position.set(initial.x - Math.sin(initial.heading) * 34 * k, 19 * k, initial.z + Math.cos(initial.heading) * 34 * k);
    camera.lookAt(initial.x, 0, initial.z);
    if (controls) { controls.target.set(initial.x, 0, initial.z); controls.update(); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [controls]);
  useFrame(() => {
    const d = follow.current.clone().sub(last.current);
    if (d.lengthSq() > 0) {
      camera.position.add(d);
      if (controls) controls.target.add(d);
      last.current.copy(follow.current);
    }
  });
  return null;
}

export default function VoyageScreen(p: Props) {
  const { player } = p;
  const info = player.sailingInfo!;
  const fst = fleetStats(player); // 艦隊航速＝最慢那艘

  const [timeScale, setTimeScale] = useState<TimeScale>(() =>
    readPref<TimeScale>(PREF_TIME, (v) => (TIME_SCALES as readonly unknown[]).includes(v) && v !== 0, 1));
  const [mode, setModeState] = useState<NavMode>(() => info.mode ?? readPref<NavMode>(PREF_MODE, (v) => v === 'auto' || v === 'manual', 'auto'));
  const [chartOpen, setChartOpen] = useState(false);
  const [, setHudTick] = useState(0);
  const [routeVer, setRouteVer] = useState(0);
  const [sail, setSail] = useState(info.sail ?? 1);
  const [showLog, setShowLog] = useState(false);

  const sim = useRef<VoyageSim>(null as unknown as VoyageSim);
  if (!sim.current) {
    const start = info.x !== undefined && info.z !== undefined
      ? { x: info.x, z: info.z, heading: info.heading ?? 0 }
      : (() => {
          const a = portAnchor(info.origin);
          const b = portAnchor(info.destination);
          return { x: a.x, z: a.z, heading: Math.atan2(b.x - a.x, -(b.z - a.z)) };
        })();
    sim.current = new VoyageSim({ ...start, destination: info.destination, mode, sail: mode === 'auto' ? 1 : info.sail ?? 1 });
    sim.current.origin = info.origin;
  }
  const s = sim.current;
  s.shipSpeed = fst.speed;
  s.hasNavigator = hasRole(player, 'navigator');
  const cq = useCanvasQuality();
  const env = useRef(makeEnv());
  const follow = useRef(new THREE.Vector3(s.x, 0, s.z));
  const fx = useRef<ShipFx>({ roll: 0, shake: 0, flash: 0 });
  const skipEv = useRef(false);
  const flashEl = useRef<HTMLDivElement>(null);
  const evRef = useRef(p.seaEvent); evRef.current = p.seaEvent;
  const onImpactRef = useRef(p.onEventImpact); onImpactRef.current = p.onEventImpact;
  const onEvEndRef = useRef(p.onEventEnd); onEvEndRef.current = p.onEventEnd;
  const initial = useMemo(() => ({ x: s.x, z: s.z, heading: s.heading }), [s]);

  const report = useCallback((days: number): DayReport => ({ days, x: s.x, z: s.z, heading: s.heading, mode: s.mode, sail: s.sail }), [s]);
  const onDaysRef = useRef(p.onDays); onDaysRef.current = p.onDays;
  const onArriveRef = useRef(p.onArrive); onArriveRef.current = p.onArrive;

  const setMode = (m: NavMode) => {
    s.setMode(m);
    setModeState(m);
    setSail(s.sail);
    writePref(PREF_MODE, m);
    setRouteVer((v) => v + 1);
  };
  const changeScale = (v: TimeScale) => { setTimeScale(v); if (v !== 0) writePref(PREF_TIME, v); };
  const pickDestination = (id: string) => {
    if (id === s.destination && s.mode === 'auto') { setChartOpen(false); return; }
    s.setDestination(id);
    if (s.mode !== 'auto') { s.setMode('auto'); setModeState('auto'); setSail(1); writePref(PREF_MODE, 'auto'); }
    p.onChangeDestination(id);
    setRouteVer((v) => v + 1);
    setChartOpen(false);
  };
  const changeSail = (v: number) => { s.sail = v; setSail(v); };

  // 鍵盤：A/D 或 ←/→ 轉舵；W/S 升降帆；空白鍵暫停；M 切換模式
  const lastScale = useRef<TimeScale>(timeScale === 0 ? 1 : timeScale);
  useEffect(() => { if (timeScale !== 0) lastScale.current = timeScale; }, [timeScale]);
  useEffect(() => {
    const keys = new Set<string>();
    const upd = () => {
      const l = keys.has('a') || keys.has('arrowleft'), r = keys.has('d') || keys.has('arrowright');
      s.rudder = (r ? 1 : 0) - (l ? 1 : 0);
    };
    const down = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT' || modalOpen()) return;
      const k = e.key.toLowerCase();
      if (['a', 'd', 'arrowleft', 'arrowright', 'w', 's', 'arrowup', 'arrowdown'].includes(k)) {
        if (s.mode === 'auto') setMode('manual');
        e.preventDefault();
      }
      if (k === 'w' || k === 'arrowup') changeSail(Math.min(1, s.sail + 0.5));
      if (k === 's' || k === 'arrowdown') changeSail(Math.max(0, s.sail - 0.5));
      if (k === ' ') { e.preventDefault(); setTimeScale((v) => (v === 0 ? lastScale.current : 0)); }
      if (k === 'm') setMode(s.mode === 'auto' ? 'manual' : 'auto');
      keys.add(k); upd();
    };
    const up = (e: KeyboardEvent) => { keys.delete(e.key.toLowerCase()); upd(); };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s]);

  // 測試用鉤子（正式版不含）
  useEffect(() => {
    if (TEST_MODE) {
      (window as unknown as Record<string, unknown>).__voyage = s;
      (window as unknown as Record<string, unknown>).__env = env.current;
    }
  }, [s]);

  const baseWeather = (info.weather as Weather) ?? 'favorable_wind';
  const weather: Weather = p.seaEvent?.kind === 'storm' ? 'storm' : baseWeather;
  const near = s.nearestPort();
  const nearPrompt = near && near.dist < PORT_PROMPT_RADIUS && !s.arrived && !(near.id === info.origin && !s.leftOrigin) ? near : null;
  const eta = Math.ceil(s.etaDays());
  const dest = PORTS[s.destination];
  const ll = toLonLat(s.x, s.z);
  const maxHp = fst.maxHp;
  const rationsLow = player.supplies.rations < eta * rationsPerDay(player);
  const progress = s.mode === 'auto' && s.route ? Math.max(0, Math.min(1, 1 - s.remaining / Math.max(1, s.route.length))) : null;
  const holdRudder = (v: number) => () => { if (s.mode === 'auto') setMode('manual'); s.rudder = v; };
  const releaseRudder = () => { s.rudder = 0; };

  return (
    <div className="ahz-voyage" style={p.hidden ? { visibility: 'hidden' } : undefined}>
      <CanvasBoundary>
      <Canvas
          key={cq.quality}
          frameloop={p.hidden ? 'never' : 'always'}
          className="ahz-canvas"
          camera={{ fov: 50, near: 0.5, far: 2200, position: [0, 30, 50] }}
          dpr={cq.dpr}
          gl={{ antialias: cq.antialias, powerPreference: 'high-performance' }}
        >
          {!p.hidden && cq.monitor}
          <Suspense fallback={null}>
            <Lighting env={env} follow={follow} />
            <Ocean env={env} follow={follow} />
            <Land />
            <PortBeacons destination={s.destination} onPick={pickDestination} />
            <RouteLine sim={sim} version={routeVer} />
            <PlayerShip sim={sim} env={env} shipType={player.fleet[0].type} follow={follow} fx={fx} />
            <FleetEscorts sim={sim} env={env} types={player.fleet.slice(1).map((f) => f.type)} isWater={isWaterWorld} />
            {p.seaEvent && (
              <SeaEventFX
                key={p.seaEvent.id}
                ev={p.seaEvent}
                sim={sim}
                env={env}
                fx={fx}
                skip={skipEv}
                onImpact={() => { const e = evRef.current; if (e) onImpactRef.current(e.kind); }}
                onEnd={() => { const e = evRef.current; if (e) onEvEndRef.current(e.kind); }}
              />
            )}
            <FlashDriver fx={fx} el={flashEl} />
            <Rain env={env} />
            <SimDriver
              sim={sim}
              env={env}
              timeScale={timeScale}
              paused={p.paused || chartOpen || !!p.seaEvent}
              weather={weather}
              onDays={(n) => onDaysRef.current(report(n))}
              onArrive={() => onArriveRef.current(s.destination, report(0))}
              onTick={() => setHudTick((t) => (t + 1) % 1e6)}
            />
            <CameraFollow follow={follow} initial={initial} fleetSize={player.fleet.length} />
          </Suspense>
          <OrbitControls makeDefault enablePan={false} minDistance={14} maxDistance={240} maxPolarAngle={1.38} minPolarAngle={0.25} enableDamping dampingFactor={0.12} />
        </Canvas>
      </CanvasBoundary>

      {/* 上方：航向與日期 */}
      <div className="ahz-top">
        <div className="ahz-panel ahz-route">
          <div className="ahz-kicker">VOYAGE · 航行中</div>
          <div className="ahz-dest">
            航向 <b>{dest?.name}</b>
            <span className="ahz-dim"> · 第 {info.currentDay} 天 · 預計還要 {eta} 天</span>
          </div>
          {progress !== null && (
            <div className="ahz-bar"><i style={{ width: `${Math.round(progress * 100)}%` }} /></div>
          )}
        </div>
        <div className="ahz-top-right">
          <div className="ahz-panel ahz-date">
            {player.date.year} 年 {player.date.month} 月 {player.date.day} 日
            <span className="ahz-dim">　{ll.lat >= 0 ? '北緯' : '南緯'} {Math.abs(ll.lat).toFixed(1)}° {ll.lon >= 0 ? '東經' : '西經'} {Math.abs(ll.lon).toFixed(1)}°</span>
          </div>
          <SystemBar muted={p.isMuted} onToggleMute={p.onToggleMute} onOpenGuide={p.onOpenGuide} onOpenMenu={p.onOpenMenu} />
        </div>
      </div>

      {/* 左側：船況 */}
      <button className="ahz-panel ahz-status ahz-status-btn" onClick={p.onOpenCaptain} aria-label="提督資料與艦隊詳情">
        {player.fleet.length > 1 && <div className="ahz-row"><span>⛵ 艦隊</span><b>{player.fleet.length} 艘</b></div>}
        <div className="ahz-row"><span>🛡 船體</span><b>{fst.hp}/{maxHp}</b></div>
        <div className="ahz-bar small hp"><i style={{ width: `${(fst.hp / maxHp) * 100}%` }} /></div>
        <div className={`ahz-row ${rationsLow ? 'warn' : ''}`}><span>🍞 糧水</span><b>{rationDays(player)} 天</b></div>
        <div className="ahz-row"><span>👥 船員</span><b>{player.crew}</b></div>
        <div className="ahz-row"><span>🎵 士氣</span><b>{player.crewMorale}%</b></div>
        <div className="ahz-row"><span>💰 金幣</span><b>{player.gold.toLocaleString()}</b></div>
        <div className="ahz-weather">{WEATHER_LABEL[weather]}<span className="ahz-dim"> · 風向 {info.windDir}</span></div>
      </button>

      {/* 右上：小海圖 */}
      <button className="ahz-panel ahz-minichart" onClick={() => setChartOpen(true)} aria-label="打開航海圖">
        <SeaChart
          shipLonLat={{ lon: ll.lon, lat: ll.lat, heading: s.heading }}
          route={s.mode === 'auto' ? s.route?.points ?? null : null}
          destination={s.destination}
          view={{ w: ll.lon - 22, e: ll.lon + 22, s: ll.lat - 13, n: ll.lat + 13 }}
          showLabels
        />
        <span className="ahz-chip">🗺 海圖・換目的地</span>
      </button>

      {/* 事件訊息 */}
      {p.eventMessage && !p.seaEvent && <div className="ahz-toast">{p.eventMessage}</div>}
      <div ref={flashEl} className="ahz-flash" style={{ opacity: 0 }} />
      {p.seaEvent && (
        <>
          <div className="ahz-letterbox top" />
          <div className="ahz-letterbox bottom" />
          <div className={`ahz-eventcard k-${p.seaEvent.kind}`}>
            <div className="ahz-kicker">SEA EVENT · 海上事件</div>
            <div className="ttl">{EVENT_INFO[p.seaEvent.kind].title}</div>
            {p.seaEvent.impacted && <div className="txt">{p.seaEvent.text}</div>}
          </div>
          <button className="ahz-skip" onClick={() => { skipEv.current = true; }}>略過 ⏭</button>
        </>
      )}
      {s.grounded > 0 && <div className="ahz-toast warn">⚠ 前方是陸地！請轉舵</div>}

      {/* 靠近港口 */}
      {nearPrompt && (
        <button className="ahz-enter" onClick={() => onArriveRef.current(nearPrompt.id, report(0))}>
          ⚓ 入港：{PORTS[nearPrompt.id].name}
        </button>
      )}

      {/* 下方：操作列 */}
      <div className="ahz-controls">
        <div className="ahz-panel ahz-seg">
          <button className={mode === 'auto' ? 'on' : ''} onClick={() => setMode('auto')}>🧭 自動航行</button>
          <button className={mode === 'manual' ? 'on' : ''} onClick={() => setMode('manual')}>☸ 手動掌舵</button>
        </div>
        <div className="ahz-panel ahz-seg ahz-speed" role="group" aria-label="時間速度">
          <span className="ahz-dim">時間</span>
          {TIME_SCALES.map((v) => (
            <button key={v} className={timeScale === v ? 'on' : ''} onClick={() => changeScale(v)}>{SPEED_LABEL(v)}</button>
          ))}
        </div>
        {mode === 'manual' && (
          <div className="ahz-panel ahz-helm">
            <button
              className="ahz-rudder"
              onPointerDown={holdRudder(-1)} onPointerUp={releaseRudder} onPointerLeave={releaseRudder} onPointerCancel={releaseRudder}
              aria-label="左轉舵"
            >⟲ 左舵</button>
            <div className="ahz-seg ahz-sail">
              {[0, 0.5, 1].map((v) => (
                <button key={v} className={sail === v ? 'on' : ''} onClick={() => changeSail(v)}>{v === 0 ? '收帆' : v === 0.5 ? '半帆' : '滿帆'}</button>
              ))}
            </div>
            <button
              className="ahz-rudder"
              onPointerDown={holdRudder(1)} onPointerUp={releaseRudder} onPointerLeave={releaseRudder} onPointerCancel={releaseRudder}
              aria-label="右轉舵"
            >右舵 ⟳</button>
          </div>
        )}
      </div>

      {/* 航海日誌（可收合） */}
      <div className={`ahz-panel ahz-log ${showLog ? 'open' : ''}`}>
        <button className="ahz-log-head" onClick={() => setShowLog((v) => !v)}>📖 航海日誌 {showLog ? '▾' : '▸'}</button>
        {(showLog ? p.logs.slice(0, 8) : p.logs.slice(0, 1)).map((l) => (
          <div key={l.id} className={`ahz-log-line t-${l.type}`}>{l.text}</div>
        ))}
      </div>

      <div className="ahz-hint">
        {mode === 'auto' ? '拖曳畫面轉視角、滾輪／雙指縮放；點燈塔或海圖換目的地' : '←/→ 或 A/D 轉舵，W/S 升降帆；空白鍵暫停'}
      </div>

      {/* 大海圖 */}
      {chartOpen && (
        <div className="ahz-chart-modal" onClick={() => setChartOpen(false)}>
          <div className="ahz-chart-box" onClick={(e) => e.stopPropagation()}>
            <div className="ahz-chart-head">
              <b>🗺 航海圖</b>
              <span className="ahz-dim">點港口改設目的地（會自動切成自動航行）。時間暫停中。</span>
              <button className="ahz-icon" onClick={() => setChartOpen(false)} aria-label="關閉海圖">✕</button>
            </div>
            <div className="ahz-chart-body">
              <SeaChart
                shipLonLat={{ lon: ll.lon, lat: ll.lat, heading: s.heading }}
                route={s.mode === 'auto' ? s.route?.points ?? null : null}
                destination={s.destination}
                onPickPort={pickDestination}
              />
            </div>
            <div className="ahz-chart-ports">
              {Object.values(PORTS).map((pt) => (
                <button key={pt.id} className={pt.id === s.destination ? 'on' : ''} onClick={() => pickDestination(pt.id)}>{pt.name}</button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

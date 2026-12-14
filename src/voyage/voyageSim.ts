// 航行模擬（不靠 React 狀態，每幀更新）：位置、航向、自動導航、手動掌舵、遊戲日推進。
import { findRoute, isWaterWorld, portAnchor, dayDistance, Route } from '../world/navigation';
import { PORTS } from '../data/gameData';

export type NavMode = 'auto' | 'manual';
export type Weather = 'calm' | 'favorable_wind' | 'headwind' | 'fog' | 'storm';

/** 1x 時一個遊戲日的真實秒數。 */
export const DAY_SECONDS = 5;
export const TIME_SCALES = [0, 0.2, 0.5, 1, 2, 4] as const;
export type TimeScale = (typeof TIME_SCALES)[number];

export const WEATHER_SPEED: Record<Weather, number> = {
  calm: 0.6,
  favorable_wind: 1.2,
  headwind: 0.75,
  fog: 0.85,
  storm: 0.7,
};

export const ARRIVE_RADIUS = 9;
export const PORT_PROMPT_RADIUS = 16;

export interface SimInit {
  x: number;
  z: number;
  heading: number;
  destination: string;
  mode: NavMode;
  sail: number;
}

export class VoyageSim {
  x: number;
  z: number;
  heading: number; // 0 = 往北（-z），順時針為正
  speed = 0; // 世界單位／秒（1x 時）
  destination: string;
  mode: NavMode;
  sail: number;
  rudder = 0; // -1..1（手動）
  route: Route | null = null;
  routeIndex = 1;
  dayClock = 0; // 0..1，到 1 就過一天
  grounded = 0; // 擱淺提示倒數
  remaining = 0; // 自動航線剩餘距離
  arrived = false;
  leftOrigin = false; // 離開出發港夠遠後，才會在出發港顯示「入港」
  origin = '';
  // 外部參數
  shipSpeed = 7;
  hasNavigator = false;
  weather: Weather = 'favorable_wind';

  constructor(init: SimInit) {
    this.x = init.x;
    this.z = init.z;
    this.heading = init.heading;
    this.destination = init.destination;
    this.mode = init.mode;
    this.sail = init.sail;
    if (this.mode === 'auto') this.replan();
  }

  replan() {
    const a = portAnchor(this.destination);
    this.route = findRoute(this.x, this.z, a.x, a.z);
    this.routeIndex = 1;
    this.updateRemaining();
  }

  setDestination(portId: string) {
    this.destination = portId;
    this.arrived = false;
    this.replan();
  }

  setMode(mode: NavMode) {
    this.mode = mode;
    if (mode === 'auto') {
      this.sail = 1;
      this.replan();
    }
  }

  /** 1 天能走的距離（世界單位） */
  dayDist() {
    return dayDistance(this.shipSpeed, this.hasNavigator, WEATHER_SPEED[this.weather]);
  }

  private updateRemaining() {
    const r = this.route;
    if (!r) { this.remaining = 0; return; }
    let d = 0;
    let px = this.x, pz = this.z;
    for (let i = this.routeIndex; i < r.points.length; i++) {
      d += Math.hypot(r.points[i].x - px, r.points[i].z - pz);
      px = r.points[i].x; pz = r.points[i].z;
    }
    this.remaining = d;
  }

  /** 到目的地的直線距離 */
  distanceTo(portId: string) {
    const a = portAnchor(portId);
    return Math.hypot(a.x - this.x, a.z - this.z);
  }

  /** 最近的港口（手動航行時用來提示入港） */
  nearestPort(): { id: string; dist: number } | null {
    let best: { id: string; dist: number } | null = null;
    for (const id of Object.keys(PORTS)) {
      const d = this.distanceTo(id);
      if (!best || d < best.dist) best = { id, dist: d };
    }
    return best;
  }

  /** 預估剩餘天數 */
  etaDays() {
    const dist = this.mode === 'auto' ? this.remaining : this.distanceTo(this.destination) * 1.25;
    return dist / Math.max(1, this.dayDist());
  }

  /**
   * 前進一段時間。gameDt = 真實秒數 × 時間倍速。
   * 回傳這段時間內經過的遊戲天數。
   */
  step(gameDt: number): number {
    if (gameDt <= 0 || this.arrived) return 0;
    const maxSpeed = this.dayDist() / DAY_SECONDS; // 單位／遊戲秒
    let targetSpeed = maxSpeed * this.sail;

    if (this.mode === 'auto' && this.route) {
      const pts = this.route.points;
      let tgt = pts[Math.min(this.routeIndex, pts.length - 1)];
      // 到達航點就換下一個
      while (this.routeIndex < pts.length - 1 && Math.hypot(tgt.x - this.x, tgt.z - this.z) < 4) {
        this.routeIndex++;
        tgt = pts[this.routeIndex];
      }
      const want = Math.atan2(tgt.x - this.x, -(tgt.z - this.z));
      let diff = want - this.heading;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      const turn = Math.sign(diff) * Math.min(Math.abs(diff), 1.6 * gameDt);
      this.heading += turn;
      // 急轉彎時稍微減速
      targetSpeed *= 1 - Math.min(0.5, Math.abs(diff) * 0.35);
      const last = this.routeIndex >= pts.length - 1;
      if (last && Math.hypot(tgt.x - this.x, tgt.z - this.z) < ARRIVE_RADIUS) this.arrived = true;
    } else if (this.mode === 'manual') {
      this.heading += this.rudder * 1.1 * gameDt * (0.35 + 0.65 * Math.min(1, this.speed / Math.max(0.01, maxSpeed)));
    }
    this.heading = ((this.heading % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);

    // 速度慢慢跟上目標
    this.speed += (targetSpeed - this.speed) * Math.min(1, gameDt * 1.2);

    const nx = this.x + Math.sin(this.heading) * this.speed * gameDt;
    const nz = this.z - Math.cos(this.heading) * this.speed * gameDt;
    if (isWaterWorld(nx, nz)) {
      this.x = nx;
      this.z = nz;
    } else if (isWaterWorld(nx, this.z)) {
      this.x = nx;
      this.speed *= 0.6;
      this.grounded = 1.5;
    } else if (isWaterWorld(this.x, nz)) {
      this.z = nz;
      this.speed *= 0.6;
      this.grounded = 1.5;
    } else {
      this.speed = 0;
      this.grounded = 1.5;
    }
    if (this.grounded > 0) this.grounded -= gameDt;
    if (this.mode === 'auto') this.updateRemaining();
    if (!this.leftOrigin && this.origin && this.distanceTo(this.origin) > PORT_PROMPT_RADIUS * 1.6) this.leftOrigin = true;

    this.dayClock += gameDt / DAY_SECONDS;
    let days = 0;
    while (this.dayClock >= 1) {
      this.dayClock -= 1;
      days++;
    }
    return days;
  }
}

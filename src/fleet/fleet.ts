// 艦隊：最多 5 艘船。第 0 艘是旗艦（提督本人指揮），其餘可分派航海士當船長。
// 船員、貨艙、補給都是全艦隊合計；航速看最慢的那艘。
import { PlayerState, FleetShip, ShipRefit, Officer } from '../types/game';
import { SHIPS, OFFICERS, PORTS } from '../data/gameData';

export const MAX_FLEET = 5;
export const NO_REFIT: ShipRefit = { cannonRefit: 0, hullReinforced: false, expandedHold: false };

export const shipDef = (s: FleetShip) => SHIPS[s.type] ?? SHIPS.caravel;
export const shipMaxHp = (s: FleetShip) => Math.floor(shipDef(s).maxHp * (s.refit.hullReinforced ? 1.25 : 1));
export const shipCargo = (s: FleetShip) => Math.floor(shipDef(s).cargo * (s.refit.expandedHold ? 1.35 : 1));
export const shipCannons = (s: FleetShip) => shipDef(s).cannons + s.refit.cannonRefit;

/** 造船廠買新船的價格（初始船款式也能另外買） */
export const buyCost = (type: string) => SHIPS[type]?.cost || 2400;
/** 賣船：新船價的一半，依船況再打折 */
export const sellValue = (s: FleetShip) => Math.floor(buyCost(s.type) * 0.5 * (0.5 + 0.5 * (s.hp / shipMaxHp(s))));

export interface FleetStats {
  count: number;
  hp: number;
  maxHp: number;
  cargo: number;
  maxCrew: number;
  minCrew: number;
  cannons: number;
  speed: number;
  slowest: FleetShip;
}

export function fleetStats(p: PlayerState): FleetStats {
  const f = p.fleet;
  let slowest = f[0];
  for (const s of f) if (shipDef(s).speed < shipDef(slowest).speed) slowest = s;
  return {
    count: f.length,
    hp: f.reduce((a, s) => a + s.hp, 0),
    maxHp: f.reduce((a, s) => a + shipMaxHp(s), 0),
    cargo: f.reduce((a, s) => a + shipCargo(s), 0),
    maxCrew: f.reduce((a, s) => a + shipDef(s).maxCrew, 0),
    minCrew: f.reduce((a, s) => a + shipDef(s).minCrew, 0),
    cannons: f.reduce((a, s) => a + shipCannons(s), 0),
    speed: shipDef(slowest).speed,
    slowest,
  };
}

export const cargoUsed = (p: PlayerState) => Object.values(p.cargo).reduce((a, c) => a + c.count, 0);

/** 每艘船每天吃 1 份糧水 */
export const rationsPerDay = (p: PlayerState) => Math.max(1, p.fleet.length);
export const rationDays = (p: PlayerState) => Math.floor(p.supplies.rations / rationsPerDay(p));

export const officerById = (id: string): Officer | undefined => OFFICERS.find((o) => o.id === id);
/** 艦隊裡有沒有這種職務的航海士（不論在旗艦還是當船長，非戰鬥加成全艦隊共用） */
export const hasRole = (p: PlayerState, role: Officer['role']) => p.hiredOfficers.some((id) => officerById(id)?.role === role);

/** 航海士在哪艘船上：當船長的那艘，否則在旗艦當幕僚 */
export function officerShip(p: PlayerState, officerId: string): string {
  return p.fleet.find((s) => s.captain === officerId)?.uid ?? p.fleet[0].uid;
}
/** 某艘船上的航海士（船長＋旗艦幕僚） */
export function officersOnShip(p: PlayerState, uid: string): Officer[] {
  return p.hiredOfficers.filter((id) => officerShip(p, id) === uid).map(officerById).filter((o): o is Officer => !!o);
}

/** 依各船的水手上限，把全艦隊水手分配到每艘船 */
export function crewShares(p: PlayerState): number[] {
  const caps = p.fleet.map((s) => shipDef(s).maxCrew);
  const total = caps.reduce((a, b) => a + b, 0) || 1;
  const out = caps.map((c) => Math.floor((p.crew * c) / total));
  let left = p.crew - out.reduce((a, b) => a + b, 0);
  for (let i = 0; left > 0; i = (i + 1) % out.length, left--) out[i]++;
  return out;
}

const SHIP_NAMES = ['聖瑪麗亞號', '曙光號', '信天翁號', '海燕號', '金鹿號', '北極星號', '南十字號', '珍珠號', '獵戶號', '藍鯨號', '晨星號', '雷霆號', '白鷗號', '季風號'];
export function newShipName(fleet: FleetShip[]): string {
  const used = new Set(fleet.map((s) => s.name));
  const n = SHIP_NAMES.find((x) => !used.has(x));
  return n ?? `第 ${fleet.length + 1} 艦`;
}
export function newShip(type: string, fleet: FleetShip[], hpRatio = 1): FleetShip {
  const s: FleetShip = { uid: `s${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`, name: newShipName(fleet), type, hp: 0, refit: { ...NO_REFIT }, captain: null };
  s.hp = Math.max(1, Math.floor(shipMaxHp(s) * hpRatio));
  return s;
}

/** 艦隊變小後：船員、貨物超出上限的部分要處理掉 */
export function clampToFleet(p: PlayerState): { player: PlayerState; lostCrew: number; lostCargo: number } {
  const st = fleetStats(p);
  let lostCrew = 0, lostCargo = 0;
  let crew = p.crew;
  if (crew > st.maxCrew) { lostCrew = crew - st.maxCrew; crew = st.maxCrew; }
  const cargo = { ...p.cargo };
  let over = cargoUsed(p) - st.cargo;
  if (over > 0) {
    // 先丟最便宜的貨
    const keys = Object.keys(cargo).sort((a, b) => cargo[a].buyPrice - cargo[b].buyPrice);
    for (const k of keys) {
      if (over <= 0) break;
      const n = Math.min(over, cargo[k].count);
      over -= n; lostCargo += n;
      if (n >= cargo[k].count) delete cargo[k];
      else cargo[k] = { ...cargo[k], count: cargo[k].count - n };
    }
  }
  return { player: { ...p, crew, cargo }, lostCrew, lostCargo };
}

/**
 * 讀檔時轉換：舊格式（只有一艘船：shipType / shipHp / shipRefit）自動變成一艘旗艦的艦隊。
 * 也順手修正不存在的港口、缺少的欄位。
 */
export function migrateSave(raw: Record<string, unknown>, fallback: PlayerState): PlayerState {
  const p = { ...fallback, ...raw } as PlayerState & { shipType?: string; shipHp?: number; shipRefit?: ShipRefit };
  if (!Array.isArray(raw.fleet) || raw.fleet.length === 0) {
    const type = p.shipType && SHIPS[p.shipType] ? p.shipType : 'caravel';
    const flag: FleetShip = { uid: 's1', name: SHIP_NAMES[0], type, hp: 1, refit: { ...NO_REFIT, ...(p.shipRefit ?? {}) }, captain: null };
    flag.hp = Math.max(1, Math.min(shipMaxHp(flag), typeof p.shipHp === 'number' ? p.shipHp : shipMaxHp(flag)));
    p.fleet = [flag];
  }
  delete p.shipType; delete p.shipHp; delete p.shipRefit;
  // 船隻資料健檢
  const hired = new Set(p.hiredOfficers ?? []);
  const usedCaptains = new Set<string>();
  p.fleet = p.fleet.slice(0, MAX_FLEET).map((s, i) => {
    const ship: FleetShip = { ...s, type: SHIPS[s.type] ? s.type : 'caravel', refit: { ...NO_REFIT, ...(s.refit ?? {}) } };
    let cap = i === 0 ? null : s.captain ?? null;
    if (cap && (!hired.has(cap) || usedCaptains.has(cap))) cap = null;
    if (cap) usedCaptains.add(cap);
    ship.captain = cap;
    ship.hp = Math.max(1, Math.min(shipMaxHp(ship), Math.round(s.hp ?? shipMaxHp(ship))));
    return ship;
  });
  if (!PORTS[p.currentPort]) p.currentPort = 'lisbon';
  if (p.sailingInfo && (!PORTS[p.sailingInfo.destination] || !PORTS[p.sailingInfo.origin])) {
    p.sailingInfo = null;
    p.isSailing = false;
  }
  const sup = (p.supplies ?? {}) as Partial<PlayerState['supplies']>;
  p.supplies = { rations: sup.rations ?? 0, ammo: sup.ammo ?? 0, timber: sup.timber ?? 0 };
  p.saveVersion = 2;
  return p;
}

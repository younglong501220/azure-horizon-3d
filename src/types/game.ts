export type Nation = 'Portugal' | 'Spain' | 'England' | 'Netherlands' | 'Ottoman' | 'Independent';

export interface MarketItem {
  id: string;
  name: string;
  category: 'food' | 'luxury' | 'metal' | 'fabric' | 'weapon' | 'spice';
  basePrice: number;
  stock: number;
  isSpecialty?: boolean;
  unlockInvestment?: number; // Requires port investment to unlock
}

export interface Port {
  id: string;
  name: string;
  englishName: string;
  nation: Nation;
  region: 'Iberia' | 'Northern Europe' | 'Mediterranean' | 'Africa' | 'Arabia' | 'India' | 'Southeast Asia' | 'East Asia';
  desc: string;
  xPercent?: number; // 2D 版舊欄位（3D 版不用）
  yPercent?: number;
  market: MarketItem[];
  distances?: Record<string, number>; // 2D 版舊欄位：3D 版航程由 A* 航線自動計算
  investment: number;
}

export interface ShipRefit {
  cannonRefit: number; // additional cannons installed
  hullReinforced: boolean; // +25% max HP
  expandedHold: boolean; // +30% cargo
}

/** 艦隊中的一艘船 */
export interface FleetShip {
  uid: string;
  name: string;
  type: string; // SHIPS 的 id
  hp: number;
  refit: ShipRefit;
  /** 分艦船長（航海士 id）；旗艦由提督本人指揮，固定是 null */
  captain: string | null;
}

export interface ShipType {
  id: string;
  name: string;
  className: string;
  maxHp: number;
  cargo: number;
  maxCrew: number;
  minCrew: number;
  cannons: number;
  speed: number; // knots rating 1-10
  cost: number;
  desc: string;
}

export interface CargoItem {
  count: number;
  buyPrice: number;
  buyPort: string;
}

export interface Officer {
  id: string;
  name: string;
  role: 'first_mate' | 'navigator' | 'gunner' | 'purser';
  roleName: string;
  desc: string;
  salary: number; // hiring cost
  bonusDesc: string;
  avatarSeed: string;
  /** 只在這些港口的酒館出現（不填＝每個港口都有） */
  ports?: string[];
  /** 擔任分艦船長時的海戰加成說明 */
  captainDesc: string;
}

export interface Quest {
  id: string;
  type: 'trade' | 'bounty' | 'discovery';
  title: string;
  desc: string;
  targetPort?: string;
  targetItem?: string;
  targetQuantity?: number;
  targetEnemy?: string;
  rewardGold: number;
  rewardFame: number;
  isCompleted?: boolean;
}

export interface Discovery {
  id: string;
  name: string;
  category: 'historic' | 'geography' | 'creature';
  desc: string;
  fameValue: number;
  foundPort: string;
  imageIcon: string;
}

export interface EnemyShip {
  name: string;
  type: string; // SHIPS 的船種（決定模型大小）
  hp: number;
  maxHp: number;
  crew: number;
  cannons: number;
}

export interface CombatState {
  fleetName: string;
  enemies: EnemyShip[];
}

export interface Supplies {
  rations: number; // 糧水份數：每艘船每天吃 1 份
  ammo: number;    // Cannon rounds
  timber: number;  // Repair materials
}

export interface PlayerState {
  name: string;
  title: string;
  gold: number;
  fame: number;
  date: {
    year: number;
    month: number;
    day: number;
  };
  currentPort: string;
  isSailing: boolean;
  sailingInfo: {
    origin: string;
    destination: string;
    totalDays: number;
    currentDay: number;
    weather: 'calm' | 'favorable_wind' | 'headwind' | 'fog' | 'storm';
    windDir: 'N' | 'NE' | 'E' | 'SE' | 'S' | 'SW' | 'W' | 'NW';
    // 3D 航行狀態（每天存一次）
    x?: number;
    z?: number;
    heading?: number;
    mode?: 'auto' | 'manual';
    sail?: number; // 0 收帆、0.5 半帆、1 滿帆
  } | null;
  /** 艦隊（最多 5 艘）；第 0 艘是旗艦 */
  fleet: FleetShip[];
  crew: number; // 全艦隊水手合計
  saveVersion?: number;
  crewMorale: number; // 0 to 100
  supplies: Supplies;
  cargo: Record<string, CargoItem>;
  hiredOfficers: string[]; // officer IDs
  acceptedQuest: Quest | null;
  completedQuestsCount: number;
  unlockedDiscoveries: string[];
  portInvestments: Record<string, number>;
}

export interface LogMessage {
  id: string;
  time: string;
  text: string;
  type: 'normal' | 'gold' | 'danger' | 'success' | 'combat' | 'rumor';
}

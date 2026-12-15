import React, { useState, useEffect, useRef, lazy, Suspense } from 'react';
import { 
  PlayerState, 
  CombatState, 
  LogMessage, 
  Quest, 
  Discovery, 
  Port 
} from './types/game';
import { PORTS, SHIPS, OFFICERS } from './data/gameData';
import {
  MAX_FLEET, migrateSave, newShip, shipMaxHp, buyCost, sellValue, clampToFleet, fleetStats, hasRole, rationsPerDay, crewShares,
} from './fleet/fleet';
import type { EnemyShip } from './types/game';
import { sound } from './utils/audio';
import { music } from './audio/musicPlayer';
import { REGION_TRACK, TITLE_TRACK } from './data/music';
import { settings, useSettings, guideSeen, markGuideSeen } from './settings/settings';
import { TitleScreen } from './ui/TitleScreen';
import { GuideModal } from './ui/GuideModal';
import { SystemMenu } from './ui/SystemMenu';
import './ui/ui.css';

// Components
import { SeaChart } from './components/SeaChart';
import { portRoute, portAnchor } from './world/navigation';
import type { DayReport, SeaEventState } from './voyage/VoyageScreen';
import type { SeaEventKind } from './voyage/scene/SeaEvents';
import type { PortView } from './port/PortScreen';
import type { BattleEnd } from './battle/BattleScreen';
import { MarketView } from './components/MarketView';
import { TavernView } from './components/TavernView';
import { ShipyardView } from './components/ShipyardView';
import { GuildView } from './components/GuildView';
import { HarborView } from './components/HarborView';
import { CaptainModal } from './components/CaptainModal';
import { TEST_MODE } from './utils/testMode';


const SAVE_KEY = 'azure-horizon-3d-save-v1:player';

// 3D 航行畫面另外載入（檔案較大），主畫面出來後再預先下載
const loadVoyage = () => import('./voyage/VoyageScreen');
const VoyageScreen = lazy(loadVoyage);
const loadPort = () => import('./port/PortScreen');
const BattleScreen = lazy(() => import('./battle/BattleScreen'));
const PortScreen = lazy(loadPort);

const WIND_DIRS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;
type WeatherKind = 'calm' | 'favorable_wind' | 'headwind' | 'fog' | 'storm';
function rollWeather(prev: WeatherKind): WeatherKind {
  if (prev === 'storm' && Math.random() < 0.5) return 'storm';
  if (Math.random() > 0.35 && prev !== 'storm') return prev;
  const r = Math.random();
  return r < 0.45 ? 'favorable_wind' : r < 0.67 ? 'calm' : r < 0.87 ? 'headwind' : 'fog';
}

const INITIAL_PLAYER_STATE: PlayerState = {
  name: '阿爾貝托・卡斯提爾 (Alberto)',
  title: '初級冒險家',
  gold: 2800,
  fame: 180,
  date: { year: 1522, month: 5, day: 20 },
  currentPort: 'lisbon',
  isSailing: false,
  sailingInfo: null,
  fleet: [{ uid: 's1', name: '聖瑪麗亞號', type: 'caravel', hp: 100, refit: { cannonRefit: 0, hullReinforced: false, expandedHold: false }, captain: null }],
  crew: 20,
  saveVersion: 2,
  crewMorale: 85,
  supplies: { rations: 35, ammo: 25, timber: 5 },
  cargo: {},
  hiredOfficers: [],
  acceptedQuest: null,
  completedQuestsCount: 0,
  unlockedDiscoveries: [],
  portInvestments: {}
};

export default function App() {
  const [player, setPlayer] = useState<PlayerState>(() => {
    try {
      const saved = localStorage.getItem(SAVE_KEY);
      if (saved) {
        const raw = JSON.parse(saved) as Record<string, unknown>;
        if (raw.currentPort === '倫敦') raw.currentPort = 'london';
        // 舊存檔（只有一艘船）自動轉成艦隊格式
        return migrateSave(raw, INITIAL_PLAYER_STATE);
      }
    } catch {
      // Ignore
    }
    return INITIAL_PLAYER_STATE;
  });

  const [currentView, setCurrentView] = useState<PortView>('none');
  const [arrivalAnim, setArrivalAnim] = useState(false);
  const [departing, setDeparting] = useState<{ dest: string; days: number } | null>(null);
  const [combatState, setCombatState] = useState<CombatState | null>(null);
  const [isCaptainModalOpen, setIsCaptainModalOpen] = useState(false);
  const [selectedMapDestination, setSelectedMapDestination] = useState<string | null>(null);
  const st = useSettings();
  const isMuted = st.muted;
  const [showTitle, setShowTitle] = useState(true);
  const [hasSave, setHasSave] = useState(() => { try { return !!localStorage.getItem(SAVE_KEY); } catch { return false; } });
  const [menuOpen, setMenuOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [gameOverReason, setGameOverReason] = useState<string | null>(null);
  const [eventMessage, setEventMessage] = useState<string | null>(null);
  const [seaEvent, setSeaEvent] = useState<SeaEventState | null>(null);
  const eventTimer = useRef<number | undefined>(undefined);
  const playerRef = useRef(player);
  playerRef.current = player;

  const showEvent = (msg: string) => {
    setEventMessage(msg);
    window.clearTimeout(eventTimer.current);
    eventTimer.current = window.setTimeout(() => setEventMessage(null), 3800);
  };

  // 自動存檔：狀態有變就存（航行中每過一天存一次位置）
  useEffect(() => {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(player));
    } catch {
      // 儲存空間不足或無痕模式
    }
  }, [player]);

  // 測試用：直接觸發海上事件（正式版不含）
  useEffect(() => {
    if (TEST_MODE) {
      (window as unknown as Record<string, unknown>).__seaEvent = (kind: SeaEventKind) => setSeaEvent({ id: Date.now(), kind, text: '', impacted: false });
      (window as unknown as Record<string, unknown>).__combat = () => combatRef.current();
      (window as unknown as Record<string, unknown>).__player = () => playerRef.current;
      (window as unknown as Record<string, unknown>).__nav = { portRoute, portAnchor };
    }
  }, []);

  // 標題畫面出來後預先下載 3D 港口與航行畫面
  useEffect(() => {
    const t1 = window.setTimeout(() => { loadPort().catch(() => undefined); }, 400);
    const t = window.setTimeout(() => { loadVoyage().catch(() => undefined); }, 1500);
    return () => { window.clearTimeout(t1); window.clearTimeout(t); };
  }, []);

  // 聲音：全部靜音、音效開關、海浪環境音
  useEffect(() => {
    sound.isMuted = isMuted || !st.sfx;
    music.setMuted(isMuted);
    sound.toggleAmbient(st.ambient && !isMuted && !showTitle);
  }, [isMuted, st.sfx, st.ambient, showTitle]);

  // 背景音樂：依所在地區換曲（港口＝港口地區；航行中＝最近港口的地區）
  const sail = player.sailingInfo;
  const musicRegion = (() => {
    if (showTitle) return TITLE_TRACK;
    if (!player.isSailing || !sail) return REGION_TRACK[PORTS[player.currentPort]?.region ?? 'Iberia'];
    if (sail.x === undefined || sail.z === undefined) return REGION_TRACK[PORTS[sail.origin]?.region ?? 'Iberia'];
    let best = sail.origin, bd = Infinity;
    for (const id of Object.keys(PORTS)) {
      const a = portAnchor(id);
      const d = (a.x - sail.x) ** 2 + (a.z - sail.z) ** 2;
      if (d < bd) { bd = d; best = id; }
    }
    return REGION_TRACK[PORTS[best].region];
  })();
  useEffect(() => { music.init(); }, []);
  useEffect(() => { music.setScene(musicRegion); }, [musicRegion]);
  useEffect(() => {
    if (TEST_MODE) (window as unknown as Record<string, unknown>).__music = music;
  }, []);

  const [logs, setLogs] = useState<LogMessage[]>([
    {
      id: 'init-1',
      time: '1522-05-20 08:00',
      text: '⚓ 歡迎來到《蔚藍航路》！你身處葡萄牙里斯本港，揚帆啟航探索未知海域吧！',
      type: 'gold'
    }
  ]);

  // Helper to append log entry
  const addLog = (text: string, type: 'normal' | 'gold' | 'danger' | 'success' | 'combat' | 'rumor' = 'normal') => {
    const timeStr = `${player.date.year}-${String(player.date.month).padStart(2, '0')}-${String(player.date.day).padStart(2, '0')}`;
    const newEntry: LogMessage = {
      id: `${Date.now()}-${Math.random()}`,
      time: timeStr,
      text,
      type
    };
    setLogs((prev) => [newEntry, ...prev.slice(0, 49)]);
  };

  // Sound and ambient controls
  const handleToggleMute = () => settings.set({ muted: !isMuted });
  const openGuide = () => setGuideOpen(true);
  const openMenu = () => setMenuOpen(true);
  const closeGuide = () => { setGuideOpen(false); markGuideSeen(); };

  const startGame = (fresh: boolean) => {
    if (fresh) resetGame();
    setShowTitle(false);
    setHasSave(true);
    // 第一次玩：自動打開說明
    if (!guideSeen()) setGuideOpen(true);
  };

  // Auto-save progress
  const saveGame = () => {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(player));
      addLog('💾 航海進度已妥善存檔至本地紀錄中。', 'success');
    } catch {
      addLog('⚠️ 存檔失敗，請確認瀏覽器儲存空間。', 'danger');
    }
  };

  const resetGame = () => {
    localStorage.removeItem(SAVE_KEY);
    setPlayer(INITIAL_PLAYER_STATE);
    setCombatState(null);
    setIsCaptainModalOpen(false);
    setCurrentView('none');
    addLog('🔄 重新開啟了一段嶄新的航海傳奇生涯！', 'gold');
  };

  // 1. Market handlers
  const handleBuyGoods = (itemId: string, itemName: string, unitPrice: number, count: number) => {
    const totalCost = unitPrice * count;
    if (player.gold < totalCost) return;

    sound.playCoin();
    setPlayer((prev) => {
      const port = PORTS[prev.currentPort];
      const existing = prev.cargo[itemName] || { count: 0, buyPrice: unitPrice, buyPort: port.name };
      const newTotalCount = existing.count + count;
      const weightedPrice = Math.round((existing.buyPrice * existing.count + unitPrice * count) / newTotalCount);

      return {
        ...prev,
        gold: prev.gold - totalCost,
        cargo: {
          ...prev.cargo,
          [itemName]: {
            count: newTotalCount,
            buyPrice: weightedPrice,
            buyPort: port.name
          }
        }
      };
    });

    addLog(`在交易所購入了 ${count} 箱【${itemName}】，總計花費 ${totalCost.toLocaleString()} G。`, 'gold');
  };

  const handleSellGoods = (itemName: string, unitPrice: number, count: number) => {
    const cargo = player.cargo[itemName];
    if (!cargo || cargo.count < count) return;

    const totalIncome = unitPrice * count;
    sound.playCoin();

    setPlayer((prev) => {
      const nextCargo = { ...prev.cargo };
      const current = nextCargo[itemName];
      if (current.count <= count) {
        delete nextCargo[itemName];
      } else {
        nextCargo[itemName] = { ...current, count: current.count - count };
      }

      return {
        ...prev,
        gold: prev.gold + totalIncome,
        cargo: nextCargo
      };
    });

    const profitUnit = unitPrice - cargo.buyPrice;
    const profitText = profitUnit >= 0 ? `每箱淨賺 +${profitUnit} G` : `折價虧損 ${profitUnit} G`;
    addLog(`成功售出 ${count} 箱【${itemName}】，收得金幣 ${totalIncome.toLocaleString()} G (${profitText})！`, 'success');
  };

  const handleInvestPort = (amount: number) => {
    if (player.gold < amount) return;
    setPlayer((prev) => {
      const currentInv = prev.portInvestments[prev.currentPort] || 0;
      return {
        ...prev,
        gold: prev.gold - amount,
        fame: prev.fame + 50,
        portInvestments: {
          ...prev.portInvestments,
          [prev.currentPort]: currentInv + amount
        }
      };
    });
    addLog(`對【${PORTS[player.currentPort].name}】投資了 ${amount.toLocaleString()} G，商港發展繁榮度提升！聲望 +50。`, 'gold');
  };

  // 2. Tavern handlers
  const handleTreatDrinks = () => {
    setPlayer((prev) => ({
      ...prev,
      gold: Math.max(0, prev.gold - 60),
      crewMorale: Math.min(100, prev.crewMorale + 15)
    }));
    addLog('請全酒館好漢豪飲大麥酒！船員們放聲歌唱，全船士氣大幅提升至 ' + Math.min(100, player.crewMorale + 15) + '%！', 'gold');
  };

  const handleRecruitCrew = (count: number) => {
    const cost = count * 25;
    setPlayer((prev) => ({
      ...prev,
      gold: prev.gold - cost,
      crew: prev.crew + count
    }));
    addLog(`在酒館成功招募了 ${count} 名身強體壯的水手入伍服役！`, 'normal');
  };

  const handleHireOfficer = (officerId: string) => {
    const officer = OFFICERS.find((o) => o.id === officerId);
    if (!officer || player.gold < officer.salary) return;

    setPlayer((prev) => ({
      ...prev,
      gold: prev.gold - officer.salary,
      fame: prev.fame + 80,
      hiredOfficers: [...prev.hiredOfficers, officerId]
    }));
    addLog(`🎉 成功禮聘【${officer.name}】加入船隊擔任 ${officer.roleName}！`, 'success');
  };

  const handleDiceGameResult = (wager: number, winAmount: number, isWin: boolean) => {
    setPlayer((prev) => ({
      ...prev,
      gold: isWin ? prev.gold + (winAmount - wager) : prev.gold - wager,
      crewMorale: isWin ? Math.min(100, prev.crewMorale + 5) : Math.max(10, prev.crewMorale - 2)
    }));
    if (isWin) {
      addLog(`在酒館骰子賭局中大顯身手，贏得了 ${winAmount} G！`, 'gold');
    }
  };

  // 3. Shipyard handlers
  /** 修理：uid 指定一艘，'all' 修全艦隊 */
  const handleRepairShip = (uid: string, cost: number, useTimber: boolean) => {
    const targets = player.fleet.filter((sh) => uid === 'all' || sh.uid === uid);
    const missing = targets.reduce((a, sh) => a + Math.max(0, shipMaxHp(sh) - sh.hp), 0);
    if (missing <= 0) return;
    const timberNeeded = Math.ceil(missing / 15);
    if (useTimber ? player.supplies.timber < timberNeeded : player.gold < cost) return;
    setPlayer((prev) => ({
      ...prev,
      gold: useTimber ? prev.gold : prev.gold - cost,
      supplies: useTimber ? { ...prev.supplies, timber: Math.max(0, prev.supplies.timber - timberNeeded) } : prev.supplies,
      fleet: prev.fleet.map((sh) => (uid === 'all' || sh.uid === uid ? { ...sh, hp: shipMaxHp(sh) } : sh)),
    }));
    const who = uid === 'all' ? '全艦隊' : `【${targets[0].name}】`;
    addLog(useTimber ? `使用 ${timberNeeded} 塊備用硬木板，${who}船體耐久完全恢復！` : `造船廠師傅檢修完畢，${who}船體耐久完全恢復！`, 'success');
  };

  /** 造船廠買船：加入艦隊（最多 5 艘） */
  const handleBuyShip = (shipId: string) => {
    const def = SHIPS[shipId];
    const cost = buyCost(shipId);
    if (!def || player.gold < cost || player.fleet.length >= MAX_FLEET) return;
    const ship = newShip(shipId, player.fleet);
    setPlayer((prev) => ({ ...prev, gold: prev.gold - cost, fame: prev.fame + 200, fleet: [...prev.fleet, ship] }));
    addLog(`🎉 新船【${ship.name}】（${def.name}）下水，加入艦隊！目前艦隊 ${player.fleet.length + 1} 艘。`, 'gold');
  };

  const handleSellShip = (uid: string) => {
    const ship = player.fleet.find((sh) => sh.uid === uid);
    if (!ship || player.fleet.length <= 1) return;
    const value = sellValue(ship);
    const res = clampToFleet({ ...player, fleet: player.fleet.filter((sh) => sh.uid !== uid) });
    setPlayer((prev) => {
      const r = clampToFleet({ ...prev, fleet: prev.fleet.filter((sh) => sh.uid !== uid) });
      return { ...r.player, gold: prev.gold + value };
    });
    addLog(`💰 賣掉了【${ship.name}】，收入 ${value.toLocaleString()} G。${res.lostCrew ? `多出的 ${res.lostCrew} 名水手離隊。` : ''}${res.lostCargo ? `貨艙不足，${res.lostCargo} 箱貨物折價出清。` : ''}`, 'gold');
  };

  /** 換旗艦：把這艘移到第一位，原本的船長回旗艦當幕僚 */
  const handleSetFlagship = (uid: string) => {
    const ship = player.fleet.find((sh) => sh.uid === uid);
    if (!ship || player.fleet[0].uid === uid) return;
    setPlayer((prev) => {
      const t = prev.fleet.find((sh) => sh.uid === uid)!;
      return { ...prev, fleet: [{ ...t, captain: null }, ...prev.fleet.filter((sh) => sh.uid !== uid)] };
    });
    addLog(`🚩 提督將旗艦改為【${ship.name}】！`, 'gold');
  };

  /** 分派船長：officerId 為 null 表示讓該船由水手長代理 */
  const handleAssignCaptain = (uid: string, officerId: string | null) => {
    setPlayer((prev) => ({
      ...prev,
      fleet: prev.fleet.map((sh, i) => {
        if (i === 0) return sh;
        if (sh.uid === uid) return { ...sh, captain: officerId };
        if (officerId && sh.captain === officerId) return { ...sh, captain: null };
        return sh;
      }),
    }));
    const ship = player.fleet.find((sh) => sh.uid === uid);
    const off = officerId ? OFFICERS.find((o) => o.id === officerId) : null;
    if (ship) addLog(off ? `🧭 任命【${off.name}】擔任【${ship.name}】船長。` : `【${ship.name}】改由水手長代理指揮。`, 'normal');
  };

  const handleUpgradeRefit = (uid: string, type: 'hull' | 'cannon' | 'hold', cost: number) => {
    if (player.gold < cost) return;
    setPlayer((prev) => ({
      ...prev,
      gold: prev.gold - cost,
      fleet: prev.fleet.map((sh) => {
        if (sh.uid !== uid) return sh;
        const refit = { ...sh.refit };
        if (type === 'hull') refit.hullReinforced = true;
        else if (type === 'cannon') refit.cannonRefit += 4;
        else refit.expandedHold = true;
        const next = { ...sh, refit };
        if (type === 'hull') next.hp = Math.min(shipMaxHp(next), sh.hp + Math.floor(shipMaxHp(next) - shipMaxHp(sh)));
        return next;
      }),
    }));
    const ship = player.fleet.find((sh) => sh.uid === uid);
    addLog(`造船廠完成了【${ship?.name ?? ''}】的改裝工程！`, 'success');
  };

  // 4. Guild handlers
  const handleAcceptQuest = (quest: Quest) => {
    setPlayer((prev) => ({
      ...prev,
      acceptedQuest: quest
    }));
    addLog(`接取了總督府懸賞公會委託：【${quest.title}】！`, 'gold');
  };

  const handleSubmitQuest = () => {
    if (!player.acceptedQuest) return;
    const q = player.acceptedQuest;

    setPlayer((prev) => {
      const nextCargo = { ...prev.cargo };
      // Deduct target items if trade quest
      if (q.id === 'spice_fever') {
        let need = 12;
        if ((nextCargo['馬拉巴爾黑胡椒']?.count || 0) >= need) {
          nextCargo['馬拉巴爾黑胡椒'].count -= need;
        } else {
          const avail = nextCargo['馬拉巴爾黑胡椒']?.count || 0;
          if (nextCargo['馬拉巴爾黑胡椒']) delete nextCargo['馬拉巴爾黑胡椒'];
          need -= avail;
          if (nextCargo['班達肉豆蔻']) nextCargo['班達肉豆蔻'].count -= need;
        }
      } else if (q.id === 'london_luxury') {
        let need = 5;
        if ((nextCargo['蒔繪漆器']?.count || 0) >= need) {
          nextCargo['蒔繪漆器'].count -= need;
        } else {
          const avail = nextCargo['蒔繪漆器']?.count || 0;
          if (nextCargo['蒔繪漆器']) delete nextCargo['蒔繪漆器'];
          need -= avail;
          if (nextCargo['熱那亞天鵝絨']) nextCargo['熱那亞天鵝絨'].count -= need;
        }
      } else if (q.id === 'ivory_trade') {
        if (nextCargo['精雕象牙']) nextCargo['精雕象牙'].count -= 8;
      }

      return {
        ...prev,
        gold: prev.gold + q.rewardGold,
        fame: prev.fame + q.rewardFame,
        acceptedQuest: null,
        completedQuestsCount: prev.completedQuestsCount + 1,
        cargo: nextCargo
      };
    });

    addLog(`🎉 圓滿達成公會委託！領取王室懸賞賞金 ${q.rewardGold.toLocaleString()} G，聲望上升 ${q.rewardFame} 點！`, 'success');
  };

  const handleAppraiseDiscovery = (discovery: Discovery) => {
    setPlayer((prev) => ({
      ...prev,
      fame: prev.fame + discovery.fameValue,
      gold: prev.gold + discovery.fameValue * 4,
      unlockedDiscoveries: [...prev.unlockedDiscoveries, discovery.id]
    }));
    addLog(`🏛️ 向各國皇家學者呈報了古代奇蹟【${discovery.name}】！獲得王室獎賞 ${discovery.fameValue * 4} G 及 ${discovery.fameValue} 點聲望！`, 'gold');
  };

  // 5. Harbor & Sailing handlers
  const handleBuySupplies = (rationsDays: number, ammoCount: number, timberCount: number, totalCost: number) => {
    if (player.gold < totalCost) return;
    setPlayer((prev) => ({
      ...prev,
      gold: prev.gold - totalCost,
      supplies: {
        rations: prev.supplies.rations + rationsDays,
        ammo: prev.supplies.ammo + ammoCount,
        timber: prev.supplies.timber + timberCount
      }
    }));
    addLog(`採購了遠洋補給物資 (淡水糧草 +${rationsDays} 天, 砲彈 +${ammoCount}, 木材 +${timberCount})。`, 'normal');
  };

  const handleSetSail = (destinationPortId: string, totalDays: number) => {
    setPlayer((prev) => ({
      ...prev,
      isSailing: true,
      sailingInfo: {
        origin: prev.currentPort,
        destination: destinationPortId,
        totalDays,
        currentDay: 0,
        weather: 'favorable_wind',
        windDir: 'SE',
        mode: undefined,
        sail: 1
      }
    }));
    addLog(`⛵ 旗艦拔錨啟航！全艦向目標港口【${PORTS[destinationPortId].name}】全速航行！預計航程 ${totalDays} 天。`, 'gold');
  };

  const combatRef = useRef<() => void>(() => undefined);
  const handleTriggerCombat = () => {
    // 敵方艦隊規模跟著我方艦隊大小走（1 艘船只會遇到 1 艘海盜）
    const n = player.fleet.length;
    const count = n <= 1 ? 1 : n <= 3 ? 1 + Math.floor(Math.random() * 2) : 2 + Math.floor(Math.random() * 2);
    const TEMPLATES: Array<Omit<EnemyShip, 'maxHp'>> = [
      { name: '巴巴里海盜巡防艦', type: 'frigate', cannons: 14, hp: 160, crew: 45 },
      { name: '西印度掠奪者', type: 'galleon', cannons: 20, hp: 240, crew: 75 },
      { name: '黑旗私掠船「復仇號」', type: 'frigate', cannons: 18, hp: 210, crew: 60 },
      { name: '海盜快船', type: 'caravel', cannons: 8, hp: 110, crew: 30 },
      { name: '海盜武裝商船', type: 'carrack', cannons: 12, hp: 180, crew: 50 },
    ];
    const leaders = ['「紅鬍子」', '「獨臂」馬可', '「海蛇」薩利姆', '「黑寡婦」伊莎', '「鐵錨」漢斯'];
    // 我方火力越強，遇到的海盜也越兇（只有初始小船時維持 2D 版的強度）
    const power = fleetStats(player).cannons;
    const scale = Math.max(1, Math.min(3.2, power / 30));
    const enemies: EnemyShip[] = [];
    for (let i = 0; i < count; i++) {
      const t = TEMPLATES[Math.floor(Math.random() * (i === 0 ? 3 : TEMPLATES.length))];
      const hp = Math.round(t.hp * scale);
      const name = `${scale >= 1.8 ? '重武裝' : ''}${t.name}${i === 0 ? '' : '（僚艦）'}`;
      enemies.push({ ...t, name, hp, maxHp: hp, cannons: Math.round(t.cannons * Math.min(scale, 2.6)), crew: Math.round(t.crew * Math.min(scale, 2.2)) });
    }
    const fleetName = count > 1 ? `海盜頭目${leaders[Math.floor(Math.random() * leaders.length)]}的艦隊` : enemies[0].name;
    setCombatState({ fleetName, enemies });
    addLog(`⚔️ 警報！遭遇【${fleetName}】${count > 1 ? `（${count} 艘）` : ''}攔截突襲！進入海上砲戰！`, 'combat');
  };

  combatRef.current = handleTriggerCombat;

  // Combat Turn Resolution
  // 3D 航行：每過一天（可能一次好幾天，例如 4x 快轉時）
  const handleVoyageDays = (r: DayReport) => {
    const cur = playerRef.current;
    if (!cur.sailingInfo || r.days <= 0) return;
    let weather = cur.sailingInfo.weather as WeatherKind;
    let windDir = cur.sailingInfo.windDir;
    // 一批天數裡最多觸發一個事件（事件會播動畫，期間時間暫停）
    let ev: SeaEventKind | null = null;
    for (let d = 0; d < r.days; d++) {
      weather = rollWeather(weather);
      if (Math.random() < 0.3) windDir = WIND_DIRS[Math.floor(Math.random() * WIND_DIRS.length)];
      if (ev || seaEvent || combatState) continue;
      const day = cur.sailingInfo.currentDay + d + 1;
      const roll = Math.random();
      if (roll < 0.07 && day > 1) ev = 'pirate';
      else if (roll < 0.12) ev = 'storm';
      else if (roll < 0.17) ev = 'dolphins';
      else if (roll < 0.21) ev = 'flotsam';
      else if (roll < 0.24) ev = 'sharks';
      else if (roll < 0.26 && day > 2) ev = 'kraken';
    }
    if (ev === 'storm') weather = 'storm';

    setPlayer((prev) => {
      if (!prev.sailingInfo) return prev;
      let { rations } = prev.supplies;
      let crew = prev.crew;
      let morale = prev.crewMorale;
      let { year: y, month: m, day: dd } = prev.date;
      const hasPedro = hasRole(prev, 'first_mate');
      const eat = rationsPerDay(prev); // 每艘船每天 1 份
      for (let d = 0; d < r.days; d++) {
        rations = Math.max(0, rations - eat);
        morale = Math.max(10, morale - (hasPedro ? 1 : 2));
        if (rations <= 0) {
          crew -= Math.min(crew, 2 * eat);
          morale = Math.max(5, morale - 10);
        }
        dd += 1;
        if (dd > 30) { dd = 1; m += 1; if (m > 12) { m = 1; y += 1; } }
      }
      if (crew <= 0) {
        setGameOverReason('船上淡水糧草耗盡引發全艦壞血病，無人操舵，旗艦失事沉沒於茫茫大海...');
      }
      return {
        ...prev,
        date: { year: y, month: m, day: dd },
        crew,
        crewMorale: morale,
        supplies: { ...prev.supplies, rations },
        sailingInfo: {
          ...prev.sailingInfo,
          currentDay: prev.sailingInfo.currentDay + r.days,
          weather,
          windDir,
          x: r.x,
          z: r.z,
          heading: r.heading,
          mode: r.mode,
          sail: r.sail
        }
      };
    });

    if (ev) {
      setSeaEvent({ id: Date.now(), kind: ev, text: '', impacted: false });
      if (ev === 'pirate') sound.playCannon();
    }
  };

  // 事件動畫播到「命中」那一刻才結算效果
  const handleSeaEventImpact = (kind: SeaEventKind) => {
    const cur = playerRef.current;
    const hasMaria = hasRole(cur, 'navigator');
    const hasPedro = hasRole(cur, 'first_mate');
    let text = '';
    if (kind === 'storm') {
      // 每艘船各自挨浪
      const dmgs = cur.fleet.map(() => (hasMaria ? 8 + Math.floor(Math.random() * 6) : Math.floor(Math.random() * 20) + 15));
      const total = dmgs.reduce((a, b) => a + b, 0);
      setPlayer((prev) => ({ ...prev, fleet: prev.fleet.map((sh, i) => ({ ...sh, hp: Math.max(1, sh.hp - (dmgs[i] ?? 0)) })) }));
      const who = cur.fleet.length > 1 ? `全艦隊 ${cur.fleet.length} 艘共受損 ${total}` : `船體受損 ${total}`;
      text = `巨浪重重拍上甲板！${who}${hasMaria ? '（航海士穩住航向，損害減輕）' : ''}`;
      addLog(`⛈️ 巨浪猛烈拍擊船身！${who}！`, 'danger');
      sound.playCannon();
    } else if (kind === 'dolphins') {
      setPlayer((prev) => ({ ...prev, crewMorale: Math.min(100, prev.crewMorale + 10) }));
      text = '成群海豚在船首跳躍領航，水手們歡呼！士氣 +10%';
      addLog('🐬 蔚藍海豚伴隨船首跳躍，水手群情振奮！士氣 +10%！', 'success');
      sound.playSail();
    } else if (kind === 'flotsam') {
      const g = 350 + Math.floor(Math.random() * 450);
      setPlayer((prev) => ({ ...prev, gold: prev.gold + g }));
      text = `撈起沉船漂流的木桶與寶箱，拾獲 ${g} G！`;
      addLog(`📦 撈起遠洋沈船漂流箱！拾獲貴重金幣 ${g} G！`, 'gold');
      sound.playCoin();
    } else if (kind === 'sharks') {
      const m = hasPedro ? 3 : 8;
      setPlayer((prev) => ({ ...prev, crewMorale: Math.max(5, prev.crewMorale - m) }));
      text = `鯊魚群繞著船打轉，水手們心驚膽戰，士氣 -${m}%${hasPedro ? '（佩德羅喝令穩住軍心）' : ''}`;
      addLog(`🦈 鯊魚群包圍船隻繞行，士氣 -${m}%。`, 'danger');
      sound.playSail();
    } else if (kind === 'kraken') {
      const dmg = Math.floor((Math.floor(Math.random() * 18) + 18) * (hasPedro ? 0.6 : 1));
      const lost = hasPedro ? Math.floor(Math.random() * 2) : Math.floor(Math.random() * 3) + 1;
      // 海怪纏住的是旗艦
      setPlayer((prev) => ({ ...prev, fleet: prev.fleet.map((sh, i) => (i === 0 ? { ...sh, hp: Math.max(1, sh.hp - dmg) } : sh)), crew: Math.max(1, prev.crew - lost), fame: prev.fame + 60 }));
      text = `巨大觸手捲住旗艦！船體受損 ${dmg}、船員落海 ${lost} 人。砲手開火擊退海怪，聲望 +60`;
      addLog(`🐙 觸手海怪襲擊！船體 -${dmg}、船員 -${lost}，終於擊退海怪，聲望 +60。`, 'danger');
      sound.playCannon();
    } else if (kind === 'pirate') {
      text = '黑旗海盜船全速逼近，砲門已經打開——準備迎戰！';
    }
    setSeaEvent((e) => (e ? { ...e, text, impacted: true } : e));
  };

  const handleSeaEventEnd = (kind: SeaEventKind) => {
    setSeaEvent(null);
    if (kind === 'pirate') handleTriggerCombat();
  };

  // 即時海戰結束：沿用 2D 版的獎勵
  const handleBattleEnd = (r: BattleEnd) => {
    const enemy = combatState?.fleetName ?? '海盜船';
    setCombatState(null);
    if (r.kind === 'defeat') {
      setGameOverReason('艦隊在激烈的海戰砲火中全數沉沒，你的航海傳奇在此落幕...');
      return;
    }
    const prev = playerRef.current;
    const sunkNames = prev.fleet.filter((sh) => r.ships.find((x) => x.uid === sh.uid)?.sunk).map((sh) => sh.name);
    let fleet = prev.fleet
      .filter((sh) => !r.ships.find((x) => x.uid === sh.uid)?.sunk)
      .map((sh) => { const x = r.ships.find((y) => y.uid === sh.uid); return x ? { ...sh, hp: Math.max(1, x.hp) } : sh; });
    // 旗艦沉了：下一艘接任旗艦
    if (fleet.length && fleet[0].uid !== prev.fleet[0].uid) fleet[0] = { ...fleet[0], captain: null };
    // 奪下的船：艦隊有空位就編入（船況很差），否則拆賣
    const joined: string[] = [];
    let soldCaptured = 0;
    for (const c of r.captured) {
      if (fleet.length < MAX_FLEET) {
        const ns = newShip(c.type, fleet, 0.3);
        fleet = [...fleet, ns];
        joined.push(ns.name);
      } else soldCaptured += Math.floor(buyCost(c.type) * 0.25);
    }
    const next = clampToFleet({
      ...prev, fleet, crew: r.playerCrew, gold: prev.gold + r.loot + soldCaptured, fame: prev.fame + r.fame,
      supplies: r.loot > 0 ? { ...prev.supplies, ammo: prev.supplies.ammo + 10 } : prev.supplies,
    });
    setPlayer(next.player);
    if (r.kind === 'victory' || r.kind === 'capture') addLog(`🎉 大捷！擊敗【${enemy}】！搜括戰利品獲得 ${r.loot.toLocaleString()} G 及 ${r.fame} 聲望！`, 'success');
    else if (r.kind === 'escape') addLog('💨 艦隊藉助順風甩開了海盜的追擊，繼續航行！', 'success');
    else addLog(`🏳 【${enemy}】受創逃走，我們繼續航行。`, 'normal');
    if (joined.length) addLog(`🏴 跳幫奪下的敵船編入艦隊：${joined.join('、')}（船況很差，記得進港修理）。`, 'gold');
    if (soldCaptured) addLog(`🏴 艦隊已滿 ${MAX_FLEET} 艘，奪來的船拆賣換得 ${soldCaptured.toLocaleString()} G。`, 'gold');
    if (sunkNames.length) addLog(`☠️ 我方【${sunkNames.join('、')}】在海戰中沉沒……`, 'danger');
    if (next.lostCargo) addLog(`📦 貨艙變小，${next.lostCargo} 箱貨物只好丟進海裡。`, 'danger');
  };

  // 入港（自動航行抵達目的地，或手動開到任何港口旁按「入港」）
  const handleVoyageArrive = (portId: string) => {
    const destPort = PORTS[portId];
    if (!destPort) return;
    sound.playBell();
    setPlayer((prev) => ({
      ...prev,
      isSailing: false,
      currentPort: portId,
      sailingInfo: null
    }));
    setCurrentView('none');
    setArrivalAnim(true);
    setEventMessage(null);
    addLog(`⛵ 船隊順利靠岸！抵達傳奇港灣【${destPort.name}】！入港整休！`, 'success');
  };

  const handleChangeDestination = (portId: string) => {
    setPlayer((prev) => (prev.sailingInfo ? { ...prev, sailingInfo: { ...prev.sailingInfo, destination: portId } } : prev));
    addLog(`🧭 變更航向，改往【${PORTS[portId].name}】。`, 'normal');
  };

  return (
    <div className="flex flex-col h-screen w-screen overflow-hidden bg-[#0c141e] text-[#e0e6ed] select-none font-sans">
      {/* 標題畫面 */}
      {showTitle && (
        <TitleScreen
          player={player}
          hasSave={hasSave}
          muted={isMuted}
          onToggleMute={handleToggleMute}
          onContinue={() => startGame(false)}
          onNewGame={() => startGame(true)}
          onOpenGuide={openGuide}
          onOpenMenu={openMenu}
        />
      )}

      {/* 3D 港口（全畫面） */}
      {!showTitle && !player.isSailing && (
        <Suspense
          fallback={
            <div className="fixed inset-0 z-20 flex flex-col items-center justify-center bg-[#0b2234] text-amber-200 gap-3">
              <div className="text-4xl animate-bounce">⚓</div>
              <div className="text-sm">正在進港…</div>
            </div>
          }
        >
          <PortScreen
            player={player}
            view={currentView}
            onView={(v) => { if (v !== 'none') sound.playSail(); setCurrentView(v); }}
            arrival={arrivalAnim}
            onArrivalDone={() => setArrivalAnim(false)}
            departing={departing}
            onDepartDone={() => {
              if (departing) handleSetSail(departing.dest, departing.days);
              setDeparting(null);
            }}
            logs={logs}
            isMuted={isMuted}
            onToggleMute={handleToggleMute}
            onOpenGuide={openGuide}
            onOpenMenu={openMenu}
            onOpenCaptain={() => setIsCaptainModalOpen(true)}
            panel={
              <>
              {currentView === 'market' && (
                <MarketView
                  player={player}
                  onBuy={handleBuyGoods}
                  onSell={handleSellGoods}
                  onInvest={handleInvestPort}
                />
              )}

              {currentView === 'tavern' && (
                <TavernView
                  player={player}
                  onTreatDrinks={handleTreatDrinks}
                  onRecruitCrew={handleRecruitCrew}
                  onHireOfficer={handleHireOfficer}
                  onDiceGameResult={handleDiceGameResult}
                />
              )}

              {currentView === 'shipyard' && (
                <ShipyardView
                  player={player}
                  onRepair={handleRepairShip}
                  onBuyShip={handleBuyShip}
                  onSellShip={handleSellShip}
                  onSetFlagship={handleSetFlagship}
                  onAssignCaptain={handleAssignCaptain}
                  onUpgradeRefit={handleUpgradeRefit}
                />
              )}

              {currentView === 'guild' && (
                <GuildView
                  player={player}
                  onAcceptQuest={handleAcceptQuest}
                  onSubmitQuest={handleSubmitQuest}
                  onAppraiseDiscovery={handleAppraiseDiscovery}
                />
              )}

              {currentView === 'harbor' && (
                <HarborView
                  player={player}
                  onBuySupplies={handleBuySupplies}
                  onSetSail={(dest, days) => { setCurrentView('none'); setDeparting({ dest, days }); }}
                  onSelectMapDestination={(portId) => setSelectedMapDestination(portId)}
                  selectedDestination={selectedMapDestination}
                />
              )}

              {currentView === 'map' && (
                <div className="flex flex-col h-full min-h-[360px] space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="font-bold font-cinzel text-amber-200 text-sm">
                      蔚藍航路・十六世紀全球航路全圖 (World Chart)
                    </h3>
                    <span className="text-xs text-slate-400 font-mono">
                      點港口看航線與預估天數（到碼頭出港即可啟航）
                    </span>
                  </div>
                  <div className="flex-1 w-full rounded-lg overflow-hidden border border-[#c5a059]/40">
                    <SeaChart
                      currentPort={player.currentPort}
                      destination={selectedMapDestination}
                      route={selectedMapDestination && selectedMapDestination !== player.currentPort ? portRoute(player.currentPort, selectedMapDestination)?.points ?? null : null}
                      onPickPort={(portId) => setSelectedMapDestination(portId)}
                    />
                  </div>
                </div>
              )}
              </>
            }
          />
        </Suspense>
      )}

      {/* 3D 航行（全畫面） */}
      {!showTitle && player.isSailing && player.sailingInfo && (
        <Suspense
          fallback={
            <div className="fixed inset-0 z-30 flex flex-col items-center justify-center bg-[#0b2234] text-amber-200 gap-3">
              <div className="text-4xl animate-bounce">⛵</div>
              <div className="text-sm">正在準備海圖與船隻…</div>
            </div>
          }
        >
          <VoyageScreen
            player={player}
            paused={!!combatState || !!gameOverReason || isCaptainModalOpen || menuOpen || guideOpen}
            hidden={!!combatState}
            seaEvent={seaEvent}
            onEventImpact={handleSeaEventImpact}
            onEventEnd={handleSeaEventEnd}
            eventMessage={eventMessage}
            logs={logs}
            onDays={handleVoyageDays}
            onArrive={handleVoyageArrive}
            onChangeDestination={handleChangeDestination}
            onOpenCaptain={() => setIsCaptainModalOpen(true)}
            isMuted={isMuted}
            onToggleMute={handleToggleMute}
            onOpenGuide={openGuide}
            onOpenMenu={openMenu}
          />
        </Suspense>
      )}

      {/* 即時 3D 海戰 */}
      {!showTitle && combatState && player.isSailing && (
        <Suspense
          fallback={
            <div className="fixed inset-0 z-40 flex flex-col items-center justify-center bg-[#0b2234] text-amber-200 gap-3">
              <div className="text-4xl animate-pulse">⚔️</div>
              <div className="text-sm">雙方升起戰旗……</div>
            </div>
          }
        >
          <BattleScreen
            player={player}
            combat={combatState}
            weather={(player.sailingInfo?.weather as 'calm' | 'favorable_wind' | 'headwind' | 'fog' | 'storm') ?? 'favorable_wind'}
            onEnd={handleBattleEnd}
            isMuted={isMuted}
            onToggleMute={handleToggleMute}
            onOpenGuide={openGuide}
            onOpenMenu={openMenu}
            paused={menuOpen || guideOpen}
          />
        </Suspense>
      )}

      {/* Captain Dossier Modal */}
      {isCaptainModalOpen && (
        <CaptainModal
          player={player}
          onClose={() => setIsCaptainModalOpen(false)}
          onSaveGame={saveGame}
          onResetGame={resetGame}
        />
      )}

      {/* 選單與說明 */}
      {menuOpen && (
        <SystemMenu
          where={showTitle ? 'port' : combatState ? 'battle' : player.isSailing ? 'voyage' : 'port'}
          muted={isMuted}
          onToggleMute={handleToggleMute}
          onClose={() => setMenuOpen(false)}
          onOpenGuide={openGuide}
          onOpenCaptain={showTitle ? undefined : () => setIsCaptainModalOpen(true)}
          onSave={showTitle ? undefined : saveGame}
          onTitle={showTitle || combatState ? undefined : () => { setCurrentView('none'); setShowTitle(true); }}
        />
      )}
      {guideOpen && <GuideModal onClose={closeGuide} initial={combatState ? 'battle' : 'start'} />}

      {/* Game Over Modal */}
      {gameOverReason && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/90 backdrop-blur-md select-none">
          <div className="max-w-md w-full p-6 rounded-xl bg-[#1a0f12] border-2 border-red-600 text-center space-y-4 shadow-2xl">
            <h2 className="text-2xl font-bold font-cinzel text-red-500">
              GAME OVER
            </h2>
            <p className="text-sm text-slate-300 leading-relaxed font-sans">
              {gameOverReason}
            </p>
            <button
              onClick={() => {
                setGameOverReason(null);
                resetGame();
              }}
              className="px-6 py-2.5 rounded bg-red-700 hover:bg-red-600 text-white font-bold text-xs shadow-lg cursor-pointer"
            >
              重新開啟新的航海生涯
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

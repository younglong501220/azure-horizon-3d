import React, { useState } from 'react';
import { PlayerState, ShipType, FleetShip } from '../types/game';
import { SHIPS } from '../data/gameData';
import { Wrench, ShieldAlert, Hammer, ShieldCheck, Layers, Check, Zap, Flag, Anchor } from 'lucide-react';
import { sound } from '../utils/audio';
import {
  MAX_FLEET, shipDef, shipMaxHp, shipCargo, shipCannons, buyCost, sellValue, fleetStats, cargoUsed, officerById, crewShares,
} from '../fleet/fleet';

interface ShipyardViewProps {
  player: PlayerState;
  onRepair: (uid: string, cost: number, useTimber: boolean) => void;
  onBuyShip: (shipId: string) => void;
  onSellShip: (uid: string) => void;
  onSetFlagship: (uid: string) => void;
  onAssignCaptain: (uid: string, officerId: string | null) => void;
  onUpgradeRefit: (uid: string, type: 'hull' | 'cannon' | 'hold', cost: number) => void;
}

type Tab = 'fleet' | 'maintenance' | 'refit' | 'catalog';

const TABS: Array<{ k: Tab; label: string; Icon: typeof Wrench }> = [
  { k: 'fleet', label: '艦隊編成', Icon: Flag },
  { k: 'maintenance', label: '船身檢修', Icon: Wrench },
  { k: 'refit', label: '艦體改裝', Icon: Layers },
  { k: 'catalog', label: '購買新船', Icon: ShieldAlert },
];

const btnGold = 'px-3 py-1.5 rounded bg-amber-700 hover:bg-amber-600 border border-amber-500 text-amber-100 font-bold text-xs disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer';
const btnGray = 'px-3 py-1.5 rounded bg-[#2b3c50] hover:bg-[#384e68] border border-slate-600 text-slate-200 text-xs disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer';

function HpBar({ hp, max }: { hp: number; max: number }) {
  return (
    <div className="w-full h-2 bg-slate-800 rounded-full overflow-hidden border border-slate-700">
      <div className={`h-full ${hp / max < 0.3 ? 'bg-red-500' : 'bg-emerald-400'}`} style={{ width: `${(hp / max) * 100}%` }} />
    </div>
  );
}

export const ShipyardView: React.FC<ShipyardViewProps> = ({ player, onRepair, onBuyShip, onSellShip, onSetFlagship, onAssignCaptain, onUpgradeRefit }) => {
  const [tab, setTab] = useState<Tab>('fleet');
  const [refitUid, setRefitUid] = useState<string>(player.fleet[0].uid);
  const st = fleetStats(player);
  const full = player.fleet.length >= MAX_FLEET;
  const shares = crewShares(player);
  const flagship = player.fleet[0];
  const refitShip = player.fleet.find((s) => s.uid === refitUid) ?? flagship;
  const totalMissing = player.fleet.reduce((a, s) => a + Math.max(0, shipMaxHp(s) - s.hp), 0);

  /** 賣掉這艘後貨艙放不下 → 提醒 */
  const sellWarn = (s: FleetShip) => {
    const used = cargoUsed(player);
    const after = st.cargo - shipCargo(s);
    return used > after ? `貨艙會不夠，${used - after} 箱貨物要折價出清` : player.crew > st.maxCrew - shipDef(s).maxCrew ? '多出的水手會離隊' : '';
  };

  return (
    <div className="flex flex-col h-full space-y-3">
      <div className="bg-[#182635] p-3 rounded-lg border border-[#c5a059]/40 flex flex-wrap items-center justify-between gap-3 shadow-md">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded bg-[#243547] border border-[#c5a059]/60 flex items-center justify-center text-[#f4d06f]">
            <Hammer className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold font-cinzel text-amber-200">造船廠 (Royal Shipyard)</h2>
            <p className="text-xs text-slate-300">艦隊最多 {MAX_FLEET} 艘：可換旗艦、派航海士當船長、逐艘修理與改裝。</p>
          </div>
        </div>
        <div className="px-3 py-1.5 rounded bg-black/40 border border-slate-700 text-xs font-mono">
          <span className="text-slate-400">艦隊 </span>
          <strong className="text-amber-300">{player.fleet.length}/{MAX_FLEET}</strong>
          <span className="text-slate-400"> 艘 · 航速 </span>
          <strong className="text-purple-300">{st.speed} 節</strong>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1 border-b border-slate-700/80 pb-1">
        {TABS.map(({ k, label, Icon }) => (
          <button
            key={k}
            onClick={() => { sound.playSail(); setTab(k); }}
            className={`px-3 py-1.5 rounded-t text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition-colors ${
              tab === k ? 'bg-[#243547] text-[#f4d06f] border-t-2 border-x-2 border-[#c5a059]' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto pr-1">
        {tab === 'fleet' && (
          <div className="space-y-2.5" data-testid="fleet-list">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] font-mono">
              <div className="p-1.5 rounded bg-black/30 border border-slate-700/60"><span className="text-slate-400 block text-[10px]">水手合計</span><strong className="text-slate-200">{player.crew}/{st.maxCrew}</strong></div>
              <div className="p-1.5 rounded bg-black/30 border border-slate-700/60"><span className="text-slate-400 block text-[10px]">貨艙合計</span><strong className="text-cyan-300">{cargoUsed(player)}/{st.cargo}</strong></div>
              <div className="p-1.5 rounded bg-black/30 border border-slate-700/60"><span className="text-slate-400 block text-[10px]">火砲合計</span><strong className="text-amber-400">{st.cannons} 門</strong></div>
              <div className="p-1.5 rounded bg-black/30 border border-slate-700/60"><span className="text-slate-400 block text-[10px]">糧水消耗</span><strong className="text-emerald-300">每天 {player.fleet.length} 份</strong></div>
            </div>
            {player.fleet.map((s, i) => {
              const def = shipDef(s);
              const isFlag = i === 0;
              const cap = s.captain ? officerById(s.captain) : null;
              const staff = isFlag ? player.hiredOfficers.filter((id) => !player.fleet.some((x) => x.captain === id)).map((id) => officerById(id)?.name.replace(/ \(.*\)/, '')).filter(Boolean) : [];
              const warn = sellWarn(s);
              return (
                <div key={s.uid} className={`p-3 rounded-lg border ${isFlag ? 'bg-[#1b2c3d] border-amber-500' : 'bg-[#182636] border-[#3b4e63]'}`}>
                  <div className="flex flex-wrap items-center gap-2">
                    {isFlag && <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-950 border border-amber-400 text-amber-200 font-bold">🚩 旗艦</span>}
                    <h4 className="font-bold text-amber-200 text-sm">{s.name}</h4>
                    <span className="text-[11px] text-slate-400">{def.name}</span>
                    <span className="ml-auto text-[11px] font-mono text-slate-300">🛡 {s.hp}/{shipMaxHp(s)} · 💣 {shipCannons(s)} · 📦 {shipCargo(s)} · 👥 約 {shares[i]} 人 · ⛵ {def.speed} 節</span>
                  </div>
                  <div className="mt-1.5"><HpBar hp={s.hp} max={shipMaxHp(s)} /></div>
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                    <span className="text-slate-400">指揮：</span>
                    {isFlag ? (
                      <span className="text-amber-200">提督本人{staff.length ? <span className="text-slate-400">（幕僚：{staff.join('、')}）</span> : null}</span>
                    ) : (
                      <select
                        aria-label={`${s.name} 的船長`}
                        value={s.captain ?? ''}
                        onChange={(e) => onAssignCaptain(s.uid, e.target.value || null)}
                        className="bg-[#0f1a26] border border-slate-600 rounded px-2 py-1 text-xs text-slate-100"
                      >
                        <option value="">水手長代理（裝填稍慢）</option>
                        {player.hiredOfficers.map((id) => {
                          const o = officerById(id);
                          if (!o) return null;
                          const where = player.fleet.find((x) => x.captain === id);
                          return <option key={id} value={id}>{o.name}{where && where.uid !== s.uid ? `（目前在 ${where.name}）` : ''}</option>;
                        })}
                      </select>
                    )}
                    {cap && <span className="text-[11px] text-amber-300">✦ {cap.captainDesc}</span>}
                    <span className="flex-1" />
                    {!isFlag && (
                      <button className={btnGray} onClick={() => { sound.playBell(); onSetFlagship(s.uid); }}>🚩 設為旗艦</button>
                    )}
                    {!isFlag && (
                      <button
                        className={btnGray}
                        title={warn || undefined}
                        onClick={() => { sound.playCoin(); onSellShip(s.uid); }}
                      >💰 賣船 {sellValue(s).toLocaleString()} G</button>
                    )}
                  </div>
                  {!isFlag && warn && <div className="mt-1 text-[11px] text-red-300">⚠ 賣掉的話：{warn}</div>}
                </div>
              );
            })}
            {player.hiredOfficers.length === 0 && player.fleet.length > 1 && (
              <p className="text-[11px] text-slate-400">到酒館聘僱航海士，就能派他們擔任各艦船長，海戰時各有加成。</p>
            )}
            {!full && (
              <button className={`${btnGold} w-full py-2`} onClick={() => setTab('catalog')}>＋ 到「購買新船」擴充艦隊（還有 {MAX_FLEET - player.fleet.length} 個空位）</button>
            )}
          </div>
        )}

        {tab === 'maintenance' && (
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-2 p-3 rounded-lg bg-[#182636] border border-[#3b4e63]">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              <span className="text-sm font-bold text-amber-100">全艦隊待修 {totalMissing} 點</span>
              <span className="text-[11px] text-slate-400 font-mono">木料儲備 {player.supplies.timber} 塊</span>
              <span className="flex-1" />
              <button className={btnGold} disabled={totalMissing <= 0 || player.gold < totalMissing * 6} onClick={() => { sound.playSword(); onRepair('all', totalMissing * 6, false); }}>
                全部整修 {(totalMissing * 6).toLocaleString()} G
              </button>
              <button className={btnGray} disabled={totalMissing <= 0 || player.supplies.timber < Math.ceil(totalMissing / 15)} onClick={() => { sound.playSword(); onRepair('all', 0, true); }}>
                用木料修 ({Math.ceil(totalMissing / 15)} 塊)
              </button>
            </div>
            {player.fleet.map((s) => {
              const miss = Math.max(0, shipMaxHp(s) - s.hp);
              return (
                <div key={s.uid} className="p-3 rounded-lg bg-[#121b27] border border-slate-700/80 space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-amber-200 font-bold">{s.name} <span className="text-slate-400 font-normal">{shipDef(s).name}</span></span>
                    <span className="font-mono font-bold text-amber-300">{s.hp} / {shipMaxHp(s)}</span>
                  </div>
                  <HpBar hp={s.hp} max={shipMaxHp(s)} />
                  <div className="flex items-center gap-2 pt-1">
                    <span className="text-[11px] text-slate-400 font-mono flex-1">待修 {miss} 點</span>
                    <button className={btnGold} disabled={miss <= 0 || player.gold < miss * 6} onClick={() => { sound.playSword(); onRepair(s.uid, miss * 6, false); }}>整修 {(miss * 6).toLocaleString()} G</button>
                    <button className={btnGray} disabled={miss <= 0 || player.supplies.timber < Math.ceil(miss / 15)} onClick={() => { sound.playSword(); onRepair(s.uid, 0, true); }}>木料 {Math.ceil(miss / 15)} 塊</button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {tab === 'refit' && (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="選擇要改裝的船">
              {player.fleet.map((s, i) => (
                <button key={s.uid} onClick={() => setRefitUid(s.uid)} className={`px-2.5 py-1 rounded text-xs border ${s.uid === refitShip.uid ? 'bg-amber-600 text-amber-50 border-amber-300 font-bold' : 'bg-[#2b3c50] text-slate-200 border-slate-600'}`}>
                  {i === 0 ? '🚩 ' : ''}{s.name}
                </button>
              ))}
            </div>
            {([
              { k: 'hull' as const, title: '堅固橡木雙層外板', desc: '水線下加固老橡木，這艘船耐久上限 +25%。', cost: 3500, done: refitShip.refit.hullReinforced, tag: null as string | null },
              { k: 'cannon' as const, title: '加裝青銅長管砲', desc: '改造甲板砲窗，這艘船多 4 門重砲（可重複加裝）。', cost: 2800, done: false, tag: `已加裝 +${refitShip.refit.cannonRefit} 門` },
              { k: 'hold' as const, title: '深底複式大貨艙', desc: '重整下層甲板，這艘船載貨量 +35%。', cost: 4200, done: refitShip.refit.expandedHold, tag: null },
            ]).map((r) => (
              <div key={r.k} className="p-3.5 rounded-lg bg-[#182636] border border-[#3b4e63] flex items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h4 className="font-bold text-amber-100 text-sm">{r.title}</h4>
                    {r.done && <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-950 border border-emerald-500 text-emerald-300 font-mono">已完成</span>}
                    {r.tag && <span className="text-[10px] px-2 py-0.5 rounded bg-black/40 border border-slate-700 text-amber-300 font-mono">{r.tag}</span>}
                  </div>
                  <p className="text-xs text-slate-300 mt-1">{r.desc}</p>
                </div>
                {r.done ? <Check className="w-6 h-6 text-emerald-400 shrink-0" /> : (
                  <button className={`${btnGold} shrink-0`} disabled={player.gold < r.cost} onClick={() => { sound.playSword(); onUpgradeRefit(refitShip.uid, r.k, r.cost); }}>
                    改裝 ({r.cost.toLocaleString()} G)
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        {tab === 'catalog' && (
          <div className="space-y-3">
            {full && (
              <div className="p-2.5 rounded bg-red-950/40 border border-red-500/40 text-xs text-red-200 flex items-center gap-2">
                <Anchor className="w-4 h-4" /> 艦隊已滿 {MAX_FLEET} 艘。要買新船，請先到「艦隊編成」賣掉一艘。
              </div>
            )}
            {Object.values(SHIPS).map((ship: ShipType) => {
              const cost = buyCost(ship.id);
              const owned = player.fleet.filter((s) => s.type === ship.id).length;
              return (
                <div key={ship.id} className="p-3.5 rounded-lg border bg-[#182636] border-[#3b4e63] hover:border-slate-500">
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h4 className="font-bold text-amber-200 text-base">{ship.name}</h4>
                        <span className="text-xs text-slate-400 font-mono">[{ship.className}]</span>
                        {owned > 0 && <span className="text-[10px] px-2 py-0.5 rounded bg-amber-950 border border-amber-400 text-amber-200 font-mono font-bold">艦隊中 {owned} 艘</span>}
                      </div>
                      <p className="text-xs text-slate-300 mt-1 max-w-2xl leading-relaxed">{ship.desc}</p>
                      <div className="grid grid-cols-3 sm:grid-cols-5 gap-2 mt-2.5 text-[11px] font-mono">
                        <div className="p-1.5 rounded bg-black/30 border border-slate-700/60"><span className="text-slate-400 block text-[10px]">耐久</span><strong className="text-emerald-400">{ship.maxHp}</strong></div>
                        <div className="p-1.5 rounded bg-black/30 border border-slate-700/60"><span className="text-slate-400 block text-[10px]">載貨</span><strong className="text-cyan-300">{ship.cargo}</strong></div>
                        <div className="p-1.5 rounded bg-black/30 border border-slate-700/60"><span className="text-slate-400 block text-[10px]">水手</span><strong className="text-slate-200">{ship.maxCrew}</strong></div>
                        <div className="p-1.5 rounded bg-black/30 border border-slate-700/60"><span className="text-slate-400 block text-[10px]">火砲</span><strong className="text-amber-400">{ship.cannons}</strong></div>
                        <div className="p-1.5 rounded bg-black/30 border border-slate-700/60"><span className="text-slate-400 block text-[10px]">航速</span><strong className="text-purple-300">{ship.speed}</strong></div>
                      </div>
                    </div>
                    <div className="flex md:flex-col items-center md:items-end justify-between md:justify-center gap-2 shrink-0">
                      <span className="font-mono font-bold text-sm text-amber-300">{cost.toLocaleString()} G</span>
                      <button
                        onClick={() => { sound.playBell(); onBuyShip(ship.id); }}
                        disabled={full || player.gold < cost}
                        className="px-4 py-1.5 rounded bg-gradient-to-r from-amber-600 to-amber-700 hover:from-amber-500 hover:to-amber-600 border border-amber-400 text-amber-100 font-bold text-xs disabled:opacity-30 disabled:cursor-not-allowed flex items-center gap-1 cursor-pointer"
                      >
                        <Zap className="w-3.5 h-3.5" /><span>買下編入艦隊</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
            <p className="text-[11px] text-slate-400">提醒：艦隊航速以最慢的船為準；每艘船每天吃 1 份糧水。新船會自動取名，水手要另外到酒館招募。</p>
          </div>
        )}
      </div>
    </div>
  );
};

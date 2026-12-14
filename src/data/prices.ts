// 外地貨物的收購價：第一～三階段的 9 個港口沿用 2D 版的價目表；
// 第四階段新增的貨物依「產地到這裡的距離」與商品種類計算。
import { PORTS } from './gameData';
import { PORT_GEO } from '../world/geo';

const EUROPE = ['lisbon', 'seville', 'london', 'amsterdam', 'genoa', 'venice'];
const FAR_EAST = ['calicut', 'malacca', 'nagasaki', 'goa', 'macau', 'manila'];
const ORIGINAL = new Set(['lisbon', 'seville', 'london', 'amsterdam', 'genoa', 'alexandria', 'calicut', 'malacca', 'nagasaki']);

/** 商品名稱 → 產地與底價 */
const ITEM_INDEX: Record<string, { port: string; base: number; cat: string }> = {};
for (const p of Object.values(PORTS)) for (const m of p.market) ITEM_INDEX[m.name] ??= { port: p.id, base: m.basePrice, cat: m.category };

const CAT_K: Record<string, number> = { spice: 1.6, food: 1.25, luxury: 0.95, fabric: 1.05, metal: 0.8, weapon: 1.0 };

/** 兩港直線距離（度，粗略即可） */
function degDist(a: string, b: string) {
  const A = PORT_GEO[a], B = PORT_GEO[b];
  if (!A || !B) return 60;
  const dLon = (A.lon - B.lon) * Math.cos((((A.lat + B.lat) / 2) * Math.PI) / 180);
  return Math.hypot(dLon, A.lat - B.lat);
}

export function foreignSellPrice(itemName: string, portId: string): number {
  const info = ITEM_INDEX[itemName];
  if (info && !ORIGINAL.has(info.port)) {
    const d = degDist(info.port, portId);
    const mult = 1 + Math.min(1.6, d / 60) * (CAT_K[info.cat] ?? 1);
    return Math.max(10, Math.round(info.base * mult));
  }
  // 2D 版原本的價目表（新港口也算進歐洲／遠東）
  if (['馬拉巴爾黑胡椒', '班達肉豆蔻', '丁香', '乳香脂', '綠豆蔻'].includes(itemName)) return EUROPE.includes(portId) ? 380 : 120;
  if (['極品沉香木', '精雕象牙', '石見銀山白銀', '星彩紅寶石', '切割鑽石'].includes(itemName)) return EUROPE.includes(portId) ? 680 : 250;
  if (['蒔繪漆器', '備前長船武士刀', '印度生絲'].includes(itemName)) return EUROPE.includes(portId) ? 550 : 200;
  if (['火繩槍', '鍛鐵胸甲', '大馬士革鋼刀', '鑄鐵巨砲'].includes(itemName)) return FAR_EAST.includes(portId) ? 460 : 180;
  if (['波特紅酒', '雪莉酒', '麥芽威士忌'].includes(itemName)) return [...FAR_EAST, 'alexandria', 'aden', 'hormuz'].includes(portId) ? 220 : 60;
  return 110;
}

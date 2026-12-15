// 背景音樂：7 首地區樂曲（使用者提供），依港口／海域所在地區自動切換。
import type { Port } from '../types/game';

export type TrackId = 'europe' | 'mediterranean' | 'africa' | 'arabia' | 'india' | 'southeast_asia' | 'east_asia';

export interface TrackInfo {
  id: TrackId;
  file: string; // public/audio 底下的檔名（用相對路徑載入，GitHub Pages 子路徑才不會壞）
  title: string; // 原曲名
  region: string; // 地區（中文）
}

export const TRACKS: Record<TrackId, TrackInfo> = {
  europe: { id: 'europe', file: 'bgm-europe.mp3', title: 'Flagship of the Morning Tide', region: '歐洲' },
  mediterranean: { id: 'mediterranean', file: 'bgm-mediterranean.mp3', title: 'Harbor of the Setting Sun', region: '地中海' },
  africa: { id: 'africa', file: 'bgm-africa.mp3', title: 'Tides at the Southern Quay', region: '非洲' },
  arabia: { id: 'arabia', file: 'bgm-arabia.mp3', title: 'Harbor of the Dhows', region: '阿拉伯' },
  india: { id: 'india', file: 'bgm-india.mp3', title: 'Sails for the Morning Tide', region: '印度' },
  southeast_asia: { id: 'southeast_asia', file: 'bgm-southeast-asia.mp3', title: 'Trade Winds of the Archipelago', region: '東南亞' },
  east_asia: { id: 'east_asia', file: 'bgm-east-asia.mp3', title: 'Sails Beyond the Horizon', region: '東亞' },
};

/** 航線順序（輪播、選單列表都照這個順序） */
export const TRACK_ORDER: TrackId[] = ['europe', 'mediterranean', 'africa', 'arabia', 'india', 'southeast_asia', 'east_asia'];

/** 遊戲地區 → 樂曲（伊比利與北歐共用歐洲曲） */
export const REGION_TRACK: Record<Port['region'], TrackId> = {
  Iberia: 'europe',
  'Northern Europe': 'europe',
  Mediterranean: 'mediterranean',
  Africa: 'africa',
  Arabia: 'arabia',
  India: 'india',
  'Southeast Asia': 'southeast_asia',
  'East Asia': 'east_asia',
};

/** 標題畫面用的主題曲 */
export const TITLE_TRACK: TrackId = 'europe';

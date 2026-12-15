// 遊戲設定（畫質、音效、海浪環境音、全部靜音）：存在 localStorage，與存檔分開，重新開始也不會清掉。
import { useSyncExternalStore } from 'react';

export type Quality = 'high' | 'medium' | 'low';
export interface Settings { quality: Quality; sfx: boolean; ambient: boolean; muted: boolean }

export const PREF_SETTINGS = 'azure-horizon-3d-save-v1:settings';
export const PREF_GUIDE_SEEN = 'azure-horizon-3d-save-v1:guideSeen';

/** 手機、平板預設「中」，電腦預設「高」 */
export function autoQuality(): Quality {
  if (typeof window === 'undefined') return 'high';
  const coarse = window.matchMedia?.('(pointer: coarse)').matches;
  const small = Math.min(window.innerWidth, window.innerHeight) < 520;
  return coarse || small ? 'medium' : 'high';
}

function read(): Settings {
  const d: Settings = { quality: autoQuality(), sfx: true, ambient: false, muted: false };
  try {
    const v = JSON.parse(localStorage.getItem(PREF_SETTINGS) || 'null') as Partial<Settings> | null;
    if (!v) return d;
    return {
      quality: v.quality === 'high' || v.quality === 'medium' || v.quality === 'low' ? v.quality : d.quality,
      sfx: typeof v.sfx === 'boolean' ? v.sfx : d.sfx,
      ambient: typeof v.ambient === 'boolean' ? v.ambient : d.ambient,
      muted: typeof v.muted === 'boolean' ? v.muted : d.muted,
    };
  } catch {
    return d;
  }
}

let state: Settings = read();
const listeners = new Set<() => void>();

export const settings = {
  get: () => state,
  set(patch: Partial<Settings>) {
    state = { ...state, ...patch };
    try { localStorage.setItem(PREF_SETTINGS, JSON.stringify(state)); } catch { /* 無痕模式 */ }
    listeners.forEach((f) => f());
  },
  subscribe(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; },
};

export const useSettings = () => useSyncExternalStore(settings.subscribe, settings.get, settings.get);

/** 各畫質的渲染參數 */
export const QUALITY_INFO: Record<Quality, { label: string; dpr: [number, number]; oceanSeg: number; rain: number; antialias: boolean; note: string }> = {
  high: { label: '高', dpr: [1, 1.75], oceanSeg: 200, rain: 1, antialias: true, note: '電腦建議' },
  medium: { label: '中', dpr: [1, 1.3], oceanSeg: 140, rain: 0.6, antialias: true, note: '手機建議' },
  low: { label: '低', dpr: [0.75, 1], oceanSeg: 90, rain: 0.35, antialias: false, note: '舊手機、會卡頓時' },
};

export const quality = () => QUALITY_INFO[state.quality];

export function guideSeen(): boolean {
  try { return localStorage.getItem(PREF_GUIDE_SEEN) === '1'; } catch { return true; }
}
export function markGuideSeen() {
  try { localStorage.setItem(PREF_GUIDE_SEEN, '1'); } catch { /* 無痕模式 */ }
}

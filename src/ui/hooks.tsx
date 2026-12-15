// 共用小工具：音樂狀態 hook、彈窗開啟時擋住遊戲快捷鍵（3D 畫質另放 canvasQuality.tsx，避免把 three 打包進首頁）
import { useEffect, useSyncExternalStore } from 'react';
import { music } from '../audio/musicPlayer';

export const useMusic = () => useSyncExternalStore(music.subscribe, music.getState, music.getState);

/** 有彈窗（說明、選單）開著時，遊戲的鍵盤快捷鍵暫停作用 */
export const modalOpen = () => typeof document !== 'undefined' && document.body.dataset.ahzModal === '1';
let openCount = 0;
export function useModalFlag() {
  useEffect(() => {
    openCount += 1;
    document.body.dataset.ahzModal = '1';
    return () => {
      openCount = Math.max(0, openCount - 1);
      if (openCount === 0) delete document.body.dataset.ahzModal;
    };
  }, []);
}

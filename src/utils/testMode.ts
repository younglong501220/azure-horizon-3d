// 測試鉤子開關：測試建置（VITE_TEST=1），或 preview.html 預覽頁在框內預先設好 __AHZ_TEST__ 時才開。
// 一般玩家直接開遊戲時不會啟用。
export const TEST_MODE: boolean =
  import.meta.env.VITE_TEST === '1' ||
  (typeof window !== 'undefined' && (window as unknown as { __AHZ_TEST__?: boolean }).__AHZ_TEST__ === true);

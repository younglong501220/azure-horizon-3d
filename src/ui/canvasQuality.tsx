// 3D 畫面的解析度與畫質（只給 3D 場景用，跟著場景一起延後載入）
import { useEffect, useState } from 'react';
import { PerformanceMonitor } from '@react-three/drei';
import { useSettings, QUALITY_INFO } from '../settings/settings';

/**
 * Canvas 的解析度（dpr）：依畫質設定，並用 PerformanceMonitor 監看幀率，
 * 手機跑不動時自動降到該畫質的下限，順了再升回來。
 */
export function useCanvasQuality() {
  const { quality } = useSettings();
  const q = QUALITY_INFO[quality];
  const hi = () => Math.min(q.dpr[1], Math.max(q.dpr[0], window.devicePixelRatio || 1));
  const [dpr, setDpr] = useState(hi);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => setDpr(hi()), [quality]);
  const monitor = (
    <PerformanceMonitor
      bounds={() => [32, 55]}
      flipflops={4}
      onDecline={() => setDpr(q.dpr[0])}
      onIncline={() => setDpr(hi())}
      onFallback={() => setDpr(q.dpr[0])}
    />
  );
  return { dpr, monitor, quality, antialias: q.antialias };
}


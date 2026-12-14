// 3D 場景裡的名稱牌（畫在 canvas 上當貼圖，不用 HTML）
import * as THREE from 'three';

export type LabelVariant = 'dark' | 'gold' | 'sign';

const cache = new Map<string, { tex: THREE.CanvasTexture; aspect: number }>();

export function makeLabelTexture(text: string, variant: LabelVariant = 'dark') {
  const key = `${variant}|${text}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const cv = document.createElement('canvas');
  const g = cv.getContext('2d')!;
  const font = 'bold 44px "Plus Jakarta Sans", "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif';
  g.font = font;
  const w = Math.ceil(g.measureText(text).width) + 56;
  cv.width = w;
  cv.height = 76;
  g.font = font;
  const fill = variant === 'gold' ? '#f1c66b' : variant === 'sign' ? '#5a3a1e' : 'rgba(9,22,33,0.88)';
  const stroke = variant === 'gold' ? '#fff3d0' : variant === 'sign' ? '#f1c66b' : '#d6b26a';
  g.fillStyle = fill;
  g.strokeStyle = stroke;
  g.lineWidth = 4;
  g.beginPath();
  g.roundRect(3, 3, w - 6, 70, variant === 'sign' ? 14 : 34);
  g.fill();
  g.stroke();
  g.fillStyle = variant === 'gold' ? '#2a1a05' : '#fff3d0';
  g.textBaseline = 'middle';
  g.fillText(text, 28, 40);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const out = { tex, aspect: w / 76 };
  cache.set(key, out);
  return out;
}

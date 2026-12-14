// 2D 航海圖：畫真實海岸線、港口、航線與船的位置。點港口可選目的地。
import { useEffect, useRef } from 'react';
import { LAND, PORT_GEO, toLonLat } from '../world/geo';
import { PORTS } from '../data/gameData';

interface Props {
  shipLonLat?: { lon: number; lat: number; heading?: number } | null;
  route?: Array<{ x: number; z: number }> | null;
  currentPort?: string | null;
  destination?: string | null;
  onPickPort?: (id: string) => void;
  /** 只畫這個範圍（經緯度）；不給就畫整張 */
  view?: { w: number; e: number; s: number; n: number };
  className?: string;
  showLabels?: boolean;
}

let landCache: { canvas: HTMLCanvasElement; w: number; h: number } | null = null;
const B = LAND.bbox;
const PX_PER_DEG = 8;

function landLayer() {
  if (landCache) return landCache;
  const w = (B.e - B.w) * PX_PER_DEG, h = (B.n - B.s) * PX_PER_DEG;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d')!;
  g.fillStyle = '#d9c9a0';
  g.strokeStyle = '#8a6d3b';
  g.lineWidth = 1.2;
  for (const poly of LAND.polys) {
    g.beginPath();
    for (const r of poly) {
      for (let i = 0; i < r.length; i += 2) {
        const x = (r[i] - B.w) * PX_PER_DEG, y = (B.n - r[i + 1]) * PX_PER_DEG;
        if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.closePath();
    }
    g.fill('evenodd');
    g.stroke();
  }
  return (landCache = { canvas: c, w, h });
}

const LABEL_LEFT = new Set(['london', 'genoa', 'lisbon']);
const LABEL_DOWN = new Set(['seville', 'calicut']);

export const DEFAULT_VIEW = { w: -22, e: 145, s: -40, n: 60 };

export function SeaChart({ shipLonLat, route, currentPort, destination, onPickPort, view = DEFAULT_VIEW, className, showLabels = true }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const draw = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const W = cv.clientWidth, H = cv.clientHeight;
      if (!W || !H) return;
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
      const g = cv.getContext('2d')!;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      // 保持比例，置中
      const vw = view.e - view.w, vh = view.n - view.s;
      const sc = Math.min(W / vw, H / vh);
      const ox = (W - vw * sc) / 2, oy = (H - vh * sc) / 2;
      const px = (lon: number, lat: number) => [ox + (lon - view.w) * sc, oy + (view.n - lat) * sc] as const;
      g.fillStyle = '#16384f';
      g.fillRect(0, 0, W, H);
      // 經緯網格
      g.strokeStyle = 'rgba(197,160,89,0.18)';
      g.lineWidth = 1;
      for (let lo = Math.ceil(view.w / 15) * 15; lo <= view.e; lo += 15) { const [x] = px(lo, 0); g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); }
      for (let la = Math.ceil(view.s / 15) * 15; la <= view.n; la += 15) { const [, y] = px(0, la); g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
      const L = landLayer();
      const [lx, ly] = px(B.w, B.n);
      g.drawImage(L.canvas, lx, ly, (B.e - B.w) * sc, (B.n - B.s) * sc);
      // 航線
      if (route && route.length > 1) {
        g.strokeStyle = '#ffd166';
        g.lineWidth = 2;
        g.setLineDash([6, 5]);
        g.beginPath();
        route.forEach((p, i) => { const ll = toLonLat(p.x, p.z); const [x, y] = px(ll.lon, ll.lat); if (i) g.lineTo(x, y); else g.moveTo(x, y); });
        g.stroke();
        g.setLineDash([]);
      }
      // 港口
      const fs = Math.max(10, Math.min(13, W / 55));
      g.font = `bold ${fs}px "Plus Jakarta Sans", sans-serif`;
      for (const id of Object.keys(PORTS)) {
        const p = PORT_GEO[id];
        const [x, y] = px(p.lon, p.lat);
        const isDest = id === destination, isCur = id === currentPort;
        g.fillStyle = isDest ? '#ffd166' : isCur ? '#6ee7b7' : '#fff7e0';
        g.strokeStyle = '#3b2a12';
        g.lineWidth = 2;
        g.beginPath(); g.arc(x, y, isDest ? 6 : 4.5, 0, Math.PI * 2); g.fill(); g.stroke();
        if (showLabels) {
          // 港口太近時，有些名字改寫在左邊或下方，避免重疊
          const left = LABEL_LEFT.has(id);
          const dy = LABEL_DOWN.has(id) ? fs * 0.9 : 0;
          const tx = left ? x - 7 : x + 7;
          g.textAlign = left ? 'right' : 'left';
          g.lineWidth = 3;
          g.strokeStyle = 'rgba(10,20,30,0.85)';
          g.strokeText(PORTS[id].name, tx, y + 4 + dy);
          g.fillText(PORTS[id].name, tx, y + 4 + dy);
          g.textAlign = 'left';
        }
      }
      // 船
      if (shipLonLat) {
        const [x, y] = px(shipLonLat.lon, shipLonLat.lat);
        g.save();
        g.translate(x, y);
        g.rotate(shipLonLat.heading ?? 0);
        g.fillStyle = '#ff6b4a';
        g.strokeStyle = '#fff';
        g.lineWidth = 1.5;
        g.beginPath(); g.moveTo(0, -9); g.lineTo(6, 7); g.lineTo(0, 4); g.lineTo(-6, 7); g.closePath();
        g.fill(); g.stroke();
        g.restore();
      }
      (cv as HTMLCanvasElement & { __px?: typeof px }).__px = px;
    };
    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(cv);
    return () => ro.disconnect();
  }, [shipLonLat?.lon, shipLonLat?.lat, shipLonLat?.heading, route, currentPort, destination, view, showLabels]);

  const onClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!onPickPort) return;
    const cv = ref.current as (HTMLCanvasElement & { __px?: (lon: number, lat: number) => readonly [number, number] }) | null;
    if (!cv?.__px) return;
    const r = cv.getBoundingClientRect();
    const mx = e.clientX - r.left, my = e.clientY - r.top;
    let best: string | null = null, bd = 28;
    for (const id of Object.keys(PORTS)) {
      const [x, y] = cv.__px(PORT_GEO[id].lon, PORT_GEO[id].lat);
      const d = Math.hypot(x - mx, y - my);
      if (d < bd) { bd = d; best = id; }
    }
    if (best) onPickPort(best);
  };

  return <canvas ref={ref} onClick={onClick} className={className} style={{ width: '100%', height: '100%', display: 'block', cursor: onPickPort ? 'pointer' : 'default' }} />;
}

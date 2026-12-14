// 海陸遮罩、港口錨地與航線搜尋（A*）。
import { LAND, PORT_GEO, toWorld, toLonLat, DEG } from './geo';

export const RES = 0.25; // 每格 0.25 度
const B = LAND.bbox;
export const GW = Math.round((B.e - B.w) / RES);
export const GH = Math.round((B.n - B.s) / RES);

let mask: Uint8Array | null = null; // 1 = 陸地
let coast: Uint8Array | null = null; // 1 = 靠近海岸

/** 強制打通的海峽（低解析度下可能被畫成陸地）。 */
const CHANNELS: Array<[number, number, number, number]> = [
  [-7.0, 35.98, -4.6, 35.98], // 直布羅陀海峽
  [-6.6, 36.5, -6.6, 36.95], // 塞維爾河口
  [0.6, 51.25, 2.2, 50.85], // 多佛海峽
  [4.2, 52.45, 4.7, 52.45], // 阿姆斯特丹外海
  [100.6, 3.4, 102.5, 1.9], // 馬六甲海峽
];

function cellOf(lon: number, lat: number) {
  return { cx: Math.floor((lon - B.w) / RES), cy: Math.floor((B.n - lat) / RES) };
}
const inGrid = (cx: number, cy: number) => cx >= 0 && cy >= 0 && cx < GW && cy < GH;

function build() {
  if (mask) return;
  const canvas = document.createElement('canvas');
  canvas.width = GW;
  canvas.height = GH;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, GW, GH);
  ctx.fillStyle = '#fff';
  for (const poly of LAND.polys) {
    ctx.beginPath();
    for (const ring of poly) {
      for (let i = 0; i < ring.length; i += 2) {
        const x = (ring[i] - B.w) / RES;
        const y = (B.n - ring[i + 1]) / RES;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
    }
    ctx.fill('evenodd');
  }
  const img = ctx.getImageData(0, 0, GW, GH).data;
  mask = new Uint8Array(GW * GH);
  for (let i = 0; i < GW * GH; i++) mask[i] = img[i * 4] > 140 ? 1 : 0;
  for (const [lo1, la1, lo2, la2] of CHANNELS) {
    const steps = 40;
    for (let s = 0; s <= steps; s++) {
      const { cx, cy } = cellOf(lo1 + ((lo2 - lo1) * s) / steps, la1 + ((la2 - la1) * s) / steps);
      if (inGrid(cx, cy)) mask[cy * GW + cx] = 0;
    }
  }
  coast = new Uint8Array(GW * GH);
  for (let y = 0; y < GH; y++)
    for (let x = 0; x < GW; x++) {
      if (mask[y * GW + x]) continue;
      let near = 0;
      for (let dy = -1; dy <= 1 && !near; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx, ny = y + dy;
          if (inGrid(nx, ny) && mask[ny * GW + nx]) { near = 1; break; }
        }
      coast[y * GW + x] = near;
    }
}

export function isWaterLonLat(lon: number, lat: number): boolean {
  build();
  const { cx, cy } = cellOf(lon, lat);
  if (!inGrid(cx, cy)) return false;
  return mask![cy * GW + cx] === 0;
}

export function isWaterWorld(x: number, z: number): boolean {
  const { lon, lat } = toLonLat(x, z);
  return isWaterLonLat(lon, lat);
}

const cellCenter = (cx: number, cy: number) => ({ lon: B.w + (cx + 0.5) * RES, lat: B.n - (cy + 0.5) * RES });

/** 從某點找最近的海面格子（BFS）。 */
function nearestWaterCell(lon: number, lat: number) {
  build();
  const start = cellOf(lon, lat);
  const seen = new Set<number>();
  const q: Array<[number, number]> = [[start.cx, start.cy]];
  while (q.length) {
    const [cx, cy] = q.shift()!;
    const k = cy * GW + cx;
    if (seen.has(k) || !inGrid(cx, cy)) continue;
    seen.add(k);
    if (!mask![k] && !coast![k]) return { cx, cy };
    if (seen.size > 4000) break;
    q.push([cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]);
  }
  return start;
}

export interface Anchor { x: number; z: number; townX: number; townZ: number }
const anchorCache: Record<string, Anchor> = {};
/** 港口錨地（海面上的入港點）與城鎮位置（世界座標）。 */
export function portAnchor(portId: string): Anchor {
  if (anchorCache[portId]) return anchorCache[portId];
  const g = PORT_GEO[portId];
  const c = g.sea ? nearestWaterCell(g.sea[0], g.sea[1]) : nearestWaterCell(g.lon, g.lat);
  const cc = cellCenter(c.cx, c.cy);
  const w = toWorld(cc.lon, cc.lat);
  const t = toWorld(g.lon, g.lat);
  return (anchorCache[portId] = { x: w.x, z: w.z, townX: t.x, townZ: t.z });
}

// ---------- A* ----------
class Heap {
  ids: number[] = [];
  pri: number[] = [];
  push(id: number, p: number) {
    const a = this.ids, b = this.pri;
    a.push(id); b.push(p);
    let i = a.length - 1;
    while (i > 0) {
      const pa = (i - 1) >> 1;
      if (b[pa] <= b[i]) break;
      [a[pa], a[i]] = [a[i], a[pa]]; [b[pa], b[i]] = [b[i], b[pa]];
      i = pa;
    }
  }
  pop(): number {
    const a = this.ids, b = this.pri;
    const top = a[0];
    const la = a.pop()!, lb = b.pop()!;
    if (a.length) {
      a[0] = la; b[0] = lb;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1, r = l + 1;
        let m = i;
        if (l < a.length && b[l] < b[m]) m = l;
        if (r < a.length && b[r] < b[m]) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]]; [b[m], b[i]] = [b[i], b[m]];
        i = m;
      }
    }
    return top;
  }
  get size() { return this.ids.length; }
}

function lineClear(x0: number, y0: number, x1: number, y1: number) {
  const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) * 2;
  for (let s = 0; s <= steps; s++) {
    const x = Math.round(x0 + ((x1 - x0) * s) / steps);
    const y = Math.round(y0 + ((y1 - y0) * s) / steps);
    if (mask![y * GW + x] || coast![y * GW + x]) return false;
  }
  return true;
}

export interface Route { points: Array<{ x: number; z: number }>; length: number }

function cellOfWorld(x: number, z: number) {
  const { lon, lat } = toLonLat(x, z);
  return cellOf(lon, lat);
}

/** 世界座標兩點間的海上航線（避開陸地，盡量離岸）。 */
export function findRoute(fromX: number, fromZ: number, toX: number, toZ: number): Route | null {
  build();
  let s = cellOfWorld(fromX, fromZ);
  if (!inGrid(s.cx, s.cy) || mask![s.cy * GW + s.cx]) {
    const ll = toLonLat(fromX, fromZ);
    s = nearestWaterCell(ll.lon, ll.lat);
  }
  const t = cellOfWorld(toX, toZ);
  const N = GW * GH;
  const g = new Float32Array(N).fill(Infinity);
  const from = new Int32Array(N).fill(-1);
  const closed = new Uint8Array(N);
  const si = s.cy * GW + s.cx, ti = t.cy * GW + t.cx;
  const h = (i: number) => {
    const dx = Math.abs((i % GW) - t.cx), dy = Math.abs(((i / GW) | 0) - t.cy);
    return Math.max(dx, dy) + 0.414 * Math.min(dx, dy);
  };
  const heap = new Heap();
  g[si] = 0;
  heap.push(si, h(si));
  const DX = [1, -1, 0, 0, 1, 1, -1, -1], DY = [0, 0, 1, -1, 1, -1, 1, -1];
  let found = false;
  while (heap.size) {
    const i = heap.pop();
    if (closed[i]) continue;
    closed[i] = 1;
    if (i === ti) { found = true; break; }
    const x = i % GW, y = (i / GW) | 0;
    for (let k = 0; k < 8; k++) {
      const nx = x + DX[k], ny = y + DY[k];
      if (!inGrid(nx, ny)) continue;
      const j = ny * GW + nx;
      if (mask![j] && j !== ti) continue;
      if (k >= 4 && (mask![y * GW + nx] || mask![ny * GW + x])) continue;
      const step = (k >= 4 ? 1.414 : 1) * (coast![j] ? 2.5 : 1);
      const ng = g[i] + step;
      if (ng < g[j]) { g[j] = ng; from[j] = i; heap.push(j, ng + h(j)); }
    }
  }
  if (!found) return null;
  const cells: number[] = [];
  for (let i = ti; i !== -1; i = from[i]) cells.push(i);
  cells.reverse();
  // 拉直：能直線通過就跳過中間點
  const keep: number[] = [cells[0]];
  let a = 0;
  while (a < cells.length - 1) {
    let b = cells.length - 1;
    while (b > a + 1) {
      if (lineClear(cells[a] % GW, (cells[a] / GW) | 0, cells[b] % GW, (cells[b] / GW) | 0)) break;
      b--;
    }
    keep.push(cells[b]);
    a = b;
  }
  const pts = keep.map((i) => {
    const c = cellCenter(i % GW, (i / GW) | 0);
    return toWorld(c.lon, c.lat);
  });
  pts[0] = { x: fromX, z: fromZ };
  pts[pts.length - 1] = { x: toX, z: toZ };
  let length = 0;
  for (let i = 1; i < pts.length; i++) length += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
  return { points: pts, length };
}

const routeCache: Record<string, Route | null> = {};
export function portRoute(fromId: string, toId: string): Route | null {
  const k = `${fromId}>${toId}`;
  if (k in routeCache) return routeCache[k];
  const a = portAnchor(fromId), b = portAnchor(toId);
  return (routeCache[k] = findRoute(a.x, a.z, b.x, b.z));
}

/** 每日航行距離（世界單位）：基準 7 度／天 × 船速。 */
export const BASE_DAY_DIST = 7 * DEG;
export function dayDistance(shipSpeed: number, hasNavigator: boolean, weatherMod = 1) {
  return BASE_DAY_DIST * (shipSpeed / 7) * (hasNavigator ? 1.15 : 1) * weatherMod;
}
export function estimateDays(routeLength: number, shipSpeed: number, hasNavigator: boolean) {
  return Math.max(1, Math.ceil(routeLength / dayDistance(shipSpeed, hasNavigator)));
}

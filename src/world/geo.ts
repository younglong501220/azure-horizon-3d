// 航行世界的座標系：經緯度 ↔ 3D 世界座標。
// 1 度 = DEG 個單位；北方是 -z、東方是 +x。
import landData from '../data/land.json';

export const DEG = 10;
export const LON0 = 60;
export const LAT0 = 15;

export interface LandData {
  bbox: { w: number; e: number; s: number; n: number };
  polys: number[][][]; // [outer, ...holes]，每個 ring 是 [lon, lat, lon, lat, ...]
}

export const LAND = landData as unknown as LandData;

export const toWorld = (lon: number, lat: number) => ({ x: (lon - LON0) * DEG, z: -(lat - LAT0) * DEG });
export const toLonLat = (x: number, z: number) => ({ lon: x / DEG + LON0, lat: -z / DEG + LAT0 });

/** 港口的真實位置（陸地上的城鎮）。入港用的錨地會自動找最近的海面格子。 */
export const PORT_GEO: Record<string, { lon: number; lat: number }> = {
  lisbon: { lon: -9.2, lat: 38.7 },
  seville: { lon: -6.35, lat: 36.8 },
  london: { lon: 1.1, lat: 51.45 },
  amsterdam: { lon: 4.6, lat: 52.45 },
  genoa: { lon: 8.93, lat: 44.4 },
  alexandria: { lon: 29.9, lat: 31.2 },
  calicut: { lon: 75.78, lat: 11.25 },
  malacca: { lon: 102.25, lat: 2.2 },
  nagasaki: { lon: 129.87, lat: 32.75 },
};

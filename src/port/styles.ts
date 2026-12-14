// 各港口的建築風格（牆色、屋頂、樹、地標）
export type RoofKind = 'hip' | 'gable' | 'flat' | 'thatch' | 'pagoda';
export type TreeKind = 'palm' | 'cypress' | 'pine' | 'oak';
export type Landmark = 'tower' | 'church' | 'campanile' | 'minaret' | 'temple' | 'stilts' | 'pagoda';

export interface PortStyle {
  key: string;
  label: string; // 風格說明（顯示在港口卡片）
  walls: string[];
  roof: RoofKind;
  roofColors: string[];
  trim: string;
  ground: string;
  hill: string;
  trees: TreeKind[];
  landmark: Landmark;
  domes?: boolean;
  stilts?: boolean;
  quay: string;
}

const S: Record<string, PortStyle> = {
  iberian: {
    key: 'iberian', label: '白牆紅瓦的伊比利港城',
    walls: ['#f4efe4', '#efe2c6', '#f7f2e8', '#e9d6b4'], roof: 'hip', roofColors: ['#b5553a', '#c0643f', '#a64b32'],
    trim: '#3b6ea8', ground: '#d4c39b', hill: '#a9a36f', trees: ['palm', 'cypress'], landmark: 'tower', quay: '#b9ad94',
  },
  northern: {
    key: 'northern', label: '磚造山牆的北海商港',
    walls: ['#9c4a32', '#7d3b2a', '#b8a68a', '#8f5a3c'], roof: 'gable', roofColors: ['#3d3a3a', '#4a3a30', '#5a4a3c'],
    trim: '#e9e2d0', ground: '#8a8d70', hill: '#6f8a5a', trees: ['oak', 'pine'], landmark: 'church', quay: '#8b8b86',
  },
  italian: {
    key: 'italian', label: '赭紅黃牆的地中海共和國',
    walls: ['#e6b980', '#d98e6a', '#f0d3a2', '#e0a878'], roof: 'hip', roofColors: ['#b5553a', '#a94e36'],
    trim: '#4a6a4a', ground: '#cdbb94', hill: '#9a9a62', trees: ['cypress'], landmark: 'campanile', quay: '#b8a98c',
  },
  levant: {
    key: 'levant', label: '平頂圓頂的東方古港',
    walls: ['#e3cfa3', '#d8bf8c', '#ecdcb8'], roof: 'flat', roofColors: ['#d8bf8c'],
    trim: '#2f6f8a', ground: '#e0cc9a', hill: '#d2b67c', trees: ['palm'], landmark: 'minaret', domes: true, quay: '#c9b48a',
  },
  indian: {
    key: 'indian', label: '香料與棕櫚的馬拉巴爾海岸',
    walls: ['#e9d9b8', '#d7a86e', '#c9e0c8', '#e8c8a0'], roof: 'hip', roofColors: ['#8c4a32', '#a35a3a'],
    trim: '#c0392b', ground: '#a9925e', hill: '#5f8a4a', trees: ['palm'], landmark: 'temple', quay: '#9c8a6a',
  },
  malay: {
    key: 'malay', label: '高腳木屋的海峽貿易港',
    walls: ['#8a5a3a', '#9b6b45', '#7a4e32'], roof: 'thatch', roofColors: ['#b08b4f', '#9c7a43'],
    trim: '#d8c08a', ground: '#7e9a5a', hill: '#4f7f42', trees: ['palm'], landmark: 'stilts', stilts: true, quay: '#7f6a4a',
  },
  japanese: {
    key: 'japanese', label: '白壁黑瓦的長崎出島',
    walls: ['#f2ede2', '#e8e1d0', '#efe7d6'], roof: 'pagoda', roofColors: ['#3b3f47', '#2f333a'],
    trim: '#5a3a2a', ground: '#8f9a7a', hill: '#5e7f55', trees: ['pine'], landmark: 'pagoda', quay: '#8c8a84',
  },
  venetian: {
    key: 'venetian', label: '拱窗鐘樓的潟湖水都',
    walls: ['#e8c9a0', '#d9a07a', '#f1dcc0', '#c98a6a'], roof: 'hip', roofColors: ['#a94e36', '#b8603f'],
    trim: '#f4efe4', ground: '#bfb08c', hill: '#8f9a6a', trees: ['cypress'], landmark: 'campanile', domes: true, quay: '#c2b49a',
  },
  african: {
    key: 'african', label: '白堡與草頂屋的非洲海岸',
    walls: ['#f3eee2', '#d9a66b', '#c9854e', '#e8d4a8'], roof: 'thatch', roofColors: ['#b8925a', '#a07c48'],
    trim: '#8a3b22', ground: '#c9a46a', hill: '#7f8f4a', trees: ['palm', 'oak'], landmark: 'tower', quay: '#a68f6a',
  },
  arabian: {
    key: 'arabian', label: '珊瑚石牆與風塔的阿拉伯港',
    walls: ['#efe3c8', '#e2cfa6', '#d6bf92', '#f5ecd8'], roof: 'flat', roofColors: ['#e2cfa6'],
    trim: '#3a7a6a', ground: '#e6d2a2', hill: '#b89a6a', trees: ['palm'], landmark: 'minaret', domes: true, quay: '#cdb78f',
  },
  luso_tropical: {
    key: 'luso_tropical', label: '白教堂與棕櫚的熱帶殖民港',
    walls: ['#f7f3ea', '#f2e2b8', '#e8c9a0', '#dfe8d8'], roof: 'hip', roofColors: ['#b5553a', '#a64b32'],
    trim: '#2f5f9a', ground: '#b49a62', hill: '#5f8a4a', trees: ['palm'], landmark: 'church', quay: '#a99472',
  },
  chinese: {
    key: 'chinese', label: '青磚飛簷的珠江口商埠',
    walls: ['#8e8a86', '#a39b90', '#c9b79a', '#9a3b2e'], roof: 'pagoda', roofColors: ['#3e4a4a', '#5a3a2a'],
    trim: '#b8322a', ground: '#9a9474', hill: '#5f7f55', trees: ['pine', 'oak'], landmark: 'pagoda', quay: '#8f8a80',
  },
};

const PORT_STYLE: Record<string, string> = {
  lisbon: 'iberian', seville: 'iberian', london: 'northern', amsterdam: 'northern', genoa: 'italian',
  alexandria: 'levant', calicut: 'indian', malacca: 'malay', nagasaki: 'japanese',
  venice: 'venetian', elmina: 'african', capetown: 'african', mozambique: 'african',
  aden: 'arabian', hormuz: 'arabian', goa: 'luso_tropical', macau: 'chinese', manila: 'luso_tropical',
};

export const styleFor = (portId: string): PortStyle => S[PORT_STYLE[portId] ?? 'iberian'];

/** 固定亂數（同一港口每次長得一樣） */
export function seeded(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
export const hashStr = (t: string) => [...t].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

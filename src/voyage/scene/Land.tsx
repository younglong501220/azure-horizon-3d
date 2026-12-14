import { useMemo } from 'react';
import * as THREE from 'three';
import { LAND, toWorld, toLonLat } from '../../world/geo';
import { isWaterLonLat } from '../../world/navigation';

const LAND_TOP = 1.4;

function landColor(lon: number, lat: number, n: number, out: THREE.Color) {
  const desert =
    (lat > 14 && lat < 33 && lon > -17 && lon < 62) || // 撒哈拉、阿拉伯
    (lat > 35 && lat < 48 && lon > 52 && lon < 78) || // 中亞
    (lat < -18 && lat > -32 && lon > 118 && lon < 145); // 澳洲內陸
  if (desert) out.setRGB(0.83 + n * 0.05, 0.71 + n * 0.05, 0.47);
  else if (Math.abs(lat) < 15) out.setRGB(0.2, 0.5 + n * 0.08, 0.22);
  else if (lat > 58) out.setRGB(0.42, 0.5 + n * 0.05, 0.42);
  else out.setRGB(0.36 + n * 0.06, 0.56 + n * 0.06, 0.3);
  return out;
}

const rand = (s: number) => {
  const x = Math.sin(s * 12.9898) * 43758.5453;
  return x - Math.floor(x);
};

export function Land() {
  const { geo, mats, trees, hills, treeMat, hillMat } = useMemo(() => {
    const shapes: THREE.Shape[] = [];
    for (const poly of LAND.polys) {
      const ring2v = (r: number[]) => {
        const pts: THREE.Vector2[] = [];
        for (let i = 0; i < r.length; i += 2) {
          const w = toWorld(r[i], r[i + 1]);
          pts.push(new THREE.Vector2(w.x, -w.z));
        }
        return pts;
      };
      const s = new THREE.Shape(ring2v(poly[0]));
      for (const h of poly.slice(1)) s.holes.push(new THREE.Path(ring2v(h)));
      shapes.push(s);
    }
    const g = new THREE.ExtrudeGeometry(shapes, { depth: LAND_TOP + 2, bevelEnabled: false, curveSegments: 1 });
    g.rotateX(-Math.PI / 2);
    g.translate(0, -2, 0);
    const pos = g.getAttribute('position');
    const colors = new Float32Array(pos.count * 3);
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const { lon, lat } = toLonLat(pos.getX(i), pos.getZ(i));
      landColor(lon, lat, rand(i) - 0.5, c);
      if (pos.getY(i) < LAND_TOP - 0.01) c.setRGB(0.86, 0.78, 0.58); // 海岸沙灘
      colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    g.computeVertexNormals();
    const top = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true });
    const side = new THREE.MeshStandardMaterial({ color: '#d9c58f', roughness: 1 });

    // 樹與丘陵：在陸地上隨機撒點
    const treeGeo = new THREE.ConeGeometry(1.1, 3.2, 5);
    treeGeo.translate(0, 1.6 + LAND_TOP, 0);
    const hillGeo = new THREE.ConeGeometry(6, 5, 6);
    hillGeo.translate(0, 2.5 + LAND_TOP - 0.6, 0);
    const B = LAND.bbox;
    const tPos: THREE.Matrix4[] = [], tCol: THREE.Color[] = [], hPos: THREE.Matrix4[] = [], hCol: THREE.Color[] = [];
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    for (let i = 0; i < 26000 && (tPos.length < 5000 || hPos.length < 900); i++) {
      const lon = B.w + rand(i * 2 + 1) * (B.e - B.w);
      const lat = B.s + rand(i * 2 + 2) * (B.n - B.s);
      if (isWaterLonLat(lon, lat)) continue;
      // 離海岸太近的不放（避免蓋到港口）
      if (isWaterLonLat(lon + 0.35, lat) || isWaterLonLat(lon - 0.35, lat) || isWaterLonLat(lon, lat + 0.35) || isWaterLonLat(lon, lat - 0.35)) continue;
      const w = toWorld(lon, lat);
      const col = landColor(lon, lat, 0, new THREE.Color());
      const isDesert = col.r > 0.7;
      if (rand(i * 7) < 0.25 && hPos.length < 900) {
        const s = 0.6 + rand(i * 3) * 1.6;
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rand(i * 5) * 6);
        hPos.push(new THREE.Matrix4().compose(new THREE.Vector3(w.x, 0, w.z), q, new THREE.Vector3(s, s * (0.6 + rand(i * 11)), s)));
        hCol.push(isDesert ? new THREE.Color('#c9a66b') : lat > 45 ? new THREE.Color('#7d8a78') : new THREE.Color('#5c7c48'));
      } else if (!isDesert && tPos.length < 5000) {
        const s = 0.7 + rand(i * 13) * 0.8;
        m.makeScale(s, s, s).setPosition(w.x, 0, w.z);
        tPos.push(m.clone());
        tCol.push(Math.abs(lat) < 18 ? new THREE.Color('#2f7a3a') : new THREE.Color('#3b6b3a'));
      }
    }
    const mk = (geo: THREE.BufferGeometry, mats: THREE.Matrix4[], cols: THREE.Color[]) => {
      const im = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ flatShading: true, roughness: 1 }), mats.length);
      mats.forEach((mm, i) => { im.setMatrixAt(i, mm); im.setColorAt(i, cols[i]); });
      im.instanceMatrix.needsUpdate = true;
      return im;
    };
    const treesMesh = mk(treeGeo, tPos, tCol);
    const hillsMesh = mk(hillGeo, hPos, hCol);
    return { geo: g, mats: [top, side], trees: treesMesh, hills: hillsMesh, treeMat: treesMesh.material, hillMat: hillsMesh.material };
  }, []);
  void treeMat; void hillMat;

  return (
    <group>
      <mesh geometry={geo} material={mats} receiveShadow />
      <primitive object={trees} />
      <primitive object={hills} />
    </group>
  );
}

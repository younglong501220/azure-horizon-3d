// 碼頭人物：Quaternius 海盜角色（CC0），共用一份動畫。會走來走去、搬貨、揮手。
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { clone as skeletonClone } from 'three/examples/jsm/utils/SkeletonUtils.js';

const B = import.meta.env.BASE_URL;
export const CHAR_URL = {
  anne: `${B}models/char-anne.glb`,
  henry: `${B}models/char-henry.glb`,
  mako: `${B}models/char-mako.glb`,
  sharky: `${B}models/char-sharky.glb`,
};
export const ANIM_URL = `${B}models/anims-crew.glb`;
const CRATE_URL = `${B}models/chest.glb`;

export type CrewKind = keyof typeof CHAR_URL;
export type Vec3 = [number, number, number];

/** 外部控制：cheer > 0 時全部人停下來揮手（入港／出港動畫） */
export interface CrewSignal { cheer: boolean; lookAt: THREE.Vector3 }

const HEIGHT = 2.9;
const _v = new THREE.Vector3();

export function CrewMember({ kind, path, speed = 1.6, carry = false, idle = false, signal, phase = 0 }: {
  kind: CrewKind;
  path: Vec3[];
  speed?: number;
  carry?: boolean;
  idle?: boolean;
  signal: React.MutableRefObject<CrewSignal>;
  phase?: number;
}) {
  const { scene } = useGLTF(CHAR_URL[kind], false, true);
  const { animations } = useGLTF(ANIM_URL, false, true);
  const crate = useGLTF(CRATE_URL, false, true).scene;
  const root = useRef<THREE.Group>(null);

  const { obj, mixer, actions, crateObj } = useMemo(() => {
    const o = skeletonClone(scene) as THREE.Object3D;
    o.traverse((c) => { const m = c as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.frustumCulled = false; } });
    const box = new THREE.Box3().setFromObject(o);
    const h = Math.max(0.01, box.max.y - box.min.y);
    o.scale.setScalar(HEIGHT / h);
    o.position.y = -box.min.y * (HEIGHT / h);
    const mx = new THREE.AnimationMixer(o);
    const acts: Record<string, THREE.AnimationAction> = {};
    for (const clip of animations) acts[clip.name] = mx.clipAction(clip);
    const c = crate.clone(true);
    const cb = new THREE.Box3().setFromObject(c);
    const cs = 1.15 / Math.max(0.01, cb.max.x - cb.min.x);
    c.scale.setScalar(cs);
    c.position.set(0, 1.45, 0.6);
    return { obj: o, mixer: mx, actions: acts, crateObj: c };
  }, [scene, animations, crate]);

  useEffect(() => () => { mixer.stopAllAction(); }, [mixer]);

  const st = useRef({ seg: 0, dir: 1, t: phase, pause: idle ? 9999 : 0.5 + phase, cur: '' as string, x: path[0][0], y: path[0][1], z: path[0][2], yaw: 0 });

  const play = (name: string) => {
    const s = st.current;
    if (s.cur === name) return;
    const next = actions[name] ?? actions.Idle;
    const prev = actions[s.cur];
    next.reset().setEffectiveWeight(1).fadeIn(0.25).play();
    if (prev && prev !== next) prev.fadeOut(0.25);
    s.cur = name;
  };

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const s = st.current;
    const sig = signal.current;
    if (sig.cheer) {
      play('Wave');
      const want = Math.atan2(sig.lookAt.x - s.x, sig.lookAt.z - s.z);
      s.yaw += angDiff(want, s.yaw) * Math.min(1, dt * 5);
    } else if (s.pause > 0) {
      s.pause -= dt;
      play('Idle');
    } else {
      play('Walk');
      const n = path.length;
      const a = path[s.seg], b = path[s.seg + s.dir] ?? path[s.seg];
      _v.set(b[0] - s.x, b[1] - s.y, b[2] - s.z);
      const dist = _v.length();
      const stepLen = speed * dt;
      if (dist <= stepLen || dist < 0.01) {
        s.x = b[0]; s.y = b[1]; s.z = b[2];
        s.seg += s.dir;
        if (s.seg <= 0 || s.seg >= n - 1) {
          s.seg = Math.max(0, Math.min(n - 1, s.seg));
          s.dir = s.seg === 0 ? 1 : -1;
          s.pause = 1.2 + Math.random() * 2;
        }
      } else {
        _v.multiplyScalar(stepLen / dist);
        s.x += _v.x; s.y += _v.y; s.z += _v.z;
        const want = Math.atan2(b[0] - a[0] === 0 && b[2] - a[2] === 0 ? 0 : _v.x, _v.z);
        s.yaw += angDiff(want, s.yaw) * Math.min(1, dt * 8);
      }
    }
    if (root.current) {
      root.current.position.set(s.x, s.y, s.z);
      root.current.rotation.y = s.yaw;
    }
    // 搬貨：往起點（倉庫）走的時候抱著木箱
    crateObj.visible = carry && !sig.cheer && s.cur === 'Walk' && s.dir === -1;
    mixer.update(dt);
  });

  return (
    <group ref={root}>
      <primitive object={obj} />
      <primitive object={crateObj} />
    </group>
  );
}

function angDiff(a: number, b: number) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

Object.values(CHAR_URL).forEach((u) => useGLTF.preload(u, false, true));
useGLTF.preload(ANIM_URL, false, true);
useGLTF.preload(CRATE_URL, false, true);

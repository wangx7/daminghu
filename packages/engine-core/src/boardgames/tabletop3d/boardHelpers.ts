import * as THREE from 'three';

export function keepAliveGeo<T extends THREE.BufferGeometry>(geo: T): T {
  (geo.userData as { keepAlive?: boolean }).keepAlive = true;
  return geo;
}

export function keepAliveMat<T extends THREE.Material>(mat: T): T {
  (mat.userData as { keepAlive?: boolean }).keepAlive = true;
  return mat;
}

/** 3D 桌面棋子通用平滑抛物线补间（移动 / 跨河跳跃 / 跳棋连跳） */
export interface PieceHopTween {
  object: THREE.Object3D;
  waypoints: THREE.Vector3[];
  duration: number;
  arcHeight: number;
  elapsed: number;
}

export function stepPieceTweens(tweens: PieceHopTween[], dt: number) {
  for (let i = tweens.length - 1; i >= 0; i--) {
    const tw = tweens[i];
    tw.elapsed += dt;
    const segCount = Math.max(1, tw.waypoints.length - 1);
    const totalP = Math.min(1, tw.elapsed / Math.max(0.05, tw.duration));
    const scaled = totalP * segCount;
    const segIdx = Math.min(segCount - 1, Math.floor(scaled));
    const localP = scaled - segIdx;
    const ease = localP < 0.5 ? 2 * localP * localP : 1 - Math.pow(-2 * localP + 2, 2) / 2;

    const a = tw.waypoints[segIdx];
    const b = tw.waypoints[segIdx + 1];
    tw.object.position.lerpVectors(a, b, ease);
    tw.object.position.y += Math.sin(localP * Math.PI) * tw.arcHeight;

    if (totalP >= 1) {
      tw.object.position.copy(tw.waypoints[tw.waypoints.length - 1]);
      tweens.splice(i, 1);
    }
  }
}

const BUDDY_BODY_GEO = keepAliveGeo(new THREE.BoxGeometry(0.76, 0.72, 0.72));
const BUDDY_HEAD_GEO = keepAliveGeo(new THREE.BoxGeometry(0.68, 0.62, 0.68));
const BUDDY_HAT_GEO = keepAliveGeo(new THREE.CylinderGeometry(0.18, 0.58, 0.24, 8));
const BUDDY_EYE_GEO = keepAliveGeo(new THREE.BoxGeometry(0.09, 0.11, 0.05));
const BUDDY_EYE_MAT = keepAliveMat(new THREE.MeshBasicMaterial({ color: 0x111827 }));
const BUDDY_SKIN_MAT = keepAliveMat(new THREE.MeshStandardMaterial({ color: 0xffe4c4, roughness: 0.6 }));
const BUDDY_HALO_GEO = keepAliveGeo(new THREE.RingGeometry(0.45, 0.62, 24));
BUDDY_HALO_GEO.rotateX(-Math.PI / 2);

/**
 * 构建坐在 3D 棋桌对面的可爱「明湖茶友」AI 对弈伙伴（体素国风萌系造型 + 回合脚底微光）
 */
export function createSeatedAiCompanion(
  robeHex: number,
  hatHex: number,
  x: number,
  z: number,
  lookAtCenter = true,
): { group: THREE.Group; turnHalo: THREE.Mesh; baseY: number } {
  const group = new THREE.Group();
  group.position.set(x, 0.0, z);
  if (lookAtCenter) {
    group.rotation.y = Math.atan2(-x, -z);
  }

  const robeMat = new THREE.MeshStandardMaterial({ color: robeHex, roughness: 0.55 });
  const hatMat = new THREE.MeshStandardMaterial({ color: hatHex, roughness: 0.45, metalness: 0.15 });

  const body = new THREE.Mesh(BUDDY_BODY_GEO, robeMat);
  body.position.y = 0.02;
  const head = new THREE.Mesh(BUDDY_HEAD_GEO, BUDDY_SKIN_MAT);
  head.position.y = 0.68;
  const hat = new THREE.Mesh(BUDDY_HAT_GEO, hatMat);
  hat.position.y = 1.08;

  const eyeL = new THREE.Mesh(BUDDY_EYE_GEO, BUDDY_EYE_MAT);
  eyeL.position.set(-0.15, 0.69, 0.34);
  const eyeR = new THREE.Mesh(BUDDY_EYE_GEO, BUDDY_EYE_MAT);
  eyeR.position.set(0.15, 0.69, 0.34);

  const turnHalo = new THREE.Mesh(
    BUDDY_HALO_GEO,
    new THREE.MeshBasicMaterial({
      color: 0xfde047,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  turnHalo.position.y = -0.38;
  turnHalo.visible = false;

  group.add(body, head, hat, eyeL, eyeR, turnHalo);
  return { group, turnHalo, baseY: 0.0 };
}

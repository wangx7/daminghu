import * as THREE from 'three';
import { SKIN_MAP, type SkinId } from '@daminghu/shared';
import { OverheadChatBubble } from '../../overheadChatBubble';
import { buildSeasonalTuanMesh } from '../../skinRenderer';

export function keepAliveGeo<T extends THREE.BufferGeometry>(geo: T): T {
  (geo.userData as { keepAlive?: boolean }).keepAlive = true;
  return geo;
}

export function keepAliveMat<T extends THREE.Material>(mat: T): T {
  (mat.userData as { keepAlive?: boolean }).keepAlive = true;
  return mat;
}

export function formatMatchDuration(startedAtMs: number, endedAtMs?: number): string {
  const sec = Math.max(1, Math.round(((endedAtMs ?? Date.now()) - startedAtMs) / 1000));
  const mm = String(Math.floor(sec / 60)).padStart(2, '0');
  const ss = String(sec % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

/** 3D 桌面棋子通用平滑抛物线补间（移动 / 翻面 / 跳棋逐孔连跳 / 出牌飞入） */
export interface PieceHopTween {
  object: THREE.Object3D;
  waypoints: THREE.Vector3[];
  duration: number;
  arcHeight: number;
  elapsed: number;
  /** 可选 180° 空中翻面旋转（用于 4×4 狮虎兽盲牌翻转！） */
  flipFromZ?: number;
  flipToZ?: number;
  onStep?: (segIdx: number) => void;
  lastSegIdx?: number;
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

    if (tw.onStep && segIdx !== tw.lastSegIdx) {
      tw.lastSegIdx = segIdx;
      tw.onStep(segIdx);
    }

    const a = tw.waypoints[segIdx];
    const b = tw.waypoints[segIdx + 1];
    tw.object.position.lerpVectors(a, b, ease);
    tw.object.position.y += Math.sin(localP * Math.PI) * tw.arcHeight;

    if (tw.flipFromZ !== undefined && tw.flipToZ !== undefined) {
      const smoothFlip = totalP < 0.5 ? 2 * totalP * totalP : 1 - Math.pow(-2 * totalP + 2, 2) / 2;
      tw.object.rotation.z = THREE.MathUtils.lerp(tw.flipFromZ, tw.flipToZ, smoothFlip);
    }

    if (totalP >= 1) {
      tw.object.position.copy(tw.waypoints[tw.waypoints.length - 1]);
      if (tw.flipToZ !== undefined) tw.object.rotation.z = tw.flipToZ;
      tweens.splice(i, 1);
    }
  }
}

const HALO_GEO = keepAliveGeo(new THREE.RingGeometry(0.46, 0.62, 28).rotateX(-Math.PI / 2));
const CROWN_GEO = keepAliveGeo(new THREE.ConeGeometry(0.24, 0.22, 6));
const CROWN_MAT = keepAliveMat(
  new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    emissive: new THREE.Color(0xb45309),
    emissiveIntensity: 0.45,
    roughness: 0.2,
    metalness: 0.85,
  }),
);

// 缓存 4 套四季国风团团共享几何体，避免多局重复 Vox 网格构建！
const cachedTuanGeo = new Map<SkinId, THREE.BufferGeometry>();
let sharedTuanMat: THREE.Material | null = null;

function createSharedSeasonalMesh(skinId: SkinId): THREE.Mesh {
  let geo = cachedTuanGeo.get(skinId);
  if (!geo || !sharedTuanMat) {
    const built = buildSeasonalTuanMesh(SKIN_MAP[skinId]);
    geo = keepAliveGeo(built.geometry);
    cachedTuanGeo.set(skinId, geo);
    if (!sharedTuanMat) {
      sharedTuanMat = keepAliveMat(built.material as THREE.Material);
    }
  }
  const mesh = new THREE.Mesh(geo, sharedTuanMat);
  mesh.scale.set(0.122, 0.106, 0.122); // 自然温润坐姿微蹲比例
  mesh.position.y = 0.08;
  return mesh;
}

export interface SeatedCompanionHandle {
  group: THREE.Group;
  avatar: THREE.Mesh;
  turnHalo: THREE.Mesh;
  crown: THREE.Mesh;
  bubble: OverheadChatBubble;
  baseY: number;
  cheerTimer: number;
  say: (text: string) => void;
  cheer: () => void;
  update: (dt: number, elapsed: number, isActiveTurn: boolean, visible?: boolean) => void;
  dispose: () => void;
}

const SKIN_CYCLE: SkinId[] = ['spring_willow', 'autumn_maple', 'winter_snow', 'summer_lotus'];

/**
 * 构建端坐在红木圆凳（r = 3.95m, y = -0.44m 相对桌面）上的精致四季国风体素「明湖茶友」：
 * - 采用真实大明湖四季团团角色模型（春柳花环/秋枫雅帽/冬雪绒帽/夏荷草帽），彻底告别方块假人！
 * - 精准坐在圆凳中心绝不穿桌，支持思考微倾、欢呼跳跃、地主金冠与头顶 3D 冒泡聊天气泡！
 */
export function createSeatedGuofengCompanion(
  seatSlotIndex: number,
  localX: number,
  localZ: number,
  skinOverride?: SkinId,
): SeatedCompanionHandle {
  const skinId = skinOverride ?? SKIN_CYCLE[Math.abs(seatSlotIndex) % SKIN_CYCLE.length];
  // 圆凳顶面在桌面局部系下高度为 0.56 - 1.00 = -0.44m
  const baseY = -0.42;
  const group = new THREE.Group();
  group.position.set(localX, baseY, localZ);
  group.rotation.y = Math.atan2(-localX, -localZ);

  const avatar = createSharedSeasonalMesh(skinId);
  group.add(avatar);

  const turnHalo = new THREE.Mesh(
    HALO_GEO,
    new THREE.MeshBasicMaterial({
      color: 0xfde047,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  turnHalo.position.y = 0.02;
  turnHalo.visible = false;
  group.add(turnHalo);

  const crown = new THREE.Mesh(CROWN_GEO, CROWN_MAT);
  crown.position.set(0, 1.92, 0);
  crown.visible = false;
  group.add(crown);

  const bubble = new OverheadChatBubble();
  bubble.setBaseHeight(2.35);
  group.add(bubble.sprite);

  const handle: SeatedCompanionHandle = {
    group,
    avatar,
    turnHalo,
    crown,
    bubble,
    baseY,
    cheerTimer: 0,
    say(text: string) {
      bubble.push(text, 4.2);
    },
    cheer() {
      handle.cheerTimer = 0.65;
    },
    update(dt: number, elapsed: number, isActiveTurn: boolean, visible = true) {
      group.visible = visible;
      if (!visible) return;
      turnHalo.visible = isActiveTurn;
      if (isActiveTurn) {
        const s = 1 + Math.sin(elapsed * 5.0) * 0.08;
        turnHalo.scale.set(s, s, 1);
      }
      let hop = Math.sin(elapsed * 2.1 + seatSlotIndex * 1.4) * 0.025;
      if (handle.cheerTimer > 0) {
        handle.cheerTimer = Math.max(0, handle.cheerTimer - dt);
        hop += Math.abs(Math.sin(handle.cheerTimer * Math.PI * 3)) * 0.22;
      }
      group.position.y = baseY + hop;
      // 轮到自己思考时微微前倾看牌盘
      const targetLean = isActiveTurn ? 0.11 + Math.sin(elapsed * 3.6) * 0.04 : 0.02;
      avatar.rotation.x = THREE.MathUtils.lerp(avatar.rotation.x, targetLean, Math.min(1, dt * 8));
      if (crown.visible) {
        crown.rotation.y = elapsed * 1.8;
      }
      bubble.update(dt);
    },
    dispose() {
      bubble.dispose();
      turnHalo.material.dispose();
    },
  };
  return handle;
}

/**
 * 在 boardMount 局部坐标系中计算外圈 6 张红木圆凳的精确中心坐标（r = 3.95m）
 * - stoolIdx 0 = 玩家主位 (0, +3.95)
 * - stoolIdx 3 = 正北对岸位 (0, -3.95)
 * - stoolIdx 1..5 顺/逆时针对应全桌 6 席！
 */
export function getStoolLocalXZ(stoolIdx: number): [number, number] {
  // 在 arena 世界系中 ang = PI + (i/6)*2PI，经 boardMount.rotation.y = -PI/2 变换后：
  // i=0 -> (0, +3.95); i=1 -> (-3.42, +1.975); i=2 -> (-3.42, -1.975);
  // i=3 -> (0, -3.95); i=4 -> (+3.42, -1.975); i=5 -> (+3.42, +1.975)
  const ang = (stoolIdx / 6) * Math.PI * 2;
  return [-Math.sin(ang) * 3.95, Math.cos(ang) * 3.95];
}

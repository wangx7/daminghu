import * as THREE from 'three';
import { SKIN_MAP, type SkinId } from '@daminghu/shared';
import { OverheadChatBubble } from '../../overheadChatBubble';
import { buildSeasonalTuanMesh } from '../../skinRenderer';
import { disposeObject3D } from '../../threeDispose';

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

/** 3D 桌面棋子通用平滑抛物线补间（移动 / 曲线跃迁 / 预抬起提示 / 翻面 / 跳棋逐孔连跳 / 被吃飞入木槽） */
export interface PieceHopTween {
  object: THREE.Object3D;
  waypoints: THREE.Vector3[];
  duration: number;
  arcHeight: number;
  elapsed: number;
  /** 可选延迟（秒），用于吃子飞槽或分段联动 */
  delay?: number;
  /** 可选起飞前“抬子蓄势”时长与高度（让玩家清晰捕捉 AI 或对手选中的起子位置） */
  preLiftDuration?: number;
  preLiftHeight?: number;
  /** 可选平滑 3D 路径曲线（例如象棋马走日弧线、跳棋平滑路径） */
  curve?: THREE.Curve<THREE.Vector3>;
  /** 可选同步跟随的棋子地面投影 Mesh */
  shadow?: THREE.Object3D;
  shadowY?: number;
  /** 棋子落地基准 Y（用于计算投影缩放与着陆回弹） */
  baseY?: number;
  /** 可选飞行前倾幅度（弧度，落地自动归零） */
  tiltAmount?: number;
  /** 可选缩放插值（用于被吃棋子飞入侧槽缩至迷你尺寸） */
  scaleFrom?: number;
  scaleTo?: number;
  /** 可选飞行中绕 Y 轴附加旋转角 */
  spinY?: number;
  /** 可选缓动曲线，默认 cubic 更丝滑 */
  easeMode?: 'inOutCubic' | 'outCubic' | 'inOutQuad';
  /** 可选 180° 空中翻面旋转（用于 4×4 狮虎兽盲牌翻转！） */
  flipFromZ?: number;
  flipToZ?: number;
  onStart?: () => void;
  onProgress?: (flightProgress: number, pos: THREE.Vector3) => void;
  onStep?: (segIdx: number) => void;
  onComplete?: () => void;
  lastSegIdx?: number;
  _started?: boolean;
  _baseRotY?: number;
}

const _tmpCurvePos = new THREE.Vector3();
const _tmpCurveTan = new THREE.Vector3();

function evalEase(t: number, mode: PieceHopTween['easeMode']): number {
  const x = Math.max(0, Math.min(1, t));
  if (mode === 'outCubic') return 1 - Math.pow(1 - x, 3);
  if (mode === 'inOutQuad') return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
  // 默认 smooth inOutCubic：起止极柔和、中段迅捷利落
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

function updateTweenShadow(tw: PieceHopTween, x: number, z: number, liftHeight: number) {
  if (!tw.shadow) return;
  const sy = tw.shadowY ?? tw.shadow.position.y;
  tw.shadow.position.set(x, sy, z);
  const scale = THREE.MathUtils.clamp(1 - liftHeight * 0.52, 0.56, 1.0);
  tw.shadow.scale.set(scale, scale, 1);
}

export function stepPieceTweens(tweens: PieceHopTween[], dt: number) {
  for (let i = tweens.length - 1; i >= 0; i--) {
    const tw = tweens[i];
    tw.elapsed += dt;

    const delay = tw.delay ?? 0;
    if (tw.elapsed < delay) {
      continue;
    }

    const activeElapsed = tw.elapsed - delay;
    const preLiftDur = tw.preLiftDuration ?? 0;
    const preLiftH = tw.preLiftHeight ?? 0;
    const startPt = tw.waypoints[0];
    const baseY = tw.baseY ?? startPt.y;

    // 阶段 1：起飞前原地柔顺抬起（让视线先锁定起子位置）
    if (preLiftDur > 0 && activeElapsed < preLiftDur) {
      const u = Math.min(1, activeElapsed / preLiftDur);
      const liftEase = 1 - Math.pow(1 - u, 2.2);
      const curLift = preLiftH * liftEase;
      tw.object.position.set(startPt.x, startPt.y + curLift, startPt.z);
      updateTweenShadow(tw, startPt.x, startPt.z, curLift);
      continue;
    }

    if (!tw._started) {
      tw._started = true;
      tw._baseRotY = tw.object.rotation.y;
      tw.onStart?.();
    }

    const flightElapsed = activeElapsed - preLiftDur;
    const totalP = Math.min(1, flightElapsed / Math.max(0.05, tw.duration));
    const ease = evalEase(totalP, tw.easeMode);
    const liftCarry = preLiftH > 0 ? preLiftH * (1 - totalP) * (1 - totalP) : 0;

    if (tw.curve) {
      tw.curve.getPoint(ease, _tmpCurvePos);
      const hopY = Math.sin(totalP * Math.PI) * tw.arcHeight + liftCarry;
      tw.object.position.set(_tmpCurvePos.x, _tmpCurvePos.y + hopY, _tmpCurvePos.z);

      if (tw.tiltAmount && totalP < 1) {
        tw.curve.getTangent(Math.min(0.99, ease), _tmpCurveTan);
        const tiltFactor = Math.sin(totalP * Math.PI) * tw.tiltAmount;
        tw.object.rotation.x = _tmpCurveTan.z * tiltFactor;
        tw.object.rotation.z = -_tmpCurveTan.x * tiltFactor;
      }
      updateTweenShadow(tw, _tmpCurvePos.x, _tmpCurvePos.z, Math.max(0, tw.object.position.y - baseY));
    } else {
      const segCount = Math.max(1, tw.waypoints.length - 1);
      const scaled = totalP * segCount;
      const segIdx = Math.min(segCount - 1, Math.floor(scaled));
      const localP = scaled - segIdx;
      const segEase = evalEase(localP, tw.easeMode ?? 'inOutQuad');

      if (tw.onStep && segIdx !== tw.lastSegIdx) {
        tw.lastSegIdx = segIdx;
        tw.onStep(segIdx);
      }

      const a = tw.waypoints[segIdx];
      const b = tw.waypoints[segIdx + 1];
      tw.object.position.lerpVectors(a, b, segEase);
      const hopY = Math.sin(localP * Math.PI) * tw.arcHeight + liftCarry;
      tw.object.position.y += hopY;

      if (tw.tiltAmount && totalP < 1) {
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 1e-4) {
          const tiltFactor = Math.sin(localP * Math.PI) * tw.tiltAmount;
          tw.object.rotation.x = (dz / dist) * tiltFactor;
          tw.object.rotation.z = -(dx / dist) * tiltFactor;
        }
      }
      updateTweenShadow(tw, tw.object.position.x, tw.object.position.z, Math.max(0, tw.object.position.y - baseY));
    }

    if (tw.scaleFrom !== undefined && tw.scaleTo !== undefined) {
      const sc = THREE.MathUtils.lerp(tw.scaleFrom, tw.scaleTo, ease);
      tw.object.scale.setScalar(sc);
    }

    if (tw.spinY !== undefined && tw._baseRotY !== undefined) {
      tw.object.rotation.y = tw._baseRotY + tw.spinY * ease;
    }

    if (tw.flipFromZ !== undefined && tw.flipToZ !== undefined) {
      const smoothFlip = evalEase(totalP, 'inOutQuad');
      tw.object.rotation.z = THREE.MathUtils.lerp(tw.flipFromZ, tw.flipToZ, smoothFlip);
    }

    tw.onProgress?.(ease, tw.object.position);

    if (totalP >= 1) {
      const endPt = tw.waypoints[tw.waypoints.length - 1];
      tw.object.position.copy(endPt);
      if (tw.tiltAmount) {
        tw.object.rotation.x = 0;
        if (tw.flipToZ === undefined) tw.object.rotation.z = 0;
      }
      if (tw.flipToZ !== undefined) tw.object.rotation.z = tw.flipToZ;
      if (tw.scaleTo !== undefined) tw.object.scale.setScalar(tw.scaleTo);
      if (tw.spinY !== undefined && tw._baseRotY !== undefined) {
        tw.object.rotation.y = tw._baseRotY + tw.spinY;
      }
      updateTweenShadow(tw, endPt.x, endPt.z, 0);
      tweens.splice(i, 1);
      tw.onComplete?.();
    }
  }
}

const TRAIL_ARROW_GEO = keepAliveGeo(new THREE.ConeGeometry(0.048, 0.125, 12).rotateX(Math.PI / 2));
const TRAIL_SPARK_GEO = keepAliveGeo(new THREE.SphereGeometry(0.024, 10, 8));
const IMPACT_RING_GEO = keepAliveGeo(new THREE.RingGeometry(0.08, 0.145, 32).rotateX(-Math.PI / 2));
const IMPACT_OUTER_GEO = keepAliveGeo(new THREE.RingGeometry(0.11, 0.145, 32).rotateX(-Math.PI / 2));

const _trailPt = new THREE.Vector3();
const _trailTan = new THREE.Vector3();
const _trailLook = new THREE.Vector3();

/**
 * 3D 走棋动态轨迹光带：
 * - 飞行中随棋子进度逐段延展（TubeGeometry.setDrawRange），清晰呈现直线、马走日弧线或连跳路径
 * - 前端配方向箭头指明起止方向
 * - 落子后保留柔和半透明轨迹，并有流光微粒持续沿起点→终点轻柔流淌，随时一眼看清上一步走法
 */
export class MovePathTrail3D {
  public readonly group = new THREE.Group();
  private curve: THREE.Curve<THREE.Vector3> | null = null;
  private coreMesh: THREE.Mesh | null = null;
  private haloMesh: THREE.Mesh | null = null;
  private coreMat: THREE.MeshBasicMaterial;
  private haloMat: THREE.MeshBasicMaterial;
  private arrowMat: THREE.MeshBasicMaterial;
  private arrowMesh: THREE.Mesh;
  private sparkMat: THREE.MeshBasicMaterial;
  private sparks: THREE.Mesh[] = [];
  private tubularSegments = 48;
  private radialSegments = 6;
  private progress = 1;
  private active = false;

  constructor() {
    this.coreMat = new THREE.MeshBasicMaterial({
      color: 0xfde047,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    this.haloMat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.34,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.arrowMat = new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    });
    this.arrowMesh = new THREE.Mesh(TRAIL_ARROW_GEO, this.arrowMat);
    this.arrowMesh.visible = false;
    this.group.add(this.arrowMesh);

    this.sparkMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    for (let i = 0; i < 2; i++) {
      const sp = new THREE.Mesh(TRAIL_SPARK_GEO, this.sparkMat);
      sp.visible = false;
      this.group.add(sp);
      this.sparks.push(sp);
    }
  }

  public setCurve(
    curve: THREE.Curve<THREE.Vector3>,
    coreColor: number,
    haloColor: number,
    options?: { radius?: number; initialProgress?: number; segments?: number; arrowScale?: number },
  ) {
    this.clearMeshes();
    this.curve = curve;
    this.tubularSegments = options?.segments ?? 48;
    const radius = options?.radius ?? 0.017;

    this.coreMat.color.setHex(coreColor);
    this.haloMat.color.setHex(haloColor);
    this.arrowMat.color.setHex(coreColor);
    this.sparkMat.color.setHex(coreColor);

    const coreGeo = new THREE.TubeGeometry(curve, this.tubularSegments, radius, this.radialSegments, false);
    const haloGeo = new THREE.TubeGeometry(curve, this.tubularSegments, radius * 2.15, this.radialSegments, false);

    this.coreMesh = new THREE.Mesh(coreGeo, this.coreMat);
    this.haloMesh = new THREE.Mesh(haloGeo, this.haloMat);
    this.group.add(this.haloMesh, this.coreMesh);

    const aScale = options?.arrowScale ?? 1.0;
    this.arrowMesh.scale.setScalar(aScale);
    this.active = true;
    this.setProgress(options?.initialProgress ?? 1);
  }

  public setProgress(p: number) {
    this.progress = Math.max(0, Math.min(1, p));
    if (!this.curve || !this.coreMesh || !this.haloMesh) return;

    const ringIndices = this.radialSegments * 6;
    const segsToDraw = Math.round(this.progress * this.tubularSegments);
    const drawCount = segsToDraw * ringIndices;
    this.coreMesh.geometry.setDrawRange(0, drawCount);
    this.haloMesh.geometry.setDrawRange(0, drawCount);

    const showArrow = this.progress > 0.06;
    this.arrowMesh.visible = showArrow;
    if (showArrow) {
      const t = this.progress >= 0.999 ? 0.9 : Math.max(0.06, Math.min(0.95, this.progress));
      this.curve.getPoint(t, _trailPt);
      this.curve.getTangent(t, _trailTan);
      this.arrowMesh.position.copy(_trailPt);
      _trailLook.copy(_trailPt).add(_trailTan);
      this.arrowMesh.lookAt(_trailLook);
    }

    // 飞行中高亮清晰，落地后转为柔和常驻提示
    const inFlight = this.progress < 0.999;
    this.coreMat.opacity = inFlight ? 0.92 : 0.56;
    this.haloMat.opacity = inFlight ? 0.42 : 0.22;
    this.arrowMat.opacity = inFlight ? 0.96 : 0.82;
    if (inFlight) {
      for (const sp of this.sparks) sp.visible = false;
    }
  }

  public update(_dt: number, elapsed: number) {
    if (!this.active || !this.curve) return;
    if (this.progress >= 0.999) {
      // 落子后持续有微光沿起点→终点缓缓流动，一眼看清来路与去向
      this.coreMat.opacity = 0.52 + Math.sin(elapsed * 3.2) * 0.1;
      this.haloMat.opacity = 0.2 + Math.sin(elapsed * 3.2) * 0.06;
      for (let i = 0; i < this.sparks.length; i++) {
        const sp = this.sparks[i];
        const phase = (elapsed * 0.55 + i * 0.5) % 1;
        this.curve.getPoint(phase, _trailPt);
        sp.position.copy(_trailPt);
        const edgeFade = Math.sin(phase * Math.PI);
        sp.scale.setScalar(0.55 + edgeFade * 0.7);
        sp.visible = edgeFade > 0.08;
      }
    }
  }

  private clearMeshes() {
    if (this.coreMesh) {
      this.group.remove(this.coreMesh);
      this.coreMesh.geometry.dispose();
      this.coreMesh = null;
    }
    if (this.haloMesh) {
      this.group.remove(this.haloMesh);
      this.haloMesh.geometry.dispose();
      this.haloMesh = null;
    }
  }

  public clear() {
    this.clearMeshes();
    this.curve = null;
    this.active = false;
    this.arrowMesh.visible = false;
    for (const sp of this.sparks) sp.visible = false;
  }

  public dispose() {
    this.clear();
    this.coreMat.dispose();
    this.haloMat.dispose();
    this.arrowMat.dispose();
    this.sparkMat.dispose();
    disposeObject3D(this.group);
  }
}

/** 3D 落子 / 吃子 / 将军 双环扩散冲击涟漪 */
export class ImpactRipple3D {
  public readonly group = new THREE.Group();
  private innerMesh: THREE.Mesh;
  private outerMesh: THREE.Mesh;
  private innerMat: THREE.MeshBasicMaterial;
  private outerMat: THREE.MeshBasicMaterial;
  private timer = 0;
  private duration = 0.42;
  private maxScale = 2.1;

  constructor() {
    this.innerMat = new THREE.MeshBasicMaterial({
      color: 0xfde047,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.outerMat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.innerMesh = new THREE.Mesh(IMPACT_RING_GEO, this.innerMat);
    this.outerMesh = new THREE.Mesh(IMPACT_OUTER_GEO, this.outerMat);
    this.group.add(this.innerMesh, this.outerMesh);
    this.group.visible = false;
  }

  public trigger(x: number, y: number, z: number, colorHex: number, options?: { duration?: number; maxScale?: number }) {
    this.group.position.set(x, y, z);
    this.innerMat.color.setHex(colorHex);
    this.outerMat.color.setHex(colorHex);
    this.duration = options?.duration ?? 0.44;
    this.maxScale = options?.maxScale ?? 2.1;
    this.timer = this.duration;
    this.innerMesh.scale.setScalar(0.55);
    this.outerMesh.scale.setScalar(0.45);
    this.innerMat.opacity = 0.92;
    this.outerMat.opacity = 0.72;
    this.group.visible = true;
  }

  public update(dt: number) {
    if (this.timer <= 0) return;
    this.timer = Math.max(0, this.timer - dt);
    const p = 1 - this.timer / Math.max(0.05, this.duration);
    const easeOut = 1 - Math.pow(1 - p, 2.4);
    this.innerMesh.scale.setScalar(0.55 + easeOut * (this.maxScale - 0.55));
    this.outerMesh.scale.setScalar(0.45 + easeOut * (this.maxScale * 1.28 - 0.45));
    this.innerMat.opacity = (1 - p) * 0.9;
    this.outerMat.opacity = Math.max(0, (1 - p * 1.15)) * 0.65;
    if (this.timer === 0) {
      this.group.visible = false;
    }
  }

  public hide() {
    this.timer = 0;
    this.group.visible = false;
  }

  public dispose() {
    this.innerMat.dispose();
    this.outerMat.dispose();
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

import * as THREE from 'three';
import { Vox } from './legacy/voxel/vox.js';
import { sampleTerrain } from './legacy/map_data.js';
import type { WorldCollider } from './legacy/collider.js';
import { createPlatformCanvas, getDefaultPlatformAdapter, type PlatformAdapter } from './platformAdapter';
import { disposeObject3D } from './threeDispose';

/** 北极阁南侧长石阶东旁平地（传送北极阁 161, -328 抬头右前方即见） */
export const FORTUNE_NPC_POS = {
  x: 171,
  z: -334,
  baseYaw: -0.45,
};

function createBannerTexture(platform: PlatformAdapter): THREE.CanvasTexture | null {
  const canvas = createPlatformCanvas(256, 512, platform);
  if (!canvas) return null;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // 宣纸微黄布幡底色
  ctx.fillStyle = '#f6ecd7';
  ctx.fillRect(0, 0, 256, 512);

  // 靛青与朱砂双边框
  ctx.strokeStyle = '#243b55';
  ctx.lineWidth = 10;
  ctx.strokeRect(12, 12, 232, 488);
  ctx.strokeStyle = '#b91c1c';
  ctx.lineWidth = 3;
  ctx.strokeRect(24, 24, 208, 464);

  // 顶部太极徽记
  ctx.fillStyle = '#1e293b';
  ctx.beginPath();
  ctx.arc(128, 76, 30, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f6ecd7';
  ctx.beginPath();
  ctx.arc(128, 76, 26, -Math.PI / 2, Math.PI / 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(128, 63, 13, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#1e293b';
  ctx.beginPath();
  ctx.arc(128, 89, 13, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(128, 63, 4.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f6ecd7';
  ctx.beginPath();
  ctx.arc(128, 89, 4.5, 0, Math.PI * 2);
  ctx.fill();

  // 竖排书法主字：周易问卜
  ctx.fillStyle = '#1e293b';
  ctx.font = 'bold 58px WK, "Kaiti SC", "STKaiti", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const mainChars = ['周', '易', '问', '卜'];
  mainChars.forEach((ch, idx) => {
    ctx.fillText(ch, 152, 168 + idx * 72);
  });

  // 左侧小字：青云道长
  ctx.fillStyle = '#991b1b';
  ctx.font = 'bold 28px WK, "Kaiti SC", "STKaiti", serif';
  const subChars = ['青', '云', '道', '长'];
  subChars.forEach((ch, idx) => {
    ctx.fillText(ch, 78, 188 + idx * 52);
  });

  // 底部朱砂闲章
  ctx.fillStyle = '#b91c1c';
  ctx.fillRect(60, 424, 36, 36);
  ctx.fillStyle = '#fdf8ee';
  ctx.font = 'bold 22px serif';
  ctx.fillText('易', 78, 444);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createNameplateSprite(platform: PlatformAdapter): THREE.Sprite {
  const canvas = createPlatformCanvas(512, 128, platform);
  const ctx = canvas?.getContext('2d') ?? null;
  if (!canvas || !ctx) {
    const fallbackMat = new THREE.SpriteMaterial({ transparent: true, opacity: 0, depthTest: false });
    const fallbackSprite = new THREE.Sprite(fallbackMat);
    fallbackSprite.scale.set(4.8, 1.2, 1);
    return fallbackSprite;
  }

  ctx.clearRect(0, 0, 512, 128);
  ctx.fillStyle = 'rgba(20, 28, 38, 0.82)';
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(18, 22, 476, 84, 42);
  } else {
    ctx.rect(18, 22, 476, 84);
  }
  ctx.fill();

  ctx.strokeStyle = 'rgba(245, 208, 118, 0.88)';
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.fillStyle = '#fde68a';
  ctx.font = 'bold 40px WK, "PingFang SC", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('☯ 青云道长 · 卜算问卦', 256, 66);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(4.8, 1.2, 1);
  return sprite;
}

function buildDaoistMaster(solidMat: THREE.Material): {
  group: THREE.Group;
  whisk: THREE.Object3D;
  baguaDisc: THREE.Object3D;
  ribbons: THREE.Object3D[];
  auraMotes: THREE.Object3D[];
} {
  const v = new Vox();
  // 清雅国风仙道配色：月白内袍 + 天青黛蓝鹤氅 + 淡金云边 + 碧玉丝绦 + 雪白长须
  const WHITE = 0xf4f7fb;
  const CLOUD = 0xdfe9f5;
  const CYAN = 0x3b6e9c;
  const INDIGO = 0x1e3a5f;
  const GOLD = 0xe9c46a;
  const JADE = 0x2a9d8f;
  const JADE_L = 0x7dd3c8;
  const SKIN = 0xffdfc4;
  const CHEEK = 0xf4b6a8;
  const HAIR = 0xf8fafc;
  const HAIR_S = 0xdbe4ee;
  const EYE = 0x1f2937;
  const CROWN = 0x1e293b;
  const SHOE = 0x263241;

  // 1. 优雅外撇的 A 字月白长袍下摆（y: 0..14）
  for (let y = 0; y <= 14; y++) {
    const rx = Math.round(5.4 - y * 0.14);
    const rz = Math.round(3.6 - y * 0.08);
    for (let x = -rx; x <= rx; x++) {
      for (let z = -rz; z <= rz; z++) {
        // 削角做成圆润衣摆轮廓
        if (Math.abs(x) === rx && Math.abs(z) === rz) continue;
        if (y === 0) {
          v.set(x, y, z, Math.abs(x) <= 2 ? SHOE : CLOUD);
          continue;
        }
        const isEdge = Math.abs(x) === rx || Math.abs(z) === rz;
        // 外罩天青鹤氅（两侧与背后），正面留出月白内袍 + 淡金云纹下摆
        if (z < 0 || Math.abs(x) >= rx - 1) {
          v.set(x, y, z, y <= 2 ? GOLD : isEdge && y % 3 === 0 ? CYAN : INDIGO);
        } else if (y === 1 || y === 2) {
          v.set(x, y, z, (x + y) % 2 === 0 ? CYAN : CLOUD); // 云水纹底边
        } else {
          v.set(x, y, z, Math.abs(x) === 0 ? GOLD : WHITE);
        }
      }
    }
  }

  // 2. 挺拔上身 + 交领右衽道袍 + 碧玉腰带与玉佩（y: 15..23）
  for (let y = 15; y <= 23; y++) {
    const rx = 4;
    const rz = 2;
    for (let x = -rx; x <= rx; x++) {
      for (let z = -rz; z <= rz; z++) {
        if (Math.abs(x) === rx && Math.abs(z) === rz) continue;
        if (y === 15) {
          v.set(x, y, z, JADE); // 碧青丝绦腰带
        } else if (z === rz) {
          // 交领右衽线条（从左上斜向右下的优雅道袍领口）
          const lapel = x + (y - 19);
          if (lapel === 0 || lapel === 1) v.set(x, y, z, GOLD);
          else if (lapel > 1) v.set(x, y, z, INDIGO);
          else v.set(x, y, z, WHITE);
        } else if (z === -rz) {
          v.set(x, y, z, Math.abs(x) <= 1 && y >= 18 && y <= 20 ? GOLD : INDIGO); // 背后太极暗纹
        } else {
          v.set(x, y, z, CYAN);
        }
      }
    }
  }
  // 腰间垂落碧玉佩与淡金流苏
  v.box(-1, 12, 3, -1, 14, 3, JADE_L);
  v.set(-1, 11, 3, GOLD);
  v.set(0, 15, 3, GOLD); // 玉带扣

  // 3. 飘逸宽大的仙鹤广袖（左右自然舒展）
  for (const sx of [-1, 1]) {
    // 肩部与大袖
    for (let y = 16; y <= 22; y++) {
      const sleeveOut = y <= 18 ? 7 : 6;
      for (let ax = 4; ax <= sleeveOut; ax++) {
        for (let z = -1; z <= 2; z++) {
          if (ax === sleeveOut && Math.abs(z) === 2) continue;
          const isCuff = y === 16 || ax === sleeveOut;
          v.set(sx * ax, y, z, isCuff ? (y === 16 ? GOLD : WHITE) : CYAN);
        }
      }
    }
    // 温润双手前伸（左手托浮空八卦盘，右手执拂尘）
    v.box(sx * 5, 17, 3, sx * 6, 18, 4, SKIN);
  }

  // 4. 仙风道骨面容（圆润脸庞、雪白长眉、慈祥笑眼、三缕雪白长髯）
  // 颈部与月白立领
  v.box(-1, 24, -1, 1, 24, 1, SKIN);
  v.box(-2, 24, -2, 2, 24, 0, WHITE);
  // 圆润头部（y: 25..31）
  for (let y = 25; y <= 31; y++) {
    for (let x = -3; x <= 3; x++) {
      for (let z = -2; z <= 2; z++) {
        if (Math.abs(x) === 3 && Math.abs(z) === 2) continue;
        if (y === 31 && (Math.abs(x) === 3 || Math.abs(z) === 2)) continue;
        v.set(x, y, z, z <= -1 ? HAIR : SKIN);
      }
    }
  }
  // 慈眉善目（长白仙眉微扬 + 弯弯笑眼 + 淡淡红润面色）
  v.box(-3, 29, 3, -1, 29, 3, HAIR); // 左雪白长眉
  v.box(1, 29, 3, 3, 29, 3, HAIR);   // 右雪白长眉
  v.set(-2, 28, 3, EYE).set(2, 28, 3, EYE); // 慈目
  v.set(-3, 27, 3, CHEEK).set(3, 27, 3, CHEEK); // 红润双颊
  v.set(0, 27, 3, 0xf2c9ac); // 鼻梁

  // 三缕飘逸雪白长髯（垂落至胸前）
  v.box(-2, 25, 3, 2, 26, 3, HAIR);
  v.box(-2, 23, 3, 2, 24, 3, (x: number) => (Math.abs(x) === 1 ? HAIR_S : HAIR));
  v.box(-1, 20, 3, 1, 22, 3, HAIR);
  v.set(0, 18, 3, HAIR).set(0, 19, 3, HAIR_S); // 须尖轻垂

  // 5. 雪白披肩长发 + 鬓边白丝 + 玉莲道冠 + 翠玉发簪
  v.box(-3, 20, -3, 3, 29, -2, (x: number, y: number) => ((x + y) % 3 === 0 ? HAIR_S : HAIR));
  v.box(-4, 23, -1, -4, 28, 0, HAIR); // 左鬓白丝
  v.box(4, 23, -1, 4, 28, 0, HAIR);   // 右鬓白丝
  v.box(-3, 31, -2, 3, 32, 1, HAIR);  // 顶部发髻
  // 莲花道冠
  v.box(-2, 33, -1, 2, 34, 1, CROWN);
  v.set(-2, 35, 0, GOLD).set(2, 35, 0, GOLD).set(0, 35, 1, GOLD);
  v.box(-1, 35, -1, 1, 36, 0, CROWN);
  v.set(0, 36, 1, GOLD);
  // 横贯一根温润翠玉发簪
  v.box(-4, 34, 0, 4, 34, 0, JADE_L);
  v.set(-4, 34, 0, GOLD).set(4, 34, 0, GOLD);

  const group = new THREE.Group();
  const bodyMesh = v.mesh(solidMat, 0.014);
  bodyMesh.scale.setScalar(0.082);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  group.add(bodyMesh);

  // 独立精细雪白拂尘（右手，紫檀木柄 + 层次飘逸长丝）
  const whiskVox = new Vox();
  whiskVox.box(0, 0, 0, 0, 7, 0, 0x5c2c16); // 紫檀木柄
  whiskVox.set(0, 7, 0, GOLD);              // 金箍
  whiskVox.box(-1, 8, -1, 1, 13, 1, WHITE);
  whiskVox.box(-2, 10, 0, 2, 14, 1, (_x: number, y: number) => (y % 2 === 0 ? WHITE : HAIR_S));
  whiskVox.box(-1, 14, 0, 1, 16, 1, WHITE);
  whiskVox.set(0, 17, 1, WHITE).set(-1, 15, 2, WHITE).set(1, 15, 2, WHITE);
  const whisk = whiskVox.mesh(solidMat, 0.015);
  whisk.scale.setScalar(0.075);
  whisk.position.set(0.52, 1.44, 0.34);
  whisk.rotation.set(0.28, 0, -0.18);
  group.add(whisk);

  // 左手浮空自转玄金太极八卦盘
  const baguaGroup = new THREE.Group();
  const discGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.035, 8);
  const discMat = new THREE.MeshStandardMaterial({
    color: 0xe9c46a,
    emissive: new THREE.Color(0xf59e0b),
    emissiveIntensity: 0.42,
    roughness: 0.35,
    metalness: 0.45,
  });
  const discMesh = new THREE.Mesh(discGeo, discMat);
  baguaGroup.add(discMesh);
  const innerRing = new THREE.Mesh(
    new THREE.RingGeometry(0.08, 0.14, 16),
    new THREE.MeshBasicMaterial({ color: 0x1e293b, side: THREE.DoubleSide }),
  );
  innerRing.rotation.x = -Math.PI / 2;
  innerRing.position.y = 0.02;
  baguaGroup.add(innerRing);
  baguaGroup.position.set(-0.52, 1.62, 0.38);
  group.add(baguaGroup);

  // 肩后两缕飘动仙袂丝带
  const ribbonMat = new THREE.MeshStandardMaterial({
    color: 0xe0f2fe,
    emissive: new THREE.Color(0x7dd3fc),
    emissiveIntensity: 0.15,
    roughness: 0.7,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.88,
  });
  const ribbons: THREE.Object3D[] = [];
  for (const sx of [-1, 1]) {
    const rGeo = new THREE.PlaneGeometry(0.16, 1.25);
    rGeo.translate(0, -0.62, 0);
    const rMesh = new THREE.Mesh(rGeo, ribbonMat);
    rMesh.position.set(sx * 0.46, 1.88, -0.22);
    rMesh.rotation.y = sx * 0.35;
    group.add(rMesh);
    ribbons.push(rMesh);
  }

  // 周身 5 颗淡淡的金色灵气微粒（仙气飘飘）
  const auraMotes: THREE.Object3D[] = [];
  const moteGeo = new THREE.OctahedronGeometry(0.045, 0);
  const moteMat = new THREE.MeshBasicMaterial({
    color: 0xfef08a,
    transparent: true,
    opacity: 0.72,
  });
  for (let i = 0; i < 5; i++) {
    const m = new THREE.Mesh(moteGeo, moteMat);
    group.add(m);
    auraMotes.push(m);
  }

  return { group, whisk, baguaDisc: baguaGroup, ribbons, auraMotes };
}

function buildDivinationStall(solidMat: THREE.Material, platform: PlatformAdapter): {
  stallGroup: THREE.Group;
  bannerMesh: THREE.Mesh;
  lanternMat: THREE.MeshStandardMaterial;
  lanternLight: {
    anchor: THREE.Object3D;
    color: THREE.Color;
    intensity: number;
    distance: number;
    decay: number;
  };
} {
  const stallGroup = new THREE.Group();
  const v = new Vox();
  const WOOD = 0x6b3e26;
  const WOOD_D = 0x4a2918;
  const CLOTH = 0xd99b26; // 明黄桌布
  const CLOTH_TRIM = 0x991b1b;
  const BAMBOO = 0x84a955;
  const STICK = 0xf3d59b;
  const COIN = 0xfbbf24;

  // 八仙案几（宽 16 格 × 深 8 格 × 高 7 格）
  for (const [lx, lz] of [[-7, -3], [7, -3], [-7, 3], [7, 3]]) {
    v.box(lx, 0, lz, lx, 6, lz, WOOD_D);
  }
  v.box(-8, 7, -4, 8, 7, 4, WOOD);
  // 桌布垂边
  v.box(-7, 4, 4, 7, 6, 4, (_x: number, y: number) => (y === 4 ? CLOTH_TRIM : CLOTH));
  v.box(-1, 5, 4, 1, 6, 4, 0x1e293b); // 桌布正中太极印
  // 桌案竹签筒挪至最左前角并收矮，避免遮挡青云道长身姿与长须
  v.box(-7, 8, -2, -6, 9, -1, BAMBOO);
  v.set(-7, 10, -2, STICK).set(-6, 10, -1, STICK).set(-6, 10, -2, STICK);
  // 三枚铜钱 + 线装易经（偏右侧摆放）
  v.set(1, 8, 1, COIN).set(3, 8, 0, COIN).set(2, 8, -1, COIN);
  v.box(4, 8, -2, 7, 8, 2, 0x1d4ed8);
  v.box(5, 9, -1, 6, 9, 1, 0xfef3c7);

  // 右侧挑幡竹竿与灯笼架
  v.box(9, 0, -3, 9, 24, -3, BAMBOO);
  v.box(9, 24, -3, 14, 24, -3, BAMBOO);
  // 左侧红木灯笼柱
  v.box(-9, 0, -3, -9, 18, -3, WOOD_D);
  v.box(-9, 18, -3, -7, 18, -3, WOOD_D);

  const tableMesh = v.mesh(solidMat, 0.02);
  tableMesh.scale.setScalar(0.18);
  tableMesh.castShadow = true;
  tableMesh.receiveShadow = true;
  stallGroup.add(tableMesh);

  // 飘动布幡
  const bannerTex = createBannerTexture(platform);
  const bannerGeo = new THREE.PlaneGeometry(1.15, 2.3);
  const bannerMat = new THREE.MeshStandardMaterial({
    ...(bannerTex ? { map: bannerTex } : { color: 0xf6ecd7 }),
    roughness: 0.85,
    side: THREE.DoubleSide,
  });
  const bannerMesh = new THREE.Mesh(bannerGeo, bannerMat);
  bannerMesh.position.set(2.15, 3.05, -0.54);
  bannerMesh.castShadow = true;
  stallGroup.add(bannerMesh);

  // 暖黄国风灯笼
  const lanternMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: new THREE.Color(0xff9900),
    emissiveIntensity: 0.35,
    roughness: 0.5,
  });
  const lanternGeo = new THREE.BoxGeometry(0.42, 0.56, 0.42);
  const lantern = new THREE.Mesh(lanternGeo, lanternMat);
  lantern.position.set(-1.35, 2.9, -0.54);
  stallGroup.add(lantern);

  const lanternAnchor = new THREE.Object3D();
  lanternAnchor.position.set(-1.35, 2.8, -0.54);
  stallGroup.add(lanternAnchor);
  const lanternLight = {
    anchor: lanternAnchor,
    color: new THREE.Color(0xffaa33),
    intensity: 0,
    distance: 12,
    decay: 1.8,
  };

  return { stallGroup, bannerMesh, lanternMat, lanternLight };
}

export class FortuneTellerNpc {
  public readonly root: THREE.Group;
  public readonly x: number;
  public readonly y: number;
  public readonly z: number;

  private masterGroup: THREE.Group;
  private whisk: THREE.Object3D;
  private baguaDisc: THREE.Object3D;
  private ribbons: THREE.Object3D[];
  private auraMotes: THREE.Object3D[];
  private bannerMesh: THREE.Mesh;
  private lanternMat: THREE.MeshStandardMaterial;
  public readonly lanternLight: {
    anchor: THREE.Object3D;
    color: THREE.Color;
    intensity: number;
    distance: number;
    decay: number;
  };
  private nameplate: THREE.Sprite;
  private currentYaw = 0;
  private castPulse = 0;

  constructor(
    scene: THREE.Scene,
    solidMat: THREE.Material,
    collider: WorldCollider,
    platform: PlatformAdapter = getDefaultPlatformAdapter(),
  ) {
    this.x = FORTUNE_NPC_POS.x;
    this.z = FORTUNE_NPC_POS.z;
    const terrain = sampleTerrain(this.x, this.z);
    this.y = terrain.isWater ? 2 : terrain.height;

    this.root = new THREE.Group();
    this.root.position.set(this.x, this.y, this.z);
    this.root.rotation.y = FORTUNE_NPC_POS.baseYaw;

    const { stallGroup, bannerMesh, lanternMat, lanternLight } = buildDivinationStall(solidMat, platform);
    this.bannerMesh = bannerMesh;
    this.lanternMat = lanternMat;
    this.lanternLight = lanternLight;
    this.root.add(stallGroup);

    const { group: masterGroup, whisk, baguaDisc, ribbons, auraMotes } = buildDaoistMaster(solidMat);
    masterGroup.position.set(0, 0, -1.25);
    this.masterGroup = masterGroup;
    this.whisk = whisk;
    this.baguaDisc = baguaDisc;
    this.ribbons = ribbons;
    this.auraMotes = auraMotes;
    this.root.add(masterGroup);

    this.nameplate = createNameplateSprite(platform);
    this.nameplate.position.set(0, 4.75, -0.5);
    this.root.add(this.nameplate);

    scene.add(this.root);

    // 注册案几简易碰撞体积（防穿模）
    collider.addBoxVolume(this.x - 1.6, this.y, this.z - 1.8, this.x + 1.6, this.y + 2.8, this.z + 1.2);
  }

  isPlayerNear(px: number, pz: number, maxDist = 7.5): boolean {
    return Math.hypot(px - this.x, pz - this.z) <= maxDist;
  }

  /** 触发道长扬拂尘起卦动作 */
  triggerCastGesture() {
    this.castPulse = 1;
  }

  private _camPos = new THREE.Vector3();
  private _camLookAt = new THREE.Vector3();

  /** 返回 RPG 对话特写镜头的位置与注视点（世界坐标，复用缓存向量零 GC！） */
  getDialogueCameraPose(): { pos: THREE.Vector3; lookAt: THREE.Vector3 } {
    this.root.updateMatrixWorld(true);
    this._camPos.set(-0.35, 2.38, 3.85).applyMatrix4(this.root.matrixWorld);
    this._camLookAt.set(0.55, 1.88, -0.85).applyMatrix4(this.root.matrixWorld);
    return { pos: this._camPos, lookAt: this._camLookAt };
  }

  update(elapsed: number, dt: number, playerX: number, playerZ: number, nightFactor: number, inDialogue = false) {
    const dx = playerX - this.x;
    const dz = playerZ - this.z;
    const dist = Math.hypot(dx, dz);

    // 5. 夜晚自动点亮暖黄灯笼（远距仍同步发光材质，避免远观熄灯）
    const glow = Math.max(0.2, nightFactor * 1.6);
    this.lanternMat.emissiveIntensity = glow;
    this.lanternLight.intensity = nightFactor > 0.2 && dist < 48 ? nightFactor * 4.2 : 0;

    // 远距 (>90m 且非对话状态) 跳过逐部件呼吸/微粒动画更新，零视觉感知差
    if (!inDialogue && dist > 90) {
      this.nameplate.visible = false;
      return;
    }

    // 1. 道长轻呼吸、拂尘轻摇、浮空八卦盘自转、仙袂飘动与灵气微粒
    if (this.castPulse > 0) {
      this.castPulse = Math.max(0, this.castPulse - dt * 1.45);
    }
    const wave = Math.sin(this.castPulse * Math.PI);
    this.masterGroup.position.y = Math.sin(elapsed * 1.9) * 0.045 + wave * 0.14;
    this.whisk.rotation.z = -0.18 + Math.sin(elapsed * 2.4) * 0.15 + wave * 0.68;
    this.whisk.rotation.x = 0.28 - wave * 0.52;

    // 浮空玄金八卦盘自转与微浮（起卦时加速旋转！）
    this.baguaDisc.rotation.y += dt * (1.2 + wave * 6.5);
    this.baguaDisc.position.y = 1.62 + Math.sin(elapsed * 3.1) * 0.05 + wave * 0.12;

    // 肩后仙袂飘带随微风轻扬
    this.ribbons.forEach((r, i) => {
      r.rotation.x = 0.22 + Math.sin(elapsed * 2.1 + i * 1.4) * 0.14 + wave * 0.2;
      r.rotation.z = (i === 0 ? -1 : 1) * (0.12 + Math.cos(elapsed * 1.7 + i) * 0.08);
    });

    // 周身金色灵气微粒缓缓盘旋上升
    this.auraMotes.forEach((m, i) => {
      const ang = elapsed * 0.9 + (i * Math.PI * 2) / this.auraMotes.length;
      const rad = 0.72 + Math.sin(elapsed * 1.3 + i) * 0.16;
      const h = ((elapsed * 0.35 + i * 0.45) % 2.4) + 0.5;
      m.position.set(Math.cos(ang) * rad, h, Math.sin(ang) * rad * 0.7);
      m.rotation.y = elapsed * 2 + i;
    });

    // 2. 玩家靠近 15m 内时，道长温和转向玩家
    let targetLocalYaw = 0;
    if (inDialogue) {
      targetLocalYaw = -0.12; // 对话特写时正对镜头微笑
    } else if (dist < 15) {
      const worldYaw = Math.atan2(dx, dz);
      targetLocalYaw = worldYaw - FORTUNE_NPC_POS.baseYaw;
      // 限制颈/身旋转范围在案几后方合理角度内
      while (targetLocalYaw > Math.PI) targetLocalYaw -= Math.PI * 2;
      while (targetLocalYaw < -Math.PI) targetLocalYaw += Math.PI * 2;
      targetLocalYaw = Math.max(-0.95, Math.min(0.95, targetLocalYaw));
    }
    this.currentYaw += (targetLocalYaw - this.currentYaw) * Math.min(1, dt * 4.5);
    this.masterGroup.rotation.y = this.currentYaw;

    // 3. 布幡随湖风轻轻摆动
    this.bannerMesh.rotation.y = Math.sin(elapsed * 1.9) * 0.14;
    this.bannerMesh.rotation.z = Math.cos(elapsed * 1.3) * 0.04;

    // 4. 铭牌微浮 & 对话特写时隐藏头顶铭牌让画面更像电影
    this.nameplate.position.y = 4.75 + Math.sin(elapsed * 1.7) * 0.12;
    this.nameplate.visible = !inDialogue && dist < 55;
  }

  dispose() {
    this.root.parent?.remove(this.root);
    disposeObject3D(this.root, { disposeTextures: true });
  }
}

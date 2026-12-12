// 济南海底世界（大明湖海底世界）全量体素重构：
// - 地上外观：三重檐八角仿古亭阁入口（灰瓦飞檐、红柱彩绘斗拱、葫芦宝顶、红底金字「海底世界」匾）
//   + 入口广场红毯、木质售票处、红遮阳棚、蓝贝壳座椅、彩纹大贝壳、粉海狮雕塑、双金叶树与海洋浮雕展墙
// - 半地下覆土假山主馆：完全摒弃旧版现代白方盒子，外覆园林假山叠石与青石观景露台
// - 地下层（下层沉浸式海洋生物观赏区，全可步入）：
//   ① 15m 拱形海底观光隧道（亮蓝海星地坪、拱形亚克力肋框、魔鬼鱼/白鳍鲨/绿海龟/珊瑚礁）
//   ② 海底美人鱼水下表演剧场（全景深海大展缸、三位彩尾美人鱼、气泡柱）
//   ③ 梦幻水母宫（3 座发光粉红大莲花底座 + 悬垂发光圆柱形水母缸 + 海月水母群）
//   ④ 活珊瑚观赏区（气泡珊瑚、红扇珊瑚、海葵、热带鱼群）
//   ⑤ 淡水生物区（银龙鱼、中华鲟、巨骨舌鱼、水草造景）
//   ⑥ 3D 海洋体验馆（深海巨鲸立体体素浮雕巨幕）+ 宽阔登楼石梯
// - 一层（上层表演与互动露台，沿石梯可步入）：
//   ⑦ 海洋表演剧场（碧蓝海狮池、观众看台、明星海狮「杰克」顶彩球、钻圈与投篮架）
//   ⑧ 鳄鱼鳄龟观赏区（热带湿地生态池、趴伏鳄鱼与大鳄龟）
//   ⑨ 人鱼同乐区（亲水喂鱼池、木栈台与锦鲤群）
import * as THREE from 'three';
import { buildTunnel, buildTheatre, buildLotusHall, buildSideTanks } from './ocean_exhibits.js';
import { Vox } from './voxel/vox.js';
import { FineVox } from './fine_vox.js';
import { buildSnowCap, createSignboard } from './collider.js';

// 亭阁中心在模型原点以北 7.5m，北侧踏步接环湖路。
const OX = -666;
const OY = 2;
const OZ = -243;

const PAL = {
  // 仿古亭阁与园林外装
  TILE_D: 0x3b4552,
  TILE_M: 0x4e5b6b,
  TILE_L: 0x647385,
  RED_COL: 0xa82e24,
  RED_BRIGHT: 0xc83228,
  RED_CARPET: 0xb83232,
  CARPET_EDGE: 0xd9a840,
  PAINT_BLUE: 0x1e5c78,
  PAINT_GREEN: 0x2a7d5f,
  PAINT_GOLD: 0xe3b349,
  LATTICE_G: 0x2f7a5a,
  WOOD_D: 0x523420,
  WOOD_M: 0x6e472c,
  WOOD_L: 0x8f623e,
  STONE_D: 0x6a7076,
  STONE_M: 0x8a9096,
  STONE_L: 0xb2b6ba,
  STONE_PAVE: 0xd8d2c5,
  ROCK_D: 0x565c63,
  ROCK_M: 0x6e757d,
  ROCK_L: 0x878e96,
  MOSS_D: 0x336634,
  MOSS_L: 0x4d8a46,
  GOLD_LEAF: 0xe5b73b,
  GOLD_LEAF_L: 0xf6d365,

  // 入口雕塑与海洋展陈
  SHELL_CYAN: 0x1ba8d8,
  SHELL_CYAN_L: 0x5cd2f5,
  SEALION_PINK: 0xe87fa0,
  SEALION_DARK: 0x3a404a,
  SEALION_BELLY: 0x565e6b,
  STARFISH_Y: 0xf4c430,

  // 地下海洋世界室内空间
  FLOOR_DARK: 0x1c2838,
  FLOOR_SLATE: 0x253548,
  TUNNEL_BLUE: 0x1988d8,
  TUNNEL_BLUE_L: 0x32a8f5,
  CURB_DARK: 0x2c3c4f,
  WALL_DEEP: 0x162233,
  WALL_JELLY: 0x1e1538,
  TANK_FRAME: 0x121b26,
  WATER_DEEP: 0x0e4f8a,
  WATER_MID: 0x1a7cc4,
  WATER_BRIGHT: 0x42bdf5,
  WATER_GLOW: 0x68dcff,
  FRESH_WATER: 0x1b8a78,
  FRESH_GLOW: 0x4cd4b8,
  BUBBLE: 0xdaf6ff,

  // 珊瑚、鱼群、水母、美人鱼、湿地生物
  CORAL_RED: 0xe84855,
  CORAL_ORANGE: 0xf4843a,
  CORAL_PINK: 0xf279b8,
  CORAL_YELLOW: 0xf5d042,
  CORAL_PURPLE: 0x9b5de5,
  CORAL_GREEN: 0x3bd16f,
  KELP_D: 0x1e6b3a,
  KELP_L: 0x359c54,
  LOTUS_DEEP: 0xd93888,
  LOTUS_MID: 0xf56ab2,
  LOTUS_LIGHT: 0xffb3da,
  JELLY_PINK: 0xff80e5,
  JELLY_CYAN: 0x66e6ff,
  SHARK_BODY: 0x6e8094,
  SHARK_BELLY: 0xdbe6f0,
  RAY_TOP: 0x36495e,
  RAY_BELLY: 0xcad8e6,
  TURTLE_SHELL: 0x3d7a47,
  TURTLE_SKIN: 0x6ba85a,
  SKIN: 0xf7cbb2,
  HAIR: 0x2e201e,
  MERMAID_RED: 0xe63946,
  MERMAID_PINK: 0xf472b6,
  MERMAID_GOLD: 0xf5c542,
  SAND: 0xd8c398,
  CROC_D: 0x3a5232,
  CROC_L: 0x527345,
  KOI_RED: 0xf05028,
  KOI_GOLD: 0xf7c234,
  KOI_WHITE: 0xf5f5f0,
};

function isInOctagon(x, z, cx, cz, r) {
  const dx = Math.abs(x - cx);
  const dz = Math.abs(z - cz);
  return dx <= r && dz <= r && dx + dz <= Math.round(r * 1.42);
}

/**
 * 构建 100% 体素化的济南海底世界（含地上三重檐八角仿古亭阁入口、半地下假山场馆、
 * 地下层六大海洋展区与一层三大表演互动露台，全空间可步入且碰撞与 GLB 严格一致）。
 */
export function buildOceanWorld(solidMat, glowMat, collider, snowMeshes) {
  const v = new Vox();
  const interiorGlow = new Vox();
  const art = new FineVox(0.125);
  const glass = new FineVox(0.125);
  const fvExt = new FineVox(0.25);  // 地上亭阁细部、广场贝壳/海狮/金叶树/海洋浮雕墙 + 上层表演生物
  const fvGlow = new FineVox(0.25); // 地下层发光水母、粉莲花座、荧光珊瑚、3D 巨鲸幕与气泡柱

  const addCol = (x0, y0, z0, x1, y1, z1) => {
    if (!collider) return;
    // 绕 (0.5, 0.5) 旋转 180° 朝北 (+Z 展厅伸入湖湾，-Z 亭阁正门朝向北岸主游步道)
    collider.addBoxVolume(OX + (1 - x1), OY + y0, OZ + (1 - z1), OX + (1 - x0), OY + y1, OZ + (1 - z0));
  };

  // =========================================================================
  // 1. 底层广场与室内通铺基座 (y = 0 -> 顶面 local y = 1.0, worldY = 3.0)
  // =========================================================================
  v.box(-17, 0, -15, 17, 0, 17, (x, _y, z) => {
    // 北入口广场迎宾红毯（正对亭阁北门，穿过亭阁直达海底秘境入口）
    if (z >= 4 && z <= 17 && Math.abs(x) <= 2) {
      return Math.abs(x) === 2 ? PAL.CARPET_EDGE : PAL.RED_CARPET;
    }
    // 隧道地坪由细体素铺装，顶面仍在 y=1。
    if (z >= -11 && z <= 3 && Math.abs(x) <= 1) return null;
    // 梦幻水母宫深紫罗兰地坪
    if (x >= -15 && x <= -4 && z >= -13 && z <= -4) {
      return null; // 水母宫的地面反光由 buildLotusHall 铺设。
    }
    // 室内其余海洋展厅深蓝灰石地
    if (z <= 4 && Math.abs(x) <= 15) {
      return ((x + z) & 1) ? PAL.FLOOR_DARK : PAL.FLOOR_SLATE;
    }
    // 室外入口广场青石铺装
    return ((x + z) & 1) ? PAL.STONE_L : PAL.STONE_PAVE;
  });
  // 北侧柔和上台踏步 (z = 18, 0.5m 高)
  fvExt.mBox(-6.0, 0.0, 18.0, 7.0, 0.5, 19.0, PAL.STONE_L);
  // 与下方驳岸裙边同深，水面船体和游泳角色均不能穿入台基。
  addCol(-17, -4, -15, 18, 1.0, 18);
  addCol(-6, 0, 18, 7, 0.5, 19);

  // =========================================================================
  // 2. 地上标志建筑：三重檐八角仿古亭阁入口 (中心 cx=0, cz=8, y=1..17)
  // =========================================================================
  {
    const cx = 0;
    const cz = 8;

    // 2.1 一层八角红柱与低矮花窗围墙（南门 z=13 与北通口 z=3 均留宽 5m 净口畅通）
    const colPts = [
      [-5, 6], [-5, 10], [-2, 13], [2, 13],
      [5, 10], [5, 6], [2, 3], [-2, 3],
    ];
    for (const [px, pz] of colPts) {
      v.box(px, 1, pz, px, 5, pz, PAL.RED_COL);
      // 石柱础
      fvExt.mBox(px - 0.1, 1.0, pz - 0.1, px + 1.1, 1.4, pz + 1.1, PAL.STONE_L);
      addCol(px, 1, pz, px + 1, 6, pz + 1);
    }
    // 亭阁东西两翼矮墙与花窗
    for (const sx of [-5, 5]) {
      v.box(sx, 1, 7, sx, 2, 9, PAL.STONE_M);
      v.box(sx, 4, 7, sx, 5, 9, PAL.WOOD_D);
      addCol(sx, 1, 7, sx + 1, 5, 10);
    }
    // 四处斜角矮墙
    for (const [ax, az] of [[-4, 11], [-3, 12], [4, 11], [3, 12], [-4, 5], [-3, 4], [4, 5], [3, 4]]) {
      v.box(ax, 1, az, ax, 2, az, PAL.STONE_M);
      v.set(ax, 5, az, PAL.PAINT_BLUE);
      addCol(ax, 1, az, ax + 1, 2.5, az + 1);
    }

    // 2.2 一层彩绘额枋与斗拱圈 (y = 5..6)
    for (let x = -6; x <= 6; x++) {
      for (let z = cz - 6; z <= cz + 6; z++) {
        if (!isInOctagon(x, z, cx, cz, 5)) continue;
        const inner = isInOctagon(x, z, cx, cz, 4);
        if (!inner) {
          v.set(x, 5, z, ((x + z) & 1) ? PAL.PAINT_GREEN : PAL.PAINT_BLUE);
          v.set(x, 6, z, ((x + z) & 1) ? PAL.PAINT_GOLD : PAL.RED_COL);
        } else {
          // 亭内穹顶：幽蓝发光海底入口天花板（进门抬头即见海底氛围）
          interiorGlow.set(x, 6, z, ((x + z) & 1) ? PAL.WATER_MID : PAL.WATER_DEEP);
        }
      }
    }
    // 亭内悬挂海龟与海星体素吊饰（对应实景图 01 门口内视）
    fvGlow.mBox(-1.25, 4.75, 7.25, 0.25, 5.25, 8.75, PAL.CORAL_ORANGE); // 橙色海龟壳
    fvGlow.mBox(1.0, 4.5, 8.25, 2.0, 5.0, 9.25, PAL.WATER_GLOW);        // 蓝海星

    // 2.3 第一重八角飞檐灰瓦大顶 (y = 6..8)
    for (let layer = 0; layer < 3; layer++) {
      const r = 7 - layer;
      const y = 6 + layer;
      for (let x = -r; x <= r; x++) {
        for (let z = cz - r; z <= cz + r; z++) {
          if (!isInOctagon(x, z, cx, cz, r)) continue;
          if (layer < 2 && isInOctagon(x, z, cx, cz, r - 2)) continue;
          v.set(x, y, z, ((x + z) & 1) ? PAL.TILE_M : PAL.TILE_D);
        }
      }
    }
    // 第一重八角翼角起翘与脊兽（精准贴合 r=7 八角屋檐实心角点，零悬空！）
    const tier1Corners = [
      [-5.0, -5.0], [5.0, -5.0], [-5.0, 5.0], [5.0, 5.0],
      [-7.0, -2.5], [-7.0, 2.5], [7.0, -2.5], [7.0, 2.5],
      [-2.5, -7.0], [2.5, -7.0], [-2.5, 7.0], [2.5, 7.0],
    ];
    for (const [dx, dz] of tier1Corners) {
      const ex = cx + 0.5 + dx;
      const ez = cz + 0.5 + dz;
      fvExt.mBox(ex - 0.35, 6.75, ez - 0.35, ex + 0.35, 7.25, ez + 0.35, PAL.TILE_L);
      fvExt.mBox(ex - 0.2, 7.25, ez - 0.2, ex + 0.2, 7.65, ez + 0.2, PAL.PAINT_GOLD);
    }

    // 2.4 二层八角花窗木阁身 (y = 9..10, r = 3.5)
    for (let x = -4; x <= 4; x++) {
      for (let z = cz - 4; z <= cz + 4; z++) {
        if (!isInOctagon(x, z, cx, cz, 4)) continue;
        const inner = isInOctagon(x, z, cx, cz, 3);
        if (!inner) {
          const isCorner = Math.abs(x) === 4 || Math.abs(z - cz) === 4;
          v.set(x, 9, z, isCorner ? PAL.LATTICE_G : PAL.RED_COL);
          v.set(x, 10, z, ((x + z) & 1) ? PAL.PAINT_BLUE : PAL.PAINT_GOLD);
        }
      }
    }

    // 2.5 第二重八角飞檐灰瓦顶 (y = 11..12)
    for (let layer = 0; layer < 2; layer++) {
      const r = 6 - layer;
      const y = 11 + layer;
      for (let x = -r; x <= r; x++) {
        for (let z = cz - r; z <= cz + r; z++) {
          if (!isInOctagon(x, z, cx, cz, r)) continue;
          if (layer === 0 && isInOctagon(x, z, cx, cz, r - 2)) continue;
          v.set(x, y, z, ((x + z) & 1) ? PAL.TILE_M : PAL.TILE_D);
        }
      }
    }
    const tier2Corners = [
      [-4.0, -4.0], [4.0, -4.0], [-4.0, 4.0], [4.0, 4.0],
      [-6.0, 0.0], [6.0, 0.0], [0.0, -6.0], [0.0, 6.0],
    ];
    for (const [dx, dz] of tier2Corners) {
      const ex = cx + 0.5 + dx;
      const ez = cz + 0.5 + dz;
      fvExt.mBox(ex - 0.35, 11.75, ez - 0.35, ex + 0.35, 12.25, ez + 0.35, PAL.TILE_L);
    }

    // 2.6 第三重八角攒尖灰瓦顶 + 葫芦形宝顶 (y = 13..18)
    const spireRadii = [4, 3, 2, 1];
    for (let i = 0; i < spireRadii.length; i++) {
      const r = spireRadii[i];
      const y = 13 + i;
      for (let x = -r; x <= r; x++) {
        for (let z = cz - r; z <= cz + r; z++) {
          if (!isInOctagon(x, z, cx, cz, r)) continue;
          v.set(x, y, z, ((x + z) & 1) ? PAL.TILE_L : PAL.TILE_M);
        }
      }
    }
    // 葫芦形青灰宝顶 (FineVox 0.25m, y = 17.0..19.0)
    fvExt.mCylinder(0.5, 17.0, cz + 0.5, 0.9, 0.55, 0.75, PAL.STONE_D);
    fvExt.mCylinder(0.5, 17.75, cz + 0.5, 0.7, 0.75, 0.75, PAL.STONE_M);
    fvExt.mCylinder(0.5, 18.5, cz + 0.5, 0.55, 0.15, 0.75, PAL.STONE_L);

    // 亭阁屋顶碰撞盒（防止从上层露台穿入亭阁实体檐顶）
    addCol(-6, 6, 2, 7, 17, 15);
  }

  // =========================================================================
  // 3. 入口广场实景陈设（售票处、红遮阳棚、蓝贝壳座椅、彩纹大贝壳、粉海狮、金叶树）
  // =========================================================================
  {
    // 3.1 右侧深棕木质售票处 (x = 7..11, z = 12..15, y = 1..4)
    v.box(7, 1, 12, 11, 3, 15, (x, y, z) => {
      if (z === 15 && y === 2 && x >= 8 && x <= 10) return PAL.WATER_DEEP; // 售票玻璃窗
      if (x === 7 && y === 2 && z === 13) return PAL.WATER_DEEP;
      return ((x + y) & 1) ? PAL.WOOD_D : PAL.WOOD_M;
    });
    v.box(6, 4, 11, 12, 4, 16, (x, _y, z) => ((x + z) & 1) ? PAL.TILE_D : PAL.TILE_M);
    addCol(7, 1, 12, 12, 5, 16);

    // 3.2 入口前红色四角遮阳棚 (x = 3..6, z = 13..16, 仅立柱与棚顶，棚下敞通)
    for (const [px, pz] of [[3, 13], [6, 13], [3, 16], [6, 16]]) {
      fvExt.mBox(px + 0.35, 1.0, pz + 0.35, px + 0.65, 3.75, pz + 0.65, PAL.TANK_FRAME);
    }
    fvExt.mBox(3.0, 3.75, 13.0, 7.0, 4.0, 17.0, PAL.RED_BRIGHT);
    fvExt.mBox(3.75, 4.0, 13.75, 6.25, 4.5, 16.25, PAL.RED_COL);
    fvExt.mBox(4.5, 4.5, 14.5, 5.5, 5.0, 15.5, PAL.RED_BRIGHT);

    // 3.3 东侧海洋主题立体体素浮雕展示墙 (x = 12..16, z = 13, y = 1..4)
    v.box(12, 1, 13, 16, 4, 13, PAL.WATER_DEEP);
    fvExt.mBox(12.25, 1.25, 14.0, 16.75, 4.75, 14.25, (ix, iy) => {
      // 模拟实景图 02 四格海洋蓝板（海底隧道/美人鱼/芭蕾/海狮）
      if (iy <= 6 || iy >= 18) return PAL.WOOD_D;
      return ((ix >> 2) & 1) ? PAL.WATER_BRIGHT : PAL.WATER_MID;
    });
    addCol(12, 1, 13, 17, 5, 14.3);

    // 3.4 门前左侧巨型蓝贝壳打卡座椅 (cx=-4.5, cz=13.5, 对应实景图 01)
    for (let a = -6; a <= 6; a++) {
      const rad = 1.6;
      const sx = -4.5 + a * 0.25;
      const h = 1.0 + Math.cos((a / 6) * 1.1) * 1.5;
      fvExt.mBox(sx, 1.25, 13.0, sx + 0.25, 1.25 + h, 13.5, (a & 1) ? PAL.SHELL_CYAN : PAL.SHELL_CYAN_L);
    }
    fvExt.mBox(-5.5, 1.0, 13.0, -3.5, 1.5, 14.25, PAL.SHELL_CYAN); // 贝壳座垫
    // 蓝贝壳旁美人鱼迎宾雕塑（金发、贝壳上装、深蓝鱼尾，对应实景图 01）
    fvExt.mBox(-6.5, 1.0, 13.25, -5.75, 1.75, 13.75, PAL.WATER_DEEP);     // 深蓝鱼尾
    fvExt.mBox(-6.75, 1.0, 13.5, -5.75, 1.25, 14.25, PAL.TUNNEL_BLUE);    // 尾鳍
    fvExt.mBox(-6.5, 1.75, 13.25, -5.75, 2.5, 13.75, PAL.SKIN);           // 上身
    fvExt.mBox(-6.5, 2.0, 13.65, -5.75, 2.25, 13.85, PAL.WATER_DEEP);     // 贝壳上衣
    fvExt.mBox(-6.5, 2.5, 13.25, -5.75, 3.15, 13.85, PAL.SKIN);           // 头部
    fvExt.mBox(-6.65, 2.65, 13.0, -5.6, 3.25, 13.6, PAL.GOLD_LEAF_L);     // 金色长发
    addCol(-6.8, 1.0, 12.8, -3.0, 3.3, 14.4);

    // 3.5 西侧彩纹大贝壳打卡牌 + 浪花底座 (cx=-10.5, cz=14.5, 对应实景图 02)
    fvExt.mBox(-12.25, 1.0, 14.0, -8.75, 1.75, 15.0, PAL.TUNNEL_BLUE_L); // 蓝色海浪底座
    for (let dy = 0; dy < 12; dy++) {
      const span = Math.round(Math.sin(((dy + 2) / 14) * Math.PI) * 6);
      const stripeCol = [PAL.CORAL_ORANGE, PAL.CORAL_YELLOW, PAL.CORAL_GREEN, PAL.CORAL_RED][dy % 4];
      fvExt.mBox(-10.5 - span * 0.25, 1.75 + dy * 0.25, 14.25, -10.5 + span * 0.25, 2.0 + dy * 0.25, 14.75, stripeCol);
    }
    addCol(-12.3, 1.0, 13.8, -8.7, 4.8, 15.2);

    // 3.6 门前右侧粉海狮迎宾雕塑 (cx=4.0, cz=11.5, 对应实景图 01)
    fvExt.mBox(3.5, 1.0, 11.0, 4.75, 1.75, 12.25, PAL.SEALION_PINK);
    fvExt.mBox(3.75, 1.75, 11.25, 4.5, 2.75, 11.75, PAL.SEALION_PINK);
    fvExt.mBox(3.25, 1.0, 11.75, 3.75, 1.25, 12.25, PAL.KOI_WHITE);

    // 3.7 亭门左右两棵金色迎宾装饰树 (对应实景图 01)
    for (const tx of [-4.0, 4.25]) {
      const tz = 12.0;
      fvExt.mBox(tx - 0.25, 1.0, tz - 0.25, tx + 0.25, 2.5, tz + 0.25, PAL.WOOD_D);
      fvExt.mCylinder(tx, 2.5, tz, 1.15, 0.45, 2.0, (ix, iy, iz) => ((ix + iy + iz) & 1) ? PAL.GOLD_LEAF : PAL.GOLD_LEAF_L);
    }
  }

  // =========================================================================
  // 4. 半地下覆土假山主馆外壳 + 上层楼板 (x ∈ [-16, 16], z ∈ [-15, 4], y = 1..8)
  // =========================================================================
  {
    // 4.1 东西北三面厚重假山石壁 + 南面亭阁两侧山壁（y = 1..7）
    // 西墙 x = -16, 东墙 x = +16
    for (let z = -15; z <= 4; z++) {
      for (let y = 1; y <= 7; y++) {
        const rockCol = (x, yy, zz) => {
          if (yy === 7 && ((x + zz) & 1)) return PAL.MOSS_L;
          return ((x + yy + zz) % 3 === 0) ? PAL.ROCK_D : (((x + yy) & 1) ? PAL.ROCK_M : PAL.ROCK_L);
        };
        v.set(-16, y, z, rockCol(-16, y, z));
        v.set(16, y, z, rockCol(16, y, z));
        // 外延一层阶梯状假山覆土护坡（y = 1..4，柔和融入景区）
        if (y <= 4 && (z > -15 && z < 4)) {
          const stepH = 2 + ((Math.abs(z * 7) % 3));
          if (y <= stepH) {
            v.set(-17, y, z, y === stepH ? PAL.MOSS_D : PAL.ROCK_D);
            v.set(17, y, z, y === stepH ? PAL.MOSS_D : PAL.ROCK_D);
          }
        }
      }
    }
    // 北墙 z = -15
    for (let x = -16; x <= 16; x++) {
      for (let y = 1; y <= 7; y++) {
        v.set(x, y, -15, y === 7 ? PAL.MOSS_D : (((x + y) & 1) ? PAL.ROCK_M : PAL.ROCK_D));
      }
    }
    // 南墙 z = 4（亭阁正中入口 x ∈ [-2, +2] 留 5m 宽 × 5m 高贯通门洞！）
    for (let x = -16; x <= 16; x++) {
      for (let y = 1; y <= 7; y++) {
        if (Math.abs(x) <= 2 && y <= 5) continue; // 敞开主入口！
        v.set(x, y, 4, y === 7 ? PAL.MOSS_L : (((x + y) & 1) ? PAL.ROCK_M : PAL.STONE_D));
      }
    }
    // 主馆四周外墙碰撞（南门 x ∈ [-2, 3) 留畅通入口）
    addCol(-17, 1, -15, -15, 8, 5);  // 西外墙
    addCol(16, 1, -15, 18, 8, 5);    // 东外墙
    addCol(-16, 1, -15, 17, 8, -14); // 北外墙
    addCol(-16, 1, 4, -2, 8, 5);     // 南外墙西段
    addCol(3, 1, 4, 17, 8, 5);       // 南外墙东段
    addCol(-2, 6, 4, 3, 8, 5);       // 南入口门楣

    // 4.2 上层楼板 / 地下层天花板 (y = 7 -> 顶面 local y = 8.0, worldY = 10.0)
    // 在东北角楼梯井 (x ∈ [11, 13], z ∈ [-9, -3]) 留出完整上楼开口！
    v.box(-15, 7, -14, 15, 7, 3, (x, _y, z) => {
      if (x >= 11 && x <= 13 && z >= -9 && z <= -3) return null; // 楼梯井留空
      // 西侧海狮表演水池凹面配色
      if (x >= -13 && x <= -6 && z >= -11 && z <= -5) {
        return ((x + z) & 1) ? PAL.WATER_BRIGHT : PAL.WATER_MID;
      }
      // 北中鳄鱼鳄龟湿地浅水沙洲
      if (x >= -1 && x <= 6 && z >= -12 && z <= -8) {
        return (x >= 3) ? PAL.SAND : PAL.FRESH_WATER;
      }
      // 东南人鱼同乐互动锦鲤池
      if (x >= 4 && x <= 12 && z >= -1 && z <= 2) {
        return ((x + z) & 1) ? PAL.WATER_MID : PAL.FRESH_GLOW;
      }
      return ((x + z) & 1) ? PAL.STONE_L : PAL.STONE_PAVE;
    });
    // 上层楼板碰撞分片（1.5m 厚度防高速下落穿透，精准避让楼梯井 x ∈ [11, 14), z ∈ [-9, -2)）
    addCol(-15, 6.5, -14, 11, 8, 4);    // 楼板主体西+中区
    addCol(11, 6.5, -14, 16, 8, -9);    // 楼梯井北侧平台
    addCol(11, 6.5, -2, 16, 8, 4);      // 楼梯井南侧平台
    addCol(14, 6.5, -9, 16, 8, -2);     // 楼梯井东侧边道
  }

  // =========================================================================
  // 5. 地下层（下层海洋生物观赏区，y = 1..7，全六大实景展区！）
  // =========================================================================
  {
    buildTunnel(fvGlow, art, glass, PAL, addCol);
    buildTheatre(fvGlow, art, glass, PAL, addCol);
    buildLotusHall(fvGlow, art, glass, PAL, addCol);
    buildSideTanks(fvGlow, art, glass, PAL, addCol);

    // ----- 5.6 3D 海洋体验馆巨幕 (东北北墙 x ∈ [6, 12], z = -14) + 登楼石梯 (x ∈ [11, 13], z = -4..-9) -----
    for (let x = 6; x <= 12; x++) {
      for (let y = 1; y <= 6; y++) {
        interiorGlow.set(x, y, -14, y >= 4 ? PAL.WATER_DEEP : 0x0b2a4a);
      }
    }
    // 宽阔明亮登楼石梯（6 级 1m 步高，侧缘带发光引导灯带，从 y=1.0 稳步登至 y=8.0 上层表演露台！）
    for (let step = 0; step < 6; step++) {
      const sz = -4 - step; // z = -4, -5, -6, -7, -8, -9
      const topY = 2 + step; // top = 2, 3, 4, 5, 6, 7 (z=-10 即上层 y=8.0 平台)
      v.box(11, 1, sz, 13, topY - 1, sz, ((step & 1) ? PAL.STONE_L : PAL.STONE_PAVE));
      fvGlow.mBox(11.0, topY - 0.2, sz + 0.75, 14.0, topY, sz + 1.0, PAL.WATER_GLOW); // 踏步发光前沿
      addCol(11, 1, sz, 14, topY, sz + 1);
    }
    // 楼梯西侧矮扶手墙（仅 1m 高矮挡边，保持视野开阔一眼看到楼梯！）
    v.box(10, 1, -9, 10, 2, -4, PAL.CURB_DARK);
    addCol(10, 1, -9, 11, 2.5, -3);
  }

  // =========================================================================
  // 6. 上层 · 一层表演与互动露台区 (local y = 8.0, worldY = 10.0)
  // =========================================================================
  {
    // 6.1 露台四周仿古青石护栏 (y = 8..9，防坠落)
    for (let x = -15; x <= 15; x++) {
      v.set(x, 8, -14, (x & 1) ? PAL.STONE_L : PAL.STONE_M);
      if (Math.abs(x) > 5) v.set(x, 8, 3, (x & 1) ? PAL.STONE_L : PAL.STONE_M);
    }
    for (let z = -14; z <= 3; z++) {
      v.set(-15, 8, z, (z & 1) ? PAL.STONE_L : PAL.STONE_M);
      v.set(15, 8, z, (z & 1) ? PAL.STONE_L : PAL.STONE_M);
    }
    // 楼梯井周边安全护栏（西、南、东三边护栏，北边 z=-10 留口畅通进出）
    v.box(10, 8, -9, 10, 8, -3, PAL.STONE_L);
    v.box(11, 8, -2, 14, 8, -2, PAL.STONE_L);
    addCol(-15, 8, -14, 16, 9.4, -13); // 北护栏
    addCol(-15, 8, -14, -14, 9.4, 4);  // 西护栏
    addCol(15, 8, -14, 16, 9.4, 4);    // 东护栏
    addCol(-15, 8, 3, -5, 9.4, 4);     // 南护栏西段
    addCol(6, 8, 3, 16, 9.4, 4);       // 南护栏东段
    addCol(10, 8, -9, 11, 9.4, -2);    // 楼梯井西栏
    addCol(11, 8, -2, 15, 9.4, -1);    // 楼梯井南栏

    // 6.2 ⑦ 海洋表演剧场 / 海狮池 (西露台 x ∈ [-13, -3], z ∈ [-12, -4])
    // 表演池池边围挡
    fvExt.mBox(-13.5, 8.0, -11.5, -5.5, 8.5, -11.0, PAL.STONE_L);
    fvExt.mBox(-13.5, 8.0, -5.0, -5.5, 8.5, -4.5, PAL.STONE_L);
    fvExt.mBox(-13.5, 8.0, -11.5, -13.0, 8.5, -4.5, PAL.STONE_L);
    fvExt.mBox(-6.0, 8.0, -11.5, -5.5, 8.5, -4.5, PAL.STONE_L);
    // 池边明星海狮「杰克」顶彩球（0.25m FineVox，对应实景图 02 海狮顶球！）
    fvExt.mBox(-12.25, 8.0, -8.75, -11.25, 8.75, -7.25, PAL.STONE_M);    // 表演跳台
    fvExt.mBox(-12.0, 8.75, -8.5, -11.5, 9.5, -7.5, PAL.SEALION_DARK);   // 海狮身躯
    fvExt.mBox(-11.85, 9.5, -8.25, -11.5, 10.25, -7.75, PAL.SEALION_BELLY); // 昂首脖颈
    fvExt.mBox(-12.0, 10.25, -8.35, -11.4, 10.85, -7.75, PAL.CORAL_YELLOW); // 鼻尖顶彩球！
    // 表演钻圈架与小篮球架
    fvExt.mBox(-9.5, 8.25, -8.25, -9.25, 10.25, -8.0, PAL.CORAL_RED);
    fvExt.mBox(-7.75, 8.25, -8.25, -7.5, 10.25, -8.0, PAL.CORAL_RED);
    fvExt.mBox(-9.5, 10.0, -8.25, -7.5, 10.25, -8.0, PAL.CORAL_ORANGE);
    // 东侧阶梯观众看台长凳
    v.box(-4, 8, -11, -3, 8, -5, PAL.WOOD_M);
    addCol(-4, 8, -11, -2.5, 9.0, -4.5);

    // 6.3 ⑧ 鳄鱼鳄龟观赏区 (北中露台 x ∈ [-1, +6], z ∈ [-12, -8])
    // 矮石围栏
    fvExt.mBox(-1.25, 8.0, -12.5, 6.75, 8.75, -12.25, PAL.STONE_M);
    fvExt.mBox(-1.25, 8.0, -7.75, 6.75, 8.75, -7.5, PAL.STONE_M);
    fvExt.mBox(-1.25, 8.0, -12.5, -1.0, 8.75, -7.5, PAL.STONE_M);
    fvExt.mBox(6.5, 8.0, -12.5, 6.75, 8.75, -7.5, PAL.STONE_M);
    addCol(-1.3, 8.0, -12.5, 6.8, 9.0, -7.5);
    // 沙滩上趴伏的体素大鳄鱼（0.25m FineVox）
    fvExt.mBox(2.5, 8.0, -10.5, 5.25, 8.5, -9.5, PAL.CROC_D);
    fvExt.mBox(5.25, 8.0, -10.25, 6.25, 8.35, -9.75, PAL.CROC_L); // 鳄鱼长吻
    fvExt.mBox(1.5, 8.0, -10.25, 2.5, 8.35, -9.75, PAL.CROC_L);   // 鳄鱼长尾
    // 浅水边大鳄龟
    fvExt.mBox(0.25, 8.0, -10.25, 1.25, 8.5, -9.25, PAL.TURTLE_SHELL);

    // 6.4 ⑨ 人鱼同乐互动区 (东南露台 x ∈ [+4, +12], z ∈ [-1, +2])
    // 木栈观鱼台 + 池中体素锦鲤群
    fvExt.mBox(3.25, 8.0, -1.5, 4.0, 8.35, 2.5, PAL.WOOD_L);
    for (const [kx, kz, kCol] of [
      [5.5, 0.0, PAL.KOI_RED],
      [7.25, 1.0, PAL.KOI_GOLD],
      [9.0, -0.25, PAL.KOI_WHITE],
      [10.5, 1.25, PAL.KOI_RED],
      [8.0, 0.5, PAL.KOI_GOLD],
    ]) {
      fvExt.mBox(kx, 8.05, kz, kx + 0.75, 8.3, kz + 0.35, kCol);
    }
  }

  // =========================================================================
  // 7. 绕 (0.5, 0.5) 旋转 180° 朝北（北门临北岸步道，南馆面向湖岸）+ 临水驳岸基座裙边
  // =========================================================================
  const rotateVox180 = (src) => {
    const out = new Vox();
    src.each((x, y, z, col) => {
      // Vox.box 会保留回调返回的空格，地坪嵌花和楼梯井需实际留空。
      if (col != null) out.set(-x, y, -z, col);
    });
    return out;
  };
  const rotateFineVox180 = (src) => {
    const out = new FineVox(src.unit);
    const inv = Math.round(1 / src.unit);
    for (const [k, col] of src.m) {
      const ix = (k % 1024) - 512;
      const iy = (Math.floor(k / 1024) % 1024) - 512;
      const iz = Math.floor(k / (1024 * 1024)) - 512;
      out.set(inv - 1 - ix, iy, inv - 1 - iz, col);
    }
    return out;
  };

  // 严格去重：从 v 中剔除与 interiorGlow 重叠的体素，彻底消除重面 Z-fighting！
  interiorGlow.each((x, y, z) => v.del(x, y, z));

  const vRot = rotateVox180(v);
  // 临水驳岸厚石基座（向下延伸至湖底 local y = -4 / worldY = -2，与岸边地形衔接）
  for (let x = -17; x <= 17; x++) {
    for (let z = -17; z <= 15; z++) {
      const isPerimeter = x === -17 || x === 17 || z === 15 || z === -17 || (z >= -4 && (Math.abs(x) >= 16 || z >= 14));
      if (!isPerimeter) continue;
      for (let y = -4; y <= -1; y++) {
        vRot.set(x, y, z, ((x + y + z) & 1) ? PAL.STONE_D : PAL.ROCK_D);
      }
    }
  }
  const glowRot = rotateVox180(interiorGlow);
  const fvExtRot = rotateFineVox180(fvExt);
  const fvGlowRot = rotateFineVox180(fvGlow);

  const group = new THREE.Group();
  group.position.set(OX, OY, OZ);

  const solidMesh = vRot.mesh(solidMat, 0.014);
  solidMesh.name = 'ocean_world_solid';
  solidMesh.castShadow = true;
  solidMesh.receiveShadow = true;
  group.add(solidMesh);

  // 用顶点色保留展缸自身的明暗和色相，避免白色自发光冲淡细节。
  const interiorGlowMat = new THREE.MeshBasicMaterial({
    name: 'ocean_world_interior_glow',
    vertexColors: true,
  });
  const glowMesh = glowRot.mesh(interiorGlowMat, 0.006);
  glowMesh.name = 'ocean_world_interior_glow';
  glowMesh.castShadow = false;
  group.add(glowMesh);

  const extArtMesh = fvExtRot.mesh(solidMat, 0.01);
  extArtMesh.name = 'ocean_world_fine_ext';
  extArtMesh.castShadow = true;
  extArtMesh.receiveShadow = true;
  group.add(extArtMesh);

  const glassMat = new THREE.MeshBasicMaterial({
    name: 'ocean_world_acrylic', vertexColors: true, transparent: true,
    opacity: 0.16, depthWrite: false,
  });
  for (const [grid, material, name] of [
    [fvGlowRot, interiorGlowMat, 'ocean_world_fine_glow'],
    [rotateFineVox180(art), interiorGlowMat, 'ocean_world_exhibits'],
    [rotateFineVox180(glass), glassMat, 'ocean_world_glass'],
  ]) {
    const mesh = grid.mesh(material, 0, null, name);
    // 无光照展陈的面向明暗已烘入顶点色。
    mesh.geometry.deleteAttribute('normal');
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    group.add(mesh);
  }

  // 实景红底金边金字横匾「海底世界」（悬于三重檐八角亭朝北正门额 z=-13.0 外侧，面向北岸主游步道！）
  const sign = createSignboard({
    title: '海底世界',
    width: 4.4,
    height: 1.25,
    bgColor: '#b81d18',
    borderColor: '#f5d061',
    textColor: '#ffe97d',
    emissiveIntensity: 0.28,
  });
  sign.position.set(0.5, 5.55, -13.18);
  sign.rotation.y = Math.PI;
  group.add(sign);

  if (snowMeshes) {
    const snow = buildSnowCap(vRot, 6);
    group.add(snow);
    snowMeshes.push(snow);
  }

  return group;
}

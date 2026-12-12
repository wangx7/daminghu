// 历下亭岛室内外仿真精细体素画与石刻高浮雕模块（FineVox 0.04m~0.06m 精雕，替代扁平文字展板）
// 包含：
// 1. 名士轩北壁主画：《历下亭宴集图》（李邕、杜甫对饮吟诗 + 八角历下亭 + 荷塘垂柳 + 鹊华双峰）
// 2. 名士轩北壁西侧：《漱玉听荷图（李清照）》（宋装才女临水赏荷、月下执卷）
// 3. 名士轩北壁东侧：《稼轩看剑图（辛弃疾）》（青松孤月、凭栏看剑）
// 4. 名士轩西壁青石高浮雕：《李邕 · 杜甫像》（青石线刻人物造像浮雕，替代原文字牌匾）
// 5. 名士轩东壁石刻诗画碑：《何绍基题咏历下亭石刻》（山水亭台线刻 + 阴刻竖排碑文与朱印，替代原文字牌匾）
// 6. 名士轩室内长案陈设：红花梨雕花长案 + 青花瓷瓶 + 铜博山炉 + 室内画廊暖光灯
// 7. 南门东侧「历下亭记」青石卧碑浮雕（替代原文字牌匾）
// 8. 东游廊嵌墙《重修历下亭记》青石碑刻浮雕（替代原文字牌匾）
// 9. 乾隆御碑亭御制诗碑浮雕面（祥云龙纹额首 + 鎏金竖排诗文 + 御印）
// 10. 临湖阁 / 杜公诗廊南北内壁两幅诗意体素画：《荷塘秋月图》《鹊华烟雨图》
import * as THREE from 'three';
import { FineVox } from './fine_vox.js';

const ART_PAL = {
  // 红花梨与鎏金画框
  FRAME_D: 0x3f1812,
  FRAME_M: 0x5d241a,
  FRAME_L: 0x7a3426,
  GOLD_D: 0xb88628,
  GOLD_M: 0xdfb143,
  GOLD_HI: 0xf7d678,

  // 宣纸、天空与水墨色阶
  PAPER_W: 0xf3ecdc,
  PAPER_M: 0xe6dcc6,
  PAPER_D: 0xd4c7ad,
  SKY_WARM: 0xf2d9b3,
  SKY_PEACH: 0xe7b68a,
  SKY_BLUE_L: 0xc2d8df,
  SKY_BLUE_M: 0x8fb5c4,
  SKY_NIGHT_T: 0x1e2e4a,
  SKY_NIGHT_M: 0x2c4366,
  SKY_NIGHT_B: 0x456080,
  MIST: 0xeae5d8,

  // 青绿山水与水波
  MTN_FAR: 0x7b989e,
  MTN_MID: 0x4c7b78,
  MTN_NEAR: 0x2e5e54,
  MTN_DEEP: 0x1f423b,
  OCHRE: 0xb98a56,
  OCHRE_D: 0x8c6239,
  WATER_L: 0x7eb6c2,
  WATER_M: 0x4c8da0,
  WATER_D: 0x2f6478,
  RIPPLE: 0xd7ebef,

  // 植物：垂柳、青松、荷叶、粉荷
  WILLOW_L: 0x72b058,
  WILLOW_M: 0x4c8d42,
  WILLOW_D: 0x2e6430,
  PINE_L: 0x3b724b,
  PINE_D: 0x1f4930,
  TRUNK_D: 0x4f3524,
  TRUNK_L: 0x735036,
  LOTUS_LEAF: 0x347844,
  LOTUS_LEAF_D: 0x225631,
  LOTUS_PINK: 0xf08ca4,
  LOTUS_LIGHT: 0xfac2d0,
  LOTUS_DEEP: 0xd25574,

  // 建筑与器物
  PAV_RED: 0xb93428,
  PAV_RED_D: 0x862119,
  TILE_M: 0x4d5963,
  TILE_D: 0x353f47,
  STONE_L: 0xd2ccc0,
  STONE_M: 0xa8a296,
  STONE_D: 0x6f6c64,

  // 人物衣冠与肤色
  SKIN_L: 0xf0cfb0,
  SKIN_D: 0xd4a984,
  HAIR: 0x232022,
  BEARD: 0x5a5754,
  ROBE_PURPLE: 0x4c3a6e,
  ROBE_PURPLE_L: 0x6b5694,
  ROBE_CYAN: 0x3d6e78,
  ROBE_CYAN_L: 0x649ba6,
  ROBE_WHITE: 0xeae5d5,
  ROBE_WHITE_D: 0xcbc4b0,
  ROBE_CELADON: 0x9ec4b8,
  ROBE_CELADON_D: 0x749c90,
  ROBE_NAVY: 0x24344d,
  ROBE_NAVY_L: 0x3a5275,
  CRIMSON: 0xb62e26,
  SWORD_BLADE: 0xdce6ee,

  // 日月、印章与青石碑刻
  SUN: 0xe6653e,
  MOON: 0xfaf6e6,
  MOON_HALO: 0xcad9e6,
  SEAL: 0xc72b22,
  STELE_BG: 0x2c3238,
  STELE_BG_L: 0x394148,
  STELE_BORDER: 0x6c7278,
  STELE_CARVE_D: 0x8c9296,
  STELE_CARVE_M: 0xb9bec0,
  STELE_CARVE_HI: 0xe2e4df,
  STELE_GREEN_BG: 0xc9c4b8,
  STELE_GREEN_BORDER: 0x8d887b,
  STELE_GREEN_INK: 0x264e48,
  STELE_GREEN_CARVE: 0x496d66,
  PORCELAIN_W: 0xedf2f5,
  PORCELAIN_B: 0x2c5c94,
  BRONZE: 0x7a6544,
};

/**
 * 通用体素画布构造器：以画心局部坐标 (0..W-1, 0..H-1) 绘制多层浮雕，
 * 输出居中于原点、正面朝 +Z 的 FineVox 网格，便于按墙面坐标与 rotation.y 精准挂载。
 */
function createReliefCanvas(W, H, unit, {
  borderOuter = ART_PAL.FRAME_D,
  borderMid = ART_PAL.FRAME_M,
  borderInner = ART_PAL.GOLD_M,
  bgColor = ART_PAL.PAPER_W,
  borderWidth = 2,
  innerLine = true,
} = {}) {
  const fv = new FineVox(unit);
  const ox = -Math.floor(W / 2);
  const oy = -Math.floor(H / 2);

  const put = (x, y, z, col) => {
    const xi = Math.round(x);
    const yi = Math.round(y);
    if (xi < 0 || xi >= W || yi < 0 || yi >= H) return;
    fv.set(ox + xi, oy + yi, z, col);
  };

  // 画心浮雕写像素：depth = 0 表示底板，1~3 表示向前 (+Z) 立体浮雕层数
  const paint = (x, y, depth, col) => {
    const xi = Math.round(x);
    const yi = Math.round(y);
    const margin = borderWidth + (innerLine ? 1 : 0);
    if (xi < margin || xi >= W - margin || yi < margin || yi >= H - margin) return;
    for (let d = 0; d <= depth; d++) {
      fv.set(ox + xi, oy + yi, d, col);
    }
  };

  const rect = (x0, y0, x1, y1, depth, col) => {
    const ax0 = Math.round(Math.min(x0, x1));
    const ax1 = Math.round(Math.max(x0, x1));
    const ay0 = Math.round(Math.min(y0, y1));
    const ay1 = Math.round(Math.max(y0, y1));
    for (let y = ay0; y <= ay1; y++) {
      for (let x = ax0; x <= ax1; x++) {
        paint(x, y, depth, col);
      }
    }
  };

  const circle = (cx, cy, r, depth, col) => {
    const r2 = r * r;
    for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) {
      for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
        if ((x - cx) * (x - cx) + (y - cy) * (y - cy) <= r2) {
          paint(x, y, depth, col);
        }
      }
    }
  };

  // 绘制画框与背板
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const distEdge = Math.min(x, W - 1 - x, y, H - 1 - y);
      if (distEdge < borderWidth) {
        const isCorner = (x < borderWidth + 2 || x >= W - borderWidth - 2) &&
          (y < borderWidth + 2 || y >= H - borderWidth - 2);
        put(x, y, 0, borderOuter);
        put(x, y, 1, borderMid);
        put(x, y, 2, distEdge === 0 ? borderOuter : (isCorner ? borderInner : borderMid));
        if (distEdge === 0) put(x, y, 3, borderMid);
      } else if (innerLine && distEdge === borderWidth) {
        put(x, y, 0, borderOuter);
        put(x, y, 1, ((x + y) & 1) ? borderInner : ART_PAL.GOLD_D);
      } else {
        const bg = typeof bgColor === 'function' ? bgColor(x, y) : bgColor;
        put(x, y, 0, bg);
      }
    }
  }

  return {
    fv,
    W,
    H,
    ox,
    oy,
    put,
    paint,
    rect,
    circle,
    seal(x, y) {
      paint(x, y, 2, ART_PAL.SEAL);
      paint(x + 1, y, 2, ART_PAL.SEAL);
      paint(x, y + 1, 2, ART_PAL.SEAL);
      paint(x + 1, y + 1, 2, ART_PAL.SEAL);
    },
    build(solidMat, name) {
      const mesh = fv.mesh(solidMat, 0.006, null, name);
      if (mesh) {
        mesh.castShadow = true;
        mesh.receiveShadow = true;
      }
      return mesh;
    },
  };
}

/** 辅助：在画布上绘制精巧的重檐八角「历下亭」剪影 */
function drawPavilionSilhouette(c, cx, baseY, scale = 1, depth = 1, palette = null) {
  const p = palette || {
    base: ART_PAL.STONE_L,
    pillar: ART_PAL.PAV_RED,
    eave: ART_PAL.TILE_D,
    roof: ART_PAL.TILE_M,
    gold: ART_PAL.GOLD_HI,
  };
  const s = (v) => Math.round(v * scale);
  // 石台基
  c.rect(cx - s(5), baseY, cx + s(5), baseY + s(1), depth, p.base);
  // 朱红柱廊
  for (const dx of [-4, -2, 0, 2, 4]) {
    c.rect(cx + s(dx), baseY + s(1), cx + s(dx), baseY + s(4), depth, p.pillar);
  }
  // 下重飞檐（两侧起翘）
  c.rect(cx - s(6), baseY + s(4), cx + s(6), baseY + s(5), depth + 1, p.eave);
  c.paint(cx - s(7), baseY + s(5), depth + 1, p.eave);
  c.paint(cx + s(7), baseY + s(5), depth + 1, p.eave);
  c.rect(cx - s(4), baseY + s(6), cx + s(4), baseY + s(6), depth + 1, p.roof);
  // 上层亭身
  c.rect(cx - s(3), baseY + s(7), cx + s(3), baseY + s(8), depth, p.pillar);
  // 上重飞檐攒尖顶
  c.rect(cx - s(5), baseY + s(8), cx + s(5), baseY + s(9), depth + 1, p.eave);
  c.paint(cx - s(6), baseY + s(9), depth + 1, p.eave);
  c.paint(cx + s(6), baseY + s(9), depth + 1, p.eave);
  c.rect(cx - s(3), baseY + s(10), cx + s(3), baseY + s(10), depth + 1, p.roof);
  c.rect(cx - s(1), baseY + s(11), cx + s(1), baseY + s(11), depth + 1, p.roof);
  // 金宝顶
  c.paint(cx, baseY + s(12), depth + 1, p.gold);
  c.paint(cx, baseY + s(13), depth + 1, p.gold);
}

/** 辅助：在画布上绘制飘逸垂柳 */
function drawWeepingWillow(c, trunkX, baseY, topY, leanDir = 1, depth = 2) {
  // 树干
  for (let y = baseY; y <= topY; y++) {
    const t = (y - baseY) / Math.max(1, topY - baseY);
    const x = Math.round(trunkX + leanDir * t * 3.5);
    c.paint(x, y, depth, ART_PAL.TRUNK_D);
    if (y < baseY + 5) c.paint(x + 1, y, depth, ART_PAL.TRUNK_L);
  }
  // 枝冠与垂柳丝条
  const crownX = Math.round(trunkX + leanDir * 3.5);
  for (let dx = -7; dx <= 7; dx++) {
    const x = crownX + dx;
    const arch = Math.round(Math.cos((dx / 8) * Math.PI * 0.5) * 3.2);
    const cyTop = topY + arch;
    const dropLen = 5 + ((Math.abs(dx * 7 + 3) % 5));
    for (let dy = 0; dy <= dropLen; dy++) {
      const y = cyTop - dy;
      if (y < baseY + 1) continue;
      if (dy <= 2 || (Math.abs(dx) % 2 === 0)) {
        const col = dy < 2 ? ART_PAL.WILLOW_D : (dy > dropLen - 2 ? ART_PAL.WILLOW_L : ART_PAL.WILLOW_M);
        c.paint(x, y, depth, col);
      }
    }
  }
}

/** 辅助：在荷塘上绘制荷叶与粉红荷花 */
function drawLotusCluster(c, cx, cy, depth = 2) {
  // 翠绿荷叶
  c.rect(cx - 2, cy, cx + 2, cy, depth, ART_PAL.LOTUS_LEAF);
  c.rect(cx - 1, cy - 1, cx + 1, cy - 1, depth, ART_PAL.LOTUS_LEAF_D);
  // 粉红荷花花苞与金蕊
  c.paint(cx, cy + 1, depth + 1, ART_PAL.LOTUS_PINK);
  c.paint(cx - 1, cy + 1, depth, ART_PAL.LOTUS_DEEP);
  c.paint(cx + 1, cy + 1, depth, ART_PAL.LOTUS_DEEP);
  c.paint(cx, cy + 2, depth + 1, ART_PAL.LOTUS_LIGHT);
}

/**
 * 1. 名士轩北壁正中主画：《历下亭宴集图》（5.4m × 2.28m，unit=0.06m → 90 × 38 精细体素）
 *    描绘唐天宝四年李邕与杜甫宴饮历下亭名画：远景鹊华双峰、中景烟波八角历下亭、
 *    近景石台对饮（李邕紫官袍、杜甫月白长衫举杯）+ 翠柳粉荷 + 朱砂篆印。
 */
function buildBanquetMural(solidMat) {
  const W = 90, H = 38;
  const c = createReliefCanvas(W, H, 0.06, {
    bgColor: (x, y) => {
      if (y > 29) return ART_PAL.SKY_BLUE_L;
      if (y > 24) return ART_PAL.SKY_WARM;
      if (y > 19) return ART_PAL.PAPER_W;
      return ART_PAL.WATER_L;
    },
  });

  // 1) 顶部朝霞祥云与一轮旭日
  c.circle(72, 30, 2.3, 1, ART_PAL.SUN);
  for (const [cx, cy, rw] of [[18, 31, 6], [34, 32, 5], [56, 31, 6]]) {
    c.rect(cx - rw, cy, cx + rw, cy, 1, ART_PAL.MIST);
    c.rect(cx - rw + 2, cy + 1, cx + rw - 2, cy + 1, 1, ART_PAL.PAPER_W);
  }

  // 2) 远景青绿鹊华双峰（左圆润鹊山 x≈24，右峭拔华不注山 x≈64）
  for (let x = 3; x <= W - 4; x++) {
    const que = 9.5 * Math.exp(-Math.pow((x - 24) / 10.5, 2));
    const hua = 11.2 * Math.exp(-Math.pow((x - 63) / 6.2, 2));
    const mid = 5.5 * Math.exp(-Math.pow((x - 44) / 14.0, 2)) + 2.2 * Math.sin(x * 0.16);
    const peak = Math.round(Math.max(que, hua, mid, 2));
    for (let dy = 0; dy < peak; dy++) {
      const y = 18 + dy;
      const col = dy >= peak - 2 ? ART_PAL.MTN_MID : (dy >= peak - 5 ? ART_PAL.MTN_FAR : ART_PAL.MTN_NEAR);
      c.paint(x, y, dy >= peak - 2 ? 1 : 0, col);
    }
  }
  // 山腰晨雾带
  for (let x = 4; x <= W - 5; x++) {
    if ((x % 3) !== 0) c.paint(x, 19, 1, ART_PAL.MIST);
  }

  // 3) 中景大明湖碧波与湖心重檐历下亭
  for (let y = 3; y <= 18; y++) {
    for (let x = 3; x <= W - 4; x++) {
      const col = y > 13 ? ART_PAL.WATER_L : (y > 8 ? ART_PAL.WATER_M : ART_PAL.WATER_D);
      c.paint(x, y, 0, col);
      if ((y === 15 || y === 12 || y === 8) && ((x + y * 3) % 7 < 2)) {
        c.paint(x, y, 0, ART_PAL.RIPPLE);
      }
    }
  }
  // 湖心历下亭小岛与亭身（位于画面中右偏后 x=58, y=16）
  c.rect(47, 15, 69, 16, 1, ART_PAL.WILLOW_D);
  c.rect(49, 16, 67, 16, 1, ART_PAL.STONE_M);
  drawPavilionSilhouette(c, 58, 16, 0.72, 1);

  // 4) 近景左侧观湖青石台与宴饮雅集（x=12..46, y=5..14）
  c.rect(11, 5, 45, 7, 1, ART_PAL.STONE_D);
  c.rect(12, 8, 44, 9, 2, ART_PAL.STONE_L);
  // 石台围栏红木柱与青绿栏板
  for (let x = 13; x <= 43; x += 6) {
    c.rect(x, 10, x, 12, 2, ART_PAL.PAV_RED);
  }
  c.rect(13, 11, 43, 11, 2, ART_PAL.WILLOW_M);

  // 石桌与酒壶茶盏（居中 x=28, y=10..13）
  c.rect(26, 10, 30, 12, 2, ART_PAL.STONE_M);
  c.rect(25, 13, 31, 13, 2, ART_PAL.STONE_L);
  c.paint(28, 14, 3, ART_PAL.PORCELAIN_B); // 青花酒壶
  c.paint(26, 14, 3, ART_PAL.GOLD_HI);     // 金杯
  c.paint(30, 14, 3, ART_PAL.GOLD_HI);

  // 左侧人物：北海太守李邕（深紫唐官袍 + 幞头官帽 + 长须举杯，x=20..24, y=10..21）
  c.rect(19, 10, 24, 15, 2, ART_PAL.ROBE_PURPLE);
  c.rect(20, 14, 24, 17, 2, ART_PAL.ROBE_PURPLE_L);
  c.rect(23, 15, 25, 16, 3, ART_PAL.ROBE_PURPLE_L); // 举杯右袖
  c.paint(25, 17, 3, ART_PAL.GOLD_HI);               // 酒盏
  c.rect(20, 18, 22, 19, 3, ART_PAL.SKIN_L);         // 面庞
  c.paint(22, 18, 3, ART_PAL.BEARD);                 // 长须
  c.rect(19, 20, 23, 21, 3, ART_PAL.HAIR);           // 唐代幞头官帽
  c.paint(18, 20, 2, ART_PAL.HAIR);                  // 幞头展脚

  // 右侧人物：诗圣杜甫（月白青衫 + 儒巾 + 执卷举杯，x=32..37, y=10..21）
  c.rect(32, 10, 37, 15, 2, ART_PAL.ROBE_WHITE_D);
  c.rect(32, 14, 36, 17, 2, ART_PAL.ROBE_WHITE);
  c.rect(31, 15, 32, 16, 3, ART_PAL.ROBE_CYAN_L);    // 举杯左袖
  c.paint(31, 17, 3, ART_PAL.GOLD_HI);               // 酒盏
  c.rect(35, 14, 37, 16, 3, ART_PAL.ROBE_CYAN);      // 披帛与书卷
  c.rect(33, 18, 35, 19, 3, ART_PAL.SKIN_L);         // 面庞
  c.paint(33, 18, 3, ART_PAL.BEARD);
  c.rect(33, 20, 36, 21, 3, ART_PAL.ROBE_NAVY);      // 儒冠

  // 侍童捧琴立于右侧（x=40..42, y=10..17）
  c.rect(40, 10, 42, 14, 2, ART_PAL.ROBE_CELADON);
  c.paint(41, 15, 2, ART_PAL.SKIN_L);
  c.paint(41, 16, 2, ART_PAL.HAIR);

  // 5) 左右垂柳框景 + 前景盛放荷花
  drawWeepingWillow(c, 7, 8, 28, 1, 2);
  drawWeepingWillow(c, 81, 10, 29, -1, 2);
  for (const [lx, ly] of [[52, 6], [62, 5], [70, 7], [77, 5], [16, 4]]) {
    drawLotusCluster(c, lx, ly, 2);
  }

  // 右上角题款朱砂印章
  c.seal(83, 32);

  return c.build(solidMat, 'lixia_art_banquet_mural');
}

/**
 * 2. 名士轩北壁西侧辅画：《漱玉听荷图（李清照）》（2.52m × 1.68m，unit=0.06m → 42 × 28）
 */
function buildLiQingzhaoPainting(solidMat) {
  const W = 42, H = 28;
  const c = createReliefCanvas(W, H, 0.06, {
    bgColor: (x, y) => (y > 18 ? ART_PAL.PAPER_W : (y > 12 ? ART_PAL.SKY_BLUE_L : ART_PAL.WATER_M)),
  });

  // 淡墨远山与新月
  c.circle(32, 22, 1.8, 1, ART_PAL.MOON);
  for (let x = 3; x <= W - 4; x++) {
    const h = Math.round(4.0 * Math.exp(-Math.pow((x - 14) / 9, 2)) + 2.5 * Math.exp(-Math.pow((x - 31) / 8, 2)));
    for (let dy = 0; dy < h; dy++) c.paint(x, 15 + dy, 0, ART_PAL.MTN_FAR);
  }

  // 临水石矶与垂柳
  c.rect(4, 4, 20, 7, 1, ART_PAL.STONE_M);
  c.rect(5, 7, 19, 8, 2, ART_PAL.STONE_L);
  drawWeepingWillow(c, 6, 8, 22, 1, 2);

  // 李清照人物（宋制素雅青瓷罗裙 + 披帛 + 执诗卷赏荷，x=13..18, y=9..19）
  c.rect(13, 9, 17, 13, 2, ART_PAL.ROBE_CELADON);
  c.rect(14, 13, 17, 15, 2, ART_PAL.ROBE_WHITE);
  c.paint(18, 13, 3, ART_PAL.ROBE_CELADON_D); // 飘带
  c.paint(18, 14, 3, ART_PAL.PAPER_M);        // 诗卷
  c.rect(14, 16, 16, 17, 3, ART_PAL.SKIN_L);
  c.rect(14, 18, 16, 19, 3, ART_PAL.HAIR);    // 高髻
  c.paint(16, 19, 3, ART_PAL.GOLD_HI);        // 金钗

  // 荷塘粉荷与水波
  for (const [lx, ly] of [[24, 7], [31, 5], [35, 9], [22, 4]]) {
    drawLotusCluster(c, lx, ly, 2);
  }
  c.seal(36, 22);
  return c.build(solidMat, 'lixia_art_liqingzhao');
}

/**
 * 3. 名士轩北壁东侧辅画：《稼轩看剑图（辛弃疾）》（2.52m × 1.68m，unit=0.06m → 42 × 28）
 */
function buildXinQijiPainting(solidMat) {
  const W = 42, H = 28;
  const c = createReliefCanvas(W, H, 0.06, {
    bgColor: (x, y) => (y > 20 ? ART_PAL.SKY_NIGHT_T : (y > 14 ? ART_PAL.SKY_NIGHT_M : ART_PAL.SKY_NIGHT_B)),
  });

  // 秋月与峻峰
  c.circle(10, 22, 2.0, 1, ART_PAL.MOON);
  for (let x = 3; x <= W - 4; x++) {
    const h = Math.round(7.0 * Math.exp(-Math.pow((x - 28) / 8, 2)) + 4.5 * Math.exp(-Math.pow((x - 12) / 9, 2)));
    for (let dy = 0; dy < h; dy++) c.paint(x, 12 + dy, 0, dy > h - 2 ? ART_PAL.MTN_MID : ART_PAL.MTN_DEEP);
  }

  // 高台石崖与劲松
  c.rect(18, 4, 38, 8, 1, ART_PAL.STONE_D);
  c.rect(20, 8, 37, 9, 2, ART_PAL.STONE_M);
  // 右侧虬曲青松
  for (let y = 9; y <= 21; y++) {
    c.paint(34 - Math.round((y - 9) * 0.25), y, 2, ART_PAL.TRUNK_D);
  }
  for (const [px, py, rw] of [[31, 22, 5], [27, 20, 4], [34, 19, 4]]) {
    c.rect(px - rw, py, px + rw, py + 1, 2, ART_PAL.PINE_D);
    c.rect(px - rw + 1, py + 1, px + rw - 1, py + 1, 2, ART_PAL.PINE_L);
  }

  // 辛弃疾人物（玄青战袍配朱红披风 + 拔剑寒光，x=21..26, y=10..20）
  c.rect(21, 10, 25, 16, 2, ART_PAL.ROBE_NAVY);
  c.rect(24, 11, 26, 16, 2, ART_PAL.CRIMSON);  // 绯红披风
  c.rect(22, 17, 24, 18, 3, ART_PAL.SKIN_D);
  c.rect(22, 19, 24, 20, 3, ART_PAL.HAIR);
  // 寒光长剑斜指苍穹
  for (let k = 0; k < 7; k++) {
    c.paint(20 - k, 14 + Math.round(k * 0.7), 3, ART_PAL.SWORD_BLADE);
  }
  c.paint(20, 14, 3, ART_PAL.GOLD_HI); // 剑格

  // 营火/提灯暖光点缀
  c.paint(16, 9, 2, ART_PAL.GOLD_HI);
  c.paint(16, 10, 2, ART_PAL.SUN);
  c.seal(5, 22);
  return c.build(solidMat, 'lixia_art_xinqiji');
}

/**
 * 4. 名士轩西壁青石高浮雕体素画：《李邕 · 杜甫像》（2.70m × 1.60m，unit=0.05m → 54 × 32）
 *    替代原文字牌匾「李邕 · 杜甫像 / 名士轩西壁石刻」
 */
function buildLiDuStoneRelief(solidMat) {
  const W = 54, H = 32;
  const c = createReliefCanvas(W, H, 0.05, {
    borderOuter: ART_PAL.STELE_BG,
    borderMid: ART_PAL.STELE_BORDER,
    borderInner: ART_PAL.STELE_CARVE_M,
    bgColor: (x, y) => (((x + y) % 5 === 0) ? ART_PAL.STELE_BG_L : ART_PAL.STELE_BG),
  });

  // 背景浅浮雕祥云与小历下亭剪影（中央上方）
  for (const [cx, cy] of [[12, 26], [42, 26]]) {
    c.rect(cx - 4, cy, cx + 4, cy, 1, ART_PAL.STELE_CARVE_D);
    c.rect(cx - 2, cy + 1, cx + 2, cy + 1, 1, ART_PAL.STELE_CARVE_M);
  }
  drawPavilionSilhouette(c, 27, 18, 0.55, 1, {
    base: ART_PAL.STELE_CARVE_D,
    pillar: ART_PAL.STELE_CARVE_M,
    eave: ART_PAL.STELE_CARVE_HI,
    roof: ART_PAL.STELE_CARVE_M,
    gold: ART_PAL.STELE_CARVE_HI,
  });

  // 左侧高浮雕造像：李邕（北海太守，宽袖官袍、拱手望湖，x=10..21, y=4..24）
  c.rect(11, 4, 20, 14, 1, ART_PAL.STELE_CARVE_D);
  c.rect(12, 5, 19, 15, 2, ART_PAL.STELE_CARVE_M);
  // 衣褶线条高光
  for (let y = 5; y <= 14; y += 2) {
    c.paint(13, y, 2, ART_PAL.STELE_CARVE_HI);
    c.paint(18, y, 2, ART_PAL.STELE_CARVE_HI);
  }
  // 拱手宽袖
  c.rect(15, 11, 21, 13, 3, ART_PAL.STELE_CARVE_HI);
  // 头部、长须与唐代幞头
  c.rect(14, 16, 17, 19, 3, ART_PAL.STELE_CARVE_HI);
  c.rect(15, 15, 17, 16, 3, ART_PAL.STELE_CARVE_M); // 须髯
  c.rect(13, 20, 18, 22, 3, ART_PAL.STELE_CARVE_M); // 幞头帽
  c.rect(11, 21, 20, 21, 2, ART_PAL.STELE_CARVE_HI); // 幞头展脚

  // 右侧高浮雕造像：杜甫（诗圣，儒冠长衫、左手执卷、右手抚须，x=33..44, y=4..24）
  c.rect(34, 4, 43, 14, 1, ART_PAL.STELE_CARVE_D);
  c.rect(35, 5, 42, 15, 2, ART_PAL.STELE_CARVE_M);
  for (let y = 5; y <= 14; y += 2) {
    c.paint(36, y, 2, ART_PAL.STELE_CARVE_HI);
    c.paint(41, y, 2, ART_PAL.STELE_CARVE_HI);
  }
  // 手执诗卷
  c.rect(32, 11, 37, 13, 3, ART_PAL.STELE_CARVE_HI);
  c.rect(31, 12, 32, 15, 3, ART_PAL.GOLD_M); // 卷轴
  // 头部与儒冠
  c.rect(37, 16, 40, 19, 3, ART_PAL.STELE_CARVE_HI);
  c.rect(37, 15, 39, 16, 3, ART_PAL.STELE_CARVE_M);
  c.rect(36, 20, 41, 22, 3, ART_PAL.STELE_CARVE_M);

  // 底部浮雕荷叶水波纹底座
  for (let x = 4; x <= W - 5; x++) {
    c.paint(x, 3, 1, (x % 4 < 2) ? ART_PAL.STELE_CARVE_M : ART_PAL.STELE_CARVE_D);
  }
  c.seal(26, 5);
  return c.build(solidMat, 'lixia_art_lidu_stone_relief');
}

/**
 * 5. 名士轩东壁青石诗画碑刻：《何绍基题咏历下亭石刻》（2.70m × 1.60m，unit=0.05m → 54 × 32）
 *    左半幅阴刻山水古亭图，右半幅竖排青石碑刻诗文肌理 + 朱印，替代原文字牌匾。
 */
function buildHeShaojiSteleRelief(solidMat) {
  const W = 54, H = 32;
  const c = createReliefCanvas(W, H, 0.05, {
    borderOuter: ART_PAL.STELE_BG,
    borderMid: ART_PAL.STELE_BORDER,
    borderInner: ART_PAL.STELE_CARVE_M,
    bgColor: ART_PAL.STELE_BG,
  });

  // 左半幅（x=4..27）：石刻线描历下亭烟波垂柳图
  for (let x = 4; x <= 27; x++) {
    const mh = Math.round(5 * Math.exp(-Math.pow((x - 12) / 6, 2)) + 4 * Math.exp(-Math.pow((x - 22) / 5, 2)));
    for (let dy = 0; dy < mh; dy++) {
      c.paint(x, 17 + dy, 1, dy === mh - 1 ? ART_PAL.STELE_CARVE_HI : ART_PAL.STELE_CARVE_D);
    }
    // 水波纹
    if (x % 3 === 0) {
      c.paint(x, 8, 1, ART_PAL.STELE_CARVE_M);
      c.paint(x + 1, 6, 1, ART_PAL.STELE_CARVE_D);
    }
  }
  drawPavilionSilhouette(c, 16, 10, 0.72, 1, {
    base: ART_PAL.STELE_CARVE_M,
    pillar: ART_PAL.STELE_CARVE_HI,
    eave: ART_PAL.STELE_CARVE_HI,
    roof: ART_PAL.STELE_CARVE_M,
    gold: ART_PAL.GOLD_HI,
  });
  // 中央竖向界格线
  c.rect(29, 4, 29, H - 5, 1, ART_PAL.STELE_CARVE_D);

  // 右半幅（x=32..49）：竖排模拟书法阴刻碑文列（长短错落的金石拓片笔触）
  const cols = [47, 44, 41, 38, 35, 32];
  cols.forEach((cx, ci) => {
    const yEnd = ci === cols.length - 1 ? 11 : 6;
    for (let y = H - 6; y >= yEnd; y--) {
      if ((y + ci * 2) % 3 === 0) continue; // 字距留白
      const isStrong = ((y * 5 + ci * 3) % 4) !== 0;
      c.paint(cx, y, isStrong ? 2 : 1, isStrong ? ART_PAL.STELE_CARVE_HI : ART_PAL.STELE_CARVE_M);
      if ((y + ci) % 5 === 0) {
        c.paint(cx - 1, y, 1, ART_PAL.STELE_CARVE_D);
      }
    }
  });
  c.seal(32, 6);
  return c.build(solidMat, 'lixia_art_heshaoji_stele');
}

/**
 * 6. 南门东侧「历下亭记」横式青石卧碑浮雕（2.40m × 1.00m，unit=0.05m → 48 × 20）
 *    米青石底 + 墨绿阴刻古亭图与竖排碑文，替代原文字牌匾 `wobieSign`。
 */
function buildHorizontalSteleRelief(solidMat) {
  const W = 48, H = 20;
  const c = createReliefCanvas(W, H, 0.05, {
    borderOuter: ART_PAL.STELE_GREEN_BORDER,
    borderMid: ART_PAL.STONE_L,
    borderInner: ART_PAL.STELE_GREEN_CARVE,
    bgColor: ART_PAL.STELE_GREEN_BG,
    borderWidth: 1,
    innerLine: true,
  });

  // 左侧刻画历下亭与荷塘
  drawPavilionSilhouette(c, 12, 4, 0.56, 1, {
    base: ART_PAL.STELE_GREEN_CARVE,
    pillar: ART_PAL.STELE_GREEN_INK,
    eave: ART_PAL.STELE_GREEN_INK,
    roof: ART_PAL.STELE_GREEN_CARVE,
    gold: ART_PAL.STELE_GREEN_INK,
  });
  for (let x = 4; x <= 20; x += 3) {
    c.paint(x, 3, 1, ART_PAL.STELE_GREEN_CARVE);
  }

  // 右侧墨绿阴刻竖排碑记（9 列书法笔意）
  for (let col = 0; col < 8; col++) {
    const cx = 43 - col * 3;
    const yMin = col === 7 ? 7 : 4;
    for (let y = 16; y >= yMin; y--) {
      if ((y + col) % 3 === 0) continue;
      c.paint(cx, y, 1, ((y + col * 2) % 2 === 0) ? ART_PAL.STELE_GREEN_INK : ART_PAL.STELE_GREEN_CARVE);
    }
  }
  c.seal(22, 4);
  return c.build(solidMat, 'lixia_art_wobie_stele');
}

/**
 * 7. 东游廊嵌墙石刻《重修历下亭记》（2.40m × 1.10m，unit=0.05m → 48 × 22）
 *    深青石底 + 祥云额首 + 竖排古碑浮雕，替代原文字牌匾 `eastCorridorStele`。
 */
function buildEastCorridorSteleRelief(solidMat) {
  const W = 48, H = 22;
  const c = createReliefCanvas(W, H, 0.05, {
    borderOuter: ART_PAL.STELE_BG,
    borderMid: ART_PAL.STELE_BORDER,
    borderInner: ART_PAL.STELE_CARVE_M,
    bgColor: ART_PAL.STELE_BG,
    borderWidth: 1,
    innerLine: true,
  });

  // 顶部祥云双龙戏珠简刻额首
  c.circle(24, 18, 1.2, 2, ART_PAL.GOLD_M);
  for (const dx of [-8, -5, 5, 8]) {
    c.rect(24 + dx - 1, 18, 24 + dx + 1, 18, 1, ART_PAL.STELE_CARVE_HI);
  }
  c.rect(4, 16, W - 5, 16, 1, ART_PAL.STELE_CARVE_D);

  // 中下部竖排碑文刻痕（12 列）
  for (let col = 0; col < 12; col++) {
    const cx = 42 - col * 3;
    const yMin = col === 11 ? 7 : 4;
    for (let y = 14; y >= yMin; y--) {
      if ((y + col * 2) % 3 === 0) continue;
      c.paint(cx, y, 1, (y % 2 === 0) ? ART_PAL.STELE_CARVE_HI : ART_PAL.STELE_CARVE_M);
    }
  }
  c.seal(6, 4);
  return c.build(solidMat, 'lixia_art_east_corridor_stele');
}

/**
 * 8. 乾隆御碑亭御制诗碑浮雕面（0.84m × 1.60m，unit=0.04m → 21 × 40）
 *    紧贴玻璃罩内青石碑身东面，呈祥云御额 + 鎏金竖排御诗 + 御玺朱印。
 */
export function buildImperialSteleFaceRelief(solidMat) {
  const W = 21, H = 40;
  const c = createReliefCanvas(W, H, 0.04, {
    borderOuter: ART_PAL.STELE_BG,
    borderMid: ART_PAL.STELE_BORDER,
    borderInner: ART_PAL.GOLD_D,
    bgColor: ART_PAL.STELE_BG,
    borderWidth: 1,
    innerLine: true,
  });

  // 御碑祥云鎏金额首
  c.rect(7, 34, 13, 36, 1, ART_PAL.GOLD_M);
  c.paint(10, 35, 2, ART_PAL.GOLD_HI);
  // 5 列鎏金竖排御制诗文
  for (let col = 0; col < 5; col++) {
    const cx = 16 - col * 3;
    const yMin = col === 4 ? 10 : 5;
    for (let y = 31; y >= yMin; y--) {
      if ((y + col) % 3 === 0) continue;
      c.paint(cx, y, 1, ((y + col) % 2 === 0) ? ART_PAL.GOLD_HI : ART_PAL.GOLD_M);
    }
  }
  c.seal(4, 5);
  return c.build(solidMat, 'lixia_art_imperial_stele_face');
}

/**
 * 9. 临湖阁 / 杜公诗廊北壁体素画：《荷塘秋月图》（2.40m × 1.44m，unit=0.06m → 40 × 24）
 */
function buildLotusMoonPainting(solidMat) {
  const W = 40, H = 24;
  const c = createReliefCanvas(W, H, 0.06, {
    bgColor: (x, y) => (y > 16 ? ART_PAL.SKY_NIGHT_T : (y > 11 ? ART_PAL.SKY_NIGHT_M : ART_PAL.WATER_D)),
  });

  // 明月与湖中月影
  c.circle(28, 19, 2.0, 1, ART_PAL.MOON);
  for (let y = 4; y <= 10; y += 2) {
    c.rect(27, y, 29, y, 1, ART_PAL.MOON_HALO);
  }
  // 远山与剪影小亭
  for (let x = 3; x <= W - 4; x++) {
    const h = Math.round(3.5 * Math.exp(-Math.pow((x - 12) / 8, 2)) + 2.5 * Math.exp(-Math.pow((x - 28) / 7, 2)));
    for (let dy = 0; dy < h; dy++) c.paint(x, 11 + dy, 0, ART_PAL.MTN_DEEP);
  }
  drawWeepingWillow(c, 6, 5, 19, 1, 2);
  for (const [lx, ly] of [[15, 6], [22, 5], [32, 6]]) {
    drawLotusCluster(c, lx, ly, 2);
  }
  c.seal(34, 19);
  return c.build(solidMat, 'lixia_art_lotus_moon');
}

/**
 * 10. 临湖阁 / 杜公诗廊南壁体素画：《鹊华烟雨图》（2.40m × 1.44m，unit=0.06m → 40 × 24）
 */
function buildQuehuaMistPainting(solidMat) {
  const W = 40, H = 24;
  const c = createReliefCanvas(W, H, 0.06, {
    bgColor: (x, y) => (y > 14 ? ART_PAL.PAPER_W : ART_PAL.WATER_L),
  });

  // 鹊山（左圆）与华不注山（右尖）
  for (let x = 3; x <= W - 4; x++) {
    const que = 6.5 * Math.exp(-Math.pow((x - 12) / 6.5, 2));
    const hua = 8.2 * Math.exp(-Math.pow((x - 28) / 3.8, 2));
    const peak = Math.round(Math.max(que, hua, 1.5));
    for (let dy = 0; dy < peak; dy++) {
      c.paint(x, 12 + dy, dy > peak - 2 ? 1 : 0, dy > peak - 3 ? ART_PAL.MTN_MID : ART_PAL.MTN_FAR);
    }
  }
  // 烟雨湖中一叶乌篷孤舟
  c.rect(16, 6, 22, 6, 2, ART_PAL.TRUNK_D);
  c.rect(18, 7, 20, 8, 2, ART_PAL.OCHRE);
  c.paint(21, 7, 2, ART_PAL.ROBE_WHITE);
  // 岸边芦苇与垂柳
  drawWeepingWillow(c, 33, 5, 18, -1, 2);
  c.seal(5, 19);
  return c.build(solidMat, 'lixia_art_quehua_mist');
}

/**
 * 组装名士轩全部室内仿真体素画 + 红木展案器物陈设（供 buildLixiaPavilionIsland 调用）
 */
export function addMingshiXuanVoxelGallery(group, kit, glowKit, solidMat, yPlinth) {
  // 1) 北壁正中主画：《历下亭宴集图》（正对敞开大门）
  const banquet = buildBanquetMural(solidMat);
  if (banquet) {
    banquet.position.set(0.5, yPlinth + 2.22, -32.16);
    group.add(banquet);
  }

  // 2) 北壁西侧辅画：《漱玉听荷图（李清照）》
  const liQingzhao = buildLiQingzhaoPainting(solidMat);
  if (liQingzhao) {
    liQingzhao.position.set(-5.6, yPlinth + 2.22, -32.16);
    group.add(liQingzhao);
  }

  // 3) 北壁东侧辅画：《稼轩看剑图（辛弃疾）》
  const xinQiji = buildXinQijiPainting(solidMat);
  if (xinQiji) {
    xinQiji.position.set(6.6, yPlinth + 2.22, -32.16);
    group.add(xinQiji);
  }

  // 4) 西壁青石高浮雕：《李邕 · 杜甫像》（取代原文字牌匾）
  const liDuRelief = buildLiDuStoneRelief(solidMat);
  if (liDuRelief) {
    liDuRelief.position.set(-9.24, yPlinth + 2.20, -29.2);
    liDuRelief.rotation.y = Math.PI / 2;
    group.add(liDuRelief);
  }

  // 5) 东壁青石诗画碑刻：《何绍基题咏历下亭石刻》（取代原文字牌匾）
  const heShaojiRelief = buildHeShaojiSteleRelief(solidMat);
  if (heShaojiRelief) {
    heShaojiRelief.position.set(10.24, yPlinth + 2.20, -29.2);
    heShaojiRelief.rotation.y = -Math.PI / 2;
    group.add(heShaojiRelief);
  }

  // 6) 北壁主画正下方红花梨条案 + 青花瓷瓶 + 铜博山香炉（营造真实古建展厅纵深感）
  const tx = 0.5, tz = -31.45;
  kit.addBox(tx, yPlinth + 0.78, tz, 4.4, 0.09, 0.68, ART_PAL.FRAME_M);
  kit.addBox(tx, yPlinth + 0.70, tz, 4.1, 0.08, 0.56, ART_PAL.FRAME_D);
  for (const lx of [-1.85, -0.75, 0.75, 1.85]) {
    kit.addBox(tx + lx, yPlinth, tz - 0.24, 0.09, 0.78, 0.09, ART_PAL.FRAME_D);
    kit.addBox(tx + lx, yPlinth, tz + 0.24, 0.09, 0.78, 0.09, ART_PAL.FRAME_D);
  }
  // 案心铜博山炉 + 两侧青花梅瓶
  kit.addCylinder(tx, yPlinth + 0.87, tz, 0.14, 0.16, 0.22, 8, ART_PAL.BRONZE);
  kit.addCylinder(tx, yPlinth + 1.09, tz, 0.04, 0.13, 0.16, 8, ART_PAL.GOLD_D);
  for (const vx of [-1.45, 1.45]) {
    kit.addCylinder(tx + vx, yPlinth + 0.87, tz, 0.11, 0.09, 0.18, 8, ART_PAL.PORCELAIN_W);
    kit.addCylinder(tx + vx, yPlinth + 1.05, tz, 0.13, 0.11, 0.16, 8, ART_PAL.PORCELAIN_B);
    kit.addCylinder(tx + vx, yPlinth + 1.21, tz, 0.06, 0.10, 0.12, 8, ART_PAL.PORCELAIN_W);
  }

  // 7) 轩内画廊暖光宫灯（柔和照亮五幅体素画）
  kit.addPalaceLantern(glowKit, -4.2, yPlinth + 3.25, -29.8, 0.78);
  kit.addPalaceLantern(glowKit, 5.2, yPlinth + 3.25, -29.8, 0.78);
}

/**
 * 组装南门卧碑、东游廊嵌碑与临湖阁（杜公诗廊）体素画（替代文字展板并丰富诗廊内景）
 */
export function addLixiaIslandCourtyardVoxelArt(group, solidMat, { wcY, linhuBaseY }) {
  // 1) 南门东侧「历下亭记」青石卧碑浮雕（取代原文字牌匾 wobieSign）
  const wobie = buildHorizontalSteleRelief(solidMat);
  if (wobie) {
    wobie.position.set(8.4, 1.12, 20.73);
    group.add(wobie);
  }

  // 2) 东游廊嵌墙《重修历下亭记》石刻浮雕（取代原文字牌匾 eastCorridorStele）
  const eastStele = buildEastCorridorSteleRelief(solidMat);
  if (eastStele) {
    eastStele.position.set(9.4, wcY + 1.68, 19.86);
    eastStele.rotation.y = Math.PI;
    group.add(eastStele);
  }

  // 3) 临湖阁 / 杜公诗廊南北内壁两幅诗意体素画
  const lotusMoon = buildLotusMoonPainting(solidMat);
  if (lotusMoon) {
    lotusMoon.position.set(15.5, linhuBaseY + 2.02, -3.51);
    group.add(lotusMoon);
  }
  const quehuaMist = buildQuehuaMistPainting(solidMat);
  if (quehuaMist) {
    quehuaMist.position.set(15.5, linhuBaseY + 2.02, 4.51);
    quehuaMist.rotation.y = Math.PI;
    group.add(quehuaMist);
  }
}

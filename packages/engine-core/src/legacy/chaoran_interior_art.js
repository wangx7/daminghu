// 超然楼全楼 1F~顶层 0.20m 精细体素沉浸式艺术展陈（纯体素浮雕/壁画/雕塑/陶艺/茶席，零文字扁平牌匾！）
import { FineVox } from './fine_vox.js';

const PAL = {
  // 楠木与红花梨木雕色阶
  ROSEWOOD_D: 0x451812,
  ROSEWOOD: 0x63251c,
  ROSEWOOD_L: 0x7d3428,
  NANMU_BG: 0x6c4322,
  NANMU_D: 0x85552d,
  NANMU_M: 0xa66e3d,
  NANMU_L: 0xc99156,
  NANMU_HI: 0xe4b274,
  GOLD_D: 0xc28f2c,
  GOLD: 0xe6b94c,
  GOLD_HI: 0xffe082,
  // 陶艺与清末街巷
  CLAY_D: 0x9c6e42,
  CLAY_M: 0xc4925c,
  CLAY_L: 0xdcb27c,
  INK_DARK: 0x262930,
  WALL_WHITE: 0xebe6da,
  WALL_SHADE: 0xd3cdc0,
  TILE_BLUE: 0x4c5866,
  TILE_DARK: 0x38424d,
  WATER_A: 0x3b8ea5,
  WATER_B: 0x5ab0c2,
  WILLOW_D: 0x2f753a,
  WILLOW_L: 0x58a84e,
  RED_CLOTH: 0xb82e28,
  RED_SEAL: 0xc92c25,
  // 日月同辉壁画
  SUN_CORE: 0xff5a36,
  SUN_MID: 0xff9436,
  SUN_RAY: 0xffcc5c,
  SKY_WARM: 0xd98a4e,
  SKY_DUSK: 0x3d4f73,
  SKY_NIGHT: 0x1e2c4a,
  MOON_CORE: 0xf5f8fc,
  MOON_HALO: 0xc7d9eb,
  MTN_FAR: 0x346b68,
  MTN_MID: 0x255452,
  MTN_NEAR: 0x1f453b,
  // 泰山玉雕
  MARBLE: 0xeeeae2,
  MARBLE_D: 0xd1cbc0,
  JADE_DEEP: 0x1e523a,
  JADE_MID: 0x33825c,
  JADE_BRIGHT: 0x56b882,
  JADE_PALE: 0x9ce0b6,
  JADE_WHITE: 0xe3f2e6,
  // 奇石化石与水晶
  SLATE_BG: 0x504c46,
  SLATE_L: 0x69635a,
  FOSSIL_BONE: 0xe8dec8,
  FOSSIL_AMBER: 0xc99c58,
  FOSSIL_D: 0x8f6b3e,
  STALACTITE_D: 0xa6916f,
  STALACTITE_M: 0xcbb894,
  STALACTITE_L: 0xe6dac1,
  LINGBI_D: 0x2c3038,
  LINGBI_L: 0x484e59,
  AMETHYST_D: 0x6b3fa0,
  AMETHYST_L: 0xb084eb,
  // 云端茶社水墨屏与茶具
  SILK_BG: 0xefe9da,
  SILK_MIST: 0xfaf7ef,
  INK_FAR: 0x7e8c91,
  INK_MID: 0x4f5c63,
  INK_NEAR: 0x2c363b,
  PINE_D: 0x245938,
  PINE_L: 0x3c7d4e,
  ZISHA: 0x5c3024,
  CELADON: 0x8bc2a8,
  BRONZE: 0x7d6b5d,
};

/**
 * 构建超然楼全楼 1F~顶层 0.20m 精细体素沉浸艺术展陈（分上下两网以保 Uint16 索引与低体积）。
 * 坐标系与 buildChaoranPavilion 内部 Vox 严格一致：体素 (ix, iy, iz) 占 [ix, ix+1] × [iy, iy+1] × [iz, iz+1]。
 */
export function buildChaoranInteriorArt(solidMat) {
  const fvLower = new FineVox(0.2); // 1F 大厅《泉城揽胜》浮雕大屏+龙纹额楣+四角根雕 + 2F 老残陶艺馆长卷与陶俑群像
  const fvUpper = new FineVox(0.2); // 3F《日月同辉》壁画+茶席 + 4F 泰山玉壁与玉玺碑 + 5F 化石壁画与雄狮钟乳石 + 顶层云海松鹤水墨屏与云端茶席

  // =========================================================================
  // 1F 中庭核心：《泉城揽胜》巨型楠木高浮雕大屏 + 顶部「双龙戏珠·祥云」雕花额楣（零文字匾）
  // 屏面位置：x = -5.0..-4.0（紧贴 x=-6 屏背），y = 9.0..16.0（高 7m=35格），z = -3.0..4.0（宽 7m=35格）
  // =========================================================================
  {
    const baseX = fvLower.toIdx(-5.0); // -25，浮雕向东 +X 凸出 1~3 格 (-25..-22)
    const y0 = fvLower.toIdx(9.0);     // 45
    const z0 = fvLower.toIdx(-3.0);    // -15
    const W = 35; // z 方向 7.0m
    const H = 35; // y 方向 7.0m

    // 1.1 精致红花梨雕花内框 + 鎏金回纹线脚
    for (let dz = 0; dz < W; dz++) {
      for (let dy = 0; dy < H; dy++) {
        const isOuter = dz === 0 || dz === W - 1 || dy === 0 || dy === H - 1;
        const isInnerGold = (dz === 1 || dz === W - 2 || dy === 1 || dy === H - 2) && !isOuter;
        if (isOuter) {
          fvLower.set(baseX, y0 + dy, z0 + dz, PAL.ROSEWOOD_D);
          fvLower.set(baseX + 1, y0 + dy, z0 + dz, PAL.ROSEWOOD);
          fvLower.set(baseX + 2, y0 + dy, z0 + dz, PAL.ROSEWOOD_L);
        } else if (isInnerGold) {
          fvLower.set(baseX, y0 + dy, z0 + dz, PAL.GOLD_D);
          fvLower.set(baseX + 1, y0 + dy, z0 + dz, ((dz + dy) & 1) ? PAL.GOLD : PAL.GOLD_D);
        } else {
          // 楠木底板
          fvLower.set(baseX, y0 + dy, z0 + dz, PAL.NANMU_BG);
        }
      }
    }

    // 1.2 《泉城揽胜》多层立体浮雕画芯（z∈[2..32], y∈[2..32]）
    const setRelief = (dz, dy, depth, col) => {
      if (dz < 2 || dz > W - 3 || dy < 2 || dy > H - 3) return;
      for (let d = 1; d <= depth; d++) {
        fvLower.set(baseX + d, y0 + dy, z0 + dz, col);
      }
    };

    // (a) 顶部祥云流霞（dy=27..32）
    for (let dz = 4; dz <= 12; dz++) {
      const h = (dz >= 6 && dz <= 10) ? 2 : 1;
      for (let dy = 29; dy <= 29 + h; dy++) setRelief(dz, dy, 1, PAL.NANMU_L);
    }
    for (let dz = 22; dz <= 30; dz++) {
      const h = (dz >= 24 && dz <= 28) ? 2 : 1;
      for (let dy = 29; dy <= 29 + h; dy++) setRelief(dz, dy, 1, PAL.NANMU_L);
    }
    // 中央一轮金日雕纹
    for (let dz = 16; dz <= 18; dz++) {
      for (let dy = 29; dy <= 31; dy++) {
        if (Math.abs(dz - 17) + Math.abs(dy - 30) <= 2) setRelief(dz, dy, 2, PAL.GOLD);
      }
    }

    // (b) 远景鹊华双峰：左圆润鹊山 (dz≈9)，右峻峭华不注山 (dz≈25)（dy=20..28）
    for (let dz = 2; dz <= 32; dz++) {
      const queH = Math.round(7.5 * Math.exp(-Math.pow((dz - 9.5) / 5.2, 2)));
      const huaH = Math.round(9.2 * Math.exp(-Math.pow((dz - 25.0) / 3.4, 2)));
      const ridgeH = Math.round(3.5 + 1.2 * Math.sin(dz * 0.35));
      const peak = Math.max(queH, huaH, ridgeH);
      for (let dy = 19; dy < 19 + peak; dy++) {
        const isCrest = dy >= 19 + peak - 2;
        setRelief(dz, dy, isCrest ? 2 : 1, isCrest ? PAL.NANMU_HI : PAL.NANMU_M);
      }
    }

    // (c) 中景大明湖烟波 + 历下亭/超然楼剪影 + 拱桥（dy=12..19）
    for (let dz = 2; dz <= 32; dz++) {
      for (let dy = 13; dy <= 18; dy++) {
        const ripple = ((dy === 14 || dy === 16) && ((dz + dy) % 3 === 0));
        setRelief(dz, dy, 1, ripple ? PAL.NANMU_HI : PAL.NANMU_D);
      }
    }
    // 湖心历下亭八角重檐剪影 (dz=14..20, dy=15..22)
    for (let dz = 15; dz <= 19; dz++) setRelief(dz, 15, 2, PAL.NANMU_L);
    for (let dz = 16; dz <= 18; dz++) for (let dy = 16; dy <= 17; dy++) setRelief(dz, dy, 2, PAL.NANMU_M);
    for (let dz = 14; dz <= 20; dz++) setRelief(dz, 18, 3, PAL.GOLD); // 下重飞檐
    for (let dz = 15; dz <= 19; dz++) setRelief(dz, 19, 3, PAL.NANMU_HI);
    for (let dz = 15; dz <= 19; dz++) setRelief(dz, 20, 3, PAL.GOLD); // 上重飞檐
    for (let dz = 16; dz <= 18; dz++) setRelief(dz, 21, 3, PAL.NANMU_HI);
    setRelief(17, 22, 3, PAL.GOLD_HI); // 宝顶
    // 左侧五孔石拱桥剪影 (dz=4..12, dy=14..16)
    for (let dz = 4; dz <= 12; dz++) {
      const archY = dz >= 6 && dz <= 10 ? 15 : 14;
      setRelief(dz, archY, 2, PAL.NANMU_HI);
      if (dz === 5 || dz === 8 || dz === 11) setRelief(dz, 13, 2, PAL.NANMU_L);
    }
    // 右侧超然楼多层高阁剪影 (dz=24..29, dy=15..24)
    for (let dy = 15; dy <= 23; dy++) {
      const isEave = dy % 2 === 1;
      const half = isEave ? 2 : 1;
      for (let dz = 26 - half; dz <= 26 + half; dz++) {
        setRelief(dz, dy, isEave ? 3 : 2, isEave ? PAL.GOLD : PAL.NANMU_L);
      }
    }
    setRelief(26, 24, 3, PAL.GOLD_HI);

    // (d) 中下景：趵突泉三股水柱喷涌 + 观澜亭 + 垂柳（dy=6..12）
    for (let dz = 2; dz <= 32; dz++) {
      for (let dy = 7; dy <= 12; dy++) {
        setRelief(dz, dy, 1, PAL.NANMU_M);
      }
    }
    // 三股涌泉（dz=13, 17, 21，高位镂空感白金木雕水柱）
    for (const sz of [13, 17, 21]) {
      const sh = sz === 17 ? 5 : 4;
      for (let dy = 8; dy <= 8 + sh; dy++) {
        setRelief(sz, dy, 3, PAL.GOLD_HI);
      }
      setRelief(sz - 1, 8 + sh - 1, 2, PAL.NANMU_HI);
      setRelief(sz + 1, 8 + sh - 1, 2, PAL.NANMU_HI);
    }
    // 左右垂柳古树剪影 (dz=5..8, 26..29)
    for (const tz of [6, 28]) {
      for (let dy = 7; dy <= 11; dy++) setRelief(tz, dy, 2, PAL.NANMU_D);
      for (let dz = tz - 2; dz <= tz + 2; dz++) {
        setRelief(dz, 12, 3, PAL.NANMU_HI);
        setRelief(dz, 11, 2, PAL.NANMU_L);
      }
    }

    // (e) 底部千佛山重峦与松林（dy=2..6）
    for (let dz = 2; dz <= 32; dz++) {
      const foothill = Math.round(3.5 + 1.8 * Math.sin(dz * 0.42) + 1.0 * Math.cos(dz * 0.9));
      for (let dy = 2; dy <= Math.min(6, foothill + 1); dy++) {
        setRelief(dz, dy, dy >= foothill ? 3 : 2, dy >= foothill ? PAL.NANMU_HI : PAL.NANMU_D);
      }
    }

    // 1.3 顶部「双龙戏珠·祥云」雕花木额楣（替代原「泉城揽胜」文字匾！紧贴二层西栏东面 x=-4.0，零重叠）
    const crestX = fvLower.toIdx(-4.0);
    const cy0 = fvLower.toIdx(15.4);
    const cz0 = fvLower.toIdx(-2.2);
    const CW = 27; // 5.4m
    const CH = 7;  // 1.4m
    for (let dz = 0; dz < CW; dz++) {
      for (let dy = 0; dy < CH; dy++) {
        const border = dz === 0 || dz === CW - 1 || dy === 0 || dy === CH - 1;
        fvLower.set(crestX, cy0 + dy, cz0 + dz, border ? PAL.GOLD_D : PAL.ROSEWOOD_D);
        if (border) fvLower.set(crestX + 1, cy0 + dy, cz0 + dz, PAL.GOLD);
      }
    }
    // 中央火焰宝珠（dz=12..14, dy=2..4）
    for (let dz = 12; dz <= 14; dz++) {
      for (let dy = 2; dy <= 4; dy++) {
        const core = dz === 13 && dy === 3;
        fvLower.set(crestX + 1, cy0 + dy, cz0 + dz, core ? PAL.GOLD_HI : PAL.GOLD);
        if (core) fvLower.set(crestX + 2, cy0 + dy, cz0 + dz, PAL.SUN_CORE);
      }
    }
    // 左右对称游龙身姿 + 祥云（S 形起伏雕金龙）
    for (const side of [-1, 1]) {
      for (let step = 0; step < 9; step++) {
        const dz = 13 + side * (3 + step);
        const dy = Math.round(3 + Math.sin(step * 0.85) * 1.4);
        fvLower.set(crestX + 1, cy0 + dy, cz0 + dz, step < 2 ? PAL.GOLD_HI : PAL.GOLD);
        fvLower.set(crestX + 2, cy0 + dy, cz0 + dz, step === 0 ? PAL.GOLD_HI : PAL.NANMU_HI);
        if (step === 0) fvLower.set(crestX + 1, cy0 + Math.min(5, dy + 1), cz0 + dz, PAL.GOLD_HI); // 龙头冠角
        if (step === 4 || step === 8) fvLower.set(crestX + 1, cy0 + Math.max(1, dy - 1), cz0 + dz, PAL.NANMU_L); // 祥云
      }
    }
  }

  // 1.4 1F 四角精细 0.20m 樟木根雕艺术品（替换原 1m 粗糙方块）
  // 东北角：《千福百财》玉白菜（x=8..10, y=8..10.6, z=-13..-11）
  fvLower.mBox(8.0, 8.0, -13.0, 10.0, 8.8, -11.0, PAL.ROSEWOOD);
  fvLower.mBox(8.2, 8.8, -12.8, 9.8, 9.0, -11.2, PAL.GOLD_D);
  fvLower.mCylinder(9.0, 9.0, -12.0, 0.45, 0.62, 0.8, PAL.JADE_WHITE);
  fvLower.mCylinder(9.0, 9.8, -12.0, 0.62, 0.78, 0.6, (ix, iy, iz) => ((ix + iz) & 1) ? PAL.JADE_BRIGHT : PAL.JADE_MID);
  fvLower.mCylinder(9.0, 10.4, -12.0, 0.52, 0.25, 0.4, PAL.JADE_DEEP);

  // 东南角：《万马奔腾》樟木群马雕（x=7..10, y=8..10.8, z=12..14）
  fvLower.mBox(7.2, 8.0, 12.0, 9.8, 8.8, 13.8, PAL.ROSEWOOD);
  for (const [hx, hz, dir] of [[8.0, 12.6, 1], [8.9, 13.2, 1], [9.2, 12.4, -1]]) {
    fvLower.mBox(hx - 0.4, 9.2, hz - 0.15, hx + 0.4, 9.8, hz + 0.15, PAL.NANMU_M); // 马身
    fvLower.mBox(hx - 0.35, 8.8, hz - 0.15, hx - 0.15, 9.2, hz + 0.15, PAL.NANMU_D); // 后蹄
    fvLower.mBox(hx + 0.2, 8.8, hz - 0.15, hx + 0.4, 9.4, hz + 0.15, PAL.NANMU_D);  // 前蹄跃起
    fvLower.mBox(hx + dir * 0.25, 9.8, hz - 0.15, hx + dir * 0.55, 10.4, hz + 0.15, PAL.NANMU_HI); // 昂首马颈
  }

  // 西北角：《鲲鹏展翅》展翼木雕（x=-9..-7, y=8..10.8, z=-13..-11）
  fvLower.mBox(-9.0, 8.0, -13.0, -7.2, 8.8, -11.2, PAL.ROSEWOOD);
  fvLower.mCylinder(-8.1, 8.8, -12.1, 0.35, 0.22, 1.0, PAL.NANMU_D);
  fvLower.mBeam([-8.1, 9.6, -12.1], [-8.9, 10.6, -12.7], 0.16, PAL.NANMU_HI);
  fvLower.mBeam([-8.1, 9.6, -12.1], [-7.3, 10.6, -11.5], 0.16, PAL.NANMU_HI);
  fvLower.mBox(-8.3, 9.8, -12.3, -7.9, 10.3, -11.9, PAL.GOLD);

  // 西南角：《龙吐九鲤》盘龙跃鲤木雕（x=-9..-7, y=8..10.8, z=12..14）
  fvLower.mBox(-9.0, 8.0, 12.0, -7.2, 8.8, 13.8, PAL.ROSEWOOD);
  fvLower.mCylinder(-8.1, 8.8, 12.9, 0.48, 0.28, 0.6, PAL.WATER_A);
  fvLower.mBeam([-8.6, 9.4, 12.5], [-7.6, 10.4, 13.3], 0.18, PAL.GOLD);
  fvLower.mBox(-8.6, 9.3, 13.1, -8.2, 9.7, 13.5, PAL.RED_CLOTH);
  fvLower.mBox(-7.9, 9.4, 12.3, -7.5, 9.8, 12.7, PAL.SUN_MID);

  // =========================================================================
  // 2F 北厅：老残游记清末济南街巷长卷壁画 + 0.20m 精细陶艺群像（替代「老残游记陶艺馆」文字匾）
  // 区域：x = -7.0..-2.0（宽 5m=25格），壁画贴北墙 z = -9.2..-9.0（y=17.0..20.0），展台 z = -9.0..-8.0（y=16.0..18.2）
  // =========================================================================
  {
    const mx0 = fvLower.toIdx(-7.0); // -35
    const my0 = fvLower.toIdx(16.8); // 84
    const mz = fvLower.toIdx(-10.0); // -50 (紧贴二层北外墙 z=-11..-10 内侧南面 z=-10.0)
    const MW = 25; // 5.0m
    const MH = 16; // 3.2m (y=16.8..20.0)

    // 2.1 长卷市井壁画（远山、青瓦白墙老街、石拱桥、明湖水波、垂柳、红灯笼）
    for (let dx = 0; dx < MW; dx++) {
      for (let dy = 0; dy < MH; dy++) {
        const isFrame = dx === 0 || dx === MW - 1 || dy === 0 || dy === MH - 1;
        let col = PAL.SILK_BG;
        if (isFrame) {
          col = PAL.ROSEWOOD;
        } else if (dy <= 3) {
          // 底部明湖与护城河水波
          col = ((dx + dy) % 4 === 0) ? PAL.WATER_B : PAL.WATER_A;
        } else if (dy <= 9) {
          // 青瓦白墙老街民居与商铺门窗
          const shopBand = dx >= 2 && dx <= 10;
          const houseBand = dx >= 15 && dx <= 22;
          if (shopBand || houseBand) {
            if (dy === 9 || (dy === 8 && (dx === 2 || dx === 10 || dx === 15 || dx === 22))) {
              col = PAL.TILE_BLUE;
            } else if (dy === 8) {
              col = PAL.TILE_DARK;
            } else if (dy === 5 && (dx === 4 || dx === 8 || dx === 17 || dx === 20)) {
              col = PAL.RED_CLOTH; // 商铺灯笼/幌子
            } else if (dy <= 6 && (dx === 6 || dx === 18)) {
              col = PAL.ROSEWOOD_D; // 木门
            } else {
              col = PAL.WALL_WHITE;
            }
          } else if (dx >= 11 && dx <= 14 && dy <= 5) {
            // 街中石拱桥连接两岸
            col = (dy === 5 || (dy === 4 && (dx === 11 || dx === 14))) ? PAL.WALL_SHADE : PAL.WATER_B;
          }
        } else if (dy <= 12) {
          // 屋顶垂柳树冠与远山轮廓
          const willow = (dx >= 10 && dx <= 15 && dy >= 8 && dy <= 12) || (dx <= 3 && dy >= 9 && dy <= 11);
          const mtnH = Math.round(10.5 + 1.8 * Math.sin(dx * 0.35));
          if (willow) col = ((dx + dy) & 1) ? PAL.WILLOW_L : PAL.WILLOW_D;
          else if (dy <= mtnH) col = PAL.MTN_FAR;
          else col = PAL.SILK_MIST;
        } else {
          col = PAL.SILK_MIST;
        }
        fvLower.set(mx0 + dx, my0 + dy, mz, col);
        if (isFrame) fvLower.set(mx0 + dx, my0 + dy, mz + 1, PAL.GOLD_D);
      }
    }

    // 2.2 0.20m 红木展台与老残游记清末民初陶俑群像（x=-7.0..-2.0, z=-9.6..-8.4, y=16.0..18.4）
    fvLower.mBox(-7.0, 16.0, -9.6, -2.0, 16.8, -8.4, PAL.ROSEWOOD);
    fvLower.mBox(-7.0, 16.8, -9.6, -2.0, 17.0, -8.4, PAL.CLAY_D); // 青砖街面台面

    // 左侧街市茶棚与红布幌子 (x=-6.6..-5.4)
    for (const px of [-6.5, -5.5]) {
      fvLower.mBox(px, 17.0, -9.4, px + 0.2, 18.2, -9.2, PAL.ROSEWOOD_L);
      fvLower.mBox(px, 17.0, -8.6, px + 0.2, 18.2, -8.4, PAL.ROSEWOOD_L);
    }
    fvLower.mBox(-6.6, 18.2, -9.6, -5.4, 18.4, -8.4, PAL.RED_CLOTH); // 红色布棚顶
    fvLower.mBox(-6.3, 17.0, -9.2, -5.7, 17.4, -8.8, PAL.NANMU_M);   // 货摊木案
    fvLower.mBox(-6.2, 17.4, -9.1, -6.0, 17.6, -8.9, PAL.CELADON);   // 茶碗

    // 6 尊 0.20m 精细泥黄陶俑人物（严格整数格对齐，比例匀称：长衫/马褂 + 头像 + 瓜皮小帽）
    const figBaseY = fvLower.toIdx(17.0);
    const figs = [
      { fx: fvLower.toIdx(-6.6), fz: fvLower.toIdx(-8.9), robe: PAL.CLAY_M, sash: PAL.TILE_BLUE, hat: PAL.INK_DARK },
      { fx: fvLower.toIdx(-5.9), fz: fvLower.toIdx(-9.3), robe: PAL.CLAY_L, sash: PAL.RED_CLOTH, hat: PAL.INK_DARK }, // 茶摊摊主
      { fx: fvLower.toIdx(-4.9), fz: fvLower.toIdx(-8.9), robe: PAL.CLAY_M, sash: PAL.TILE_BLUE, hat: PAL.INK_DARK }, // 老残游人
      { fx: fvLower.toIdx(-4.3), fz: fvLower.toIdx(-9.1), robe: PAL.CLAY_L, sash: PAL.CLAY_D, hat: PAL.CLAY_D },      // 随行书童
      { fx: fvLower.toIdx(-3.1), fz: fvLower.toIdx(-8.9), robe: PAL.CLAY_M, sash: PAL.NANMU_D, hat: PAL.INK_DARK },   // 推车夫
      { fx: fvLower.toIdx(-2.4), fz: fvLower.toIdx(-9.1), robe: PAL.CLAY_L, sash: PAL.WILLOW_D, hat: PAL.INK_DARK },  // 逛街行人
    ];
    for (const f of figs) {
      fvLower.set(f.fx, figBaseY, f.fz, f.robe);
      fvLower.set(f.fx, figBaseY + 1, f.fz, f.sash);
      fvLower.set(f.fx, figBaseY + 2, f.fz, f.robe);
      fvLower.set(f.fx, figBaseY + 3, f.fz, PAL.CLAY_L); // 陶俑头部
      fvLower.set(f.fx, figBaseY + 4, f.fz, f.hat);      // 瓜皮小帽
    }
    // 独轮手推车剪影 (x=-3.9..-3.4)
    fvLower.mBox(-3.9, 17.0, -9.0, -3.5, 17.4, -8.7, PAL.NANMU_D);
    fvLower.mBox(-3.8, 17.4, -9.1, -3.5, 17.7, -8.6, PAL.NANMU_L);
  }

  // =========================================================================
  // 3F 艺术茶室：巨幅 0.20m《日月同辉》山水日月体素壁画 + 精雕红木茶席（替代「日月同辉」文字匾）
  // 位置：贴西墙 x = -6.0..-5.4，z = -3.4..4.4（宽 7.8m=39格），y = 22.0..26.0（高 4.0m=20格）
  // =========================================================================
  {
    const mx = fvUpper.toIdx(-6.0); // -30，紧贴 3F 西外墙 x=-7..-6 内侧东面 x=-6.0
    const my0 = fvUpper.toIdx(22.0);
    const mz0 = fvUpper.toIdx(-3.4);
    const W = 39; // z 方向 7.8m
    const H = 20; // y 方向 4.0m

    for (let dz = 0; dz < W; dz++) {
      for (let dy = 0; dy < H; dy++) {
        const isOuter = dz === 0 || dz === W - 1 || dy === 0 || dy === H - 1;
        const isGoldTrim = !isOuter && (dz === 1 || dz === W - 2 || dy === 1 || dy === H - 2);
        if (isOuter) {
          fvUpper.set(mx, my0 + dy, mz0 + dz, PAL.ROSEWOOD_D);
          fvUpper.set(mx + 1, my0 + dy, mz0 + dz, PAL.ROSEWOOD);
          continue;
        }
        if (isGoldTrim) {
          fvUpper.set(mx, my0 + dy, mz0 + dz, PAL.GOLD_D);
          fvUpper.set(mx + 1, my0 + dy, mz0 + dz, PAL.GOLD);
          continue;
        }

        // 画芯内部：左(小 z = 朝北/画面右侧? 面向西墙(-X)站立时，右手为北(-Z)，左手为南(+Z)!)
        // 面向西墙：画面左半为 +Z (dz>19) 金红旭日，画面右半为 -Z (dz<19) 银白明月！
        const dSun = Math.hypot(dz - 28.5, dy - 13.5);
        const dMoon = Math.hypot(dz - 9.5, dy - 13.5);
        const mtnFar = 6.5 + 2.8 * Math.sin(dz * 0.24) + 1.4 * Math.cos(dz * 0.55);
        const mtnNear = 4.6 + 1.5 * Math.cos(dz * 0.31);
        let col;
        let depth = 0;

        if (dy <= 4) {
          // 下部大明湖湖面：左映金波、右映银辉
          const isWave = (dy === 3 && (dz % 3 === 0)) || (dy === 2 && (dz % 4 === 1));
          if (dz >= 20) col = isWave ? PAL.SUN_RAY : PAL.MTN_MID;
          else col = isWave ? PAL.MOON_HALO : PAL.SKY_DUSK;
        } else if (dy <= mtnNear) {
          col = PAL.MTN_NEAR;
          depth = 1;
        } else if (dy <= mtnFar) {
          col = dz >= 21 ? PAL.NANMU_M : PAL.MTN_FAR;
        } else if (dSun <= 2.3) {
          col = dSun <= 1.3 ? PAL.SUN_CORE : PAL.SUN_MID;
          depth = 1;
        } else if (dSun <= 4.1) {
          col = ((dz + dy) & 1) ? PAL.SUN_RAY : PAL.SKY_WARM;
        } else if (dMoon <= 2.2) {
          col = dMoon <= 1.3 ? PAL.MOON_CORE : PAL.MOON_HALO;
          depth = 1;
        } else if (dMoon <= 3.8) {
          col = ((dz + dy) & 1) ? PAL.MOON_HALO : PAL.SKY_DUSK;
        } else {
          // 柔和昼夜过渡天幕：左暖霞、中暮云（平滑水平祥云，杜绝斜条纹）、右深蓝星夜
          const t = dz / (W - 1);
          const isCloud =
            (dy === 11 && dz >= 16 && dz <= 22) ||
            (dy === 12 && dz >= 18 && dz <= 21) ||
            (dy === 15 && dz >= 15 && dz <= 19) ||
            (dy === 9 && dz >= 19 && dz <= 24);
          if (isCloud) {
            col = dz >= 19 ? PAL.SUN_RAY : PAL.MOON_HALO;
            depth = 1;
          } else if (t > 0.60) {
            col = PAL.SKY_WARM;
          } else if (t > 0.44) {
            col = PAL.SKY_DUSK;
          } else {
            col = ((dy === 16 && (dz === 4 || dz === 14)) || (dy === 14 && dz === 3)) ? PAL.MOON_CORE : PAL.SKY_NIGHT;
          }
        }
        fvUpper.set(mx, my0 + dy, mz0 + dz, col);
        if (depth > 0) fvUpper.set(mx + 1, my0 + dy, mz0 + dz, col);
      }
    }

    // 3F 两组精细红木茶桌 + 紫砂/青瓷茶具 + 木凳
    for (const [tx, tz, potCol] of [[-1.5, -3.5, PAL.ZISHA], [2.5, -5.5, PAL.CELADON]]) {
      fvUpper.mBox(tx - 0.8, 22.6, tz - 0.5, tx + 0.8, 22.8, tz + 0.5, PAL.ROSEWOOD); // 桌面
      fvUpper.mBox(tx - 0.7, 22.0, tz - 0.4, tx - 0.5, 22.6, tz - 0.2, PAL.ROSEWOOD_D);
      fvUpper.mBox(tx + 0.5, 22.0, tz - 0.4, tx + 0.7, 22.6, tz - 0.2, PAL.ROSEWOOD_D);
      fvUpper.mBox(tx - 0.7, 22.0, tz + 0.2, tx - 0.5, 22.6, tz + 0.4, PAL.ROSEWOOD_D);
      fvUpper.mBox(tx + 0.5, 22.0, tz + 0.2, tx + 0.7, 22.6, tz + 0.4, PAL.ROSEWOOD_D);
      fvUpper.mBox(tx - 0.4, 22.8, tz - 0.25, tx + 0.4, 22.95, tz + 0.25, PAL.NANMU_D); // 茶盘
      fvUpper.mBox(tx - 0.15, 22.95, tz - 0.15, tx + 0.15, 23.25, tz + 0.15, potCol);    // 茶壶
      fvUpper.mBox(tx + 0.25, 22.95, tz - 0.1, tx + 0.4, 23.1, tz + 0.1, PAL.WALL_WHITE); // 茶杯
      fvUpper.mBox(tx - 0.4, 22.95, tz - 0.1, tx - 0.25, 23.1, tz + 0.1, PAL.WALL_WHITE);
    }
  }

  // =========================================================================
  // 4F 泰山玉雕展厅：北墙 0.20m《泰山青玉山水屏》+ 中央蟠龙玉玺碑 + 东西玉器展柜（替代「泰山玉雕展」文字匾）
  // =========================================================================
  {
    // 4.1 北墙《泰山青玉山水屏》（替代文字匾！z=-8.0..-7.6, x=-2.8..3.8 宽6.6m=33格, y=29.2..32.6 高3.4m=17格）
    const jx0 = fvUpper.toIdx(-2.8);
    const jy0 = fvUpper.toIdx(29.2);
    const jz = fvUpper.toIdx(-8.0);
    const JW = 33, JH = 17;
    for (let dx = 0; dx < JW; dx++) {
      for (let dy = 0; dy < JH; dy++) {
        const outer = dx === 0 || dx === JW - 1 || dy === 0 || dy === JH - 1;
        const inner = !outer && (dx === 1 || dx === JW - 2 || dy === 1 || dy === JH - 2);
        if (outer) {
          fvUpper.set(jx0 + dx, jy0 + dy, jz, PAL.ROSEWOOD_D);
          fvUpper.set(jx0 + dx, jy0 + dy, jz + 1, PAL.ROSEWOOD);
          continue;
        }
        if (inner) {
          fvUpper.set(jx0 + dx, jy0 + dy, jz, PAL.GOLD_D);
          fvUpper.set(jx0 + dx, jy0 + dy, jz + 1, PAL.GOLD);
          continue;
        }
        // 泰山五岳独尊青玉浮雕：中峰玉皇顶高耸 + 盘道十八盘 + 迎客松 + 旭日金云
        const mainPeak = Math.round(12.2 * Math.exp(-Math.pow((dx - 16) / 6.8, 2)));
        const leftPeak = Math.round(8.2 * Math.exp(-Math.pow((dx - 7) / 4.5, 2)));
        const rightPeak = Math.round(7.8 * Math.exp(-Math.pow((dx - 25) / 4.8, 2)));
        const peak = Math.max(mainPeak, leftPeak, rightPeak);
        const dSun = Math.hypot(dx - 24, dy - 12.5);
        let col = PAL.JADE_WHITE;
        let relief = 0;
        if (dy <= peak + 1) {
          const isStair = Math.abs(dx - (16 + Math.sin(dy * 0.7) * 1.4)) < 0.8 && dy >= 3 && dy <= 10;
          if (isStair) {
            col = PAL.JADE_PALE;
            relief = 1;
          } else if (dy >= peak) {
            col = PAL.JADE_BRIGHT;
            relief = 1;
          } else if (dy >= peak - 3) {
            col = PAL.JADE_MID;
            relief = 1;
          } else {
            col = PAL.JADE_DEEP;
          }
        } else if (dSun <= 1.8) {
          col = PAL.GOLD_HI;
          relief = 1;
        } else if (dy >= 12 && (dx >= 4 && dx <= 11)) {
          col = PAL.SILK_MIST; // 泰山云海
        }
        fvUpper.set(jx0 + dx, jy0 + dy, jz, col);
        if (relief > 0) fvUpper.set(jx0 + dx, jy0 + dy, jz + 1, col);
      }
    }

    // 4.2 镇馆核心：0.20m 精雕泰山碧玉蟠龙玉玺碑（x=-1.0..2.0, z=-5.0..-2.0, y=28.0..30.8）
    fvUpper.mBox(-0.8, 28.0, -4.8, 1.8, 28.6, -2.2, PAL.MARBLE);
    fvUpper.mBox(-0.6, 28.6, -4.6, 1.6, 29.0, -2.4, PAL.MARBLE_D);
    // 玉玺方印主体（墨玉底+翡翠碧玉身+鎏金铭纹）
    fvUpper.mBox(-0.2, 29.0, -4.2, 1.2, 29.4, -2.8, PAL.JADE_DEEP);
    fvUpper.mBox(-0.1, 29.4, -4.1, 1.1, 30.2, -2.9, PAL.JADE_MID);
    fvUpper.mBox(0.2, 29.5, -2.9, 0.8, 30.0, -2.75, PAL.GOLD); // 正面金印纹饰
    // 顶部盘龙钮（立体镂空碧玉龙拱）
    fvUpper.mBox(0.1, 30.2, -3.9, 0.9, 30.6, -3.1, PAL.JADE_BRIGHT);
    fvUpper.mBox(0.3, 30.6, -3.7, 0.7, 30.9, -3.3, PAL.JADE_PALE);

    // 4.3 东西两侧四组精雕玉器展柜（玉鼎、玉山子、玉璧、玉如意）
    for (const sx of [-5.0, 5.0]) {
      // 北柜：玉山子与白玉瓶 (z=-4..-1)
      fvUpper.mBox(sx, 28.0, -4.0, sx + 1.0, 29.0, -1.2, PAL.ROSEWOOD);
      fvUpper.mBox(sx + 0.2, 29.0, -3.6, sx + 0.8, 30.2, -2.8, (ix, iy) => iy > 148 ? PAL.JADE_PALE : PAL.JADE_BRIGHT);
      fvUpper.mCylinder(sx + 0.5, 29.0, -2.0, 0.22, 0.14, 0.8, PAL.JADE_WHITE);
      // 南柜：翡翠玉璧与墨玉方鼎 (z=1..3)
      fvUpper.mBox(sx, 28.0, 1.0, sx + 1.0, 29.0, 2.8, PAL.ROSEWOOD);
      fvUpper.mBox(sx + 0.2, 29.0, 1.2, sx + 0.8, 29.8, 1.8, PAL.JADE_DEEP);
      fvUpper.mBox(sx + 0.3, 29.0, 2.0, sx + 0.7, 29.8, 2.6, PAL.JADE_MID);
      fvUpper.mBox(sx + 0.4, 29.3, 2.2, sx + 0.6, 29.5, 2.4, PAL.GOLD); // 璧心金环
    }
  }

  // =========================================================================
  // 5F 奇石化石展厅：北墙 0.20m《远古菊石与鱼化石岩板》+ 精雕雄狮钟乳石 + 奇石水晶柜（替代「奇石化石展」文字匾）
  // =========================================================================
  {
    // 5.1 北墙《远古化石岩板壁画》（替代文字匾！z=-7.0..-6.6, x=-2.4..3.4 宽5.8m=29格, y=35.2..38.6 高3.4m=17格）
    const fx0 = fvUpper.toIdx(-2.4);
    const fy0 = fvUpper.toIdx(35.2);
    const fz = fvUpper.toIdx(-7.0);
    const FW = 29, FH = 17;
    for (let dx = 0; dx < FW; dx++) {
      for (let dy = 0; dy < FH; dy++) {
        const outer = dx === 0 || dx === FW - 1 || dy === 0 || dy === FH - 1;
        if (outer) {
          fvUpper.set(fx0 + dx, fy0 + dy, fz, PAL.ROSEWOOD_D);
          fvUpper.set(fx0 + dx, fy0 + dy, fz + 1, PAL.BRONZE);
          continue;
        }
        // 沉积岩层底纹
        let col = ((dy % 3 === 0) ? PAL.SLATE_L : PAL.SLATE_BG);
        let relief = 0;

        // 左侧：金色阿基米德螺旋菊石化石（中心 dx=8, dy=8）
        const adx = dx - 8.0, ady = dy - 8.0;
        const ar = Math.hypot(adx, ady);
        if (ar <= 5.0) {
          const ang = Math.atan2(ady, adx);
          const spiral = ((ar * 1.15 - (ang + Math.PI) / (Math.PI * 2) * 2.1) % 2.1 + 2.1) % 2.1;
          if (spiral < 0.85 || ar < 1.3) {
            col = ar < 2.2 ? PAL.FOSSIL_BONE : PAL.FOSSIL_AMBER;
            relief = 1;
          } else {
            col = PAL.FOSSIL_D;
          }
        }

        // 右侧：白垩纪鱼化石骨架（dx=15..26, dy=5..11）
        const isSpine = dy === 8 && dx >= 15 && dx <= 25;
        const isHead = dx >= 15 && dx <= 17 && dy >= 7 && dy <= 9;
        const isRib = (dx === 19 || dx === 21 || dx === 23) && dy >= 6 && dy <= 10;
        const isTail = (dx === 25 && (dy === 7 || dy === 9)) || (dx === 26 && (dy === 6 || dy === 10));
        if (isSpine || isHead || isRib || isTail) {
          col = PAL.FOSSIL_BONE;
          relief = 1;
        }
        fvUpper.set(fx0 + dx, fy0 + dy, fz, col);
        if (relief > 0) fvUpper.set(fx0 + dx, fy0 + dy, fz + 1, col);
      }
    }

    // 5.2 镇馆核心：0.20m 精雕雄狮钟乳石（x=-1.0..2.0, z=-5.0..-2.0, y=34.0..36.8）
    fvUpper.mBox(-0.8, 34.0, -4.8, 1.8, 34.8, -2.2, PAL.ROSEWOOD);
    // 雄狮伏卧身躯（钟乳石层叠肌理）
    fvUpper.mBox(-0.6, 34.8, -4.0, 1.4, 35.6, -3.0, (ix, iy, iz) => ((ix + iy + iz) & 1) ? PAL.STALACTITE_M : PAL.STALACTITE_D);
    // 昂首狮头与蓬松鬃毛（钟乳石峰簇）
    fvUpper.mBox(-0.7, 35.4, -4.1, 0.3, 36.4, -2.9, PAL.STALACTITE_L);
    fvUpper.mBox(-0.5, 36.4, -3.9, 0.1, 36.8, -3.1, PAL.FOSSIL_BONE);
    fvUpper.mBox(0.9, 35.4, -3.8, 1.5, 36.0, -3.2, PAL.STALACTITE_M); // 狮臀与尾峰

    // 5.3 四组奇石/水晶/灵璧石展柜（x=-4, x=4）
    // 西北：灵璧奇石（瘦皱漏透深墨石峰）
    fvUpper.mBox(-4.0, 34.0, -4.0, -3.0, 35.0, -1.2, PAL.ROSEWOOD);
    fvUpper.mBox(-3.8, 35.0, -3.4, -3.2, 36.4, -2.4, PAL.LINGBI_D);
    fvUpper.mBox(-3.7, 35.4, -2.6, -3.3, 36.8, -2.0, PAL.LINGBI_L);
    fvUpper.mDel(-3.8, 35.6, -3.0, -3.2, 36.0, -2.6); // 奇石透孔
    // 东北：大型钟乳石柱群
    fvUpper.mBox(4.0, 34.0, -4.0, 5.0, 35.0, -1.2, PAL.ROSEWOOD);
    fvUpper.mCylinder(4.5, 35.0, -3.0, 0.32, 0.12, 1.6, PAL.STALACTITE_L);
    fvUpper.mCylinder(4.4, 35.0, -2.0, 0.24, 0.08, 1.2, PAL.STALACTITE_M);
    // 西南：紫水晶晶簇
    fvUpper.mBox(-4.0, 34.0, 1.0, -3.0, 35.0, 2.8, PAL.ROSEWOOD);
    fvUpper.mCylinder(-3.5, 35.0, 1.9, 0.3, 0.1, 1.1, PAL.AMETHYST_D);
    fvUpper.mCylinder(-3.3, 35.0, 1.5, 0.2, 0.06, 0.85, PAL.AMETHYST_L);
    fvUpper.mCylinder(-3.7, 35.0, 2.2, 0.2, 0.06, 0.75, PAL.AMETHYST_L);
    // 东南：黄铁矿金晶石
    fvUpper.mBox(4.0, 34.0, 1.0, 5.0, 35.0, 2.8, PAL.ROSEWOOD);
    fvUpper.mBox(4.2, 35.0, 1.4, 4.8, 35.8, 2.2, PAL.GOLD_D);
    fvUpper.mBox(4.3, 35.6, 1.6, 4.7, 36.2, 2.0, PAL.GOLD_HI);
  }

  // =========================================================================
  // 顶层（6/7F）云端茶社：北墙 0.20m《云海松鹤水墨屏》+ 精雕云端品茗茶席（替代「云端茶社」文字匾）
  // =========================================================================
  {
    // 6.1 北墙《云海松鹤水墨屏》（替代文字匾！z=-6.0..-5.6, x=-2.2..3.2 宽5.4m=27格, y=41.4..44.8 高3.4m=17格）
    const tx0 = fvUpper.toIdx(-2.2);
    const ty0 = fvUpper.toIdx(41.4);
    const tz = fvUpper.toIdx(-6.0);
    const TW = 27, TH = 17;
    for (let dx = 0; dx < TW; dx++) {
      for (let dy = 0; dy < TH; dy++) {
        const outer = dx === 0 || dx === TW - 1 || dy === 0 || dy === TH - 1;
        if (outer) {
          fvUpper.set(tx0 + dx, ty0 + dy, tz, PAL.ROSEWOOD_D);
          fvUpper.set(tx0 + dx, ty0 + dy, tz + 1, PAL.ROSEWOOD);
          continue;
        }
        let col = PAL.SILK_BG;
        let relief = 0;
        // 底部缭绕云海
        const cloudH = 3.5 + 1.4 * Math.sin(dx * 0.45);
        // 远山淡墨
        const farMtn = 8.5 + 2.4 * Math.sin((dx - 4) * 0.28);
        if (dy <= cloudH) {
          col = PAL.SILK_MIST;
          relief = dy <= 2 ? 1 : 0;
        } else if (dx <= 8 && dy <= 12) {
          // 左侧悬崖迎客古松
          const trunk = (dx === 2 || dx === 3) && dy <= 10;
          const bough = (dy === 10 || dy === 11) && dx >= 2 && dx <= 8;
          const needles = (dy === 11 || dy === 12) && dx >= 3 && dx <= 9;
          if (needles) { col = ((dx + dy) & 1) ? PAL.PINE_L : PAL.PINE_D; relief = 1; }
          else if (bough || trunk) { col = PAL.INK_NEAR; relief = 1; }
          else if (dy <= farMtn) col = PAL.INK_FAR;
        } else if (dy <= farMtn) {
          col = dy >= farMtn - 1.5 ? PAL.INK_MID : PAL.INK_FAR;
        }
        // 右上飞鹤剪影（白羽+丹顶）
        if ((dx === 18 && dy === 12) || (dx === 19 && dy === 11) || (dx === 20 && dy === 11) || (dx === 21 && dy === 12)) {
          col = PAL.SILK_MIST;
          relief = 1;
        }
        if (dx === 17 && dy === 12) { col = PAL.RED_SEAL; relief = 1; }
        // 右上角朱红落款印章 (2x2)
        if (dx >= 23 && dx <= 24 && dy >= 13 && dy <= 14) {
          col = PAL.RED_SEAL;
          relief = 1;
        }
        fvUpper.set(tx0 + dx, ty0 + dy, tz, col);
        if (relief > 0) fvUpper.set(tx0 + dx, ty0 + dy, tz + 1, col);
      }
    }

    // 6.2 顶层精雕云端茶席（x=-1.0..2.0, z=-4.0..-2.2, y=40.0..41.6）+ 两侧红木鼓凳
    fvUpper.mBox(-0.8, 40.6, -3.9, 1.8, 40.8, -2.5, PAL.ROSEWOOD);
    fvUpper.mBox(-0.6, 40.0, -3.7, -0.4, 40.6, -3.5, PAL.ROSEWOOD_D);
    fvUpper.mBox(1.4, 40.0, -3.7, 1.6, 40.6, -3.5, PAL.ROSEWOOD_D);
    fvUpper.mBox(-0.6, 40.0, -2.9, -0.4, 40.6, -2.7, PAL.ROSEWOOD_D);
    fvUpper.mBox(1.4, 40.0, -2.9, 1.6, 40.6, -2.7, PAL.ROSEWOOD_D);
    // 茶盘 + 紫砂壶 + 4 只青瓷茶盏 + 案头小盆景松
    fvUpper.mBox(-0.2, 40.8, -3.5, 1.2, 40.95, -2.9, PAL.NANMU_D);
    fvUpper.mBox(0.35, 40.95, -3.35, 0.75, 41.3, -3.0, PAL.ZISHA);
    fvUpper.mBox(0.0, 40.95, -3.3, 0.18, 41.12, -3.12, PAL.CELADON);
    fvUpper.mBox(0.9, 40.95, -3.3, 1.08, 41.12, -3.12, PAL.CELADON);
    fvUpper.mBox(-0.65, 40.8, -3.65, -0.35, 41.05, -3.35, PAL.INK_MID); // 盆景盆
    fvUpper.mBox(-0.6, 41.05, -3.6, -0.4, 41.45, -3.4, PAL.PINE_L);     // 案头迎客松
    // 两侧精致圆鼓凳 (x=-1.6, x=2.6)
    fvUpper.mCylinder(-1.4, 40.0, -3.2, 0.34, 0.34, 0.55, PAL.NANMU_M, 8);
    fvUpper.mCylinder(2.4, 40.0, -3.2, 0.34, 0.34, 0.55, PAL.NANMU_M, 8);
  }

  const meshes = [];
  const lowerMesh = fvLower.mesh(solidMat, 0, null, 'chaoran_interior_art_lower');
  const upperMesh = fvUpper.mesh(solidMat, 0, null, 'chaoran_interior_art_upper');
  if (lowerMesh) meshes.push(lowerMesh);
  if (upperMesh) meshes.push(upperMesh);
  return meshes;
}

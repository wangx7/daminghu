import type { MinimapTargetDot } from '@daminghu/shared';
import { FORTUNE_NPC_POS } from './fortuneNpc';
import {
  BRIDGES,
  BUILDING_POLYS,
  ISLAND_POLYS,
  LANDMARKS,
  ROAD_LINES,
  WATER_POLYS,
} from './legacy/map_data.js';

// 紧贴大明湖真实游览区的 1:1 取景框（裁去外围死黑边与南侧现代居民楼区，保留全部湖水、洲岛与四门广场）
export const MINIMAP_BOUNDS = {
  MIN_X: -872,
  MAX_X: 908,
  MIN_Z: -442,
  MAX_Z: 318,
} as const;

export const MINIMAP_ASPECT =
  (MINIMAP_BOUNDS.MAX_X - MINIMAP_BOUNDS.MIN_X) / (MINIMAP_BOUNDS.MAX_Z - MINIMAP_BOUNDS.MIN_Z);

// 核心湖心洲岛名称（去除与「历下亭」地标重叠的历下亭岛重复标注，仅在全景导览图展示）
const ISLAND_LABELS: ReadonlyArray<{ name: string; x: number; z: number }> = [
  { name: '汇泉岛', x: 232, z: -120 },
  { name: '湖心岛', x: -238, z: -70 },
  { name: '翠柳屏岛', x: -385, z: 70 },
  { name: '北洋洲', x: -178, z: -227 },
  { name: '小南岛', x: -130, z: 158 },
  { name: '生态鸟岛', x: 372, z: -276 },
  { name: '葭芦洲', x: 432, z: -291 },
  { name: '鸥鹭洲', x: 656, z: -20 },
  { name: '三联芳洲', x: 780, z: -60 },
];

// 全景导览重点地标按展示优先级排序（小屏自动避让防重叠时优先保留核心名胜）
const HERO_LANDMARK_IDS: ReadonlyArray<string> = [
  'chaoran',
  'lixia',
  'southgate',
  'beijige',
  'tiegongci',
  'jiaxuan',
  'huibolou',
  'quehua',
  'qifeng',
  'xiayuan',
  'shuiyunju',
  'minghuju',
  'northgate',
  'eastgate',
  'southwestgate',
  'ferris',
  'yuhe',
];

// 小东湖东湾三联芳洲原木栈桥线段（与 landmarks_full.js 9H 对应）
const EXTRA_BOARDWALKS: ReadonlyArray<[number, number, number, number]> = [
  [811, -80, 796, -80],
  [773, -80, 766, -80],
  [762, -48, 770, -41],
];

// 启动时一次性筛除大明湖路以南/明湖北路以北的景区外现代居民小区板楼，仅保留园内古建院落基底
const SCENIC_BUILDING_POLYS: number[][][] = (BUILDING_POLYS as number[][][]).filter((poly) => {
  if (!poly || poly.length < 3) return false;
  let sx = 0;
  let sz = 0;
  for (let i = 0; i < poly.length; i++) {
    sx += poly[i][0];
    sz += poly[i][1];
  }
  const cx = sx / poly.length;
  const cz = sz / poly.length;
  if (cz > 232 || cz < -392) return false;
  if (cx > 350 && cz > 160) return false;
  if (cx < -200 && cz > 255) return false;
  return true;
});

// 启动时一次性裁剪伸出景区围界外的城市断头街道，保持导览舆图边缘干净利落
const SCENIC_ROAD_LINES: number[][][] = (() => {
  const out: number[][][] = [];
  const inPark = (x: number, z: number) =>
    x >= -866 && x <= 902 && z >= -424 && z <= 286 && !(x > 380 && z > 205);

  for (const line of ROAD_LINES as number[][][]) {
    if (!line || line.length < 2) continue;
    let seg: number[][] = [];
    for (let i = 0; i < line.length; i++) {
      const pt = line[i];
      if (inPark(pt[0], pt[1])) {
        seg.push(pt);
      } else {
        if (seg.length >= 2) out.push(seg);
        seg = [];
      }
    }
    if (seg.length >= 2) out.push(seg);
  }
  return out;
})();

export function getMinimapTransform(w: number, h: number) {
  const spanX = MINIMAP_BOUNDS.MAX_X - MINIMAP_BOUNDS.MIN_X;
  const spanZ = MINIMAP_BOUNDS.MAX_Z - MINIMAP_BOUNDS.MIN_Z;
  // 严格 1:1 等比映射（1m 东西 === 1m 南北），消除水平挤压，同时紧贴湖岸减少黑边
  const scale = Math.min(w / spanX, h / spanZ);
  const offsetX = (w - spanX * scale) * 0.5;
  const offsetY = (h - spanZ * scale) * 0.5;
  return {
    scale,
    offsetX,
    offsetY,
    toX: (x: number) => offsetX + (x - MINIMAP_BOUNDS.MIN_X) * scale,
    toY: (z: number) => offsetY + (z - MINIMAP_BOUNDS.MIN_Z) * scale,
    toWorldX: (px: number) => (px - offsetX) / scale + MINIMAP_BOUNDS.MIN_X,
    toWorldZ: (py: number) => (py - offsetY) / scale + MINIMAP_BOUNDS.MIN_Z,
  };
}

function drawCompassBadge(ctx: CanvasRenderingContext2D, cx: number, cy: number, detailed: boolean) {
  const r = detailed ? 9.5 : 5.2;
  ctx.save();
  ctx.translate(cx, cy);

  ctx.fillStyle = 'rgba(10, 20, 29, 0.72)';
  ctx.strokeStyle = 'rgba(217, 180, 104, 0.55)';
  ctx.lineWidth = detailed ? 1.1 : 0.8;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // 北针（朱砂）
  ctx.fillStyle = '#e04f44';
  ctx.beginPath();
  ctx.moveTo(0, -r * 0.76);
  ctx.lineTo(r * 0.28, 0);
  ctx.lineTo(-r * 0.28, 0);
  ctx.closePath();
  ctx.fill();

  // 南针（泥金）
  ctx.fillStyle = '#e8cf96';
  ctx.beginPath();
  ctx.moveTo(0, r * 0.72);
  ctx.lineTo(r * 0.26, 0);
  ctx.lineTo(-r * 0.26, 0);
  ctx.closePath();
  ctx.fill();

  if (detailed) {
    ctx.fillStyle = '#fde68a';
    ctx.font = 'bold 9px "STKaiti", "KaiTi", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.9)';
    ctx.shadowBlur = 2;
    ctx.fillText('北', 0, r + 2);
  }
  ctx.restore();
}

export function renderDamingMinimap(
  canvas: HTMLCanvasElement,
  playerX: number,
  playerZ: number,
  playerYaw: number,
  visitedIds: Set<string>,
  targets: MinimapTargetDot[],
  detailed?: boolean,
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // 自适应 Retina 高分屏 DPR（DOM 挂载画布自动按物理像素倍增，离屏截图画布保持原尺寸兼容）
  const dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2.5) : 1;
  const cssW = (canvas as { clientWidth?: number }).clientWidth ?? 0;
  const cssH = (canvas as { clientHeight?: number }).clientHeight ?? 0;
  let w: number;
  let h: number;
  if (cssW > 0 && cssH > 0) {
    const targetW = Math.max(1, Math.round(cssW * dpr));
    const targetH = Math.max(1, Math.round(cssH * dpr));
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    w = cssW;
    h = cssH;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  } else {
    w = canvas.width;
    h = canvas.height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  const isDetailed = detailed ?? w >= 420;
  const { toX, toY } = getMinimapTransform(w, h);

  // 0. 青绿水墨底色渐变 + 湖心柔光晕染
  const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
  bgGrad.addColorStop(0, '#0f1d28');
  bgGrad.addColorStop(0.55, '#142736');
  bgGrad.addColorStop(1, '#101f2b');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, w, h);

  const glowGrad = ctx.createRadialGradient(w * 0.48, h * 0.48, h * 0.06, w * 0.48, h * 0.48, w * 0.56);
  glowGrad.addColorStop(0, 'rgba(40, 112, 134, 0.16)');
  glowGrad.addColorStop(1, 'rgba(16, 31, 43, 0)');
  ctx.fillStyle = glowGrad;
  ctx.fillRect(0, 0, w, h);

  // 1. 真实水体：先统一描外圈浅碧水际线，再整片填充湖水，彻底消除支流多边形接缝线
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = isDetailed ? 'rgba(130, 222, 240, 0.36)' : 'rgba(122, 214, 232, 0.28)';
  ctx.lineWidth = isDetailed ? 2.1 : 1.3;
  for (const poly of WATER_POLYS) {
    if (!poly.length) continue;
    ctx.beginPath();
    ctx.moveTo(toX(poly[0][0]), toY(poly[0][1]));
    for (let i = 1; i < poly.length; i++) ctx.lineTo(toX(poly[i][0]), toY(poly[i][1]));
    ctx.closePath();
    ctx.stroke();
  }

  const waterGrad = ctx.createLinearGradient(0, 0, 0, h);
  waterGrad.addColorStop(0, '#1f6d8d');
  waterGrad.addColorStop(1, '#185774');
  ctx.fillStyle = waterGrad;
  for (const poly of WATER_POLYS) {
    if (!poly.length) continue;
    ctx.beginPath();
    ctx.moveTo(toX(poly[0][0]), toY(poly[0][1]));
    for (let i = 1; i < poly.length; i++) ctx.lineTo(toX(poly[i][0]), toY(poly[i][1]));
    ctx.closePath();
    ctx.fill();
  }

  // 2. 14 座湖心洲岛（小地图柔化沙岸描边避免白边噪点；全景大图清晰勾勒）
  const islandGrad = ctx.createLinearGradient(0, 0, 0, h);
  islandGrad.addColorStop(0, '#33835f');
  islandGrad.addColorStop(1, '#286a4c');
  ctx.fillStyle = islandGrad;
  ctx.strokeStyle = isDetailed ? 'rgba(214, 236, 202, 0.46)' : 'rgba(196, 228, 190, 0.24)';
  ctx.lineWidth = isDetailed ? 1.05 : 0.55;
  for (const poly of ISLAND_POLYS) {
    if (!poly.length) continue;
    ctx.beginPath();
    ctx.moveTo(toX(poly[0][0]), toY(poly[0][1]));
    for (let i = 1; i < poly.length; i++) ctx.lineTo(toX(poly[i][0]), toY(poly[i][1]));
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // 3. 园内古建台基轮廓（仅在全景导览大图绘制，且已剔除景区外现代小区楼块，保证右上角小地图纯净通透）
  if (isDetailed) {
    ctx.fillStyle = 'rgba(222, 194, 144, 0.36)';
    ctx.strokeStyle = 'rgba(242, 218, 172, 0.24)';
    ctx.lineWidth = 0.7;
    for (const poly of SCENIC_BUILDING_POLYS) {
      ctx.beginPath();
      ctx.moveTo(toX(poly[0][0]), toY(poly[0][1]));
      for (let i = 1; i < poly.length; i++) ctx.lineTo(toX(poly[i][0]), toY(poly[i][1]));
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }

  // 4. 园内主干道与游步道（已裁剪园外断头街道）
  ctx.strokeStyle = isDetailed ? 'rgba(232, 214, 174, 0.42)' : 'rgba(232, 214, 174, 0.24)';
  ctx.lineWidth = isDetailed ? 1.25 : 0.8;
  for (const line of SCENIC_ROAD_LINES) {
    ctx.beginPath();
    ctx.moveTo(toX(line[0][0]), toY(line[0][1]));
    for (let i = 1; i < line.length; i++) ctx.lineTo(toX(line[i][0]), toY(line[i][1]));
    ctx.stroke();
  }

  // 5. 39 座跨水古桥 + 东湖三联芳洲木栈桥
  if (isDetailed) {
    ctx.strokeStyle = 'rgba(10, 20, 30, 0.55)';
    ctx.lineWidth = 3.0;
    for (const b of BRIDGES) {
      ctx.beginPath();
      ctx.moveTo(toX(b.x1), toY(b.z1));
      ctx.lineTo(toX(b.x2), toY(b.z2));
      ctx.stroke();
    }
  }
  ctx.strokeStyle = isDetailed ? '#f5dc9c' : 'rgba(245, 218, 152, 0.74)';
  ctx.lineWidth = isDetailed ? 2.0 : 1.05;
  for (const b of BRIDGES) {
    ctx.beginPath();
    ctx.moveTo(toX(b.x1), toY(b.z1));
    ctx.lineTo(toX(b.x2), toY(b.z2));
    ctx.stroke();
  }
  ctx.strokeStyle = isDetailed ? '#d9a566' : 'rgba(217, 165, 102, 0.66)';
  ctx.lineWidth = isDetailed ? 1.65 : 0.85;
  for (const [x1, z1, x2, z2] of EXTRA_BOARDWALKS) {
    ctx.beginPath();
    ctx.moveTo(toX(x1), toY(z1));
    ctx.lineTo(toX(x2), toY(z2));
    ctx.stroke();
  }

  // 6. 核心地标圆点
  for (const lm of LANDMARKS) {
    const visited = visitedIds.has(lm.id);
    const lx = toX(lm.x);
    const ly = toY(lm.z);
    if (isDetailed) {
      ctx.fillStyle = visited ? 'rgba(245, 158, 11, 0.24)' : 'rgba(248, 250, 252, 0.16)';
      ctx.beginPath();
      ctx.arc(lx, ly, visited ? 6.8 : 5.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = visited ? '#f59e0b' : isDetailed ? '#f8fafc' : 'rgba(255, 248, 228, 0.46)';
    ctx.beginPath();
    ctx.arc(lx, ly, isDetailed ? (visited ? 4.0 : 3.0) : visited ? 2.2 : 1.55, 0, Math.PI * 2);
    ctx.fill();
    if (isDetailed || visited) {
      ctx.strokeStyle = 'rgba(12, 20, 30, 0.82)';
      ctx.lineWidth = isDetailed ? 1.0 : 0.65;
      ctx.stroke();
    }
  }

  // 7. 全景导览模式：自适应字号与矩形碰撞避让标注（兼顾桌面宽屏与手机横竖屏，杜绝文字叠压）
  if (isDetailed) {
    const compact = w < 540;
    const lmFontPx = compact ? 9.5 : 11;
    const islFontPx = compact ? 8.5 : 10;
    const placed: Array<[number, number, number, number]> = [];
    const canPlace = (x0: number, y0: number, x1: number, y1: number) => {
      for (let i = 0; i < placed.length; i++) {
        const b = placed[i];
        if (x0 < b[2] && x1 > b[0] && y0 < b[3] && y1 > b[1]) return false;
      }
      placed.push([x0, y0, x1, y1]);
      return true;
    };

    // 预留北极阁「卦」标与左上角指北针区域
    const fxReserve = toX(FORTUNE_NPC_POS.x);
    const fyReserve = toY(FORTUNE_NPC_POS.z);
    placed.push([fxReserve - 7, fyReserve - 7, fxReserve + 7, fyReserve + 7]);
    placed.push([6, 6, 36, 44]);

    const lmById = new Map<string, { id: string; name: string; x: number; z: number }>();
    for (const lm of LANDMARKS as Array<{ id: string; name: string; x: number; z: number }>) {
      lmById.set(lm.id, lm);
    }

    ctx.save();
    ctx.font = `bold ${lmFontPx}px "STKaiti", "KaiTi", "PingFang SC", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(6, 12, 20, 0.96)';
    ctx.shadowBlur = 3.5;

    for (const id of HERO_LANDMARK_IDS) {
      const lm = lmById.get(id);
      if (!lm) continue;
      const label = lm.name.split(' · ')[0];
      const halfW = label.length * lmFontPx * 0.52 + 3;
      const halfH = lmFontPx * 0.56;
      const baseX = Math.max(halfW + 5, Math.min(w - halfW - 5, toX(lm.x)));
      const rawY = toY(lm.z);
      const candidates =
        id === 'beijige' || id === 'northgate' || id === 'huibolou' || id === 'eastgate'
          ? [rawY - (halfH + 6), rawY + (halfH + 6)]
          : [rawY + (halfH + 6), rawY - (halfH + 6)];

      for (const cy of candidates) {
        const clampedY = Math.max(halfH + 5, Math.min(h - halfH - 5, cy));
        if (canPlace(baseX - halfW, clampedY - halfH, baseX + halfW, clampedY + halfH)) {
          ctx.fillStyle = visitedIds.has(lm.id) ? '#fde68a' : '#f8fafc';
          ctx.fillText(label, baseX, clampedY);
          break;
        }
      }
    }

    ctx.font = `600 ${islFontPx}px "STKaiti", "KaiTi", "PingFang SC", sans-serif`;
    ctx.fillStyle = '#bbf7d0';
    for (const isl of ISLAND_LABELS) {
      const halfW = isl.name.length * islFontPx * 0.52 + 2;
      const halfH = islFontPx * 0.55;
      const ix = Math.max(halfW + 5, Math.min(w - halfW - 5, toX(isl.x)));
      const iy = Math.max(halfH + 5, Math.min(h - halfH - 5, toY(isl.z) - 4));
      if (canPlace(ix - halfW, iy - halfH, ix + halfW, iy + halfH)) {
        ctx.fillText(isl.name, ix, iy);
      }
    }
    ctx.restore();
  }

  // 8. 北极阁算卦道长标记（朱砂金圈）
  const fx = toX(FORTUNE_NPC_POS.x);
  const fy = toY(FORTUNE_NPC_POS.z);
  ctx.save();
  ctx.fillStyle = '#c81d25';
  ctx.strokeStyle = '#fde68a';
  ctx.lineWidth = isDetailed ? 1.5 : 1.1;
  ctx.beginPath();
  ctx.arc(fx, fy, isDetailed ? 5.5 : 3.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#fef9c3';
  ctx.font = isDetailed ? 'bold 8.5px serif' : 'bold 6.2px serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('卦', fx, fy + 0.35);
  ctx.restore();

  // 9. AI 靶子 / 红蓝队员点位
  for (const t of targets) {
    if (!t.alive) continue;
    ctx.fillStyle = t.team === 'red' ? '#ff4d6d' : t.team === 'blue' ? '#38bdf8' : '#fbbf24';
    ctx.beginPath();
    ctx.arc(toX(t.x), toY(t.z), isDetailed ? 4.0 : 2.7, 0, Math.PI * 2);
    ctx.fill();
  }

  // 10. 玩家扇形朝向视野光锥 + 鎏金导航箭头
  const px = toX(playerX);
  const py = toY(playerZ);
  const arrowScale = isDetailed ? 1.24 : 0.94;
  const coneRadius = isDetailed ? 22 : 15;
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(-playerYaw + Math.PI);

  const coneGrad = ctx.createRadialGradient(0, 0, 1.5, 0, 0, coneRadius);
  coneGrad.addColorStop(0, 'rgba(253, 224, 71, 0.34)');
  coneGrad.addColorStop(1, 'rgba(253, 224, 71, 0)');
  ctx.fillStyle = coneGrad;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.arc(0, 0, coneRadius, -Math.PI * 0.5 - 0.48, -Math.PI * 0.5 + 0.48);
  ctx.closePath();
  ctx.fill();

  ctx.scale(arrowScale, arrowScale);
  ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
  ctx.shadowBlur = 3;
  ctx.fillStyle = '#fde047';
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(0, -5.5);
  ctx.lineTo(4.1, 4.4);
  ctx.lineTo(0, 2.1);
  ctx.lineTo(-4.1, 4.4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // 11. 左上角留白处点缀朱砂指北针 + 全景舆图内金线框
  drawCompassBadge(ctx, isDetailed ? 20 : 9.5, isDetailed ? 18 : 9.5, isDetailed);
  if (isDetailed) {
    ctx.strokeStyle = 'rgba(217, 180, 104, 0.28)';
    ctx.lineWidth = 1;
    ctx.strokeRect(3.5, 3.5, w - 7, h - 7);
  }
}

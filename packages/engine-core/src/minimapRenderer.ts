import type { MinimapTargetDot } from '@daminghu/shared';
import { FORTUNE_NPC_POS } from './fortuneNpc';
import {
  BRIDGES,
  BUILDING_POLYS,
  ISLAND_POLYS,
  LANDMARKS,
  ROAD_LINES,
  WATER_POLYS,
  WORLD,
} from './legacy/map_data.js';

// 核心湖心岛全景导览标注（仅在大尺寸全景导览图模式渲染）
const ISLAND_LABELS: ReadonlyArray<{ name: string; x: number; z: number }> = [
  { name: '历下亭岛', x: -12, z: -4 },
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

// 小东湖东湾三联芳洲新增原木栈桥线段（与 landmarks_full.js 9H 严格对应）
const EXTRA_BOARDWALKS: ReadonlyArray<[number, number, number, number]> = [
  [811, -80, 796, -80],
  [773, -80, 766, -80],
  [762, -48, 770, -41],
];

export function getMinimapTransform(w: number, h: number) {
  const spanX = WORLD.MAX_X - WORLD.MIN_X;
  const spanZ = WORLD.MAX_Z - WORLD.MIN_Z;
  // 严格 1:1 等比映射（1m 东西 === 1m 南北），彻底消除旧版水平挤压使岛屿变形的问题
  const scale = Math.min(w / spanX, h / spanZ);
  const offsetX = (w - spanX * scale) * 0.5;
  const offsetY = (h - spanZ * scale) * 0.5;
  return {
    scale,
    offsetX,
    offsetY,
    toX: (x: number) => offsetX + (x - WORLD.MIN_X) * scale,
    toY: (z: number) => offsetY + (z - WORLD.MIN_Z) * scale,
    toWorldX: (px: number) => (px - offsetX) / scale + WORLD.MIN_X,
    toWorldZ: (py: number) => (py - offsetY) / scale + WORLD.MIN_Z,
  };
}

export function renderDamingMinimap(
  canvas: HTMLCanvasElement,
  playerX: number,
  playerZ: number,
  playerYaw: number,
  visitedIds: Set<string>,
  targets: MinimapTargetDot[],
  detailed = canvas.width >= 500,
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const w = canvas.width;
  const h = canvas.height;
  const { toX, toY } = getMinimapTransform(w, h);

  // 宣纸墨青底色
  ctx.fillStyle = '#13202b';
  ctx.fillRect(0, 0, w, h);

  // 1. 真实 OSM 水体（带柔和浅岸水线描边）
  ctx.fillStyle = '#1b5f7e';
  ctx.strokeStyle = 'rgba(114, 212, 232, 0.28)';
  ctx.lineWidth = detailed ? 1.1 : 0.6;
  for (const poly of WATER_POLYS) {
    if (!poly.length) continue;
    ctx.beginPath();
    ctx.moveTo(toX(poly[0][0]), toY(poly[0][1]));
    for (let i = 1; i < poly.length; i++) ctx.lineTo(toX(poly[i][0]), toY(poly[i][1]));
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // 2. 全部 14 座真实湖心岛屿（翠绿岛面 + 浅石岸轮廓，大小比例 1:1 清晰还原）
  ctx.fillStyle = '#2f7a58';
  ctx.strokeStyle = 'rgba(218, 232, 200, 0.52)';
  ctx.lineWidth = detailed ? 1.15 : 0.7;
  for (const poly of ISLAND_POLYS) {
    if (!poly.length) continue;
    ctx.beginPath();
    ctx.moveTo(toX(poly[0][0]), toY(poly[0][1]));
    for (let i = 1; i < poly.length; i++) ctx.lineTo(toX(poly[i][0]), toY(poly[i][1]));
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // 3. 真实 OSM 建筑基底轮廓（超然楼、北极阁、明湖楼、奇石馆、稼轩祠、水云居等）
  ctx.fillStyle = detailed ? 'rgba(218, 190, 142, 0.42)' : 'rgba(218, 190, 142, 0.28)';
  for (const poly of BUILDING_POLYS) {
    if (!poly.length) continue;
    ctx.beginPath();
    ctx.moveTo(toX(poly[0][0]), toY(poly[0][1]));
    for (let i = 1; i < poly.length; i++) ctx.lineTo(toX(poly[i][0]), toY(poly[i][1]));
    ctx.closePath();
    ctx.fill();
  }

  // 4. 园内主干道与游步道
  ctx.strokeStyle = detailed ? 'rgba(232, 214, 174, 0.44)' : 'rgba(232, 214, 174, 0.32)';
  ctx.lineWidth = detailed ? 1.35 : 0.95;
  for (const line of ROAD_LINES) {
    if (line.length < 2) continue;
    ctx.beginPath();
    ctx.moveTo(toX(line[0][0]), toY(line[0][1]));
    for (let i = 1; i < line.length; i++) ctx.lineTo(toX(line[i][0]), toY(line[i][1]));
    ctx.stroke();
  }

  // 5. 全部 39 座跨水古桥 + 东湖三联芳洲木栈桥（让玉带桥、鹊华桥、曾堤、七桥风月跨水连岛一目了然）
  ctx.strokeStyle = '#f3d999';
  ctx.lineWidth = detailed ? 2.2 : 1.35;
  for (const b of BRIDGES) {
    ctx.beginPath();
    ctx.moveTo(toX(b.x1), toY(b.z1));
    ctx.lineTo(toX(b.x2), toY(b.z2));
    ctx.stroke();
  }
  ctx.strokeStyle = '#d9a566';
  ctx.lineWidth = detailed ? 1.8 : 1.1;
  for (const [x1, z1, x2, z2] of EXTRA_BOARDWALKS) {
    ctx.beginPath();
    ctx.moveTo(toX(x1), toY(z1));
    ctx.lineTo(toX(x2), toY(z2));
    ctx.stroke();
  }

  // 6. 大尺寸全景导览模式：绘制湖心岛名标注
  if (detailed) {
    ctx.save();
    ctx.font = '600 10px "STKaiti", "KaiTi", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(8, 16, 24, 0.92)';
    ctx.shadowBlur = 3;
    ctx.fillStyle = '#bbf7d0';
    for (const isl of ISLAND_LABELS) {
      ctx.fillText(isl.name, toX(isl.x), toY(isl.z) - 6);
    }
    ctx.restore();
  }

  // 7. 核心地标与大门圆点（全景模式下显示重点地标名）
  for (const lm of LANDMARKS) {
    const visited = visitedIds.has(lm.id);
    const lx = toX(lm.x);
    const ly = toY(lm.z);
    ctx.fillStyle = visited ? '#f59e0b' : 'rgba(255, 248, 220, 0.72)';
    ctx.beginPath();
    ctx.arc(lx, ly, detailed ? (visited ? 4.2 : 3.2) : (visited ? 2.6 : 1.8), 0, Math.PI * 2);
    ctx.fill();
    if (detailed) {
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  if (detailed) {
    const heroIds = new Set([
      'chaoran', 'lixia', 'beijige', 'huibolou', 'tiegongci', 'jiaxuan',
      'xiayuan', 'southgate', 'northgate', 'eastgate', 'southwestgate',
      'quehua', 'shuiyunju', 'minghuju', 'ferris', 'yuhe', 'qifeng',
    ]);
    ctx.save();
    ctx.font = 'bold 10.5px "STKaiti", "KaiTi", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.95)';
    ctx.shadowBlur = 3.5;
    for (const lm of LANDMARKS) {
      if (!heroIds.has(lm.id)) continue;
      ctx.fillStyle = visitedIds.has(lm.id) ? '#fde68a' : '#f8fafc';
      const label = lm.name.split(' · ')[0];
      const halfTextW = label.length * 5.6 + 6;
      const lx = Math.max(halfTextW, Math.min(w - halfTextW, toX(lm.x)));
      const ly = lm.id === 'beijige' ? toY(lm.z) - 15 : Math.min(h - 14, toY(lm.z) + 5);
      ctx.fillText(label, lx, ly);
    }
    ctx.restore();
  }

  // 8. 北极阁算卦道长标记（朱砂金圈）
  const fx = toX(FORTUNE_NPC_POS.x);
  const fy = toY(FORTUNE_NPC_POS.z);
  ctx.save();
  ctx.fillStyle = '#c81d25';
  ctx.strokeStyle = '#fde68a';
  ctx.lineWidth = detailed ? 1.6 : 1.3;
  ctx.beginPath();
  ctx.arc(fx, fy, detailed ? 5.8 : 4.0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#fef9c3';
  ctx.font = detailed ? 'bold 9px serif' : 'bold 7px serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('卦', fx, fy + 0.4);
  ctx.restore();

  // 9. AI 靶子 / 红蓝队员点位
  for (const t of targets) {
    if (!t.alive) continue;
    ctx.fillStyle = t.team === 'red' ? '#ff4d6d' : t.team === 'blue' ? '#38bdf8' : '#fbbf24';
    ctx.beginPath();
    ctx.arc(toX(t.x), toY(t.z), detailed ? 4.2 : 3, 0, Math.PI * 2);
    ctx.fill();
  }

  // 10. 玩家箭头
  const px = toX(playerX);
  const py = toY(playerZ);
  const arrowScale = detailed ? 1.28 : 1.0;
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(-playerYaw + Math.PI);
  ctx.scale(arrowScale, arrowScale);
  ctx.fillStyle = '#fde047';
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(0, -5.5);
  ctx.lineTo(4.2, 4.5);
  ctx.lineTo(0, 2.2);
  ctx.lineTo(-4.2, 4.5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

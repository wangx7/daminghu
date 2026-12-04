import * as THREE from 'three';
import type { DdzCard, PokerSuit } from '../engines/doudizhuEngine';
import { MJ_TILE_META } from '../engines/mahjongEngine';
import type { TabletopSettlementSummary } from './types';

/**
 * 3D 棋牌共享纹理缓存池（按需生成、跨局复用、零重复绘制；Node 无 DOM 环境下安全回退）
 */
const textureCache = new Map<string, THREE.CanvasTexture>();

function getOrCreateTexture(
  key: string,
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  pixelArt = false,
): THREE.CanvasTexture | null {
  const cached = textureCache.get(key);
  if (cached) return cached;
  if (typeof document === 'undefined') return null;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  if (pixelArt) {
    ctx.imageSmoothingEnabled = false;
  }

  draw(ctx, width, height);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = pixelArt ? 8 : 4;
  if (pixelArt) {
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
  }
  tex.needsUpdate = true;
  (tex.userData as { keepAlive?: boolean }).keepAlive = true;
  textureCache.set(key, tex);
  return tex;
}

// ============================================================================
// 整数网格像素微雕绘图工具（体素像素原语 + 阴刻书法像素量化）
// ============================================================================

const S = 6; // 每逻辑像素对应 6×6 Canvas 像素，兼顾颗粒感与斜视抗锯齿

function px(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x) * S, Math.round(y) * S, Math.round(w) * S, Math.round(h) * S);
}

function drawSprite(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  rows: readonly string[],
  palette: Record<string, string>,
  shadowColor?: string,
) {
  if (shadowColor) {
    ctx.fillStyle = shadowColor;
    for (let r = 0; r < rows.length; r++) {
      const row = rows[r];
      for (let c = 0; c < row.length; c++) {
        const ch = row[c];
        if (ch !== '.' && ch !== ' ') {
          ctx.fillRect((ox + c) * S, (oy + r + 1) * S, S, S);
        }
      }
    }
  }
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    for (let c = 0; c < row.length; c++) {
      const ch = row[c];
      const col = palette[ch];
      if (col) {
        ctx.fillStyle = col;
        ctx.fillRect((ox + c) * S, (oy + r) * S, S, S);
      }
    }
  }
}

/** 将加粗楷体/宋体在离屏像素格量化为带阴刻槽影与高光棱的立体像素书法 */
function stampPixelCalligraphy(
  ctx: CanvasRenderingContext2D,
  char: string,
  ox: number,
  oy: number,
  gw: number,
  gh: number,
  fontPx: number,
  color: string,
  shadowColor: string,
  highlightColor?: string,
) {
  if (typeof document === 'undefined') return;
  const tmp = document.createElement('canvas');
  tmp.width = gw;
  tmp.height = gh;
  const tctx = tmp.getContext('2d');
  if (!tctx) return;
  tctx.clearRect(0, 0, gw, gh);
  tctx.fillStyle = '#000000';
  tctx.textAlign = 'center';
  tctx.textBaseline = 'middle';
  tctx.font = `900 ${fontPx}px "STKaiti", "KaiTi", "Songti SC", "PingFang SC", serif`;
  tctx.fillText(char, gw / 2, gh / 2 + 1, gw - 2);

  const img = tctx.getImageData(0, 0, gw, gh).data;
  const mask = new Uint8Array(gw * gh);
  let litCount = 0;
  for (let i = 0; i < gw * gh; i++) {
    if (img[i * 4 + 3] >= 96) {
      mask[i] = 1;
      litCount++;
    }
  }
  if (litCount < 4) {
    for (let i = 0; i < gw * gh; i++) {
      if (img[i * 4 + 3] >= 55) mask[i] = 1;
    }
  }

  // 1. 阴刻下移一格阴影
  ctx.fillStyle = shadowColor;
  for (let y = 0; y < gh - 1; y++) {
    for (let x = 0; x < gw; x++) {
      if (mask[y * gw + x] && !mask[(y + 1) * gw + x]) {
        ctx.fillRect((ox + x) * S, (oy + y + 1) * S, S, S);
      }
    }
  }
  // 2. 汉字像素本体
  ctx.fillStyle = color;
  for (let y = 0; y < gh; y++) {
    for (let x = 0; x < gw; x++) {
      if (mask[y * gw + x]) {
        ctx.fillRect((ox + x) * S, (oy + y) * S, S, S);
      }
    }
  }
  // 3. 顶边高光棱（增强石刻/木雕质感）
  if (highlightColor) {
    ctx.fillStyle = highlightColor;
    for (let y = 1; y < gh; y++) {
      for (let x = 0; x < gw; x++) {
        if (mask[y * gw + x] && !mask[(y - 1) * gw + x]) {
          ctx.fillRect((ox + x) * S, (oy + y) * S, S, S);
        }
      }
    }
  }
}

/** 绘制像素风回纹角框（四角折角 + 细双框） */
function drawPixelFretFrame(
  ctx: CanvasRenderingContext2D,
  gw: number,
  gh: number,
  outerCol: string,
  innerCol: string,
  inset = 1,
) {
  const x0 = inset;
  const y0 = inset;
  const x1 = gw - 1 - inset;
  const y1 = gh - 1 - inset;

  // 外细框
  px(ctx, x0, y0, x1 - x0 + 1, 1, outerCol);
  px(ctx, x0, y1, x1 - x0 + 1, 1, outerCol);
  px(ctx, x0, y0, 1, y1 - y0 + 1, outerCol);
  px(ctx, x1, y0, 1, y1 - y0 + 1, outerCol);

  // 内框（四角留空做国风折角）
  const ix0 = x0 + 2;
  const iy0 = y0 + 2;
  const ix1 = x1 - 2;
  const iy1 = y1 - 2;
  px(ctx, ix0 + 2, iy0, ix1 - ix0 - 3, 1, innerCol);
  px(ctx, ix0 + 2, iy1, ix1 - ix0 - 3, 1, innerCol);
  px(ctx, ix0, iy0 + 2, 1, iy1 - iy0 - 3, innerCol);
  px(ctx, ix1, iy0 + 2, 1, iy1 - iy0 - 3, innerCol);

  // 四角小回纹点缀
  for (const [cx, cy] of [
    [x0 + 1, y0 + 1],
    [x1 - 2, y0 + 1],
    [x0 + 1, y1 - 2],
    [x1 - 2, y1 - 2],
  ]) {
    px(ctx, cx, cy, 2, 2, outerCol);
  }
}

// 5×8 高辨识度像素数字与字母（用于扑克角标 & 麻将/斗兽阶位）
const PIXEL_FONT_5X8: Record<string, readonly string[]> = {
  '1': ['.###.', '..##.', '.###.', '..##.', '..##.', '..##.', '..##.', '#####'],
  '2': ['.###.', '#...#', '....#', '..##.', '.#...', '#....', '#...#', '#####'],
  '3': ['.###.', '#...#', '....#', '..##.', '....#', '....#', '#...#', '.###.'],
  '4': ['...#.', '..##.', '.#.#.', '#..#.', '#####', '...#.', '...#.', '...#.'],
  '5': ['#####', '#....', '####.', '....#', '....#', '....#', '#...#', '.###.'],
  '6': ['.###.', '#....', '#....', '####.', '#...#', '#...#', '#...#', '.###.'],
  '7': ['#####', '#...#', '....#', '...#.', '..#..', '..#..', '..#..', '..#..'],
  '8': ['.###.', '#...#', '#...#', '.###.', '#...#', '#...#', '#...#', '.###.'],
  '9': ['.###.', '#...#', '#...#', '.####', '....#', '....#', '...#.', '.##..'],
  A: ['..#..', '.#.#.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  J: ['..###', '....#', '....#', '....#', '....#', '#...#', '#...#', '.###.'],
  Q: ['.###.', '#...#', '#...#', '#...#', '#...#', '#.#.#', '#..#.', '.##.#'],
  K: ['#...#', '#..#.', '#.#..', '##...', '#.#..', '#..#.', '#...#', '#...#'],
  O: ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  E: ['#####', '#....', '#....', '####.', '#....', '#....', '#....', '#####'],
  R: ['####.', '#...#', '#...#', '####.', '#.#..', '#..#.', '#...#', '#...#'],
  // 专版紧凑 '10'（7×8 宽，确保 20 张叠放时完全落在露出的 32% 左缘内！）
  '10': ['.#..##.', '##.#..#', '.#.#..#', '.#.#..#', '.#.#..#', '.#.#..#', '.#.#..#', '###.##.'],
  // 极简小号 4×6 数字（麻将左上角辅助角标）
  s1: ['.#..', '##..', '.#..', '.#..', '###.', '....'],
  s2: ['###.', '..#.', '###.', '#...', '###.', '....'],
  s3: ['###.', '..#.', '.##.', '..#.', '###.', '....'],
  s4: ['#.#.', '#.#.', '###.', '..#.', '..#.', '....'],
  s5: ['###.', '#...', '###.', '..#.', '###.', '....'],
  s6: ['###.', '#...', '###.', '#.#.', '###.', '....'],
  s7: ['###.', '..#.', '.#..', '.#..', '.#..', '....'],
  s8: ['###.', '#.#.', '###.', '#.#.', '###.', '....'],
  s9: ['###.', '#.#.', '###.', '..#.', '###.', '....'],
  '★': ['..#..', '..#..', '#####', '.###.', '.#.#.', '#...#'],
};

function drawPixelGlyph(
  ctx: CanvasRenderingContext2D,
  glyph: string,
  ox: number,
  oy: number,
  color: string,
  shadowColor?: string,
) {
  const rows = PIXEL_FONT_5X8[glyph];
  if (!rows) return;
  drawSprite(ctx, ox, oy, rows, { '#': color }, shadowColor);
}

// ============================================================================
// 1. 狮虎兽（4×4 斗兽暗棋）国风像素兽牌正面 & 乌木八卦牌背
// ============================================================================

// 8 款原创 16×14 国风像素神兽头像（象/狮/虎/豹/狼/狗/猫/鼠，彻底取代系统 Emoji！）
const JUNGLE_BEAST_SPRITES: Record<number, readonly string[]> = {
  // 8 象（银牙长鼻巨象）
  8: [
    '....########....',
    '..##HHHHHHHH##..',
    '.#H##HHHHHH##H#.',
    '#HH#W##HH##W#HH#',
    '#HH##E#HH#E##HH#',
    '#HH###HHHH###HH#',
    '.#H#W#HHHH#W#H#.',
    '..#W..####..W#..',
    '..#...#HH#...#..',
    '......#HH#......',
    '......#HH#..##..',
    '.......##H##H#..',
    '........#####...',
    '................',
  ],
  // 7 狮（金鬃雄狮）
  7: [
    '..GGGG....GGGG..',
    '.GWWWWGGGGWWWWG.',
    'GWWGGGGGGGGGGWWG',
    'GGGGGHHHHHHGGGGG',
    'GGGHW#HHHH#WHGGG',
    'GGGH#EHHHH#EHGGG',
    'GGGGHHHHHHHHGGGG',
    '.GGGHHWWWWWHGGG.',
    '.GGGGHHDDHHGGGG.',
    '..GGGGHHHHGGGG..',
    '...GGGGGGGGGG...',
    '....GGGGGGGG....',
    '......GGGG......',
    '................',
  ],
  // 6 虎（额王斑斓猛虎）
  6: [
    '.##..........##.',
    '#WW#..####..#WW#',
    '#HH##H####H##HH#',
    '###HH##HH##HH###',
    '.#HH##HHHH##HH#.',
    '.#HW#EHHHH#EWH#.',
    '.#HHHHHHHHHHHH#.',
    '..#HHWWWWWWWH#..',
    '..##HWWDDWWWH#..',
    '...#HWWWWWWWH#..',
    '....#HHHHHHH#...',
    '.....#######....',
    '................',
    '................',
  ],
  // 5 豹（星点猎豹）
  5: [
    '..##........##..',
    '.#GG#..##..#GG#.',
    '.#G##GGGGGG##G#.',
    '..#G#GG##GG#G#..',
    '.#GG#EGGGG#EGG#.',
    '.#GGGGG##GGGGG#.',
    '..#GGGGWWGGGG#..',
    '..#GGWWDDWWGG#..',
    '...#GGWWWWGG#...',
    '....#GGGGGG#....',
    '.....######.....',
    '................',
    '................',
    '................',
  ],
  // 4 狼（银鬓苍狼）
  4: [
    '.#............#.',
    '.##..........##.',
    '#GG#........#GG#',
    '#GGG########GGG#',
    '#GGGGGGGGGGGGGG#',
    '.#GGW#GGGG#WGG#.',
    '.#GG#EGGGG#EGG#.',
    '..#GGGGWWGGGG#..',
    '...#GGGWWGGG#...',
    '...#GGWWWWGG#...',
    '....#WWDDWW#....',
    '.....######.....',
    '................',
    '................',
  ],
  // 3 狗（忠义瑞犬）
  3: [
    '..###......###..',
    '.#HHH#....#HHH#.',
    '.#H###HHHH###H#.',
    '#HH#HHHHHHHH#HH#',
    '#HH#E#HHHH#E#HH#',
    '#H##HHHHHHHH##H#',
    '.#..HHWWWWWH..#.',
    '....HWWDDWWH....',
    '....HWWWWWW#....',
    '.....#DDDD#.....',
    '......####......',
    '................',
    '................',
    '................',
  ],
  // 2 猫（灵巧狸猫）
  2: [
    '.#............#.',
    '#H#..........#H#',
    '#HH#..####..#HH#',
    '#HHH##HHHH##HHH#',
    '#HH#E#HHHH#E#HH#',
    '#HHHHHHHHHHHHHH#',
    '.#HWWWWDDWWWWH#.',
    '.#HHWW####WWHH#.',
    '..#HHHHHHHHHH#..',
    '...#WWWWWWWW#...',
    '....########....',
    '................',
    '................',
    '................',
  ],
  // 1 鼠（机敏金睛灵鼠 · 专克巨象！）
  1: [
    '.####......####.',
    '#PPPP#....#PPPP#',
    '#PP###HHHH###PP#',
    '.##..HHHHHH..##.',
    '....HH#HH#HH....',
    '...HH#EHH#EHH...',
    '...HHHHHHHHHH...',
    '..##HHWWWWWH##..',
    '..#..WWPPWW..#..',
    '.....######.....',
    '................',
    '................',
    '................',
    '................',
  ],
};

const JUNGLE_BEAST_PALETTES: Record<number, Record<string, string>> = {
  8: { '#': '#334155', H: '#cbd5e1', W: '#ffffff', E: '#0f172a' },
  7: { G: '#d97706', H: '#fde047', W: '#fffbeb', D: '#7c2d12', E: '#0f172a', '#': '#451a03' },
  6: { '#': '#1e293b', H: '#f97316', W: '#fff7ed', D: '#dc2626', E: '#0f172a' },
  5: { '#': '#3f2e12', G: '#eab308', W: '#fef9c3', D: '#7f1d1d', E: '#0f172a' },
  4: { '#': '#1e293b', G: '#94a3b8', W: '#f1f5f9', D: '#334155', E: '#0f172a' },
  3: { '#': '#451a03', H: '#d97706', W: '#fef3c7', D: '#991b1b', E: '#0f172a' },
  2: { '#': '#334155', H: '#fbbf24', W: '#fffbeb', D: '#f43f5e', E: '#0f172a' },
  1: { '#': '#475569', H: '#e2e8f0', W: '#ffffff', P: '#fda4af', E: '#dc2626' },
};

/** 1. 狮虎兽（4×4 斗兽暗棋）3D 方牌正面像素浮雕纹理（红玛瑙 / 蓝青金 + 阶位角标 + 像素神兽） */
export function getJunglePieceTexture(side: 'red' | 'blue', _icon: string, name: string, rank: number): THREE.CanvasTexture | null {
  return getOrCreateTexture(
    `jg3:${side}:${rank}`,
    44 * S,
    44 * S,
    (ctx) => {
      const gw = 44;
      const gh = 44;
      const bgBase = side === 'red' ? '#991b1b' : '#1e3a8a';
      const bgLight = side === 'red' ? '#b91c1c' : '#2563eb';
      const bgDark = side === 'red' ? '#7f1d1d' : '#172554';

      px(ctx, 0, 0, gw, gh, bgDark);
      px(ctx, 2, 2, gw - 4, gh - 4, bgBase);
      // 砖纹像素微肌理
      for (let y = 4; y < gh - 4; y += 2) {
        for (let x = 4; x < gw - 4; x += 4) {
          px(ctx, x + (y % 4 === 0 ? 0 : 2), y, 1, 1, bgLight);
        }
      }

      drawPixelFretFrame(ctx, gw, gh, '#fde68a', '#f59e0b', 1);

      // 左上角战力阶位标（1★ 特标克象！）
      const rKey = String(rank);
      drawPixelGlyph(ctx, rKey, 4, 4, '#fef08a', '#0f172a');
      if (rank === 1) {
        drawPixelGlyph(ctx, '★', 10, 5, '#fde047', '#0f172a');
      }

      // 中心国风像素神兽（16×14 放大 1.5 倍? 16 宽太小不如直接在 44×44 上按 2× 逻辑格画 32×28！太清晰！）
      const sprite = JUNGLE_BEAST_SPRITES[rank];
      const pal = JUNGLE_BEAST_PALETTES[rank];
      if (sprite && pal) {
        // 以 2× 像素绘制居中：16*2 = 32? 太宽会盖住角标；改用 1.5? 不如在 22×14? 直接在 S/2 或用 ox=6, scale 2 在下移 y=8
        // 检查角标占 x=4..15, y=4..12；神兽若占 24×21（每精灵格 1.5？不要半像素！用 1×1 放在居中偏大太小了：16/44=36%）。
        // 如果我们用 2× 精灵块绘制 16×13 的精灵 => 32×26，放在 x=6, y=8，只有左上 3 行第 0..4 列靠近角标，而那些格全是 '.'！
        const sx0 = 6;
        const sy0 = 7;
        for (let r = 0; r < sprite.length; r++) {
          const row = sprite[r];
          for (let c = 0; c < row.length; c++) {
            const ch = row[c];
            if (ch !== '.' && ch !== ' ') {
              px(ctx, sx0 + c * 2, sy0 + r * 2 + 1, 2, 2, 'rgba(9, 13, 22, 0.55)');
            }
          }
        }
        for (let r = 0; r < sprite.length; r++) {
          const row = sprite[r];
          for (let c = 0; c < row.length; c++) {
            const col = pal[row[c]];
            if (col) {
              px(ctx, sx0 + c * 2, sy0 + r * 2, 2, 2, col);
            }
          }
        }
      }

      // 底部阴刻像素楷体大字
      stampPixelCalligraphy(ctx, name, 12, 30, 20, 12, 11, '#fffbeb', '#1e1b4b', '#fef08a');
    },
    true,
  );
}

/** 1B. 狮虎兽（4×4 斗兽暗棋）未翻开乌木鎏金八卦牌背纹理 */
export function getJungleMysteryBackTexture(): THREE.CanvasTexture | null {
  return getOrCreateTexture(
    'jg3:back',
    44 * S,
    44 * S,
    (ctx) => {
      const gw = 44;
      const gh = 44;
      px(ctx, 0, 0, gw, gh, '#090d16');
      px(ctx, 2, 2, gw - 4, gh - 4, '#111827');
      px(ctx, 6, 6, gw - 12, gh - 12, '#1e293b');

      drawPixelFretFrame(ctx, gw, gh, '#eab308', '#ca8a04', 1);

      // 八角八卦星盘框
      const cx = 22;
      const cy = 22;
      for (let a = 0; a < 32; a++) {
        const rad = (a / 32) * Math.PI * 2;
        const rx = Math.round(cx + Math.cos(rad) * 14);
        const ry = Math.round(cy + Math.sin(rad) * 14);
        px(ctx, rx, ry, 1, 1, '#facc15');
        if (a % 2 === 0) {
          const ix = Math.round(cx + Math.cos(rad) * 11);
          const iy = Math.round(cy + Math.sin(rad) * 11);
          px(ctx, ix, iy, 1, 1, '#a16207');
        }
      }

      // 中心鎏金「兽」字方印
      stampPixelCalligraphy(ctx, '兽', 13, 13, 18, 18, 16, '#fde68a', '#451a03', '#fef9c3');
    },
    true,
  );
}

/** 2B. 中国象棋「將」字立体悬浮光印纹理 */
export function getXiangqiCheckSealTexture(): THREE.CanvasTexture | null {
  return getOrCreateTexture('xq:check_seal', 192, 192, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    const g = ctx.createRadialGradient(cx, cy, 8, cx, cy, 90);
    g.addColorStop(0, 'rgba(239, 68, 68, 0.96)');
    g.addColorStop(0.65, 'rgba(185, 28, 28, 0.88)');
    g.addColorStop(1, 'rgba(127, 29, 29, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, 92, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(cx, cy, 70, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#fef08a';
    ctx.font = '900 84px "STKaiti", "KaiTi", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('將', cx, cy + 4);
  });
}

/** 2. 中国象棋 3D 檀木棋盘顶面纹理（高清楚河汉界 + 九宫斜线 + 兵炮星位） */
export function getXiangqiBoardTexture(): THREE.CanvasTexture | null {
  return getOrCreateTexture('xq:board', 1024, 1152, (ctx, w, h) => {
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, '#efd39d');
    bg.addColorStop(0.5, '#e2bc7b');
    bg.addColorStop(1, '#d2a35d');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = 'rgba(120, 72, 24, 0.08)';
    ctx.lineWidth = 3;
    for (let i = 0; i < 42; i++) {
      const y = (i / 42) * h;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(w * 0.35, y + Math.sin(i) * 14, w * 0.7, y - Math.cos(i) * 14, w, y);
      ctx.stroke();
    }

    const padX = w / 10;
    const padY = h / 11;
    const cellW = (w - padX * 2) / 8;
    const cellH = (h - padY * 2) / 9;

    ctx.strokeStyle = '#5c3317';
    ctx.lineWidth = 10;
    ctx.strokeRect(padX - 24, padY - 24, w - padX * 2 + 48, h - padY * 2 + 48);
    ctx.lineWidth = 4;
    ctx.strokeRect(padX - 10, padY - 10, w - padX * 2 + 20, h - padY * 2 + 20);

    ctx.strokeStyle = '#4a2511';
    ctx.lineWidth = 4.2;
    for (let r = 0; r < 10; r++) {
      const y = padY + r * cellH;
      ctx.beginPath();
      ctx.moveTo(padX, y);
      ctx.lineTo(w - padX, y);
      ctx.stroke();
    }

    ctx.beginPath();
    ctx.moveTo(padX, padY);
    ctx.lineTo(padX, h - padY);
    ctx.moveTo(w - padX, padY);
    ctx.lineTo(w - padX, h - padY);
    ctx.stroke();

    for (let c = 1; c <= 7; c++) {
      const x = padX + c * cellW;
      ctx.beginPath();
      ctx.moveTo(x, padY);
      ctx.lineTo(x, padY + 4 * cellH);
      ctx.moveTo(x, padY + 5 * cellH);
      ctx.lineTo(x, h - padY);
      ctx.stroke();
    }

    const drawCross = (r0: number) => {
      const x0 = padX + 3 * cellW;
      const x1 = padX + 5 * cellW;
      const y0 = padY + r0 * cellH;
      const y1 = padY + (r0 + 2) * cellH;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.moveTo(x1, y0);
      ctx.lineTo(x0, y1);
      ctx.stroke();
    };
    drawCross(0);
    drawCross(7);

    ctx.fillStyle = '#5c2e14';
    ctx.font = '900 56px "STKaiti", "KaiTi", "PingFang SC", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const riverY = padY + 4.5 * cellH;
    ctx.fillText('楚  河', padX + 2 * cellW, riverY);
    ctx.fillText('汉  界', padX + 6 * cellW, riverY);
  });
}

/** 3. 中国象棋 3D 雕刻木棋子顶面纹理 */
export function getXiangqiPieceTexture(side: 'red' | 'black', label: string): THREE.CanvasTexture | null {
  return getOrCreateTexture(`xq:${side}:${label}`, 192, 192, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    const grad = ctx.createRadialGradient(cx - 18, cy - 22, 10, cx, cy, 92);
    grad.addColorStop(0, '#fffaf0');
    grad.addColorStop(0.7, '#eed5a7');
    grad.addColorStop(1, '#c89e5d');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, 94, 0, Math.PI * 2);
    ctx.fill();

    const ink = side === 'red' ? '#b91c1c' : '#111827';
    ctx.strokeStyle = ink;
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.arc(cx, cy, 78, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(cx, cy, 69, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = ink;
    ctx.font = '900 94px "STKaiti", "KaiTi", "PingFang SC", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, cx, cy + 5);
  });
}

/** 4. 五子棋 3D 榧木棋盘 15×15 顶面纹理 */
export function getGomokuBoardTexture(): THREE.CanvasTexture | null {
  return getOrCreateTexture('gm:board', 1024, 1024, (ctx, w, h) => {
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, '#ecc882');
    bg.addColorStop(0.5, '#dfb363');
    bg.addColorStop(1, '#c99748');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = 'rgba(110, 68, 22, 0.08)';
    ctx.lineWidth = 3;
    for (let i = 0; i < 36; i++) {
      const y = (i / 36) * h;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y + Math.sin(i * 0.7) * 10);
      ctx.stroke();
    }

    const pad = w / 16;
    const step = (w - pad * 2) / 14;
    ctx.strokeStyle = '#3b2410';
    ctx.lineWidth = 3.2;
    for (let i = 0; i < 15; i++) {
      const p = pad + i * step;
      ctx.beginPath();
      ctx.moveTo(pad, p);
      ctx.lineTo(w - pad, p);
      ctx.moveTo(p, pad);
      ctx.lineTo(p, h - pad);
      ctx.stroke();
    }

    ctx.fillStyle = '#2d1a0a';
    for (const [r, c] of [[3, 3], [3, 11], [7, 7], [11, 3], [11, 11]]) {
      ctx.beginPath();
      ctx.arc(pad + c * step, pad + r * step, 8, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

// ============================================================================
// 5. 斗地主：大明湖国风像素扑克（四花色切面像素 + 少侠/荷仙/冕王 + 银蛟金龙 + 超然青花背）
// ============================================================================

const SUIT_SMALL_SPRITES: Record<Exclude<PokerSuit, 'joker'>, readonly string[]> = {
  '♠': [
    '....#....',
    '...###...',
    '..##L##..',
    '.##LLL##.',
    '#########',
    '###D#D###',
    '.#..#..#.',
    '...###...',
    '..#####..',
  ],
  '♥': [
    '.##...##.',
    '#LL#.#LL#',
    '#L#####L#',
    '#########',
    '####D####',
    '.#######.',
    '..#####..',
    '...###...',
    '....#....',
  ],
  '♣': [
    '...###...',
    '..##L##..',
    '..#####..',
    '.#..#..#.',
    '###D#D###',
    '#########',
    '.#..#..#.',
    '...###...',
    '..#####..',
  ],
  '♦': [
    '....#....',
    '...#L#...',
    '..##L##..',
    '.##LLL##.',
    '#########',
    '.##DDD##.',
    '..##D##..',
    '...#D#...',
    '....#....',
  ],
};

const SUIT_LARGE_SPRITES: Record<Exclude<PokerSuit, 'joker'>, readonly string[]> = {
  '♠': [
    '.......#.......',
    '......###......',
    '.....##L##.....',
    '....##LLL##....',
    '...##LLLLL##...',
    '..####LLL####..',
    '.#############.',
    '###############',
    '######DDD######',
    '.#####.#.#####.',
    '..###..#..###..',
    '......###......',
    '.....#####.....',
    '....#######....',
  ],
  '♥': [
    '..###.....###..',
    '.#LLL#...#LLL#.',
    '#LLLLL#.#LLLLL#',
    '#LLLL#####LLLL#',
    '###############',
    '#######D#######',
    '.#############.',
    '..###########..',
    '...#########...',
    '....#######....',
    '.....#####.....',
    '......###......',
    '.......#.......',
    '...............',
  ],
  '♣': [
    '.....#####.....',
    '....##LLL##....',
    '....#######....',
    '.....#####.....',
    '.###...#...###.',
    '#LLL#######LLL#',
    '#######D#######',
    '###############',
    '.###...#...###.',
    '......###......',
    '.....#####.....',
    '....#######....',
    '...............',
    '...............',
  ],
  '♦': [
    '.......#.......',
    '......#L#......',
    '.....##L##.....',
    '....##LLL##....',
    '...##LLLLL##...',
    '..##LLLLLLL##..',
    '.#############.',
    '..##DDDDDDD##..',
    '...##DDDDD##...',
    '....##DDD##....',
    '.....##D##.....',
    '......#D#......',
    '.......#.......',
    '...............',
  ],
};

function getSuitPalette(suit: Exclude<PokerSuit, 'joker'>): Record<string, string> {
  if (suit === '♥') return { '#': '#dc2626', L: '#fca5a5', D: '#991b1b' };
  if (suit === '♦') return { '#': '#e11d48', L: '#fda4af', D: '#9f1239' };
  if (suit === '♣') return { '#': '#0f172a', L: '#475569', D: '#020617' };
  return { '#': '#111827', L: '#64748b', D: '#020617' };
}

// 国风宫廷人物半身像素立绘（15×22 精灵矩阵，以 2× 像素块绘于右侧宫廷框内！）
const COURT_J_SPRITE: readonly string[] = [
  '.....#####.....',
  '....#HHHHH#....',
  '...#RRRRRRR#...',
  '...#HHHHHHH#...',
  '...#SSSSSSS#...',
  '...#SE###ES#...',
  '...#SSSSSSS#...',
  '....#SSMSS#....',
  '.....#####.....',
  '...##CCGCC##...',
  '..#CCCCGCCCC#..',
  '.#CCGGCCCGGCC#.',
  '.#CCC#GGG#CCC#.',
  '.#CCC#####CCC#.',
  '..#GG#####GG#..',
  '..#CCCCCCCCC#..',
  '..#GGGGGGGGG#..',
  '...#CCCCCCC#...',
  '...#CCCCCCC#...',
  '....#######....',
  '...............',
  '...............',
];

const COURT_Q_SPRITE: readonly string[] = [
  '....##GGG##....',
  '..##HHHHHHH##..',
  '.#HH##HHH##HH#.',
  '.#H##SSSSS##H#.',
  '.#H#SE###ES#H#.',
  '..##SSSSSSS##..',
  '....#SSMSS#....',
  '.....#####.....',
  '...##PPWPP##...',
  '..#PPPWWWPPP#..',
  '.#PPGGWWWGGPP#.',
  '.#PP#PWWWP#PP#.',
  '.#PP#PPWPP#PP#.',
  '..#PP#PPP#PP#..',
  '..#GG#PPP#GG#..',
  '..#PPPPPPPPP#..',
  '...#GGGGGGG#...',
  '...#PPPPPPP#...',
  '....#######....',
  '...............',
  '...............',
  '...............',
];

const COURT_K_SPRITE: readonly string[] = [
  '.GGGGGGGGGGGGG.',
  '.G.G.G.G.G.G.G.',
  '..###########..',
  '...#HHHHHHH#...',
  '...#SSSSSSS#...',
  '...#SE###ES#...',
  '...#SSSSSSS#...',
  '....#SSMSS#....',
  '....#MMMMM#....',
  '..###RRRRR###..',
  '.#RRGGGGGGGRR#.',
  '.#RG#RRRRR#GR#.',
  '.#RR#RGWGR#RR#.',
  '.#RR#RRGRR#RR#.',
  '..#GGGGGGGGG#..',
  '..#RRRRRRRRR#..',
  '..#GGGGGGGGG#..',
  '...#RRRRRRR#...',
  '...#RRRRRRR#...',
  '....#######....',
  '...............',
  '...............',
];

// 大小王全幅国风神兽像素画（17×24 矩阵，以 2× 绘制于 x=15..49, y=10..58）
const JOKER_DRAGON_SPRITE: readonly string[] = [
  '....GG.......GG..',
  '...G##G.....G##G.',
  '....####...####..',
  '...#LLLL#######..',
  '..#LL#EE#LLLLLL#.',
  '..#LLLLLLLLWWWW#.',
  '...#LLLDDDD###...',
  '....###GGG#......',
  '.....#LLLLL#..GG.',
  '..GG.#LLGGLL##WW#',
  '.#WW##LLGLLL#WW#.',
  '..###LLLLLLL###..',
  '....#LLGGGG#.....',
  '...#LLLGGGLL#....',
  '..#LLGGGGGGLL#...',
  '..#LLL####LLL#...',
  '...#LL#..#LL#....',
  '....###..####....',
  '..WWWW....WWWW...',
  '.WWWWWW..WWWWWW..',
  'WWWWWWWWWWWWWWWW.',
  '.BBBBBBBBBBBBBB..',
  '..BBBBBBBBBBBB...',
  '.................',
];

/** 5. 斗地主国风像素 3D 扑克牌正面纹理（左缘 31% 超清角标 + 花色切面 + 少侠/荷仙/冕王 + 银蛟金龙） */
export function getPokerCardTexture(card: DdzCard): THREE.CanvasTexture | null {
  return getOrCreateTexture(
    `ddz3:${card.suit}:${card.rank}`,
    52 * S,
    74 * S,
    (ctx) => {
      const gw = 52;
      const gh = 74;

      if (card.suit === 'joker') {
        const isBig = card.rank === 17;
        px(ctx, 0, 0, gw, gh, isBig ? '#fff7ed' : '#f0f9ff');
        for (let y = 3; y < gh - 3; y += 3) {
          for (let x = 3; x < gw - 3; x += 3) {
            px(ctx, x, y, 1, 1, isBig ? '#ffedd5' : '#e0f2fe');
          }
        }
        drawPixelFretFrame(ctx, gw, gh, isBig ? '#d97706' : '#0284c7', isBig ? '#dc2626' : '#38bdf8', 1);

        // 左侧 31% 竖排超清 J O K 标识
        const ink = isBig ? '#dc2626' : '#0369a1';
        drawPixelGlyph(ctx, 'J', 4, 5, ink, '#cbd5e1');
        drawPixelGlyph(ctx, 'O', 4, 15, ink, '#cbd5e1');
        drawPixelGlyph(ctx, 'K', 4, 25, ink, '#cbd5e1');
        stampPixelCalligraphy(ctx, isBig ? '大' : '小', 2, 37, 11, 11, 10, ink, '#cbd5e1');
        stampPixelCalligraphy(ctx, '王', 2, 49, 11, 11, 10, ink, '#cbd5e1');

        // 右侧主画框：沧浪银蛟 / 超然金龙
        px(ctx, 14, 7, 34, 60, isBig ? '#450a0a' : '#0c4a6e');
        px(ctx, 14, 7, 34, 1, isBig ? '#facc15' : '#7dd3fc');
        px(ctx, 14, 66, 34, 1, isBig ? '#facc15' : '#7dd3fc');
        px(ctx, 14, 7, 1, 60, isBig ? '#facc15' : '#7dd3fc');
        px(ctx, 47, 7, 1, 60, isBig ? '#facc15' : '#7dd3fc');

        const pal: Record<string, string> = isBig
          ? { '#': '#991b1b', L: '#ef4444', G: '#facc15', D: '#7f1d1d', E: '#fef08a', W: '#fde68a', B: '#d97706' }
          : { '#': '#1e3a8a', L: '#38bdf8', G: '#e2e8f0', D: '#0c4a6e', E: '#fde047', W: '#ffffff', B: '#0284c7' };

        for (let r = 0; r < JOKER_DRAGON_SPRITE.length; r++) {
          const row = JOKER_DRAGON_SPRITE[r];
          for (let c = 0; c < row.length; c++) {
            const col = pal[row[c]];
            if (col) px(ctx, 14 + c * 2, 12 + r * 2, 2, 2, col);
          }
        }
        return;
      }

      // 普通牌：温润宣纸像素微肌理
      px(ctx, 0, 0, gw, gh, '#fdfbf7');
      for (let y = 3; y < gh - 3; y += 3) {
        for (let x = 3; x < gw - 3; x += 3) {
          px(ctx, x, y, 1, 1, '#f4efe4');
        }
      }

      const frameOuter = card.isRed ? '#d97706' : '#334155';
      const frameInner = card.isRed ? '#fca5a5' : '#94a3b8';
      drawPixelFretFrame(ctx, gw, gh, frameOuter, frameInner, 1);

      const suit = card.suit;
      const pal = getSuitPalette(suit);
      const ink = card.isRed ? '#dc2626' : '#0f172a';
      const shadow = card.isRed ? '#fecaca' : '#cbd5e1';

      // 左上角超清速识角标（严格落在 x=3..11 < 31% 净空区，20 张叠牌时 100% 露全！）
      drawPixelGlyph(ctx, card.label, card.label === '10' ? 3 : 4, 4, ink, shadow);
      drawSprite(ctx, 3, 14, SUIT_SMALL_SPRITES[suit], pal);

      // J / Q / K：国风少侠 / 荷仙 / 冕王像素宫廷框
      if (card.rank >= 11 && card.rank <= 13) {
        const frameBg = card.isRed ? '#7f1d1d' : '#0f172a';
        const frameGold = '#eab308';
        px(ctx, 15, 8, 32, 58, frameBg);
        px(ctx, 15, 8, 32, 1, frameGold);
        px(ctx, 15, 65, 32, 1, frameGold);
        px(ctx, 15, 8, 1, 58, frameGold);
        px(ctx, 46, 8, 1, 58, frameGold);
        px(ctx, 17, 10, 28, 54, card.isRed ? '#991b1b' : '#1e293b');

        const sprite = card.rank === 11 ? COURT_J_SPRITE : card.rank === 12 ? COURT_Q_SPRITE : COURT_K_SPRITE;
        const courtPal: Record<string, string> = {
          '#': '#0f172a',
          H: '#1e293b',
          S: '#fde68a',
          E: '#0f172a',
          M: '#e11d48',
          G: '#facc15',
          W: '#ffffff',
          R: card.isRed ? '#ef4444' : '#38bdf8',
          C: card.isRed ? '#f97316' : '#2dd4bf',
          P: card.isRed ? '#f472b6' : '#60a5fa',
        };
        for (let r = 0; r < sprite.length; r++) {
          const row = sprite[r];
          for (let c = 0; c < row.length; c++) {
            const col = courtPal[row[c]];
            if (col) px(ctx, 16 + c * 2, 14 + r * 2, 2, 2, col);
          }
        }
        // 宫廷画框左上角配一枚清晰花色徽章
        drawSprite(ctx, 36, 12, SUIT_SMALL_SPRITES[suit], pal);
        return;
      }

      // A / 2：八角云纹阵盘衬托巨型切面花色
      if (card.rank === 14 || card.rank === 15) {
        const cx = 31;
        const cy = 39;
        for (let a = 0; a < 24; a++) {
          const rad = (a / 24) * Math.PI * 2;
          px(ctx, Math.round(cx + Math.cos(rad) * 14), Math.round(cy + Math.sin(rad) * 14), 1, 1, '#eab308');
        }
        drawSprite(ctx, 23, 32, SUIT_LARGE_SPRITES[suit], pal, shadow);
        // 2 在下方再加一个角花点缀，和 A 区分更醒目
        if (card.rank === 15) {
          drawSprite(ctx, 37, 56, SUIT_SMALL_SPRITES[suit], pal);
        }
        return;
      }

      // 3..10 数字牌：右主区域精确对称像素花色阵列（绝不侵入左缘 31% 角标净空带）
      const pipMap: Record<number, ReadonlyArray<readonly [number, number]>> = {
        3: [[27, 13], [27, 32], [27, 51]],
        4: [[19, 15], [35, 15], [19, 49], [35, 49]],
        5: [[19, 14], [35, 14], [27, 32], [19, 50], [35, 50]],
        6: [[19, 13], [35, 13], [19, 32], [35, 32], [19, 51], [35, 51]],
        7: [[19, 13], [35, 13], [27, 22], [19, 32], [35, 32], [19, 51], [35, 51]],
        8: [[19, 11], [35, 11], [19, 25], [35, 25], [19, 39], [35, 39], [19, 53], [35, 53]],
        9: [[19, 11], [35, 11], [19, 25], [35, 25], [27, 32], [19, 39], [35, 39], [19, 53], [35, 53]],
        10: [[19, 11], [35, 11], [27, 18], [19, 25], [35, 25], [19, 39], [35, 39], [27, 46], [19, 53], [35, 53]],
      };
      const pts = pipMap[card.rank] ?? [];
      for (const [sx, sy] of pts) {
        drawSprite(ctx, sx, sy, SUIT_SMALL_SPRITES[suit], pal, shadow);
      }
    },
    true,
  );
}

/** 6. 扑克牌「超然青花」体素织锦牌背纹理 */
export function getPokerBackTexture(): THREE.CanvasTexture | null {
  return getOrCreateTexture(
    'ddz3:back',
    48 * S,
    68 * S,
    (ctx) => {
      const gw = 48;
      const gh = 68;
      px(ctx, 0, 0, gw, gh, '#f8fafc');
      px(ctx, 2, 2, gw - 4, gh - 4, '#1e3a8a');
      px(ctx, 4, 4, gw - 8, gh - 8, '#1d4ed8');

      // 青花水波菱格暗纹
      for (let y = 6; y < gh - 6; y += 4) {
        for (let x = 6; x < gw - 6; x += 4) {
          px(ctx, x, y, 2, 1, '#3b82f6');
          px(ctx, x + 2, y + 2, 1, 2, '#60a5fa');
        }
      }

      drawPixelFretFrame(ctx, gw, gh, '#fde68a', '#93c5fd', 2);

      // 中心青花莲瓣菱形金章
      const cx = 24;
      const cy = 34;
      for (let dy = -11; dy <= 11; dy++) {
        const span = 11 - Math.abs(dy);
        px(ctx, cx - span, cy + dy, span * 2 + 1, 1, '#0f172a');
        if (Math.abs(dy) === 11 || span >= 1) {
          px(ctx, cx - span, cy + dy, 1, 1, '#fde047');
          px(ctx, cx + span, cy + dy, 1, 1, '#fde047');
        }
      }
      stampPixelCalligraphy(ctx, '明', 15, 22, 18, 13, 12, '#fde68a', '#020617', '#fef9c3');
      stampPixelCalligraphy(ctx, '湖', 15, 34, 18, 13, 12, '#fde68a', '#020617', '#fef9c3');
    },
    true,
  );
}

// ============================================================================
// 7. 大众国标麻将：国风像素微雕牌面（荷间翠鸟一条 + 竹节 + 玉璧花筒 + 碑拓汉字）
// ============================================================================

const TONG_LAYOUTS: Record<number, Array<[number, number]>> = {
  1: [[0.5, 0.5]],
  2: [
    [0.5, 0.3],
    [0.5, 0.7],
  ],
  3: [
    [0.28, 0.24],
    [0.5, 0.5],
    [0.72, 0.76],
  ],
  4: [
    [0.3, 0.3],
    [0.7, 0.3],
    [0.3, 0.7],
    [0.7, 0.7],
  ],
  5: [
    [0.3, 0.26],
    [0.7, 0.26],
    [0.5, 0.5],
    [0.3, 0.74],
    [0.7, 0.74],
  ],
  6: [
    [0.3, 0.22],
    [0.7, 0.22],
    [0.3, 0.5],
    [0.7, 0.5],
    [0.3, 0.78],
    [0.7, 0.78],
  ],
  7: [
    [0.24, 0.16],
    [0.5, 0.28],
    [0.76, 0.4],
    [0.3, 0.64],
    [0.7, 0.64],
    [0.3, 0.86],
    [0.7, 0.86],
  ],
  8: [
    [0.3, 0.16],
    [0.7, 0.16],
    [0.3, 0.39],
    [0.7, 0.39],
    [0.3, 0.62],
    [0.7, 0.62],
    [0.3, 0.85],
    [0.7, 0.85],
  ],
  9: [
    [0.24, 0.2],
    [0.5, 0.2],
    [0.76, 0.2],
    [0.24, 0.5],
    [0.5, 0.5],
    [0.76, 0.5],
    [0.24, 0.8],
    [0.5, 0.8],
    [0.76, 0.8],
  ],
};

const TONG_COLORS: Record<number, string[]> = {
  1: ['#15803d'],
  2: ['#15803d', '#dc2626'],
  3: ['#1d4ed8', '#dc2626', '#15803d'],
  4: ['#15803d', '#1d4ed8', '#1d4ed8', '#15803d'],
  5: ['#15803d', '#1d4ed8', '#dc2626', '#1d4ed8', '#15803d'],
  6: ['#15803d', '#15803d', '#dc2626', '#dc2626', '#dc2626', '#dc2626'],
  7: ['#15803d', '#15803d', '#15803d', '#dc2626', '#dc2626', '#dc2626', '#dc2626'],
  8: ['#1d4ed8', '#1d4ed8', '#1d4ed8', '#1d4ed8', '#1d4ed8', '#1d4ed8', '#1d4ed8', '#1d4ed8'],
  9: ['#15803d', '#15803d', '#15803d', '#dc2626', '#dc2626', '#dc2626', '#1d4ed8', '#1d4ed8', '#1d4ed8'],
};

const TIAO_LAYOUTS: Record<number, Array<[number, number]>> = {
  2: [
    [0.5, 0.3],
    [0.5, 0.7],
  ],
  3: [
    [0.5, 0.28],
    [0.32, 0.72],
    [0.68, 0.72],
  ],
  4: [
    [0.3, 0.3],
    [0.7, 0.3],
    [0.3, 0.7],
    [0.7, 0.7],
  ],
  5: [
    [0.28, 0.28],
    [0.72, 0.28],
    [0.5, 0.5],
    [0.28, 0.72],
    [0.72, 0.72],
  ],
  6: [
    [0.24, 0.3],
    [0.5, 0.3],
    [0.76, 0.3],
    [0.24, 0.7],
    [0.5, 0.7],
    [0.76, 0.7],
  ],
  7: [
    [0.5, 0.18],
    [0.24, 0.52],
    [0.5, 0.52],
    [0.76, 0.52],
    [0.24, 0.84],
    [0.5, 0.84],
    [0.76, 0.84],
  ],
  8: [
    [0.2, 0.3],
    [0.4, 0.3],
    [0.6, 0.3],
    [0.8, 0.3],
    [0.2, 0.7],
    [0.4, 0.7],
    [0.6, 0.7],
    [0.8, 0.7],
  ],
  9: [
    [0.24, 0.2],
    [0.5, 0.2],
    [0.76, 0.2],
    [0.24, 0.5],
    [0.5, 0.5],
    [0.76, 0.5],
    [0.24, 0.8],
    [0.5, 0.8],
    [0.76, 0.8],
  ],
};

// 一条：原创「大明湖荷间翠鸟」20×26 像素图（彻底取代 Emoji 🦚！）
const KINGFISHER_SPRITE: readonly string[] = [
  '.........GGGG.......',
  '........GCCCC#......',
  '.......GCCEW#RRR....',
  '......GCCCCCC#RRRR..',
  '......GCCCCC#.......',
  '.....GCCCCCRR#......',
  '....GCCCCCRRRR#.....',
  '...GCCCCBCRRRR#.....',
  '..GCCCCBBCRRRR#.....',
  '.#CCCCBBBCRRR#......',
  '#CCCCCBBCCRR#...PP..',
  '..#CCCCCCB#....PPPP.',
  '...##CCCC#.....PPPP.',
  '.....#CC#.......GG..',
  '......##........G...',
  '..GGGGGGGGGGGGGGG...',
  '.GDGGGGGGGGGGGGGGD..',
  '......##........G...',
  '.....G..G.......G...',
  '....G...G.......G...',
  '...G....G...........',
  '..G.................',
];

const KINGFISHER_PAL: Record<string, string> = {
  '#': '#0f172a',
  C: '#0891b2',
  B: '#0e7490',
  G: '#15803d',
  D: '#064e3b',
  R: '#dc2626',
  E: '#ffffff',
  P: '#f472b6',
};

function drawPixelTong(ctx: CanvasRenderingContext2D, cx: number, cy: number, rad: number, color: string) {
  const light = color === '#dc2626' ? '#fca5a5' : color === '#1d4ed8' ? '#93c5fd' : '#86efac';
  const dark = color === '#dc2626' ? '#991b1b' : color === '#1d4ed8' ? '#1e3a8a' : '#065f46';

  for (let dy = -rad; dy <= rad; dy++) {
    for (let dx = -rad; dx <= rad; dx++) {
      const d = Math.hypot(dx, dy);
      if (d <= rad + 0.35) {
        if (d > rad - 1.2) {
          px(ctx, cx + dx, cy + dy, 1, 1, dark);
        } else if (d > rad * 0.56) {
          px(ctx, cx + dx, cy + dy, 1, 1, color);
        } else if (d > rad * 0.25) {
          px(ctx, cx + dx, cy + dy, 1, 1, '#fffdf6');
        } else {
          px(ctx, cx + dx, cy + dy, 1, 1, color);
        }
      }
    }
  }
  // 顶左高光点
  px(ctx, cx - Math.max(1, Math.floor(rad * 0.45)), cy - Math.max(1, Math.floor(rad * 0.55)), 2, 1, light);
  px(ctx, cx, cy, 1, 1, '#fffdf6');
}

function drawPixelBamboo(ctx: CanvasRenderingContext2D, cx: number, cy: number, bw: number, bh: number, isRed: boolean) {
  const x0 = Math.round(cx - bw / 2);
  const y0 = Math.round(cy - bh / 2);
  const body = isRed ? '#dc2626' : '#15803d';
  const hi = isRed ? '#fca5a5' : '#4ade80';
  const dark = isRed ? '#7f1d1d' : '#064e3b';

  // 阴影底
  px(ctx, x0 + 1, y0 + 1, bw, bh, 'rgba(15, 23, 42, 0.16)');
  // 主竹竿
  px(ctx, x0, y0, bw, bh, body);
  // 左侧高光棱
  px(ctx, x0, y0 + 1, 1, bh - 2, hi);
  // 右侧暗棱
  px(ctx, x0 + bw - 1, y0 + 1, 1, bh - 2, dark);
  // 上下与中部竹节凸起
  for (const ky of [y0, y0 + Math.floor(bh * 0.48), y0 + bh - 1]) {
    px(ctx, x0 - 1, ky, bw + 2, 1, dark);
  }
}

/** 7. 大众国标麻将 3D 象牙像素微雕牌面纹理（48×66 网格 × 6） */
export function getMahjongTileTexture(tile: number): THREE.CanvasTexture | null {
  return getOrCreateTexture(
    `mj4:${tile}`,
    48 * S,
    66 * S,
    (ctx) => {
      const gw = 48;
      const gh = 66;
      const meta = MJ_TILE_META[tile];

      // 暖白羊脂玉像素底色 + 微噪肌理
      px(ctx, 0, 0, gw, gh, '#fbf6ea');
      for (let y = 2; y < gh - 2; y += 3) {
        for (let x = 2; x < gw - 2; x += 3) {
          px(ctx, x, y, 1, 1, '#f3ebda');
        }
      }
      // 浅浮雕内凹像素边框
      px(ctx, 1, 1, gw - 2, 1, '#d6c8ad');
      px(ctx, 1, gh - 2, gw - 2, 1, '#e7dcc5');
      px(ctx, 1, 1, 1, gh - 2, '#d6c8ad');
      px(ctx, gw - 2, 1, 1, gh - 2, '#e7dcc5');

      // 序数牌左上角极简速识小数标（助力手机竖屏一秒辨牌）
      if (meta.num > 0) {
        drawPixelGlyph(ctx, `s${meta.num}`, 3, 3, meta.color);
      }

      const ax = 6;
      const ay = 7;
      const aw = 36;
      const ah = 52;

      if (meta.suit === 'tong') {
        const n = meta.num;
        if (n === 1) {
          // 一筒：朱砂团花翠玉璧
          drawPixelTong(ctx, 24, 33, 16, '#15803d');
          drawPixelTong(ctx, 24, 33, 9, '#dc2626');
          drawPixelTong(ctx, 24, 33, 4, '#1d4ed8');
          for (let a = 0; a < 8; a++) {
            const rad = (a / 8) * Math.PI * 2;
            px(ctx, Math.round(24 + Math.cos(rad) * 12), Math.round(33 + Math.sin(rad) * 12), 2, 2, '#fef08a');
          }
          return;
        }
        const pts = TONG_LAYOUTS[n];
        const cols = TONG_COLORS[n];
        const rad = n <= 3 ? 7 : n <= 6 ? 6 : 5;
        pts.forEach(([ppx, ppy], i) => {
          drawPixelTong(ctx, Math.round(ax + ppx * aw), Math.round(ay + ppy * ah), rad, cols[i]);
        });
        return;
      }

      if (meta.suit === 'tiao') {
        const n = meta.num;
        if (n === 1) {
          // 一条：大明湖荷间翠鸟像素画（20×22 以 2× 居中绘制 => 40×44）
          for (let r = 0; r < KINGFISHER_SPRITE.length; r++) {
            const row = KINGFISHER_SPRITE[r];
            for (let c = 0; c < row.length; c++) {
              const col = KINGFISHER_PAL[row[c]];
              if (col) px(ctx, 4 + c * 2, 12 + r * 2, 2, 2, col);
            }
          }
          return;
        }
        const pts = TIAO_LAYOUTS[n];
        const cols5 = n === 5 ? [0, 0, 1, 0, 0] : n === 7 ? [1, 0, 0, 0, 0, 0, 0] : [];
        const bw = n >= 8 ? 5 : n >= 6 ? 6 : 7;
        const bh = n >= 8 ? 16 : n >= 6 ? 15 : n === 2 ? 18 : 15;
        pts.forEach(([ppx, ppy], i) => {
          const isRed = cols5[i] === 1 || (n === 9 && i % 3 === 1);
          drawPixelBamboo(ctx, Math.round(ax + ppx * aw), Math.round(ay + ppy * ah), bw, bh, isRed);
        });
        return;
      }

      if (meta.suit === 'wan') {
        stampPixelCalligraphy(ctx, meta.topText, 7, 6, 34, 26, 25, '#1e293b', '#cbd5e1', '#475569');
        stampPixelCalligraphy(ctx, '萬', 7, 34, 34, 26, 24, '#c81e1e', '#fecaca', '#ef4444');
        return;
      }

      if (meta.suit === 'dragon' && tile === 33) {
        // 白板：青花像素回纹双层框
        drawPixelFretFrame(ctx, gw, gh, '#2563eb', '#60a5fa', 6);
        px(ctx, 11, 11, gw - 22, 2, '#1d4ed8');
        px(ctx, 11, gh - 13, gw - 22, 2, '#1d4ed8');
        px(ctx, 11, 11, 2, gh - 22, '#1d4ed8');
        px(ctx, gw - 13, 11, 2, gh - 22, '#1d4ed8');
        return;
      }

      // 东南西北 & 中發：大号阴刻碑拓像素字模
      const hi = tile === 31 ? '#fca5a5' : tile === 32 ? '#4ade80' : '#475569';
      const sh = tile === 31 ? '#fecaca' : tile === 32 ? '#bbf7d0' : '#cbd5e1';
      stampPixelCalligraphy(ctx, meta.topText, 5, 11, 38, 44, 36, meta.color, sh, hi);
    },
    true,
  );
}

const BILLIARD_COLORS = ['#f8fafc', '#facc15', '#2563eb', '#ef4444', '#7c3aed', '#f97316', '#16a34a', '#9f1239', '#0b0f19'];

/** 8. 台球彩球贴图：实心 / 花色条纹 / 黑八 / 母球（球面等距展开，两面各一枚号码圆片） */
export function getBilliardBallTexture(id: number): THREE.CanvasTexture | null {
  const tex = getOrCreateTexture(`bl:${id}`, 1024, 512, (ctx, w, h) => {
    const colorIdx = id === 0 ? 0 : id === 8 ? 8 : id < 8 ? id : id - 8;
    const col = BILLIARD_COLORS[colorIdx];
    const isStripe = id > 8;
    ctx.fillStyle = isStripe || id === 0 ? '#f8fafc' : col;
    ctx.fillRect(0, 0, w, h);
    if (isStripe) {
      ctx.fillStyle = col;
      ctx.fillRect(0, h * 0.26, w, h * 0.48);
    }
    if (id === 0) {
      ctx.fillStyle = '#ef4444';
      for (const cx of [w * 0.25, w * 0.75]) {
        ctx.beginPath();
        ctx.arc(cx, h / 2, 20, 0, Math.PI * 2);
        ctx.fill();
      }
      return;
    }
    for (const cx of [w * 0.25, w * 0.75]) {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(cx, h / 2, 92, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#0f172a';
      ctx.font = '900 112px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(id), cx, h / 2 + 6);
    }
  });
  if (tex) tex.anisotropy = 8;
  return tex;
}

function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** 9. 3D 悬浮战报牌动态纹理（单局结束后创建，随舞台隐藏释放） */
export function createSettlementPlaqueTexture(
  s: TabletopSettlementSummary,
  accent: string,
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 640;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const bg = ctx.createLinearGradient(0, 0, 1024, 640);
  bg.addColorStop(0, 'rgba(6, 12, 28, 0.94)');
  bg.addColorStop(1, 'rgba(14, 28, 56, 0.94)');
  roundRectPath(ctx, 16, 16, 992, 608, 44);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.lineWidth = 8;
  ctx.strokeStyle = accent;
  ctx.shadowColor = accent;
  ctx.shadowBlur = 24;
  ctx.stroke();
  ctx.shadowBlur = 0;

  ctx.strokeStyle = 'rgba(148, 163, 184, 0.07)';
  ctx.lineWidth = 2;
  for (let y = 40; y < 610; y += 14) {
    ctx.beginPath();
    ctx.moveTo(34, y);
    ctx.lineTo(990, y);
    ctx.stroke();
  }

  ctx.save();
  ctx.translate(150, 150);
  ctx.rotate(-0.16);
  ctx.strokeStyle = accent;
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.lineWidth = 8;
  roundRectPath(ctx, -92, -92, 184, 184, 26);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = accent;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 84px "STKaiti","KaiTi","PingFang SC",serif';
  ctx.fillText(s.stamp.slice(0, 2), 0, 6, 160);
  ctx.restore();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#f8fafc';
  ctx.font = '900 62px "PingFang SC","Microsoft YaHei",sans-serif';
  ctx.fillText(s.title.replace(/^[^\p{L}\p{N}]+/u, ''), 280, 112, 570);
  ctx.fillStyle = '#94a3b8';
  ctx.font = '700 34px "PingFang SC","Microsoft YaHei",sans-serif';
  ctx.fillText(s.subtitle, 282, 170, 560);

  const up = s.scoreDelta >= 0;
  ctx.textAlign = 'right';
  ctx.fillStyle = up ? '#a3e635' : '#fb7185';
  ctx.font = '900 96px Arial, sans-serif';
  ctx.fillText(up ? `+${s.scoreDelta}` : `${s.scoreDelta}`, 980, 134);
  ctx.fillStyle = '#94a3b8';
  ctx.font = '700 28px "PingFang SC",sans-serif';
  ctx.fillText('雅弈分', 980, 176);

  ctx.textAlign = 'left';
  let bx = 54;
  ctx.font = '800 32px "PingFang SC","Apple Color Emoji",sans-serif';
  for (const b of s.badges.slice(0, 4)) {
    const w = Math.min(330, ctx.measureText(b).width + 44);
    if (bx + w > 980) break;
    roundRectPath(ctx, bx, 262, w, 58, 29);
    ctx.fillStyle = 'rgba(250, 204, 21, 0.16)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.7)';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = '#fde68a';
    ctx.fillText(b, bx + 22, 292, w - 30);
    bx += w + 16;
  }

  const stats = s.stats.slice(0, 4);
  const cw = 226;
  stats.forEach((st, i) => {
    const x = 54 + i * (cw + 12);
    roundRectPath(ctx, x, 360, cw, 170, 26);
    ctx.fillStyle = st.highlight ? 'rgba(34, 211, 238, 0.14)' : 'rgba(148, 163, 184, 0.10)';
    ctx.fill();
    ctx.strokeStyle = st.highlight ? accent : 'rgba(148,163,184,0.35)';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 28px "PingFang SC",sans-serif';
    ctx.fillText(st.label, x + cw / 2, 410, cw - 20);
    ctx.fillStyle = st.highlight ? '#67e8f9' : '#f1f5f9';
    ctx.font = '900 44px "PingFang SC",Arial,sans-serif';
    ctx.fillText(st.value, x + cw / 2, 478, cw - 20);
  });

  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(148, 163, 184, 0.8)';
  ctx.font = '700 28px "PingFang SC",sans-serif';
  ctx.fillText('本局已结束 · 即将返回选局水晶', 512, 584);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

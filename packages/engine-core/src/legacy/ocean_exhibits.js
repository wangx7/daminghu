// 参照 docs/实景参考/大明湖/B区/海底世界 05–09、12。
// 水光按 25cm 分层，近景生物和玻璃用 12.5cm，坐标沿用场馆旋转前的局部米制。
const sea = [0x082641, 0x083a58, 0x055271, 0x06678b, 0x0788a5, 0x18a9bd, 0x42cad1, 0x74e4e2, 0xbffff4];
const lagoon = [0x092f39, 0x11474a, 0x105d59, 0x157967, 0x299678, 0x49b992, 0x70dcb3, 0xa8efc7, 0xdffff0];

function water(x, y, z, colors = sea) {
  const wave = Math.sin(z * 0.43 + x * 0.6) + Math.sin(x * 0.77 - z * 0.32 + y * 0.3);
  const shaft = Math.cos(z * 0.72 + y * 0.24 + wave) + Math.sin(x * 0.44 + y * 0.45);
  const level = Math.floor((y - 4) * 0.28 + wave * 0.6 + shaft * 0.8);
  return colors[Math.max(0, Math.min(8, level))];
}

// 侧视鱼体沿 Z 轴排列，背深腹浅，眼、鳃带和分叉尾鳍分别着色。
function fish(v, x, y, z, dir, color, scale = 1) {
  const pattern = ['   dd   t', ' decccdt ', 'ccccccct ', ' bbbbb  t'];
  const palette = { d: 0x205071, e: 0x07182e, c: color, b: 0xb4e9df, t: color };
  const size = scale * v.unit;
  pattern.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) {
      const c = palette[row[i]];
      if (!c) continue;
      const u = z + (i - 4) * size * dir;
      const h = y + (1 - j) * size;
      v.mBox(x, h, u, x + size, h + size, u + size, c);
    }
  });
}

function reef(bg, v, x, y, z, height, color) {
  const rock = [0x163747, 0x23505b, 0x347074, 0x509086];
  for (let i = 0; i < height; i++) {
    const radius = 0.59 - 0.32 * i / height + 0.09 * Math.sin(i * 2 + z);
    bg.mCylinder(x, y + i / 4, z, radius, radius, 0.25, rock[Math.floor(i * 4 / height)], 8);
  }
  const top = y + height / 4;
  for (let i = -2; i <= 2; i++) {
    const end = [x + (i % 2) * 0.125, top + 0.75 - Math.abs(i) * 0.125, z + i * 0.25];
    v.mBeam([x, top - 0.125, z], end, 0, color);
    v.mBeam(end, [end[0], end[1] + 0.25, end[2]], 0, color);
    v.set(v.toIdx(end[0]), v.toIdx(end[1] + 0.25), v.toIdx(end[2]), 0xffdfae);
  }
}

function overhead(v, p) {
  // 鳐鱼的三角翼向两侧上卷，腹部带成对鳃裂。
  for (let i = -14; i <= 14; i++) {
    const span = Math.abs(i);
    const y = 39 + Math.floor((span / 8) ** 2);
    const front = -22 + Math.floor(span * 0.48);
    const back = -10 - Math.floor(span * 0.35);
    v.box(4 + i, y, front, 4 + i, y + (span < 5 ? 2 : 1), back, p.RAY_TOP);
    v.box(4 + i, y, front, 4 + i, y, back, (_x, _, z) =>
      span === 2 && z <= -16 && z % 2 === 0 ? 0x65889a : p.RAY_BELLY);
  }
  v.mBeam([0.5, 5, -1.25], [0.875, 5.25, 0.25], 0, p.RAY_TOP);
  for (const s of [-1, 1]) {
    v.mBeam([0.5 + s * 0.375, 5, -2.625], [0.5 + s * 0.25, 5, -3], 0, p.RAY_BELLY);
  }
  // 横穿隧道的鲨鱼，收窄尾柄、异形尾鳍与白尖背鳍。
  for (let i = 0; i <= 21; i++) {
    const r = i < 3 ? i + 1 : Math.max(1, 4 - Math.floor(i / 5));
    const z = -42 + Math.floor(i / 7);
    v.box(i - 8, 40 - r, z - r, i - 8, 40 + r, z + r, (_, y) =>
      y < 39 ? p.SHARK_BELLY : p.SHARK_BODY);
  }
  v.set(-5, 40, -38, 0x08192c);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 7; i++) {
      v.box(i, 38, -41 + s * (3 + i), 6, 38, -41 + s * (3 + i), p.SHARK_BODY);
      v.box(12 + Math.floor(i / 2), 40 + s * i, -39, 14 + Math.floor(i / 2), 40 + s * i, -39, p.SHARK_BODY);
    }
  }
  for (let i = 0; i <= 4; i++) v.box(i, 43 + i, -41, 5, 43 + i, -41, i === 4 ? p.SHARK_BELLY : p.SHARK_BODY);

  v.mCylinder(0, 4.5, -8.25, 0.5, 0.75, 0.25, 0xc8c68b);
  v.mCylinder(0, 4.75, -8.25, 0.75, 0.375, 0.375, p.TURTLE_SHELL);
  v.mBox(-0.125, 4.625, -7.625, 0.25, 5, -7.125, p.TURTLE_SKIN);
  for (const s of [-1, 1]) {
    v.mBeam([s * 0.5, 4.75, -8], [s * 1.125, 4.375, -7.625], 0.2, p.TURTLE_SKIN);
    v.mBeam([s * 0.375, 4.75, -8.625], [s * 0.75, 4.625, -9], 0.125, p.TURTLE_SKIN);
  }
}

export function buildTunnel(bg, art, glass, p, addCol) {
  bg.mBox(-3, 6, -10, 4, 7, 3, water);
  // 两侧深水墙、端面和礁床。后方留 2m 横向通路。
  for (const side of [-1, 1]) {
    const x = 0.5 + side * 4;
    bg.mBox(x - 0.5, 1, -10, x + 0.5, 7, 3, water);
    const edge = 0.5 + side * 1.5;
    bg.mBox(edge, 1, -10, x, 2, 3, 0x223d51);
    art.mBox(edge, 2, -10, edge + side * 0.5, 2.125, 3, 0x102739);
    art.mBox(edge, 1.75, -10, edge - side * 0.125, 1.875, 3, 0x41748d);
    addCol(Math.min(edge, x - 0.5), 1, -10, Math.max(edge, x + 0.5), 7, 3);
    for (const z of [-10, 2.875]) {
      glass.mBox(edge + side * 0.5, 2, z, x, 6, z + 0.125, 0x47bbda);
    }
    for (let i = 0; i < 7; i++) {
      const z = -9 + i * 1.8 + side * 0.25;
      reef(bg, art, 0.5 + side * (2.75 + 0.125 * (i % 2)), 2, z, 1 + ((i * 3 + side + 1) % 5),
        [p.CORAL_ORANGE, p.CORAL_PINK, p.CORAL_YELLOW, 0x63d4bb][(i + side + 1) % 4]);
      fish(art, 0.5 + side * 2.5, 3.5 + 0.5 * Math.sin(i * 2 + side), z, side, i % 3 ? 0x60cfdf : 0xffba32);
    }
  }
  // 椭圆截面逐列填满相邻采样间的高差，保证拱肋连续。
  const crown = i => Math.round(16 + 19 * Math.sqrt(1 - (i / 16) ** 2));
  for (const s of [-1, 1]) {
    for (let i = 0; i < 16; i++) {
      const x = s > 0 ? 4 + i : 3 - i;
      const bottom = crown(i + 1), top = crown(i);
      glass.box(x, bottom, -80, x, top, 23, 0x57d4e4);
      for (const z of [-80, -54, -28, -2, 23]) {
        art.box(x, bottom, z, x, top, z, p.TANK_FRAME);
        for (let y = bottom; y <= top; y++) glass.del(x, y, z);
      }
    }
  }
  // 亮蓝地坪嵌入海星图案，保持步行面与门厅齐平。
  art.mBox(-1, 0.875, -11, 2, 1, 4, (x, _, z) =>
    x === -8 || x === 15 ? 0x84eaf8 : (Math.sin(z * 0.36 + x * 0.2) > 0.6 ? 0x25b5e5 : 0x159ed6));
  for (const z of [1, -3, -7, -10]) {
    const x = z === -3 || z === -10 ? 1 : 0;
    for (let i = 0; i < 5; i++) {
      const a = i * Math.PI * 0.4 + z;
      art.mBeam([x, 0.875, z], [x + 0.48 * Math.sin(a), 0.875, z + 0.48 * Math.cos(a)], 0, p.STARFISH_Y);
    }
    art.set(x * 8, 7, z * 8, p.CORAL_ORANGE);
  }
  overhead(art, p);
}

export function buildLotusHall(bg, art, glass, p, addCol) {
  bg.mBox(-15, 1, -14, -14.75, 7, -3, 0x191235);
  bg.mBox(-15, 1, -14, -5, 7, -13.75, 0x24133c);
  bg.mBox(-15, 6.75, -14, -4, 7, -3, 0x24133c);
  for (const z of [-13, -9, -5]) {
    bg.mBox(-14.75, 1, z, -14.5, 6.75, z + 0.25, 0x984cac);
  }
  const tanks = [[-11.5, -10, p.JELLY_PINK], [-7.5, -8, p.JELLY_CYAN], [-11.5, -5.5, p.JELLY_PINK]];
  const reflected = [0x371548, 0x772363, 0x572055, 0x371745, 0x27163a, 0x1c1336];
  bg.mBox(-15, 0.75, -13, -3, 1, -3, (ix, _, iz) => {
    const distance = Math.min(...tanks.map(([x, z]) => Math.hypot((ix + 0.5) / 4 - x, (iz + 0.5) / 4 - z)));
    return reflected[Math.min(5, Math.floor(distance * 2))];
  });
  for (const [x, z, tint] of tanks) {
    art.mCylinder(x, 1, z, 0.625, 0.25, 0.625, p.TANK_FRAME);
    art.mCylinder(x, 1.625, z, 0.375, 0.75, 0.625, p.LOTUS_DEEP);
    // 内外两层交错莲瓣，越接近花心越明亮。
    for (let i = 0; i < 16; i++) {
      const a = i * Math.PI / 8;
      const inner = i % 2;
      for (let j = 0; j < 8; j++) {
        const r = 0.375 + j * (inner ? 0.0625 : 0.125);
        const w = [0.125, 0.25, 0.375, 0.375, 0.375, 0.25, 0.125, 0][j];
        const point = t => [x + r * Math.cos(a) - t * Math.sin(a), 1.75 + (j + inner * 2) / 8, z + r * Math.sin(a) + t * Math.cos(a)];
        art.mBeam(point(-w), point(w), 0, inner ? 0xffd6fa : j < 4 ? 0xcb2476 : p.LOTUS_MID);
      }
    }
    glass.mCylinder(x, 3.25, z, 1, 1, 2.875, tint);
    art.mCylinder(x, 3.125, z, 1, 1, 0.125, tint);
    art.mCylinder(x, 6.125, z, 1, 1, 0.125, tint);
    art.mCylinder(x, 6.25, z, 1, 1, 0.5, 0x331d57);
    for (let i = 0; i < 5; i++) {
      const cx = x + Math.cos(i * 2.51) * 0.55;
      const cz = z + Math.sin(i * 2.51) * 0.55;
      const y = 4 + i * 0.375;
      art.mCylinder(cx, y, cz, 0.25, 0.125, 0.25, 0xffedff);
      for (const offset of [-0.125, 0, 0.125]) {
        art.mBeam([cx + offset, y, cz], [cx + offset, y - 0.375, cz + offset], 0, tint);
        art.mBeam([cx + offset, y - 0.375, cz + offset], [cx + offset * 2, y - (offset ? 0.5 : 0.625), cz], 0, tint);
      }
    }
    addCol(x - 1.25, 1, z - 1.25, x + 1.25, 6.75, z + 1.25);
  }
}

export function buildSideTanks(bg, art, glass, p, addCol) {
  for (const fresh of [false, true]) {
    const side = fresh ? 1 : -1;
    const front = fresh ? 14 : -13;
    const back = front + side * 2;
    bg.mBox(back, 1, -3, back - side * 0.75, 6, 3, (x, y, z) => water(x, y, z, fresh ? lagoon : sea));
    bg.mBox(front, 1, -3, back, 2, 3, p.CURB_DARK);
    bg.mBox(front, 5.75, -3, back, 6, 3, p.TANK_FRAME);
    glass.mBox(front, 2, -3, front + side * 0.125, 5.75, 3, fresh ? 0x79ebba : 0x5bcefc);
    addCol(Math.min(front, back), 1, -3, Math.max(front, back), 6, 3);
    for (const z of [-3, 2.75]) {
      bg.mBox(front, 2, z, back, 5.75, z + 0.25, p.TANK_FRAME);
    }
  }
  for (let i = 0; i < 5; i++) {
    reef(bg, art, -13.625, 2, -2.125 + i * 1.0625, [3, 5, 2, 1, 4][i],
      [p.CORAL_RED, p.CORAL_GREEN, p.CORAL_PURPLE, p.CORAL_ORANGE, p.CORAL_YELLOW][i]);
  }
  for (let i = 0; i < 7; i++) {
    fish(art, -13.375, 4.875 - (i % 2) * 0.875 + 0.25 * Math.cos(i), -2 + i * 0.65, 1,
      [0xff9837, 0x52bfe3, 0xffdc54][i % 3]);
  }
  for (let i = 0; i < 10; i++) {
    const z = -2.375 + i * 0.5;
    for (let j = 0; j < 3; j++) {
      const h = 2.75 + 0.75 * (1 + Math.sin(i * 1.7 + j));
      art.mBeam([14.875, 2, z], [14.75 + j / 8, h, z + (j - 1) / 4], 0, j === 1 ? 0x8ac868 : p.KELP_L);
    }
  }
  fish(art, 14.375, 4.5, -1.375, -1, 0xcae4da, 2);
  fish(art, 14.25, 3.25, 1.25, 1, 0x608398, 2);
  fish(art, 14.25, 4.75, 1.25, -1, 0xc78955, 2);
}

// 剧场从正面观看，逐行勾出游姿，按头发、身体和鳍的厚度向前挤出。
function relief(v, x, y, rows, inks, dir = 1) {
  rows.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) {
      const c = inks[row[i]];
      if (!c) continue;
      const u = v.toIdx(x) + dir * i;
      const h = v.toIdx(y) - j;
      const depth = row[i] === 'h' || row[i] === 'f' ? 2 : 3;
      const back = v.toIdx(-12.75);
      v.box(u, h, back, u, h, back + depth - 1, c);
    }
  });
}

export function buildTheatre(bg, art, glass, p, addCol) {
  bg.mBox(-5, 1, -14, 6, 7, -13, water);
  bg.mBox(-5, 1, -13, 6, 1.75, -12, p.TANK_FRAME);
  bg.mBox(-5, 5.75, -13, 6, 6, -12, p.PAINT_GOLD);
  for (const x of [-5, 5.75]) bg.mBox(x, 1.75, -13, x + 0.25, 5.75, -12, p.PAINT_GOLD);
  glass.mBox(-4.75, 1.75, -12.25, 5.75, 5.75, -12.125, 0x79dff5);
  addCol(-5, 1, -14, 6, 7, -12);

  const swimmer = [
    '       hhhh    hh',
    '      hhhhhhhhhh',
    '      sshhhhh       ff',
    '      seshtthh      fff',
    '      ssshhtt        fft',
    '     ss sssttt       ftt',
    '  ssss   ssssttt    tf',
    'ss      ss   tttttttt',
    '      ss      fffff  tff',
    '     s                fff',
    '                        ff',
  ];
  const swim = (x, y, dir, tail, fin) => relief(art, x, y, swimmer,
    { h: 0x432839, s: p.SKIN, e: p.HAIR, t: tail, f: fin }, dir);
  swim(-4.25, 5, 1, p.MERMAID_RED, p.CORAL_PINK);
  swim(-1, 3.625, 1, p.MERMAID_PINK, p.LOTUS_LIGHT);
  swim(5, 5.125, -1, p.MERMAID_GOLD, p.GOLD_LEAF_L);
  for (const x of [-4.5, -1.25, 1.125, 5.25]) {
    for (let i = 0; i < 9; i++) {
      art.set(art.toIdx(x) + Math.round(1.5 * Math.sin(i * 2 + x)), 15 + i * 3, -104, p.BUBBLE);
    }
  }

  // 相邻巨幕上的蓝鲸、腹褶和喷水柱。
  relief(bg, 6.25, 5.5, [
    '    ww ww',
    '      w               bbb',
    '      w              bbb',
    '   bbbbbbb          bb',
    ' bbbbbbbbbbbbb     bb',
    'bbebbbbbbbbbbbbbbbbbbbb',
    'bbbbbbbbbbbbbb      bbbb',
    ' wwwwwbbbbww           bb',
    '   wwwwbbbb',
    '         bbb',
  ], { b: p.WATER_BRIGHT, w: p.BUBBLE, e: p.TANK_FRAME });
}

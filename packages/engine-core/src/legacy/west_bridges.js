// 西岸三桥（湖西桥 / 烟波桥 / 柳岸桥）高精度建筑体素/条石拱桥生成器
// 严格对照 A/B 区实景档案（A区 03~07、B区 03~10）：
//   1) 湖西桥：平缓单孔低拱（桥面近直）、青灰条石栏板＋望柱、中段实心栏板蓝漆题「湖西桥」
//   2) 烟波桥：中型单孔拱（三桥中拱最明显）、条石桥台、真镂空长方栏板＋金属扶手、石阶黄色防滑条
//   3) 柳岸桥：体量小巧单孔圆拱（半圆拱券＋倒影成月）、暖灰条石、低矮栏板底部镂空
import * as THREE from 'three';
import { bridgeDeckHeight } from './map_data.js';

const WEST_ARCH_SPECS = {
  湖西桥: {
    archStart: 0.22,
    archEnd: 0.78,
    archSpringY: 0.62,
    archRise: 1.92,
    archPow: 0.76,
    ringThick: 0.34,
    railHeight: 0.92,
    postHeight: 1.12,
    postSpacing: 2.0,
    railingStyle: 'huxi',
    colors: {
      abutmentA: 0xa4afb5,
      abutmentB: 0x95a1a8,
      spandrelA: 0xb0bbc1,
      spandrelB: 0xa1adb3,
      ringA: 0xc8d1d6,
      ringB: 0xbac4ca,
      vault: 0x4f585e,
      cornice: 0xc2cbd0,
      rail: 0xb7c2c8,
      post: 0xc7d0d5,
      cap: 0xd4dce0,
      metal: 0x5c666d,
    },
    plaque: {
      yOffset: 0.46,
      width: 2.1,
      height: 0.62,
      bgColor: '#c3cdd3',
      borderColor: '#7c8a93',
      textColor: '#1f6fa8',
    },
  },
  烟波桥: {
    archStart: 0.20,
    archEnd: 0.80,
    archSpringY: 0.62,
    archRise: 3.02,
    archPow: 0.68,
    ringThick: 0.36,
    railHeight: 0.96,
    postHeight: 1.18,
    postSpacing: 1.9,
    railingStyle: 'yanbo',
    colors: {
      abutmentA: 0xc9c6bc,
      abutmentB: 0xb8b4a8,
      spandrelA: 0xd2d0c8,
      spandrelB: 0xc2c0b6,
      ringA: 0xe3e7ea,
      ringB: 0xd4d9dd,
      vault: 0x535a60,
      cornice: 0xdbe0e3,
      rail: 0xd8dfe3,
      post: 0xe6ebee,
      cap: 0xf0f3f5,
      metal: 0x4b555c,
    },
    plaque: {
      yOffset: -0.22,
      width: 2.05,
      height: 0.54,
      bgColor: '#dce2e6',
      borderColor: '#8d98a0',
      textColor: '#1f6fa8',
    },
  },
  柳岸桥: {
    archStart: 0.26,
    archEnd: 0.74,
    archSpringY: 0.65,
    archRise: 2.55,
    archPow: 0.60,
    ringThick: 0.28,
    railHeight: 0.82,
    postHeight: 1.02,
    postSpacing: 1.75,
    railingStyle: 'liuan',
    colors: {
      abutmentA: 0xa69f90,
      abutmentB: 0x948d7e,
      spandrelA: 0xb5ae9e,
      spandrelB: 0xa49d8d,
      ringA: 0xc7c0b0,
      ringB: 0xb6af9f,
      vault: 0x4e4b43,
      cornice: 0xc1baa9,
      rail: 0xbab3a3,
      post: 0xcac3b3,
      cap: 0xd5cebf,
      metal: 0x55524b,
    },
    plaque: {
      yOffset: 0.44,
      width: 1.75,
      height: 0.50,
      bgColor: '#c6bfb0',
      borderColor: '#8a8374',
      textColor: '#2d241c',
    },
  },
};

export function isRefinedWestArchBridge(name) {
  return Object.prototype.hasOwnProperty.call(WEST_ARCH_SPECS, name);
}

export function getWestArchPlaqueConfig(name) {
  return WEST_ARCH_SPECS[name]?.plaque ?? null;
}

class MeshBuilder {
  constructor() {
    this.pos = [];
    this.nor = [];
    this.col = [];
    this.idx = [];
    this.tmpColor = new THREE.Color();
  }

  quad(p0, p1, p2, p3, hex) {
    const c = this.tmpColor.setHex(hex);
    const ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2];
    const vx = p2[0] - p0[0], vy = p2[1] - p0[1], vz = p2[2] - p0[2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    const base = this.pos.length / 3;
    this.pos.push(
      p0[0], p0[1], p0[2],
      p1[0], p1[1], p1[2],
      p2[0], p2[1], p2[2],
      p3[0], p3[1], p3[2],
    );
    for (let k = 0; k < 4; k++) {
      this.nor.push(nx, ny, nz);
      this.col.push(c.r, c.g, c.b);
    }
    this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  // 沿桥面纵坡拉伸的六面体棱柱（两端底/顶高程可不同，用于斜栏板、拱券圈、压顶石）
  slopedBox(x0, x1, y0Bot, y0Top, y1Bot, y1Top, z0, z1, hex, topHex = hex) {
    if (x1 <= x0 + 1e-4 || z1 <= z0 + 1e-4) return;
    if (y0Top <= y0Bot + 1e-4 && y1Top <= y1Bot + 1e-4) return;
    // +Z side
    this.quad([x0, y0Bot, z1], [x1, y1Bot, z1], [x1, y1Top, z1], [x0, y0Top, z1], hex);
    // -Z side
    this.quad([x1, y1Bot, z0], [x0, y0Bot, z0], [x0, y0Top, z0], [x1, y1Top, z0], hex);
    // +Y top
    this.quad([x0, y0Top, z1], [x1, y1Top, z1], [x1, y1Top, z0], [x0, y0Top, z0], topHex);
    // -Y bottom
    this.quad([x0, y0Bot, z0], [x1, y1Bot, z0], [x1, y1Bot, z1], [x0, y0Bot, z1], hex);
    // -X cap
    this.quad([x0, y0Bot, z0], [x0, y0Bot, z1], [x0, y0Top, z1], [x0, y0Top, z0], hex);
    // +X cap
    this.quad([x1, y1Bot, z1], [x1, y1Bot, z0], [x1, y1Top, z0], [x1, y1Top, z1], hex);
  }

  box(x0, y0, z0, x1, y1, z1, hex, topHex = hex) {
    this.slopedBox(x0, x1, y0, y1, y0, y1, z0, z1, hex, topHex);
  }

  toMesh(material, name) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    geo.setIndex(this.idx);
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, material);
    mesh.name = name;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }
}

export function buildRefinedWestArchBridge(b, len, halfW, solidMat, railOnly) {
  const spec = WEST_ARCH_SPECS[b.name];
  const mb = new MeshBuilder();
  const col = spec.colors;

  const zMin = -halfW;
  const zMax = halfW + 1;
  const deckAt = (x) => bridgeDeckHeight(b, Math.max(0, Math.min(1, x / len)));

  const archX0 = len * spec.archStart;
  const archX1 = len * spec.archEnd;
  const archSpan = archX1 - archX0;
  const archYAt = (x) => {
    const u = Math.max(0, Math.min(1, (x - archX0) / archSpan));
    const maxAllowed = deckAt(x) - spec.ringThick - 0.16;
    const raw = spec.archSpringY + Math.pow(Math.sin(u * Math.PI), spec.archPow) * spec.archRise;
    return Math.min(raw, maxAllowed);
  };

  // 1) 两端条石桥台（直入水下 y=-1.5，分水平砌层体现条石质感）
  const abutmentSegs = 4;
  for (const [ax0, ax1] of [[0, archX0], [archX1, len]]) {
    for (let s = 0; s < abutmentSegs; s++) {
      const sx0 = ax0 + ((ax1 - ax0) * s) / abutmentSegs;
      const sx1 = ax0 + ((ax1 - ax0) * (s + 1)) / abutmentSegs;
      const top0 = deckAt(sx0) - 0.14;
      const top1 = deckAt(sx1) - 0.14;
      // 分 4 层条石错色
      const baseY = -1.4;
      const courses = 4;
      for (let c = 0; c < courses; c++) {
        const f0 = c / courses;
        const f1 = (c + 1) / courses;
        const y0b = baseY + (top0 - baseY) * f0;
        const y0t = baseY + (top0 - baseY) * f1;
        const y1b = baseY + (top1 - baseY) * f0;
        const y1t = baseY + (top1 - baseY) * f1;
        const hex = ((s + c) & 1) ? col.abutmentA : col.abutmentB;
        mb.slopedBox(sx0, sx1, y0b, y0t, y1b, y1t, zMin, zMax, hex);
      }
    }
  }

  // 2) 中央单孔光滑石拱（拱券石圈 + 拱腹墙 + 拱洞内顶筒）
  const archSegs = 28;
  for (let s = 0; s < archSegs; s++) {
    const x0 = archX0 + (archSpan * s) / archSegs;
    const x1 = archX0 + (archSpan * (s + 1)) / archSegs;
    const a0 = archYAt(x0);
    const a1 = archYAt(x1);
    const d0 = deckAt(x0) - 0.14;
    const d1 = deckAt(x1) - 0.14;
    const rTop0 = Math.min(d0, a0 + spec.ringThick);
    const rTop1 = Math.min(d1, a1 + spec.ringThick);

    // 拱洞内部实心承重拱筒（从 archY 到 deck 下，形成完整饱满拱底与阴影）
    mb.slopedBox(x0, x1, a0, d0, a1, d1, zMin + 0.04, zMax - 0.04, col.vault);

    // 两侧立面券肩腹墙（条石错缝色）
    if (d0 > rTop0 + 0.02 || d1 > rTop1 + 0.02) {
      const spHex = (s & 1) ? col.spandrelA : col.spandrelB;
      mb.slopedBox(x0, x1, rTop0, d0, rTop1, d1, zMax - 0.18, zMax + 0.01, spHex);
      mb.slopedBox(x0, x1, rTop0, d0, rTop1, d1, zMin - 0.01, zMin + 0.18, spHex);
    }

    // 两侧立面外凸 0.10m 的弧形条石拱券圈（勾勒清晰半月/平缓拱圈轮廓）
    const ringHex = (s & 1) ? col.ringA : col.ringB;
    mb.slopedBox(x0, x1, a0, rTop0, a1, rTop1, zMax - 0.02, zMax + 0.11, ringHex);
    mb.slopedBox(x0, x1, a0, rTop0, a1, rTop1, zMin - 0.11, zMin + 0.02, ringHex);
  }

  // 3) 贯通全桥的桥面压顶石挑沿（Cornice）
  const corniceSegs = 24;
  for (let s = 0; s < corniceSegs; s++) {
    const x0 = (len * s) / corniceSegs;
    const x1 = (len * (s + 1)) / corniceSegs;
    const d0 = deckAt(x0);
    const d1 = deckAt(x1);
    mb.slopedBox(x0, x1, d0 - 0.16, d0 + 0.02, d1 - 0.16, d1 + 0.02, zMax - 0.05, zMax + 0.13, col.cornice);
    mb.slopedBox(x0, x1, d0 - 0.16, d0 + 0.02, d1 - 0.16, d1 + 0.02, zMin - 0.13, zMin + 0.05, col.cornice);
  }

  // 4) 纤细条石望柱 + 实景风格栏板（双侧对称，避开正中桥名区域）
  const halfBays = Math.max(2, Math.round((len * 0.5) / spec.postSpacing));
  const postXs = [];
  for (let k = 0; k <= halfBays * 2; k++) {
    postXs.push((len * k) / (halfBays * 2));
  }
  const railThick = 0.22;
  const postW = 0.26;
  const sideBands = [
    [zMax - railThick, zMax],
    [zMin, zMin + railThick],
  ];

  for (const [rz0, rz1] of sideBands) {
    const pZ0 = rz0 - 0.03;
    const pZ1 = rz1 + 0.03;

    // 望柱与柱头小宝珠
    for (let k = 0; k < postXs.length; k++) {
      const px = postXs[k];
      // 中段若为偶数跨（正中有一根柱子），跳过正中柱以让位给中段题字栏板（湖西桥/柳岸桥）
      const isExactMid = Math.abs(px - len * 0.5) < 0.05;
      if (isExactMid && (spec.railingStyle === 'huxi' || spec.railingStyle === 'liuan')) continue;

      const py = deckAt(px);
      const px0 = Math.max(0, px - postW * 0.5);
      const px1 = Math.min(len, px + postW * 0.5);
      mb.box(px0, py, pZ0, px1, py + spec.postHeight, pZ1, col.post, col.cap);
      // 精致望柱小柱头
      mb.box(px0 + 0.04, py + spec.postHeight, pZ0 + 0.04, px1 - 0.04, py + spec.postHeight + 0.12, pZ1 - 0.04, col.cap);
    }

    // 柱间栏板（含真实镂空窗洞）
    for (let k = 0; k < postXs.length - 1; k++) {
      let bx0 = postXs[k] + postW * 0.45;
      let bx1 = postXs[k + 1] - postW * 0.45;
      // 若一端跳过正中柱，延长与相邻半跨合并成完整中段题字栏板
      const leftSkipped = Math.abs(postXs[k] - len * 0.5) < 0.05 && (spec.railingStyle === 'huxi' || spec.railingStyle === 'liuan');
      const rightSkipped = Math.abs(postXs[k + 1] - len * 0.5) < 0.05 && (spec.railingStyle === 'huxi' || spec.railingStyle === 'liuan');
      if (leftSkipped) bx0 = postXs[k];
      if (rightSkipped) bx1 = postXs[k + 1];
      if (bx1 <= bx0 + 0.1) continue;

      const y0 = deckAt(bx0);
      const y1 = deckAt(bx1);
      const isCenterBay = leftSkipped || rightSkipped || Math.abs((bx0 + bx1) * 0.5 - len * 0.5) < spec.postSpacing * 0.6;

      if (spec.railingStyle === 'yanbo') {
        // 烟波桥：长方镂空栏板（上下横档 + 左右边框，中间真实穿透可见蓝天与树影）+ 顶部金属扶手
        mb.slopedBox(bx0, bx1, y0, y0 + 0.28, y1, y1 + 0.28, rz0, rz1, col.rail);
        mb.slopedBox(bx0, bx1, y0 + 0.68, y0 + spec.railHeight, y1 + 0.68, y1 + spec.railHeight, rz0, rz1, col.rail, col.cap);
        // 左右窄立框
        const stile = 0.22;
        if (bx1 - bx0 > stile * 2.4) {
          const yL1 = deckAt(bx0 + stile);
          const yR0 = deckAt(bx1 - stile);
          mb.slopedBox(bx0, bx0 + stile, y0 + 0.28, y0 + 0.68, yL1 + 0.28, yL1 + 0.68, rz0, rz1, col.rail);
          mb.slopedBox(bx1 - stile, bx1, yR0 + 0.28, yR0 + 0.68, y1 + 0.28, y1 + 0.68, rz0, rz1, col.rail);
        }
        // 顶部细金属扶手
        const midZ = (rz0 + rz1) * 0.5;
        mb.slopedBox(bx0 - 0.1, bx1 + 0.1, y0 + spec.railHeight + 0.06, y0 + spec.railHeight + 0.12, y1 + spec.railHeight + 0.06, y1 + spec.railHeight + 0.12, midZ - 0.035, midZ + 0.035, col.metal);
      } else if (spec.railingStyle === 'huxi') {
        // 湖西桥：中段实心青灰栏板供蓝漆题字，其余栏板保留上下横石与精致镂空孔
        if (isCenterBay) {
          mb.slopedBox(bx0, bx1, y0, y0 + spec.railHeight, y1, y1 + spec.railHeight, rz0, rz1, col.rail, col.cap);
        } else {
          mb.slopedBox(bx0, bx1, y0, y0 + 0.24, y1, y1 + 0.24, rz0, rz1, col.rail);
          mb.slopedBox(bx0, bx1, y0 + 0.58, y0 + spec.railHeight, y1 + 0.58, y1 + spec.railHeight, rz0, rz1, col.rail, col.cap);
          const stile = 0.30;
          if (bx1 - bx0 > stile * 2.2) {
            const yL1 = deckAt(bx0 + stile);
            const yR0 = deckAt(bx1 - stile);
            mb.slopedBox(bx0, bx0 + stile, y0 + 0.24, y0 + 0.58, yL1 + 0.24, yL1 + 0.58, rz0, rz1, col.rail);
            mb.slopedBox(bx1 - stile, bx1, yR0 + 0.24, yR0 + 0.58, y1 + 0.24, y1 + 0.58, rz0, rz1, col.rail);
          }
        }
      } else {
        // 柳岸桥：低矮暖灰条石栏板，中段实心题字，其余下缘小镂空
        if (isCenterBay) {
          mb.slopedBox(bx0, bx1, y0, y0 + spec.railHeight, y1, y1 + spec.railHeight, rz0, rz1, col.rail, col.cap);
        } else {
          mb.slopedBox(bx0, bx1, y0 + 0.30, y0 + spec.railHeight, y1 + 0.30, y1 + spec.railHeight, rz0, rz1, col.rail, col.cap);
          mb.slopedBox(bx0, bx1, y0, y0 + 0.08, y1, y1 + 0.08, rz0, rz1, col.rail);
          const stile = 0.26;
          if (bx1 - bx0 > stile * 2.2) {
            const yL1 = deckAt(bx0 + stile);
            const yR0 = deckAt(bx1 - stile);
            mb.slopedBox(bx0, bx0 + stile, y0 + 0.08, y0 + 0.30, yL1 + 0.08, yL1 + 0.30, rz0, rz1, col.rail);
            mb.slopedBox(bx1 - stile, bx1, yR0 + 0.08, yR0 + 0.30, y1 + 0.08, y1 + 0.30, rz0, rz1, col.rail);
          }
        }
      }
    }
  }

  // 5) 护栏碰撞盒（保持玩家/车辆不掉下桥侧，桥面畅通）
  for (let i = 0; i < len; i++) {
    const exactTop = bridgeDeckHeight(b, i / len);
    const nextTop = bridgeDeckHeight(b, (i + 1) / len);
    const y = Math.floor(Math.min(exactTop, nextTop) - 1);
    railOnly.set(i, y + 1, -halfW, 1).set(i, y + 1, halfW, 1);
  }

  return mb.toMesh(solidMat, `WestArchBridge_${b.name}`);
}

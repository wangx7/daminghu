// 取证照片见 docs/实景参考/大明湖/13处建筑补图/07–11。
// 以岸边站立面为局部 y=0。码头局部 +Z 指向游船，碰撞与渲染共用变换。
import * as THREE from 'three';
import { FineVox } from './fine_vox.js';
import { createLazySnowMesh, createSignboard } from './collider.js';

function fixture(name, x, z, yaw, collider, material, snowMeshes) {
  const group = new THREE.Group();
  group.name = name;
  group.position.set(x, 2, z);
  group.rotation.y = yaw;
  const vox = new FineVox(0.125);
  const box = (x0, y0, z0, x1, y1, z1, color, solid = false) => {
    vox.mBox(x0, y0, z0, x1, y1, z1, color);
    if (solid) collider.addOrientedBoxVolume(x0, y0 + 2, z0, x1, y1 + 2, z1, x, z, yaw);
  };
  const sign = (title, width, height, at, rot, bgColor, textColor, vertical = false) => {
    const plaque = createSignboard({ title, width, height, bgColor, textColor, vertical, seal: '' });
    plaque.position.set(...at);
    plaque.rotation.y = rot;
    group.add(plaque);
  };
  const finish = () => {
    group.add(vox.mesh(material, 0.012, null, name));
    const snow = createLazySnowMesh(() => vox.buildSnowVox(2.4).geometry(0.01, vox));
    group.add(snow);
    snowMeshes.push(snow);
    return group;
  };
  return { box, sign, finish };
}

export function buildDockEntrance(dock, yaw, collider, material, snowMeshes) {
  const { box, sign, finish } = fixture(dock.id, dock.x, dock.z, yaw, collider, material, snowMeshes);
  const steel = 0x34574e;
  if (dock.id === 'south_dock') {
    // 荷叶、粉紫重瓣莲花和轻型弧架，保留中间登船通道。
    for (const side of [-1, 1]) {
      const x = side * 2.5;
      box(x - 0.125, -0.5, -4.125, x + 0.125, 1.625, -3.875, steel, true);
      for (let i = 0; i <= 12; i++) {
        const r = Math.sqrt(1 - (i / 13) ** 2);
        box(x - r, i / 8, -4.25, x + r, (i + 1) / 8, -3.75, i < 6 ? 0x287c98 : 0x379e88);
      }
      for (let petal = -2; petal <= 2; petal++) {
        for (let j = 0; j < 9; j++) {
          const cx = x + petal * (0.06 + j * 0.042);
          const y = 1.25 + j * (0.14 - Math.abs(petal) * 0.025);
          const w = j < 6 ? 0.25 : 0.125;
          const depth = 4.5 + Math.abs(petal) * 0.125;
          box(cx - w, y, -depth, cx + w, y + 0.18, -4.125, j < 3 ? 0xa253a9 : j < 6 ? 0xe879c4 : 0xffc1eb);
        }
      }
    }
    for (let i = 0; i <= 60; i++) {
      const theta = i * Math.PI / 60;
      const x = Math.cos(theta) * 2.5, y = 1.5 + Math.sin(theta) * 2.5;
      box(x - 0.125, y - 0.125, -4.125, x + 0.125, y + 0.125, -3.875, steel);
    }
    sign('南门码头', 2.7, 0.72, [0, 3.92, -4.27], Math.PI, '#225449', '#ffdbe6');
  } else {
    // 超然楼码头的深绿双坡遮阳棚与金属候船栏。
    for (const side of [-1, 1]) {
      const x = side * 2.5;
      for (const z of [-5, -1, 3]) {
        box(x - 0.125, -0.5, z - 0.125, x + 0.125, 3, z + 0.125, steel, true);
      }
      for (const y of [0.5, 1]) box(x - 0.125, y, -5, x + 0.125, y + 0.125, 3, 0x998468, true);
      box(x - 0.25, 2.625, -5.5, x + 0.25, 3, 3.5, 0x175847);
    }
    for (let i = -22; i <= 22; i++) {
      const y = 3.75 - Math.floor(Math.abs(i) / 3) / 8;
      box(i / 8, y, -5.5, (i + 1) / 8, y + 0.25, 3.5, 0x21674f);
    }
    box(-2.5, 2.875, -5.25, 2.5, 3.125, -5, steel);
  }
  return finish();
}

export function buildTeaSpots(group, collider, material, snowMeshes) {
  // 茶社门址暂沿用原点位，大碗茶伞座避开道路放在南侧草地，均待现场核位。
  const tea = fixture('荷香茶社', -196, 260, -Math.PI / 2, collider, material, snowMeshes);
  const red = 0x932f23;
  for (const x of [-4.5, -1.5, 1.5, 4.5]) {
    for (const z of [-3, 3]) {
      tea.box(x - 0.25, 0, z - 0.25, x + 0.25, 0.5, z + 0.25, 0xbbb7a7);
      tea.box(x - 0.125, 0, z - 0.125, x + 0.125, 3.5, z + 0.125, red, true);
    }
  }
  tea.box(-4.5, 0, -3, 4.5, 3.25, -2.75, 0xede5d1, true);
  tea.box(-4.5, 0, -1.75, 4.5, 1, -1, 0x7a4429, true);
  for (const z of [-3, 3]) {
    tea.box(-4.75, 3, z - 0.125, 4.75, 3.5, z + 0.125, 0x236255);
    for (let i = -9; i <= 9; i++) tea.box(i / 2, 3.25, z - 0.375, i / 2 + 0.25, 3.625, z + 0.375, red);
  }
  for (let i = 0; i < 12; i++) {
    const w = 5.25 - i * 0.125, d = 3.875 - i * 0.3125;
    tea.box(-w, 3.5 + i / 8, -d, w, 3.75 + i / 8, d, 0x687077);
  }
  tea.box(-4.25, 5, -0.125, 4.25, 5.25, 0.125, 0x4a555c);
  tea.sign('荷香茶社', 2.6, 0.75, [0, 3, 3.48], 0, '#146359', '#e4e1c2');
  tea.box(1, 0, 2, 2, 0.5, 2.5, 0x866444, true);
  group.add(tea.finish());

  const outdoor = fixture('泉水大碗茶', 24, 158, Math.PI, collider, material, snowMeshes);
  const bamboo = 0xb78346;
  for (const x of [-2, 2]) {
    outdoor.box(x - 0.125, 0, -0.125, x + 0.125, 3, 0.125, bamboo, true);
    outdoor.box(x - 0.75, 0.75, -0.5, x + 0.75, 0.875, 0.5, bamboo, true);
    for (const side of [-1, 1]) {
      const z = side * 1.125;
      outdoor.box(x - 0.375, 0.375, z - 0.25, x + 0.375, 0.5, z + 0.25, bamboo, true);
      for (const dx of [-0.375, 0.25]) {
        outdoor.box(x + dx, 0, z - 0.25, x + dx + 0.125, 0.375, z + 0.25, bamboo);
      }
    }
    for (let i = -13; i <= 13; i++) {
      for (let j = -13; j <= 13; j++) {
        const r = Math.hypot(i, j);
        if (r > 13) continue;
        const y = 3 - Math.floor(r / 3) / 8;
        outdoor.box(x + i / 8, y, j / 8, x + (i + 1) / 8, y + 0.25, (j + 1) / 8,
          i === 0 || j === 0 || Math.abs(i) === Math.abs(j) ? bamboo : 0xe7c58d);
      }
    }
  }
  outdoor.box(-3.375, 0, 1.25, -3.25, 2.75, 1.375, bamboo, true);
  outdoor.box(-3.375, 2.375, 1.25, -2.5, 2.5, 1.375, bamboo);
  outdoor.sign('泉水大碗茶', 0.62, 1.75, [-2.875, 1.53, 1.51], 0, '#f5edda', '#40281b', true);
  group.add(outdoor.finish());
  for (const [id, label, x, z, yaw] of [
    ['tea_seat_0', '荷香茶社', -198.25, 261.5, -Math.PI / 2],
    ['tea_seat_1', '泉水大碗茶', 22, 156.875, Math.PI],
  ]) {
    collider.addSeat({ id, type: 'bench', label: '🍵 按 E 键在「' + label + '」坐下歇脚赏湖',
      x, y: 2.5, z, yaw, interactRadius: 4 });
  }
}

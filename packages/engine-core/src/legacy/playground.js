// 西北角「大明湖欢乐游乐园」全套多人同玩互动设施模块（100% 实测 OSM 草地坐标，0 占路、0 跨水、0 建筑重叠）
// 1. 旋转大摩天轮 2.0 (-757, 2, -241)：12 全景吊篮 × 4 座 = 48 人同乘，好友优先同舱对坐
// 2. 梦幻旋转木马 2.0 (-778, 2, -280)：8 匹上下起伏彩马 + 2 辆双人马车 = 12 座真实骑乘
// 3. 泉城飞龙·高空过山车 (站台 -738, 2, -308)：290m 3D 闭环高架轨、27.5m 俯瞰全湖、3 节 12 座祥龙列车、候车发车+弯道侧倾
// 4. 彩虹云朵滑滑梯城堡 (-814, 2, -252)：可攀登城堡 + 4 条实景滑道（双人竞速直滑/波浪滑/360°螺旋滑），8 并发槽位多人同滑
// 5. 明湖海盗船 (-816, 2, -206)：红金龙舟大摆船，8 人面对面高空摇摆
// 6. 亲子互动角：双人秋千 (-790, 2, -196, 4座) + 3 座弹跳蹦床 + 游乐园彩门 (-794, 2, -172) + 泉水叮铛车站 (-774, 2, -176)
import * as THREE from 'three';
import { Vox } from './voxel/vox.js';
import { buildSnowCap, createSignboard } from './collider.js';
import { sampleTerrain } from './map_data.js';

const C = {
  STONE: 0xd8d2c5,
  STONE_D: 0xb5aea0,
  MARBLE: 0xedeae2,
  RED: 0xc93b32,
  RED_D: 0x8f1d18,
  WOOD: 0x7c4f2b,
  WOOD_L: 0xa87144,
  ROOF: 0x56606b,
  GREEN: 0x1e6f5c,
  GREEN_L: 0x38a169,
  GOLD: 0xf0c24b,
  WALL_W: 0xf4efe4,
  BLUE: 0x2574a9,
  BLUE_L: 0x4fc3f7,
  PINK: 0xff8fab,
  PINK_L: 0xffc2d1,
  PURPLE: 0x9b5de5,
  ORANGE: 0xff924c,
  YELLOW: 0xffd166,
  LANTERN: 0xff5a2b,
  GLOW_WARM: 0xffcf5c,
};

function mergeSimpleGeos(geos) {
  let totalVerts = 0;
  let totalIdx = 0;
  for (const g of geos) {
    totalVerts += g.attributes.position.count;
    totalIdx += g.index ? g.index.count : g.attributes.position.count;
  }
  const pos = new Float32Array(totalVerts * 3);
  const nor = new Float32Array(totalVerts * 3);
  const idx = totalVerts <= 65535 ? new Uint16Array(totalIdx) : new Uint32Array(totalIdx);
  let vOff = 0;
  let iOff = 0;
  for (const g of geos) {
    const p = g.attributes.position;
    const n = g.attributes.normal;
    pos.set(p.array, vOff * 3);
    nor.set(n.array, vOff * 3);
    if (g.index) {
      const src = g.index.array;
      for (let i = 0; i < src.length; i++) idx[iOff++] = src[i] + vOff;
    } else {
      for (let i = 0; i < p.count; i++) idx[iOff++] = i + vOff;
    }
    vOff += p.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  out.computeBoundingSphere();
  return out;
}

function placeVox(v, g, solidMat, glowMat, x, y, z, collider, snowMeshes, minSnowY = 5, rotY = 0, skipSkirt = false) {
  if (!skipSkirt) {
    const foot = [];
    v.each((vx, vy, vz) => { if (vy === 0) foot.push([vx, vz]); });
    for (const [fx, fz] of foot) v.set(fx, -1, fz, C.STONE_D).set(fx, -2, fz, C.STONE_D);
  }
  const grp = new THREE.Group();
  grp.add(v.mesh(solidMat, 0.03));
  if (g && g.m.size > 0 && glowMat) grp.add(g.mesh(glowMat, 0.01));
  const snow = buildSnowCap(v, minSnowY);
  grp.add(snow);
  snowMeshes.push(snow);
  grp.position.set(x, y, z);
  grp.rotation.y = rotY;
  collider.registerVox(v, x, y, z, rotY);
  return grp;
}

// ====== 1. 旋转大摩天轮 2.0 (-762, 2, -243) · 12 吊篮 × 4 座 = 48 人同乘 ======
function buildFerrisWheel2(solidMat, glowMat, collider, snowMeshes) {
  const OX = -762, OZ = -243;
  const baseV = new Vox();
  const baseG = new Vox();
  // 宽阔木质登舱台与 A 字高大钢架底座（高 19 格，东侧留阶梯且严格避让出生点 -742！）
  baseV.box(-10, 0, -4, 10, 1, 4, (x, y, z) => (y === 1 ? C.WOOD_L : C.STONE));
  baseV.box(11, 0, -2, 11, 0, 2, C.STONE); // 东侧登台石阶（止于世界 x=-745，距 -742 净空 3m）
  for (let i = 0; i <= 18; i++) {
    const spread = Math.round(9 - i * 0.45);
    baseV.box(-spread, i + 1, -2, -spread, i + 1, -2, C.MARBLE);
    baseV.box(spread, i + 1, -2, spread, i + 1, -2, C.MARBLE);
    baseV.box(-spread, i + 1, 2, -spread, i + 1, 2, C.MARBLE);
    baseV.box(spread, i + 1, 2, spread, i + 1, 2, C.MARBLE);
  }
  baseV.box(-1, 19, -3, 1, 20, 3, C.GOLD);
  baseG.set(-10, 2, 4, C.GLOW_WARM).set(10, 2, 4, C.GLOW_WARM).set(-10, 2, -4, C.GLOW_WARM).set(10, 2, -4, C.GLOW_WARM);

  const wheelGrp = new THREE.Group();
  const baseGrp = placeVox(baseV, baseG, solidMat, glowMat, OX, 2, OZ, collider, snowMeshes, 1);
  const sign = createSignboard({ title: '明湖摩天轮', subtitle: '48座全景同乘', width: 4.4, height: 1.5, bgColor: '#3a1b45' });
  sign.position.set(0.5, 2.8, 5.25);
  baseGrp.add(sign);
  wheelGrp.add(baseGrp);

  const wheelPivot = new THREE.Group();
  wheelPivot.userData.noStaticBatch = true;
  wheelPivot.position.set(OX, 21.5, OZ);
  const R = 14;

  const steelMat = new THREE.MeshStandardMaterial({ color: 0xedf2f7, roughness: 0.35, metalness: 0.45 });
  const wheelGlowMat = new THREE.MeshStandardMaterial({
    color: 0xffb3d1,
    emissive: new THREE.Color(0xff75a0),
    emissiveIntensity: 0.5,
    roughness: 0.3,
  });
  const innerGlowMat = new THREE.MeshStandardMaterial({
    color: 0x7dd3fc,
    emissive: new THREE.Color(0x38bdf8),
    emissiveIntensity: 0.45,
    roughness: 0.3,
  });

  const steelParts = [];
  const rimFGeo = new THREE.TorusGeometry(R, 0.28, 8, 48);
  rimFGeo.translate(0, 0, 1.35);
  const rimBGeo = new THREE.TorusGeometry(R, 0.28, 8, 48);
  rimBGeo.translate(0, 0, -1.35);
  steelParts.push(rimFGeo, rimBGeo);
  for (let k = 0; k < 6; k++) {
    const spGeo = new THREE.CylinderGeometry(0.11, 0.11, R * 2, 6);
    spGeo.rotateZ((k / 6) * Math.PI);
    steelParts.push(spGeo);
  }
  const mergedSteelGeo = mergeSimpleGeos(steelParts);
  for (const g of steelParts) g.dispose();
  const rimNeon = new THREE.Mesh(new THREE.TorusGeometry(R - 0.55, 0.18, 8, 48), wheelGlowMat);
  const innerNeon = new THREE.Mesh(new THREE.TorusGeometry(R * 0.55, 0.14, 8, 36), innerGlowMat);
  wheelPivot.add(new THREE.Mesh(mergedSteelGeo, steelMat), rimNeon, innerNeon);

  // 12 个加宽四面通透全景吊篮（每舱 4 座对坐！）
  const cabinColors = [0xff595e, 0xffca3a, 0x8ac926, 0x1982c4, 0x8b5cf6, 0xff924c];
  const cabinMats = cabinColors.map(
    (col) => new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.18, roughness: 0.4 }),
  );
  const bodyParts = [
    new THREE.BoxGeometry(2.6, 0.26, 2.6).translate(0, -1.05, 0),
    new THREE.BoxGeometry(2.7, 0.22, 2.7).translate(0, 1.2, 0),
    new THREE.BoxGeometry(2.5, 0.56, 0.12).translate(0, -0.68, 1.22),
    new THREE.BoxGeometry(2.5, 0.56, 0.12).translate(0, -0.68, -1.22),
  ];
  const cabinBodyGeo = mergeSimpleGeos(bodyParts);
  for (const g of bodyParts) g.dispose();

  const postParts = [
    [-1.2, -1.2], [1.2, -1.2], [-1.2, 1.2], [1.2, 1.2],
  ].map(([px, pz]) => new THREE.BoxGeometry(0.14, 2.25, 0.14).translate(px, 0.08, pz));
  const cabinPostsGeo = mergeSimpleGeos(postParts);
  for (const g of postParts) g.dispose();

  const cabins = [];
  const cabinMotion = [];
  for (let k = 0; k < 12; k++) {
    const rad = (k / 12) * Math.PI * 2;
    const cMat = cabinMats[k % cabinMats.length];
    const cg = new THREE.Group();
    cg.add(new THREE.Mesh(cabinBodyGeo, cMat), new THREE.Mesh(cabinPostsGeo, steelMat));
    cg.position.set(Math.cos(rad) * R, Math.sin(rad) * R, 0);
    wheelPivot.add(cg);
    cabins.push(cg);
    cabinMotion.push({
      prev: new THREE.Vector3(OX + Math.cos(rad) * R, 21.5 + Math.sin(rad) * R, OZ),
      cur: new THREE.Vector3(OX + Math.cos(rad) * R, 21.5 + Math.sin(rad) * R, OZ),
    });
  }
  wheelGrp.add(wheelPivot);

  const CABIN_SEAT_OFFSETS = [
    { lx: -0.62, lz: -0.52, yaw: 0.4, label: '左后座' },
    { lx: 0.62, lz: -0.52, yaw: -0.4, label: '右后座' },
    { lx: -0.62, lz: 0.52, yaw: Math.PI - 0.4, label: '左前座' },
    { lx: 0.62, lz: 0.52, yaw: Math.PI + 0.4, label: '右前座' },
  ];
  const SEATS_PER_CABIN = CABIN_SEAT_OFFSETS.length;
  const _tmpV = new THREE.Vector3();

  const getNearestCabinIndex = () => {
    let best = 0, bestY = Infinity;
    for (let i = 0; i < cabins.length; i++) {
      cabins[i].getWorldPosition(_tmpV);
      if (_tmpV.y < bestY) { bestY = _tmpV.y; best = i; }
    }
    return best;
  };
  const canBoardNow = () => {
    const cabinIdx = getNearestCabinIndex();
    cabins[cabinIdx].getWorldPosition(_tmpV);
    return _tmpV.y <= 9.0;
  };

  const getSeatWorldPose = (seatIndex, out) => {
    const total = cabins.length * SEATS_PER_CABIN;
    const sIdx = ((seatIndex % total) + total) % total;
    const cabinIdx = Math.floor(sIdx / SEATS_PER_CABIN);
    const localIdx = sIdx % SEATS_PER_CABIN;
    const off = CABIN_SEAT_OFFSETS[localIdx];
    cabins[cabinIdx].getWorldPosition(_tmpV);
    out.x = _tmpV.x + off.lx;
    out.y = _tmpV.y - 0.88;
    out.z = _tmpV.z + off.lz;
    out.yaw = off.yaw;
    out.pitch = 0;
    out.roll = 0;
    out.sitting = true;
    return true;
  };

  return {
    id: 'ferris_nw',
    group: wheelGrp,
    basePos: new THREE.Vector3(OX, 3, OZ),
    seatCount: cabins.length * SEATS_PER_CABIN,
    getNearestCabinIndex,
    getCabinWorldPos(idx, outVec) {
      const c = cabins[((idx % cabins.length) + cabins.length) % cabins.length];
      c.getWorldPosition(outVec);
      outVec.y -= 0.92;
      return outVec;
    },
    getSeatWorldPose,
    registerRide(registry) {
      if (!registry) return;
      registry.register({
        id: 'ferris_nw',
        kind: 'ferris',
        name: '明湖大摩天轮',
        seatCount: cabins.length * SEATS_PER_CABIN,
        interactRadius: 23,
        deterministicRemoteSnap: true,
        supportsSeatSwitch: true,
        canBoardNow: () => canBoardNow(),
        getBoardingBlockedReason: () => '摩天轮吊篮尚未停靠登舱区，请稍候几秒再上车',
        getInteractAnchor(px, _py, pz) {
          const dist = Math.hypot(px - OX, pz - OZ);
          return {
            x: OX,
            y: 3.5,
            z: OZ,
            dist,
            promptLabel: canBoardNow()
              ? '按 E 键乘坐「明湖大摩天轮」（吊篮已停靠，可与好友同舱赏全湖！）'
              : '明湖大摩天轮接驳中，请稍候吊篮抵达登舱区',
            actionLabel: '坐摩天轮',
          };
        },
        pickPreferredSeat(occupied) {
          // 优先进入当前最接近地面的吊篮（若好友已在舱内，自动坐到同舱对面座位！）
          const order = cabins.map((c, i) => {
            c.getWorldPosition(_tmpV);
            return { i, y: _tmpV.y };
          }).sort((a, b) => a.y - b.y);
          for (const item of order) {
            const base = item.i * SEATS_PER_CABIN;
            for (let s = 0; s < SEATS_PER_CABIN; s++) {
              if (!occupied.has(base + s)) return base + s;
            }
          }
          return -1;
        },
        getSeatPose: getSeatWorldPose,
        getSeatLabel(seatIndex) {
          const cIdx = Math.floor(seatIndex / SEATS_PER_CABIN) + 1;
          const sub = CABIN_SEAT_OFFSETS[seatIndex % SEATS_PER_CABIN].label;
          return `${cIdx}号舱 · ${sub}`;
        },
        getSpeed: () => 2.2,
        getExitPos: () => ({ x: -746, y: 2.2, z: -243, yaw: -Math.PI / 2 }),
      });
    },
    update(t, nightFactor) {
      const ang = t * 0.16;
      wheelPivot.rotation.z = ang;
      for (const c of cabins) c.rotation.z = -ang;
      wheelGlowMat.emissiveIntensity = 0.28 + nightFactor * 1.85;
      innerGlowMat.emissiveIntensity = 0.25 + nightFactor * 1.6;
      wheelPivot.updateMatrixWorld(true);
      for (let i = 0; i < cabins.length; i++) {
        cabinMotion[i].prev.copy(cabinMotion[i].cur);
        cabins[i].getWorldPosition(cabinMotion[i].cur);
      }
    },
    queryMovingSurface(px, py, pz, velY, out) {
      if (velY > 1.8 || Math.abs(px - OX) > R + 3.5 || Math.abs(pz - OZ) > 3.5) return null;
      let best = null;
      for (let i = 0; i < cabinMotion.length; i++) {
        const cm = cabinMotion[i];
        const cx = cm.cur.x, cy = cm.cur.y, cz = cm.cur.z;
        if (Math.abs(px - cx) > 1.38 || Math.abs(pz - cz) > 1.38) continue;
        // 吊篮底板 & 吊篮顶棚均可直接跳上去站立随行！
        const surfaces = [
          { topY: cy - 0.92, half: 1.28, id: `ferris_floor_${i}` },
          { topY: cy + 1.32, half: 1.36, id: `ferris_roof_${i}` },
        ];
        for (let si = 0; si < surfaces.length; si++) {
          const sf = surfaces[si];
          if (Math.abs(px - cx) <= sf.half && Math.abs(pz - cz) <= sf.half && py >= sf.topY - 0.68 && py <= sf.topY + 0.58) {
            if (!best || sf.topY > best.topY) {
              out.topY = sf.topY;
              out.dx = cm.cur.x - cm.prev.x;
              out.dz = cm.cur.z - cm.prev.z;
              out.dYaw = 0;
              out.id = sf.id;
              best = out;
            }
          }
        }
      }
      return best;
    },
  };
}

// ====== 2. 梦幻旋转木马 2.0 (-778, 2, -280) · 8 匹起伏骏马 + 2 双人马车 = 12 座真实骑乘 ======
function buildCarousel2(solidMat, collider, snowMeshes) {
  const OX = -758, OZ = -278;
  const baseV = new Vox();
  for (let x = -9; x <= 9; x++) {
    for (let z = -9; z <= 9; z++) {
      const r = Math.hypot(x, z);
      if (r <= 8.2) {
        baseV.box(x, 0, z, x, 1, z, ((x + z) & 1) ? C.MARBLE : C.STONE);
      } else if (r <= 9.35) {
        // 外圈一阶环绕汉白玉登台台阶，走上或轻跳即可直登旋转木马转盘！
        baseV.set(x, 0, z, C.MARBLE);
      }
    }
  }
  baseV.box(-1, 2, -1, 1, 8, 1, C.GOLD);
  const root = new THREE.Group();
  const baseGrp = placeVox(baseV, null, solidMat, null, OX, 2, OZ, collider, snowMeshes, 8);
  const sign = createSignboard({ title: '梦幻旋转木马', subtitle: '12座起伏同乘', width: 4.2, height: 1.4, bgColor: '#5c1d3e' });
  sign.position.set(0.5, 2.75, 9.25);
  baseGrp.add(sign);
  root.add(baseGrp);

  const spinGrp = new THREE.Group();
  spinGrp.userData.noStaticBatch = true;
  spinGrp.position.set(OX, 4.0, OZ);

  // 粉白鎏金华盖顶棚 + 暖光灯串
  const canopyV = new Vox();
  const cGlow = new Vox();
  for (let x = -8; x <= 8; x++) {
    for (let z = -8; z <= 8; z++) {
      const r = Math.hypot(x, z);
      if (r <= 8.3) {
        const ang = Math.atan2(z, x);
        const stripe = Math.floor((ang + Math.PI) / (Math.PI / 6)) % 2 === 0;
        const cy = Math.round(7 + (1 - r / 8.6) * 4);
        canopyV.set(x, cy, z, stripe ? C.PINK : C.MARBLE);
        if (r >= 7.2) cGlow.set(x, 6, z, ((x + z) & 1) ? C.GLOW_WARM : C.PINK_L);
      }
    }
  }
  canopyV.box(0, 11, 0, 0, 12, 0, C.GOLD);
  const cGlowMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    emissive: new THREE.Color(0xffc952),
    emissiveIntensity: 0.45,
  });
  spinGrp.add(canopyV.mesh(solidMat, 0.02), cGlow.mesh(cGlowMat, 0.01));
  const canopySnow = buildSnowCap(canopyV, 7);
  spinGrp.add(canopySnow);
  snowMeshes.push(canopySnow);

  // 10 根固定金色立杆合批为 1 DrawCall
  const poleParts = [];
  for (let k = 0; k < 10; k++) {
    const a = (k / 10) * Math.PI * 2;
    const p = new THREE.CylinderGeometry(0.08, 0.08, 7.0, 6);
    p.translate(Math.cos(a) * 5.6, 3.5, Math.sin(a) * 5.6);
    poleParts.push(p);
  }
  const poleMat = new THREE.MeshStandardMaterial({ color: 0xf0c24b, roughness: 0.3, metalness: 0.65 });
  spinGrp.add(new THREE.Mesh(mergeSimpleGeos(poleParts), poleMat));
  for (const p of poleParts) p.dispose();

  // 精雕单匹体素木马几何（共享几何体，8 匹彩马各按正弦交错上下起伏！）
  const horseGeoParts = [
    new THREE.BoxGeometry(0.66, 0.56, 1.55).translate(0, 0.35, 0),     // 马身
    new THREE.BoxGeometry(0.42, 0.72, 0.46).translate(0, 0.85, 0.62),  // 马颈
    new THREE.BoxGeometry(0.44, 0.38, 0.68).translate(0, 1.15, 0.88),  // 马头
    new THREE.BoxGeometry(0.18, 0.56, 0.18).translate(-0.22, -0.15, 0.55),
    new THREE.BoxGeometry(0.18, 0.56, 0.18).translate(0.22, -0.15, 0.55),
    new THREE.BoxGeometry(0.18, 0.56, 0.18).translate(-0.22, -0.15, -0.55),
    new THREE.BoxGeometry(0.18, 0.56, 0.18).translate(0.22, -0.15, -0.55),
    new THREE.BoxGeometry(0.72, 0.14, 0.58).translate(0, 0.66, -0.04), // 马鞍
  ];
  const horseGeo = mergeSimpleGeos(horseGeoParts);
  for (const g of horseGeoParts) g.dispose();

  const carriageParts = [
    new THREE.BoxGeometry(1.5, 0.3, 1.9).translate(0, 0.2, 0),
    new THREE.BoxGeometry(1.5, 0.65, 0.16).translate(0, 0.6, -0.88),
    new THREE.BoxGeometry(0.14, 0.5, 1.75).translate(-0.7, 0.55, 0),
    new THREE.BoxGeometry(0.14, 0.5, 1.75).translate(0.7, 0.55, 0),
  ];
  const carriageGeo = mergeSimpleGeos(carriageParts);
  for (const g of carriageParts) g.dispose();

  const horseCols = [0xff595e, 0xffca3a, 0x8ac926, 0x4fc3f7, 0xff8fab, 0xc084fc, 0xff924c, 0xffffff];
  const carriageMat = new THREE.MeshStandardMaterial({ color: 0xffd166, roughness: 0.38, metalness: 0.25 });

  // 10 个槽位：slot 0,1,2,3, 5,6,7,8 为 8 匹彩马；slot 4, 9 为 2 辆双人马车 -> 总计 12 座！
  const seats = [];
  const animatedHorses = [];
  const standables = []; // 每匹彩马马背 & 马车地板，均支持直接跳上去随转起伏！
  let horseIdx = 0;
  for (let k = 0; k < 10; k++) {
    const a = (k / 10) * Math.PI * 2;
    const rx = Math.cos(a) * 5.6;
    const rz = Math.sin(a) * 5.6;
    // 沿切线顺时针朝前
    const tangentYaw = -a;
    if (k === 4 || k === 9) {
      const cg = new THREE.Group();
      cg.position.set(rx, 0.55, rz);
      cg.rotation.y = tangentYaw;
      cg.add(new THREE.Mesh(carriageGeo, carriageMat));
      spinGrp.add(cg);
      const standNode = new THREE.Object3D();
      standNode.position.set(0, 0.38, 0);
      cg.add(standNode);
      standables.push({
        id: `carousel_carriage_${k}`,
        node: standNode,
        r: 1.25,
        prev: new THREE.Vector3(OX + rx, 4.93, OZ + rz),
        cur: new THREE.Vector3(OX + rx, 4.93, OZ + rz),
      });
      const cName = k === 4 ? '金莲马车甲' : '金莲马车乙';
      for (const [lx, sideName] of [[-0.38, '左座'], [0.38, '右座']]) {
        const anchor = new THREE.Object3D();
        anchor.position.set(lx, 0.58, -0.1);
        cg.add(anchor);
        seats.push({ anchor, localYaw: tangentYaw, label: `${cName} · ${sideName}` });
      }
    } else {
      const col = horseCols[horseIdx % horseCols.length];
      const hg = new THREE.Group();
      hg.position.set(rx, 1.45, rz);
      hg.rotation.y = tangentYaw;
      const hMat = new THREE.MeshStandardMaterial({ color: col, roughness: 0.45 });
      hg.add(new THREE.Mesh(horseGeo, hMat));
      spinGrp.add(hg);
      const anchor = new THREE.Object3D();
      anchor.position.set(0, 0.72, -0.05);
      hg.add(anchor);
      standables.push({
        id: `carousel_horse_${horseIdx}`,
        node: anchor,
        r: 0.98,
        prev: new THREE.Vector3(OX + rx, 6.17, OZ + rz),
        cur: new THREE.Vector3(OX + rx, 6.17, OZ + rz),
      });
      animatedHorses.push({ group: hg, phase: horseIdx * 1.15 });
      seats.push({ anchor, localYaw: tangentYaw, label: `${horseIdx + 1}号彩马` });
      horseIdx++;
    }
  }
  root.add(spinGrp);

  const _tmpV = new THREE.Vector3();
  let curSpinYaw = 0;
  let prevSpinYaw = 0;
  let spinDeltaYaw = 0;
  const getSeatWorldPose = (seatIndex, out) => {
    const s = seats[((seatIndex % seats.length) + seats.length) % seats.length];
    s.anchor.getWorldPosition(_tmpV);
    out.x = _tmpV.x;
    out.y = _tmpV.y;
    out.z = _tmpV.z;
    out.yaw = s.localYaw + curSpinYaw;
    out.pitch = 0;
    out.roll = 0;
    out.sitting = true;
    return true;
  };

  return {
    id: 'carousel_nw',
    center: { x: OX, z: OZ },
    group: root,
    seatCount: seats.length,
    getSeatWorldPose,
    registerRide(registry) {
      if (!registry) return;
      registry.register({
        id: 'carousel_nw',
        kind: 'carousel',
        name: '梦幻旋转木马',
        seatCount: seats.length,
        interactRadius: 15,
        deterministicRemoteSnap: true,
        supportsSeatSwitch: true,
        getInteractAnchor(px, _py, pz) {
          const dist = Math.hypot(px - OX, pz - OZ);
          return {
            x: OX,
            y: 3.5,
            z: OZ,
            dist,
            promptLabel: '按 E 键骑上「梦幻旋转木马」（12 座起伏木马与双人马车！）',
            actionLabel: '骑木马',
          };
        },
        getSeatPose: getSeatWorldPose,
        getSeatLabel: (idx) => seats[idx % seats.length].label,
        getSpeed: () => 2.5,
        getExitPos(_idx, cur) {
          const ang = Math.atan2(cur.z - OZ, cur.x - OX);
          return { x: OX + Math.cos(ang) * 10.6, y: 2.1, z: OZ + Math.sin(ang) * 10.6 };
        },
      });
    },
    update(t, nightFactor) {
      // Three.js 右手系绕 +Y 顺时针旋转对应负角，与木马切线朝向 tangentYaw = -a 严格同向（确保骏马向前奔跑而非倒走！）
      prevSpinYaw = curSpinYaw;
      curSpinYaw = -t * 0.42;
      spinDeltaYaw = curSpinYaw - prevSpinYaw;
      if (Math.abs(spinDeltaYaw) > 0.5) spinDeltaYaw = 0;
      spinGrp.rotation.y = curSpinYaw;
      for (let i = 0; i < animatedHorses.length; i++) {
        const h = animatedHorses[i];
        h.group.position.y = 1.45 + Math.sin(t * 2.55 + h.phase) * 0.52;
      }
      cGlowMat.emissiveIntensity = 0.25 + nightFactor * 1.65;
      spinGrp.updateMatrixWorld(true);
      for (let i = 0; i < standables.length; i++) {
        const st = standables[i];
        st.prev.copy(st.cur);
        st.node.getWorldPosition(st.cur);
      }
    },
    queryMovingSurface(px, py, pz, velY, out) {
      const rx = px - OX, rz = pz - OZ;
      const dist = Math.hypot(rx, rz);
      if (velY > 1.8 || dist > 8.75) return null;

      // 1) 旋转华盖顶棚（可爬/跳上粉白顶棚随木马一起旋转！）
      if (dist <= 8.35) {
        const roofTopY = 4.0 + 7.9 + (1 - dist / 8.6) * 4.0;
        if (py >= roofTopY - 0.75 && py <= roofTopY + 0.65) {
          const c = Math.cos(spinDeltaYaw), s = Math.sin(spinDeltaYaw);
          const nx = rx * c + rz * s;
          const nz = -rx * s + rz * c;
          out.topY = roofTopY;
          out.dx = nx - rx;
          out.dz = nz - rz;
          out.dYaw = spinDeltaYaw;
          out.id = 'carousel_roof';
          return out;
        }
      }

      // 2) 8 匹起伏彩马马背 + 2 辆双人马车：直接跳上去即可随木马旋转+上下起伏！
      let best = null;
      for (let i = 0; i < standables.length; i++) {
        const st = standables[i];
        const d = Math.hypot(px - st.cur.x, pz - st.cur.z);
        if (d <= st.r && py >= st.cur.y - 0.72 && py <= st.cur.y + 0.58) {
          if (!best || st.cur.y > best.topY) {
            out.topY = st.cur.y;
            out.dx = st.cur.x - st.prev.x;
            out.dz = st.cur.z - st.prev.z;
            out.dYaw = spinDeltaYaw;
            out.id = st.id;
            best = out;
          }
        }
      }
      if (best) return best;

      // 3) 旋转木马圆盘底座（站上木马圆盘即自动跟随转盘旋转，可边转边走边跳上彩马！）
      if (dist <= 8.4 && py >= 3.65 && py <= 4.55) {
        const c = Math.cos(spinDeltaYaw), s = Math.sin(spinDeltaYaw);
        const nx = rx * c + rz * s;
        const nz = -rx * s + rz * c;
        out.topY = 4.02;
        out.dx = nx - rx;
        out.dz = nz - rz;
        out.dYaw = spinDeltaYaw;
        out.id = 'carousel_deck';
        return out;
      }
      return null;
    },
  };
}

// ====== 3. 泉城飞龙 · 高空过山车（站台 -738, 2, -308 · 290m 3D 闭环轨 · 3 节 12 座祥龙列车） ======
function buildClosedSpline3D(points, samples = 360) {
  const n = points.length;
  const evalPt = (u) => {
    const w = ((u % n) + n) % n;
    const i = Math.floor(w);
    const t = w - i;
    const p0 = points[(i - 1 + n) % n];
    const p1 = points[i];
    const p2 = points[(i + 1) % n];
    const p3 = points[(i + 2) % n];
    const t2 = t * t, t3 = t2 * t;
    const c = (a, b, c2, d) =>
      0.5 * (2 * b + (-a + c2) * t + (2 * a - 5 * b + 4 * c2 - d) * t2 + (-a + 3 * b - 3 * c2 + d) * t3);
    return [c(p0[0], p1[0], p2[0], p3[0]), c(p0[1], p1[1], p2[1], p3[1]), c(p0[2], p1[2], p2[2], p3[2])];
  };

  const lut = [];
  let total = 0;
  let prev = evalPt(0);
  for (let s = 1; s <= samples; s++) {
    const cur = evalPt((s / samples) * n);
    const len = Math.hypot(cur[0] - prev[0], cur[1] - prev[1], cur[2] - prev[2]);
    lut.push({ p0: prev, p1: cur, len, start: total });
    total += len;
    prev = cur;
  }

  const samplePos = (dist, out) => {
    const d = ((dist % total) + total) % total;
    let lo = 0, hi = lut.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (lut[mid].start + lut[mid].len < d) lo = mid + 1;
      else hi = mid;
    }
    const seg = lut[lo];
    const f = (d - seg.start) / (seg.len + 1e-9);
    out.set(
      seg.p0[0] + (seg.p1[0] - seg.p0[0]) * f,
      seg.p0[1] + (seg.p1[1] - seg.p0[1]) * f,
      seg.p0[2] + (seg.p1[2] - seg.p0[2]) * f,
    );
    return out;
  };

  const _a = new THREE.Vector3();
  const _b = new THREE.Vector3();
  const _c = new THREE.Vector3();
  const sampleFrame = (dist, outPos, outFwd, outRight, outUp) => {
    samplePos(dist, outPos);
    samplePos(dist - 1.5, _a);
    samplePos(dist + 1.5, _b);
    outFwd.subVectors(_b, _a).normalize();
    // 水平曲率估算自动计算向内侧倾 (Banking)
    samplePos(dist + 4.5, _c);
    const dx1 = _b.x - outPos.x, dz1 = _b.z - outPos.z;
    const dx2 = _c.x - _b.x, dz2 = _c.z - _b.z;
    const crossY = dx1 * dz2 - dz1 * dx2;
    const denom = Math.max(0.5, Math.hypot(dx1, dz1) * Math.hypot(dx2, dz2));
    const curv = THREE.MathUtils.clamp(crossY / denom, -0.5, 0.5);
    const bankAngle = outPos.y > 6.0 ? THREE.MathUtils.clamp(curv * 1.4, -0.45, 0.45) : 0;

    // 严格右手正交基 (localX, localY, localZ = outFwd)，确保 det = +1！
    // 面向 +Z (outFwd) 时，localX = worldUp × outFwd = (outFwd.z, 0, -outFwd.x) 指向乘客左侧，localY = outFwd × localX 指向头顶上方
    outRight.set(outFwd.z, 0, -outFwd.x);
    if (outRight.lengthSq() < 1e-5) outRight.set(1, 0, 0);
    outRight.normalize();
    outUp.crossVectors(outFwd, outRight).normalize();
    // 施加弯道向内侧倾（左转 crossY < 0 时 bankAngle < 0，localY 向左 localX 内倾；右转反之）
    if (Math.abs(bankAngle) > 0.001) {
      outRight.applyAxisAngle(outFwd, bankAngle);
      outUp.applyAxisAngle(outFwd, bankAngle);
    }
  };

  return { total, samplePos, sampleFrame };
}

function buildRollerCoaster(solidMat, glowMat, collider, snowMeshes) {
  const ST_X = -738, ST_Z = -290;
  const root = new THREE.Group();

  // 1) 过山车候车站台（高台 + 红金遮阳顶棚 + 登台台阶）
  const stV = new Vox();
  const stG = new Vox();
  stV.box(-8, 0, -5, 8, 1, 5, (x, y) => (y === 1 ? C.WOOD_L : C.STONE));
  // 南侧登台阶梯（面向旋转木马广场）
  stV.box(-3, 0, 6, 3, 0, 6, C.STONE);
  for (const px of [-7, 0, 7]) {
    stV.box(px, 2, -5, px, 6, -5, C.RED);
    stV.box(px, 2, 5, px, 6, 5, C.RED);
  }
  stV.box(-8, 7, -6, 8, 7, 6, C.RED_D);
  stV.box(-7, 8, -5, 7, 8, 5, C.GOLD);
  stG.set(-6, 6, 5, C.GLOW_WARM).set(0, 6, 5, C.GLOW_WARM).set(6, 6, 5, C.GLOW_WARM);

  const stGrp = placeVox(stV, stG, solidMat, glowMat, ST_X, 2, ST_Z, collider, snowMeshes, 4);
  const sign = createSignboard({ title: '泉城飞龙过山车', subtitle: '12座高空俯冲', width: 5.2, height: 1.65, bgColor: '#5c1414' });
  sign.position.set(0.5, 6.2, 6.25);
  stGrp.add(sign);
  root.add(stGrp);

  // 2) 290m 3D 闭环过山车空间样条（整体南移 +18m 避让北护城河西圩子壕，全程位于纯草地上空！）
  const controlPts = [
    [-738, 4.3, -290], // 站台
    [-714, 4.3, -290], // 出站直段
    [-696, 13.8, -297], // 链条爬坡
    [-678, 25.0, -308], // 临顶俯瞰
    [-654, 27.5, -320], // 全线最高峰
    [-638, 12.2, -334], // 极速俯冲
    [-644, 7.4, -354],  // 东北大回弯谷底
    [-672, 18.8, -358], // 失重驼峰
    [-702, 8.2, -348],  // 二次俯冲谷底
    [-724, 15.2, -328], // 西返小峰
    [-745, 7.4, -310],  // 减速回弯
    [-748, 4.5, -296],  // 进站缓冲
  ];
  const spline = buildClosedSpline3D(controlPts, 420);

  // 3) 轨道双钢轨（合并为 1 DrawCall）+ 枕木（InstancedMesh 1 DC）+ 落地钢立柱（InstancedMesh 1 DC）+ 星光隧道拱门
  const leftPts = [];
  const rightPts = [];
  const _p = new THREE.Vector3();
  const _f = new THREE.Vector3();
  const _r = new THREE.Vector3();
  const _u = new THREE.Vector3();
  const railSamples = 180;
  for (let i = 0; i < railSamples; i++) {
    const d = (i / railSamples) * spline.total;
    spline.sampleFrame(d, _p, _f, _r, _u);
    leftPts.push(_p.clone().addScaledVector(_r, -0.78));
    rightPts.push(_p.clone().addScaledVector(_r, 0.78));
  }
  const railL = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(leftPts, true), 220, 0.14, 6, true);
  const railR = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rightPts, true), 220, 0.14, 6, true);
  const mergedRails = mergeSimpleGeos([railL, railR]);
  railL.dispose();
  railR.dispose();
  const railMat = new THREE.MeshStandardMaterial({ color: 0xe63946, roughness: 0.35, metalness: 0.55 });
  const railMesh = new THREE.Mesh(mergedRails, railMat);
  railMesh.userData.noStaticBatch = true;
  root.add(railMesh);

  // 枕木 InstancedMesh (140 根 -> 1 DC)
  const tieCount = 140;
  const tieGeo = new THREE.BoxGeometry(1.95, 0.16, 0.32);
  const tieMat = new THREE.MeshStandardMaterial({ color: 0xf8f9fa, roughness: 0.5 });
  const tieInst = new THREE.InstancedMesh(tieGeo, tieMat, tieCount);
  tieInst.userData.noStaticBatch = true;
  const _m = new THREE.Matrix4();
  const _rotM = new THREE.Matrix4();
  for (let i = 0; i < tieCount; i++) {
    const d = (i / tieCount) * spline.total;
    spline.sampleFrame(d, _p, _f, _r, _u);
    _rotM.makeBasis(_r, _u, _f);
    _m.makeTranslation(_p.x, _p.y - 0.12, _p.z).multiply(_rotM);
    tieInst.setMatrixAt(i, _m);
  }
  tieInst.instanceMatrix.needsUpdate = true;
  root.add(tieInst);

  // 钢立柱 InstancedMesh (34 根 -> 1 DC)
  const pillarCount = 34;
  const pillarGeo = new THREE.CylinderGeometry(0.24, 0.32, 1.0, 6);
  const pillarMat = new THREE.MeshStandardMaterial({ color: 0xd8e2ec, roughness: 0.4, metalness: 0.5 });
  const pillarInst = new THREE.InstancedMesh(pillarGeo, pillarMat, pillarCount);
  pillarInst.userData.noStaticBatch = true;
  const _s = new THREE.Vector3();
  const _q = new THREE.Quaternion();
  for (let i = 0; i < pillarCount; i++) {
    const d = ((i + 0.5) / pillarCount) * spline.total;
    spline.samplePos(d, _p);
    const h = Math.max(1.2, _p.y - 2.0);
    _s.set(1, h, 1);
    _m.compose(new THREE.Vector3(_p.x, 2.0 + h * 0.5, _p.z), _q, _s);
    pillarInst.setMatrixAt(i, _m);
  }
  pillarInst.instanceMatrix.needsUpdate = true;
  root.add(pillarInst);

  // 为整条 290m 过山车高架轨道注册单向可踩踏踏板，支持玩家顺轨道攀爬/跑酷登顶 27.5m 制高点！
  const trackPadCount = 128;
  for (let i = 0; i < trackPadCount; i++) {
    const d = (i / trackPadCount) * spline.total;
    spline.samplePos(d, _p);
    collider.addCanopyPad(_p.x, _p.y + 0.12, _p.z, 1.15);
  }

  // 两座发光星光穿越拱门（置于谷底俯冲加速段）
  const archGlowMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: new THREE.Color(0x00d4ff),
    emissiveIntensity: 0.7,
    roughness: 0.25,
  });
  for (const frac of [0.5, 0.72]) {
    spline.sampleFrame(frac * spline.total, _p, _f, _r, _u);
    const arch = new THREE.Mesh(new THREE.TorusGeometry(2.6, 0.22, 8, 20, Math.PI), archGlowMat);
    arch.position.copy(_p);
    arch.quaternion.setFromRotationMatrix(_rotM.makeBasis(_r, _u, _f));
    arch.userData.noStaticBatch = true;
    root.add(arch);
  }

  // 4) 3 节联挂「泉城祥龙」列车（每节 2×2=4 座，共 12 座！）
  const carColors = [0xd62828, 0xf77f00, 0xfcbf49];
  const carGroups = [];
  const seatAnchors = [];
  const carSeatOffsets = [
    { lx: 0.58, ly: 0.85, lz: 0.78, label: '左前座' },
    { lx: -0.58, ly: 0.85, lz: 0.78, label: '右前座' },
    { lx: 0.58, ly: 0.85, lz: -0.68, label: '左后座' },
    { lx: -0.58, ly: 0.85, lz: -0.68, label: '右后座' },
  ];

  const carBodyParts = [
    new THREE.BoxGeometry(2.15, 0.55, 3.6).translate(0, 0.42, 0),
    new THREE.BoxGeometry(2.2, 0.55, 0.22).translate(0, 0.85, 1.72),
    new THREE.BoxGeometry(2.2, 0.65, 0.22).translate(0, 0.9, -1.72),
    new THREE.BoxGeometry(0.18, 0.5, 3.4).translate(-1.02, 0.85, 0),
    new THREE.BoxGeometry(0.18, 0.5, 3.4).translate(1.02, 0.85, 0),
  ];
  const carBodyGeo = mergeSimpleGeos(carBodyParts);
  for (const g of carBodyParts) g.dispose();
  const dragonGoldMat = new THREE.MeshStandardMaterial({ color: 0xffd166, roughness: 0.3, metalness: 0.55 });

  for (let c = 0; c < 3; c++) {
    const cg = new THREE.Group();
    cg.userData.noStaticBatch = true;
    const mat = new THREE.MeshStandardMaterial({ color: carColors[c], roughness: 0.4 });
    cg.add(new THREE.Mesh(carBodyGeo, mat));
    if (c === 0) {
      // 车头昂扬金色祥龙头饰
      const head = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.8, 1.1), dragonGoldMat);
      head.position.set(0, 1.15, 2.05);
      cg.add(head);
    }
    root.add(cg);
    carGroups.push(cg);
    const carLabel = c === 0 ? '龙头车厢' : c === 1 ? '中段车厢' : '龙尾车厢';
    for (const off of carSeatOffsets) {
      const a = new THREE.Object3D();
      a.position.set(off.lx, off.ly, off.lz);
      cg.add(a);
      seatAnchors.push({ anchor: a, carIdx: c, label: `${carLabel} · ${off.label}` });
    }
  }

  // 5) 过山车状态机（8 秒站台候车 -> 280m 能量守恒高速巡航 -> 顺滑回站；支持按 Space 提前发车 & 房主权威同步）
  const BOARDING_SEC = 8.0;
  const state = {
    phase: 'boarding', // 'boarding' | 'running'
    phaseTime: 0,
    trackDist: 0,
    speed: 0,
    climbing: false,
  };
  const carEuler = [new THREE.Euler(0, 0, 0, 'YXZ'), new THREE.Euler(0, 0, 0, 'YXZ'), new THREE.Euler(0, 0, 0, 'YXZ')];
  const carPrevPos = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const carPrevQuat = [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion()];
  const _basisM = new THREE.Matrix4();
  const _posV = new THREE.Vector3();
  const _invQ = new THREE.Quaternion();
  const _locV = new THREE.Vector3();
  const _curDeckW = new THREE.Vector3();
  const _prevDeckW = new THREE.Vector3();
  let carMotionInit = false;

  const positionCars = () => {
    for (let c = 0; c < 3; c++) {
      if (carMotionInit) {
        carPrevPos[c].copy(carGroups[c].position);
        carPrevQuat[c].copy(carGroups[c].quaternion);
      }
      const d = (state.trackDist - c * 4.35 + spline.total) % spline.total;
      spline.sampleFrame(d, _p, _f, _r, _u);
      carGroups[c].position.copy(_p);
      _basisM.makeBasis(_r, _u, _f);
      carGroups[c].quaternion.setFromRotationMatrix(_basisM);
      carEuler[c].setFromQuaternion(carGroups[c].quaternion, 'YXZ');
      carGroups[c].updateMatrixWorld(true);
      if (!carMotionInit) {
        carPrevPos[c].copy(carGroups[c].position);
        carPrevQuat[c].copy(carGroups[c].quaternion);
      }
    }
    carMotionInit = true;
  };
  positionCars();

  const launchNow = () => {
    if (state.phase === 'boarding') {
      state.phase = 'running';
      state.phaseTime = 0;
      state.trackDist = 0.5;
      state.speed = 9.0;
    }
  };

  const getSeatWorldPose = (seatIndex, out) => {
    const s = seatAnchors[((seatIndex % seatAnchors.length) + seatAnchors.length) % seatAnchors.length];
    s.anchor.getWorldPosition(_posV);
    const eu = carEuler[s.carIdx];
    const q = carGroups[s.carIdx].quaternion;
    out.x = _posV.x;
    out.y = _posV.y;
    out.z = _posV.z;
    out.yaw = eu.y;
    out.pitch = eu.x;
    out.roll = eu.z;
    out.qx = q.x;
    out.qy = q.y;
    out.qz = q.z;
    out.qw = q.w;
    out.sitting = true;
    return true;
  };

  return {
    id: 'coaster_nw',
    group: root,
    seatCount: seatAnchors.length,
    isClimbing: () => state.climbing,
    getSpeed: () => state.speed,
    getSyncedState: () => ({
      phase: state.phase,
      phaseTime: Number(state.phaseTime.toFixed(2)),
      trackDist: Number(state.trackDist.toFixed(2)),
      speed: Number(state.speed.toFixed(2)),
    }),
    applySyncedState(st) {
      if (!st || typeof st !== 'object') return;
      state.phase = st.phase === 'running' ? 'running' : 'boarding';
      state.phaseTime = Number.isFinite(st.phaseTime) ? Math.max(0, st.phaseTime) : 0;
      if (state.phase === 'boarding') {
        state.trackDist = 0;
        state.speed = 0;
      } else {
        const targetDist = Number.isFinite(st.trackDist) ? st.trackDist : state.trackDist;
        let diff = targetDist - state.trackDist;
        const half = spline.total * 0.5;
        if (diff > half) diff -= spline.total;
        if (diff < -half) diff += spline.total;
        state.trackDist = ((state.trackDist + diff * 0.5) % spline.total + spline.total) % spline.total;
        state.speed = Number.isFinite(st.speed) ? Math.max(0, Math.min(80, st.speed)) : 12;
      }
      positionCars();
    },
    launchNow,
    getSeatWorldPose,
    registerRide(registry) {
      if (!registry) return;
      registry.register({
        id: 'coaster_nw',
        kind: 'coaster',
        name: '泉城飞龙过山车',
        seatCount: seatAnchors.length,
        interactRadius: 19,
        deterministicRemoteSnap: true,
        supportsSeatSwitch: true,
        supportsFirstPerson: true,
        supportsLaunch: true,
        canLaunchNow: () => state.phase === 'boarding',
        canBoardNow: () => state.phase === 'boarding',
        getBoardingBlockedReason: () => '过山车正在运行，请等待列车返回站台后乘坐',
        getInteractAnchor(px, _py, pz) {
          const dist = Math.hypot(px - ST_X, pz - ST_Z);
          const waitSec = Math.max(1, Math.ceil(BOARDING_SEC - state.phaseTime));
          const sub = state.phase === 'boarding' ? `站台候车 ${waitSec}s` : '运行中';
          return {
            x: ST_X,
            y: 4.0,
            z: ST_Z,
            dist,
            promptLabel: state.phase === 'boarding'
              ? `按 E 键乘坐「泉城飞龙过山车」（12 座 · ${sub}）`
              : '泉城飞龙过山车运行中，请稍候列车回站',
            actionLabel: '坐过山车',
          };
        },
        getSeatPose: getSeatWorldPose,
        getSeatLabel: (idx) => seatAnchors[idx % seatAnchors.length].label,
        getSpeed: () => state.speed,
        getStatusDetail() {
          if (state.phase === 'boarding') {
            const rem = Math.max(1, Math.ceil(BOARDING_SEC - state.phaseTime));
            return `发车倒计时 ${rem}s（按 Space 立即发车）`;
          }
          return state.climbing ? '链条爬坡登顶中…' : '极速俯冲！按 V 切第一人称';
        },
        onRideAction(action) {
          if (action === 'launch') {
            launchNow();
            return '泉城飞龙过山车即刻发车！';
          }
        },
        getExitPos: () => ({ x: ST_X, y: 2.2, z: ST_Z + 8.5, yaw: 0 }),
      });
    },
    update(dt, nightFactor, remoteSynced = false) {
      archGlowMat.emissiveIntensity = 0.45 + nightFactor * 1.8;
      if (!remoteSynced) {
        if (state.phase === 'boarding') {
          state.phaseTime += dt;
          state.speed = 0;
          state.trackDist = 0;
          state.climbing = false;
          if (state.phaseTime >= BOARDING_SEC) {
            launchNow();
          }
        } else {
          state.phaseTime += dt;
          spline.samplePos(state.trackDist, _p);
          const frac = state.trackDist / spline.total;
          let targetSpd = 12;
          if (frac < 0.27) {
            // 链条爬坡至 27.5m 顶峰
            targetSpd = frac < 0.08 ? 10.5 : 8.8;
            state.climbing = frac >= 0.07 && frac <= 0.25;
          } else if (frac > 0.92) {
            // 回站平稳磁力刹车
            targetSpd = 8.0;
            state.climbing = false;
          } else {
            // 重力势能转换极速俯冲！
            const drop = Math.max(0, 28.0 - _p.y);
            targetSpd = THREE.MathUtils.clamp(Math.sqrt(85 + 2 * 16.5 * drop), 11.5, 31.5);
            state.climbing = false;
          }
          state.speed = THREE.MathUtils.lerp(state.speed, targetSpd, Math.min(1, dt * 4.5));
          state.trackDist += state.speed * dt;
          if (state.trackDist >= spline.total) {
            state.trackDist = 0;
            state.phase = 'boarding';
            state.phaseTime = 0;
            state.speed = 0;
            state.climbing = false;
          }
        }
      } else if (state.phase === 'running') {
        state.trackDist = (state.trackDist + state.speed * dt) % spline.total;
        const frac = state.trackDist / spline.total;
        state.climbing = frac >= 0.07 && frac <= 0.25;
      } else {
        state.climbing = false;
      }
      positionCars();
    },
    queryMovingSurface(px, py, pz, velY, out) {
      if (velY > 2.2) return null;
      for (let c = 0; c < carGroups.length; c++) {
        const cg = carGroups[c];
        const dx0 = px - cg.position.x, dy0 = py - cg.position.y, dz0 = pz - cg.position.z;
        if (dx0 * dx0 + dy0 * dy0 + dz0 * dz0 > 12.0) continue;
        _invQ.copy(cg.quaternion).invert();
        _locV.set(dx0, dy0, dz0).applyQuaternion(_invQ);
        if (Math.abs(_locV.x) <= 1.18 && Math.abs(_locV.z) <= 1.88 && _locV.y >= 0.25 && _locV.y <= 1.55) {
          _locV.y = 0.78;
          _curDeckW.copy(_locV).applyQuaternion(cg.quaternion).add(cg.position);
          _prevDeckW.copy(_locV).applyQuaternion(carPrevQuat[c]).add(carPrevPos[c]);
          out.topY = _curDeckW.y;
          out.dx = _curDeckW.x - _prevDeckW.x;
          out.dz = _curDeckW.z - _prevDeckW.z;
          out.dYaw = 0;
          out.id = `coaster_car_${c}`;
          return out;
        }
      }
      return null;
    },
  };
}

// ====== 4. 彩虹云朵滑滑梯城堡 (-814, 2, -252) · 4 条真实可滑行滑道（直滑竞速 / 波浪 / 360°螺旋），8 并发槽位 ======
function buildSlideChuteMesh(pts, colorHex) {
  const curve = new THREE.CatmullRomCurve3(pts, false);
  const segs = 44;
  const baseGeo = new THREE.TubeGeometry(curve, segs, 0.72, 8, false);
  const mat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.28, metalness: 0.08 });
  const mesh = new THREE.Mesh(baseGeo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return { mesh, curve };
}

function buildRainbowSlideCastle(solidMat, glowMat, collider, snowMeshes) {
  const OX = -720, OZ = -276;
  const root = new THREE.Group();

  // 1) 童趣彩绘体素攀爬城堡（底层通透拱廊 + 宽阔可步行阶梯直登 10m 彩虹云朵顶台！）
  const v = new Vox();
  const g = new Vox();
  v.box(-5, 0, -5, 5, 1, 5, C.STONE);
  // 四角彩色塔柱（中心保留通透玩乐空间）
  for (const [px, pz] of [[-4, -4], [4, -4], [-4, 4], [4, 4]]) {
    v.box(px, 2, pz, px, 8, pz, (x, y) => ((y & 1) ? C.WALL_W : C.ORANGE));
    v.set(px, 9, pz, C.GOLD);
  }
  // 8m 高空彩虹观景滑梯出发大平台 + 彩色矮护栏（三侧滑梯口留空！）
  v.box(-5, 8, -5, 5, 8, 5, (x, y, z) => {
    const pal = [C.PINK, C.YELLOW, C.BLUE_L, C.GREEN_L, C.PURPLE];
    return pal[Math.abs(x + z) % pal.length];
  });
  for (let i = -5; i <= 5; i += 2) {
    if (Math.abs(i) > 2) v.set(i, 9, -5, C.MARBLE).set(i, 9, 5, C.MARBLE);
    if (Math.abs(i) > 2) v.set(-5, 9, i, C.MARBLE).set(5, 9, i, C.MARBLE);
  }
  // 西侧 (-X) 宽阔可步行彩色阶梯：每级上升 1m，最后一阶平顺衔接 8m 顶台。
  // 体素高度从 1 格开始逐级增加，不能从 2m 高的“墙面”起步。
  for (let step = 0; step < 8; step++) {
    v.box(-13 + step, 0, -2, -13 + step, step, 2, (step & 1) ? C.WOOD_L : C.YELLOW);
  }
  // 顶部可爱白色云朵装饰亭顶
  v.box(-2, 9, -2, 2, 11, 2, (x, y, z) => (Math.abs(x) === 2 && Math.abs(z) === 2 ? C.RED : C.WALL_W));
  v.box(-3, 12, -3, 3, 12, 3, C.PINK);
  v.box(-2, 13, -2, 2, 13, 2, C.YELLOW);
  v.box(-1, 14, -1, 1, 14, 1, C.BLUE_L);
  g.set(-4, 9, 4, C.GLOW_WARM).set(4, 9, 4, C.GLOW_WARM).set(-4, 9, -4, C.GLOW_WARM).set(4, 9, -4, C.GLOW_WARM);

  const castleGrp = placeVox(v, g, solidMat, glowMat, OX, 2, OZ, collider, snowMeshes, 4);
  const sign = createSignboard({ title: '彩虹滑滑梯城堡', subtitle: '直滑·波浪·螺旋多人同滑', width: 5.0, height: 1.55, bgColor: '#254a78' });
  sign.position.set(0.5, 5.2, 6.25);
  castleGrp.add(sign);
  root.add(castleGrp);

  // 单向踏步补偿：角色脚底会始终贴住真实彩阶高度，避免斜向移动跨格时掉落或抖动。
  // 这些踏板不阻挡玩家从下方跳起；最终仍由阶梯与平台本体负责实体碰撞。
  for (let step = 0; step < 8; step++) {
    collider.addCanopyPad(OX - 12.5 + step, 3 + step, OZ, 0.78);
  }

  // 2) 4 条实景 3D 滑道样条（本地坐标叠加 OX, OZ）
  const laneSpecs = [
    {
      name: '竞速直滑道·左',
      color: 0xff595e,
      speedMin: 8.2,
      speedMax: 15.0,
      pts: [
        new THREE.Vector3(OX - 2.0, 10.6, OZ + 5.2),
        new THREE.Vector3(OX - 2.0, 8.2, OZ + 8.8),
        new THREE.Vector3(OX - 2.0, 5.1, OZ + 13.0),
        new THREE.Vector3(OX - 2.0, 2.75, OZ + 17.5),
        new THREE.Vector3(OX - 2.0, 2.35, OZ + 20.2),
      ],
    },
    {
      name: '竞速直滑道·右',
      color: 0xffca3a,
      speedMin: 8.2,
      speedMax: 15.0,
      pts: [
        new THREE.Vector3(OX + 1.8, 10.6, OZ + 5.2),
        new THREE.Vector3(OX + 1.8, 8.2, OZ + 8.8),
        new THREE.Vector3(OX + 1.8, 5.1, OZ + 13.0),
        new THREE.Vector3(OX + 1.8, 2.75, OZ + 17.5),
        new THREE.Vector3(OX + 1.8, 2.35, OZ + 20.2),
      ],
    },
    {
      name: '彩虹波浪滑道',
      color: 0x38bdf8,
      speedMin: 7.4,
      speedMax: 13.8,
      pts: [
        new THREE.Vector3(OX + 5.2, 10.6, OZ + 0.5),
        new THREE.Vector3(OX + 9.2, 8.2, OZ + 1.5),
        new THREE.Vector3(OX + 12.6, 8.5, OZ + 2.8),
        new THREE.Vector3(OX + 16.0, 5.4, OZ + 4.0),
        new THREE.Vector3(OX + 19.2, 5.6, OZ + 5.0),
        new THREE.Vector3(OX + 22.8, 2.8, OZ + 6.2),
        new THREE.Vector3(OX + 25.5, 2.35, OZ + 7.2),
      ],
    },
    {
      name: '360°炫彩螺旋滑梯',
      color: 0xc084fc,
      speedMin: 6.8,
      speedMax: 12.2,
      pts: (() => {
        const arr = [];
        const cx = OX + 4.5, cz = OZ - 8.5;
        const turns = 1.45;
        const steps = 16;
        for (let i = 0; i <= steps; i++) {
          const f = i / steps;
          const ang = Math.PI * 0.65 + f * Math.PI * 2 * turns;
          const rad = 4.2 + f * 1.4;
          const y = 10.6 - f * 8.25;
          arr.push(new THREE.Vector3(cx + Math.cos(ang) * rad, y, cz + Math.sin(ang) * rad));
        }
        return arr;
      })(),
    },
  ];

  const lanes = laneSpecs.map((spec) => {
    const built = buildSlideChuteMesh(spec.pts, spec.color);
    built.mesh.userData.noStaticBatch = true;
    root.add(built.mesh);
    // 底部彩色安全落地软垫
    const endPt = spec.pts[spec.pts.length - 1];
    const matMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(1.75, 1.85, 0.26, 12),
      new THREE.MeshStandardMaterial({ color: spec.color, roughness: 0.7 }),
    );
    matMesh.position.set(endPt.x, 2.13, endPt.z);
    matMesh.userData.noStaticBatch = true;
    root.add(matMesh);
    // 为滑道外顶面注册单向可踩踏踏板，玩家既可顺着滑道管顶往上爬/跑酷，也可从城堡顶台滑道口直接走进自动滑下！
    const padSamples = Math.max(8, Math.ceil(built.curve.getLength() / 1.8));
    const padP = new THREE.Vector3();
    for (let pi = 0; pi <= padSamples; pi++) {
      built.curve.getPointAt(pi / padSamples, padP);
      collider.addCanopyPad(padP.x, padP.y + 0.72, padP.z, 0.88);
    }
    return {
      ...spec,
      curve: built.curve,
      len: built.curve.getLength(),
      entry: spec.pts[0],
      exit: endPt,
    };
  });

  // 8 个并发滑行槽位（每条滑道 2 个独立进度槽，支持最多 8 人同时快乐滑行！）
  const slots = Array.from({ length: lanes.length * 2 }, (_, idx) => ({
    laneIdx: Math.floor(idx / 2),
    active: false,
    progress: 0,
    speed: 8,
  }));
  const _sp = new THREE.Vector3();
  const _st = new THREE.Vector3();

  const getSeatWorldPose = (seatIndex, out) => {
    const slot = slots[((seatIndex % slots.length) + slots.length) % slots.length];
    const lane = lanes[slot.laneIdx];
    const u = Math.max(0, Math.min(1, slot.progress));
    lane.curve.getPointAt(u, _sp);
    lane.curve.getTangentAt(u, _st);
    out.x = _sp.x;
    out.y = _sp.y + 0.55;
    out.z = _sp.z;
    out.yaw = Math.atan2(_st.x, _st.z);
    out.pitch = -Math.asin(THREE.MathUtils.clamp(_st.y, -0.75, 0.75)) * 0.55;
    out.roll = 0;
    out.sitting = true;
    return true;
  };
  return {
    id: 'slide_nw',
    group: root,
    seatCount: slots.length,
    getSeatWorldPose,
    // 玩家自己爬上城堡顶台并走进/跳进任意滑道入口时，自动触发对应滑道一冲而下（无需按 E！）
    findAutoSlideLane(px, py, pz) {
      if (py < 8.8 || py > 12.4) return -1;
      let bestIdx = -1;
      let bestD = 1.65;
      for (let i = 0; i < lanes.length; i++) {
        const e = lanes[i].entry;
        const d = Math.hypot(px - e.x, pz - e.z);
        if (d < bestD) {
          bestD = d;
          bestIdx = i;
        }
      }
      return bestIdx;
    },
    registerRide(registry) {
      if (!registry) return;
      registry.register({
        id: 'slide_nw',
        kind: 'slide',
        name: '彩虹滑滑梯城堡',
        seatCount: slots.length,
        interactRadius: 19,
        deterministicRemoteSnap: false, // 每位滑行者独立起始时间，远端按快照丝滑同步滑下
        supportsSeatSwitch: true,
        getInteractAnchor(px, py, pz) {
          const distBase = Math.hypot(px - OX, pz - OZ);
          let bestLane = 0;
          let bestD = Infinity;
          for (let i = 0; i < lanes.length; i++) {
            const d = Math.hypot(px - lanes[i].entry.x, py - lanes[i].entry.y, pz - lanes[i].entry.z);
            if (d < bestD) { bestD = d; bestLane = i; }
          }
          const nearTop = bestD < 8.5;
          const dist = nearTop ? bestD : distBase;
          return {
            x: nearTop ? lanes[bestLane].entry.x : OX,
            y: nearTop ? lanes[bestLane].entry.y : 3.5,
            z: nearTop ? lanes[bestLane].entry.z : OZ,
            dist,
            preferredSeat: nearTop ? bestLane * 2 : undefined,
            promptLabel: nearTop
              ? `按 E 键从「${lanes[bestLane].name}」一冲而下！（可多人竞速同滑）`
              : '走西侧彩色台阶登顶后进入滑道（到达滑道口自动滑下，也可按 E 直接体验）',
            actionLabel: '玩滑滑梯',
          };
        },
        pickPreferredSeat(occupied, px, py, pz, preferredSeat) {
          if (typeof preferredSeat === 'number') {
            const laneIdx = Math.floor(preferredSeat / 2);
            for (const cand of [laneIdx * 2, laneIdx * 2 + 1]) {
              if (!occupied.has(cand)) return cand;
            }
          }
          // 优先选最近滑道空槽，方便双人并排竞速
          const order = lanes.map((l, i) => ({
            i,
            d: Math.hypot(px - l.entry.x, py - l.entry.y, pz - l.entry.z),
          })).sort((a, b) => a.d - b.d);
          for (const o of order) {
            for (const cand of [o.i * 2, o.i * 2 + 1]) {
              if (!occupied.has(cand)) return cand;
            }
          }
          return -1;
        },
        onSeatBoarded(seatIndex) {
          const slot = slots[seatIndex % slots.length];
          if (!slot) return;
          slot.active = true;
          slot.progress = 0.01;
          slot.speed = lanes[slot.laneIdx].speedMin;
        },
        onSeatVacated(seatIndex) {
          const slot = slots[seatIndex % slots.length];
          if (!slot) return;
          slot.active = false;
          slot.progress = 0;
        },
        isSeatFinished(seatIndex) {
          const slot = slots[seatIndex % slots.length];
          return !!(slot && slot.active && slot.progress >= 0.995);
        },
        getSeatPose: getSeatWorldPose,
        getSeatLabel: (idx) => lanes[slots[idx % slots.length].laneIdx].name,
        getSpeed: () => 11.5,
        getExitPos(seatIndex) {
          const slot = slots[seatIndex % slots.length];
          const lane = lanes[slot.laneIdx];
          lane.curve.getTangentAt(1, _st);
          return {
            x: lane.exit.x + _st.x * 1.4,
            y: 2.2,
            z: lane.exit.z + _st.z * 1.4,
            yaw: Math.atan2(_st.x, _st.z),
          };
        },
      });
    },
    update(dt) {
      for (let i = 0; i < slots.length; i++) {
        const slot = slots[i];
        if (!slot.active || slot.progress >= 1) continue;
        const lane = lanes[slot.laneIdx];
        slot.speed = Math.min(lane.speedMax, slot.speed + 5.2 * dt);
        slot.progress = Math.min(1, slot.progress + (slot.speed * dt) / Math.max(8, lane.len));
      }
    },
  };
}

// ====== 5. 明湖海盗船 (-816, 2, -206) · 8 人面对面高空龙舟大摆船 ======
function buildPirateShip(solidMat, glowMat, collider, snowMeshes) {
  const OX = -776, OZ = -206;
  const root = new THREE.Group();

  // 双 A 字红金龙门架底座 + 登船站台（南侧增设登台石阶，方便步行/轻跳直登）
  const v = new Vox();
  const g = new Vox();
  v.box(-6, 0, -5, 6, 1, 5, (x, y) => (y === 1 ? C.WOOD_L : C.STONE));
  v.box(-3, 0, 6, 3, 0, 6, C.STONE);
  for (let y = 2; y <= 14; y++) {
    const spread = Math.max(1, Math.round(5 - (y - 2) * 0.36));
    v.set(-spread, y, -4, C.RED).set(spread, y, -4, C.RED);
    v.set(-spread, y, 4, C.RED).set(spread, y, 4, C.RED);
  }
  v.box(-1, 14, -5, 1, 15, 5, C.GOLD);
  g.set(-5, 2, 5, C.LANTERN).set(5, 2, 5, C.LANTERN);

  const baseGrp = placeVox(v, g, solidMat, glowMat, OX, 2, OZ, collider, snowMeshes, 2);
  const sign = createSignboard({ title: '明湖海盗船', subtitle: '8座龙舟摇摆', width: 4.2, height: 1.4, bgColor: '#4a1814' });
  sign.position.set(0.5, 2.75, 6.25);
  baseGrp.add(sign);
  root.add(baseGrp);

  // 动态大摆船体（围绕顶部轴 Y=16.5m 摆动，最大 ±58°！）
  const pivot = new THREE.Group();
  pivot.userData.noStaticBatch = true;
  pivot.position.set(OX, 16.5, OZ);

  const armMat = new THREE.MeshStandardMaterial({ color: 0xf0c24b, roughness: 0.35, metalness: 0.6 });
  const armParts = [
    new THREE.CylinderGeometry(0.16, 0.16, 10.5, 6).translate(-2.2, -5.2, -1.6),
    new THREE.CylinderGeometry(0.16, 0.16, 10.5, 6).translate(2.2, -5.2, -1.6),
    new THREE.CylinderGeometry(0.16, 0.16, 10.5, 6).translate(-2.2, -5.2, 1.6),
    new THREE.CylinderGeometry(0.16, 0.16, 10.5, 6).translate(2.2, -5.2, 1.6),
  ];
  pivot.add(new THREE.Mesh(mergeSimpleGeos(armParts), armMat));
  for (const p of armParts) p.dispose();

  const hullParts = [
    new THREE.BoxGeometry(10.6, 1.2, 3.2).translate(0, -10.5, 0),
    new THREE.BoxGeometry(12.2, 0.9, 2.4).translate(0, -9.6, 0),
    new THREE.BoxGeometry(1.4, 2.2, 1.2).translate(-6.4, -8.8, 0), // 左翘龙头
    new THREE.BoxGeometry(1.4, 2.2, 1.2).translate(6.4, -8.8, 0),  // 右翘龙尾
  ];
  const hullMat = new THREE.MeshStandardMaterial({ color: 0x9b2226, roughness: 0.45 });
  pivot.add(new THREE.Mesh(mergeSimpleGeos(hullParts), hullMat));
  for (const p of hullParts) p.dispose();

  const seatDefs = [
    { x: -4.2, z: -0.78, yaw: Math.PI / 2, label: '左端1排前' },
    { x: -4.2, z: 0.78, yaw: Math.PI / 2, label: '左端1排后' },
    { x: -1.8, z: -0.78, yaw: Math.PI / 2, label: '左中2排前' },
    { x: -1.8, z: 0.78, yaw: Math.PI / 2, label: '左中2排后' },
    { x: 1.8, z: -0.78, yaw: -Math.PI / 2, label: '右中3排前' },
    { x: 1.8, z: 0.78, yaw: -Math.PI / 2, label: '右中3排后' },
    { x: 4.2, z: -0.78, yaw: -Math.PI / 2, label: '右端4排前' },
    { x: 4.2, z: 0.78, yaw: -Math.PI / 2, label: '右端4排后' },
  ];
  const seatAnchors = seatDefs.map((sd) => {
    const a = new THREE.Object3D();
    a.position.set(sd.x, -9.55, sd.z);
    pivot.add(a);
    return { anchor: a, ...sd };
  });
  root.add(pivot);

  let curSwing = 0;
  let prevSwing = 0;
  let curSpeed = 0;
  const _tmpV = new THREE.Vector3();
  const getSeatWorldPose = (seatIndex, out) => {
    const s = seatAnchors[((seatIndex % seatAnchors.length) + seatAnchors.length) % seatAnchors.length];
    s.anchor.getWorldPosition(_tmpV);
    out.x = _tmpV.x;
    out.y = _tmpV.y;
    out.z = _tmpV.z;
    out.yaw = s.yaw;
    out.pitch = s.yaw > 0 ? -curSwing : curSwing;
    out.roll = 0;
    out.sitting = true;
    return true;
  };
  const canBoardNow = () => Math.abs(curSwing) <= 0.22;

  return {
    id: 'pirate_nw',
    group: root,
    seatCount: seatAnchors.length,
    getSeatWorldPose,
    registerRide(registry) {
      if (!registry) return;
      registry.register({
        id: 'pirate_nw',
        kind: 'pirate',
        name: '明湖海盗船',
        seatCount: seatAnchors.length,
        interactRadius: 15,
        deterministicRemoteSnap: true,
        supportsSeatSwitch: true,
        canBoardNow,
        getBoardingBlockedReason: () => '海盗船正在高速摆动，请等船身回到登船平台后再上船',
        getInteractAnchor(px, _py, pz) {
          const dist = Math.hypot(px - OX, pz - OZ);
          return {
            x: OX,
            y: 4.0,
            z: OZ,
            dist,
            promptLabel: canBoardNow()
              ? '按 E 键登上「明湖海盗船」（已平稳停靠，可体验高空失重！）'
              : '明湖海盗船摆幅较大，请等待船身靠近登船平台',
            actionLabel: '坐海盗船',
          };
        },
        getSeatPose: getSeatWorldPose,
        getSeatLabel: (idx) => seatAnchors[idx % seatAnchors.length].label,
        getSpeed: () => curSpeed,
        getExitPos: () => ({ x: OX, y: 2.2, z: OZ + 8.5, yaw: 0 }),
      });
    },
    update(t) {
      // 28 秒周期由缓到激再缓的真实摇摆包络，联机全员时钟确定同步
      const env = 0.25 + 0.75 * (0.5 - 0.5 * Math.cos(t * 0.224));
      const maxAngle = 1.02 * env; // 最大约 ±58°
      const nextSwing = Math.sin(t * 1.48) * maxAngle;
      curSpeed = Math.abs(Math.cos(t * 1.48) * maxAngle * 1.48 * 10.2);
      prevSwing = curSwing;
      curSwing = nextSwing;
      pivot.rotation.z = curSwing;
      pivot.updateMatrixWorld(true);
    },
    queryMovingSurface(px, py, pz, velY, out) {
      if (velY > 2.2 || Math.abs(px - OX) > 12.5 || Math.abs(pz - OZ) > 2.4) return null;
      const dx0 = px - OX;
      const dy0 = py - 16.5;
      const c = Math.cos(-curSwing), s = Math.sin(-curSwing);
      const lx = dx0 * c - dy0 * s;
      const ly = dx0 * s + dy0 * c;
      const lz = pz - OZ;
      if (Math.abs(lx) <= 5.8 && Math.abs(lz) <= 1.65 && ly >= -10.55 && ly <= -8.65) {
        const deckLY = -9.85;
        const cCur = Math.cos(curSwing), sCur = Math.sin(curSwing);
        const cPrev = Math.cos(prevSwing), sPrev = Math.sin(prevSwing);
        const curWX = OX + lx * cCur - deckLY * sCur;
        const curWY = 16.5 + lx * sCur + deckLY * cCur;
        const prevWX = OX + lx * cPrev - deckLY * sPrev;
        out.topY = curWY;
        out.dx = curWX - prevWX;
        out.dz = 0;
        out.dYaw = 0;
        out.id = 'pirate_hull';
        return out;
      }
      return null;
    },
  };
}

// ====== 6. 亲子互动广场：4 座双人秋千 (-790, 2, -196) + 3 座彩色弹跳蹦床 ======
function buildSwingsAndTrampolines(solidMat, collider, snowMeshes) {
  const OX = -780, OZ = -182;
  const root = new THREE.Group();

  // 双跨 4 座秋千红木架
  const v = new Vox();
  v.box(-5, 0, -2, 5, 0, 2, C.STONE);
  for (const px of [-5, 0, 5]) {
    v.box(px, 1, -2, px, 2, -2, C.WOOD).box(px, 1, 2, px, 2, 2, C.WOOD);
    v.box(px, 3, -1, px, 4, -1, C.WOOD).box(px, 3, 1, px, 4, 1, C.WOOD);
    v.box(px, 5, 0, px, 6, 0, C.RED);
  }
  v.box(-5, 6, 0, 5, 6, 0, C.GOLD);
  root.add(placeVox(v, null, solidMat, null, OX, 2, OZ, collider, snowMeshes, 6));

  const ropeMat = new THREE.MeshStandardMaterial({ color: 0xf4e4c1, roughness: 0.7 });
  const seatMat = new THREE.MeshStandardMaterial({ color: 0xff8fab, roughness: 0.5 });
  const seatXs = [-3.6, -1.4, 1.4, 3.6];
  const swingPivots = [];
  const seatAnchors = [];
  for (let i = 0; i < seatXs.length; i++) {
    const pv = new THREE.Group();
    pv.userData.noStaticBatch = true;
    pv.position.set(OX + seatXs[i], 8.1, OZ + 0.5);
    const ropeL = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 4.4, 5), ropeMat);
    ropeL.position.set(-0.42, -2.2, 0);
    const ropeR = ropeL.clone();
    ropeR.position.x = 0.42;
    const plank = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.14, 0.62), seatMat);
    plank.position.set(0, -4.4, 0);
    const anchor = new THREE.Object3D();
    anchor.position.set(0, -4.25, 0);
    pv.add(ropeL, ropeR, plank, anchor);
    root.add(pv);
    swingPivots.push({
      pv,
      phase: i * 1.35,
      angle: 0,
      anchor,
      prev: new THREE.Vector3(OX + seatXs[i], 3.85, OZ + 0.5),
      cur: new THREE.Vector3(OX + seatXs[i], 3.85, OZ + 0.5),
    });
    seatAnchors.push({ anchor, idx: i, label: `${i + 1}号欢乐秋千` });
  }

  // 3 座彩色弹跳蹦床（踩上即触发 2.5 倍高空弹跳，多人天然同跳！）
  const trampolineSpecs = [
    { x: -776, z: -196, color: 0xff595e },
    { x: -782, z: -208, color: 0x38bdf8 },
    { x: -772, z: -207, color: 0x8ac926 },
  ];
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xffd166, roughness: 0.45 });
  const trampolines = trampolineSpecs.map((sp) => {
    const tg = new THREE.Group();
    tg.userData.noStaticBatch = true;
    tg.position.set(sp.x, 2.0, sp.z);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(2.35, 0.24, 8, 20), rimMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.68;
    const matMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(2.25, 2.25, 0.2, 16),
      new THREE.MeshStandardMaterial({ color: sp.color, roughness: 0.6 }),
    );
    matMesh.position.y = 0.62;
    const legGeo = new THREE.CylinderGeometry(0.1, 0.1, 0.65, 6);
    const legParts = [];
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      legParts.push(legGeo.clone().translate(Math.cos(a) * 2.2, 0.32, Math.sin(a) * 2.2));
    }
    legGeo.dispose();
    const legs = new THREE.Mesh(mergeSimpleGeos(legParts), rimMat);
    for (const lp of legParts) lp.dispose();
    tg.add(rim, matMesh, legs);
    root.add(tg);
    return {
      x: sp.x,
      y: 2.75,
      z: sp.z,
      r: 2.35,
      matMesh,
      bounceTimer: 0,
      triggerBounce() {
        this.bounceTimer = 0.45;
      },
    };
  });

  const _tmpV = new THREE.Vector3();
  const getSeatWorldPose = (seatIndex, out) => {
    const s = seatAnchors[((seatIndex % seatAnchors.length) + seatAnchors.length) % seatAnchors.length];
    s.anchor.getWorldPosition(_tmpV);
    out.x = _tmpV.x;
    out.y = _tmpV.y;
    out.z = _tmpV.z;
    out.yaw = 0;
    out.pitch = swingPivots[s.idx].angle * 0.6;
    out.roll = 0;
    out.sitting = true;
    return true;
  };
  const canBoardNow = (seatIndex = -1) => {
    if (seatIndex >= 0 && seatIndex < swingPivots.length) {
      return Math.abs(swingPivots[seatIndex].angle) <= 0.18;
    }
    return swingPivots.some((sp) => Math.abs(sp.angle) <= 0.18);
  };

  return {
    id: 'swing_nw',
    group: root,
    trampolines,
    seatCount: seatAnchors.length,
    getSeatWorldPose,
    registerRide(registry) {
      if (!registry) return;
      registry.register({
        id: 'swing_nw',
        kind: 'swing',
        name: '欢乐四人秋千',
        seatCount: seatAnchors.length,
        interactRadius: 11,
        deterministicRemoteSnap: true,
        supportsSeatSwitch: true,
        canBoardNow,
        getBoardingBlockedReason: () => '秋千仍在高位摆动，请等座板回到较低位置后乘坐',
        getInteractAnchor(px, _py, pz) {
          const dist = Math.hypot(px - OX, pz - OZ);
          return {
            x: OX,
            y: 3.0,
            z: OZ,
            dist,
            promptLabel: canBoardNow()
              ? '按 E 键坐上「欢乐四人秋千」（座板已回到安全高度！）'
              : '欢乐四人秋千摆动中，请等待座板回到较低位置',
            actionLabel: '荡秋千',
          };
        },
        pickPreferredSeat(occupied) {
          for (let i = 0; i < swingPivots.length; i++) {
            if (!occupied.has(i) && canBoardNow(i)) return i;
          }
          return -1;
        },
        getSeatPose: getSeatWorldPose,
        getSeatLabel: (idx) => seatAnchors[idx % seatAnchors.length].label,
        getSpeed: () => 3.5,
        getExitPos: () => ({ x: OX, y: 2.2, z: OZ + 4.5, yaw: 0 }),
      });
    },
    update(dt, t) {
      for (let i = 0; i < swingPivots.length; i++) {
        const sp = swingPivots[i];
        sp.angle = Math.sin(t * 2.1 + sp.phase) * 0.52;
        sp.pv.rotation.x = sp.angle;
        sp.pv.updateMatrixWorld(true);
        sp.prev.copy(sp.cur);
        sp.anchor.getWorldPosition(sp.cur);
      }
      for (let i = 0; i < trampolines.length; i++) {
        const tr = trampolines[i];
        if (tr.bounceTimer > 0) {
          tr.bounceTimer = Math.max(0, tr.bounceTimer - dt);
          tr.matMesh.position.y = 0.62 - Math.sin((tr.bounceTimer / 0.45) * Math.PI * 2) * 0.24;
        } else {
          tr.matMesh.position.y = 0.62;
        }
      }
    },
    queryMovingSurface(px, py, pz, velY, out) {
      if (velY > 1.8 || Math.abs(px - OX) > 6.5 || Math.abs(pz - OZ) > 4.2) return null;
      for (let i = 0; i < swingPivots.length; i++) {
        const sp = swingPivots[i];
        if (Math.abs(px - sp.cur.x) <= 0.72 && Math.abs(pz - sp.cur.z) <= 0.58 && py >= sp.cur.y - 0.62 && py <= sp.cur.y + 0.55) {
          out.topY = sp.cur.y;
          out.dx = sp.cur.x - sp.prev.x;
          out.dz = sp.cur.z - sp.prev.z;
          out.dYaw = 0;
          out.id = `swing_plank_${i}`;
          return out;
        }
      }
      return null;
    },
  };
}

// ====== 7. 游乐园南入口彩门 (-794, 2, -172) + 「泉水叮铛车站 · 游乐园」候车亭 (-774, 2, -176) ======
function buildWelcomeArchAndDingdangStop(solidMat, glowMat, collider, snowMeshes) {
  const root = new THREE.Group();

  // A) 游乐园迎宾彩门 (-794, 2, -172)
  const archV = new Vox();
  const archG = new Vox();
  for (const sx of [-5, 5]) {
    archV.box(sx - 1, 0, -1, sx + 1, 1, 1, C.MARBLE);
    archV.box(sx, 2, 0, sx, 7, 0, (x, y) => ((y & 1) ? C.RED : C.GOLD));
    archG.set(sx, 7, 1, C.LANTERN);
  }
  archV.box(-6, 8, -1, 6, 8, 1, C.PINK);
  archV.box(-5, 9, -1, 5, 9, 1, C.YELLOW);
  archV.box(-3, 10, 0, 3, 10, 0, C.BLUE_L);
  archG.set(-4, 9, 2, C.GLOW_WARM).set(0, 10, 1, C.GLOW_WARM).set(4, 9, 2, C.GLOW_WARM);
  const archGrp = placeVox(archV, archG, solidMat, glowMat, -786, 2, -162, collider, snowMeshes, 8);
  const archSignF = createSignboard({ title: '大明湖游乐园', subtitle: '欢乐多人同玩', width: 5.4, height: 1.7, bgColor: '#4c1d5e' });
  archSignF.position.set(0.5, 7.2, 1.35);
  const archSignB = createSignboard({ title: '泉城欢乐园', width: 4.8, height: 1.5, bgColor: '#4c1d5e' });
  archSignB.position.set(0.5, 7.2, -1.35);
  archSignB.rotation.y = Math.PI;
  archGrp.add(archSignF, archSignB);
  root.add(archGrp);

  // B) 「泉水叮铛车站 · 游乐园站」复古绿金候车亭 (-774, 2, -176，距环湖路 11m 零侵占！)
  const stopV = new Vox();
  const stopG = new Vox();
  stopV.box(-3, 0, -2, 3, 0, 2, C.STONE);
  for (const px of [-3, 3]) {
    stopV.box(px, 1, -2, px, 4, -2, C.GREEN);
    stopV.box(px, 1, 2, px, 4, 2, C.GREEN);
  }
  stopV.box(-2, 1, -1, 2, 1, -1, C.WOOD_L); // 候车木长椅
  stopV.box(-4, 5, -3, 4, 5, 3, C.GREEN);
  stopV.box(-3, 6, -2, 3, 6, 2, C.GOLD);
  stopG.set(-3, 4, 2, C.GLOW_WARM).set(3, 4, 2, C.GLOW_WARM);
  const stopGrp = placeVox(stopV, stopG, solidMat, glowMat, -774, 2, -176, collider, snowMeshes, 5);
  const stopSign = createSignboard({ title: '泉水叮铛车站', subtitle: '游乐园站 · 按F/E上车', width: 4.4, height: 1.35, bgColor: '#164d3e' });
  stopSign.position.set(0.5, 4.35, 3.25);
  stopGrp.add(stopSign);
  root.add(stopGrp);

  // 注册候车亭木长椅为可坐席位（长椅体素顶面位于世界 Y=4.0，坐姿锚点稳落其上 0 穿模）
  collider.addSeat({
    id: 'seat_dingdang_playground_stop',
    type: 'bench',
    label: '🚃 按 E 键在「泉水叮铛车站」候车长椅歇脚等车',
    x: -773.5,
    y: 4.02,
    z: -176.5,
    yaw: 0,
    interactRadius: 4.2,
  });

  return root;
}

export function buildNorthwestPlayground(scene, solidMat, glowMat, collider, snowMeshes) {
  const group = new THREE.Group();
  group.name = 'northwest_playground';

  const ferris = buildFerrisWheel2(solidMat, glowMat, collider, snowMeshes);
  const carousel = buildCarousel2(solidMat, collider, snowMeshes);
  const coaster = buildRollerCoaster(solidMat, glowMat, collider, snowMeshes);
  const slide = buildRainbowSlideCastle(solidMat, glowMat, collider, snowMeshes);
  const pirate = buildPirateShip(solidMat, glowMat, collider, snowMeshes);
  const swings = buildSwingsAndTrampolines(solidMat, collider, snowMeshes);
  const archAndStop = buildWelcomeArchAndDingdangStop(solidMat, glowMat, collider, snowMeshes);

  group.add(
    ferris.group,
    carousel.group,
    coaster.group,
    slide.group,
    pirate.group,
    swings.group,
    archAndStop,
  );
  scene.add(group);

  const _surfCand = { topY: 0, dx: 0, dz: 0, dYaw: 0, id: '' };
  const _surfBest = { topY: 0, dx: 0, dz: 0, dYaw: 0, id: '' };

  return {
    group,
    ferris,
    carousel,
    coaster,
    slide,
    pirate,
    swings,
    trampolines: swings.trampolines,
    isInPlaygroundZone(px, pz) {
      return px >= -855 && px <= -625 && pz >= -395 && pz <= -160;
    },
    queryMovingSurface(px, py, pz, velY) {
      if (px < -850 || px > -625 || pz < -390 || pz > -165) return null;
      let hasBest = false;
      const providers = [carousel, ferris, pirate, coaster, swings];
      for (let i = 0; i < providers.length; i++) {
        const res = providers[i].queryMovingSurface?.(px, py, pz, velY, _surfCand);
        if (res && (!hasBest || res.topY > _surfBest.topY)) {
          _surfBest.topY = res.topY;
          _surfBest.dx = res.dx;
          _surfBest.dz = res.dz;
          _surfBest.dYaw = res.dYaw;
          _surfBest.id = res.id;
          hasBest = true;
        }
      }
      return hasBest ? _surfBest : null;
    },
    findAutoSlideLane(px, py, pz) {
      return slide.findAutoSlideLane(px, py, pz);
    },
    registerRides(registry) {
      ferris.registerRide(registry);
      carousel.registerRide(registry);
      coaster.registerRide(registry);
      slide.registerRide(registry);
      pirate.registerRide(registry);
      swings.registerRide(registry);
    },
    update(dt, simTime, nightFactor, remoteCoasterSynced = false, focusPos = null) {
      // 远超雾距（>620m，距游乐园边缘 >500m）时隐藏未合批的 85 个动态游乐设施网格并跳过远距矩阵更新，零视觉损失立省 ~85 DrawCall！
      if (focusPos) {
        const dx = focusPos.x - (-765);
        const dz = focusPos.z - (-260);
        const far = dx * dx + dz * dz > 620 * 620;
        if (group.visible === far) {
          group.visible = !far;
        }
        if (far) {
          if (remoteCoasterSynced) coaster.update(dt, nightFactor, remoteCoasterSynced);
          return;
        }
      } else if (!group.visible) {
        group.visible = true;
      }
      ferris.update(simTime, nightFactor);
      carousel.update(simTime, nightFactor);
      coaster.update(dt, nightFactor, remoteCoasterSynced);
      slide.update(dt);
      pirate.update(simTime);
      swings.update(dt, simTime);
    },
  };
}

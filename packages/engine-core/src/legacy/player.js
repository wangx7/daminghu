// 主角团团 3.0 控制器：
// - 开体素直升机（G / 双击空格）：真实加速度最高 65 m/s、机身俯仰倾斜、高速旋翼与尾桨
// - 空中跳伞（高空按 G / 双击空格）：头顶打开彩色体素降落伞，WASD 自由调整降落方位，落地自动收伞
// - 开体素敞篷小跑车（R 键）：真实加速度最高 48 m/s、转轮/刹车红尾灯/夜景前照灯/尾气尘土
// - 全局 3D 体素碰撞（可爬超然楼、飞落任意建筑屋顶）+ 下水自动游泳 + 划船（E）+ 观光车（F）
import * as THREE from 'three';
import { Vox, Bits, charMaterial } from './voxel/vox.js';
import { tuan } from './voxel/cast.js';
import {
  sampleTerrain, getBridgeHeight, getWaterSignedDist, getWaterPushDir, DOCKS, WORLD,
} from './map_data.js';

// 1. 升级版 4 人古风游湖小木船（宽敞内舱可乘 1 船长 + 3 好友，薄荷青绿船底 + 奶白船舷 + 暖原木三排坐板 + 双木桨！）
function buildRowboat(solidMat) {
  const v = new Vox();
  const HULL_MINT = 0x4da89b, HULL_WHITE = 0xf4f1ea, WOOD = 0xa86b38, WOOD_D = 0x7c4a24, GOLD = 0xe9b949;
  for (let z = -5; z <= 5; z++) {
    const az = Math.abs(z);
    const hw = az === 5 ? 0 : (az === 4 ? 1 : 2);
    for (let x = -hw; x <= hw; x++) {
      v.set(x, 0, z, HULL_MINT);
      if (Math.abs(x) === hw || az >= 4) {
        v.set(x, 1, z, HULL_MINT);
        v.set(x, 2, z, HULL_WHITE);
      } else {
        v.set(x, 1, z, ((x + z) & 1) ? WOOD : WOOD_D);
      }
    }
  }
  v.box(-1, 1, -3, 1, 1, -3, WOOD).box(-1, 1, 0, 1, 1, 0, WOOD).box(-1, 1, 2, 1, 1, 2, WOOD);
  v.set(0, 3, 5, GOLD).set(0, 3, -5, GOLD);

  const group = new THREE.Group();
  const boatMesh = v.mesh(solidMat, 0.02);
  boatMesh.scale.setScalar(0.55);
  boatMesh.position.set(-0.275, -0.18, -0.275);
  group.add(boatMesh);

  const makeOar = (side) => {
    const og = new THREE.Group();
    const shaft = new THREE.Mesh(
      new THREE.BoxGeometry(0.11, 0.11, 2.15),
      new THREE.MeshStandardMaterial({ color: 0xb87a42, roughness: 0.8 }),
    );
    const blade = new THREE.Mesh(
      new THREE.BoxGeometry(0.34, 0.08, 0.76),
      new THREE.MeshStandardMaterial({ color: 0xe09f50, roughness: 0.75 }),
    );
    blade.position.set(0, -0.05, -1.15);
    og.add(shaft, blade);
    og.position.set(side * 1.4, 0.68, 0.15);
    og.rotation.z = -side * 0.28;
    return og;
  };
  const oarL = makeOar(-1);
  const oarR = makeOar(1);
  group.add(oarL, oarR);
  return { group, oarL, oarR };
}

// 1B. 大明湖公园经典「4 人白天鹅脚踏船」（洁白鹅身 + 优雅长颈金喙 + 粉白遮阳篷 + 旋转后水轮，支持 4 人同乘！）
function buildSwanPedalBoat(solidMat) {
  const v = new Vox();
  const WHITE = 0xfaf7f2, SHADE = 0xe6e0d5, PINK = 0xff8fab, GOLD = 0xffb703, EYE = 0x221e26, SEAT = 0x5c9ead;
  for (let z = -4; z <= 4; z++) {
    const az = Math.abs(z);
    const hw = az === 4 ? 1 : 2;
    for (let x = -hw; x <= hw; x++) {
      v.set(x, 0, z, SHADE);
      if (Math.abs(x) === hw || az === 4) {
        v.set(x, 1, z, WHITE);
        v.set(x, 2, z, WHITE);
      } else {
        v.set(x, 1, z, SEAT);
      }
    }
  }
  // 两侧天鹅羽翼浮雕
  v.box(-3, 2, -2, -3, 3, 1, WHITE).box(3, 2, -2, 3, 3, 1, WHITE);
  // 船首昂扬天鹅长颈、头部与金喙
  v.box(0, 2, 4, 0, 5, 4, WHITE);
  v.set(0, 5, 5, WHITE).set(0, 6, 5, WHITE);
  v.set(0, 5, 6, GOLD);
  v.set(-1, 6, 5, EYE).set(1, 6, 5, EYE);
  // 粉白条纹遮阳顶棚（四柱支撑）
  for (const [px, pz] of [[-2, -3], [2, -3], [-2, 1], [2, 1]]) v.box(px, 3, pz, px, 5, pz, GOLD);
  v.box(-2, 6, -3, 2, 6, 1, (x, y, z) => (((x + z) & 1) ? PINK : WHITE));

  const group = new THREE.Group();
  const mesh = v.mesh(solidMat, 0.02);
  mesh.scale.setScalar(0.56);
  mesh.position.set(-0.28, -0.16, -0.28);
  group.add(mesh);

  // 后置旋转脚踏水轮
  const wheel = new THREE.Group();
  wheel.position.set(0, 0.45, -2.55);
  const paddleMat = new THREE.MeshStandardMaterial({ color: 0xffb703, roughness: 0.45 });
  const b1 = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.14, 0.85), paddleMat);
  const b2 = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.85, 0.14), paddleMat);
  wheel.add(b1, b2);
  group.add(wheel);

  group.visible = false;
  return { group, wheel };
}

// 2. 体素迷你直升机（红白机身 + 透明座舱 + 高速主旋翼与尾桨 + 红绿航行灯）
function buildHelicopter(solidMat) {
  const v = new Vox();
  const RED = 0xe63946, WHITE = 0xf8f9fa, DARK = 0x2b2d42, GLASS = 0x8ecae6, GOLD = 0xffd166;
  // 起落滑橇
  v.box(-3, 0, -3, -3, 0, 3, DARK);
  v.box(3, 0, -3, 3, 0, 3, DARK);
  v.box(-2, 1, -2, -2, 1, -2, DARK).box(2, 1, -2, 2, 1, -2, DARK);
  v.box(-2, 1, 2, -2, 1, 2, DARK).box(2, 1, 2, 2, 1, 2, DARK);
  // 机身底盘与驾驶舱（前挡风改为真半透明玻璃，确保第一视角直视前方零遮挡）
  v.box(-2, 2, -3, 2, 2, 4, RED);
  v.box(-2, 3, -3, 2, 4, -2, WHITE);
  v.box(-2, 5, -2, 2, 5, 2, RED);  // 机顶（前缘略收，确保第一视角高速俯冲时视野上沿零遮挡）
  // 细长尾梁与垂直尾翼
  v.box(0, 3, -9, 0, 4, -4, WHITE);
  v.box(0, 5, -9, 0, 7, -8, RED);
  v.set(0, 6, 0, GOLD); // 主旋翼轴

  const group = new THREE.Group();
  const body = v.mesh(solidMat, 0.02);
  const sc = 0.5;
  body.scale.setScalar(sc);
  // 居中修正，使座舱、挡风玻璃、操纵杆与主旋翼严格沿 X=0 左右对称
  body.position.set(-0.5 * sc, 0, -0.5 * sc);
  group.add(body);

  // 半透明全景座舱前挡风玻璃 + 细立柱（第一视角自动降透明度确保视野通透）
  const canopyGlassMat = new THREE.MeshStandardMaterial({
    color: GLASS,
    transparent: true,
    opacity: 0.3,
    roughness: 0.12,
    metalness: 0.18,
    depthWrite: false,
  });
  const canopyGlass = new THREE.Mesh(new THREE.BoxGeometry(2.44, 1.0, 0.12), canopyGlassMat);
  canopyGlass.position.set(0, 2.0, 2.02);
  canopyGlass.rotation.x = 0.22;
  group.add(canopyGlass);
  const strutMat = new THREE.MeshStandardMaterial({ color: DARK, roughness: 0.5 });
  const strutGeo = new THREE.BoxGeometry(0.09, 1.02, 0.13);
  for (const sx of [-1.2, 1.2]) {
    const strut = new THREE.Mesh(strutGeo, strutMat);
    strut.position.set(sx, 2.0, 2.02);
    strut.rotation.x = 0.22;
    group.add(strut);
  }

  // 座舱航电仪表台 + 可动周期变距操纵杆（纤巧低矮，第一视角视野开阔无压迫感）
  const dashMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.55,
    metalness: 0.2,
  });
  const dashBase = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.16, 0.34), dashMat);
  dashBase.position.set(0, 1.36, 1.86);
  dashBase.rotation.x = -0.18;
  group.add(dashBase);
  const heliLedMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  const heliLed = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.045, 0.035), heliLedMat);
  heliLed.position.set(0, 1.43, 1.69);
  group.add(heliLed);

  const cyclicStick = new THREE.Group();
  cyclicStick.position.set(0, 1.14, 1.58);
  const stickShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.028, 0.36, 6), strutMat);
  stickShaft.position.y = 0.18;
  const stickGrip = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.085, 0.072), new THREE.MeshStandardMaterial({ color: RED, roughness: 0.45 }));
  stickGrip.position.y = 0.37;
  cyclicStick.add(stickShaft, stickGrip);
  group.add(cyclicStick);

  // 顶部高速主旋翼 + 轻量化高速旋翼模糊盘
  const rotorMat = new THREE.MeshStandardMaterial({ color: 0x22262e, roughness: 0.4 });
  const mainRotor = new THREE.Group();
  mainRotor.position.set(0, 3.35, 0);
  const b1 = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.08, 0.28), rotorMat);
  const b2 = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.08, 5.6), rotorMat);
  mainRotor.add(b1, b2);
  group.add(mainRotor);

  const rotorDiscMat = new THREE.MeshBasicMaterial({
    color: 0x1e293b,
    transparent: true,
    opacity: 0.18,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const rotorDisc = new THREE.Mesh(new THREE.RingGeometry(0.55, 2.78, 24), rotorDiscMat);
  rotorDisc.rotation.x = -Math.PI / 2;
  rotorDisc.position.set(0, 3.33, 0);
  group.add(rotorDisc);

  // 尾部旋翼
  const tailRotor = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.35, 0.16), rotorMat);
  tailRotor.position.set(0.32, 2.8, -4.4);
  group.add(tailRotor);

  // 左右红绿航行灯
  const navL = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.22), new THREE.MeshBasicMaterial({ color: 0xff2244 }));
  navL.position.set(-1.35, 1.5, 1.0);
  const navR = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.22), new THREE.MeshBasicMaterial({ color: 0x22ff66 }));
  navR.position.set(1.35, 1.5, 1.0);
  group.add(navL, navR);

  group.visible = false;
  return { group, mainRotor, tailRotor, rotorDisc, canopyGlassMat, cyclicStick, heliLedMat };
}

// 3. 彩色体素降落伞（弧形红黄蓝伞面 + 4 根伞绳）
function buildParachute(solidMat) {
  const v = new Vox();
  const COLORS = [0xff4d6d, 0xffd166, 0x38bdf8, 0xff4d6d, 0xffd166];
  for (let x = -5; x <= 5; x++) {
    for (let z = -3; z <= 3; z++) {
      const arch = Math.round(2.6 - (x * x) * 0.085 - (z * z) * 0.06);
      if (arch >= 0) {
        const stripe = COLORS[Math.min(4, Math.floor((x + 5) / 2.2))];
        v.set(x, arch, z, stripe);
      }
    }
  }
  const group = new THREE.Group();
  const canopy = v.mesh(solidMat, 0.015);
  canopy.scale.setScalar(0.45);
  canopy.position.set(0, 3.2, 0);
  group.add(canopy);

  // 4 根伞绳连接伞面四角与团团双肩
  const ropeMat = new THREE.MeshBasicMaterial({ color: 0xfff8e7 });
  const ropeGeo = new THREE.CylinderGeometry(0.03, 0.03, 2.5, 4);
  for (const [rx, rz] of [[-1.6, -0.8], [1.6, -0.8], [-1.6, 0.8], [1.6, 0.8]]) {
    const r = new THREE.Mesh(ropeGeo, ropeMat);
    r.position.set(rx * 0.5, 2.25, rz * 0.5);
    r.rotation.z = rx * 0.35;
    r.rotation.x = -rz * 0.28;
    group.add(r);
  }
  group.visible = false;
  return group;
}

// 4. 体素敞篷小跑车（精修正圆轮胎 + 亮银轮毂 + 低趴车身对齐 + 双大灯与刹车红尾灯）
function buildSportsCar(solidMat) {
  const v = new Vox();
  const RED = 0xe63946, WHITE = 0xf8f9fa, DARK = 0x22262e, GLASS = 0x90e0ef, SEAT = 0x5c3d2e;
  // 跑车低趴车身（对齐到轮轴中心，绝不歪轮悬空）
  v.box(-2, 1, -4, 2, 1, 4, RED);
  v.box(-2, 2, 2, 2, 2, 4, RED);
  v.box(-1, 2, 2, 1, 2, 4, WHITE);
  v.box(-2, 2, -4, 2, 2, -2, RED);
  v.box(-2, 3, -4, 2, 3, -4, DARK); // 尾翼
  v.box(-2, 2, -1, -2, 2, 1, RED).box(2, 2, -1, 2, 2, 1, RED);
  v.box(-1, 2, -1, 1, 2, 0, SEAT);

  const group = new THREE.Group();
  const body = v.mesh(solidMat, 0.02);
  const sc = 0.52;
  body.scale.setScalar(sc);
  // Vox 网格每格占 [x, x+1]，[-2..2] 的几何中心在 +0.5，需平移 -0.5*sc 才能与车轮左右/前后 100% 居中对齐！
  body.position.set(-0.5 * sc, -0.08, -0.5 * sc);
  group.add(body);

  // 跑车半透明前挡风玻璃 + 细 A 柱（第三视角通透立体，第一视角直视前方道路零遮挡）
  const carGlassMat = new THREE.MeshStandardMaterial({
    color: GLASS,
    transparent: true,
    opacity: 0.34,
    roughness: 0.12,
    metalness: 0.16,
    depthWrite: false,
  });
  const windshield = new THREE.Mesh(new THREE.BoxGeometry(2.44, 0.5, 0.12), carGlassMat);
  windshield.position.set(0, 1.72, 1.08);
  windshield.rotation.x = -0.26;
  group.add(windshield);
  const pillarMat = new THREE.MeshStandardMaterial({ color: DARK, roughness: 0.5 });
  const pillarGeo = new THREE.BoxGeometry(0.1, 0.52, 0.13);
  for (const px of [-1.24, 1.24]) {
    const pillar = new THREE.Mesh(pillarGeo, pillarMat);
    pillar.position.set(px, 1.72, 1.08);
    pillar.rotation.x = -0.26;
    group.add(pillar);
  }

  // 左右体素后视镜（第一视角自然框景，增强真实跑车座舱感）
  const mirrorHousingMat = new THREE.MeshStandardMaterial({ color: RED, roughness: 0.45 });
  const mirrorGlassMat = new THREE.MeshStandardMaterial({ color: 0xcbe9ff, roughness: 0.12, metalness: 0.72 });
  for (const side of [-1, 1]) {
    const mg = new THREE.Group();
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.15, 0.12), mirrorHousingMat);
    const glass = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.11, 0.03), mirrorGlassMat);
    glass.position.z = -0.055;
    mg.add(housing, glass);
    mg.position.set(side * 1.38, 1.54, 1.02);
    mg.rotation.y = side * 0.18;
    group.add(mg);
  }

  // 敞篷跑车中控台 + 发光转速/氮气灯条 + 可随转向真实转动的体素方向盘（纤巧比例，不遮挡 80% 路面视野）
  const dashMat = new THREE.MeshStandardMaterial({ color: 0x1d222b, roughness: 0.62, metalness: 0.18 });
  const dash = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.18, 0.36), dashMat);
  dash.position.set(0, 1.42, 0.98);
  group.add(dash);
  const dashLedMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  const dashLed = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.045, 0.035), dashLedMat);
  dashLed.position.set(0, 1.49, 0.8);
  group.add(dashLed);

  const steeringWheel = new THREE.Group();
  steeringWheel.position.set(0, 1.48, 0.72);
  steeringWheel.rotation.x = -0.44;
  steeringWheel.scale.setScalar(0.76);
  const wheelRimMat = new THREE.MeshStandardMaterial({ color: 0x1b1f27, roughness: 0.5 });
  const wheelAccentMat = new THREE.MeshStandardMaterial({ color: RED, roughness: 0.4 });
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.034, 8, 18), wheelRimMat);
  const spokeH = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.045, 0.04), wheelRimMat);
  const spokeV = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.22, 0.04), wheelRimMat);
  spokeV.position.y = -0.11;
  const hub = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, 0.06), wheelAccentMat);
  const topMark = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.055, 0.055), wheelAccentMat);
  topMark.position.y = 0.24;
  steeringWheel.add(rim, spokeH, spokeV, hub, topMark);
  group.add(steeringWheel);

  // 4 个正圆圆柱轮胎 + 亮银色轮毂盖（左右绝对对称、贴合车身两侧）
  const tireGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.34, 14);
  tireGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.37, 8);
  rimGeo.rotateZ(Math.PI / 2);
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x1a1d24, roughness: 0.88 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xdce3ec, roughness: 0.3, metalness: 0.6 });
  const wheels = [];
  for (const [wx, wz] of [[-1.32, 1.38], [1.32, 1.38], [-1.32, -1.38], [1.32, -1.38]]) {
    const wg = new THREE.Group();
    wg.add(new THREE.Mesh(tireGeo, tireMat), new THREE.Mesh(rimGeo, rimMat));
    wg.position.set(wx, 0.42, wz);
    group.add(wg);
    wheels.push(wg);
  }

  // 前照实体灯块（保留车头造型，不投射夜晚地面椭圆光锥/点光）
  const headMat = new THREE.MeshBasicMaterial({ color: 0xfff5b8 });
  const hL = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.22, 0.12), headMat);
  hL.position.set(-0.78, 0.92, 2.36);
  const hR = hL.clone();
  hR.position.x = 0.78;

  // 红色刹车/动能回收尾灯（严格左右对称贴合车尾）
  const tailMat = new THREE.MeshBasicMaterial({ color: 0x660000 });
  const tL = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.2, 0.12), tailMat);
  tL.position.set(-0.78, 0.92, -2.36);
  const tR = tL.clone();
  tR.position.x = 0.78;

  group.add(hL, hR, tL, tR);
  group.visible = false;
  return { group, wheels, tailMat, carGlassMat, steeringWheel, dashLedMat };
}

// 4B. 体素轻灵运动摩托（窄身双正圆宽胎 + 可转向车把 + 流线油箱 + 过弯压弯侧倾 + 氮气轻翘头，畅行窄路曲桥不卡树！）
function buildMotorcycle(solidMat) {
  const v = new Vox();
  const BODY = 0xe63946, WHITE = 0xf8f9fa, DARK = 0x1e293b, SEAT = 0x3b2f2f, METAL = 0x94a3b8;
  // 细长车身主骨架 + 引擎块 + 饱满流线油箱 + 骑行座垫 + 翘尾挡泥板
  v.box(-1, 2, -2, 1, 2, 2, DARK);          // 引擎与下车架
  v.box(-1, 3, 0, 1, 4, 2, BODY);           // 流线油箱与车头整流罩
  v.set(0, 4, 2, WHITE).set(0, 4, 1, WHITE); // 油箱中央赛条
  v.box(-1, 3, -3, 1, 3, -1, SEAT);         // 骑手与后座鞍垫
  v.box(0, 4, -4, 0, 4, -3, BODY);          // 运动短尾翼
  v.box(1, 1, -3, 1, 1, -1, METAL);         // 右侧镀铬排气管

  const group = new THREE.Group();
  const bodyMesh = v.mesh(solidMat, 0.02);
  const sc = 0.34;
  bodyMesh.scale.setScalar(sc);
  bodyMesh.position.set(-0.5 * sc, 0.02, -0.5 * sc);
  group.add(bodyMesh);

  // 前后双正圆宽胎 + 亮银轮毂
  const tireGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.28, 14);
  tireGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.21, 0.21, 0.31, 8);
  rimGeo.rotateZ(Math.PI / 2);
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x161920, roughness: 0.88 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.28, metalness: 0.65 });
  const wheels = [];
  for (const wz of [1.02, -0.96]) {
    const wg = new THREE.Group();
    wg.add(new THREE.Mesh(tireGeo, tireMat), new THREE.Mesh(rimGeo, rimMat));
    wg.position.set(0, 0.42, wz);
    group.add(wg);
    wheels.push(wg);
  }

  // 可转向车把总成（双前叉减震 + 宽把横杆 + 握把 + 透明运动小风挡 + 仪表灯条 + 实体前圆灯）
  const handlebar = new THREE.Group();
  handlebar.position.set(0, 1.38, 0.68);
  const forkMat = new THREE.MeshStandardMaterial({ color: METAL, roughness: 0.32, metalness: 0.68 });
  const gripMat = new THREE.MeshStandardMaterial({ color: DARK, roughness: 0.6 });
  const forkGeo = new THREE.CylinderGeometry(0.045, 0.045, 0.98, 6);
  for (const fx of [-0.18, 0.18]) {
    const fork = new THREE.Mesh(forkGeo, forkMat);
    fork.position.set(fx, -0.48, 0.16);
    fork.rotation.x = -0.32;
    handlebar.add(fork);
  }
  const bar = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.075, 0.075), gripMat);
  bar.position.set(0, 0.06, -0.02);
  const gripL = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.095, 0.095), new THREE.MeshStandardMaterial({ color: BODY, roughness: 0.45 }));
  gripL.position.set(-0.46, 0.06, -0.04);
  const gripR = gripL.clone();
  gripR.position.x = 0.46;
  const screenMat = new THREE.MeshStandardMaterial({
    color: 0x90e0ef,
    transparent: true,
    opacity: 0.36,
    roughness: 0.12,
    metalness: 0.18,
    depthWrite: false,
  });
  const windscreen = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.34, 0.06), screenMat);
  windscreen.position.set(0, 0.24, 0.14);
  windscreen.rotation.x = -0.42;
  const dashLedMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  const dashLed = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.045, 0.035), dashLedMat);
  dashLed.position.set(0, 0.13, 0.06);
  const headLamp = new THREE.Mesh(
    new THREE.BoxGeometry(0.26, 0.22, 0.14),
    new THREE.MeshBasicMaterial({ color: 0xfff5b8 }),
  );
  headLamp.position.set(0, -0.08, 0.26);
  handlebar.add(bar, gripL, gripR, windscreen, dashLed, headLamp);
  group.add(handlebar);

  // 红色动能回收尾灯
  const tailMat = new THREE.MeshBasicMaterial({ color: 0x660000 });
  const tailLamp = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.14, 0.1), tailMat);
  tailLamp.position.set(0, 1.18, -1.26);
  group.add(tailLamp);

  group.visible = false;
  return { group, bodyMesh, wheels, handlebar, tailMat, dashLedMat, screenMat };
}

export class TuanPlayer {
  constructor(scene, solidMat, collider) {
    this.scene = scene;
    this.collider = collider;
    this.root = new THREE.Group();
    scene.add(this.root);

    const cMat = charMaterial(0.24);
    this.tuanMesh = tuan('happy').mesh(cMat, 0.02);
    this.tuanMesh.scale.setScalar(0.115);
    this.tuanMesh.position.y = 0.12;
    this.root.add(this.tuanMesh);

    this.boat = buildRowboat(solidMat);
    this.boat.group.visible = false;
    this.root.add(this.boat.group);

    this.swanBoat = buildSwanPedalBoat(solidMat);
    this.swanBoat.group.visible = false;
    this.root.add(this.swanBoat.group);
    this.boatStyle = 'rowboat'; // 'rowboat' | 'swan'

    this.heli = buildHelicopter(solidMat);
    this.root.add(this.heli.group);

    this.parachute = buildParachute(solidMat);
    this.root.add(this.parachute);

    this.car = buildSportsCar(solidMat);
    this.root.add(this.car.group);

    this.moto = buildMotorcycle(solidMat);
    this.root.add(this.moto.group);
    this.landVehicleStyle = 'car'; // 'car' | 'moto'
    this.motoLean = 0;
    this.motoWheelie = 0;

    // 右手随身烟花挂点（独立于换肤网格，换装永不丢失）
    this.fireworkHolder = new THREE.Group();
    this.fireworkHolder.position.set(0.76, 0.95, 0.38);
    this.root.add(this.fireworkHolder);
    this.fireworkId = null;
    this.fireworkFiring = false;
    this.activeEmote = null;
    this.emoteTimer = 0;
    this.emoteElapsed = 0;
    this.chatBubble = null;
    this.nameplate = null;

    this.fxBits = new Bits(110);
    scene.add(this.fxBits.mesh);
    this.fxList = [];

    // 默认出生在大明湖正南门牌坊正前方迎客广场（完整收入整个黄色琉璃瓦七楼大牌坊与蓝天！）
    this.pos = new THREE.Vector3(-217, 2, 298);
    this.yaw = Math.PI;
    this.velX = 0;
    this.velY = 0;
    this.velZ = 0;
    this.onGround = true;

    // 载具与动作状态
    this.inBoat = false;
    this.swimming = false;
    this.inHeli = false;
    this.parachuting = false;
    this.inCar = false;
    this.ridingBus = null;
    this.ferrisRef = null;
    this.ridingFerrisCabin = -1; // >=0 表示正在乘坐大摩天轮观景座舱！
    this.cruiseRef = null;
    this.cruisesRef = [];
    this.ridingCruise = null;    // 非空表示正在乘坐某艘双层画舫（明湖画舫 / 鹊华画舫）！
    this.activeRideId = null;    // 统一公共乘骑设施 ID（摩天轮/木马/过山车/滑滑梯/海盗船/秋千/画舫/叮铛车）
    this.activeRideKind = null;
    this.activeRideName = '';
    this.activeRideSeatIndex = -1;
    this.activeRidePose = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, sitting: true, qx: 0, qy: 0, qz: 0, qw: 1, hasQuat: false };
    this.rideFirstPerson = false;
    this.coasterViewOverride = null; // 过山车单次乘骑视角覆盖（'fp' | 'tp' | null），不篡改全局 firstPerson 设置
    this.firstPerson = false; // 全局第一视角畅游模式（按 V 键或在「设置」中切换）
    this._rideFpAligned = false;
    this.fpLookYaw = 0;
    this.fpLookPitch = 0;
    this._fpQuat = new THREE.Quaternion();
    this._fpQuatInit = false;
    this._fpTargetQuat = new THREE.Quaternion();
    this._fpLookQuat = new THREE.Quaternion();
    this._fpFinalQuat = new THREE.Quaternion();
    this._fpEuler = new THREE.Euler(0, 0, 0, 'YXZ');
    this._fpFwd = new THREE.Vector3();
    this._fpUp = new THREE.Vector3();
    this._fpLookFwd = new THREE.Vector3();
    this._fpLookUp = new THREE.Vector3();
    this.trampolines = [];
    this.onTrampolineBounce = null;
    this.trampolineCooldown = 0;
    this.playgroundRef = null;
    this.dynamicObstacleAt = null; // 动态实体碰撞回调（叮铛车 OBB / 环湖行人 / AI / 联机玩家与载具）
    this.climbingRide = false;
    this.onMovingPlatform = false;
    this._lastRideSurfId = null;
    this.sittingSeat = null;     // 非空表示正坐在 3D 荷花花心 / 王莲 / 湖畔木长椅 / 石凳 / 名亭里！
    this.preSeatPos = null;      // 入座前的安全站立点（起身时优先脱出座椅碰撞盒，彻底防卡椅）
    this.sitGraceTimer = 0;      // 刚坐下 0.35s 防误触起身保护
    this.sitReenterCooldown = 0; // 起身后短暂防误触再次入座冷却
    this.smoothCamDist = 15;     // 相机防穿墙平滑距离
    this.lastOarSplash = 0;

    this.speed = 0;      // 当前水平速率 (m/s)
    this.carSpeed = 0;   // 跑车有向速率
    this.heliPitch = 0;
    this.heliRoll = 0;
    this.heliAgl = 0;
    this.heliHoverBraking = false;
    this.paraDeployTimer = 0;
    this.walkPhase = 0;

    // 多级跳（三段跳）& 水中跃出保护
    this.jumpCount = 0;
    this.waterJumpCooldown = 0;

    // QQ飞车手游风格驾驶状态（漂移集气 + 小喷 + 氮气加速）
    this.nitro = 75;          // 0 ~ 100
    this.nitroTimer = 0;      // 氮气爆发剩余时间
    this.miniBoostTimer = 0;  // 漂移松手小喷剩余时间
    this.drifting = false;
    this.driftTime = 0;
    this.driftSlip = 0;       // 车身甩尾视觉偏航角
    this.carSteerSmooth = 0;  // 方向盘与第一视角弯心微偏航平滑值
    this.carPitchKick = 0;    // 加速抬头 / 急刹点头视觉角
    this.carRearLook = false; // 第一视角按住 Q 快速回头查看后方
    this.pendingImpactShake = 0;
    this.pendingImpactIntensity = 0;
    this.fpSmoothEyeY = 2;
    this.fpEyeYInit = false;
    this._fpCarRoll = 0;
    this._fpCarPitch = 0;
    this._fpHeliPitch = 0;
    this._fpHeliRoll = 0;
    this._fpElapsed = 0;
    this._fpLocalEye = new THREE.Vector3();
    this._fpHeliQuat = new THREE.Quaternion();
    this._fpHeliEuler = new THREE.Euler(0, 0, 0, 'YXZ');

    // 相机在团团正南 (+Z) 后方，完整收入正南门大牌坊与大明湖全景
    this.camYaw = 0;
    this.camPitch = 0.14;
    this.camDist = 15;
    this.mobileLandscapeCamScale = 1.0; // 手机横屏自动拉近跟拍比例（由 DamingLakeGame.resize 同步）
    this.armed = false;          // 持枪状态：平滑切换越肩第三人称战斗视角（人物偏左下，绝不遮挡准星）
    this.aimBlend = 0;           // 0 = 漫游居中视角, 1 = 越肩射击视角
    this.manualLookCooldown = 0; // 玩家主动拖动镜头后暂缓跑车自动回正，绝不抢镜头！

    this._syncTransform(0, 0);
  }

  get flying() { return this.inHeli || this.parachuting; }
  get inMoto() { return this.inCar && this.landVehicleStyle === 'moto'; }

  _syncLandVehicleVisibility() {
    this.car.group.visible = this.inCar && this.landVehicleStyle !== 'moto';
    this.moto.group.visible = this.inCar && this.landVehicleStyle === 'moto';
  }

  _findFreeCarSpot(minRadius, maxRadius, step, useMoto, checkBridge = true) {
    for (let r = minRadius; r <= maxRadius; r += step) {
      for (let i = 0; i < 8; i++) {
        const ang = (i * Math.PI) / 4;
        const cx = this.pos.x + Math.cos(ang) * r;
        const cz = this.pos.z + Math.sin(ang) * r;
        const t = sampleTerrain(cx, cz);
        const bh = checkBridge ? getBridgeHeight(cx, cz) : null;
        const cy = bh !== null ? bh : t.height;
        if (t.isWater && bh === null) continue;
        if (checkBridge && Math.abs(cy - this.pos.y) > 1.2) continue;
        if (!this._carCollidesAt(cx, cy + (checkBridge ? 0 : 0.08), cz, this.yaw, 0, useMoto)) {
          return { x: cx, y: cy, z: cz };
        }
      }
    }
    return null;
  }

  setLandVehicleStyle(style) {
    const next = style === 'moto' ? 'moto' : 'car';
    if (next === this.landVehicleStyle) return true;
    // 从窄身摩托切回宽体跑车时，若贴近障碍物则自动微调寻位防卡模
    if (this.inCar && next === 'car' && this._carCollidesAt(this.pos.x, this.pos.y, this.pos.z, this.yaw, 0, false)) {
      const spot = this._findFreeCarSpot(0.8, 3.0, 0.7, false, true);
      if (!spot) return false;
      this.pos.set(spot.x, spot.y, spot.z);
    }
    this.landVehicleStyle = next;
    this.motoLean = 0;
    this.motoWheelie = 0;
    this.driftSlip = 0;
    this.car.group.rotation.set(0, 0, 0);
    this.moto.group.rotation.set(0, 0, 0);
    this._syncLandVehicleVisibility();
    return true;
  }

  toggleLandVehicleStyle() {
    const next = this.landVehicleStyle === 'moto' ? 'car' : 'moto';
    const ok = this.setLandVehicleStyle(next);
    return { ok, style: this.landVehicleStyle };
  }

  getStatusText() {
    if (this.activeRideId) {
      const iconMap = {
        coaster: '🎢',
        carousel: '🎠',
        ferris: '🎡',
        slide: '🛝',
        pirate: '⛵',
        swing: '🪑',
        bus: '🚃',
        cruise: '🛥️',
      };
      return `${iconMap[this.activeRideKind] || '✨'} ${this.activeRideName || '同乘游玩中'}`;
    }
    if (this.ridingCruise) return `🛥️ ${this.ridingCruise.name || '明湖画舫'}游湖中`;
    if (this.ridingFerrisCabin >= 0) return '🎡 乘坐大摩天轮';
    if (this.ridingBus) return '🚃 泉水叮铛车环游中';
    if (this.sittingSeat) {
      if (this.sittingSeat.type === 'lotus') return '🌸 坐 3D 荷花赏景中';
      if (this.sittingSeat.type === 'rooftop') return '🌌 原地闲坐赏景中';
      return '🍵 湖畔闲坐赏景中';
    }
    if (this.inHeli) return '🚁 驾驶直升机';
    if (this.parachuting) return '🪂 降落伞滑翔中';
    if (this.inCar) return this.inMoto ? '🏍️ 体素摩托压弯穿行' : '🏎️ 敞篷跑车狂飙';
    if (this.inBoat) return this.boatStyle === 'swan' ? '🦢 天鹅脚踏船游湖中' : '🛶 四人游湖船划桨中';
    if (this.swimming) return '🏊 湖中畅游中';
    return '🐾 漫步中';
  }

  _syncBoatMeshVisibility() {
    this.boat.group.visible = this.inBoat && this.boatStyle !== 'swan';
    this.swanBoat.group.visible = this.inBoat && this.boatStyle === 'swan';
  }

  setBoatStyle(style) {
    this.boatStyle = style === 'swan' ? 'swan' : 'rowboat';
    this._syncBoatMeshVisibility();
  }

  toggleBoatStyle() {
    this.setBoatStyle(this.boatStyle === 'swan' ? 'rowboat' : 'swan');
    return this.boatStyle;
  }

  isCoasterFirstPerson() {
    if (!this.activeRideId || this.activeRideKind !== 'coaster') return false;
    if (this.coasterViewOverride === 'fp') return true;
    if (this.coasterViewOverride === 'tp') return false;
    return !!(this.rideFirstPerson || this.firstPerson);
  }

  setActiveRide(id, kind, name, seatIndex) {
    this._clearVehicles();
    this.swimming = false;
    this.activeRideId = id;
    this.activeRideKind = kind;
    this.activeRideName = name;
    this.activeRideSeatIndex = seatIndex;
    this.rideFirstPerson = false;
    this.coasterViewOverride = null;
    this._rideFpAligned = false;
    this.fpLookYaw = 0;
    this.fpLookPitch = 0;
    this._fpQuatInit = false;
    this.velX = this.velY = this.velZ = 0;
  }

  clearActiveRide() {
    this.activeRideId = null;
    this.activeRideKind = null;
    this.activeRideName = '';
    this.activeRideSeatIndex = -1;
    this.rideFirstPerson = false;
    this.coasterViewOverride = null;
    this._rideFpAligned = false;
    this.fpLookYaw = 0;
    this.fpLookPitch = 0;
    this._fpQuatInit = false;
    this.tuanMesh.visible = !this.firstPerson;
    this.root.rotation.order = 'XYZ';
    this.root.rotation.set(0, this.yaw, 0);
  }

  applyRidePose(pose, speed, t, dt, camera, nightFactor = 0) {
    const prevYaw = this.yaw;
    this.pos.set(pose.x, pose.y, pose.z);
    this.yaw = pose.yaw;
    if (this.firstPerson && this.activeRideKind !== 'coaster') {
      if (!this._rideFpAligned) {
        this.camYaw = this.yaw + Math.PI;
        this.camPitch = THREE.MathUtils.clamp(this.camPitch ?? 0.06, -0.35, 0.25);
        this._rideFpAligned = true;
      } else {
        let dyaw = this.yaw - prevYaw;
        while (dyaw > Math.PI) dyaw -= Math.PI * 2;
        while (dyaw < -Math.PI) dyaw += Math.PI * 2;
        this.camYaw += dyaw;
      }
    }
    this.speed = speed || 0;
    this.activeRidePose.x = pose.x;
    this.activeRidePose.y = pose.y;
    this.activeRidePose.z = pose.z;
    this.activeRidePose.yaw = pose.yaw;
    this.activeRidePose.pitch = pose.pitch || 0;
    this.activeRidePose.roll = pose.roll || 0;
    this.activeRidePose.sitting = !!pose.sitting;
    if (typeof pose.qw === 'number' && Number.isFinite(pose.qw)) {
      this.activeRidePose.qx = pose.qx;
      this.activeRidePose.qy = pose.qy;
      this.activeRidePose.qz = pose.qz;
      this.activeRidePose.qw = pose.qw;
      this.activeRidePose.hasQuat = true;
    } else {
      this.activeRidePose.hasQuat = false;
    }

    if (camera) {
      const inCoasterFP = this.isCoasterFirstPerson();
      const targetFov = inCoasterFP
        ? 62 + Math.min(18, this.speed * 0.52)
        : 56 + Math.min(18, this.speed * 0.35);
      if (Math.abs(camera.fov - targetFov) > 0.05) {
        camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, dt * 5);
        camera.updateProjectionMatrix();
      }
    }
    this._syncTransform(t, dt, nightFactor);
    this._updateFx(dt);
  }

  _clearVehicles() {
    this.inBoat = false;
    this.boat.group.visible = false;
    this.swanBoat.group.visible = false;
    this.inHeli = false; this.heli.group.visible = false;
    this.heliHoverBraking = false;
    this.parachuting = false; this.parachute.visible = false;
    this.paraDeployTimer = 0;
    this.inCar = false;
    this.car.group.visible = false;
    this.moto.group.visible = false;
    this.motoLean = 0;
    this.motoWheelie = 0;
    this.carRearLook = false;
    this.fpEyeYInit = false;
    this.ridingBus = null;
    this.ridingFerrisCabin = -1;
    this.ridingCruise = null;
    this.activeRideId = null;
    this.activeRideKind = null;
    this.activeRideName = '';
    this.activeRideSeatIndex = -1;
    this.rideFirstPerson = false;
    this.coasterViewOverride = null;
    this._rideFpAligned = false;
    this.sittingSeat = null;
    this.preSeatPos = null;
    this.carSpeed = 0;
    this.root.rotation.order = 'XYZ';
  }

  // 消费一次载具撞击反馈（供 DamingLakeGame 驱动镜头震动与碰撞低沉闷响）
  consumeVehicleImpact() {
    if (this.pendingImpactShake <= 0 && this.pendingImpactIntensity <= 0) return null;
    const res = {
      shake: this.pendingImpactShake,
      intensity: this.pendingImpactIntensity,
    };
    this.pendingImpactShake = 0;
    this.pendingImpactIntensity = 0;
    return res;
  }

  // 切换直升机 / 空中开降落伞
  toggleHelicopter() {
    if (this.inHeli) {
      this.inHeli = false;
      this.heli.group.visible = false;
      this.heliHoverBraking = false;
      // 高度超过 5.5 米跳机 -> 先经历 0.36s 自由落体再张开降落伞缓缓飘落！
      if (this.pos.y > 5.5) {
        this.parachuting = true;
        this.paraDeployTimer = 0.36;
        this.parachute.visible = false;
        this.velY = -7.5;
      }
      return false;
    }
    if (this.parachuting) {
      // 跳伞途中按 G 可以重新召唤直升机接住团团！
      this.parachuting = false;
      this.paraDeployTimer = 0;
      this.parachute.visible = false;
      this.inHeli = true;
      this.heli.group.visible = true;
      this.velY = 2.0;
      return true;
    }
    if (this.ridingFerrisCabin >= 0 || this.ridingCruise || this.ridingBus || this.activeRideId) return false;
    // 室内或低矮屋檐下禁止强行召机穿模
    if (this.collider && this.collider.collidesBox(this.pos.x, this.pos.y + 0.65, this.pos.z, 1.0, 2.2)) {
      return false;
    }
    this._clearVehicles();
    this.swimming = false;
    this.inHeli = true;
    this.heli.group.visible = true;
    this.velY = 5.0;
    this.pos.y += 0.6;
    if (this.firstPerson) {
      this.camYaw = this.yaw + Math.PI;
      this.camPitch = THREE.MathUtils.clamp(this.camPitch ?? 0.06, -0.35, 0.22);
    }
    return true;
  }

  // 统一安全起身：将角色稳稳移至座椅前方/入座前的无碰撞地面，彻底杜绝坐上长椅/石凳后卡在碰撞盒内下不来
  _standUpFromSeat(jumpBoost = false) {
    const seat = this.sittingSeat;
    if (!seat) return false;
    const wasLotus = seat.type === 'lotus';
    const wasSitAnywhere = seat.id === 'sit_anywhere';
    const prevPos = this.preSeatPos;
    this.sittingSeat = null;
    this.preSeatPos = null;
    this.sitGraceTimer = 0;
    this.sitReenterCooldown = 0.45;
    this.velX = 0;
    this.velZ = 0;

    if (wasLotus) {
      this.velY = jumpBoost ? 8.8 : 6.5;
      this.onGround = false;
      this.jumpCount = jumpBoost ? 1 : 0;
      return true;
    }

    const collider = this.collider;
    const isSpotClear = (cx, cy, cz) => {
      if (!collider) return true;
      return !collider.collidesBox(cx, cy + 0.02, cz, 0.38, 1.4);
    };

    if (!wasSitAnywhere && collider) {
      const seatTerrain = sampleTerrain(seat.x, seat.z);
      const allowWater = seatTerrain.isWater;
      const tryStandAt = (cx, cz) => {
        const clampedX = THREE.MathUtils.clamp(cx, WORLD.MIN_X + 10, WORLD.MAX_X - 10);
        const clampedZ = THREE.MathUtils.clamp(cz, WORLD.MIN_Z + 10, WORLD.MAX_Z - 10);
        const terr = sampleTerrain(clampedX, clampedZ);
        const ground = collider.findGroundBelow(clampedX, clampedZ, seat.y + 1.35);
        if (terr.isWater && ground < 0 && !allowWater) return false;
        const standY = ground >= -1 ? ground : terr.height;
        if (Math.abs(standY - seat.y) > 2.4) return false;
        if (isSpotClear(clampedX, standY, clampedZ)) {
          this.pos.set(clampedX, standY, clampedZ);
          return true;
        }
        return false;
      };

      const seatYaw = seat.yaw ?? this.yaw;
      const fx = Math.sin(seatYaw);
      const fz = Math.cos(seatYaw);
      let placed = false;

      // 1. 优先迈到座椅正前方空地
      for (const dist of [0.95, 1.35, 1.75]) {
        if (tryStandAt(seat.x + fx * dist, seat.z + fz * dist)) {
          placed = true;
          break;
        }
      }

      // 2. 其次回到入座前的安全站立点
      if (!placed && prevPos && Math.hypot(prevPos.x - seat.x, prevPos.z - seat.z) <= 6.0) {
        if (isSpotClear(prevPos.x, prevPos.y, prevPos.z)) {
          this.pos.set(prevPos.x, prevPos.y, prevPos.z);
          placed = true;
        } else if (tryStandAt(prevPos.x, prevPos.z)) {
          placed = true;
        }
      }

      // 3. 环形搜索座椅周围 8 个方向的安全落脚点
      if (!placed) {
        for (const dist of [1.1, 1.55, 2.05, 2.55]) {
          for (let i = 0; i < 8; i++) {
            const ang = seatYaw + (i * Math.PI) / 4;
            if (tryStandAt(seat.x + Math.sin(ang) * dist, seat.z + Math.cos(ang) * dist)) {
              placed = true;
              break;
            }
          }
          if (placed) break;
        }
      }

      // 4. 极端兜底：垂直抬离任何重叠碰撞体
      if (!placed) {
        for (let iter = 0; iter < 14 && !isSpotClear(this.pos.x, this.pos.y, this.pos.z); iter++) {
          this.pos.y += 0.25;
        }
      }
    } else if (collider && !isSpotClear(this.pos.x, this.pos.y, this.pos.z)) {
      for (let iter = 0; iter < 12 && !isSpotClear(this.pos.x, this.pos.y, this.pos.z); iter++) {
        this.pos.y += 0.25;
      }
    }

    if (jumpBoost) {
      this.velY = 8.8;
      this.onGround = false;
      this.jumpCount = 1;
    } else {
      this.velY = 0;
      this.onGround = true;
      this.jumpCount = 0;
    }
    return true;
  }

  // 随处坐下看风景（任意楼顶、亭台、桥面或草地按 X / 手机坐下键即刻席地而坐，坐着也能发头顶聊天与放烟花！）
  toggleSitAnywhere() {
    if (this.sittingSeat) {
      this._standUpFromSeat(false);
      return false;
    }
    if (
      this.inHeli ||
      this.parachuting ||
      this.inCar ||
      this.inBoat ||
      this.swimming ||
      this.ridingBus ||
      this.ridingCruise ||
      this.ridingFerrisCabin >= 0 ||
      this.activeRideId
    ) {
      return false;
    }
    this.velX = 0;
    this.velY = 0;
    this.velZ = 0;
    this.speed = 0;
    this.activeEmote = null;
    this.emoteTimer = 0;
    this.preSeatPos = { x: this.pos.x, y: this.pos.y, z: this.pos.z };
    this.sittingSeat = {
      id: 'sit_anywhere',
      type: 'rooftop',
      label: '原地闲坐赏景',
      x: this.pos.x,
      y: this.pos.y,
      z: this.pos.z,
      yaw: this.yaw,
    };
    this.sitGraceTimer = 0.35;
    for (let i = 0; i < 6; i++) {
      this._spawnFx(this.pos.x, this.pos.y + 0.35, this.pos.z, 0xffe8a3, 1.3, 0.2);
    }
    return true;
  }

  // 触发趣味姿态动作（挥手 / 欢呼 / 鼓掌 / 静心打坐），移动或跳跃自动自然结束
  triggerEmote(emoteId) {
    if (!emoteId) {
      this.activeEmote = null;
      this.emoteTimer = 0;
      return null;
    }
    if (
      this.inHeli ||
      this.parachuting ||
      this.inCar ||
      this.swimming ||
      this.ridingBus ||
      this.ridingCruise ||
      this.ridingFerrisCabin >= 0 ||
      this.activeRideId
    ) {
      return null;
    }
    if (emoteId === 'meditate' && this.activeEmote === 'meditate') {
      this.activeEmote = null;
      this.emoteTimer = 0;
      return null;
    }
    if (emoteId === 'meditate') {
      this._standUpFromSeat(false);
    }
    this.activeEmote = emoteId;
    this.emoteElapsed = 0;
    this.emoteTimer = emoteId === 'meditate' ? 0 : 3.6;
    return emoteId;
  }

  // 统一跳跃入口（PC Space 与手机跳跃键共用：支持水中秒跃出岸 + 陆地/空中三段跳！）
  triggerJump() {
    this.activeEmote = null;
    this.emoteTimer = 0;
    if (this.sittingSeat) {
      this._standUpFromSeat(true);
      return;
    }
    if (this.inHeli || this.parachuting || this.inCar || this.inBoat || this.ridingBus || this.ridingCruise || this.ridingFerrisCabin >= 0 || this.activeRideId) return;
    if (this.swimming) {
      // 彻底修复水中跳不出来：直接抬出水面 + 强跃水初速度 + 0.38s 出水保护！
      this.swimming = false;
      this.pos.y = Math.max(this.pos.y, 0.38);
      this.velY = 10.8;
      this.onGround = false;
      this.jumpCount = 1;
      this.waterJumpCooldown = 0.38;
      for (let i = 0; i < 8; i++) this._spawnFx(this.pos.x, 0.2, this.pos.z, 0xe8f9ff, 2.4, 0.28);
      return;
    }
    if (this.jumpCount < 3) {
      this.velY = this.jumpCount === 0 ? 9.5 : (this.jumpCount === 1 ? 9.0 : 8.6);
      this.onGround = false;
      this.jumpCount++;
      // 二段跳 / 三段跳：脚下绽放可爱白色体素云环！
      if (this.jumpCount >= 2) {
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          this._spawnFx(this.pos.x + Math.cos(a) * 0.7, this.pos.y + 0.1, this.pos.z + Math.sin(a) * 0.7, 0xffffff, 0.8, 0.26);
        }
      }
    }
  }

  // 陆地载具真实有向车身包络碰撞检测（9 点轮廓 × 2 层高度：跑车宽稳，摩托窄体灵活穿小径！）
  _carCollidesAt(cx, cy, cz, yaw = this.yaw, shrink = 0, useMoto = this.inMoto) {
    const collider = this.collider;
    const dyn = this.dynamicObstacleAt;
    if (!collider && !dyn) return false;
    const hw = Math.max(0.32, (useMoto ? 0.54 : 1.12) - shrink);
    const hl = Math.max(0.55, (useMoto ? 1.16 : 2.06) - shrink);
    const sinY = Math.sin(yaw);
    const cosY = Math.cos(yaw);
    // 局部坐标：fwd = (sinY, cosY), right = (cosY, -sinY)
    const yLow = cy + 0.34;
    const yHigh = cy + 1.16;
    for (let xi = -1; xi <= 1; xi++) {
      const lx = xi * hw;
      for (let zi = -1; zi <= 1; zi++) {
        const lz = zi === 0 ? 0 : (zi > 0 ? (xi === 0 ? hl + 0.14 : hl) : (xi === 0 ? -(hl + 0.08) : -hl));
        const wx = cx + lx * cosY + lz * sinY;
        const wz = cz - lx * sinY + lz * cosY;
        if (collider) {
          if (collider.isSolid(wx, yLow, wz, false) || collider.isSolid(wx, yHigh, wz, false)) {
            return true;
          }
        }
        if (dyn) {
          if (dyn(wx, yLow, wz) || dyn(wx, yHigh, wz)) {
            return true;
          }
        }
      }
    }
    return false;
  }

  // 一键复位跑车（防卡死脱困，基于完整车身包络寻找周边无碰撞路面）
  resetCarPosition() {
    if (!this.inCar) return;
    this.carSpeed = 0;
    this.velY = 0;
    const spot = this._findFreeCarSpot(2, 14, 2, this.inMoto, false);
    if (spot) {
      this.pos.set(spot.x, spot.y, spot.z);
      return;
    }
    this.pos.y += 2;
  }

  // 切换陆地座驾（R 键：召唤/下车，自动沿用上次选择的敞篷跑车或体素摩托）
  toggleCar() {
    if (this.inCar) {
      this.inCar = false;
      this.car.group.visible = false;
      this.moto.group.visible = false;
      this.car.group.rotation.set(0, 0, 0);
      this.moto.group.rotation.set(0, 0, 0);
      this.carSpeed = 0;
      this.drifting = false;
      this.driftTime = 0;
      this.miniBoostTimer = 0;
      this.motoLean = 0;
      this.motoWheelie = 0;
      return false;
    }
    if (this.sittingSeat) {
      this._standUpFromSeat(false);
    }
    if (
      this.swimming ||
      this.parachuting ||
      this.inHeli ||
      this.inBoat ||
      this.ridingBus ||
      this.ridingCruise ||
      this.ridingFerrisCabin >= 0 ||
      this.activeRideId
    ) {
      return false;
    }
    const useMoto = this.landVehicleStyle === 'moto';
    // 校验当前位置是否足够容纳车身（贴墙/贴树时自动微调至 4m 内最近空旷路面，室内/狭小空间拒绝召车防穿墙）
    let spawn = { x: this.pos.x, y: this.pos.y, z: this.pos.z };
    if (this._carCollidesAt(spawn.x, spawn.y, spawn.z, this.yaw, 0, useMoto)) {
      const spot = this._findFreeCarSpot(1.0, 4.2, 0.9, useMoto, true);
      if (!spot) return false;
      spawn = spot;
    }
    this._clearVehicles();
    this.pos.set(spawn.x, spawn.y, spawn.z);
    this.inCar = true;
    this._syncLandVehicleVisibility();
    this.carSpeed = 0; // 单踏板手感：上车静止，按住油门即走，松手即停！
    if (this.firstPerson) {
      this.camYaw = this.yaw + Math.PI;
      this.camPitch = THREE.MathUtils.clamp(this.camPitch ?? 0.06, -0.3, 0.2);
    }
    return true;
  }

  teleport(x, z, yaw = 0, forceY = null) {
    this._clearVehicles();
    const t = sampleTerrain(x, z);
    const ground = forceY !== null ? forceY : this.collider.findGroundBelow(x, z, 65);
    const y = (t.isWater && ground < 0) ? -0.35 : Math.max(ground, t.height);
    this.swimming = t.isWater && ground < 0;
    this.pos.set(x, y, z);
    this.yaw = yaw;
    this.camYaw = yaw + Math.PI;
    this.velX = this.velY = this.velZ = 0;
  }

  _findNearbyCruise() {
    const list = this.cruisesRef.length > 0 ? this.cruisesRef : (this.cruiseRef ? [this.cruiseRef] : []);
    for (const c of list) {
      if (Math.hypot(this.pos.x - c.x, this.pos.z - c.z) < 24) return c;
    }
    return null;
  }

  getActionHint() {
    if (this.sittingSeat) {
      return { type: 'seat_exit', canAct: true, label: '✨ 正在惬意赏景（可按 P 拍明信片）· 按 E 或 跳跃键 起身' };
    }
    if (this.ridingCruise) return { type: 'cruise_exit', canAct: true, label: `正在乘坐双层「${this.ridingCruise.name || '明湖画舫'}」！按 E 键下船` };
    if (this.ridingFerrisCabin >= 0) return { type: 'ferris_exit', canAct: true, label: '正在乘坐大摩天轮观景！按 E 键下摩天轮' };
    if (this.ridingBus) return { type: 'bus', canAct: true, label: '按 F 键下观光车 · B 键切车速' };
    if (this.inHeli) return { type: 'heli', canAct: false, label: 'WASD 巡航 · Space 爬升 · C 下降 · Shift 悬停刹车 · V 切视角 · G 跳伞' };
    if (this.parachuting) return { type: 'para', canAct: false, label: '🪂 降落伞滑翔中！用 WASD 调整降落方位，稳稳降落' };
    if (this.inCar) {
      return {
        type: 'car',
        canAct: false,
        label: this.inMoto
          ? '按住 W 前进（松手自动停稳）· A/D 压弯转向 · Shift 氮气 · Space 压弯 · B 换跑车 · R 下车'
          : '按住 W 前进（松手自动停稳）· A/D 转向 · Shift 氮气 · Space 漂移 · B 换摩托 · R 下车',
      };
    }

    // 靠近巡航中的双层大画舫（主湖明湖画舫 / 小东湖鹊华画舫）-> 可登船游湖！
    const nearCruise = this._findNearbyCruise();
    if (nearCruise) {
      return { type: 'cruise_enter', canAct: true, cruise: nearCruise, label: `按 E 键登上双层「${nearCruise.name}」大游船！` };
    }

    // 靠近 3D 盛放荷花宝座 / 湖畔茶凳 / 木长椅 / 汉白玉石凳 / 名亭石座 -> 一键坐下赏景！
    if (!this.inBoat && this.collider && this.sitReenterCooldown <= 0) {
      const seat = this.collider.findNearbySeat(this.pos.x, this.pos.y, this.pos.z, 4.6);
      if (seat) {
        return { type: 'seat_enter', canAct: true, seat, label: seat.label };
      }
    }

    // 靠近西北角大摩天轮底座 -> 可乘坐大摩天轮！
    if (this.ferrisRef && Math.hypot(this.pos.x - (-762), this.pos.z - (-243)) < 24 && !this.inBoat) {
      return { type: 'ferris_enter', canAct: true, label: '按 E 键乘坐大明湖旋转摩天轮！' };
    }

    const dChaoran = Math.hypot(this.pos.x - 513, this.pos.z + 69.5);
    if (dChaoran < 28 && !this.inBoat) {
      const inChaoranInterior = Math.abs(this.pos.x - 513) <= 10.5 && Math.abs(this.pos.z + 69.5) <= 14.5;
      if (this.pos.y >= 8 && this.pos.y < 17) {
        if (inChaoranInterior) {
          return {
            type: 'elevator_floor',
            actionLabel: '上2楼',
            targetY: 19.02,
            targetX: 519.5,
            targetZ: -73.0,
            targetYaw: -Math.PI / 2,
            canAct: true,
            label: '按 E 键乘电梯上至二层·中庭回廊与老残游记陶艺馆',
          };
        }
        return { type: 'elevator_up', canAct: true, label: '按 E 键乘超然楼电梯直达顶层观景回廊' };
      }
      if (this.pos.y >= 17 && this.pos.y < 23) {
        if (inChaoranInterior) {
          return {
            type: 'elevator_floor',
            actionLabel: '上3楼',
            targetY: 25.02,
            targetX: 511.5,
            targetZ: -69.5,
            targetYaw: -Math.PI / 2,
            canAct: true,
            label: '按 E 键乘电梯上至三层·艺术茶室与《日月同辉》壁画',
          };
        }
        return { type: 'elevator_up', canAct: true, label: '按 E 键乘超然楼电梯直达顶层观景回廊' };
      }
      if (this.pos.y >= 23 && this.pos.y < 29) {
        return {
          type: 'elevator_floor',
          actionLabel: '上4楼',
          targetY: 31.02,
          targetX: 509.5,
          targetZ: -69.5,
          targetYaw: Math.PI * 0.65,
          canAct: true,
          label: '按 E 键乘电梯上至四层·泰山玉雕展厅',
        };
      }
      if (this.pos.y >= 29 && this.pos.y < 35) {
        return {
          type: 'elevator_floor',
          actionLabel: '上5楼',
          targetY: 37.02,
          targetX: 509.5,
          targetZ: -69.5,
          targetYaw: Math.PI * 0.65,
          canAct: true,
          label: '按 E 键乘电梯上至五层·奇石化石展厅',
        };
      }
      if (this.pos.y >= 35 && this.pos.y < 41) {
        return { type: 'elevator_up', canAct: true, label: '按 E 键乘电梯上至顶层·云端茶社与 360° 观景回廊' };
      }
      if (this.pos.y >= 41) return { type: 'elevator_down', canAct: true, label: '按 E 键乘电梯返回一楼大厅与迎宾抱厦' };
    }

    if (this.inBoat) {
      for (const [dx, dz] of [[5, 0], [-5, 0], [0, 5], [0, -5]]) {
        if (!sampleTerrain(this.pos.x + dx, this.pos.z + dz).isWater) return { type: 'boat', canAct: true, label: '按 E 键靠岸下船' };
      }
      if (this.collider) {
        const lotusSeat = this.collider.findNearbySeat(this.pos.x, this.pos.y, this.pos.z, 5.2);
        if (lotusSeat && lotusSeat.type === 'lotus') {
          return { type: 'seat_enter', canAct: true, seat: lotusSeat, label: lotusSeat.label };
        }
      }
      return { type: 'boat', canAct: true, label: '按 E 键离船下水游泳' };
    }

    if (this.swimming) return { type: 'boat', canAct: true, label: '按 E 键召唤小木船 · 空格跃上荷叶/上岸 · G 召直升机' };

    for (const dk of DOCKS) {
      if (Math.hypot(this.pos.x - dk.x, this.pos.z - dk.z) < 12) {
        return { type: 'boat', canAct: true, label: `按 E 键在「${dk.name}」登船泛舟（或跳上旁侧 3D 荷叶！）`, dock: dk };
      }
    }
    for (const [dx, dz] of [[6, 0], [-6, 0], [0, 6], [0, -6]]) {
      if (sampleTerrain(this.pos.x + dx, this.pos.z + dz).isWater) {
        return { type: 'boat', canAct: true, label: '按 E 键下水划船（直接走进水里自动游泳）' };
      }
    }
    return { type: null, canAct: false, label: '' };
  }

  triggerEAction() {
    const hint = this.getActionHint();
    if (!hint.canAct) return false;
    if (hint.type === 'seat_enter' && hint.seat) {
      const savedPreSeat = { x: this.pos.x, y: this.pos.y, z: this.pos.z };
      this._clearVehicles();
      this.swimming = false;
      this.preSeatPos = savedPreSeat;
      this.sittingSeat = hint.seat;
      this.sitGraceTimer = 0.35;
      this.pos.set(hint.seat.x, hint.seat.y, hint.seat.z);
      this.yaw = hint.seat.yaw ?? this.yaw;
      this.velX = this.velY = this.velZ = 0;
      for (let i = 0; i < 8; i++) {
        this._spawnFx(this.pos.x, this.pos.y + 0.4, this.pos.z, hint.seat.type === 'lotus' ? 0xffb8d2 : 0xffe8a3, 1.4, 0.22);
      }
      return true;
    }
    if (hint.type === 'seat_exit') {
      return this._standUpFromSeat(false);
    }
    if (hint.type === 'cruise_enter' && hint.cruise) {
      this._clearVehicles();
      this.swimming = false;
      this.ridingCruise = hint.cruise;
      return true;
    }
    if (hint.type === 'cruise_exit') {
      this.ridingCruise = null;
      // 若靠近岸边则直接稳稳跳上无碰撞陆地，否则跳入清波畅游
      for (let r = 3; r <= 12; r += 3) {
        for (let a = 0; a < Math.PI * 2; a += Math.PI / 4) {
          const nx = this.pos.x + Math.cos(a) * r, nz = this.pos.z + Math.sin(a) * r;
          const t = sampleTerrain(nx, nz);
          if (!t.isWater && !this.collider.collidesBox(nx, t.height + 0.1, nz, 0.4, 1.4)) {
            this.pos.set(nx, t.height, nz);
            this.swimming = false;
            return true;
          }
        }
      }
      this.swimming = true;
      this.pos.y = -0.35;
      return true;
    }
    if (hint.type === 'ferris_enter' && this.ferrisRef) {
      this._clearVehicles();
      this.ridingFerrisCabin = this.ferrisRef.getNearestCabinIndex();
      this.camYaw = 0.55;
      this.camPitch = 0.18;
      return true;
    }
    if (hint.type === 'ferris_exit') {
      this.ridingFerrisCabin = -1;
      this.pos.set(-743, 2.5, -243);
      this.velY = 0;
      return true;
    }
    if (hint.type === 'elevator_floor') {
      this.pos.set(hint.targetX, hint.targetY, hint.targetZ);
      this.yaw = hint.targetYaw ?? Math.PI / 2;
      this.velY = 0;
      return true;
    }
    if (hint.type === 'elevator_up') { this.pos.set(519.0, 43.02, -69.5); this.yaw = -Math.PI / 2; this.velY = 0; return true; }
    if (hint.type === 'elevator_down') { this.pos.set(527.5, 11.02, -69.5); this.yaw = Math.PI / 2; this.velY = 0; return true; }
    if (hint.type === 'boat') return this.toggleBoat(hint);
    return false;
  }

  toggleBoat(hintOverride = null) {
    if (this.ridingBus || this.activeRideId) return false;
    const hint = hintOverride || this.getActionHint();
    if (this.inBoat) {
      this.inBoat = false;
      this._syncBoatMeshVisibility();
      for (let r = 2; r <= 7; r += 2) {
        for (let a = 0; a < Math.PI * 2; a += Math.PI / 4) {
          const nx = this.pos.x + Math.cos(a) * r, nz = this.pos.z + Math.sin(a) * r;
          const t = sampleTerrain(nx, nz);
          if (!t.isWater && !this.collider.collidesBox(nx, t.height + 0.1, nz, 0.4, 1.4)) {
            this.pos.set(nx, t.height, nz);
            this.swimming = false;
            return true;
          }
        }
      }
      this.swimming = true;
      this.pos.y = -0.35;
      return true;
    } else {
      this._clearVehicles();
      if (this.swimming) {
        this.swimming = false;
        this.inBoat = true;
        this._syncBoatMeshVisibility();
        this.pos.y = 0.08;
        if (this.firstPerson) {
          this.camYaw = this.yaw + Math.PI;
          this.camPitch = THREE.MathUtils.clamp(this.camPitch ?? 0.06, -0.3, 0.22);
        }
        return true;
      }
      if (hint.dock) {
        this.pos.set(hint.dock.boatX, 0.1, hint.dock.boatZ);
      } else {
        let placed = false;
        for (let r = 3; r <= 11 && !placed; r += 2) {
          for (let a = 0; a < Math.PI * 2; a += Math.PI / 4) {
            const nx = this.pos.x + Math.cos(a) * r, nz = this.pos.z + Math.sin(a) * r;
            if (getWaterSignedDist(nx, nz) >= 1.8) { this.pos.set(nx, 0.1, nz); placed = true; break; }
          }
        }
        if (!placed) return false;
      }
      this.inBoat = true;
      this._syncBoatMeshVisibility();
      this.velY = 0;
      if (this.firstPerson) {
        this.camYaw = this.yaw + Math.PI;
        this.camPitch = THREE.MathUtils.clamp(this.camPitch ?? 0.06, -0.3, 0.22);
      }
      return true;
    }
  }

  _spawnFx(x, y, z, color, vy = 1.6, size = 0.28) {
    if (this.fxList.length > 100) return;
    this.fxList.push({
      x: x + (Math.random() - 0.5) * 0.7, y, z: z + (Math.random() - 0.5) * 0.7,
      vx: (Math.random() - 0.5) * 1.4, vy: vy + Math.random() * 1.1, vz: (Math.random() - 0.5) * 1.4,
      color, size, age: 0, life: 0.55,
    });
  }

  /**
   * @param {number} dt
   * @param {Record<string, boolean>} keys
   * @param {number} t
   * @param {THREE.PerspectiveCamera | null} camera
   * @param {number} [nightFactor]
   * @param {{ joyX: number, joyY: number } | null} [joy]
   */
  _tryCarMove(tx, tz) {
    if (!this._carCollidesAt(tx, this.pos.y, tz, this.yaw)) {
      this.pos.x = tx;
      this.pos.z = tz;
      return true;
    }
    // 允许平滑驶上 1 格体素矮台阶/驳岸过渡（<= 1.05m），墙体/树干/行人/车辆仍被严格拦截
    if (!this._carCollidesAt(tx, this.pos.y + 1.05, tz, this.yaw)) {
      this.pos.x = tx;
      this.pos.z = tz;
      this.pos.y += 1.05;
      return true;
    }
    return false;
  }

  _stepCar(dt, keys, joy) {
    const isMoto = this.inMoto;
    const joyX = joy && Math.abs(joy.joyX) > 0.08 ? joy.joyX : 0;
    const joyY = joy && Math.abs(joy.joyY) > 0.14 ? joy.joyY : 0;
    const gas = keys['KeyW'] || keys['ArrowUp'] || keys['CarGas'] || joyY > 0;
    const rev = keys['KeyS'] || keys['ArrowDown'] || keys['CarBrake'] || joyY < 0;
    const steerL = keys['KeyA'] || keys['ArrowLeft'] || keys['CarLeft'];
    const steerR = keys['KeyD'] || keys['ArrowRight'] || keys['CarRight'];
    const boost = keys['ShiftLeft'] || keys['ShiftRight'] || keys['CarBoost'];
    const handbrake = keys['Space'] || keys['CarDrift'];
    const keySteer = (steerR ? 1 : 0) - (steerL ? 1 : 0);
    const steer = keySteer !== 0 ? keySteer : THREE.MathUtils.clamp(joyX, -1, 1);
    this.carSteerSmooth = THREE.MathUtils.lerp(this.carSteerSmooth, steer, Math.min(1, dt * (isMoto ? 13 : 11)));
    this.carRearLook = !!(this.firstPerson && keys['KeyQ']);

    const wasDrifting = this.drifting;
    this.drifting = !!(handbrake && Math.abs(steer) > 0.15 && this.carSpeed > 6.5);
    if (this.drifting) {
      this.driftTime += dt;
    } else {
      if (wasDrifting && this.driftTime >= 0.26 && this.carSpeed > 6) {
        this.miniBoostTimer = 0.78;
        this.carSpeed = Math.min(isMoto ? 37 : 35, this.carSpeed + (isMoto ? 7.2 : 6.5));
      }
      this.driftTime = 0;
    }
    if (this.miniBoostTimer > 0) {
      this.miniBoostTimer = Math.max(0, this.miniBoostTimer - dt);
    }

    const boosting = !!(boost && !rev) || this.miniBoostTimer > 0;
    const maxFwd = isMoto
      ? (boost ? 37 : this.miniBoostTimer > 0 ? 33.5 : 24.5)
      : (boost ? 34 : this.miniBoostTimer > 0 ? 31 : 22);
    const maxRev = isMoto ? -9 : -11;
    const regenStopping = !gas && !boosting && !rev && Math.abs(this.carSpeed) > 0.55;
    const braking = (rev && this.carSpeed > 0.5) || (handbrake && !this.drifting) || regenStopping;
    const tailHex = braking ? 0xff1a1a : 0x660000;
    this.car.tailMat.color.setHex(tailHex);
    if (this.moto?.tailMat) this.moto.tailMat.color.setHex(tailHex);
    this.nitroTimer = boosting ? 0.2 : 0;
    const targetPitchKick = braking ? 0.03 : boosting ? -0.028 : (gas && this.carSpeed < maxFwd - 2 ? -0.014 : 0);
    this.carPitchKick = THREE.MathUtils.lerp(this.carPitchKick, targetPitchKick, Math.min(1, dt * 8));

    if (this.drifting) {
      this.carSpeed = Math.max(isMoto ? 11.5 : 10.5, this.carSpeed - 6.8 * dt);
    } else if (handbrake && this.carSpeed > 1.5) {
      this.carSpeed = Math.max(0, this.carSpeed - 36 * dt);
    } else if (gas || boosting) {
      const accel = isMoto
        ? (boost ? 29 : this.miniBoostTimer > 0 ? 25 : 19.5)
        : (boost ? 24 : this.miniBoostTimer > 0 ? 22 : 16);
      if (this.carSpeed < maxFwd) this.carSpeed = Math.min(maxFwd, this.carSpeed + accel * dt);
      else this.carSpeed = THREE.MathUtils.lerp(this.carSpeed, maxFwd, dt * 3.5);
    } else if (rev) {
      const decel = this.carSpeed > 0 ? 38 : 13;
      this.carSpeed = Math.max(maxRev, this.carSpeed - decel * dt);
    } else {
      // 强动能回收单踏板：松开油门约 0.5s 稳稳停住
      if (this.carSpeed > 0) {
        const regen = (isMoto ? 38 : 34) + this.carSpeed * 1.15;
        this.carSpeed = Math.max(0, this.carSpeed - regen * dt);
      } else if (this.carSpeed < 0) {
        this.carSpeed = Math.min(0, this.carSpeed + 30 * dt);
      }
      if (Math.abs(this.carSpeed) < 0.2) this.carSpeed = 0;
    }

    const baseCruise = isMoto ? 24.5 : 22;
    const topSpd = isMoto ? 37 : 34;
    const targetBar = boosting ? Math.min(100, 35 + (Math.abs(this.carSpeed) / topSpd) * 65) : Math.min(72, (Math.abs(this.carSpeed) / baseCruise) * 72);
    this.nitro = THREE.MathUtils.lerp(this.nitro, targetBar, Math.min(1, dt * 6));

    const prevCarYaw = this.yaw;
    const turnRate = isMoto
      ? (this.drifting ? 3.15 : (2.55 - Math.min(0.68, Math.abs(this.carSpeed) * 0.018)))
      : (this.drifting ? 2.75 : (2.15 - Math.min(0.75, Math.abs(this.carSpeed) * 0.02)));
    const minSteerFloor = (gas || boosting || rev) ? 0.34 : 0.06;
    const steerFactor = Math.min(1, Math.max(minSteerFloor, Math.abs(this.carSpeed) / 1.8));
    if (steer !== 0 && steerFactor > 0.05 && (Math.abs(this.carSpeed) > 0.15 || gas || boosting || rev)) {
      const dirSign = this.carSpeed < -0.15 || (rev && this.carSpeed <= 0.15) ? -1 : 1;
      const candYaw = this.yaw - steer * turnRate * steerFactor * dt * dirSign;
      const alreadyStuck = this._carCollidesAt(this.pos.x, this.pos.y, this.pos.z, this.yaw);
      if (alreadyStuck || !this._carCollidesAt(this.pos.x, this.pos.y, this.pos.z, candYaw)) {
        this.yaw = candYaw;
      }
    }
    if (this.firstPerson) {
      this.camYaw += this.yaw - prevCarYaw;
    }
    this.driftSlip = THREE.MathUtils.lerp(this.driftSlip, !isMoto && this.drifting ? -steer * 0.28 : 0, Math.min(1, dt * 10));
    this.car.group.rotation.y = this.driftSlip;

    // 摩托压弯侧倾（±22°）与加速轻翘头
    const targetLean = isMoto
      ? THREE.MathUtils.clamp(
          steer * Math.min(1, Math.abs(this.carSpeed) / 9) * (this.drifting ? 0.42 : 0.34) * (this.carSpeed >= 0 ? 1 : -0.35),
          -0.42,
          0.42,
        )
      : 0;
    this.motoLean = THREE.MathUtils.lerp(this.motoLean, targetLean, Math.min(1, dt * 10));
    const targetWheelie = isMoto
      ? (boosting && this.carSpeed > 4 ? -0.13 : gas && this.carSpeed < 10 && this.carSpeed > 0.5 ? -0.055 : 0)
      : 0;
    this.motoWheelie = THREE.MathUtils.lerp(this.motoWheelie, targetWheelie, Math.min(1, dt * 8));
    this.moto.group.rotation.z = this.motoLean;

    // 连续子步推进 + 9 点有向车身碰撞
    const totalStepX = Math.sin(this.yaw) * this.carSpeed * dt;
    const totalStepZ = Math.cos(this.yaw) * this.carSpeed * dt;
    const totalDist = Math.hypot(totalStepX, totalStepZ);
    const subSteps = totalDist > 0.42 ? Math.min(8, Math.ceil(totalDist / 0.4)) : 1;
    const subDx = totalStepX / subSteps;
    const subDz = totalStepZ / subSteps;
    const subDt = dt / subSteps;

    let hitWall = false;
    let hitPointX = this.pos.x;
    let hitPointZ = this.pos.z;
    let scraped = false;

    for (let si = 0; si < subSteps; si++) {
      const nx = THREE.MathUtils.clamp(this.pos.x + subDx, WORLD.MIN_X + 10, WORLD.MAX_X - 10);
      const nz = THREE.MathUtils.clamp(this.pos.z + subDz, WORLD.MIN_Z + 10, WORLD.MAX_Z - 10);

      // 1) 拱桥平滑弧面追踪
      const nextBH = getBridgeHeight(nx, nz);
      if (nextBH !== null && Math.abs(nextBH - this.pos.y) <= 2.4 && !this._carCollidesAt(nx, nextBH + 0.16, nz, this.yaw)) {
        this.pos.x = nx;
        this.pos.z = nz;
        this.pos.y = THREE.MathUtils.lerp(this.pos.y, nextBH, Math.min(1, subDt * 18));
        this.velY = 0;
        continue;
      }

      // 2) 完整车身推进 / X-Z 擦墙滑动 / 被移动车辆挤压时的缩窄脱困
      if (this._tryCarMove(nx, nz)) continue;
      const okX = Math.abs(subDx) > 1e-5 && this._tryCarMove(nx, this.pos.z);
      const okZ = Math.abs(subDz) > 1e-5 && this._tryCarMove(this.pos.x, nz);
      if (okX || okZ) {
        scraped = true;
        continue;
      }
      const curOverlapped = this._carCollidesAt(this.pos.x, this.pos.y, this.pos.z, this.yaw);
      if (curOverlapped && !this._carCollidesAt(nx, this.pos.y, nz, this.yaw, 0.35)) {
        this.pos.x = nx;
        this.pos.z = nz;
        continue;
      }
      hitWall = true;
      hitPointX = this.pos.x + Math.sin(this.yaw) * (this.carSpeed >= 0 ? 2.1 : -2.1);
      hitPointZ = this.pos.z + Math.cos(this.yaw) * (this.carSpeed >= 0 ? 2.1 : -2.1);
      break;
    }

    if (scraped && Math.abs(this.carSpeed) > 3) {
      this.carSpeed *= Math.max(0.7, 1 - 2.6 * dt);
      if (Math.abs(this.carSpeed) > 9) {
        this.pendingImpactShake = Math.max(this.pendingImpactShake, 0.018);
      }
    }

    if (hitWall) {
      const impactSpd = Math.abs(this.carSpeed);
      if (impactSpd > 3.5) {
        for (let k = 0; k < 5; k++) {
          this._spawnFx(hitPointX, this.pos.y + 0.95, hitPointZ, k % 2 ? 0xffe066 : 0xe2e8f0, 2.3, 0.24);
        }
        const norm = THREE.MathUtils.clamp((impactSpd - 3) / 26, 0.22, 1);
        this.pendingImpactShake = Math.max(this.pendingImpactShake, 0.04 + norm * 0.11);
        this.pendingImpactIntensity = Math.max(this.pendingImpactIntensity, norm);
        this.carSpeed = -Math.sign(this.carSpeed) * Math.min(4.2, impactSpd * 0.22);
      } else {
        this.carSpeed = 0;
      }
    }

    const curBH = getBridgeHeight(this.pos.x, this.pos.z);
    const vertColR = isMoto ? 0.48 : 0.72;
    if (curBH !== null && Math.abs(curBH - this.pos.y) <= 1.2) {
      this.pos.y = curBH;
      this.velY = 0;
    } else if (this.collider.hasGroundSupport(this.pos.x, this.pos.y, this.pos.z, vertColR) && this.velY <= 0) {
      this.velY = 0;
    } else {
      this.velY -= 24 * dt;
      const ny = this.pos.y + this.velY * dt;
      if (this.collider.collidesBox(this.pos.x, ny, this.pos.z, vertColR, 1.3)) {
        this.pos.y = Math.floor(ny) + 1;
        for (let iter = 0; iter < 12 && this.collider.collidesBox(this.pos.x, this.pos.y, this.pos.z, vertColR, 1.3); iter++) {
          this.pos.y += 1;
        }
        this.velY = 0;
      } else {
        this.pos.y = ny;
      }
    }

    const probeLen = isMoto ? 1.15 : 1.8;
    const frontX = this.pos.x + Math.sin(this.yaw) * probeLen, frontZ = this.pos.z + Math.cos(this.yaw) * probeLen;
    const backX = this.pos.x - Math.sin(this.yaw) * probeLen, backZ = this.pos.z - Math.cos(this.yaw) * probeLen;
    const hF = getBridgeHeight(frontX, frontZ) ?? sampleTerrain(frontX, frontZ).height;
    const hB = getBridgeHeight(backX, backZ) ?? sampleTerrain(backX, backZ).height;
    const targetCarPitch = (hF > 0 && hB > 0) ? THREE.MathUtils.clamp(-Math.atan2(hF - hB, probeLen * 2), -0.35, 0.35) : 0;
    this.car.group.rotation.x = THREE.MathUtils.lerp(this.car.group.rotation.x, targetCarPitch, Math.min(1, dt * 10));
    this.moto.group.rotation.x = THREE.MathUtils.lerp(this.moto.group.rotation.x, targetCarPitch + this.motoWheelie, Math.min(1, dt * 10));

    const terr = sampleTerrain(this.pos.x, this.pos.z);
    const onBridge = getBridgeHeight(this.pos.x, this.pos.z) !== null && this.pos.y > 1.2;
    if (terr.isWater && !onBridge && this.pos.y < 0.2) {
      this.inCar = false;
      this.car.group.visible = false;
      this.moto.group.visible = false;
      this.car.group.rotation.set(0, 0, 0);
      this.moto.group.rotation.set(0, 0, 0);
      this.motoLean = 0;
      this.motoWheelie = 0;
      this.carSpeed = 0;
      this.drifting = false;
      this.driftTime = 0;
      this.driftSlip = 0;
      this.miniBoostTimer = 0;
      this.nitroTimer = 0;
      this.carRearLook = false;
      this.swimming = true;
      this.pos.y = -0.35;
    }

    this.speed = Math.abs(this.carSpeed);
    const bx = this.pos.x - Math.sin(this.yaw) * (isMoto ? 1.35 : 2.2), bz = this.pos.z - Math.cos(this.yaw) * (isMoto ? 1.35 : 2.2);
    if (boosting) {
      this._spawnFx(bx, this.pos.y + 0.45, bz, Math.random() < 0.5 ? 0x38bdf8 : 0xffe066, 0.5, 0.38);
    } else if (this.drifting) {
      this._spawnFx(bx, this.pos.y + 0.2, bz, 0xf1f5f9, 1.0, 0.34);
    } else if (this.speed > 10 && Math.random() < 0.35) {
      this._spawnFx(bx, this.pos.y + 0.25, bz, 0xd9d2c5, 0.8, 0.24);
    }

    if (this.manualLookCooldown > 0) {
      this.manualLookCooldown = Math.max(0, this.manualLookCooldown - dt);
    } else if (this.firstPerson) {
      if (this.speed > 0.6) {
        const followYaw = this.yaw + Math.PI;
        let camDiff = followYaw - this.camYaw;
        while (camDiff > Math.PI) camDiff -= Math.PI * 2;
        while (camDiff < -Math.PI) camDiff += Math.PI * 2;
        this.camYaw += camDiff * Math.min(1, dt * 5.2);
      }
    } else if (this.speed > 2) {
      const followYaw = this.carSpeed >= 0 ? (this.yaw + Math.PI) : this.yaw;
      let camDiff = followYaw - this.camYaw;
      while (camDiff > Math.PI) camDiff -= Math.PI * 2;
      while (camDiff < -Math.PI) camDiff += Math.PI * 2;
      this.camYaw += camDiff * Math.min(1, dt * 2.4);
    }
  }

  /** @param {{ joyX: number, joyY: number } | null} [joy] */
  update(dt, keys, t, camera, nightFactor = 0, joy = null) {
    // 0. 正在乘坐双层大画舫（明湖画舫 / 鹊华画舫）游湖！
    if (this.ridingCruise) {
      this.ridingCruise.getDeckWorldPos(this.pos);
      this.yaw = this.ridingCruise.yaw + Math.PI / 2;
      this.speed = this.ridingCruise.speed || 6;
      this._syncTransform(t, dt, nightFactor);
      this._updateFx(dt);
      return;
    }

    // 0.2 正在坐在 3D 荷花花心 / 湖畔长椅 / 石凳 / 名亭 / 任意楼顶惬意赏景！
    if (this.sittingSeat) {
      this.sitGraceTimer = Math.max(0, this.sitGraceTimer - dt);
      this.pos.set(this.sittingSeat.x, this.sittingSeat.y, this.sittingSeat.z);
      this.speed = 0;
      // 坐着放烟花时自动平滑转向准星朝向，方便坐楼顶 360° 扫射夜空！
      if (this.fireworkId && this.fireworkFiring) {
        const aimYaw = this.camYaw + Math.PI;
        let diff = aimYaw - this.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.yaw += diff * Math.min(1, dt * 12);
      }
      if (this.sittingSeat.type === 'lotus' && Math.random() < 0.18) {
        this._spawnFx(this.pos.x + (Math.random() - 0.5) * 1.2, this.pos.y + 0.5, this.pos.z + (Math.random() - 0.5) * 1.2, 0xfff1a8, 0.75, 0.16);
      }
      if (this.sitGraceTimer <= 0) {
        const wantLeave = keys['KeyW'] || keys['KeyS'] || keys['KeyA'] || keys['KeyD'] ||
          keys['ArrowUp'] || keys['ArrowDown'] || keys['ArrowLeft'] || keys['ArrowRight'] ||
          (joy && (Math.abs(joy.joyX) > 0.35 || Math.abs(joy.joyY) > 0.35));
        if (wantLeave) {
          this._standUpFromSeat(false);
        }
      }
      this._syncTransform(t, dt, nightFactor);
      this._updateFx(dt);
      return;
    }

    if (this.sitReenterCooldown > 0) {
      this.sitReenterCooldown = Math.max(0, this.sitReenterCooldown - dt);
    }

    // 0.5 正在乘坐大摩天轮观景座舱！
    if (this.ridingFerrisCabin >= 0 && this.ferrisRef) {
      this.ferrisRef.getCabinWorldPos(this.ridingFerrisCabin, this.pos);
      this.speed = 0;
      this._syncTransform(t, dt, nightFactor);
      this._updateFx(dt);
      return;
    }

    // 1. 观光车环游
    if (this.ridingBus) {
      const seat = this.ridingBus.getSeatPose();
      this.pos.copy(seat.pos);
      this.yaw = seat.yaw;
      this.speed = this.ridingBus.currentSpeed;
      this._syncTransform(t, dt, nightFactor);
      this._updateFx(dt);
      return;
    }

    let fwd = 0, right = 0;
    if (keys['KeyW'] || keys['ArrowUp']) fwd += 1;
    if (keys['KeyS'] || keys['ArrowDown']) fwd -= 1;
    if (keys['KeyD'] || keys['ArrowRight']) right += 1;
    if (keys['KeyA'] || keys['ArrowLeft']) right -= 1;
    // 叠加手机横屏虚拟摇杆输入（支持 360° 模拟量控制）
    if (joy) {
      if (Math.abs(joy.joyY) > 0.05) fwd += joy.joyY;
      if (Math.abs(joy.joyX) > 0.05) right += joy.joyX;
    }

    const fxCam = -Math.sin(this.camYaw), fzCam = -Math.cos(this.camYaw);
    const rxCam = Math.cos(this.camYaw), rzCam = -Math.sin(this.camYaw);

    // 2. 直升机模式（修复阻力平衡公式！真实推背加速，最高 75 m/s ≈ 270 km/h；支持 Shift/悬停键一键刹停悬停与低空着陆圈！）
    if (this.inHeli) {
      const hoverBrake = !!(keys['ShiftLeft'] || keys['ShiftRight'] || keys['HeliBrake']);
      this.heliHoverBraking = hoverBrake;
      const ACCEL = hoverBrake ? 24 : 58;
      const MAX_SPD = hoverBrake ? 14 : 75;
      const DRAG = hoverBrake ? 4.4 : 0.65;
      const len = Math.hypot(fwd, right);
      let ax = 0, az = 0;
      if (len > 0.01) {
        const nf = fwd / len, nr = right / len;
        ax = (fxCam * nf + rxCam * nr) * ACCEL;
        az = (fzCam * nf + rzCam * nr) * ACCEL;
      }
      this.velX += (ax - this.velX * DRAG) * dt;
      this.velZ += (az - this.velZ * DRAG) * dt;
      if (hoverBrake && len <= 0.01 && Math.hypot(this.velX, this.velZ) < 0.35) {
        this.velX = 0;
        this.velZ = 0;
      }
      const hSpd = Math.hypot(this.velX, this.velZ);
      if (hSpd > MAX_SPD) {
        this.velX = (this.velX / hSpd) * MAX_SPD;
        this.velZ = (this.velZ / hSpd) * MAX_SPD;
      }
      this.speed = Math.hypot(this.velX, this.velZ);

      // 朝向平滑跟随飞行速度方向；悬停刹车时柔和对齐当前视线方向，方便第一视角对准屋顶/码头
      if (this.speed > 1.5) {
        const targetYaw = Math.atan2(this.velX, this.velZ);
        let diff = targetYaw - this.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.yaw += diff * Math.min(1, dt * 6);
        this.heliRoll = THREE.MathUtils.lerp(this.heliRoll, THREE.MathUtils.clamp(-diff * 0.5, -0.35, 0.35), dt * 6);
      } else {
        if (this.firstPerson && hoverBrake) {
          const aimYaw = this.camYaw + Math.PI;
          let diff = aimYaw - this.yaw;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          this.yaw += diff * Math.min(1, dt * 5);
        }
        this.heliRoll = THREE.MathUtils.lerp(this.heliRoll, 0, dt * 6);
      }
      const targetPitch = hoverBrake ? -Math.min(0.12, this.speed * 0.008) : Math.min(0.34, this.speed * 0.0055);
      this.heliPitch = THREE.MathUtils.lerp(this.heliPitch, targetPitch, dt * 5.5);

      let targetVy = 0;
      if (keys['Space']) targetVy = hoverBrake ? 12 : 30;
      else if (keys['KeyC'] || keys['ControlLeft']) targetVy = hoverBrake ? -9 : -26;
      this.velY = THREE.MathUtils.lerp(this.velY, targetVy, dt * (hoverBrake ? 10 : 6));

      // 高速直升机按 <=0.45m 子步进推进，防止 75m/s 单帧穿透 1~2m 城墙与楼板
      const totalDx = THREE.MathUtils.clamp(this.pos.x + this.velX * dt, WORLD.MIN_X + 10, WORLD.MAX_X - 10) - this.pos.x;
      const totalDz = THREE.MathUtils.clamp(this.pos.z + this.velZ * dt, WORLD.MIN_Z + 10, WORLD.MAX_Z - 10) - this.pos.z;
      const totalDy = THREE.MathUtils.clamp(this.pos.y + this.velY * dt, 0.6, 160) - this.pos.y;
      const maxAxisDelta = Math.max(Math.abs(totalDx), Math.abs(totalDz), Math.abs(totalDy));
      const heliSteps = Math.max(1, Math.min(10, Math.ceil(maxAxisDelta / 0.45)));
      const stepX = totalDx / heliSteps;
      const stepZ = totalDz / heliSteps;
      const stepY = totalDy / heliSteps;
      let hitX = false, hitZ = false, landed = false;
      for (let s = 0; s < heliSteps && !landed; s++) {
        if (!hitX && stepX !== 0) {
          const nx = this.pos.x + stepX;
          if (!this.collider.collidesBox(nx, this.pos.y, this.pos.z, 1.0, 2.2)) this.pos.x = nx;
          else { this.velX *= -0.2; hitX = true; }
        }
        if (!hitZ && stepZ !== 0) {
          const nz = this.pos.z + stepZ;
          if (!this.collider.collidesBox(this.pos.x, this.pos.y, nz, 1.0, 2.2)) this.pos.z = nz;
          else { this.velZ *= -0.2; hitZ = true; }
        }
        if (stepY !== 0) {
          const ny = this.pos.y + stepY;
          if (!this.collider.collidesBox(this.pos.x, ny, this.pos.z, 1.0, 2.2)) {
            this.pos.y = ny;
          } else if (this.velY < 0) {
            // 向下降落触及屋顶或地面 -> 稳稳收起直升机落地并清零姿态角！
            this.inHeli = false;
            this.heliHoverBraking = false;
            this.heliPitch = 0;
            this.heliRoll = 0;
            this.onGround = true;
            this.heli.group.visible = false;
            this.velX = this.velY = this.velZ = 0;
            landed = true;
          }
        }
      }

      // 计算实时离地/离屋顶高度 AGL + 低空掠水下洗水花（已移除多余地面着陆圆圈）
      if (this.inHeli) {
        const terrBelow = sampleTerrain(this.pos.x, this.pos.z);
        const structGround = this.collider ? this.collider.findGroundBelow(this.pos.x, this.pos.z, this.pos.y + 0.4) : -1;
        const surfY = terrBelow.isWater ? Math.max(0.12, structGround) : Math.max(terrBelow.height, structGround);
        this.heliAgl = Math.max(0, this.pos.y - surfY);
        // 低空掠过湖面时产生环状下洗气流白浪花
        if (terrBelow.isWater && structGround < 0.2 && this.pos.y < 6.8 && Math.random() < 0.55) {
          const ang = Math.random() * Math.PI * 2;
          const rad = 1.6 + Math.random() * 2.1;
          this._spawnFx(this.pos.x + Math.cos(ang) * rad, 0.16, this.pos.z + Math.sin(ang) * rad, 0xe8f9ff, 1.4, 0.26);
        }
      }
    }

    // 3. 降落伞滑翔模式（可控方位精准降落，含 0.36s 自由落体开伞过渡！）
    else if (this.parachuting) {
      if (this.paraDeployTimer > 0) {
        this.paraDeployTimer = Math.max(0, this.paraDeployTimer - dt);
        this.parachute.visible = false;
        this.velY = Math.max(-18, this.velY - 22 * dt);
        if (this.paraDeployTimer === 0) {
          this.parachute.visible = true;
          this.velY = -3.2; // 开伞瞬间柔和拉拽减速
          this.pendingImpactShake = Math.max(this.pendingImpactShake, 0.045);
        }
      } else {
        this.parachute.visible = true;
        this.velY = THREE.MathUtils.lerp(this.velY, -5.5, dt * 6);
      }
      const GLIDE_SPD = 14;
      const len = Math.hypot(fwd, right);
      let tx = 0, tz = 0;
      if (len > 0.01) {
        const nf = fwd / len, nr = right / len;
        tx = (fxCam * nf + rxCam * nr) * GLIDE_SPD;
        tz = (fzCam * nf + rzCam * nr) * GLIDE_SPD;
        const targetYaw = Math.atan2(tx, tz);
        let diff = targetYaw - this.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.yaw += diff * Math.min(1, dt * 6);
      }
      this.velX = THREE.MathUtils.lerp(this.velX, tx, dt * 4);
      this.velZ = THREE.MathUtils.lerp(this.velZ, tz, dt * 4);
      this.speed = Math.hypot(this.velX, this.velZ);

      const nx = THREE.MathUtils.clamp(this.pos.x + this.velX * dt, WORLD.MIN_X + 10, WORLD.MAX_X - 10);
      const nz = THREE.MathUtils.clamp(this.pos.z + this.velZ * dt, WORLD.MIN_Z + 10, WORLD.MAX_Z - 10);
      const ny = this.pos.y + this.velY * dt;

      if (!this.collider.collidesBox(nx, this.pos.y, this.pos.z, 0.4, 1.4)) this.pos.x = nx;
      if (!this.collider.collidesBox(this.pos.x, this.pos.y, nz, 0.4, 1.4)) this.pos.z = nz;

      // 落地到树冠/屋顶/地面，或者飘落入湖面 -> 自动收伞！
      const terr = sampleTerrain(this.pos.x, this.pos.z);
      const canopyPad = this.collider.getCanopyPadAt?.(this.pos.x, this.pos.z, this.pos.y, 0.34, 0.48);
      if (canopyPad && ny <= canopyPad.topY + 0.14 && this.pos.y >= canopyPad.topY - 0.52) {
        this.parachuting = false;
        this.parachute.visible = false;
        this.pos.y = canopyPad.topY;
        this.velX = this.velY = this.velZ = 0;
        this.onGround = true;
        this.jumpCount = 0;
        for (let i = 0; i < 6; i++) this._spawnFx(this.pos.x, canopyPad.topY + 0.12, this.pos.z, 0x8be45c, 1.9, 0.24);
      } else if (this.collider.collidesBox(this.pos.x, ny, this.pos.z, 0.4, 1.4)) {
        this.parachuting = false;
        this.parachute.visible = false;
        this.pos.y = Math.floor(this.pos.y + 0.05);
        for (let iter = 0; iter < 12 && this.collider.collidesBox(this.pos.x, this.pos.y, this.pos.z, 0.4, 1.4); iter++) {
          this.pos.y += 0.25;
        }
        this.velX = this.velY = this.velZ = 0;
        this.onGround = true;
      } else if (terr.isWater && ny <= 0.1) {
        this.parachuting = false;
        this.parachute.visible = false;
        this.swimming = true;
        this.pos.y = -0.35;
        this.velX = this.velY = this.velZ = 0;
      } else {
        this.pos.y = ny;
      }
    }

    // 4. 单踏板动能回收陆地驾驶（跑车 & 摩托）
    else if (this.inCar) {
      this._stepCar(dt, keys, joy);
    }

    // 5. 划船模式（升级 5 点船体包络防搁浅防穿模 + 木桨入水激起晶莹白浪花！）
    else if (this.inBoat) {
      const len = Math.hypot(fwd, right);
      const boatSpd = (keys['ShiftLeft'] || keys['ShiftRight']) ? 24 : 14;
      // 校验整艘小木船（中心 + 船首/船尾/左右舷 5 点包络）均在离岸 >= 1.35m 的水域且不碰撞码头/桥墩/演艺船/木牌桩！
      const boatHullClear = (bx, bz, byaw) => {
        if (getWaterSignedDist(bx, bz) < 1.35) return false;
        const fx = Math.sin(byaw), fz = Math.cos(byaw);
        const rx = Math.cos(byaw), rz = -Math.sin(byaw);
        const hullPts = [
          [bx + fx * 1.65, bz + fz * 1.65],
          [bx - fx * 1.65, bz - fz * 1.65],
          [bx + rx * 0.95, bz + rz * 0.95],
          [bx - rx * 0.95, bz - rz * 0.95],
        ];
        for (const [hx, hz] of hullPts) {
          if (getWaterSignedDist(hx, hz) < 0.75) return false;
          // 检测全部静态体素建筑（桥墩、亲水亭榭）与实心 AABB 盒（码头、演艺船、木牌桩）
          if (this.collider.isSolidInStaticStructures(hx, 0.85, hz)) return false;
        }
        return true;
      };

      if (len > 0.01) {
        const nf = fwd / len, nr = right / len;
        const mx = fxCam * nf + rxCam * nr, mz = fzCam * nf + rzCam * nr;
        const targetYaw = Math.atan2(mx, mz);
        let diff = targetYaw - this.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.yaw += diff * Math.min(1, dt * 10);
        const nx = THREE.MathUtils.clamp(this.pos.x + mx * boatSpd * dt, WORLD.MIN_X + 10, WORLD.MAX_X - 10);
        const nz = THREE.MathUtils.clamp(this.pos.z + mz * boatSpd * dt, WORLD.MIN_Z + 10, WORLD.MAX_Z - 10);
        if (boatHullClear(nx, nz, this.yaw)) {
          this.pos.x = nx; this.pos.z = nz;
        } else {
          if (boatHullClear(nx, this.pos.z, this.yaw)) this.pos.x = nx;
          if (boatHullClear(this.pos.x, nz, this.yaw)) this.pos.z = nz;
        }
        this.speed = THREE.MathUtils.lerp(this.speed, boatSpd, dt * 8);
        this.walkPhase += dt * 6.5;

        // 复刻参考海报：两侧木桨划水处溅起纯白晶莹浪花粒子！
        if (t - this.lastOarSplash > 0.16) {
          this.lastOarSplash = t;
          const rx = Math.cos(this.yaw) * 1.45, rz = -Math.sin(this.yaw) * 1.45;
          this._spawnFx(this.pos.x + rx, 0.14, this.pos.z + rz, 0xf2fbff, 1.8, 0.24);
          this._spawnFx(this.pos.x - rx, 0.14, this.pos.z - rz, 0xf2fbff, 1.8, 0.24);
        }
      } else {
        this.speed = THREE.MathUtils.lerp(this.speed, 0, dt * 8);
      }
      // 若意外处于浅滩边缘，温和推回安全水深
      const curWd = getWaterSignedDist(this.pos.x, this.pos.z);
      if (curWd < 1.2) {
        const push = getWaterPushDir(this.pos.x, this.pos.z);
        this.pos.x += push.x * (1.25 - curWd);
        this.pos.z += push.z * (1.25 - curWd);
      }
      this.pos.y = 0.08 + Math.sin(t * 2.8) * 0.06;
    }

    // 6. 陆地步行 / 爬楼 / 下水自动游泳
    else {
      const shift = keys['ShiftLeft'] || keys['ShiftRight'];
      const walkSpd = this.swimming ? (shift ? 11 : 7) : (shift ? 15 : 9.5);
      const len = Math.hypot(fwd, right);
      const aimLook = this.armed || !!(this.fireworkId && this.fireworkFiring);
      const stride = this.armed ? Math.min(1, len) : 1;
      let mx = 0, mz = 0;
      if (len > 0.01) {
        const nf = fwd / len, nr = right / len;
        mx = (fxCam * nf + rxCam * nr) * stride;
        mz = (fzCam * nf + rzCam * nr) * stride;
        // 持枪战斗或燃放烟花时始终面朝准星方向，支持边走边扫射夜空；空手漫游时面朝移动方向
        const targetYaw = aimLook ? (this.camYaw + Math.PI) : Math.atan2(mx, mz);
        let diff = targetYaw - this.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.yaw += diff * Math.min(1, dt * (aimLook ? 14 : 11));
        this.speed = THREE.MathUtils.lerp(this.speed, walkSpd * stride, dt * 8);
        this.walkPhase += dt * (shift ? 15 : 11) * stride;
      } else {
        if (aimLook) {
          const aimYaw = this.camYaw + Math.PI;
          let diff = aimYaw - this.yaw;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          this.yaw += diff * Math.min(1, dt * 12);
        }
        this.speed = THREE.MathUtils.lerp(this.speed, 0, dt * 8);
      }

      const tryHorizontal = (dx, dz) => {
        const tx = THREE.MathUtils.clamp(this.pos.x + dx, WORLD.MIN_X + 10, WORLD.MAX_X - 10);
        const tz = THREE.MathUtils.clamp(this.pos.z + dz, WORLD.MIN_Z + 10, WORLD.MAX_Z - 10);
        const boxH = this.swimming ? 1.0 : 1.4;
        if (!this.collider.collidesBox(tx, this.pos.y, tz, 0.38, boxH)) {
          this.pos.x = tx; this.pos.z = tz; return true;
        }
        if (this.onGround || this.swimming || this.climbingRide) {
          for (const lift of [0.55, 1.15]) {
            if (!this.collider.collidesBox(tx, this.pos.y + lift, tz, 0.38, boxH)) {
              this.pos.x = tx; this.pos.z = tz; this.pos.y += lift; return true;
            }
          }
        }
        return false;
      };
      const stepX = mx * walkSpd * dt;
      const stepZ = mz * walkSpd * dt;
      const movedX = Math.abs(stepX) > 1e-5 ? tryHorizontal(stepX, 0) : true;
      const movedZ = Math.abs(stepZ) > 1e-5 ? tryHorizontal(0, stepZ) : true;

      // 游乐设施全员可攀爬（贴近游乐园任意立柱/钢架/城堡墙体/旋转木马中柱按前进即自动手脚并用攀爬登顶！）
      let didClimbRide = false;
      if (len > 0.05 && (!movedX || !movedZ) && this.playgroundRef?.isInPlaygroundZone?.(this.pos.x, this.pos.z)) {
        const dirLenH = Math.hypot(mx, mz) || 1;
        const pxAhead = this.pos.x + (mx / dirLenH) * 0.62;
        const pzAhead = this.pos.z + (mz / dirLenH) * 0.62;
        const hitRideWall =
          this.collider.isSolidInStaticStructures(pxAhead, this.pos.y + 0.55, pzAhead) ||
          this.collider.isSolidInStaticStructures(pxAhead, this.pos.y + 1.25, pzAhead);
        if (hitRideWall && !this.collider.collidesBox(this.pos.x, this.pos.y + 0.38, this.pos.z, 0.36, 1.38)) {
          this.velY = 6.6;
          this.pos.y += this.velY * dt;
          this.onGround = false;
          this.swimming = false;
          this.jumpCount = 0;
          didClimbRide = true;
          if (Math.random() < 0.28) {
            this._spawnFx(pxAhead, this.pos.y + 0.4, pzAhead, 0xffe8a3, 1.4, 0.2);
          }
        }
      }
      this.climbingRide = didClimbRide;
      this.onMovingPlatform = false;

      if (this.waterJumpCooldown > 0) this.waterJumpCooldown = Math.max(0, this.waterJumpCooldown - dt);
      if (this.trampolineCooldown > 0) this.trampolineCooldown = Math.max(0, this.trampolineCooldown - dt);
      const terr = sampleTerrain(this.pos.x, this.pos.z);
      // 检查是否直接跳上了游乐园动态设施（旋转木马转盘/起伏彩马/双人马车/顶棚、摩天轮吊篮、海盗船甲板、过山车车厢、秋千踏板！）
      const rideSurf = !didClimbRide
        ? this.playgroundRef?.queryMovingSurface?.(this.pos.x, this.pos.y, this.pos.z, this.velY)
        : null;
      // 检查脚下是否有 3D 荷叶支撑平台或树冠/轨道/滑道踏板（荷叶踏波 / 轻功跃树 / 爬轨道稳稳站立，从下往上跳不顶头！）
      const onLotusPad = !rideSurf && !didClimbRide ? this.collider.getLotusPadAt(this.pos.x, this.pos.z, 0.22) : null;
      const padSupport = onLotusPad && this.pos.y >= onLotusPad.topY - 0.55 && this.velY <= 0.5;
      const nextStepY = this.pos.y + Math.min(0, this.velY) * dt;
      const onCanopyPad = !rideSurf && !didClimbRide && !padSupport
        ? this.collider.getCanopyPadAt?.(this.pos.x, this.pos.z, this.pos.y, 0.26, 0.56)
        : null;
      const canopySupport = !!(
        onCanopyPad &&
        this.velY <= 0.5 &&
        this.pos.y >= onCanopyPad.topY - 0.56 &&
        nextStepY <= onCanopyPad.topY + 0.14
      );
      const inWaterZone = !rideSurf && !didClimbRide && !padSupport && !canopySupport && this.waterJumpCooldown <= 0 && terr.isWater && this.pos.y < 0.22 && !this.collider.collidesBox(this.pos.x, this.pos.y - 0.3, this.pos.z, 0.38, 0.2);
      if (didClimbRide) {
        this._lastRideSurfId = null;
      } else if (rideSurf) {
        if (this._lastRideSurfId !== rideSurf.id && this.velY < -1.5) {
          for (let i = 0; i < 6; i++) {
            this._spawnFx(this.pos.x, rideSurf.topY + 0.12, this.pos.z, i % 2 ? 0xffd166 : 0xff8fab, 1.8, 0.22);
          }
        }
        this.pos.x = THREE.MathUtils.clamp(this.pos.x + rideSurf.dx, WORLD.MIN_X + 10, WORLD.MAX_X - 10);
        this.pos.z = THREE.MathUtils.clamp(this.pos.z + rideSurf.dz, WORLD.MIN_Z + 10, WORLD.MAX_Z - 10);
        this.pos.y = rideSurf.topY;
        if (rideSurf.dYaw) this.yaw += rideSurf.dYaw;
        this.velY = 0;
        this.swimming = false;
        this.onGround = true;
        this.onMovingPlatform = true;
        this.jumpCount = 0;
        this._lastRideSurfId = rideSurf.id;
      } else if (padSupport) {
        this._lastRideSurfId = null;
        const targetPadY = onLotusPad.topY - (onLotusPad.sink || 0);
        if (!this.onGround && this.velY < -3) {
          for (let i = 0; i < 6; i++) this._spawnFx(this.pos.x, 0.22, this.pos.z, 0xe8fbff, 1.8, 0.22);
        }
        this.pos.y = targetPadY;
        this.velY = 0;
        this.swimming = false;
        this.onGround = true;
        this.jumpCount = 0;
      } else if (canopySupport) {
        this._lastRideSurfId = null;
        if (!this.onGround && this.velY < -3) {
          for (let i = 0; i < 5; i++) this._spawnFx(this.pos.x, onCanopyPad.topY + 0.1, this.pos.z, 0x8be45c, 1.7, 0.22);
        }
        this.pos.y = onCanopyPad.topY;
        this.velY = 0;
        this.swimming = false;
        this.onGround = true;
        this.jumpCount = 0;
      } else if (inWaterZone) {
        this._lastRideSurfId = null;
        this.swimming = true;
        this.onGround = false;
        this.jumpCount = 0;
        const targetY = -0.35 + Math.sin(t * 3.5) * 0.08;
        this.pos.y = THREE.MathUtils.lerp(this.pos.y, targetY, Math.min(1, dt * 8));
        this.velY = 0;
        if (len > 0.01 && Math.random() < 0.45) this._spawnFx(this.pos.x, 0.15, this.pos.z, 0xe8f9ff, 1.5, 0.24);
      } else {
        this._lastRideSurfId = null;
        this.swimming = false;
        const grounded = this.collider.hasGroundSupport(this.pos.x, this.pos.y, this.pos.z, 0.38);
        if (grounded && this.velY <= 0) {
          this.velY = 0;
          this.onGround = true;
          this.jumpCount = 0;
        } else {
          this.velY -= 24 * dt;
          const dy = this.velY * dt;
          if (this.velY <= 0) {
            // 垂直高速下落按 <=0.4m 子步进，防止高处跃下穿透 0.85m 桥面或薄楼板
            const vSteps = Math.max(1, Math.min(8, Math.ceil(Math.abs(dy) / 0.4)));
            const subDy = dy / vSteps;
            let hitGround = false;
            for (let s = 0; s < vSteps; s++) {
              const testY = this.pos.y + subDy;
              if (this.collider.collidesBox(this.pos.x, testY, this.pos.z, 0.38, 1.4)) {
                this.pos.y = Math.floor(testY) + 1;
                for (let iter = 0; iter < 12 && this.collider.collidesBox(this.pos.x, this.pos.y, this.pos.z, 0.38, 1.4); iter++) {
                  this.pos.y += 1;
                }
                this.velY = 0;
                this.onGround = true;
                this.jumpCount = 0;
                hitGround = true;
                break;
              }
              this.pos.y = testY;
            }
            if (!hitGround) this.onGround = false;
          } else {
            const nextY = this.pos.y + dy;
            if (this.collider.collidesBox(this.pos.x, nextY, this.pos.z, 0.38, 1.4)) this.velY = 0;
            else this.pos.y = nextY;
          }
        }

        // 西北游乐园彩色弹跳蹦床：踏上自动触发高空弹跳 + 彩星粒子（天然支持多人同跳！）
        if (this.trampolines && this.trampolines.length > 0 && this.velY <= 1.2 && this.trampolineCooldown <= 0) {
          for (let ti = 0; ti < this.trampolines.length; ti++) {
            const tr = this.trampolines[ti];
            if (
              Math.hypot(this.pos.x - tr.x, this.pos.z - tr.z) <= tr.r &&
              this.pos.y >= tr.y - 1.1 &&
              this.pos.y <= tr.y + 0.6
            ) {
              this.pos.y = tr.y + 0.12;
              this.velY = 18.2;
              this.trampolineCooldown = 0.2;
              this.onGround = false;
              this.jumpCount = 1;
              tr.triggerBounce?.();
              this.onTrampolineBounce?.(tr);
              for (let k = 0; k < 10; k++) {
                this._spawnFx(tr.x, tr.y + 0.3, tr.z, k % 2 ? 0xffd166 : 0xff8fab, 3.2, 0.3);
              }
              break;
            }
          }
        }
      }
    }

    // 高速驾驶/飞行时动态拉大 FOV 增强极致速度感！（第一视角氮气/小喷额外弹性拉升）
    if (camera) {
      const boostFovBonus = this.inCar && this.firstPerson
        ? ((this.nitroTimer > 0 ? 5.5 : 0) + (this.miniBoostTimer > 0 ? 3.5 : 0))
        : 0;
      const targetFov = 56 + Math.min(18, this.speed * 0.28) + boostFovBonus;
      if (Math.abs(camera.fov - targetFov) > 0.05) {
        camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, dt * 5.5);
        camera.updateProjectionMatrix();
      }
    }

    this._syncTransform(t, dt, nightFactor);
    this._updateFx(dt);
  }

  _updateFx(dt) {
    this.fxBits.begin();
    for (let i = this.fxList.length - 1; i >= 0; i--) {
      const f = this.fxList[i];
      f.age += dt;
      if (f.age >= f.life) { this.fxList.splice(i, 1); continue; }
      f.x += f.vx * dt; f.y += f.vy * dt; f.z += f.vz * dt; f.vy -= 5.5 * dt;
      this.fxBits.add(f.x, f.y, f.z, f.size * (1 - f.age / f.life), f.color, 1.0, f.age * 4);
    }
    this.fxBits.end();
  }

  _syncTransform(t, dt, nightFactor = 0) {
    this.root.position.copy(this.pos);
    if (this.activeRideId) {
      if (this.activeRidePose.hasQuat) {
        this.root.quaternion.set(
          this.activeRidePose.qx,
          this.activeRidePose.qy,
          this.activeRidePose.qz,
          this.activeRidePose.qw,
        );
      } else {
        this.root.rotation.order = 'YXZ';
        this.root.rotation.set(this.activeRidePose.pitch, this.activeRidePose.yaw, this.activeRidePose.roll);
      }
    } else {
      this.root.rotation.order = 'XYZ';
      this.root.rotation.set(0, this.yaw, 0);
    }
    const hideAvatarForFP = !!(
      this.activeRideId && this.activeRideKind === 'coaster'
        ? this.isCoasterFirstPerson()
        : this.firstPerson
    );
    if (this.tuanMesh.visible === hideAvatarForFP) {
      this.tuanMesh.visible = !hideAvatarForFP;
    }
    this.tuanMesh.rotation.set(0, 0, 0);
    this.tuanMesh.scale.setScalar(0.115);

    if (this.activeRideId) {
      if (this.activeRidePose.sitting) {
        this.tuanMesh.position.y = 0.05;
        this.tuanMesh.scale.set(0.122, 0.104, 0.122);
      } else {
        this.tuanMesh.position.y = 0.12;
      }
    } else if (this.sittingSeat) {
      // 萌系闲坐姿态：圆滚滚团子微压扁坐稳、身体惬意微仰、脑袋悠闲左右看湖景！
      this.tuanMesh.position.y = 0.04 + Math.sin(t * 2.2) * 0.025;
      this.tuanMesh.scale.set(0.124, 0.102, 0.124);
      this.tuanMesh.rotation.x = -0.14;
      this.tuanMesh.rotation.y = Math.sin(t * 1.15) * 0.26;
      this.tuanMesh.rotation.z = Math.sin(t * 1.8) * 0.06;
    } else if (this.inHeli) {
      this.tuanMesh.position.y = 1.15;
      this.heli.group.rotation.x = this.heliPitch;
      this.heli.group.rotation.z = this.heliRoll;
      this.heli.mainRotor.rotation.y = t * 34;
      this.heli.tailRotor.rotation.x = t * 40;
      if (this.heli.rotorDisc) this.heli.rotorDisc.rotation.z = -t * 18;
      if (this.heli.canopyGlassMat) {
        this.heli.canopyGlassMat.opacity = this.firstPerson ? 0.13 : 0.3;
      }
      if (this.heli.cyclicStick) {
        this.heli.cyclicStick.rotation.x = THREE.MathUtils.clamp(this.heliPitch * 0.7, -0.28, 0.28);
        this.heli.cyclicStick.rotation.z = THREE.MathUtils.clamp(this.heliRoll * 0.75, -0.28, 0.28);
      }
      if (this.heli.heliLedMat) {
        this.heli.heliLedMat.color.setHex(
          this.heliHoverBraking ? 0x34d399 : (this.heliAgl < 7.5 ? 0xfbbf24 : 0x38bdf8),
        );
      }
    } else if (this.parachuting) {
      this.tuanMesh.position.y = 0.15;
      this.tuanMesh.rotation.z = Math.sin(t * 3.2) * 0.12;
      this.parachute.rotation.z = Math.sin(t * 3.2) * 0.1;
    } else if (this.inCar) {
      if (this.inMoto) {
        this.tuanMesh.position.y = 1.04;
        this.tuanMesh.rotation.z = this.motoLean * 0.92;
        this.tuanMesh.rotation.x = 0.08 + this.motoWheelie * 0.45;
        if (this.moto.handlebar) {
          this.moto.handlebar.rotation.y = -this.carSteerSmooth * 0.44;
        }
        if (this.moto.screenMat) {
          this.moto.screenMat.opacity = this.firstPerson ? 0.14 : 0.36;
        }
        if (this.moto.dashLedMat) {
          const isBoost = this.nitroTimer > 0 || this.miniBoostTimer > 0;
          this.moto.dashLedMat.color.setHex(isBoost ? 0xffe066 : this.drifting ? 0xff7b54 : 0x38bdf8);
        }
        for (const w of this.moto.wheels) w.rotation.x += this.carSpeed * dt * 2.1;
      } else {
        this.tuanMesh.position.y = 0.95;
        if (this.car.carGlassMat) {
          this.car.carGlassMat.opacity = this.firstPerson ? 0.14 : 0.34;
        }
        if (this.car.steeringWheel) {
          this.car.steeringWheel.rotation.z = -this.carSteerSmooth * 0.85;
        }
        if (this.car.dashLedMat) {
          const isBoost = this.nitroTimer > 0 || this.miniBoostTimer > 0;
          this.car.dashLedMat.color.setHex(isBoost ? 0xffe066 : this.drifting ? 0xff7b54 : 0x38bdf8);
        }
        for (const w of this.car.wheels) w.rotation.x += this.carSpeed * dt * 1.8;
      }
    } else if (this.inBoat) {
      this.tuanMesh.position.y = 0.48;
      this.tuanMesh.rotation.z = Math.sin(t * 2.1) * 0.04;
      if (this.boatStyle === 'swan') {
        this.swanBoat.wheel.rotation.x += (1.2 + this.speed * 0.55) * dt;
      } else {
        const swing = Math.sin(this.walkPhase) * Math.min(1, this.speed / 8) * 0.55;
        this.boat.oarL.rotation.y = -0.35 + swing;
        this.boat.oarR.rotation.y = 0.35 - swing;
      }
    } else if (this.swimming) {
      this.tuanMesh.position.y = -0.25;
      this.tuanMesh.rotation.x = 0.32;
      this.tuanMesh.rotation.z = Math.sin(t * 7) * 0.14;
    } else if (this.ridingBus) {
      this.tuanMesh.position.y = 0.15;
    } else if (this.climbingRide) {
      this.tuanMesh.position.y = 0.16 + Math.abs(Math.sin(t * 14)) * 0.14;
      this.tuanMesh.rotation.x = -0.22;
      this.tuanMesh.rotation.z = Math.sin(t * 14) * 0.15;
    } else {
      const hop = Math.abs(Math.sin(this.walkPhase)) * Math.min(1, this.speed / 6) * 0.3;
      this.tuanMesh.position.y = 0.12 + hop;
      this.tuanMesh.rotation.z = Math.sin(this.walkPhase) * Math.min(1, this.speed / 6) * 0.08;
    }

    // 趣味姿态动作动画（挥手 / 欢呼 / 鼓掌 / 静心打坐）
    if (this.activeEmote) {
      if (this.speed > 0.6 || !this.onGround) {
        this.activeEmote = null;
        this.emoteTimer = 0;
      } else {
        this.emoteElapsed += dt;
        if (this.emoteTimer > 0) {
          this.emoteTimer -= dt;
          if (this.emoteTimer <= 0) {
            this.activeEmote = null;
            this.emoteTimer = 0;
          }
        }
        const et = this.emoteElapsed;
        if (this.activeEmote === 'wave') {
          this.tuanMesh.position.y += Math.abs(Math.sin(et * 6.2)) * 0.12;
          this.tuanMesh.rotation.z = Math.sin(et * 10.5) * 0.24;
          this.tuanMesh.rotation.y = Math.sin(et * 5.2) * 0.32;
        } else if (this.activeEmote === 'cheer') {
          const jump = Math.abs(Math.sin(et * 8.2));
          this.tuanMesh.position.y += jump * 0.48;
          this.tuanMesh.scale.set(0.115 * (1 - jump * 0.08), 0.115 * (1 + jump * 0.14), 0.115 * (1 - jump * 0.08));
          this.tuanMesh.rotation.y = et * 5.4;
          this.tuanMesh.rotation.z = Math.sin(et * 12) * 0.14;
        } else if (this.activeEmote === 'clap') {
          const beat = Math.abs(Math.sin(et * 11));
          this.tuanMesh.position.y += beat * 0.08;
          this.tuanMesh.scale.set(0.115 * (1 + beat * 0.08), 0.115 * (1 - beat * 0.06), 0.115 * (1 + beat * 0.08));
          this.tuanMesh.rotation.x = -0.1 - beat * 0.14;
          this.tuanMesh.rotation.z = Math.sin(et * 5.5) * 0.1;
        } else if (this.activeEmote === 'meditate') {
          const hover = Math.sin(et * 2.4) * 0.09;
          this.tuanMesh.position.y = 0.24 + hover;
          this.tuanMesh.scale.set(0.124, 0.102, 0.124);
          this.tuanMesh.rotation.x = -0.06;
          this.tuanMesh.rotation.y = Math.sin(et * 0.9) * 0.16;
          if (Math.random() < 0.08) {
            this._spawnFx(this.pos.x + (Math.random() - 0.5) * 0.9, this.pos.y + 0.35, this.pos.z + (Math.random() - 0.5) * 0.9, 0x9ef0d2, 0.75, 0.14);
          }
        }
      }
    }

    // 同步随身烟花模型姿态、炮管旋转与仰角瞄准（在第一人称过山车时隐藏）
    if (this.fireworkHolder) {
      const showFw = !!this.fireworkId && !hideAvatarForFP && !this.inHeli && !this.inCar;
      this.fireworkHolder.visible = showFw;
      if (showFw) {
        const baseY = this.sittingSeat ? 0.72 : this.inBoat ? 1.15 : 0.96;
        const recoil = this.fireworkFiring && this.fireworkId === 'gatling' ? Math.sin(t * 54) * 0.045 : 0;
        this.fireworkHolder.position.set(0.74, baseY, 0.36 - recoil);
        if (this.fireworkId === 'sparkler') {
          this.fireworkHolder.rotation.set(
            Math.sin(t * 3.1) * 0.14,
            Math.cos(t * 2.4) * 0.18,
            Math.sin(t * 2.8) * 0.12,
          );
        } else {
          // 烟花炮口/礼花筒随镜头仰角抬高（抬仰角越大、炮口越朝天空）
          const pitchAim = THREE.MathUtils.clamp(-0.22 + (this.camPitch ?? 0.14) * 0.85, -0.95, 0.45);
          this.fireworkHolder.rotation.set(pitchAim, 0, 0);
        }
        const barrel = this.fireworkHolder.children[0]?.userData?.barrelSpin;
        if (barrel) {
          barrel.rotation.z += dt * (this.fireworkFiring ? 24 : 2.2);
        }
      }
    }

    // 同步头顶 3D 名牌血条与冒泡聊天气泡高度（载具/坐姿自动抬升且互不遮挡）
    const headY = this.inHeli
      ? 4.05
      : this.inCar
        ? 3.35
        : this.sittingSeat
          ? 2.55
          : this.inBoat
            ? 3.1
            : 2.85;
    if (this.nameplate) {
      this.nameplate.setBaseHeight(headY);
    }
    if (this.chatBubble) {
      const bubbleY = this.nameplate?.sprite?.visible ? headY + 1.05 : headY;
      this.chatBubble.setBaseHeight(bubbleY);
      this.chatBubble.update(dt);
    }
  }

  updateCamera(camera, dt = 0.016) {
    // 过山车第一人称震撼前排视角：严格右手正交基 + 丝滑四元数随轨俯仰/弯道内倾 + 支持鼠标自由左右环顾大明湖！
    if (this.isCoasterFirstPerson()) {
      if (camera.near !== 0.22) {
        camera.near = 0.22;
        camera.updateProjectionMatrix();
      }
      if (this.activeRidePose.hasQuat) {
        this._fpTargetQuat.set(
          this.activeRidePose.qx,
          this.activeRidePose.qy,
          this.activeRidePose.qz,
          this.activeRidePose.qw,
        );
      } else {
        this._fpEuler.set(this.activeRidePose.pitch, this.activeRidePose.yaw, this.activeRidePose.roll, 'YXZ');
        this._fpTargetQuat.setFromEuler(this._fpEuler);
      }
      if (!this._fpQuatInit) {
        this._fpQuat.copy(this._fpTargetQuat);
        this._fpQuatInit = true;
      } else {
        const slerpT = 1 - Math.exp(-15 * Math.max(0.001, dt));
        this._fpQuat.slerp(this._fpTargetQuat, slerpT);
      }

      // 车体局部基准：fwd = +Z（车头正前方），up = +Y（车厢头顶）
      this._fpFwd.set(0, 0, 1).applyQuaternion(this._fpQuat);
      this._fpUp.set(0, 1, 0).applyQuaternion(this._fpQuat);

      // 叠加乘客自由转头偏移（fpLookYaw / fpLookPitch），方便沿途左右俯瞰大明湖与超然楼
      this._fpEuler.set(this.fpLookPitch, this.fpLookYaw, 0, 'YXZ');
      this._fpLookQuat.setFromEuler(this._fpEuler);
      this._fpFinalQuat.copy(this._fpQuat).multiply(this._fpLookQuat);

      this._fpLookFwd.set(0, 0, 1).applyQuaternion(this._fpFinalQuat);
      this._fpLookUp.set(0, 1, 0).applyQuaternion(this._fpFinalQuat);

      // 真实坐姿人眼位置：高于座面 1.32m、略向前探 0.36m（龙头与铁轨尽收眼底，零穿模）
      camera.position.set(
        this.pos.x + this._fpUp.x * 1.32 + this._fpFwd.x * 0.36,
        this.pos.y + this._fpUp.y * 1.32 + this._fpFwd.y * 0.36,
        this.pos.z + this._fpUp.z * 1.32 + this._fpFwd.z * 0.36,
      );
      camera.up.copy(this._fpLookUp);
      camera.lookAt(
        camera.position.x + this._fpLookFwd.x * 50,
        camera.position.y + this._fpLookFwd.y * 50,
        camera.position.z + this._fpLookFwd.z * 50,
      );
      return;
    }
    this._fpQuatInit = false;
    if (camera.up.y !== 1 || camera.up.x !== 0 || camera.up.z !== 0) {
      camera.up.set(0, 1, 0);
    }

    // 全局第一视角畅游模式：人眼高度沉浸式漫游大明湖、室内展厅与全载具驾驶舱（零挡风遮挡/零穿模）
    // 注：在过山车上若玩家主动切到全景（coasterViewOverride === 'tp'），则跳过全局第一视角以保持全景追尾
    if (this.firstPerson && !(this.activeRideId && this.activeRideKind === 'coaster' && this.coasterViewOverride === 'tp')) {
      if (camera.near !== 0.22) {
        camera.near = 0.22;
        camera.updateProjectionMatrix();
      }
      if (this.tuanMesh && this.tuanMesh.visible) this.tuanMesh.visible = false;
      this._fpElapsed += Math.max(0.001, dt);
      const safeDt = Math.max(0.001, Math.min(0.05, dt));
      const sinY = Math.sin(this.yaw);
      const cosY = Math.cos(this.yaw);

      let viewYaw = this.camYaw;
      let viewPitch = this.camPitch;
      let camRoll = 0;

      if (!this.fpEyeYInit) {
        this.fpSmoothEyeY = this.pos.y;
        this.fpEyeYInit = true;
      }

      let eyeX = this.pos.x;
      let eyeY = Math.max(0.85, this.pos.y + 1.62);
      let eyeZ = this.pos.z;

      if (this.inCar) {
        const isMoto = this.inMoto;
        // 悬架平滑：吸收过台阶 +1.15m 与上下拱桥突变，彻底消除第一视角跳帧感
        const suspRate = 1 - Math.exp(-14 * safeDt);
        this.fpSmoothEyeY = THREE.MathUtils.lerp(this.fpSmoothEyeY, this.pos.y, suspRate);

        // 跑车座舱 / 摩托骑行第一视角：车把或方向盘自然入画，前方道路视野极度开阔
        const localZ = isMoto ? -0.14 : 0.08;
        const speedVib = Math.min(1, this.speed / 28) * Math.sin(this._fpElapsed * (isMoto ? 38 : 32)) * 0.006;
        eyeX = this.pos.x + sinY * localZ;
        eyeY = this.fpSmoothEyeY + (isMoto ? 1.98 : 2.06) + speedVib;
        eyeZ = this.pos.z + cosY * localZ;

        // 柔和继承坡度俯仰 + 摩托压弯微滚转（临场感与防晕平衡）
        const activePitch = isMoto ? (this.moto?.group?.rotation?.x ?? 0) : (this.car?.group?.rotation?.x ?? 0);
        const targetFpPitch = activePitch * 0.4 + this.carPitchKick;
        this._fpCarPitch = THREE.MathUtils.lerp(this._fpCarPitch, targetFpPitch, 1 - Math.exp(-10 * safeDt));
        const targetFpRoll = isMoto
          ? THREE.MathUtils.clamp(-this.motoLean * 0.34, -0.14, 0.14)
          : THREE.MathUtils.clamp(
              this.driftSlip * 0.19 + this.carSteerSmooth * Math.min(1, this.speed / 22) * 0.022,
              -0.06,
              0.06,
            );
        this._fpCarRoll = THREE.MathUtils.lerp(this._fpCarRoll, targetFpRoll, 1 - Math.exp(-9 * safeDt));

        // 过弯轻微看弯心（仅未手动转头且非倒车后视时生效）
        const lookIntoTurn = this.manualLookCooldown <= 0 && !this.carRearLook
          ? -this.carSteerSmooth * Math.min(1, this.speed / 18) * 0.065
          : 0;
        viewYaw = this.camYaw + lookIntoTurn + (this.carRearLook ? Math.PI : 0);
        viewPitch = THREE.MathUtils.clamp(this.camPitch + (this.carRearLook ? 0 : this._fpCarPitch), -0.92, 0.85);
        camRoll = this.carRearLook ? 0 : this._fpCarRoll;
      } else if (this.inHeli) {
        this.fpSmoothEyeY = this.pos.y;
        // 将人眼位置锚定到直升机局部座舱坐标系（随 heliPitch / heliRoll 同步变换，前移避开机顶确保 100% 零遮挡）
        this._fpHeliEuler.set(this.heliPitch, this.yaw, this.heliRoll, 'YXZ');
        this._fpHeliQuat.setFromEuler(this._fpHeliEuler);
        const rotorVib = (0.004 + Math.min(0.006, this.speed * 0.00012)) * Math.sin(this._fpElapsed * 46);
        this._fpLocalEye.set(0, 1.98 + rotorVib, 1.18).applyQuaternion(this._fpHeliQuat);
        eyeX = this.pos.x + this._fpLocalEye.x;
        eyeY = this.pos.y + this._fpLocalEye.y;
        eyeZ = this.pos.z + this._fpLocalEye.z;

        // 阻尼继承 30% 机身俯仰与滚转，兼顾压坡度飞行质感与长时间游览防晕动
        const damp = 1 - Math.exp(-8 * safeDt);
        this._fpHeliPitch = THREE.MathUtils.lerp(this._fpHeliPitch, this.heliPitch * 0.3, damp);
        this._fpHeliRoll = THREE.MathUtils.lerp(this._fpHeliRoll, this.heliRoll * 0.32, damp);
        viewPitch = THREE.MathUtils.clamp(this.camPitch + this._fpHeliPitch, -1.05, 1.05);
        camRoll = THREE.MathUtils.clamp(this._fpHeliRoll, -0.14, 0.14);
      } else if (this.inBoat) {
        this.fpSmoothEyeY = this.pos.y;
        // 游船视角：高于船舷，白天鹅脚踏船偏左驾座避开中央鹅颈遮挡
        const localX = this.boatStyle === 'swan' ? -0.45 : 0;
        const localZ = 0.15;
        eyeX = this.pos.x + localX * cosY + localZ * sinY;
        eyeY = this.pos.y + (this.boatStyle === 'swan' ? 1.92 : 1.85);
        eyeZ = this.pos.z - localX * sinY + localZ * cosY;
      } else if (this.activeRideId) {
        this.fpSmoothEyeY = this.pos.y;
        eyeX = this.pos.x;
        eyeY = this.pos.y + (this.activeRidePose.sitting ? 1.28 : 1.56);
        eyeZ = this.pos.z;
      } else if (this.sittingSeat) {
        this.fpSmoothEyeY = this.pos.y;
        eyeX = this.pos.x;
        eyeY = this.pos.y + 1.25;
        eyeZ = this.pos.z;
      } else if (this.swimming) {
        this.fpSmoothEyeY = this.pos.y;
        const cp = Math.cos(viewPitch);
        eyeX = this.pos.x - Math.sin(viewYaw) * cp * 0.16;
        eyeY = Math.max(0.68, this.pos.y + 1.12);
        eyeZ = this.pos.z - Math.cos(viewYaw) * cp * 0.16;
      } else {
        this.fpSmoothEyeY = this.pos.y;
        const cp = Math.cos(viewPitch);
        eyeX = this.pos.x - Math.sin(viewYaw) * cp * 0.16;
        eyeY = Math.max(0.85, this.pos.y + 1.62);
        eyeZ = this.pos.z - Math.cos(viewYaw) * cp * 0.16;
      }

      const cp = Math.cos(viewPitch);
      const fwdX = -Math.sin(viewYaw) * cp;
      const fwdY = -Math.sin(viewPitch);
      const fwdZ = -Math.cos(viewYaw) * cp;

      if (Math.abs(camRoll) > 1e-4) {
        const rightX = Math.cos(viewYaw);
        const rightZ = -Math.sin(viewYaw);
        const sinR = Math.sin(camRoll);
        const cosR = Math.cos(camRoll);
        camera.up.set(rightX * sinR, cosR, rightZ * sinR).normalize();
      } else if (camera.up.y !== 1 || camera.up.x !== 0 || camera.up.z !== 0) {
        camera.up.set(0, 1, 0);
      }

      camera.position.set(eyeX, eyeY, eyeZ);
      camera.lookAt(eyeX + fwdX * 50, eyeY + fwdY * 50, eyeZ + fwdZ * 50);
      return;
    }
    if (camera.near !== 0.5) {
      camera.near = 0.5;
      camera.updateProjectionMatrix();
    }

    const canOverShoulder =
      this.armed &&
      !this.inCar &&
      !this.inHeli &&
      !this.ridingBus &&
      !this.ridingCruise &&
      this.ridingFerrisCabin < 0 &&
      !this.activeRideId &&
      !this.sittingSeat;
    const blendTarget = canOverShoulder ? 1 : 0;
    this.aimBlend = THREE.MathUtils.lerp(this.aimBlend ?? 0, blendTarget, Math.min(1, dt * 9));
    const ab = this.aimBlend;

    // 随身烟花专属赏景镜头：略微拉远并右偏构图，让主角位于下方前景，完整腾出高空烟花绽放画幅
    const inFireworkCam =
      !!this.fireworkId &&
      !this.inCar &&
      !this.inHeli &&
      !this.activeRideId &&
      this.ridingFerrisCabin < 0;
    this.fireworkCamBlend = THREE.MathUtils.lerp(
      this.fireworkCamBlend ?? 0,
      inFireworkCam ? 1 : 0,
      Math.min(1, dt * 6),
    );
    const fb = this.fireworkCamBlend;

    const extraDist = this.inHeli ? 6 : (this.inMoto ? 1.4 : (this.inCar ? 2.5 : 0));
    const camScale = this.mobileLandscapeCamScale ?? 1.0;
    const roamDist = Math.max(5.2, (this.camDist + extraDist) * camScale) + 3.2 * fb;
    const combatDist = THREE.MathUtils.clamp(this.camDist * camScale * 0.66, 5.2, 11.5);
    const desiredDist = THREE.MathUtils.lerp(roamDist, combatDist, ab);

    // 越肩右偏 + 抬高枢轴：持枪或手持烟花时让主角偏左下前景，完全让出正中央准星与高空视野！
    const rxCam = Math.cos(this.camYaw);
    const rzCam = -Math.sin(this.camYaw);
    let shoulderRight = 1.55 * ab + 0.95 * fb * (1 - ab);
    const pivotY = this.pos.y + 1.8 + 0.68 * ab + 0.45 * fb * (1 - ab);
    if (this.collider && !this.inHeli && shoulderRight > 0.05) {
      const safeRight = this.collider.castCameraDistance(
        this.pos.x,
        pivotY,
        this.pos.z,
        rxCam,
        0,
        rzCam,
        shoulderRight + 0.35,
        0.35,
      );
      shoulderRight = Math.max(0, Math.min(shoulderRight, safeRight - 0.35));
    }
    const pivotX = this.pos.x + rxCam * shoulderRight;
    const pivotZ = this.pos.z + rzCam * shoulderRight;

    // 持枪（含乘坐游乐设施/画舫/叮铛车/副驾开火时）或手持烟花/仰望天空时去掉漫游模式的 +0.6 俯视偏置，确保准星与视线 100% 对齐！
    const armedSight = this.armed ? 1 : 0;
    const skyTiltUp = THREE.MathUtils.clamp((-this.camPitch - 0.04) / 0.36, 0, 1);
    const flatBiasSuppress = Math.max(ab, armedSight, fb, skyTiltUp);
    const dirX = Math.sin(this.camYaw) * Math.cos(this.camPitch);
    const dirY = (0.6 * (1 - flatBiasSuppress) + Math.sin(this.camPitch) * desiredDist) / desiredDist;
    const dirZ = Math.cos(this.camYaw) * Math.cos(this.camPitch);
    const dirLen = Math.hypot(dirX, dirY, dirZ) || 1;
    const nx = dirX / dirLen, ny = dirY / dirLen, nz = dirZ / dirLen;

    // 第三人称 Spring-Arm 防穿墙射线：遇到景墙、院墙、屋檐或古城墙平滑前推镜头，离开后柔和恢复！
    let safeDist = desiredDist;
    if (this.collider && !this.inHeli) {
      safeDist = this.collider.castCameraDistance(pivotX, pivotY, pivotZ, nx, ny, nz, desiredDist, 2.2);
    }
    const lerpSpeed = safeDist < this.smoothCamDist ? 18 : 8;
    const lerpRate = 1 - Math.exp(-lerpSpeed * Math.max(0.001, dt));
    this.smoothCamDist = THREE.MathUtils.lerp(this.smoothCamDist, safeDist, lerpRate);

    const cx = pivotX + nx * this.smoothCamDist;
    const cy = Math.max(1.15, pivotY + ny * this.smoothCamDist);
    const cz = pivotZ + nz * this.smoothCamDist;
    camera.position.set(cx, cy, cz);

    // 持枪、放烟花或单人/多人仰望天空时，沿真实镜头仰角前伸视线目标，彻底避免被地面高度压平看不到空中烟花或射偏！
    const skyLookBlend = Math.max(ab, armedSight, fb, skyTiltUp);
    const lookForward = 86 * skyLookBlend;
    const floorLift = cy - (pivotY + ny * this.smoothCamDist);
    // 放烟花时再给一点柔和的仰望抬高，让玩家与升空绽放的满天礼花同时入画
    const fireworkSkyBias = fb * (1 - ab) * 4.8;
    camera.lookAt(
      pivotX - nx * lookForward,
      pivotY - ny * lookForward + skyLookBlend * floorLift + fireworkSkyBias,
      pivotZ - nz * lookForward,
    );
  }
}

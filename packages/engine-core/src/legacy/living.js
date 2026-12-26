// 「活生生的大明湖 5.0」零穿模动态交通 & 鲜活水面微生态：
// 1. 3 辆环湖观光游览车：严格沿经栅格校验 0 跨水的 RING_ROAD 行驶，智能礼让刹停
// 2. 48 位环湖行人 NPC：实时校验水岸距离与 3D 碰撞器，遇水或遇景墙自动收拢至安全步道，100% 杜绝水上漂与穿墙！
// 3. 7 组湖面野鸭家族 + 28 条 3D 精雕体素锦鲤：搭载 O(1) 水岸距离场围栏，游动与追食全程严守水界绝不上岸！
// 4. 鲜活荷塘微生态：蹲荷叶眨眼轻跳的 3D 小青蛙「呱呱」+ 随船/游泳向两侧推开的 3D 动态碧绿浮萍（「浮萍一道开」）+ 红蜻蜓点水 + 众泉汇流涌泉气泡 + 实时扩散水波纹源
import * as THREE from 'three';
import { Vox, Bits, charMaterial, hash, uploadInstanceRange } from './voxel/vox.js';
import { frog } from './voxel/cast.js';
import {
  RING_ROAD, sampleTerrain, getBridgeHeight, getWaterSignedDist, getWaterPushDir,
} from './map_data.js';
import { HERO_LOTUS_SPOTS } from './world.js';

function buildClosedPathSampler(points) {
  const segs = [];
  let total = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    segs.push({ a, b, len, start: total });
    total += len;
  }
  return {
    total,
    sample(dist) {
      const d = ((dist % total) + total) % total;
      let lo = 0, hi = segs.length - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (segs[mid].start + segs[mid].len < d) lo = mid + 1;
        else hi = mid;
      }
      const s = segs[lo];
      const t = (d - s.start) / (s.len + 1e-9);
      const x = s.a[0] + (s.b[0] - s.a[0]) * t;
      const z = s.a[1] + (s.b[1] - s.a[1]) * t;
      const yaw = Math.atan2(s.b[0] - s.a[0], s.b[1] - s.a[1]);
      return { x, z, yaw };
    },
  };
}

const DINGDANG_SEATS = [
  { lx: -0.62, ly: 1.56, lz: 1.38, label: '前排左座' },
  { lx: 0.62, ly: 1.56, lz: 1.38, label: '前排右座' },
  { lx: -0.62, ly: 1.56, lz: 0.28, label: '中前左座' },
  { lx: 0.62, ly: 1.56, lz: 0.28, label: '中前右座' },
  { lx: -0.62, ly: 1.56, lz: -0.82, label: '中后左座' },
  { lx: 0.62, ly: 1.56, lz: -0.82, label: '中后右座' },
  { lx: -0.62, ly: 1.56, lz: -1.92, label: '后排左观景座' },
  { lx: 0.62, ly: 1.56, lz: -1.92, label: '后排右观景座' },
];

let _dingdangSideTex = null;
function getDingdangSideTexture() {
  if (_dingdangSideTex) return _dingdangSideTex;
  if (typeof document === 'undefined') return null;
  const cvs = document.createElement('canvas');
  cvs.width = 512;
  cvs.height = 128;
  const ctx = cvs.getContext?.('2d');
  if (ctx) {
    ctx.fillStyle = '#195c4b';
    ctx.fillRect(0, 0, 512, 128);
    ctx.strokeStyle = '#f0c24b';
    ctx.lineWidth = 6;
    ctx.strokeRect(6, 6, 500, 116);
    ctx.fillStyle = '#fde68a';
    ctx.font = 'bold 46px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('泉水叮铛车', 256, 54);
    ctx.fillStyle = '#e6fff7';
    ctx.font = 'bold 22px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText('泉水叮铛 · 泉水叮铛响', 256, 98);
  }
  _dingdangSideTex = new THREE.CanvasTexture(cvs);
  _dingdangSideTex.userData = { ...(_dingdangSideTex.userData || {}), keepAlive: true };
  _dingdangSideTex.needsUpdate = true;
  return _dingdangSideTex;
}

// 复古加长 8 座「泉水叮铛车」（琉璃绿 + 奶油白 + 朱红雕栏 + 鎏金车顶摇摆铜铃铛 + 4 排实体座椅）
function buildSightseeingBus(solidMat) {
  const v = new Vox();
  const GREEN = 0x1e6f5c;
  const GREEN_D = 0x154d40;
  const CREAM = 0xf4ecd8;
  const RED = 0xa82a24;
  const TRIM = 0xf0c24b;
  const SEAT = 0x8a5630;
  const ROOF = 0x2f3b44;
  const GLASS = 0x9be2f5;

  // 加长底盘（宽 5 格 x∈[-2,2]，长 11 格 z∈[-5,5]）
  v.box(-2, 1, -5, 2, 1, 5, GREEN_D);
  // 车头复古驾驶室与挡风窗
  v.box(-2, 2, 4, 2, 3, 5, GREEN);
  v.box(-2, 2, 5, 2, 2, 5, CREAM);
  v.box(-1, 2, 5, 1, 2, 5, TRIM); // 金色复古车头格栅
  // 车尾复古护板
  v.box(-2, 2, -5, 2, 3, -5, GREEN);
  v.box(-1, 3, -5, 1, 3, -5, CREAM);
  // 两侧低矮复古车门腰线（留出通透大窗便于展示全部 8 位乘客！）
  v.box(-2, 2, -4, -2, 2, 3, (x, y, z) => ((z & 1) ? CREAM : GREEN));
  v.box(2, 2, -4, 2, 2, 3, (x, y, z) => ((z & 1) ? CREAM : GREEN));
  // 车厢内 4 排实体木长椅
  for (const sz of [2, 0, -2, -4]) {
    v.box(-1, 2, sz, 1, 2, sz, SEAT);
  }
  // 两侧鎏金/朱红立柱
  for (const pz of [-5, -2, 1, 4]) {
    v.box(-2, 3, pz, -2, 5, pz, RED).box(2, 3, pz, 2, 5, pz, RED);
    v.set(-2, 5, pz, TRIM).set(2, 5, pz, TRIM);
  }
  // 复古圆弧车顶 + 鎏金雕花顶框 + 顶部仿古电车受电弓造型
  v.box(-2, 6, -5, 2, 6, 5, ROOF);
  v.box(-1, 7, -4, 1, 7, 4, GREEN);
  v.box(-1, 7, -4, -1, 7, 4, TRIM).box(1, 7, -4, 1, 7, 4, TRIM);
  v.set(0, 8, -1, TRIM).set(0, 8, 1, TRIM).box(0, 9, -1, 0, 9, 1, TRIM);

  const grp = new THREE.Group();
  const sc = 0.66;
  const mesh = v.mesh(solidMat, 0.025);
  mesh.scale.setScalar(sc);
  // Vox 格点 [-2..2] 中心在 +0.5，补偿 -0.5*sc 居中对齐车轮与座椅
  mesh.position.set(-0.5 * sc, 0.06, -0.5 * sc);
  grp.add(mesh);

  // 半透明复古前挡风玻璃（乘坐第一视角可无遮挡直视前方环湖路）
  const busGlassMat = new THREE.MeshStandardMaterial({
    color: GLASS,
    transparent: true,
    opacity: 0.34,
    roughness: 0.14,
    metalness: 0.12,
    depthWrite: false,
  });
  const busWindshield = new THREE.Mesh(new THREE.BoxGeometry(3.24, 0.66, 0.14), busGlassMat);
  busWindshield.position.set(0, 3.03, 2.74);
  grp.add(busWindshield);

  // 4 个复古旋转车轮 + 金色轮毂
  const wheelGeo = new THREE.CylinderGeometry(0.46, 0.46, 0.28, 12);
  wheelGeo.rotateZ(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.31, 8);
  hubGeo.rotateZ(Math.PI / 2);
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x1e242b, roughness: 0.85 });
  const hubMat = new THREE.MeshStandardMaterial({ color: 0xf0c24b, roughness: 0.35, metalness: 0.55 });
  const wheels = [];
  for (const [wx, wz] of [[-1.56, 2.25], [1.56, 2.25], [-1.56, -2.25], [1.56, -2.25]]) {
    const wg = new THREE.Group();
    wg.add(new THREE.Mesh(wheelGeo, wheelMat), new THREE.Mesh(hubGeo, hubMat));
    wg.position.set(wx, 0.46, wz);
    grp.add(wg);
    wheels.push(wg);
  }

  // 车头顶部的可摇摆金色复古大铜铃铛（响铃与唱词时左右摇晃！）
  const bellPivot = new THREE.Group();
  bellPivot.position.set(0, 4.95, 3.05);
  const bellMat = new THREE.MeshStandardMaterial({
    color: 0xffd166,
    emissive: new THREE.Color(0xffaa22),
    emissiveIntensity: 0.35,
    roughness: 0.25,
    metalness: 0.72,
  });
  const bellCone = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.38, 10), bellMat);
  bellCone.position.y = -0.18;
  const bellClapper = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 8), bellMat);
  bellClapper.position.y = -0.38;
  bellPivot.add(bellCone, bellClapper);
  grp.add(bellPivot);

  // 两侧高清「泉水叮铛车」复古招牌贴片（PlaneGeometry 仅 2 三角，零碰撞干扰）
  const sideTex = getDingdangSideTexture();
  if (sideTex) {
    const decalMat = new THREE.MeshBasicMaterial({ map: sideTex });
    const sideGeo = new THREE.PlaneGeometry(3.2, 0.78);
    const sL = new THREE.Mesh(sideGeo, decalMat);
    sL.position.set(-1.68, 1.48, -0.35);
    sL.rotation.y = -Math.PI / 2;
    const sR = new THREE.Mesh(sideGeo, decalMat);
    sR.position.set(1.68, 1.48, -0.35);
    sR.rotation.y = Math.PI / 2;
    const frontGeo = new THREE.PlaneGeometry(1.75, 0.46);
    const sF = new THREE.Mesh(frontGeo, decalMat);
    sF.position.set(0, 3.85, 3.68);
    grp.add(sL, sR, sF);
  }

  // 复古暖黄前大灯 + 车厢夜景灯条 + 红色刹车灯
  const headMat = new THREE.MeshBasicMaterial({ color: 0xfff0a0 });
  const lL = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.36, 0.18), headMat);
  lL.position.set(-0.98, 1.45, 3.62);
  const lR = lL.clone();
  lR.position.x = 0.98;

  const cabinGlowMat = new THREE.MeshBasicMaterial({ color: 0xffdf88, transparent: true, opacity: 0.35 });
  const cabinLamp = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.12, 4.6), cabinGlowMat);
  cabinLamp.position.set(0, 3.72, -0.3);

  const brakeMat = new THREE.MeshBasicMaterial({ color: 0x550000 });
  const bL = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.3, 0.18), brakeMat);
  bL.position.set(-0.98, 1.4, -3.62);
  const bR = bL.clone();
  bR.position.x = 0.98;

  grp.add(lL, lR, cabinLamp, bL, bR);
  return { grp, brakeMat, bellPivot, bellMat, wheels, cabinGlowMat };
}

function buildPedestrianGeo(shirtHex, hatHex, solidMat) {
  const v = new Vox();
  const SKIN = 0xffdfc4, PANTS = 0x35465c, HAIR = 0x2a2222;
  v.box(-1, 0, 0, -1, 2, 0, PANTS);
  v.box(1, 0, 0, 1, 2, 0, PANTS);
  v.box(-1, 3, -1, 1, 6, 1, shirtHex);
  v.box(-2, 4, 0, -2, 6, 0, shirtHex);
  v.box(2, 4, 0, 2, 6, 0, shirtHex);
  v.box(-1, 7, -1, 1, 9, 1, SKIN);
  v.box(-1, 9, -1, 1, 9, 1, HAIR);
  if (hatHex) v.box(-2, 10, -2, 2, 10, 2, hatHex);
  return v.mesh(solidMat, 0.02).geometry;
}

function buildDuckGeo(isBaby, solidMat) {
  const v = new Vox();
  const BODY = isBaby ? 0xffd84d : 0x6b5340;
  const WING = isBaby ? 0xf4c430 : 0x543f30;
  const HEAD = isBaby ? 0xffe26b : 0x266b4c;
  const BEAK = 0xff8c24;
  v.box(-1, 0, -2, 1, 1, 2, BODY);
  v.box(-2, 1, -1, -2, 1, 1, WING).box(2, 1, -1, 2, 1, 1, WING);
  v.set(0, 1, -3, BODY); // 翘鸭尾
  v.box(-1, 2, 1, 1, 3, 2, HEAD);
  v.set(0, 2, 3, BEAK);
  return v.mesh(solidMat, 0.02).geometry;
}

// 3D 精雕体素锦鲤建模（圆润鱼身 + 乌黑小眼 + 背鳍 + 双侧胸鳍 + 灵动分叉尾鳍！）
function buildVoxelKoiGeo(mainHex, accentHex, finHex) {
  const v = new Vox();
  const EYE = 0x1e1e24;
  // 饱满纺锤形鱼身（头朝 +Z，尾朝 -Z）
  v.box(-1, 0, -2, 1, 2, 2, (x, y, z) => ((z >= 0 && y === 2) ? accentHex : mainHex));
  v.box(-1, 0, 3, 1, 1, 3, mainHex); // 鱼吻
  v.set(-1, 1, 3, EYE).set(1, 1, 3, EYE);
  // 背鳍与左右展开胸鳍（规范 min <= max 确保左胸鳍正常生成！）
  v.box(0, 3, -1, 0, 3, 1, finHex);
  v.box(-3, 0, 0, -2, 0, 1, finHex).box(2, 0, 0, 3, 0, 1, finHex);
  // 渐细尾柄与优雅分叉尾鳍
  v.box(0, 1, -4, 0, 1, -3, mainHex);
  v.set(0, 2, -5, finHex).set(0, 0, -5, finHex).set(-1, 1, -5, finHex).set(1, 1, -5, finHex);
  return v.geometry(0.018);
}

export class LivingWorld {
  /**
   * @param {THREE.Scene} scene
   * @param {THREE.Material} solidMat
   * @param {any} [collider]
   */
  constructor(scene, solidMat, collider = null) {
    this.scene = scene;
    this.collider = collider;
    this.road = buildClosedPathSampler(RING_ROAD);
    this.fastBus = false;
    this._frameTick = 0;

    this._m4 = new THREE.Matrix4();
    this._p3 = new THREE.Vector3();
    this._q4 = new THREE.Quaternion();
    this._s3 = new THREE.Vector3();
    this._e3 = new THREE.Euler();

    // 活跃水面涟漪事件队列（传给 water.js 渲染扩散白波纹圈！）
    this.rippleEvents = [];

    // 1. 3 辆 8 座复古「泉水叮铛车」（支持多人同乘、摇摆铜铃、P2P 里程权威同步）
    this.onBusYieldBell = null;
    this.buses = [0, 0.33, 0.66].map((frac, idx) => {
      const { grp, brakeMat, bellPivot, bellMat, wheels, cabinGlowMat } = buildSightseeingBus(solidMat);
      scene.add(grp);
      const busObj = {
        id: idx,
        rideId: `dingdang_${idx}`,
        name: `泉水叮铛车 ${idx + 1} 号`,
        mesh: grp,
        brakeMat,
        bellPivot,
        bellMat,
        wheels,
        cabinGlowMat,
        bellTimer: 0,
        dist: frac * this.road.total,
        currentSpeed: 6.5,
        braking: false,
        wasBraking: false,
        x: 0,
        y: 2.05,
        z: 0,
        yaw: 0,
        seatCount: DINGDANG_SEATS.length,
        ringBell: () => {
          busObj.bellTimer = 1.8;
        },
        getSeatLabel: (seatIndex) => DINGDANG_SEATS[seatIndex % DINGDANG_SEATS.length].label,
        getSeatWorldPose: (seatIndex, out) => {
          const seat = DINGDANG_SEATS[((seatIndex % DINGDANG_SEATS.length) + DINGDANG_SEATS.length) % DINGDANG_SEATS.length];
          const sin = Math.sin(busObj.yaw);
          const cos = Math.cos(busObj.yaw);
          out.x = busObj.x + seat.lx * cos + seat.lz * sin;
          out.y = busObj.y + seat.ly;
          out.z = busObj.z - seat.lx * sin + seat.lz * cos;
          out.yaw = busObj.yaw;
          out.pitch = 0;
          out.roll = 0;
          out.sitting = true;
          return true;
        },
        getSeatPose: (seatIndex = 0) => {
          const tmp = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, sitting: true };
          busObj.getSeatWorldPose(seatIndex, tmp);
          return {
            pos: new THREE.Vector3(tmp.x, tmp.y, tmp.z),
            yaw: tmp.yaw,
          };
        },
      };
      // 首帧定位在环湖路上，避免出生帧位于原点
      const s0 = this.road.sample(busObj.dist);
      busObj.x = s0.x;
      busObj.z = s0.z;
      busObj.yaw = s0.yaw;
      const bh0 = getBridgeHeight(s0.x, s0.z);
      busObj.y = (bh0 !== null ? bh0 : Math.max(2, sampleTerrain(s0.x, s0.z).height)) + 0.05;
      grp.position.set(busObj.x, busObj.y, busObj.z);
      grp.rotation.y = busObj.yaw;
      return busObj;
    });

    // 2. 48 位环湖行人（7 套穿搭 InstancedMesh 合批：48 DC -> 7 DC，按距离分级碰撞降耗！）
    const shirts = [0xe85d75, 0x4ea8de, 0xf4a261, 0x52b788, 0xb5838d, 0xf9c74f, 0xffffff];
    const hats = [0xe9c46a, 0xffffff, null, null];
    const pedGeos = shirts.map((sh, i) => buildPedestrianGeo(sh, hats[i % hats.length], solidMat));
    const pedCounts = new Array(pedGeos.length).fill(0);
    for (let i = 0; i < 48; i++) pedCounts[i % pedGeos.length]++;
    this.pedInstMeshes = pedGeos.map((geo, vi) => {
      const im = new THREE.InstancedMesh(geo, solidMat, pedCounts[vi]);
      im.castShadow = true;
      im.receiveShadow = true;
      im.frustumCulled = false;
      im.count = 0;
      scene.add(im);
      return im;
    });
    this._pedWriteCounts = new Int32Array(this.pedInstMeshes.length);
    this.pedestrians = [];
    for (let i = 0; i < 48; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const baseLane = (i % 10 === 0) ? side * 2.8 : side * (4.8 + hash(i, 3, 9) * 1.2);
      const dist = (i / 48) * this.road.total;
      const initS = this.road.sample(dist);
      this.pedestrians.push({
        variant: i % pedGeos.length,
        dist,
        dir: i % 2 === 0 ? 1 : -1,
        baseLane,
        curLane: baseLane,
        x: initS.x,
        z: initS.z,
        y: 2,
        yaw: initS.yaw,
        spd: 2.1 + hash(i, 4, 9) * 1.3,
        phase: hash(i, 5, 9) * 10,
        yielding: false,
      });
    }

    // 3. 7 组湖面野鸭家族（母鸭 + 小鸭合批为 2 个 InstancedMesh：28 DC -> 2 DC！）
    const momGeo = buildDuckGeo(false, solidMat);
    const babyGeo = buildDuckGeo(true, solidMat);
    this.momDuckMesh = new THREE.InstancedMesh(momGeo, solidMat, 7);
    this.momDuckMesh.frustumCulled = false;
    this.momDuckMesh.count = 0;
    this.babyDuckMesh = new THREE.InstancedMesh(babyGeo, solidMat, 21);
    this.babyDuckMesh.frustumCulled = false;
    this.babyDuckMesh.count = 0;
    scene.add(this.momDuckMesh, this.babyDuckMesh);

    this.duckFamilies = [];
    const duckSpots = [
      { cx: -218, cz: 112, r: 19, spd: 0.22 },  // 南门码头前开阔水域
      { cx: 12,   cz: 92,  r: 20, spd: -0.2 },  // 司家码头前水域
      { cx: 668,  cz: -108, r: 18, spd: 0.21 }, // 小东湖中心水域
      { cx: -435, cz: -120, r: 22, spd: 0.19 }, // 铁公祠南侧主湖
      { cx: 95,   cz: -88, r: 20, spd: -0.21 }, // 历下亭东北水域
      { cx: -315, cz: 62,  r: 20, spd: 0.2 },   // 遐园北侧荷塘水域
      { cx: 348,  cz: -148, r: 16, spd: -0.18 },// 超然楼西北开阔水域（远离东岸与曾堤！）
    ];
    for (const sp of duckSpots) {
      this.duckFamilies.push({ ...sp, homeX: sp.cx, homeZ: sp.cz, ph: Math.random() * 6 });
    }

    // 4. 28 条 3D 立体体素锦鲤（4 花色 InstancedMesh 合批：28 DC -> 4 DC！）
    const koiMat = charMaterial(0.22);
    const koiGeos = [
      buildVoxelKoiGeo(0xf8f9fa, 0xff3b30, 0xffffff), // 丹顶红白锦鲤
      buildVoxelKoiGeo(0xffb703, 0xfb8500, 0xffe169), // 黄金锦鲤
      buildVoxelKoiGeo(0xff595e, 0xffffff, 0xffca3a), // 大正三色锦鲤
      buildVoxelKoiGeo(0xff6d00, 0xff9e00, 0xfff0f3), // 绯红锦鲤
    ];
    this.koiInstMeshes = koiGeos.map((geo) => {
      const im = new THREE.InstancedMesh(geo, koiMat, 7);
      im.frustumCulled = false;
      im.count = 0;
      scene.add(im);
      return im;
    });
    this._koiWriteCounts = new Int32Array(this.koiInstMeshes.length);
    this.kois = [];
    const koiSpots = [
      [-212, 148], // 南门码头清澈浅水荷塘（参考图右下角同款岸边观鱼！）
      [8,    126], // 司家码头前浅水
      [665, -108], // 小东湖荷花荡
      [438,  -66], // 超然楼西码头前
      [-468, -228],// 铁公祠小沧浪
      [148, -210], // 北极阁南水域
      [-42,   24], // 历下亭西侧浅水
    ];
    for (const [kx, kz] of koiSpots) {
      for (let i = 0; i < 4; i++) {
        this.kois.push({
          variant: i % 4,
          cx: kx + (i - 1.5) * 3.2,
          cz: kz + ((i & 1) ? 2.5 : -2.5),
          r: 2.8 + i * 0.9,
          spd: 0.62 + i * 0.14,
          ph: i * 1.6,
          jumpTimer: 2.5 + Math.random() * 7,
          jumpAge: -1,
        });
      }
    }

    // 5. 荷塘大荷叶上的 3D 体素小青蛙「呱呱」（InstancedMesh 合批：6 DC -> 1 DC！）
    const frogGeo = frog('happy').geometry(0.018);
    this.frogs = [];
    const frogPads = HERO_LOTUS_SPOTS.filter((s) => s.kind === 'pad');
    this.frogInstMesh = new THREE.InstancedMesh(frogGeo, koiMat, Math.max(1, frogPads.length));
    this.frogInstMesh.castShadow = true;
    this.frogInstMesh.frustumCulled = false;
    this.frogInstMesh.count = 0;
    scene.add(this.frogInstMesh);
    frogPads.forEach((fp, idx) => {
      this.frogs.push({
        x: fp.x + 0.55,
        z: fp.z - 0.45,
        yaw: idx * 1.9,
        ph: idx * 2.3,
      });
    });

    // 6. 物理感动态 3D 浮萍微群落（按 5 大荷塘分区剔除：仅玩家 <140m 荷塘更新上传，划船经过照常「浮萍一道开」！）
    this.duckweedCount = 520;
    const dwGeo = new THREE.CylinderGeometry(0.24, 0.22, 0.08, 6);
    const dwMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.75 });
    this.duckweedMesh = new THREE.InstancedMesh(dwGeo, dwMat, this.duckweedCount);
    this.duckweedMesh.frustumCulled = false;
    this.duckweedMesh.count = 0;
    this.duckweedMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(this.duckweedCount * 3), 3);
    scene.add(this.duckweedMesh);
    this.duckweeds = [];
    const dwCols = [0x6fd44e, 0x58bd3e, 0x82df5c, 0x4aaa36, 0x94e56a];
    const _c = new THREE.Color();
    this.dwZones = [
      { cx: -214, cz: 146, r: 22, items: [] },
      { cx: 10,   cz: 124, r: 20, items: [] },
      { cx: 444,  cz: -64, r: 20, items: [] },
      { cx: -478, cz: -242, r: 22, items: [] },
      { cx: 726,  cz: -112, r: 18, items: [] },
    ];
    for (let i = 0; i < this.duckweedCount; i++) {
      const zn = this.dwZones[i % this.dwZones.length];
      const ang = hash(i, 1, 61) * Math.PI * 2;
      const rad = Math.sqrt(hash(i, 2, 61)) * zn.r;
      let bx = zn.cx + Math.cos(ang) * rad;
      let bz = zn.cz + Math.sin(ang) * rad;
      if (getWaterSignedDist(bx, bz) < 1.2) { bx = zn.cx; bz = zn.cz; }
      _c.setHex(dwCols[i % dwCols.length]);
      const item = {
        bx, bz, ox: 0, oz: 0,
        sz: 0.65 + hash(i, 3, 61) * 0.75,
        rot: hash(i, 4, 61) * Math.PI * 2,
        ph: hash(i, 5, 61) * Math.PI * 2,
        r: _c.r, g: _c.g, b: _c.b,
      };
      this.duckweeds.push(item);
      zn.items.push(item);
    }

    // 7. 众泉汇流 · 湖底涌泉气泡点 & 荷塘红蜻蜓
    this.springSpots = [
      [-214, 154], [6, 132], [452, -68], [-482, -252], [-34, 16], [732, -116],
    ];
    this.dragonflySpots = [
      [-205, 152], [16, 130], [446, -60], [-480, -244], [728, -110],
    ];

    this.splashBits = new Bits(360);
    scene.add(this.splashBits.mesh);
    this.splashes = [];
    this.foodSpots = [];
  }

  addWaterRipple(x, z, strength = 1.0) {
    this.rippleEvents.push({ x, z, age: 0, life: 2.4, strength });
    if (this.rippleEvents.length > 8) this.rippleEvents.shift();
  }

  dropFood(px, pz, yaw) {
    let fx = null, fz = null;
    for (const dist of [5.5, 9, 13, 17, 2.8]) {
      const tx = px + Math.sin(yaw) * dist;
      const tz = pz + Math.cos(yaw) * dist;
      if (getWaterSignedDist(tx, tz) >= 2.2) {
        fx = tx; fz = tz;
        break;
      }
    }
    if (fx === null) return { ok: false, msg: '请面向并靠近湖边开阔水面再投喂鱼食' };

    const pellets = [];
    for (let i = 0; i < 10; i++) {
      const ang = Math.random() * Math.PI * 2;
      const rad = Math.random() * 2.2;
      pellets.push({ dx: Math.cos(ang) * rad, dz: Math.sin(ang) * rad, ph: Math.random() * 6 });
    }
    this.foodSpots.push({ x: fx, z: fz, age: 0, life: 12.0, pellets });
    if (this.foodSpots.length > 5) this.foodSpots.shift();
    this._spawnSplash(fx, fz);
    this.addWaterRipple(fx, fz, 1.35);

    const hasNearKoi = this.kois.some((k) => Math.hypot(k.cx - fx, k.cz - fz) < 85);
    if (!hasNearKoi) {
      const sorted = [...this.kois].sort((a, b) => Math.hypot(a.cx - fx, a.cz - fz) - Math.hypot(b.cx - fx, b.cz - fz));
      sorted.slice(0, 4).forEach((k, i) => {
        const tx = fx + (i - 1.5) * 2.8;
        const tz = fz + ((i & 1) ? 2.5 : -2.5);
        if (getWaterSignedDist(tx, tz) >= 2.0) {
          k.cx = tx;
          k.cz = tz;
        } else {
          k.cx = fx;
          k.cz = fz;
        }
        k.jumpTimer = 0.6 + i * 0.45;
      });
    }
    return { ok: true, msg: '已向清波撒下金黄鱼食，3D 锦鲤与野鸭正欢快游来！' };
  }

  findNearbyBus(px, pz, maxDist = 15) {
    let best = null;
    let bestD = maxDist;
    for (const b of this.buses) {
      const d = Math.hypot(px - b.x, pz - b.z);
      if (d <= bestD) {
        bestD = d;
        best = b;
      }
    }
    return best;
  }

  getSyncedBusStates() {
    return this.buses.map((b) => ({
      id: b.id,
      dist: Number(b.dist.toFixed(2)),
      speed: Number(b.currentSpeed.toFixed(2)),
      braking: !!b.braking,
    }));
  }

  applySyncedBusStates(states) {
    if (!Array.isArray(states)) return;
    for (const st of states) {
      if (!st || typeof st !== 'object') continue;
      const b = this.buses[st.id];
      if (!b || !Number.isFinite(st.dist) || !Number.isFinite(st.speed)) continue;
      let diff = st.dist - b.dist;
      const half = this.road.total * 0.5;
      if (diff > half) diff -= this.road.total;
      if (diff < -half) diff += this.road.total;
      b.dist = ((b.dist + diff * 0.45) % this.road.total + this.road.total) % this.road.total;
      b.currentSpeed = Math.max(0, Math.min(40, st.speed));
      b.braking = !!st.braking;
    }
  }

  registerRides(registry, collider) {
    if (!registry) return;
    for (const b of this.buses) {
      registry.register({
        id: b.rideId,
        kind: 'bus',
        name: b.name,
        seatCount: b.seatCount,
        interactRadius: 15,
        deterministicRemoteSnap: true,
        supportsSeatSwitch: true,
        supportsBell: true,
        getInteractAnchor(px, _py, pz) {
          const dist = Math.hypot(px - b.x, pz - b.z);
          return {
            x: b.x,
            y: b.y + 1.5,
            z: b.z,
            dist,
            promptLabel: `靠近「${b.name}」· 按 E / F 上车同游（8 座）`,
            actionLabel: '上叮铛车',
          };
        },
        getSeatPose: (seatIndex, out) => b.getSeatWorldPose(seatIndex, out),
        getSeatLabel: (seatIndex) => b.getSeatLabel(seatIndex),
        getSpeed: () => b.currentSpeed,
        onRideAction(action) {
          if (action === 'bell') {
            b.ringBell();
            return '叮铛～叮铛～';
          }
        },
        getExitPos(_seatIndex, cur) {
          for (let r = 3.5; r <= 11; r += 2) {
            for (let a = 0; a < Math.PI * 2; a += Math.PI / 4) {
              const nx = b.x + Math.cos(a) * r;
              const nz = b.z + Math.sin(a) * r;
              const terr = sampleTerrain(nx, nz);
              if (!terr.isWater && (!collider || !collider.collidesBox(nx, terr.height + 0.1, nz, 0.42, 1.45))) {
                return { x: nx, y: terr.height, z: nz };
              }
            }
          }
          return { x: cur.x + 3.2, y: Math.max(2.1, cur.y - 1.2), z: cur.z + 3.2 };
        },
      });
    }
  }

  toggleBusSpeed() {
    this.fastBus = !this.fastBus;
    return this.fastBus ? '快速游览' : '慢速观光';
  }

  _spawnSplash(x, z) {
    for (let i = 0; i < 8; i++) {
      if (this.splashes.length > 90) break;
      this.splashes.push({
        x, y: 0.18, z,
        vx: (Math.random() - 0.5) * 3.2,
        vy: 2.3 + Math.random() * 2.4,
        vz: (Math.random() - 0.5) * 3.2,
        age: 0, life: 0.55,
      });
    }
  }

  // 将水生动物坐标严格约束在安全离岸水深内（彻底杜绝野鸭与锦鲤游上陆地或穿岛！）
  _clampToSafeWater(x, z, minWaterDist = 2.6) {
    const wd = getWaterSignedDist(x, z);
    if (wd >= minWaterDist) return { x, z, clamped: false };
    const push = getWaterPushDir(x, z);
    const delta = (minWaterDist - wd) + 0.6;
    const nx = x + push.x * delta;
    const nz = z + push.z * delta;
    if (getWaterSignedDist(nx, nz) >= 1.2) return { x: nx, z: nz, clamped: true };
    return { x, z, clamped: true };
  }

  setMobileMode(isMobile) {
    this.isMobile = !!isMobile;
  }

  update(dt, t, player, showLotus = true, nightFactor = 0, remoteBusSynced = false, activity = null) {
    this._frameTick++;
    const px = player ? player.pos.x : 0;
    const pz = player ? player.pos.z : 0;
    const mobileScale = this.isMobile ? 0.7 : 1.0; // 移动端适度精简 30% 非核心远景行人密度，保留全部游览活力与叮铛车交互
    const pedRatio = (activity?.pedestrianRatio ?? 1.0) * mobileScale;
    const busActive = activity?.busActive ?? true;
    const busSpeedScale = activity?.busSpeedScale ?? 1.0;
    const lampFactor = activity?.lampIntensity ?? nightFactor;
    const activePedCount = Math.round(this.pedestrians.length * Math.max(0, Math.min(1, pedRatio)));

    // 0. 更新水面扩散涟漪队列生命周期
    for (let i = this.rippleEvents.length - 1; i >= 0; i--) {
      this.rippleEvents[i].age += dt;
      if (this.rippleEvents[i].age >= this.rippleEvents[i].life) this.rippleEvents.splice(i, 1);
    }

    // 1. 泉水叮铛车巡航（舒适景区游览车速 6.5 m/s ≈ 23 km/h，加速档 12 m/s ≈ 43 km/h）+ 深夜停靠休眠 + 智能礼让刹停
    const cruiseSpeed = (this.fastBus ? 12 : 6.5) * busSpeedScale;
    for (const b of this.buses) {
      const fx = Math.sin(b.yaw), fz = Math.cos(b.yaw);
      if (!remoteBusSynced) {
        let blocked = !busActive;
        const playerOnThisBus =
          player && (player.ridingBus === b || player.activeRideId === b.rideId);
        if (!blocked && player && !playerOnThisBus && !player.flying && player.pos.y < 5) {
          const dx = player.pos.x - b.x, dz = player.pos.z - b.z;
          const along = dx * fx + dz * fz;
          const lateral = Math.abs(dx * fz - dz * fx);
          if (along > 2.5 && along < 18 && lateral < 3.6) blocked = true;
        }

        if (!blocked) {
          for (let i = 0; i < activePedCount; i++) {
            const p = this.pedestrians[i];
            const dx = p.x - b.x, dz = p.z - b.z;
            const along = dx * fx + dz * fz;
            const lateral = Math.abs(dx * fz - dz * fx);
            if (along > 2.5 && along < 15 && lateral < 3.0) {
              blocked = true;
              break;
            }
          }
        }

        if (blocked && busActive && !b.wasBraking && b.currentSpeed > 2.0) {
          b.ringBell();
          this.onBusYieldBell?.(b);
        }
        b.wasBraking = blocked;
        b.braking = blocked && busActive;
        const targetSpd = blocked ? 0 : cruiseSpeed;
        b.currentSpeed = THREE.MathUtils.lerp(b.currentSpeed, targetSpd, Math.min(1, dt * (blocked ? 7.5 : 2.5)));
        b.dist = (b.dist + b.currentSpeed * dt) % this.road.total;
      } else {
        b.dist = (b.dist + b.currentSpeed * dt) % this.road.total;
      }

      b.brakeMat.color.setHex(b.braking ? 0xff1e1e : 0x550000);
      if (b.cabinGlowMat) {
        b.cabinGlowMat.opacity = busActive ? (0.22 + lampFactor * 0.68) : (0.06 + lampFactor * 0.16);
      }
      if (b.wheels) {
        const wheelSpin = b.currentSpeed * dt * 2.15;
        for (let wi = 0; wi < b.wheels.length; wi++) {
          b.wheels[wi].rotation.x += wheelSpin;
        }
      }
      if (b.bellPivot) {
        if (b.bellTimer > 0) {
          b.bellTimer = Math.max(0, b.bellTimer - dt);
          b.bellPivot.rotation.z = Math.sin(t * 24) * 0.42 * Math.min(1, b.bellTimer);
          if (b.bellMat) b.bellMat.emissiveIntensity = 0.55 + nightFactor * 0.8 + Math.abs(Math.sin(t * 16)) * 0.5;
        } else {
          b.bellPivot.rotation.z = Math.sin(t * 3.5) * 0.05;
          if (b.bellMat) b.bellMat.emissiveIntensity = 0.25 + nightFactor * 0.9;
        }
      }

      const s = this.road.sample(b.dist);
      b.x = s.x;
      b.z = s.z;
      b.yaw = s.yaw;
      const terr = sampleTerrain(s.x, s.z);
      const bh = getBridgeHeight(s.x, s.z);
      const busY = (bh !== null ? bh : Math.max(2, terr.height)) + 0.05;
      b.y = busY;
      b.mesh.position.set(s.x, busY, s.z);
      b.mesh.rotation.y = s.yaw;
    }

    // 2. 行人漫步（随时辰作息与天气自动调控活跃人数：华灯夜热闹、深夜归寝，零多余 InstancedMesh 写入！）
    const pedWriteCounts = this._pedWriteCounts;
    pedWriteCounts.fill(0);
    for (let pi = 0; pi < activePedCount; pi++) {
      const p = this.pedestrians[pi];
      const pdx = p.x - px;
      const pdz = p.z - pz;
      const distSq = pdx * pdx + pdz * pdz;

      // > 250m 远距行人每 4 帧同步一次沿路位置（供观光车礼让与靠近时无缝现身），跳过碰撞和 GPU 渲染
      if (distSq > 250 * 250) {
        if ((this._frameTick + pi) % 4 === 0) {
          p.dist = (p.dist + p.dir * p.spd * dt * 4 + this.road.total) % this.road.total;
          const sFar = this.road.sample(p.dist);
          p.x = sFar.x;
          p.z = sFar.z;
          p.yaw = p.dir > 0 ? sFar.yaw : sFar.yaw + Math.PI;
        }
        continue;
      }

      let needYield = false;
      for (const b of this.buses) {
        const bx = p.x - b.x, bz = p.z - b.z;
        if (bx * bx + bz * bz < 196) { needYield = true; break; }
      }
      if (!needYield && player && player.inCar && distSq < 256) {
        needYield = true;
      }
      p.yielding = needYield;
      if (!needYield) {
        p.dist = (p.dist + p.dir * p.spd * dt + this.road.total) % this.road.total;
      }

      const s = this.road.sample(p.dist);
      const rightX = Math.cos(s.yaw), rightZ = -Math.sin(s.yaw);
      const desiredLane = needYield ? Math.sign(p.baseLane || 1) * Math.max(5.8, Math.abs(p.baseLane) + 1.8) : p.baseLane;

      let chosenLane = desiredLane;
      // 仅对玩家 145m 内近中景行人执行逐格 3D 碰撞探测，彻底消灭 800m 外无意义 isSolid 热点！
      if (distSq <= 145 * 145) {
        const isSafePedPos = (lane) => {
          const tx = s.x + rightX * lane;
          const tz = s.z + rightZ * lane;
          const bh = getBridgeHeight(tx, tz);
          if (bh !== null) return true;
          if (sampleTerrain(tx, tz).isWater || getWaterSignedDist(tx, tz) > -0.6) return false;
          if (this.collider && this.collider.collidesBox(tx, 2.25, tz, 0.35, 1.35)) return false;
          return true;
        };
        if (!isSafePedPos(chosenLane)) {
          const fallbacks = [p.baseLane * 0.65, -p.baseLane * 0.75, p.baseLane * 0.3, 0];
          for (const fb of fallbacks) {
            if (isSafePedPos(fb)) { chosenLane = fb; break; }
          }
        }
      }

      p.curLane = THREE.MathUtils.lerp(p.curLane, chosenLane, Math.min(1, dt * 6.0));
      const nx = s.x + rightX * p.curLane;
      const nz = s.z + rightZ * p.curLane;
      p.x = nx;
      p.z = nz;
      const terr = sampleTerrain(nx, nz);
      const bh = getBridgeHeight(nx, nz);
      const pedY = bh !== null ? bh : Math.max(2, terr.height);
      const hop = needYield ? 0 : Math.abs(Math.sin(t * 7 + p.phase)) * 0.16;
      const yaw = p.dir > 0 ? s.yaw : s.yaw + Math.PI;
      p.y = pedY + hop;
      p.yaw = yaw;

      const vIdx = p.variant;
      const wIdx = pedWriteCounts[vIdx]++;
      this._e3.set(0, yaw, 0);
      this._q4.setFromEuler(this._e3);
      this._m4.compose(this._p3.set(nx, p.y, nz), this._q4, this._s3.set(0.18, 0.18, 0.18));
      this.pedInstMeshes[vIdx].setMatrixAt(wIdx, this._m4);
    }
    for (let vi = 0; vi < this.pedInstMeshes.length; vi++) {
      const im = this.pedInstMeshes[vi];
      const cnt = pedWriteCounts[vi];
      im.count = cnt;
      im.visible = cnt > 0;
      if (cnt > 0) uploadInstanceRange(im.instanceMatrix, cnt * 16);
    }

    for (let i = this.foodSpots.length - 1; i >= 0; i--) {
      this.foodSpots[i].age += dt;
      if (this.foodSpots[i].age >= this.foodSpots[i].life) this.foodSpots.splice(i, 1);
    }

    // 3. 野鸭家族（InstancedMesh 打包，240m 外跳过近距碰撞与渲染！）
    let momCount = 0;
    let babyCount = 0;
    for (const fam of this.duckFamilies) {
      let nearFood = null, nearFD = 90;
      for (const fs of this.foodSpots) {
        const d = Math.hypot(fam.cx - fs.x, fam.cz - fs.z);
        if (d < nearFD) { nearFD = d; nearFood = fs; }
      }
      if (nearFood) {
        const stepX = THREE.MathUtils.lerp(fam.cx, nearFood.x, Math.min(1, dt * 0.65));
        const stepZ = THREE.MathUtils.lerp(fam.cz, nearFood.z, Math.min(1, dt * 0.65));
        if (getWaterSignedDist(stepX, stepZ) >= 5.5) {
          fam.cx = stepX;
          fam.cz = stepZ;
        }
      } else {
        fam.cx = THREE.MathUtils.lerp(fam.cx, fam.homeX, Math.min(1, dt * 0.15));
        fam.cz = THREE.MathUtils.lerp(fam.cz, fam.homeZ, Math.min(1, dt * 0.15));
      }

      const fdx = fam.cx - px;
      const fdz = fam.cz - pz;
      const duckCull = this.isMobile ? 165 : 240;
      if (fdx * fdx + fdz * fdz > duckCull * duckCull) continue;

      const curR = nearFood ? Math.min(fam.r, 5.5) : fam.r;
      const a = t * fam.spd + fam.ph;
      const rawMx = fam.cx + Math.cos(a) * curR;
      const rawMz = fam.cz + Math.sin(a) * curR;
      const safeM = this._clampToSafeWater(rawMx, rawMz, 2.8);
      const rawNx = fam.cx + Math.cos(a + Math.sign(fam.spd) * 0.08) * curR;
      const rawNz = fam.cz + Math.sin(a + Math.sign(fam.spd) * 0.08) * curR;
      const safeN = this._clampToSafeWater(rawNx, rawNz, 2.8);

      const momYaw = Math.atan2(safeN.x - safeM.x, safeN.z - safeM.z);
      this._e3.set(0, momYaw, 0);
      this._q4.setFromEuler(this._e3);
      this._m4.compose(this._p3.set(safeM.x, 0.06 + Math.sin(t * 4 + fam.ph) * 0.04, safeM.z), this._q4, this._s3.set(0.22, 0.22, 0.22));
      this.momDuckMesh.setMatrixAt(momCount++, this._m4);

      for (let idx = 0; idx < 3; idx++) {
        const ba = a - Math.sign(fam.spd) * (idx + 1) * 0.15;
        const sb = this._clampToSafeWater(fam.cx + Math.cos(ba) * curR, fam.cz + Math.sin(ba) * curR, 2.5);
        this._m4.compose(this._p3.set(sb.x, 0.05 + Math.sin(t * 5 + idx) * 0.035, sb.z), this._q4, this._s3.set(0.14, 0.14, 0.14));
        this.babyDuckMesh.setMatrixAt(babyCount++, this._m4);
      }
    }
    this.momDuckMesh.count = momCount;
    this.momDuckMesh.visible = momCount > 0;
    if (momCount > 0) uploadInstanceRange(this.momDuckMesh.instanceMatrix, momCount * 16);
    this.babyDuckMesh.count = babyCount;
    this.babyDuckMesh.visible = babyCount > 0;
    if (babyCount > 0) uploadInstanceRange(this.babyDuckMesh.instanceMatrix, babyCount * 16);

    // 4. 3D 体素锦鲤（InstancedMesh 打包，180m 外休眠跳过水岸查表与渲染！）
    const koiWriteCounts = this._koiWriteCounts;
    koiWriteCounts.fill(0);
    for (const k of this.kois) {
      let nearFood = null, nearFD = 85;
      for (const fs of this.foodSpots) {
        const d = Math.hypot(k.cx - fs.x, k.cz - fs.z);
        if (d < nearFD) { nearFD = d; nearFood = fs; }
      }
      if (nearFood) {
        const nx = THREE.MathUtils.lerp(k.cx, nearFood.x, Math.min(1, dt * 1.1));
        const nz = THREE.MathUtils.lerp(k.cz, nearFood.z, Math.min(1, dt * 1.1));
        if (getWaterSignedDist(nx, nz) >= 3.2) { k.cx = nx; k.cz = nz; }
        k.jumpTimer = Math.min(k.jumpTimer, 1.8);
      }

      const kdx = k.cx - px;
      const kdz = k.cz - pz;
      const koiCull = this.isMobile ? 120 : 180;
      if (!nearFood && kdx * kdx + kdz * kdz > koiCull * koiCull) continue;

      const curR = nearFood ? Math.min(k.r, 2.4) : k.r;
      const a = t * (nearFood ? k.spd * 1.45 : k.spd) + k.ph;
      const rawX = k.cx + Math.cos(a) * curR;
      const rawZ = k.cz + Math.sin(a) * curR;
      const safeK = this._clampToSafeWater(rawX, rawZ, 1.8);
      const nextK = this._clampToSafeWater(k.cx + Math.cos(a + 0.12) * curR, k.cz + Math.sin(a + 0.12) * curR, 1.8);

      k.jumpTimer -= dt;
      if (k.jumpTimer <= 0 && k.jumpAge < 0) {
        k.jumpAge = 0;
        k.jumpTimer = nearFood ? (1.2 + Math.random() * 1.8) : (5.5 + Math.random() * 9);
        this._spawnSplash(safeK.x, safeK.z);
        this.addWaterRipple(safeK.x, safeK.z, 1.0);
      }
      let y = -0.26 + Math.sin(t * 3.2 + k.ph) * 0.04;
      let pitch = 0;
      if (k.jumpAge >= 0) {
        k.jumpAge += dt;
        const u = k.jumpAge / 0.85;
        if (u >= 1) {
          k.jumpAge = -1;
          this._spawnSplash(safeK.x, safeK.z);
          this.addWaterRipple(safeK.x, safeK.z, 1.1);
        } else {
          y = -0.2 + Math.sin(u * Math.PI) * 2.3;
          pitch = -(u - 0.5) * 1.4;
        }
      }
      const swimYaw = Math.atan2(nextK.x - safeK.x, nextK.z - safeK.z) + Math.sin(t * 9.5 + k.ph) * 0.12;
      const wIdx = koiWriteCounts[k.variant]++;
      this._e3.set(pitch, swimYaw, 0);
      this._q4.setFromEuler(this._e3);
      this._m4.compose(this._p3.set(safeK.x, y, safeK.z), this._q4, this._s3.set(0.16, 0.16, 0.16));
      this.koiInstMeshes[k.variant].setMatrixAt(wIdx, this._m4);
    }
    for (let vi = 0; vi < this.koiInstMeshes.length; vi++) {
      const im = this.koiInstMeshes[vi];
      const cnt = koiWriteCounts[vi];
      im.count = cnt;
      im.visible = cnt > 0;
      if (cnt > 0) uploadInstanceRange(im.instanceMatrix, cnt * 16);
    }

    // 5. 3D 荷叶小青蛙「呱呱」（InstancedMesh 打包，160m 外休眠）
    let frogCount = 0;
    if (showLotus) {
      for (const fg of this.frogs) {
        const dx = fg.x - px, dz = fg.z - pz;
        const frogCull = this.isMobile ? 110 : 160;
        if (dx * dx + dz * dz > frogCull * frogCull) continue;
        const cycle = (t * 0.45 + fg.ph) % 4.0;
        const hop = cycle < 0.45 ? Math.sin((cycle / 0.45) * Math.PI) * 0.55 : 0;
        const wave = Math.sin(t * 2.1 + fg.ph) * 0.045;
        this._e3.set(0, fg.yaw + Math.sin(t * 1.4 + fg.ph) * 0.18, Math.sin(t * 2.8 + fg.ph) * 0.05);
        this._q4.setFromEuler(this._e3);
        this._m4.compose(this._p3.set(fg.x, 0.34 + wave + hop, fg.z), this._q4, this._s3.set(0.105, 0.105, 0.105));
        this.frogInstMesh.setMatrixAt(frogCount++, this._m4);
      }
    }
    this.frogInstMesh.count = frogCount;
    this.frogInstMesh.visible = showLotus && frogCount > 0;
    if (frogCount > 0) uploadInstanceRange(this.frogInstMesh.instanceMatrix, frogCount * 16);

    // 6. 动态 3D 浮萍海（按 5 大荷塘中心做 140m 距离剔除：无近距荷塘时 0 矩阵计算、0 GPU 上传！）
    let dwCount = 0;
    if (showLotus) {
      const inWaterAct = player && (player.inBoat || player.swimming);
      const dwColArr = this.duckweedMesh.instanceColor.array;
      for (let zi = 0; zi < this.dwZones.length; zi++) {
        const zn = this.dwZones[zi];
        const zdx = zn.cx - px;
        const zdz = zn.cz - pz;
        const dwCull = this.isMobile ? 105 : 140;
        if (zdx * zdx + zdz * zdz > dwCull * dwCull) continue;
        const items = zn.items;
        for (let i = 0; i < items.length; i++) {
          const d = items[i];
          if (inWaterAct) {
            const dx = (d.bx + d.ox) - px;
            const dz = (d.bz + d.oz) - pz;
            const d2 = dx * dx + dz * dz;
            if (d2 < 4.8 * 4.8 && d2 > 0.0001) {
              const dist = Math.sqrt(d2);
              const push = (4.8 - dist) * dt * 3.8;
              d.ox = THREE.MathUtils.clamp(d.ox + (dx / dist) * push, -4.5, 4.5);
              d.oz = THREE.MathUtils.clamp(d.oz + (dz / dist) * push, -4.5, 4.5);
            }
          }
          if (d.ox !== 0 || d.oz !== 0) {
            d.ox = THREE.MathUtils.lerp(d.ox, 0, Math.min(1, dt * 0.35));
            d.oz = THREE.MathUtils.lerp(d.oz, 0, Math.min(1, dt * 0.35));
            if (Math.abs(d.ox) < 0.002) d.ox = 0;
            if (Math.abs(d.oz) < 0.002) d.oz = 0;
          }
          const wy = 0.09 + Math.sin(t * 2.2 + d.ph) * 0.035;
          this._e3.set(0, d.rot + d.ox * 0.18, 0);
          this._q4.setFromEuler(this._e3);
          this._m4.compose(this._p3.set(d.bx + d.ox, wy, d.bz + d.oz), this._q4, this._s3.set(d.sz, 1, d.sz));
          this.duckweedMesh.setMatrixAt(dwCount, this._m4);
          dwColArr[dwCount * 3] = d.r;
          dwColArr[dwCount * 3 + 1] = d.g;
          dwColArr[dwCount * 3 + 2] = d.b;
          dwCount++;
        }
      }
    }
    this.duckweedMesh.count = dwCount;
    this.duckweedMesh.visible = showLotus && dwCount > 0;
    if (dwCount > 0) {
      uploadInstanceRange(this.duckweedMesh.instanceMatrix, dwCount * 16);
      uploadInstanceRange(this.duckweedMesh.instanceColor, dwCount * 3);
    }

    // 7. 粒子池合并渲染：鱼食颗粒 + 水花飞沫 + 众泉汇流晶莹气泡 + 荷塘振翅红蜻蜓
    this.splashBits.begin();
    for (const fs of this.foodSpots) {
      const fade = 1 - Math.max(0, (fs.age - fs.life + 2) / 2);
      for (const p of fs.pellets) {
        const bob = 0.08 + Math.sin(t * 4.5 + p.ph) * 0.04;
        this.splashBits.add(fs.x + p.dx, bob, fs.z + p.dz, 0.22 * fade, 0xffd152, 1.0, p.ph);
      }
    }
    for (let i = this.splashes.length - 1; i >= 0; i--) {
      const sp = this.splashes[i];
      sp.age += dt;
      if (sp.age >= sp.life) { this.splashes.splice(i, 1); continue; }
      sp.x += sp.vx * dt; sp.y += sp.vy * dt; sp.z += sp.vz * dt; sp.vy -= 9 * dt;
      this.splashBits.add(sp.x, sp.y, sp.z, 0.22 * (1 - sp.age / sp.life), 0xe8f9ff, 1.15, sp.age * 5);
    }

    // 众泉汇流：近岸湖底泉眼不断冒出晶莹水泡串！
    if (player) {
      for (let si = 0; si < this.springSpots.length; si++) {
        const [sx, sz] = this.springSpots[si];
        if (Math.hypot(player.pos.x - sx, player.pos.z - sz) > 110) continue;
        for (let b = 0; b < 4; b++) {
          const u = (t * 0.85 + si * 0.7 + b * 0.25) % 1.0;
          const bx = sx + Math.sin(u * 8 + b * 2.1) * 0.45;
          const bz = sz + Math.cos(u * 7 + b * 1.7) * 0.45;
          const by = -1.1 + u * 1.22;
          this.splashBits.add(bx, by, bz, 0.14 * (0.5 + u * 0.6), 0xdff9ff, 1.25, u * 3);
        }
      }

      // 夏秋荷塘上空灵动盘旋点水的 3D 红蜻蜓！
      if (showLotus) {
        for (let di = 0; di < this.dragonflySpots.length; di++) {
          const [cx, cz] = this.dragonflySpots[di];
          if (Math.hypot(player.pos.x - cx, player.pos.z - cz) > 105) continue;
          for (let k = 0; k < 2; k++) {
            const a = t * (0.95 + k * 0.3) + di * 1.7 + k * 2.6;
            const x = cx + Math.cos(a) * (4.2 + k * 2.2);
            const z = cz + Math.sin(a * 1.3) * (3.6 + k * 1.8);
            const dip = Math.max(0, Math.sin(t * 1.2 + di + k * 3) - 0.82) * 5.0; // 偶而蜻蜓点水！
            const y = 1.45 + Math.sin(t * 3.1 + k) * 0.35 - dip * 1.1;
            const wing = Math.sin(t * 42 + k) * 0.08;
            this.splashBits.add(x, y, z, 0.16, 0xff4a38, 1.35, -a, 0.1);
            this.splashBits.add(x + 0.22, y + wing, z, 0.28, 0xeef9ff, 1.25, -a, 0.04);
            this.splashBits.add(x - 0.22, y - wing, z, 0.28, 0xeef9ff, 1.25, -a, 0.04);
          }
        }
      }
    }

    this.splashBits.end();
  }
}

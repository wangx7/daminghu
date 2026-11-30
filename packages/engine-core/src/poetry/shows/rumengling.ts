import * as THREE from 'three';
import { Vox } from '../../legacy/voxel/vox.js';
import type { PoetryShowContext, PoetryShowPlugin } from '../PoetryTheaterManager';
import { createFloatingCalligraphy, evalCameraTrack, type CameraKeyframe } from '../StageKit';

// 开阔荷塘纯水域中心（四面无岸树遮挡，夕阳下可远眺超然楼剪影！）
const CENTER_X = 342;
const CENTER_Z = -70;
const WATER_Y = 0.05;

function buildSkiffWithPoet(solidMat: THREE.Material): {
  boatGroup: THREE.Group;
  oarL: THREE.Object3D;
  oarR: THREE.Object3D;
} {
  const boatGroup = new THREE.Group();

  // 1. 轻巧古风木舟
  const bv = new Vox();
  const WOOD = 0x6b3e26;
  const WOOD_L = 0x8d5534;
  const WOOD_D = 0x4a2918;
  bv.box(-4, 0, -10, 4, 1, 10, WOOD_D);
  bv.box(-5, 1, -12, 5, 2, 12, (x: number, y: number, z: number) =>
    Math.abs(x) === 5 || Math.abs(z) === 12 ? WOOD : WOOD_L,
  );
  // 船头船尾微翘
  bv.box(-3, 2, 13, 3, 3, 15, WOOD);
  bv.box(-2, 3, 16, 2, 4, 17, WOOD_L);
  bv.box(-3, 2, -15, 3, 3, -13, WOOD);
  bv.box(-2, 3, -17, 2, 4, -16, WOOD_L);
  // 船头小暖灯杆
  bv.box(0, 4, 15, 0, 10, 15, WOOD_D);
  bv.box(0, 10, 15, 0, 10, 17, WOOD_D);

  const boatMesh = bv.mesh(solidMat, 0.016);
  boatMesh.scale.setScalar(0.16);
  boatMesh.castShadow = true;
  boatGroup.add(boatMesh);

  // 船头暖黄荷花小灯笼
  const lantern = new THREE.Mesh(
    new THREE.SphereGeometry(0.22, 8, 8),
    new THREE.MeshStandardMaterial({
      color: 0xffd166,
      emissive: new THREE.Color(0xff9f1c),
      emissiveIntensity: 1.2,
      roughness: 0.4,
    }),
  );
  lantern.position.set(0, 1.48, 2.75);
  boatGroup.add(lantern);

  // 2. 宋制少女体素李清照（藕粉襦裙 + 月白披帛 + 云鬓金钗）
  const pv = new Vox();
  const SKIRT = 0xf4a8b8;
  const SKIRT_D = 0xe3849b;
  const SILK = 0xfaf5ef;
  const SKIN = 0xffe4ce;
  const HAIR = 0x1e242b;
  const GOLD = 0xf6c95e;

  pv.box(-3, 0, -2, 3, 6, 2, (x: number, y: number) => ((x + y) % 2 === 0 ? SKIRT : SKIRT_D));
  pv.box(-2, 7, -2, 2, 12, 2, SILK);
  pv.box(-4, 8, -1, -3, 11, 1, SKIRT);
  pv.box(3, 8, -1, 4, 11, 1, SKIRT);
  pv.box(-2, 13, -1, 2, 17, 2, SKIN);
  pv.set(-1, 15, 2, 0x1f2937).set(1, 15, 2, 0x1f2937);
  pv.set(-2, 14, 2, 0xf9a8b8).set(2, 14, 2, 0xf9a8b8);
  // 云鬓 + 金步摇
  pv.box(-3, 16, -2, 3, 18, 1, HAIR);
  pv.box(-2, 19, -1, 2, 20, 0, HAIR);
  pv.set(0, 20, 1, GOLD).set(-2, 19, 1, GOLD);

  const poetMesh = pv.mesh(solidMat, 0.015);
  poetMesh.scale.setScalar(0.11);
  poetMesh.position.set(0, 0.42, -0.35);
  poetMesh.castShadow = true;
  boatGroup.add(poetMesh);

  // 3. 左右可划动木桨
  const makeOar = (side: -1 | 1) => {
    const grp = new THREE.Group();
    const pole = new THREE.Mesh(
      new THREE.BoxGeometry(0.1, 0.1, 2.3),
      new THREE.MeshStandardMaterial({ color: 0x7c4a26, roughness: 0.8 }),
    );
    pole.position.set(0, 0, -0.8);
    const blade = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.06, 0.72),
      new THREE.MeshStandardMaterial({ color: 0x9c6644, roughness: 0.8 }),
    );
    blade.position.set(0, 0, -1.95);
    grp.add(pole, blade);
    grp.position.set(side * 0.82, 0.6, 0.1);
    grp.rotation.y = side * 0.55;
    grp.rotation.x = -0.35;
    return grp;
  };

  const oarL = makeOar(-1);
  const oarR = makeOar(1);
  boatGroup.add(oarL, oarR);

  return { boatGroup, oarL, oarR };
}

function buildEgret(solidMat: THREE.Material): {
  root: THREE.Group;
  wingL: THREE.Mesh;
  wingR: THREE.Mesh;
} {
  const root = new THREE.Group();
  const v = new Vox();
  const WHITE = 0xfefefe;
  const CREAM = 0xf1f5f9;
  const BEAK = 0xf59e0b;

  v.box(-1, 0, -3, 1, 1, 2, WHITE);
  v.box(0, 1, 2, 0, 3, 3, CREAM);
  v.box(0, 3, 3, 0, 3, 5, BEAK);
  v.set(0, 1, -4, WHITE);

  const body = v.mesh(solidMat, 0.014);
  body.scale.setScalar(0.14);
  root.add(body);

  const wingGeo = new THREE.BoxGeometry(1.05, 0.06, 0.42);
  const wingMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.65 });
  const wingL = new THREE.Mesh(wingGeo, wingMat);
  wingL.geometry.translate(-0.52, 0, 0);
  wingL.position.set(-0.14, 0.18, 0);

  const wingR = new THREE.Mesh(wingGeo.clone(), wingMat);
  wingR.geometry.translate(0.52, 0, 0);
  wingR.position.set(0.14, 0.18, 0);

  root.add(wingL, wingR);
  return { root, wingL, wingR };
}

function buildLotusCluster(stageGroup: THREE.Group) {
  const padGeo = new THREE.CylinderGeometry(1.15, 1.15, 0.06, 8);
  const padMat = new THREE.MeshStandardMaterial({ color: 0x2d6a4f, roughness: 0.85 });
  const flowerGeo = new THREE.ConeGeometry(0.42, 0.65, 6);
  const flowerMat = new THREE.MeshStandardMaterial({
    color: 0xff8fab,
    emissive: new THREE.Color(0xff5d8f),
    emissiveIntensity: 0.18,
    roughness: 0.6,
  });

  for (let i = 0; i < 28; i++) {
    const ang = (i / 28) * Math.PI * 2 + (i % 3) * 0.4;
    const rad = 5.5 + (i % 5) * 3.4;
    const lx = CENTER_X + Math.cos(ang) * rad;
    const lz = CENTER_Z + Math.sin(ang) * rad * 0.85;

    const pad = new THREE.Mesh(padGeo, padMat);
    pad.position.set(lx, WATER_Y + 0.04, lz);
    pad.rotation.y = i * 0.9;
    stageGroup.add(pad);

    if (i % 2 === 0) {
      const fl = new THREE.Mesh(flowerGeo, flowerMat);
      fl.position.set(lx + 0.15, WATER_Y + 0.42, lz);
      fl.rotation.x = Math.PI;
      stageGroup.add(fl);
    }
  }
}

interface EgretActor {
  root: THREE.Group;
  wingL: THREE.Mesh;
  wingR: THREE.Mesh;
  restX: number;
  restZ: number;
  delay: number;
  orbitRadius: number;
  orbitSpeed: number;
  climbRate: number;
  phase: number;
}

const CAMERA_TRACK: CameraKeyframe[] = [
  // 1. 晚霞定场：纯开阔水面贴水侧拍扁舟荡出（全程远离岸边柳树）
  { time: 0, pos: [CENTER_X - 15, 4.5, CENTER_Z + 18], lookAt: [CENTER_X - 4, 1.5, CENTER_Z + 5] },
  // 2. 误入藕花深处：低空绕舟赏百亩粉荷
  { time: 7, pos: [CENTER_X + 11, 4.2, CENTER_Z + 14], lookAt: [CENTER_X, 1.5, CENTER_Z] },
  // 3. 争渡争渡：近景水花与少女摇桨（保持在南侧开阔水面）
  { time: 11.5, pos: [CENTER_X + 10, 3.6, CENTER_Z + 6], lookAt: [CENTER_X, 1.8, CENTER_Z - 1] },
  // 4. 惊起一滩鸥鹭：仰角追随 14 只白鹭直冲云霞与鎏金书法（无任何树冠遮挡！）
  { time: 17.5, pos: [CENTER_X - 10, 6.2, CENTER_Z + 16], lookAt: [CENTER_X + 2, 8.8, CENTER_Z - 2] },
  // 5. 落幕全景：高空回望荷塘扁舟与远方超然楼晚霞
  { time: 28, pos: [CENTER_X - 22, 14.5, CENTER_Z + 22], lookAt: [CENTER_X + 6, 3.5, CENTER_Z - 2] },
];

export const rumenglingShow: PoetryShowPlugin = (() => {
  let boatGroup: THREE.Group | null = null;
  let oarL: THREE.Object3D | null = null;
  let oarR: THREE.Object3D | null = null;
  let egrets: EgretActor[] = [];
  let petals: THREE.Mesh[] = [];
  let calligraphy: THREE.Sprite | null = null;
  const tmpPos = new THREE.Vector3();
  const tmpLook = new THREE.Vector3();

  return {
    id: 'rumengling',

    mount(ctx: PoetryShowContext) {
      egrets = [];
      petals = [];

      // 1. 荷花池布景
      buildLotusCluster(ctx.stageGroup);

      // 2. 扁舟与少女李清照
      const built = buildSkiffWithPoet(ctx.solidMat);
      boatGroup = built.boatGroup;
      oarL = built.oarL;
      oarR = built.oarR;
      ctx.stageGroup.add(boatGroup);

      // 3. 14 只体素白鹭/水鸥（先栖荷塘，11.5s 惊飞冲天！）
      for (let i = 0; i < 14; i++) {
        const { root, wingL, wingR } = buildEgret(ctx.solidMat);
        const ang = (i / 14) * Math.PI * 2;
        const r = 4.5 + (i % 4) * 2.8;
        const restX = CENTER_X + Math.cos(ang) * r;
        const restZ = CENTER_Z + Math.sin(ang) * r;
        root.position.set(restX, WATER_Y + 0.35, restZ);
        root.rotation.y = ang + Math.PI;
        ctx.stageGroup.add(root);
        egrets.push({
          root,
          wingL,
          wingR,
          restX,
          restZ,
          delay: (i % 6) * 0.22,
          orbitRadius: 9 + (i % 5) * 3.5,
          orbitSpeed: 0.55 + (i % 4) * 0.12,
          climbRate: 1.15 + (i % 3) * 0.32,
          phase: i * 0.85,
        });
      }

      // 4. 晚风飘落荷花瓣与金光微粒
      const petalGeo = new THREE.PlaneGeometry(0.24, 0.16);
      const petalMat = new THREE.MeshBasicMaterial({
        color: 0xffb3c6,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.85,
      });
      for (let i = 0; i < 36; i++) {
        const p = new THREE.Mesh(petalGeo, petalMat);
        p.position.set(
          CENTER_X + ((i * 7) % 28) - 14,
          1.2 + (i % 7) * 0.9,
          CENTER_Z + ((i * 11) % 28) - 14,
        );
        ctx.stageGroup.add(p);
        petals.push(p);
      }

      // 5. 3D 悬浮鎏金名句
      calligraphy = createFloatingCalligraphy('争渡，争渡，惊起一滩鸥鹭', '宋 · 李清照《如梦令》');
      calligraphy.position.set(CENTER_X + 3, 9.6, CENTER_Z - 2);
      ctx.stageGroup.add(calligraphy);
    },

    update(elapsed: number, _dt: number, ctx: PoetryShowContext) {
      // 1. 扁舟沿 S 形航迹驶入藕花深处
      if (boatGroup && oarL && oarR) {
        const progress = Math.min(1, elapsed / 26);
        const bx = CENTER_X - 11 + progress * 22 + Math.sin(elapsed * 0.45) * 2.2;
        const bz = CENTER_Z + 12 - progress * 20 + Math.cos(elapsed * 0.38) * 1.8;
        const nextProgress = Math.min(1, (elapsed + 0.25) / 26);
        const nbx = CENTER_X - 11 + nextProgress * 22 + Math.sin((elapsed + 0.25) * 0.45) * 2.2;
        const nbz = CENTER_Z + 12 - nextProgress * 20 + Math.cos((elapsed + 0.25) * 0.38) * 1.8;

        boatGroup.position.set(bx, WATER_Y + Math.sin(elapsed * 2.4) * 0.08, bz);
        boatGroup.rotation.y = Math.atan2(nbx - bx, nbz - bz);
        boatGroup.rotation.z = Math.sin(elapsed * 1.8) * 0.04;

        // 11s「争渡，争渡」时双桨加快摇动！
        const rowSpeed = elapsed >= 10.5 && elapsed <= 16.5 ? 6.5 : 2.6;
        const rowAmp = elapsed >= 10.5 && elapsed <= 16.5 ? 0.55 : 0.32;
        const stroke = Math.sin(elapsed * rowSpeed) * rowAmp;
        oarL.rotation.y = -0.55 + stroke;
        oarR.rotation.y = 0.55 - stroke;
      }

      // 2. 14 只白鹭：前 11.4s 静栖荷塘，11.4s 齐齐振翅盘旋冲天！
      for (const b of egrets) {
        const flightT = elapsed - (11.4 + b.delay);
        if (flightT <= 0) {
          b.root.position.set(b.restX, WATER_Y + 0.32 + Math.sin(elapsed * 2 + b.phase) * 0.05, b.restZ);
          b.wingL.rotation.z = 0.25;
          b.wingR.rotation.z = -0.25;
        } else {
          const ang = b.phase + flightT * b.orbitSpeed;
          const r = THREE.MathUtils.lerp(5, b.orbitRadius, Math.min(1, flightT / 3.5));
          const x = CENTER_X + Math.cos(ang) * r;
          const z = CENTER_Z + Math.sin(ang) * r;
          const y = WATER_Y + 0.35 + Math.min(15.5, flightT * b.climbRate + Math.sin(flightT * 1.8) * 0.6);
          b.root.position.set(x, y, z);
          b.root.rotation.y = -ang;
          const flap = Math.sin(flightT * 13 + b.phase) * 0.72;
          b.wingL.rotation.z = flap;
          b.wingR.rotation.z = -flap;
        }
      }

      // 3. 晚风荷瓣轻舞
      petals.forEach((p, i) => {
        p.position.y = 0.6 + ((p.position.y + 0.012) % 8.5);
        p.position.x = CENTER_X + Math.sin(elapsed * 0.6 + i) * 14;
        p.rotation.x = elapsed * 1.4 + i;
        p.rotation.y = elapsed * 1.1 + i * 0.5;
      });

      // 4. 3D 鎏金名句在「惊起一滩鸥鹭」时渐显、尾声渐隐
      if (calligraphy) {
        const mat = calligraphy.material as THREE.SpriteMaterial;
        let alpha = 0;
        if (elapsed >= 12.0 && elapsed <= 14.5) alpha = (elapsed - 12.0) / 2.5;
        else if (elapsed > 14.5 && elapsed <= 23.5) alpha = 1;
        else if (elapsed > 23.5 && elapsed <= 27.5) alpha = Math.max(0, 1 - (elapsed - 23.5) / 4.0);
        mat.opacity = alpha * 0.92;
        calligraphy.position.y = 9.4 + Math.sin(elapsed * 0.9) * 0.35;
      }

      // 5. 推进电影级关键帧运镜
      evalCameraTrack(CAMERA_TRACK, elapsed, tmpPos, tmpLook);
      ctx.setCameraPose(tmpPos, tmpLook);
    },

    dispose() {
      boatGroup = null;
      oarL = null;
      oarR = null;
      egrets = [];
      petals = [];
      calligraphy = null;
    },
  };
})();

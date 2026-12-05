import assert from 'node:assert/strict';
import test from 'node:test';
import { WEAPON_MAP } from '../packages/shared/src/index.ts';
import { compute3DRayHit } from '../packages/engine-core/src/p2pRoomClient.ts';
import {
  computeBallisticAimDirection,
  computeSplashFalloff,
  resolveBallisticSegment,
  selectBestAimTarget,
  traceAuthoritativeBallistic,
  type AimCandidate,
  type BallisticTarget,
} from '../packages/engine-core/src/combatBallistics.ts';
import { WorldCollider } from '../packages/engine-core/src/legacy/collider.js';

test('p2p anti-air: compute3DRayHit hits high-altitude helicopter and rejects misses', () => {
  // 地面玩家在 (0, 2, 0) 抬头 45° 朝 +Z 方向射击高空直升机 (0, 32, 30)
  const yaw = 0;
  const pitch = Math.PI / 4;
  const fx = Math.sin(yaw) * Math.cos(pitch);
  const fy = Math.sin(pitch);
  const fz = Math.cos(yaw) * Math.cos(pitch);

  const hit = compute3DRayHit(0, 2, 0, fx, fy, fz, 210, 0, 32, 30, 4.2);
  assert.equal(hit.hit, true);
  assert.ok(hit.perpDist < 0.01);

  // 偏离射线太远的目标应未命中
  const miss = compute3DRayHit(0, 2, 0, fx, fy, fz, 210, 15, 32, 30, 4.2);
  assert.equal(miss.hit, false);

  // 背后的目标应未命中
  const behind = compute3DRayHit(0, 2, 0, fx, fy, fz, 210, 0, 2, -10, 4.2);
  assert.equal(behind.hit, false);

  // 超出射程的目标应未命中
  const tooFar = compute3DRayHit(0, 2, 0, fx, fy, fz, 20, 0, 32, 30, 4.2);
  assert.equal(tooFar.hit, false);
});

test('ballistics CCD: quehua_bow hits stationary bot consistently at 30/60/120 FPS and before wall behind target', () => {
  const bow = WEAPON_MAP.quehua_bow;
  const testY = 12; // 高于地形与桥面，避免误撞大明湖默认地形
  const botTarget: BallisticTarget = {
    id: 'bot-1',
    x: 0,
    y: testY,
    z: 30,
    hitRadius: 1.85 + bow.projectileRadius,
  };

  // 目标背后紧贴一堵墙 (z: 31.3..33)
  const collider = new WorldCollider();
  collider.beginScope('behind_bot');
  collider.addBoxVolume(-5, 0, 31.3, 5, 20, 33);
  collider.endScope();

  for (const fps of [30, 60, 120]) {
    const dt = 1 / fps;
    let x = 0;
    let y = testY;
    let z = 0;
    const vx = 0;
    let vy = 0.5 * bow.gravity * (30 / bow.projectileSpeed); // 补偿重力下坠
    const vz = bow.projectileSpeed;

    let hitType: 'none' | 'wall' | 'ground' | 'target' = 'none';
    let targetId: string | null = null;
    for (let step = 0; step < fps * 2; step++) {
      const prevX = x;
      const prevY = y;
      const prevZ = z;
      vy -= bow.gravity * dt;
      x += vx * dt;
      y += vy * dt;
      z += vz * dt;
      const seg = resolveBallisticSegment(prevX, prevY, prevZ, x, y, z, [botTarget], collider, 0.4);
      if (seg.hitType !== 'none') {
        hitType = seg.hitType;
        targetId = seg.targetId;
        break;
      }
    }
    assert.equal(hitType, 'target', `expected target hit at ${fps} FPS`);
    assert.equal(targetId, 'bot-1', `expected bot-1 hit at ${fps} FPS`);
  }
});

test('multiplayer nearest hit: front target is always hit before back target regardless of join order', () => {
  const front: BallisticTarget = { id: 'front', x: 0, y: 2.5, z: 20, hitRadius: 2.2 };
  const back: BallisticTarget = { id: 'back', x: 0, y: 2.5, z: 32, hitRadius: 2.2 };

  for (const weapon of [WEAPON_MAP.spring_blaster, WEAPON_MAP.quehua_bow]) {
    const resBackFirst = traceAuthoritativeBallistic({
      originX: 0,
      originY: 2.5,
      originZ: 0,
      dirX: 0,
      dirY: 0,
      dirZ: 1,
      weapon,
      targets: [back, front],
    });
    const resFrontFirst = traceAuthoritativeBallistic({
      originX: 0,
      originY: 2.5,
      originZ: 0,
      dirX: 0,
      dirY: 0,
      dirZ: 1,
      weapon,
      targets: [front, back],
    });
    assert.equal(resBackFirst.directTargetId, 'front', `${weapon.id} should hit front even when back is listed first`);
    assert.equal(resFrontFirst.directTargetId, 'front', `${weapon.id} should hit front when front is listed first`);
  }
});

test('lotus_mortar parabola & splash: ground impact between two targets splashes both with consistent falloff', () => {
  const mortar = WEAPON_MAP.lotus_mortar;
  const groundY = 1.2;
  const aimPoint = { x: 0, y: groundY, z: 42 };
  const origin = { x: 0, y: groundY + 1.45, z: 1.4 };

  // 使用与客户端 DamingLakeGame.fireWeapon 相同的重力抬高补偿
  const dist = Math.hypot(aimPoint.x - origin.x, aimPoint.y - origin.y, aimPoint.z - origin.z);
  const flightTime = Math.min(2.2, dist / mortar.projectileSpeed);
  const compensatedY = aimPoint.y + 0.5 * mortar.gravity * flightTime * flightTime;
  const dx = aimPoint.x - origin.x;
  const dy = compensatedY - origin.y;
  const dz = aimPoint.z - origin.z;

  const targets: BallisticTarget[] = [
    { id: 'left', x: -4.2, y: groundY + 1.25, z: 42, hitRadius: 2.4, splashX: -4.2, splashY: groundY, splashZ: 42 },
    { id: 'right', x: 4.2, y: groundY + 1.25, z: 42, hitRadius: 2.4, splashX: 4.2, splashY: groundY, splashZ: 42 },
    { id: 'far', x: 14, y: groundY + 1.25, z: 42, hitRadius: 2.4, splashX: 14, splashY: groundY, splashZ: 42 },
  ];

  const trace = traceAuthoritativeBallistic({
    originX: origin.x,
    originY: origin.y,
    originZ: origin.z,
    dirX: dx,
    dirY: dy,
    dirZ: dz,
    weapon: mortar,
    targets,
    getGroundHeight: () => groundY,
  });

  assert.equal(trace.hitType, 'ground');
  const hitIds = trace.splashHits.map((h) => h.targetId).sort();
  assert.deepEqual(hitIds, ['left', 'right']);
  for (const h of trace.splashHits) {
    assert.equal(h.damage, Math.round(mortar.damage * computeSplashFalloff(h.distance, mortar.splashRadius)));
    assert.ok(h.damage > 0 && h.damage < mortar.damage);
  }
});

test('ballistic aim: low-arc direction lands mortar and bow on the selected point', () => {
  for (const weapon of [WEAPON_MAP.lotus_mortar, WEAPON_MAP.quehua_bow]) {
    const origin = { x: 0, y: 3.5, z: 1.4 };
    const target = { x: 7, y: 5.2, z: 52 };
    const dir = computeBallisticAimDirection({
      origin,
      target,
      projectileSpeed: weapon.projectileSpeed,
      gravity: weapon.gravity,
    });
    const trace = traceAuthoritativeBallistic({
      originX: origin.x,
      originY: origin.y,
      originZ: origin.z,
      dirX: dir.x,
      dirY: dir.y,
      dirZ: dir.z,
      weapon,
      targets: [{ id: 'aim', ...target, hitRadius: 0.45 + weapon.projectileRadius }],
      getGroundHeight: () => 0,
      stepDt: 1 / 120,
    });

    assert.equal(trace.directTargetId, 'aim', `${weapon.id} should follow the crosshair low arc`);
  }
});

test('aim assist: direct crosshair enemy beats nearby edge bird, and angular error beats raw distance', () => {
  const candidates: AimCandidate[] = [
    {
      id: 'bird-near',
      x: 1.7,
      y: 2.5,
      z: 12,
      kind: 'wildlife',
      name: '白鹭',
      directRadius: 1.35,
      assistBaseRadius: 2.2,
      assistMaxRadius: 4.2,
    },
    {
      id: 'bot-far',
      x: 0.1,
      y: 2.5,
      z: 50,
      kind: 'enemy',
      name: '游侠靶 1',
      hpRatio: 1,
      directRadius: 1.2,
      assistBaseRadius: 1.9,
      assistMaxRadius: 4.0,
    },
  ];

  const lockedPractice = selectBestAimTarget({
    rayOrigin: { x: 0, y: 2.5, z: 0 },
    rayDir: { x: 0, y: 0, z: 1 },
    maxRange: 135,
    candidates,
    mode: 'practice_solo',
    isTouch: false,
  });
  assert.equal(lockedPractice?.id, 'bot-far');
  assert.equal(lockedPractice?.isDirect, true);

  // 两名敌人都不在直指范围内，远处敌人偏离角度更小，应优先锁定远处敌人而非近处边缘敌人
  const angularCandidates: AimCandidate[] = [
    {
      id: 'near-edge',
      x: 1.6,
      y: 2.5,
      z: 15,
      kind: 'enemy',
      name: '近处边缘',
      directRadius: 1.2,
      assistBaseRadius: 1.9,
      assistMaxRadius: 4.0,
    },
    {
      id: 'far-center',
      x: 1.5,
      y: 2.5,
      z: 55,
      kind: 'enemy',
      name: '远处正中',
      directRadius: 1.2,
      assistBaseRadius: 1.9,
      assistMaxRadius: 4.0,
    },
  ];
  const lockedAngular = selectBestAimTarget({
    rayOrigin: { x: 0, y: 2.5, z: 0 },
    rayDir: { x: 0, y: 0, z: 1 },
    maxRange: 135,
    candidates: angularCandidates,
    mode: 'practice_solo',
    isTouch: true,
  });
  assert.equal(lockedAngular?.id, 'far-center');
});

test('spring_blaster straight-ray regression: distant hill higher than muzzle never blocks close opponent hit', () => {
  const blaster = WEAPON_MAP.spring_blaster;
  const closeEnemy: BallisticTarget = {
    id: 'enemy-close',
    x: 0,
    y: 3.15,
    z: 18,
    hitRadius: 1.32,
    capsuleBottomY: 2.3,
    capsuleTopY: 4.25,
  };

  // 近处地面 y=2.0，远处 z>=80 山丘高至 y=9.0（高于枪口 y=3.42）
  const trace = traceAuthoritativeBallistic({
    originX: 0,
    originY: 3.42,
    originZ: 0.55,
    dirX: 0,
    dirY: 0,
    dirZ: 1,
    weapon: blaster,
    targets: [closeEnemy],
    getGroundHeight: (_x, z) => (z >= 80 ? 9.0 : 2.0),
  });

  assert.equal(trace.hitType, 'target');
  assert.equal(trace.directTargetId, 'enemy-close');
});

test('capsule hitbox: head and leg shots hit full-body capsule even where a center sphere would miss', () => {
  const blaster = WEAPON_MAP.spring_blaster;
  const capsuleEnemy: BallisticTarget = {
    id: 'capsule-enemy',
    x: 0,
    y: 3.15,
    z: 20,
    hitRadius: 1.05,
    capsuleBottomY: 2.3,
    capsuleTopY: 4.25,
  };

  // 横向偏移 0.85m + 头部高度 y=4.18（距中心点 3.15 达 1.33m > 1.05m，旧球体必漏判，新胶囊体必命中）
  const headShot = traceAuthoritativeBallistic({
    originX: 0.85,
    originY: 4.18,
    originZ: 0,
    dirX: 0,
    dirY: 0,
    dirZ: 1,
    weapon: blaster,
    targets: [capsuleEnemy],
    getGroundHeight: () => 2.0,
  });
  assert.equal(headShot.directTargetId, 'capsule-enemy', 'headshot within capsule cylinder should hit');

  // 横向偏移 0.85m + 小腿高度 y=2.35（旧球体距离 1.17m 漏判，新胶囊体必命中）
  const legShot = traceAuthoritativeBallistic({
    originX: 0.85,
    originY: 2.35,
    originZ: 0,
    dirX: 0,
    dirY: 0,
    dirZ: 1,
    weapon: blaster,
    targets: [capsuleEnemy],
    getGroundHeight: () => 2.0,
  });
  assert.equal(legShot.directTargetId, 'capsule-enemy', 'leg shot within capsule cylinder should hit');
});

import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BOARD_GAME_CATALOG,
  FIREWORK_TOOLS,
  FIREWORK_TOOL_MAP,
  HEXAGRAMS_64,
  ROOFTOP_VIEWPOINTS,
  SEASON_SKINS,
  SKIN_MAP,
  WEAPON_CATALOG,
  WEAPON_MAP,
  answerFollowUpQuestion,
  castBaZi,
  castCeZi,
  castLiuYao,
  castMeiHua,
  castXiaoLiuRen,
  detectTopicFromQuestion,
  evaluateTiYong,
  getHexagramByTrigrams,
  pickQuizQuestion,
  textToDivinationNumbers,
} from '../packages/shared/src/index.ts';
import { P2PRoomClient, compute3DRayHit, maskTableStateForSeat } from '../packages/engine-core/src/p2pRoomClient.ts';
import { PublicRideRegistry, createEmptySeatPose } from '../packages/engine-core/src/rides/rideRegistry.ts';
import type { PlatformAdapter } from '../packages/engine-core/src/platformAdapter.ts';
import {
  computeSplashFalloff,
  resolveBallisticSegment,
  selectBestAimTarget,
  traceAuthoritativeBallistic,
  type AimCandidate,
  type BallisticTarget,
} from '../packages/engine-core/src/combatBallistics.ts';
import { computeSeatWorldPos, computeVehicleSeatOffset, sampleMotionBuffer } from '../packages/engine-core/src/remotePlayerManager.ts';
import { ChaoranFireworksShow } from '../packages/engine-core/src/chaoranFireworks.ts';
import { HandheldFireworksSystem, createFireworkToolMesh } from '../packages/engine-core/src/handheldFireworks.ts';
import { OverheadChatBubble } from '../packages/engine-core/src/overheadChatBubble.ts';
import { HuxinMagicArena, HUXIN_ARENA_CENTER } from '../packages/engine-core/src/boardgames/huxinMagicArena.ts';
import {
  JUNGLE_COLS,
  JUNGLE_ROWS,
  applyJungleAction,
  applyJungleFlip,
  applyJungleMove,
  createJungleState,
  getJunglePieceMoves,
  pickJungleAiAction,
  resolveJungleCombat,
} from '../packages/engine-core/src/boardgames/engines/jungleEngine.ts';
import { createXiangqiState, getXiangqiLegalMoves, applyXiangqiMove, pickXiangqiAiMove, undoXiangqiMove, isSideInCheck } from '../packages/engine-core/src/boardgames/engines/xiangqiEngine.ts';
import { createGomokuState, applyGomokuMove, undoGomokuMove, pickGomokuAiMove } from '../packages/engine-core/src/boardgames/engines/gomokuEngine.ts';
import { CHECKERS_HOLES, createCheckersState, getCheckersLegalMoves, applyCheckersMove, pickCheckersAiMove } from '../packages/engine-core/src/boardgames/engines/checkersEngine.ts';
import { createDdzState, classifyDoudizhuHand, canBeatDoudizhu, applyDdzBid, applyDdzPlay, findDoudizhuHints, pickDdzAiPlay, createDdzDeck } from '../packages/engine-core/src/boardgames/engines/doudizhuEngine.ts';
import { createMahjongState, canMahjongHu, evaluateMahjongFans, getMahjongTingList, applyMahjongDiscard, applyMahjongHumanClaim, pickMahjongAiDiscard } from '../packages/engine-core/src/boardgames/engines/mahjongEngine.ts';
import { getAllJungleActions } from '../packages/engine-core/src/boardgames/engines/jungleEngine.ts';
import { createTabletop3DGame } from '../packages/engine-core/src/boardgames/tabletop3d/index.ts';
import { GuofengBgmEngine } from '../packages/engine-core/src/bgmEngine.ts';
import { WorldCollider, ensureSnowMeshesBuilt } from '../packages/engine-core/src/legacy/collider.js';
import { Vox } from '../packages/engine-core/src/legacy/voxel/vox.js';
import {
  BRIDGES,
  CRUISE_EAST_PATH,
  CRUISE_MAIN_PATH,
  DOCKS,
  ISLAND_POLYS,
  LANDMARKS,
  RING_ROAD,
  getBridgeHeight,
  getWaterSignedDist,
  sampleTerrain,
} from '../packages/engine-core/src/legacy/map_data.js';
import { ChunkWorld, HERO_LOTUS_SPOTS } from '../packages/engine-core/src/legacy/world.js';
import { ANCIENT_TREES, VegetationSystem } from '../packages/engine-core/src/legacy/vegetation.js';
import { createLakeWater } from '../packages/engine-core/src/legacy/water.js';
import { LivingWorld } from '../packages/engine-core/src/legacy/living.js';
import { DistrictManager } from '../packages/engine-core/src/legacy/districts/index.js';
import { MinghuShow } from '../packages/engine-core/src/legacy/show.js';
import { FortuneTellerNpc } from '../packages/engine-core/src/fortuneNpc.ts';
import { bakeSnowCapBatches, bakeStaticBatches } from '../packages/engine-core/src/staticBatcher.ts';
import { buildAllLandmarks } from '../packages/engine-core/src/legacy/landmarks.js';
import { buildFullLakeBuildings } from '../packages/engine-core/src/legacy/landmarks_full.js';
import { getMinimapTransform } from '../packages/engine-core/src/minimapRenderer.ts';
import * as THREE from 'three';

test('shared catalog: skins and weapons integrity', () => {
  assert.equal(SEASON_SKINS.length, 4);
  for (const s of SEASON_SKINS) {
    assert.equal(SKIN_MAP[s.id]?.name, s.name);
  }
  assert.equal(WEAPON_CATALOG.length, 4);
  for (const w of WEAPON_CATALOG) {
    assert.equal(WEAPON_MAP[w.id]?.name, w.name);
    if (w.id === 'gatling_firework') {
      assert.equal(w.slot, 4);
      assert.equal(w.damage, 0);
    } else {
      assert.ok(w.damage > 0);
    }
    assert.ok(w.cooldownSec > 0 && w.maxRange > 0);
  }
});

test('shared quiz: pickQuizQuestion returns valid questions for all categories', () => {
  for (const cat of ['poetry', 'math', 'mixed'] as const) {
    const q = pickQuizQuestion(cat);
    assert.ok(q.prompt.length > 0);
    assert.ok(q.options.length >= 2);
    assert.ok(q.answerIndex >= 0 && q.answerIndex < q.options.length);
  }
});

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

test('vehicle seats: computeSeatWorldPos rotates offsets correctly by driver yaw', () => {
  const carOffset = computeVehicleSeatOffset('car', 0);
  const pos0 = computeSeatWorldPos(10, 2, 20, 0, 'car', 0);
  assert.ok(Math.abs(pos0.x - (10 + carOffset.lx)) < 1e-6);
  assert.ok(Math.abs(pos0.y - (2 + carOffset.ly)) < 1e-6);
  assert.ok(Math.abs(pos0.z - (20 + carOffset.lz)) < 1e-6);

  // 旋转 180° 后本地偏移应取反
  const posPi = computeSeatWorldPos(10, 2, 20, Math.PI, 'car', 0);
  assert.ok(Math.abs(posPi.x - (10 - carOffset.lx)) < 1e-5);
  assert.ok(Math.abs(posPi.z - (20 - carOffset.lz)) < 1e-5);

  // 直升机 3 个乘客座应互不重叠
  const s0 = computeSeatWorldPos(0, 30, 0, 0, 'heli', 0);
  const s1 = computeSeatWorldPos(0, 30, 0, 0, 'heli', 1);
  const s2 = computeSeatWorldPos(0, 30, 0, 0, 'heli', 2);
  assert.notEqual(s0.x, s1.x);
  assert.notEqual(s0.z, s2.z);
});

test('WorldCollider: AABB volume, raycastSolid wall blocking, and scope cleanup', () => {
  const collider = new WorldCollider();
  collider.beginScope('test_wall');
  // 在 x=10 处放一堵高墙 (x: 9..11, y: 0..10, z: -5..5)
  collider.addBoxVolume(9, 0, -5, 11, 10, 5);
  collider.endScope();

  assert.equal(collider.isSolid(10, 3, 0), true);
  assert.equal(collider.isSolid(5, 3, 0), false);

  // 从 (0, 3, 0) 射向 (20, 3, 0) 必须在 x≈9 处被墙截停
  const wallHit = collider.raycastSolid(0, 3, 0, 20, 3, 0, 0.4);
  assert.ok(wallHit !== null);
  assert.ok(wallHit.x >= 8.5 && wallHit.x <= 11.5);

  // 清理作用域后墙体碰撞消失，射线畅通
  collider.clearScope('test_wall');
  assert.equal(collider.isSolid(10, 3, 0), false);
  const clearHit = collider.raycastSolid(0, 3, 0, 20, 3, 0, 0.4);
  assert.equal(clearHit, null);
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

function createFakePlatform(startMs = 10000): { platform: PlatformAdapter; advanceMs: (ms: number) => void } {
  let nowMs = startMs;
  const platform: PlatformAdapter = {
    now: () => nowMs,
    requestAnimationFrame: () => 0,
    cancelAnimationFrame: () => {},
    setTimeout: () => 0,
    clearTimeout: () => {},
    setInterval: () => 0,
    clearInterval: () => {},
    getDevicePixelRatio: () => 1,
    isMobileViewport: () => false,
    isHidden: () => false,
    onVisibilityChange: () => () => {},
    createAudioContext: () => null,
    createCanvas: () => {
      throw new Error('not needed in headless test');
    },
  };
  return {
    platform,
    advanceMs: (ms: number) => {
      nowMs += ms;
    },
  };
}

test('room leaveRoom: preserves driver vehicle when not a passenger, disembarks when actually a passenger', () => {
  const passengerEvents: Array<{ driverId: string | null }> = [];
  const { platform } = createFakePlatform();
  const room = new P2PRoomClient(
    {
      onPassengerSync: (info) => passengerEvents.push({ driverId: info.driverId }),
    },
    null,
    platform,
  );

  // 未处于乘客状态时离开/重置房间，不应触发离座回调（避免清除玩家正在驾驶的载具）
  room.leaveRoom(false);
  assert.equal(passengerEvents.length, 0);

  // 实际作为乘客时离房，应正常通知离座
  (room as any).localPassengerOf = 'driver-1';
  room.leaveRoom(false);
  assert.equal(passengerEvents.length, 1);
  assert.equal(passengerEvents[0].driverId, null);
});

test('room host clock: match ends at the same wall-clock time across 10/30/60 FPS', () => {
  for (const fps of [10, 30, 60]) {
    const fake = createFakePlatform(10000);
    let matchEnded = false;
    const room = new P2PRoomClient(
      {
        onMatchEnd: () => {
          matchEnded = true;
        },
      },
      null,
      fake.platform,
    );

    const r = room as any;
    r.status = 'connected';
    r.isHost = true;
    r.localPlayerId = 'host-1';
    r.config = { mode: 'ffa', teamSize: 2, matchDurationSec: 10, fillBots: false };
    r.hostEntities.set('host-1', {
      id: 'host-1',
      name: '房主',
      isHost: true,
      isBot: false,
      team: 'none',
      x: 0,
      y: 2,
      z: 0,
      yaw: 0,
      vehicle: 'foot',
      passengerOf: null,
      seatIndex: -1,
      vehicleHp: 0,
      vehicleMaxHp: 0,
      skinId: 'summer_lotus',
      weaponId: 'spring_blaster',
      hp: 100,
      maxHp: 100,
      alive: true,
      kills: 0,
      deaths: 0,
      respawnTimer: 0,
      respawnAt: 0,
      lastFireAt: 0,
      botHomeX: 0,
      botHomeZ: 0,
      botPhase: 0,
      botFireCd: 0,
    });
    room.startMatch();

    const frameMs = 1000 / fps;
    const clampedDt = Math.min(0.05, 1 / fps);
    const state = { x: 0, y: 2, z: 0, yaw: 0, vehicle: 'foot' as const, skinId: 'summer_lotus' as const, weaponId: 'spring_blaster' as const };

    // 9.5 秒内不应提前结束
    const steps95 = Math.floor(9500 / frameMs);
    for (let i = 0; i < steps95; i++) {
      fake.advanceMs(frameMs);
      room.update(clampedDt, state);
    }
    assert.equal(matchEnded, false, `match should not end early at ${fps} FPS`);

    // 再推进 1 秒（超过 10 秒墙钟），无论 10/30/60 FPS 都必须结束
    const steps10 = Math.ceil(1000 / frameMs);
    for (let i = 0; i < steps10; i++) {
      fake.advanceMs(frameMs);
      room.update(clampedDt, state);
    }
    assert.equal(matchEnded, true, `match should end on time at ${fps} FPS`);
  }
});

test('room host mortar flight: hits moving target that enters impact zone during projectile flight', () => {
  const fake = createFakePlatform(20000);
  const hits: number[] = [];
  const room = new P2PRoomClient(
    {
      onLocalHit: (dmg) => hits.push(dmg),
    },
    null,
    fake.platform,
  );

  const r = room as any;
  r.status = 'connected';
  r.isHost = true;
  r.phase = 'playing';
  r.localPlayerId = 'host-1';
  r.config = { mode: 'ffa', teamSize: 2, matchDurationSec: 180, fillBots: false };
  r.matchEndAt = fake.platform.now() + 180000;
  r.hostEntities.set('host-1', {
    id: 'host-1',
    name: '房主',
    isHost: true,
    isBot: false,
    team: 'none',
    x: 0,
    y: 2,
    z: 0,
    yaw: 0,
    vehicle: 'foot',
    passengerOf: null,
    seatIndex: -1,
    vehicleHp: 0,
    vehicleMaxHp: 0,
    skinId: 'summer_lotus',
    weaponId: 'lotus_mortar',
    hp: 100,
    maxHp: 100,
    alive: true,
    kills: 0,
    deaths: 0,
    respawnTimer: 0,
    respawnAt: 0,
    lastFireAt: 0,
    botHomeX: 0,
    botHomeZ: 0,
    botPhase: 0,
    botFireCd: 0,
  });
  // 目标开火时在 x = -12（远离落点 x = 0, z = 40），随后横移进入落点
  const movingTarget = {
    id: 'guest-1',
    name: '横移目标',
    isHost: false,
    isBot: false,
    team: 'none' as const,
    x: -12,
    y: 2,
    z: 40,
    yaw: 0,
    vehicle: 'foot' as const,
    passengerOf: null,
    seatIndex: -1,
    vehicleHp: 0,
    vehicleMaxHp: 0,
    skinId: 'summer_lotus' as const,
    weaponId: 'spring_blaster' as const,
    hp: 100,
    maxHp: 100,
    alive: true,
    kills: 0,
    deaths: 0,
    respawnTimer: 0,
    respawnAt: 0,
    lastFireAt: 0,
    botHomeX: 0,
    botHomeZ: 40,
    botPhase: 0,
    botFireCd: 0,
  };
  r.hostEntities.set('guest-1', movingTarget);

  // 向 (0, 2, 40) 提前量位置发射荷花水炮
  const mortar = WEAPON_MAP.lotus_mortar;
  const dist = 38.6;
  const tFlight = dist / mortar.projectileSpeed;
  const compY = 2 + 0.5 * mortar.gravity * tFlight * tFlight;
  const pitch = Math.asin((compY - 3.45) / Math.hypot(dist, compY - 3.45));
  r.processAuthoritativeFire('host-1', 0, 2, 0, 0, 'lotus_mortar', pitch);

  // 开火瞬间尚未撞击，不应提前扣血
  assert.equal(hits.length, 0);
  assert.equal(movingTarget.hp, 100);

  // 逐帧推进 1 秒，期间目标匀速横移到 (0, 2, 40)
  const dt = 1 / 60;
  const state = { x: 0, y: 2, z: 0, yaw: 0, vehicle: 'foot' as const, skinId: 'summer_lotus' as const, weaponId: 'lotus_mortar' as const };
  for (let i = 0; i < 65; i++) {
    movingTarget.x = Math.min(0, movingTarget.x + 16 * dt);
    fake.advanceMs(dt * 1000);
    room.update(dt, state);
  }

  assert.ok(hits.length > 0, 'moving target entering mortar landing zone should be hit on arrival');
  assert.ok(movingTarget.hp < 100, 'moving target HP should decrease upon impact');
});

test('room network options: default ICE includes TURN fallback and custom iceServers override defaults', () => {
  const { platform } = createFakePlatform();
  const defaultRoom = new P2PRoomClient({}, null, platform);
  const defaultOpts = (defaultRoom as any).buildPeerOptions();
  const defaultServers = defaultOpts.config?.iceServers ?? [];
  assert.ok(
    defaultServers.some((s: { urls?: string | string[] }) => String(s.urls).startsWith('turn:') || String(s.urls).startsWith('turns:')),
    'default ICE servers should include at least one TURN relay for mobile NAT traversal',
  );

  const customIce = [{ urls: 'turn:custom.example.com:3478', username: 'u', credential: 'p' }];
  const customRoom = new P2PRoomClient({}, null, platform, { iceServers: customIce });
  const customOpts = (customRoom as any).buildPeerOptions();
  assert.deepEqual(customOpts.config?.iceServers, customIce);
});

test('room host join: duplicate join message from same guest is idempotent and resends welcome', () => {
  const { platform } = createFakePlatform();
  const notices: string[] = [];
  const room = new P2PRoomClient(
    {
      onNotice: (title) => notices.push(title),
    },
    null,
    platform,
  );

  const r = room as any;
  r.status = 'connected';
  r.isHost = true;
  r.roomCode = 'DMH123';
  r.localPlayerId = 'host-1';
  const sent: any[] = [];
  const fakeConn = {
    peer: 'guest-dup',
    open: true,
    send: (msg: any) => sent.push(msg),
    close: () => {},
  };

  r.handleClientMessage(fakeConn, { type: 'join', name: '小游侠', skinId: 'summer_lotus', weaponId: 'spring_blaster' });
  r.handleClientMessage(fakeConn, { type: 'join', name: '小游侠', skinId: 'summer_lotus', weaponId: 'spring_blaster' });

  assert.equal(notices.filter((n) => n === '好友加入房间').length, 1);
  assert.equal(sent.filter((m) => m.type === 'welcome').length, 2);
});

test('remote motion interpolation: Hermite interpolation, bounded dead reckoning, and teleport snap', () => {
  const samples = [
    { t: 1000, x: 0, y: 2, z: 0, yaw: 0, vx: 10, vy: 0, vz: 0 },
    { t: 1100, x: 1, y: 2, z: 0, yaw: 0.4, vx: 10, vy: 0, vz: 0 },
  ];

  // 1) 区间内 50% 时刻应精确插值到中点 (0.5, 2, 0)，yaw = 0.2
  const mid = sampleMotionBuffer(samples, 1050);
  assert.ok(mid !== null);
  assert.ok(Math.abs(mid.x - 0.5) < 1e-4);
  assert.ok(Math.abs(mid.yaw - 0.2) < 1e-4);
  assert.equal(mid.teleported, false);

  // 2) 超出最新样本 100ms 应利用速度平滑外推，且超出上限 180ms 后停止继续发散
  const extra100 = sampleMotionBuffer(samples, 1200, 180);
  const extra500 = sampleMotionBuffer(samples, 1600, 180);
  assert.ok(extra100 !== null && extra500 !== null);
  assert.ok(extra100.x > 1.5 && extra100.x < 2.1);
  assert.ok(extra500.x > extra100.x && extra500.x < 2.6);

  // 3) >30m 传送应直接瞬移而非拉丝插值
  const teleportSamples = [
    { t: 1000, x: 0, y: 2, z: 0, yaw: 0, vx: 0, vy: 0, vz: 0 },
    { t: 1100, x: 80, y: 2, z: 0, yaw: 1.5, vx: 0, vy: 0, vz: 0 },
  ];
  const tp = sampleMotionBuffer(teleportSamples, 1050);
  assert.ok(tp !== null);
  assert.equal(tp.teleported, true);
  assert.equal(tp.x, 80);
});

test('divination: 64 hexagrams coverage and three classic algorithms', () => {
  // 1) 完整 64 卦覆盖 8x8 所有上下卦组合，无缺失无重复
  assert.equal(HEXAGRAMS_64.length, 64);
  const pairSet = new Set<string>();
  const numSet = new Set<number>();
  for (let u = 1; u <= 8; u++) {
    for (let l = 1; l <= 8; l++) {
      const h = getHexagramByTrigrams(u, l);
      assert.equal(h.upper, u);
      assert.equal(h.lower, l);
      pairSet.add(`${u}-${l}`);
      numSet.add(h.number);
    }
  }
  assert.equal(pairSet.size, 64);
  assert.equal(numSet.size, 64);

  // 2) 铜钱六爻：初爻老阳(9)动变阴，其余少阳(7)静 -> 本卦乾为天，变卦天风姤
  const liuyao = castLiuYao('career', [
    { coins: [1, 1, 1], sum: 9, isYang: true, isMoving: true, label: '老阳' },
    { coins: [1, 0, 0], sum: 7, isYang: true, isMoving: false, label: '少阳' },
    { coins: [1, 0, 0], sum: 7, isYang: true, isMoving: false, label: '少阳' },
    { coins: [1, 0, 0], sum: 7, isYang: true, isMoving: false, label: '少阳' },
    { coins: [1, 0, 0], sum: 7, isYang: true, isMoving: false, label: '少阳' },
    { coins: [1, 0, 0], sum: 7, isYang: true, isMoving: false, label: '少阳' },
  ]);
  assert.equal(liuyao.primaryName, '乾为天');
  assert.equal(liuyao.changedName, '天风姤');
  assert.deepEqual(liuyao.movingLines, [1]);

  // 3) 梅花易数：输出本卦、互卦、变卦与五行体用判定
  const meihua = castMeiHua('study', 6, 3, new Date('2026-06-01T10:00:00'));
  assert.equal(meihua.primaryName, '水火既济');
  assert.ok(meihua.mutualName && meihua.mutualName.length > 0);
  assert.ok(meihua.changedName && meihua.changedName.length > 0);
  assert.equal(evaluateTiYong('火', '木').relation, '用生体');
  assert.equal(evaluateTiYong('火', '水').relation, '用克体');

  // 4) 小六壬：1(大安) -> +2-1=2(留连) -> +3-1=4(赤口)
  const xlr = castXiaoLiuRen('travel', 1, 2, 3);
  assert.deepEqual(xlr.palacePath, ['大安', '留连', '赤口']);
  assert.equal(xlr.title, '落宫 · 赤口');

  // 5) 自由提问自动归类、心念测字取数与解卦后追问交流
  assert.equal(detectTopicFromQuestion('今年跳槽涨薪机会大吗？'), 'career');
  assert.equal(detectTopicFromQuestion('这次考研能顺利上岸吗'), 'study');
  assert.equal(detectTopicFromQuestion('和喜欢的人能和好吗'), 'love');
  const [n1, n2, n3] = textToDivinationNumbers('今年换工作好不好');
  assert.ok(n1 > 0 && n2 > 0 && n3 > 0);
  const reply = answerFollowUpQuestion(meihua, '什么时候会有转机？');
  assert.ok(reply.includes(meihua.luckyElement));
  const remedy = answerFollowUpQuestion(meihua, '怎么化解开运？');
  assert.ok(remedy.includes(meihua.luckyDirection));

  // 6) 随心测字：精选字象意 + 通用汉字回退
  const czKnown = castCeZi('明', 'career', new Date('2026-06-01T10:00:00'));
  assert.equal(czKnown.ceziInfo?.char, '明');
  assert.equal(czKnown.ceziInfo?.element, '火');
  assert.equal(czKnown.fortune, '上上签');
  const czAny = castCeZi('渊', 'overall', new Date('2026-06-01T10:00:00'));
  assert.equal(czAny.ceziInfo?.char, '渊');
  assert.ok(czAny.analysis.includes('渊'));

  // 7) 四柱八字：验证 2000-01-01 戊午日、己卯年(立春前)、丙子月、戊午时(五鼠遁：戊癸壬子起 -> 午为戊午)
  const bz = castBaZi(
    { year: 2000, month: 1, day: 1, shichenIndex: 7, gender: 'male' },
    new Date('2026-06-01T12:00:00'),
  );
  assert.equal(bz.baziInfo?.yearPillar, '己卯');
  assert.equal(bz.baziInfo?.monthPillar, '丙子');
  assert.equal(bz.baziInfo?.dayPillar, '戊午');
  assert.equal(bz.baziInfo?.hourPillar, '戊午');
  assert.equal(bz.baziInfo?.flowYearPillar, '丙午');
  const sumEl = Object.values(bz.baziInfo!.elementCounts).reduce((a, b) => a + b, 0);
  assert.equal(sumEl, 8);
});

test('1:1 map calibration: landmark dry-land spawns, 14 islands, Chaoran plaque sightlines & uniform minimap', () => {
  // 1) 1:1 等比小地图映射：无论画布比例如何，东西 100m 与南北 100m 像素长度严格相等（零水平拉伸挤压）
  for (const [cw, ch] of [[254, 112], [220, 118], [760, 335]]) {
    const tf = getMinimapTransform(cw, ch);
    const dx100 = tf.toX(100) - tf.toX(0);
    const dz100 = tf.toY(100) - tf.toY(0);
    assert.ok(Math.abs(dx100 - dz100) < 1e-9, `aspect mismatch on ${cw}x${ch}`);
    assert.ok(Math.abs(tf.toWorldX(tf.toX(503)) - 503) < 1e-6);
    assert.ok(Math.abs(tf.toWorldZ(tf.toY(-70)) - -70) < 1e-6);
  }

  // 2) 全部可传送地标出生点均位于非水域陆地上，全部游船码头泊船点均位于真实水体内
  for (const lm of LANDMARKS) {
    const sx = lm.spawnX ?? lm.x;
    const sz = lm.spawnZ ?? lm.z;
    const t = sampleTerrain(sx, sz);
    assert.equal(t.isWater, false, `Landmark ${lm.id} (${lm.name}) spawn (${sx},${sz}) fell in water`);
  }
  for (const dk of DOCKS as Array<{ id: string; boatX: number; boatZ: number }>) {
    assert.equal(sampleTerrain(dk.boatX, dk.boatZ).isWater, true, `Dock ${dk.id} boat spawn not in water`);
  }

  // 3) 历下亭全岛高程一致性（北侧名士轩、西侧蔚蓝轩、西南御碑亭、东南寿星柳与西渡口无断层悬空）与 14 座湖心岛完整性
  assert.equal(ISLAND_POLYS.length, 14);
  assert.equal(sampleTerrain(0, 0).height, 3);
  assert.equal(sampleTerrain(0, -28).height, 3);    // 北侧名士轩地基（纠偏后）
  assert.equal(sampleTerrain(-26, -14).height, 3);  // 西侧蔚蓝轩地基（纠偏后）
  assert.equal(sampleTerrain(-12, 14).height, 3);   // 西南乾隆御碑亭地基
  assert.equal(sampleTerrain(18, 15).height, 3);    // 东南古树寿星柳地基
  assert.equal(sampleTerrain(-26, 10).height, 3);   // 历下亭西侧步道

  // 4) 构建真实 3D 地标场景，验证超然楼电梯落点零卡墙、全部 6 面铜匾与抱柱名联零遮挡/零穿模
  const prevDoc = (globalThis as any).document;
  (globalThis as any).document = {
    createElement(tag: string) {
      if (tag === 'canvas') {
        const noop = () => {};
        return {
          width: 256,
          height: 256,
          getContext: () => ({
            scale: noop,
            createLinearGradient: () => ({ addColorStop: noop }),
            fillRect: noop,
            strokeRect: noop,
            beginPath: noop,
            moveTo: noop,
            lineTo: noop,
            arc: noop,
            fill: noop,
            stroke: noop,
            save: noop,
            restore: noop,
            translate: noop,
            fillText: noop,
            strokeText: noop,
          }),
        };
      }
      return {};
    },
  };

  try {
    const scene = new THREE.Scene();
    const mat = new THREE.MeshBasicMaterial();
    const collider = new WorldCollider();
    const snowMeshes: THREE.Object3D[] = [];
    buildAllLandmarks(scene, mat, collider, snowMeshes);
    buildFullLakeBuildings(scene, mat, collider, snowMeshes);

    // 超然楼电梯上下落点净空无碰撞且脚下有坚实楼板
    assert.equal(collider.collidesBox(510.0, 43.02, -69.5, 0.42, 1.45), false, 'Chaoran top gallery collides');
    assert.equal(collider.hasGroundSupport(510.0, 43.02, -69.5, 0.42), true, 'Chaoran top gallery lacks floor');
    assert.equal(collider.collidesBox(518.5, 11.02, -69.5, 0.42, 1.45), false, 'Chaoran 1F porch collides');
    assert.equal(collider.hasGroundSupport(518.5, 11.02, -69.5, 0.42), true, 'Chaoran 1F porch lacks floor');

    // 验证超然楼东广场打卡点 (558, 4.7, -69.5) 与西湖岸打卡点 (448, 4.7, -69.5) 仰视东/西三层主铜匾与抱柱联 100% 无屋檐/柱体遮挡！
    const eastTargets = [
      [503 + 10.6, 3 + 44.55, -69.5, '东面顶层「超然楼」主匾'],
      [503 + 11.6, 3 + 25.15, -69.5, '东面中层「超然致远」铜匾'],
      [503 + 17.6, 3 + 12.68, -69.5, '东面底层抱厦「超然楼」大匾'],
      [503 + 17.35, 3 + 11.2, -72.5, '东面北柱上联「寄兴超然物外」首字'],
      [503 + 17.35, 3 + 11.2, -66.5, '东面南柱下联「承天德化心中」首字'],
    ] as const;
    for (const [tx, ty, tz, label] of eastTargets) {
      assert.equal(collider.isSolid(tx, ty, tz), false, `${label} buried in solid voxel`);
      const blocked = collider.raycastSolid(558, 4.7, -69.5, tx, ty, tz, 0.25);
      assert.equal(blocked, null, `Sightline from East Plaza to ${label} blocked at (${blocked?.x.toFixed(1)}, ${blocked?.y.toFixed(1)}, ${blocked?.z.toFixed(1)})`);
    }

    const westTargets = [
      [503 - 9.6, 3 + 44.55, -69.5, '西面顶层「超然楼」主匾'],
      [503 - 10.6, 3 + 25.15, -69.5, '西面中层「湖光山色」铜匾'],
      [503 - 16.6, 3 + 12.68, -69.5, '西面底层抱厦「超然楼」大匾'],
      [503 - 16.35, 3 + 11.2, -66.5, '西面南柱上联「四面荷花三面柳」首字'],
      [503 - 16.35, 3 + 11.2, -72.5, '西面北柱下联「一城山色半城湖」首字'],
    ] as const;
    for (const [tx, ty, tz, label] of westTargets) {
      assert.equal(collider.isSolid(tx, ty, tz), false, `${label} buried in solid voxel`);
      const blocked = collider.raycastSolid(448, 4.7, -69.5, tx, ty, tz, 0.25);
      assert.equal(blocked, null, `Sightline from West Shore to ${label} blocked at (${blocked?.x.toFixed(1)}, ${blocked?.y.toFixed(1)}, ${blocked?.z.toFixed(1)})`);
    }
  } finally {
    (globalThis as any).document = prevDoc;
  }
});

test('full-scene spatial calibration: rotated Vox math, Ring Road clearance, water bridges, 200+ plaques', () => {
  // 1) WorldCollider 旋转体素逆变换必须与 Three.js Object3D.rotation.y 严格一致（杜绝 ±2*rotY 镜像错位）
  for (const rotY of [0.58, -0.42, Math.PI / 2, -Math.PI / 2]) {
    const col = new WorldCollider();
    const v = new Vox();
    v.set(5, 3, 12, 0xffffff);
    col.registerVox(v, 100, 2, 200, rotY);

    const grp = new THREE.Group();
    grp.position.set(100, 2, 200);
    grp.rotation.y = rotY;
    grp.updateMatrixWorld(true);
    const hitWorld = new THREE.Vector3(5.5, 3.5, 12.5).applyMatrix4(grp.matrixWorld);
    const mirroredMiss = new THREE.Vector3(5.5, 3.5, -12.5).applyMatrix4(grp.matrixWorld);
    assert.equal(col.isSolid(hitWorld.x, hitWorld.y, hitWorld.z), true, `Rotated voxel missing at rotY=${rotY}`);
    assert.equal(col.isSolid(mirroredMiss.x, mirroredMiss.y, mirroredMiss.z), false, `Mirrored ghost voxel at rotY=${rotY}`);
  }

  // 2) 全部可踩踏英雄荷叶与荷花宝座均位于真实水面，全部码头兼具陆岸通道与深水泊船位
  for (const spot of HERO_LOTUS_SPOTS as Array<{ x: number; z: number; name?: string }>) {
    assert.equal(sampleTerrain(spot.x, spot.z).isWater, true, `Hero lotus (${spot.x},${spot.z}) is on dry land`);
  }
  for (const dk of DOCKS as Array<{ id: string; x: number; z: number; boatX: number; boatZ: number }>) {
    let hasLand = false;
    for (let r = 0; r <= 7 && !hasLand; r++) {
      for (let a = 0; a < 16; a++) {
        if (!sampleTerrain(dk.x + Math.cos((a * Math.PI) / 8) * r, dk.z + Math.sin((a * Math.PI) / 8) * r).isWater) {
          hasLand = true;
          break;
        }
      }
    }
    assert.equal(hasLand, true, `Dock ${dk.id} lacks dry-land access`);
    assert.equal(sampleTerrain(dk.boatX, dk.boatZ).isWater, true, `Dock ${dk.id} boat spawn not in water`);
  }

  // 3) 全部园内桥梁均真实跨水且两端接岸（无旱地重影廊桥）
  for (const b of BRIDGES as Array<{ name?: string; x1: number; z1: number; x2: number; z2: number }>) {
    const len = Math.hypot(b.x2 - b.x1, b.z2 - b.z1);
    const steps = Math.max(6, Math.ceil(len));
    let waterSamples = 0;
    for (let i = 0; i <= steps; i++) {
      const x = b.x1 + ((b.x2 - b.x1) * i) / steps;
      const z = b.z1 + ((b.z2 - b.z1) * i) / steps;
      if (sampleTerrain(x, z).isWater) waterSamples++;
    }
    assert.ok(waterSamples >= 2, `Bridge ${b.name || 'unnamed'} (${b.x1},${b.z1}) has no water underneath`);
  }

  // 4) 挂载完整大明湖片区（含城墙景墙、名泉、西区北区古建、明湖秀、青云道长）全量几何核验
  const prevDoc = (globalThis as any).document;
  const noop = () => {};

  try {
    const renderedTexts: string[] = [];
    (globalThis as any).document = {
      createElement(tag: string) {
        if (tag === 'canvas') {
          return {
            width: 256,
            height: 256,
            getContext: () => ({
              scale: noop, clearRect: noop, roundRect: noop,
              createLinearGradient: () => ({ addColorStop: noop }),
              createRadialGradient: () => ({ addColorStop: noop }),
              fillRect: noop, strokeRect: noop, beginPath: noop, closePath: noop,
              moveTo: noop, lineTo: noop, quadraticCurveTo: noop, bezierCurveTo: noop,
              arc: noop, ellipse: noop, fill: noop, stroke: noop,
              save: noop, restore: noop, translate: noop, rotate: noop,
              fillText: (txt: string) => { renderedTexts.push(String(txt)); },
              strokeText: noop,
              measureText: () => ({ width: 40 }),
            }),
          };
        }
        return {};
      },
    };

    const scene = new THREE.Scene();
    const voxelMat = new THREE.MeshBasicMaterial();
    const collider = new WorldCollider();
    const snowMeshes: THREE.Object3D[] = [];
    for (const dk of DOCKS as Array<{ id: string; x: number; z: number; boatX: number; boatZ: number }>) {
      if (dk.id === 'huxi_dock') continue;
      const ew = Math.abs(dk.boatX - dk.x) > Math.abs(dk.boatZ - dk.z);
      const rx = ew ? 4 : 3;
      const rz = ew ? 3 : 4;
      collider.addBoxVolume(dk.x - rx - 0.2, -1.5, dk.z - rz - 0.2, dk.x + rx + 0.8, 2.0, dk.z + rz + 0.8);
    }
    const districts = new DistrictManager({ scene, voxelMat, collider, snowMeshes });
    districts.mountCore();
    new (MinghuShow as any)(scene, null, voxelMat, collider);
    new FortuneTellerNpc(scene, voxelMat, collider);
    scene.updateMatrixWorld(true);

    // 4A) 全部地标与大门出生点零碰撞卡墙、中心不落水、朝向正对主体
    for (const lm of LANDMARKS as Array<any>) {
      const sx = lm.spawnX ?? lm.x;
      const sz = lm.spawnZ ?? lm.z;
      const st = sampleTerrain(sx, sz);
      const bh = getBridgeHeight(sx, sz);
      const gy = bh !== null ? bh : st.height;
      assert.equal(collider.collidesBox(sx, gy + 0.05, sz, 0.42, 1.45), false, `Landmark ${lm.id} spawn collides`);
      assert.equal(sampleTerrain(lm.x, lm.z).isWater, false, `Landmark ${lm.id} center in water`);
    }

    // 4B) 环湖观光车道全程 0 无桥跨水、0 碰撞实体阻挡
    for (let i = 0; i < RING_ROAD.length; i++) {
      const a = RING_ROAD[i];
      const b = RING_ROAD[(i + 1) % RING_ROAD.length];
      const segLen = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const steps = Math.max(1, Math.ceil(segLen / 2));
      for (let s = 0; s < steps; s++) {
        const x = a[0] + ((b[0] - a[0]) * s) / steps;
        const z = a[1] + ((b[1] - a[1]) * s) / steps;
        const t = sampleTerrain(x, z);
        const bh = getBridgeHeight(x, z);
        assert.equal(t.isWater && bh === null, false, `RING_ROAD seg ${i} crosses water without bridge at (${x.toFixed(1)},${z.toFixed(1)})`);
        const y = bh !== null ? bh : Math.max(2, t.height);
        assert.equal(collider.collidesBox(x, y + 0.6, z, 0.8, 1.8), false, `RING_ROAD seg ${i} blocked at (${x.toFixed(1)},${y.toFixed(1)},${z.toFixed(1)})`);
      }
    }

    // 4C) 全园 200+ 块牌匾、对联与石碑正表面 100% 零埋墙
    let signboardTotal = 0;
    const wp = new THREE.Vector3();
    const wq = new THREE.Quaternion();
    scene.traverse((obj: any) => {
      if (obj.isMesh && obj.geometry?.type === 'BoxGeometry' && Array.isArray(obj.material)) {
        signboardTotal++;
        obj.getWorldPosition(wp);
        obj.getWorldQuaternion(wq);
        const fn = new THREE.Vector3(0, 0, 1).applyQuaternion(wq);
        const fp = wp.clone().addScaledVector(fn, 0.18);
        assert.equal(collider.isSolid(wp.x, wp.y, wp.z), false, `Signboard center buried at (${wp.x.toFixed(1)},${wp.y.toFixed(1)},${wp.z.toFixed(1)})`);
        assert.equal(collider.isSolid(fp.x, fp.y, fp.z), false, `Signboard front occluded at (${fp.x.toFixed(1)},${fp.y.toFixed(1)},${fp.z.toFixed(1)})`);
      }
    });
    assert.ok(signboardTotal >= 195, `Expected >=195 signboards, got ${signboardTotal}`);

    // 4D) 全部可坐交互点（历下亭石凳、15 名亭、湖畔茶座）零卡模
    for (const [sid, seat] of (collider as any).seats.entries()) {
      assert.equal(collider.collidesBox(seat.x, seat.y + 0.55, seat.z, 0.3, 1.0), false, `Seat ${sid} collides with solid geometry`);
    }

    // 4E) 实景审查择善修订专项核验：
    //   - 陆地 edgeDist 真实离水米数生效（近湖草地 < 38m，远郊街区 > 80m，彻底根除常数 25 导致满城种柳）
    assert.ok(sampleTerrain(-210, 175).edgeDist < 38, 'Lakeside grass should have near-lake edgeDist < 38m');
    assert.ok(sampleTerrain(-880, 340).edgeDist > 80, 'Outer urban block should have real edgeDist > 80m');

    //   - 桥梁桥头碰撞标高与 2.0m 岸地面无缝平接（消除 0.7m 踏空），北池桥单孔中心无误生落底桥墩
    const beichi = (BRIDGES as Array<any>).find((b) => b.name === '北池桥');
    assert.ok(beichi);
    assert.ok(Math.abs(getBridgeHeight(beichi.x1, beichi.z1)! - 2.0) < 0.05, 'Bridgehead height must align with 2.0m shore');
    const bcMidX = (beichi.x1 + beichi.x2) * 0.5;
    const bcMidZ = (beichi.z1 + beichi.z2) * 0.5;
    assert.equal(collider.isSolid(bcMidX, 0.5, bcMidZ), false, 'Single-arch 北池桥 must not spawn mid-channel pier');

    //   - 历下亭正北中轴 (0, -16) 御碑亭迁离后畅通无阻，名士轩前设汉白玉踏步 (z=-23) 且南门敞开，西南御碑亭与南游廊屋檐留有净空 (z=16)
    assert.equal(collider.isSolid(0.5, 4.5, -16), false, 'Lixia north central axis should be unobstructed');
    assert.equal(collider.isSolid(0.5, 3.5, -22.5), true, 'Mingshixuan front marble step should exist at z=-23');
    assert.equal(collider.isSolid(0.5, 5.5, -26), false, 'Mingshixuan south doorway should be open');
    assert.equal(collider.isSolid(-12, 9.5, 16.2), false, 'Yubeiting roof and South Corridor roof must not overlap');

    //   - 明昌钟亭东檐 (x<=364) 与藕神祠西院墙 (x>=366) 留有退让净空，消除穿插闪烁
    assert.equal(collider.isSolid(365.2, 8.5, -335), false, 'Mingchang Bell eave and Oushenci west wall must have clearance');

    //   - 奎虚书藏 (-454, 2, 176) 呈真实「山」字形平面（东向中翼外墙 x=10 与南北双翼外墙 x=8 为实，双翼间凹院为空）
    assert.equal(collider.isSolid(-454 + 10.5, 5.5, 176 + 2.5), true, 'Kuixu central east wing solid');
    assert.equal(collider.isSolid(-454 + 8.5, 5.5, 176 - 15.5), true, 'Kuixu north east wing solid');
    assert.equal(collider.isSolid(-454 + 8.5, 5.5, 176 + 15.5), true, 'Kuixu south east wing solid');
    assert.equal(collider.isSolid(-454 + 8.5, 5.5, 176 - 7.5), false, 'Kuixu north courtyard recess open');
    assert.equal(collider.isSolid(-454 + 8.5, 5.5, 176 + 8.5), false, 'Kuixu south courtyard recess open');

    //   - 关键修订牌匾与名胜题刻均已真实渲染挂载（竖排石碑逐字 fillText，合并无分隔符复核）
    const joinedText = renderedTexts.join('');
    for (const expectedText of [
      '众泉汇流', '鹊华烟雨', '汇波晚照', '湖心亭', '得月亭',
      '寿星柳', '大眀湖', '济南战役国民党守军临时指挥部旧址', '乾隆御碑', '湖山佳境',
    ]) {
      assert.ok(joinedText.includes(expectedText), `Expected plaque/stele text "${expectedText}" to be rendered`);
    }
  } finally {
    (globalThis as any).document = prevDoc;
  }
});

test('Vox 14-bit K() large coordinates & reversed Vox.box() normalization', () => {
  const v = new Vox();
  const coords = [-1500, -900, -512, 0, 512, 900, 1500];
  for (const x of coords) {
    v.set(x, 4, -x, 0x336699);
  }
  let matched = 0;
  v.each((x: number, y: number, z: number) => {
    if (y === 4 && x === -z) matched++;
  });
  assert.equal(matched, coords.length, '14-bit voxel key should round-trip ±1500 coordinates without wrap-around');

  // 反向 box 参数（x0 > x1 等）应自动归一化，不漏写体素
  const rev = new Vox();
  rev.box(4, 3, 2, 2, 1, 0, 0xabcdef);
  let count = 0;
  rev.each(() => { count++; });
  assert.equal(count, 27, 'Reversed Vox.box(4,3,2 -> 2,1,0) should write 3x3x3 = 27 voxels');
});

test('WorldCollider: wide vehicle center-pillar probe, static-only boat check, and wall-blocked mortar splash', () => {
  const collider = new WorldCollider();
  collider.beginScope('pillar_wall');
  // 一根 1m 细柱（x: 0..1, y: 0..8, z: 0..1）
  collider.addBoxVolume(0, 0, 0, 1, 8, 1);
  // 岸边树干 prop（x=10, y=0..6, z=0）
  collider.addPropColumn(10, 0, 6, 0);
  collider.endScope();

  // 宽体跑车/直升机 (r=1.35) 居中压过细柱时，中心探针必须命中碰撞
  assert.equal(collider.collidesBox(0.5, 2.0, 0.5, 1.35, 2.2), true, 'Wide vehicle collidesBox must detect thin center pillar');

  // 静态结构判定应命中建筑/桥墩，但忽略树干 prop
  assert.equal(collider.isSolidInStaticStructures(0.5, 2.5, 0.5), true);
  assert.equal(collider.isSolidInStaticStructures(10.5, 2.5, 0.5), false);

  // 荷花水炮隔墙溅射测试：一堵 10m 宽实心高墙在 z=20 处隔开落点与墙后目标
  const wallCollider = new WorldCollider();
  wallCollider.beginScope('splash_wall');
  wallCollider.addBoxVolume(-10, 0, 19.5, 10, 12, 20.5);
  wallCollider.endScope();
  const mortar = WEAPON_MAP.lotus_mortar;
  const targets: BallisticTarget[] = [
    { id: 'front_target', x: 2.5, y: 2.2, z: 17.5, hitRadius: 1.5, splashX: 2.5, splashY: 2.2, splashZ: 17.5 },
    { id: 'behind_wall', x: 0, y: 2.2, z: 22.0, hitRadius: 1.5, splashX: 0, splashY: 2.2, splashZ: 22.0 },
  ];
  const trace = traceAuthoritativeBallistic({
    originX: 0,
    originY: 3.0,
    originZ: 0,
    dirX: 0,
    dirY: 0.1,
    dirZ: 1,
    weapon: mortar,
    targets,
    collider: wallCollider,
    getGroundHeight: () => 2.0,
  });
  assert.equal(trace.hitType, 'wall');
  const splashedIds = trace.splashHits.map((h) => h.targetId);
  assert.ok(splashedIds.includes('front_target'), 'Target on same side of wall should take splash damage');
  assert.equal(splashedIds.includes('behind_wall'), false, 'Target behind solid wall must be shielded from splash');
});

test('1:1 scene geometry audit: 0 building overlaps, 7 bridges, 25 landmarks, cruise clearance, Beijige steps, 2-slot signboards', () => {
  // 1) 25 处地标 & 七桥风月完整名录
  assert.equal(LANDMARKS.length, 25);
  for (const name of ['鹊华桥', '百花桥', '芙蓉桥', '水西桥', '湖西桥', '北池桥', '秋柳桥']) {
    assert.ok((BRIDGES as Array<{ name: string }>).some((b) => b.name === name), `Missing 七桥风月 bridge: ${name}`);
  }

  // 2) 主湖 & 小东湖画舫航线全程岸距 >= 11m，且贴靠目标码头 <= 22m
  for (const [label, path, dockIds] of [
    ['MAIN', CRUISE_MAIN_PATH as number[][], ['south_dock', 'sijia_dock', 'lixia_dock']],
    ['EAST', CRUISE_EAST_PATH as number[][], ['chaoran_dock', 'east_dock']],
  ] as const) {
    for (let i = 0; i < path.length; i++) {
      const p0 = path[i];
      const p1 = path[(i + 1) % path.length];
      for (let s = 0; s < 8; s++) {
        const t = s / 8;
        const x = p0[0] + (p1[0] - p0[0]) * t;
        const z = p0[1] + (p1[1] - p0[1]) * t;
        assert.ok(getWaterSignedDist(x, z) >= 11.0, `Cruise ${label} too close to shore at (${x.toFixed(1)},${z.toFixed(1)})`);
      }
    }
    for (const did of dockIds) {
      const dk = (DOCKS as Array<{ id: string; x: number; z: number }>).find((d) => d.id === did)!;
      let minDist = Infinity;
      for (const [x, z] of path) minDist = Math.min(minDist, Math.hypot(x - dk.x, z - dk.z));
      assert.ok(minDist <= 22.0, `Cruise ${label} misses dock ${did} (minDist=${minDist.toFixed(1)}m)`);
    }
  }

  // 3) 挂载全场景：零建筑重叠（wy >= 2）、北极阁 36 级石阶碰撞连续、牌匾双材质组优化
  const prevDoc = (globalThis as any).document;
  const noop = () => {};
  (globalThis as any).document = {
    createElement(tag: string) {
      if (tag === 'canvas') {
        return {
          width: 256,
          height: 256,
          getContext: () => ({
            scale: noop, clearRect: noop, roundRect: noop,
            createLinearGradient: () => ({ addColorStop: noop }),
            createRadialGradient: () => ({ addColorStop: noop }),
            fillRect: noop, strokeRect: noop, beginPath: noop, closePath: noop,
            moveTo: noop, lineTo: noop, quadraticCurveTo: noop, bezierCurveTo: noop,
            arc: noop, ellipse: noop, fill: noop, stroke: noop,
            save: noop, restore: noop, translate: noop, rotate: noop,
            fillText: noop, strokeText: noop,
            measureText: () => ({ width: 40 }),
          }),
        };
      }
      return {};
    },
  };

  try {
    const scene = new THREE.Scene();
    const voxelMat = new THREE.MeshBasicMaterial();
    const collider = new WorldCollider();
    const snowMeshes: THREE.Object3D[] = [];
    const registered: Array<{
      ox: number; oy: number; oz: number; count: number;
      minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number;
      cells: Set<string>;
    }> = [];
    const origRegister = (collider as any).registerVox.bind(collider);
    (collider as any).registerVox = (vox: any, ox: number, oy: number, oz: number, rotY = 0) => {
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
      let count = 0;
      const cells = new Set<string>();
      const c = Math.cos(rotY), s = Math.sin(rotY);
      vox.each((vx: number, vy: number, vz: number) => {
        const lx = vx + 0.5, ly = vy + 0.5, lz = vz + 0.5;
        const wx = Math.floor(ox + lx * c + lz * s);
        const wy = Math.floor(oy + ly);
        const wz = Math.floor(oz - lx * s + lz * c);
        if (wx < minX) minX = wx; if (wx > maxX) maxX = wx;
        if (wy < minY) minY = wy; if (wy > maxY) maxY = wy;
        if (wz < minZ) minZ = wz; if (wz > maxZ) maxZ = wz;
        count++;
        if (wy >= 2) cells.add(`${wx},${wy},${wz}`);
      });
      registered.push({ ox, oy, oz, count, minX, maxX, minY, maxY, minZ, maxZ, cells });
      return origRegister(vox, ox, oy, oz, rotY);
    };

    const districts = new DistrictManager({ scene, voxelMat, collider, snowMeshes });
    districts.mountCore();
    new (MinghuShow as any)(scene, null, voxelMat, collider);

    // 成对体素重叠核验（wy >= 2）
    let overlapPairs = 0;
    for (let i = 0; i < registered.length; i++) {
      const a = registered[i];
      if (a.count < 15) continue;
      for (let j = i + 1; j < registered.length; j++) {
        const b = registered[j];
        if (b.count < 15) continue;
        if (a.maxX < b.minX || b.maxX < a.minX || a.maxY < b.minY || b.maxY < a.minY || a.maxZ < b.minZ || b.maxZ < a.minZ) continue;
        const small = a.cells.size < b.cells.size ? a.cells : b.cells;
        const big = a.cells.size < b.cells.size ? b.cells : a.cells;
        for (const k of small) {
          if (big.has(k)) { overlapPairs++; break; }
        }
      }
    }
    assert.equal(overlapPairs, 0, `Expected 0 overlapping building pairs, found ${overlapPairs}`);

    // 北极阁 36 级石阶碰撞连续性
    for (let z = -340; z <= -331; z += 1.0) {
      assert.ok(collider.findGroundBelow(161.5, z, 11) >= 2.0, `Beijige staircase missing support at z=${z}`);
    }

    // 牌匾材质槽位 <= 2（DrawCall 降 67%）
    scene.traverse((obj: any) => {
      if (obj.isMesh && obj.geometry?.type === 'BoxGeometry' && Array.isArray(obj.material)) {
        assert.ok(obj.material.length <= 2, `Signboard should use <=2 material groups, got ${obj.material.length}`);
      }
    });

    // 生态植被与 18 株古树 + 43 株岛屿垂柳系统核验
    const veg = new VegetationSystem(scene, collider);
    const stats = veg.getStats();
    assert.equal(stats.ancientTrees, ANCIENT_TREES.length, 'All 18 ANCIENT_TREES must be placed');
    assert.equal(stats.islandWillows, 43, 'All 43 island willows (6 Lixia + 37 other islands) must be placed');
    assert.ok(stats.totalTrees >= 1200, `Expected >=1200 ecological trees, got ${stats.totalTrees}`);
    assert.ok(stats.drawCalls <= 24, `Expected <=24 vegetation draw calls, got ${stats.drawCalls}`);

    for (const at of ANCIENT_TREES) {
      const st = sampleTerrain(at.x, at.z);
      assert.equal(st.isWater, false, `Ancient tree ${at.id} (${at.name}) fell in water`);
      assert.equal(collider.isSolidInStaticStructures(at.x, st.height + 2.5, at.z), false, `Ancient tree ${at.id} embedded in solid building`);
    }

    // 垂柳形态升级 + GPU 风摆性能校验（全量垂柳叶网格含 aSway 属性、无 NaN、单株低面数、零新增 DrawCall）
    const willowLeafMeshes: any[] = [];
    veg.group.traverse((obj: any) => {
      if (obj.isInstancedMesh && obj.userData?.species === 'willow') {
        willowLeafMeshes.push(obj);
      }
    });
    assert.ok(willowLeafMeshes.length >= 4, `Expected >=4 willow leaf instanced meshes (near + LOD), got ${willowLeafMeshes.length}`);
    for (const wm of willowLeafMeshes) {
      const geo = wm.geometry;
      const swayAttr = geo.getAttribute('aSway');
      const posAttr = geo.getAttribute('position');
      assert.ok(swayAttr && swayAttr.itemSize === 2, 'Every willow leaf geometry must provide vec2 aSway attribute');
      assert.equal(swayAttr.count, posAttr.count, 'aSway count must match vertex count');
      let maxFlex = 0;
      for (let i = 0; i < swayAttr.count; i++) {
        const fx = swayAttr.getX(i);
        const py = posAttr.getY(i);
        assert.ok(Number.isFinite(fx) && Number.isFinite(py), 'Willow geometry must have finite vertices and sway weights');
        if (fx > maxFlex) maxFlex = fx;
      }
      assert.ok(maxFlex >= 0.7, `Willow hanging frond tips should have strong flex >=0.7, got ${maxFlex}`);
      const tris = geo.index ? geo.index.count / 3 : posAttr.count / 3;
      assert.ok(tris <= 1800, `Willow leaf proto triangle count must stay lean <=1800 for performance, got ${tris}`);
      assert.ok(
        String(wm.material?.customProgramCacheKey?.() || '').includes('vegWillowSway'),
        'Willow leaf material must use dedicated GPU wind-sway shader',
      );
    }

    // 冬季垂柳零悬空雪校验：每个垂柳积雪顶点都必须紧贴实木枝干（距离 <= 0.65m）
    for (const b of (veg as any)._nearBuckets) {
      if (b.speciesTag !== 'willow') continue;
      const woodPos = b.woodMesh.geometry.getAttribute('position');
      const snowPos = b.snowMesh.geometry.getAttribute('position');
      assert.ok(snowPos && snowPos.count > 0, `Willow bucket ${b.protoKey} must retain winter branch snow`);
      let maxDistToWood = 0;
      for (let si = 0; si < snowPos.count; si++) {
        const sx = snowPos.getX(si), sy = snowPos.getY(si), sz = snowPos.getZ(si);
        let bestSq = Infinity;
        for (let wi = 0; wi < woodPos.count; wi++) {
          const dx = sx - woodPos.getX(wi);
          const dy = sy - woodPos.getY(wi);
          const dz = sz - woodPos.getZ(wi);
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 < bestSq) bestSq = d2;
        }
        const d = Math.sqrt(bestSq);
        if (d > maxDistToWood) maxDistToWood = d;
      }
      assert.ok(
        maxDistToWood <= 0.65,
        `Winter snow on willow ${b.protoKey} must sit directly on wood branches (maxDist=${maxDistToWood.toFixed(2)}m)`,
      );
    }

    // 全园树木单向可站立树冠踏板校验：树下步行/起跳不顶头，跳上树冠后可稳稳站立！
    assert.ok(
      (collider as any).canopyPads.length >= 3000,
      `Expected >=3000 registered canopy pads across full park trees, got ${(collider as any).canopyPads.length}`,
    );
    const samplePad = (collider as any).canopyPads[0];
    assert.equal(
      (collider as any).getCanopyPadAt(samplePad.x, samplePad.z, samplePad.topY - 3.0),
      null,
      'Walking below a tree canopy must not hit an overhead canopy pad',
    );
    const landedPad = (collider as any).getCanopyPadAt(samplePad.x, samplePad.z, samplePad.topY + 0.05);
    assert.ok(
      landedPad && Math.abs(landedPad.topY - samplePad.topY) < 0.01,
      'Player descending onto a tree canopy pad must receive exact topY standing support',
    );

    // 四季切换与清理无异常
    for (const s of ['spring', 'summer', 'autumn', 'winter']) {
      veg.setSeason(s);
    }
    veg.dispose();
  } finally {
    (globalThis as any).document = prevDoc;
  }
});

test('divination & quiz fixes: moving-line topicAdvice consistency, BaZi date clamp/Lichun/strong-self scoring, quiz exclusion', () => {
  // 1) 铜钱六爻 >=3 动爻按变卦定吉凶时，topicAdvice 必须与变卦吉凶一致（乾为天上上签 -> 天地否下签转运）
  const lyPromoted = castLiuYao('career', [
    { coins: [1, 1, 1], sum: 9, isYang: true, isMoving: true, label: '老阳' },
    { coins: [1, 1, 1], sum: 9, isYang: true, isMoving: true, label: '老阳' },
    { coins: [1, 1, 1], sum: 9, isYang: true, isMoving: true, label: '老阳' },
    { coins: [1, 0, 0], sum: 7, isYang: true, isMoving: false, label: '少阳' },
    { coins: [1, 0, 0], sum: 7, isYang: true, isMoving: false, label: '少阳' },
    { coins: [1, 0, 0], sum: 7, isYang: true, isMoving: false, label: '少阳' },
  ]);
  assert.equal(lyPromoted.primaryName, '乾为天');
  assert.equal(lyPromoted.changedName, '天地否');
  assert.equal(lyPromoted.fortune, '下签转运');
  assert.ok(lyPromoted.topicAdvice.includes('守成'), 'Promoted 下签转运 should emit cautious topicAdvice');

  // 2) 四柱八字：2023-02-31 应自动钳位到 2023-02-28，与直接传入 2023-02-28 日柱完全一致
  const bzClamped = castBaZi({ year: 2023, month: 2, day: 31, shichenIndex: 7, gender: 'male' }, new Date('2026-06-01'));
  const bzExact = castBaZi({ year: 2023, month: 2, day: 28, shichenIndex: 7, gender: 'male' }, new Date('2026-06-01'));
  assert.equal(bzClamped.baziInfo?.dayPillar, bzExact.baziInfo?.dayPillar);

  // 3) 流年立春边界：2026-01-20（立春前）仍属 2025 乙巳流年，2026-02-05（立春后）为 2026 丙午流年
  const bzBeforeLichun = castBaZi({ year: 2000, month: 1, day: 1, shichenIndex: 7, gender: 'male' }, new Date('2026-01-20T12:00:00'));
  const bzAfterLichun = castBaZi({ year: 2000, month: 1, day: 1, shichenIndex: 7, gender: 'male' }, new Date('2026-02-05T12:00:00'));
  assert.equal(bzBeforeLichun.baziInfo?.flowYearPillar, '乙巳');
  assert.equal(bzAfterLichun.baziInfo?.flowYearPillar, '丙午');

  // 4) 身旺（偏旺）逢喜用神流年应断「上上签」而非负面评分
  // 2000-01-01 午时：己卯/丙子/戊午/戊午 -> 戊土日主，火2+土3=5 偏旺，喜用「金」；2030 庚戌年（天干庚属金）应为上上签！
  const bzStrongFavorable = castBaZi({ year: 2000, month: 1, day: 1, shichenIndex: 7, gender: 'male' }, new Date('2030-06-01T12:00:00'));
  assert.equal(bzStrongFavorable.baziInfo?.strength, '偏旺');
  assert.equal(bzStrongFavorable.luckyElement, '金');
  assert.equal(bzStrongFavorable.fortune, '上上签');

  // 5) 古诗出题支持排除最近已出题 ID，避免连续抽到同一题
  const exclude = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8', 'p9', 'p10', 'p11'];
  const picked = pickQuizQuestion('poetry', exclude);
  assert.equal(picked.id, 'p12');
});

test('rendering performance architecture: static batching, lazy snow, vegetation frustum/LOD, pruned water, instanced living', () => {
  const prevDoc = (globalThis as any).document;
  (globalThis as any).document = {
    fonts: { ready: Promise.resolve() },
    createElement: () => ({
      width: 256,
      height: 256,
      getContext: () => ({
        save() {}, restore() {}, translate() {}, scale() {}, clip() {}, setTransform() {},
        beginPath() {}, rect() {}, moveTo() {}, lineTo() {}, arc() {}, stroke() {}, fill() {},
        fillRect() {}, strokeRect() {}, fillText() {}, strokeText() {},
        measureText: (t: string) => ({ width: (t?.length || 1) * 18 }),
        createLinearGradient: () => ({ addColorStop() {} }),
      }),
    }),
  };

  try {
    const scene = new THREE.Scene();
    const voxelMat = new THREE.MeshStandardMaterial({ vertexColors: true });
    const collider = new WorldCollider();
    const snowMeshes: THREE.Object3D[] = [];

    // 1) 水体网格深陆剔除：原始 64,800 三角形应裁剪至 < 15,000，并支持画质分级
    const water = createLakeWater(scene);
    const waterTris = (water.mesh.geometry.index?.count ?? 0) / 3;
    assert.ok(waterTris > 3000 && waterTris < 15000, `Pruned water tris should be in (3000, 15000), got ${waterTris}`);
    water.setQuality?.('low');
    assert.equal(water.uniforms.uWaterQuality.value, 0.0);
    water.setQuality?.('high');
    assert.equal(water.uniforms.uWaterQuality.value, 2.0);

    // 2) 核心片区合批 + 懒构建积雪：合批应合并大量静态网格且不冻结动态画舫/摩天轮
    const districts = new DistrictManager({ scene, voxelMat, collider, snowMeshes });
    const refs: any = districts.mountCore();
    assert.ok(refs.districtGroup, 'mountCore must expose districtGroup for static batching');
    const batchResult = bakeStaticBatches(refs.districtGroup, 256);
    assert.ok(batchResult.mergedMeshes >= 150, `Expected >=150 merged meshes, got ${batchResult.mergedMeshes}`);
    assert.ok(batchResult.createdBatches > 0 && batchResult.createdBatches < batchResult.mergedMeshes);
    assert.equal(refs.cruise.group.matrixAutoUpdate, true, 'Dynamic cruise boat must stay unbatched and auto-updating');

    assert.ok(snowMeshes.length >= 100, `Expected >=100 lazy snow caps, got ${snowMeshes.length}`);
    ensureSnowMeshesBuilt(snowMeshes);
    const builtCaps = snowMeshes.filter((m: any) => (m.geometry?.attributes?.position?.count ?? 0) > 0).length;
    assert.ok(builtCaps >= 80, `Expected >=80 materialized snow caps on winter switch, got ${builtCaps}`);
    const snowBatchResult = bakeSnowCapBatches(refs.districtGroup, snowMeshes, 256);
    assert.ok(snowBatchResult.mergedMeshes >= 80, `Expected >=80 merged snow caps, got ${snowBatchResult.mergedMeshes}`);
    assert.ok(snowBatchResult.createdBatches > 0 && snowMeshes.length <= 35, `Expected <=35 batched snow meshes, got ${snowMeshes.length}`);
    const totalBatchedSnowVerts = snowMeshes.reduce((acc, m: any) => acc + (m.geometry?.attributes?.position?.count ?? 0), 0);
    assert.ok(totalBatchedSnowVerts > 5000, `Expected batched snow geometry to retain vertices, got ${totalBatchedSnowVerts}`);

    // 3) 植被视锥剔除 + 远景 LOD + 画质档位
    const veg = new VegetationSystem(scene, collider);
    const cam = new THREE.PerspectiveCamera(56, 16 / 9, 0.5, 2600);
    const focusPos = new THREE.Vector3(-217, 3, 298);
    cam.position.set(-217, 10, 298);
    cam.lookAt(0, 4, 0);
    cam.updateMatrixWorld(true);
    cam.updateProjectionMatrix();

    veg.setQuality('high');
    veg.update(0.1, cam, focusPos);
    const hiStats = veg.getStats();
    assert.ok(hiStats.visibleTrees > 50 && hiStats.visibleTrees < hiStats.totalTrees * 0.6, `Frustum+distance culling should cull >40% trees, got ${hiStats.visibleTrees}/${hiStats.totalTrees}`);
    assert.ok(hiStats.drawCalls <= 24);

    veg.setQuality('low');
    veg.update(0.2, cam, focusPos);
    const loStats = veg.getStats();
    assert.ok(loStats.visibleTrees <= hiStats.visibleTrees);
    veg.dispose();

    // 4) 实例化活态世界 + 分块稳态更新零异常
    const world = new ChunkWorld(scene, voxelMat, collider);
    world.primeAround(-217, 298, 2);
    world.update(-217, 298, 2);
    const living = new LivingWorld(scene, voxelMat, collider);
    living.update(0.016, 1.0, { pos: new THREE.Vector3(-217, 3, 298), speed: 0 }, true);
  } finally {
    (globalThis as any).document = prevDoc;
  }
});


test('multiplayer rides: NW playground (6 rides), Dingdang trams (8-seat), cruises (10/8-seat), and 4-person boat', () => {
  // 1) 自驾小木船 / 天鹅脚踏船 3 个乘客座（加船长共 4 人）互不重叠
  const boatSeats = [0, 1, 2].map((s) => computeSeatWorldPos(0, 0.1, 0, 0, 'boat', s));
  for (let i = 0; i < boatSeats.length; i++) {
    for (let j = i + 1; j < boatSeats.length; j++) {
      const d = Math.hypot(boatSeats[i].x - boatSeats[j].x, boatSeats[i].z - boatSeats[j].z);
      assert.ok(d >= 0.9, `Boat seats ${i} and ${j} too close: ${d.toFixed(2)}m`);
    }
  }

  // 2) 游乐园码头在 DOCKS 中存在且水陆合法
  const pgDock = (DOCKS as Array<{ id: string; x: number; z: number; boatX: number; boatZ: number }>).find(
    (d) => d.id === 'playground_dock',
  );
  assert.ok(pgDock, 'playground_dock must exist in DOCKS');
  assert.equal(sampleTerrain(pgDock.boatX, pgDock.boatZ).isWater, true);
  assert.ok(getWaterSignedDist(pgDock.boatX, pgDock.boatZ) >= 10, 'playground_dock boat spawn must be in open deep water');

  // 3) 挂载完整大明湖与 LivingWorld，注册全部 11 项多人公共设施并校验座位、发车、滑行与 P2P 同步
  const prevDoc = (globalThis as any).document;
  (globalThis as any).document = {
    createElement: () => ({
      width: 256,
      height: 256,
      getContext: () => ({
        save() {}, restore() {}, translate() {}, scale() {}, clip() {}, setTransform() {},
        beginPath() {}, rect() {}, moveTo() {}, lineTo() {}, arc() {}, stroke() {}, fill() {},
        fillRect() {}, strokeRect() {}, fillText() {}, strokeText() {},
        measureText: (t: string) => ({ width: (t?.length || 1) * 18 }),
        createLinearGradient: () => ({ addColorStop() {} }),
      }),
    }),
  };

  try {
    const scene = new THREE.Scene();
    const voxelMat = new THREE.MeshStandardMaterial({ vertexColors: true });
    const collider = new WorldCollider();
    const snowMeshes: THREE.Object3D[] = [];
    const districts = new DistrictManager({ scene, voxelMat, collider, snowMeshes });
    const refs: any = districts.mountCore();
    const living = new LivingWorld(scene, voxelMat, collider);
    const registry = new PublicRideRegistry();

    refs.playground.registerRides(registry);
    for (const c of refs.cruises) c.registerRide(registry, collider);
    living.registerRides(registry, collider);

    // 校验 6 个游乐设施 + 2 艘画舫 + 3 辆泉水叮铛车 = 11 项公共多人设施全部注册
    const expectedIds = [
      'ferris_nw', 'carousel_nw', 'coaster_nw', 'slide_nw', 'pirate_nw', 'swing_nw',
      'cruise_main', 'cruise_east', 'dingdang_0', 'dingdang_1', 'dingdang_2',
    ];
    for (const id of expectedIds) {
      assert.ok(registry.get(id), `Expected public ride ${id} to be registered`);
    }
    assert.equal(registry.get('ferris_nw')!.seatCount, 48);
    assert.equal(registry.get('carousel_nw')!.seatCount, 12);
    assert.equal(registry.get('coaster_nw')!.seatCount, 12);
    assert.equal(registry.get('slide_nw')!.seatCount, 8);
    assert.equal(registry.get('pirate_nw')!.seatCount, 8);
    assert.equal(registry.get('swing_nw')!.seatCount, 4);
    assert.equal(registry.get('cruise_main')!.seatCount, 10);
    assert.equal(registry.get('cruise_east')!.seatCount, 8);
    assert.equal(registry.get('dingdang_0')!.seatCount, 8);
    assert.equal(refs.playground.trampolines.length, 3);

    // 推进一帧确保所有运动体矩阵已更新
    districts.update(0.016, 1.5, 0, new THREE.Vector3(-757, 2, -241));
    living.update(0.016, 1.5, { pos: new THREE.Vector3(-757, 2, -241) }, true, 0);

    // 校验叮铛车 8 座、画舫 10 座、旋转木马 12 座、过山车 12 座、海盗船 8 座全部互不重叠
    for (const rideId of ['dingdang_0', 'cruise_main', 'carousel_nw', 'coaster_nw', 'pirate_nw', 'swing_nw']) {
      const ride = registry.get(rideId)!;
      const poses: Array<{ x: number; y: number; z: number }> = [];
      for (let s = 0; s < ride.seatCount; s++) {
        const p = createEmptySeatPose();
        assert.equal(ride.getSeatPose(s, p), true);
        poses.push({ x: p.x, y: p.y, z: p.z });
      }
      for (let i = 0; i < poses.length; i++) {
        for (let j = i + 1; j < poses.length; j++) {
          const d = Math.hypot(poses[i].x - poses[j].x, poses[i].y - poses[j].y, poses[i].z - poses[j].z);
          assert.ok(d >= 0.65, `Ride ${rideId} seats ${i} & ${j} overlap (dist=${d.toFixed(2)}m)`);
        }
      }
    }

    // 旋转木马朝向与转动方向严格同向校验（杜绝骏马倒转/倒着跑！）
    {
      const carouselRide = registry.get('carousel_nw')!;
      const p0 = createEmptySeatPose();
      const p1 = createEmptySeatPose();
      districts.update(0.016, 2.0, 0, new THREE.Vector3(-778, 2, -280));
      carouselRide.getSeatPose(0, p0);
      districts.update(0.016, 2.05, 0, new THREE.Vector3(-778, 2, -280));
      carouselRide.getSeatPose(0, p1);
      const vx = p1.x - p0.x;
      const vz = p1.z - p0.z;
      const vLen = Math.hypot(vx, vz);
      assert.ok(vLen > 0.01, 'Carousel seat must move when time advances');
      const fx = Math.sin(p0.yaw);
      const fz = Math.cos(p0.yaw);
      const forwardDot = (vx * fx + vz * fz) / vLen;
      assert.ok(forwardDot > 0.95, `Carousel horse should face forward along travel direction (dot=${forwardDot.toFixed(3)})`);
    }

    // 摩天轮好友同舱优先：两人先后上摩天轮应进入同一底部吊篮的不同座位
    const r1 = registry.assignRider('p1', 'ferris_nw', -757, 2, -241);
    const r2 = registry.assignRider('p2', 'ferris_nw', -757, 2, -241);
    assert.equal(r1.ok, true);
    assert.equal(r2.ok, true);
    if (r1.ok && r2.ok) {
      assert.notEqual(r1.seatIndex, r2.seatIndex);
      assert.equal(Math.floor(r1.seatIndex / 4), Math.floor(r2.seatIndex / 4), 'Friends boarding Ferris wheel together should share the same lowest cabin');
    }

    // 换座功能验证
    const sw = registry.switchSeat('p1');
    assert.equal(sw.ok, true);
    if (sw.ok && r1.ok && r2.ok) {
      assert.notEqual(sw.seatIndex, r1.seatIndex);
      assert.notEqual(sw.seatIndex, r2.seatIndex);
    }
    registry.removeRider('p1');
    registry.removeRider('p2');

    // 过山车发车与高空俯冲（最高点 > 25m）、右手正交基四元数朝向及联机状态同步验证
    const coaster = refs.playground.coaster;
    const coasterRide = registry.get('coaster_nw')!;
    assert.equal(coasterRide.canLaunchNow?.(), true, 'Coaster should allow early launch while boarding');
    const stationPose = createEmptySeatPose();
    coaster.getSeatWorldPose(0, stationPose);
    assert.ok(typeof stationPose.qw === 'number', 'Coaster seat pose should include quaternion');
    const stationQuat = new THREE.Quaternion(stationPose.qx, stationPose.qy, stationPose.qz, stationPose.qw);
    const stationFwd = new THREE.Vector3(0, 0, 1).applyQuaternion(stationQuat);
    const stationUp = new THREE.Vector3(0, 1, 0).applyQuaternion(stationQuat);
    assert.ok(stationFwd.x > 0.9, `Coaster station forward should point +X along track, got (${stationFwd.x.toFixed(2)},${stationFwd.y.toFixed(2)},${stationFwd.z.toFixed(2)})`);
    assert.ok(stationUp.y > 0.9, `Coaster station up should point +Y, got ${stationUp.y.toFixed(2)}`);

    coaster.launchNow();
    assert.equal(coasterRide.canLaunchNow?.(), false, 'Coaster should hide launch button once running');
    let maxCoasterY = 0;
    const pose = createEmptySeatPose();
    const prevPos = new THREE.Vector3(stationPose.x, stationPose.y, stationPose.z);
    for (let i = 0; i < 400; i++) {
      coaster.update(0.05, 0, false);
      coaster.getSeatWorldPose(0, pose);
      if (pose.y > maxCoasterY) maxCoasterY = pose.y;
      const curPos = new THREE.Vector3(pose.x, pose.y, pose.z);
      const disp = curPos.clone().sub(prevPos);
      if (disp.length() > 0.15) {
        disp.normalize();
        const q = new THREE.Quaternion(pose.qx, pose.qy, pose.qz, pose.qw);
        const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
        const up = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
        assert.ok(fwd.dot(disp) > 0.75, `Coaster FP forward must align with travel tangent at step ${i}, dot=${fwd.dot(disp).toFixed(2)}`);
        assert.ok(up.y > 0.55, `Coaster FP up must stay upright at step ${i}, up.y=${up.y.toFixed(2)}`);
      }
      prevPos.copy(curPos);
    }
    assert.ok(maxCoasterY >= 25.0, `Coaster should climb to >=25m overlooking the lake, got ${maxCoasterY.toFixed(1)}m`);
    const syncedCoaster = coaster.getSyncedState();
    coaster.applySyncedState(syncedCoaster);

    // 游乐设施可玩性增强核验：旋转木马直跳转盘/彩马随转 + 滑滑梯顶台走进自动滑下 + 过山车轨道可踩踏
    refs.playground.carousel.update(1.0, 0);
    refs.playground.carousel.update(1.05, 0);
    const deckSurf = refs.playground.queryMovingSurface(-778 + 4.0, 4.05, -280, 0);
    assert.ok(deckSurf && deckSurf.id === 'carousel_deck', 'Standing on carousel deck should return moving turntable surface');
    assert.ok(Math.abs(deckSurf.dYaw) > 0.005 && Math.hypot(deckSurf.dx, deckSurf.dz) > 0.01, 'Carousel turntable should carry player rotationally');
    const horsePose = createEmptySeatPose();
    refs.playground.carousel.getSeatWorldPose(0, horsePose);
    const horseSurf = refs.playground.queryMovingSurface(horsePose.x, horsePose.y + 0.05, horsePose.z, 0);
    assert.ok(horseSurf && horseSurf.id.startsWith('carousel_horse_'), 'Jumping onto a carousel horse should return horse moving surface');
    const autoSlideLane = refs.playground.findAutoSlideLane(-814 - 2.0, 10.2, -252 + 5.2);
    assert.equal(autoSlideLane, 0, 'Walking into top slide mouth should auto-trigger matching slide lane');
    assert.ok(collider.getCanopyPadAt(-654, -338, 27.6, 0.5, 0.6), 'Coaster peak track should have walkable canopy pad');

    // 彩虹滑滑梯多人并发滑行直至到达终点触发自动下梯
    const sl1 = registry.assignRider('s1', 'slide_nw', -814, 2, -252, 0);
    const sl2 = registry.assignRider('s2', 'slide_nw', -814, 2, -252, 2);
    assert.equal(sl1.ok, true);
    assert.equal(sl2.ok, true);
    if (sl1.ok && sl2.ok) {
      assert.notEqual(sl1.seatIndex, sl2.seatIndex);
      const slideRide = registry.get('slide_nw')!;
      for (let i = 0; i < 120; i++) {
        refs.playground.slide.update(0.05);
      }
      assert.equal(slideRide.isSeatFinished?.(sl1.seatIndex), true, 'Slide rider 1 should reach landing mat');
      assert.equal(slideRide.isSeatFinished?.(sl2.seatIndex), true, 'Slide rider 2 should reach landing mat');
    }

    // 泉水叮铛车 P2P 里程权威同步验证
    const busStates = living.getSyncedBusStates();
    assert.equal(busStates.length, 3);
    busStates[0].dist = (busStates[0].dist + 120) % living.road.total;
    living.applySyncedBusStates(busStates);
    assert.ok(living.buses[0].dist > 0);
  } finally {
    (globalThis as any).document = prevDoc;
  }
});

test('Vox excludeVox eliminates coplanar Z-fighting between solid and glow meshes while preserving collision', () => {
  const solid = new Vox();
  const glow = new Vox();
  solid.box(0, 0, 0, 2, 2, 0, 0x884422);
  glow.set(1, 1, 0, 0xffcc44);

  const gFull = solid.geometry(0);
  const gDedup = solid.geometry(0, glow);
  // 中心 (1,1,0) 有 2 个暴露面（±Z），扣除 glow 重叠格后应精准减少 2 个面（8 顶点 / 12 索引）且不生成隐藏内壁
  assert.equal(gFull.getAttribute('position').count - gDedup.getAttribute('position').count, 8);
  assert.equal(gFull.index!.count - gDedup.index!.count, 12);
  // 原始 solid 数据表必须完整保留以供碰撞检测使用
  assert.equal(solid.has(1, 1, 0), true);
});

test('Phase 1 social & fireworks: 4 handheld tools, shared GPU burst pipeline, rooftop viewpoints, and 3D overhead chat bubble stack', () => {
  assert.equal(FIREWORK_TOOLS.length, 4);
  for (const fw of FIREWORK_TOOLS) {
    assert.equal(FIREWORK_TOOL_MAP[fw.id].name, fw.name);
    const mesh = createFireworkToolMesh(fw.id);
    assert.ok(mesh.getObjectByName('tipAnchor'), `Firework tool ${fw.id} should provide tipAnchor`);
  }
  assert.ok(ROOFTOP_VIEWPOINTS.length >= 4);

  const scene = new THREE.Scene();
  const show = new ChaoranFireworksShow(scene, null);
  const handheld = new HandheldFireworksSystem(scene, show);
  assert.equal(show.hasActiveFx(), false);

  handheld.cast('gatling', 0, 12, 0, 0, 0.4, 1, 1, false);
  handheld.cast('mortar', 0, 12, 0, 0, 0.8, 1, 2, false);
  handheld.cast('sparkler', 0, 12, 0, 0, 1, 0, 3, false);
  handheld.cast('fountain', 0, 12, 0, 0, 1, 0, 4, false);
  assert.equal(show.hasActiveFx(), true, 'Handheld fireworks must activate shared particle pipeline even when Chaoran show is off');
  assert.equal(handheld.getActiveFountainCount(), 1);

  for (let i = 0; i < 20; i++) {
    handheld.emitSparklerTrail(0, 13, 0, 0.04, false);
    handheld.update(0.05, 0, 0);
    show.update(0.05);
  }
  handheld.dispose();
  show.dispose();

  // 头顶 3D 冒泡聊天气泡：支持 2 条堆叠、36 字截断、弹出上浮与超时自动消散
  const bubble = new OverheadChatBubble();
  bubble.push('  在超然楼顶看大明湖夜景放加特林烟花太爽啦！  ', 5.0);
  bubble.push('第二句冒泡测试', 5.0);
  bubble.push('第三句覆盖最旧', 5.0);
  assert.equal(bubble.getActiveMessages().length, 2);
  assert.equal(bubble.getActiveMessages()[0], '第三句覆盖最旧');
  bubble.update(0.1);
  assert.equal(bubble.sprite.visible, true);
  for (let i = 0; i < 110; i++) bubble.update(0.05);
  assert.equal(bubble.getActiveMessages().length, 0);
  assert.equal(bubble.sprite.visible, false);
  bubble.dispose();
});

test('HuxinMagicArena & 6 board/card game engines: light-sweep transform, Jungle, Xiangqi, Gomoku, Checkers, Doudizhu, and 136-tile Mahjong', async () => {
  assert.equal(BOARD_GAME_CATALOG.length, 6);

  // 1) 湖心岛星核魔方与全岛流光变身系统
  const scene = new THREE.Scene();
  const arena = new HuxinMagicArena(scene, null);
  assert.equal(arena.seats.length, 6);
  assert.equal(arena.isPlayerNear(HUXIN_ARENA_CENTER.x + 2, HUXIN_ARENA_CENTER.y, HUXIN_ARENA_CENTER.z), true);
  const testCam = new THREE.PerspectiveCamera(56, 16 / 9, 0.1, 1000);
  arena.enterTableSession();
  assert.equal(arena.stage, 'cube');
  assert.equal(arena.updateTabletopCamera(testCam, 0.016, 16 / 9), true);
  for (const g of BOARD_GAME_CATALOG) {
    arena.launchGameOnTable(g.id);
    assert.equal(arena.activeTheme, g.id);
    assert.equal(arena.transforming, true);
    assert.equal(arena.stage, 'transforming');
    await new Promise((r) => setTimeout(r, 10));
    for (let i = 0; i < 36; i++) arena.update(0.05, i * 0.05);
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(arena.transforming, false);
    assert.equal(arena.stage, 'playing');
    assert.equal(arena.getHudSnapshot().activeGame, g.id);
    assert.equal(arena.updateTabletopCamera(testCam, 0.016, 16 / 9), true);
    assert.equal(arena.updateTabletopCamera(testCam, 0.016, 390 / 844), true);
    // 验证环视镜头时主角绝不消失（圆凳不空置！）
    assert.equal(arena.shouldHideLocalAvatarBody(), true);
    arena.orbitCamera(140, 0);
    assert.equal(arena.shouldHideLocalAvatarBody(), false);
    // 验证自由围观视角
    arena.enterSpectatorSession();
    assert.equal(arena.stage, 'spectating');
    assert.equal(arena.shouldHideLocalAvatarBody(), false);
  }
  arena.leaveTableSession();
  assert.equal(arena.stage, 'idle');
  arena.triggerTransform(null, false);
  assert.equal(arena.activeTheme, null);
  arena.dispose();

  // 2) 🦁 狮虎兽（4×4 十六格盲牌翻面斗兽暗棋）：全暗开局、首翻定色、暗牌阻挡、鼠吃象、同级同归于尽！
  const jgInit = createJungleState();
  assert.equal(JUNGLE_ROWS, 4);
  assert.equal(JUNGLE_COLS, 4);
  assert.deepEqual(jgInit.seatSides, [null, null]);
  let darkCnt = 0;
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      if (jgInit.board[r][c] && !jgInit.board[r][c]!.revealed) darkCnt++;
    }
  }
  assert.equal(darkCnt, 16, 'All 16 beast blocks must start face-down');

  const jgFlipped = applyJungleFlip(jgInit, 0, 0)!;
  assert.ok(jgFlipped && jgFlipped.board[0][0]?.revealed === true);
  assert.equal(jgFlipped.seatSides[0], jgFlipped.board[0][0]!.side);
  assert.equal(jgFlipped.seatSides[1], jgFlipped.board[0][0]!.side === 'red' ? 'blue' : 'red');

  // 相克与同归于尽判定
  assert.equal(resolveJungleCombat(1, 8), 'capture', 'Mouse (1) must eat Elephant (8)');
  assert.equal(resolveJungleCombat(8, 1), 'illegal', 'Elephant (8) must NOT eat Mouse (1)');
  assert.equal(resolveJungleCombat(7, 7), 'mutual', 'Same rank Lions (7 vs 7) must mutually perish');

  const jgCustom = createJungleState();
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) jgCustom.board[r][c] = null;
  jgCustom.turnSeat = 0;
  jgCustom.seatSides = ['red', 'blue'];
  jgCustom.board[1][1] = { id: 1, side: 'red', rank: 1, revealed: true }; // 红鼠
  jgCustom.board[1][2] = { id: 2, side: 'blue', rank: 8, revealed: true }; // 蓝象（可吃）
  jgCustom.board[0][1] = { id: 3, side: 'blue', rank: 2, revealed: false }; // 未翻暗牌（阻挡不可盲吃）
  jgCustom.board[2][1] = { id: 4, side: 'blue', rank: 1, revealed: true }; // 蓝鼠（同级同归于尽）
  const ratMoves = getJunglePieceMoves(jgCustom, 1, 1);
  assert.ok(ratMoves.some((m) => m.toR === 1 && m.toC === 2 && m.outcome === 'capture'), 'Revealed mouse eats revealed elephant');
  assert.equal(ratMoves.some((m) => m.toR === 0 && m.toC === 1), false, 'Dark tile must block movement & blind capture');
  assert.ok(ratMoves.some((m) => m.toR === 2 && m.toC === 1 && m.outcome === 'mutual'), 'Equal rank mouse triggers mutual destruction');

  const afterMutual = applyJungleMove(jgCustom, 1, 1, 2, 1)!;
  assert.equal(afterMutual.board[1][1], null);
  assert.equal(afterMutual.board[2][1], null);
  assert.equal(afterMutual.deadRed.includes(1) && afterMutual.deadBlue.includes(1), true);

  const jgAi = pickJungleAiAction(jgInit);
  assert.ok(jgAi && applyJungleAction(jgInit, jgAi));

  // 3) ♟️ 中国象棋：炮隔山打子 & 蹩马腿 & AI 合法走子
  const xq = createXiangqiState();
  const horseOpen = getXiangqiLegalMoves(xq, 9, 1);
  assert.equal(horseOpen.length, 2, 'Initial horse has exactly 2 legal moves');
  const xqAfterCannon = applyXiangqiMove(xq, 7, 1, 7, 4); // 红炮平中路
  assert.ok(xqAfterCannon && xqAfterCannon.turn === 'black');
  const xqAi = pickXiangqiAiMove(xqAfterCannon!);
  assert.ok(xqAi && applyXiangqiMove(xqAfterCannon!, xqAi.fromR, xqAi.fromC, xqAi.toR, xqAi.toC));

  // 4) ⚫ 五子棋：五连准确判胜 + AI 必堵四连
  let gm = createGomokuState(15);
  for (let i = 0; i < 4; i++) {
    gm = applyGomokuMove(gm, 7, 3 + i)!; // 黑
    gm = applyGomokuMove(gm, 0, i)!;     // 白
  }
  const gmWin = applyGomokuMove(gm, 7, 7)!;
  assert.equal(gmWin.winner, 'black');
  assert.equal(gmWin.winLine.length, 5);
  assert.ok(pickGomokuAiMove(createGomokuState(15)));

  // 5) ⭐ 中国跳棋：标准 121 孔六角星盘 & 连续多跳路径 & AI
  assert.equal(CHECKERS_HOLES.length, 121, 'Chinese Checkers board must have exact 121 star holes');
  const ck = createCheckersState(2);
  const ckAi = pickCheckersAiMove(ck);
  assert.ok(ckAi && applyCheckersMove(ck, ckAi.fromId, ckAi.toId));

  // 6) 🃏 斗地主：54 张牌、顺子/炸弹/王炸牌型判定 & 叫分出牌闭环
  const deck = createDdzDeck();
  assert.equal(deck.length, 54);
  const rocket = classifyDoudizhuHand([deck[52], deck[53]]);
  assert.equal(rocket?.type, 'rocket');
  const bomb3 = classifyDoudizhuHand([deck[0], deck[1], deck[2], deck[3]]);
  assert.equal(bomb3?.type, 'bomb');
  assert.equal(canBeatDoudizhu(rocket!, bomb3!), true);
  assert.equal(canBeatDoudizhu(bomb3!, rocket!), false);
  let ddz = createDdzState(42);
  ddz = applyDdzBid(ddz, 0, 3)!;
  assert.equal(ddz.phase, 'playing');
  assert.equal(ddz.landlord, 0);
  assert.equal(ddz.hands[0].length, 20);
  const hints = findDoudizhuHints(ddz.hands[0], null);
  assert.ok(hints.length > 0);
  ddz = applyDdzPlay(ddz, 0, hints[0].map((c) => c.id))!;
  const aiCards = pickDdzAiPlay(ddz, ddz.turn);
  assert.ok(applyDdzPlay(ddz, ddz.turn, aiCards));

  // 7) 🀄 136 张大众国标麻将：清一色/七小对/胡牌判定/听牌提示/打牌循环
  const mj = createMahjongState(99);
  assert.equal(mj.hands[0].length, 14);
  assert.equal(mj.wall.length, 136 - 53);
  const pureWanHu = [0, 1, 2, 3, 4, 5, 6, 7, 8, 2, 2, 2, 4, 4];
  assert.equal(canMahjongHu(pureWanHu, 0), true);
  const fanRes = evaluateMahjongFans(pureWanHu, [], true, false, false);
  assert.ok(fanRes.fans.some((f) => f.name === '清一色'), 'Must recognize 清一色');
  assert.ok(fanRes.fans.some((f) => f.name === '一条龙'), 'Must recognize 一条龙');
  const sevenPairs = [0, 0, 2, 2, 5, 5, 10, 10, 19, 19, 27, 27, 31, 31];
  assert.equal(canMahjongHu(sevenPairs, 0), true);
  assert.ok(evaluateMahjongFans(sevenPairs, [], false, false, false).fans.some((f) => f.name === '七小对'));
  const tingList = getMahjongTingList([0, 1, 2, 3, 4, 5, 6, 7, 8, 2, 2, 2, 4], [], new Int8Array(34));
  assert.ok(tingList.some((x) => x.tile === 4 && x.remain === 4));
  const aiDiscard = pickMahjongAiDiscard(mj, 0);
  assert.ok(applyMahjongDiscard(mj, 0, aiDiscard));

  // 8) 🛡️ 联机同桌与围观防窥脱敏校验（盲牌/底牌/对手手牌零泄露）
  const maskedJg = maskTableStateForSeat('jungle', jgFlipped, 1) as typeof jgFlipped;
  assert.equal(maskedJg.board[0][0]?.rank, jgFlipped.board[0][0]?.rank, 'Revealed tile rank stays visible');
  assert.equal(maskedJg.board[1][1]?.rank, 1, 'Unrevealed blind tile rank is masked');

  const maskedDdz = maskTableStateForSeat('doudizhu', ddz, 1) as typeof ddz;
  assert.equal(maskedDdz.hands[1][0].id, ddz.hands[1][0].id, 'Recipient sees own hand');
  assert.equal(maskedDdz.hands[0][0].label, '?', 'Opponent hand is masked');
  assert.equal(maskedDdz.hands[0].length, ddz.hands[0].length, 'Opponent card count is preserved');

  const maskedMjSpectator = maskTableStateForSeat('mahjong', mj, -1) as typeof mj;
  assert.equal(maskedMjSpectator.hands[0].length, 14, 'Spectator sees exact tile count');
  assert.ok(maskedMjSpectator.hands[0].every((t) => t === 0), 'Spectator cannot peek private tiles');
});

test('boardgames polish: 6 dedicated BGM scenes, frustum-fit portrait camera, Checkers magnetic snap, Doudizhu redeal & 4P Mahjong claim priority', () => {
  // 1) 6 款棋牌专属国风音乐场景与音频引擎排程安全
  const { platform } = createFakePlatform();
  const bgm = new GuofengBgmEngine(platform);
  bgm.setScene('board_cube');
  assert.equal(bgm.scene, 'board_cube');
  for (const g of BOARD_GAME_CATALOG) {
    assert.ok(g.bgmScene.startsWith('board_'));
    assert.ok(g.bgmTitle.length > 0);
    bgm.setScene(g.bgmScene);
    assert.equal(bgm.scene, g.bgmScene);
  }
  bgm.playBoardSfx('marble_hop', 2);
  bgm.playBoardSfx('bomb');
  bgm.playBoardSfx('win');
  bgm.dispose();

  // 2) 手机竖屏 (390x844) vs 桌面横屏 (16:9) 精确视锥包络镜头拉距 & 缩放
  const scene = new THREE.Scene();
  const arena = new HuxinMagicArena(scene, null);
  const camWide = new THREE.PerspectiveCamera(56, 16 / 9, 0.1, 1000);
  const camPortrait = new THREE.PerspectiveCamera(56, 390 / 844, 0.1, 1000);
  arena.enterTableSession();
  assert.equal(arena.getDesiredBgmScene(), 'board_cube');
  for (let i = 0; i < 40; i++) {
    arena.updateTabletopCamera(camWide, 0.05, 16 / 9);
  }
  const wideDist = camWide.position.distanceTo(new THREE.Vector3(HUXIN_ARENA_CENTER.x, HUXIN_ARENA_CENTER.y + 1, HUXIN_ARENA_CENTER.z));
  for (let i = 0; i < 40; i++) {
    arena.updateTabletopCamera(camPortrait, 0.05, 390 / 844);
  }
  const portraitDist = camPortrait.position.distanceTo(new THREE.Vector3(HUXIN_ARENA_CENTER.x, HUXIN_ARENA_CENTER.y + 1, HUXIN_ARENA_CENTER.z));
  assert.ok(portraitDist > wideDist, `Portrait camera (${portraitDist.toFixed(2)}m) should pull back further than widescreen (${wideDist.toFixed(2)}m)`);
  arena.zoomTabletopCamera(-0.15);
  arena.dispose();

  // 3) 跳棋 3D 磁吸选孔 + 支招提示
  const sfxLog: string[] = [];
  const checkers3D = createTabletop3DGame('checkers', {
    onHudChange: () => {},
    onBanter: () => {},
    onPlaySfx: (k) => sfxLog.push(k),
  });
  const disc = checkers3D.getInteractiveObjects().find((o) => o.userData.isCheckersDisc);
  assert.ok(disc, 'Checkers interactive objects must include discMesh for magnetic snap');
  const firstCorner0Hole = CHECKERS_HOLES.find((h) => h.corner === 0)!;
  checkers3D.handleRaycastHit(disc!, new THREE.Vector3(firstCorner0Hole.px * 0.195 + 0.05, 0.08, firstCorner0Hole.py * 0.195 - 0.04));
  assert.ok(sfxLog.includes('card_select'), 'Magnetic snap near own marble should select it and trigger sfx');
  checkers3D.performAction('hint');
  assert.equal(checkers3D.getHudData().confirmLabel, '⚡ 确认连跳');
  checkers3D.dispose();

  // 4) 斗地主全不叫自动重发 + 3D 桌面 HUD 字段完整
  let ddzRedeal = createDdzState(101, 0, 0);
  ddzRedeal = applyDdzBid(ddzRedeal, 0, 0)!;
  ddzRedeal = applyDdzBid(ddzRedeal, 1, 0)!;
  ddzRedeal = applyDdzBid(ddzRedeal, 2, 0)!;
  assert.equal(ddzRedeal.phase, 'bidding', 'All-pass should trigger redeal instead of forcing landlord on first pass');
  assert.equal(ddzRedeal.redealCount, 1);

  const ddz3D = createTabletop3DGame('doudizhu', { onHudChange: () => {}, onBanter: () => {} });
  const ddzHud = ddz3D.getHudData();
  assert.equal(typeof ddzHud.ddz?.selectedCount, 'number');
  ddz3D.dispose();

  // 5) 联机 4 人麻将鸣牌优先级（胡 > 碰/杠 > 下家吃，过牌顺延）
  const mj4 = createMahjongState(77);
  mj4.phase = 'playing';
  mj4.turn = 0;
  mj4.hands[0] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]; // seat 0 打出 13(五条)
  mj4.hands[1] = [11, 12, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 18];       // seat 1(下家) 可吃 13
  mj4.hands[2] = [13, 13, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 19];      // seat 2(对家) 可碰 13（优先级高于下家吃！）
  mj4.hands[3] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 18, 19, 20, 27];
  const afterDisc = applyMahjongDiscard(mj4, 0, 13, [0, 1, 2, 3])!;
  assert.equal(afterDisc.phase, 'claiming');
  assert.equal(afterDisc.claimSeat, 2, 'Pong seat 2 must have higher priority than chow seat 1');
  const afterPass2 = applyMahjongHumanClaim(afterDisc, null, [0, 1, 2, 3], 2);
  assert.equal(afterPass2.phase, 'claiming');
  assert.equal(afterPass2.claimSeat, 1, 'After seat 2 passes pong, priority must fall through to seat 1 chow');

  const mj3D = createTabletop3DGame('mahjong', { onHudChange: () => {}, onBanter: () => {} });
  assert.equal(typeof mj3D.getHudData().mj?.isMyClaim, 'boolean');
  mj3D.dispose();
});

test('boardgame rules: xiangqi checkmate/undo, gomoku five-in-row, ddz pattern ranking, jungle combat & checkers jump paths', () => {
  // 1) 象棋：双车杀（红方 R→(0,8) 将死黑将），悔棋可恢复
  const xq = createXiangqiState();
  xq.board = xq.board.map((row) => row.map(() => null));
  xq.board[0][4] = { side: 'black', type: 'K' };
  xq.board[9][3] = { side: 'red', type: 'K' };
  xq.board[1][0] = { side: 'red', type: 'R' };
  xq.board[5][8] = { side: 'red', type: 'R' };
  xq.turn = 'red';
  xq.winner = null;
  xq.history = [];
  const mated = applyXiangqiMove(xq, 5, 8, 0, 8)!;
  assert.ok(mated, 'Rook move to the back rank must be legal');
  assert.ok(isSideInCheck(mated.board, 'black'), 'Black king must be in check');
  assert.equal(mated.winner, 'red', 'Black has no legal escape: checkmate');
  const restored = undoXiangqiMove(mated, 1);
  assert.equal(restored.winner, null);
  assert.equal(restored.turn, 'red');
  assert.equal(restored.board[5][8]?.type, 'R');
  assert.equal(applyXiangqiMove(createXiangqiState(), 5, 0, 5, 1), null, 'Moving an empty square is illegal');

  // 2) 五子棋：黑方横向连五获胜，之后禁止落子，悔棋恢复
  let gm = createGomokuState();
  for (let i = 0; i < 4; i++) {
    gm = applyGomokuMove(gm, 7, 3 + i)!; // black
    gm = applyGomokuMove(gm, 9, 3 + i)!; // white
  }
  assert.equal(gm.winner, null);
  assert.equal(applyGomokuMove(gm, 7, 3), null, 'Occupied cell is illegal');
  gm = applyGomokuMove(gm, 7, 7)!;
  assert.equal(gm.winner, 'black');
  assert.ok(gm.winLine.length >= 5);
  assert.equal(applyGomokuMove(gm, 0, 0), null, 'No moves after game ends');
  const gmUndo = undoGomokuMove(gm, 1);
  assert.equal(gmUndo.winner, null);
  assert.equal(gmUndo.board[7][7], null);

  // 3) 斗地主：牌型识别与大小比较
  const mk = (ranks: number[]) => ranks.map((rank, i) => ({
    id: i, rank, suit: '♠' as const, label: String(rank), isRed: false,
  }));
  assert.equal(classifyDoudizhuHand(mk([5, 5, 5, 6, 6, 6, 8, 9]))?.type, 'airplane_singles');
  assert.equal(classifyDoudizhuHand(mk([5, 5, 5, 6, 6, 6]))?.type, 'airplane');
  assert.equal(classifyDoudizhuHand(mk([7, 7, 7, 7, 3, 4]))?.type, 'four_two_singles');
  assert.equal(classifyDoudizhuHand(mk([3, 4, 5, 6, 7]))?.type, 'straight');
  assert.equal(classifyDoudizhuHand(mk([3, 4, 5, 6, 8])), null, 'Broken straight is invalid');
  assert.equal(classifyDoudizhuHand(mk([16, 17]))?.type, 'rocket');
  const bomb = classifyDoudizhuHand(mk([9, 9, 9, 9]))!;
  const pairKings = classifyDoudizhuHand(mk([13, 13]))!;
  const rocket = classifyDoudizhuHand(mk([16, 17]))!;
  assert.ok(canBeatDoudizhu(bomb, pairKings), 'Bomb beats any ordinary pattern');
  assert.ok(!canBeatDoudizhu(pairKings, bomb));
  assert.ok(canBeatDoudizhu(rocket, bomb), 'Rocket beats bomb');
  assert.ok(canBeatDoudizhu(classifyDoudizhuHand(mk([8]))!, null), 'Any pattern can lead');
  const hints = findDoudizhuHints(mk([3, 3, 9, 9, 9, 12]), classifyDoudizhuHand(mk([8, 8, 8, 4]))!);
  assert.ok(hints.length > 0, 'Hints must find a higher triple_one');

  // 4) 狮虎兽：鼠吃象、象不能吃鼠、同级同归于尽
  assert.equal(resolveJungleCombat(1, 8), 'capture');
  assert.equal(resolveJungleCombat(8, 1), 'illegal');
  assert.equal(resolveJungleCombat(4, 4), 'mutual');
  assert.equal(resolveJungleCombat(5, 3), 'capture');
  assert.equal(resolveJungleCombat(3, 5), 'illegal');
  const jg = createJungleState(() => 0.5);
  assert.equal(getAllJungleActions(jg).filter((a) => a.kind === 'flip').length, 16, 'Opening: all 16 face-down cells flippable');

  // 5) 跳棋：所有合法走法路径首尾一致且逐步相邻/跳跃合法
  const ck = createCheckersState(2);
  let anyMove = 0;
  for (let id = 0; id < ck.occupants.length; id++) {
    if (ck.occupants[id] !== ck.activeCorners[ck.turnIdx]) continue;
    for (const m of getCheckersLegalMoves(ck, id)) {
      anyMove++;
      assert.equal(m.path[0], m.fromId);
      assert.equal(m.path[m.path.length - 1], m.toId);
      assert.equal(ck.occupants[m.toId], null, 'Destination must be empty');
    }
  }
  assert.ok(anyMove > 0, 'Opening position must offer legal checkers moves');
});

test('tabletop3d interaction: ddz/mahjong drag-select and gomoku settlement summary', () => {
  const cam = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 100);
  const aimCamera = (game: ReturnType<typeof createTabletop3DGame>) => {
    game.root.updateMatrixWorld(true);
    const box = new THREE.Box3();
    for (const o of game.getInteractiveObjects()) box.expandByObject(o);
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    cam.position.set(center.x, center.y + Math.max(size.x, size.z, 1) * 1.2, center.z + Math.max(size.x, size.z, 1) * 1.2);
    cam.lookAt(center);
    cam.updateMatrixWorld(true);
    cam.updateProjectionMatrix();
  };
  const ndcOf = (obj: THREE.Object3D) => {
    const v = new THREE.Vector3();
    obj.getWorldPosition(v);
    v.project(cam);
    return v;
  };

  for (const kind of ['doudizhu', 'mahjong'] as const) {
    const game = createTabletop3DGame(kind, { onHudChange: () => {}, onBanter: () => {}, onPlaySfx: () => {} });
    assert.equal(typeof game.beginDragSelect, 'function', `${kind} must support drag select`);
    // 斗地主叫地主阶段/麻将均已发牌，手牌可交互
    const hand = game.getInteractiveObjects().filter((o) => o.userData.handIdx !== undefined);
    assert.ok(hand.length >= 13, `${kind} should expose >=13 hand tiles/cards, got ${hand.length}`);
    aimCamera(game);
    // 点在空白处不应接管拖拽
    assert.equal(game.beginDragSelect!(0.99, 0.99, cam), false);
    const first = ndcOf(hand[0]);
    if (Math.abs(first.x) < 1 && Math.abs(first.y) < 1 && first.z < 1) {
      const started = game.beginDragSelect!(first.x, first.y, cam);
      if (started) {
        const last = ndcOf(hand[Math.min(3, hand.length - 1)]);
        game.updateDragSelect!(last.x, last.y, cam);
        game.endDragSelect!();
      }
    }
    game.dispose();
  }

  // 五子棋结算：导入已分胜负的盘面 → 结算卡字段完整，matchKey 稳定
  const gm3D = createTabletop3DGame('gomoku', { onHudChange: () => {}, onBanter: () => {} });
  const board = Array.from({ length: 15 }, () => Array<'black' | 'white' | null>(15).fill(null));
  const winLine: Array<[number, number]> = [];
  for (let c = 3; c < 8; c++) {
    board[7][c] = 'black';
    winLine.push([7, c]);
  }
  gm3D.importState!({ board, turn: 'white', winner: 'black', winLine, lastMove: [7, 7] });
  const st = gm3D.getHudData().settlement;
  assert.ok(st, 'Won position must produce a settlement summary');
  assert.ok(['win', 'lose', 'draw'].includes(st!.outcome));
  assert.ok(st!.matchKey.startsWith('gomoku_'));
  assert.ok(st!.stamp.length > 0 && st!.title.length > 0);
  assert.ok(st!.badges.length > 0 && st!.stats.length > 0);
  assert.equal(gm3D.getHudData().settlement?.matchKey, st!.matchKey, 'matchKey must be stable across reads');
  gm3D.dispose();
});

test('tabletop3d settlement: all 6 games build a complete, stable settlement card from a finished state', () => {
  const noop = { onHudChange: () => {}, onBanter: () => {} };
  const verify = (name: string, st: ReturnType<ReturnType<typeof createTabletop3DGame>['getHudData']>['settlement'], outcomes: string[]) => {
    assert.ok(st, `${name}: finished state must produce settlement`);
    assert.ok(outcomes.includes(st!.outcome), `${name}: outcome ${st!.outcome} not in ${outcomes}`);
    assert.ok(st!.matchKey.startsWith(`${name}_`), `${name}: matchKey prefix`);
    assert.ok(st!.stamp.length > 0 && st!.title.length > 0 && st!.subtitle.length > 0, `${name}: texts`);
    assert.equal(typeof st!.scoreDelta, 'number');
    assert.ok(st!.stats.length > 0, `${name}: stats`);
  };
  const unfinished = (g: ReturnType<typeof createTabletop3DGame>) => assert.equal(g.getHudData().settlement ?? null, null, `${g.kind}: no settlement mid-game`);

  // 象棋：红方将死黑方（人机默认红方执）
  const xq = createTabletop3DGame('xiangqi', noop);
  unfinished(xq);
  const xqs = createXiangqiState();
  xqs.board = xqs.board.map((r) => r.map(() => null));
  xqs.board[0][4] = { side: 'black', type: 'K' };
  xqs.board[9][3] = { side: 'red', type: 'K' };
  xqs.board[1][0] = { side: 'red', type: 'R' };
  xqs.board[0][8] = { side: 'red', type: 'R' };
  xq.importState!({ ...xqs, winner: 'red', winReason: '将死', inCheck: true, capturedPieces: [] });
  verify('xiangqi', xq.getHudData().settlement, ['win', 'lose']);
  xq.dispose();

  // 跳棋：0 号角获胜
  const ck = createTabletop3DGame('checkers', noop);
  unfinished(ck);
  const cks = createCheckersState(2);
  ck.importState!({ ...cks, playerCount: 2, winnerCorner: 0 });
  verify('checkers', ck.getHudData().settlement, ['win', 'lose']);
  assert.equal(ck.getHudData().settlement?.matchKey, ck.getHudData().settlement?.matchKey);
  ck.dispose();

  // 斗地主：地主获胜 / 农民获胜
  for (const role of ['landlord', 'farmers'] as const) {
    const ddz = createTabletop3DGame('doudizhu', noop);
    unfinished(ddz);
    const ds = createDdzState(5, 0, 0);
    ds.phase = 'ended';
    ds.landlord = 0;
    ds.multiplier = 4;
    ds.winnerSeat = role === 'landlord' ? 0 : 1;
    ds.winnerRole = role;
    ddz.importState!(ds);
    verify('doudizhu', ddz.getHudData().settlement, ['win', 'lose']);
    ddz.dispose();
  }

  // 麻将：自摸胡牌 + 荒庄流局
  const hu = [0, 1, 2, 3, 4, 5, 6, 7, 8, 11, 12, 13, 9, 9];
  assert.ok(canMahjongHu(hu, 0));
  for (const kind of ['zimo', 'draw'] as const) {
    const mj = createTabletop3DGame('mahjong', noop);
    unfinished(mj);
    const ms = createMahjongState(9);
    ms.phase = 'ended';
    if (kind === 'zimo') {
      ms.winnerSeat = 0;
      ms.winType = 'zimo';
      ms.hands[0] = hu;
      ms.fanResult = evaluateMahjongFans(hu, [], true, false, false);
    } else {
      ms.winnerSeat = null;
      ms.winType = 'draw';
    }
    mj.importState!(ms);
    verify('mahjong', mj.getHudData().settlement, kind === 'draw' ? ['draw'] : ['win']);
    mj.dispose();
  }

  // 狮虎兽：红方获胜 / 和棋
  for (const w of ['red', 'draw'] as const) {
    const jg = createTabletop3DGame('jungle', noop);
    unfinished(jg);
    const js = createJungleState(() => 0.3);
    jg.importState!({ ...js, seatSides: ['red', 'blue'], winner: w, winnerSeat: w === 'red' ? 0 : null, winReason: w === 'red' ? '全歼蓝兽' : '双方僵持' });
    verify('jungle', jg.getHudData().settlement, w === 'draw' ? ['draw'] : ['win', 'lose']);
    jg.dispose();
  }
});

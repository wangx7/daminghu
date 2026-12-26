import assert from 'node:assert/strict';
import test from 'node:test';
import { WEAPON_MAP, selectHostMigrationSuccessor } from '../packages/shared/src/index.ts';
import { P2PRoomClient } from '../packages/engine-core/src/p2pRoomClient.ts';
import {
  decodeBinaryP2PFrame,
  encodeClientStateBinary,
  encodeWorldSnapshotBinary,
  isBinaryP2PFrame,
} from '../packages/engine-core/src/net/p2pBinaryProtocol.ts';
import { PublicRideRegistry, createEmptySeatPose } from '../packages/engine-core/src/rides/rideRegistry.ts';
import {
  computeSeatWorldPos,
  computeVehicleSeatOffset,
  sampleMotionBuffer,
} from '../packages/engine-core/src/remotePlayerManager.ts';
import { WorldCollider } from '../packages/engine-core/src/legacy/collider.js';
import { DOCKS, getWaterSignedDist, sampleTerrain } from '../packages/engine-core/src/legacy/map_data.js';
import { LivingWorld } from '../packages/engine-core/src/legacy/living.js';
import { DistrictManager } from '../packages/engine-core/src/legacy/districts/index.js';
import * as THREE from 'three';
import { createFakePlatform } from './helpers/fakePlatform.ts';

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

test('room host fire cooldown: a 20 percent shortcut is rejected and 25 ms clock tolerance is retained', () => {
  const fake = createFakePlatform(1000);
  const room = new P2PRoomClient({}, null, fake.platform);
  const r = room as any;
  r.status = 'connected';
  r.isHost = true;
  r.phase = 'playing';
  r.localPlayerId = 'host-1';
  r.config = { mode: 'ffa', teamSize: 2, matchDurationSec: 180, fillBots: false };
  const shooter = {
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
    lastFireAt: fake.platform.now() - 180,
    botHomeX: 0,
    botHomeZ: 0,
    botPhase: 0,
    botFireCd: 0,
  };
  r.hostEntities.set(shooter.id, shooter);

  const before = shooter.lastFireAt;
  r.processAuthoritativeFire(shooter.id, 0, 2, 0, 0, 'spring_blaster', 0);
  assert.equal(shooter.lastFireAt, before, '180 ms must not bypass the 220 ms blaster cooldown');

  r.processAuthoritativeFire(shooter.id, 0, 2, 0, 0, 'unknown_weapon', 0);
  assert.equal(shooter.lastFireAt, before, 'unknown runtime weapon ids must be rejected');

  fake.advanceMs(15);
  r.processAuthoritativeFire(shooter.id, 0, 2, 0, 0, 'spring_blaster', 0);
  assert.equal(shooter.lastFireAt, fake.platform.now(), 'the 25 ms clock tolerance should allow 195 ms');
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

test('room guest nickname update syncs to host entity and broadcasts room_sync', () => {
  const { platform } = createFakePlatform();
  const room = new P2PRoomClient({}, null, platform);
  const r = room as any;
  r.status = 'connected';
  r.isHost = true;
  r.roomCode = 'DMH888';
  r.localPlayerId = 'host-1';
  const sent: any[] = [];
  const fakeConn = {
    peer: 'guest-rename',
    open: true,
    send: (msg: any) => sent.push(msg),
    close: () => {},
  };

  r.handleClientMessage(fakeConn, { type: 'join', name: '旧名号', skinId: 'summer_lotus', weaponId: 'spring_blaster' });
  r.handleClientMessage(fakeConn, { type: 'update_name', name: '明湖新侠' });

  const member = room.getSnapshot().members.find((m) => m.id === 'guest-rename');
  assert.equal(member?.name, '明湖新侠');
  const syncs = sent.filter((m) => m.type === 'room_sync');
  assert.ok(syncs.length >= 1);
  assert.equal(
    syncs[syncs.length - 1].members.find((m: any) => m.id === 'guest-rename')?.name,
    '明湖新侠',
  );

  // 客机侧调用 setPlayerName 应发送 update_name 消息给房主
  const guestRoom = new P2PRoomClient({}, null, platform);
  const g = guestRoom as any;
  const guestSent: any[] = [];
  g.status = 'connected';
  g.isHost = false;
  g.hostConn = { open: true, send: (msg: any) => guestSent.push(msg) };
  guestRoom.setPlayerName('历下剑客');
  assert.deepEqual(guestSent, [{ type: 'update_name', name: '历下剑客' }]);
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
    districts.update(0.016, 1.5, 0, new THREE.Vector3(-762, 2, -243));
    living.update(0.016, 1.5, { pos: new THREE.Vector3(-762, 2, -243) }, true, 0);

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
      districts.update(0.016, 2.0, 0, new THREE.Vector3(-758, 2, -278));
      carouselRide.getSeatPose(0, p0);
      districts.update(0.016, 2.05, 0, new THREE.Vector3(-758, 2, -278));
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
    const r1 = registry.assignRider('p1', 'ferris_nw', -762, 2, -243);
    const r2 = registry.assignRider('p2', 'ferris_nw', -762, 2, -243);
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
    const runningBoard = registry.assignRider('late_rider', 'coaster_nw', -738, 4, -290);
    assert.equal(runningBoard.ok, false, 'Riders must not teleport into a running coaster');
    if (!runningBoard.ok) assert.match(runningBoard.reason, /返回站台/, 'Blocked coaster boarding should explain that riders need to wait');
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
    const deckSurf = refs.playground.queryMovingSurface(-758 + 4.0, 4.05, -278, 0);
    assert.ok(deckSurf && deckSurf.id === 'carousel_deck', 'Standing on carousel deck should return moving turntable surface');
    assert.ok(Math.abs(deckSurf.dYaw) > 0.005 && Math.hypot(deckSurf.dx, deckSurf.dz) > 0.01, 'Carousel turntable should carry player rotationally');
    const horsePose = createEmptySeatPose();
    refs.playground.carousel.getSeatWorldPose(0, horsePose);
    const horseSurf = refs.playground.queryMovingSurface(horsePose.x, horsePose.y + 0.05, horsePose.z, 0);
    assert.ok(horseSurf && horseSurf.id.startsWith('carousel_horse_'), 'Jumping onto a carousel horse should return horse moving surface');
    const autoSlideLane = refs.playground.findAutoSlideLane(-720 - 2.0, 10.2, -276 + 5.2);
    assert.equal(autoSlideLane, 0, 'Walking into top slide mouth should auto-trigger matching slide lane');
    for (let step = 0; step < 8; step++) {
      const stepX = -720 - 12.5 + step;
      const stepTopY = 3 + step;
      assert.equal(
        collider.collidesBox(stepX, stepTopY, -276, 0.38, 1.4),
        false,
        `Slide stair ${step + 1} must provide a clear 1m-high walkable tread`,
      );
      const stairPad = collider.getCanopyPadAt(stepX, -276, stepTopY, 0.24, 0.56);
      assert.ok(stairPad && Math.abs(stairPad.topY - stepTopY) < 0.01, `Slide stair ${step + 1} should keep the player aligned to its tread`);
    }
    assert.ok(collider.getCanopyPadAt(-654, -320, 27.6, 0.5, 0.6), 'Coaster peak track should have walkable canopy pad');

    // 彩虹滑滑梯多人并发滑行直至到达终点触发自动下梯
    const sl1 = registry.assignRider('s1', 'slide_nw', -720, 2, -276, 0);
    const sl2 = registry.assignRider('s2', 'slide_nw', -720, 2, -276, 2);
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

test('seamless multi-mode: coop armed sparring, live mode switch without match abort, and rides allowed in combat', () => {
  const fake = createFakePlatform(50000);
  let hubX = 0;
  let hubY = 2;
  let hubZ = 0;
  const registry = new PublicRideRegistry();
  registry.register({
    id: 'ferris_test',
    kind: 'ferris',
    name: '测试摩天轮',
    seatCount: 4,
    interactRadius: 18,
    supportsSeatSwitch: true,
    getInteractAnchor: (px, py, pz) => ({
      x: hubX,
      y: hubY,
      z: hubZ,
      dist: Math.hypot(px - hubX, py - hubY, pz - hubZ),
    }),
    getSeatPose: (_seat, out) => {
      out.x = hubX;
      out.y = hubY + 4;
      out.z = hubZ;
      out.yaw = 0;
      return true;
    },
    getExitPos: () => ({ x: hubX + 2, y: hubY, z: hubZ, yaw: 0 }),
  });

  const room = new P2PRoomClient({}, null, fake.platform);
  room.setRideHooks(registry);
  const r = room as any;
  r.status = 'connected';
  r.isHost = true;
  r.localPlayerId = 'host-1';
  r.config = { mode: 'coop_roam', teamSize: 2, matchDurationSec: 180, fillBots: false };

  const hostEnt = {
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
    rideId: null,
    rideSeatIndex: -1,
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
  };
  const guestEnt = {
    ...hostEnt,
    id: 'guest-1',
    name: '好友',
    isHost: false,
    z: 16,
    weaponId: null as 'spring_blaster' | null,
  };
  r.hostEntities.set('host-1', hostEnt);
  r.hostEntities.set('guest-1', guestEnt);
  room.startMatch();

  // 对齐开火方向 (+Z) 与测试摩天轮中心
  hostEnt.x = -217;
  hostEnt.y = sampleTerrain(-217, 260).height;
  hostEnt.z = 260;
  guestEnt.x = -217;
  guestEnt.y = sampleTerrain(-217, 276).height;
  guestEnt.z = 276;
  hubX = hostEnt.x;
  hubY = hostEnt.y;
  hubZ = hostEnt.z;

  // 1) 自由同游下空手好友 100% 免伤
  r.processAuthoritativeFire('host-1', hostEnt.x, hostEnt.y, hostEnt.z, 0, 'spring_blaster', 0);
  assert.equal(guestEnt.hp, 100, 'unarmed sightseer in coop_roam must remain immune');

  // 2) 好友拔枪后即可在自由同游/游乐场中友好切磋
  fake.advanceMs(300);
  guestEnt.weaponId = 'spring_blaster';
  r.processAuthoritativeFire('host-1', hostEnt.x, hostEnt.y, hostEnt.z, 0, 'spring_blaster', 0);
  assert.ok(guestEnt.hp < 100, 'armed players in coop_roam should be able to spar');

  // 3) 房主在局内实时切换至个人混战 (FFA)，对局不应因旧计时器归零而瞬间结束
  room.updateConfig({ mode: 'ffa' });
  room.update(1 / 60, {
    x: hostEnt.x,
    y: hostEnt.y,
    z: hostEnt.z,
    yaw: 0,
    vehicle: 'foot',
    skinId: 'summer_lotus',
    weaponId: 'spring_blaster',
  });
  assert.equal(r.phase, 'playing', 'switching coop_roam -> ffa live should keep match active');
  assert.ok(r.timeRemainingSec > 100, 'live combat switch should initialize match timer');

  // 4) 对战模式中依然允许登上游乐场设施边玩边打
  hubX = hostEnt.x;
  hubY = hostEnt.y;
  hubZ = hostEnt.z;
  room.requestBoardRide('ferris_test', 0);
  assert.equal(hostEnt.rideId, 'ferris_test', 'players should be allowed to board playground rides during combat');
});

test('room security & lifecycle: sanitizes malicious payloads, rate-limits fireworks, blocks unarmed fire, and ignores stale disconnect', () => {
  const fake = createFakePlatform();
  let fireworkCount = 0;
  let lastFwPos = { x: 0, y: 0, z: 0 };
  const room = new P2PRoomClient(
    {
      onFireworkCast: (_id, _tool, x, y, z) => {
        fireworkCount++;
        lastFwPos = { x, y, z };
      },
    },
    null,
    fake.platform,
  );
  const r = room as any;
  r.status = 'connected';
  r.isHost = true;
  r.phase = 'lobby';
  r.roomCode = 'SEC123';
  r.localPlayerId = 'host-1';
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
    boatStyle: 'rowboat',
    passengerOf: null,
    seatIndex: -1,
    rideId: null,
    rideSeatIndex: -1,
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
    lastSeenAt: 0,
    lastChatAt: 0,
    vehicleDamagedRatio: 1,
    vehicleDamagedAt: 0,
    botHomeX: 0,
    botHomeZ: 0,
    botPhase: 0,
    botFireCd: 0,
  });

  const makeConn = (peerId: string) => {
    const handlers = new Map<string, (...args: any[]) => void>();
    return {
      peer: peerId,
      open: true,
      send: () => {},
      close: () => {},
      on: (ev: string, fn: (...args: any[]) => void) => handlers.set(ev, fn),
      emit: (ev: string, ...args: any[]) => handlers.get(ev)?.(...args),
    };
  };

  // 1) 非法原型键/未知 weaponId/skinId 被清洗为安全值
  const conn1 = makeConn('guest-sec');
  r.setupHostGuestConnection(conn1);
  conn1.emit('data', {
    type: 'join',
    name: '访客',
    skinId: 'constructor',
    weaponId: '__proto__',
  });
  const ent = r.hostEntities.get('guest-sec');
  assert.equal(ent.skinId, 'summer_lotus');
  assert.equal(ent.weaponId, null);

  // 2) 空手免伤玩家在自由切磋中不可开火伤害他人
  ent.x = 0;
  ent.y = 2;
  ent.z = 8;
  r.processAuthoritativeFire('guest-sec', 0, 2, 8, Math.PI, 'spring_blaster', 0);
  assert.equal(r.hostEntities.get('host-1').hp, 100);

  // 3) 死亡态客端发来的 state 包不能把载具写回复活
  ent.alive = false;
  ent.vehicle = 'foot';
  ent.vehicleHp = 0;
  conn1.emit('data', {
    type: 'state',
    x: 0,
    y: 2,
    z: 8,
    yaw: 0,
    vehicle: 'car',
    skinId: 'toString',
    weaponId: 'invalid_gun',
  });
  assert.equal(ent.vehicle, 'foot');
  assert.equal(ent.vehicleHp, 0);
  assert.equal(ent.skinId, 'summer_lotus');
  assert.equal(ent.weaponId, null);

  // 4) firework_cast 坐标钳位与速率限制
  fake.advanceMs(500);
  conn1.emit('data', { type: 'firework_cast', tool: 'gatling', x: 99999, y: 9999, z: -99999, dx: 10, dy: 0, dz: 0, seed: 1 });
  conn1.emit('data', { type: 'firework_cast', tool: 'gatling', x: 0, y: 2, z: 0, dx: 0, dy: 1, dz: 0, seed: 2 });
  assert.equal(fireworkCount, 1, 'burst firework_cast within rate limit window must be throttled');
  assert.ok(lastFwPos.y <= 200 && Math.abs(lastFwPos.x) <= 2000);

  // 5) 客端重连替换连接后，旧连接迟到的 close 不得误踢重连玩家
  const conn2 = makeConn('guest-sec');
  r.setupHostGuestConnection(conn2);
  conn2.emit('data', { type: 'join', name: '访客', skinId: 'summer_lotus', weaponId: null });
  conn1.emit('close');
  assert.ok(r.hostEntities.has('guest-sec'), 'stale connection close must not evict reconnected guest');
  assert.equal(r.guestConns.get('guest-sec'), conn2);
});

function createControllablePlatform(startMs = 10000) {
  let nowMs = startMs;
  let nextId = 1;
  const timeouts = new Map<number, { at: number; fn: () => void }>();
  const visListeners = new Set<(hidden: boolean) => void>();
  const base = createFakePlatform(startMs);
  const platform = {
    ...base.platform,
    now: () => nowMs,
    setTimeout: (fn: () => void, ms: number) => {
      const id = nextId++;
      timeouts.set(id, { at: nowMs + ms, fn });
      return id;
    },
    clearTimeout: (id: number) => {
      timeouts.delete(id);
    },
    onVisibilityChange: (cb: (hidden: boolean) => void) => {
      visListeners.add(cb);
      return () => visListeners.delete(cb);
    },
  };
  const advanceAndRun = (ms: number) => {
    const target = nowMs + ms;
    while (true) {
      let earliestId: number | null = null;
      let earliestAt = Infinity;
      for (const [id, entry] of timeouts.entries()) {
        if (entry.at <= target && entry.at < earliestAt) {
          earliestAt = entry.at;
          earliestId = id;
        }
      }
      if (earliestId === null) break;
      const entry = timeouts.get(earliestId)!;
      timeouts.delete(earliestId);
      nowMs = entry.at;
      entry.fn();
    }
    nowMs = target;
  };
  const emitVisibility = (hidden: boolean) => {
    for (const cb of visListeners) cb(hidden);
  };
  return { platform, advanceAndRun, emitVisibility };
}

function createMockPeerHarness() {
  const createdPeers: any[] = [];
  class MockConn {
    peer: string;
    label?: string;
    metadata?: Record<string, unknown>;
    open = false;
    closed = false;
    sent: any[] = [];
    handlers = new Map<string, Array<(...args: any[]) => void>>();
    constructor(peerId: string, opts?: { label?: string; metadata?: Record<string, unknown> }) {
      this.peer = peerId;
      this.label = opts?.label;
      this.metadata = opts?.metadata;
    }
    on(ev: string, fn: (...args: any[]) => void) {
      const arr = this.handlers.get(ev) ?? [];
      arr.push(fn);
      this.handlers.set(ev, arr);
    }
    emit(ev: string, ...args: any[]) {
      if (ev === 'open') this.open = true;
      for (const fn of [...(this.handlers.get(ev) ?? [])]) fn(...args);
    }
    send(msg: any) {
      this.sent.push(msg);
    }
    close() {
      if (this.closed) return;
      this.closed = true;
      this.open = false;
    }
  }
  class MockPeer {
    id: string;
    options: any;
    destroyed = false;
    disconnected = false;
    reconnectCalls = 0;
    connections: MockConn[] = [];
    handlers = new Map<string, Array<(...args: any[]) => void>>();
    constructor(idOrOpts?: any, maybeOpts?: any) {
      if (typeof idOrOpts === 'string') {
        this.id = idOrOpts;
        this.options = maybeOpts ?? {};
      } else {
        this.id = `guest-${createdPeers.length + 1}`;
        this.options = idOrOpts ?? {};
      }
      createdPeers.push(this);
    }
    on(ev: string, fn: (...args: any[]) => void) {
      const arr = this.handlers.get(ev) ?? [];
      arr.push(fn);
      this.handlers.set(ev, arr);
    }
    emit(ev: string, ...args: any[]) {
      for (const fn of [...(this.handlers.get(ev) ?? [])]) fn(...args);
    }
    connect(targetId: string, opts?: { label?: string; metadata?: Record<string, unknown> }) {
      const conn = new MockConn(targetId, opts);
      this.connections.push(conn);
      return conn;
    }
    reconnect() {
      this.reconnectCalls++;
      this.disconnected = false;
    }
    destroy() {
      this.destroyed = true;
      this.disconnected = true;
    }
  }
  return { MockPeer: MockPeer as any, MockConn, createdPeers };
}

test('room createRoom: auto-retries transient signaling errors, resolves unavailable-id collision, and protects live room', async () => {
  const ctl = createControllablePlatform(10000);
  const harness = createMockPeerHarness();
  const room = new P2PRoomClient({}, null, ctl.platform, {}, async () => harness.MockPeer);
  const localState = {
    x: 0,
    y: 2,
    z: 0,
    yaw: 0,
    vehicle: 'foot' as const,
    skinId: 'summer_lotus' as const,
    weaponId: null,
  };

  room.createRoom('泉城房主', localState);
  await Promise.resolve();
  assert.equal(harness.createdPeers.length, 1);
  const firstPeer = harness.createdPeers[0];
  const firstCode = room.getSnapshot().roomCode;

  // 1) 首次建房遇到瞬时网络错误，应自动退避重试而非直接失败
  firstPeer.emit('error', { type: 'network' });
  assert.equal(room.getSnapshot().status, 'creating');
  ctl.advanceAndRun(900);
  await Promise.resolve();
  assert.equal(harness.createdPeers.length, 2);

  // 2) 重试时遇到房间码重号 unavailable-id，应自动换码并立刻重建
  const secondPeer = harness.createdPeers[1];
  secondPeer.emit('error', { type: 'unavailable-id' });
  await Promise.resolve();
  assert.equal(harness.createdPeers.length, 3);
  assert.notEqual(room.getSnapshot().roomCode, firstCode, 'roomCode should auto-rotate on unavailable-id');

  // 3) 第 3 次信令打开后建房成功
  const thirdPeer = harness.createdPeers[2];
  thirdPeer.emit('open', thirdPeer.id);
  assert.equal(room.getSnapshot().status, 'connected');
  assert.equal(room.getSnapshot().signalOnline, true);

  // 4) 建房成功后发生切后台信令断线 + unavailable-id / webrtc 错误，绝不可解散现有房间！
  thirdPeer.disconnected = true;
  thirdPeer.emit('disconnected');
  thirdPeer.emit('error', { type: 'unavailable-id' });
  thirdPeer.emit('error', { type: 'webrtc' });
  assert.equal(room.getSnapshot().status, 'connected', 'connected host room must survive non-fatal PeerJS errors');
  ctl.advanceAndRun(3000);
  assert.ok(thirdPeer.reconnectCalls >= 1, 'host should automatically call peer.reconnect()');
});

test('room host two-phase guest timeout: allows slow ICE >8s before open, then enforces 8s join timeout after open', async () => {
  const ctl = createControllablePlatform(20000);
  const harness = createMockPeerHarness();
  const room = new P2PRoomClient({}, null, ctl.platform, {}, async () => harness.MockPeer);
  room.createRoom('房主', {
    x: 0,
    y: 2,
    z: 0,
    yaw: 0,
    vehicle: 'foot',
    skinId: 'summer_lotus',
    weaponId: null,
  });
  await Promise.resolve();
  const hostPeer = harness.createdPeers[0];
  hostPeer.emit('open', hostPeer.id);

  // 慢网 4G 好友：ICE 穿透花了 15 秒（>旧版 8 秒上限）才触发 open，房主不得提前关闭连接
  const slowConn = new harness.MockConn('guest-4g');
  hostPeer.emit('connection', slowConn);
  ctl.advanceAndRun(15000);
  assert.equal(slowConn.closed, false, 'host must not close pending guest connection during 15s ICE traversal');

  slowConn.emit('open');
  ctl.advanceAndRun(2000);
  slowConn.emit('data', { type: 'join', name: '慢网好友', skinId: 'summer_lotus', weaponId: null });
  assert.equal(slowConn.closed, false);
  assert.ok(slowConn.sent.some((m) => m.type === 'welcome'), 'slow ICE guest should receive welcome');

  // 另一个打开 DataChannel 但永不发 join 的异常连接，应在 open 后 8 秒被清理
  const zombieConn = new harness.MockConn('guest-zombie');
  hostPeer.emit('connection', zombieConn);
  zombieConn.emit('open');
  ctl.advanceAndRun(8500);
  assert.equal(zombieConn.closed, true, 'opened connection that never sends join should be closed after 8s');
});

test('room joinRoom: auto-retries peer-unavailable, falls back to TURN relay on ICE failure, measures RTT & auto-rejoins on drop', async () => {
  const ctl = createControllablePlatform(30000);
  const harness = createMockPeerHarness();
  const room = new P2PRoomClient({}, null, ctl.platform, {}, async () => harness.MockPeer);
  const localState = {
    x: 0,
    y: 2,
    z: 0,
    yaw: 0,
    vehicle: 'foot' as const,
    skinId: 'summer_lotus' as const,
    weaponId: null,
  };

  room.joinRoom('DMH777', '历下好友', localState);
  await Promise.resolve();
  const peer1 = harness.createdPeers[0];
  peer1.emit('open', peer1.id);
  assert.equal(peer1.connections.length, 1);

  // 1) 房主正在切微信回前台 -> 收到 peer-unavailable -> 自动等待 1.8s 后重连
  peer1.emit('error', { type: 'peer-unavailable' });
  assert.equal(room.getSnapshot().status, 'joining');
  ctl.advanceAndRun(1900);
  assert.equal(peer1.connections.length, 2, 'guest should auto-retry connect after peer-unavailable');

  // 2) 穿透失败 (iceStateChanged: failed) -> 自动切换 iceTransportPolicy: 'relay' 重建 Peer 重试
  const conn2 = peer1.connections[1];
  conn2.emit('iceStateChanged', 'failed');
  assert.equal(room.getSnapshot().status, 'joining');
  ctl.advanceAndRun(1000);
  await Promise.resolve();
  assert.equal(harness.createdPeers.length, 2);
  const relayPeer = harness.createdPeers[1];
  assert.equal(relayPeer.options?.config?.iceTransportPolicy, 'relay', 'ICE retry should switch to TURN relay fallback');

  // 3) 中继建连成功并完成 welcome + pong RTT 测量
  relayPeer.emit('open', relayPeer.id);
  const relayConn = relayPeer.connections[0];
  relayConn.emit('open');
  assert.ok(relayConn.sent.some((m: { type?: string }) => m.type === 'join'));
  relayConn.emit('data', {
    type: 'welcome',
    playerId: relayPeer.id,
    roomCode: 'DMH777',
    phase: 'lobby',
    config: { mode: 'coop_roam', teamSize: 4, fillBots: false, matchDurationSec: 180 },
    members: [],
  });
  assert.equal(room.getSnapshot().status, 'connected');
  const pingMsg = relayConn.sent.find((m: { type?: string }) => m.type === 'ping');
  assert.ok(pingMsg, 'guest should send initial ping upon welcome');
  ctl.advanceAndRun(45);
  relayConn.emit('data', { type: 'pong', t: pingMsg.t });
  assert.equal(room.getSnapshot().rttMs, 45);

  // 4) 局内网络瞬断（非 room_closed）触发自动重连而非直接踢出
  relayConn.emit('close');
  assert.equal(room.getSnapshot().status, 'joining');
  assert.equal(room.getSnapshot().connectStage, 'reconnecting');
  ctl.advanceAndRun(1300);
  await Promise.resolve();
  assert.equal(harness.createdPeers.length, 3, 'guest should automatically attempt rejoin after unexpected disconnect');
});

test('room host visibility recovery: grants grace period to connected guests when host returns from background', async () => {
  const ctl = createControllablePlatform(50000);
  const harness = createMockPeerHarness();
  const room = new P2PRoomClient({}, null, ctl.platform, {}, async () => harness.MockPeer);
  const state = {
    x: 0,
    y: 2,
    z: 0,
    yaw: 0,
    vehicle: 'foot' as const,
    skinId: 'summer_lotus' as const,
    weaponId: null,
  };
  room.createRoom('房主', state);
  await Promise.resolve();
  const hostPeer = harness.createdPeers[0];
  hostPeer.emit('open', hostPeer.id);

  const guestConn = new harness.MockConn('guest-bg');
  hostPeer.emit('connection', guestConn);
  guestConn.emit('open');
  guestConn.emit('data', { type: 'join', name: '同游好友', skinId: 'summer_lotus', weaponId: null });
  assert.equal(room.getSnapshot().members.length, 2);

  // 房主切去微信发链接 50 秒（超过 45s 离线阈值），切回前台后应自动续期而不误踢已在线好友
  ctl.advanceAndRun(50000);
  ctl.emitVisibility(false);
  room.update(0.06, state);
  assert.equal(room.getSnapshot().members.length, 2, 'host returning from background must not falsely evict connected guests');
});

test('room security & sync hardening: failConnection clears passenger/ride, table state resets cleanly, cooldown & velocity anti-cheat', () => {
  const fake = createFakePlatform(60000);
  const passengerEvents: Array<string | null> = [];
  const rideEvents: Array<string | null> = [];
  const snapshotCounts: number[] = [];
  const tableStateEvents: Array<{ game: unknown; state: unknown }> = [];

  const room = new P2PRoomClient(
    {
      onPassengerSync: (info) => passengerEvents.push(info.driverId),
      onRideSync: (info) => rideEvents.push(info.rideId),
      onWorldSnapshot: (entities) => snapshotCounts.push(entities.length),
      onTableStateSync: (payload) => tableStateEvents.push({ game: payload.game, state: payload.state }),
    },
    null,
    fake.platform,
  );
  const r = room as any;

  // 1) 客机作为乘客/乘坐公共设施时掉线（failConnection），必须彻底解除载具与设施软锁并清空远端实体
  r.status = 'connected';
  r.isHost = false;
  r.localPassengerOf = 'driver-host';
  r.localRideId = 'ferris_nw';
  r.failConnection('连接中断');
  assert.equal(r.localPassengerOf, null);
  assert.equal(r.localRideId, null);
  assert.deepEqual(passengerEvents, [null]);
  assert.deepEqual(rideEvents, [null]);
  assert.deepEqual(snapshotCounts, [0]);

  // 2) 房主切换棋牌时清理旧 tableRawState，且 pushHostTableState 广播时不反向重入房主自身 onTableStateSync
  r.status = 'connected';
  r.isHost = true;
  r.localPlayerId = 'host-1';
  r.phase = 'playing';
  r.config = { mode: 'ffa', teamSize: 2, matchDurationSec: 180, fillBots: false };
  r.tableGameKind = 'xiangqi';
  r.tableRawState = { kind: 'xiangqi', stale: true };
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
    vx: 0,
    vy: 0,
    vz: 0,
    vehicle: 'foot',
    passengerOf: null,
    seatIndex: -1,
    vehicleHp: 0,
    vehicleMaxHp: 0,
    rideId: null,
    rideSeatIndex: -1,
    skinId: 'summer_lotus',
    weaponId: 'quehua_bow',
    hp: 100,
    maxHp: 100,
    alive: true,
    kills: 0,
    deaths: 0,
    respawnTimer: 0,
    respawnAt: 0,
    lastFireAt: 0,
    nextFireAllowedAt: 0,
    botHomeX: 0,
    botHomeZ: 0,
    botPhase: 0,
    botFireCd: 0,
  });

  room.requestTableLaunch('gomoku');
  assert.equal(r.tableRawState, null, 'switching tabletop game must discard previous game raw state');

  tableStateEvents.length = 0;
  room.pushHostTableState({ kind: 'gomoku', board: [] }, 'gomoku');
  assert.equal(tableStateEvents.length, 0, 'pushHostTableState must not re-invoke host onTableStateSync');

  // 3) 跨武器冷却绕过拦截：射出长冷却 quehua_bow (560ms) 后 200ms 切 spring_blaster (220ms) 必须被拒
  r.processAuthoritativeFire('host-1', 0, 2, 0, 0, 'quehua_bow', 0);
  const bowFireAt = r.hostEntities.get('host-1').lastFireAt;
  assert.equal(bowFireAt, fake.platform.now());
  fake.advanceMs(250);
  r.processAuthoritativeFire('host-1', 0, 2, 0, 0, 'spring_blaster', 0);
  assert.equal(
    r.hostEntities.get('host-1').lastFireAt,
    bowFireAt,
    'switching to faster weapon must not bypass previous weapon recovery cooldown',
  );

  // 4) 房主处理客机恶意畸形包与伪造速度：不崩溃，且速度按位移除以时间差计算而非轻信客机 vx
  const fakeConn = {
    peer: 'guest-sec',
    open: true,
    sent: [] as any[],
    send(msg: any) {
      this.sent.push(msg);
    },
    close() {},
  };
  r.handleClientMessage(fakeConn, { type: 'join', name: '访客', skinId: 'summer_lotus', weaponId: 'spring_blaster' });
  const guestEntity = r.hostEntities.get('guest-sec');
  assert.ok(guestEntity);
  assert.doesNotThrow(() => {
    r.handleClientMessage(fakeConn, { type: 'table_action', move: null });
    r.handleClientMessage(fakeConn, { type: 'state', x: 5, y: 2, z: 0, yaw: 0, vx: 9999, vy: 9999, vz: 9999, vehicle: 'foot', skinId: 'summer_lotus', weaponId: 'spring_blaster' });
  });
  fake.advanceMs(100);
  r.handleClientMessage(fakeConn, { type: 'state', x: 6, y: 2, z: 0, yaw: 0, vx: 9999, vy: 0, vz: 0, vehicle: 'foot', skinId: 'summer_lotus', weaponId: 'spring_blaster' });
  assert.ok(Math.abs(guestEntity.vx) < 25, `host-derived vx must ignore spoofed client velocity 9999, got ${guestEntity.vx}`);
});

test('p2p binary protocol: compact round-trip for client state & world_snapshot with worldRides, plus malformed frame protection', () => {
  const stateMsg = {
    type: 'state' as const,
    x: 123.45,
    y: 12.75,
    z: -345.6,
    yaw: 1.571,
    vx: 8.5,
    vy: -1.2,
    vz: 3.4,
    vehicle: 'heli' as const,
    boatStyle: 'swan' as const,
    skinId: 'winter_snow' as const,
    weaponId: 'quehua_bow' as const,
    fireworkId: 'gatling' as const,
    sitting: true,
    emote: 'cheer' as const,
  };
  const stateBin = encodeClientStateBinary(stateMsg);
  assert.equal(stateBin.byteLength, 37, 'binary client state frame must stay compact at 37 bytes');
  assert.ok(stateBin.byteLength < JSON.stringify(stateMsg).length * 0.3, 'binary state must save >70% bytes vs JSON');
  assert.equal(isBinaryP2PFrame(stateBin), true);
  const decodedState = decodeBinaryP2PFrame(stateBin);
  assert.ok(decodedState && decodedState.type === 'state');
  assert.ok(Math.abs(decodedState.x - stateMsg.x) < 1e-3);
  assert.ok(Math.abs(decodedState.z - stateMsg.z) < 1e-3);
  assert.equal(decodedState.vehicle, 'heli');
  assert.equal(decodedState.boatStyle, 'swan');
  assert.equal(decodedState.skinId, 'winter_snow');
  assert.equal(decodedState.weaponId, 'quehua_bow');
  assert.equal(decodedState.fireworkId, 'gatling');
  assert.equal(decodedState.sitting, true);
  assert.equal(decodedState.emote, 'cheer');

  const snapMsg = {
    type: 'world_snapshot' as const,
    redScore: 14,
    blueScore: 11,
    timeRemainingSec: 94.5,
    entities: [
      {
        id: 'host-1',
        name: '明湖房主',
        isBot: false,
        team: 'red' as const,
        x: 10.5,
        y: 2.25,
        z: -42.5,
        yaw: 0.75,
        vx: 2.5,
        vy: 0,
        vz: -1.5,
        vehicle: 'boat' as const,
        boatStyle: 'swan' as const,
        passengerOf: null,
        seatIndex: -1,
        rideId: null,
        rideSeatIndex: -1,
        vehicleHp: 115,
        vehicleMaxHp: 120,
        skinId: 'spring_willow' as const,
        weaponId: 'spring_blaster' as const,
        fireworkId: null,
        sitting: false,
        emote: 'wave' as const,
        hp: 96,
        maxHp: 100,
        alive: true,
        kills: 4,
        deaths: 1,
      },
      {
        id: 'guest-2',
        name: '泉城游侠',
        isBot: false,
        team: 'blue' as const,
        x: -180,
        y: 18,
        z: 65,
        yaw: -1.2,
        vx: 0,
        vy: 0,
        vz: 0,
        vehicle: 'coaster' as const,
        boatStyle: 'rowboat' as const,
        passengerOf: 'host-1',
        seatIndex: 1,
        rideId: 'coaster_nw',
        rideSeatIndex: 3,
        vehicleHp: 0,
        vehicleMaxHp: 0,
        skinId: 'autumn_maple' as const,
        weaponId: null,
        fireworkId: 'sparkler' as const,
        sitting: true,
        emote: null,
        hp: 100,
        maxHp: 100,
        alive: true,
        kills: 2,
        deaths: 3,
      },
    ],
    worldRides: {
      simTime: 42.25,
      coaster: { phase: 'running' as const, phaseTime: 5.5, trackDist: 128.5, speed: 24.5 },
      buses: [
        { id: 0, dist: 310.5, speed: 6.2, braking: false },
        { id: 1, dist: 812.25, speed: 0, braking: true },
      ],
    },
  };
  const snapBin = encodeWorldSnapshotBinary(snapMsg);
  assert.ok(snapBin.byteLength < JSON.stringify(snapMsg).length * 0.45, 'binary snapshot must significantly beat JSON size');
  const decodedSnap = decodeBinaryP2PFrame(snapBin);
  assert.ok(decodedSnap && decodedSnap.type === 'world_snapshot');
  assert.equal(decodedSnap.redScore, 14);
  assert.equal(decodedSnap.blueScore, 11);
  assert.equal(decodedSnap.entities.length, 2);
  assert.equal(decodedSnap.entities[0].name, '明湖房主');
  assert.equal(decodedSnap.entities[1].rideId, 'coaster_nw');
  assert.equal(decodedSnap.entities[1].rideSeatIndex, 3);
  assert.equal(decodedSnap.entities[1].passengerOf, 'host-1');
  assert.equal(decodedSnap.worldRides?.coaster?.phase, 'running');
  assert.equal(decodedSnap.worldRides?.buses?.length, 2);
  assert.equal(decodedSnap.worldRides?.buses?.[1].braking, true);

  // 畸形与截断帧均须静默返回 null
  assert.equal(decodeBinaryP2PFrame(new ArrayBuffer(2)), null);
  assert.equal(decodeBinaryP2PFrame(snapBin.slice(0, 20)), null);
  assert.equal(decodeBinaryP2PFrame(new Uint8Array([0, 0, 1, 1, 0, 0])), null);
});

test('p2p dual-channel unreliable binary transport & graceful host migration', async () => {
  const ctl = createControllablePlatform(70000);
  const harness = createMockPeerHarness();
  const hostRoom = new P2PRoomClient({}, null, ctl.platform, {}, async () => harness.MockPeer);
  const localState = {
    x: 10,
    y: 2,
    z: 20,
    yaw: 0.5,
    vehicle: 'foot' as const,
    skinId: 'summer_lotus' as const,
    weaponId: null,
  };

  hostRoom.createRoom('老房主', localState);
  await Promise.resolve();
  const hostPeer = harness.createdPeers[0];
  hostPeer.emit('open', hostPeer.id);
  const roomCode = hostRoom.getSnapshot().roomCode;

  // 2 位客机入房：guest-a 开通 dmh_fast 二进制通道，guest-b 仅走 JSON 兜底
  const ctrlA = new harness.MockConn('guest-a');
  const ctrlB = new harness.MockConn('guest-b');
  hostPeer.emit('connection', ctrlA);
  ctrlA.emit('open');
  ctrlA.emit('data', { type: 'join', name: '接班游侠', skinId: 'spring_willow', weaponId: null });

  hostPeer.emit('connection', ctrlB);
  ctrlB.emit('open');
  ctrlB.emit('data', { type: 'join', name: '观景好友', skinId: 'autumn_maple', weaponId: null });

  const fastA = new harness.MockConn('guest-a', { label: 'dmh_fast', metadata: { channel: 'fast' } });
  hostPeer.emit('connection', fastA);
  fastA.emit('open');
  assert.equal(hostRoom.getSnapshot().fastChannelActive, true);

  // guest-a 通过 dmh_fast 发送二进制 state 包，房主正确解码更新位置
  fastA.emit(
    'data',
    encodeClientStateBinary({
      type: 'state',
      x: 42.5,
      y: 3.0,
      z: -15.5,
      yaw: 1.1,
      vx: 0,
      vy: 0,
      vz: 0,
      vehicle: 'car',
      boatStyle: 'rowboat',
      skinId: 'spring_willow',
      weaponId: null,
      fireworkId: null,
      sitting: false,
      emote: null,
    }),
  );
  const entA = (hostRoom as any).hostEntities.get('guest-a');
  assert.ok(Math.abs(entA.x - 42.5) < 1e-2, 'host must apply binary state frames from dmh_fast');
  assert.equal(entA.vehicle, 'car');

  // 房主广播快照：guest-a 在 dmh_fast 收到二进制 ArrayBuffer，guest-b 在 ctrlB 收到 JSON 兜底
  ctrlA.sent.length = 0;
  ctrlB.sent.length = 0;
  fastA.sent.length = 0;
  ctl.advanceAndRun(60);
  hostRoom.update(0.06, localState);
  assert.ok(fastA.sent.some((f) => f instanceof ArrayBuffer && isBinaryP2PFrame(f)), 'fast-channel guest receives binary snapshot');
  assert.equal(ctrlA.sent.some((m) => m?.type === 'world_snapshot'), false, 'fast-channel guest skips redundant JSON snapshot');
  assert.ok(ctrlB.sent.some((m) => m?.type === 'world_snapshot'), 'legacy/single-channel guest falls back to JSON snapshot');

  // 棋牌进行中，老房主主动离房触发平滑房主迁移：仅接班人 guest-a 收到完整 tableRawState，guest-b 不泄密
  hostRoom.requestTableLaunch('doudizhu');
  hostRoom.pushHostTableState({ kind: 'doudizhu', secretDeck: [1, 2, 3] }, 'doudizhu');
  assert.equal(selectHostMigrationSuccessor(hostRoom.getSnapshot().members)?.id, 'guest-a');
  ctrlA.sent.length = 0;
  ctrlB.sent.length = 0;
  hostRoom.leaveRoom(true);

  const migA = ctrlA.sent.find((m) => m?.type === 'host_migrate');
  const migB = ctrlB.sent.find((m) => m?.type === 'host_migrate');
  assert.ok(migA && migB, 'both guests should receive host_migrate instead of room_closed');
  assert.equal(migA.payload.nextHostId, 'guest-a');
  assert.deepEqual(migA.payload.tableRawState, { kind: 'doudizhu', secretDeck: [1, 2, 3] });
  assert.equal(migB.payload.tableRawState, undefined, 'non-successor guest must not receive raw private table state');

  // 模拟接班人 guest-a 收到 host_migrate：保留原房间码，遇到 unavailable-id 重试而不换码，成功后无缝接管！
  const guestARoom = new P2PRoomClient({}, null, ctl.platform, {}, async () => harness.MockPeer);
  (guestARoom as any).status = 'connected';
  (guestARoom as any).isHost = false;
  (guestARoom as any).localPlayerId = 'guest-a';
  (guestARoom as any).roomCode = roomCode;
  (guestARoom as any).handleHostMessage(migA);

  assert.equal(guestARoom.getSnapshot().isHost, true);
  assert.equal(guestARoom.getSnapshot().roomCode, roomCode);
  assert.equal(guestARoom.getSnapshot().hostMigratedCount, 1);

  const peersBefore = harness.createdPeers.length;
  ctl.advanceAndRun(400);
  await Promise.resolve();
  assert.equal(harness.createdPeers.length, peersBefore + 1);
  const migPeer1 = harness.createdPeers[peersBefore];
  // 模拟旧房主 PeerID 尚未释放 -> 必须保留原房间码延迟重试，绝不换码
  migPeer1.emit('error', { type: 'unavailable-id' });
  assert.equal(guestARoom.getSnapshot().roomCode, roomCode, 'host migration must preserve original roomCode on unavailable-id');
  ctl.advanceAndRun(650);
  await Promise.resolve();
  const migPeer2 = harness.createdPeers[peersBefore + 1];
  migPeer2.emit('open', migPeer2.id);

  assert.equal(guestARoom.getSnapshot().status, 'connected');
  assert.equal(guestARoom.getSnapshot().isHost, true);
  assert.equal(guestARoom.getSnapshot().roomCode, roomCode);
  assert.deepEqual((guestARoom as any).tableRawState, { kind: 'doudizhu', secretDeck: [1, 2, 3] });

  // 模拟非接班人 guest-b 收到 host_migrate：切入重连状态并自动连向原房间码新房主
  const guestBRoom = new P2PRoomClient({}, null, ctl.platform, {}, async () => harness.MockPeer);
  (guestBRoom as any).status = 'connected';
  (guestBRoom as any).isHost = false;
  (guestBRoom as any).localPlayerId = 'guest-b';
  (guestBRoom as any).roomCode = roomCode;
  (guestBRoom as any).handleHostMessage(migB);

  assert.equal(guestBRoom.getSnapshot().isHost, false);
  assert.equal(guestBRoom.getSnapshot().status, 'joining');
  assert.equal(guestBRoom.getSnapshot().connectStage, 'reconnecting');
  const peersBeforeB = harness.createdPeers.length;
  ctl.advanceAndRun(1500);
  await Promise.resolve();
  assert.equal(harness.createdPeers.length, peersBeforeB + 1, 'non-successor guest should reconnect to migrated host');
});

import {
  SEASON_SKINS,
  WEAPON_CATALOG,
  type BoatStyle,
  type ClientToHostMsg,
  type EmoteId,
  type EquippedFireworkId,
  type EquippedWeaponId,
  type HostToClientMsg,
  type NetEntitySnapshot,
  type SkinId,
  type SyncedBusState,
  type SyncedCoasterState,
  type TeamId,
  type VehicleMode,
  type WeaponId,
  type WorldRidesSyncState,
} from '@daminghu/shared';

const MAGIC_0 = 0x44; // 'D'
const MAGIC_1 = 0x4d; // 'M'
const PROTOCOL_VERSION = 1;
const MSG_CLIENT_STATE = 1;
const MSG_WORLD_SNAPSHOT = 2;

const MAX_BINARY_ENTITIES = 24;
const MAX_BINARY_BUSES = 16;
const MAX_STR_BYTES = 128;

const VEHICLES: readonly VehicleMode[] = [
  'foot',
  'car',
  'moto',
  'heli',
  'parachute',
  'boat',
  'bus',
  'ferris',
  'cruise',
  'swim',
  'carousel',
  'coaster',
  'slide',
  'pirate',
  'swing',
];
const VEHICLE_TO_IDX = new Map<VehicleMode, number>(VEHICLES.map((v, i) => [v, i]));

const SKINS: readonly SkinId[] = SEASON_SKINS.map((s) => s.id);
const SKIN_TO_IDX = new Map<SkinId, number>(SKINS.map((s, i) => [s, i]));

const WEAPONS: readonly EquippedWeaponId[] = [null, ...WEAPON_CATALOG.map((w) => w.id as WeaponId)];
const WEAPON_TO_IDX = new Map<EquippedWeaponId, number>(WEAPONS.map((w, i) => [w, i]));

const FIREWORKS: readonly EquippedFireworkId[] = [null, 'gatling', 'sparkler', 'mortar', 'fountain'];
const FIREWORK_TO_IDX = new Map<EquippedFireworkId, number>(FIREWORKS.map((f, i) => [f, i]));

const EMOTES: readonly (EmoteId | null)[] = [null, 'wave', 'cheer', 'clap', 'meditate'];
const EMOTE_TO_IDX = new Map<EmoteId | null, number>(EMOTES.map((e, i) => [e, i]));

const TEAMS: readonly TeamId[] = ['none', 'red', 'blue'];
const TEAM_TO_IDX = new Map<TeamId, number>(TEAMS.map((t, i) => [t, i]));

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export type BinaryClientStateMsg = Extract<ClientToHostMsg, { type: 'state' }>;
export type BinaryWorldSnapshotMsg = Extract<HostToClientMsg, { type: 'world_snapshot' }>;
export type DecodedBinaryP2PMsg = BinaryClientStateMsg | BinaryWorldSnapshotMsg;

function toUint8View(raw: unknown): Uint8Array | null {
  if (raw instanceof ArrayBuffer) return new Uint8Array(raw);
  if (ArrayBuffer.isView(raw)) {
    return new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
  }
  return null;
}

export function isBinaryP2PFrame(raw: unknown): boolean {
  const bytes = toUint8View(raw);
  return (
    bytes !== null &&
    bytes.byteLength >= 4 &&
    bytes[0] === MAGIC_0 &&
    bytes[1] === MAGIC_1 &&
    bytes[2] === PROTOCOL_VERSION
  );
}

/**
 * 编码客机高频位置同步包（定长 37 字节，相较 JSON 节省 ~82% 带宽且零字符串序列化开销）。
 */
export function encodeClientStateBinary(msg: BinaryClientStateMsg): ArrayBuffer {
  const buf = new ArrayBuffer(37);
  const view = new DataView(buf);
  view.setUint8(0, MAGIC_0);
  view.setUint8(1, MAGIC_1);
  view.setUint8(2, PROTOCOL_VERSION);
  view.setUint8(3, MSG_CLIENT_STATE);

  view.setFloat32(4, msg.x, true);
  view.setFloat32(8, msg.y, true);
  view.setFloat32(12, msg.z, true);
  view.setFloat32(16, msg.yaw, true);
  view.setFloat32(20, msg.vx ?? 0, true);
  view.setFloat32(24, msg.vy ?? 0, true);
  view.setFloat32(28, msg.vz ?? 0, true);

  view.setUint8(32, VEHICLE_TO_IDX.get(msg.vehicle) ?? 0);
  view.setUint8(33, SKIN_TO_IDX.get(msg.skinId) ?? 0);
  view.setUint8(34, WEAPON_TO_IDX.get(msg.weaponId) ?? 0);
  const fwIdx = FIREWORK_TO_IDX.get(msg.fireworkId ?? null) ?? 0;
  const emIdx = EMOTE_TO_IDX.get(msg.emote ?? null) ?? 0;
  view.setUint8(35, (fwIdx & 0x0f) | ((emIdx & 0x0f) << 4));
  const flags = (msg.sitting ? 1 : 0) | (msg.boatStyle === 'swan' ? 2 : 0);
  view.setUint8(36, flags);
  return buf;
}

function encodeShortString(str: string | null | undefined): Uint8Array {
  if (!str) return EMPTY_BYTES;
  const encoded = encoder.encode(str);
  return encoded.byteLength > MAX_STR_BYTES ? encoded.subarray(0, MAX_STR_BYTES) : encoded;
}

const EMPTY_BYTES = new Uint8Array(0);

/**
 * 编码房主 20Hz 全场世界快照（紧凑二进制流，相较 8 人 JSON 快照节省 ~75-80% 流量）。
 */
export function encodeWorldSnapshotBinary(msg: BinaryWorldSnapshotMsg): ArrayBuffer {
  const count = Math.min(msg.entities.length, MAX_BINARY_ENTITIES);
  const strChunks: Array<[Uint8Array, Uint8Array, Uint8Array, Uint8Array]> = new Array(count);
  let totalBytes = 14; // header(4) + red(2) + blue(2) + time(4) + entityCount(1) + ridesFlags(1)

  for (let i = 0; i < count; i++) {
    const e = msg.entities[i];
    const idB = encodeShortString(e.id);
    const nameB = encodeShortString(e.name);
    const passB = encodeShortString(e.passengerOf);
    const rideB = encodeShortString(e.rideId);
    strChunks[i] = [idB, nameB, passB, rideB];
    // 4 length bytes + string payloads + 47 fixed numeric/flag bytes
    totalBytes += 4 + idB.byteLength + nameB.byteLength + passB.byteLength + rideB.byteLength + 47;
  }

  const worldRides = msg.worldRides;
  const hasRides = !!worldRides && Number.isFinite(worldRides.simTime);
  const hasCoaster = !!(hasRides && worldRides?.coaster);
  const buses = hasRides && Array.isArray(worldRides?.buses)
    ? worldRides!.buses.slice(0, MAX_BINARY_BUSES)
    : [];
  if (hasRides) {
    totalBytes += 4; // simTime float32
    if (hasCoaster) totalBytes += 13; // phase(1) + phaseTime(4) + trackDist(4) + speed(4)
    totalBytes += buses.length * 10; // id(1) + braking(1) + dist(4) + speed(4)
  }

  const buf = new ArrayBuffer(totalBytes);
  const view = new DataView(buf);
  const bytes = new Uint8Array(buf);

  view.setUint8(0, MAGIC_0);
  view.setUint8(1, MAGIC_1);
  view.setUint8(2, PROTOCOL_VERSION);
  view.setUint8(3, MSG_WORLD_SNAPSHOT);
  view.setInt16(4, Math.max(-32768, Math.min(32767, Math.round(msg.redScore))), true);
  view.setInt16(6, Math.max(-32768, Math.min(32767, Math.round(msg.blueScore))), true);
  view.setFloat32(8, Number.isFinite(msg.timeRemainingSec) ? msg.timeRemainingSec : 0, true);
  view.setUint8(12, count);
  const ridesFlags = (hasRides ? 1 : 0) | (hasCoaster ? 2 : 0) | ((buses.length & 0x1f) << 2);
  view.setUint8(13, ridesFlags);

  let off = 14;
  const writeStr = (chunk: Uint8Array) => {
    view.setUint8(off++, chunk.byteLength);
    if (chunk.byteLength > 0) {
      bytes.set(chunk, off);
      off += chunk.byteLength;
    }
  };

  for (let i = 0; i < count; i++) {
    const e = msg.entities[i];
    const [idB, nameB, passB, rideB] = strChunks[i];
    writeStr(idB);
    writeStr(nameB);
    writeStr(passB);
    writeStr(rideB);

    view.setFloat32(off, e.x, true); off += 4;
    view.setFloat32(off, e.y, true); off += 4;
    view.setFloat32(off, e.z, true); off += 4;
    view.setFloat32(off, e.yaw, true); off += 4;
    view.setFloat32(off, e.vx ?? 0, true); off += 4;
    view.setFloat32(off, e.vy ?? 0, true); off += 4;
    view.setFloat32(off, e.vz ?? 0, true); off += 4;

    view.setUint16(off, Math.max(0, Math.min(65535, Math.round(e.hp))), true); off += 2;
    view.setUint16(off, Math.max(0, Math.min(65535, Math.round(e.maxHp))), true); off += 2;
    view.setUint16(off, Math.max(0, Math.min(65535, Math.round(e.vehicleHp))), true); off += 2;
    view.setUint16(off, Math.max(0, Math.min(65535, Math.round(e.vehicleMaxHp))), true); off += 2;
    view.setUint16(off, Math.max(0, Math.min(65535, Math.round(e.kills))), true); off += 2;
    view.setUint16(off, Math.max(0, Math.min(65535, Math.round(e.deaths))), true); off += 2;

    view.setInt8(off++, Math.max(-128, Math.min(127, Math.round(e.seatIndex))));
    view.setInt8(off++, Math.max(-128, Math.min(127, Math.round(e.rideSeatIndex ?? -1))));

    view.setUint8(off++, VEHICLE_TO_IDX.get(e.vehicle) ?? 0);
    view.setUint8(off++, SKIN_TO_IDX.get(e.skinId) ?? 0);
    view.setUint8(off++, WEAPON_TO_IDX.get(e.weaponId) ?? 0);
    const fwIdx = FIREWORK_TO_IDX.get(e.fireworkId ?? null) ?? 0;
    const emIdx = EMOTE_TO_IDX.get(e.emote ?? null) ?? 0;
    view.setUint8(off++, (fwIdx & 0x0f) | ((emIdx & 0x0f) << 4));

    const teamBits = (TEAM_TO_IDX.get(e.team) ?? 0) & 0x03;
    const flags =
      teamBits |
      (e.isBot ? 4 : 0) |
      (e.alive ? 8 : 0) |
      (e.sitting ? 16 : 0) |
      (e.boatStyle === 'swan' ? 32 : 0);
    view.setUint8(off++, flags);
  }

  if (hasRides && worldRides) {
    view.setFloat32(off, worldRides.simTime, true); off += 4;
    if (hasCoaster && worldRides.coaster) {
      const c = worldRides.coaster;
      view.setUint8(off++, c.phase === 'running' ? 1 : 0);
      view.setFloat32(off, c.phaseTime, true); off += 4;
      view.setFloat32(off, c.trackDist, true); off += 4;
      view.setFloat32(off, c.speed, true); off += 4;
    }
    for (let i = 0; i < buses.length; i++) {
      const b = buses[i];
      view.setUint8(off++, b.id & 0xff);
      view.setUint8(off++, b.braking ? 1 : 0);
      view.setFloat32(off, b.dist, true); off += 4;
      view.setFloat32(off, b.speed, true); off += 4;
    }
  }

  return buf;
}

/**
 * 解码二进制高频 P2P 帧，带严格边界检查与 NaN 过滤，永不因畸形截断包抛错。
 */
export function decodeBinaryP2PFrame(raw: unknown): DecodedBinaryP2PMsg | null {
  const bytes = toUint8View(raw);
  if (!bytes || bytes.byteLength < 4) return null;
  if (bytes[0] !== MAGIC_0 || bytes[1] !== MAGIC_1 || bytes[2] !== PROTOCOL_VERSION) return null;

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const msgType = bytes[3];

  if (msgType === MSG_CLIENT_STATE) {
    if (bytes.byteLength < 37) return null;
    const x = view.getFloat32(4, true);
    const y = view.getFloat32(8, true);
    const z = view.getFloat32(12, true);
    const yaw = view.getFloat32(16, true);
    const vx = view.getFloat32(20, true);
    const vy = view.getFloat32(24, true);
    const vz = view.getFloat32(28, true);
    if (
      !Number.isFinite(x) ||
      !Number.isFinite(y) ||
      !Number.isFinite(z) ||
      !Number.isFinite(yaw)
    ) {
      return null;
    }
    const vehicle = VEHICLES[view.getUint8(32)] ?? 'foot';
    const skinId = SKINS[view.getUint8(33)] ?? 'summer_lotus';
    const weaponId = WEAPONS[view.getUint8(34)] ?? null;
    const fxByte = view.getUint8(35);
    const fireworkId = (FIREWORKS[fxByte & 0x0f] ?? null) as EquippedFireworkId;
    const emote = (EMOTES[(fxByte >> 4) & 0x0f] ?? null) as EmoteId | null;
    const flags = view.getUint8(36);
    const boatStyle: BoatStyle = (flags & 2) !== 0 ? 'swan' : 'rowboat';

    return {
      type: 'state',
      x,
      y,
      z,
      yaw,
      vx: Number.isFinite(vx) ? vx : 0,
      vy: Number.isFinite(vy) ? vy : 0,
      vz: Number.isFinite(vz) ? vz : 0,
      vehicle,
      boatStyle,
      skinId,
      weaponId,
      fireworkId,
      sitting: (flags & 1) !== 0,
      emote,
    };
  }

  if (msgType === MSG_WORLD_SNAPSHOT) {
    if (bytes.byteLength < 14) return null;
    const redScore = view.getInt16(4, true);
    const blueScore = view.getInt16(6, true);
    const timeRemainingSec = view.getFloat32(8, true);
    const entityCount = view.getUint8(12);
    const ridesFlags = view.getUint8(13);
    if (entityCount > MAX_BINARY_ENTITIES || !Number.isFinite(timeRemainingSec)) return null;

    let off = 14;
    const readStr = (): string | null => {
      if (off >= bytes.byteLength) return null;
      const len = bytes[off++];
      if (len > MAX_STR_BYTES || off + len > bytes.byteLength) return null;
      if (len === 0) return '';
      const str = decoder.decode(bytes.subarray(off, off + len));
      off += len;
      return str;
    };

    const entities: NetEntitySnapshot[] = [];
    for (let i = 0; i < entityCount; i++) {
      const id = readStr();
      const name = readStr();
      const passStr = readStr();
      const rideStr = readStr();
      if (id === null || name === null || passStr === null || rideStr === null) return null;
      if (off + 47 > bytes.byteLength) return null;

      const x = view.getFloat32(off, true); off += 4;
      const y = view.getFloat32(off, true); off += 4;
      const z = view.getFloat32(off, true); off += 4;
      const yaw = view.getFloat32(off, true); off += 4;
      const vx = view.getFloat32(off, true); off += 4;
      const vy = view.getFloat32(off, true); off += 4;
      const vz = view.getFloat32(off, true); off += 4;

      const hp = view.getUint16(off, true); off += 2;
      const maxHp = view.getUint16(off, true); off += 2;
      const vehicleHp = view.getUint16(off, true); off += 2;
      const vehicleMaxHp = view.getUint16(off, true); off += 2;
      const kills = view.getUint16(off, true); off += 2;
      const deaths = view.getUint16(off, true); off += 2;

      const seatIndex = view.getInt8(off++);
      const rideSeatIndex = view.getInt8(off++);

      const vehicle = VEHICLES[view.getUint8(off++)] ?? 'foot';
      const skinId = SKINS[view.getUint8(off++)] ?? 'summer_lotus';
      const weaponId = WEAPONS[view.getUint8(off++)] ?? null;
      const fxByte = view.getUint8(off++);
      const fireworkId = (FIREWORKS[fxByte & 0x0f] ?? null) as EquippedFireworkId;
      const emote = (EMOTES[(fxByte >> 4) & 0x0f] ?? null) as EmoteId | null;

      const flags = view.getUint8(off++);
      const team = TEAMS[flags & 0x03] ?? 'none';

      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z) || !Number.isFinite(yaw)) {
        continue;
      }

      entities.push({
        id,
        name,
        isBot: (flags & 4) !== 0,
        team,
        x,
        y,
        z,
        yaw,
        vx: Number.isFinite(vx) ? vx : 0,
        vy: Number.isFinite(vy) ? vy : 0,
        vz: Number.isFinite(vz) ? vz : 0,
        vehicle,
        boatStyle: (flags & 32) !== 0 ? 'swan' : 'rowboat',
        passengerOf: passStr || null,
        seatIndex,
        rideId: rideStr || null,
        rideSeatIndex,
        vehicleHp,
        vehicleMaxHp,
        skinId,
        weaponId,
        fireworkId,
        sitting: (flags & 16) !== 0,
        emote,
        hp,
        maxHp,
        alive: (flags & 8) !== 0,
        kills,
        deaths,
      });
    }

    let worldRides: WorldRidesSyncState | undefined;
    if ((ridesFlags & 1) !== 0) {
      if (off + 4 > bytes.byteLength) return null;
      const simTime = view.getFloat32(off, true); off += 4;
      if (!Number.isFinite(simTime)) return null;

      let coaster: SyncedCoasterState | undefined;
      if ((ridesFlags & 2) !== 0) {
        if (off + 13 > bytes.byteLength) return null;
        const phase = view.getUint8(off++) === 1 ? 'running' : 'boarding';
        const phaseTime = view.getFloat32(off, true); off += 4;
        const trackDist = view.getFloat32(off, true); off += 4;
        const speed = view.getFloat32(off, true); off += 4;
        if (Number.isFinite(phaseTime) && Number.isFinite(trackDist) && Number.isFinite(speed)) {
          coaster = { phase, phaseTime, trackDist, speed };
        }
      }

      const busCount = (ridesFlags >> 2) & 0x1f;
      if (busCount > MAX_BINARY_BUSES || off + busCount * 10 > bytes.byteLength) return null;
      const buses: SyncedBusState[] = [];
      for (let i = 0; i < busCount; i++) {
        const id = view.getUint8(off++);
        const braking = view.getUint8(off++) !== 0;
        const dist = view.getFloat32(off, true); off += 4;
        const speed = view.getFloat32(off, true); off += 4;
        if (Number.isFinite(dist) && Number.isFinite(speed)) {
          buses.push({ id, dist, speed, braking });
        }
      }
      worldRides = {
        simTime,
        ...(buses.length > 0 ? { buses } : {}),
        ...(coaster ? { coaster } : {}),
      };
    }

    return {
      type: 'world_snapshot',
      entities,
      redScore,
      blueScore,
      timeRemainingSec,
      ...(worldRides ? { worldRides } : {}),
    };
  }

  return null;
}

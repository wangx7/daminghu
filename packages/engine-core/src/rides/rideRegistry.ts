import type { VehicleMode } from '@daminghu/shared';

export type PublicRideKind =
  | 'ferris'
  | 'carousel'
  | 'coaster'
  | 'slide'
  | 'pirate'
  | 'swing'
  | 'cruise'
  | 'bus';

export interface RideSeatPose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  roll: number;
  sitting: boolean;
  qx?: number;
  qy?: number;
  qz?: number;
  qw?: number;
}

export interface RideInteractMatch {
  ride: PublicRideProvider;
  x: number;
  y: number;
  z: number;
  dist: number;
  preferredSeat?: number;
  promptLabel: string;
  actionLabel: string;
}

export interface PublicRideProvider {
  id: string;
  kind: PublicRideKind;
  name: string;
  seatCount: number;
  interactRadius: number;
  /** Whether remote clients can snap directly from deterministic/synced local ride geometry */
  deterministicRemoteSnap?: boolean;
  supportsSeatSwitch?: boolean;
  supportsFirstPerson?: boolean;
  supportsLaunch?: boolean;
  canLaunchNow?(): boolean;
  canBoardNow?(seatIndex?: number): boolean;
  getBoardingBlockedReason?(): string;
  supportsBell?: boolean;
  getInteractAnchor(
    px: number,
    py: number,
    pz: number,
  ): {
    x: number;
    y: number;
    z: number;
    dist: number;
    preferredSeat?: number;
    promptLabel?: string;
    actionLabel?: string;
  } | null;
  getSeatPose(seatIndex: number, out: RideSeatPose): boolean;
  getSeatLabel?(seatIndex: number): string;
  getExitPos(
    seatIndex: number,
    currentPos: { x: number; y: number; z: number },
  ): { x: number; y: number; z: number; yaw?: number; swimming?: boolean };
  pickPreferredSeat?(
    occupied: ReadonlySet<number>,
    px: number,
    py: number,
    pz: number,
    preferredSeat?: number,
  ): number;
  getSpeed?(): number;
  isSeatFinished?(seatIndex: number): boolean;
  onSeatBoarded?(seatIndex: number, riderId: string): void;
  onSeatVacated?(seatIndex: number, riderId: string): void;
  onRideAction?(action: 'launch' | 'bell'): string | void;
  getStatusDetail?(seatIndex: number): string;
}

export function createEmptySeatPose(): RideSeatPose {
  return { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, sitting: true };
}

export function rideKindToVehicleMode(kind: PublicRideKind): VehicleMode {
  return kind;
}

/**
 * 统一公共乘骑注册表与多座位仲裁管理器（单机与 P2P 房主/客端共用）
 * 涵盖：大摩天轮、旋转木马、高空过山车、彩虹滑滑梯、明湖海盗船、双人秋千、明湖/鹊华画舫、泉水叮铛车。
 */
export class PublicRideRegistry {
  private providers = new Map<string, PublicRideProvider>();
  // rideId -> (seatIndex -> riderId)
  private occupancy = new Map<string, Map<number, string>>();
  // riderId -> { rideId, seatIndex }
  private riderSeat = new Map<string, { rideId: string; seatIndex: number }>();

  register(provider: PublicRideProvider) {
    this.providers.set(provider.id, provider);
    if (!this.occupancy.has(provider.id)) {
      this.occupancy.set(provider.id, new Map());
    }
  }

  unregister(rideId: string) {
    const seats = this.occupancy.get(rideId);
    if (seats) {
      for (const riderId of seats.values()) {
        this.riderSeat.delete(riderId);
      }
      this.occupancy.delete(rideId);
    }
    this.providers.delete(rideId);
  }

  clear() {
    this.providers.clear();
    this.occupancy.clear();
    this.riderSeat.clear();
  }

  get(rideId: string): PublicRideProvider | undefined {
    return this.providers.get(rideId);
  }

  getAll(): PublicRideProvider[] {
    return Array.from(this.providers.values());
  }

  getAllRiderIds(): string[] {
    return Array.from(this.riderSeat.keys());
  }

  getByKind(kind: PublicRideKind): PublicRideProvider[] {
    const list: PublicRideProvider[] = [];
    for (const r of this.providers.values()) {
      if (r.kind === kind) list.push(r);
    }
    return list;
  }

  getOccupiedSeats(rideId: string): ReadonlySet<number> {
    const m = this.occupancy.get(rideId);
    return m ? new Set(m.keys()) : new Set<number>();
  }

  getOccupantCount(rideId: string): number {
    return this.occupancy.get(rideId)?.size ?? 0;
  }

  getRiderAssignment(riderId: string): { rideId: string; seatIndex: number } | null {
    return this.riderSeat.get(riderId) ?? null;
  }

  /**
   * 为玩家分配指定公共设施的空座位（若已在其他设施自动释放旧位）
   */
  assignRider(
    riderId: string,
    rideId: string,
    px: number,
    py: number,
    pz: number,
    preferredSeat?: number,
  ): { ok: true; seatIndex: number } | { ok: false; reason: string } {
    const ride = this.providers.get(rideId);
    if (!ride) return { ok: false, reason: '设施暂不可用' };

    const existing = this.riderSeat.get(riderId);
    if (existing && existing.rideId === rideId) {
      return { ok: true, seatIndex: existing.seatIndex };
    }
    const seatMap = this.occupancy.get(rideId) ?? new Map<number, string>();
    this.occupancy.set(rideId, seatMap);
    const occupied = new Set<number>(seatMap.keys());

    let chosen = -1;
    if (
      typeof preferredSeat === 'number' &&
      Number.isInteger(preferredSeat) &&
      preferredSeat >= 0 &&
      preferredSeat < ride.seatCount &&
      !occupied.has(preferredSeat)
    ) {
      chosen = preferredSeat;
    } else if (ride.pickPreferredSeat) {
      chosen = ride.pickPreferredSeat(occupied, px, py, pz, preferredSeat);
    }
    if (chosen < 0 || chosen >= ride.seatCount || occupied.has(chosen)) {
      chosen = -1;
      for (let i = 0; i < ride.seatCount; i++) {
        if (!occupied.has(i)) {
          chosen = i;
          break;
        }
      }
    }
    if (chosen < 0) {
      return { ok: false, reason: `「${ride.name}」当前座位已满（${ride.seatCount}/${ride.seatCount}）` };
    }
    if (ride.canBoardNow && !ride.canBoardNow(chosen)) {
      return {
        ok: false,
        reason: ride.getBoardingBlockedReason?.() ?? `「${ride.name}」正在运行，请等待停靠后登乘`,
      };
    }
    if (existing) {
      this.removeRider(riderId);
    }

    seatMap.set(chosen, riderId);
    this.riderSeat.set(riderId, { rideId, seatIndex: chosen });
    ride.onSeatBoarded?.(chosen, riderId);
    return { ok: true, seatIndex: chosen };
  }

  /**
   * 强制同步某位玩家（含远端联机好友）的座位占用状态（供客端消费 world_snapshot / ride_sync）
   */
  forceSyncRider(riderId: string, rideId: string | null, seatIndex: number) {
    const prev = this.riderSeat.get(riderId);
    if (prev) {
      if (prev.rideId === rideId && prev.seatIndex === seatIndex) return;
      this.removeRider(riderId);
    }
    if (!rideId || seatIndex < 0) return;
    const ride = this.providers.get(rideId);
    if (!ride || seatIndex >= ride.seatCount) return;
    let seatMap = this.occupancy.get(rideId);
    if (!seatMap) {
      seatMap = new Map();
      this.occupancy.set(rideId, seatMap);
    }
    const prevOccupant = seatMap.get(seatIndex);
    if (prevOccupant && prevOccupant !== riderId) {
      this.riderSeat.delete(prevOccupant);
    }
    seatMap.set(seatIndex, riderId);
    this.riderSeat.set(riderId, { rideId, seatIndex });
    ride.onSeatBoarded?.(seatIndex, riderId);
  }

  /**
   * 在同一设施内轮换至下一个空闲座位（画舫切甲板 / 摩天轮换舱 / 叮铛车换排 / 过山车换排）
   */
  switchSeat(riderId: string): { ok: true; rideId: string; seatIndex: number } | { ok: false; reason: string } {
    const cur = this.riderSeat.get(riderId);
    if (!cur) return { ok: false, reason: '当前未乘坐公共设施' };
    const ride = this.providers.get(cur.rideId);
    if (!ride || !ride.supportsSeatSwitch) {
      return { ok: false, reason: '当前设施不支持换座' };
    }
    const seatMap = this.occupancy.get(cur.rideId);
    if (!seatMap) return { ok: false, reason: '座位信息不可用' };

    for (let step = 1; step < ride.seatCount; step++) {
      const next = (cur.seatIndex + step) % ride.seatCount;
      if (!seatMap.has(next)) {
        seatMap.delete(cur.seatIndex);
        ride.onSeatVacated?.(cur.seatIndex, riderId);
        seatMap.set(next, riderId);
        cur.seatIndex = next;
        ride.onSeatBoarded?.(next, riderId);
        return { ok: true, rideId: cur.rideId, seatIndex: next };
      }
    }
    return { ok: false, reason: '暂无其他空闲座位' };
  }

  removeRider(riderId: string): { rideId: string; seatIndex: number } | null {
    const cur = this.riderSeat.get(riderId);
    if (!cur) return null;
    this.riderSeat.delete(riderId);
    const seatMap = this.occupancy.get(cur.rideId);
    if (seatMap && seatMap.get(cur.seatIndex) === riderId) {
      seatMap.delete(cur.seatIndex);
    }
    this.providers.get(cur.rideId)?.onSeatVacated?.(cur.seatIndex, riderId);
    return cur;
  }

  /**
   * 查找玩家附近距离最近、且处于互动半径内的公共乘骑设施
   */
  findNearestInteractable(px: number, py: number, pz: number, allowKinds?: ReadonlySet<PublicRideKind>): RideInteractMatch | null {
    let best: RideInteractMatch | null = null;
    for (const ride of this.providers.values()) {
      if (allowKinds && !allowKinds.has(ride.kind)) continue;
      const anchor = ride.getInteractAnchor(px, py, pz);
      if (!anchor || anchor.dist > ride.interactRadius) continue;
      if (!best || anchor.dist < best.dist) {
        const occ = this.getOccupantCount(ride.id);
        const capTag = ride.seatCount > 1 ? `（${occ}/${ride.seatCount}人）` : '';
        best = {
          ride,
          x: anchor.x,
          y: anchor.y,
          z: anchor.z,
          dist: anchor.dist,
          preferredSeat: anchor.preferredSeat,
          promptLabel: anchor.promptLabel ?? `按 E 键乘坐「${ride.name}」${capTag}`,
          actionLabel: anchor.actionLabel ?? '乘坐',
        };
      }
    }
    return best;
  }

  getSeatPose(rideId: string, seatIndex: number, out: RideSeatPose): boolean {
    const ride = this.providers.get(rideId);
    if (!ride) return false;
    return ride.getSeatPose(seatIndex, out);
  }
}

import { BOARD_GAME_CATALOG, BOARD_GAME_MAP, type BoardGameKind } from './boardgames';
import type { MatchRankingEntry, MatchResultSummary, RoomMember, RoomMode } from './multiplayer';
import type { SkinId, TeamId, VehicleMode } from './skins';

export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const PEER_PREFIX = 'daminghu-p2p-';
export const BOT_NAMES_RED = ['超然小侠', '明湖赤羽', '鹊华红枫', '历下炎阳', '泉城烈风'] as const;
export const BOT_NAMES_BLUE = ['荷风青岚', '汇波沧澜', '碧水游侠', '雪梅清影', '明湖青松'] as const;
export const BOT_SKINS: readonly SkinId[] = ['spring_willow', 'summer_lotus', 'autumn_maple', 'winter_snow'];

export const VALID_TEAMS = new Set<TeamId>(['red', 'blue', 'none']);
export const VALID_VEHICLES = new Set<VehicleMode>([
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
]);
export const VALID_BOARD_GAMES = new Set<BoardGameKind>(BOARD_GAME_CATALOG.map((g) => g.id));

export function generateRoomCode(): string {
  const len = 6;
  const alphabetLen = ROOM_CODE_ALPHABET.length;
  const cryptoObj = (globalThis as { crypto?: { getRandomValues?: (arr: Uint8Array) => Uint8Array } }).crypto;
  if (cryptoObj?.getRandomValues) {
    const bytes = new Uint8Array(len);
    cryptoObj.getRandomValues(bytes);
    let out = '';
    for (let i = 0; i < len; i++) {
      out += ROOM_CODE_ALPHABET[(bytes[i] ?? 0) % alphabetLen];
    }
    return out;
  }
  let out = '';
  for (let i = 0; i < len; i++) {
    out += ROOM_CODE_ALPHABET[Math.floor(Math.random() * alphabetLen)];
  }
  return out;
}

export function getVehicleMaxHp(v: VehicleMode): number {
  if (v === 'car') return 180;
  if (v === 'moto') return 120;
  if (v === 'heli') return 140;
  if (v === 'boat') return 120;
  return 0;
}

export function getVehicleMaxPassengers(v: VehicleMode): number {
  if (v === 'heli' || v === 'boat') return 3;
  if (v === 'car' || v === 'moto') return 1;
  return 0;
}

export function getVehicleCnName(v: VehicleMode): string {
  if (v === 'car') return '敞篷跑车';
  if (v === 'moto') return '体素摩托';
  if (v === 'heli') return '体素直升机';
  if (v === 'boat') return '四人游湖船';
  return '载具';
}

export function getMaxSeatsForBoardGame(game: BoardGameKind | null): number {
  if (!game) return 6;
  return BOARD_GAME_MAP[game]?.maxPlayers ?? 6;
}

/**
 * 确定性房主接班人选举：优先按入房顺序（members 数组序）选取首位在线真人非房主成员；
 * 保证全房间各客机在原房主突发断线时独立算出完全一致的新房主，避免脑裂。
 */
export function selectHostMigrationSuccessor(members: readonly RoomMember[]): RoomMember | null {
  for (let i = 0; i < members.length; i++) {
    const m = members[i];
    if (m && !m.isHost && !m.isBot) {
      return m;
    }
  }
  return null;
}

/**
 * 3D 射线到目标点的精确命中判定（支持高空防空对射，不再受限于水平 dy <= 5.0）
 */
export function compute3DRayHit(
  originX: number,
  originY: number,
  originZ: number,
  dirX: number,
  dirY: number,
  dirZ: number,
  maxRange: number,
  targetX: number,
  targetY: number,
  targetZ: number,
  hitRadius: number,
): { hit: boolean; proj: number; perpDist: number } {
  const dirLen = Math.hypot(dirX, dirY, dirZ);
  if (!Number.isFinite(dirLen) || dirLen < 1e-8) {
    return { hit: false, proj: 0, perpDist: Infinity };
  }
  const ndx = dirX / dirLen;
  const ndy = dirY / dirLen;
  const ndz = dirZ / dirLen;
  const dx = targetX - originX;
  const dy = targetY - originY;
  const dz = targetZ - originZ;
  const proj = dx * ndx + dy * ndy + dz * ndz;
  if (proj < 0 || proj > maxRange) {
    return { hit: false, proj, perpDist: Infinity };
  }
  const distSq = dx * dx + dy * dy + dz * dz;
  const perpSq = Math.max(0, distSq - proj * proj);
  return {
    hit: perpSq <= hitRadius * hitRadius,
    proj,
    perpDist: Math.sqrt(perpSq),
  };
}

/**
 * 为指定接收方座位脱敏棋牌快照，杜绝跨网偷窥暗牌/盲牌：
 * - 狮虎兽（暗棋）：未翻开盲牌脱敏花色与阶位，仅保留占位
 * - 斗地主：对局未结束时隐藏非本人手牌具体点数，仅保留张数
 * - 麻将：对局未结束时隐藏非本人手牌与牌墙具体牌面，仅保留张数
 */
export function maskTableStateForSeat(game: BoardGameKind | null, rawState: unknown, recipientSeat: number): unknown {
  if (!game || !rawState || typeof rawState !== 'object') return rawState;
  const s = rawState as Record<string, any>;

  if (game === 'jungle' && Array.isArray(s.board) && !s.winner) {
    return {
      ...s,
      history: [],
      board: s.board.map((row: unknown[], rowIdx: number) =>
        Array.isArray(row)
          ? row.map((cell: any, colIdx: number) =>
              cell && !cell.revealed
                ? { id: -100 - rowIdx * 4 - colIdx, side: 'red', rank: 1, revealed: false }
                : cell,
            )
          : row,
      ),
    };
  }

  if (game === 'doudizhu' && s.phase !== 'ended' && Array.isArray(s.hands)) {
    return {
      ...s,
      kitty:
        s.phase === 'bidding' && Array.isArray(s.kitty)
          ? s.kitty.map((_: unknown, idx: number) => ({ id: -200 - idx, rank: 3, suit: '♠', label: '?', isRed: false }))
          : s.kitty,
      hands: s.hands.map((hand: any[], seatIdx: number) =>
        seatIdx === recipientSeat
          ? hand
          : hand.map((_: unknown, i: number) => ({
              id: -1000 - seatIdx * 30 - i,
              rank: 3,
              suit: '♠',
              label: '?',
              isRed: false,
            })),
      ),
    };
  }

  if (game === 'mahjong' && s.phase !== 'ended' && Array.isArray(s.hands)) {
    return {
      ...s,
      wall: Array.isArray(s.wall) ? new Array(s.wall.length).fill(0) : [],
      lastDrawnTile: s.turn === recipientSeat ? s.lastDrawnTile : null,
      pendingClaims: s.claimSeat === recipientSeat ? s.pendingClaims : [],
      melds: Array.isArray(s.melds)
        ? s.melds.map((seatMelds: any[], seatIdx: number) =>
            seatIdx === recipientSeat || !Array.isArray(seatMelds)
              ? seatMelds
              : seatMelds.map((m: any) =>
                  m && m.type === 'kong_an' && Array.isArray(m.tiles)
                    ? { ...m, tiles: new Array(m.tiles.length).fill(0) }
                    : m,
                ),
          )
        : s.melds,
      hands: s.hands.map((hand: number[], seatIdx: number) =>
        seatIdx === recipientSeat ? hand : new Array(hand.length).fill(0),
      ),
    };
  }

  return rawState;
}

export function buildMatchResultSummary(params: {
  mode: RoomMode;
  redScore: number;
  blueScore: number;
  entities: ReadonlyArray<MatchRankingEntry>;
  fallbackMvpName: string;
}): MatchResultSummary {
  const rankings: MatchRankingEntry[] = params.entities
    .map((e) => ({
      id: e.id,
      name: e.name,
      isBot: e.isBot,
      team: e.team,
      kills: e.kills,
      deaths: e.deaths,
    }))
    .sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);

  let winnerTeam: TeamId | 'draw' = 'draw';
  if (params.mode === 'team') {
    winnerTeam =
      params.redScore > params.blueScore
        ? 'red'
        : params.blueScore > params.redScore
          ? 'blue'
          : 'draw';
  } else if (rankings.length > 0) {
    winnerTeam = 'none';
  }

  return {
    mode: params.mode,
    winnerTeam,
    redScore: params.redScore,
    blueScore: params.blueScore,
    mvpName: rankings[0]?.name || params.fallbackMvpName,
    rankings,
  };
}

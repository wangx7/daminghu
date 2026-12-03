import { defineStore } from 'pinia';
import { ref, shallowRef, watch } from 'vue';
import type { TabletopHudSnapshot } from '@daminghu/engine-core';
import {
  DEFAULT_ROOM_CONFIG,
  SEASON_SKINS,
  WEAPON_CATALOG,
  type ChatBubbleEvent,
  type DivinationResult,
  type HitFeedbackEvent,
  type HudSnapshot,
  type KillFeedItem,
  type LandmarkSummary,
  type MatchResultSummary,
  type QuizCategory,
  type RoomSnapshot,
  type SkinId,
  type WeaponId,
} from '@daminghu/shared';

export type GarageTab = 'skins' | 'weapons' | 'modes' | 'multiplayer' | 'scene' | 'guardian' | 'guide';

export interface ActiveQuizRequest {
  title: string;
  subtitle: string;
  requiredCount: number;
  mandatory: boolean;
  onSuccess: () => void;
}

const STORAGE_KEY = 'daminghu_unlocks_v1';
const DIVINATION_STORAGE_KEY = 'daminghu_divination_v1';
const PREFS_STORAGE_KEY = 'daminghu_prefs_v1';

const VALID_SKIN_IDS = new Set<string>(SEASON_SKINS.map((s) => s.id));
const VALID_WEAPON_IDS = new Set<string>(WEAPON_CATALOG.map((w) => w.id));
const VALID_QUIZ_CATS = new Set<string>(['mixed', 'poetry', 'math']);

function loadPrefs(): {
  quizCategory: QuizCategory;
  antiAddictionEnabled: boolean;
  antiAddictionMinutes: number;
} {
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      const cat = VALID_QUIZ_CATS.has(parsed?.quizCategory) ? (parsed.quizCategory as QuizCategory) : 'mixed';
      const enabled = typeof parsed?.antiAddictionEnabled === 'boolean' ? parsed.antiAddictionEnabled : true;
      const mins =
        typeof parsed?.antiAddictionMinutes === 'number' && [10, 15, 20, 30].includes(parsed.antiAddictionMinutes)
          ? parsed.antiAddictionMinutes
          : 15;
      return { quizCategory: cat, antiAddictionEnabled: enabled, antiAddictionMinutes: mins };
    }
  } catch {
    // ignore storage errors
  }
  return { quizCategory: 'mixed', antiAddictionEnabled: true, antiAddictionMinutes: 15 };
}

function loadDivinationHistory(): DivinationResult[] {
  try {
    const raw = localStorage.getItem(DIVINATION_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed
          .filter(
            (item): item is DivinationResult =>
              !!item &&
              typeof item === 'object' &&
              typeof item.id === 'string' &&
              typeof item.method === 'string' &&
              typeof item.title === 'string' &&
              typeof item.fortune === 'string' &&
              typeof item.poem === 'string' &&
              Array.isArray(item.yi) &&
              Array.isArray(item.ji),
          )
          .slice(0, 12);
      }
    }
  } catch {
    // ignore storage errors
  }
  return [];
}

function loadUnlocks(): { skins: SkinId[]; weapons: WeaponId[]; solved: number; visitedIds: string[] } {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      const skins: SkinId[] = Array.isArray(parsed.skins)
        ? Array.from(new Set(parsed.skins.filter((v: unknown): v is SkinId => typeof v === 'string' && VALID_SKIN_IDS.has(v))))
        : ['summer_lotus'];
      if (!skins.includes('summer_lotus')) skins.unshift('summer_lotus');
      const weapons: WeaponId[] = Array.isArray(parsed.weapons)
        ? Array.from(new Set(parsed.weapons.filter((v: unknown): v is WeaponId => typeof v === 'string' && VALID_WEAPON_IDS.has(v))))
        : [];
      if (!weapons.includes('gatling_firework')) weapons.push('gatling_firework');
      return {
        skins,
        weapons,
        solved: typeof parsed.solved === 'number' && Number.isFinite(parsed.solved) && parsed.solved >= 0 ? Math.floor(parsed.solved) : 0,
        visitedIds: Array.isArray(parsed.visitedIds)
          ? Array.from(new Set(parsed.visitedIds.filter((v: unknown): v is string => typeof v === 'string')))
          : [],
      };
    }
  } catch {
    // ignore storage errors
  }
  return { skins: ['summer_lotus'], weapons: ['gatling_firework'], solved: 0, visitedIds: [] };
}

export const useGameStore = defineStore('game', () => {
  const saved = loadUnlocks();
  const savedPrefs = loadPrefs();

  const hud = shallowRef<HudSnapshot>({
    x: -217,
    y: 2,
    z: 298,
    yaw: Math.PI,
    speedKmh: 0,
    altitude: 2,
    nitroRatio: 1,
    vehicle: 'foot',
    boatStyle: 'rowboat',
    isPassenger: false,
    passengerVehicle: null,
    activeRideId: null,
    activeRideName: '',
    activeRideSeatLabel: '',
    activeRideOccupants: 0,
    activeRideCapacity: 0,
    canSwitchRideSeat: false,
    canToggleRideCamera: false,
    rideFirstPerson: false,
    canRingDingdangBell: false,
    canLaunchCoaster: false,
    dingdangVoiceEnabled: true,
    vehicleHp: 0,
    vehicleMaxHp: 0,
    statusText: '🐾 漫步中',
    nearPrompt: '',
    actionLabel: '',
    actionCanAct: false,
    hp: 100,
    maxHp: 100,
    skinId: 'summer_lotus',
    weaponId: null, // 默认空手、无武器、无对战
    fireworkId: null,
    sittingAnywhere: false,
    isNightView: false,
    weaponCooldownRatio: 0,
    aimTarget: null,
    season: 'summer',
    seasonLabel: '荷风盛夏',
    timeLabel: '辰巳 · 清晨',
    chaoranLit: false,
    minghuShowActive: false,
    directorActive: false,
    bgmScene: 'day',
    bgmEnabled: true,
    sfxEnabled: true,
    quality: 'high',
    visitedIds: [],
    totalLandmarks: 25,
    scoreboard: {
      mode: 'roam',
      redScore: 0,
      blueScore: 0,
      playerKills: 0,
      playerHits: 0,
      birdsCaught: 0,
      fishCaught: 0,
      timeRemainingSec: 180,
      activeTargets: 0,
    },
    targets: [],
  });

  const landmarks = ref<LandmarkSummary[]>([]);
  const garageOpen = ref(false);
  const garageTab = ref<GarageTab>('skins');
  const landmarksOpen = ref(false);
  const notice = ref<{ title: string; body: string } | null>(null);
  const killFeed = ref<KillFeedItem[]>([]);
  const hitFeedback = ref<HitFeedbackEvent | null>(null);
  const playerHurtFlash = ref(false);
  const postcard = ref<{ dataUrl: string; filename: string } | null>(null);

  // 解锁进度与出题防沉迷设置
  const unlockedSkins = ref<SkinId[]>(saved.skins);
  const unlockedWeapons = ref<WeaponId[]>(saved.weapons);
  const totalQuizSolved = ref(saved.solved);
  const visitedLandmarks = ref<string[]>(saved.visitedIds);
  const quizCategory = ref<QuizCategory>(savedPrefs.quizCategory);
  const antiAddictionEnabled = ref(savedPrefs.antiAddictionEnabled);
  const antiAddictionMinutes = ref(savedPrefs.antiAddictionMinutes);
  watch([quizCategory, antiAddictionEnabled, antiAddictionMinutes], () => {
    try {
      localStorage.setItem(
        PREFS_STORAGE_KEY,
        JSON.stringify({
          quizCategory: quizCategory.value,
          antiAddictionEnabled: antiAddictionEnabled.value,
          antiAddictionMinutes: antiAddictionMinutes.value,
        }),
      );
    } catch {
      // ignore storage errors
    }
  });
  const activeQuiz = ref<ActiveQuizRequest | null>(null);
  const divinationOpen = ref(false);
  const magicArenaOpen = ref(false);
  const tabletopHud = shallowRef<TabletopHudSnapshot | null>(null);
  const chatOpen = ref(false);
  const divinationHistory = ref<DivinationResult[]>(loadDivinationHistory());

  // WebRTC P2P 多人联机状态
  const NICK_STORAGE_KEY = 'daminghu_nickname_v1';
  const savedNick = (() => {
    try {
      return localStorage.getItem(NICK_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  })();
  const playerNickname = ref(savedNick || `团团${Math.floor(100 + Math.random() * 900)}`);
  const pendingInviteCode = ref('');
  const chatBubbles = ref<ChatBubbleEvent[]>([]);
  const matchResult = ref<MatchResultSummary | null>(null);
  const room = ref<RoomSnapshot>({
    status: 'disconnected',
    roomCode: '',
    isHost: false,
    localPlayerId: '',
    localPlayerName: playerNickname.value,
    phase: 'idle',
    config: { ...DEFAULT_ROOM_CONFIG },
    members: [],
    redScore: 0,
    blueScore: 0,
    timeRemainingSec: 180,
    errorMessage: '',
  });

  function setPlayerNickname(name: string) {
    const clean = name.trim().slice(0, 12);
    if (!clean) return;
    playerNickname.value = clean;
    try {
      localStorage.setItem(NICK_STORAGE_KEY, clean);
    } catch {
      // ignore
    }
  }

  function updateRoom(snap: RoomSnapshot) {
    room.value = snap;
    if (snap.phase === 'playing' && snap.config.mode !== 'coop_roam' && !unlockedWeapons.value.includes('spring_blaster')) {
      unlockWeapon('spring_blaster');
    }
  }

  function pushChatBubble(evt: ChatBubbleEvent) {
    chatBubbles.value = [evt, ...chatBubbles.value].slice(0, 4);
    window.setTimeout(() => {
      chatBubbles.value = chatBubbles.value.filter((c) => c.id !== evt.id);
    }, 4600);
  }

  function setMatchResult(result: MatchResultSummary | null) {
    matchResult.value = result;
  }

  let noticeTimer: number | null = null;
  let hitTimer: number | null = null;
  let hurtTimer: number | null = null;

  function triggerHitFeedback(evt: HitFeedbackEvent) {
    hitFeedback.value = evt;
    if (hitTimer !== null) window.clearTimeout(hitTimer);
    hitTimer = window.setTimeout(() => {
      hitTimer = null;
      hitFeedback.value = null;
    }, evt.eliminated ? 380 : 240);
  }

  function triggerPlayerHurt() {
    playerHurtFlash.value = true;
    if (hurtTimer !== null) window.clearTimeout(hurtTimer);
    hurtTimer = window.setTimeout(() => {
      hurtTimer = null;
      playerHurtFlash.value = false;
    }, 320);
  }

  function persistUnlocks() {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          skins: unlockedSkins.value,
          weapons: unlockedWeapons.value,
          solved: totalQuizSolved.value,
          visitedIds: visitedLandmarks.value,
        }),
      );
    } catch {
      // ignore
    }
  }

  function unlockSkin(id: SkinId) {
    if (!unlockedSkins.value.includes(id)) {
      unlockedSkins.value.push(id);
      persistUnlocks();
    }
  }

  function unlockWeapon(id: WeaponId) {
    if (!unlockedWeapons.value.includes(id)) {
      unlockedWeapons.value.push(id);
      persistUnlocks();
    }
  }

  function unlockAllForDemo() {
    unlockedSkins.value = ['spring_willow', 'summer_lotus', 'autumn_maple', 'winter_snow'];
    unlockedWeapons.value = ['spring_blaster', 'lotus_mortar', 'quehua_bow', 'gatling_firework'];
    persistUnlocks();
    showNotice('体验解锁', '已解锁全部 4 套四季皮肤与 4 把免费武器！');
  }

  function requestQuiz(req: ActiveQuizRequest) {
    activeQuiz.value = req;
  }

  function openDivination() {
    divinationOpen.value = true;
  }

  function closeDivination() {
    divinationOpen.value = false;
  }

  function recordDivination(res: DivinationResult) {
    divinationHistory.value = [res, ...divinationHistory.value].slice(0, 12);
    try {
      localStorage.setItem(DIVINATION_STORAGE_KEY, JSON.stringify(divinationHistory.value));
    } catch {
      // ignore storage errors
    }
  }

  function updateHud(snapshot: HudSnapshot) {
    hud.value = snapshot;
    if (snapshot.visitedIds.length > visitedLandmarks.value.length) {
      visitedLandmarks.value = [...snapshot.visitedIds];
      persistUnlocks();
    }
  }

  function showNotice(title: string, body: string) {
    notice.value = { title, body };
    if (noticeTimer !== null) window.clearTimeout(noticeTimer);
    noticeTimer = window.setTimeout(() => {
      noticeTimer = null;
      notice.value = null;
    }, 3200);
  }

  function pushKillFeed(item: KillFeedItem) {
    killFeed.value = [item, ...killFeed.value].slice(0, 3);
    window.setTimeout(() => {
      killFeed.value = killFeed.value.filter((k) => k.id !== item.id);
    }, 4200);
  }

  return {
    hud,
    landmarks,
    garageOpen,
    garageTab,
    landmarksOpen,
    notice,
    killFeed,
    hitFeedback,
    playerHurtFlash,
    postcard,
    unlockedSkins,
    unlockedWeapons,
    totalQuizSolved,
    visitedLandmarks,
    quizCategory,
    antiAddictionEnabled,
    antiAddictionMinutes,
    activeQuiz,
    divinationOpen,
    magicArenaOpen,
    tabletopHud,
    chatOpen,
    divinationHistory,
    playerNickname,
    pendingInviteCode,
    chatBubbles,
    matchResult,
    room,
    updateHud,
    showNotice,
    pushKillFeed,
    triggerHitFeedback,
    triggerPlayerHurt,
    unlockSkin,
    unlockWeapon,
    unlockAllForDemo,
    requestQuiz,
    openDivination,
    closeDivination,
    recordDivination,
    persistUnlocks,
    setPlayerNickname,
    updateRoom,
    pushChatBubble,
    setMatchResult,
  };
});

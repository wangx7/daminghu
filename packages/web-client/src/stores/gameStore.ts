import { defineStore } from 'pinia';
import { ref, shallowRef, watch } from 'vue';
import { STORAGE_KEYS, readStorage, writeJson, writeStorage } from '../utils/storage';
import {
  loadDivinationHistory,
  loadGamePreferences,
  loadGameUnlocks,
  loadPlayerProfile,
} from '../utils/gameProgress';
import type { TabletopHudSnapshot } from '@daminghu/engine-core';
import {
  DEFAULT_ROOM_CONFIG,
  FESTIVAL_LABELS,
  SEASON_LABELS,
  TIME_PERIOD_LABELS,
  WEATHER_LABELS,
  computeJinanAstronomy,
  detectCurrentFestival,
  detectCurrentSeason,
  detectCurrentTimePeriod,
  formatDurationHM,
  getSkinForSeason,
  isValidAvatarPreset,
  isValidCustomAvatarDataUrl,
  sanitizeNickname,
  sanitizeProfileBio,
  sanitizeProfileTitle,
  type AvatarPresetId,
  type ChatBubbleEvent,
  type DivinationResult,
  type HitFeedbackEvent,
  type HudSnapshot,
  type KillFeedItem,
  type LandmarkSummary,
  type MatchResultSummary,
  type PlayerProfile,
  type QuizCategory,
  type RoomSnapshot,
  type SkinId,
  type WeaponId,
} from '@daminghu/shared';

export type GarageTab = 'profile' | 'skins' | 'weapons' | 'actions' | 'modes' | 'multiplayer' | 'map' | 'scene' | 'guardian' | 'guide';

export interface ActiveQuizRequest {
  title: string;
  subtitle: string;
  requiredCount: number;
  mandatory: boolean;
  onSuccess: () => void;
}

const STORAGE_KEY = STORAGE_KEYS.unlocks;
const DIVINATION_STORAGE_KEY = STORAGE_KEYS.divination;
const PREFS_STORAGE_KEY = STORAGE_KEYS.prefs;

export const useGameStore = defineStore('game', () => {
  const now = new Date();
  const initialAstro = computeJinanAstronomy(now);
  const initialSeason = detectCurrentSeason(now);
  const initialSkinId = getSkinForSeason(initialSeason);
  const initialTimePeriod = detectCurrentTimePeriod(now, initialAstro);
  const initialFestival = detectCurrentFestival(now);
  const saved = loadGameUnlocks(initialSkinId);
  const savedPrefs = loadGamePreferences();

  const hud = shallowRef<HudSnapshot>({
    x: -217,
    y: 2,
    z: 298,
    yaw: Math.PI,
    speedKmh: 0,
    altitude: 2,
    nitroRatio: 1,
    carGear: 'N',
    carDrifting: false,
    carBoosting: false,
    heliPitchDeg: 0,
    heliRollDeg: 0,
    heliAgl: 2,
    heliHoverBrake: false,
    headingDeg: 180,
    vehicle: 'foot',
    boatStyle: 'rowboat',
    landVehicleStyle: 'car',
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
    firstPerson: false,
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
    skinId: initialSkinId,
    weaponId: null, // 默认空手、无武器、无对战
    fireworkId: null,
    sittingAnywhere: false,
    activeEmote: null,
    isNightView:
      initialTimePeriod === 'evening' ||
      initialTimePeriod === 'midnight' ||
      initialTimePeriod === 'sunset',
    weaponCooldownRatio: 0,
    aimTarget: null,
    season: initialSeason,
    seasonLabel: SEASON_LABELS[initialSeason],
    timePeriod: initialTimePeriod,
    timeLabel: TIME_PERIOD_LABELS[initialTimePeriod],
    weather: 'clear',
    weatherLabel: WEATHER_LABELS.clear,
    festival: initialFestival,
    festivalLabel: FESTIVAL_LABELS[initialFestival],
    scenePresetId: null,
    liveEnvironment: true,
    manualMoonPhase: null,
    moonPhaseKey: initialAstro.moonPhaseKey,
    moonPhaseLabel: initialAstro.moonPhaseLabel,
    solarTerm: initialAstro.solarTerm,
    dayLengthLabel: formatDurationHM(initialAstro.dayLengthHours),
    chaoranLit: initialTimePeriod === 'evening',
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

  const landmarks = shallowRef<LandmarkSummary[]>([]);
  // 独立低频画质状态，避免 App.vue 因 15Hz store.hud 引用替换被全量重渲染
  const quality = ref<HudSnapshot['quality']>('high');
  const homeOpen = ref(true);
  const garageOpen = ref(false);
  const garageTab = ref<GarageTab>('modes');
  const lastLandmarkId = ref<string>(readStorage(STORAGE_KEYS.lastLandmark) ?? '');
  const notice = ref<{ title: string; body: string; count?: number } | null>(null);
  const killFeed = shallowRef<KillFeedItem[]>([]);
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
    writeJson(PREFS_STORAGE_KEY, {
      quizCategory: quizCategory.value,
      antiAddictionEnabled: antiAddictionEnabled.value,
      antiAddictionMinutes: antiAddictionMinutes.value,
    });
  });
  const activeQuiz = ref<ActiveQuizRequest | null>(null);
  const divinationOpen = ref(false);
  const magicArenaOpen = ref(false);
  const tabletopHud = shallowRef<TabletopHudSnapshot | null>(null);
  const chatOpen = ref(false);
  const sceneBarOpen = ref(false);
  const divinationHistory = shallowRef<DivinationResult[]>(loadDivinationHistory());

  // 玩家个人名帖（昵称 / 头像 / 称号 / 签名）与 WebRTC P2P 多人联机状态
  const savedProfile = loadPlayerProfile();
  const playerNickname = ref(savedProfile.nickname);
  const playerAvatarPreset = ref<AvatarPresetId>(savedProfile.avatarPreset);
  const playerCustomAvatar = ref<string | null>(savedProfile.customAvatarDataUrl);
  const playerTitle = ref(savedProfile.title);
  const playerBio = ref(savedProfile.bio);
  const pendingInviteCode = ref('');
  const chatBubbles = shallowRef<ChatBubbleEvent[]>([]);
  const matchResult = shallowRef<MatchResultSummary | null>(null);
  const room = shallowRef<RoomSnapshot>({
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

  function persistProfile(): boolean {
    const snapshot: PlayerProfile = {
      nickname: playerNickname.value,
      avatarPreset: playerAvatarPreset.value,
      customAvatarDataUrl: playerCustomAvatar.value,
      title: playerTitle.value,
      bio: playerBio.value,
    };
    const savedProfileOk = writeJson(STORAGE_KEYS.profile, snapshot);
    writeStorage(STORAGE_KEYS.nickname, snapshot.nickname);
    return savedProfileOk;
  }

  function setPlayerNickname(name: string) {
    const clean = sanitizeNickname(name);
    if (!clean) return;
    playerNickname.value = clean;
    room.value = { ...room.value, localPlayerName: clean };
    persistProfile();
  }

  function updatePlayerProfile(patch: Partial<PlayerProfile>): { changed: boolean; persisted: boolean } {
    let changed = false;
    if (patch.nickname !== undefined) {
      const clean = sanitizeNickname(patch.nickname);
      if (clean) {
        playerNickname.value = clean;
        room.value = { ...room.value, localPlayerName: clean };
        changed = true;
      }
    }
    if (patch.avatarPreset !== undefined && isValidAvatarPreset(patch.avatarPreset)) {
      playerAvatarPreset.value = patch.avatarPreset;
      changed = true;
    }
    if (patch.customAvatarDataUrl !== undefined) {
      if (patch.customAvatarDataUrl === null) {
        playerCustomAvatar.value = null;
        changed = true;
      } else if (isValidCustomAvatarDataUrl(patch.customAvatarDataUrl)) {
        playerCustomAvatar.value = patch.customAvatarDataUrl;
        changed = true;
      }
    }
    if (patch.title !== undefined) {
      playerTitle.value = sanitizeProfileTitle(patch.title);
      changed = true;
    }
    if (patch.bio !== undefined) {
      playerBio.value = sanitizeProfileBio(patch.bio);
      changed = true;
    }
    const persisted = changed ? persistProfile() : false;
    return { changed, persisted };
  }

  function resetCustomAvatar() {
    if (playerCustomAvatar.value === null) return;
    playerCustomAvatar.value = null;
    persistProfile();
  }

  function updateRoom(snap: RoomSnapshot) {
    room.value = snap;
    if (snap.phase === 'playing' && snap.config.mode !== 'coop_roam' && !unlockedWeapons.value.includes('spring_blaster')) {
      unlockWeapon('spring_blaster');
    }
  }

  function pushChatBubble(evt: ChatBubbleEvent) {
    chatBubbles.value = [evt, ...chatBubbles.value].slice(0, 4);
    globalThis.setTimeout(() => {
      chatBubbles.value = chatBubbles.value.filter((c) => c.id !== evt.id);
    }, 4600);
  }

  function setMatchResult(result: MatchResultSummary | null) {
    matchResult.value = result;
  }

  let noticeTimer: ReturnType<typeof setTimeout> | null = null;
  let hitTimer: ReturnType<typeof setTimeout> | null = null;
  let hurtTimer: ReturnType<typeof setTimeout> | null = null;

  function triggerHitFeedback(evt: HitFeedbackEvent) {
    hitFeedback.value = evt;
    if (hitTimer !== null) globalThis.clearTimeout(hitTimer);
    hitTimer = globalThis.setTimeout(() => {
      hitTimer = null;
      hitFeedback.value = null;
    }, evt.eliminated ? 380 : 240);
  }

  function triggerPlayerHurt() {
    playerHurtFlash.value = true;
    if (hurtTimer !== null) globalThis.clearTimeout(hurtTimer);
    hurtTimer = globalThis.setTimeout(() => {
      hurtTimer = null;
      playerHurtFlash.value = false;
    }, 320);
  }

  function persistUnlocks() {
    writeJson(STORAGE_KEY, {
      skins: unlockedSkins.value,
      weapons: unlockedWeapons.value,
      solved: totalQuizSolved.value,
      visitedIds: visitedLandmarks.value,
    });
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
    unlockedWeapons.value = ['spring_blaster', 'lotus_mortar', 'quehua_bow'];
    persistUnlocks();
    showNotice('体验解锁', '已解锁全部 4 套四季皮肤与 3 把免费武器！');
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
    writeJson(DIVINATION_STORAGE_KEY, divinationHistory.value);
  }

  function setLastLandmark(id: string) {
    if (!id) return;
    lastLandmarkId.value = id;
    writeStorage(STORAGE_KEYS.lastLandmark, id);
  }

  function updateHud(snapshot: HudSnapshot) {
    hud.value = snapshot;
    if (quality.value !== snapshot.quality) {
      quality.value = snapshot.quality;
    }
    const incoming = snapshot.visitedIds;
    if (incoming.length === 0) return;
    const current = visitedLandmarks.value;
    // O(1) 快速短路：打卡数量未增且末项一致时跳过每帧 15Hz 的 Set 分配与过滤
    if (incoming.length <= current.length && current.includes(incoming[incoming.length - 1])) {
      let allPresent = true;
      for (let i = 0; i < incoming.length; i++) {
        if (!current.includes(incoming[i])) {
          allPresent = false;
          break;
        }
      }
      if (allPresent) return;
    }
    const prevSet = new Set(current);
    const newlyVisited = incoming.filter((id) => !prevSet.has(id));
    if (newlyVisited.length > 0) {
      visitedLandmarks.value = Array.from(new Set([...current, ...newlyVisited]));
      setLastLandmark(newlyVisited[newlyVisited.length - 1]);
      persistUnlocks();
    }
  }

  function showNotice(title: string, body: string) {
    const prevCount = notice.value ? (notice.value.count ?? 1) : 0;
    notice.value = prevCount > 0 ? { title, body, count: prevCount + 1 } : { title, body };
    if (noticeTimer !== null) globalThis.clearTimeout(noticeTimer);
    noticeTimer = globalThis.setTimeout(() => {
      noticeTimer = null;
      notice.value = null;
    }, 2500);
  }

  function pushKillFeed(item: KillFeedItem) {
    killFeed.value = [item, ...killFeed.value].slice(0, 3);
    globalThis.setTimeout(() => {
      killFeed.value = killFeed.value.filter((k) => k.id !== item.id);
    }, 4200);
  }

  return {
    hud,
    quality,
    landmarks,
    homeOpen,
    garageOpen,
    garageTab,
    lastLandmarkId,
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
    sceneBarOpen,
    divinationHistory,
    playerNickname,
    playerAvatarPreset,
    playerCustomAvatar,
    playerTitle,
    playerBio,
    pendingInviteCode,
    chatBubbles,
    matchResult,
    room,
    updateHud,
    setLastLandmark,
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
    updatePlayerProfile,
    resetCustomAvatar,
    updateRoom,
    pushChatBubble,
    setMatchResult,
  };
});

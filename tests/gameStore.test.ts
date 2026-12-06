import assert from 'node:assert/strict';
import test from 'node:test';
import { createPinia, setActivePinia } from 'pinia';
import { nextTick } from 'vue';
import {
  DEFAULT_ROOM_CONFIG,
  detectDefaultSkinId,
  type DivinationResult,
  type HudSnapshot,
  type RoomSnapshot,
} from '@daminghu/shared';
import { useGameStore } from '../packages/web-client/src/stores/gameStore.ts';
import { STORAGE_KEYS } from '../packages/web-client/src/utils/storage.ts';

function withFakeStoreEnv<T>(
  initial: Record<string, string>,
  fn: (ctx: {
    storeData: Map<string, string>;
    flushTimers: (ms: number) => void;
    pendingTimerCount: () => number;
  }) => Promise<T> | T,
): Promise<T> {
  const prevStorage = (globalThis as { localStorage?: unknown }).localStorage;
  const prevSetTimeout = globalThis.setTimeout;
  const prevClearTimeout = globalThis.clearTimeout;

  const storeData = new Map<string, string>(Object.entries(initial));
  (globalThis as unknown as { localStorage: Partial<Storage> }).localStorage = {
    getItem: (k: string) => storeData.get(k) ?? null,
    setItem: (k: string, v: string) => void storeData.set(k, v),
    removeItem: (k: string) => void storeData.delete(k),
  };

  let nextTimerId = 1;
  let nowMs = 0;
  const timers = new Map<number, { runAt: number; fn: () => void }>();

  globalThis.setTimeout = ((fnCb: (...args: unknown[]) => void, ms = 0) => {
    const id = nextTimerId++;
    timers.set(id, { runAt: nowMs + Math.max(0, Number(ms) || 0), fn: () => fnCb() });
    return id as unknown as ReturnType<typeof setTimeout>;
  }) as typeof setTimeout;

  globalThis.clearTimeout = ((id?: ReturnType<typeof setTimeout>) => {
    if (id !== undefined) timers.delete(id as unknown as number);
  }) as typeof clearTimeout;

  const flushTimers = (ms: number) => {
    nowMs += ms;
    while (true) {
      let dueId: number | null = null;
      let dueRunAt = Infinity;
      for (const [id, entry] of timers.entries()) {
        if (entry.runAt <= nowMs && entry.runAt < dueRunAt) {
          dueId = id;
          dueRunAt = entry.runAt;
        }
      }
      if (dueId === null) break;
      const entry = timers.get(dueId)!;
      timers.delete(dueId);
      entry.fn();
    }
  };

  setActivePinia(createPinia());

  return Promise.resolve(
    fn({
      storeData,
      flushTimers,
      pendingTimerCount: () => timers.size,
    }),
  ).finally(() => {
    timers.clear();
    globalThis.setTimeout = prevSetTimeout;
    globalThis.clearTimeout = prevClearTimeout;
    if (prevStorage === undefined) {
      delete (globalThis as { localStorage?: unknown }).localStorage;
    } else {
      (globalThis as { localStorage?: unknown }).localStorage = prevStorage;
    }
  });
}

function makeDivination(id: string, timestamp: number): DivinationResult {
  return {
    id,
    timestamp,
    method: 'meihua',
    methodLabel: '梅花易数',
    topic: 'travel',
    topicLabel: '出行游览',
    question: `问题 ${id}`,
    title: '乾为天',
    subtitle: '元亨利贞',
    fortune: '上吉',
    poem: '飞龙在天',
    summary: '宜漫步湖畔',
    analysis: '卦象清朗',
    topicAdvice: '宜出行',
    yi: ['游湖'],
    ji: ['急躁'],
    luckyElement: '水',
    luckyDirection: '正东',
    remedyHint: '静心赏景',
  };
}

test('gameStore: hydrates persisted unlocks, prefs, divination history, and nickname', async () => {
  await withFakeStoreEnv(
    {
      [STORAGE_KEYS.nickname]: '明湖小侠',
      [STORAGE_KEYS.unlocks]: JSON.stringify({
        skins: ['summer_lotus', 'winter_snow'],
        weapons: ['spring_blaster'],
        solved: 5,
        visitedIds: ['chaoran', 'lixia'],
      }),
      [STORAGE_KEYS.prefs]: JSON.stringify({
        quizCategory: 'math',
        antiAddictionEnabled: false,
        antiAddictionMinutes: 30,
      }),
      [STORAGE_KEYS.divination]: JSON.stringify([makeDivination('div_1', 1000)]),
    },
    () => {
      const store = useGameStore();
      const defaultSkin = detectDefaultSkinId();
      const expectedSkins = ['summer_lotus', 'winter_snow'];
      if (!expectedSkins.includes(defaultSkin)) expectedSkins.unshift(defaultSkin);
      assert.equal(store.playerNickname, '明湖小侠');
      assert.equal(store.hud.skinId, defaultSkin);
      assert.deepEqual(store.unlockedSkins, expectedSkins);
      assert.deepEqual(store.unlockedWeapons, ['spring_blaster']);
      assert.equal(store.totalQuizSolved, 5);
      assert.deepEqual(store.visitedLandmarks, ['chaoran', 'lixia']);
      assert.equal(store.quizCategory, 'math');
      assert.equal(store.antiAddictionEnabled, false);
      assert.equal(store.antiAddictionMinutes, 30);
      assert.equal(store.divinationHistory.length, 1);
      assert.equal(store.divinationHistory[0].id, 'div_1');
    },
  );
});

test('gameStore: nickname, skin/weapon unlocks, demo unlock, and room combat auto-unlock', async () => {
  await withFakeStoreEnv({}, ({ storeData, flushTimers }) => {
    const store = useGameStore();

    store.setPlayerNickname('   ');
    assert.equal(storeData.has(STORAGE_KEYS.nickname), false);
    store.setPlayerNickname('  一二三四五六七八九十一二三四五  ');
    assert.equal(store.playerNickname, '一二三四五六七八九十一二');
    assert.equal(storeData.get(STORAGE_KEYS.nickname), '一二三四五六七八九十一二');

    store.unlockSkin('autumn_maple');
    store.unlockSkin('autumn_maple');
    assert.equal(store.unlockedSkins.filter((s) => s === 'autumn_maple').length, 1);

    const baseRoom: RoomSnapshot = {
      status: 'connected',
      roomCode: 'ABC234',
      isHost: false,
      localPlayerId: 'p1',
      localPlayerName: store.playerNickname,
      phase: 'lobby',
      config: { ...DEFAULT_ROOM_CONFIG, mode: 'team' },
      members: [],
      redScore: 0,
      blueScore: 0,
      timeRemainingSec: 180,
      errorMessage: '',
    };

    // 大厅阶段与 coop_roam 模式不应自动解锁武器
    store.updateRoom(baseRoom);
    assert.equal(store.unlockedWeapons.includes('spring_blaster'), false);
    store.updateRoom({
      ...baseRoom,
      phase: 'playing',
      config: { ...DEFAULT_ROOM_CONFIG, mode: 'coop_roam' },
    });
    assert.equal(store.unlockedWeapons.includes('spring_blaster'), false);

    // 正式对战开局自动解锁水弹枪
    store.updateRoom({
      ...baseRoom,
      phase: 'playing',
      config: { ...DEFAULT_ROOM_CONFIG, mode: 'team' },
    });
    assert.equal(store.unlockedWeapons.includes('spring_blaster'), true);

    store.unlockWeapon('lotus_mortar');
    assert.equal(store.unlockedWeapons.includes('lotus_mortar'), true);

    store.unlockAllForDemo();
    assert.deepEqual(store.unlockedSkins, ['spring_willow', 'summer_lotus', 'autumn_maple', 'winter_snow']);
    assert.deepEqual(store.unlockedWeapons, ['spring_blaster', 'lotus_mortar', 'quehua_bow']);
    assert.equal(store.notice?.title, '体验解锁');

    const persisted = JSON.parse(storeData.get(STORAGE_KEYS.unlocks)!);
    assert.deepEqual(persisted.skins, store.unlockedSkins);
    assert.deepEqual(persisted.weapons, store.unlockedWeapons);

    flushTimers(4000);
    assert.equal(store.notice, null);
  });
});

test('gameStore: updateHud visited sync, divination cap, transient feeds, and reactive prefs', async () => {
  await withFakeStoreEnv({}, async ({ storeData, flushTimers, pendingTimerCount }) => {
    const store = useGameStore();

    const hudSnap: HudSnapshot = {
      ...store.hud,
      visitedIds: ['chaoran', 'lixia', 'beijige'],
    };
    store.updateHud(hudSnap);
    assert.deepEqual(store.visitedLandmarks, ['chaoran', 'lixia', 'beijige']);
    const persistedUnlocks = JSON.parse(storeData.get(STORAGE_KEYS.unlocks)!);
    assert.deepEqual(persistedUnlocks.visitedIds, ['chaoran', 'lixia', 'beijige']);

    // 占卜记录按最新前置且最多保留 12 条
    for (let i = 1; i <= 14; i++) {
      store.recordDivination(makeDivination(`div_${i}`, i * 100));
    }
    assert.equal(store.divinationHistory.length, 12);
    assert.equal(store.divinationHistory[0].id, 'div_14');
    assert.equal(store.divinationHistory[11].id, 'div_3');
    assert.equal(JSON.parse(storeData.get(STORAGE_KEYS.divination)!).length, 12);

    // 击杀播报上限 3 条、头顶冒泡上限 4 条，且定时器到期自动清理
    for (let i = 1; i <= 4; i++) {
      store.pushKillFeed({ id: i, text: `kill_${i}`, team: 'red', timestamp: i });
    }
    assert.equal(store.killFeed.length, 3);
    assert.equal(store.killFeed[0].id, 4);

    for (let i = 1; i <= 5; i++) {
      store.pushChatBubble({ id: i, senderId: `p${i}`, senderName: `P${i}`, text: `hi ${i}`, team: 'blue', timestamp: i });
    }
    assert.equal(store.chatBubbles.length, 4);
    assert.equal(store.chatBubbles[0].id, 5);

    store.triggerHitFeedback({ id: 1, damage: 35, eliminated: false, kind: 'player', timestamp: 1 });
    store.triggerPlayerHurt();
    assert.ok(store.hitFeedback);
    assert.equal(store.playerHurtFlash, true);

    flushTimers(5000);
    assert.equal(store.hitFeedback, null);
    assert.equal(store.playerHurtFlash, false);
    assert.equal(store.killFeed.length, 0);
    assert.equal(store.chatBubbles.length, 0);
    assert.equal(pendingTimerCount(), 0);

    // 响应式偏好变更写入 STORAGE_KEYS.prefs
    store.quizCategory = 'poetry';
    store.antiAddictionEnabled = false;
    store.antiAddictionMinutes = 60;
    await nextTick();
    assert.deepEqual(JSON.parse(storeData.get(STORAGE_KEYS.prefs)!), {
      quizCategory: 'poetry',
      antiAddictionEnabled: false,
      antiAddictionMinutes: 60,
    });
  });
});

test('gameStore: hydrates and persists full player profile (nickname, preset/custom avatar, title, bio)', async () => {
  const validImg = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

  await withFakeStoreEnv(
    {
      [STORAGE_KEYS.profile]: JSON.stringify({
        nickname: '超然赏灯人',
        avatarPreset: 'chaoran_gold',
        customAvatarDataUrl: validImg,
        title: '鹊华剑仙',
        bio: '漫步明湖赏晚照',
      }),
    },
    ({ storeData }) => {
      const store = useGameStore();
      assert.equal(store.playerNickname, '超然赏灯人');
      assert.equal(store.playerAvatarPreset, 'chaoran_gold');
      assert.equal(store.playerCustomAvatar, validImg);
      assert.equal(store.playerTitle, '鹊华剑仙');
      assert.equal(store.playerBio, '漫步明湖赏晚照');

      // 拒绝非法头像 DataURL，同时正常持久化合法字段
      store.updatePlayerProfile({
        nickname: ' 汇波墨客 ',
        avatarPreset: 'koi_jade',
        customAvatarDataUrl: 'javascript:alert(1)',
        title: '明湖游侠',
        bio: '四面荷花三面柳\n一城山色半城湖',
      });
      assert.equal(store.playerNickname, '汇波墨客');
      assert.equal(store.room.localPlayerName, '汇波墨客');
      assert.equal(store.playerAvatarPreset, 'koi_jade');
      assert.equal(store.playerCustomAvatar, validImg);
      assert.equal(store.playerTitle, '明湖游侠');
      assert.equal(store.playerBio, '四面荷花三面柳 一城山色半城湖');

      // 移除自定义头像并验证同步写入 STORAGE_KEYS.profile 与 legacy nickname
      store.resetCustomAvatar();
      assert.equal(store.playerCustomAvatar, null);
      assert.equal(storeData.get(STORAGE_KEYS.nickname), '汇波墨客');
      assert.deepEqual(JSON.parse(storeData.get(STORAGE_KEYS.profile)!), {
        nickname: '汇波墨客',
        avatarPreset: 'koi_jade',
        customAvatarDataUrl: null,
        title: '明湖游侠',
        bio: '四面荷花三面柳 一城山色半城湖',
      });
    },
  );
});

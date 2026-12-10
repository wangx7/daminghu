import assert from 'node:assert/strict';
import test from 'node:test';
import { STORAGE_KEYS, readJson, readNumber, readStorage, writeJson, writeStorage } from '../packages/web-client/src/utils/storage.ts';
import {
  loadDivinationHistory,
  loadGamePreferences,
  loadGameUnlocks,
} from '../packages/web-client/src/utils/gameProgress.ts';

function installStorage(impl: Partial<Storage>) {
  (globalThis as unknown as { localStorage: Partial<Storage> }).localStorage = impl;
}

test('web-client storage: round-trips values, validates numbers and survives a disabled storage', () => {
  const data = new Map<string, string>();
  installStorage({
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  });

  writeJson(STORAGE_KEYS.prefs, { a: 1 });
  assert.deepEqual(readJson(STORAGE_KEYS.prefs), { a: 1 });
  assert.equal(readJson('missing'), undefined);

  data.set('bad', '{oops');
  assert.equal(readJson('bad'), undefined);

  data.set('n', '150');
  assert.equal(readNumber('n', 40, 240), 150);
  assert.equal(readNumber('n', 0, 100), undefined);
  data.set('blank', ' ');
  assert.equal(readNumber('blank'), undefined);
  data.set('nan', 'abc');
  assert.equal(readNumber('nan'), undefined);

  installStorage({
    getItem: () => {
      throw new Error('SecurityError');
    },
    setItem: () => {
      throw new Error('QuotaExceededError');
    },
  });
  assert.equal(readStorage('x'), null);
  writeStorage('x', '1');
  assert.equal(readNumber('x'), undefined);
});

test('game progress: sanitizes persisted preferences, unlocks and divination history', () => {
  const data = new Map<string, string>();
  installStorage({
    getItem: (key: string) => data.get(key) ?? null,
  });

  data.set(
    STORAGE_KEYS.prefs,
    JSON.stringify({
      quizCategory: 'unknown',
      antiAddictionEnabled: 'yes',
      antiAddictionMinutes: 99,
    }),
  );
  data.set(
    STORAGE_KEYS.unlocks,
    JSON.stringify({
      skins: ['winter_snow', 'invalid', 'winter_snow'],
      weapons: ['spring_blaster', 'missing', 'spring_blaster'],
      solved: 3.8,
      visitedIds: ['chaoranlou', 42, 'chaoranlou'],
    }),
  );
  data.set(
    STORAGE_KEYS.divination,
    JSON.stringify([
      {
        id: 'valid',
        method: 'coin',
        title: '卦',
        fortune: '平',
        poem: '诗',
        yi: ['游览'],
        ji: ['冒进'],
      },
      { id: 'invalid' },
    ]),
  );

  assert.deepEqual(loadGamePreferences(), {
    quizCategory: 'mixed',
    antiAddictionEnabled: true,
    antiAddictionMinutes: 15,
  });
  assert.deepEqual(loadGameUnlocks('summer_lotus'), {
    skins: ['summer_lotus', 'winter_snow'],
    weapons: ['spring_blaster'],
    solved: 3,
    visitedIds: ['chaoranlou'],
  });
  assert.deepEqual(loadGameUnlocks('winter_snow'), {
    skins: ['winter_snow'],
    weapons: ['spring_blaster'],
    solved: 3,
    visitedIds: ['chaoranlou'],
  });
  assert.deepEqual(
    loadDivinationHistory().map((result) => result.id),
    ['valid'],
  );

  // 残缺的 baziInfo 与非法 movingLines/timestamp 应被安全清洗而不引发渲染崩溃
  data.set(
    STORAGE_KEYS.divination,
    JSON.stringify([
      {
        id: 'corrupt-bazi',
        method: 'bazi',
        title: '八字',
        fortune: '中吉',
        poem: '诗',
        yi: ['出行', 123],
        ji: ['熬夜'],
        timestamp: 'bad-ts',
        movingLines: 'not-an-array',
        baziInfo: { yearPillar: '甲子' },
      },
    ]),
  );
  const cleaned = loadDivinationHistory();
  assert.equal(cleaned.length, 1);
  assert.equal(cleaned[0].baziInfo, undefined);
  assert.equal(cleaned[0].movingLines, undefined);
  assert.equal(Number.isFinite(cleaned[0].timestamp), true);
  assert.deepEqual(cleaned[0].yi, ['出行']);
});

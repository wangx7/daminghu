import assert from 'node:assert/strict';
import test from 'node:test';
import { STORAGE_KEYS, readJson, readNumber, readStorage, writeJson, writeStorage } from '../packages/web-client/src/utils/storage.ts';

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

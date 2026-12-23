import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { RecordBook } from '../src/game/records.ts';

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  Object.assign(globalThis, {
    localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) },
  });
});

test('keeps the lowest time and the highest score, across visits', () => {
  const book = new RecordBook();
  assert.equal(book.submit('ladder.draw', 0.8), true);
  assert.equal(book.submit('ladder.draw', 0.9), false);
  assert.equal(book.submit('ladder.draw', 0.6), true);
  assert.equal(book.submit('range.score', 100), true);
  assert.equal(book.submit('range.score', 50), false);
  const later = new RecordBook();
  assert.equal(later.get('ladder.draw'), 0.6);
  assert.equal(later.get('range.score'), 100);
  assert.equal(later.get('posse.wave'), null);
});

test('ignores damaged storage and values that are not numbers', () => {
  store.set('slinger.records.v1', '{"ladder.draw":"fast","range.score":-4,"posse.wave":3,"nonsense":9}');
  const book = new RecordBook();
  assert.deepEqual([book.get('ladder.draw'), book.get('range.score'), book.get('posse.wave')], [null, null, 3]);
  assert.equal(book.submit('ladder.draw', Infinity), false);
  store.set('slinger.records.v1', '{');
  assert.equal(new RecordBook().get('posse.wave'), null);
});

test('leaves the visual style and other settings alone', () => {
  store.set('slinger.settings.v1', '{"visualStyle":"heavy"}');
  new RecordBook().submit('sudden.streak', 4);
  assert.equal(store.get('slinger.settings.v1'), '{"visualStyle":"heavy"}');
});

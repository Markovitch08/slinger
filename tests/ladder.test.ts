import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Ladder } from '../src/game/duel/ladder.ts';

test('five wins climb five rungs in order and sum up the campaign', () => {
  const ladder = new Ladder();
  const visited: number[] = [];
  [1.2, 0.9, 1.5, 0.7, 1.1].forEach((time, i) => {
    visited.push(ladder.rung);
    assert.equal(ladder.win(time), i + 1);
    if (i < 4) ladder.advance();
  });
  assert.deepEqual(visited, [0, 1, 2, 3, 4]);
  assert.ok(Math.abs(ladder.summary!.total - 5.4) < 1e-9);
  assert.equal(ladder.summary!.fastest, 0.7);
  ladder.advance();
  assert.equal(ladder.summary, null);
  assert.equal(ladder.rung, 0);
  assert.equal(ladder.win(2), 1, 'the next campaign starts afresh');
});

test('a loss, or no result, keeps the same man and the climb so far', () => {
  const ladder = new Ladder();
  ladder.win(1);
  ladder.advance();
  ladder.lose();
  assert.equal(ladder.next, 1);
  ladder.advance();
  assert.equal(ladder.rung, 1);
  assert.equal(ladder.climbed, 1);
});

test('rematch holds the player on his rung, even if lit after the win', () => {
  const ladder = new Ladder();
  ladder.win(1);
  assert.equal(ladder.next, 1);
  ladder.rematch = true;
  assert.equal(ladder.next, 0);
  ladder.advance();
  assert.equal(ladder.win(0.5), 0, 'beating him again climbs nothing');
  assert.equal(ladder.climbed, 1);
  ladder.rematch = false;
  assert.equal(ladder.next, 1);
});

test('the first win on each rung is the one that counts', () => {
  const ladder = new Ladder();
  ladder.win(2);
  assert.ok(ladder.step());
  assert.equal(ladder.rung, 0);
  ladder.win(0.1);
  for (let i = 0; i < 4; i++) {
    ladder.advance();
    ladder.win(1);
  }
  assert.equal(ladder.summary!.total, 6);
  assert.equal(ladder.summary!.fastest, 1);
});

test('only rungs already reached can be picked in a campaign', () => {
  const ladder = new Ladder();
  assert.equal(ladder.step(), false);
  ladder.win(1);
  ladder.advance();
  ladder.win(1);
  ladder.advance();
  const seen = [0, 1, 2, 3].map(() => (ladder.step(), ladder.rung));
  assert.deepEqual(seen, [0, 1, 2, 0]);
});

test('practice opens every rung and leaves the campaign where it was', () => {
  const ladder = new Ladder();
  ladder.win(1);
  ladder.advance();
  ladder.togglePractice();
  assert.equal(ladder.rung, 1);
  const seen = [0, 1, 2, 3].map(() => (ladder.step(), ladder.rung));
  assert.deepEqual(seen, [2, 3, 4, 0]);
  assert.equal(ladder.win(0.1), 0);
  assert.equal(ladder.next, 0, 'the same man until another is picked');
  ladder.step();
  ladder.step();
  ladder.step();
  ladder.togglePractice();
  assert.equal(ladder.rung, 1);
  assert.equal(ladder.climbed, 1);
});

test('clearing the last rung ends the campaign even with rematch lit', () => {
  const ladder = new Ladder();
  for (let i = 0; i < 5; i++) {
    if (i === 4) ladder.rematch = true;
    ladder.win(1);
    if (i < 4) ladder.advance();
  }
  assert.ok(ladder.summary);
  assert.equal(ladder.next, 0);
});

test('leaving for town keeps the climb and drops practice', () => {
  const ladder = new Ladder();
  ladder.win(1);
  ladder.advance();
  ladder.win(2);
  ladder.practice = true;
  ladder.resume();
  assert.deepEqual([ladder.rung, ladder.climbed, ladder.practice], [2, 2, false]);
  for (const time of [3, 4, 5]) {
    ladder.win(time);
    if (!ladder.summary) ladder.advance();
  }
  assert.equal(ladder.summary?.total, 15, 'the times from before still count');
});

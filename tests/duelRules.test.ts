import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DUEL } from '../src/game/config.ts';
import { DuelRules } from '../src/game/duel/duelRules.ts';
import type { DuelInput } from '../src/game/duel/duelRules.ts';

const RESTING: DuelInput = { handAtHolster: true, gunDrawn: false };
const AWAY: DuelInput = { handAtHolster: false, gunDrawn: false };
const DRAWN: DuelInput = { handAtHolster: false, gunDrawn: true };
const DT = 1 / 72;

function setup() {
  const log = { cues: 0 };
  const rules = new DuelRules({ onPhase: () => {}, onCue: () => log.cues++ }, () => 0.5);
  const run = (seconds: number, input: DuelInput) => {
    for (let t = 0; t < seconds; t += DT) rules.update(DT, input);
  };
  return { rules, run, log };
}

test('no count begins until the hand settles on the holster', () => {
  const { rules, run } = setup();
  rules.start();
  run(5, AWAY);
  assert.equal(rules.phase, 'ready');
  run(DUEL.settleTime + 0.05, RESTING);
  assert.equal(rules.phase, 'steady');
});

test('drawing before the bell is a foul that resets itself', () => {
  const { rules, run, log } = setup();
  rules.start();
  run(DUEL.settleTime + 0.5, RESTING);
  rules.update(DT, DRAWN);
  assert.equal(rules.phase, 'foul');
  assert.equal(rules.foul, 'earlyDraw');
  assert.equal(log.cues, 0);
  run(DUEL.foulTime + 0.05, DRAWN);
  assert.equal(rules.phase, 'ready');
  assert.equal(rules.foul, null);
});

test('lifting an empty hand restarts the wait without a foul', () => {
  const { rules, run } = setup();
  rules.start();
  run(DUEL.settleTime + 0.5, RESTING);
  rules.update(DT, AWAY);
  assert.equal(rules.phase, 'ready');
  assert.equal(rules.foul, null);
});

test('the bell rings once, then the first decisive hit wins', () => {
  const { rules, run, log } = setup();
  rules.start();
  rules.outlawDown();
  assert.equal(rules.phase, 'ready', 'hits before the bell never count');
  run(DUEL.settleTime + DUEL.steadyMax + 0.1, RESTING);
  assert.equal(rules.phase, 'draw');
  assert.equal(log.cues, 1);
  run(0.8, DRAWN);
  rules.shotFired();
  rules.outlawDown();
  rules.playerDown();
  assert.equal(rules.outcome, 'win');
  assert.ok(rules.decidedAt > 0.8);
});

test('holstering after the result starts a rematch', () => {
  const { rules, run } = setup();
  rules.start();
  run(DUEL.settleTime + DUEL.steadyMax + 0.1, RESTING);
  rules.playerDown();
  run(10, DRAWN);
  assert.equal(rules.phase, 'result', 'waits as long as the player likes');
  run(0.5, RESTING);
  assert.equal(rules.phase, 'ready');
  assert.equal(rules.outcome, null);
});

test('a player who has just arrived gets a moment before the count', () => {
  const { rules, run } = setup();
  rules.start(2);
  run(2 + DUEL.settleTime - 0.1, RESTING);
  assert.equal(rules.phase, 'ready');
  run(0.2, RESTING);
  assert.equal(rules.phase, 'steady');
});

test('whoever listens for the next round decides what it is', () => {
  let asked = 0;
  const rules = new DuelRules({ onPhase: () => {}, onCue: () => {}, onNext: () => asked++ }, () => 0);
  rules.start();
  for (let t = 0; t < DUEL.settleTime + DUEL.steadyMin + 0.1; t += DT) rules.update(DT, RESTING);
  rules.outlawDown();
  for (let t = 0; t < DUEL.resultLockTime + 0.5; t += DT) rules.update(DT, RESTING);
  assert.ok(asked > 0);
  assert.equal(rules.phase, 'result');
});

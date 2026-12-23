import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector3 } from 'three';
import { RANGE } from '../src/game/config.ts';
import { DuelRules } from '../src/game/duel/duelRules.ts';
import { Pendulum } from '../src/game/range/pendulum.ts';
import { ReloadTracker } from '../src/game/range/reloadTracker.ts';
import { Tally } from '../src/game/range/tally.ts';
import { Can, Gongs } from '../src/game/range/targets.ts';
import { Revolver } from '../src/game/weapons/revolver.ts';

const DT = 1 / 72;
const AWAY = new Vector3(0, 0, -1);

test('a struck gong swings, only ever loses energy, and comes to rest', () => {
  const plate = new Pendulum(0.8);
  plate.strike(2, 5);
  let peak = 0;
  let previous = plate.energy;
  let seconds = 0;
  for (; !plate.resting && seconds < 60; seconds += 1) {
    for (let i = 0; i < 72; i++) {
      plate.update(DT);
      peak = Math.max(peak, plate.state[0]!);
    }
    assert.ok(plate.energy < previous, `gained energy in second ${seconds}`);
    previous = plate.energy;
  }
  assert.ok(peak > 0.4 && peak < 0.8, `peak ${peak}`);
  assert.ok(plate.resting && seconds > 3 && seconds < 30, `settled after ${seconds}`);
  assert.deepEqual([...plate.state], [0, 0, 0, 0]);
});

test('an edge hit swings a gong harder than a centre hit, and twists it', () => {
  const [a, b] = [new Gongs().members[3]!, new Gongs().members[3]!];
  const y = a.pivot.y - a.radius * RANGE.swing.hang;
  a.strike(new Vector3(a.pivot.x, y, a.pivot.z), AWAY);
  b.strike(new Vector3(b.pivot.x + b.radius * 0.9, y, b.pivot.z), AWAY);
  assert.ok(b.swing.state[1]! > a.swing.state[1]! * 1.3);
  assert.equal(a.swing.state[3], 0);
  assert.ok(Math.abs(b.swing.state[3]!) > 1);
  assert.equal(a.strike(new Vector3(a.pivot.x, y, a.pivot.z), AWAY), 0, 'still ringing: pays nothing');
});

test('a can counts hits until it lands, and each one in the air pays more', () => {
  const can = new Can(0, 1, -8);
  const tally = new Tally();
  const paid = [1, 2, 3].map((streak) => {
    assert.equal(can.strike(can.position, AWAY), streak);
    for (let i = 0; i < 20; i++) assert.equal(can.update(DT), false);
    const points = tally.hit('can', 8, streak);
    tally.run = 0; // leaves the multiplier out of it
    return points;
  });
  assert.deepEqual(paid, [60, 120, 180]);
  while (!can.update(DT));
  assert.equal(can.strike(can.position, AWAY), 1, 'landing ends the run');
});

test('hits in a row raise the multiplier, distance pays, and any miss resets it', () => {
  const tally = new Tally();
  assert.deepEqual([1, 1, 1, 1].map((s) => tally.hit('gong', 8, s)), [50, 50, 50, 100]);
  tally.hit('gong', 8, 0);
  assert.deepEqual([tally.last, tally.run], [0, 4], 'a ringing gong neither pays nor breaks the run');
  tally.miss();
  assert.equal(tally.multiplier, 1);
  assert.ok(tally.hit('gong', 21.5, 1) > 100);
  // Into the sky: nothing is struck, but it is a miss all the same.
  tally.fired();
  let lost = false;
  for (let i = 0; i < 72 && !lost; i++) lost = tally.update(DT);
  assert.ok(lost && tally.run === 0);
  for (let i = 0; i < 40; i++) tally.hit('can', 8, 1);
  assert.equal(tally.multiplier, RANGE.points.maxMultiplier);
});

function emptied(): Revolver {
  const gun = new Revolver();
  for (let i = 0; i < 6; i++) gun.fan();
  return gun;
}

/** Works the gun one step per frame, as the player would, and returns how many reloads were counted. */
function reload(tracker: ReloadTracker, gun: Revolver, rounds: number, quick = false): number {
  let done = 0;
  const tick = () => { if (tracker.update(gun, quick, DT)) done++; };
  gun.openGate();
  tick();
  for (let i = 0; i < 6; i++) {
    if (gun.eject()) tick();
    if (i < rounds && gun.load()) tick();
    gun.index();
    tick();
  }
  gun.closeGate();
  tick();
  return done;
}

test('a cylinder emptied beforehand is not a full reload', () => {
  for (const quick of [false, true]) {
    const tracker = new ReloadTracker();
    const gun = emptied();
    assert.equal(reload(tracker, gun, 0, quick), 0);
    assert.ok(gun.chambers.every((chamber) => chamber === 'empty'));
    assert.equal(reload(tracker, gun, 6), 0);
  }
});

test('the reload tracker times six dead chambers to six live, and nothing less', () => {
  const tracker = new ReloadTracker();
  const gun = emptied();
  assert.equal(reload(tracker, gun, 6), 1);
  assert.ok(Math.abs(tracker.time - 19 * DT) < 1e-9 && !tracker.assisted);

  assert.equal(reload(tracker, emptied(), 4), 0, 'shut on four rounds');
  const partial = new Revolver();
  partial.fan();
  assert.equal(reload(tracker, partial, 6), 0, 'opened with five still live');

  const refilled = emptied();
  refilled.openGate();
  tracker.update(refilled, false, DT);
  refilled.refill();
  tracker.reset();
  assert.equal(tracker.update(refilled, false, DT), false, 'a free refill is not a reload');
});

test('a reload with any help from Quick Reload is marked assisted', () => {
  const tracker = new ReloadTracker();
  const gun = emptied();
  let done = false;
  while (gun.reloadStep()) done = tracker.update(gun, true, DT) || done;
  assert.ok(done && tracker.assisted);
  assert.equal(reload(tracker, emptied(), 6), 1);
  assert.equal(tracker.assisted, false);
});

test('drawing before the bell is a foul and stops the watch', () => {
  let bells = 0;
  const watch = new DuelRules({ onPhase: () => {}, onCue: () => bells++ }, () => 0.5);
  watch.start();
  while (watch.phase === 'ready') watch.update(DT, { handAtHolster: true, gunDrawn: false });
  watch.update(DT, { handAtHolster: false, gunDrawn: true });
  watch.outlawDown(); // even if that shot rings the iron
  assert.deepEqual([watch.phase, watch.foul, watch.outcome, bells], ['foul', 'earlyDraw', null, 0]);
});

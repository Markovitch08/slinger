import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Quaternion, Vector3 } from 'three';
import { createInputFrame } from '../src/engine/input.ts';
import { OutlawBrain } from '../src/game/ai/outlawBrain.ts';
import type { Senses } from '../src/game/ai/outlawBrain.ts';
import { NERVE, OUTLAW, OUTLAWS, RELOAD, WOUNDS } from '../src/game/config.ts';
import type { Archetype, PlayerZone, TellKind } from '../src/game/config.ts';
import { PlayerTarget } from '../src/game/duel/playerTarget.ts';
import { Nerve } from '../src/game/weapons/nerve.ts';
import { OffHand } from '../src/game/weapons/offHand.ts';
import { GUN_POINTS } from '../src/game/weapons/revolverModel.ts';
import { floorHeightAt } from '../src/world/street.ts';

const DT = 1 / 72;
const see = (all: boolean): Senses => ({
  visible: { head: all, heart: all, gut: all, gunHand: all, leg: all }, playerSpeed: 0,
});

function seeded(seed: number): () => number {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

function fighter(rival: Archetype, seed = 1) {
  const brain = new OutlawBrain(rival, seeded(seed));
  brain.become(rival, 1);
  brain.reset();
  const log = { time: 0, shots: [] as { at: number; zone: PlayerZone; error: number }[], cocks: [] as number[], collapsed: -1 };
  brain.onShoot = (zone, error) => log.shots.push({ at: log.time, zone, error });
  brain.onCock = () => log.cocks.push(log.time);
  brain.onCollapse = () => (log.collapsed = log.time);
  const run = (seconds: number, senses: Senses) => {
    for (const end = log.time + seconds; log.time < end; log.time += DT) brain.update(DT, senses);
  };
  return { brain, log, run };
}

test('every outlaw has his own tells, marks and rhythm', () => {
  const signature = (f: (o: Archetype) => unknown) => new Set(OUTLAWS.map((o) => JSON.stringify(f(o)))).size;
  assert.equal(OUTLAWS.length, 5);
  assert.equal(signature((o) => o.tells.map((t) => t.kind)), 5);
  assert.equal(signature((o) => o.prefers), 5);
  assert.equal(signature((o) => [o.burst, o.burstGap, o.pause]), 5);
  for (let i = 1; i < OUTLAWS.length; i++) assert.ok(OUTLAWS[i]!.reaction < OUTLAWS[0]!.reaction);
});

test('honest tells hold until the bell; feints let go first', () => {
  for (const rival of OUTLAWS) {
    let feinted = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const { brain, run } = fighter(rival, seed);
      const seen: TellKind[] = [];
      brain.onTell = (tell) => seen.push(tell);
      brain.beginCount(5);
      const firstTell = Math.max(...rival.tells.map((t) => t.at));
      run(5 - firstTell - 0.1, see(true));
      feinted += seen.length;
      assert.ok(seen.length <= rival.maxFeints, rival.id);
      seen.length = 0;
      run(firstTell, see(true));
      assert.deepEqual(new Set(seen), new Set(rival.tells.map((t) => t.kind)), rival.id);
    }
    assert.equal(feinted > 0, rival.maxFeints > 0, `${rival.id} feints`);
  }
});

test('he cocks audibly, then fires at zones he prefers, steadying as he goes', () => {
  for (const rival of OUTLAWS) {
    const { brain, log, run } = fighter(rival);
    brain.bell();
    run(4, see(true));
    assert.ok(log.shots.length >= 1, rival.id);
    const [first] = log.shots;
    const due = rival.reaction + rival.draw + rival.firstAim;
    assert.ok(Math.abs(first!.at - due) < 0.2, `${rival.id} first shot at ${first!.at}`);
    assert.ok(Math.abs(first!.at - log.cocks[0]! - OUTLAW.cockLead) < 0.03, 'warning before the shot');
    assert.ok(log.shots.every((s) => rival.prefers.includes(s.zone)));
    assert.ok(first!.error <= rival.aim.start && first!.error >= rival.aim.best);
  }
});

test('cover: he holds fire on a hidden player, then loses patience', () => {
  const { brain, log, run } = fighter(OUTLAWS[0]!);
  brain.bell();
  run(OUTLAW.patience + 1, see(false));
  assert.equal(log.shots.length, 0);
  run(2.5, see(false));
  assert.ok(log.shots.length >= 1);
});

test('wounds: head and heart stop him, others bleed him out, a hit hand loses the gun', () => {
  const { brain, log, run } = fighter(OUTLAWS[0]!);
  assert.equal(brain.hit('hat'), 'graze');
  assert.equal(brain.hit('gut'), 'wound');
  run(1 / WOUNDS.bleed.gut + 0.1, see(false));
  assert.ok(Math.abs(log.collapsed - 1 / WOUNDS.bleed.gut) < 0.05);

  for (const zone of ['head', 'heart'] as const) assert.equal(fighter(OUTLAWS[1]!).brain.hit(zone), 'fatal');

  const armed = fighter(OUTLAWS[1]!);
  assert.equal(armed.brain.hit('gunHand'), 'wound', 'gun still in the leather');
  armed.brain.bell();
  armed.run(2.5, see(false));
  assert.equal(armed.brain.hit('gunHand'), 'disarm');
  const before = armed.log.shots.length;
  armed.run(6, see(true));
  assert.equal(armed.log.shots.length, before, 'no gun, no shots');
});

test('a leg wound drops him to a knee and spoils his aim', () => {
  const { brain, run } = fighter(OUTLAWS[4]!);
  brain.bell();
  run(1, see(false));
  const { aimError } = brain;
  brain.hit('leg');
  run(0.5, see(true));
  assert.ok(brain.expression.kneel > 0.9);
  assert.ok(brain.aimError > aimError);
});

test('nerve: steady at first, shaking if held up too long, calm again once lowered or in cover', () => {
  const nerve = new Nerve();
  const worst = (seconds: number, raised: boolean, sheltered = false) => {
    let most = 0;
    for (let t = 0; t < seconds; t += DT) {
      nerve.update(DT, raised, sheltered, false);
      most = Math.max(most, Math.abs(nerve.pitch));
    }
    return most;
  };
  assert.ok(worst(NERVE.steadyTime, true) <= NERVE.breathSway + 1e-9);
  assert.ok(worst(NERVE.buildTime + 1, true) > NERVE.tremor * 0.7);
  worst(NERVE.recoverTime, true, true);
  assert.equal(nerve.fatigue, 0, 'cover');
  worst(20, true);
  worst(NERVE.recoverTime + DT, false);
  assert.equal(nerve.fatigue, 0, 'lowered');
});

test('off hand: rod, pouch, gate and fanning', () => {
  const frame = createInputFrame();
  const hand = new OffHand();
  const gun = new Vector3(0.2, 1.3, -0.4);
  const turn = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), 0.8);
  frame.offHand.tracked = true;
  frame.pouch.position.set(-0.2, 0.95, -0.1);
  const at = new Vector3();
  let gate = true;
  const step = (local: Vector3, closed: boolean) => {
    frame.offHand.position.copy(at.copy(local).applyQuaternion(turn).add(gun));
    frame.offGrip = closed;
    hand.update(frame, gun, turn, true, gate, DT);
  };
  const { rod, gate: port, hammer } = GUN_POINTS;
  const pulled = new Vector3(rod.x, rod.y, rod.z + RELOAD.rodStroke + 0.002);

  step(rod, false);
  step(rod, true);
  let ejects = 0;
  for (const spot of [pulled, pulled, rod, pulled]) {
    step(spot, true);
    if (hand.ejected) ejects++;
  }
  assert.equal(ejects, 2, 'one per stroke, re-armed by returning');
  step(rod, false);
  assert.equal(hand.rodPull, 0);

  step(port, true);
  assert.equal(hand.offering, false, 'nothing in the hand');
  step(port, false);
  frame.offHand.position.copy(frame.pouch.position);
  frame.offGrip = true;
  hand.update(frame, gun, turn, true, gate, DT);
  assert.equal(hand.rounds, RELOAD.handful);
  step(port, true);
  assert.equal(hand.offering, true);
  hand.spend();
  step(port, true);
  assert.equal(hand.offering, false, 'one cartridge per approach');
  hand.chamberTurned();
  step(port, true);
  assert.equal(hand.offering, true, 'or one per chamber');
  step(port, false);
  assert.equal(hand.rounds, 0);

  gate = false;
  const sweep = () => {
    let shots = 0;
    for (let z = -0.12; z <= 0.14; z += 0.02) {
      step(new Vector3(0, hammer.y + 0.02, hammer.z + z), false);
      if (hand.fanned) shots++;
    }
    for (let z = 0.14; z >= -0.12; z -= 0.02) {
      step(new Vector3(0, hammer.y + 0.02, hammer.z + z), false);
      if (hand.fanned) shots++;
    }
    return shots;
  };
  assert.equal(sweep(), 0, 'trigger not held');
  frame.triggerHeld = true;
  assert.equal(sweep(), 1);
  assert.equal(sweep(), 1);
});

test('leaning moves the head out further than the heart, and the hips not at all', () => {
  const frame = createInputFrame();
  const player = new PlayerTarget();
  frame.headPosition.set(0.4, 1.6, 0);
  player.follow(frame, false);
  const x = (zone: PlayerZone) => player.centre(zone, new Vector3()).x;
  assert.equal(x('head'), 0.4);
  assert.ok(x('heart') > 0.15 && x('heart') < 0.3);
  assert.equal(x('leg'), 0);
  frame.headPosition.set(0, 0.74, 0);
  player.follow(frame, false);
  assert.ok(player.centre('heart', new Vector3()).y < 0.6, 'ducking hides the chest behind a barrel');
});

test('boardwalks are raised, the street and the gaps between buildings are not', () => {
  assert.equal(floorHeightAt(0, -5), 0);
  assert.equal(floorHeightAt(-5.5, -5), 0.18);
  assert.equal(floorHeightAt(-5.5, 0.4), 0);
});

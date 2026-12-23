import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SAMPLE_RATE, synthesizeAll } from '../src/engine/foley.ts';
import { seededRandom } from '../src/engine/random.ts';
import { CUES, SUDDEN } from '../src/game/config.ts';
import { FalseCues, longestWait } from '../src/game/duel/falseCues.ts';

/** The promise to the player, stated apart from the tuning. */
const QUIET_BEFORE_BELL = 0.35;
/** The longest step the loop takes, so the latest a cue can start. */
const STEP = 1 / 20;
const ROUNDS = 4000;

test('false cues never overlap and always leave the bell a clear silence', () => {
  const random = seededRandom(5);
  const plan = new FalseCues(random);
  for (const streak of [0, 1, 3, 7, 15, 60]) {
    for (let round = 0; round < ROUNDS; round++) {
      const bellAt = SUDDEN.wait.min + random() * (longestWait(streak) - SUDDEN.wait.min);
      plan.plan(bellAt, streak);
      let quietFrom = 0;
      plan.cues.forEach((cue, i) => {
        assert.ok(plan.starts[i]! > quietFrom, `overlap at streak ${streak}`);
        quietFrom = plan.starts[i]! + STEP + cue.length;
      });
      assert.ok(plan.cues.length >= 1, 'every count has something in it');
      assert.ok(quietFrom <= bellAt - QUIET_BEFORE_BELL, `${bellAt - quietFrom} s before the bell at streak ${streak}`);
    }
  }
});

test('a longer streak means a wider wait, more cues, and likenesses closer to the bell', () => {
  const measure = (streak: number) => {
    const random = seededRandom(9);
    const plan = new FalseCues(random);
    let count = 0;
    let likeness = 0;
    for (let round = 0; round < ROUNDS; round++) {
      plan.plan(SUDDEN.wait.min + random() * (longestWait(streak) - SUDDEN.wait.min), streak);
      count += plan.cues.length;
      for (const cue of plan.cues) likeness += CUES.indexOf(cue);
    }
    return { wait: longestWait(streak), count: count / ROUNDS, likeness: likeness / count };
  };
  const runs = [0, 4, 10].map(measure);
  for (const key of ['wait', 'count', 'likeness'] as const) {
    assert.ok(runs[0]![key] < runs[1]![key] && runs[1]![key] < runs[2]![key], `${key}: ${runs.map((r) => r[key])}`);
  }
});

test('each cue comes due once, in order', () => {
  const plan = new FalseCues(seededRandom(3));
  plan.plan(13, 12);
  const heard = [];
  for (let t = 0; t < 13; t += 1 / 72) {
    const cue = plan.due(t);
    if (cue) heard.push(cue);
  }
  assert.ok(heard.length > 1);
  assert.deepEqual(heard, plan.cues);
});

test('the lengths the plan relies on match the sounds, and none of them is the bell', () => {
  const samples = synthesizeAll();
  for (const { kind, length } of CUES) {
    const sweep = kind === 'gust' ? (SUDDEN.gust.steps - 1) * SUDDEN.gust.delay : 0;
    assert.ok(samples[kind].length / SAMPLE_RATE + sweep <= length + 1e-9, kind);
    assert.notEqual(samples[kind], samples.bell);
  }
});

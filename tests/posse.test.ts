import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MeshBasicMaterial, Vector3 } from 'three';
import { createInputFrame } from '../src/engine/input.ts';
import { OutlawModel } from '../src/game/ai/outlawModel.ts';
import { Ballistics } from '../src/game/ballistics.ts';
import type { HitZone, TargetHit } from '../src/game/ballistics.ts';
import { POSSE, VENUES } from '../src/game/config.ts';
import { PlayerTarget } from '../src/game/duel/playerTarget.ts';
import type { HeroMaterials } from '../src/game/heroMaterials.ts';
import { Gunman, planWave, Posse } from '../src/game/posse/posse.ts';
import type { PosseEvents } from '../src/game/posse/posse.ts';
import { OffHand } from '../src/game/weapons/offHand.ts';
import { Revolver } from '../src/game/weapons/revolver.ts';
import type { WorldMaterials } from '../src/world/materials.ts';
import type { Collider } from '../src/world/colliders.ts';
import { buildAmbush, COVER, FLANKS, POSTS } from '../src/world/venues/ambush.ts';

const DT = 1 / 72;
const material = new MeshBasicMaterial();
const anyMaterial = new Proxy({}, { get: () => material });
const START = new Vector3(0, 1.6, 0);

function seeded(seed: number): () => number {
  return () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
}

function siege(seed = 1, events: Partial<PosseEvents> = {}) {
  const quiet = () => {};
  return new Posse(POSTS, FLANKS, {
    onPost: quiet, onTell: quiet, onFire: quiet, onFlank: quiet, onDown: quiet, onAway: quiet, onCleared: quiet, ...events,
  }, seeded(seed));
}

test('quick reload stops when the belt is empty and leaves a live round next', () => {
  const gun = new Revolver();
  for (let i = 0; i < 6; i++) gun.fan();
  let spare = 2;
  for (let step = gun.reloadStep(spare > 0); step; step = gun.reloadStep(spare > 0)) {
    if (step === 'insert') spare--;
    if (step === 'closeGate') break;
  }
  assert.equal(gun.liveRounds, 2);
  assert.equal(gun.fan(), 'fired');
  assert.equal(gun.reloadStep(false), null, 'nothing to load, so the gate stays shut');
  assert.equal(gun.liveRounds, 1, 'live rounds are neither lost nor refunded');
});

test('a handful from the pouch is no more than the belt holds, and unlimited by default', () => {
  const frame = createInputFrame();
  frame.offHand.tracked = frame.offGrip = true;
  const take = (stock?: number) => {
    const hand = new OffHand();
    if (stock !== undefined) hand.stock = stock;
    frame.offHand.position.copy(frame.pouch.position);
    hand.update(frame, new Vector3(3, 0, 0), frame.gunHand.quaternion, true, true, DT);
    return hand.rounds;
  };
  assert.deepEqual([take(), take(2), take(0)], [3, 2, 0]);
});

test('waves grow, quicken and never outnumber the pool or lose their fair warning', () => {
  let last = planWave(1, POSTS.length);
  for (let wave = 2; wave <= 40; wave++) {
    const plan = planWave(wave, POSTS.length);
    assert.ok(plan.men >= last.men && plan.pace <= last.pace && plan.stray <= last.stray && plan.posts >= last.posts);
    assert.ok(plan.together <= POSSE.pool && plan.posts <= POSTS.length);
    assert.ok((POSSE.tell + POSSE.rise + POSSE.aim) * plan.pace >= POSSE.fair - 1e-9);
    last = plan;
  }
  assert.ok(last.men > planWave(1, POSTS.length).men && last.together === POSSE.pool);
});

test('never more than two guns up, each after its warning, and a wave can always be finished', () => {
  for (let seed = 1; seed <= 6; seed++) {
    const told = new Map<Gunman, number>();
    let time = 0, cleared = 0, shots = 0, most = 0, busiest = 0;
    const posse: Posse = siege(seed, {
      onTell: (man) => told.set(man, time),
      onFire: (man) => {
        shots++;
        assert.ok(time - told.get(man)! >= POSSE.fair - 2 * DT, 'warned first');
        if (shots % 3 === 0) posse.hit(man, shots % 2 ? 'heart' : 'gut');
      },
      onCleared: () => cleared++,
    });
    for (let wave = 1; wave <= 9; wave++) {
      posse.start(wave);
      for (let left = 180 * 72; left > 0 && cleared < wave; left--) {
        posse.update(DT, START, false);
        time += DT;
        most = Math.max(most, posse.men.filter((m) => m.exposed).length);
        busiest = Math.max(busiest, posse.men.filter((m) => m.alive).length);
        const posts = posse.men.filter((m) => m.post).map((m) => m.post);
        assert.equal(new Set(posts).size, posts.length, 'one man to a post');
      }
      assert.equal(cleared, wave);
    }
    assert.equal(most, POSSE.aiming);
    assert.equal(busiest, POSSE.pool);
  }
});

test('a man comes round the side only once the player has camped', () => {
  let flanked = 0;
  const posse = siege(3, { onFlank: () => flanked++ });
  const run = (seconds: number, hiding: boolean, x = 0) => {
    for (let t = 0; t < seconds; t += DT) posse.update(DT, new Vector3(x, 0.8, 0), hiding);
  };
  posse.start(1);
  run(20, false);
  assert.equal(flanked, 0, 'standing up to fight');
  run(POSSE.camp.time - 0.5, true);
  assert.equal(flanked, 0, 'too soon');
  run(POSSE.camp.time - 0.5, true, 3);
  assert.equal(flanked, 0, 'moved to other cover');
  run(6, true, 3);
  assert.equal(flanked, 1);
});

/** The real model at a post, posed by the real gunman, `up` or hidden, and the player's eye. */
const venue = buildAmbush({ materials: anyMaterial as WorldMaterials, palette: VENUES.ambush.palette });
// The settings chalkboard, which stands in every venue (menuBoard.ts).
const fixtures: Collider[] = [-0.45, -0.15, 0.15, 0.45].map((along) => (
  { shape: 'cylinder', kind: 'wood', x: -1.58 + along * Math.cos(0.68), z: -1.96 - along * Math.sin(0.68), radius: 0.15, minY: 0.86, maxY: 2.02 }
));
const range = new Ballistics([...venue.colliders, ...fixtures], { onTarget() {}, onSurface() {} });
const model = new OutlawModel(anyMaterial as HeroMaterials);

function pose(post: (typeof POSTS)[number], up: number): void {
  const man = new Gunman(0);
  man.post = post;
  man.up = up;
  man.state = up === 1 ? 'aiming' : 'hidden';
  model.reset();
  model.stand(post.at, START);
  model.tilt = Math.atan2(post.at.y + 1.42 - 1.3, Math.hypot(post.at.x, post.at.z));
  for (let i = 0; i < 60; i++) {
    man.pose(DT);
    model.update(man.expression, DT, START.x, START.z);
  }
}
const bone = (name: string, y: number) => new Vector3(0, y, 0).applyMatrix4(model.body.getObjectByName(name)!.matrixWorld);

test('every post shows his chest when he is up and hides head and heart when he is not', () => {
  for (const post of [...POSTS, ...FLANKS]) {
    pose(post, 1);
    const chest = bone('chest', 0.05);
    assert.ok(range.sightline(START, chest), `${post.id}: chest in view`);
    const hit: TargetHit = { t: 0, zone: 'prop' as HitZone };
    assert.ok(model.intersect(START, chest.clone().sub(START).multiplyScalar(1.1), hit), post.id);
    assert.ok(['heart', 'gunHand', 'arm'].includes(hit.zone), `${post.id}: ${hit.zone}`);
    const muzzle = model.muzzle.getWorldPosition(new Vector3());
    assert.ok(range.sightline(muzzle, new Vector3(0, 1.25, 0)), `${post.id}: his own shot is clear from ${muzzle.toArray().map((v) => v.toFixed(2))}`);
    const barrel = muzzle.clone().sub(model.muzzle.localToWorld(new Vector3(0, 0, 0.2)));
    const off = barrel.angleTo(new Vector3(0, 1.25, 0).sub(muzzle));
    assert.ok(off < 0.3, `${post.id}: barrel ${off.toFixed(2)} rad off`);
    pose(post, 0);
    assert.ok(!range.sightline(START, bone('head', 0.12)), `${post.id}: head hidden`);
    assert.ok(!range.sightline(START, bone('chest', 0.05)), `${post.id}: heart hidden`);
  }
});

test('ducked behind the right cover the player is safe from every post but the flanks', () => {
  const player = new PlayerTarget();
  const safeAt = (post: (typeof POSTS)[number], spot: Vector3) => {
    pose(post, 1);
    const frame = createInputFrame();
    frame.feet.copy(spot);
    frame.headPosition.copy(spot).setY(0.74);
    player.follow(frame, false);
    const muzzle = model.muzzle.getWorldPosition(new Vector3());
    return (['head', 'heart', 'gut'] as const).every((zone) => !range.sightline(muzzle, player.centre(zone, new Vector3())));
  };
  for (const post of POSTS) assert.ok(COVER.some((spot) => safeAt(post, spot)), post.id);
  for (const spot of COVER) assert.ok(FLANKS.some((post) => !safeAt(post, spot)), `someone can get round ${spot.x}`);
});

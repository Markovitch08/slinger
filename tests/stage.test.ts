import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector3 } from 'three';
import { AudioEngine } from '../src/engine/audio.ts';
import { Ballistics, segmentSphere, TargetSet } from '../src/game/ballistics.ts';
import type { Target, TargetHit } from '../src/game/ballistics.ts';
import { boxCollider } from '../src/world/colliders.ts';

const v = (x: number, y: number, z: number) => new Vector3(x, y, z);
const ball = (name: Target['name'], z: number): Target => ({
  name,
  intersect(a, d, out) {
    out.t = segmentSphere(a, d, v(0, 1, z), 0.5);
    out.zone = name === 'prop' ? 'prop' : 'heart';
    return out.t >= 0;
  },
});

test('a target set reports its nearest member, whatever order they were added in', () => {
  const far = ball('outlaw', -9);
  const close = ball('prop', -5);
  for (const order of [[far, close], [close, far]]) {
    const set = new TargetSet();
    order.forEach((t) => set.add(t));
    const out: TargetHit = { t: 0, zone: 'heart' };
    assert.ok(set.intersect(v(0, 1, 0), v(0, 0, -10), out));
    assert.equal(set.struck, close);
    assert.deepEqual([set.name, out.zone, out.t.toFixed(3)], ['prop', 'prop', '0.450']);
    set.remove(close);
    assert.ok(set.intersect(v(0, 1, 0), v(0, 0, -10), out));
    assert.deepEqual([set.struck, set.name, out.zone], [far, 'outlaw', 'heart']);
    assert.equal(set.intersect(v(3, 1, 0), v(0, 0, -10), out), false);
    assert.equal(set.struck, null);
  }
});

test('setColliders swaps the world and drops bullets in flight', () => {
  const hits: string[] = [];
  const world = new Ballistics([boxCollider('wood', 1, 3, 0.1, 0, 1, -4)], {
    onTarget: () => hits.push('target'), onSurface: (kind) => hits.push(kind),
  });
  const nobody = new TargetSet();
  world.fire(v(0, 1, 0), v(0, 0, -1), 10, nobody);
  world.setColliders([boxCollider('stone', 1, 3, 0.1, 0, 1, -8), boxCollider('metal', 1, 3, 0.1, 0, 1, -9)]);
  world.update(0.5);
  assert.deepEqual(hits, [], 'the old bullet is gone');
  assert.ok(world.sightline(v(0, 1, 0), v(0, 1, -6)));
  assert.ok(!world.sightline(v(0, 1, 0), v(0, 1, -8.5)));
  world.fire(v(0, 1, 0), v(0, 0, -1), 100, nobody);
  world.update(0.1);
  assert.deepEqual(hits, ['stone']);
});

/** Just enough Web Audio to count what is playing. */
class FakeNode {
  onended: ((event: unknown) => void) | null = null;
  started = -1;
  stopped = -1;
  connected = false;
  loop = false;
  readonly context: FakeContext;
  constructor(context: FakeContext) {
    this.context = context;
    return new Proxy(this, {
      get: (node, key) => (key in node ? Reflect.get(node, key) : Reflect.set(node, key, param()) && Reflect.get(node, key)),
    });
  }
  connect(to: unknown) { this.connected = true; return to; }
  disconnect() { this.connected = false; }
  start(at = 0) { this.started = at; }
  stop(at = 0) { this.stopped = at; }
}
const param = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {} });
class FakeContext {
  static last: FakeContext;
  readonly sources: FakeNode[] = [];
  readonly destination = {};
  currentTime = 1;
  state = 'running';
  constructor() { FakeContext.last = this; }
  createBuffer() { return { getChannelData: () => ({ set() {} }) }; }
  createBufferSource() { const s = this.node(); this.sources.push(s); return s; }
  node() { return new FakeNode(this); }
  createGain() { return this.node(); }
  createPanner() { return this.node(); }
  createDelay() { return this.node(); }
  createBiquadFilter() { return this.node(); }
  createOscillator() { return this.node(); }
  createStereoPanner() { return this.node(); }
  createDynamicsCompressor() { return this.node(); }
}

test('loops wait for unlock, stopAll silences all but the wind', () => {
  Object.assign(globalThis, { AudioContext: FakeContext });
  const audio = new AudioEngine();
  const early = audio.loop('brass', v(1, 2, 3));
  const cancelled = audio.loop('brass', v(0, 0, 0));
  cancelled.stop();
  audio.stopAll.call(new AudioEngine()); // nothing to stop, nothing to break
  audio.unlock();
  const { sources } = FakeContext.last;
  assert.equal(sources.length, 3, 'two wind layers and the loop still wanted');
  const [windA, windB, first] = sources as [FakeNode, FakeNode, FakeNode];
  assert.ok(first.loop && first.started >= 0 && !early.stopped);

  const late = audio.loop('brass', v(0, 0, 0), { gain: 0.5 });
  audio.play('bell', v(0, 0, 0));
  audio.play('echo', v(0, 0, 0), { delay: 2 });
  const [second, bell, echo] = sources.slice(3) as [FakeNode, FakeNode, FakeNode];
  assert.equal(echo.started, 3);
  audio.stopAll();
  assert.ok(early.stopped && late.stopped);
  for (const shot of [bell, echo]) assert.ok(shot.stopped >= 0 && !shot.connected);
  for (const loop of [first, second]) {
    assert.ok(loop.stopped > 1, 'fades before it ends');
    loop.onended!({ target: loop });
    assert.ok(!loop.connected);
  }
  assert.deepEqual([windA.stopped, windB.stopped], [-1, -1]);
});

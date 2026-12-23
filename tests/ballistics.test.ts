import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector3 } from 'three';
import { Ballistics, segmentCapsule, segmentCollider, segmentSphere } from '../src/game/ballistics.ts';
import type { Target } from '../src/game/ballistics.ts';
import { boxCollider } from '../src/world/colliders.ts';
import type { Collider } from '../src/world/colliders.ts';

const v = (x: number, y: number, z: number) => new Vector3(x, y, z);
const near = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-6, `${actual} vs ${expected}`);

test('sphere: entry point, near miss, behind, out of reach', () => {
  near(segmentSphere(v(0, 0, 0), v(0, 0, -10), v(0, 0, -5), 1), 0.4);
  assert.equal(segmentSphere(v(0, 0, 0), v(0, 0, -10), v(1.01, 0, -5), 1), -1);
  assert.equal(segmentSphere(v(0, 0, 0), v(0, 0, -10), v(0, 0, 5), 1), -1);
  assert.equal(segmentSphere(v(0, 0, 0), v(0, 0, -3), v(0, 0, -5), 1), -1);
});

test('capsule: side, rounded end, and past the end', () => {
  const p = v(0, 0, -5);
  const q = v(0, 2, -5);
  near(segmentCapsule(v(0, 1, 0), v(0, 0, -10), p, q, 0.5), 0.45);
  assert.ok(segmentCapsule(v(0, 2.4, 0), v(0, 0, -10), p, q, 0.5) > 0.45);
  assert.equal(segmentCapsule(v(0, 2.6, 0), v(0, 0, -10), p, q, 0.5), -1);
});

test('colliders report the face that was struck', () => {
  const normal = v(0, 0, 0);
  const crate = boxCollider('wood', 2, 2, 2, 0, 1, -5);
  near(segmentCollider(v(0, 1, 0), v(0, 0, -10), crate, normal), 0.4);
  assert.deepEqual(normal.toArray(), [0, 0, 1]);
  assert.equal(segmentCollider(v(1.5, 1, 0), v(0, 0, -10), crate, normal), -1);
  const barrel: Collider = { shape: 'cylinder', kind: 'wood', x: 0, z: -5, radius: 1, minY: 0, maxY: 2 };
  near(segmentCollider(v(0, 1, 0), v(0, 0, -10), barrel, normal), 0.4);
  near(normal.z, 1);
  assert.equal(segmentCollider(v(0.95, 1, 0), v(0, 0, -4), barrel, normal), -1, 'stops short of the curve');
});

test('a bullet hits whatever comes first, even on a very slow frame', () => {
  const hits: string[] = [];
  const man: Target = {
    name: 'outlaw',
    intersect(a, d, out) {
      out.t = segmentSphere(a, d, v(0, 1.4, -16), 0.2);
      out.zone = 'heart';
      return out.t >= 0;
    },
  };
  const events = {
    onTarget: (_: Target, zone: string) => hits.push(zone),
    onSurface: (kind: string) => hits.push(kind),
  };
  const open = new Ballistics([], events);
  open.fire(v(0, 1.4, 0), v(0, 0, -1), 260, man);
  open.update(1 / 10); // 26 m in a single step
  const blocked = new Ballistics([boxCollider('wood', 1, 3, 0.05, 0, 1, -8)], events);
  blocked.fire(v(0, 1.4, 0), v(0, 0, -1), 260, man);
  blocked.update(1 / 10);
  assert.deepEqual(hits, ['heart', 'wood']);
});

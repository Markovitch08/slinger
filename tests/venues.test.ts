import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BufferGeometry, InstancedMesh, Mesh, MeshBasicMaterial, Vector3 } from 'three';
import { Ballistics } from '../src/game/ballistics.ts';
import { DUEL, PLAYER, VENUES } from '../src/game/config.ts';
import type { VenueId } from '../src/game/config.ts';
import type { WorldMaterials } from '../src/world/materials.ts';
import { VENUE_BUILDERS } from '../src/world/venues/index.ts';

const v = (x: number, y: number, z: number) => new Vector3(x, y, z);
const plain = new MeshBasicMaterial();
const materials = new Proxy({}, { get: () => plain }) as WorldMaterials;
const LADDER: readonly VenueId[] = ['mainStreet', 'dryGulch', 'railCrossing', 'saloonPorch', 'lanternAlley'];

for (const id of LADDER) {
  test(`${id}: fit to hold a duel`, () => {
    const set = VENUE_BUILDERS[id]({ materials, palette: VENUES[id].palette });
    const world = new Ballistics(set.colliders, { onTarget: () => {}, onSurface: () => {} });

    // A lane three metres wide, clear from one mark to the other.
    for (const x of [0, -1.5, 1.5]) {
      assert.ok(world.sightline(v(x, 1.6, x ? -1.5 : 0), v(x, 1.4, x ? -14.5 : -DUEL.distance)), `lane blocked at x=${x}`);
    }
    for (let z = 0; z >= -DUEL.distance; z -= 0.25) assert.equal(set.floorAt(0, z), 0);

    // Somewhere for the player to duck, and for the outlaw.
    const muzzle = v(0, 1.45, -15.5);
    const covered = [-1.15, 1.3].map((x) => !world.sightline(muzzle, v(x, PLAYER.crouchHeight, 0)));
    assert.deepEqual(covered, [true, true]);
    assert.ok(!world.sightline(v(0, 1.6, 0), v(1.7, 0.6, -DUEL.distance)), 'no cover for the outlaw');
    assert.ok(world.sightline(v(0, 1.6, 0), v(1.7, 1.6, -DUEL.distance)), 'he can shoot over it');

    // Room to read the chalkboard, and to stand in front of it.
    for (const y of [0.5, 1.4, 2]) assert.ok(world.sightline(v(-1, y, -1.4), v(-1.9, y, -2.3)), 'chalkboard is crowded');

    // A vertex under the player's eyes smears across the screen (see addGround in street.ts).
    set.group.traverse((object) => {
      if (!(object instanceof Mesh) || object instanceof InstancedMesh) return;
      const position = (object.geometry as BufferGeometry).getAttribute('position');
      for (let i = 0; i < position.count; i++) {
        assert.ok(Number.isFinite(position.getX(i) + position.getY(i) + position.getZ(i)), 'broken geometry');
        assert.ok(Math.hypot(position.getX(i), position.getZ(i)) > 0.03 || position.getY(i) > 2, `vertex under the player in ${object.name}`);
      }
    });
  });
}

test('each rung of the ladder has a light of its own', () => {
  assert.equal(new Set(LADDER.map((id) => VENUES[id].palette)).size, LADDER.length);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Revolver } from '../src/game/weapons/revolver.ts';

test('the trigger does nothing until the hammer is cocked', () => {
  const gun = new Revolver();
  assert.equal(gun.pull(), 'uncocked');
  assert.equal(gun.liveRounds, 6);
  assert.equal(gun.cock(), true);
  assert.equal(gun.cock(), false, 'already back');
  assert.equal(gun.pull(), 'fired');
  assert.equal(gun.liveRounds, 5);
  assert.equal(gun.pull(), 'uncocked');
});

test('six shots empty it, and the seventh clicks dry', () => {
  const gun = new Revolver();
  for (let i = 0; i < 6; i++) {
    gun.cock();
    assert.equal(gun.pull(), 'fired');
  }
  gun.cock();
  assert.equal(gun.pull(), 'dry');
  assert.deepEqual(gun.chambers, Array(6).fill('spent'));
});

test('reloading replaces only the spent chambers', () => {
  const gun = new Revolver();
  for (let i = 0; i < 2; i++) {
    gun.cock();
    gun.pull();
  }
  const steps = Array.from({ length: 7 }, () => gun.reloadStep());
  assert.deepEqual(steps, ['openGate', 'eject', 'eject', 'insert', 'insert', 'closeGate', null]);
  assert.equal(gun.liveRounds, 6);
});

test('cocking mid-reload shuts the gate and keeps what was loaded', () => {
  const gun = new Revolver();
  for (let i = 0; i < 6; i++) {
    gun.cock();
    gun.pull();
  }
  for (let i = 0; i < 8; i++) gun.reloadStep(); // gate, six ejected, one fed
  assert.equal(gun.pull(), 'gateOpen');
  assert.equal(gun.liveRounds, 1);
  let fired = 0;
  for (let i = 0; i < 6; i++) {
    gun.cock();
    if (gun.pull() === 'fired') fired++;
  }
  assert.equal(fired, 1);
});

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

test('by hand: only the chamber at the gate can be emptied or filled', () => {
  const gun = new Revolver();
  assert.equal(gun.index(), false, 'the cylinder is locked with the gate shut');
  gun.cock();
  gun.pull();
  gun.openGate();
  assert.equal(gun.load(), false, 'a live round is at the gate');
  assert.equal(gun.eject(), false, 'and live rounds are not punched out');
  gun.index();
  assert.equal(gun.eject(), true, 'the spent case has come round');
  assert.equal(gun.eject(), false);
  assert.equal(gun.load(), true);
  assert.equal(gun.load(), false);
  gun.closeGate();
  assert.equal(gun.liveRounds, 6);
});

test('a full reload by hand: rod, cartridge, turn, six times over', () => {
  const gun = new Revolver();
  for (let i = 0; i < 6; i++) assert.equal(gun.fan(), 'fired');
  assert.equal(gun.fan(), 'dry');
  gun.openGate();
  assert.equal(gun.fan(), 'gateOpen');
  for (let i = 0; i < 6; i++) {
    assert.ok(gun.eject());
    assert.ok(gun.load());
    gun.index();
  }
  gun.closeGate();
  assert.equal(gun.liveRounds, 6);
});

test('fanning drops a hammer that is already back without skipping a chamber', () => {
  const gun = new Revolver();
  gun.cock();
  const { current } = gun;
  gun.fan();
  assert.equal(gun.current, current);
  assert.equal(gun.chambers[current], 'spent');
});

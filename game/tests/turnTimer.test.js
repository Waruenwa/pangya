import test from 'node:test';
import assert from 'node:assert/strict';
import { TurnTimer } from '../systems/TurnTimer.js';

test('only ready time counts, including after cancelling the gauge or hiding the tab', () => {
  const timer = new TurnTimer();
  timer.update(0, false);
  timer.update(5000, true);
  timer.update(12500, true);
  assert.equal(timer.seconds, 33);
  timer.update(13000, false);
  timer.update(90000, true);
  assert.equal(timer.remaining, 32500);
  timer.pause();
  timer.update(200000, true);
  timer.update(201500, true);
  assert.equal(timer.seconds, 31);
});

test('one extension per hole, renewed turn on launch and a single penalty per expiry', () => {
  const timer = new TurnTimer();
  timer.update(0, true);
  assert.equal(timer.update(40000, true), 'extraTime');
  assert.equal(timer.seconds, 10);
  assert.equal(timer.update(45000, true), 'tick');
  assert.equal(timer.update(45001, true), undefined);
  timer.resetTurn();
  timer.update(80000, true);
  assert.equal(timer.seconds, 40);
  assert.equal(timer.snapshot().bonusAvailable, false);
  assert.equal(timer.update(120000, true), 'timeOver');
  assert.equal(timer.update(120000, true), undefined);
  assert.equal(timer.snapshot().penalty, true);
  timer.update(122500, true);
  assert.equal(timer.snapshot().penalty, false);
  assert.equal(timer.update(160000, true), 'timeOver');
  assert.equal(new TurnTimer().snapshot().bonusAvailable, true);
});

test('a delayed frame carries elapsed time into the bonus without charging multiple penalties', () => {
  const timer = new TurnTimer();
  timer.update(100, true);
  assert.equal(timer.update(41500, true), 'extraTime');
  assert.equal(timer.remaining, 8600);
  assert.equal(timer.update(200000, true), 'timeOver');
  assert.equal(timer.seconds, 40);
});

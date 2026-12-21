import assert from 'node:assert/strict';
import test from 'node:test';
import { TEST_ROUND } from '../course/testRound.js';
import { GolfGame } from '../core/GolfGame.js';
import { previewCommand } from '../systems/ShotPrediction.js';
import { applyRewardAction, newSave } from '../rewards/localRound.js';

function hit(game, power, aimAngle) {
  assert.ok(game.executeShot({ ...previewCommand(game), power, aimAngle }));
  for (let i = 0; i < 1800 && (game.ball.moving || game.hazardRules.pending); i++) game.advance(1 / 60);
  assert.equal(game.ball.moving, false);
  return game.snapshot();
}

test('The twelve-hole plan continues earlier three- and six-hole saves exactly once', () => {
  assert.deepEqual(
    TEST_ROUND.map((c) => c.holeNumber),
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
  );
  assert.deepEqual(
    TEST_ROUND.map((c) => (c.surfaceGeometry.green.center ?? c.hole).z - c.tee.z),
    [392, 205, 430, 358, 405, 158, 505, 365, 410, 165, 385, 520],
  );
  let save = newSave();
  for (const config of TEST_ROUND) {
    const { holeNumber: number, holeId, par } = config;
    const action = { generation: save.generation, roundId: save.roundId, count: TEST_ROUND.length };
    const finish = {
      ...action,
      type: 'finish',
      holeId,
      row: { number, par, strokes: par, penalty: 0, beamBonus: 0 },
    };
    save = applyRewardAction(save, finish);
    if (number === 3 || number === 6) save = JSON.parse(JSON.stringify(save));
    assert.equal(applyRewardAction(save, finish), save);
    assert.equal(save.rows.length, number);
    const next = applyRewardAction(save, { ...action, type: 'next' });
    if (number === 12) assert.equal(next, save);
    else assert.equal(next.index, number);
    save = next;
  }
  assert.equal(
    save.rows.reduce((sum, r) => sum + r.par, 0),
    48,
  );
  assert.equal(save.balance, 180);
});

test('Lighthouse Bend offers a direct carry and a safer right route past the beach', () => {
  for (const [power, aim] of [
    [1, 0],
    [0.66, 0.14],
  ]) {
    const game = new GolfGame(TEST_ROUND[3]);
    assert.equal(hit(game, power, aim).surface, 'fairway');
    assert.equal(game.snapshot().strokes, 1);
  }
  assert.equal(hit(new GolfGame(TEST_ROUND[3]), 0.6, 0).surface, 'bunker');
});

test('Crosswind Bay rewards aiming left into the crosswind', () => {
  const game = new GolfGame(TEST_ROUND[4]);
  assert.equal(game.wind.x, 4);
  assert.equal(hit(game, 1, -0.12).surface, 'fairway');
  assert.equal(hit(game, 0.62, -0.1109).status, 'HOLE_COMPLETE');
});

test('Tidepool slopes toward the bay and a controlled iron can stay on the green', () => {
  const game = new GolfGame(TEST_ROUND[5]);
  const { z } = game.config.hole;
  assert.ok(game.terrain.heightAt(0, z - 5) > game.terrain.heightAt(0, z + 5));
  assert.equal(hit(game, 0.65, 0.05).surface, 'green');
  assert.equal(game.snapshot().clubId, 'PT');
});

test('a bay miss costs exactly one penalty and allows replay on each coastal tee', () => {
  for (const [i, power, angle] of [
    [3, 0.53, -0.12],
    [4, 1, 0.13],
    [5, 0.8, 0.05],
  ]) {
    const game = new GolfGame(TEST_ROUND[i]);
    const result = hit(game, power, angle);
    assert.equal(result.hazard?.type, 'WATER');
    assert.equal(result.strokes, 2);
    assert.equal(result.shotId, 1);
    assert.equal(result.surface, 'tee');
    assert.equal(result.controlsLocked, false);
  }
});
